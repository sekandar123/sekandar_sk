import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { AGENT_ORDER, AGENT_REGISTRY, type AgentId } from '../types/agents';
import { AgentAvatarCrest } from './AgentAvatarCrest';

interface MyraBootSequenceProps {
  onComplete: () => void;
}

const AGENT_BOOT_DELAYS: Record<AgentId, number> = {
  myra: 340,
  friday: 680,
  jarvis: 1020,
  ultron: 1360,
  venom: 1700,
};

/**
 * Lightweight cinematic JARVIS-inspired startup sequence.
 * Displays glowing blue central orb, counter-rotating holographic rings,
 * "MYRA AI INITIALIZING", and live staged connection status for all five agents.
 * Uses pure CSS compositor transforms (zero heavy WebGL) for smooth 60 FPS on 8GB RAM laptops.
 */
export function MyraBootSequence({ onComplete }: MyraBootSequenceProps) {
  const [connectedIds, setConnectedIds] = useState<AgentId[]>([]);
  const [fading, setFading] = useState(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const timers: number[] = [];
    for (const id of AGENT_ORDER) {
      timers.push(
        window.setTimeout(() => {
          setConnectedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
        }, AGENT_BOOT_DELAYS[id])
      );
    }
    timers.push(
      window.setTimeout(() => {
        setFading(true);
      }, 2120)
    );
    timers.push(
      window.setTimeout(() => {
        onCompleteRef.current();
      }, 2480)
    );
    return () => {
      for (const id of timers) window.clearTimeout(id);
    };
  }, []);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="MYRA AI Initializing"
      className={`fixed inset-0 z-[90] flex flex-col items-center justify-center bg-[#030612] px-6 transition-opacity duration-400 ${
        fading ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
      style={{
        backgroundImage:
          'radial-gradient(circle at 50% 42%, rgba(14, 165, 233, 0.16) 0%, rgba(2, 6, 23, 0.92) 48%, #020510 100%)',
      }}
    >
      {/* Subtle tactical grid overlay */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.06]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(56, 189, 248, 0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(56, 189, 248, 0.5) 1px, transparent 1px)',
          backgroundSize: '42px 42px',
        }}
        aria-hidden="true"
      />

      {/* Glowing blue central AI energy orb + 3D holographic rings */}
      <div
        className="relative mb-8 flex h-52 w-52 items-center justify-center sm:h-60 sm:w-60"
        style={{ perspective: '900px' }}
        aria-hidden="true"
      >
        <div
          className="myra-orb-core-pulse absolute h-24 w-24 rounded-full sm:h-28 sm:w-28"
          style={{
            background:
              'radial-gradient(circle at 38% 34%, #e0f2fe 0%, #38bdf8 28%, #0284c7 62%, rgba(14, 165, 233, 0.08) 100%)',
            boxShadow:
              '0 0 46px rgba(56, 189, 248, 0.72), 0 0 92px rgba(14, 165, 233, 0.34), inset 0 0 24px rgba(224, 242, 254, 0.65)',
          }}
        />
        <div className="myra-orb-ring-a absolute h-44 w-44 rounded-full border-2 border-cyan-400/70 sm:h-52 sm:w-52" />
        <div className="myra-orb-ring-b absolute h-48 w-48 rounded-full border border-dashed border-sky-300/65 sm:h-56 sm:w-56" />
        <div className="myra-orb-ring-c absolute h-36 w-36 rounded-full border border-blue-400/55 sm:h-44 sm:w-44" />
        <div className="myra-holo-ring-outer absolute inset-0 rounded-full border border-cyan-300/25" />
      </div>

      {/* Initializing headline + progress bar */}
      <h1 className="font-mono-tabular mb-2 text-center text-lg font-semibold tracking-[0.28em] text-cyan-100 uppercase sm:text-xl">
        MYRA AI INITIALIZING
      </h1>
      <p className="mb-6 text-xs tracking-[0.14em] text-sky-300/75 uppercase">
        Neural Command Centre &bull; {connectedIds.length}/5 Agents Linked
      </p>

      <div className="mb-7 h-1 w-64 overflow-hidden rounded-full bg-white/10 sm:w-80">
        <div className="myra-boot-progress-fill h-full w-full rounded-full bg-gradient-to-r from-sky-500 via-cyan-300 to-blue-400" />
      </div>

      {/* Live 5-Agent connection grid */}
      <div className="grid w-full max-w-xl grid-cols-2 gap-2.5 sm:grid-cols-5">
        {AGENT_ORDER.map((id) => {
          const def = AGENT_REGISTRY[id];
          const ready = connectedIds.includes(id);
          return (
            <div
              key={id}
              className={`flex flex-col items-center gap-1.5 rounded-xl border px-2 py-2.5 backdrop-blur-md transition-all duration-300 ${
                ready
                  ? 'border-cyan-400/40 bg-cyan-500/10 opacity-100'
                  : 'border-white/10 bg-white/[0.03] opacity-55'
              }`}
            >
              <AgentAvatarCrest
                agentId={id}
                size="sm"
                status={ready ? 'active' : 'standby'}
              />
              <span className="text-[11px] font-semibold tracking-wider text-slate-100">
                {def.name}
              </span>
              <span className="flex items-center gap-1 text-[10px]">
                {ready ? (
                  <>
                    <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                    <span className="text-emerald-300">Online</span>
                  </>
                ) : (
                  <>
                    <Loader2 className="h-3 w-3 animate-spin text-sky-300" />
                    <span className="text-slate-400">Linking</span>
                  </>
                )}
              </span>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={onComplete}
        className="mt-7 rounded-lg border border-white/15 bg-white/[0.05] px-4 py-1.5 text-[11px] font-medium tracking-wider text-slate-300 uppercase transition-colors hover:bg-white/[0.12] hover:text-white"
      >
        Skip Intro
      </button>
    </div>
  );
}
