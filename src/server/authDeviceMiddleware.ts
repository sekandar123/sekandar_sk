import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Express, NextFunction, Request, Response } from 'express';

const CONFIG_PATH = path.resolve(process.cwd(), 'firebase-applet-config.json');
const DATA_DIR = path.resolve(process.cwd(), 'data');
const REGISTRY_PATH = path.join(DATA_DIR, 'authorized_devices.json');
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

const OWNER_EMAIL = (process.env.MYRA_OWNER_EMAIL || 'sekandarsk316@gmail.com')
  .trim()
  .toLowerCase();

function loadFirebaseProjectId(): string {
  try {
    const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) as { projectId?: unknown };
    return typeof raw.projectId === 'string' && raw.projectId.trim()
      ? raw.projectId.trim()
      : '';
  } catch {
    return '';
  }
}

const FIREBASE_PROJECT_ID = loadFirebaseProjectId();

export type DeviceStatus = 'pending' | 'approved' | 'revoked';
export type DeviceAppMode = 'desktop' | 'web';

export interface StoredDeviceRecord {
  id: string;
  ownerUid: string;
  requestedByEmail: string;
  deviceName: string;
  platform: string;
  userAgentSummary: string;
  appMode: DeviceAppMode;
  status: DeviceStatus;
  isPrimary: boolean;
  deviceSecretHash: string;
  requestedAt: number;
  lastActiveAt: number;
  approvedAt?: number;
  revokedAt?: number;
}

export interface PublicDeviceRecord {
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

export interface StoredDeviceNotification {
  id: string;
  ownerUid: string;
  deviceId: string;
  deviceName: string;
  message: string;
  read: boolean;
  createdAt: number;
}

interface DeviceRegistryFile {
  version: 1;
  devices: Record<string, StoredDeviceRecord>;
  notifications: StoredDeviceNotification[];
}

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  isOwner: boolean;
  authTime: number;
  signInProvider: string;
}

export interface AuthenticatedRequest extends Request {
  verifiedUser?: VerifiedFirebaseUser;
  verifiedDevice?: PublicDeviceRecord;
}

function toPublicDevice(d: StoredDeviceRecord): PublicDeviceRecord {
  return {
    id: d.id,
    ownerUid: d.ownerUid,
    requestedByEmail: d.requestedByEmail,
    deviceName: d.deviceName,
    platform: d.platform,
    userAgentSummary: d.userAgentSummary,
    appMode: d.appMode,
    status: d.status,
    isPrimary: d.isPrimary,
    requestedAt: d.requestedAt,
    lastActiveAt: d.lastActiveAt,
    ...(typeof d.approvedAt === 'number' ? { approvedAt: d.approvedAt } : {}),
    ...(typeof d.revokedAt === 'number' ? { revokedAt: d.revokedAt } : {}),
  };
}

function sanitizeDeviceId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (cleaned.length < 6 || cleaned.length > 64) return '';
  return cleaned;
}

function generateDeviceId(): string {
  const bytes = crypto.randomBytes(6).toString('hex').toUpperCase();
  return `MYRA-${bytes.slice(0, 4)}-${bytes.slice(4, 8)}-${bytes.slice(8, 12)}`;
}

function sanitizeShortText(raw: unknown, fallback: string, maxLen: number): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.replace(/[\r\n\t]+/g, ' ').trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

function hashSecret(secret: string): string {
  return crypto.createHash('sha256').update(secret, 'utf8').digest('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

let cachedCerts: { certs: Record<string, string>; expiresAt: number } | null = null;
let certFetchInFlight: Promise<Record<string, string>> | null = null;

async function getGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && cachedCerts.expiresAt > now) {
    return cachedCerts.certs;
  }
  if (certFetchInFlight) return certFetchInFlight;

  certFetchInFlight = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(GOOGLE_CERTS_URL, { signal: controller.signal });
      if (!res.ok) {
        throw new Error(`Google cert endpoint returned HTTP ${res.status}`);
      }
      const certs = (await res.json()) as Record<string, string>;
      const cacheControl = res.headers.get('cache-control') || '';
      const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
      const maxAgeMs = maxAgeMatch
        ? Math.min(Math.max(Number(maxAgeMatch[1]) * 1000, 60_000), 6 * 3600_000)
        : 3600_000;
      cachedCerts = { certs, expiresAt: Date.now() + maxAgeMs };
      return certs;
    } finally {
      clearTimeout(timer);
      certFetchInFlight = null;
    }
  })();

  return certFetchInFlight;
}

function base64UrlDecode(segment: string): Buffer {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return Buffer.from(padded, 'base64');
}

export async function verifyFirebaseIdToken(
  token: string
): Promise<VerifiedFirebaseUser> {
  if (!FIREBASE_PROJECT_ID) {
    throw new Error('Firebase projectId is not configured on the server.');
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid authentication token format.');
  }
  const [headerB64, payloadB64, signatureB64] = parts;
  let header: { alg?: unknown; kid?: unknown };
  let payload: Record<string, unknown>;
  try {
    header = JSON.parse(base64UrlDecode(headerB64).toString('utf8')) as {
      alg?: unknown;
      kid?: unknown;
    };
    payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as Record<string, unknown>;
  } catch {
    throw new Error('Malformed authentication token.');
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw new Error('Unsupported authentication token signature.');
  }

  let certs = await getGooglePublicCerts(false);
  let certPem = certs[header.kid];
  if (!certPem) {
    certs = await getGooglePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) {
    throw new Error('Authentication token signing key not recognized.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const isSigValid = verifier.verify(certPem, base64UrlDecode(signatureB64));
  if (!isSigValid) {
    throw new Error('Authentication token signature verification failed.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIss = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
  const exp = typeof payload.exp === 'number' ? payload.exp : 0;
  const iat = typeof payload.iat === 'number' ? payload.iat : 0;
  const authTime = typeof payload.auth_time === 'number' ? payload.auth_time : iat;
  const sub = typeof payload.sub === 'string' ? payload.sub.trim() : '';
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const emailVerified = payload.email_verified === true;
  const firebaseMeta =
    payload.firebase && typeof payload.firebase === 'object'
      ? (payload.firebase as { sign_in_provider?: unknown })
      : {};
  const signInProvider =
    typeof firebaseMeta.sign_in_provider === 'string'
      ? firebaseMeta.sign_in_provider
      : 'unknown';

  if (payload.aud !== FIREBASE_PROJECT_ID) {
    throw new Error('Authentication token audience mismatch.');
  }
  if (payload.iss !== expectedIss) {
    throw new Error('Authentication token issuer mismatch.');
  }
  if (!sub || sub.length > 128) {
    throw new Error('Authentication token subject is missing.');
  }
  if (exp <= nowSec - 30) {
    throw new Error('Authentication session has expired. Please sign in again.');
  }
  if (iat > nowSec + 120) {
    throw new Error('Authentication token issued-at time is invalid.');
  }

  const isOwner = emailVerified && email === OWNER_EMAIL;

  return {
    uid: sub,
    email,
    emailVerified,
    isOwner,
    authTime,
    signInProvider,
  };
}

class DeviceRegistryStore {
  private data: DeviceRegistryFile;
  private lastTouchFlush = 0;

  constructor() {
    this.data = this.load();
  }

  private load(): DeviceRegistryFile {
    try {
      if (!fs.existsSync(REGISTRY_PATH)) {
        return { version: 1, devices: {}, notifications: [] };
      }
      const raw = JSON.parse(fs.readFileSync(REGISTRY_PATH, 'utf8')) as Partial<DeviceRegistryFile>;
      return {
        version: 1,
        devices: raw && typeof raw.devices === 'object' && raw.devices ? raw.devices : {},
        notifications: Array.isArray(raw?.notifications) ? raw.notifications.slice(0, 100) : [],
      };
    } catch (err) {
      console.warn('[AuthDevice] Failed to read device registry; starting fresh:', err);
      return { version: 1, devices: {}, notifications: [] };
    }
  }

  private save(): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmp = `${REGISTRY_PATH}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmp, REGISTRY_PATH);
    } catch (err) {
      console.error('[AuthDevice] Failed to persist device registry:', err);
    }
  }

  hasAnyApprovedDevice(): boolean {
    return Object.values(this.data.devices).some((d) => d.status === 'approved');
  }

  countPending(): number {
    return Object.values(this.data.devices).filter((d) => d.status === 'pending').length;
  }

  getDevice(deviceId: string): StoredDeviceRecord | null {
    return this.data.devices[deviceId] ?? null;
  }

  listDevices(): PublicDeviceRecord[] {
    return Object.values(this.data.devices)
      .sort((a, b) => {
        const rank = (s: DeviceStatus) => (s === 'pending' ? 0 : s === 'approved' ? 1 : 2);
        const diff = rank(a.status) - rank(b.status);
        if (diff !== 0) return diff;
        return b.lastActiveAt - a.lastActiveAt;
      })
      .map(toPublicDevice);
  }

  getNotifications(): StoredDeviceNotification[] {
    return this.data.notifications.slice(0, 50);
  }

  private pushNotification(ownerUid: string, device: StoredDeviceRecord, message: string): void {
    const id = `notif_${crypto.randomBytes(6).toString('hex')}`;
    this.data.notifications.unshift({
      id,
      ownerUid,
      deviceId: device.id,
      deviceName: device.deviceName,
      message: message.slice(0, 300),
      read: false,
      createdAt: Date.now(),
    });
    if (this.data.notifications.length > 100) {
      this.data.notifications = this.data.notifications.slice(0, 100);
    }
  }

  registerOrCheckDevice(params: {
    user: VerifiedFirebaseUser;
    deviceIdRaw?: unknown;
    deviceSecretRaw?: unknown;
    deviceNameRaw?: unknown;
    platformRaw?: unknown;
    userAgentRaw?: unknown;
    appModeRaw?: unknown;
  }): {
    device: PublicDeviceRecord;
    issuedSecret: string | null;
    created: boolean;
    needsBootstrap: boolean;
  } {
    const now = Date.now();
    const requestedId = sanitizeDeviceId(params.deviceIdRaw) || generateDeviceId();
    const secretFromClient =
      typeof params.deviceSecretRaw === 'string' && params.deviceSecretRaw.trim().length >= 16
        ? params.deviceSecretRaw.trim()
        : '';

    const deviceName = sanitizeShortText(params.deviceNameRaw, 'Windows Laptop', 80);
    const platform = sanitizeShortText(params.platformRaw, 'Windows 10 x64', 60);
    const userAgentSummary = sanitizeShortText(params.userAgentRaw, 'MYRA Client', 140);
    const appMode: DeviceAppMode = params.appModeRaw === 'desktop' ? 'desktop' : 'web';

    const existing = this.data.devices[requestedId];
    if (existing) {
      // Proof-of-possession check: if the existing record has a secret hash, client MUST match it.
      // Otherwise prevent hijacking another laptop's deviceId by issuing a brand new pending ID.
      if (!secretFromClient || !timingSafeHexEqual(existing.deviceSecretHash, hashSecret(secretFromClient))) {
        const freshId = generateDeviceId();
        const freshSecret = crypto.randomBytes(24).toString('hex');
        const createdRec: StoredDeviceRecord = {
          id: freshId,
          ownerUid: params.user.uid,
          requestedByEmail: params.user.email,
          deviceName,
          platform,
          userAgentSummary,
          appMode,
          status: 'pending',
          isPrimary: false,
          deviceSecretHash: hashSecret(freshSecret),
          requestedAt: now,
          lastActiveAt: now,
        };
        this.data.devices[freshId] = createdRec;
        this.pushNotification(
          params.user.uid,
          createdRec,
          `New ${appMode} device "${deviceName}" (${freshId}) requested authorization.`
        );
        this.save();
        return {
          device: toPublicDevice(createdRec),
          issuedSecret: freshSecret,
          created: true,
          needsBootstrap: params.user.isOwner && !this.hasAnyApprovedDevice(),
        };
      }

      // Matching secret verified — update non-privileged metadata & lastActiveAt
      existing.deviceName = deviceName;
      existing.platform = platform;
      existing.userAgentSummary = userAgentSummary;
      existing.appMode = appMode;
      existing.lastActiveAt = now;
      this.save();
      return {
        device: toPublicDevice(existing),
        issuedSecret: null,
        created: false,
        needsBootstrap: params.user.isOwner && !this.hasAnyApprovedDevice(),
      };
    }

    const newSecret = crypto.randomBytes(24).toString('hex');
    const createdRec: StoredDeviceRecord = {
      id: requestedId,
      ownerUid: params.user.uid,
      requestedByEmail: params.user.email,
      deviceName,
      platform,
      userAgentSummary,
      appMode,
      status: 'pending',
      isPrimary: false,
      deviceSecretHash: hashSecret(newSecret),
      requestedAt: now,
      lastActiveAt: now,
    };
    this.data.devices[requestedId] = createdRec;
    this.pushNotification(
      params.user.uid,
      createdRec,
      `New ${appMode} device "${deviceName}" (${requestedId}) from ${params.user.email || 'unknown account'} requested authorization.`
    );
    this.save();

    return {
      device: toPublicDevice(createdRec),
      issuedSecret: newSecret,
      created: true,
      needsBootstrap: params.user.isOwner && !this.hasAnyApprovedDevice(),
    };
  }

  verifyProof(deviceId: string, deviceSecret: string): StoredDeviceRecord | null {
    const cleanId = sanitizeDeviceId(deviceId);
    if (!cleanId || !deviceSecret || deviceSecret.length < 16) return null;
    const rec = this.data.devices[cleanId];
    if (!rec) return null;
    if (!timingSafeHexEqual(rec.deviceSecretHash, hashSecret(deviceSecret))) return null;
    return rec;
  }

  touch(deviceId: string): void {
    const rec = this.data.devices[deviceId];
    if (!rec) return;
    const now = Date.now();
    rec.lastActiveAt = now;
    if (now - this.lastTouchFlush > 60_000) {
      this.lastTouchFlush = now;
      this.save();
    }
  }

  bootstrapPrimary(deviceId: string, deviceSecret: string, ownerUser: VerifiedFirebaseUser): PublicDeviceRecord {
    if (!ownerUser.isOwner) {
      throw Object.assign(new Error('Only the verified MYRA Owner can authorize the primary device.'), { status: 403 });
    }
    if (this.hasAnyApprovedDevice()) {
      throw Object.assign(
        new Error('A primary Owner device is already authorized. Approve this device from your authorized Owner Dashboard.'),
        { status: 409 }
      );
    }
    const rec = this.verifyProof(deviceId, deviceSecret);
    if (!rec) {
      throw Object.assign(new Error('Device credentials could not be verified. Please re-register this device.'), { status: 403 });
    }
    const now = Date.now();
    rec.ownerUid = ownerUser.uid;
    rec.status = 'approved';
    rec.isPrimary = true;
    rec.approvedAt = now;
    rec.revokedAt = undefined;
    rec.lastActiveAt = now;
    this.pushNotification(
      ownerUser.uid,
      rec,
      `Primary Owner device "${rec.deviceName}" (${rec.id}) was authorized.`
    );
    this.save();
    return toPublicDevice(rec);
  }

  approveDevice(deviceId: string): PublicDeviceRecord | null {
    const rec = this.data.devices[sanitizeDeviceId(deviceId)];
    if (!rec) return null;
    const now = Date.now();
    rec.status = 'approved';
    rec.approvedAt = now;
    rec.revokedAt = undefined;
    rec.lastActiveAt = now;
    this.pushNotification(rec.ownerUid, rec, `Device "${rec.deviceName}" (${rec.id}) was approved by Owner.`);
    this.save();
    return toPublicDevice(rec);
  }

  revokeDevice(deviceId: string): PublicDeviceRecord | null {
    const rec = this.data.devices[sanitizeDeviceId(deviceId)];
    if (!rec) return null;
    const now = Date.now();
    rec.status = 'revoked';
    rec.revokedAt = now;
    rec.isPrimary = false;
    this.pushNotification(rec.ownerUid, rec, `Access revoked for "${rec.deviceName}" (${rec.id}).`);
    this.save();
    return toPublicDevice(rec);
  }

  renameDevice(deviceId: string, newName: string): PublicDeviceRecord | null {
    const rec = this.data.devices[sanitizeDeviceId(deviceId)];
    if (!rec) return null;
    rec.deviceName = sanitizeShortText(newName, rec.deviceName, 80);
    this.save();
    return toPublicDevice(rec);
  }

  deleteDevice(deviceId: string): boolean {
    const cleanId = sanitizeDeviceId(deviceId);
    if (!this.data.devices[cleanId]) return false;
    delete this.data.devices[cleanId];
    this.save();
    return true;
  }

  markNotificationsRead(notifId?: string): void {
    const clean = typeof notifId === 'string' ? notifId.trim() : '';
    for (const n of this.data.notifications) {
      if (!clean || n.id === clean) n.read = true;
    }
    this.save();
  }
}

export const deviceRegistry = new DeviceRegistryStore();

function readBearerToken(req: Request): string {
  const hdr = req.headers.authorization;
  if (typeof hdr !== 'string') return '';
  const m = /^Bearer\s+(.+)$/i.exec(hdr.trim());
  return m ? m[1].trim() : '';
}

function readDeviceHeaders(req: Request): { deviceId: string; deviceSecret: string } {
  const idHdr = req.headers['x-myra-device-id'];
  const secHdr = req.headers['x-myra-device-secret'];
  return {
    deviceId: typeof idHdr === 'string' ? idHdr.trim() : '',
    deviceSecret: typeof secHdr === 'string' ? secHdr.trim() : '',
  };
}

function isPublicApiPath(reqPath: string, method: string): boolean {
  const p = reqPath.toLowerCase();
  if (p === '/health' && method === 'GET') return true;
  if (p === '/auth/policy' && method === 'GET') return true;
  if (p === '/exotel/status' && method === 'POST') return true;
  if (p === '/laptop-relay/poll' && method === 'GET') return true;
  if (p === '/laptop-relay/result' && method === 'POST') return true;
  return false;
}

function isDeviceAuthEndpoint(reqPath: string): boolean {
  return reqPath.toLowerCase().startsWith('/devices');
}

export async function requireAuthenticatedUser(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = readBearerToken(req);
  if (!token) {
    res.status(401).json({
      ok: false,
      code: 'AUTH_REQUIRED',
      error: 'Owner sign-in is required to access MYRA AI.',
    });
    return;
  }
  try {
    req.verifiedUser = await verifyFirebaseIdToken(token);
    next();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid authentication session.';
    res.status(401).json({
      ok: false,
      code: 'AUTH_INVALID',
      error: message,
    });
  }
}

export async function requireAuthorizedDevice(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  // Express mounts this on '/api', so req.path is relative to '/api'.
  if (isPublicApiPath(req.path, req.method) || isDeviceAuthEndpoint(req.path)) {
    next();
    return;
  }

  const token = readBearerToken(req);
  if (!token) {
    res.status(401).json({
      ok: false,
      code: 'AUTH_REQUIRED',
      error: 'Please sign in with the authorized MYRA Owner account.',
    });
    return;
  }

  let user: VerifiedFirebaseUser;
  try {
    user = await verifyFirebaseIdToken(token);
  } catch (err) {
    res.status(401).json({
      ok: false,
      code: 'AUTH_INVALID',
      error: err instanceof Error ? err.message : 'Authentication failed. Please sign in again.',
    });
    return;
  }

  if (!user.emailVerified) {
    res.status(403).json({
      ok: false,
      code: 'EMAIL_NOT_VERIFIED',
      error: 'Please verify your email address before using MYRA AI.',
    });
    return;
  }

  if (!user.isOwner) {
    res.status(403).json({
      ok: false,
      code: 'OWNER_ONLY',
      error: 'This MYRA AI instance is private and restricted to the authorized Owner account.',
    });
    return;
  }

  const { deviceId, deviceSecret } = readDeviceHeaders(req);
  const rec = deviceRegistry.verifyProof(deviceId, deviceSecret);
  if (!rec) {
    res.status(403).json({
      ok: false,
      code: 'DEVICE_NOT_REGISTERED',
      error: 'This device is not registered or its credentials could not be verified.',
    });
    return;
  }

  if (rec.status === 'pending') {
    res.status(403).json({
      ok: false,
      code: 'DEVICE_PENDING',
      error: `Device ${rec.id} is pending Owner approval.`,
    });
    return;
  }

  if (rec.status === 'revoked') {
    res.status(403).json({
      ok: false,
      code: 'DEVICE_REVOKED',
      error: `Access for device ${rec.id} has been revoked by the Owner.`,
    });
    return;
  }

  deviceRegistry.touch(rec.id);
  req.verifiedUser = user;
  req.verifiedDevice = toPublicDevice(rec);
  next();
}

async function requireApprovedOwnerDevice(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  await requireAuthenticatedUser(req, res, () => {
    const user = req.verifiedUser;
    if (!user || !user.emailVerified || !user.isOwner) {
      res.status(403).json({
        ok: false,
        code: 'OWNER_ONLY',
        error: 'Owner permissions are required to manage devices.',
      });
      return;
    }
    const { deviceId, deviceSecret } = readDeviceHeaders(req);
    const rec = deviceRegistry.verifyProof(deviceId, deviceSecret);
    if (!rec || rec.status !== 'approved') {
      res.status(403).json({
        ok: false,
        code: rec?.status === 'revoked' ? 'DEVICE_REVOKED' : 'DEVICE_NOT_APPROVED',
        error: 'Device management requires an approved Owner device.',
      });
      return;
    }
    deviceRegistry.touch(rec.id);
    req.verifiedDevice = toPublicDevice(rec);
    next();
  });
}

export function registerAuthDeviceRoutes(app: Express): void {
  // Public non-sensitive policy endpoint for login UI
  app.get('/api/auth/policy', (_req, res) => {
    res.json({
      ok: true,
      projectId: FIREBASE_PROJECT_ID,
      ownerProtected: true,
      requiresDeviceApproval: true,
      hasPrimaryDevice: deviceRegistry.hasAnyApprovedDevice(),
    });
  });

  // Register current laptop/browser (always starts pending; server issues per-device secret once)
  app.post('/api/devices/register', requireAuthenticatedUser, (req: AuthenticatedRequest, res) => {
    const user = req.verifiedUser!;
    if (!user.emailVerified) {
      res.status(403).json({
        ok: false,
        code: 'EMAIL_NOT_VERIFIED',
        error: 'Please verify your email address first.',
      });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const headers = readDeviceHeaders(req);
    const result = deviceRegistry.registerOrCheckDevice({
      user,
      deviceIdRaw: body.deviceId ?? headers.deviceId,
      deviceSecretRaw: body.deviceSecret ?? headers.deviceSecret,
      deviceNameRaw: body.deviceName,
      platformRaw: body.platform,
      userAgentRaw: req.headers['user-agent'],
      appModeRaw: body.appMode,
    });
    res.json({
      ok: true,
      isOwner: user.isOwner,
      device: result.device,
      ...(result.issuedSecret ? { deviceSecret: result.issuedSecret } : {}),
      created: result.created,
      needsBootstrap: result.needsBootstrap,
      pendingCount: user.isOwner ? deviceRegistry.countPending() : 0,
    });
  });

  // Lightweight polling status check for the current device
  app.get('/api/devices/status', requireAuthenticatedUser, (req: AuthenticatedRequest, res) => {
    const user = req.verifiedUser!;
    const { deviceId, deviceSecret } = readDeviceHeaders(req);
    const rec = deviceRegistry.verifyProof(deviceId, deviceSecret);
    if (!rec) {
      res.json({
        ok: true,
        registered: false,
        isOwner: user.isOwner,
        needsBootstrap: user.isOwner && !deviceRegistry.hasAnyApprovedDevice(),
        pendingCount: user.isOwner ? deviceRegistry.countPending() : 0,
      });
      return;
    }
    res.json({
      ok: true,
      registered: true,
      isOwner: user.isOwner,
      device: toPublicDevice(rec),
      needsBootstrap: user.isOwner && !deviceRegistry.hasAnyApprovedDevice(),
      pendingCount: user.isOwner && rec.status === 'approved' ? deviceRegistry.countPending() : 0,
    });
  });

  // One-time bootstrap so the verified Owner can authorize their very first device
  app.post('/api/devices/bootstrap-primary', requireAuthenticatedUser, (req: AuthenticatedRequest, res) => {
    const user = req.verifiedUser!;
    const { deviceId, deviceSecret } = readDeviceHeaders(req);
    try {
      const device = deviceRegistry.bootstrapPrimary(deviceId, deviceSecret, user);
      res.json({ ok: true, device });
    } catch (err) {
      const status = (err as { status?: number })?.status ?? 403;
      res.status(status).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to authorize primary device.',
      });
    }
  });

  // Owner-only Device Management Dashboard endpoints
  app.get('/api/devices', requireApprovedOwnerDevice, (_req, res) => {
    res.json({
      ok: true,
      devices: deviceRegistry.listDevices(),
      pendingCount: deviceRegistry.countPending(),
    });
  });

  app.get('/api/devices/notifications', requireApprovedOwnerDevice, (_req, res) => {
    res.json({
      ok: true,
      notifications: deviceRegistry.getNotifications(),
      pendingCount: deviceRegistry.countPending(),
    });
  });

  app.post('/api/devices/notifications/read', requireApprovedOwnerDevice, (req, res) => {
    const body = (req.body ?? {}) as { notificationId?: unknown };
    deviceRegistry.markNotificationsRead(
      typeof body.notificationId === 'string' ? body.notificationId : undefined
    );
    res.json({ ok: true, notifications: deviceRegistry.getNotifications() });
  });

  app.post('/api/devices/:deviceId/approve', requireApprovedOwnerDevice, (req, res) => {
    const device = deviceRegistry.approveDevice(req.params.deviceId);
    if (!device) {
      res.status(404).json({ ok: false, error: 'Device not found.' });
      return;
    }
    res.json({ ok: true, device, pendingCount: deviceRegistry.countPending() });
  });

  app.post('/api/devices/:deviceId/revoke', requireApprovedOwnerDevice, (req, res) => {
    const device = deviceRegistry.revokeDevice(req.params.deviceId);
    if (!device) {
      res.status(404).json({ ok: false, error: 'Device not found.' });
      return;
    }
    res.json({ ok: true, device, pendingCount: deviceRegistry.countPending() });
  });

  app.patch('/api/devices/:deviceId', requireApprovedOwnerDevice, (req, res) => {
    const body = (req.body ?? {}) as { deviceName?: unknown };
    const device = deviceRegistry.renameDevice(
      req.params.deviceId,
      typeof body.deviceName === 'string' ? body.deviceName : ''
    );
    if (!device) {
      res.status(404).json({ ok: false, error: 'Device not found.' });
      return;
    }
    res.json({ ok: true, device });
  });

  app.delete('/api/devices/:deviceId', requireApprovedOwnerDevice, (req, res) => {
    const removed = deviceRegistry.deleteDevice(req.params.deviceId);
    if (!removed) {
      res.status(404).json({ ok: false, error: 'Device not found.' });
      return;
    }
    res.json({ ok: true, pendingCount: deviceRegistry.countPending() });
  });
}
