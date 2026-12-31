import { useCallback, useEffect, useRef, useState } from 'react';
import { authorizedFetch as fetch } from '../services/DeviceAuthService';
import {
  normalizeNetworkError,
  parseJsonResponse,
  safeParseJsonBody,
} from '../utils/safeFetchJson';
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Globe,
  Home,
  Keyboard,
  Loader2,
  Plus,
  Power,
  RotateCw,
  Send,
  X,
} from 'lucide-react';
import type { BrowserSnapshot } from '../types/assistant';

interface MyraBrowserModalProps {
  open: boolean;
  initialUrl?: string | null;
  laptopConnected: boolean;
  onOpenOnLaptopChrome: (url: string) => void;
  onClose: () => void;
}

const BOOKMARKS: Array<{ label: string; url: string }> = [
  { label: 'Google', url: 'https://www.google.com' },
  { label: 'YouTube', url: 'https://www.youtube.com' },
  { label: 'WhatsApp Web', url: 'https://web.whatsapp.com' },
  { label: 'Gmail', url: 'https://mail.google.com' },
  { label: 'Wikipedia', url: 'https://www.wikipedia.org' },
  { label: 'GitHub', url: 'https://github.com' },
];

const SPECIAL_KEYS = new Set([
  'Enter',
  'Backspace',
  'Tab',
  'Escape',
  'Delete',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'PageUp',
  'PageDown',
]);

export function MyraBrowserModal({
  open,
  initialUrl,
  laptopConnected,
  onOpenOnLaptopChrome,
  onClose,
}: MyraBrowserModalProps) {
  const [browser, setBrowser] = useState<BrowserSnapshot>({
    running: false,
    loading: false,
    activeTabId: null,
    activeUrl: 'https://www.google.com',
    activeTitle: 'MYRA Chrome',
    canGoBack: false,
    canGoForward: false,
    tabs: [],
    lastError: null,
  });
  const [frameSrc, setFrameSrc] = useState<string | null>(null);
  const [addressInput, setAddressInput] = useState('https://www.google.com');
  const [quickTypeInput, setQuickTypeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const viewportImgRef = useRef<HTMLImageElement | null>(null);
  const addressFocusedRef = useRef(false);

  const touchScrollRef = useRef<{ x: number; y: number; moved: boolean } | null>(
    null
  );

  const applySnapshot = useCallback((snap: BrowserSnapshot) => {
    setBrowser(snap);
    if (!addressFocusedRef.current && snap.activeUrl) {
      setAddressInput(snap.activeUrl);
    }
    if (snap.lastError) {
      setLocalError(snap.lastError);
    } else if (snap.running) {
      setLocalError(null);
    }
  }, []);

  const ensureStarted = useCallback(
    async (targetUrl?: string) => {
      setBusy(true);
      setLocalError(null);
      try {
        const res = await fetch('/api/browser/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(targetUrl ? { url: targetUrl } : {}),
        });
        const data = await parseJsonResponse<
          BrowserSnapshot & { ok?: boolean; error?: string }
        >(res, 'MYRA Chrome');
        applySnapshot(data);
        if (data.ok === false) {
          setLocalError(data.error || 'Could not start MYRA Chrome.');
        }
      } catch (err) {
        setLocalError(normalizeNetworkError(err, 'MYRA Chrome'));
      } finally {
        setBusy(false);
      }
    },
    [applySnapshot]
  );

  useEffect(() => {
    if (!open) return;
    let active = true;
    let reconnectTimer: number | null = null;

    const connectWs = () => {
      if (!active) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/chrome-browser`);
      wsRef.current = ws;

      ws.onmessage = (ev) => {
        if (!active) return;
        try {
          const parsed = JSON.parse(String(ev.data)) as {
            type?: string;
            snapshot?: BrowserSnapshot;
            dataUrl?: string;
          };
          if (parsed.type === 'browserState' && parsed.snapshot) {
            applySnapshot(parsed.snapshot);
          } else if (parsed.type === 'browserFrame' && parsed.dataUrl) {
            setFrameSrc(parsed.dataUrl);
          }
        } catch {
          // Ignore malformed frame packets
        }
      };

      ws.onclose = () => {
        if (!active) return;
        reconnectTimer = window.setTimeout(connectWs, 2000);
      };
    };

    connectWs();

    void (async () => {
      try {
        const stRes = await fetch('/api/browser/status');
        if (stRes.ok) {
          const st = await safeParseJsonBody<BrowserSnapshot & { ok?: boolean }>(stRes);
          if (st) {
            applySnapshot(st);
            if (!st.running || (initialUrl && initialUrl !== st.activeUrl)) {
              await ensureStarted(initialUrl || undefined);
            }
          }
        }
      } catch {
        // Ignore transient status fetch failure
      }
    })();

    return () => {
      active = false;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [open, applySnapshot, ensureStarted, initialUrl]);

  if (!open) return null;

  const navigateTo = async (rawInput: string) => {
    const clean = rawInput.trim();
    if (!clean) return;
    setBusy(true);
    setLocalError(null);
    try {
      const res = await fetch('/api/browser/navigate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: clean }),
      });
      const data = await parseJsonResponse<
        BrowserSnapshot & { ok?: boolean; error?: string }
      >(res, 'MYRA Chrome');
      applySnapshot(data);
      if (data.ok === false) {
        setLocalError(data.error || 'Could not load website.');
      }
    } catch (err) {
      setLocalError(normalizeNetworkError(err, 'MYRA Chrome'));
    } finally {
      setBusy(false);
    }
  };

  const runNavCmd = async (command: 'back' | 'forward' | 'reload' | 'home') => {
    setBusy(true);
    setLocalError(null);
    try {
      const res = await fetch('/api/browser/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command }),
      });
      const data = await parseJsonResponse<
        BrowserSnapshot & { ok?: boolean; error?: string }
      >(res, 'MYRA Chrome');
      applySnapshot(data);
      if (data.ok === false) {
        setLocalError(data.error || 'Action failed.');
      }
    } catch (err) {
      setLocalError(normalizeNetworkError(err, 'MYRA Chrome'));
    } finally {
      setBusy(false);
    }
  };

  const runTabOp = async (
    op: 'new' | 'switch' | 'close',
    tabId?: string,
    url?: string
  ) => {
    setBusy(true);
    setLocalError(null);
    try {
      const res = await fetch('/api/browser/tab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ op, ...(tabId ? { tabId } : {}), ...(url ? { url } : {}) }),
      });
      const data = await parseJsonResponse<
        BrowserSnapshot & { ok?: boolean; error?: string }
      >(res, 'MYRA Chrome');
      applySnapshot(data);
      if (data.ok === false) {
        setLocalError(data.error || 'Tab action failed.');
      }
    } catch (err) {
      setLocalError(normalizeNetworkError(err, 'MYRA Chrome'));
    } finally {
      setBusy(false);
    }
  };

  const stopBrowser = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/browser/stop', { method: 'POST' });
      const data = await safeParseJsonBody<BrowserSnapshot>(res);
      if (res.ok && data) {
        applySnapshot(data);
        setFrameSrc(null);
      }
    } finally {
      setBusy(false);
    }
  };

  const sendWsInput = (payload: Record<string, unknown>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'input', ...payload }));
    }
  };

  const mapPointerCoords = (clientX: number, clientY: number) => {
    const img = viewportImgRef.current;
    if (!img) return null;
    const rect = img.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.round(((clientX - rect.left) / rect.width) * 1280);
    const y = Math.round(((clientY - rect.top) / rect.height) * 720);
    return {
      x: Math.max(0, Math.min(1280, x)),
      y: Math.max(0, Math.min(720, y)),
    };
  };

  const handleViewportKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (SPECIAL_KEYS.has(e.key)) {
      e.preventDefault();
      sendWsInput({ action: 'press', key: e.key });
      return;
    }
    if (e.key.length === 1) {
      e.preventDefault();
      sendWsInput({ action: 'type', text: e.key });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="MYRA Dedicated Chrome Browser"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-5"
    >
      <div className="flex h-[92dvh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-cyan-400/25 bg-[#080b16] shadow-2xl">
        {/* Top Window Chrome + Tab Strip */}
        <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#050711] px-3 py-2">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
            <div className="flex shrink-0 items-center gap-1.5 pr-2">
              <Globe className="h-4 w-4 text-cyan-400" />
              <span className="text-xs font-semibold tracking-wide text-white">
                MYRA Chrome
              </span>
            </div>

            {browser.tabs.map((tab) => (
              <div
                key={tab.id}
                className={`group flex max-w-[190px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                  tab.active
                    ? 'border-cyan-400/40 bg-cyan-500/15 text-white'
                    : 'border-white/10 bg-white/[0.03] text-slate-400 hover:bg-white/[0.07] hover:text-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => void runTabOp('switch', tab.id)}
                  className="min-w-0 flex-1 truncate text-left"
                  title={tab.url}
                >
                  {tab.title || 'New Tab'}
                </button>
                <button
                  type="button"
                  aria-label={`Close ${tab.title || 'tab'}`}
                  onClick={() => void runTabOp('close', tab.id)}
                  className="rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}

            <button
              type="button"
              disabled={busy}
              onClick={() => void runTabOp('new')}
              aria-label="Open new browser tab"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.1] hover:text-white disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {laptopConnected && browser.activeUrl && (
              <button
                type="button"
                onClick={() => onOpenOnLaptopChrome(browser.activeUrl)}
                className="hidden items-center gap-1 rounded-lg border border-cyan-400/30 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-medium text-cyan-100 hover:bg-cyan-500/25 sm:inline-flex"
              >
                <ExternalLink className="h-3 w-3" />
                <span>Open on Laptop Chrome</span>
              </button>
            )}
            {browser.running && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void stopBrowser()}
                title="Stop browser engine"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-400/25 bg-rose-500/10 px-2 text-[11px] text-rose-200 hover:bg-rose-500/20"
              >
                <Power className="h-3 w-3" />
                <span className="hidden sm:inline">Stop</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close MYRA Chrome"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Navigation & Omnibox Bar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-[#0d1222] px-3 py-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void runNavCmd('back')}
              aria-label="Back"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/[0.1] disabled:opacity-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runNavCmd('forward')}
              aria-label="Forward"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/[0.1] disabled:opacity-50"
            >
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runNavCmd('reload')}
              aria-label="Reload"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/[0.1] disabled:opacity-50"
            >
              <RotateCw className={`h-3.5 w-3.5 ${busy || browser.loading ? 'animate-spin text-cyan-300' : ''}`} />
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runNavCmd('home')}
              aria-label="Home"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/[0.1] disabled:opacity-50"
            >
              <Home className="h-3.5 w-3.5" />
            </button>
          </div>

          <form
            className="flex min-w-[200px] flex-1 items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void navigateTo(addressInput);
            }}
          >
            <input
              type="text"
              value={addressInput}
              onFocus={() => {
                addressFocusedRef.current = true;
              }}
              onBlur={() => {
                addressFocusedRef.current = false;
              }}
              onChange={(e) => setAddressInput(e.target.value)}
              placeholder="Search Google or enter URL (e.g. youtube.com, web.whatsapp.com)"
              className="h-8 w-full min-w-0 rounded-lg border border-white/15 bg-[#050711] px-3 text-xs text-white focus:border-cyan-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || !addressInput.trim()}
              className="h-8 shrink-0 rounded-lg border border-cyan-400/35 bg-cyan-500/20 px-3 text-xs font-medium text-cyan-100 hover:bg-cyan-500/30 disabled:opacity-50"
            >
              Go
            </button>
          </form>

          {/* Bookmarks Strip */}
          <div className="flex flex-wrap items-center gap-1">
            {BOOKMARKS.map((bm) => (
              <button
                key={bm.url}
                type="button"
                disabled={busy}
                onClick={() => {
                  setAddressInput(bm.url);
                  void navigateTo(bm.url);
                }}
                className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-slate-300 hover:border-cyan-400/35 hover:bg-cyan-500/15 hover:text-white"
              >
                {bm.label}
              </button>
            ))}
          </div>
        </div>

        {localError && (
          <div className="flex items-center justify-between gap-2 border-b border-rose-500/30 bg-rose-950/40 px-4 py-1.5 text-xs text-rose-100">
            <span className="truncate">{localError}</span>
            <button
              type="button"
              onClick={() => setLocalError(null)}
              className="rounded px-1.5 py-0.5 text-rose-200 hover:bg-white/10"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Interactive Browser Viewport */}
        <div
          tabIndex={0}
          onKeyDown={handleViewportKeyDown}
          className="relative flex flex-1 items-center justify-center overflow-hidden bg-[#04060d] p-2 focus:outline-none"
        >
          {frameSrc ? (
            <img
              ref={viewportImgRef}
              src={frameSrc}
              alt={browser.activeTitle || 'MYRA Chrome viewport'}
              draggable={false}
              onClick={(e) => {
                const coords = mapPointerCoords(e.clientX, e.clientY);
                if (coords) sendWsInput({ action: 'click', ...coords });
              }}
              onDoubleClick={(e) => {
                const coords = mapPointerCoords(e.clientX, e.clientY);
                if (coords) sendWsInput({ action: 'dblclick', ...coords });
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                const coords = mapPointerCoords(e.clientX, e.clientY);
                if (coords) sendWsInput({ action: 'rightclick', ...coords });
              }}
              onWheel={(e) => {
                sendWsInput({
                  action: 'wheel',
                  deltaX: Math.round(e.deltaX),
                  deltaY: Math.round(e.deltaY),
                });
              }}
              onTouchStart={(e) => {
                const t = e.touches[0];
                if (!t) return;
                touchScrollRef.current = { x: t.clientX, y: t.clientY, moved: false };
              }}
              onTouchMove={(e) => {
                const prev = touchScrollRef.current;
                const t = e.touches[0];
                if (!prev || !t) return;
                const dx = prev.x - t.clientX;
                const dy = prev.y - t.clientY;
                if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
                  prev.moved = true;
                  prev.x = t.clientX;
                  prev.y = t.clientY;
                  sendWsInput({
                    action: 'wheel',
                    deltaX: Math.round(dx * 2.1),
                    deltaY: Math.round(dy * 2.1),
                  });
                }
              }}
              onTouchEnd={() => {
                touchScrollRef.current = null;
              }}
              className="max-h-full max-w-full cursor-pointer touch-none rounded-lg border border-white/10 object-contain shadow-2xl select-none"
            />
          ) : (
            <div className="flex flex-col items-center gap-3 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-cyan-400" />
              <p className="text-xs text-slate-300">
                Starting MYRA&apos;s persistent Chrome profile...
              </p>
              <button
                type="button"
                onClick={() => void ensureStarted(addressInput)}
                className="rounded-lg border border-cyan-400/35 bg-cyan-500/20 px-3 py-1.5 text-xs font-medium text-cyan-100 hover:bg-cyan-500/30"
              >
                Launch Browser
              </button>
            </div>
          )}
        </div>

        {/* Bottom Text Input Helper (great for search boxes, WhatsApp Web, mobile/IME) */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!quickTypeInput) return;
            sendWsInput({ action: 'type', text: quickTypeInput });
            setQuickTypeInput('');
          }}
          className="flex items-center gap-2 border-t border-white/10 bg-[#050711] px-3 py-2"
        >
          <Keyboard className="h-4 w-4 shrink-0 text-slate-400" />
          <input
            type="text"
            value={quickTypeInput}
            onChange={(e) => setQuickTypeInput(e.target.value)}
            placeholder="Click inside any web input above, then type directly or send text here..."
            className="h-8 min-w-0 flex-1 rounded-lg border border-white/15 bg-[#0B0E15] px-3 text-xs text-white focus:border-cyan-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!quickTypeInput}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-cyan-400/35 bg-cyan-500/20 px-3 text-xs font-medium text-cyan-100 hover:bg-cyan-500/30 disabled:opacity-40"
          >
            <Send className="h-3 w-3" />
            <span>Type</span>
          </button>
          <button
            type="button"
            onClick={() => sendWsInput({ action: 'press', key: 'Enter' })}
            className="h-8 rounded-lg border border-white/15 bg-white/[0.06] px-3 text-xs text-slate-200 hover:bg-white/[0.12]"
          >
            Enter
          </button>
        </form>
      </div>
    </div>
  );
}
