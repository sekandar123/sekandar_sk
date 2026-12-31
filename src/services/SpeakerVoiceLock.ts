export type VoiceLockSensitivity = 'balanced' | 'strict';

export type VoiceLockDecision =
  | 'disabled'
  | 'unenrolled'
  | 'idle'
  | 'verifying'
  | 'owner'
  | 'blocked_other';

export interface OwnerVoiceProfile {
  version: 1;
  createdAt: number;
  sampleSeconds: number;
  voicedFrameCount: number;
  medianF0: number;
  f0Spread: number;
  mfccCentroid: number[];
  bandProfile: number[];
  baselineSimilarity: number;
}

export interface VoiceLockStateSnapshot {
  enrolled: boolean;
  enabled: boolean;
  sensitivity: VoiceLockSensitivity;
  decision: VoiceLockDecision;
  lastScore: number;
  lastPitchHz: number | null;
  profileSummary: {
    createdAt: number;
    medianF0: number;
    voicedFrameCount: number;
  } | null;
}

interface ExtractedFrame {
  rms: number;
  f0: number | null;
  yinConfidence: number;
  mfcc: number[];
  bands: number[];
}

const STORAGE_PROFILE_KEY = 'myra_owner_voiceprint_v1';
const STORAGE_SETTINGS_KEY = 'myra_voice_lock_settings_v1';

const SAMPLE_RATE = 16000;
const FFT_SIZE = 512;
const HOP_SIZE = 256;
const NUM_MEL_FILTERS = 20;
const NUM_MFCC = 14;
const MIN_F0_HZ = 70;
const MAX_F0_HZ = 365;
const VOICE_RMS_FLOOR = 0.011;
const GATE_HOLD_MS = 620;
const BLOCK_HOLD_MS = 650;

// Precomputed Hann window and Mel filterbank for fast 0.05ms per-frame extraction
const HANN_WINDOW = new Float32Array(FFT_SIZE);
for (let i = 0; i < FFT_SIZE; i++) {
  HANN_WINDOW[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
}

const BIT_REV = new Uint16Array(FFT_SIZE);
const FFT_BITS = Math.round(Math.log2(FFT_SIZE));
for (let i = 0; i < FFT_SIZE; i++) {
  let r = 0;
  let x = i;
  for (let b = 0; b < FFT_BITS; b++) {
    r = (r << 1) | (x & 1);
    x >>= 1;
  }
  BIT_REV[i] = r;
}

const COS_TABLE = new Float32Array(FFT_SIZE / 2);
const SIN_TABLE = new Float32Array(FFT_SIZE / 2);
for (let i = 0; i < FFT_SIZE / 2; i++) {
  const angle = (-2 * Math.PI * i) / FFT_SIZE;
  COS_TABLE[i] = Math.cos(angle);
  SIN_TABLE[i] = Math.sin(angle);
}

function hzToMel(hz: number): number {
  return 2595 * Math.log10(1 + hz / 700);
}

function melToHz(mel: number): number {
  return 700 * (Math.pow(10, mel / 2595) - 1);
}

const NUM_BINS = FFT_SIZE / 2 + 1;
const MEL_FILTERS: Float32Array[] = (() => {
  const minMel = hzToMel(110);
  const maxMel = hzToMel(7000);
  const melPoints = new Float32Array(NUM_MEL_FILTERS + 2);
  for (let i = 0; i < melPoints.length; i++) {
    melPoints[i] = minMel + ((maxMel - minMel) * i) / (NUM_MEL_FILTERS + 1);
  }
  const binIndices = new Float32Array(melPoints.length);
  for (let i = 0; i < melPoints.length; i++) {
    const hz = melToHz(melPoints[i]);
    binIndices[i] = Math.max(
      1,
      Math.min(NUM_BINS - 1, Math.floor(((FFT_SIZE + 1) * hz) / SAMPLE_RATE))
    );
  }

  const filters: Float32Array[] = [];
  for (let m = 1; m <= NUM_MEL_FILTERS; m++) {
    const weights = new Float32Array(NUM_BINS);
    const left = binIndices[m - 1];
    const center = binIndices[m];
    const right = binIndices[m + 1];
    for (let k = Math.floor(left); k <= Math.ceil(right); k++) {
      if (k < 0 || k >= NUM_BINS) continue;
      if (k < center && center > left) {
        weights[k] = Math.max(0, (k - left) / (center - left));
      } else if (k >= center && right > center) {
        weights[k] = Math.max(0, (right - k) / (right - center));
      }
    }
    filters.push(weights);
  }
  return filters;
})();

const DCT_MATRIX: Float32Array[] = (() => {
  const mat: Float32Array[] = [];
  const norm = Math.sqrt(2 / NUM_MEL_FILTERS);
  for (let c = 1; c <= NUM_MFCC; c++) {
    const row = new Float32Array(NUM_MEL_FILTERS);
    for (let m = 0; m < NUM_MEL_FILTERS; m++) {
      row[m] =
        norm * Math.cos((Math.PI * c * (m + 0.5)) / NUM_MEL_FILTERS);
    }
    mat.push(row);
  }
  return mat;
})();

function computePowerSpectrum(frame: Float32Array, outMag: Float32Array): void {
  const real = new Float32Array(FFT_SIZE);
  const imag = new Float32Array(FFT_SIZE);

  // Pre-emphasis + Hann window
  let prev = frame[0] ?? 0;
  for (let i = 0; i < FFT_SIZE; i++) {
    const cur = frame[i] ?? 0;
    const preEmph = i === 0 ? cur * 0.04 : cur - 0.96 * prev;
    prev = cur;
    const rev = BIT_REV[i];
    real[rev] = preEmph * HANN_WINDOW[i];
  }

  for (let size = 2; size <= FFT_SIZE; size <<= 1) {
    const half = size >> 1;
    const step = FFT_SIZE / size;
    for (let start = 0; start < FFT_SIZE; start += size) {
      let tableIdx = 0;
      for (let k = start; k < start + half; k++) {
        const l = k + half;
        const cos = COS_TABLE[tableIdx];
        const sin = SIN_TABLE[tableIdx];
        const tRe = real[l] * cos - imag[l] * sin;
        const tIm = real[l] * sin + imag[l] * cos;
        real[l] = real[k] - tRe;
        imag[l] = imag[k] - tIm;
        real[k] += tRe;
        imag[k] += tIm;
        tableIdx += step;
      }
    }
  }

  for (let k = 0; k < NUM_BINS; k++) {
    outMag[k] = real[k] * real[k] + imag[k] * imag[k];
  }
}

function estimateYinPitch(frame: Float32Array): {
  f0: number | null;
  yinConfidence: number;
} {
  const minLag = Math.floor(SAMPLE_RATE / MAX_F0_HZ); // ~43
  const maxLag = Math.min(Math.floor(SAMPLE_RATE / MIN_F0_HZ), Math.floor(FFT_SIZE / 2)); // ~228
  const diff = new Float32Array(maxLag + 1);
  const cmnd = new Float32Array(maxLag + 1);
  cmnd[0] = 1;

  let runningSum = 0;
  const windowLimit = FFT_SIZE - maxLag;
  for (let tau = 1; tau <= maxLag; tau++) {
    let sum = 0;
    for (let j = 0; j < windowLimit; j++) {
      const d = frame[j] - frame[j + tau];
      sum += d * d;
    }
    diff[tau] = sum;
    runningSum += sum;
    cmnd[tau] = runningSum > 1e-10 ? (diff[tau] * tau) / runningSum : 1;
  }

  const threshold = 0.24;
  let bestTau = -1;
  for (let tau = minLag; tau <= maxLag; tau++) {
    if (cmnd[tau] < threshold) {
      while (tau + 1 <= maxLag && cmnd[tau + 1] < cmnd[tau]) {
        tau++;
      }
      bestTau = tau;
      break;
    }
  }

  if (bestTau === -1) {
    let minVal = 1;
    for (let tau = minLag; tau <= maxLag; tau++) {
      if (cmnd[tau] < minVal) {
        minVal = cmnd[tau];
        bestTau = tau;
      }
    }
    if (minVal > 0.34 || bestTau <= 0) {
      return { f0: null, yinConfidence: 1 - Math.min(1, minVal) };
    }
  }

  // Parabolic interpolation around bestTau
  let refinedTau = bestTau;
  if (bestTau > minLag && bestTau < maxLag) {
    const s0 = cmnd[bestTau - 1];
    const s1 = cmnd[bestTau];
    const s2 = cmnd[bestTau + 1];
    const denom = 2 * s1 - s2 - s0;
    if (Math.abs(denom) > 1e-9) {
      refinedTau = bestTau + (s0 - s2) / (2 * denom);
    }
  }

  const f0 = SAMPLE_RATE / Math.max(minLag, refinedTau);
  const conf = Math.max(0, Math.min(1, 1 - cmnd[bestTau]));
  if (f0 < MIN_F0_HZ || f0 > MAX_F0_HZ) {
    return { f0: null, yinConfidence: 0 };
  }
  return { f0, yinConfidence: conf };
}

function l2Normalize(vec: number[]): number[] {
  let normSq = 0;
  for (let i = 0; i < vec.length; i++) {
    normSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(normSq) || 1;
  return vec.map((v) => v / norm);
}

function extractFrameFeatures(frame: Float32Array): ExtractedFrame {
  let sumSq = 0;
  for (let i = 0; i < frame.length; i++) {
    const s = frame[i];
    sumSq += s * s;
  }
  const rms = Math.sqrt(sumSq / Math.max(1, frame.length));
  if (rms < VOICE_RMS_FLOOR * 0.7) {
    return {
      rms,
      f0: null,
      yinConfidence: 0,
      mfcc: new Array<number>(NUM_MFCC).fill(0),
      bands: [0.25, 0.25, 0.25, 0.25],
    };
  }

  const { f0, yinConfidence } = estimateYinPitch(frame);
  const mag = new Float32Array(NUM_BINS);
  computePowerSpectrum(frame, mag);

  const logMel = new Float32Array(NUM_MEL_FILTERS);
  let meanLog = 0;
  for (let m = 0; m < NUM_MEL_FILTERS; m++) {
    const weights = MEL_FILTERS[m];
    let energy = 0;
    for (let k = 1; k < NUM_BINS; k++) {
      energy += mag[k] * weights[k];
    }
    const le = Math.log(1e-7 + energy);
    logMel[m] = le;
    meanLog += le;
  }
  meanLog /= NUM_MEL_FILTERS;

  // Cepstral mean subtraction across bands removes loudness differences
  for (let m = 0; m < NUM_MEL_FILTERS; m++) {
    logMel[m] -= meanLog;
  }

  const rawMfcc = new Array<number>(NUM_MFCC);
  for (let c = 0; c < NUM_MFCC; c++) {
    const row = DCT_MATRIX[c];
    let val = 0;
    for (let m = 0; m < NUM_MEL_FILTERS; m++) {
      val += logMel[m] * row[m];
    }
    rawMfcc[c] = val;
  }
  const mfcc = l2Normalize(rawMfcc);

  // Coarse 4-band formant energy balance (31.25 Hz per FFT bin)
  const sumBand = (fromHz: number, toHz: number) => {
    const a = Math.max(1, Math.floor((fromHz * FFT_SIZE) / SAMPLE_RATE));
    const b = Math.min(NUM_BINS - 1, Math.ceil((toHz * FFT_SIZE) / SAMPLE_RATE));
    let s = 0;
    for (let k = a; k <= b; k++) s += mag[k];
    return Math.log1p(s * 100);
  };
  const b0 = sumBand(100, 450);
  const b1 = sumBand(450, 1200);
  const b2 = sumBand(1200, 2800);
  const b3 = sumBand(2800, 6500);
  const bTotal = b0 + b1 + b2 + b3 + 1e-6;
  const bands = [b0 / bTotal, b1 / bTotal, b2 / bTotal, b3 / bTotal];

  return { rms, f0, yinConfidence, mfcc, bands };
}

function dotProduct(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let s = 0;
  for (let i = 0; i < len; i++) {
    s += a[i] * b[i];
  }
  return s;
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.min(sorted.length - 1, lo + 1);
  const frac = pos - lo;
  return sorted[lo] + (sorted[hi] - sorted[lo]) * frac;
}

export function enrollProfileFromPcm(
  samples: Float32Array,
  sampleRate = SAMPLE_RATE
): {
  ok: true;
  profile: OwnerVoiceProfile;
} | {
  ok: false;
  error: string;
} {
  const normalizedSamples =
    sampleRate === SAMPLE_RATE
      ? samples
      : (() => {
          const ratio = sampleRate / SAMPLE_RATE;
          const len = Math.max(1, Math.round(samples.length / ratio));
          const out = new Float32Array(len);
          for (let i = 0; i < len; i++) {
            const p = i * ratio;
            const idx = Math.floor(p);
            const frac = p - idx;
            const s0 = samples[idx] ?? 0;
            const s1 = samples[Math.min(idx + 1, samples.length - 1)] ?? s0;
            out[i] = s0 + (s1 - s0) * frac;
          }
          return out;
        })();

  if (normalizedSamples.length < SAMPLE_RATE * 1.0) {
    return {
      ok: false,
      error: 'Voice sample is too short. Please speak clearly for ~3 seconds.',
    };
  }

  const voicedFrames: ExtractedFrame[] = [];
  const window = new Float32Array(FFT_SIZE);

  for (
    let start = 0;
    start + FFT_SIZE <= normalizedSamples.length;
    start += HOP_SIZE
  ) {
    window.set(normalizedSamples.subarray(start, start + FFT_SIZE));
    const feat = extractFrameFeatures(window);
    if (
      feat.rms >= VOICE_RMS_FLOOR &&
      feat.f0 !== null &&
      feat.yinConfidence >= 0.68
    ) {
      voicedFrames.push(feat);
    }
  }

  if (voicedFrames.length < 12) {
    return {
      ok: false,
      error:
        'Not enough clear spoken voice detected. Please speak normally closer to the mic and try again.',
    };
  }

  const f0Values = voicedFrames
    .map((f) => f.f0 as number)
    .sort((a, b) => a - b);
  const medianF0 = quantile(f0Values, 0.5);
  const p25F0 = quantile(f0Values, 0.25);
  const p75F0 = quantile(f0Values, 0.75);
  const f0Spread = Math.max(12, Math.min(65, p75F0 - p25F0));

  // Trim extreme pitch outlier frames before building vocal-tract centroid
  const filteredFrames = voicedFrames.filter((f) => {
    const semitoneDiff = Math.abs(12 * Math.log2((f.f0 as number) / medianF0));
    return semitoneDiff <= 6.5;
  });
  const activeFrames =
    filteredFrames.length >= 10 ? filteredFrames : voicedFrames;

  const mfccSum = new Array<number>(NUM_MFCC).fill(0);
  const bandSum = [0, 0, 0, 0];
  for (const fr of activeFrames) {
    for (let c = 0; c < NUM_MFCC; c++) mfccSum[c] += fr.mfcc[c];
    for (let b = 0; b < 4; b++) bandSum[b] += fr.bands[b];
  }
  const mfccCentroid = l2Normalize(mfccSum);
  const bandProfile = bandSum.map((v) => v / activeFrames.length);

  let simSum = 0;
  for (const fr of activeFrames) {
    simSum += dotProduct(fr.mfcc, mfccCentroid);
  }
  const baselineSimilarity = Math.max(
    0.58,
    Math.min(0.95, simSum / activeFrames.length)
  );

  return {
    ok: true,
    profile: {
      version: 1,
      createdAt: Date.now(),
      sampleSeconds: Math.round((normalizedSamples.length / SAMPLE_RATE) * 10) / 10,
      voicedFrameCount: activeFrames.length,
      medianF0: Math.round(medianF0 * 10) / 10,
      f0Spread: Math.round(f0Spread * 10) / 10,
      mfccCentroid,
      bandProfile,
      baselineSimilarity: Math.round(baselineSimilarity * 1000) / 1000,
    },
  };
}

export function scoreFrameAgainstProfile(
  frame: ExtractedFrame,
  profile: OwnerVoiceProfile,
  sensitivity: VoiceLockSensitivity
): number {
  if (frame.f0 === null) return 0;

  const cosSim = dotProduct(frame.mfcc, profile.mfccCentroid);
  const mfccPart = Math.max(0, Math.min(1, (cosSim - 0.22) / 0.68));

  const semitoneDiff = Math.abs(12 * Math.log2(frame.f0 / profile.medianF0));
  const pitchSigma = sensitivity === 'strict' ? 3.1 : 4.6;
  const pitchPart = Math.exp(-Math.pow(semitoneDiff / pitchSigma, 2));

  let bandL1 = 0;
  for (let b = 0; b < 4; b++) {
    bandL1 += Math.abs((frame.bands[b] ?? 0) - (profile.bandProfile[b] ?? 0));
  }
  const bandPart = Math.max(0, Math.min(1, 1 - bandL1 * 1.15));

  return mfccPart * 0.56 + pitchPart * 0.34 + bandPart * 0.1;
}

export function getVoiceMatchThreshold(
  profile: OwnerVoiceProfile,
  sensitivity: VoiceLockSensitivity
): number {
  const adaptiveBase = Math.max(
    0.66,
    Math.min(0.79, profile.baselineSimilarity * 0.83)
  );
  return sensitivity === 'strict'
    ? Math.min(0.86, adaptiveBase + 0.07)
    : adaptiveBase;
}

function readStoredProfile(): OwnerVoiceProfile | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(STORAGE_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OwnerVoiceProfile> | null;
    if (
      !parsed ||
      parsed.version !== 1 ||
      typeof parsed.medianF0 !== 'number' ||
      !Array.isArray(parsed.mfccCentroid) ||
      parsed.mfccCentroid.length !== NUM_MFCC ||
      !Array.isArray(parsed.bandProfile) ||
      parsed.bandProfile.length !== 4
    ) {
      return null;
    }
    return parsed as OwnerVoiceProfile;
  } catch {
    return null;
  }
}

function readStoredSettings(): {
  enabled: boolean;
  sensitivity: VoiceLockSensitivity;
} {
  try {
    if (typeof localStorage === 'undefined') {
      return { enabled: false, sensitivity: 'balanced' };
    }
    const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (!raw) return { enabled: false, sensitivity: 'balanced' };
    const parsed = JSON.parse(raw) as {
      enabled?: unknown;
      sensitivity?: unknown;
    } | null;
    return {
      enabled: Boolean(parsed?.enabled),
      sensitivity: parsed?.sensitivity === 'strict' ? 'strict' : 'balanced',
    };
  } catch {
    return { enabled: false, sensitivity: 'balanced' };
  }
}

export class SpeakerVoiceLock {
  private profile: OwnerVoiceProfile | null;
  private enabled: boolean;
  private sensitivity: VoiceLockSensitivity;
  private decision: VoiceLockDecision = 'idle';
  private lastScore = 0;
  private lastPitchHz: number | null = null;

  private ringTail = new Float32Array(FFT_SIZE);
  private pendingChunks: Float32Array[] = [];
  private pendingScores: number[] = [];
  private gateOpenUntil = 0;
  private blockHoldUntil = 0;
  private mismatchStreak = 0;

  private listeners = new Set<(snap: VoiceLockStateSnapshot) => void>();

  constructor() {
    // Voice Lock permanently disabled per user preference: clear any saved lock state.
    this.profile = null;
    this.enabled = false;
    this.sensitivity = 'balanced';
    this.decision = 'disabled';
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(STORAGE_PROFILE_KEY);
        localStorage.removeItem(STORAGE_SETTINGS_KEY);
      }
    } catch {
      // Ignore storage access error
    }
  }

  private computeIdleDecision(): VoiceLockDecision {
    return 'disabled';
  }

  private persistSettings(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.removeItem(STORAGE_SETTINGS_KEY);
    } catch {
      // Ignore storage quota / privacy mode error
    }
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const cb of this.listeners) {
      cb(snap);
    }
  }

  subscribe(listener: (snap: VoiceLockStateSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): VoiceLockStateSnapshot {
    return {
      enrolled: false,
      enabled: false,
      sensitivity: this.sensitivity,
      decision: 'disabled',
      lastScore: 1,
      lastPitchHz: null,
      profileSummary: null,
    };
  }

  isLockActive(): boolean {
    return false;
  }

  isOwnerCurrentlyAllowed(_nowMs = performance.now()): boolean {
    return true;
  }

  setEnabled(_enabled: boolean): void {
    this.enabled = false;
    this.profile = null;
    this.decision = 'disabled';
    this.persistSettings();
    this.emit();
  }

  setSensitivity(sensitivity: VoiceLockSensitivity): void {
    this.sensitivity = sensitivity;
    this.emit();
  }

  resetGate(): void {
    this.pendingChunks = [];
    this.pendingScores = [];
    this.gateOpenUntil = 0;
    this.blockHoldUntil = 0;
    this.mismatchStreak = 0;
    this.ringTail.fill(0);
    this.decision = 'disabled';
    this.emit();
  }

  enroll(
    _samples: Float32Array,
    _sampleRate = SAMPLE_RATE
  ): { ok: true; profile: OwnerVoiceProfile } | { ok: false; error: string } {
    this.clearEnrollment();
    return { ok: false, error: 'Voice Lock is disabled.' };
  }

  clearEnrollment(): void {
    this.profile = null;
    this.enabled = false;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(STORAGE_PROFILE_KEY);
        localStorage.removeItem(STORAGE_SETTINGS_KEY);
      }
    } catch {
      // Ignore storage remove error
    }
    this.resetGate();
  }

  /**
   * Evaluates a 16kHz mono PCM chunk in real time.
   * Voice Lock is permanently disabled so all user audio is forwarded untouched.
   */
  processChunk(
    resampled16k: Float32Array,
    _nowMs = performance.now()
  ): {
    forwardSamples: Float32Array | null;
    ownerVerified: boolean;
    decision: VoiceLockDecision;
    score: number;
  } {
    return {
      forwardSamples: resampled16k,
      ownerVerified: true,
      decision: 'disabled',
      score: 1,
    };
  }
}
