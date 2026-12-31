/**
 * Real Microphone Double-Clap Detector using Web Audio API.
 *
 * Acoustic discrimination (prevents ordinary speech, music, fans, and low thuds):
 *  - High-pass / bandpass filtered envelope (1.1 kHz – 5.5 kHz where hand claps peak).
 *  - High crest factor (peak / RMS >= 2.6) — claps are sharp transients unlike vowels/music.
 *  - Adaptive background noise floor (EMA) so quiet and moderately noisy rooms both work.
 *  - Sharp attack + fast decay verification (energy drops sharply within ~130ms).
 *  - Debounce (150ms) to ignore room echo of a single clap.
 *  - Double-clap timing window (180ms – 650ms).
 *  - Cooldown (2200ms) after triggering Wake / Sleep to prevent double toggles.
 *  - Self-speech suppression callback so MYRA's own voice never triggers a clap.
 */

export type ClapMicPermission = 'idle' | 'requesting' | 'granted' | 'denied' | 'error';

export interface ClapFrameMetrics {
  peak: number;
  rms: number;
  bandPeak: number;
  bandRms: number;
  crestFactor: number;
  bandRatio: number;
  /** Optional high-frequency (>4.4 kHz) energy used to reject laptop keyboard typing clicks. */
  highPeak?: number;
}

export type ClapSensitivity = 'high' | 'balanced' | 'strict';

export interface ClapClassifierConfig {
  minPeak: number;
  minBandPeak: number;
  minCrestFactor: number;
  minBandRatio: number;
  /** Rejects sharp clicks where >4.4 kHz energy dominates over 1.1–4 kHz hand-clap resonance. */
  maxHighToBandRatio: number;
  noiseMultiplier: number;
  decayRatioMax: number;
  debounceMs: number;
  doubleMinMs: number;
  doubleMaxMs: number;
  cooldownMs: number;
}

export const DEFAULT_CLAP_CONFIG: ClapClassifierConfig = {
  minPeak: 0.24,
  minBandPeak: 0.16,
  minCrestFactor: 2.6,
  minBandRatio: 0.42,
  maxHighToBandRatio: 1.35,
  noiseMultiplier: 4.0,
  decayRatioMax: 0.58,
  debounceMs: 150,
  doubleMinMs: 180,
  doubleMaxMs: 700,
  cooldownMs: 2200,
};

/**
 * Pure acoustic classifier for unit-testing & runtime use.
 * Returns true if the current audio frame looks like a sharp hand-clap impulse.
 */
export function isClapImpulse(
  m: ClapFrameMetrics,
  noiseFloor: number,
  cfg: ClapClassifierConfig = DEFAULT_CLAP_CONFIG
): boolean {
  const adaptiveThreshold = Math.max(cfg.minPeak, noiseFloor * cfg.noiseMultiplier);
  if (m.peak < adaptiveThreshold) return false;
  if (m.bandPeak < cfg.minBandPeak) return false;
  if (m.crestFactor < cfg.minCrestFactor) return false;
  if (m.bandRatio < cfg.minBandRatio) return false;
  // Reject sharp laptop keyboard key clicks dominated by ultra-high frequencies (>4.4 kHz)
  if (
    typeof m.highPeak === 'number' &&
    m.bandPeak > 0.0001 &&
    m.highPeak / m.bandPeak > cfg.maxHighToBandRatio
  ) {
    return false;
  }
  return true;
}

export interface ClapDetectorCallbacks {
  onFirstClap?: () => void;
  onDoubleClap: () => void;
  onStateChange?: (state: ClapDetectorSnapshot) => void;
  isSuppressed?: () => boolean;
}

export interface ClapDetectorSnapshot {
  enabled: boolean;
  listening: boolean;
  permission: ClapMicPermission;
  clapProgress: 0 | 1 | 2;
  error: string | null;
  lastClapAt: number | null;
}

/**
 * Stateful timing & decay tracker (separated from Web Audio for deterministic testing).
 */
export class DoubleClapStateMachine {
  private cfg: ClapClassifierConfig;
  private noiseFloor = 0.018;
  private pendingPeakAt: number | null = null;
  private pendingPeakAmp = 0;
  private verifiedClapAt: number | null = null;
  private lastConfirmedClapAt = 0;
  private cooldownUntil = 0;

  constructor(cfg: ClapClassifierConfig = DEFAULT_CLAP_CONFIG) {
    this.cfg = { ...cfg };
  }

  getConfig(): ClapClassifierConfig {
    return { ...this.cfg };
  }

  updateConfig(partial: Partial<ClapClassifierConfig>): void {
    this.cfg = { ...this.cfg, ...partial };
  }

  reset(): void {
    this.pendingPeakAt = null;
    this.pendingPeakAmp = 0;
    this.verifiedClapAt = null;
    this.lastConfirmedClapAt = 0;
    this.cooldownUntil = 0;
  }

  /**
   * Feeds a frame sampled at `nowMs`.
   * Returns `'first_clap'`, `'double_clap'`, or `null`.
   */
  process(
    metrics: ClapFrameMetrics,
    nowMs: number,
    suppressed = false
  ): 'first_clap' | 'double_clap' | null {
    // Expire pending first clap if outside double-clap window
    if (this.verifiedClapAt !== null && nowMs - this.verifiedClapAt > this.cfg.doubleMaxMs) {
      this.verifiedClapAt = null;
    }

    if (suppressed || nowMs < this.cooldownUntil) {
      this.pendingPeakAt = null;
      return null;
    }

    // 1. If we saw a sharp spike recently, verify fast acoustic decay (rejects sustained speech/music!)
    if (this.pendingPeakAt !== null) {
      const elapsed = nowMs - this.pendingPeakAt;
      if (elapsed >= 70) {
        const decayed = metrics.bandRms <= this.pendingPeakAmp * this.cfg.decayRatioMax;
        const peakTime = this.pendingPeakAt;
        this.pendingPeakAt = null;
        this.pendingPeakAmp = 0;

        if (decayed) {
          if (peakTime - this.lastConfirmedClapAt < this.cfg.debounceMs) {
            return null;
          }
          this.lastConfirmedClapAt = peakTime;

          if (this.verifiedClapAt !== null) {
            const gap = peakTime - this.verifiedClapAt;
            if (gap >= this.cfg.doubleMinMs && gap <= this.cfg.doubleMaxMs) {
              this.verifiedClapAt = null;
              this.cooldownUntil = nowMs + this.cfg.cooldownMs;
              return 'double_clap';
            }
          }

          this.verifiedClapAt = peakTime;
          return 'first_clap';
        }
        // Did not decay quickly -> likely speech vowel or steady loud sound; ignore.
      }
      return null;
    }

    // 2. Check for a fresh clap-like impulse spike
    if (isClapImpulse(metrics, this.noiseFloor, this.cfg)) {
      if (nowMs - this.lastConfirmedClapAt >= this.cfg.debounceMs) {
        this.pendingPeakAt = nowMs;
        this.pendingPeakAmp = Math.max(metrics.bandPeak, metrics.peak * 0.6);
      }
      return null;
    }

    // 3. Slowly adapt ambient noise floor when quiet
    const clampedRms = Math.min(metrics.rms, 0.25);
    const rate = clampedRms < this.noiseFloor ? 0.08 : 0.015;
    this.noiseFloor = Math.max(0.01, Math.min(0.18, this.noiseFloor + (clampedRms - this.noiseFloor) * rate));
    return null;
  }
}

export class ClapDetector {
  private callbacks: ClapDetectorCallbacks;
  private stateMachine = new DoubleClapStateMachine();
  private audioContext: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private rawAnalyser: AnalyserNode | null = null;
  private bandFilter: BiquadFilterNode | null = null;
  private bandAnalyser: AnalyserNode | null = null;
  private highFilter: BiquadFilterNode | null = null;
  private highAnalyser: AnalyserNode | null = null;
  private rawSamples = new Float32Array(512);
  private bandSamples = new Float32Array(512);
  private highSamples = new Float32Array(512);
  private pollTimerId: number | null = null;
  private clapResetTimerId: number | null = null;

  private snapshot: ClapDetectorSnapshot = {
    enabled: false,
    listening: false,
    permission: 'idle',
    clapProgress: 0,
    error: null,
    lastClapAt: null,
  };

  constructor(callbacks: ClapDetectorCallbacks) {
    this.callbacks = callbacks;
  }

  getSnapshot(): ClapDetectorSnapshot {
    return { ...this.snapshot };
  }

  setDoubleClapWindow(minMs: number, maxMs: number): void {
    const safeMin = Math.max(120, Math.min(400, minMs));
    const safeMax = Math.max(safeMin + 200, Math.min(1400, maxMs));
    this.stateMachine.updateConfig({ doubleMinMs: safeMin, doubleMaxMs: safeMax });
  }

  setSensitivity(level: ClapSensitivity): void {
    if (level === 'high') {
      this.stateMachine.updateConfig({ minPeak: 0.18, minBandPeak: 0.12, noiseMultiplier: 3.4 });
    } else if (level === 'strict') {
      this.stateMachine.updateConfig({ minPeak: 0.3, minBandPeak: 0.21, noiseMultiplier: 4.8 });
    } else {
      this.stateMachine.updateConfig({
        minPeak: DEFAULT_CLAP_CONFIG.minPeak,
        minBandPeak: DEFAULT_CLAP_CONFIG.minBandPeak,
        noiseMultiplier: DEFAULT_CLAP_CONFIG.noiseMultiplier,
      });
    }
  }

  private emit(partial: Partial<ClapDetectorSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...partial };
    this.callbacks.onStateChange?.(this.getSnapshot());
  }

  async enable(): Promise<boolean> {
    if (this.snapshot.enabled && this.snapshot.listening) return true;

    if (
      typeof window === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      this.emit({
        enabled: false,
        listening: false,
        permission: 'error',
        error: 'Microphone access is not supported in this browser.',
      });
      return false;
    }

    this.emit({ permission: 'requesting', error: null });

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: false, // Keep sharp clap transients intact
          autoGainControl: false,
        },
      });

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }

      const source = ctx.createMediaStreamSource(stream);
      const rawAnalyser = ctx.createAnalyser();
      rawAnalyser.fftSize = 512;
      rawAnalyser.smoothingTimeConstant = 0.0;

      // Bandpass centered on classic hand-clap resonance (~2.3 kHz)
      const bandFilter = ctx.createBiquadFilter();
      bandFilter.type = 'bandpass';
      bandFilter.frequency.value = 2300;
      bandFilter.Q.value = 0.9;

      const bandAnalyser = ctx.createAnalyser();
      bandAnalyser.fftSize = 512;
      bandAnalyser.smoothingTimeConstant = 0.0;

      // High-pass (>4.4 kHz) to spot and reject sharp laptop keyboard clicks
      const highFilter = ctx.createBiquadFilter();
      highFilter.type = 'highpass';
      highFilter.frequency.value = 4400;
      highFilter.Q.value = 0.7;

      const highAnalyser = ctx.createAnalyser();
      highAnalyser.fftSize = 512;
      highAnalyser.smoothingTimeConstant = 0.0;

      source.connect(rawAnalyser);
      source.connect(bandFilter);
      bandFilter.connect(bandAnalyser);
      source.connect(highFilter);
      highFilter.connect(highAnalyser);

      this.mediaStream = stream;
      this.audioContext = ctx;
      this.sourceNode = source;
      this.rawAnalyser = rawAnalyser;
      this.bandFilter = bandFilter;
      this.bandAnalyser = bandAnalyser;
      this.highFilter = highFilter;
      this.highAnalyser = highAnalyser;
      this.stateMachine.reset();

      // Lightweight 25ms polling (~40 Hz) — zero GPU cost, crisp impulse capture
      this.pollTimerId = window.setInterval(() => this.sampleFrame(), 25);

      this.emit({
        enabled: true,
        listening: true,
        permission: 'granted',
        clapProgress: 0,
        error: null,
      });
      return true;
    } catch (err) {
      const denied =
        err instanceof DOMException &&
        (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError');
      this.disable();
      this.emit({
        enabled: false,
        listening: false,
        permission: denied ? 'denied' : 'error',
        error: denied
          ? 'Microphone permission denied. Allow mic access to use Double-Clap Wake.'
          : err instanceof Error
            ? err.message
            : 'Unable to start microphone clap detector.',
      });
      return false;
    }
  }

  private sampleFrame(): void {
    if (!this.rawAnalyser || !this.bandAnalyser) return;
    if (this.audioContext?.state === 'suspended') {
      void this.audioContext.resume().catch(() => {});
      return;
    }

    this.rawAnalyser.getFloatTimeDomainData(this.rawSamples);
    this.bandAnalyser.getFloatTimeDomainData(this.bandSamples);

    let peak = 0;
    let sumSq = 0;
    for (let i = 0; i < this.rawSamples.length; i++) {
      const v = Math.abs(this.rawSamples[i]);
      if (v > peak) peak = v;
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / this.rawSamples.length);

    let bandPeak = 0;
    let bandSumSq = 0;
    for (let i = 0; i < this.bandSamples.length; i++) {
      const v = Math.abs(this.bandSamples[i]);
      if (v > bandPeak) bandPeak = v;
      bandSumSq += v * v;
    }
    const bandRms = Math.sqrt(bandSumSq / this.bandSamples.length);

    let highPeak = 0;
    if (this.highAnalyser) {
      this.highAnalyser.getFloatTimeDomainData(this.highSamples);
      for (let i = 0; i < this.highSamples.length; i++) {
        const v = Math.abs(this.highSamples[i]);
        if (v > highPeak) highPeak = v;
      }
    }

    const metrics: ClapFrameMetrics = {
      peak,
      rms,
      bandPeak,
      bandRms,
      crestFactor: rms > 0.0001 ? peak / rms : 0,
      bandRatio: peak > 0.0001 ? bandPeak / peak : 0,
      highPeak,
    };

    const suppressed = Boolean(this.callbacks.isSuppressed?.());
    const outcome = this.stateMachine.process(metrics, performance.now(), suppressed);

    if (outcome === 'first_clap') {
      if (this.clapResetTimerId !== null) window.clearTimeout(this.clapResetTimerId);
      this.emit({ clapProgress: 1, lastClapAt: Date.now() });
      this.callbacks.onFirstClap?.();
      const maxWindow = this.stateMachine.getConfig().doubleMaxMs;
      this.clapResetTimerId = window.setTimeout(() => {
        if (this.snapshot.clapProgress === 1) {
          this.emit({ clapProgress: 0 });
        }
      }, maxWindow + 100);
    } else if (outcome === 'double_clap') {
      if (this.clapResetTimerId !== null) window.clearTimeout(this.clapResetTimerId);
      this.emit({ clapProgress: 2, lastClapAt: Date.now() });
      this.callbacks.onDoubleClap();
      this.clapResetTimerId = window.setTimeout(() => {
        this.emit({ clapProgress: 0 });
      }, 900);
    }
  }

  disable(): void {
    if (this.pollTimerId !== null) {
      window.clearInterval(this.pollTimerId);
      this.pollTimerId = null;
    }
    if (this.clapResetTimerId !== null) {
      window.clearTimeout(this.clapResetTimerId);
      this.clapResetTimerId = null;
    }
    try {
      this.sourceNode?.disconnect();
      this.bandFilter?.disconnect();
      this.highFilter?.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    this.sourceNode = null;
    this.bandFilter = null;
    this.highFilter = null;
    this.rawAnalyser = null;
    this.bandAnalyser = null;
    this.highAnalyser = null;

    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      }
      this.mediaStream = null;
    }

    if (this.audioContext) {
      void this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }

    this.stateMachine.reset();
    this.emit({
      enabled: false,
      listening: false,
      clapProgress: 0,
    });
  }

  destroy(): void {
    this.disable();
  }
}
