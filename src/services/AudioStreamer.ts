import type { CharacterAlignment, VoiceToneProfile } from '../types/assistant';
import type { SpeakerVoiceLock } from './SpeakerVoiceLock';

export type PlaybackStateCallback = (isPlaying: boolean) => void;
export type PcmChunkCallback = (base64Pcm: string) => void;
export type BargeInCallback = () => void;

const TARGET_INPUT_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;

const WORKLET_PROCESSOR_CODE = `
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = new Float32Array(1024);
    this._offset = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const channel = input[0];
    for (let i = 0; i < channel.length; i++) {
      this._buffer[this._offset++] = channel[i];
      if (this._offset >= this._buffer.length) {
        this.port.postMessage(this._buffer.slice(0, this._offset));
        this._offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('pcm-capture-processor', PcmCaptureProcessor);
`;

function downsampleFloat32(
  input: Float32Array,
  inputRate: number,
  outputRate: number
): Float32Array {
  if (inputRate === outputRate) return input;
  const ratio = inputRate / outputRate;
  const newLength = Math.max(1, Math.round(input.length / ratio));
  const result = new Float32Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = input[idx] ?? 0;
    const s1 = input[Math.min(idx + 1, input.length - 1)] ?? s0;
    result[i] = s0 + (s1 - s0) * frac;
  }
  return result;
}

function float32ToBase64Pcm16(samples: Float32Array): string {
  const buffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    view.setInt16(i * 2, int16, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToFloat32Pcm24(base64: string): Float32Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    const int16 = view.getInt16(i * 2, true);
    float32[i] = int16 / 32768;
  }
  return float32;
}

export class AudioStreamer {
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private inputAnalyser: AnalyserNode | null = null;
  private outputAnalyser: AnalyserNode | null = null;
  private outputHighpassFilter: BiquadFilterNode | null = null;
  private outputWarmthFilter: BiquadFilterNode | null = null;
  private outputPresenceFilter: BiquadFilterNode | null = null;
  private outputAirFilter: BiquadFilterNode | null = null;
  private outputCompressor: DynamicsCompressorNode | null = null;
  private outputGain: GainNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private scriptProcessor: ScriptProcessorNode | null = null;
  private zeroGain: GainNode | null = null;

  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private isPlaying = false;
  private isMuted = false;
  private isSpeakerMuted = false;
  private outputVolume = 0.9;
  private voicePitch = 1.0;
  private toneProfile: VoiceToneProfile = 'warm-companion';
  private studioClarityBoost = true;
  private workletUrl: string | null = null;

  private readonly reusableOutputBins = new Uint8Array(512);
  private readonly reusableInputBins = new Uint8Array(128);
  private readonly reusableTimeDomain = new Float32Array(1024);

  private activeWavBuffer: AudioBuffer | null = null;
  private activeWavText = '';
  private activeWavAlignment: CharacterAlignment | null = null;
  private activeWavStartTime = 0;
  private activeWavPlaybackRate = 1.0;
  private activeWavSpeechStartSec = 0;
  private activeWavSpeechEndSec = 0;
  private wavQueue: Array<{
    buffer: AudioBuffer;
    text: string;
    alignment?: CharacterAlignment;
    playbackRate: number;
    voicePitch: number;
    speechStartSec: number;
    speechEndSec: number;
    resolve: () => void;
  }> = [];
  private activeWavResolvers = new Set<() => void>();
  private activeWavSafetyTimers = new Map<() => void, number>();
  private wavGeneration = 0;
  private prevLipRms = 0;
  private rollingPeakRms = 0.14;
  private playbackStartedAtMs = 0;
  private externalSpeaking = false;
  private playbackCooldownUntil = 0;
  private bargeInFrames = 0;
  private cachedSilenceSampleCount = 0;
  private cachedSilenceBase64 = '';
  private isSessionActive = false;
  private openingTurnHold = false;

  private onChunkCallback: PcmChunkCallback | null = null;
  private onPlaybackChangeCallback: PlaybackStateCallback | null = null;
  private onBargeInCallback: BargeInCallback | null = null;
  private voiceLock: SpeakerVoiceLock | null = null;
  private enrollmentActive = false;
  private enrollmentChunks: Float32Array[] = [];
  private enrollmentStartedAt = 0;
  private enrollmentDurationMs = 3500;
  private enrollmentProgressCb: ((progress01: number, rmsLevel: number) => void) | null =
    null;
  private enrollmentResolve: ((samples: Float32Array) => void) | null = null;

  setVoiceLock(lock: SpeakerVoiceLock | null): void {
    this.voiceLock = lock;
  }

  setCallbacks(
    onChunk: PcmChunkCallback,
    onPlaybackChange: PlaybackStateCallback,
    onBargeIn?: BargeInCallback
  ): void {
    this.onChunkCallback = onChunk;
    this.onPlaybackChangeCallback = onPlaybackChange;
    this.onBargeInCallback = onBargeIn ?? null;
  }

  setExternalSpeaking(speaking: boolean): void {
    if (this.externalSpeaking && !speaking) {
      this.playbackCooldownUntil = performance.now() + 280;
    }
    this.externalSpeaking = speaking;
    if (!speaking) {
      this.bargeInFrames = 0;
    }
  }

  setOpeningTurnHold(hold: boolean): void {
    this.openingTurnHold = hold;
    if (hold) {
      this.bargeInFrames = 0;
    }
  }

  private getSilenceChunk(sampleCount: number): string {
    if (this.cachedSilenceSampleCount !== sampleCount || !this.cachedSilenceBase64) {
      this.cachedSilenceSampleCount = sampleCount;
      this.cachedSilenceBase64 = float32ToBase64Pcm16(
        new Float32Array(sampleCount)
      );
    }
    return this.cachedSilenceBase64;
  }

  private createAudioContext(sampleRate: number): AudioContext {
    try {
      return new AudioContext({ sampleRate, latencyHint: 'interactive' });
    } catch {
      try {
        return new AudioContext({ latencyHint: 'interactive' });
      } catch {
        return new AudioContext();
      }
    }
  }

  private initOutputGraphSync(): void {
    if (!this.outputCtx || this.outputCtx.state === 'closed') {
      this.outputCtx = this.createAudioContext(OUTPUT_SAMPLE_RATE);
      this.outputCtx.onstatechange = () => {
        if (
          this.isSessionActive &&
          this.outputCtx &&
          this.outputCtx.state === 'suspended'
        ) {
          void this.outputCtx.resume().catch(() => {});
        }
      };
    }

    if (!this.outputGain) {
      this.outputGain = this.outputCtx.createGain();
      this.outputGain.gain.value = this.isSpeakerMuted ? 0 : this.outputVolume;
      this.outputGain.connect(this.outputCtx.destination);
    }

    if (!this.outputCompressor) {
      this.outputCompressor = this.outputCtx.createDynamicsCompressor();
      this.outputCompressor.threshold.value = -15;
      this.outputCompressor.knee.value = 24;
      this.outputCompressor.ratio.value = 1.75;
      this.outputCompressor.attack.value = 0.012;
      this.outputCompressor.release.value = 0.2;
      this.outputCompressor.connect(this.outputGain);
    }

    if (!this.outputAirFilter) {
      this.outputAirFilter = this.outputCtx.createBiquadFilter();
      this.outputAirFilter.type = 'highshelf';
      this.outputAirFilter.frequency.value = 7200;
      this.outputAirFilter.Q.value = 0.7;
      this.outputAirFilter.connect(this.outputCompressor);
    }

    if (!this.outputPresenceFilter) {
      this.outputPresenceFilter = this.outputCtx.createBiquadFilter();
      this.outputPresenceFilter.type = 'peaking';
      this.outputPresenceFilter.frequency.value = 2900;
      this.outputPresenceFilter.Q.value = 1.05;
      this.outputPresenceFilter.connect(this.outputAirFilter);
    }

    if (!this.outputWarmthFilter) {
      this.outputWarmthFilter = this.outputCtx.createBiquadFilter();
      this.outputWarmthFilter.type = 'lowshelf';
      this.outputWarmthFilter.frequency.value = 225;
      this.outputWarmthFilter.Q.value = 0.7;
      this.outputWarmthFilter.connect(this.outputPresenceFilter);
    }

    if (!this.outputHighpassFilter) {
      this.outputHighpassFilter = this.outputCtx.createBiquadFilter();
      this.outputHighpassFilter.type = 'highpass';
      this.outputHighpassFilter.frequency.value = this.studioClarityBoost ? 85 : 20;
      this.outputHighpassFilter.Q.value = 0.707;
      this.outputHighpassFilter.connect(this.outputWarmthFilter);
    }

    this.applyToneFilterSettings();

    if (!this.outputAnalyser) {
      this.outputAnalyser = this.outputCtx.createAnalyser();
      this.outputAnalyser.fftSize = 1024;
      this.outputAnalyser.smoothingTimeConstant = 0.14;
      this.outputAnalyser.connect(this.outputHighpassFilter);
    }
  }

  /**
   * Must be called synchronously inside a tap/click handler on iOS Safari & Android Chrome
   * before any async await (like getUserMedia or WebSocket connect), so audio playback
   * remains unlocked when MYRA replies later.
   */
  unlockAudioSync(): void {
    try {
      this.initOutputGraphSync();
      if (this.outputCtx && this.outputGain) {
        if (this.outputCtx.state === 'suspended') {
          void this.outputCtx.resume().catch(() => {});
        }
        const silentBuf = this.outputCtx.createBuffer(
          1,
          1,
          this.outputCtx.sampleRate
        );
        const silentSrc = this.outputCtx.createBufferSource();
        silentSrc.buffer = silentBuf;
        silentSrc.connect(this.outputGain);
        silentSrc.start(0);
      }
      if (!this.inputCtx || this.inputCtx.state === 'closed') {
        this.inputCtx = this.createAudioContext(TARGET_INPUT_SAMPLE_RATE);
      }
      if (this.inputCtx.state === 'suspended') {
        void this.inputCtx.resume().catch(() => {});
      }
    } catch {
      // Ignore unlock errors on restricted browsers
    }
  }

  async ensureOutputContext(): Promise<void> {
    this.initOutputGraphSync();
    if (this.outputCtx && this.outputCtx.state === 'suspended') {
      await this.outputCtx.resume();
    }
  }

  async prepareContexts(): Promise<void> {
    await this.ensureOutputContext();

    if (!this.inputCtx || this.inputCtx.state === 'closed') {
      this.inputCtx = this.createAudioContext(TARGET_INPUT_SAMPLE_RATE);
    }
    if (this.inputCtx.state === 'suspended') {
      await this.inputCtx.resume();
    }
  }

  async resumeContextsIfNeeded(): Promise<void> {
    try {
      if (this.outputCtx && this.outputCtx.state === 'suspended') {
        await this.outputCtx.resume();
      }
      if (this.inputCtx && this.inputCtx.state === 'suspended') {
        await this.inputCtx.resume();
      }
    } catch {
      // Ignore resume failures outside gesture
    }
  }

  async startMicrophone(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone access is not supported in this browser.');
    }

    this.isSessionActive = true;
    await this.prepareContexts();

    this.mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });

    if (!this.inputCtx) return;

    if (this.inputCtx.state === 'suspended') {
      await this.inputCtx.resume();
    }
    if (this.outputCtx && this.outputCtx.state === 'suspended') {
      await this.outputCtx.resume();
    }

    this.micSource = this.inputCtx.createMediaStreamSource(this.mediaStream);
    this.inputAnalyser = this.inputCtx.createAnalyser();
    this.inputAnalyser.fftSize = 256;
    this.inputAnalyser.smoothingTimeConstant = 0.72;

    this.zeroGain = this.inputCtx.createGain();
    this.zeroGain.gain.value = 0;

    this.micSource.connect(this.inputAnalyser);

    const handleFloatSamples = (rawSamples: Float32Array) => {
      if (!this.inputCtx) return;
      const resampled = downsampleFloat32(
        rawSamples,
        this.inputCtx.sampleRate,
        TARGET_INPUT_SAMPLE_RATE
      );

      // Compute frame RMS for echo/barge-in & enrollment meters
      let sumSq = 0;
      for (let i = 0; i < resampled.length; i++) {
        const s = resampled[i];
        sumSq += s * s;
      }
      const chunkRms = Math.sqrt(sumSq / Math.max(1, resampled.length));

      if (this.enrollmentActive) {
        this.enrollmentChunks.push(new Float32Array(resampled));
        const elapsed = performance.now() - this.enrollmentStartedAt;
        const progress = Math.min(1, elapsed / Math.max(500, this.enrollmentDurationMs));
        const level = Math.min(1, chunkRms * 8.5);
        this.enrollmentProgressCb?.(progress, level);
        if (this.onChunkCallback && !this.isMuted) {
          this.onChunkCallback(this.getSilenceChunk(resampled.length));
        }
        if (elapsed >= this.enrollmentDurationMs) {
          this.finishActiveMicEnrollment();
        }
        return;
      }

      if (this.isMuted || !this.onChunkCallback) return;

      if (this.openingTurnHold) {
        this.bargeInFrames = 0;
        this.onChunkCallback(this.getSilenceChunk(resampled.length));
        return;
      }

      const nowMs = performance.now();
      const speakerActive = this.isPlaying || this.externalSpeaking;
      const inEchoWindow = speakerActive || nowMs < this.playbackCooldownUntil;

      const gate =
        this.voiceLock && this.voiceLock.isLockActive()
          ? this.voiceLock.processChunk(resampled, nowMs)
          : null;

      if (inEchoWindow) {
        const isTouchDevice =
          typeof window !== 'undefined' &&
          (window.matchMedia?.('(pointer: coarse)').matches ||
            /Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
        const startupGraceMs = isTouchDevice ? 260 : 160;
        const pastStartupGrace = nowMs - this.playbackStartedAtMs > startupGraceMs;

        const speakerLevel = speakerActive ? this.getOutputMetrics() : 0.25;
        const bargeThreshold = Math.max(
          isTouchDevice ? 0.088 : 0.068,
          speakerLevel * (isTouchDevice ? 0.22 : 0.16)
        );
        const framesNeeded = isTouchDevice ? 4 : 3;
        const ownerAllowedToInterrupt = gate ? gate.ownerVerified : true;

        if (pastStartupGrace && chunkRms > bargeThreshold && ownerAllowedToInterrupt) {
          this.bargeInFrames++;
          if (this.bargeInFrames >= framesNeeded) {
            // Genuine owner speech interruption detected — cut off MYRA immediately & pass real audio
            this.bargeInFrames = 0;
            this.playbackCooldownUntil = 0;
            if (speakerActive) {
              this.onBargeInCallback?.();
            }
            this.onChunkCallback(
              float32ToBase64Pcm16(gate?.forwardSamples ?? resampled)
            );
            return;
          }
        } else {
          this.bargeInFrames = 0;
        }
        // Transmit silence during active speaker output / echo tail so MYRA cannot hear herself
        this.onChunkCallback(this.getSilenceChunk(resampled.length));
        return;
      }

      this.bargeInFrames = 0;

      if (gate) {
        if (!gate.ownerVerified || !gate.forwardSamples) {
          this.onChunkCallback(this.getSilenceChunk(resampled.length));
          return;
        }
        this.onChunkCallback(float32ToBase64Pcm16(gate.forwardSamples));
        return;
      }

      const base64 = float32ToBase64Pcm16(resampled);
      this.onChunkCallback(base64);
    };

    let workletReady = false;
    if (this.inputCtx.audioWorklet) {
      try {
        const blob = new Blob([WORKLET_PROCESSOR_CODE], {
          type: 'application/javascript',
        });
        this.workletUrl = URL.createObjectURL(blob);
        await this.inputCtx.audioWorklet.addModule(this.workletUrl);
        this.workletNode = new AudioWorkletNode(
          this.inputCtx,
          'pcm-capture-processor'
        );
        this.workletNode.port.onmessage = (event: MessageEvent<Float32Array>) => {
          handleFloatSamples(event.data);
        };
        this.micSource.connect(this.workletNode);
        this.workletNode.connect(this.zeroGain);
        this.zeroGain.connect(this.inputCtx.destination);
        workletReady = true;
      } catch {
        workletReady = false;
      }
    }

    if (!workletReady) {
      this.scriptProcessor = this.inputCtx.createScriptProcessor(2048, 1, 1);
      this.scriptProcessor.onaudioprocess = (e) => {
        const channel = e.inputBuffer.getChannelData(0);
        handleFloatSamples(new Float32Array(channel));
      };
      this.micSource.connect(this.scriptProcessor);
      this.scriptProcessor.connect(this.zeroGain);
      this.zeroGain.connect(this.inputCtx.destination);
    }
  }

  private mergeFloatChunks(chunks: Float32Array[]): Float32Array {
    const total = chunks.reduce((sum, c) => sum + c.length, 0);
    const out = new Float32Array(total);
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.length;
    }
    return out;
  }

  private finishActiveMicEnrollment(): void {
    if (!this.enrollmentActive) return;
    this.enrollmentActive = false;
    const merged = this.mergeFloatChunks(this.enrollmentChunks);
    this.enrollmentChunks = [];
    const resolve = this.enrollmentResolve;
    this.enrollmentResolve = null;
    this.enrollmentProgressCb = null;
    resolve?.(merged);
  }

  async captureVoiceEnrollmentSample(
    durationMs = 3500,
    onProgress?: (progress01: number, rmsLevel: number) => void
  ): Promise<Float32Array> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone access is not supported in this browser.');
    }

    // If live microphone is already active, capture cleanly from the existing mic pipeline
    if (this.isSessionActive && this.mediaStream && this.inputCtx) {
      if (this.enrollmentActive) {
        throw new Error('Voice sample recording is already in progress.');
      }
      if (this.inputCtx.state === 'suspended') {
        await this.inputCtx.resume().catch(() => {});
      }
      return new Promise<Float32Array>((resolve) => {
        this.enrollmentChunks = [];
        this.enrollmentDurationMs = durationMs;
        this.enrollmentStartedAt = performance.now();
        this.enrollmentProgressCb = onProgress ?? null;
        this.enrollmentResolve = resolve;
        this.enrollmentActive = true;
      });
    }

    // Otherwise open a short dedicated capture stream & close cleanly afterward
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });

    const ctx = this.createAudioContext(TARGET_INPUT_SAMPLE_RATE);
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }

    const source = ctx.createMediaStreamSource(stream);
    const processor = ctx.createScriptProcessor(2048, 1, 1);
    const silentGain = ctx.createGain();
    silentGain.gain.value = 0;

    const chunks: Float32Array[] = [];
    const startedAt = performance.now();

    return new Promise<Float32Array>((resolve) => {
      let finished = false;
      const cleanupAndResolve = () => {
        if (finished) return;
        finished = true;
        processor.onaudioprocess = null;
        try {
          source.disconnect();
          processor.disconnect();
          silentGain.disconnect();
        } catch {
          // Ignore disconnect cleanup
        }
        for (const t of stream.getTracks()) {
          t.stop();
        }
        void ctx.close().catch(() => {});
        resolve(this.mergeFloatChunks(chunks));
      };

      processor.onaudioprocess = (e) => {
        const raw = new Float32Array(e.inputBuffer.getChannelData(0));
        const resampled = downsampleFloat32(
          raw,
          ctx.sampleRate,
          TARGET_INPUT_SAMPLE_RATE
        );
        chunks.push(resampled);
        let sumSq = 0;
        for (let i = 0; i < resampled.length; i++) {
          sumSq += resampled[i] * resampled[i];
        }
        const rms = Math.sqrt(sumSq / Math.max(1, resampled.length));
        const elapsed = performance.now() - startedAt;
        onProgress?.(
          Math.min(1, elapsed / Math.max(500, durationMs)),
          Math.min(1, rms * 8.5)
        );
        if (elapsed >= durationMs) {
          cleanupAndResolve();
        }
      };

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(ctx.destination);

      window.setTimeout(cleanupAndResolve, durationMs + 450);
    });
  }

  enqueueOutputAudio(base64Pcm: string): void {
    if (!this.outputCtx || !this.outputAnalyser) return;
    if (this.outputCtx.state === 'suspended') {
      void this.outputCtx.resume();
    }

    const samples = base64ToFloat32Pcm24(base64Pcm);
    if (samples.length === 0) return;

    const buffer = this.outputCtx.createBuffer(
      1,
      samples.length,
      OUTPUT_SAMPLE_RATE
    );
    buffer.copyToChannel(new Float32Array(samples), 0);

    const source = this.outputCtx.createBufferSource();
    source.buffer = buffer;
    if (Math.abs(this.voicePitch - 1.0) > 0.01) {
      source.detune.value = Math.round(
        1200 * Math.log2(this.voicePitch) * 0.35
      );
    }
    source.connect(this.outputAnalyser);

    const now = this.outputCtx.currentTime;
    if (this.nextStartTime < now) {
      this.nextStartTime = now + 0.024;
    }

    source.start(this.nextStartTime);
    this.nextStartTime += buffer.duration;

    this.activeSources.add(source);
    if (!this.isPlaying) {
      this.isPlaying = true;
      this.playbackStartedAtMs = performance.now();
      this.onPlaybackChangeCallback?.(true);
    }

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0 && this.isPlaying) {
        this.isPlaying = false;
        this.playbackCooldownUntil = performance.now() + 280;
        this.onPlaybackChangeCallback?.(false);
      }
    };
  }

  setVoicePitch(pitch: number): void {
    this.voicePitch = Math.max(0.75, Math.min(1.25, pitch));
  }

  setVoiceToneProfile(profile: VoiceToneProfile): void {
    this.toneProfile = profile;
    this.applyToneFilterSettings();
  }

  setStudioClarityBoost(enabled: boolean): void {
    this.studioClarityBoost = enabled;
    this.applyToneFilterSettings();
  }

  private applyToneFilterSettings(): void {
    if (!this.outputPresenceFilter || !this.outputCtx) return;
    const clarityBoost = this.studioClarityBoost;
    const gainDb = !clarityBoost
      ? 0
      : this.toneProfile === 'crisp-synthetic'
        ? 2.4
        : this.toneProfile === 'calm-studio'
          ? -1.4
          : this.toneProfile === 'warm-companion'
            ? -1.2
            : -0.3;
    const freq =
      this.toneProfile === 'crisp-synthetic'
        ? 3300
        : this.toneProfile === 'calm-studio'
          ? 2550
          : this.toneProfile === 'warm-companion'
            ? 3000
            : 2800;
    const warmthDb = !clarityBoost
      ? 0
      : this.toneProfile === 'crisp-synthetic'
        ? 0.0
        : this.toneProfile === 'warm-companion'
          ? 3.1
          : this.toneProfile === 'calm-studio'
            ? 2.1
            : 2.0;
    const airDb = !clarityBoost
      ? 0
      : this.toneProfile === 'crisp-synthetic'
        ? 2.1
        : this.toneProfile === 'warm-companion'
          ? 2.2
          : this.toneProfile === 'calm-studio'
            ? 1.2
            : 1.5;

    const now = this.outputCtx.currentTime;
    if (this.outputHighpassFilter) {
      this.outputHighpassFilter.frequency.setTargetAtTime(
        clarityBoost ? 85 : 20,
        now,
        0.04
      );
    }
    this.outputPresenceFilter.frequency.setTargetAtTime(freq, now, 0.04);
    this.outputPresenceFilter.gain.setTargetAtTime(gainDb, now, 0.04);
    if (this.outputWarmthFilter) {
      this.outputWarmthFilter.gain.setTargetAtTime(warmthDb, now, 0.04);
    }
    if (this.outputAirFilter) {
      this.outputAirFilter.gain.setTargetAtTime(airDb, now, 0.04);
    }
  }

  private smoothAudioBufferEdges(buffer: AudioBuffer): AudioBuffer {
    const fadeSamples = Math.min(
      Math.floor(buffer.sampleRate * 0.008),
      Math.floor(buffer.length / 4)
    );
    if (fadeSamples <= 1) return buffer;
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < fadeSamples; i++) {
        const g = i / fadeSamples;
        data[i] *= g;
        data[data.length - 1 - i] *= g;
      }
    }
    return buffer;
  }

  private detectSpeechBoundsSec(buffer: AudioBuffer): {
    startSec: number;
    endSec: number;
  } {
    const duration = Math.max(0.05, buffer.duration);
    const pcm = buffer.getChannelData(0);
    const frameLen = Math.max(1, Math.floor(buffer.sampleRate * 0.01));
    const totalFrames = Math.floor(pcm.length / frameLen);
    if (totalFrames < 3) {
      return { startSec: 0, endSec: duration };
    }

    let peakRms = 0;
    const frameRms = new Float32Array(totalFrames);
    for (let f = 0; f < totalFrames; f++) {
      const offset = f * frameLen;
      let sumSq = 0;
      for (let i = 0; i < frameLen; i++) {
        const s = pcm[offset + i];
        sumSq += s * s;
      }
      const rms = Math.sqrt(sumSq / frameLen);
      frameRms[f] = rms;
      if (rms > peakRms) peakRms = rms;
    }

    const thresh = Math.max(0.012, peakRms * 0.08);
    let firstVoiced = 0;
    while (firstVoiced < totalFrames - 1 && frameRms[firstVoiced] < thresh) {
      firstVoiced++;
    }
    let lastVoiced = totalFrames - 1;
    while (lastVoiced > firstVoiced && frameRms[lastVoiced] < thresh) {
      lastVoiced--;
    }

    const startSec = Math.max(0, (firstVoiced * frameLen) / buffer.sampleRate - 0.015);
    const endSec = Math.min(
      duration,
      ((lastVoiced + 1) * frameLen) / buffer.sampleRate + 0.02
    );
    if (endSec - startSec < 0.06) {
      return { startSec: 0, endSec: duration };
    }
    return { startSec, endSec };
  }

  private async decodeBase64Audio(base64Audio: string): Promise<AudioBuffer> {
    await this.ensureOutputContext();
    if (!this.outputCtx || !this.outputAnalyser) {
      throw new Error('Audio output context is unavailable.');
    }

    const binary = atob(base64Audio);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    const decoded = await this.outputCtx.decodeAudioData(bytes.buffer.slice(0));
    return this.smoothAudioBufferEdges(decoded);
  }

  private pumpWavQueue(generation: number): void {
    if (
      generation !== this.wavGeneration ||
      this.activeWavBuffer ||
      this.wavQueue.length === 0 ||
      !this.outputCtx ||
      !this.outputAnalyser
    ) {
      return;
    }

    const nextItem = this.wavQueue.shift()!;
    if (this.outputCtx.state === 'suspended') {
      void this.outputCtx.resume().catch(() => {});
    }
    if (this.outputGain && !this.isSpeakerMuted) {
      this.outputGain.gain.value = this.outputVolume;
    }

    const source = this.outputCtx.createBufferSource();
    source.buffer = nextItem.buffer;
    source.playbackRate.value = Math.max(
      0.75,
      Math.min(1.35, nextItem.playbackRate)
    );
    const clampedPitch = Math.max(0.75, Math.min(1.25, nextItem.voicePitch));
    if (Math.abs(clampedPitch - 1.0) > 0.01) {
      source.detune.value = Math.round(1200 * Math.log2(clampedPitch) * 0.45);
    }
    const detuneFactor = Math.pow(2, source.detune.value / 1200);
    source.connect(this.outputAnalyser);

    this.activeWavBuffer = nextItem.buffer;
    this.activeWavText = nextItem.text;
    this.activeWavAlignment = nextItem.alignment ?? null;
    this.activeWavStartTime = this.outputCtx.currentTime;
    this.activeWavPlaybackRate = source.playbackRate.value * detuneFactor;
    this.activeWavSpeechStartSec = nextItem.speechStartSec;
    this.activeWavSpeechEndSec = nextItem.speechEndSec;
    this.prevLipRms = 0;

    this.activeSources.add(source);
    if (!this.isPlaying) {
      this.isPlaying = true;
      this.playbackStartedAtMs = performance.now();
      this.onPlaybackChangeCallback?.(true);
    }

    const resolveOnce = () => {
      const timerId = this.activeWavSafetyTimers.get(resolveOnce);
      if (timerId !== undefined) {
        window.clearTimeout(timerId);
        this.activeWavSafetyTimers.delete(resolveOnce);
      }
      if (this.activeWavResolvers.delete(resolveOnce)) {
        nextItem.resolve();
      }
    };
    this.activeWavResolvers.add(resolveOnce);
    const estDurationMs = Math.max(
      1800,
      Math.ceil((nextItem.buffer.duration / Math.max(0.5, this.activeWavPlaybackRate)) * 1000) + 1200
    );
    const safetyTimerId = window.setTimeout(() => {
      this.activeSources.delete(source);
      resolveOnce();
      if (this.activeSources.size === 0 && this.isPlaying) {
        this.isPlaying = false;
        this.prevLipRms = 0;
        this.onPlaybackChangeCallback?.(false);
      }
    }, estDurationMs);
    this.activeWavSafetyTimers.set(resolveOnce, safetyTimerId);

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeWavBuffer === nextItem.buffer) {
        this.activeWavBuffer = null;
        this.activeWavText = '';
        this.activeWavAlignment = null;
        this.activeWavSpeechStartSec = 0;
        this.activeWavSpeechEndSec = 0;
      }
      resolveOnce();

      if (generation === this.wavGeneration && this.wavQueue.length > 0) {
        this.pumpWavQueue(generation);
        return;
      }

      if (this.activeSources.size === 0 && this.isPlaying) {
        this.isPlaying = false;
        this.prevLipRms = 0;
        this.playbackCooldownUntil = performance.now() + 280;
        this.onPlaybackChangeCallback?.(false);
      }
    };

    source.start(0);
  }

  async playWavBase64(
    base64Wav: string,
    playbackRate = 1.0,
    voicePitch = this.voicePitch,
    spokenText = '',
    alignment?: CharacterAlignment
  ): Promise<void> {
    this.interruptPlayback();
    try {
      return await this.enqueueWavBase64(
        base64Wav,
        playbackRate,
        voicePitch,
        spokenText,
        alignment
      );
    } catch {
      // Fallback: play real ElevenLabs MP3 via HTML5 Audio if WebAudio decode fails
      if (this.isSpeakerMuted) return;
      const mime = base64Wav.startsWith('UklGR') ? 'audio/wav' : 'audio/mpeg';
      await new Promise<void>((resolve) => {
        const el = new Audio(`data:${mime};base64,${base64Wav}`);
        el.volume = Math.max(0, Math.min(1, this.outputVolume));
        el.playbackRate = Math.max(0.75, Math.min(1.35, playbackRate));
        if (!this.isPlaying) {
          this.isPlaying = true;
          this.playbackStartedAtMs = performance.now();
          this.onPlaybackChangeCallback?.(true);
        }
        const finish = () => {
          if (this.activeSources.size === 0 && this.isPlaying) {
            this.isPlaying = false;
            this.prevLipRms = 0;
            this.onPlaybackChangeCallback?.(false);
          }
          resolve();
        };
        el.onended = finish;
        el.onerror = finish;
        el.play().catch(finish);
      });
    }
  }

  async enqueueWavBase64(
    base64Wav: string,
    playbackRate = 1.0,
    voicePitch = this.voicePitch,
    spokenText = '',
    alignment?: CharacterAlignment
  ): Promise<void> {
    const gen = this.wavGeneration;
    const decodedBuffer = await this.decodeBase64Audio(base64Wav);
    if (gen !== this.wavGeneration) {
      return;
    }

    const bounds = this.detectSpeechBoundsSec(decodedBuffer);
    await new Promise<void>((resolve) => {
      this.wavQueue.push({
        buffer: decodedBuffer,
        text: spokenText,
        alignment,
        playbackRate,
        voicePitch,
        speechStartSec: bounds.startSec,
        speechEndSec: bounds.endSec,
        resolve,
      });
      this.pumpWavQueue(gen);
    });
  }

  interruptPlayback(): void {
    this.wavGeneration += 1;
    while (this.wavQueue.length > 0) {
      const queued = this.wavQueue.shift();
      queued?.resolve();
    }
    for (const source of this.activeSources) {
      try {
        source.onended = null;
        source.stop();
        source.disconnect();
      } catch {
        // Source may already be stopped
      }
    }
    this.activeSources.clear();
    // Always resolve any in-flight playWavBase64() promises so handovers NEVER hang
    for (const timerId of this.activeWavSafetyTimers.values()) {
      window.clearTimeout(timerId);
    }
    this.activeWavSafetyTimers.clear();
    const pendingResolvers = Array.from(this.activeWavResolvers);
    this.activeWavResolvers.clear();
    for (const resolveFn of pendingResolvers) {
      try {
        resolveFn();
      } catch {
        // Ignore resolver error
      }
    }
    this.nextStartTime = 0;
    this.activeWavBuffer = null;
    this.activeWavText = '';
    this.activeWavAlignment = null;
    this.activeWavSpeechStartSec = 0;
    this.activeWavSpeechEndSec = 0;
    this.prevLipRms = 0;
    if (this.isPlaying) {
      this.isPlaying = false;
      this.playbackCooldownUntil = performance.now() + 240;
      this.onPlaybackChangeCallback?.(false);
    }
  }

  setMuted(muted: boolean): void {
    this.isMuted = muted;
  }

  getMuted(): boolean {
    return this.isMuted;
  }

  setSpeakerMuted(muted: boolean): void {
    this.isSpeakerMuted = muted;
    this.applyOutputGain();
  }

  getSpeakerMuted(): boolean {
    return this.isSpeakerMuted;
  }

  setVolume(volume01: number): void {
    this.outputVolume = Math.max(0, Math.min(1, volume01));
    this.applyOutputGain();
  }

  getVolume(): number {
    return this.outputVolume;
  }

  private applyOutputGain(): void {
    const target = this.isSpeakerMuted ? 0 : this.outputVolume;
    if (this.outputGain && this.outputCtx) {
      this.outputGain.gain.setTargetAtTime(
        target,
        this.outputCtx.currentTime,
        0.02
      );
    }
  }

  hasActivePlayback(): boolean {
    return this.activeSources.size > 0 || this.wavQueue.length > 0;
  }

  getActiveWavText(): string {
    return this.activeWavText;
  }

  getActiveWavAlignment(): CharacterAlignment | null {
    return this.activeWavAlignment;
  }

  getActiveWavTimeSec(): number | null {
    if (!this.isPlaying || !this.activeWavBuffer || !this.outputCtx) {
      return null;
    }
    const hwLatency = this.getOutputLatencySec();
    const audibleTime = Math.max(
      0,
      this.outputCtx.currentTime - this.activeWavStartTime - hwLatency
    );
    return Math.min(
      this.activeWavBuffer.duration,
      audibleTime * this.activeWavPlaybackRate
    );
  }

  private getOutputLatencySec(): number {
    if (!this.outputCtx) return 0.015;
    const ctxWithLatency = this.outputCtx as AudioContext & {
      outputLatency?: number;
    };
    const raw =
      typeof ctxWithLatency.outputLatency === 'number' &&
      ctxWithLatency.outputLatency > 0
        ? ctxWithLatency.outputLatency
        : typeof this.outputCtx.baseLatency === 'number'
          ? this.outputCtx.baseLatency
          : 0.015;
    return Math.min(0.14, Math.max(0, raw));
  }

  getInputMetrics(bins?: Uint8Array<ArrayBuffer>): number {
    if (this.isMuted || !this.inputAnalyser) {
      if (bins) bins.fill(0);
      return 0;
    }
    const target = bins ?? this.reusableInputBins;
    this.inputAnalyser.getByteFrequencyData(target);
    let sum = 0;
    const limit = Math.min(target.length, 48);
    for (let i = 0; i < limit; i++) {
      sum += target[i];
    }
    return Math.min(1, sum / (limit * 130));
  }

  getOutputMetrics(bins?: Uint8Array<ArrayBuffer>): number {
    if (!this.outputAnalyser || !this.isPlaying) {
      if (bins) bins.fill(0);
      return 0;
    }
    const target = bins ?? this.reusableOutputBins;
    this.outputAnalyser.getByteFrequencyData(target);
    let sum = 0;
    const limit = Math.min(target.length, 64);
    for (let i = 0; i < limit; i++) {
      sum += target[i];
    }
    return Math.min(1, sum / (limit * 120));
  }

  getWavPlaybackProgress(): number | null {
    const elapsedAudio = this.getActiveWavTimeSec();
    if (elapsedAudio === null) return null;
    const speechSpan = Math.max(
      0.06,
      this.activeWavSpeechEndSec - this.activeWavSpeechStartSec
    );
    const rel = (elapsedAudio - this.activeWavSpeechStartSec) / speechSpan;
    return Math.max(0, Math.min(1, rel));
  }

  getOutputLipSyncBands(): {
    energy: number;
    jawOpen: number;
    mouthWide: number;
    mouthRound: number;
    lipClose: number;
    f1Low: number;
    f1f2Mid: number;
    f2High: number;
    fricativeHigh: number;
    zcr: number;
  } {
    if (!this.outputAnalyser || !this.isPlaying || this.isSpeakerMuted) {
      this.prevLipRms = 0;
      this.rollingPeakRms = 0.14;
      return {
        energy: 0,
        jawOpen: 0,
        mouthWide: 0,
        mouthRound: 0,
        lipClose: 0,
        f1Low: 0,
        f1f2Mid: 0,
        f2High: 0,
        fricativeHigh: 0,
        zcr: 0,
      };
    }

    // 1. If playing a decoded ElevenLabs/Gemini buffer, sample exact waveform aligned to speaker output time
    let timeRms = 0;
    let zcr = 0;
    let usedDirectPcm = false;

    if (this.activeWavBuffer && this.outputCtx) {
      const buf = this.activeWavBuffer;
      const pcm = buf.getChannelData(0);
      const hwLatency = this.getOutputLatencySec();
      const audibleSec = Math.max(
        0,
        this.outputCtx.currentTime - this.activeWavStartTime - hwLatency
      );
      const elapsedSec = audibleSec * this.activeWavPlaybackRate;
      const centerSample = Math.floor(elapsedSec * buf.sampleRate);
      if (centerSample >= 0 && centerSample < pcm.length) {
        usedDirectPcm = true;
        const halfWin = Math.min(440, Math.floor(buf.sampleRate * 0.012));
        const start = Math.max(0, centerSample - halfWin);
        const end = Math.min(pcm.length, centerSample + halfWin);
        const count = Math.max(1, end - start);
        let sumSq = 0;
        let crossings = 0;
        let prevS = pcm[start] ?? 0;
        for (let i = start; i < end; i++) {
          const s = pcm[i];
          sumSq += s * s;
          if ((s >= 0 && prevS < 0) || (s < 0 && prevS >= 0)) {
            crossings++;
          }
          prevS = s;
        }
        timeRms = Math.sqrt(sumSq / count);
        zcr = crossings / count;
      }
    }

    if (!usedDirectPcm) {
      this.outputAnalyser.getFloatTimeDomainData(this.reusableTimeDomain);
      let sumSq = 0;
      let crossings = 0;
      let prevS = this.reusableTimeDomain[0] ?? 0;
      for (let i = 0; i < this.reusableTimeDomain.length; i++) {
        const s = this.reusableTimeDomain[i];
        sumSq += s * s;
        if ((s >= 0 && prevS < 0) || (s < 0 && prevS >= 0)) {
          crossings++;
        }
        prevS = s;
      }
      timeRms = Math.sqrt(sumSq / this.reusableTimeDomain.length);
      zcr = crossings / this.reusableTimeDomain.length;
    }

    const bins = this.reusableOutputBins;
    this.outputAnalyser.getByteFrequencyData(bins);

    // Frequency-aware FFT bin computation adapting to actual AudioContext sampleRate
    const sampleRate = this.outputCtx?.sampleRate || 24000;
    const hzPerBin = sampleRate / (this.outputAnalyser.fftSize || 256);
    const binOf = (hz: number) => Math.max(1, Math.min(bins.length - 1, Math.round(hz / hzPerBin)));

    const avgBand = (minHz: number, maxHz: number, normDiv: number) => {
      const b0 = binOf(minHz);
      const b1 = Math.max(b0, binOf(maxHz));
      let sum = 0;
      for (let i = b0; i <= b1; i++) sum += bins[i];
      return Math.min(1, sum / ((b1 - b0 + 1) * normDiv));
    };

    // F1 jaw vowel band (~180Hz - 750Hz)
    const f1Low = avgBand(180, 750, 142);
    // F1/F2 transition (~750Hz - 1800Hz -> A vs O vs E)
    const f1f2Mid = avgBand(750, 1800, 118);
    // F2 front-vowel / smiling formant (~1800Hz - 3400Hz -> I/E vs rounded O/U)
    const f2High = avgBand(1800, 3400, 96);
    // Fricative / sibilant band (~3400Hz - 8000Hz -> F/V/S/SH/TH)
    const fricativeHigh = avgBand(3400, 8000, 78);

    const low = f1Low;
    const mid = Math.min(1, f1f2Mid * 0.65 + f2High * 0.35);
    const high = Math.min(1, f2High * 0.45 + fricativeHigh * 0.65);

    // Adaptive rolling-peak normalization with responsive syllable articulation & crisp silence gating
    const noiseFloor = 0.012;
    this.rollingPeakRms = Math.max(0.085, this.rollingPeakRms * 0.992, timeRms);
    const dynamicSpan = Math.max(0.085, this.rollingPeakRms - noiseFloor);
    const normalizedAmp = Math.min(
      1,
      Math.max(0, (timeRms - noiseFloor) / dynamicSpan)
    );
    const gatedAmp = Math.pow(normalizedAmp, 0.78);
    const rmsDelta = normalizedAmp - this.prevLipRms;
    this.prevLipRms = normalizedAmp;

    const energy =
      gatedAmp < 0.03
        ? 0
        : Math.min(
            1,
            gatedAmp * 0.78 + (low * 0.5 + mid * 0.35 + high * 0.15) * 0.22
          );

    if (energy < 0.03) {
      return {
        energy: 0,
        jawOpen: 0,
        mouthWide: 0,
        mouthRound: 0,
        lipClose: 0.2,
        f1Low: 0,
        f1f2Mid: 0,
        f2High: 0,
        fricativeHigh: 0,
        zcr: 0,
      };
    }

    // Voiced open vowel vs fricative/consonant damping
    const isFricative = zcr > 0.22 || fricativeHigh > f1Low * 1.1;
    const jawRaw = gatedAmp * (isFricative ? 0.3 : 0.92) + f1Low * 0.2;
    const jawOpen = Math.min(1, jawRaw);

    const mouthWide = Math.min(
      1,
      f2High * 0.68 + f1f2Mid * 0.26 + (isFricative ? 0.16 : 0)
    );
    const mouthRound = Math.min(
      1,
      Math.max(0, f1Low * 0.88 - f2High * 0.48 - fricativeHigh * 0.24)
    );

    // Brief gentle lip closure right at quiet inter-syllable dips or pre-vowel plosive onsets
    const lipClose =
      rmsDelta < -0.15 && gatedAmp < 0.26
        ? 0.64
        : 0;

    return {
      energy,
      jawOpen,
      mouthWide,
      mouthRound,
      lipClose,
      f1Low,
      f1f2Mid,
      f2High,
      fricativeHigh,
      zcr,
    };
  }

  playChime(kind: 'connect' | 'disconnect' | 'timer' | 'action' | 'wake'): void {
    if (this.isSpeakerMuted) return;
    const ctx = this.outputCtx;
    if (!ctx || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const playTone = (
      freq: number,
      start: number,
      duration: number,
      gainPeak: number
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.035);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain);
      gain.connect(this.outputGain ?? ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.03);
    };

    if (kind === 'wake') {
      // Soft ascending futuristic crystalline wake-up arpeggio
      playTone(523.25, now, 0.34, 0.045);
      playTone(659.25, now + 0.08, 0.38, 0.05);
      playTone(783.99, now + 0.16, 0.44, 0.052);
      playTone(1046.5, now + 0.25, 0.52, 0.04);
    } else if (kind === 'connect') {
      playTone(523.25, now, 0.16, 0.055);
      playTone(659.25, now + 0.08, 0.22, 0.065);
    } else if (kind === 'disconnect') {
      playTone(587.33, now, 0.14, 0.045);
      playTone(392.0, now + 0.08, 0.2, 0.045);
    } else if (kind === 'timer') {
      playTone(880, now, 0.18, 0.07);
      playTone(1046.5, now + 0.18, 0.24, 0.08);
      playTone(880, now + 0.44, 0.2, 0.07);
    } else {
      playTone(740, now, 0.12, 0.035);
    }
  }

  playWakeChime(): void {
    if (this.isSpeakerMuted) return;
    this.unlockAudioSync();
    const ctx = this.outputCtx;
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(() => this.playChime('wake'))
        .catch(() => {});
      return;
    }
    this.playChime('wake');
  }

  async stop(): Promise<void> {
    this.isSessionActive = false;
    this.interruptPlayback();

    if (this.workletNode) {
      try {
        this.workletNode.port.onmessage = null;
        this.workletNode.disconnect();
      } catch {
        // Ignore cleanup errors
      }
      this.workletNode = null;
    }

    if (this.workletUrl) {
      URL.revokeObjectURL(this.workletUrl);
      this.workletUrl = null;
    }

    if (this.scriptProcessor) {
      try {
        this.scriptProcessor.onaudioprocess = null;
        this.scriptProcessor.disconnect();
      } catch {
        // Ignore cleanup errors
      }
      this.scriptProcessor = null;
    }

    if (this.micSource) {
      try {
        this.micSource.disconnect();
      } catch {
        // Ignore cleanup errors
      }
      this.micSource = null;
    }

    if (this.zeroGain) {
      try {
        this.zeroGain.disconnect();
      } catch {
        // Ignore cleanup errors
      }
      this.zeroGain = null;
    }

    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.stop();
      }
      this.mediaStream = null;
    }

    if (this.inputCtx && this.inputCtx.state !== 'closed') {
      await this.inputCtx.close().catch(() => {});
    }
    this.inputCtx = null;
    this.inputAnalyser = null;

    if (this.outputCtx && this.outputCtx.state !== 'closed') {
      await this.outputCtx.close().catch(() => {});
    }
    this.outputCtx = null;
    this.outputAnalyser = null;
    this.outputHighpassFilter = null;
    this.outputWarmthFilter = null;
    this.outputAirFilter = null;
    this.outputPresenceFilter = null;
    this.outputCompressor = null;
    this.outputGain = null;
    this.isMuted = false;
    this.openingTurnHold = false;
  }
}
