/**
 * Server-side Gemini API Rate Limiter, Concurrency Queue, Deduplicator,
 * Retry-After Parser & Quota Circuit Breaker.
 *
 * Design guarantees:
 *  - Limits concurrent Gemini calls so bursts never trigger HTTP 429 storms.
 *  - Enforces minimum spacing between requests.
 *  - Coalesces identical in-flight requests so duplicates share one upstream call.
 *  - Parses Retry-After HTTP headers and Google RPC RetryInfo.retryDelay.
 *  - Uses bounded exponential backoff with jitter (NEVER retries indefinitely).
 *  - NEVER automatically switches to a paid model on HTTP 429.
 *  - Fails fast with clear quota/rate-limit guidance when quota is exhausted.
 */

export interface GeminiErrorDetails {
  status: number;
  message: string;
  code:
    | 'QUOTA_EXHAUSTED'
    | 'RATE_LIMIT_EXCEEDED'
    | 'SERVICE_UNAVAILABLE'
    | 'AUTH_ERROR'
    | 'BAD_REQUEST'
    | 'TIMEOUT'
    | 'UNKNOWN';
  retryAfterSeconds: number | null;
  quotaExhausted: boolean;
  rateLimited: boolean;
  transient: boolean;
  userMessage: string;
}

function parseRetryDelaySeconds(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.ceil(raw);
  }
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Plain integer/float seconds ("30", "12.5") or duration ("28s", "1.5s")
  const secMatch = trimmed.match(/^(\d+(?:\.\d+)?)s?$/i);
  if (secMatch) {
    const val = Number(secMatch[1]);
    return Number.isFinite(val) && val > 0 ? Math.ceil(val) : null;
  }

  // HTTP-date format (Retry-After header)
  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    const diffMs = parsedDate - Date.now();
    return diffMs > 0 ? Math.ceil(diffMs / 1000) : 1;
  }

  return null;
}

function readRetryAfterHeader(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null;
  const rec = err as {
    headers?: { get?: (k: string) => string | null; [k: string]: unknown };
    response?: { headers?: { get?: (k: string) => string | null; [k: string]: unknown } };
  };
  const headerContainers = [rec.headers, rec.response?.headers].filter(Boolean);
  for (const h of headerContainers) {
    if (!h) continue;
    const raw =
      typeof h.get === 'function'
        ? h.get('retry-after') ?? h.get('Retry-After')
        : (h['retry-after'] as string | undefined) ?? (h['Retry-After'] as string | undefined);
    const parsed = parseRetryDelaySeconds(raw);
    if (parsed !== null) return parsed;
  }
  return null;
}

export function parseGeminiErrorDetails(err: unknown): GeminiErrorDetails {
  const statusRaw = (err as { status?: number; code?: number })?.status;
  let status = typeof statusRaw === 'number' ? statusRaw : 500;
  let rawMsg =
    err instanceof Error ? err.message : 'Unable to reach Gemini service.';
  let retryAfterSeconds = readRetryAfterHeader(err);
  let grpcStatus = '';

  // Try parsing structured Google API JSON error message
  try {
    const jsonStart = rawMsg.indexOf('{');
    const jsonStr = jsonStart >= 0 ? rawMsg.slice(jsonStart) : rawMsg;
    const parsed = JSON.parse(jsonStr) as {
      error?: {
        code?: number;
        message?: string;
        status?: string;
        details?: Array<{
          '@type'?: string;
          retryDelay?: string;
          violations?: Array<{ quotaId?: string; quotaMetric?: string; description?: string }>;
        }>;
      };
    };
    if (parsed?.error) {
      if (typeof parsed.error.code === 'number') {
        status = parsed.error.code;
      }
      if (parsed.error.status) {
        grpcStatus = parsed.error.status;
      }
      if (parsed.error.message) {
        rawMsg = parsed.error.message;
      }
      if (Array.isArray(parsed.error.details)) {
        for (const d of parsed.error.details) {
          if (d?.retryDelay && retryAfterSeconds === null) {
            const parsedDelay = parseRetryDelaySeconds(d.retryDelay);
            if (parsedDelay !== null) retryAfterSeconds = parsedDelay;
          }
        }
      }
    }
  } catch {
    // Plain text message — keep as-is
  }

  // Fallback: extract "Please retry in 28.4s" from Google error message text
  if (retryAfterSeconds === null) {
    const inlineMatch = rawMsg.match(/retry\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*s/i);
    if (inlineMatch) {
      const val = Number(inlineMatch[1]);
      if (Number.isFinite(val) && val > 0) retryAfterSeconds = Math.ceil(val);
    }
  }

  const normalizedStatus = status >= 400 && status < 600 ? status : 500;
  const isDailyOrHardQuota =
    /per\s*day|PerDay|daily\s+quota|daily\s+limit|limit:\s*0|exceeded\s+your\s+current\s+quota|billing|plan\s+and\s+billing/i.test(
      rawMsg
    ) ||
    (retryAfterSeconds !== null && retryAfterSeconds >= 120);

  const isRateLimit =
    normalizedStatus === 429 ||
    grpcStatus === 'RESOURCE_EXHAUSTED' ||
    /RESOURCE_EXHAUSTED|rate\s*limit|too\s+many\s+requests|quota\s+exceeded/i.test(rawMsg);

  if (isRateLimit) {
    if (isDailyOrHardQuota) {
      const waitNote =
        retryAfterSeconds !== null
          ? ` Please retry in about ${retryAfterSeconds}s or after your daily quota resets.`
          : ' Please wait for your API quota to reset or increase your available quota in your API billing settings.';
      return {
        status: 429,
        message: rawMsg,
        code: 'QUOTA_EXHAUSTED',
        retryAfterSeconds,
        quotaExhausted: true,
        rateLimited: true,
        transient: false,
        userMessage: `Gemini API quota is exhausted (HTTP 429).${waitNote}`,
      };
    }

    const waitSec = retryAfterSeconds ?? 30;
    return {
      status: 429,
      message: rawMsg,
      code: 'RATE_LIMIT_EXCEEDED',
      retryAfterSeconds: waitSec,
      quotaExhausted: false,
      rateLimited: true,
      transient: true,
      userMessage: `Gemini API rate limit reached (HTTP 429). Please wait about ${waitSec} seconds before sending another request.`,
    };
  }

  if (
    normalizedStatus === 503 ||
    grpcStatus === 'UNAVAILABLE' ||
    /high demand|UNAVAILABLE|overloaded/i.test(rawMsg)
  ) {
    return {
      status: 503,
      message: rawMsg,
      code: 'SERVICE_UNAVAILABLE',
      retryAfterSeconds: retryAfterSeconds ?? 3,
      quotaExhausted: false,
      rateLimited: false,
      transient: true,
      userMessage:
        'Gemini service is temporarily overloaded (HTTP 503). Please try again in a few seconds.',
    };
  }

  if (normalizedStatus === 401 || normalizedStatus === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(rawMsg)) {
    return {
      status: normalizedStatus,
      message: rawMsg,
      code: 'AUTH_ERROR',
      retryAfterSeconds: null,
      quotaExhausted: false,
      rateLimited: false,
      transient: false,
      userMessage:
        'Gemini API authentication failed. Please check the API key configured in Settings > Secrets.',
    };
  }

  if (normalizedStatus === 408 || /timeout|aborted/i.test(rawMsg)) {
    return {
      status: 504,
      message: rawMsg,
      code: 'TIMEOUT',
      retryAfterSeconds: null,
      quotaExhausted: false,
      rateLimited: false,
      transient: false,
      userMessage: 'Gemini request timed out. Please try again.',
    };
  }

  if (normalizedStatus === 400) {
    return {
      status: 400,
      message: rawMsg,
      code: 'BAD_REQUEST',
      retryAfterSeconds: null,
      quotaExhausted: false,
      rateLimited: false,
      transient: false,
      userMessage: rawMsg,
    };
  }

  return {
    status: normalizedStatus,
    message: rawMsg,
    code: 'UNKNOWN',
    retryAfterSeconds,
    quotaExhausted: false,
    rateLimited: false,
    transient: normalizedStatus >= 500 && normalizedStatus <= 504,
    userMessage: rawMsg,
  };
}

export class GeminiRateLimitError extends Error {
  readonly details: GeminiErrorDetails;
  constructor(details: GeminiErrorDetails) {
    super(details.userMessage);
    this.name = 'GeminiRateLimitError';
    this.details = details;
  }
}

interface QueueEntry {
  run: () => Promise<void>;
}

const DEFAULT_MAX_CONCURRENCY = 2;
const DEFAULT_MIN_SPACING_MS = 350;
const DEFAULT_MAX_RETRY_WAIT_MS = 8000;
const DEFAULT_MAX_ATTEMPTS = 2;

export class GeminiRequestQueue {
  private readonly maxConcurrency: number;
  private readonly minSpacingMs: number;
  private activeCount = 0;
  private lastStartAt = 0;
  private queue: QueueEntry[] = [];
  private drainTimer: ReturnType<typeof setTimeout> | null = null;
  private inFlight = new Map<string, Promise<unknown>>();
  private cooldownUntilByScope = new Map<string, { until: number; details: GeminiErrorDetails }>();

  constructor(options?: { maxConcurrency?: number; minSpacingMs?: number }) {
    this.maxConcurrency = options?.maxConcurrency ?? DEFAULT_MAX_CONCURRENCY;
    this.minSpacingMs = options?.minSpacingMs ?? DEFAULT_MIN_SPACING_MS;
  }

  getCooldown(scope: string): GeminiErrorDetails | null {
    const entry = this.cooldownUntilByScope.get(scope);
    if (!entry) return null;
    const remainingMs = entry.until - Date.now();
    if (remainingMs <= 0) {
      this.cooldownUntilByScope.delete(scope);
      return null;
    }
    const retryAfterSeconds = Math.ceil(remainingMs / 1000);
    return {
      ...entry.details,
      retryAfterSeconds,
      userMessage: entry.details.quotaExhausted
        ? `Gemini API quota is exhausted (HTTP 429). Please wait about ${retryAfterSeconds}s for reset or increase your available quota.`
        : `Gemini API rate limit cooldown active (HTTP 429). Please wait about ${retryAfterSeconds}s before retrying.`,
    };
  }

  setCooldown(scope: string, details: GeminiErrorDetails, seconds: number): void {
    const clampedSec = Math.max(5, Math.min(seconds, 30 * 60));
    this.cooldownUntilByScope.set(scope, {
      until: Date.now() + clampedSec * 1000,
      details,
    });
  }

  clearCooldown(scope?: string): void {
    if (scope) {
      this.cooldownUntilByScope.delete(scope);
    } else {
      this.cooldownUntilByScope.clear();
    }
  }

  getStats() {
    return {
      activeCount: this.activeCount,
      queueDepth: this.queue.length,
      inFlightDedupCount: this.inFlight.size,
      activeCooldowns: Array.from(this.cooldownUntilByScope.entries())
        .filter(([, v]) => v.until > Date.now())
        .map(([scope, v]) => ({
          scope,
          code: v.details.code,
          remainingSeconds: Math.ceil((v.until - Date.now()) / 1000),
        })),
    };
  }

  private scheduleDrain(): void {
    if (this.drainTimer !== null) return;
    if (this.activeCount >= this.maxConcurrency || this.queue.length === 0) return;

    const elapsed = Date.now() - this.lastStartAt;
    const waitMs = Math.max(0, this.minSpacingMs - elapsed);

    if (waitMs === 0) {
      this.drainOne();
      return;
    }

    this.drainTimer = setTimeout(() => {
      this.drainTimer = null;
      this.drainOne();
    }, waitMs);
  }

  private drainOne(): void {
    if (this.activeCount >= this.maxConcurrency || this.queue.length === 0) return;
    const next = this.queue.shift();
    if (!next) return;
    this.activeCount++;
    this.lastStartAt = Date.now();
    void next.run().finally(() => {
      this.activeCount = Math.max(0, this.activeCount - 1);
      this.scheduleDrain();
    });
    if (this.activeCount < this.maxConcurrency && this.queue.length > 0) {
      this.scheduleDrain();
    }
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({
        run: async () => {
          try {
            resolve(await task());
          } catch (err) {
            reject(err);
          }
        },
      });
      this.scheduleDrain();
    });
  }

  /**
   * Executes a Gemini call through:
   *  1. Cooldown check (fails fast without hitting upstream during active 429 cooldown).
   *  2. Duplicate in-flight coalescing (if `dedupKey` is provided).
   *  3. Concurrency queue + spacing throttle.
   *  4. Bounded exponential backoff + jitter (respecting Retry-After).
   */
  async execute<T>(
    options: {
      scope: string;
      model: string;
      dedupKey?: string;
      maxAttempts?: number;
      baseDelayMs?: number;
      maxRetryWaitMs?: number;
      skipCooldownCheck?: boolean;
      jitterFn?: () => number;
    },
    fn: () => Promise<T>
  ): Promise<T> {
    const scope = options.scope || 'gemini-text';
    const maxAttempts = Math.max(1, Math.min(options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS, 3));
    const baseDelayMs = options.baseDelayMs ?? 750;
    const maxRetryWaitMs = options.maxRetryWaitMs ?? DEFAULT_MAX_RETRY_WAIT_MS;
    const jitterFn = options.jitterFn ?? Math.random;

    if (!options.skipCooldownCheck) {
      const activeCooldown = this.getCooldown(scope);
      if (activeCooldown) {
        console.warn('[GeminiQueue]', {
          scope,
          model: options.model,
          status: 'blocked_by_cooldown',
          code: activeCooldown.code,
          retryAfterSeconds: activeCooldown.retryAfterSeconds,
        });
        throw new GeminiRateLimitError(activeCooldown);
      }
    }

    if (options.dedupKey) {
      const existing = this.inFlight.get(options.dedupKey);
      if (existing) {
        console.info('[GeminiQueue]', {
          scope,
          model: options.model,
          status: 'dedup_reused_inflight',
          dedupKey: options.dedupKey.slice(0, 48),
        });
        return existing as Promise<T>;
      }
    }

    const workPromise = this.enqueue(async () => {
      let lastDetails: GeminiErrorDetails | null = null;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          const result = await fn();
          return result;
        } catch (err) {
          const details = parseGeminiErrorDetails(err);
          lastDetails = details;

          console.warn('[GeminiQueue]', {
            scope,
            model: options.model,
            attempt,
            maxAttempts,
            status: details.status,
            code: details.code,
            retryAfterSeconds: details.retryAfterSeconds,
            queueDepth: this.queue.length,
            activeCount: this.activeCount,
          });

          // Daily/hard quota exhaustion: NEVER retry, set cooldown, fail immediately with clear message.
          if (details.quotaExhausted) {
            this.setCooldown(scope, details, details.retryAfterSeconds ?? 180);
            throw new GeminiRateLimitError(details);
          }

          // Non-transient error (400/401/403/etc.): fail immediately.
          if (!details.transient) {
            throw err;
          }

          // Rate limit with Retry-After longer than maxRetryWaitMs: don't hold the queue — set cooldown and fail fast.
          if (details.rateLimited && details.retryAfterSeconds !== null) {
            const requestedMs = details.retryAfterSeconds * 1000;
            if (requestedMs > maxRetryWaitMs || attempt >= maxAttempts) {
              this.setCooldown(scope, details, details.retryAfterSeconds);
              throw new GeminiRateLimitError(details);
            }
          }

          if (attempt >= maxAttempts) {
            if (details.rateLimited) {
              this.setCooldown(scope, details, details.retryAfterSeconds ?? 25);
              throw new GeminiRateLimitError(details);
            }
            throw err;
          }

          // Exponential backoff with jitter (respecting Retry-After header when present)
          const expMs = baseDelayMs * Math.pow(2, attempt - 1);
          const jitterMs = Math.floor(jitterFn() * 350);
          const retryAfterMs =
            details.retryAfterSeconds !== null ? details.retryAfterSeconds * 1000 : 0;
          const delayMs = Math.min(Math.max(expMs + jitterMs, retryAfterMs), maxRetryWaitMs);

          await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
      }
      throw new GeminiRateLimitError(
        lastDetails ?? parseGeminiErrorDetails(new Error('Gemini request failed.'))
      );
    });

    if (options.dedupKey) {
      this.inFlight.set(options.dedupKey, workPromise);
      void workPromise.finally(() => {
        if (this.inFlight.get(options.dedupKey!) === workPromise) {
          this.inFlight.delete(options.dedupKey!);
        }
      });
    }

    return workPromise;
  }
}

export const sharedGeminiQueue = new GeminiRequestQueue({
  maxConcurrency: 2,
  minSpacingMs: 350,
});

/**
 * Deterministic server-side agent-calling command detector.
 * Mirrors client intent routing so recognized EN/BN/HI/Banglish/Hinglish calling commands
 * NEVER invoke Gemini chat generation even if they reach `/api/agents/chat`.
 */
export type ServerCanonicalAgentId = 'MYRA' | 'FRIDAY' | 'JARVIS' | 'ULTRON' | 'VENOM';

const SERVER_AGENT_ALIASES_RAW: Array<{ id: ServerCanonicalAgentId; token: string }> = [
  { id: 'MYRA', token: 'myra' },
  { id: 'MYRA', token: 'maira' },
  { id: 'MYRA', token: 'mayra' },
  { id: 'MYRA', token: 'মাইরা' },
  { id: 'MYRA', token: 'মায়রা' },
  { id: 'MYRA', token: 'মায়রা' },
  { id: 'MYRA', token: 'मायरा' },
  { id: 'MYRA', token: 'माइरा' },
  { id: 'FRIDAY', token: 'friday' },
  { id: 'FRIDAY', token: 'ফ্রাইডে' },
  { id: 'FRIDAY', token: 'फ्राइडे' },
  { id: 'FRIDAY', token: 'फ्रायडे' },
  { id: 'JARVIS', token: 'jarvis' },
  { id: 'JARVIS', token: 'জারভিস' },
  { id: 'JARVIS', token: 'জার্ভিস' },
  { id: 'JARVIS', token: 'জারভীস' },
  { id: 'JARVIS', token: 'জার্ভীস' },
  { id: 'JARVIS', token: 'জারবিস' },
  { id: 'JARVIS', token: 'जार्विस' },
  { id: 'JARVIS', token: 'जारविस' },
  { id: 'ULTRON', token: 'ultron' },
  { id: 'ULTRON', token: 'altron' },
  { id: 'ULTRON', token: 'oltron' },
  { id: 'ULTRON', token: 'ultran' },
  { id: 'ULTRON', token: 'ultorn' },
  { id: 'ULTRON', token: 'altran' },
  { id: 'ULTRON', token: 'oltran' },
  { id: 'ULTRON', token: 'altrun' },
  { id: 'ULTRON', token: 'ultroon' },
  { id: 'ULTRON', token: 'all tron' },
  { id: 'ULTRON', token: 'alltron' },
  { id: 'ULTRON', token: 'ul tron' },
  { id: 'ULTRON', token: 'alt ron' },
  { id: 'ULTRON', token: 'ultra on' },
  { id: 'ULTRON', token: 'electron' },
  { id: 'ULTRON', token: 'আল্ট্রন' },
  { id: 'ULTRON', token: 'আলট্রন' },
  { id: 'ULTRON', token: 'আলট্রোন' },
  { id: 'ULTRON', token: 'আল্ট্রোন' },
  { id: 'ULTRON', token: 'অল্ট্রন' },
  { id: 'ULTRON', token: 'অলট্রন' },
  { id: 'ULTRON', token: 'অল্ট্রোন' },
  { id: 'ULTRON', token: 'অলট্রোন' },
  { id: 'ULTRON', token: 'উল্ট্রন' },
  { id: 'ULTRON', token: 'উলট্রন' },
  { id: 'ULTRON', token: 'উল্ট্রোন' },
  { id: 'ULTRON', token: 'উলট্রোন' },
  { id: 'ULTRON', token: 'আলট্রান' },
  { id: 'ULTRON', token: 'আল্ট্রান' },
  { id: 'ULTRON', token: 'আল্ট্রুন' },
  { id: 'ULTRON', token: 'अल्ट्रॉन' },
  { id: 'ULTRON', token: 'अल्ट्रन' },
  { id: 'ULTRON', token: 'उल्ट्रॉन' },
  { id: 'ULTRON', token: 'उल्ट्रन' },
  { id: 'VENOM', token: 'venom' },
  { id: 'VENOM', token: 'venum' },
  { id: 'VENOM', token: 'ভেনম' },
  { id: 'VENOM', token: 'ভেনোম' },
  { id: 'VENOM', token: 'ভেনুম' },
  { id: 'VENOM', token: 'ভ্যানোম' },
  { id: 'VENOM', token: 'वेनम' },
  { id: 'VENOM', token: 'वैनम' },
];
const SERVER_AGENT_ALIASES = [...SERVER_AGENT_ALIASES_RAW].sort(
  (a, b) => b.token.length - a.token.length
);

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function serverTokenMatches(source: string, token: string): boolean {
  if (/^[a-z\s]+$/i.test(token)) {
    return new RegExp(`(?:^|[^a-z])${escapeRe(token)}(?:$|[^a-z])`, 'i').test(source);
  }
  return source.includes(token);
}

export function detectDeterministicHandoverCommand(
  rawText: string,
  callerAgentId: ServerCanonicalAgentId
): { action: 'call_agent'; callerAgent: ServerCanonicalAgentId; targetAgent: ServerCanonicalAgentId } | null {
  const cleaned = rawText
    .normalize('NFC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[।॥]/g, '.')
    .replace(/[’‘]/g, "'")
    .trim();
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();

  // Do not intercept explicit task delegation ("ask VENOM to design...", "tell JARVIS to check...")
  const summonEnMatch = cleaned.match(
    /(?:ask|tell|have)\s+(myra|friday|jarvis|ultron|altron|electron|venom)\s+(?:to\s+)(come\s+(?:online|here)|join(?:\s+me)?|answer|speak(?:\s+(?:to|with)\s+me)?|talk(?:\s+(?:to|with)\s+me)?|say\s+hi|hello|wake\s+up|activate|connect)[.!?\s]*$/i
  );
  if (summonEnMatch) {
    for (const alias of SERVER_AGENT_ALIASES) {
      if (alias.id !== callerAgentId && serverTokenMatches(summonEnMatch[1].toLowerCase(), alias.token)) {
        return {
          action: 'call_agent',
          callerAgent: callerAgentId,
          targetAgent: alias.id,
        };
      }
    }
  }
  const summonBnMatch = cleaned.match(
    /(মাইরা|মায়রা|মায়রা|ফ্রাইডে|জারভিস|জার্ভিস|জারভীস|জার্ভীস|জারবিস|আল্ট্রন|আলট্রন|আলট্রোন|আল্ট্রোন|অল্ট্রন|অলট্রন|উল্ট্রন|উলট্রন|ভেনম|ভেনোম)(?:কে|-কে|\s+কে)\s+বলো\s+(?:আসতে|অনলাইনে?\s*আসতে|কথা\s*বলতে|জয়েন\s*করতে|চালু\s*হতে|কানেক্ট\s*হতে|হ্যালো\s*বলতে)[.!?\s]*$/i
  );
  if (summonBnMatch) {
    for (const alias of SERVER_AGENT_ALIASES) {
      if (alias.id !== callerAgentId && serverTokenMatches(summonBnMatch[1].toLowerCase(), alias.token)) {
        return {
          action: 'call_agent',
          callerAgent: callerAgentId,
          targetAgent: alias.id,
        };
      }
    }
  }
  if (
    /(?:ask|tell|delegate(?:\s+to)?|send\s+(?:a\s+)?task\s+to|have)\s+(myra|friday|jarvis|ultron|venom)\s+(?:to\s+|that\s+)/i.test(
      cleaned
    ) ||
    /(?:কে|-কে|\s+কে)\s+বলো\s+(?!আসতে\b|অনলাইন\b|কথা\s+বলতে\b|জয়েন\b)\S/i.test(cleaned) ||
    /\b(?:ko|को)\s+(?:bolo|kaho|task\s+do|bhejo|बोलो|कहो|भेजो)\s+\S/i.test(cleaned)
  ) {
    return null;
  }

  // Strip leading caller name ("ULTRON, connect VENOM")
  const callerTokens = SERVER_AGENT_ALIASES.filter((a) => a.id === callerAgentId).map((a) =>
    escapeRe(a.token.normalize('NFC').toLowerCase())
  );
  const stripped = lower
    .replace(
      new RegExp(
        `^(?:hey|hi|hello|yo|ok|okay|please|হ্যালো|হাই|ওকে|এই|শোনো|দয়া\\s*করে|দয়া\\s*করে|हेलो|हाय|ओके|अरे|सुनो)?[\\s,.:;!?\\-—]*(?:${callerTokens.join('|')})[\\s,.:;!?\\-—]+`,
        'i'
      ),
      ''
    )
    .trim();

  const isCallVerb =
    /\b(call(?:\s+up)?|ring|dial|connect(?:\s+to|\s+with|\s+(?:me|us)\s+(?:to|with))?|switch(?:\s+to|\s+back\s+to)?|return\s+to|back\s+to|hand\s*(?:over|off|back)\s+to|pass(?:\s+me)?\s+to|summon|activate|bring(?:\s+in|\s+back|\s+.+\s+online)?|patch(?:\s+in)?|talk\s+(?:to|with)|speak\s+(?:to|with)|want\s+to\s+(?:talk|speak)\s+(?:to|with)|on\s+the\s+line|put\s+.+\s+on|give\s+me|get\s+(?:me\s+)?|transfer\s+to|wake(?:\s+up)?|turn\s+on|enable|start|open)\b/i.test(
      stripped
    ) ||
    /(কল\s*(?:করো|কর|করুন|দাও|দিন|লাগাও)|কল|ডাকো|ডাকুন|ডাকেন|ডাক|ডেকে\s*(?:আনো|দাও|নিয়ে\s*আসো)|কানেক্ট\s*(?:করো|কর|করুন|দাও|করে\s*দাও|করে)?|কানেক্ট|সংযোগ\s*(?:করো|দাও|দিন)|সংযুক্ত\s*(?:করো|করুন|দাও)|যুক্ত\s*করো|যোগাযোগ\s*করো|কথা\s*(?:বলব|বলতে\s*চাই|বলার|বলো|বলুন)|লাইনে\s*আনো|নিয়ে\s*আসো|আনো|আনুন|ফিরিয়ে\s*দাও|চালু\s*করো|এক্টিভেট|অ্যাক্টিভেট|সুইচ)/i.test(
      stripped
    ) ||
    /(बुलाओ|बुलाइए|बुला|एक्टिव(?:\s*करो)?|एक्टिवेट(?:\s*करो)?|ऑन\s*करो|चालू\s*करो|कनेक्ट(?:\s*करो)?|कॉल(?:\s*करो)?|स्विच(?:\s*करो)?|बात\s*(?:कराओ|करवाओ|करनी|करना)|लाओ|वापस\s*(?:आओ|बुलाओ|लाओ))/i.test(
      stripped
    ) ||
    /\b(dako|dakun|daken|deke\s+ano|deke\s+dao|call\s+dao|call\s+koro|call\s+karo|connect\s+koro|connect\s+karo|switch\s+koro|switch\s+karo|bulao|bulaiye|active\s+karo|activate\s+karo|baat\s+(?:karao|karvao|karwao|karni|karna)|wapas)\b/i.test(
      stripped
    );

  // Only treat concise commands (<= 140 chars) as deterministic handovers to avoid intercepting long prose
  if (!isCallVerb || cleaned.length > 140) return null;

  for (const alias of SERVER_AGENT_ALIASES) {
    if (alias.id !== callerAgentId && serverTokenMatches(stripped, alias.token)) {
      return {
        action: 'call_agent',
        callerAgent: callerAgentId,
        targetAgent: alias.id,
      };
    }
  }
  return null;
}
