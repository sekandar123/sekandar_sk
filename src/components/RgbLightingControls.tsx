import { Power, Sparkles } from 'lucide-react';
import {
  RGB_COLOR_PRESETS,
  type RgbLightingSettings,
} from './LiveScreenRgbGlow';

interface RgbLightingControlsProps {
  settings: RgbLightingSettings;
  liveScreenActive: boolean;
  onChange: (partial: Partial<RgbLightingSettings>) => void;
  compact?: boolean;
}

export function RgbLightingControls({
  settings,
  liveScreenActive,
  onChange,
  compact = false,
}: RgbLightingControlsProps) {
  const brightnessPct = Math.round(settings.brightness * 100);
  const speedLabel = `${settings.speed.toFixed(1)}x`;

  return (
    <div
      className={
        compact
          ? 'rounded-2xl border border-cyan-400/20 bg-[#0d1222] p-3.5'
          : 'mt-4 border-t border-white/10 pt-4'
      }
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-fuchsia-300" />
            <span className="text-xs font-semibold text-slate-200">
              Live Screen RGB Lighting
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {liveScreenActive
              ? settings.enabled
                ? 'Active around screen edges'
                : 'Paused by user'
              : 'Auto-turns ON when Live Screen starts'}
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={settings.enabled}
          aria-label="Toggle Live Screen RGB Lighting"
          onClick={() => onChange({ enabled: !settings.enabled })}
          className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-xl border px-3 text-[11px] font-semibold transition-colors ${
            settings.enabled
              ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100 hover:bg-cyan-500/30'
              : 'border-white/15 bg-white/[0.04] text-slate-300 hover:border-white/25 hover:text-white'
          }`}
        >
          <Power className="h-3 w-3" />
          <span>{settings.enabled ? 'ON' : 'OFF'}</span>
        </button>
      </div>

      {/* Color Presets */}
      <div className="mt-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-slate-300">Color</span>
          <span className="text-[11px] text-slate-400">
            {RGB_COLOR_PRESETS.find((p) => p.id === settings.colorPreset)?.label ??
              'RGB Flow'}
          </span>
        </div>
        <div className="mt-2 grid grid-cols-5 gap-1.5">
          {RGB_COLOR_PRESETS.map((preset) => {
            const selected = settings.colorPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-label={`RGB color ${preset.label}`}
                title={preset.label}
                onClick={() => onChange({ colorPreset: preset.id })}
                className={`flex flex-col items-center gap-1 rounded-xl border py-1.5 transition-all ${
                  selected
                    ? 'border-white/60 bg-white/10 text-white'
                    : 'border-white/10 bg-white/[0.02] text-slate-400 hover:border-white/25 hover:text-slate-200'
                }`}
              >
                <span
                  className={`h-4 w-4 rounded-full border border-white/25 ${
                    selected ? 'scale-110 shadow-[0_0_10px_rgba(34,211,238,0.6)]' : ''
                  }`}
                  style={{ background: preset.swatch }}
                />
                <span className="text-[9px] font-medium leading-none">
                  {preset.label.replace('Neon ', '').replace(' Flow', '')}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Brightness & Speed Sliders */}
      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="block">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-slate-300">Brightness</span>
            <span className="font-mono-tabular text-cyan-300">
              {brightnessPct}%
            </span>
          </div>
          <input
            type="range"
            min={20}
            max={100}
            step={5}
            value={brightnessPct}
            aria-label="RGB lighting brightness"
            onChange={(e) =>
              onChange({ brightness: Number(e.target.value) / 100 })
            }
            className="mt-1.5 h-1.5 w-full cursor-pointer accent-cyan-400"
          />
        </label>

        <label className="block">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-slate-300">Speed</span>
            <span className="font-mono-tabular text-fuchsia-300">
              {speedLabel}
            </span>
          </div>
          <input
            type="range"
            min={0.4}
            max={2.5}
            step={0.1}
            value={settings.speed}
            aria-label="RGB lighting animation speed"
            onChange={(e) => onChange({ speed: Number(e.target.value) })}
            className="mt-1.5 h-1.5 w-full cursor-pointer accent-fuchsia-400"
          />
        </label>
      </div>
    </div>
  );
}
