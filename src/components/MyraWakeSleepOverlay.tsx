import { useEffect, useState } from 'react';
import { Mic, MicOff, Moon, Sparkles } from 'lucide-react';
import type { ClapMicPermission, ClapSensitivity } from '../services/ClapDetector';

export interface MyraWakeSleepOverlayProps {
  isSleeping: boolean;
  wakePulseId: number;
  clapEnabled: boolean;
  clapProgress: 0 | 1 | 2;
  clapPermission: ClapMicPermission;
  clapError: string | null;
  clapWindowMs: number;
  clapSensitivity: ClapSensitivity;
  onChangeClapWindow: (maxMs: number) => void;
  onChangeClapSensitivity: (level: ClapSensitivity) => void;
  onWake: () => void;
  onToggleClap: () => void;
}

const WINDOW_OPTIONS = [
  { label: 'Fast 550ms', maxMs: 550 },
  { label: 'Normal 700ms', maxMs: 700 },
  { label: 'Relaxed 950ms', maxMs: 950 },
];

/**
 * Provides:
 *  1. Glowing blue/cyan circular wake-up ring burst when MYRA activates via double-clap (or Wake button).
 *  2. Semi-translucent dark SLEEP standby layer that keeps MYRA's resting avatar visible with closed eyes
 *     in the center while placing minimal wake & clap-window controls cleanly along the lower horizon.
 */
export function MyraWakeSleepOverlay({
  isSleeping,
  wakePulseId,
  clapEnabled,
  clapProgress,
  clapPermission,
  clapError,
  clapWindowMs,
  clapSensitivity,
  onChangeClapWindow,
  onChangeClapSensitivity,
  onWake,
  onToggleClap,
}: MyraWakeSleepOverlayProps) {
  const [showWakeBurst, setShowWakeBurst] = useState(false);
  const [clockText, setClockText] = useState('');

  // Trigger crisp blue/cyan circular wake-up wave animation on each wake event
  useEffect(() => {
    if (wakePulseId <= 0) return;
    setShowWakeBurst(true);
    const t = window.setTimeout(() => setShowWakeBurst(false), 1150);
    return () => window.clearTimeout(t);
  }, [wakePulseId]);

  // Tabular live clock while in standby sleep mode (updates once per 15s for minimal CPU)
  useEffect(() => {
    if (!isSleeping) return;
    const format = () =>
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setClockText(format());
    const id = window.setInterval(() => setClockText(format()), 15000);
    return () => window.clearInterval(id);
  }, [isSleeping]);

  return (
    <>
      {/* Glowing blue/cyan circular wake-up burst animation */}
      {showWakeBurst && (
        <div
          key={wakePulseId}
          className="pointer-events-none fixed inset-0 z-[55] flex items-center justify-center overflow-hidden"
          aria-hidden="true"
        >
          <div className="myra-wake-flash absolute inset-0" />
          <div className="myra-wake-ring myra-wake-ring-1 absolute h-[240px] w-[240px] rounded-full border-2 border-cyan-400/90" />
          <div className="myra-wake-ring myra-wake-ring-2 absolute h-[240px] w-[240px] rounded-full border border-sky-400/80" />
          <div className="myra-wake-core absolute h-[160px] w-[160px] rounded-full" />
        </div>
      )}

      {/* Semi-translucent SLEEP Standby Screen — keeps MYRA's resting avatar visible with eyes closed */}
      <div
        role="dialog"
        aria-modal={isSleeping}
        aria-label="MYRA Standby Mode"
        className={`fixed inset-0 z-[48] flex flex-col items-center justify-between px-4 pb-8 pt-6 transition-opacity duration-500 sm:pb-10 ${
          isSleeping
            ? 'pointer-events-auto opacity-100'
            : 'pointer-events-none opacity-0'
        }`}
        style={{
          background:
            'radial-gradient(ellipse 56% 52% at 50% 40%, rgba(4, 8, 22, 0.24) 0%, rgba(3, 6, 16, 0.72) 66%, rgba(2, 4, 12, 0.9) 100%)',
        }}
      >
        {/* Minimal top standby bar */}
        <div className="flex w-full max-w-md items-center justify-between rounded-xl border border-cyan-400/15 bg-[#050916]/72 px-4 py-2 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <Moon className="h-3.5 w-3.5 text-cyan-300/85" />
            <span className="text-[11px] font-semibold tracking-[0.2em] text-cyan-100/90 uppercase">
              SLEEP
            </span>
          </div>
          <span className="font-mono-tabular text-sm font-semibold text-white/95">
            {clockText || '--:--'}
          </span>
        </div>

        {/* Breathing halo softly framing MYRA's resting face without covering it */}
        <div
          className="myra-standby-breathe pointer-events-none absolute top-[40%] left-1/2 h-[min(76vw,480px)] w-[min(76vw,480px)] -translate-x-1/2 -translate-y-1/2 rounded-full border border-cyan-400/18"
          aria-hidden="true"
        />

        {/* Lower control dock leaving MYRA's resting face cleanly unobstructed */}
        <div className="flex w-full max-w-lg flex-col items-center gap-3 rounded-2xl border border-white/10 bg-[#050916]/78 px-5 py-4 shadow-2xl backdrop-blur-xl">
          <div className="text-center">
            <p className="text-sm font-semibold tracking-wide text-slate-100">
              MYRA is resting
            </p>
            <p className="mt-0.5 text-xs text-slate-300/85">
              {clapEnabled
                ? clapProgress === 1
                  ? 'First clap heard — clap once more to wake MYRA.'
                  : 'Clap twice to wake MYRA or tap Wake below.'
                : clapPermission === 'denied'
                  ? 'Microphone blocked — allow mic access for Clap-to-Wake or tap Wake.'
                  : 'Enable Clap-to-Wake for hands-free double-clap activation, or tap Wake.'}
            </p>
            {clapError && (
              <p className="mt-1 text-[11px] text-amber-300">{clapError}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onWake}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-cyan-400/55 bg-cyan-500/20 px-5 text-xs font-semibold text-cyan-50 transition-colors hover:bg-cyan-500/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <Sparkles className="h-4 w-4 text-cyan-300" />
              <span>Wake MYRA</span>
            </button>

            <button
              type="button"
              onClick={onToggleClap}
              aria-pressed={clapEnabled}
              className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-4 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                clapEnabled
                  ? 'border-sky-400/50 bg-sky-500/20 text-sky-100 hover:bg-sky-500/30'
                  : 'border-white/15 bg-white/[0.06] text-slate-200 hover:bg-white/[0.12]'
              }`}
            >
              {clapEnabled ? (
                <Mic className="h-4 w-4 text-sky-300" />
              ) : (
                <MicOff className="h-4 w-4 text-slate-400" />
              )}
              <span>{clapEnabled ? 'Clap-to-Wake On' : 'Enable Clap-to-Wake'}</span>
            </button>
          </div>

          {/* Configurable double-clap timing window & sensitivity */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5 text-[11px] text-slate-400">
            <span className="text-slate-500">Window:</span>
            {WINDOW_OPTIONS.map((opt) => (
              <button
                key={opt.maxMs}
                type="button"
                onClick={() => onChangeClapWindow(opt.maxMs)}
                className={`rounded-md border px-2 py-0.5 transition-colors ${
                  clapWindowMs === opt.maxMs
                    ? 'border-cyan-400/45 bg-cyan-500/20 text-cyan-100'
                    : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
            <span className="mx-1 text-white/15">|</span>
            <span className="text-slate-500">Filter:</span>
            {(['high', 'balanced', 'strict'] as ClapSensitivity[]).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => onChangeClapSensitivity(lvl)}
                className={`rounded-md border px-2 py-0.5 capitalize transition-colors ${
                  clapSensitivity === lvl
                    ? 'border-sky-400/45 bg-sky-500/20 text-sky-100'
                    : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-slate-200'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
