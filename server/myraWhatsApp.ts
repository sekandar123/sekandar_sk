import fs from 'node:fs';
import path from 'node:path';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  isJidBroadcast,
  isJidGroup,
  isJidStatusBroadcast,
  jidNormalizedUser,
  useMultiFileAuthState,
  type WAMessage,
  type WASocket,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import QRCode from 'qrcode';
import { WebSocket } from 'ws';

export type PersonalWhatsAppPhase =
  | 'disconnected'
  | 'connecting'
  | 'qr_ready'
  | 'connected'
  | 'logged_out'
  | 'error';

export interface PersonalWhatsAppMessage {
  id: string;
  jid: string;
  fromMe: boolean;
  senderName: string;
  text: string;
  timestamp: number;
}

export interface PersonalWhatsAppChat {
  jid: string;
  name: string;
  phone: string | null;
  isGroup: boolean;
  unreadCount: number;
  lastMessage: string;
  lastTimestamp: number;
}

export interface PersonalWhatsAppSnapshot {
  phase: PersonalWhatsAppPhase;
  qrDataUrl: string | null;
  profileName: string | null;
  phoneFormatted: string | null;
  lastError: string | null;
  autoReplyEnabled: boolean;
  chats: PersonalWhatsAppChat[];
}

export interface IncomingWhatsAppEvent {
  id: string;
  jid: string;
  senderName: string;
  phone: string | null;
  isGroup: boolean;
  text: string;
  timestamp: number;
  autoReplied: boolean;
  replyText: string | null;
  replyError?: string | null;
}

export type IncomingWhatsAppHandler = (ctx: {
  id: string;
  jid: string;
  senderName: string;
  phone: string | null;
  isGroup: boolean;
  text: string;
  timestamp: number;
  recentHistory: PersonalWhatsAppMessage[];
}) => Promise<string | null>;

const AUTH_DIR = path.resolve(process.cwd(), '.myra-whatsapp-auth');
const CACHE_FILE = path.join(AUTH_DIR, 'myra-chat-cache.json');

const WA_CLIENTS = new Set<WebSocket>();
let sock: WASocket | null = null;
let phase: PersonalWhatsAppPhase = 'disconnected';
let qrDataUrl: string | null = null;
let profileName: string | null = null;
let phoneFormatted: string | null = null;
let lastError: string | null = null;
let autoReplyEnabled = true;
let incomingHandler: IncomingWhatsAppHandler | null = null;
let reconnectAttempts = 0;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let isConnecting = false;
let manualDisconnect = false;

const chatsMap = new Map<string, PersonalWhatsAppChat>();
const contactNames = new Map<string, string>();
const messagesMap = new Map<string, PersonalWhatsAppMessage[]>();
const handledIncomingIds = new Set<string>();
const lastAutoReplyAtByJid = new Map<string, number>();

export function setIncomingWhatsAppHandler(handler: IncomingWhatsAppHandler | null): void {
  incomingHandler = handler;
}

export function setWhatsAppAutoReply(enabled: boolean): PersonalWhatsAppSnapshot {
  autoReplyEnabled = Boolean(enabled);
  scheduleSaveCache();
  broadcastState();
  return getWhatsAppSnapshot();
}

function loadChatCache(): void {
  try {
    if (!fs.existsSync(CACHE_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')) as {
      chats?: PersonalWhatsAppChat[];
      messages?: Record<string, PersonalWhatsAppMessage[]>;
      contacts?: Record<string, string>;
      autoReplyEnabled?: boolean;
    };
    if (typeof raw.autoReplyEnabled === 'boolean') {
      autoReplyEnabled = raw.autoReplyEnabled;
    }
    if (raw.contacts && typeof raw.contacts === 'object') {
      for (const [jid, label] of Object.entries(raw.contacts)) {
        if (jid && typeof label === 'string' && label.trim()) {
          contactNames.set(jid, label.trim());
        }
      }
    }
    if (Array.isArray(raw.chats)) {
      for (const c of raw.chats.slice(0, 120)) {
        if (c?.jid) chatsMap.set(c.jid, c);
      }
    }
    if (raw.messages && typeof raw.messages === 'object') {
      for (const [jid, list] of Object.entries(raw.messages)) {
        if (Array.isArray(list)) {
          messagesMap.set(jid, list.slice(-80));
        }
      }
    }
  } catch {
    // Ignore corrupted cache
  }
}

let saveCacheTimeout: ReturnType<typeof setTimeout> | null = null;
function scheduleSaveCache(): void {
  if (saveCacheTimeout) return;
  saveCacheTimeout = setTimeout(() => {
    saveCacheTimeout = null;
    try {
      fs.mkdirSync(AUTH_DIR, { recursive: true });
      const topChats = getSortedChats().slice(0, 100);
      const msgsObj: Record<string, PersonalWhatsAppMessage[]> = {};
      for (const c of topChats) {
        const list = messagesMap.get(c.jid);
        if (list && list.length > 0) {
          msgsObj[c.jid] = list.slice(-50);
        }
      }
      const contactsObj: Record<string, string> = {};
      let count = 0;
      for (const [jid, label] of contactNames.entries()) {
        if (count >= 400) break;
        if (jid && label) {
          contactsObj[jid] = label;
          count += 1;
        }
      }
      fs.writeFileSync(
        CACHE_FILE,
        JSON.stringify({
          chats: topChats,
          messages: msgsObj,
          contacts: contactsObj,
          autoReplyEnabled,
        }),
        'utf8'
      );
    } catch {
      // Ignore cache write errors
    }
  }, 600);
}

function jidToPhone(jid: string): string | null {
  if (!jid || isJidGroup(jid)) return null;
  const user = jid.split('@')[0]?.split(':')[0] || '';
  return /^\d{7,15}$/.test(user) ? user : null;
}

function formatPhoneDisplay(digits: string | null): string | null {
  if (!digits) return null;
  return `+${digits}`;
}

function extractMessageText(msg: WAMessage): string {
  const m = msg.message;
  if (!m) return '';
  if (typeof m.conversation === 'string' && m.conversation.trim()) {
    return m.conversation.trim();
  }
  if (m.extendedTextMessage?.text?.trim()) {
    return m.extendedTextMessage.text.trim();
  }
  if (m.imageMessage) {
    return m.imageMessage.caption?.trim()
      ? `[Photo] ${m.imageMessage.caption.trim()}`
      : '[Photo]';
  }
  if (m.videoMessage) {
    return m.videoMessage.caption?.trim()
      ? `[Video] ${m.videoMessage.caption.trim()}`
      : '[Video]';
  }
  if (m.documentMessage) {
    return `[Document] ${m.documentMessage.fileName || m.documentMessage.title || ''}`.trim();
  }
  if (m.audioMessage) {
    return m.audioMessage.ptt ? '[Voice note]' : '[Audio]';
  }
  if (m.stickerMessage) return '[Sticker]';
  if (m.locationMessage) return '[Location]';
  if (m.contactMessage) return `[Contact: ${m.contactMessage.displayName || 'Card'}]`;
  return '';
}

function getSortedChats(): PersonalWhatsAppChat[] {
  return Array.from(chatsMap.values()).sort(
    (a, b) => (b.lastTimestamp || 0) - (a.lastTimestamp || 0)
  );
}

export function getWhatsAppSnapshot(): PersonalWhatsAppSnapshot {
  return {
    phase,
    qrDataUrl,
    profileName,
    phoneFormatted,
    lastError,
    autoReplyEnabled,
    chats: getSortedChats().slice(0, 80),
  };
}

function broadcastState(): void {
  const payload = JSON.stringify({
    type: 'whatsappState',
    snapshot: getWhatsAppSnapshot(),
  });
  for (const client of WA_CLIENTS) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

function broadcastWhatsAppEvent(
  type: 'whatsappIncoming' | 'whatsappIncomingResolved',
  event: IncomingWhatsAppEvent
): void {
  const payload = JSON.stringify({ type, event });
  for (const client of WA_CLIENTS) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

function broadcastChatMessages(jid: string): void {
  const messages = (messagesMap.get(jid) ?? []).slice(-80);
  const payload = JSON.stringify({
    type: 'whatsappMessages',
    jid,
    messages,
  });
  for (const client of WA_CLIENTS) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

async function processIncomingRealtimeMessage(params: {
  id: string;
  jid: string;
  senderName: string;
  phone: string | null;
  isGroup: boolean;
  text: string;
  timestamp: number;
}): Promise<void> {
  const baseEvent: IncomingWhatsAppEvent = {
    ...params,
    autoReplied: false,
    replyText: null,
  };
  broadcastWhatsAppEvent('whatsappIncoming', baseEvent);

  const now = Date.now();
  const isFresh = Math.abs(now - params.timestamp) <= 180_000;
  const lastReplyAt = lastAutoReplyAtByJid.get(params.jid) ?? 0;
  const cooldownElapsed = now - lastReplyAt >= 4000;

  if (
    autoReplyEnabled &&
    !params.isGroup &&
    isFresh &&
    cooldownElapsed &&
    incomingHandler &&
    sock &&
    phase === 'connected'
  ) {
    lastAutoReplyAtByJid.set(params.jid, now);
    try {
      const recentHistory = (messagesMap.get(params.jid) ?? []).slice(-10);
      const replyText = await incomingHandler({
        ...params,
        recentHistory,
      });
      const cleanReply = typeof replyText === 'string' ? replyText.trim() : '';
      if (cleanReply) {
        const sent = await sendPersonalWhatsAppMessage(params.jid, cleanReply);
        if (sent.ok) {
          broadcastWhatsAppEvent('whatsappIncomingResolved', {
            ...params,
            autoReplied: true,
            replyText: cleanReply,
          });
          return;
        }
        broadcastWhatsAppEvent('whatsappIncomingResolved', {
          ...params,
          autoReplied: false,
          replyText: null,
          replyError: sent.error || 'Failed to send auto-reply.',
        });
        return;
      }
    } catch (err) {
      broadcastWhatsAppEvent('whatsappIncomingResolved', {
        ...params,
        autoReplied: false,
        replyText: null,
        replyError: err instanceof Error ? err.message : 'Auto-reply generation failed.',
      });
      return;
    }
  }

  broadcastWhatsAppEvent('whatsappIncomingResolved', baseEvent);
}

function upsertMessage(rawMsg: WAMessage, notifyUpdate = true): void {
  const remoteRaw = rawMsg.key?.remoteJid;
  if (!remoteRaw || isJidBroadcast(remoteRaw) || isJidStatusBroadcast(remoteRaw)) {
    return;
  }
  const jid = jidNormalizedUser(remoteRaw);
  const text = extractMessageText(rawMsg);
  if (!text) return;

  const tsSec = Number(rawMsg.messageTimestamp ?? 0);
  const timestamp = tsSec > 10_000_000_000 ? tsSec : tsSec > 0 ? tsSec * 1000 : Date.now();
  const fromMe = Boolean(rawMsg.key?.fromMe);
  const id = rawMsg.key?.id || `${timestamp}-${Math.random().toString(36).slice(2, 7)}`;

  if (!fromMe && rawMsg.pushName && !isJidGroup(jid)) {
    contactNames.set(jid, rawMsg.pushName);
  }

  const senderName = fromMe
    ? 'You'
    : contactNames.get(jid) || rawMsg.pushName || formatPhoneDisplay(jidToPhone(jid)) || jid;

  const existingList = messagesMap.get(jid) ?? [];
  const isNewMessage = !existingList.some((m) => m.id === id);
  if (isNewMessage) {
    existingList.push({
      id,
      jid,
      fromMe,
      senderName,
      text,
      timestamp,
    });
    existingList.sort((a, b) => a.timestamp - b.timestamp);
    messagesMap.set(jid, existingList.slice(-100));
  }

  const prevChat = chatsMap.get(jid);
  const phone = jidToPhone(jid);
  const chatName =
    contactNames.get(jid) ||
    prevChat?.name ||
    (!fromMe && !isJidGroup(jid) && rawMsg.pushName ? rawMsg.pushName : '') ||
    formatPhoneDisplay(phone) ||
    jid.split('@')[0];

  if (!prevChat || timestamp >= prevChat.lastTimestamp) {
    chatsMap.set(jid, {
      jid,
      name: chatName,
      phone,
      isGroup: Boolean(isJidGroup(jid)),
      unreadCount:
        !fromMe && notifyUpdate
          ? (prevChat?.unreadCount ?? 0) + 1
          : prevChat?.unreadCount ?? 0,
      lastMessage: text,
      lastTimestamp: timestamp,
    });
  } else if (prevChat && chatName && prevChat.name === prevChat.jid.split('@')[0]) {
    prevChat.name = chatName;
  }

  scheduleSaveCache();
  if (notifyUpdate) {
    broadcastChatMessages(jid);
    if (!fromMe && isNewMessage && !handledIncomingIds.has(id)) {
      handledIncomingIds.add(id);
      if (handledIncomingIds.size > 500) {
        const first = handledIncomingIds.values().next().value;
        if (first) handledIncomingIds.delete(first);
      }
      void processIncomingRealtimeMessage({
        id,
        jid,
        senderName: chatName || senderName,
        phone,
        isGroup: Boolean(isJidGroup(jid)),
        text,
        timestamp,
      });
    }
  }
}

export async function startPersonalWhatsApp(): Promise<PersonalWhatsAppSnapshot> {
  if (phase === 'connected' && sock) {
    return getWhatsAppSnapshot();
  }
  if (isConnecting) {
    return getWhatsAppSnapshot();
  }

  manualDisconnect = false;
  isConnecting = true;
  lastError = null;
  phase = 'connecting';
  broadcastState();

  try {
    fs.mkdirSync(AUTH_DIR, { recursive: true });
    loadChatCache();

    const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    let waVersion: [number, number, number] | undefined;
    try {
      const verRes = await fetchLatestBaileysVersion();
      waVersion = verRes.version;
    } catch {
      waVersion = undefined;
    }

    const client = makeWASocket({
      ...(waVersion ? { version: waVersion } : {}),
      auth: state,
      browser: Browsers.macOS('Desktop'),
      logger: pino({ level: 'silent' }) as never,
      syncFullHistory: false,
      markOnlineOnConnect: false,
    });

    sock = client;

    client.ev.on('creds.update', async () => {
      await saveCreds();
    });

    client.ev.on('contacts.upsert', (contacts) => {
      let changed = false;
      for (const c of contacts) {
        if (!c.id) continue;
        const jid = jidNormalizedUser(c.id);
        const label = c.name || c.notify || c.verifiedName;
        if (label) {
          contactNames.set(jid, label);
          const chat = chatsMap.get(jid);
          if (chat && chat.name !== label) {
            chat.name = label;
            changed = true;
          }
        }
      }
      if (changed) {
        scheduleSaveCache();
        broadcastState();
      }
    });

    client.ev.on('chats.upsert', (chats) => {
      for (const c of chats) {
        if (!c.id || isJidBroadcast(c.id) || isJidStatusBroadcast(c.id)) continue;
        const jid = jidNormalizedUser(c.id);
        const existing = chatsMap.get(jid);
        const phone = jidToPhone(jid);
        const name = c.name || contactNames.get(jid) || existing?.name || formatPhoneDisplay(phone) || jid.split('@')[0];
        if (c.name) contactNames.set(jid, c.name);
        chatsMap.set(jid, {
          jid,
          name,
          phone,
          isGroup: Boolean(isJidGroup(jid)),
          unreadCount: typeof c.unreadCount === 'number' ? c.unreadCount : existing?.unreadCount ?? 0,
          lastMessage: existing?.lastMessage ?? '',
          lastTimestamp: Number(c.conversationTimestamp ?? 0) * 1000 || existing?.lastTimestamp || 0,
        });
      }
      scheduleSaveCache();
      broadcastState();
    });

    client.ev.on('messaging-history.set', ({ chats, contacts, messages }) => {
      for (const c of contacts) {
        if (!c.id) continue;
        const jid = jidNormalizedUser(c.id);
        const label = c.name || c.notify || c.verifiedName;
        if (label) contactNames.set(jid, label);
      }
      for (const c of chats) {
        if (!c.id || isJidBroadcast(c.id) || isJidStatusBroadcast(c.id)) continue;
        const jid = jidNormalizedUser(c.id);
        const phone = jidToPhone(jid);
        const existing = chatsMap.get(jid);
        chatsMap.set(jid, {
          jid,
          name: c.name || contactNames.get(jid) || existing?.name || formatPhoneDisplay(phone) || jid.split('@')[0],
          phone,
          isGroup: Boolean(isJidGroup(jid)),
          unreadCount: typeof c.unreadCount === 'number' ? c.unreadCount : existing?.unreadCount ?? 0,
          lastMessage: existing?.lastMessage ?? '',
          lastTimestamp: Number(c.conversationTimestamp ?? 0) * 1000 || existing?.lastTimestamp || 0,
        });
      }
      for (const msg of messages) {
        upsertMessage(msg, false);
      }
      scheduleSaveCache();
      broadcastState();
    });

    client.ev.on('messages.upsert', (ev) => {
      const notify = ev.type === 'notify';
      for (const msg of ev.messages) {
        upsertMessage(msg, notify);
      }
      broadcastState();
    });

    client.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        try {
          qrDataUrl = await QRCode.toDataURL(qr, {
            width: 280,
            margin: 2,
            color: { dark: '#0f172a', light: '#ffffff' },
          });
          phase = 'qr_ready';
          lastError = null;
          broadcastState();
        } catch {
          lastError = 'Failed to render WhatsApp QR code.';
          broadcastState();
        }
      }

      if (connection === 'open') {
        reconnectAttempts = 0;
        isConnecting = false;
        qrDataUrl = null;
        lastError = null;
        phase = 'connected';
        const userJid = client.user?.id ? jidNormalizedUser(client.user.id) : null;
        profileName = client.user?.name || 'Personal WhatsApp';
        phoneFormatted = userJid ? formatPhoneDisplay(jidToPhone(userJid)) : null;
        broadcastState();
      }

      if (connection === 'close') {
        isConnecting = false;
        qrDataUrl = null;
        const err = lastDisconnect?.error as { output?: { statusCode?: number }; message?: string } | undefined;
        const statusCode = err?.output?.statusCode;
        const loggedOut = statusCode === DisconnectReason.loggedOut;

        if (sock === client) {
          sock = null;
        }

        if (manualDisconnect) {
          phase = 'disconnected';
          broadcastState();
          return;
        }

        if (loggedOut) {
          phase = 'logged_out';
          profileName = null;
          phoneFormatted = null;
          lastError = 'WhatsApp device was logged out. Scan a fresh QR code to reconnect.';
          chatsMap.clear();
          messagesMap.clear();
          try {
            fs.rmSync(AUTH_DIR, { recursive: true, force: true });
          } catch {
            // Ignore cleanup failure
          }
          broadcastState();
          return;
        }

        if (reconnectAttempts < 4) {
          reconnectAttempts += 1;
          phase = 'connecting';
          lastError = null;
          broadcastState();
          if (reconnectTimer) clearTimeout(reconnectTimer);
          reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            void startPersonalWhatsApp();
          }, 2500 * reconnectAttempts);
        } else {
          phase = 'error';
          lastError = err?.message || 'WhatsApp connection closed. Click Reconnect to try again.';
          broadcastState();
        }
      }
    });
  } catch (err) {
    isConnecting = false;
    phase = 'error';
    lastError = err instanceof Error ? err.message : 'Unable to start WhatsApp session.';
    broadcastState();
  }

  return getWhatsAppSnapshot();
}

export async function disconnectPersonalWhatsApp(logout = false): Promise<PersonalWhatsAppSnapshot> {
  manualDisconnect = true;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  isConnecting = false;
  qrDataUrl = null;

  if (sock) {
    try {
      if (logout) {
        await sock.logout().catch(() => null);
      } else {
        sock.end(undefined);
      }
    } catch {
      // Ignore socket shutdown error
    }
    sock = null;
  }

  if (logout) {
    profileName = null;
    phoneFormatted = null;
    chatsMap.clear();
    messagesMap.clear();
    try {
      fs.rmSync(AUTH_DIR, { recursive: true, force: true });
    } catch {
      // Ignore cleanup failure
    }
    phase = 'logged_out';
  } else {
    phase = 'disconnected';
  }

  lastError = null;
  broadcastState();
  return getWhatsAppSnapshot();
}

export function getChatMessages(jid: string): PersonalWhatsAppMessage[] {
  const clean = jidNormalizedUser(jid);
  const chat = chatsMap.get(clean);
  if (chat && chat.unreadCount > 0) {
    chat.unreadCount = 0;
    scheduleSaveCache();
    broadcastState();
  }
  return (messagesMap.get(clean) ?? []).slice(-100);
}

function normalizeLookupName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolvePersonalTargetJid(
  target: string,
  savedContacts: Array<{ name: string; phone: string }> = []
): { jid: string | null; displayName: string | null } {
  const clean = target.trim();
  if (!clean) return { jid: null, displayName: null };

  if (clean.includes('@')) {
    const norm = jidNormalizedUser(clean);
    return {
      jid: norm,
      displayName: chatsMap.get(norm)?.name || contactNames.get(norm) || clean,
    };
  }

  const digits = clean.replace(/[^\d]/g, '');
  if (/^\d{7,15}$/.test(digits) && /^[\d+\s().-]+$/.test(clean)) {
    const normalizedDigits = digits.length === 10 && /^[6-9]/.test(digits) ? `91${digits}` : digits;
    const jid = `${normalizedDigits}@s.whatsapp.net`;
    return {
      jid,
      displayName: chatsMap.get(jid)?.name || contactNames.get(jid) || `+${normalizedDigits}`,
    };
  }

  const normQuery = normalizeLookupName(clean);
  if (!normQuery) return { jid: null, displayName: null };

  const wantsGroup = /\bgroup\b/i.test(clean);
  const queryTokens = normQuery.split(' ').filter((t) => t.length >= 2);

  type Candidate = {
    jid: string;
    name: string;
    isGroup: boolean;
    lastTimestamp: number;
    fromChat: boolean;
  };

  const candidatesMap = new Map<string, Candidate>();
  for (const chat of getSortedChats()) {
    candidatesMap.set(chat.jid, {
      jid: chat.jid,
      name: chat.name || contactNames.get(chat.jid) || '',
      isGroup: chat.isGroup,
      lastTimestamp: chat.lastTimestamp || 0,
      fromChat: true,
    });
  }
  for (const [jid, label] of contactNames.entries()) {
    if (!label) continue;
    const existing = candidatesMap.get(jid);
    if (!existing) {
      candidatesMap.set(jid, {
        jid,
        name: label,
        isGroup: Boolean(isJidGroup(jid)),
        lastTimestamp: 0,
        fromChat: false,
      });
    } else if (!existing.name || existing.name.startsWith('+') || /^\d+$/.test(existing.name)) {
      existing.name = label;
    }
  }
  for (const sc of savedContacts) {
    const scDigits = String(sc.phone ?? '').replace(/[^\d]/g, '');
    const scName = String(sc.name ?? '').trim();
    if (!scName || scDigits.length < 7 || scDigits.length > 15) continue;
    const normalizedDigits = scDigits.length === 10 && /^[6-9]/.test(scDigits) ? `91${scDigits}` : scDigits;
    const jid = `${normalizedDigits}@s.whatsapp.net`;
    if (!candidatesMap.has(jid)) {
      candidatesMap.set(jid, {
        jid,
        name: scName,
        isGroup: false,
        lastTimestamp: 0,
        fromChat: false,
      });
    }
  }

  const candidates = Array.from(candidatesMap.values()).filter((c) => c.name.trim().length > 0);

  let best: { candidate: Candidate; score: number } | null = null;
  for (const c of candidates) {
    if (!wantsGroup && c.isGroup && c.jid.endsWith('@g.us')) {
      // Allow groups only at lower priority unless explicitly requested
    }
    const normName = normalizeLookupName(c.name);
    if (!normName) continue;

    let score = 0;
    if (normName === normQuery) {
      score = 100;
    } else if (normName.startsWith(`${normQuery} `) || normName.startsWith(normQuery)) {
      score = 85;
    } else {
      const nameTokens = normName.split(' ').filter(Boolean);
      if (nameTokens.includes(normQuery)) {
        score = 80;
      } else if (normName.includes(normQuery)) {
        score = 65;
      } else if (normQuery.length >= 3 && normName.length >= 3 && normQuery.includes(normName)) {
        score = 58;
      } else if (queryTokens.length > 0) {
        const matchedTokens = queryTokens.filter((qt) =>
          nameTokens.some((nt) => nt === qt || (qt.length >= 3 && nt.startsWith(qt)))
        );
        if (matchedTokens.length > 0) {
          score = 40 + Math.round((matchedTokens.length / queryTokens.length) * 30);
        }
      }
    }

    if (score === 0) continue;
    if (!wantsGroup && c.isGroup) score -= 25;
    if (c.fromChat) score += 5;

    if (
      !best ||
      score > best.score ||
      (score === best.score && c.lastTimestamp > best.candidate.lastTimestamp)
    ) {
      best = { candidate: c, score };
    }
  }

  if (best && best.score >= 35) {
    return { jid: best.candidate.jid, displayName: best.candidate.name };
  }

  return { jid: null, displayName: null };
}

export async function sendPersonalWhatsAppMessage(
  target: string,
  text: string,
  savedContacts: Array<{ name: string; phone: string }> = []
): Promise<{
  ok: boolean;
  jid?: string;
  displayName?: string;
  message?: PersonalWhatsAppMessage;
  error?: string;
}> {
  if (!sock || phase !== 'connected') {
    return {
      ok: false,
      error: 'Personal WhatsApp is not linked yet. Open Personal WhatsApp in MYRA and scan the QR code first.',
    };
  }

  const cleanText = text.trim().slice(0, 4000);
  if (!cleanText) {
    return { ok: false, error: 'Message text cannot be empty.' };
  }

  const resolved = resolvePersonalTargetJid(target, savedContacts);
  if (!resolved.jid) {
    return {
      ok: false,
      error: `Could not find "${target}" in your Personal WhatsApp chats or contacts. Please save or speak their phone number with country code.`,
    };
  }

  try {
    const sent = await sock.sendMessage(resolved.jid, { text: cleanText });
    const msgObj: PersonalWhatsAppMessage = {
      id: sent?.key?.id || `out-${Date.now()}`,
      jid: resolved.jid,
      fromMe: true,
      senderName: 'You',
      text: cleanText,
      timestamp: Date.now(),
    };

    const existingList = messagesMap.get(resolved.jid) ?? [];
    existingList.push(msgObj);
    messagesMap.set(resolved.jid, existingList.slice(-100));

    const prevChat = chatsMap.get(resolved.jid);
    chatsMap.set(resolved.jid, {
      jid: resolved.jid,
      name: resolved.displayName || prevChat?.name || resolved.jid.split('@')[0],
      phone: jidToPhone(resolved.jid),
      isGroup: Boolean(isJidGroup(resolved.jid)),
      unreadCount: prevChat?.unreadCount ?? 0,
      lastMessage: cleanText,
      lastTimestamp: msgObj.timestamp,
    });

    scheduleSaveCache();
    broadcastChatMessages(resolved.jid);
    broadcastState();

    return {
      ok: true,
      jid: resolved.jid,
      displayName: resolved.displayName || resolved.jid,
      message: msgObj,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to send Personal WhatsApp message.',
    };
  }
}

export function readRecentWhatsAppSummary(): {
  connected: boolean;
  profileName: string | null;
  phoneFormatted: string | null;
  chats: Array<{
    name: string;
    phone: string | null;
    unreadCount: number;
    lastMessage: string;
    lastTimestamp: number;
  }>;
  knownContacts: Array<{
    name: string;
    phone: string | null;
  }>;
} {
  const sortedChats = getSortedChats();
  const seenPhones = new Set(sortedChats.map((c) => c.phone).filter(Boolean));
  const knownContacts: Array<{ name: string; phone: string | null }> = [];
  for (const [jid, label] of contactNames.entries()) {
    if (knownContacts.length >= 25) break;
    if (!label || isJidGroup(jid)) continue;
    const phone = jidToPhone(jid);
    if (phone && seenPhones.has(phone)) continue;
    knownContacts.push({ name: label, phone });
  }

  return {
    connected: phase === 'connected',
    profileName,
    phoneFormatted,
    chats: sortedChats
      .slice(0, 12)
      .map((c) => ({
        name: c.name,
        phone: c.phone,
        unreadCount: c.unreadCount,
        lastMessage: c.lastMessage,
        lastTimestamp: c.lastTimestamp,
      })),
    knownContacts,
  };
}

export function registerWhatsAppUiClient(ws: WebSocket): void {
  WA_CLIENTS.add(ws);
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(
      JSON.stringify({
        type: 'whatsappState',
        snapshot: getWhatsAppSnapshot(),
      })
    );
  }
  const cleanup = () => {
    WA_CLIENTS.delete(ws);
  };
  ws.on('close', cleanup);
  ws.on('error', cleanup);
}

// Auto-resume existing Personal WhatsApp Linked Device session on boot if already paired
export function resumeSavedWhatsAppIfPresent(): void {
  try {
    loadChatCache();
    if (fs.existsSync(path.join(AUTH_DIR, 'creds.json'))) {
      void startPersonalWhatsApp();
    }
  } catch {
    // Ignore auto-resume errors
  }
}
