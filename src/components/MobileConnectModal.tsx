import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { authorizedFetch as fetch } from '../services/DeviceAuthService';
import { safeParseJsonBody } from '../utils/safeFetchJson';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  Mic,
  Phone,
  RefreshCw,
  Share2,
  Smartphone,
  Volume2,
  X,
} from 'lucide-react';

interface MobileConnectModalProps {
  open: boolean;
  accentTextClass: string;
  onOpenPhoneDrawer: () => void;
  onClose: () => void;
}

type LinkSourceMode = 'dev' | 'shared' | 'custom';

interface MobileLinksResponse {
  ok: boolean;
  devUrl: string;
  devActive: boolean;
  devStatus: number | null;
  devAuthProtected: boolean;
  sharedUrl: string | null;
  sharedActive: boolean;
  sharedStatus: number | null;
  recommendedUrl: string;
  recommendedKind: 'dev' | 'shared';
  checkedAt?: string;
}

const CUSTOM_URL_STORAGE_KEY = 'myra.customMobileUrl';

function normalizeCustomUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export function MobileConnectModal({
  open,
  accentTextClass,
  onOpenPhoneDrawer,
  onClose,
}: MobileConnectModalProps) {
  const currentOrigin =
    typeof window !== 'undefined'
      ? window.location.origin.replace(/\/+$/, '')
      : '';

  const [linksInfo, setLinksInfo] = useState<MobileLinksResponse | null>(null);
  const [linkMode, setLinkMode] = useState<LinkSourceMode>('dev');
  const userPickedModeRef = useRef(false);
  const [checkingLinks, setCheckingLinks] = useState(false);
  const [customInput, setCustomInput] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      return window.localStorage.getItem(CUSTOM_URL_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [sharedToast, setSharedToast] = useState(false);

  const checkLiveLinks = useCallback(async (preserveSelection: boolean) => {
    setCheckingLinks(true);
    try {
      const res = await fetch('/api/mobile-links', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await safeParseJsonBody<MobileLinksResponse>(res);
      if (!data) return;
      setLinksInfo(data);
      if (!preserveSelection) {
        setLinkMode(data.recommendedKind);
      }
    } catch {
      // Fallback smoothly to currentOrigin
    } finally {
      setCheckingLinks(false);
    }
  }, []);

  useEffect(() => {
    if (!open) {
      userPickedModeRef.current = false;
      return;
    }
    void checkLiveLinks(userPickedModeRef.current);
  }, [open, checkLiveLinks]);

  const devUrl = linksInfo?.devUrl || currentOrigin;
  const sharedUrl =
    linksInfo?.sharedUrl ??
    (currentOrigin.includes('://ais-dev-')
      ? currentOrigin.replace('://ais-dev-', '://ais-pre-')
      : null);

  const normalizedCustomUrl = useMemo(
    () => normalizeCustomUrl(customInput),
    [customInput]
  );

  const targetUrl = useMemo(() => {
    if (linkMode === 'custom') {
      return normalizedCustomUrl || '';
    }
    if (linkMode === 'shared' && sharedUrl) {
      return sharedUrl;
    }
    return devUrl;
  }, [linkMode, normalizedCustomUrl, sharedUrl, devUrl]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      if (customInput.trim()) {
        window.localStorage.setItem(CUSTOM_URL_STORAGE_KEY, customInput);
      } else {
        window.localStorage.removeItem(CUSTOM_URL_STORAGE_KEY);
      }
    } catch {
      // Ignore storage failures
    }
  }, [customInput]);

  useEffect(() => {
    if (!open || !targetUrl) {
      setQrDataUrl(null);
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(targetUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#050711', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open, targetUrl]);

  if (!open) return null;

  const handleCopy = async () => {
    if (!targetUrl) return;
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleShareToPhone = async () => {
    if (!targetUrl) return;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'MYRA AI Voice Assistant',
          text: 'Open MYRA on mobile for live voice-to-voice conversation and lip-sync:',
          url: targetUrl,
        });
        return;
      } catch {
        // User cancelled or share failed; fall back to copy
      }
    }
    await handleCopy();
    setSharedToast(true);
    window.setTimeout(() => setSharedToast(false), 2000);
  };

  const statusLine = (() => {
    if (linkMode === 'custom') {
      return normalizedCustomUrl
        ? 'Active custom URL · Live QR generated'
        : 'Enter a valid https:// URL to generate a live QR code';
    }
    if (linkMode === 'shared') {
      if (checkingLinks && !linksInfo) {
        return 'Checking Shared App link availability...';
      }
      if (linksInfo?.sharedActive) {
        return 'Live & Published · Opens directly on mobile';
      }
      const code = linksInfo?.sharedStatus ?? 404;
      return `Not published yet (HTTP ${code}) · Click Share in AI Studio top bar, then Refresh`;
    }
    if (checkingLinks && !linksInfo) {
      return 'Verifying active server link...';
    }
    if (linksInfo?.devActive === false) {
      return 'Waiting for server probe · Try opening link or Refresh';
    }
    return linksInfo?.devAuthProtected
      ? 'Active now · Sign in with your Google account in phone browser'
      : 'Active now · Ready to scan on mobile';
  })();

  const isTargetDead =
    (linkMode === 'shared' && Boolean(linksInfo) && !linksInfo?.sharedActive) ||
    (linkMode === 'custom' && !normalizedCustomUrl);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Talk to MYRA from your mobile phone"
    >
      <div className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-white/15 bg-[#080b16] shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Smartphone className={`h-5 w-5 ${accentTextClass}`} />
            <div>
              <h2 className="text-base font-semibold text-white">
                Mobile Voice Connect
              </h2>
              <p className="text-xs text-slate-400">
                Scan on your phone for live voice-to-voice &amp; lip-sync
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close mobile connect modal"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
          <div className="flex items-center gap-2">
            <div
              role="tablist"
              aria-label="Mobile link type"
              className={`grid flex-1 gap-1 rounded-xl border border-white/10 bg-[#050711] p-1 ${
                sharedUrl ? 'grid-cols-3' : 'grid-cols-2'
              }`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={linkMode === 'dev'}
                onClick={() => {
                  userPickedModeRef.current = true;
                  setLinkMode('dev');
                }}
                className={`min-h-[40px] rounded-lg px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  linkMode === 'dev'
                    ? 'bg-cyan-500/20 text-cyan-200'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Active Link
              </button>
              {sharedUrl && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={linkMode === 'shared'}
                  onClick={() => {
                    userPickedModeRef.current = true;
                    setLinkMode('shared');
                  }}
                  className={`min-h-[40px] rounded-lg px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    linkMode === 'shared'
                      ? 'bg-cyan-500/20 text-cyan-200'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Shared Link
                </button>
              )}
              <button
                type="button"
                role="tab"
                aria-selected={linkMode === 'custom'}
                onClick={() => {
                  userPickedModeRef.current = true;
                  setLinkMode('custom');
                }}
                className={`min-h-[40px] rounded-lg px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  linkMode === 'custom'
                    ? 'bg-cyan-500/20 text-cyan-200'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Custom URL
              </button>
            </div>
            <button
              type="button"
              onClick={() => void checkLiveLinks(false)}
              disabled={checkingLinks}
              aria-label="Refresh link status"
              title="Re-check which QR link is active"
              className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#050711] text-slate-300 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${checkingLinks ? 'animate-spin' : ''}`}
              />
            </button>
          </div>

          <p
            className={`text-xs leading-relaxed ${
              isTargetDead ? 'text-amber-300' : 'text-emerald-300'
            }`}
          >
            {statusLine}
          </p>

          {linkMode === 'custom' && (
            <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-[#050711] px-3 py-2">
              <Link2 className="h-4 w-4 shrink-0 text-slate-400" />
              <input
                type="url"
                value={customInput}
                onChange={(e) => setCustomInput(e.target.value)}
                placeholder="https://your-live-link.example.com"
                className="min-h-[36px] w-full bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none"
              />
            </div>
          )}

          <div className="flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-[#0d1222] p-4">
            {qrDataUrl && targetUrl ? (
              <a
                href={targetUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Open active MYRA link"
                className={`overflow-hidden rounded-2xl bg-white p-2.5 shadow-lg transition-transform hover:scale-[1.01] ${
                  isTargetDead ? 'opacity-65' : ''
                }`}
              >
                <img
                  src={qrDataUrl}
                  alt="QR code to open MYRA on mobile phone"
                  referrerPolicy="no-referrer"
                  className="h-48 w-48 object-contain"
                />
              </a>
            ) : (
              <div className="flex h-48 w-48 items-center justify-center rounded-2xl bg-white/5 px-4 text-center text-xs text-slate-400">
                {linkMode === 'custom'
                  ? 'Paste a valid https:// URL above to generate QR'
                  : 'Generating QR...'}
              </div>
            )}

            {targetUrl && (
              <>
                <div className="w-full rounded-xl border border-white/10 bg-[#050711] px-3 py-2">
                  <p className="truncate font-mono text-[11px] text-slate-300">
                    {targetUrl}
                  </p>
                </div>

                <div className="grid w-full grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3 text-xs font-medium text-white transition-colors hover:bg-white/[0.12] whitespace-nowrap"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleShareToPhone()}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3 text-xs font-medium text-white transition-colors hover:bg-white/[0.12] whitespace-nowrap"
                  >
                    <Share2 className="h-3.5 w-3.5 text-cyan-300" />
                    <span>{sharedToast ? 'Copied' : 'Share'}</span>
                  </button>

                  <a
                    href={targetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-cyan-400/30 bg-cyan-500/15 px-3 text-xs font-medium text-cyan-100 transition-colors hover:bg-cyan-500/25 whitespace-nowrap"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Open</span>
                  </a>
                </div>
              </>
            )}
          </div>

          <div className="space-y-2.5 rounded-2xl border border-white/10 bg-[#0d1222] p-4 text-xs text-slate-300">
            <p className="font-semibold text-white">
              How to open &amp; talk with MYRA on your mobile
            </p>
            <div className="flex items-start gap-2.5">
              <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" />
              <p className="leading-relaxed">
                1. Scan the <span className="font-semibold text-white">Active Link</span>{' '}
                QR code (or tap Share/Copy to send it to your phone). If asked, sign in
                with your same Google account in mobile Chrome or Safari.
              </p>
            </div>
            <div className="flex items-start gap-2.5">
              <Mic className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" />
              <p className="leading-relaxed">
                2. Tap <span className="font-semibold text-white">Talk to MYRA</span>{' '}
                and allow Microphone permission.
              </p>
            </div>
            <div className="flex items-start gap-2.5">
              <Volume2 className="mt-0.5 h-4 w-4 shrink-0 text-purple-300" />
              <p className="leading-relaxed">
                3. Keep your phone off Silent Mode—MYRA syncs her lips live to
                every Bengali, Hindi, and English word. Want the Shared Link active too?
                Click <span className="font-semibold text-white">Share</span> in AI
                Studio, then tap Refresh above.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenPhoneDrawer();
            }}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-4 text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.09] hover:text-white"
          >
            <Phone className="h-4 w-4 text-emerald-400" />
            <span>Or Call MYRA via Normal Phone Call</span>
          </button>
        </div>
      </div>
    </div>
  );
}
