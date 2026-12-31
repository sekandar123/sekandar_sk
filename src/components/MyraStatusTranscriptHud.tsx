import { AlertCircle, MessageSquareText, Mic, MicOff, RefreshCw, X } from 'lucide-react';
import type { ConversationLogEntry } from '../types/assistant';

export type MyraLifecycleState =
  | 'SLEEP'
  | 'WAKING'
  | 'LISTENING'
  | 'THINKING'
  | 'SPEAKING'
  | 'INTERRUPTED'
  | 'ERROR';

interface MyraStatusTranscriptHudProps {
  lifecycleState: MyraLifecycleState;
  micLabel: string;
  micActive: boolean;
  micBlocked: boolean;
  recentHistory: ConversationLogEntry[];
  livePreview: { role: 'user' | 'myra'; text: string } | null;
  errorMessage: string | null;
  onRetryError: () => void;
  onDismissError: () => void;
  onOpenTranscript: () => void;
}

const STATE_STYLES: Record<
  MyraLifecycleState,
  { dot: string; text: string; border: string }
> = {
  SLEEP: {
    dot: 'bg-slate-400',
    text: 'text-slate-200',
    border: 'border-white/12',
  },
  WAKING: {
    dot: 'bg-cyan-300 animate-pulse',
    text: 'text-cyan-100',
    border: 'border-cyan-400/50',
  },
  LISTENING: {
    dot: 'bg-sky-400 animate-pulse',
    text: 'text-sky-100',
    border: 'border-sky-400/45',
  },
  THINKING: {
    dot: 'bg-indigo-300 animate-pulse',
    text: 'text-indigo-100',
    border: 'border-indigo-400/45',
  },
  SPEAKING: {
    dot: 'bg-cyan-400 animate-pulse',
    text: 'text-cyan-50',
    border: 'border-cyan-400/55',
  },
  INTERRUPTED: {
    dot: 'bg-amber-400',
    text: 'text-amber-100',
    border: 'border-amber-400/50',
  },
  ERROR: {
    dot: 'bg-rose-400',
    text: 'text-rose-100',
    border: 'border-rose-400/55',
  },
};

/**
 * Compact futuristic desktop status & mini-transcript overlay.
 * Anchored neatly at the lower-left above the dock so MYRA's face stays unobstructed.
 */
export function MyraStatusTranscriptHud({
  lifecycleState,
  micLabel,
  micActive,
  micBlocked,
  recentHistory,
  livePreview,
  errorMessage,
  onRetryError,
  onDismissError,
  onOpenTranscript,
}: MyraStatusTranscriptHudProps) {
  const style = STATE_STYLES[lifecycleState];
  const latestLines = recentHistory.slice(-2);
  const showTranscript = Boolean(livePreview?.text || latestLines.length > 0);

  return (
    <div className="pointer-events-none fixed bottom-[102px] left-3 z-[22] flex w-[min(92vw,320px)] flex-col gap-2 sm:bottom-[106px] sm:left-6">
      {/* Error Recovery Banner */}
      {errorMessage && (
        <div
          role="alert"
          className="pointer-events-auto flex items-start gap-2 rounded-xl border border-rose-400/45 bg-[#12070c]/92 px-3 py-2.5 text-xs text-rose-100 shadow-xl backdrop-blur-md"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-300" />
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 leading-snug">{errorMessage}</p>
            <div className="mt-1.5 flex items-center gap-2">
              <button
                type="button"
                onClick={onRetryError}
                className="flex items-center gap-1 rounded-md border border-rose-300/35 bg-rose-500/20 px-2 py-0.5 text-[11px] font-medium text-rose-50 transition-colors hover:bg-rose-500/35"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Retry</span>
              </button>
              <button
                type="button"
                onClick={onDismissError}
                className="flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.06] px-2 py-0.5 text-[11px] text-slate-200 transition-colors hover:bg-white/[0.12]"
              >
                <X className="h-3 w-3" />
                <span>Dismiss</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Explicit State & Microphone Status Row */}
      <div
        className={`pointer-events-auto inline-flex w-fit items-center gap-2.5 rounded-xl border bg-[#060a18]/80 px-3 py-1.5 text-[11px] shadow-lg backdrop-blur-md ${style.border}`}
      >
        <span className="flex items-center gap-1.5 font-semibold tracking-[0.14em] uppercase">
          <span className={`h-2 w-2 rounded-full ${style.dot}`} />
          <span className={style.text} data-myra-state={lifecycleState}>
            {lifecycleState}
          </span>
        </span>
        <span className="h-3 w-px bg-white/15" aria-hidden="true" />
        <span className="flex items-center gap-1 text-slate-300">
          {micBlocked ? (
            <MicOff className="h-3 w-3 text-rose-300" />
          ) : micActive ? (
            <Mic className="h-3 w-3 text-cyan-300" />
          ) : (
            <MicOff className="h-3 w-3 text-slate-400" />
          )}
          <span>{micLabel}</span>
        </span>
      </div>

      {/* Compact Live Conversation Transcript Card */}
      {showTranscript && (
        <button
          type="button"
          onClick={onOpenTranscript}
          aria-label="Open full conversation transcript"
          className="pointer-events-auto hidden w-full flex-col gap-1.5 rounded-xl border border-cyan-400/18 bg-[#050916]/76 px-3 py-2 text-left shadow-xl backdrop-blur-md transition-colors hover:border-cyan-400/35 hover:bg-[#070d1f]/86 sm:flex"
        >
          <div className="flex items-center justify-between text-[10px] font-medium tracking-[0.14em] text-cyan-300/80 uppercase">
            <span className="flex items-center gap-1.5">
              <MessageSquareText className="h-3 w-3" />
              Live Transcript
            </span>
            <span className="text-slate-400">Expand</span>
          </div>

          <div className="space-y-1 text-[11px] leading-snug">
            {latestLines.map((entry) => (
              <p key={entry.id} className="line-clamp-1 text-slate-200">
                <span
                  className={`mr-1.5 font-semibold ${
                    entry.role === 'user' ? 'text-sky-300' : 'text-cyan-300'
                  }`}
                >
                  {entry.role === 'user' ? 'You:' : 'MYRA:'}
                </span>
                <span className="text-slate-300">{entry.text}</span>
              </p>
            ))}
            {livePreview?.text && (
              <p className="line-clamp-2 text-white">
                <span
                  className={`mr-1.5 font-semibold ${
                    livePreview.role === 'user' ? 'text-sky-300' : 'text-cyan-300'
                  }`}
                >
                  {livePreview.role === 'user' ? 'You:' : 'MYRA:'}
                </span>
                <span>{livePreview.text}</span>
              </p>
            )}
          </div>
        </button>
      )}
    </div>
  );
}
