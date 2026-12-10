import type { VoiceToneProfile } from '../types/assistant';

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
  private outputPresenceFilter: BiquadFilterNode | null = null;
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
  private toneProfile: VoiceToneProfile = 'balanced-ai';
  private workletUrl: string | null = null;

  private readonly reusableOutputBins = new Uint8Array(128);
  private readonly reusableInputBins = new Uint8Array(128);
  private readonly reusableTimeDomain = new Float32Array(256);

  private activeWavBuffer: AudioBuffer | null = null;
  private activeWavStartTime = 0;
  private activeWavPlaybackRate = 1.0;
  private prevLipRms = 0;
  private externalSpeaking = false;
  private playbackCooldownUntil = 0;
  private bargeInFrames = 0;
  private cachedSilenceSampleCount = 0;
  private cachedSilenceBase64 = '';

  private onChunkCallback: PcmChunkCallback | null = null;
  private onPlaybackChangeCallback: PlaybackStateCallback | null = null;
  private onBargeInCallback: BargeInCallback | null = null;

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
      return new AudioContext({ sampleRate });
    } catch {
      return new AudioContext();
    }
  }

  async ensureOutputContext(): Promise<void> {
    if (!this.outputCtx || this.outputCtx.state === 'closed') {
      this.outputCtx = this.createAudioContext(OUTPUT_SAMPLE_RATE);
    }
    if (this.outputCtx.state === 'suspended') {
      await this.outputCtx.resume();
    }

    if (!this.outputGain) {
      this.outputGain = this.outputCtx.createGain();
      this.outputGain.gain.value = this.isSpeakerMuted ? 0 : this.outputVolume;
      this.outputGain.connect(this.outputCtx.destination);
    }

    if (!this.outputCompressor) {
      this.outputCompressor = this.outputCtx.createDynamicsCompressor();
      this.outputCompressor.threshold.value = -22;
      this.outputCompressor.knee.value = 16;
      this.outputCompressor.ratio.value = 4.0;
      this.outputCompressor.attack.value = 0.003;
      this.outputCompressor.release.value = 0.12;
      this.outputCompressor.connect(this.outputGain);
    }

    if (!this.outputPresenceFilter) {
      this.outputPresenceFilter = this.outputCtx.createBiquadFilter();
      this.outputPresenceFilter.type = 'peaking';
      this.outputPresenceFilter.frequency.value = 2800;
      this.outputPresenceFilter.Q.value = 1.2;
      this.applyToneFilterSettings();
      this.outputPresenceFilter.connect(this.outputCompressor);
    }

    if (!this.outputAnalyser) {
      this.outputAnalyser = this.outputCtx.createAnalyser();
      this.outputAnalyser.fftSize = 256;
      this.outputAnalyser.smoothingTimeConstant = 0.24;
      this.outputAnalyser.connect(this.outputPresenceFilter);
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

  async startMicrophone(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone access is not supported in this browser.');
    }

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
      if (this.isMuted || !this.inputCtx || !this.onChunkCallback) return;
      const resampled = downsampleFloat32(
        rawSamples,
        this.inputCtx.sampleRate,
        TARGET_INPUT_SAMPLE_RATE
      );

      // Compute frame RMS to guard against MYRA's speaker playback leaking into the mic
      let sumSq = 0;
      for (let i = 0; i < resampled.length; i++) {
        const s = resampled[i];
        sumSq += s * s;
      }
      const chunkRms = Math.sqrt(sumSq / Math.max(1, resampled.length));

      const nowMs = performance.now();
      const speakerActive = this.isPlaying || this.externalSpeaking;
      const inEchoWindow = speakerActive || nowMs < this.playbackCooldownUntil;

      if (inEchoWindow) {
        const speakerLevel = speakerActive ? this.getOutputMetrics() : 0.25;
        const bargeThreshold = Math.max(0.068, speakerLevel * 0.16);
        if (chunkRms > bargeThreshold) {
          this.bargeInFrames++;
          if (this.bargeInFrames >= 2) {
            // Genuine user speech interruption detected — cut off MYRA immediately & pass real audio
            this.bargeInFrames = 0;
            this.playbackCooldownUntil = 0;
            if (speakerActive) {
              this.onBargeInCallback?.();
            }
            this.onChunkCallback(float32ToBase64Pcm16(resampled));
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
      this.nextStartTime = now + 0.035;
    }

    source.start(this.nextStartTime);
    this.nextStartTime += buffer.duration;

    this.activeSources.add(source);
    if (!this.isPlaying) {
      this.isPlaying = true;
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

  private applyToneFilterSettings(): void {
    if (!this.outputPresenceFilter || !this.outputCtx) return;
    const gainDb =
      this.toneProfile === 'crisp-synthetic'
        ? 2.8
        : this.toneProfile === 'calm-studio'
          ? -1.6
          : this.toneProfile === 'warm-companion'
            ? -0.4
            : 1.0;
    const freq =
      this.toneProfile === 'crisp-synthetic'
        ? 3400
        : this.toneProfile === 'calm-studio'
          ? 2400
          : 2900;
    this.outputPresenceFilter.frequency.setTargetAtTime(
      freq,
      this.outputCtx.currentTime,
      0.04
    );
    this.outputPresenceFilter.gain.setTargetAtTime(
      gainDb,
      this.outputCtx.currentTime,
      0.04
    );
  }

  async playWavBase64(
    base64Wav: string,
    playbackRate = 1.0,
    voicePitch = this.voicePitch
  ): Promise<void> {
    await this.ensureOutputContext();
    if (!this.outputCtx || !this.outputAnalyser) {
      throw new Error('Audio output context is unavailable.');
    }

    this.interruptPlayback();

    const binary = atob(base64Wav);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    const decodedBuffer = await this.outputCtx.decodeAudioData(
      bytes.buffer.slice(0)
    );

    const source = this.outputCtx.createBufferSource();
    source.buffer = decodedBuffer;
    source.playbackRate.value = Math.max(0.75, Math.min(1.35, playbackRate));
    const clampedPitch = Math.max(0.75, Math.min(1.25, voicePitch));
    if (Math.abs(clampedPitch - 1.0) > 0.01) {
      source.detune.value = Math.round(1200 * Math.log2(clampedPitch) * 0.45);
    }
    source.connect(this.outputAnalyser);

    this.activeWavBuffer = decodedBuffer;
    this.activeWavStartTime = this.outputCtx.currentTime;
    this.activeWavPlaybackRate = source.playbackRate.value;
    this.prevLipRms = 0;

    this.activeSources.add(source);
    this.isPlaying = true;
    this.onPlaybackChangeCallback?.(true);

    await new Promise<void>((resolve) => {
      source.onended = () => {
        this.activeSources.delete(source);
        if (this.activeSources.size === 0 && this.isPlaying) {
          this.isPlaying = false;
          this.activeWavBuffer = null;
          this.prevLipRms = 0;
          this.playbackCooldownUntil = performance.now() + 280;
          this.onPlaybackChangeCallback?.(false);
        }
        resolve();
      };
      source.start(0);
    });
  }

  interruptPlayback(): void {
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
    this.nextStartTime = 0;
    this.activeWavBuffer = null;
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
    return this.activeSources.size > 0;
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
    const limit = Math.min(target.length, 48);
    for (let i = 0; i < limit; i++) {
      sum += target[i];
    }
    return Math.min(1, sum / (limit * 120));
  }

  getWavPlaybackProgress(): number | null {
    if (!this.isPlaying || !this.activeWavBuffer || !this.outputCtx) {
      return null;
    }
    const elapsedAudio =
      (this.outputCtx.currentTime - this.activeWavStartTime) *
      this.activeWavPlaybackRate;
    const duration = Math.max(0.05, this.activeWavBuffer.duration);
    return Math.max(0, Math.min(1, elapsedAudio / duration));
  }

  getOutputLipSyncBands(): {
    energy: number;
    jawOpen: number;
    mouthWide: number;
    mouthRound: number;
    lipClose: number;
  } {
    if (!this.outputAnalyser || !this.isPlaying) {
      this.prevLipRms = 0;
      return { energy: 0, jawOpen: 0, mouthWide: 0, mouthRound: 0, lipClose: 0 };
    }

    // 1. If playing a decoded ElevenLabs/Gemini WAV buffer, sample exact waveform + 18ms visual lookahead
    let timeRms = 0;
    let zcr = 0;
    let usedDirectPcm = false;

    if (this.activeWavBuffer && this.outputCtx) {
      const buf = this.activeWavBuffer;
      const pcm = buf.getChannelData(0);
      const elapsedSec =
        (this.outputCtx.currentTime - this.activeWavStartTime + 0.018) *
        this.activeWavPlaybackRate;
      const centerSample = Math.floor(elapsedSec * buf.sampleRate);
      if (centerSample >= 0 && centerSample < pcm.length) {
        usedDirectPcm = true;
        const halfWin = Math.min(480, Math.floor(buf.sampleRate * 0.014));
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

    // 24kHz / 256 FFT => ~93.75Hz per bin
    // F1 jaw vowel band (~185Hz - 850Hz)
    let lowSum = 0;
    for (let i = 2; i <= 9; i++) lowSum += bins[i];
    const low = Math.min(1, lowSum / (8 * 145));

    // F2 front-vowel / bright formant band (~930Hz - 2350Hz)
    let midSum = 0;
    for (let i = 10; i <= 25; i++) midSum += bins[i];
    const mid = Math.min(1, midSum / (16 * 115));

    // High fricative/sibilant consonant band (~2400Hz - 5200Hz)
    let highSum = 0;
    for (let i = 26; i <= 54; i++) highSum += bins[i];
    const high = Math.min(1, highSum / (29 * 85));

    // Dynamic syllable noise-gate: crisp closure during word pauses & stop gaps
    const normalizedAmp = Math.min(1, Math.max(0, (timeRms - 0.018) / 0.145));
    const gatedAmp = Math.pow(normalizedAmp, 0.78);
    const rmsDelta = normalizedAmp - this.prevLipRms;
    this.prevLipRms = normalizedAmp;

    const energy = Math.min(1, gatedAmp * 0.68 + (low * 0.5 + mid * 0.35 + high * 0.15) * 0.32);

    // Voiced open vowel vs fricative/consonant damping
    const isFricative = zcr > 0.22 || high > low * 1.15;
    const jawRaw = gatedAmp * (isFricative ? 0.38 : 1.0) + low * 0.25;
    const jawOpen = gatedAmp < 0.04 ? 0 : Math.min(1, jawRaw);

    const mouthWide =
      gatedAmp < 0.04
        ? 0
        : Math.min(1, mid * 0.72 + high * 0.42 + (isFricative ? 0.22 : 0));
    const mouthRound =
      gatedAmp < 0.05
        ? 0
        : Math.min(1, Math.max(0, low * 0.92 - mid * 0.42 - high * 0.25));

    // Brief gentle lip closure right at quiet inter-syllable dips or pre-vowel plosive onsets
    const lipClose =
      gatedAmp < 0.045
        ? 0.35
        : rmsDelta < -0.18 && gatedAmp < 0.24
          ? 0.65
          : 0;

    return { energy, jawOpen, mouthWide, mouthRound, lipClose };
  }

  playChime(kind: 'connect' | 'disconnect' | 'timer' | 'action'): void {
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
      gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain);
      gain.connect(this.outputGain ?? ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    };

    if (kind === 'connect') {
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

  async stop(): Promise<void> {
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
    this.outputPresenceFilter = null;
    this.outputCompressor = null;
    this.outputGain = null;
    this.isMuted = false;
  }
}
