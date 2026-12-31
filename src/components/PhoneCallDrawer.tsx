import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Info,
  Loader2,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneOff,
  PhoneOutgoing,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Volume2,
  X,
} from 'lucide-react';
import type { PhoneCallPhase, PhoneCallSnapshot } from '../types/assistant';

interface PhoneCallDrawerProps {
  snapshot: PhoneCallSnapshot;
  busy: boolean;
  actionError: string | null;
  accentTextClass: string;
  onRefresh: () => Promise<void>;
  onCallMeConfirmed: () => Promise<boolean>;
  onHangup: () => Promise<void>;
  onClearActionError: () => void;
  onClose: () => void;
}

function getPhaseDisplay(phase: PhoneCallPhase, configured: boolean): {
  label: string;
  dotClass: string;
  badgeClass: string;
} {
  switch (phase) {
    case 'connecting':
      return {
        label: 'Connecting',
        dotClass: 'bg-amber-400 animate-pulse',
        badgeClass: 'border-amber-400/40 bg-amber-500/15 text-amber-200',
      };
    case 'ringing':
      return {
        label: 'Ringing',
        dotClass: 'bg-amber-400 animate-ping',
        badgeClass: 'border-amber-400/45 bg-amber-500/20 text-amber-100',
      };
    case 'connected':
      return {
        label: 'Connected',
        dotClass: 'bg-emerald-400 animate-pulse',
        badgeClass: 'border-emerald-400/45 bg-emerald-500/20 text-emerald-100',
      };
    case 'ended':
      return {
        label: 'Ended',
        dotClass: 'bg-slate-400',
        badgeClass: 'border-white/15 bg-white/[0.06] text-slate-300',
      };
    case 'idle':
    default:
      return configured
        ? {
            label: 'Ready',
            dotClass: 'bg-cyan-400',
            badgeClass: 'border-cyan-400/35 bg-cyan-500/15 text-cyan-200',
          }
        : {
            label: 'Setup Required',
            dotClass: 'bg-slate-500',
            badgeClass: 'border-white/15 bg-white/[0.05] text-slate-300',
          };
  }
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function PhoneCallDrawer({
  snapshot,
  busy,
  actionError,
  accentTextClass,
  onRefresh,
  onCallMeConfirmed,
  onHangup,
  onClearActionError,
  onClose,
}: PhoneCallDrawerProps) {
  const [confirmCallOpen, setConfirmCallOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'wss' | 'status' | null>(null);
  const [setupExpanded, setSetupExpanded] = useState(!snapshot.configured);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const isCallActive =
    snapshot.phase === 'connecting' ||
    snapshot.phase === 'ringing' ||
    snapshot.phase === 'connected';

  useEffect(() => {
    if (snapshot.phase !== 'connected' || !snapshot.connectedAt) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [snapshot.phase, snapshot.connectedAt]);

  const elapsedSeconds =
    snapshot.phase === 'connected' && snapshot.connectedAt
      ? Math.max(0, Math.floor((nowMs - snapshot.connectedAt) / 1000))
      : snapshot.phase === 'ended' &&
          snapshot.connectedAt &&
          snapshot.endedAt
        ? Math.max(
            0,
            Math.floor((snapshot.endedAt - snapshot.connectedAt) / 1000)
          )
        : 0;

  const phaseMeta = getPhaseDisplay(snapshot.phase, snapshot.configured);
  const wssDisplayUrl = snapshot.endpoints?.mediaStreamWssUrl
    ? `${snapshot.endpoints.mediaStreamWssUrl}?token=YOUR_EXOTEL_WEBHOOK_SECRET`
    : 'wss://your-app-domain/ws/exotel-media?token=YOUR_EXOTEL_WEBHOOK_SECRET';
  const statusDisplayUrl = snapshot.endpoints?.statusWebhookUrl
    ? `${snapshot.endpoints.statusWebhookUrl}?token=YOUR_EXOTEL_WEBHOOK_SECRET`
    : 'https://your-app-domain/api/exotel/status?token=YOUR_EXOTEL_WEBHOOK_SECRET';

  const copyText = async (kind: 'wss' | 'status', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(kind);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignore clipboard write restrictions
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/45"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="MYRA Two-Way Phone Calling"
        className="flex h-full w-full max-w-md flex-col border-l border-white/12 bg-[#080b16]/96 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Phone className={`h-4 w-4 shrink-0 ${accentTextClass}`} />
              <h2 className="text-sm font-semibold text-white">
                AI Phone Calling (Exotel India)
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Two-way Bengali &amp; English voice calls · Gemini + ElevenLabs
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void onRefresh()}
              aria-label="Refresh phone status"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close phone drawer"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {/* Live Call Status Card */}
          <section className="rounded-2xl border border-white/10 bg-[#0d1222] p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  Call Status
                </p>
                <div className="mt-1.5 flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1 text-xs font-semibold ${phaseMeta.badgeClass}`}
                  >
                    <span className={`h-2 w-2 rounded-full ${phaseMeta.dotClass}`} />
                    <span>{phaseMeta.label}</span>
                  </span>
                  {snapshot.direction && (
                    <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] text-slate-300">
                      {snapshot.direction === 'inbound' ? (
                        <PhoneIncoming className="h-3 w-3 text-cyan-300" />
                      ) : (
                        <PhoneOutgoing className="h-3 w-3 text-emerald-300" />
                      )}
                      <span className="capitalize">{snapshot.direction}</span>
                    </span>
                  )}
                </div>
              </div>

              {(snapshot.phase === 'connected' ||
                (snapshot.phase === 'ended' && elapsedSeconds > 0)) && (
                <div className="text-right">
                  <p className="text-[10px] tracking-wider text-slate-400 uppercase">
                    Duration
                  </p>
                  <p className="font-mono-tabular text-base font-semibold text-white">
                    {formatDuration(elapsedSeconds)}
                  </p>
                </div>
              )}
            </div>

            {snapshot.phase === 'ended' && snapshot.endReason && (
              <p className="mt-2 text-xs text-slate-400">
                Last call ended ({snapshot.endReason.replace(/_/g, ' ')}).
              </p>
            )}

            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/10 pt-3 text-xs">
              <div className="rounded-xl border border-white/8 bg-[#050711] px-3 py-2">
                <span className="block text-[10px] text-slate-400 uppercase">
                  MYRA ExoPhone
                </span>
                <span className="font-mono-tabular mt-0.5 block font-medium text-slate-200">
                  {snapshot.virtualNumberMasked || 'Not Configured'}
                </span>
              </div>
              <div className="rounded-xl border border-white/8 bg-[#050711] px-3 py-2">
                <span className="block text-[10px] text-slate-400 uppercase">
                  Verified Mobile
                </span>
                <span className="font-mono-tabular mt-0.5 block font-medium text-slate-200">
                  {snapshot.verifiedNumberMasked || 'Not Configured'}
                </span>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
              <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.03] px-2 py-0.5">
                <Volume2 className="h-3 w-3 text-purple-300" />
                {snapshot.hasElevenLabsKey
                  ? `ElevenLabs (${snapshot.voiceId.slice(0, 8)}…)`
                  : 'Gemini Live Fallback (Zephyr)'}
              </span>
              <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.03] px-2 py-0.5">
                Bengali &amp; English · Barge-in
              </span>
            </div>
          </section>

          {/* Error Notice */}
          {(actionError || snapshot.lastError) && (
            <div
              role="alert"
              className="flex items-start justify-between gap-2 rounded-2xl border border-rose-500/40 bg-[#1a0a12]/95 px-4 py-3 text-xs text-rose-100"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <p className="leading-relaxed">
                  {actionError || snapshot.lastError}
                </p>
              </div>
              {actionError && (
                <button
                  type="button"
                  onClick={onClearActionError}
                  aria-label="Dismiss phone error"
                  className="rounded-lg p-1 text-rose-300 hover:bg-rose-500/20"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Outgoing "Call Me" & Active Call Hangup Controls */}
          <section className="rounded-2xl border border-white/10 bg-[#0d1222] p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
                Verified Outgoing Call
              </h3>
              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Verified Only</span>
              </span>
            </div>

            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              MYRA only dials your server-verified mobile number and never places unsolicited or unconfirmed calls.
            </p>

            {isCallActive ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onHangup()}
                className="mt-3 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-rose-400/50 bg-rose-500/25 px-4 text-xs font-semibold text-rose-100 transition-colors hover:bg-rose-500/35 disabled:opacity-60"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <PhoneOff className="h-4 w-4" />
                )}
                <span>End Active Call</span>
              </button>
            ) : confirmCallOpen ? (
              <div
                role="alertdialog"
                aria-label="Confirm outgoing Call Me request"
                className="mt-3 rounded-xl border border-cyan-400/40 bg-cyan-950/35 p-3.5"
              >
                <p className="text-xs font-medium text-white">
                  Confirm outgoing call from MYRA to{' '}
                  <span className="font-mono-tabular text-cyan-200">
                    {snapshot.verifiedNumberMasked}
                  </span>
                  ?
                </p>
                <p className="mt-1 text-[11px] text-slate-300">
                  Standard two-legged Exotel voice call charges apply on your Exotel account.
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      const ok = await onCallMeConfirmed();
                      if (ok) setConfirmCallOpen(false);
                    }}
                    className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-500/25 px-3 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/35 disabled:opacity-60"
                  >
                    {busy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <PhoneCall className="h-3.5 w-3.5" />
                    )}
                    <span>Yes, Call Me Now</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmCallOpen(false)}
                    className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-white/15 bg-white/[0.05] px-3 text-xs text-slate-200 hover:bg-white/[0.1]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={
                  busy || !snapshot.configured || !snapshot.hasGeminiKey
                }
                onClick={() => setConfirmCallOpen(true)}
                className="mt-3 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-cyan-400/45 bg-gradient-to-r from-cyan-500/25 to-emerald-500/20 px-4 text-xs font-semibold text-white transition-colors hover:from-cyan-500/35 hover:to-emerald-500/30 disabled:cursor-not-allowed disabled:border-white/10 disabled:bg-white/[0.04] disabled:from-transparent disabled:to-transparent disabled:text-slate-500"
              >
                <PhoneCall className="h-4 w-4 text-cyan-300" />
                <span>
                  {snapshot.configured && snapshot.hasGeminiKey
                    ? `Call My Verified Number (${snapshot.verifiedNumberMasked})`
                    : 'Configure Exotel Secrets to Enable Call Me'}
                </span>
              </button>
            )}

            {snapshot.configured && (
              <p className="mt-2.5 text-[11px] leading-relaxed text-slate-400">
                <strong className="text-slate-200">Incoming calls:</strong> Dial{' '}
                <span className="font-mono-tabular text-cyan-200">
                  {snapshot.virtualNumberMasked}
                </span>{' '}
                from your phone and MYRA answers automatically. Press{' '}
                <code className="text-slate-200">#</code> or say goodbye to end.
              </p>
            )}
          </section>

          {/* Live Call Transcript */}
          <section className="rounded-2xl border border-white/10 bg-[#0d1222] p-4">
            <h3 className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
              Live Phone Transcript
            </h3>
            {snapshot.transcript.length === 0 ? (
              <p className="mt-2 text-xs text-slate-400">
                Call captions and status events will stream here live during an active call.
              </p>
            ) : (
              <ul className="mt-3 max-h-48 space-y-2 overflow-y-auto pr-1">
                {snapshot.transcript.map((line) => (
                  <li
                    key={line.id}
                    className={`rounded-xl border px-3 py-2 text-xs ${
                      line.role === 'caller'
                        ? 'border-cyan-400/20 bg-cyan-950/25 text-cyan-100'
                        : line.role === 'myra'
                          ? 'border-purple-400/20 bg-purple-950/25 text-slate-100'
                          : 'border-white/8 bg-[#050711] text-slate-400'
                    }`}
                  >
                    <span className="mr-1.5 font-semibold capitalize">
                      {line.role === 'myra' ? 'MYRA' : line.role}:
                    </span>
                    <span>{line.text}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Exotel India Setup, KYC & Cost Transparency */}
          <section className="rounded-2xl border border-white/10 bg-[#0d1222] p-4">
            <button
              type="button"
              onClick={() => setSetupExpanded((v) => !v)}
              aria-expanded={setupExpanded}
              className="flex w-full items-center justify-between gap-2 text-left"
            >
              <span className="flex items-center gap-2 text-xs font-semibold tracking-wider text-slate-200 uppercase">
                <Info className="h-3.5 w-3.5 text-cyan-300" />
                <span>Exotel Account, KYC &amp; Pricing Guide</span>
              </span>
              <span className="text-[11px] text-slate-400">
                {setupExpanded ? 'Hide' : 'Show'}
              </span>
            </button>

            {setupExpanded && (
              <div className="mt-3 space-y-3 border-t border-white/10 pt-3 text-[11px] leading-relaxed text-slate-300">
                <div className="rounded-xl border border-amber-400/25 bg-amber-950/25 p-3 text-amber-100">
                  <div className="flex items-start gap-2">
                    <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                    <div>
                      <p className="font-semibold">
                        Paid Telecom Service &amp; TRAI/DoT KYC Required
                      </p>
                      <p className="mt-1 text-amber-100/85">
                        MYRA has not purchased a number or activated any paid Exotel plan. Complete Exotel signup and KYC manually before live calls.
                      </p>
                    </div>
                  </div>
                </div>

                <ul className="space-y-1.5 text-slate-300">
                  <li>
                    <strong className="text-white">1. Exotel India KYC:</strong>{' '}
                    Submit business/MSME/company registration (GST, PAN, COI) plus authorized signatory PAN/Aadhaar (~24–48h verification under TRAI/DoT rules).
                  </li>
                  <li>
                    <strong className="text-white">2. Number Rental &amp; Plans:</strong>{' '}
                    Prepaid plans typically start around{' '}
                    <span className="text-white">₹4,999–₹9,999 + 18% GST</span>{' '}
                    (includes 1 ExoPhone &amp; call credits); extra local DIDs run ~₹500–₹1,000/mo and 1800 toll-free ~₹1,500–₹3,000/mo.
                  </li>
                  <li>
                    <strong className="text-white">3. Call Billing:</strong>{' '}
                    Calls are billed in 60-second pulses; outgoing calls connect two legs (~2× incoming leg pulse charges).
                  </li>
                </ul>

                {!snapshot.configured && (
                  <div className="rounded-xl border border-white/10 bg-[#050711] p-3">
                    <p className="font-semibold text-rose-200">
                      Missing Server Secrets:
                    </p>
                    <p className="font-mono-tabular mt-1 break-words text-[10px] text-slate-300">
                      {snapshot.missingConfigKeys.join(', ')}
                    </p>
                  </div>
                )}

                <div className="space-y-2">
                  <div>
                    <p className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                      Voicebot Applet WebSocket URL (WSS)
                    </p>
                    <div className="mt-1 flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#050711] px-2.5 py-1.5">
                      <code className="font-mono-tabular truncate text-[10px] text-cyan-200">
                        {wssDisplayUrl}
                      </code>
                      <button
                        type="button"
                        onClick={() => void copyText('wss', wssDisplayUrl)}
                        aria-label="Copy Voicebot WebSocket URL"
                        className="shrink-0 rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                      >
                        {copiedKey === 'wss' ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <p className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                      Status Callback Webhook (HTTPS)
                    </p>
                    <div className="mt-1 flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#050711] px-2.5 py-1.5">
                      <code className="font-mono-tabular truncate text-[10px] text-slate-200">
                        {statusDisplayUrl}
                      </code>
                      <button
                        type="button"
                        onClick={() => void copyText('status', statusDisplayUrl)}
                        aria-label="Copy Status Callback URL"
                        className="shrink-0 rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                      >
                        {copiedKey === 'status' ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
}
