import React, { useEffect, useRef } from 'react';
import type { AgentConnectionState } from '../types/agents';

export type AgentCoreVariant =
  | 'friday_aurora_radar'
  | 'jarvis_gold_reactor'
  | 'ultron_crimson_eye'
  | 'venom_symbiote_web';

interface AgentVoiceCanvasProps {
  variant: AgentCoreVariant;
  status: AgentConnectionState;
  speaking: boolean;
  listening: boolean;
  getAudioLevel: () => number;
  className?: string;
}

/**
 * 4 completely distinct procedural HTML5 Canvas voice-reactive AI core visualizers.
 * Reacts smoothly in real-time to audio amplitude, speaking, listening, and thinking states.
 */
export const AgentVoiceCanvas: React.FC<AgentVoiceCanvasProps> = ({
  variant,
  status,
  speaking,
  listening,
  getAudioLevel,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const statusRef = useRef({ status, speaking, listening });
  statusRef.current = { status, speaking, listening };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let smoothLevel = 0;

    // Seed particles for orb / web
    const dots = Array.from({ length: 76 }, (_, i) => {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / 76);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      return { phi, theta, seed: Math.random() * Math.PI * 2 };
    });

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(180, Math.floor(rect.width));
      const h = Math.max(180, Math.floor(rect.height));
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { w, h };
    };

    const draw = (now: number) => {
      const { w, h } = resize();
      const cx = w / 2;
      const cy = h / 2;
      const minDim = Math.min(w, h);
      const t = reducedMotion ? 0 : now / 1000;
      const st = statusRef.current;
      const isThinking = st.status === 'thinking' || st.status === 'executing';
      const isSpeaking = st.speaking || st.status === 'speaking';
      const rawAudio = Math.min(1, Math.max(0, getAudioLevel() || 0));
      const targetLevel = isSpeaking
        ? Math.max(rawAudio, 0.28 + Math.abs(Math.sin(t * 7.5)) * 0.42)
        : st.listening
          ? Math.max(rawAudio * 0.9, 0.14 + Math.abs(Math.sin(t * 2.8)) * 0.1)
          : isThinking
            ? 0.24 + Math.abs(Math.sin(t * 4.5)) * 0.16
            : 0.05;

      smoothLevel += (targetLevel - smoothLevel) * 0.16;
      const pulse = 1 + smoothLevel * 0.22;

      ctx.clearRect(0, 0, w, h);

      if (variant === 'friday_aurora_radar') {
        const r = minDim * 0.34;
        // Soft cyan-blue aura
        const aura = ctx.createRadialGradient(cx, cy, 4, cx, cy, r * 1.45);
        aura.addColorStop(0, `rgba(34, 211, 238, ${0.26 + smoothLevel * 0.25})`);
        aura.addColorStop(0.55, 'rgba(14, 165, 233, 0.09)');
        aura.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = aura;
        ctx.fillRect(0, 0, w, h);

        // Voice-reactive radial waveform ring
        ctx.save();
        ctx.translate(cx, cy);
        const bars = 64;
        for (let i = 0; i < bars; i++) {
          const a = (i / bars) * Math.PI * 2 - Math.PI / 2;
          const amp =
            (Math.sin(i * 0.45 + t * (isSpeaking ? 8 : 2.5)) * 0.5 + 0.5) *
            (6 + smoothLevel * 28);
          const x1 = Math.cos(a) * (r * 0.72);
          const y1 = Math.sin(a) * (r * 0.72);
          const x2 = Math.cos(a) * (r * 0.72 + amp);
          const y2 = Math.sin(a) * (r * 0.72 + amp);
          ctx.strokeStyle =
            i % 2 === 0 ? 'rgba(34, 211, 238, 0.85)' : 'rgba(56, 189, 248, 0.65)';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }

        // Rotating radar sweep
        const sweepA = t * (isThinking ? 3.8 : 1.5);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, r * 1.15, sweepA - 0.65, sweepA);
        ctx.closePath();
        const sg = ctx.createRadialGradient(0, 0, 8, 0, 0, r * 1.15);
        sg.addColorStop(0, 'rgba(34, 211, 238, 0.04)');
        sg.addColorStop(1, 'rgba(34, 211, 238, 0.28)');
        ctx.fillStyle = sg;
        ctx.fill();

        // Outer precision rings
        ctx.strokeStyle = 'rgba(103, 232, 249, 0.48)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.15, 0, Math.PI * 2);
        ctx.stroke();

        ctx.setLineDash([12, 8]);
        ctx.rotate(-t * 0.5);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.96, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Glowing hexagon center
        ctx.scale(pulse * 0.96, pulse * 0.96);
        ctx.strokeStyle = '#67e8f9';
        ctx.fillStyle = 'rgba(6, 182, 212, 0.16)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const ha = (i / 6) * Math.PI * 2;
          const hx = Math.cos(ha) * r * 0.46;
          const hy = Math.sin(ha) * r * 0.46;
          if (i === 0) ctx.moveTo(hx, hy);
          else ctx.lineTo(hx, hy);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (variant === 'jarvis_gold_reactor') {
        const r = minDim * 0.35;
        const aura = ctx.createRadialGradient(cx, cy, 4, cx, cy, r * 1.5);
        aura.addColorStop(0, `rgba(251, 191, 36, ${0.32 + smoothLevel * 0.25})`);
        aura.addColorStop(0.5, 'rgba(217, 119, 6, 0.1)');
        aura.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = aura;
        ctx.fillRect(0, 0, w, h);

        ctx.save();
        ctx.translate(cx, cy);

        // 3D golden particle sphere
        const sphereR = r * 0.62 * pulse;
        for (const d of dots) {
          const x = Math.sin(d.phi) * Math.cos(d.theta + t * (isThinking ? 1.4 : 0.45));
          const y = Math.cos(d.phi);
          const z = Math.sin(d.phi) * Math.sin(d.theta + t * (isThinking ? 1.4 : 0.45));
          const scale = 0.6 + (z + 1) * 0.28;
          ctx.fillStyle = `rgba(253, 224, 71, ${0.22 + (z + 1) * 0.35})`;
          ctx.beginPath();
          ctx.arc(x * sphereR, y * sphereR, (1.4 + smoothLevel * 2.1) * scale, 0, Math.PI * 2);
          ctx.fill();
        }

        // Tilted orbital ellipse rings
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.52)';
        ctx.lineWidth = 1.6;
        for (let e = 0; e < 2; e++) {
          ctx.save();
          ctx.rotate(e === 0 ? 0.32 + t * 0.18 : -0.35 - t * 0.22);
          ctx.beginPath();
          ctx.ellipse(0, 0, r * 1.16, r * 0.46, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Concentric tick rings
        for (let k = 0; k < 3; k++) {
          ctx.save();
          ctx.rotate((k % 2 === 0 ? 1 : -1) * t * (0.35 + k * 0.22 + (isThinking ? 0.9 : 0)));
          ctx.strokeStyle = `rgba(251, 191, 36, ${0.78 - k * 0.18})`;
          ctx.lineWidth = k === 0 ? 3 : 1.5;
          ctx.setLineDash(k === 0 ? [34, 14] : k === 1 ? [5, 7] : [20, 12, 4, 12]);
          ctx.beginPath();
          ctx.arc(0, 0, r * (0.76 + k * 0.19), 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        ctx.setLineDash([]);

        // Audio-reactive perimeter ticks
        for (let i = 0; i < 48; i++) {
          const a = (i / 48) * Math.PI * 2;
          const len = 5 + (isSpeaking ? Math.abs(Math.sin(i * 0.6 + t * 11)) * 20 * smoothLevel : smoothLevel * 8);
          ctx.strokeStyle = 'rgba(254, 240, 138, 0.85)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * r * 1.02, Math.sin(a) * r * 1.02);
          ctx.lineTo(Math.cos(a) * (r * 1.02 + len), Math.sin(a) * (r * 1.02 + len));
          ctx.stroke();
        }
        ctx.restore();
      } else if (variant === 'ultron_crimson_eye') {
        const r = minDim * 0.34;
        const aura = ctx.createRadialGradient(cx, cy, 4, cx, cy, r * 1.48);
        aura.addColorStop(0, `rgba(244, 63, 94, ${0.35 + smoothLevel * 0.28})`);
        aura.addColorStop(0.5, 'rgba(159, 18, 57, 0.12)');
        aura.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = aura;
        ctx.fillRect(0, 0, w, h);

        ctx.save();
        ctx.translate(cx, cy);

        // Tactical crosshair axes
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.22)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-r * 1.35, 0);
        ctx.lineTo(r * 1.35, 0);
        ctx.moveTo(0, -r * 1.35);
        ctx.lineTo(0, r * 1.35);
        ctx.stroke();

        // Heavy segmented industrial armor rings
        for (let k = 0; k < 3; k++) {
          ctx.save();
          ctx.rotate((k % 2 === 0 ? 1 : -1) * t * (0.45 + k * 0.35 + (isThinking ? 1.4 : 0)));
          ctx.strokeStyle = k === 0 ? '#fb7185' : '#f43f5e';
          ctx.lineWidth = k === 1 ? 5 : 2.2;
          ctx.setLineDash(k === 1 ? [36, 20] : [18, 10]);
          ctx.beginPath();
          ctx.arc(0, 0, r * (0.68 + k * 0.22), 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        ctx.setLineDash([]);

        // Jagged voice-reactive power spikes
        const spikes = 36;
        ctx.strokeStyle = 'rgba(255, 62, 78, 0.85)';
        ctx.lineWidth = 2.4;
        for (let i = 0; i < spikes; i++) {
          const a = (i / spikes) * Math.PI * 2 + t * 0.25;
          const spk =
            4 +
            Math.pow(Math.abs(Math.sin(i * 0.9 + t * (isSpeaking ? 9 : 3))), 1.6) *
              (8 + smoothLevel * 32);
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95);
          ctx.lineTo(Math.cos(a) * (r * 0.95 + spk), Math.sin(a) * (r * 0.95 + spk));
          ctx.stroke();
        }

        // Pulsing crimson octagonal core eye
        ctx.scale(pulse, pulse);
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
          const pr = r * 0.42;
          if (i === 0) ctx.moveTo(Math.cos(a) * pr, Math.sin(a) * pr);
          else ctx.lineTo(Math.cos(a) * pr, Math.sin(a) * pr);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(225, 29, 72, 0.28)';
        ctx.strokeStyle = '#ff2a45';
        ctx.lineWidth = 2.6;
        ctx.shadowColor = '#ff2a45';
        ctx.shadowBlur = 24;
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else {
        // VENOM: Dark organic purple symbiote tendrils cradling a particle-web core
        const r = minDim * 0.34;
        const aura = ctx.createRadialGradient(cx, cy, 4, cx, cy, r * 1.55);
        aura.addColorStop(0, `rgba(168, 85, 247, ${0.32 + smoothLevel * 0.28})`);
        aura.addColorStop(0.5, 'rgba(88, 28, 135, 0.14)');
        aura.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = aura;
        ctx.fillRect(0, 0, w, h);

        ctx.save();
        ctx.translate(cx, cy);

        // Living organic symbiote tendrils reaching around the core
        const tendrils = 12;
        ctx.lineCap = 'round';
        for (let i = 0; i < tendrils; i++) {
          const baseA = (i / tendrils) * Math.PI * 2 + t * 0.12;
          const startR = r * 1.48;
          const endR = r * (0.68 + Math.sin(t * 2.6 + i) * 0.08 - smoothLevel * 0.1);
          const cpR = r * (1.05 + smoothLevel * 0.25);
          const wobble = Math.sin(t * (isSpeaking ? 6.5 : 2.1) + i * 1.7) * 0.28;

          ctx.strokeStyle = i % 2 === 0 ? 'rgba(192, 132, 252, 0.72)' : 'rgba(126, 34, 206, 0.85)';
          ctx.lineWidth = 2.6 + (i % 3) * 1.4;
          ctx.shadowColor = '#a855f7';
          ctx.shadowBlur = 14;
          ctx.beginPath();
          ctx.moveTo(Math.cos(baseA + 0.1) * startR, Math.sin(baseA + 0.1) * startR);
          ctx.quadraticCurveTo(
            Math.cos(baseA + wobble) * cpR,
            Math.sin(baseA + wobble) * cpR,
            Math.cos(baseA - wobble * 0.4) * endR,
            Math.sin(baseA - wobble * 0.4) * endR
          );
          ctx.stroke();
        }
        ctx.shadowBlur = 0;

        // Organic pulsing violet particle constellation sphere
        const sR = r * 0.72 * pulse;
        const projected: Array<{ x: number; y: number; z: number }> = [];
        for (const d of dots) {
          const x = Math.sin(d.phi) * Math.cos(d.theta + t * 0.52);
          const y = Math.cos(d.phi);
          const z = Math.sin(d.phi) * Math.sin(d.theta + t * 0.52);
          const wobbleR = sR * (1 + Math.sin(t * 4 + d.seed) * smoothLevel * 0.16);
          projected.push({ x: x * wobbleR, y: y * wobbleR, z });
        }

        // Subtle neural web links between close dots
        ctx.strokeStyle = `rgba(192, 132, 252, ${0.14 + smoothLevel * 0.18})`;
        ctx.lineWidth = 0.8;
        for (let i = 0; i < projected.length; i++) {
          const a = projected[i];
          if (a.z < -0.2) continue;
          for (let j = i + 1; j < projected.length; j += 3) {
            const b = projected[j];
            if (b.z < -0.2) continue;
            const dx = a.x - b.x;
            const dy = a.y - b.y;
            if (dx * dx + dy * dy < 1700) {
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();
            }
          }
        }

        for (const p of projected) {
          ctx.fillStyle =
            p.z > 0.35
              ? 'rgba(243, 232, 255, 0.92)'
              : `rgba(168, 85, 247, ${0.28 + (p.z + 1) * 0.25})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, (1.4 + smoothLevel * 2.2) * (0.65 + (p.z + 1) * 0.22), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [variant, getAudioLevel]);

  return (
    <canvas
      ref={canvasRef}
      className={`pointer-events-none h-full w-full ${className}`}
      aria-hidden="true"
    />
  );
};
