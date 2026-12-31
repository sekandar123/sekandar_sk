import { doc, setDoc } from 'firebase/firestore';
import { auth, db, getCurrentIdToken } from '../firebase';
import { parseJsonResponse } from '../utils/safeFetchJson';

export const MYRA_OWNER_EMAIL = 'sekandarsk316@gmail.com';

export type DeviceStatus = 'pending' | 'approved' | 'revoked';
export type DeviceAppMode = 'desktop' | 'web';

export interface DeviceRecord {
  id: string;
  ownerUid: string;
  requestedByEmail: string;
  deviceName: string;
  platform: string;
  userAgentSummary: string;
  appMode: DeviceAppMode;
  status: DeviceStatus;
  isPrimary: boolean;
  requestedAt: number;
  lastActiveAt: number;
  approvedAt?: number;
  revokedAt?: number;
}

export interface DeviceNotification {
  id: string;
  ownerUid: string;
  deviceId: string;
  deviceName: string;
  message: string;
  read: boolean;
  createdAt: number;
}

export interface DesktopBridgeInfo {
  isDesktop: boolean;
  version: string;
  platform: string;
  hostname: string;
  serverUrl: string;
  launchAtStartup: boolean;
  clapWakeEnabled: boolean;
  clapWakeRunning: boolean;
  secureStorageAvailable: boolean;
}

export interface MyraDesktopApi {
  getInfo: () => Promise<DesktopBridgeInfo>;
  getDeviceCredentials: () => Promise<{ deviceId: string; deviceSecret: string; deviceName: string }>;
  saveDeviceCredentials: (creds: { deviceId: string; deviceSecret: string; deviceName?: string }) => Promise<boolean>;
  setLaunchAtStartup: (enabled: boolean) => Promise<boolean>;
  setClapWakeEnabled: (enabled: boolean) => Promise<boolean>;
  openConfigWindow: () => Promise<void>;
  openExternalUrl: (url: string) => Promise<void>;
  minimizeToTray: () => Promise<void>;
  quitApp: () => Promise<void>;
}

declare global {
  interface Window {
    myraDesktop?: MyraDesktopApi;
  }
}

const LS_DEVICE_ID = 'myra_device_reg_id_v1';
const LS_DEVICE_SECRET = 'myra_device_reg_secret_v1';
const LS_DEVICE_NAME = 'myra_device_name_v1';

let cachedCreds: { deviceId: string; deviceSecret: string; deviceName: string } | null = null;
let interceptorInstalled = false;
let nativeFetchRef: typeof window.fetch | null = null;

function generateLocalDeviceId(): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `MYRA-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}

function detectPlatformLabel(): string {
  if (typeof navigator === 'undefined') return 'Unknown OS';
  const ua = navigator.userAgent || '';
  if (/Windows NT 10/i.test(ua)) return 'Windows 10/11 x64';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Mac OS X/i.test(ua)) return 'macOS';
  if (/Linux/i.test(ua)) return 'Linux';
  if (/Android/i.test(ua)) return 'Android';
  return 'Web Browser';
}

function defaultDeviceName(): string {
  const isDesktop = typeof window !== 'undefined' && Boolean(window.myraDesktop);
  const plat = detectPlatformLabel();
  return isDesktop ? `${plat} Desktop` : `${plat} Browser`;
}

export function isElectronDesktop(): boolean {
  return typeof window !== 'undefined' && Boolean(window.myraDesktop);
}

export async function getDeviceCredentials(): Promise<{
  deviceId: string;
  deviceSecret: string;
  deviceName: string;
}> {
  if (cachedCreds) return cachedCreds;

  if (typeof window !== 'undefined' && window.myraDesktop) {
    try {
      const fromNative = await window.myraDesktop.getDeviceCredentials();
      const info = await window.myraDesktop.getInfo().catch(() => null);
      const id = fromNative?.deviceId?.trim() || generateLocalDeviceId();
      const secret = fromNative?.deviceSecret?.trim() || '';
      const name =
        fromNative?.deviceName?.trim() ||
        (info?.hostname ? `${info.hostname} (MYRA Desktop)` : defaultDeviceName());
      cachedCreds = { deviceId: id, deviceSecret: secret, deviceName: name };
      return cachedCreds;
    } catch {
      // Fall through to localStorage
    }
  }

  let id = '';
  let secret = '';
  let name = '';
  try {
    id = localStorage.getItem(LS_DEVICE_ID) || '';
    secret = localStorage.getItem(LS_DEVICE_SECRET) || '';
    name = localStorage.getItem(LS_DEVICE_NAME) || '';
  } catch {
    // Ignore storage errors
  }

  if (!id) {
    id = generateLocalDeviceId();
    try {
      localStorage.setItem(LS_DEVICE_ID, id);
    } catch {
      // Ignore
    }
  }
  if (!name) name = defaultDeviceName();

  cachedCreds = { deviceId: id, deviceSecret: secret, deviceName: name };
  return cachedCreds;
}

export async function saveDeviceCredentials(creds: {
  deviceId: string;
  deviceSecret: string;
  deviceName?: string;
}): Promise<void> {
  const prev = await getDeviceCredentials();
  const next = {
    deviceId: creds.deviceId.trim(),
    deviceSecret: creds.deviceSecret.trim(),
    deviceName: (creds.deviceName ?? prev.deviceName).trim() || defaultDeviceName(),
  };
  cachedCreds = next;

  if (typeof window !== 'undefined' && window.myraDesktop) {
    try {
      await window.myraDesktop.saveDeviceCredentials(next);
      return;
    } catch {
      // Fall through
    }
  }

  try {
    localStorage.setItem(LS_DEVICE_ID, next.deviceId);
    if (next.deviceSecret) localStorage.setItem(LS_DEVICE_SECRET, next.deviceSecret);
    localStorage.setItem(LS_DEVICE_NAME, next.deviceName);
  } catch {
    // Ignore storage errors
  }
}

export function clearCachedDeviceName(name: string): void {
  if (cachedCreds) {
    cachedCreds = { ...cachedCreds, deviceName: name };
  }
  try {
    localStorage.setItem(LS_DEVICE_NAME, name);
  } catch {
    // Ignore
  }
}

function isSameOriginApiUrl(input: RequestInfo | URL): boolean {
  if (typeof window === 'undefined') return false;
  const raw =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
  if (raw.startsWith('/api/')) return true;
  try {
    const parsed = new URL(raw, window.location.origin);
    return parsed.origin === window.location.origin && parsed.pathname.startsWith('/api/');
  } catch {
    return false;
  }
}

function isPublicExemptUrl(input: RequestInfo | URL): boolean {
  const raw =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
  return /\/api\/(health|auth\/policy|exotel\/status|laptop-relay\/(poll|result))(\?|$)/i.test(raw);
}

/**
 * Performs a fetch request attaching verified Firebase ID token and device proof
 * headers for same-origin protected /api/* routes. Works even in sandboxed iframes
 * where window.fetch is getter-only and cannot be monkey-patched.
 */
export async function authorizedFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const baseFetch = nativeFetchRef ?? window.fetch.bind(window);
  if (!isSameOriginApiUrl(input) || isPublicExemptUrl(input)) {
    return baseFetch(input, init);
  }

  const headers = new Headers(
    init?.headers ?? (input instanceof Request ? input.headers : undefined)
  );

  try {
    if (!headers.has('Authorization') && auth.currentUser) {
      const token = await getCurrentIdToken(false);
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
    }
    const creds = await getDeviceCredentials();
    if (creds.deviceId && !headers.has('X-Myra-Device-Id')) {
      headers.set('X-Myra-Device-Id', creds.deviceId);
    }
    if (creds.deviceSecret && !headers.has('X-Myra-Device-Secret')) {
      headers.set('X-Myra-Device-Secret', creds.deviceSecret);
    }
  } catch {
    // Let the server enforce 401/403 if credentials cannot be attached
  }

  return baseFetch(input, {
    ...init,
    headers,
  });
}

/**
 * Best-effort same-origin /api/* fetch interceptor. Safely skips patching when
 * the host browser/iframe defines window.fetch as a non-configurable getter.
 */
export function installApiAuthInterceptor(): void {
  if (interceptorInstalled || typeof window === 'undefined' || typeof window.fetch !== 'function') {
    return;
  }
  interceptorInstalled = true;
  nativeFetchRef = window.fetch.bind(window);

  const wrappedFetch: typeof window.fetch = (input, init) => authorizedFetch(input, init);

  try {
    const desc = Object.getOwnPropertyDescriptor(window, 'fetch');
    if (!desc) {
      // Property lives on Window.prototype; attempt safe own-property definition.
      Object.defineProperty(window, 'fetch', {
        value: wrappedFetch,
        writable: true,
        configurable: true,
      });
    } else if (desc.writable) {
      window.fetch = wrappedFetch;
    } else if (desc.configurable) {
      Object.defineProperty(window, 'fetch', {
        value: wrappedFetch,
        writable: true,
        configurable: true,
      });
    } else {
      // Getter-only non-configurable window.fetch (e.g. sandboxed preview iframe).
      // Core modules use authorizedFetch() directly so auth headers are still sent.
      return;
    }
  } catch {
    // Never crash the app if the runtime locks window.fetch.
  }
}

async function authFetch(path: string, init?: RequestInit): Promise<Response> {
  return authorizedFetch(path, init);
}

async function mirrorDeviceToFirestore(device: DeviceRecord): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  if ((user.email || '').toLowerCase() !== MYRA_OWNER_EMAIL) return;
  try {
    await setDoc(doc(db, `users/${user.uid}/devices`, device.id), {
      id: device.id,
      ownerUid: user.uid,
      deviceName: device.deviceName.slice(0, 80),
      platform: device.platform.slice(0, 60),
      userAgentSummary: device.userAgentSummary.slice(0, 140),
      appMode: device.appMode,
      status: device.status,
      isPrimary: device.isPrimary,
      requestedAt: device.requestedAt,
      lastActiveAt: device.lastActiveAt,
      ...(typeof device.approvedAt === 'number' ? { approvedAt: device.approvedAt } : {}),
      ...(typeof device.revokedAt === 'number' ? { revokedAt: device.revokedAt } : {}),
    });
  } catch {
    // Non-fatal mirror; server registry remains authoritative
  }
}

export async function registerCurrentDevice(customName?: string): Promise<{
  isOwner: boolean;
  device: DeviceRecord;
  needsBootstrap: boolean;
  pendingCount: number;
}> {
  const creds = await getDeviceCredentials();
  const deviceName = (customName ?? creds.deviceName).trim() || defaultDeviceName();
  const res = await authFetch('/api/devices/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      deviceId: creds.deviceId,
      deviceSecret: creds.deviceSecret || undefined,
      deviceName,
      platform: detectPlatformLabel(),
      appMode: isElectronDesktop() ? 'desktop' : 'web',
    }),
  });
  const data = await parseJsonResponse<{
    ok: boolean;
    isOwner: boolean;
    device: DeviceRecord;
    deviceSecret?: string;
    needsBootstrap: boolean;
    pendingCount: number;
  }>(res, 'Device Registration');

  await saveDeviceCredentials({
    deviceId: data.device.id,
    deviceSecret: data.deviceSecret || creds.deviceSecret,
    deviceName: data.device.deviceName,
  });

  if (data.isOwner) {
    void mirrorDeviceToFirestore(data.device);
  }
  return {
    isOwner: data.isOwner,
    device: data.device,
    needsBootstrap: data.needsBootstrap,
    pendingCount: data.pendingCount ?? 0,
  };
}

export async function checkCurrentDeviceStatus(): Promise<{
  registered: boolean;
  isOwner: boolean;
  device?: DeviceRecord;
  needsBootstrap: boolean;
  pendingCount: number;
}> {
  const res = await authFetch('/api/devices/status', { method: 'GET' });
  return parseJsonResponse(res, 'Device Status');
}

export async function bootstrapPrimaryOwnerDevice(): Promise<DeviceRecord> {
  const res = await authFetch('/api/devices/bootstrap-primary', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  const data = await parseJsonResponse<{ ok: boolean; device: DeviceRecord }>(
    res,
    'Primary Device Authorization'
  );
  void mirrorDeviceToFirestore(data.device);
  return data.device;
}

export async function fetchAllDevices(): Promise<{
  devices: DeviceRecord[];
  pendingCount: number;
}> {
  const res = await authFetch('/api/devices', { method: 'GET' });
  const data = await parseJsonResponse<{
    ok: boolean;
    devices: DeviceRecord[];
    pendingCount: number;
  }>(res, 'Device Management');
  return { devices: data.devices ?? [], pendingCount: data.pendingCount ?? 0 };
}

export async function fetchDeviceNotifications(): Promise<{
  notifications: DeviceNotification[];
  pendingCount: number;
}> {
  const res = await authFetch('/api/devices/notifications', { method: 'GET' });
  const data = await parseJsonResponse<{
    ok: boolean;
    notifications: DeviceNotification[];
    pendingCount: number;
  }>(res, 'Device Notifications');
  return { notifications: data.notifications ?? [], pendingCount: data.pendingCount ?? 0 };
}

export async function markDeviceNotificationsRead(notificationId?: string): Promise<void> {
  const res = await authFetch('/api/devices/notifications/read', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(notificationId ? { notificationId } : {}),
  });
  await parseJsonResponse(res, 'Device Notifications');
}

export async function approveDeviceById(deviceId: string): Promise<{
  device: DeviceRecord;
  pendingCount: number;
}> {
  const res = await authFetch(`/api/devices/${encodeURIComponent(deviceId)}/approve`, {
    method: 'POST',
  });
  const data = await parseJsonResponse<{
    ok: boolean;
    device: DeviceRecord;
    pendingCount: number;
  }>(res, 'Approve Device');
  void mirrorDeviceToFirestore(data.device);
  return { device: data.device, pendingCount: data.pendingCount ?? 0 };
}

export async function revokeDeviceById(deviceId: string): Promise<{
  device: DeviceRecord;
  pendingCount: number;
}> {
  const res = await authFetch(`/api/devices/${encodeURIComponent(deviceId)}/revoke`, {
    method: 'POST',
  });
  const data = await parseJsonResponse<{
    ok: boolean;
    device: DeviceRecord;
    pendingCount: number;
  }>(res, 'Revoke Device');
  void mirrorDeviceToFirestore(data.device);
  return { device: data.device, pendingCount: data.pendingCount ?? 0 };
}

export async function renameDeviceById(deviceId: string, deviceName: string): Promise<DeviceRecord> {
  const res = await authFetch(`/api/devices/${encodeURIComponent(deviceId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deviceName }),
  });
  const data = await parseJsonResponse<{ ok: boolean; device: DeviceRecord }>(
    res,
    'Rename Device'
  );
  void mirrorDeviceToFirestore(data.device);
  return data.device;
}

export async function deleteDeviceById(deviceId: string): Promise<void> {
  const res = await authFetch(`/api/devices/${encodeURIComponent(deviceId)}`, {
    method: 'DELETE',
  });
  await parseJsonResponse(res, 'Delete Device');
}
