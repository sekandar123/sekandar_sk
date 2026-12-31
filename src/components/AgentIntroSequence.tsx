import React, { useEffect, useRef } from 'react';
import { Check, Heart } from 'lucide-react';
import type { AgentSwitchState } from '../types/agents';

interface AgentIntroSequenceProps {
  switchState: AgentSwitchState | null;
}

/**
 * Video-faithful full-screen cinematic intro sequences for all 5 AI agents:
 * - FRIDAY: Flowing cyan/teal aurora curtains + rotating radar sweep + "READY"
 * - JARVIS: Deep space starfield + golden concentric arc rings + horizontal flare + "ONLINE"
 * - ULTRON: Sliding red hazard blast doors + crimson hex matrix + pulsing octagonal eye + "CORE ONLINE"
 * - VENOM: Pitch-black void + creeping neon-purple symbiote tendrils + glowing white eyes + "BONDED"
 * - MYRA: Dreamy holographic blue & rose heart particle bloom + "MYRA"
 */
export const AgentIntroSequence: React.FC<AgentIntroSequenceProps> = ({
  switchState,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const target = switchState?.active ? switchState.to : null;

  useEffect(() => {
    if (!target) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const startedAt = performance.now();
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    // Pre-seed particles once per intro
    const particles = Array.from({ length: target === 'myra' ? 70 : 58 }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      r: 1 + (i % 4) * 0.7,
      vy: 0.04 + Math.random() * 0.09,
      vx: (Math.random() - 0.5) * 0.04,
      phase: Math.random() * Math.PI * 2,
    }));

    const render = (now: number) => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const cx = w / 2;
      const cy = h / 2;
      const t = reducedMotion ? 0.5 : (now - startedAt) / 1000;
      const progress = Math.min(1, t / 1.8);

      ctx.clearRect(0, 0, w, h);

      if (target === 'friday') {
        // Deep cyan-blue backdrop
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#020a14');
        bg.addColorStop(0.55, '#031c2b');
        bg.addColorStop(1, '#05313e');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Flowing Aurora Wave Curtains
        for (let layer = 0; layer < 3; layer++) {
          ctx.beginPath();
          const baseY = h * (0.42 + layer * 0.12);
          ctx.moveTo(0, h);
          for (let x = 0; x <= w; x += 18) {
            const wave =
              Math.sin(x * 0.0045 + t * (1.1 + layer * 0.35) + layer) * (36 + layer * 18) +
              Math.cos(x * 0.011 - t * 0.9 + layer * 2) * 20;
            ctx.lineTo(x, baseY + wave);
          }
          ctx.lineTo(w, h);
          ctx.closePath();
          const grad = ctx.createLinearGradient(0, baseY - 90, 0, h);
          grad.addColorStop(
            0,
            layer === 0
              ? 'rgba(34, 211, 238, 0.36)'
              : layer === 1
                ? 'rgba(20, 184, 166, 0.28)'
                : 'rgba(14, 165, 233, 0.24)'
          );
          grad.addColorStop(0.5, 'rgba(8, 145, 178, 0.12)');
          grad.addColorStop(1, 'rgba(2, 12, 24, 0)');
          ctx.fillStyle = grad;
          ctx.fill();
        }

        // Rotating sonar radar rings + sweep wedge
        const radarR = Math.min(w, h) * 0.18;
        ctx.save();
        ctx.translate(cx, cy - 28);
        ctx.strokeStyle = 'rgba(103, 232, 249, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, radarR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.setLineDash([8, 6]);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.beginPath();
        ctx.arc(0, 0, radarR * 0.72, t * 1.4, t * 1.4 + Math.PI * 1.7);
        ctx.stroke();
        ctx.setLineDash([]);

        const angle = t * 3.1;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, radarR, angle - 0.85, angle);
        ctx.closePath();
        const sweep = ctx.createRadialGradient(0, 0, 8, 0, 0, radarR);
        sweep.addColorStop(0, 'rgba(34, 211, 238, 0.08)');
        sweep.addColorStop(1, 'rgba(34, 211, 238, 0.52)');
        ctx.fillStyle = sweep;
        ctx.fill();
        ctx.restore();

        // Luminous floating orbs
        for (const p of particles) {
          const px = p.x * w;
          const py = ((p.y - t * p.vy) % 1 + 1) % 1 * h;
          ctx.fillStyle = `rgba(165, 243, 252, ${0.25 + 0.45 * Math.sin(t * 3 + p.phase)})`;
          ctx.beginPath();
          ctx.arc(px, py, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (target === 'jarvis') {
        // Obsidian navy + warm amber vignette
        const bg = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(w, h) * 0.7);
        bg.addColorStop(0, '#2a1d06');
        bg.addColorStop(0.35, '#0b1020');
        bg.addColorStop(1, '#03060f');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Starfield dust
        for (const p of particles) {
          const px = ((p.x + (p.x - 0.5) * t * 0.08) + 1) % 1 * w;
          const py = ((p.y + (p.y - 0.5) * t * 0.08) + 1) % 1 * h;
          ctx.fillStyle = `rgba(253, 224, 71, ${0.18 + 0.4 * Math.abs(Math.sin(t * 2 + p.phase))})`;
          ctx.beginPath();
          ctx.arc(px, py, p.r * 0.9, 0, Math.PI * 2);
          ctx.fill();
        }

        // Golden horizontal lens flare
        const flareW = w * (0.45 + 0.4 * Math.min(1, progress * 1.4));
        const flare = ctx.createLinearGradient(cx - flareW / 2, cy - 22, cx + flareW / 2, cy - 22);
        flare.addColorStop(0, 'rgba(251, 191, 36, 0)');
        flare.addColorStop(0.5, 'rgba(254, 240, 138, 0.92)');
        flare.addColorStop(1, 'rgba(251, 191, 36, 0)');
        ctx.fillStyle = flare;
        ctx.fillRect(cx - flareW / 2, cy - 23.5, flareW, 3);

        // Concentric Stark-style arc reactor rings
        const baseR = Math.min(w, h) * 0.16;
        ctx.save();
        ctx.translate(cx, cy - 22);
        for (let rIdx = 0; rIdx < 4; rIdx++) {
          const rad = baseR * (0.55 + rIdx * 0.36);
          ctx.rotate((rIdx % 2 === 0 ? 1 : -1) * (t * (0.5 + rIdx * 0.18)));
          ctx.strokeStyle = `rgba(245, 158, 11, ${0.75 - rIdx * 0.14})`;
          ctx.lineWidth = rIdx === 1 ? 3 : 1.6;
          ctx.setLineDash(rIdx % 2 === 0 ? [28, 12] : [6, 8]);
          ctx.beginPath();
          ctx.arc(0, 0, rad, 0, Math.PI * 1.82);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        const core = ctx.createRadialGradient(0, 0, 2, 0, 0, baseR * 0.48);
        core.addColorStop(0, '#fefce8');
        core.addColorStop(0.32, '#facc15');
        core.addColorStop(1, 'rgba(245, 158, 11, 0)');
        ctx.fillStyle = core;
        ctx.beginPath();
        ctx.arc(0, 0, baseR * 0.48, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (target === 'ultron') {
        // Intense crimson void
        const bg = ctx.createRadialGradient(cx, cy, 12, cx, cy, Math.max(w, h) * 0.72);
        bg.addColorStop(0, '#450a0a');
        bg.addColorStop(0.55, '#190408');
        bg.addColorStop(1, '#050104');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Hex grid shimmer
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.12)';
        ctx.lineWidth = 1;
        const size = 46;
        for (let y = 0; y < h + size; y += size * 0.86) {
          for (let x = 0; x < w + size; x += size) {
            const ox = Math.floor(y / (size * 0.86)) % 2 === 0 ? 0 : size / 2;
            ctx.beginPath();
            ctx.arc(x + ox, y, 16, 0, Math.PI * 2);
            ctx.stroke();
          }
        }

        // Pulsing octagonal crimson core
        const rad = Math.min(w, h) * 0.19;
        ctx.save();
        ctx.translate(cx, cy - 22);
        for (let ring = 0; ring < 3; ring++) {
          ctx.save();
          ctx.rotate((ring % 2 === 0 ? 1 : -1) * t * (0.9 + ring * 0.4));
          ctx.strokeStyle = `rgba(255, 62, 78, ${0.85 - ring * 0.2})`;
          ctx.lineWidth = ring === 0 ? 3 : 1.5;
          ctx.setLineDash([22, 10]);
          ctx.beginPath();
          ctx.arc(0, 0, rad * (0.62 + ring * 0.26), 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        ctx.setLineDash([]);
        // Octagon eye
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
          const pr = rad * 0.28 * (1 + Math.sin(t * 7) * 0.06);
          if (i === 0) ctx.moveTo(Math.cos(a) * pr, Math.sin(a) * pr);
          else ctx.lineTo(Math.cos(a) * pr, Math.sin(a) * pr);
        }
        ctx.closePath();
        ctx.fillStyle = '#ff2a45';
        ctx.shadowColor = '#ff2a45';
        ctx.shadowBlur = 32;
        ctx.fill();
        ctx.restore();

        // Sliding steel hazard doors parting from center
        const openRatio = Math.min(1, Math.max(0, (t - 0.12) / 0.68));
        const doorEase = 1 - Math.pow(1 - openRatio, 3);
        const doorW = (w * 0.52) * (1 - doorEase * 0.86);
        if (doorW > 6) {
          ctx.fillStyle = 'rgba(20, 4, 8, 0.94)';
          ctx.fillRect(0, 0, doorW, h);
          ctx.fillRect(w - doorW, 0, doorW, h);
          // Red hazard stripes on door inner edges
          ctx.fillStyle = '#ef4444';
          for (let sy = -20; sy < h + 40; sy += 28) {
            ctx.beginPath();
            ctx.moveTo(doorW - 18, sy);
            ctx.lineTo(doorW, sy + 14);
            ctx.lineTo(doorW, sy + 26);
            ctx.lineTo(doorW - 18, sy + 12);
            ctx.closePath();
            ctx.fill();

            ctx.beginPath();
            ctx.moveTo(w - doorW + 18, sy);
            ctx.lineTo(w - doorW, sy + 14);
            ctx.lineTo(w - doorW, sy + 26);
            ctx.lineTo(w - doorW + 18, sy + 12);
            ctx.closePath();
            ctx.fill();
          }
        }
      } else if (target === 'venom') {
        // Pitch-black void with deep violet nebula center
        const bg = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(w, h) * 0.65);
        bg.addColorStop(0, '#2e1065');
        bg.addColorStop(0.45, '#090312');
        bg.addColorStop(1, '#020105');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Creeping purple symbiote tendrils from all 4 borders
        const tendrilCount = 18;
        ctx.lineCap = 'round';
        for (let i = 0; i < tendrilCount; i++) {
          const edge = i % 4;
          const pos = ((i * 0.27) % 0.86) + 0.07;
          let sx = 0;
          let sy = 0;
          if (edge === 0) {
            sx = pos * w;
            sy = 0;
          } else if (edge === 1) {
            sx = w;
            sy = pos * h;
          } else if (edge === 2) {
            sx = pos * w;
            sy = h;
          } else {
            sx = 0;
            sy = pos * h;
          }
          const reach = 0.34 + 0.14 * Math.sin(t * 2.2 + i);
          const ex = sx + (cx - sx) * reach;
          const ey = sy + (cy - sy) * reach;
          const mx = (sx + ex) / 2 + Math.sin(t * 3 + i * 2) * 42;
          const my = (sy + ey) / 2 + Math.cos(t * 2.6 + i) * 42;

          ctx.strokeStyle = i % 2 === 0 ? '#a855f7' : '#7c3aed';
          ctx.lineWidth = 4 + (i % 3) * 2.5;
          ctx.shadowColor = '#a855f7';
          ctx.shadowBlur = 18;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.quadraticCurveTo(mx, my, ex, ey);
          ctx.stroke();
        }
        ctx.shadowBlur = 0;

        // Piercing glowing white-violet Venom eyes
        const eyeScale = Math.min(1, progress * 1.9);
        ctx.save();
        ctx.translate(cx, cy - 58);
        ctx.scale(eyeScale, eyeScale);
        ctx.fillStyle = '#f5f3ff';
        ctx.shadowColor = '#c084fc';
        ctx.shadowBlur = 32;

        // Left eye
        ctx.beginPath();
        ctx.moveTo(-125, -44);
        ctx.quadraticCurveTo(-55, -22, -26, 28);
        ctx.quadraticCurveTo(-84, 30, -125, -44);
        ctx.closePath();
        ctx.fill();

        // Right eye
        ctx.beginPath();
        ctx.moveTo(125, -44);
        ctx.quadraticCurveTo(55, -22, 26, 28);
        ctx.quadraticCurveTo(84, 30, 125, -44);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else {
        // MYRA dreamy holographic blue & rose bloom
        const bg = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(w, h) * 0.72);
        bg.addColorStop(0, '#3b1d5e');
        bg.addColorStop(0.5, '#0c1633');
        bg.addColorStop(1, '#040817');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        for (const p of particles) {
          const px = p.x * w + Math.sin(t * 1.6 + p.phase) * 20;
          const py = ((p.y - t * p.vy * 1.3) % 1 + 1) % 1 * h;
          ctx.fillStyle =
            p.phase > Math.PI
              ? `rgba(125, 211, 252, ${0.35 + 0.4 * Math.sin(t * 3 + p.phase)})`
              : `rgba(244, 114, 182, ${0.35 + 0.4 * Math.sin(t * 3 + p.phase)})`;
          ctx.beginPath();
          ctx.arc(px, py, p.r * 1.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(render);
      }
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [target]);

  if (!switchState || !switchState.active || !target) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[80] flex flex-col items-center justify-center overflow-hidden"
      role="status"
      aria-live="polite"
    >
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      {/* Center cinematic typography per agent */}
      <div className="relative z-10 flex flex-col items-center text-center px-6">
        {target === 'friday' && (
          <div className="mt-28 flex flex-col items-center">
            <h2 className="text-5xl font-bold tracking-[0.28em] text-cyan-50 drop-shadow-[0_0_28px_rgba(34,211,238,0.85)] sm:text-6xl">
              FRIDAY
            </h2>
            <p className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium tracking-[0.24em] text-cyan-200 uppercase">
              <Check className="h-4 w-4 text-cyan-300" />
              Ready
            </p>
          </div>
        )}

        {target === 'jarvis' && (
          <div className="mt-32 flex flex-col items-center">
            <div className="mb-3 flex items-center gap-6 text-[10px] font-semibold tracking-[0.22em] text-amber-300/80 uppercase">
              <span>Link Secure</span>
              <span>·</span>
              <span>Pwr Nominal</span>
              <span>·</span>
              <span>Sys 100%</span>
            </div>
            <h2 className="text-5xl font-bold tracking-[0.32em] text-amber-50 drop-shadow-[0_0_30px_rgba(245,158,11,0.9)] sm:text-6xl">
              JARVIS
            </h2>
            <p className="mt-2.5 text-xs font-medium tracking-[0.32em] text-amber-300 uppercase">
              Online
            </p>
          </div>
        )}

        {target === 'ultron' && (
          <div className="mt-32 flex flex-col items-center">
            <h2 className="text-5xl font-black tracking-[0.24em] text-white drop-shadow-[0_0_34px_rgba(244,63,94,0.95)] sm:text-6xl">
              ULTRON
            </h2>
            <p className="mt-2.5 text-xs font-semibold tracking-[0.36em] text-rose-300 uppercase">
              Core Online
            </p>
          </div>
        )}

        {target === 'venom' && (
          <div className="mt-16 flex flex-col items-center">
            <p className="text-[11px] font-semibold tracking-[0.42em] text-purple-300 uppercase">
              Bonded
            </p>
            <h2 className="mt-1 text-5xl font-black tracking-[0.22em] text-white drop-shadow-[0_0_34px_rgba(168,85,247,0.95)] sm:text-7xl">
              VENOM
            </h2>
          </div>
        )}

        {target === 'myra' && (
          <div className="flex flex-col items-center">
            <div className="mb-4 flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br from-sky-400/25 via-purple-400/25 to-pink-400/35 shadow-[0_0_60px_rgba(244,114,182,0.55)]">
              <Heart className="h-12 w-12 animate-pulse fill-pink-300 text-pink-100 drop-shadow-[0_0_24px_rgba(244,114,182,0.9)]" />
            </div>
            <h2 className="text-5xl font-semibold tracking-[0.14em] text-white drop-shadow-[0_0_28px_rgba(125,211,252,0.85)] sm:text-6xl">
              MYRA
            </h2>
            <p className="mt-2 text-xs tracking-[0.24em] text-sky-200">
              Welcome back, Boss
            </p>
          </div>
        )}

        <p className="mt-4 max-w-md text-xs text-white/75">{switchState.message}</p>
      </div>
    </div>
  );
};
