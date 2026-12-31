import { useEffect, useRef } from 'react';
import type { MyraAssistant } from '../services/MyraAssistant';
import type { AssistantState } from '../types/assistant';

interface MyraHoloStageOverlayProps {
  assistant: MyraAssistant;
  state: AssistantState;
  isMuted: boolean;
  isSleeping: boolean;
  isWaking: boolean;
  /** True when user is on MYRA's main avatar stage (hides automatically in 3D Studio or specialist UIs). */
  visible: boolean;
}

interface HoloParticle {
  angle: number;
  radiusFrac: number;
  speed: number;
  size: number;
  alpha: number;
  hueMix: number; // 0 = electric blue, 1 = violet
  driftPhase: number;
}

/**
 * Lightweight, GPU-friendly futuristic holographic layer framing MYRA's existing Avatar1DStage.
 * Never obscures or replaces MYRA's face or identity — strictly adds cinematic dark depth,
 * glowing blue/purple outer circular AI core rings, subtle drifting holographic particles,
 * and a real-time voice waveform ribbon along the lower horizon.
 */
export function MyraHoloStageOverlay({
  assistant,
  state,
  isMuted,
  isSleeping,
  isWaking,
  visible,
}: MyraHoloStageOverlayProps) {
  const particleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(state);
  const mutedRef = useRef(isMuted);
  const sleepRef = useRef(isSleeping);
  const wakeRef = useRef(isWaking);

  stateRef.current = state;
  mutedRef.current = isMuted;
  sleepRef.current = isSleeping;
  wakeRef.current = isWaking;

  // Holographic particle ring canvas (completely halted when sleeping or hidden for low CPU/GPU)
  useEffect(() => {
    if (!visible || isSleeping) return;
    const canvas = particleCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const particleCount = window.innerWidth < 640 ? 24 : 42;
    const particles: HoloParticle[] = Array.from({ length: particleCount }, (_, i) => ({
      angle: (i / particleCount) * Math.PI * 2 + Math.random() * 0.4,
      radiusFrac: 0.34 + Math.random() * 0.24,
      speed: (Math.random() > 0.5 ? 1 : -1) * (0.0007 + Math.random() * 0.0014),
      size: 1.1 + Math.random() * 1.9,
      alpha: 0.22 + Math.random() * 0.46,
      hueMix: Math.random(),
      driftPhase: Math.random() * Math.PI * 2,
    }));

    let width = 1280;
    let height = 720;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = Math.max(320, window.innerWidth);
      height = Math.max(320, window.innerHeight);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const inputBins = new Uint8Array(64);
    const outputBins = new Uint8Array(64);
    let energySmooth = 0;
    let rafId = 0;
    let tick = 0;

    const frame = () => {
      ctx.clearRect(0, 0, width, height);
      if (sleepRef.current) return;

      const metrics = assistant.getVisualizerMetrics(inputBins, outputBins);
      const actState = stateRef.current;
      const targetEnergy =
        actState === 'speaking'
          ? metrics.outputEnergy
          : actState === 'listening' && !mutedRef.current
            ? metrics.inputEnergy
            : 0;
      energySmooth += (targetEnergy - energySmooth) * 0.16;
      tick += reducedMotion ? 0.004 : 0.016;

      const cx = width * 0.5;
      const cy = height * 0.43;
      const minDim = Math.min(width, height);
      const boost = 1 + energySmooth * 0.14 + (wakeRef.current ? 0.2 : 0);

      // Circular voice waveform halo framing MYRA without obstructing her face
      const speakingNow = actState === 'speaking';
      const listeningNow = actState === 'listening' && !mutedRef.current;
      const waveBars = 72;
      const ringRadius = minDim * 0.345 * (width > height ? 1.04 : 0.94);
      const bins = speakingNow ? outputBins : listeningNow ? inputBins : null;

      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 0; i < waveBars; i++) {
        const theta = (i / waveBars) * Math.PI * 2 - Math.PI / 2;
        const binIdx = Math.min(63, Math.floor((Math.abs((i % (waveBars / 2)) - waveBars / 4) / (waveBars / 4)) * 36));
        const raw = bins ? bins[binIdx] / 255 : 0;
        const ambientWave = (Math.sin(tick * 2.2 + i * 0.35) * 0.5 + 0.5) * 0.12;
        const amp = speakingNow
          ? 0.08 + raw * 0.95 + ambientWave * 0.4
          : listeningNow
            ? 0.06 + raw * 0.72 + ambientWave * 0.35
            : ambientWave * 0.5;
        const len = 3 + amp * (speakingNow ? 28 : listeningNow ? 22 : 10);
        const r0 = ringRadius;
        const r1 = ringRadius + len;
        const x0 = cx + Math.cos(theta) * r0;
        const y0 = cy + Math.sin(theta) * r0;
        const x1 = cx + Math.cos(theta) * r1;
        const y1 = cy + Math.sin(theta) * r1;

        const hueMix = Math.sin(theta) * 0.5 + 0.5;
        const cr = Math.round(34 + hueMix * 42);
        const cg = Math.round(211 - hueMix * 38);
        const cb = 248;
        const ca = speakingNow ? 0.78 : listeningNow ? 0.62 : 0.24;
        ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${ca})`;
        ctx.lineWidth = speakingNow ? 2.4 : 2.0;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
      ctx.restore();

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (!reducedMotion) {
          p.angle += p.speed * (1 + energySmooth * 2.2);
        }
        const wobble = Math.sin(tick * 1.4 + p.driftPhase) * 10;
        const r = minDim * p.radiusFrac * boost + wobble;
        const px = cx + Math.cos(p.angle) * r * (width > height ? 1.15 : 0.96);
        const py = cy + Math.sin(p.angle) * r * 0.88;

        const red = Math.round(34 + p.hueMix * 68); // cyan -> electric blue
        const green = Math.round(211 - p.hueMix * 42);
        const blue = 248;
        const a = Math.min(0.88, p.alpha * (0.72 + energySmooth * 0.65));

        ctx.fillStyle = `rgba(${red}, ${green}, ${blue}, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, p.size * (1 + energySmooth * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      ctx.clearRect(0, 0, width, height);
    };
  }, [assistant, visible, isSleeping]);

  // Real-time mirrored voice waveform ribbon along the bottom edge above dock
  useEffect(() => {
    if (!visible || isSleeping) return;
    const canvas = waveCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const inputBins = new Uint8Array(64);
    const outputBins = new Uint8Array(64);
    const bars = 44;
    const smoothBars = new Float32Array(bars);
    let phase = 0;
    let width = 480;
    let height = 42;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = Math.max(200, parent.clientWidth);
      height = 42;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    let rafId = 0;
    const frame = () => {
      ctx.clearRect(0, 0, width, height);
      if (sleepRef.current) return;

      assistant.getVisualizerMetrics(inputBins, outputBins);
      const actState = stateRef.current;
      const speaking = actState === 'speaking';
      const listening = actState === 'listening' && !mutedRef.current;
      const bins = speaking ? outputBins : listening ? inputBins : null;

      phase += speaking ? 0.14 : listening ? 0.08 : 0.025;
      const midY = height / 2;
      const step = width / bars;
      const barW = Math.max(2, step * 0.48);

      for (let i = 0; i < bars; i++) {
        // Mirror around center so waveform reads like a holographic voice core
        const distFromCenter = Math.abs(i - (bars - 1) / 2) / (bars / 2);
        const envelope = 1 - Math.pow(distFromCenter, 1.55);
        const binIdx = Math.min(bins ? bins.length - 1 : 0, Math.floor(distFromCenter * 38));
        const rawLevel = bins ? bins[binIdx] / 255 : 0;
        const idleRipple = (Math.sin(phase + i * 0.34) * 0.5 + 0.5) * 0.16;
        const target = speaking
          ? Math.max(0.08, rawLevel * 1.15 + idleRipple * 0.5) * envelope
          : listening
            ? Math.max(0.06, rawLevel * 0.95 + idleRipple * 0.4) * envelope
            : idleRipple * 0.55 * envelope;

        smoothBars[i] += (target - smoothBars[i]) * 0.24;
        const barH = Math.max(2, smoothBars[i] * (height - 6));
        const x = i * step + (step - barW) / 2;
        const y = midY - barH / 2;

        // Blue -> Violet gradient per bar
        const mix = distFromCenter;
        const r = Math.round(56 + mix * 104);
        const g = Math.round(196 - mix * 64);
        const b = 248;
        const alpha = speaking ? 0.85 : listening ? 0.78 : 0.34;
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha})`;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, barW / 2);
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      ctx.clearRect(0, 0, width, height);
    };
  }, [assistant, visible, isSleeping]);

  if (!visible) return null;

  const isSpeaking = state === 'speaking';
  const isListening = state === 'listening' && !isMuted;

  return (
    <div
      className={`pointer-events-none fixed inset-0 z-[6] overflow-hidden transition-opacity duration-500 ${
        isSleeping ? 'opacity-0' : 'opacity-100'
      }`}
      aria-hidden="true"
    >
      {/* Subtle dark cinematic edge framing keeping MYRA's face crystal-clear */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 68% 66% at 50% 42%, transparent 42%, rgba(5, 7, 17, 0.46) 78%, rgba(3, 5, 14, 0.82) 100%)',
        }}
      />

      {/* Ambient blue & purple outer halo around MYRA (compositor opacity only) */}
      <div
        className="absolute top-[43%] left-1/2 h-[min(78vw,640px)] w-[min(78vw,640px)] -translate-x-1/2 -translate-y-1/2 rounded-full transition-opacity duration-500"
        style={{
          opacity: isSpeaking ? 0.56 : isListening ? 0.46 : 0.28,
          background:
            'radial-gradient(circle, rgba(56,189,248,0.12) 0%, rgba(139,92,246,0.18) 44%, transparent 72%)',
        }}
      />

      {/* Concentric glowing blue & purple holographic circular core rings */}
      <div className="absolute top-[43%] left-1/2 h-[min(74vw,600px)] w-[min(74vw,600px)] -translate-x-1/2 -translate-y-1/2">
        <div
          className={`myra-holo-ring-outer absolute inset-0 rounded-full border border-sky-400/20 ${
            isSpeaking ? 'opacity-90' : isListening ? 'opacity-70' : 'opacity-45'
          }`}
          style={{
            borderTopColor: 'rgba(56, 189, 248, 0.65)',
            borderBottomColor: 'rgba(139, 92, 246, 0.45)',
            boxShadow: isSpeaking
              ? '0 0 28px rgba(56, 189, 248, 0.22)'
              : '0 0 14px rgba(56, 189, 248, 0.1)',
          }}
        />
        <div
          className={`myra-holo-ring-inner absolute inset-[10%] rounded-full border border-dashed border-violet-400/25 ${
            isSpeaking ? 'opacity-80' : isListening ? 'opacity-60' : 'opacity-35'
          }`}
        />
      </div>

      {/* Lightweight drifting holographic particles */}
      <canvas ref={particleCanvasRef} className="absolute inset-0 h-full w-full" />

      {/* Live mirrored voice waveform ribbon positioned cleanly above the bottom dock */}
      <div className="absolute bottom-[98px] left-1/2 w-[min(86vw,460px)] -translate-x-1/2 sm:bottom-[104px]">
        <canvas ref={waveCanvasRef} className="block h-[42px] w-full" />
      </div>
    </div>
  );
}
