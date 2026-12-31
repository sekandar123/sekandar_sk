export interface SafeApiErrorOptions {
  status: number;
  code?: string;
  isHtml?: boolean;
  isNetworkError?: boolean;
  retryAfterSeconds?: number | null;
  quotaExhausted?: boolean;
}

export class SafeApiError extends Error {
  readonly status: number;
  readonly code: string | null;
  readonly isHtml: boolean;
  readonly isNetworkError: boolean;
  readonly retryAfterSeconds: number | null;
  readonly quotaExhausted: boolean;

  constructor(message: string, options: SafeApiErrorOptions) {
    super(message);
    this.name = 'SafeApiError';
    this.status = options.status;
    this.code = options.code ?? null;
    this.isHtml = Boolean(options.isHtml);
    this.isNetworkError = Boolean(options.isNetworkError);
    this.retryAfterSeconds = options.retryAfterSeconds ?? null;
    this.quotaExhausted = Boolean(options.quotaExhausted);
  }
}

export function looksLikeHtml(body: string): boolean {
  const head = body.trimStart().slice(0, 120).toLowerCase();
  return (
    head.startsWith('<!doctype') ||
    head.startsWith('<html') ||
    head.startsWith('<head') ||
    head.startsWith('<body') ||
    head.startsWith('<pre>')
  );
}

export function formatApiHttpError(
  status: number,
  context: string,
  serverMessage?: string | null,
  retryAfterSeconds?: number | null
): string {
  const clean = typeof serverMessage === 'string' ? serverMessage.trim() : '';
  if (clean && !looksLikeHtml(clean)) {
    return clean;
  }
  if (status === 404) {
    return `${context} endpoint not found (HTTP 404). Please restart or check the backend server.`;
  }
  if (status === 413) {
    return `${context} request was too large (HTTP 413). Please try again with a smaller image or message.`;
  }
  if (status === 429) {
    return retryAfterSeconds
      ? `${context} rate limit reached (HTTP 429). Please wait ${retryAfterSeconds} seconds before retrying.`
      : `${context} quota or rate limit reached (HTTP 429). Please wait and try again.`;
  }
  if (status === 502) {
    return `${context} gateway is temporarily unreachable (HTTP 502 Bad Gateway). Please wait a moment and retry.`;
  }
  if (status === 503) {
    return `${context} service is temporarily busy or restarting (HTTP 503 Service Unavailable). Please retry shortly.`;
  }
  if (status === 504) {
    return `${context} took too long to respond (HTTP 504 Gateway Timeout). Please retry.`;
  }
  if (status >= 500) {
    return `${context} server error (HTTP ${status}). Please try again.`;
  }
  if (status >= 400) {
    return `${context} request failed (HTTP ${status}).`;
  }
  return `${context} returned an unexpected response (HTTP ${status}).`;
}

function parseRetryAfter(res: Response, parsed?: Record<string, unknown> | null): number | null {
  if (parsed && typeof parsed.retryAfterSeconds === 'number' && Number.isFinite(parsed.retryAfterSeconds)) {
    return parsed.retryAfterSeconds;
  }
  const hdr = res.headers.get('Retry-After');
  if (hdr && /^\d+$/.test(hdr.trim())) {
    return Number(hdr.trim());
  }
  return null;
}

/**
 * Safely parses a Response body as JSON without ever blindly calling res.json().
 * Validates Content-Type and rejects HTML/empty/malformed payloads with clear errors.
 */
export async function parseJsonResponse<T>(
  res: Response,
  context = 'API'
): Promise<T> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const isJsonContentType =
    contentType.includes('application/json') || contentType.includes('+json');

  let rawText = '';
  try {
    rawText = await res.text();
  } catch {
    throw new SafeApiError(
      `Failed to read ${context} response body (HTTP ${res.status}).`,
      { status: res.status, isNetworkError: true }
    );
  }

  const trimmed = rawText.trim();
  const htmlBody = contentType.includes('text/html') || looksLikeHtml(trimmed);

  if (htmlBody) {
    const status = res.status || 502;
    const isGateway = status === 502 || status === 503 || status === 504;
    const code =
      status === 404
        ? 'NOT_FOUND'
        : status === 502
          ? 'BAD_GATEWAY'
          : status === 503
            ? 'SERVICE_UNAVAILABLE'
            : status === 504
              ? 'GATEWAY_TIMEOUT'
              : 'INVALID_CONTENT_TYPE';
    throw new SafeApiError(
      status === 404
        ? `${context} endpoint not found (HTTP 404). Please check or restart the backend server.`
        : isGateway
          ? formatApiHttpError(status, context)
          : `${context} server returned HTML instead of JSON (HTTP ${status}). Please retry.`,
      {
        status,
        isHtml: true,
        code,
      }
    );
  }

  if (!trimmed) {
    if (!res.ok) {
      throw new SafeApiError(formatApiHttpError(res.status, context), {
        status: res.status,
      });
    }
    throw new SafeApiError(
      `${context} returned an empty response instead of JSON (HTTP ${res.status}).`,
      { status: res.status, code: 'EMPTY_RESPONSE' }
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new SafeApiError(
      !res.ok
        ? formatApiHttpError(res.status, context)
        : isJsonContentType
          ? `${context} returned malformed JSON (HTTP ${res.status}).`
          : `${context} returned a non-JSON response (${contentType || 'unknown type'}, HTTP ${res.status}).`,
      { status: res.status, code: 'INVALID_JSON' }
    );
  }

  if (!res.ok) {
    const rec =
      parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    const retryAfterSeconds = parseRetryAfter(res, rec);
    const serverMsg =
      rec && typeof rec.error === 'string'
        ? rec.error
        : rec && typeof rec.message === 'string'
          ? rec.message
          : null;
    throw new SafeApiError(
      formatApiHttpError(res.status, context, serverMsg, retryAfterSeconds),
      {
        status: res.status,
        code: rec && typeof rec.code === 'string' ? rec.code : undefined,
        retryAfterSeconds,
        quotaExhausted: Boolean(rec?.quotaExhausted),
      }
    );
  }

  return parsed as T;
}

/**
 * Safely reads a JSON body if present and valid; returns null for HTML, empty, or malformed bodies.
 * Never throws SyntaxError on HTML error pages.
 */
export async function safeParseJsonBody<T>(res: Response): Promise<T | null> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html')) return null;

  try {
    const rawText = await res.text();
    const trimmed = rawText.trim();
    if (!trimmed || looksLikeHtml(trimmed)) return null;
    return JSON.parse(trimmed) as T;
  } catch {
    return null;
  }
}

export function normalizeNetworkError(err: unknown, context = 'API'): string {
  if (err instanceof SafeApiError) return err.message;
  if (err instanceof DOMException && err.name === 'AbortError') {
    return `${context} request timed out. Please try again.`;
  }
  if (err instanceof TypeError) {
    return `Network error while contacting ${context}. Please check your connection and retry.`;
  }
  if (err instanceof Error && err.message.trim()) {
    if (/unexpected token.*<|not valid json/i.test(err.message)) {
      return `${context} server returned HTML instead of JSON. Please try again.`;
    }
    return err.message;
  }
  return `Unable to reach ${context}. Please try again.`;
}

/**
 * Returns true only for transient gateway/network failures safe to retry with backoff.
 * Never retries 4xx client errors or 429 rate-limit/quota exhaustion.
 */
export function isRetryableHttpError(err: unknown): boolean {
  if (err instanceof SafeApiError) {
    if (err.quotaExhausted || err.status === 429) return false;
    if (err.status === 502 || err.status === 503 || err.status === 504) return true;
    if (err.isHtml && err.status >= 500) return true;
    if (err.isNetworkError) return true;
    return false;
  }
  return err instanceof TypeError;
}
