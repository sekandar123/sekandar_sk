import { useEffect, useRef } from 'react';
import type { MyraAssistant } from '../services/MyraAssistant';
import type { AssistantState } from '../types/assistant';

export type OrbVisualState = 'idle' | 'listening' | 'thinking' | 'speaking';

interface MyraAiOrbProps {
  assistant: MyraAssistant;
  assistantState: AssistantState;
  isThinking: boolean;
  isMuted: boolean;
  accentHex?: string;
  activeAgentName?: string;
  onClick?: () => void;
}

interface NeuralNode {
  theta: number;
  phi: number;
  size: number;
  speed: number;
}

/**
 * Optimized 3D-illusion holographic AI Brain / Energy Orb built specifically for
 * Windows 10 / 8GB RAM performance (CSS 3D rings + tiny 2D Canvas neural lattice, zero WebGL overhead).
 * Visualizes live audio energy across Idle, Listening, Thinking, and Speaking states.
 */
export function MyraAiOrb({
  assistant,
  assistantState,
  isThinking,
  isMuted,
  accentHex = '#38bdf8',
  activeAgentName = 'MYRA',
  onClick,
}: MyraAiOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const visualState: OrbVisualState = isThinking
    ? 'thinking'
    : assistantState === 'speaking'
      ? 'speaking'
      : assistantState === 'listening' && !isMuted
        ? 'listening'
        : 'idle';

  const visualStateRef = useRef<OrbVisualState>(visualState);
  visualStateRef.current = visualState;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const size = 320;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Lightweight 34-node Fibonacci sphere neural brain lattice
    const nodeCount = 34;
    const nodes: NeuralNode[] = Array.from({ length: nodeCount }, (_, i) => {
      const y = 1 - (i / (nodeCount - 1)) * 2;
      const theta = Math.acos(Math.max(-1, Math.min(1, y)));
      const phi = Math.PI * (3 - Math.sqrt(5)) * i;
      return {
        theta,
        phi,
        size: 1.5 + (i % 3) * 0.65,
        speed: 0.35 + (i % 4) * 0.08,
      };
    });

    const inputBins = new Uint8Array(64);
    const outputBins = new Uint8Array(64);
    let smoothEnergy = 0;
    let rotY = 0;
    let rotX = 0.25;
    let pulseTick = 0;
    let rafId = 0;

    const projected: Array<{ x: number; y: number; z: number; s: number }> = [];

    const draw = () => {
      ctx.clearRect(0, 0, size, size);
      const metrics = assistant.getVisualizerMetrics(inputBins, outputBins);
      const mode = visualStateRef.current;
      const rawEnergy =
        mode === 'speaking'
          ? metrics.outputEnergy
          : mode === 'listening'
            ? metrics.inputEnergy
            : 0;
      smoothEnergy += (rawEnergy - smoothEnergy) * 0.2;

      const speedMult =
        mode === 'thinking'
          ? 2.8
          : mode === 'speaking'
            ? 1.7 + smoothEnergy * 1.8
            : mode === 'listening'
              ? 1.25 + smoothEnergy * 1.2
              : 0.7;

      if (!reducedMotion) {
        rotY += 0.008 * speedMult;
        rotX = Math.sin(pulseTick * 0.4) * 0.28;
        pulseTick += 0.025 * speedMult;
      }

      const cx = size / 2;
      const cy = size / 2;
      const baseR = 96 + smoothEnergy * 24 + (mode === 'thinking' ? Math.sin(pulseTick * 2.2) * 5 : 0);

      // Audio-reactive circular voice equalizer ring around the neural orb
      const bars = 60;
      const eqBins = mode === 'speaking' ? outputBins : mode === 'listening' ? inputBins : null;
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 0; i < bars; i++) {
        const angle = (i / bars) * Math.PI * 2 - Math.PI / 2;
        const binIdx = Math.min(63, Math.floor((Math.abs((i % 30) - 15) / 15) * 36));
        const lvl = eqBins ? eqBins[binIdx] / 255 : 0;
        const ambient = (Math.sin(pulseTick * 2 + i * 0.32) * 0.5 + 0.5) * 0.14;
        const amp =
          mode === 'speaking'
            ? 0.1 + lvl * 0.9 + ambient * 0.35
            : mode === 'listening'
              ? 0.08 + lvl * 0.7 + ambient * 0.3
              : mode === 'thinking'
                ? 0.18 + Math.abs(Math.sin(pulseTick * 3 + i * 0.45)) * 0.28
                : ambient * 0.65;
        const len = 4 + amp * (mode === 'speaking' ? 30 : mode === 'listening' ? 24 : 14);
        const r0 = 114;
        const r1 = r0 + len;
        ctx.strokeStyle =
          mode === 'thinking'
            ? `rgba(129, 140, 248, ${(0.35 + amp * 0.55).toFixed(2)})`
            : `rgba(56, 189, 248, ${(0.28 + amp * 0.65).toFixed(2)})`;
        ctx.lineWidth = mode === 'speaking' ? 2.6 : 2.1;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(angle) * r0, cy + Math.sin(angle) * r0);
        ctx.lineTo(cx + Math.cos(angle) * r1, cy + Math.sin(angle) * r1);
        ctx.stroke();
      }
      ctx.restore();

      // Project 3D Fibonacci sphere points onto 2D canvas
      projected.length = 0;
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);

      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        const x0 = Math.sin(n.theta) * Math.cos(n.phi);
        const y0 = Math.cos(n.theta);
        const z0 = Math.sin(n.theta) * Math.sin(n.phi);

        const x1 = x0 * cosY - z0 * sinY;
        const z1 = x0 * sinY + z0 * cosY;
        const y2 = y0 * cosX - z1 * sinX;
        const z2 = y0 * sinX + z1 * cosX;

        const scale = 2.4 / (2.4 - z2 * 0.65);
        projected.push({
          x: cx + x1 * baseR * 0.78 * scale,
          y: cy + y2 * baseR * 0.78 * scale,
          z: z2,
          s: n.size * scale,
        });
      }

      // Thin glowing neural connections between nearby front-ish nodes
      ctx.lineWidth = 0.85;
      for (let i = 0; i < projected.length; i++) {
        const a = projected[i];
        for (let j = i + 1; j < projected.length; j++) {
          const b = projected[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < 2500) {
            const depthAlpha = Math.max(0.05, (a.z + b.z + 2) * 0.11);
            ctx.strokeStyle =
              mode === 'thinking'
                ? `rgba(129, 140, 248, ${(depthAlpha + smoothEnergy * 0.25).toFixed(2)})`
                : `rgba(34, 211, 238, ${(depthAlpha + smoothEnergy * 0.25).toFixed(2)})`;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }

      // Neural nodes
      for (let i = 0; i < projected.length; i++) {
        const p = projected[i];
        const alpha = Math.min(1, Math.max(0.24, (p.z + 1.2) * 0.48 + smoothEnergy * 0.3));
        ctx.fillStyle =
          mode === 'thinking'
            ? `rgba(199, 210, 254, ${alpha.toFixed(2)})`
            : `rgba(224, 242, 254, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.s * (1 + smoothEnergy * 0.28), 0, Math.PI * 2);
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [assistant]);

  const stateLabel =
    visualState === 'thinking'
      ? 'THINKING'
      : visualState === 'speaking'
        ? 'SPEAKING'
        : visualState === 'listening'
          ? 'LISTENING'
          : 'IDLE';

  const coreColor =
    visualState === 'thinking'
      ? 'radial-gradient(circle at 38% 35%, #eef2ff 0%, #818cf8 30%, #1d4ed8 65%, rgba(15, 23, 42, 0.1) 100%)'
      : `radial-gradient(circle at 38% 35%, #e0f2fe 0%, ${accentHex} 28%, #0369a1 64%, rgba(2, 6, 23, 0.08) 100%)`;

  return (
    <div className="relative flex flex-col items-center justify-center select-none">
      <button
        type="button"
        onClick={onClick}
        aria-label={`${activeAgentName} AI energy orb (${stateLabel}) — tap to toggle voice`}
        className="group relative flex h-[280px] w-[280px] cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 sm:h-[330px] sm:w-[330px]"
        style={{ perspective: '1000px' }}
      >
        {/* Soft outer aura */}
        <div
          className="myra-orb-core-pulse pointer-events-none absolute inset-3 rounded-full"
          style={{
            background:
              visualState === 'thinking'
                ? 'radial-gradient(circle, rgba(99,102,241,0.22) 0%, transparent 68%)'
                : 'radial-gradient(circle, rgba(56,189,248,0.24) 0%, transparent 68%)',
          }}
        />

        {/* 3D counter-rotating holographic rings (pure CSS transform) */}
        <div className="myra-orb-ring-a pointer-events-none absolute h-[230px] w-[230px] rounded-full border border-cyan-400/55 sm:h-[272px] sm:w-[272px]" />
        <div className="myra-orb-ring-b pointer-events-none absolute h-[248px] w-[248px] rounded-full border border-dashed border-sky-300/45 sm:h-[296px] sm:w-[296px]" />
        <div className="myra-orb-ring-c pointer-events-none absolute h-[204px] w-[204px] rounded-full border border-blue-400/40 sm:h-[242px] sm:w-[242px]" />

        {/* Central glowing energy sphere */}
        <div
          className="myra-orb-core-pulse pointer-events-none absolute h-[110px] w-[110px] rounded-full transition-transform duration-300 group-hover:scale-105 sm:h-[126px] sm:w-[126px]"
          style={{
            background: coreColor,
            boxShadow:
              visualState === 'speaking'
                ? '0 0 60px rgba(34, 211, 238, 0.72), 0 0 110px rgba(14, 165, 233, 0.4)'
                : visualState === 'thinking'
                  ? '0 0 54px rgba(129, 140, 248, 0.65), 0 0 100px rgba(59, 130, 246, 0.35)'
                  : '0 0 42px rgba(56, 189, 248, 0.5), 0 0 84px rgba(14, 165, 233, 0.25)',
          }}
        />

        {/* Lightweight neural lattice + circular voice equalizer canvas */}
        <canvas
          ref={canvasRef}
          className="pointer-events-none relative z-10 h-[280px] w-[280px] sm:h-[320px] sm:w-[320px]"
        />
      </button>

      {/* Clean state caption under orb */}
      <div className="mt-1 flex items-center gap-2 rounded-lg border border-cyan-400/20 bg-[#050b1c]/80 px-3 py-1 backdrop-blur-md">
        <span
          className={`h-2 w-2 rounded-full ${
            visualState === 'speaking'
              ? 'animate-ping bg-cyan-300'
              : visualState === 'listening'
                ? 'animate-pulse bg-sky-400'
                : visualState === 'thinking'
                  ? 'animate-pulse bg-indigo-300'
                  : 'bg-cyan-500/70'
          }`}
        />
        <span className="font-mono-tabular text-[11px] font-semibold tracking-[0.2em] text-cyan-100 uppercase">
          {activeAgentName} &bull; {stateLabel}
        </span>
      </div>
    </div>
  );
}
