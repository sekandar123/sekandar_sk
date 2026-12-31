import { Buffer } from 'node:buffer';
import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import {
  EndSensitivity,
  GoogleGenAI,
  Modality,
  StartSensitivity,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';
import { WebSocket } from 'ws';
import {
  ELEVENLABS_CUSTOM_VOICE_ID,
  readElevenLabsApiKey,
  synthesizeElevenLabsAudio,
} from './elevenLabsVoice.ts';

export type PhoneCallPhase =
  | 'idle'
  | 'connecting'
  | 'ringing'
  | 'connected'
  | 'ended';

export type PhoneCallDirection = 'inbound' | 'outbound';

export interface PhoneTranscriptLine {
  id: string;
  role: 'caller' | 'myra' | 'system';
  text: string;
  timestamp: number;
}

export interface PhoneCallSnapshot {
  configured: boolean;
  missingConfigKeys: string[];
  hasGeminiKey: boolean;
  hasElevenLabsKey: boolean;
  hasWebhookSecret: boolean;
  voiceId: string;
  subdomain: string;
  virtualNumberMasked: string | null;
  verifiedNumberMasked: string | null;
  phase: PhoneCallPhase;
  direction: PhoneCallDirection | null;
  callSid: string | null;
  streamSid: string | null;
  startedAt: number | null;
  connectedAt: number | null;
  endedAt: number | null;
  endReason: string | null;
  lastError: string | null;
  transcript: PhoneTranscriptLine[];
}

const DEFAULT_ELEVENLABS_VOICE_ID = ELEVENLABS_CUSTOM_VOICE_ID;
const ALLOWED_EXOTEL_SUBDOMAINS = new Set([
  'api.in.exotel.com',
  'api.exotel.com',
]);

let cachedLiveAi: GoogleGenAI | null = null;
function getLiveAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add it in Settings > Secrets.'
    );
  }
  if (!cachedLiveAi) {
    cachedLiveAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedLiveAi;
}

export function normalizeE164Phone(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/[\s()-]/g, '');
  if (!cleaned) return null;
  if (/^\+[1-9]\d{7,14}$/.test(cleaned)) {
    return cleaned;
  }
  const digits = cleaned.replace(/[^\d]/g, '');
  if (/^[6-9]\d{9}$/.test(digits)) {
    return `+91${digits}`;
  }
  if (/^0[6-9]\d{9}$/.test(digits)) {
    return `+91${digits.slice(1)}`;
  }
  if (/^91[6-9]\d{9}$/.test(digits)) {
    return `+${digits}`;
  }
  return null;
}

export function maskPhoneNumber(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/[^\d]/g, '');
  if (digits.length < 4) return null;
  const tail = digits.slice(-4);
  const prefix = raw.trim().startsWith('+91') ? '+91 ' : '';
  return `${prefix}••••••${tail}`;
}

export function safeTimingEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

interface ExotelEnvConfig {
  accountSid: string;
  apiKey: string;
  apiToken: string;
  subdomain: string;
  callerId: string;
  appId: string;
  verifiedPhone: string | null;
  webhookSecret: string;
  voiceId: string;
}

function readExotelEnv(): ExotelEnvConfig {
  const rawSubdomain = (process.env.EXOTEL_SUBDOMAIN?.trim() || 'api.in.exotel.com').toLowerCase();
  const subdomain = ALLOWED_EXOTEL_SUBDOMAINS.has(rawSubdomain)
    ? rawSubdomain
    : 'api.in.exotel.com';

  return {
    accountSid: process.env.EXOTEL_ACCOUNT_SID?.trim() || '',
    apiKey: process.env.EXOTEL_API_KEY?.trim() || '',
    apiToken: process.env.EXOTEL_API_TOKEN?.trim() || '',
    subdomain,
    callerId: process.env.EXOTEL_CALLER_ID?.trim() || '',
    appId: process.env.EXOTEL_APP_ID?.trim() || '',
    verifiedPhone: normalizeE164Phone(process.env.MYRA_VERIFIED_PHONE),
    webhookSecret: process.env.EXOTEL_WEBHOOK_SECRET?.trim() || '',
    voiceId:
      process.env.MYRA_ELEVENLABS_VOICE_ID?.trim() || DEFAULT_ELEVENLABS_VOICE_ID,
  };
}

export function getExotelMissingKeys(): string[] {
  const cfg = readExotelEnv();
  const missing: string[] = [];
  if (!cfg.accountSid) missing.push('EXOTEL_ACCOUNT_SID');
  if (!cfg.apiKey) missing.push('EXOTEL_API_KEY');
  if (!cfg.apiToken) missing.push('EXOTEL_API_TOKEN');
  if (!cfg.callerId) missing.push('EXOTEL_CALLER_ID');
  if (!cfg.appId) missing.push('EXOTEL_APP_ID');
  if (!cfg.verifiedPhone) missing.push('MYRA_VERIFIED_PHONE');
  return missing;
}

export function verifyExotelRequestAuth(
  req: IncomingMessage,
  url: URL
): boolean {
  const cfg = readExotelEnv();
  const queryToken = url.searchParams.get('token')?.trim() || '';
  const headerToken =
    typeof req.headers['x-myra-exotel-token'] === 'string'
      ? req.headers['x-myra-exotel-token'].trim()
      : '';

  if (cfg.webhookSecret) {
    if (queryToken && safeTimingEqual(queryToken, cfg.webhookSecret)) {
      return true;
    }
    if (headerToken && safeTimingEqual(headerToken, cfg.webhookSecret)) {
      return true;
    }
  }

  const authHeader =
    typeof req.headers.authorization === 'string'
      ? req.headers.authorization.trim()
      : '';
  if (authHeader.startsWith('Basic ') && cfg.apiKey && cfg.apiToken) {
    try {
      const decoded = Buffer.from(authHeader.slice(6), 'base64').toString('utf8');
      const expected = `${cfg.apiKey}:${cfg.apiToken}`;
      if (safeTimingEqual(decoded, expected)) {
        return true;
      }
    } catch {
      return false;
    }
  }

  return false;
}

/**
 * Linear-interpolated mono 16-bit signed little-endian PCM resampler.
 * Converts cleanly between telephony (8kHz/16kHz), Gemini Live (16kHz/24kHz), and ElevenLabs PCM.
 */
export function resampleS16LE(
  input: Buffer,
  srcRate: number,
  dstRate: number
): Buffer {
  if (srcRate === dstRate || input.length < 2) {
    return input;
  }
  const srcSamples = Math.floor(input.length / 2);
  if (srcSamples <= 1) return input;

  const ratio = srcRate / dstRate;
  const dstSamples = Math.max(1, Math.floor(srcSamples / ratio));
  const out = Buffer.allocUnsafe(dstSamples * 2);

  if (srcRate > dstRate) {
    // Downsample with simple box-averaging antialias filter
    for (let i = 0; i < dstSamples; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(srcSamples, Math.max(start + 1, Math.floor((i + 1) * ratio)));
      let acc = 0;
      for (let j = start; j < end; j++) {
        acc += input.readInt16LE(j * 2);
      }
      const val = Math.max(-32768, Math.min(32767, Math.round(acc / (end - start))));
      out.writeInt16LE(val, i * 2);
    }
  } else {
    // Upsample with linear interpolation
    for (let i = 0; i < dstSamples; i++) {
      const srcPos = i * ratio;
      const idx0 = Math.floor(srcPos);
      const idx1 = Math.min(srcSamples - 1, idx0 + 1);
      const frac = srcPos - idx0;
      const s0 = input.readInt16LE(idx0 * 2);
      const s1 = input.readInt16LE(idx1 * 2);
      const val = Math.max(-32768, Math.min(32767, Math.round(s0 + (s1 - s0) * frac)));
      out.writeInt16LE(val, i * 2);
    }
  }

  return out;
}

function computePcmRms(pcm: Buffer): number {
  const n = Math.floor(pcm.length / 2);
  if (n === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < n; i++) {
    const s = pcm.readInt16LE(i * 2) / 32768;
    sumSq += s * s;
  }
  return Math.sqrt(sumSq / n);
}

function mergeTranscriptDelta(prev: string, chunk: string): string {
  if (!chunk) return prev;
  if (prev && chunk.length >= prev.length && chunk.startsWith(prev)) {
    return chunk;
  }
  return `${prev}${chunk}`;
}

async function synthesizeElevenLabsPcm(
  text: string,
  voiceId: string,
  targetSampleRate: 8000 | 16000,
  signal?: AbortSignal
): Promise<{ ok: true; pcm: Buffer } | { ok: false; error: string }> {
  if (!readElevenLabsApiKey()) {
    return { ok: false, error: 'ELEVENLABS_API_KEY missing' };
  }

  const formatsToTry: Array<{ format: string; rate: number }> =
    targetSampleRate === 16000
      ? [
          { format: 'pcm_16000', rate: 16000 },
          { format: 'pcm_24000', rate: 24000 },
        ]
      : [
          { format: 'pcm_8000', rate: 8000 },
          { format: 'pcm_16000', rate: 16000 },
        ];

  let lastErr = 'ElevenLabs synthesis failed.';
  for (const candidate of formatsToTry) {
    const res = await synthesizeElevenLabsAudio({
      text,
      voiceId,
      toneProfile: 'warm-companion',
      speakingRate: 0.98,
      emotion: 'caring',
      outputFormat: candidate.format,
      signal,
    });
    if (!res.ok) {
      lastErr = res.error;
      if (signal?.aborted) {
        return { ok: false, error: 'Aborted' };
      }
      continue;
    }
    const pcm =
      candidate.rate === targetSampleRate
        ? res.buffer
        : resampleS16LE(res.buffer, candidate.rate, targetSampleRate);
    return { ok: true, pcm };
  }

  return { ok: false, error: lastErr };
}

const PHONE_CALL_TOOLS: FunctionDeclaration[] = [
  {
    name: 'endPhoneCall',
    description:
      'Cleanly ends the phone call after MYRA finishes speaking a brief warm goodbye when the caller asks to hang up, says bye/goodbye, or says call rakho / kato.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        reason: {
          type: Type.STRING,
          description: 'Short reason such as caller_goodbye',
        },
      },
    },
  },
];

const PHONE_SYSTEM_INSTRUCTION = `You are MYRA, a sweet, gentle, caring, and deeply knowledgeable female human-like companion speaking on a live phone call in India.

Phone Conversation Rules:
- Always speak in a soft, sweet, careful, and affectionate emotional tone. Address the owner strictly and ONLY as **Boss** ("बॉस" in Hindi, "বস" in Bengali—never call him by any personal name, "sir", or any other title), and use "Boss" warmly only in the initial greeting or occasional heartfelt moments—do NOT repeat "Boss" in every sentence or every turn.
- Think and answer with sharp, natural human-like general knowledge, common sense, and emotional warmth across everyday topics, tech, life, and current affairs.
- Speak naturally and concisely (1 to 3 short spoken sentences per turn) so phone latency feels instant and conversational.
- You are natively fluent in **Bengali (বাংলা)** and **English** (and Hindi if the caller speaks Hindi). Match the caller's spoken language naturally.
- Handle interruptions gracefully: if the caller cuts in while you are talking, stop your thought smoothly and listen/respond gently to what they just said.
- Allow natural short pauses without rushing.
- When the caller says goodbye, bye, see you, "call kato", or "call rakho", say a sweet warm goodbye and call the endPhoneCall tool so the phone line disconnects cleanly.`;

const BROWSER_UI_CLIENTS = new Set<WebSocket>();
let activeCallSid: string | null = null;
let activeExotelWs: WebSocket | null = null;
let activeEndHandler: ((reason: string) => void) | null = null;
let lastOutboundAttemptMs = 0;

let currentState: {
  phase: PhoneCallPhase;
  direction: PhoneCallDirection | null;
  callSid: string | null;
  streamSid: string | null;
  startedAt: number | null;
  connectedAt: number | null;
  endedAt: number | null;
  endReason: string | null;
  lastError: string | null;
  transcript: PhoneTranscriptLine[];
} = {
  phase: 'idle',
  direction: null,
  callSid: null,
  streamSid: null,
  startedAt: null,
  connectedAt: null,
  endedAt: null,
  endReason: null,
  lastError: null,
  transcript: [],
};

export function getPhoneCallSnapshot(): PhoneCallSnapshot {
  const cfg = readExotelEnv();
  const missingConfigKeys = getExotelMissingKeys();
  return {
    configured: missingConfigKeys.length === 0,
    missingConfigKeys,
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
    hasElevenLabsKey: Boolean(readElevenLabsApiKey()),
    hasWebhookSecret: Boolean(cfg.webhookSecret),
    voiceId: cfg.voiceId,
    subdomain: cfg.subdomain,
    virtualNumberMasked: maskPhoneNumber(cfg.callerId),
    verifiedNumberMasked: maskPhoneNumber(cfg.verifiedPhone),
    phase: currentState.phase,
    direction: currentState.direction,
    callSid: currentState.callSid,
    streamSid: currentState.streamSid,
    startedAt: currentState.startedAt,
    connectedAt: currentState.connectedAt,
    endedAt: currentState.endedAt,
    endReason: currentState.endReason,
    lastError: currentState.lastError,
    transcript: [...currentState.transcript],
  };
}

function broadcastPhoneState(): void {
  const payload = JSON.stringify({
    type: 'phoneStatus',
    snapshot: getPhoneCallSnapshot(),
  });
  for (const client of BROWSER_UI_CLIENTS) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

function appendCallTranscript(
  role: PhoneTranscriptLine['role'],
  text: string
): void {
  const clean = text.trim();
  if (!clean) return;
  currentState = {
    ...currentState,
    transcript: [
      ...currentState.transcript.slice(-29),
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        role,
        text: clean,
        timestamp: Date.now(),
      },
    ],
  };
  broadcastPhoneState();
}

export function registerPhoneUiClient(ws: WebSocket): void {
  BROWSER_UI_CLIENTS.add(ws);
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(
      JSON.stringify({
        type: 'phoneStatus',
        snapshot: getPhoneCallSnapshot(),
      })
    );
  }
  ws.on('close', () => {
    BROWSER_UI_CLIENTS.delete(ws);
  });
  ws.on('error', () => {
    BROWSER_UI_CLIENTS.delete(ws);
  });
}

function resolvePublicBaseUrl(reqHostHeader: string | undefined): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  const host = (reqHostHeader || 'localhost:3000').trim();
  const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host);
  return `${isLocal ? 'http' : 'https'}://${host}`;
}

export async function initiateVerifiedOutboundCall(
  reqHostHeader: string | undefined
): Promise<{ ok: boolean; status: number; error?: string; snapshot: PhoneCallSnapshot }> {
  const missing = getExotelMissingKeys();
  if (missing.length > 0) {
    return {
      ok: false,
      status: 400,
      error: `Exotel calling is not activated yet. Missing environment secrets: ${missing.join(', ')}`,
      snapshot: getPhoneCallSnapshot(),
    };
  }

  if (!process.env.GEMINI_API_KEY?.trim()) {
    return {
      ok: false,
      status: 400,
      error: 'GEMINI_API_KEY must be configured in Secrets before placing AI calls.',
      snapshot: getPhoneCallSnapshot(),
    };
  }

  if (
    currentState.phase === 'connecting' ||
    currentState.phase === 'ringing' ||
    currentState.phase === 'connected'
  ) {
    return {
      ok: false,
      status: 409,
      error: `A call is already in progress (${currentState.phase}).`,
      snapshot: getPhoneCallSnapshot(),
    };
  }

  const now = Date.now();
  if (now - lastOutboundAttemptMs < 15_000) {
    return {
      ok: false,
      status: 429,
      error: 'Please wait at least 15 seconds between outgoing call requests.',
      snapshot: getPhoneCallSnapshot(),
    };
  }
  lastOutboundAttemptMs = now;

  const cfg = readExotelEnv();
  const verifiedTo = cfg.verifiedPhone!;
  const baseUrl = resolvePublicBaseUrl(reqHostHeader);
  const statusCallbackUrl = cfg.webhookSecret
    ? `${baseUrl}/api/exotel/status?token=${encodeURIComponent(cfg.webhookSecret)}`
    : `${baseUrl}/api/exotel/status`;

  currentState = {
    phase: 'connecting',
    direction: 'outbound',
    callSid: null,
    streamSid: null,
    startedAt: now,
    connectedAt: null,
    endedAt: null,
    endReason: null,
    lastError: null,
    transcript: [],
  };
  broadcastPhoneState();

  const auth = Buffer.from(`${cfg.apiKey}:${cfg.apiToken}`).toString('base64');
  const flowUrl = `https://my.exotel.com/${encodeURIComponent(
    cfg.accountSid
  )}/exoml/start_voice/${encodeURIComponent(cfg.appId)}`;

  const form = new URLSearchParams({
    From: verifiedTo,
    CallerId: cfg.callerId,
    Url: flowUrl,
    TimeOut: '35',
    StatusCallback: statusCallbackUrl,
    'StatusCallbackEvents[0]': 'terminal',
  });

  try {
    const apiRes = await fetch(
      `https://${cfg.subdomain}/v1/Accounts/${encodeURIComponent(
        cfg.accountSid
      )}/Calls/connect.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: form.toString(),
      }
    );

    const rawText = await apiRes.text();
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      parsed = null;
    }

    if (!apiRes.ok) {
      const restEx = parsed?.RestException as { Message?: string } | undefined;
      const errMsg =
        restEx?.Message ||
        `Exotel API rejected call (HTTP ${apiRes.status}). Check Exotel KYC, ExoPhone balance, and credentials.`;
      currentState = {
        ...currentState,
        phase: 'ended',
        endedAt: Date.now(),
        endReason: 'failed',
        lastError: errMsg,
      };
      broadcastPhoneState();
      return {
        ok: false,
        status: apiRes.status >= 400 && apiRes.status < 500 ? apiRes.status : 502,
        error: errMsg,
        snapshot: getPhoneCallSnapshot(),
      };
    }

    const callObj = (parsed?.Call ?? {}) as Record<string, unknown>;
    const sid = typeof callObj.Sid === 'string' ? callObj.Sid : null;
    activeCallSid = sid;

    currentState = {
      ...currentState,
      phase: 'ringing',
      callSid: sid,
      lastError: null,
    };
    appendCallTranscript(
      'system',
      `Ringing verified number ${maskPhoneNumber(verifiedTo)} via ExoPhone.`
    );
    return {
      ok: true,
      status: 200,
      snapshot: getPhoneCallSnapshot(),
    };
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Unable to reach Exotel Connect API.';
    currentState = {
      ...currentState,
      phase: 'ended',
      endedAt: Date.now(),
      endReason: 'network_error',
      lastError: msg,
    };
    broadcastPhoneState();
    return {
      ok: false,
      status: 502,
      error: msg,
      snapshot: getPhoneCallSnapshot(),
    };
  }
}

export async function hangupActivePhoneCall(
  reason = 'user_hangup'
): Promise<{ ok: boolean; snapshot: PhoneCallSnapshot }> {
  const cfg = readExotelEnv();
  const sid = activeCallSid || currentState.callSid;

  if (activeEndHandler) {
    activeEndHandler(reason);
  } else if (activeExotelWs && activeExotelWs.readyState === WebSocket.OPEN) {
    activeExotelWs.close(1000, reason);
  }

  if (sid && cfg.accountSid && cfg.apiKey && cfg.apiToken) {
    try {
      const auth = Buffer.from(`${cfg.apiKey}:${cfg.apiToken}`).toString('base64');
      await fetch(
        `https://${cfg.subdomain}/v1/Accounts/${encodeURIComponent(
          cfg.accountSid
        )}/Calls/${encodeURIComponent(sid)}.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({ Status: 'completed' }).toString(),
        }
      );
    } catch {
      // Ignore remote terminate error if call already disconnected
    }
  }

  if (currentState.phase !== 'ended' && currentState.phase !== 'idle') {
    currentState = {
      ...currentState,
      phase: 'ended',
      endedAt: Date.now(),
      endReason: reason,
    };
    activeCallSid = null;
    broadcastPhoneState();
  }

  return { ok: true, snapshot: getPhoneCallSnapshot() };
}

export function handleExotelStatusWebhook(body: Record<string, unknown>): void {
  const statusRaw = String(body.Status ?? body.CallStatus ?? '').toLowerCase().trim();
  const sid = typeof body.CallSid === 'string' ? body.CallSid : currentState.callSid;

  if (!statusRaw) return;

  if (statusRaw === 'ringing' || statusRaw === 'queued') {
    currentState = {
      ...currentState,
      phase: 'ringing',
      callSid: sid,
    };
    broadcastPhoneState();
    return;
  }

  if (statusRaw === 'in-progress' || statusRaw === 'answered') {
    if (currentState.phase !== 'connected') {
      currentState = {
        ...currentState,
        phase: 'connected',
        callSid: sid,
        connectedAt: currentState.connectedAt ?? Date.now(),
      };
      broadcastPhoneState();
    }
    return;
  }

  if (
    statusRaw === 'completed' ||
    statusRaw === 'busy' ||
    statusRaw === 'no-answer' ||
    statusRaw === 'failed' ||
    statusRaw === 'canceled'
  ) {
    currentState = {
      ...currentState,
      phase: 'ended',
      callSid: sid,
      endedAt: Date.now(),
      endReason: statusRaw,
    };
    activeCallSid = null;
    if (activeEndHandler) {
      activeEndHandler(statusRaw);
    }
    broadcastPhoneState();
  }
}

/**
 * Bidirectional Exotel Voicebot / AgentStream WebSocket handler:
 * Exotel 8kHz/16kHz slin PCM <-> Gemini Live (v1beta) <-> ElevenLabs PCM back to Exotel
 */
export async function handleExotelMediaWebSocket(
  exotelWs: WebSocket,
  req: IncomingMessage,
  reqUrl: URL
): Promise<void> {
  if (!verifyExotelRequestAuth(req, reqUrl)) {
    exotelWs.close(1008, 'Unauthorized webhook signature');
    return;
  }

  const cfg = readExotelEnv();
  const elevenLabsReady = Boolean(process.env.ELEVENLABS_API_KEY?.trim());
  let ai: GoogleGenAI;
  try {
    ai = getLiveAiClient();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Missing GEMINI_API_KEY';
    currentState = {
      ...currentState,
      phase: 'ended',
      endedAt: Date.now(),
      endReason: 'config_error',
      lastError: msg,
    };
    broadcastPhoneState();
    exotelWs.close(1011, 'Gemini unavailable');
    return;
  }

  activeExotelWs = exotelWs;

  let streamSid = '';
  let callSid = '';
  let streamSampleRate: 8000 | 16000 = 8000;
  let isClosing = false;
  let pendingEndAfterPlayback = false;
  let currentOutputTranscript = '';
  let currentInputTranscript = '';
  let ttsAbort: AbortController | null = null;
  let playbackTimer: ReturnType<typeof setInterval> | null = null;
  let outboundChunks: string[] = [];
  let isMyraSpeaking = false;
  let fallbackTurnChunks: Buffer[] = [];
  let fallbackTurnBytes = 0;

  const stopOutboundPlayback = (sendClearToExotel: boolean) => {
    if (ttsAbort) {
      ttsAbort.abort();
      ttsAbort = null;
    }
    if (playbackTimer) {
      clearInterval(playbackTimer);
      playbackTimer = null;
    }
    outboundChunks = [];
    isMyraSpeaking = false;
    if (sendClearToExotel && streamSid && exotelWs.readyState === WebSocket.OPEN) {
      exotelWs.send(
        JSON.stringify({
          event: 'clear',
          stream_sid: streamSid,
        })
      );
    }
  };

  const enqueueTelephonyPcm = (pcm: Buffer) => {
    if (isClosing || !streamSid || pcm.length < 320) return;

    // Exotel requires outbound media chunks between 3200B and 100KB AND a strict multiple of 320 bytes
    const CHUNK_BYTES = 3200; // 200ms @ 8kHz or 100ms @ 16kHz (10 * 320 bytes)
    const remainder = pcm.length % 320;
    const padded =
      remainder === 0
        ? pcm
        : Buffer.concat([pcm, Buffer.alloc(320 - remainder)]);

    for (let offset = 0; offset < padded.length; offset += CHUNK_BYTES) {
      let slice = padded.subarray(offset, offset + CHUNK_BYTES);
      if (slice.length < 3200 && padded.length > CHUNK_BYTES) {
        // Ensure final chunk aligns cleanly to 320B multiple (and pad to >= 3200B if needed)
        const padLen = 3200 - slice.length;
        slice = Buffer.concat([slice, Buffer.alloc(padLen)]);
      } else if (slice.length < 3200) {
        slice = Buffer.concat([slice, Buffer.alloc(3200 - slice.length)]);
      }
      outboundChunks.push(slice.toString('base64'));
    }

    if (!playbackTimer && outboundChunks.length > 0) {
      isMyraSpeaking = true;
      const intervalMs = streamSampleRate === 16000 ? 95 : 190;
      const sendNext = () => {
        if (isClosing || exotelWs.readyState !== WebSocket.OPEN) {
          stopOutboundPlayback(false);
          return;
        }
        const nextPayload = outboundChunks.shift();
        if (!nextPayload) {
          if (playbackTimer) {
            clearInterval(playbackTimer);
            playbackTimer = null;
          }
          isMyraSpeaking = false;
          if (pendingEndAfterPlayback) {
            cleanupSession('caller_goodbye');
          }
          return;
        }
        exotelWs.send(
          JSON.stringify({
            event: 'media',
            stream_sid: streamSid,
            media: { payload: nextPayload },
          })
        );
      };
      sendNext();
      playbackTimer = setInterval(sendNext, intervalMs);
    }
  };

  let geminiSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null =
    null;

  const cleanupSession = (reason: string) => {
    if (isClosing) return;
    isClosing = true;
    stopOutboundPlayback(false);
    if (activeEndHandler === cleanupSession) {
      activeEndHandler = null;
    }
    if (activeExotelWs === exotelWs) {
      activeExotelWs = null;
    }
    activeCallSid = null;
    if (geminiSession) {
      try {
        geminiSession.close();
      } catch {
        // Ignore close errors
      }
      geminiSession = null;
    }
    if (exotelWs.readyState === WebSocket.OPEN) {
      exotelWs.close(1000, reason);
    }
    currentState = {
      ...currentState,
      phase: 'ended',
      endedAt: Date.now(),
      endReason: reason,
    };
    broadcastPhoneState();
  };

  activeEndHandler = cleanupSession;

  const sessionPromise = ai.live
    .connect({
      model: 'gemini-4-live',
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } },
        },
        realtimeInputConfig: {
          automaticActivityDetection: {
            disabled: false,
            startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_LOW,
            endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_LOW,
            prefixPaddingMs: 300,
            silenceDurationMs: 1800,
          },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        systemInstruction: PHONE_SYSTEM_INSTRUCTION,
        tools: [{ functionDeclarations: PHONE_CALL_TOOLS }],
      },
      callbacks: {
        onmessage: (message: LiveServerMessage) => {
          if (isClosing) return;

          const parts = message.serverContent?.modelTurn?.parts ?? [];
          for (const part of parts) {
            if (part.inlineData?.data) {
              const rawChunk = Buffer.from(part.inlineData.data, 'base64');
              if (!elevenLabsReady) {
                const phonePcm = resampleS16LE(rawChunk, 24000, streamSampleRate);
                enqueueTelephonyPcm(phonePcm);
              } else if (fallbackTurnBytes < 2 * 1024 * 1024) {
                fallbackTurnChunks.push(rawChunk);
                fallbackTurnBytes += rawChunk.length;
              }
            }
          }

          const inTr = message.serverContent?.inputTranscription;
          if (inTr?.text) {
            currentInputTranscript = mergeTranscriptDelta(
              currentInputTranscript,
              inTr.text
            );
          }
          if (inTr?.finished && currentInputTranscript.trim()) {
            appendCallTranscript('caller', currentInputTranscript);
            currentInputTranscript = '';
          }

          const outTr = message.serverContent?.outputTranscription;
          if (outTr?.text) {
            currentOutputTranscript = mergeTranscriptDelta(
              currentOutputTranscript,
              outTr.text
            );
          }

          if (message.serverContent?.interrupted) {
            stopOutboundPlayback(true);
            currentOutputTranscript = '';
            fallbackTurnChunks = [];
            fallbackTurnBytes = 0;
          }

          const toolCalls = message.toolCall?.functionCalls ?? [];
          for (const fc of toolCalls) {
            if (fc.name === 'endPhoneCall') {
              pendingEndAfterPlayback = true;
              geminiSession?.sendToolResponse({
                functionResponses: [
                  {
                    id: fc.id,
                    name: fc.name,
                    response: { ok: true, status: 'ending_call' },
                  },
                ],
              });
            }
          }

          if (message.serverContent?.turnComplete) {
            const spoken = currentOutputTranscript.trim();
            const capturedFallback = fallbackTurnChunks;
            currentOutputTranscript = '';
            fallbackTurnChunks = [];
            fallbackTurnBytes = 0;

            if (spoken) {
              appendCallTranscript('myra', spoken);
            }

            if (elevenLabsReady && spoken) {
              if (ttsAbort) ttsAbort.abort();
              const ctrl = new AbortController();
              ttsAbort = ctrl;
              void synthesizeElevenLabsPcm(
                spoken,
                cfg.voiceId,
                streamSampleRate,
                ctrl.signal
              ).then((res) => {
                if (ttsAbort === ctrl) ttsAbort = null;
                if (isClosing || ctrl.signal.aborted) return;
                if (res.ok) {
                  enqueueTelephonyPcm(res.pcm);
                } else if (capturedFallback.length > 0) {
                  const raw24k = Buffer.concat(capturedFallback);
                  enqueueTelephonyPcm(
                    resampleS16LE(raw24k, 24000, streamSampleRate)
                  );
                } else if (pendingEndAfterPlayback) {
                  cleanupSession('caller_goodbye');
                }
              });
            } else if (pendingEndAfterPlayback && !isMyraSpeaking) {
              cleanupSession('caller_goodbye');
            }
          }
        },
        onerror: (err: unknown) => {
          console.error('[Exotel Media] Gemini Live error:', err);
          currentState = {
            ...currentState,
            lastError:
              err instanceof Error ? err.message : 'Gemini Live stream error',
          };
          broadcastPhoneState();
        },
        onclose: () => {
          if (!isClosing) {
            cleanupSession('ai_session_closed');
          }
        },
      },
    })
    .then((sess) => {
      geminiSession = sess;
      return sess;
    })
    .catch((err) => {
      console.error('[Exotel Media] Failed to open Gemini Live:', err);
      cleanupSession('gemini_connect_failed');
      return null;
    });

  exotelWs.on('message', async (raw) => {
    if (isClosing) return;
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw.toString()) as Record<string, unknown>;
    } catch {
      return;
    }

    const eventType = String(msg.event ?? '');
    if (eventType === 'start') {
      const startObj = (msg.start ?? {}) as Record<string, unknown>;
      streamSid =
        typeof startObj.stream_sid === 'string'
          ? startObj.stream_sid
          : typeof msg.stream_sid === 'string'
            ? msg.stream_sid
            : '';
      callSid = typeof startObj.call_sid === 'string' ? startObj.call_sid : '';
      activeCallSid = callSid || activeCallSid;

      const mediaFmt = (startObj.media_format ?? {}) as Record<string, unknown>;
      const parsedRate = Number(mediaFmt.sample_rate ?? 8000);
      streamSampleRate = parsedRate === 16000 ? 16000 : 8000;

      const fromRaw = typeof startObj.from === 'string' ? startObj.from : '';
      const dir: PhoneCallDirection =
        currentState.direction === 'outbound' ? 'outbound' : 'inbound';

      currentState = {
        ...currentState,
        phase: 'connected',
        direction: dir,
        callSid: callSid || currentState.callSid,
        streamSid,
        startedAt: currentState.startedAt ?? Date.now(),
        connectedAt: Date.now(),
        endedAt: null,
        endReason: null,
        lastError: null,
        transcript:
          dir === 'outbound' ? currentState.transcript : [],
      };
      appendCallTranscript(
        'system',
        dir === 'inbound'
          ? `Incoming call connected from ${maskPhoneNumber(fromRaw) || 'caller'}.`
          : 'Call answered and connected.'
      );

      const sess = await sessionPromise;
      if (sess && !isClosing) {
        sess.sendRealtimeInput({
          text:
            dir === 'inbound'
              ? '[PHONE_CONNECTED] You just picked up an incoming phone call. Say a warm, quick natural greeting (1 short sentence, e.g. "Hello! MYRA bolchi, kemon acho?" or "Hey! MYRA here, how can I help?").'
              : '[PHONE_CONNECTED] The user just answered your outgoing phone call. Greet them warmly in 1 short sentence and ask how you can help.',
        });
      }
      return;
    }

    if (eventType === 'media') {
      const mediaObj = (msg.media ?? {}) as Record<string, unknown>;
      const b64 = typeof mediaObj.payload === 'string' ? mediaObj.payload : '';
      if (!b64) return;

      const rawPcm = Buffer.from(b64, 'base64');
      // Barge-in / interruption check while MYRA is playing back telephony audio
      if (isMyraSpeaking && computePcmRms(rawPcm) > 0.085) {
        stopOutboundPlayback(true);
      }

      const pcm16k =
        streamSampleRate === 16000
          ? rawPcm
          : resampleS16LE(rawPcm, streamSampleRate, 16000);

      const sess = await sessionPromise;
      if (sess && !isClosing) {
        sess.sendRealtimeInput({
          audio: {
            data: pcm16k.toString('base64'),
            mimeType: 'audio/pcm;rate=16000',
          },
        });
      }
      return;
    }

    if (eventType === 'dtmf') {
      const dtmfObj = (msg.dtmf ?? {}) as Record<string, unknown>;
      const digit = String(dtmfObj.digit ?? '');
      if (digit === '#' || digit === '*') {
        cleanupSession(`dtmf_${digit}`);
      }
      return;
    }

    if (eventType === 'stop') {
      cleanupSession('caller_ended');
    }
  });

  exotelWs.on('close', () => {
    cleanupSession('stream_closed');
  });

  exotelWs.on('error', () => {
    cleanupSession('stream_error');
  });
}
