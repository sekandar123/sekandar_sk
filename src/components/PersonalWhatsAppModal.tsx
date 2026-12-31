import { useEffect, useRef, useState } from 'react';
import { authorizedFetch as fetch } from '../services/DeviceAuthService';
import {
  normalizeNetworkError,
  parseJsonResponse,
  safeParseJsonBody,
} from '../utils/safeFetchJson';
import {
  Bot,
  CheckCircle2,
  Globe,
  Loader2,
  LogOut,
  MessageCircle,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Send,
  Smartphone,
  X,
} from 'lucide-react';
import type {
  PersonalWhatsAppMessage,
  PersonalWhatsAppSnapshot,
} from '../types/assistant';

interface PersonalWhatsAppModalProps {
  open: boolean;
  snapshot: PersonalWhatsAppSnapshot;
  onRefreshStatus: () => Promise<void>;
  onOpenWebWhatsAppInChrome: () => void;
  onClose: () => void;
}

function formatMsgTime(ts: number): string {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function PersonalWhatsAppModal({
  open,
  snapshot,
  onRefreshStatus,
  onOpenWebWhatsAppInChrome,
  onClose,
}: PersonalWhatsAppModalProps) {
  const [selectedJid, setSelectedJid] = useState<string | null>(null);
  const [messages, setMessages] = useState<PersonalWhatsAppMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [chatSearch, setChatSearch] = useState('');
  const [newNumberOpen, setNewNumberOpen] = useState(false);
  const [newNumberInput, setNewNumberInput] = useState('');
  const [composeText, setComposeText] = useState('');
  const [busy, setBusy] = useState(false);
  const [autoReplyBusy, setAutoReplyBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const autoReplyEnabled = snapshot.autoReplyEnabled !== false;

  useEffect(() => {
    if (!open) return;
    if (!selectedJid && snapshot.chats.length > 0) {
      setSelectedJid(snapshot.chats[0].jid);
    }
  }, [open, selectedJid, snapshot.chats]);

  useEffect(() => {
    if (!open || !selectedJid) {
      setMessages([]);
      return;
    }
    let active = true;
    const loadThread = async () => {
      setLoadingMsgs(true);
      try {
        const res = await fetch(
          `/api/whatsapp/messages/${encodeURIComponent(selectedJid)}`
        );
        if (!res.ok) return;
        const data = await safeParseJsonBody<{
          ok?: boolean;
          messages?: PersonalWhatsAppMessage[];
        }>(res);
        if (active && data && Array.isArray(data.messages)) {
          setMessages(data.messages);
        }
      } catch {
        // Ignore transient thread read errors
      } finally {
        if (active) setLoadingMsgs(false);
      }
    };
    void loadThread();

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/whatsapp-events`);
    ws.onmessage = (ev) => {
      if (!active) return;
      try {
        const parsed = JSON.parse(String(ev.data)) as {
          type?: string;
          jid?: string;
          messages?: PersonalWhatsAppMessage[];
        };
        if (
          parsed.type === 'whatsappMessages' &&
          parsed.jid === selectedJid &&
          Array.isArray(parsed.messages)
        ) {
          setMessages(parsed.messages);
        }
      } catch {
        // Ignore malformed event
      }
    };

    return () => {
      active = false;
      ws.close();
    };
  }, [open, selectedJid]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  if (!open) return null;

  const handleConnect = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/whatsapp/connect', { method: 'POST' });
      if (!res.ok) {
        setErrorMsg('Failed to initialize Personal WhatsApp session.');
      }
      await onRefreshStatus();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to start WhatsApp linking.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async (logout: boolean) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await fetch('/api/whatsapp/disconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ logout }),
      });
      await onRefreshStatus();
      if (logout) {
        setSelectedJid(null);
        setMessages([]);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAutoReply = async () => {
    setAutoReplyBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/whatsapp/auto-reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !autoReplyEnabled }),
      });
      if (!res.ok) {
        setErrorMsg('Could not update WhatsApp Auto-Reply setting.');
      }
      await onRefreshStatus();
    } catch {
      setErrorMsg('Could not update WhatsApp Auto-Reply setting.');
    } finally {
      setAutoReplyBusy(false);
    }
  };

  const handleStartNewChat = () => {
    const digits = newNumberInput.replace(/[^\d]/g, '');
    if (digits.length < 7) {
      setErrorMsg('Enter a valid phone number with country code (e.g. 919876543210).');
      return;
    }
    const normalized =
      digits.length === 10 && /^[6-9]/.test(digits) ? `91${digits}` : digits;
    const jid = `${normalized}@s.whatsapp.net`;
    setSelectedJid(jid);
    setNewNumberInput('');
    setNewNumberOpen(false);
    setErrorMsg(null);
  };

  const handleSend = async () => {
    if (!selectedJid || !composeText.trim()) return;
    const textToSend = composeText.trim();
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: selectedJid, text: textToSend }),
      });
      const data = await parseJsonResponse<{
        ok?: boolean;
        message?: PersonalWhatsAppMessage;
        error?: string;
      }>(res, 'WhatsApp');
      if (!data.ok) {
        setErrorMsg(data.error || 'Could not send WhatsApp message.');
        return;
      }
      setComposeText('');
      if (data.message) {
        setMessages((prev) =>
          prev.some((m) => m.id === data.message!.id)
            ? prev
            : [...prev, data.message!]
        );
      }
    } catch (err) {
      setErrorMsg(normalizeNetworkError(err, 'WhatsApp'));
    } finally {
      setBusy(false);
    }
  };

  const filteredChats = snapshot.chats.filter((c) => {
    const q = chatSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      (c.phone ?? '').includes(q) ||
      c.lastMessage.toLowerCase().includes(q)
    );
  });

  const activeChat =
    snapshot.chats.find((c) => c.jid === selectedJid) ??
    (selectedJid
      ? {
          jid: selectedJid,
          name: `+${selectedJid.split('@')[0]}`,
          phone: selectedJid.split('@')[0],
          isGroup: false,
          unreadCount: 0,
          lastMessage: '',
          lastTimestamp: 0,
        }
      : null);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="MYRA Personal WhatsApp"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-5"
    >
      <div className="flex h-[88dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-emerald-400/25 bg-[#080b16] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-[#050711] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <MessageCircle className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-sm font-semibold text-white sm:text-base">
                Personal WhatsApp inside MYRA
              </h2>
              <p className="text-[11px] text-slate-400">
                {snapshot.phase === 'connected'
                  ? `Linked as ${snapshot.profileName || 'You'}${snapshot.phoneFormatted ? ` (${snapshot.phoneFormatted})` : ''}`
                  : snapshot.phase === 'qr_ready'
                    ? 'Scan QR code with your phone WhatsApp'
                    : snapshot.phase === 'connecting'
                      ? 'Connecting to WhatsApp...'
                      : 'Not linked yet'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={autoReplyBusy}
              onClick={() => void handleToggleAutoReply()}
              title="Automatically reply to incoming WhatsApp messages and notify Boss"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                autoReplyEnabled
                  ? 'border-emerald-400/45 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30'
                  : 'border-white/15 bg-white/[0.05] text-slate-300 hover:bg-white/[0.1]'
              }`}
            >
              <Bot className="h-3.5 w-3.5" />
              <span>{autoReplyEnabled ? 'MYRA Auto-Reply: ON' : 'MYRA Auto-Reply: OFF'}</span>
            </button>
            <button
              type="button"
              onClick={onOpenWebWhatsAppInChrome}
              className="hidden items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-white/[0.1] sm:inline-flex"
            >
              <Globe className="h-3.5 w-3.5 text-cyan-300" />
              <span>Open in MYRA Chrome</span>
            </button>
            {snapshot.phase === 'connected' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDisconnect(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-medium text-rose-100 hover:bg-rose-500/25 disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Unlink Device</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Personal WhatsApp"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {(errorMsg || snapshot.lastError) && (
          <div className="flex items-center justify-between gap-2 border-b border-rose-500/30 bg-rose-950/40 px-4 py-2 text-xs text-rose-100">
            <span>{errorMsg || snapshot.lastError}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="rounded px-2 py-0.5 hover:bg-white/10"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Onboarding / QR Screen OR Live Inbox */}
        {snapshot.phase !== 'connected' ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-5 overflow-y-auto p-6 text-center">
            {snapshot.phase === 'qr_ready' && snapshot.qrDataUrl ? (
              <div className="flex flex-col items-center gap-4 rounded-2xl border border-emerald-400/30 bg-[#0d1222] p-6 shadow-xl">
                <div className="rounded-xl bg-white p-3">
                  <img
                    src={snapshot.qrDataUrl}
                    alt="WhatsApp Linked Devices QR Code"
                    className="h-56 w-56"
                  />
                </div>
                <div className="max-w-sm space-y-1.5 text-xs text-slate-300">
                  <p className="font-semibold text-emerald-300">
                    Scan with your phone WhatsApp
                  </p>
                  <p>
                    1. Open WhatsApp on your phone → Menu / Settings
                  </p>
                  <p>
                    2. Tap <span className="font-medium text-white">Linked Devices</span> →{' '}
                    <span className="font-medium text-white">Link a Device</span>
                  </p>
                  <p>3. Point your camera at this QR code</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleConnect()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-2 text-xs text-slate-200 hover:bg-white/[0.12]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Refresh QR</span>
                </button>
              </div>
            ) : snapshot.phase === 'connecting' ? (
              <div className="flex flex-col items-center gap-3">
                <Loader2 className="h-8 w-8 animate-spin text-emerald-400" />
                <p className="text-sm font-medium text-white">
                  Connecting to WhatsApp Linked Devices...
                </p>
                <p className="text-xs text-slate-400">
                  Generating your personal QR code...
                </p>
              </div>
            ) : (
              <div className="max-w-md space-y-4 rounded-2xl border border-white/12 bg-[#0d1222] p-6">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-400/35 bg-emerald-500/15 text-emerald-300">
                  <QrCode className="h-6 w-6" />
                </div>
                <h3 className="text-base font-semibold text-white">
                  Connect Your Personal WhatsApp
                </h3>
                <p className="text-xs leading-relaxed text-slate-300">
                  Link your real WhatsApp account directly inside MYRA via encrypted Linked Devices QR pairing. Once linked, MYRA can read incoming chats and send WhatsApp messages directly for you.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleConnect()}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-emerald-400/45 bg-emerald-500/20 px-5 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/30 disabled:opacity-50"
                  >
                    <Smartphone className="h-4 w-4" />
                    <span>Generate QR Code</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenWebWhatsAppInChrome}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-cyan-400/30 bg-cyan-500/15 px-4 text-xs font-medium text-cyan-100 hover:bg-cyan-500/25"
                  >
                    <Globe className="h-4 w-4" />
                    <span>Open WhatsApp Web</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
            {/* Left Chat List */}
            <aside className="flex h-56 w-full shrink-0 flex-col border-b border-white/10 bg-[#070a14] sm:h-auto sm:w-80 sm:border-r sm:border-b-0">
              <div className="space-y-2 border-b border-white/10 p-3">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={chatSearch}
                      onChange={(e) => setChatSearch(e.target.value)}
                      placeholder="Search chats..."
                      className="h-8 w-full rounded-lg border border-white/12 bg-[#0d1222] pr-2.5 pl-8 text-xs text-white focus:border-emerald-400 focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setNewNumberOpen((v) => !v)}
                    aria-label="Message new number"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-400/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>

                {newNumberOpen && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="tel"
                      value={newNumberInput}
                      onChange={(e) => setNewNumberInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleStartNewChat();
                      }}
                      placeholder="919876543210"
                      className="h-8 min-w-0 flex-1 rounded-lg border border-emerald-400/35 bg-[#0d1222] px-2.5 text-xs text-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleStartNewChat}
                      className="h-8 shrink-0 rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-2.5 text-xs font-medium text-emerald-100"
                    >
                      Open
                    </button>
                  </div>
                )}
              </div>

              <div className="flex-1 overflow-y-auto">
                {filteredChats.length === 0 ? (
                  <p className="p-4 text-center text-xs text-slate-500">
                    Chats will appear here as messages arrive, or tap + to start a new chat by number.
                  </p>
                ) : (
                  filteredChats.map((chat) => {
                    const isSelected = chat.jid === selectedJid;
                    return (
                      <button
                        key={chat.jid}
                        type="button"
                        onClick={() => setSelectedJid(chat.jid)}
                        className={`flex w-full items-start gap-2.5 border-b border-white/5 px-3 py-2.5 text-left transition-colors ${
                          isSelected
                            ? 'bg-emerald-500/15'
                            : 'hover:bg-white/[0.04]'
                        }`}
                      >
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-emerald-400/30 bg-emerald-500/15 text-xs font-semibold text-emerald-200 uppercase">
                          {chat.name.slice(0, 2)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate text-xs font-medium text-white">
                              {chat.name}
                            </span>
                            <span className="shrink-0 text-[10px] text-slate-500">
                              {formatMsgTime(chat.lastTimestamp)}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center justify-between gap-2">
                            <span className="truncate text-[11px] text-slate-400">
                              {chat.lastMessage || 'Tap to view chat'}
                            </span>
                            {chat.unreadCount > 0 && (
                              <span className="flex h-4 min-w-[16px] shrink-0 items-center justify-center rounded-full bg-emerald-400 px-1 text-[10px] font-bold text-slate-950">
                                {chat.unreadCount}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            {/* Right Thread & Composer */}
            <section className="flex min-h-0 flex-1 flex-col bg-[#050711]">
              {activeChat ? (
                <>
                  <div className="flex items-center justify-between border-b border-white/10 bg-[#0d1222] px-4 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">
                        {activeChat.name}
                      </p>
                      <p className="text-[11px] text-emerald-300">
                        <CheckCircle2 className="mr-1 inline h-3 w-3" />
                        {activeChat.phone ? `+${activeChat.phone}` : activeChat.isGroup ? 'Group Chat' : 'WhatsApp Contact'}
                      </p>
                    </div>
                  </div>

                  <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
                    {loadingMsgs && messages.length === 0 ? (
                      <div className="flex h-full items-center justify-center">
                        <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
                      </div>
                    ) : messages.length === 0 ? (
                      <p className="py-10 text-center text-xs text-slate-500">
                        No messages cached in this thread yet. Send a message below to start chatting.
                      </p>
                    ) : (
                      messages.map((m) => (
                        <div
                          key={m.id}
                          className={`flex ${m.fromMe ? 'justify-end' : 'justify-start'}`}
                        >
                          <div
                            className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed shadow ${
                              m.fromMe
                                ? 'rounded-br-sm border border-emerald-400/30 bg-emerald-500/20 text-emerald-50'
                                : 'rounded-bl-sm border border-white/10 bg-[#101628] text-slate-100'
                            }`}
                          >
                            {!m.fromMe && activeChat.isGroup && (
                              <p className="mb-0.5 text-[10px] font-semibold text-emerald-300">
                                {m.senderName}
                              </p>
                            )}
                            <p className="whitespace-pre-wrap break-words">{m.text}</p>
                            <p className="mt-1 text-right text-[10px] text-slate-400">
                              {formatMsgTime(m.timestamp)}
                            </p>
                          </div>
                        </div>
                      ))
                    )}
                    <div ref={threadEndRef} />
                  </div>

                  <div className="flex items-end gap-2 border-t border-white/10 bg-[#080b16] p-3">
                    <textarea
                      rows={1}
                      value={composeText}
                      onChange={(e) => setComposeText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleSend();
                        }
                      }}
                      placeholder="Type a WhatsApp message (Enter to send)..."
                      className="max-h-28 min-h-[40px] flex-1 resize-none rounded-xl border border-white/15 bg-[#050711] px-3 py-2.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={busy || !composeText.trim()}
                      onClick={() => void handleSend()}
                      aria-label="Send WhatsApp message"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-400/40 bg-emerald-500/25 text-emerald-100 hover:bg-emerald-500/35 disabled:opacity-40"
                    >
                      {busy ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-slate-500">
                  Select a chat on the left or click + to message any WhatsApp number.
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
