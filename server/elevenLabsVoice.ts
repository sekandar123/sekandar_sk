import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

export const ELEVENLABS_CUSTOM_VOICE_ID = 'sTuFDs5r9KT8f6JSiJbq';
export const ELEVENLABS_LEGACY_VOICE_ID = '2lLgWMtK52t50e2eLKAk';

export const ELEVENLABS_CURATED_SWEET_VOICES: ReadonlyArray<{
  voiceId: string;
  name: string;
  hint: string;
}> = [
  {
    voiceId: 'EXAVITQu4vr4xnSDxMaL',
    name: 'Sarah',
    hint: 'Soft, Sweet & Reassuring Young Female (Free/All Tiers)',
  },
  {
    voiceId: 'pFZP5JQG7iQjIQuC4Bku',
    name: 'Lily',
    hint: 'Velvety Warm & Emotional Female (Free/All Tiers)',
  },
  {
    voiceId: 'cgSgspJ2msm6clMCkdW9',
    name: 'Jessica',
    hint: 'Expressive, Gentle & Playful Female (Free/All Tiers)',
  },
  {
    voiceId: '21m00Tcm4TlvDq8ikWAM',
    name: 'Rachel',
    hint: 'Calm, Careful & Intimate Female (Free/All Tiers)',
  },
  {
    voiceId: 'Xb7hH8MSUJpSbSDYk0k2',
    name: 'Alice',
    hint: 'Clear, Friendly & Warm Female (Free/All Tiers)',
  },
  {
    voiceId: 'XrExE9yKIg1WjnnlVkGX',
    name: 'Matilda',
    hint: 'Warm, Caring & Storyteller Female (Free/All Tiers)',
  },
];

export interface ElevenLabsAccountVoice {
  voiceId: string;
  name: string;
  category: string;
  gender: string | null;
  accent: string | null;
  age: string | null;
  description: string | null;
  useCase: string | null;
  recommended: boolean;
}

export interface ElevenLabsStatusResult {
  configured: boolean;
  valid: boolean;
  tier: string | null;
  characterCount: number | null;
  characterLimit: number | null;
  remainingCharacters: number | null;
  preferredFemaleVoice: { voiceId: string; name: string } | null;
  voices: ElevenLabsAccountVoice[];
  error: string | null;
  statusMessage: string;
  checkedAt: number;
}

let cachedStatus: ElevenLabsStatusResult | null = null;
let cachedForKeyFingerprint = '';
let cachedAtMs = 0;
const STATUS_CACHE_TTL_MS = 60_000;

export function readElevenLabsApiKey(): string {
  const fromEnv = process.env.ELEVENLABS_API_KEY?.trim();
  if (fromEnv) return fromEnv;

  // Allow picking up updated local .env without restart if Secrets was empty
  try {
    const envPath = path.resolve(process.cwd(), '.env');
    if (fs.existsSync(envPath)) {
      const parsed = dotenv.parse(fs.readFileSync(envPath, 'utf8'));
      const fromFile = parsed.ELEVENLABS_API_KEY?.trim();
      if (fromFile) {
        process.env.ELEVENLABS_API_KEY = fromFile;
        return fromFile;
      }
    }
  } catch {
    // Ignore local .env read failures
  }
  return '';
}

function getKeyFingerprint(apiKey: string): string {
  if (!apiKey) return '';
  return `${apiKey.length}:${apiKey.slice(0, 4)}:${apiKey.slice(-4)}`;
}

function scoreVoiceForMyra(voice: {
  voice_id: string;
  name?: string;
  category?: string;
  labels?: Record<string, string>;
}): number {
  const name = (voice.name ?? '').toLowerCase();
  const category = (voice.category ?? '').toLowerCase();
  const gender = (voice.labels?.gender ?? '').toLowerCase();
  const desc = (voice.labels?.description ?? '').toLowerCase();
  const useCase = (voice.labels?.use_case ?? '').toLowerCase();
  const age = (voice.labels?.age ?? '').toLowerCase();

  let score = 0;

  // Exclude overtly male voices unless nothing else exists
  if (gender === 'male') {
    score -= 100;
  } else if (gender === 'female') {
    score += 45;
  }

  // Personal / cloned voices added to user's own account get highest priority
  if (category === 'cloned' || category === 'generated' || category === 'professional') {
    score += 65;
  } else if (category === 'premade') {
    score += 20;
  }

  // Curated sweet/warm female ElevenLabs voices
  const curatedIdx = ELEVENLABS_CURATED_SWEET_VOICES.findIndex(
    (v) => v.voiceId === voice.voice_id
  );
  if (curatedIdx >= 0) {
    score += 60 - curatedIdx * 6;
  }

  if (/young/.test(age)) score += 12;
  if (/soft|sweet|warm|gentle|caring|calm|expressive|emotional|soothing|friendly|intimate/.test(desc)) {
    score += 18;
  }
  if (/conversational|social|narration|companion/.test(useCase)) {
    score += 8;
  }
  if (/sarah|lily|jessica|rachel|alice|matilda|laura|bella|aria|myra/.test(name)) {
    score += 15;
  }

  return score;
}

export async function getElevenLabsStatus(
  forceRefresh = false
): Promise<ElevenLabsStatusResult> {
  const apiKey = readElevenLabsApiKey();
  const fingerprint = getKeyFingerprint(apiKey);
  const now = Date.now();

  if (
    !forceRefresh &&
    cachedStatus &&
    cachedForKeyFingerprint === fingerprint &&
    now - cachedAtMs < STATUS_CACHE_TTL_MS
  ) {
    return cachedStatus;
  }

  if (!apiKey) {
    const emptyRes: ElevenLabsStatusResult = {
      configured: false,
      valid: false,
      tier: null,
      characterCount: null,
      characterLimit: null,
      remainingCharacters: null,
      preferredFemaleVoice: null,
      voices: [],
      error: 'ELEVENLABS_API_KEY is not set in AI Studio Secrets.',
      statusMessage:
        'Add ELEVENLABS_API_KEY in AI Studio Settings > Secrets, then tap Refresh Status.',
      checkedAt: now,
    };
    cachedStatus = emptyRes;
    cachedForKeyFingerprint = fingerprint;
    cachedAtMs = now;
    return emptyRes;
  }

  try {
    const [subRes, voicesRes] = await Promise.all([
      fetch('https://api.elevenlabs.io/v1/user/subscription', {
        headers: { 'xi-api-key': apiKey },
        signal: AbortSignal.timeout(7000),
      }),
      fetch('https://api.elevenlabs.io/v1/voices', {
        headers: { 'xi-api-key': apiKey },
        signal: AbortSignal.timeout(7000),
      }),
    ]);

    const subRaw = !subRes.ok ? await subRes.text().catch(() => '') : '';
    const voicesRaw = !voicesRes.ok ? await voicesRes.text().catch(() => '') : '';
    const isPermissionError = (status: number, raw: string) =>
      status === 401 && /missing_permissions|permission/i.test(raw);
    const isInvalidKeyError = (status: number, raw: string) =>
      status === 401 && !isPermissionError(status, raw);

    if (
      isInvalidKeyError(subRes.status, subRaw) ||
      isInvalidKeyError(voicesRes.status, voicesRaw)
    ) {
      const invalidRes: ElevenLabsStatusResult = {
        configured: true,
        valid: false,
        tier: null,
        characterCount: null,
        characterLimit: null,
        remainingCharacters: null,
        preferredFemaleVoice: null,
        voices: [],
        error: 'ElevenLabs rejected ELEVENLABS_API_KEY (401 Unauthorized).',
        statusMessage:
          'Your ELEVENLABS_API_KEY appears invalid or revoked. Update it in AI Studio Settings > Secrets and tap Refresh.',
        checkedAt: now,
      };
      cachedStatus = invalidRes;
      cachedForKeyFingerprint = fingerprint;
      cachedAtMs = now;
      return invalidRes;
    }

    let tier: string | null = null;
    let characterCount: number | null = null;
    let characterLimit: number | null = null;
    let remainingCharacters: number | null = null;

    if (subRes.ok) {
      const subJson = (await subRes.json()) as {
        tier?: string;
        character_count?: number;
        character_limit?: number;
      };
      tier = typeof subJson.tier === 'string' ? subJson.tier : null;
      if (typeof subJson.character_count === 'number') {
        characterCount = subJson.character_count;
      }
      if (typeof subJson.character_limit === 'number') {
        characterLimit = subJson.character_limit;
      }
      if (characterCount !== null && characterLimit !== null) {
        remainingCharacters = Math.max(0, characterLimit - characterCount);
      }
    } else if (isPermissionError(subRes.status, subRaw)) {
      tier = 'scoped';
    }

    let mappedVoices: ElevenLabsAccountVoice[] = [];
    let bestVoice: { voiceId: string; name: string } | null = null;

    if (voicesRes.ok) {
      const vJson = (await voicesRes.json()) as {
        voices?: Array<{
          voice_id: string;
          name?: string;
          category?: string;
          labels?: Record<string, string>;
        }>;
      };
      const rawVoices = Array.isArray(vJson.voices) ? vJson.voices : [];
      const scored = rawVoices
        .map((v) => ({
          voice: v,
          score: scoreVoiceForMyra(v),
        }))
        .sort((a, b) => b.score - a.score);

      if (scored.length > 0) {
        bestVoice = {
          voiceId: scored[0].voice.voice_id,
          name: scored[0].voice.name || scored[0].voice.voice_id,
        };
      }

      mappedVoices = scored
        .filter((item) => {
          const gender = (item.voice.labels?.gender ?? '').toLowerCase();
          return gender !== 'male' || item.voice.category !== 'premade';
        })
        .slice(0, 24)
        .map((item, idx) => ({
          voiceId: item.voice.voice_id,
          name: item.voice.name || item.voice.voice_id,
          category: item.voice.category || 'premade',
          gender: item.voice.labels?.gender || null,
          accent: item.voice.labels?.accent || null,
          age: item.voice.labels?.age || null,
          description: item.voice.labels?.description || null,
          useCase: item.voice.labels?.use_case || null,
          recommended: idx < 3 || item.voice.voice_id === bestVoice?.voiceId,
        }));
    } else if (isPermissionError(voicesRes.status, voicesRaw)) {
      // Scoped key can still synthesize via TTS with curated sweet female ElevenLabs voices
      bestVoice = {
        voiceId: ELEVENLABS_CURATED_SWEET_VOICES[0].voiceId,
        name: ELEVENLABS_CURATED_SWEET_VOICES[0].name,
      };
      mappedVoices = ELEVENLABS_CURATED_SWEET_VOICES.map((v, idx) => ({
        voiceId: v.voiceId,
        name: v.name,
        category: 'premade',
        gender: 'female',
        accent: null,
        age: 'young',
        description: v.hint,
        useCase: 'conversational',
        recommended: idx < 3,
      }));
    }

    const quotaExhausted =
      remainingCharacters !== null && remainingCharacters <= 12;
    const freeTierNotice =
      tier?.toLowerCase() === 'free'
        ? `ElevenLabs Free tier connected (${remainingCharacters ?? '?'} chars left). Sweet female voices like ${bestVoice?.name ?? 'Sarah'} work natively; custom library IDs require a paid ElevenLabs plan.`
        : tier === 'scoped'
          ? `ElevenLabs scoped TTS key connected. Sweet female voices like ${bestVoice?.name ?? 'Sarah'} are active.`
          : `ElevenLabs ${tier ?? 'API'} active${remainingCharacters !== null ? ` · ${remainingCharacters.toLocaleString()} chars remaining` : ''}.`;

    const result: ElevenLabsStatusResult = {
      configured: true,
      valid: true,
      tier,
      characterCount,
      characterLimit,
      remainingCharacters,
      preferredFemaleVoice: bestVoice,
      voices: mappedVoices,
      error: quotaExhausted
        ? 'ElevenLabs character quota is exhausted.'
        : null,
      statusMessage: quotaExhausted
        ? 'ElevenLabs monthly characters are used up — Gemini Zephyr fallback active until credits renew.'
        : freeTierNotice,
      checkedAt: now,
    };

    cachedStatus = result;
    cachedForKeyFingerprint = fingerprint;
    cachedAtMs = now;
    return result;
  } catch (err) {
    const errMsg =
      err instanceof Error ? err.message : 'Could not verify ElevenLabs API.';
    const failRes: ElevenLabsStatusResult = {
      configured: true,
      valid: false,
      tier: null,
      characterCount: null,
      characterLimit: null,
      remainingCharacters: null,
      preferredFemaleVoice: null,
      voices: [],
      error: errMsg,
      statusMessage: `ElevenLabs check error: ${errMsg}`,
      checkedAt: now,
    };
    cachedStatus = failRes;
    cachedForKeyFingerprint = fingerprint;
    cachedAtMs = now;
    return failRes;
  }
}

export function computeElevenLabsVoiceSettings(
  toneProfile: string,
  speakingRate: number,
  emotion = 'caring'
): {
  stability: number;
  similarity_boost: number;
  style: number;
  use_speaker_boost: boolean;
  speed: number;
} {
  let stability = 0.42;
  let similarityBoost = 0.85;
  let style = 0.56;
  let speedFactor = 0.97;

  if (toneProfile === 'warm-companion') {
    stability = 0.31;
    similarityBoost = 0.88;
    style = 0.74;
    speedFactor = 0.94;
  } else if (toneProfile === 'calm-studio') {
    stability = 0.62;
    similarityBoost = 0.84;
    style = 0.30;
    speedFactor = 0.94;
  } else if (toneProfile === 'crisp-synthetic') {
    stability = 0.68;
    similarityBoost = 0.82;
    style = 0.22;
    speedFactor = 1.01;
  }

  const emo = emotion.toLowerCase();
  if (toneProfile === 'warm-companion' || toneProfile === 'balanced-ai') {
    if (emo === 'caring' || emo === 'empathetic' || emo === 'affectionate') {
      stability -= 0.04;
      style += 0.1;
      speedFactor *= 0.95;
    } else if (emo === 'sad' || emo === 'concerned' || emo === 'disappointed') {
      stability += 0.06;
      style -= 0.06;
      speedFactor *= 0.92;
    } else if (
      emo === 'happy' ||
      emo === 'excited' ||
      emo === 'playful' ||
      emo === 'amused'
    ) {
      stability -= 0.04;
      style += 0.12;
      speedFactor *= 1.01;
    } else if (emo === 'sleepy' || emo === 'calm') {
      stability += 0.06;
      style -= 0.04;
      speedFactor *= 0.93;
    } else if (emo === 'thoughtful' || emo === 'curious') {
      stability -= 0.02;
      style += 0.05;
      speedFactor *= 0.97;
    }
  }

  const rawSpeed = (speakingRate || 1.0) * speedFactor;

  return {
    stability: Math.max(0.24, Math.min(0.85, Math.round(stability * 100) / 100)),
    similarity_boost: Math.max(
      0.72,
      Math.min(0.94, Math.round(similarityBoost * 100) / 100)
    ),
    style: Math.max(0.12, Math.min(0.88, Math.round(style * 100) / 100)),
    use_speaker_boost: true,
    speed: Math.max(0.75, Math.min(1.2, Math.round(rawSpeed * 100) / 100)),
  };
}

export function computeSpecialistElevenLabsVoiceSettings(
  agentId: string | undefined,
  speakingRate: number
): {
  stability: number;
  similarity_boost: number;
  style: number;
  use_speaker_boost: boolean;
  speed: number;
} {
  const id = (agentId || '').toLowerCase();
  if (id === 'friday') {
    // Smart, clear, confident female assistant — crisp diction, balanced poise
    return {
      stability: 0.62,
      similarity_boost: 0.82,
      style: 0.28,
      use_speaker_boost: true,
      speed: Math.max(0.85, Math.min(1.18, Math.round((speakingRate || 1.04) * 100) / 100)),
    };
  }
  if (id === 'jarvis') {
    // Refined, calm, professional male butler — steady & composed
    return {
      stability: 0.72,
      similarity_boost: 0.86,
      style: 0.2,
      use_speaker_boost: true,
      speed: Math.max(0.85, Math.min(1.12, Math.round((speakingRate || 0.99) * 100) / 100)),
    };
  }
  if (id === 'ultron') {
    // Deep, powerful, commanding male — authoritative resonance
    return {
      stability: 0.68,
      similarity_boost: 0.88,
      style: 0.42,
      use_speaker_boost: true,
      speed: Math.max(0.8, Math.min(1.08, Math.round((speakingRate || 0.95) * 100) / 100)),
    };
  }
  if (id === 'venom') {
    // Dark, gritty, expressive male — bold dynamic swing
    return {
      stability: 0.36,
      similarity_boost: 0.8,
      style: 0.72,
      use_speaker_boost: true,
      speed: Math.max(0.82, Math.min(1.16, Math.round((speakingRate || 1.02) * 100) / 100)),
    };
  }
  return {
    stability: 0.6,
    similarity_boost: 0.82,
    style: 0.3,
    use_speaker_boost: true,
    speed: Math.max(0.82, Math.min(1.18, Math.round((speakingRate || 1.0) * 100) / 100)),
  };
}

export function formatSweetExpressiveText(rawText: string): string {
  return rawText
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[*_~#>]/g, ' ')
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, '')
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/\s*;\s*/g, ', ')
    .replace(/\s*:\s+/g, ', ')
    .replace(/\s*\.\.\.\s*/g, '... ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseElevenLabsErrorDetail(status: number, errBody: string): string {
  let detail = `ElevenLabs HTTP ${status}`;
  try {
    const parsed = JSON.parse(errBody) as {
      detail?: { message?: string; status?: string } | string;
    };
    if (typeof parsed.detail === 'string') {
      detail = parsed.detail;
    } else if (parsed.detail?.message) {
      detail = parsed.detail.message;
    }
  } catch {
    if (errBody.trim()) {
      detail = errBody.trim().slice(0, 200);
    }
  }
  return detail;
}

function isVoicePlanOrMissingError(status: number, detail: string): boolean {
  return (
    status === 402 ||
    status === 403 ||
    status === 404 ||
    /library voices|upgrade your subscription|voice_not_found|not_found|payment_required/i.test(
      detail
    )
  );
}

export interface ElevenLabsCharacterAlignment {
  characters: string[];
  characterStartTimesSeconds: number[];
  characterEndTimesSeconds: number[];
}

function parseElevenLabsAlignment(raw: unknown): ElevenLabsCharacterAlignment | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const chars = obj.characters;
  const starts = obj.character_start_times_seconds;
  const ends = obj.character_end_times_seconds;
  if (!Array.isArray(chars) || !Array.isArray(starts) || !Array.isArray(ends)) {
    return undefined;
  }
  const len = Math.min(chars.length, starts.length, ends.length);
  if (len === 0) return undefined;
  const characters: string[] = [];
  const characterStartTimesSeconds: number[] = [];
  const characterEndTimesSeconds: number[] = [];
  for (let i = 0; i < len; i++) {
    const ch = typeof chars[i] === 'string' ? chars[i] : '';
    const s = Number(starts[i]);
    const e = Number(ends[i]);
    if (!Number.isFinite(s) || !Number.isFinite(e)) continue;
    characters.push(ch);
    characterStartTimesSeconds.push(Math.max(0, s));
    characterEndTimesSeconds.push(Math.max(s, e));
  }
  if (characters.length === 0) return undefined;
  return { characters, characterStartTimesSeconds, characterEndTimesSeconds };
}

export async function synthesizeElevenLabsAudio(params: {
  text: string;
  voiceId: string;
  toneProfile: string;
  speakingRate: number;
  emotion?: string;
  outputFormat?: string;
  includeAlignment?: boolean;
  allowFemaleFallback?: boolean;
  styleMode?: 'myra-sweet' | 'specialist';
  agentId?: string;
  signal?: AbortSignal;
}): Promise<
  | {
      ok: true;
      buffer: Buffer;
      mimeType: string;
      usedVoiceId: string;
      usedVoiceName?: string;
      alignment?: ElevenLabsCharacterAlignment;
      fallbackFromVoiceId?: string;
      fallbackNotice?: string;
    }
  | { ok: false; reason: 'missing_key' | 'api_error'; error: string }
> {
  const apiKey = readElevenLabsApiKey();
  if (!apiKey) {
    return {
      ok: false,
      reason: 'missing_key',
      error: `ElevenLabs voice ${params.voiceId} requires ELEVENLABS_API_KEY in AI Studio Secrets.`,
    };
  }

  const isSpecialist = params.styleMode === 'specialist';
  const formattedText = isSpecialist
    ? params.text
        .replace(/```[\s\S]*?```/g, ' code snippet ')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/[*_~#>]/g, ' ')
        .replace(/[\u{1F300}-\u{1FAFF}]/gu, '')
        .replace(/\s+/g, ' ')
        .trim()
    : formatSweetExpressiveText(params.text);
  if (!formattedText) {
    return {
      ok: false,
      reason: 'api_error',
      error: 'No speakable text provided.',
    };
  }

  const outputFormat = params.outputFormat || 'mp3_44100_128';
  const voiceSettings = isSpecialist
    ? computeSpecialistElevenLabsVoiceSettings(params.agentId, params.speakingRate)
    : computeElevenLabsVoiceSettings(
        params.toneProfile,
        params.speakingRate,
        params.emotion
      );
  const wantAlignment = Boolean(params.includeAlignment && !outputFormat.startsWith('pcm'));

  const attemptSynthesis = async (targetVoiceId: string) => {
    if (wantAlignment) {
      try {
        const tsRes = await fetch(
          `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(
            targetVoiceId
          )}/with-timestamps?output_format=${encodeURIComponent(outputFormat)}`,
          {
            method: 'POST',
            signal: params.signal,
            headers: {
              'xi-api-key': apiKey,
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify({
              text: formattedText,
              model_id: 'eleven_multilingual_v2',
              voice_settings: voiceSettings,
            }),
          }
        );

        if (tsRes.ok) {
          const data = (await tsRes.json()) as {
            audio_base64?: string;
            alignment?: unknown;
            normalized_alignment?: unknown;
          };
          if (typeof data.audio_base64 === 'string' && data.audio_base64.length > 24) {
            const buf = Buffer.from(data.audio_base64, 'base64');
            if (buf.length >= 16) {
              const alignment =
                parseElevenLabsAlignment(data.alignment) ??
                parseElevenLabsAlignment(data.normalized_alignment);
              return { ok: true as const, buffer: buf, alignment };
            }
          }
        } else if (tsRes.status !== 404 && tsRes.status !== 405 && tsRes.status !== 422) {
          const errBody = await tsRes.text().catch(() => '');
          return {
            ok: false as const,
            status: tsRes.status,
            detail: parseElevenLabsErrorDetail(tsRes.status, errBody),
          };
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          throw err;
        }
        // Gracefully fall through to standard endpoint below
      }
    }

    const res = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(
        targetVoiceId
      )}?output_format=${encodeURIComponent(outputFormat)}`,
      {
        method: 'POST',
        signal: params.signal,
        headers: {
          'xi-api-key': apiKey,
          'Content-Type': 'application/json',
          Accept: outputFormat.startsWith('pcm') ? 'audio/pcm' : 'audio/mpeg',
        },
        body: JSON.stringify({
          text: formattedText,
          model_id: 'eleven_multilingual_v2',
          voice_settings: voiceSettings,
        }),
      }
    );

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      return {
        ok: false as const,
        status: res.status,
        detail: parseElevenLabsErrorDetail(res.status, errBody),
      };
    }

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 16) {
      return {
        ok: false as const,
        status: 502,
        detail: 'ElevenLabs returned empty audio data.',
      };
    }
    return { ok: true as const, buffer: buf, alignment: undefined };
  };

  try {
    const primary = await attemptSynthesis(params.voiceId);
    if (primary.ok) {
      return {
        ok: true,
        buffer: primary.buffer,
        mimeType: outputFormat.startsWith('pcm') ? 'audio/pcm' : 'audio/mpeg',
        usedVoiceId: params.voiceId,
        ...(primary.alignment ? { alignment: primary.alignment } : {}),
      };
    }

    // If the selected custom/library voice is blocked on the current plan (e.g. Free tier),
    // automatically resolve the sweetest available female voice from the user's ElevenLabs account
    // ONLY when allowFemaleFallback is enabled (i.e. MYRA). Specialists must NEVER silently use MYRA's voice!
    if (
      params.allowFemaleFallback !== false &&
      isVoicePlanOrMissingError(primary.status, primary.detail)
    ) {
      const statusInfo = await getElevenLabsStatus(false);
      const candidates: Array<{ voiceId: string; name: string }> = [];
      if (
        statusInfo.preferredFemaleVoice &&
        statusInfo.preferredFemaleVoice.voiceId !== params.voiceId
      ) {
        candidates.push(statusInfo.preferredFemaleVoice);
      }
      for (const preset of ELEVENLABS_CURATED_SWEET_VOICES) {
        if (
          preset.voiceId !== params.voiceId &&
          !candidates.some((c) => c.voiceId === preset.voiceId)
        ) {
          candidates.push({ voiceId: preset.voiceId, name: preset.name });
        }
      }

      for (const candidate of candidates.slice(0, 2)) {
        const retry = await attemptSynthesis(candidate.voiceId);
        if (retry.ok) {
          return {
            ok: true,
            buffer: retry.buffer,
            mimeType: outputFormat.startsWith('pcm')
              ? 'audio/pcm'
              : 'audio/mpeg',
            usedVoiceId: candidate.voiceId,
            usedVoiceName: candidate.name,
            ...(retry.alignment ? { alignment: retry.alignment } : {}),
            fallbackFromVoiceId: params.voiceId,
            fallbackNotice: `${primary.detail} Automatically using sweet ElevenLabs voice "${candidate.name}" (${candidate.voiceId}).`,
          };
        }
      }
    }

    return {
      ok: false,
      reason: 'api_error',
      error: primary.detail,
    };
  } catch (err) {
    return {
      ok: false,
      reason: 'api_error',
      error:
        err instanceof Error
          ? err.message
          : 'Unable to reach ElevenLabs TTS API.',
    };
  }
}
