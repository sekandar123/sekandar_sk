import { safeParseJsonBody } from '../utils/safeFetchJson';
import { authorizedFetch } from './DeviceAuthService';

export interface LaptopBridgeResult {
  ok: boolean;
  bridgeConnected: boolean;
  data?: Record<string, unknown>;
  error?: string;
}

export interface LaptopBridgeInfo {
  hostname: string;
  platform: string;
  version?: string;
  capabilities?: string[];
  transport?: 'local' | 'relay';
}

const DEFAULT_BRIDGE_URL = 'http://127.0.0.1:3847';
const HEALTH_TIMEOUT_MS = 2400;
const PAIR_KEY_STORAGE = 'myra_laptop_pair_key_v1';

type LoopbackRequestInit = RequestInit & {
  targetAddressSpace?: 'loopback' | 'local' | 'public';
};

function loadOrCreatePairKey(): string {
  if (typeof window === 'undefined') return 'myra-default-pair';
  try {
    const urlPair = new URLSearchParams(window.location.search).get('pair')?.trim();
    if (urlPair && /^[a-zA-Z0-9_-]{8,64}$/.test(urlPair)) {
      localStorage.setItem(PAIR_KEY_STORAGE, urlPair);
      return urlPair;
    }
    const existing = localStorage.getItem(PAIR_KEY_STORAGE)?.trim();
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const bytes = new Uint8Array(12);
    if (window.crypto?.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    const generated = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(PAIR_KEY_STORAGE, generated);
    return generated;
  } catch {
    return 'myra-local-pair-01';
  }
}

async function fetchLoopback(
  endpoint: string,
  init: RequestInit
): Promise<Response> {
  const baseInit: LoopbackRequestInit = {
    ...init,
    mode: 'cors',
    credentials: 'omit',
    targetAddressSpace: 'loopback',
  };

  try {
    return await fetch(endpoint, baseInit);
  } catch (err) {
    if (err instanceof TypeError && !/failed to fetch|networkerror/i.test(err.message)) {
      const { targetAddressSpace: _ignored, ...standardInit } = baseInit;
      return fetch(endpoint, standardInit);
    }
    throw err;
  }
}

function isEmbeddedIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

function isLikelyRemoteMobile(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

function formatDisconnectedError(endpoint: string): string {
  if (isEmbeddedIframe()) {
    return `Laptop agent not detected yet via Cloud Relay. Download the updated Agent (.mjs) + Windows (.bat) below and run it on your laptop — it connects automatically even inside embedded preview & mobile.`;
  }
  if (isLikelyRemoteMobile()) {
    return `Start the updated MYRA Laptop Agent (.mjs) on your laptop — once running, your phone connects automatically via Cloud Relay.`;
  }
  return `Cannot reach laptop agent on ${endpoint} or Cloud Relay. Download & start myra-start-windows.bat (or "node myra-laptop-agent.mjs").`;
}

export class LaptopBridge {
  private baseUrl: string;
  private pairKey: string;
  private connected = false;
  private transport: 'local' | 'relay' | null = null;
  private info: LaptopBridgeInfo | null = null;
  private lastError: string | null = null;

  constructor(baseUrl = DEFAULT_BRIDGE_URL) {
    this.baseUrl = baseUrl;
    this.pairKey = loadOrCreatePairKey();
  }

  getPairKey(): string {
    return this.pairKey;
  }

  getAppOrigin(): string {
    if (typeof window === 'undefined') return 'http://localhost:3000';
    return window.location.origin;
  }

  getAgentDownloadUrl(): string {
    const params = new URLSearchParams({
      pair: this.pairKey,
      origin: this.getAppOrigin(),
    });
    return `/api/laptop-agent/download?${params.toString()}`;
  }

  getBatDownloadUrl(): string {
    const params = new URLSearchParams({
      pair: this.pairKey,
      origin: this.getAppOrigin(),
    });
    return `/api/laptop-agent/download-bat?${params.toString()}`;
  }

  getPowershellCommand(): string {
    return `cd $env:USERPROFILE\\Downloads; node myra-laptop-agent.mjs --relay "${this.getAppOrigin()}" --pair "${this.pairKey}"`;
  }

  isConnected(): boolean {
    return this.connected;
  }

  getInfo(): LaptopBridgeInfo | null {
    return this.info;
  }

  getLastError(): string | null {
    return this.lastError;
  }

  private async probeRelayHealth(): Promise<{
    connected: boolean;
    info: LaptopBridgeInfo | null;
  }> {
    try {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 3000);
      try {
        const res = await fetch(
          `/api/laptop-relay/health?pair=${encodeURIComponent(this.pairKey)}`,
          { method: 'GET', cache: 'no-store', signal: controller.signal }
        );
        if (!res.ok) return { connected: false, info: null };
        const json = await safeParseJsonBody<{
          ok?: boolean;
          connected?: boolean;
          hostname?: string;
          platform?: string;
          version?: string;
          capabilities?: unknown;
        }>(res);
        if (json?.ok && json.connected) {
          return {
            connected: true,
            info: {
              hostname: json.hostname ?? 'Laptop',
              platform: json.platform ?? 'win32',
              ...(typeof json.version === 'string' ? { version: json.version } : {}),
              ...(Array.isArray(json.capabilities)
                ? {
                    capabilities: json.capabilities.filter(
                      (c): c is string => typeof c === 'string'
                    ),
                  }
                : {}),
              transport: 'relay',
            },
          };
        }
      } finally {
        window.clearTimeout(timeoutId);
      }
    } catch {
      // Relay unavailable
    }
    return { connected: false, info: null };
  }

  private async probeLocalHealth(): Promise<{
    connected: boolean;
    info: LaptopBridgeInfo | null;
  }> {
    // Skip browser loopback fetch in remote mobile browsers or cross-origin iframes where PNA rejects
    if (isEmbeddedIframe() || isLikelyRemoteMobile()) {
      return { connected: false, info: null };
    }
    const endpoint = `${this.baseUrl}/health`;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);
    try {
      const res = await fetchLoopback(endpoint, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!res.ok) return { connected: false, info: null };
      const json = await safeParseJsonBody<{
        ok?: unknown;
        hostname?: string;
        platform?: string;
        version?: string;
        capabilities?: unknown;
      }>(res);
      if (json?.ok === true) {
        return {
          connected: true,
          info: {
            hostname: json.hostname ?? 'Laptop',
            platform: json.platform ?? 'unknown',
            ...(typeof json.version === 'string' ? { version: json.version } : {}),
            ...(Array.isArray(json.capabilities)
              ? {
                  capabilities: json.capabilities.filter(
                    (c): c is string => typeof c === 'string'
                  ),
                }
              : {}),
            transport: 'local',
          },
        };
      }
    } catch {
      // Loopback unavailable
    } finally {
      window.clearTimeout(timeoutId);
    }
    return { connected: false, info: null };
  }

  async checkHealth(): Promise<{
    connected: boolean;
    info: LaptopBridgeInfo | null;
    error: string | null;
  }> {
    const [localRes, relayRes] = await Promise.all([
      this.probeLocalHealth(),
      this.probeRelayHealth(),
    ]);

    const winner = localRes.connected
      ? localRes
      : relayRes.connected
        ? relayRes
        : null;

    if (winner && winner.info) {
      this.connected = true;
      this.transport = winner.info.transport ?? 'local';
      this.info = winner.info;
      this.lastError = null;
      return { connected: true, info: this.info, error: null };
    }

    const error = formatDisconnectedError(`${this.baseUrl}/health`);
    this.connected = false;
    this.transport = null;
    this.info = null;
    this.lastError = error;
    return { connected: false, info: null, error };
  }

  private async executeLocal(
    action: string,
    payload: Record<string, unknown>,
    timeoutMs: number
  ): Promise<LaptopBridgeResult> {
    const endpoint = `${this.baseUrl}/action`;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchLoopback(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, payload }),
        signal: controller.signal,
      });
      const json =
        (await safeParseJsonBody<{
          ok?: unknown;
          error?: string;
          [key: string]: unknown;
        }>(res)) ?? {};
      if (!res.ok || json.ok !== true) {
        return {
          ok: false,
          bridgeConnected: true,
          error:
            typeof json.error === 'string'
              ? json.error
              : `Laptop action "${action}" failed (HTTP ${res.status}).`,
        };
      }
      this.connected = true;
      this.transport = 'local';
      this.lastError = null;
      return { ok: true, bridgeConnected: true, data: json };
    } catch (err) {
      return {
        ok: false,
        bridgeConnected: false,
        error: err instanceof Error ? err.message : 'Local agent unreachable.',
      };
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  private async executeRelay(
    action: string,
    payload: Record<string, unknown>,
    timeoutMs: number
  ): Promise<LaptopBridgeResult> {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs + 3000);
    try {
      const res = await authorizedFetch('/api/laptop-relay/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pairKey: this.pairKey,
          action,
          payload,
          timeoutMs,
        }),
        signal: controller.signal,
      });
      const json =
        (await safeParseJsonBody<{
          ok?: unknown;
          bridgeConnected?: boolean;
          error?: string;
          [key: string]: unknown;
        }>(res)) ?? {};
      if (!res.ok || json.ok !== true) {
        return {
          ok: false,
          bridgeConnected: json.bridgeConnected === true,
          error:
            typeof json.error === 'string'
              ? json.error
              : `Relay action "${action}" failed (HTTP ${res.status}).`,
        };
      }
      this.connected = true;
      this.transport = 'relay';
      this.lastError = null;
      return { ok: true, bridgeConnected: true, data: json };
    } catch (err) {
      return {
        ok: false,
        bridgeConnected: false,
        error: err instanceof Error ? err.message : 'Cloud Relay timed out.',
      };
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  async execute(
    action: string,
    payload: Record<string, unknown> = {}
  ): Promise<LaptopBridgeResult> {
    const timeoutMs =
      action === 'run_workflow' || action === 'run_shell'
        ? 28000
        : action === 'send_whatsapp' ||
            action === 'take_screenshot' ||
            action === 'capture_screen'
          ? 14000
          : 7000;

    // If relay is active or loopback is unavailable/blocked, prefer relay
    if (this.transport === 'relay' || isEmbeddedIframe() || isLikelyRemoteMobile()) {
      const relayRes = await this.executeRelay(action, payload, timeoutMs);
      if (relayRes.ok || relayRes.bridgeConnected) {
        return relayRes;
      }
      if (!isEmbeddedIframe() && !isLikelyRemoteMobile()) {
        const localFallback = await this.executeLocal(action, payload, timeoutMs);
        if (localFallback.ok || localFallback.bridgeConnected) return localFallback;
      }
      const errMsg = relayRes.error || formatDisconnectedError(`${this.baseUrl}/action`);
      this.connected = false;
      this.transport = null;
      this.info = null;
      this.lastError = errMsg;
      return { ok: false, bridgeConnected: false, error: errMsg };
    }

    const localRes = await this.executeLocal(action, payload, timeoutMs);
    if (localRes.ok || localRes.bridgeConnected) {
      return localRes;
    }

    const relayFallback = await this.executeRelay(action, payload, timeoutMs);
    if (relayFallback.ok || relayFallback.bridgeConnected) {
      return relayFallback;
    }

    const detail = formatDisconnectedError(`${this.baseUrl}/action`);
    this.connected = false;
    this.transport = null;
    this.info = null;
    this.lastError = detail;
    return { ok: false, bridgeConnected: false, error: detail };
  }
}
