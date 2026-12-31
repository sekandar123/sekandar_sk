import { useEffect, useRef, type CSSProperties } from 'react';
import type { AssistantState } from '../types/assistant';

export type RgbColorPreset =
  | 'rgb_cycle'
  | 'neon_blue'
  | 'cyan'
  | 'purple'
  | 'pink';

export interface RgbLightingSettings {
  enabled: boolean;
  colorPreset: RgbColorPreset;
  brightness: number; // 0.2 .. 1.0
  speed: number; // 0.4 .. 2.5
}

export const RGB_LIGHTING_STORAGE_KEY = 'myra_rgb_lighting_v1';

export const DEFAULT_RGB_LIGHTING_SETTINGS: RgbLightingSettings = {
  enabled: true,
  colorPreset: 'rgb_cycle',
  brightness: 0.8,
  speed: 1.0,
};

export const RGB_COLOR_PRESETS: ReadonlyArray<{
  id: RgbColorPreset;
  label: string;
  swatch: string;
  primary: string;
  secondary: string;
  tertiary: string;
  accent: string;
}> = [
  {
    id: 'rgb_cycle',
    label: 'RGB Flow',
    swatch:
      'linear-gradient(135deg, #2563eb 0%, #22d3ee 34%, #a855f7 68%, #ec4899 100%)',
    primary: '59, 130, 246', // Neon Blue
    secondary: '34, 211, 238', // Cyan
    tertiary: '168, 85, 247', // Purple
    accent: '236, 72, 153', // Pink
  },
  {
    id: 'neon_blue',
    label: 'Neon Blue',
    swatch: 'linear-gradient(135deg, #1d4ed8 0%, #3b82f6 55%, #38bdf8 100%)',
    primary: '37, 99, 235',
    secondary: '59, 130, 246',
    tertiary: '56, 189, 248',
    accent: '96, 165, 250',
  },
  {
    id: 'cyan',
    label: 'Cyan',
    swatch: 'linear-gradient(135deg, #0891b2 0%, #22d3ee 55%, #67e8f9 100%)',
    primary: '6, 182, 212',
    secondary: '34, 211, 238',
    tertiary: '56, 189, 248',
    accent: '103, 232, 249',
  },
  {
    id: 'purple',
    label: 'Purple',
    swatch: 'linear-gradient(135deg, #6d28d9 0%, #a855f7 55%, #c084fc 100%)',
    primary: '124, 58, 237',
    secondary: '168, 85, 247',
    tertiary: '192, 132, 252',
    accent: '139, 92, 246',
  },
  {
    id: 'pink',
    label: 'Pink',
    swatch: 'linear-gradient(135deg, #be185d 0%, #ec4899 55%, #f472b6 100%)',
    primary: '219, 39, 119',
    secondary: '236, 72, 153',
    tertiary: '244, 114, 182',
    accent: '192, 132, 252',
  },
];

export function loadRgbLightingSettings(): RgbLightingSettings {
  if (typeof window === 'undefined') return DEFAULT_RGB_LIGHTING_SETTINGS;
  try {
    const raw = window.localStorage.getItem(RGB_LIGHTING_STORAGE_KEY);
    if (!raw) return DEFAULT_RGB_LIGHTING_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<RgbLightingSettings>;
    const validPreset = RGB_COLOR_PRESETS.some((p) => p.id === parsed.colorPreset)
      ? (parsed.colorPreset as RgbColorPreset)
      : DEFAULT_RGB_LIGHTING_SETTINGS.colorPreset;
    return {
      enabled:
        typeof parsed.enabled === 'boolean'
          ? parsed.enabled
          : DEFAULT_RGB_LIGHTING_SETTINGS.enabled,
      colorPreset: validPreset,
      brightness:
        typeof parsed.brightness === 'number' && Number.isFinite(parsed.brightness)
          ? Math.max(0.2, Math.min(1.0, parsed.brightness))
          : DEFAULT_RGB_LIGHTING_SETTINGS.brightness,
      speed:
        typeof parsed.speed === 'number' && Number.isFinite(parsed.speed)
          ? Math.max(0.4, Math.min(2.5, parsed.speed))
          : DEFAULT_RGB_LIGHTING_SETTINGS.speed,
    };
  } catch {
    return DEFAULT_RGB_LIGHTING_SETTINGS;
  }
}

export function saveRgbLightingSettings(settings: RgbLightingSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(RGB_LIGHTING_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

interface LiveScreenRgbGlowProps {
  active: boolean;
  settings: RgbLightingSettings;
  assistantState: AssistantState;
  isThinking: boolean;
  getAudioPulse?: () => number;
}

/**
 * GPU-composited RGB LED ambient edge-lighting overlay for MYRA Live Screen mode.
 * Automatically activates when Live Screen starts and completely unmounts (0% CPU/GPU)
 * when Live Screen stops or lighting is turned off.
 * Positioned strictly underneath all interactive HUD controls (`z-[15]`, `pointer-events-none`)
 * so it never blocks buttons or covers MYRA's face.
 */
export function LiveScreenRgbGlow({
  active,
  settings,
  assistantState,
  isThinking,
  getAudioPulse,
}: LiveScreenRgbGlowProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const pulseFnRef = useRef(getAudioPulse);
  pulseFnRef.current = getAudioPulse;

  const shouldRender = active && settings.enabled;
  const preset =
    RGB_COLOR_PRESETS.find((p) => p.id === settings.colorPreset) ??
    RGB_COLOR_PRESETS[0];

  // Live activity sync: gently boosts perimeter glow with MYRA's speech/listening/thinking state.
  // Updates a single CSS custom property (`--myra-rgb-pulse`) directly on the DOM node (zero React re-renders).
  useEffect(() => {
    if (!shouldRender) return;
    const node = rootRef.current;
    if (!node) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      node.style.setProperty('--myra-rgb-pulse', '1');
      return;
    }

    let rafId = 0;
    let smoothed = 1.0;
    let lastUpdate = 0;

    const update = (now: number) => {
      // Throttled to ~24 Hz to stay ultra-light on Windows 10 laptops with 8GB RAM
      if (now - lastUpdate >= 42) {
        lastUpdate = now;
        const audioLevel = pulseFnRef.current ? pulseFnRef.current() : 0;
        const target =
          assistantState === 'speaking'
            ? 1.04 + Math.min(0.32, audioLevel * 0.42)
            : isThinking
              ? 1.08 + Math.sin(now * 0.006 * settings.speed) * 0.1
              : assistantState === 'listening'
                ? 0.96 + Math.min(0.22, audioLevel * 0.3)
                : 0.94 + Math.sin(now * 0.0018 * settings.speed) * 0.06;

        smoothed += (target - smoothed) * 0.28;
        node.style.setProperty('--myra-rgb-pulse', smoothed.toFixed(3));
      }
      rafId = window.requestAnimationFrame(update);
    };

    rafId = window.requestAnimationFrame(update);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [shouldRender, assistantState, isThinking, settings.speed]);

  if (!shouldRender) return null;

  const isSpeaking = assistantState === 'speaking';
  const activitySpeedBoost = isSpeaking ? 1.45 : isThinking ? 1.3 : 1.0;
  const effectiveSpeed = Math.max(0.35, settings.speed * activitySpeedBoost);

  const cycleDurationSec = Number((9.5 / effectiveSpeed).toFixed(2));
  const breatheDurationSec = Number((3.6 / effectiveSpeed).toFixed(2));

  const style = {
    '--rgb-c1': preset.primary,
    '--rgb-c2': preset.secondary,
    '--rgb-c3': preset.tertiary,
    '--rgb-c4': preset.accent,
    '--myra-rgb-brightness': settings.brightness.toFixed(2),
    '--myra-rgb-cycle-dur': `${cycleDurationSec}s`,
    '--myra-rgb-breathe-dur': `${breatheDurationSec}s`,
    '--myra-rgb-pulse': '1',
  } as CSSProperties;

  const isAnimatedCycle = settings.colorPreset === 'rgb_cycle';

  return (
    <div
      ref={rootRef}
      style={style}
      data-testid="myra-live-screen-rgb-glow"
      data-color-preset={settings.colorPreset}
      data-activity={isSpeaking ? 'speaking' : isThinking ? 'thinking' : assistantState}
      aria-hidden="true"
      className={`myra-rgb-root pointer-events-none fixed inset-0 z-[15] overflow-hidden ${
        isAnimatedCycle ? 'myra-rgb-cycle' : 'myra-rgb-static'
      }`}
    >
      {/* Layer 1: Soft ambient edge glow spilling inward from all 4 edges (center remains 100% clear) */}
      <div className="myra-rgb-ambient-top" />
      <div className="myra-rgb-ambient-bottom" />
      <div className="myra-rgb-ambient-left" />
      <div className="myra-rgb-ambient-right" />

      {/* Layer 2: Glossy gaming-room corner reflection blooms */}
      <div className="myra-rgb-corner myra-rgb-corner-tl" />
      <div className="myra-rgb-corner myra-rgb-corner-tr" />
      <div className="myra-rgb-corner myra-rgb-corner-bl" />
      <div className="myra-rgb-corner myra-rgb-corner-br" />

      {/* Layer 3: Crisp animated RGB LED perimeter tube hugging all 4 screen edges */}
      <div className="myra-rgb-tube-border" />
    </div>
  );
}
