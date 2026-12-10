import { useEffect, useState, type ChangeEvent } from 'react';
import {
  Camera,
  Cpu,
  Gauge,
  Globe2,
  Laptop,
  Loader2,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  ELEVENLABS_LEGACY_VOICE_ID,
  ELEVENLABS_MYRA_VOICE_ID,
  isElevenLabsVoiceName,
  type AmbientMood,
  type CameraPreset,
  type ConversationMode,
  type GraphicsQuality,
  type PersonalitySettings,
  type PreferredLanguage,
  type VoiceName,
} from '../types/assistant';

interface SettingsMenuProps {
  settings: PersonalitySettings;
  ambientMood: AmbientMood;
  conversationMode: ConversationMode;
  cameraPreset: CameraPreset;
  customModelName: string | null;
  customModelError: string | null;
  isLive: boolean;
  elevenLabsReady: boolean;
  elevenLabsError: string | null;
  accentTextClass: string;
  onChange: (partial: Partial<PersonalitySettings>) => void;
  onAmbientMoodChange: (mood: AmbientMood) => void;
  onConversationModeChange: (mode: ConversationMode) => void;
  onCameraPresetChange: (preset: CameraPreset) => void;
  onSelectCustomModel: (file: File) => void;
  onClearCustomModel: () => void;
  onOpenLaptopBridge: () => void;
  onOpenVoiceSettings: () => void;
  onPreviewVoice: () => Promise<void>;
  onReset: () => void;
  onClose: () => void;
}

const LANGUAGE_OPTIONS: Array<{
  id: PreferredLanguage;
  label: string;
  native: string;
}> = [
  { id: 'auto', label: 'Auto-Detect', native: 'EN / HI / BN' },
  { id: 'bn', label: 'Bengali', native: 'বাংলা' },
  { id: 'en', label: 'English', native: 'English' },
  { id: 'hi', label: 'Hindi', native: 'हिन्दी' },
];

const VOICE_OPTIONS: Array<{ id: VoiceName; label: string; tone: string }> = [
  {
    id: ELEVENLABS_MYRA_VOICE_ID,
    label: 'Myra ElevenLabs',
    tone: `ID: ${ELEVENLABS_MYRA_VOICE_ID}`,
  },
  {
    id: ELEVENLABS_LEGACY_VOICE_ID,
    label: 'Myra Classic',
    tone: `ID: ${ELEVENLABS_LEGACY_VOICE_ID}`,
  },
  { id: 'Zephyr', label: 'Zephyr', tone: 'Warm Expressive Female' },
  { id: 'Kore', label: 'Kore', tone: 'Clear Poised Female' },
  { id: 'Puck', label: 'Puck', tone: 'Lively & Playful' },
  { id: 'Charon', label: 'Charon', tone: 'Deep & Calm' },
  { id: 'Fenrir', label: 'Fenrir', tone: 'Warm Storyteller' },
];

const QUALITY_OPTIONS: Array<{
  id: GraphicsQuality;
  label: string;
  hint: string;
}> = [
  { id: 'auto', label: 'Auto', hint: 'Adapts to PC GPU' },
  { id: 'balanced', label: 'Balanced', hint: 'Best FPS on laptops' },
  { id: 'high', label: 'High', hint: 'Shadows + MSAA' },
];

const CAMERA_OPTIONS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'portrait', label: 'Portrait' },
  { id: 'fullbody', label: 'Full Body' },
  { id: 'closeup', label: 'Close-Up' },
  { id: 'threequarter', label: '3/4 Room' },
  { id: 'leftside', label: 'Left (Desk)' },
  { id: 'rightside', label: 'Right Side' },
  { id: 'back', label: 'Back (360°)' },
];

const MOOD_SWATCHES: Array<{ id: AmbientMood; label: string; swatch: string }> = [
  { id: 'cyan', label: 'Blue Cyan', swatch: 'bg-cyan-400' },
  { id: 'violet', label: 'Purple', swatch: 'bg-violet-400' },
  { id: 'rose', label: 'Rose', swatch: 'bg-rose-400' },
  { id: 'emerald', label: 'Emerald', swatch: 'bg-emerald-400' },
  { id: 'amber', label: 'Amber', swatch: 'bg-amber-400' },
];

function getWittinessDescriptor(value: number): string {
  if (value < 25) return 'Earnest & Direct';
  if (value < 55) return 'Lightly Playful';
  if (value < 80) return 'Quick-Witted';
  return 'Razor-Sharp & Sassy';
}

function getConfidenceDescriptor(value: number): string {
  if (value < 25) return 'Gentle & Tentative';
  if (value < 55) return 'Relaxed & Warm';
  if (value < 80) return 'Assured & Poised';
  return 'Bold & Assertive';
}

export function SettingsMenu({
  settings,
  ambientMood,
  conversationMode,
  cameraPreset,
  customModelName,
  customModelError,
  isLive,
  elevenLabsReady,
  elevenLabsError,
  accentTextClass,
  onChange,
  onAmbientMoodChange,
  onConversationModeChange,
  onCameraPresetChange,
  onSelectCustomModel,
  onClearCustomModel,
  onOpenLaptopBridge,
  onOpenVoiceSettings,
  onPreviewVoice,
  onReset,
  onClose,
}: SettingsMenuProps) {
  const [previewBusy, setPreviewBusy] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onSelectCustomModel(file);
    }
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/45"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="MYRA AI Settings"
        className="flex h-full w-full max-w-md flex-col border-l border-white/12 bg-[#080b16]/96 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <SlidersHorizontal
                className={`h-4 w-4 shrink-0 ${accentTextClass}`}
              />
              <h2 className="text-sm font-semibold text-white">
                MYRA AI Settings
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Voice, speed, volume, language &amp; 3D avatar
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {/* Language Selection */}
          <section className="rounded-2xl border border-white/10 bg-[#0d1222] p-4">
            <div className="flex items-center gap-2">
              <Globe2 className={`h-4 w-4 ${accentTextClass}`} />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Language (Bengali · English · Hindi)
              </h3>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {LANGUAGE_OPTIONS.map((lang) => {
                const selected = settings.preferredLanguage === lang.id;
                return (
                  <button
                    key={lang.id}
                    type="button"
                    onClick={() => onChange({ preferredLanguage: lang.id })}
                    className={`flex min-h-[44px] flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors ${
                      selected
                        ? 'border-cyan-400/50 bg-cyan-500/15 text-white'
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/20'
                    }`}
                  >
                    <span className="text-xs font-medium">{lang.label}</span>
                    <span className="text-[11px] text-slate-400">
                      {lang.native}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Voice Persona, Speed & Volume */}
          <section className="rounded-2xl border border-white/10 bg-[#0d1222] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Volume2 className={`h-4 w-4 ${accentTextClass}`} />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Voice Persona, Speed &amp; Volume
                </h3>
              </div>
              <button
                type="button"
                disabled={previewBusy}
                onClick={() => {
                  setPreviewBusy(true);
                  void onPreviewVoice().finally(() => setPreviewBusy(false));
                }}
                className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-2.5 text-[11px] font-medium text-cyan-100 transition-colors hover:bg-cyan-500/25 disabled:opacity-60"
              >
                {previewBusy ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Play className="h-3 w-3 fill-current" />
                )}
                <span>{previewBusy ? 'Speaking...' : 'Test Voice'}</span>
              </button>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {VOICE_OPTIONS.map((v) => {
                const selected = settings.voiceName === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => onChange({ voiceName: v.id })}
                    className={`flex min-h-[44px] flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors ${
                      selected
                        ? 'border-purple-400/50 bg-purple-500/15 text-white'
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/20'
                    }`}
                  >
                    <span className="text-xs font-medium">{v.label}</span>
                    <span className="max-w-full truncate text-[10px] text-slate-400">
                      {v.tone}
                    </span>
                  </button>
                );
              })}
            </div>
            {isElevenLabsVoiceName(settings.voiceName) && (
              <p
                className={`mt-2 text-[11px] leading-relaxed ${
                  elevenLabsError
                    ? 'text-amber-300'
                    : elevenLabsReady
                      ? 'text-emerald-300'
                      : 'text-amber-300'
                }`}
              >
                {elevenLabsError
                  ? `ElevenLabs (${settings.voiceName}): ${elevenLabsError} (Zephyr fallback active).`
                  : elevenLabsReady
                    ? `ElevenLabs voice ${settings.voiceName} active.`
                    : `Add ELEVENLABS_API_KEY in AI Studio Secrets for ElevenLabs voice ${settings.voiceName} (Zephyr fallback active).`}
              </p>
            )}
            {isLive && (
              <p className="mt-2 text-[11px] text-slate-400">
                Changing voice persona automatically reconnects live audio.
              </p>
            )}

            <div className="mt-4 space-y-4 border-t border-white/10 pt-4">
              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-white">Voice Volume</span>
                  <span className={`font-mono-tabular font-semibold ${accentTextClass}`}>
                    {settings.outputVolume}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={settings.outputVolume}
                  aria-label="Voice volume"
                  onChange={(e) =>
                    onChange({ outputVolume: Number(e.target.value) })
                  }
                  style={{
                    background: `linear-gradient(to right, rgba(56,189,248,0.85) 0%, rgba(56,189,248,0.85) ${settings.outputVolume}%, rgba(255,255,255,0.12) ${settings.outputVolume}%, rgba(255,255,255,0.12) 100%)`,
                  }}
                  className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-full accent-cyan-400"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-medium text-white">
                    <Gauge className="h-3.5 w-3.5 text-purple-300" />
                    <span>Speech Speed</span>
                  </span>
                  <span className={`font-mono-tabular font-semibold ${accentTextClass}`}>
                    {settings.voiceSpeed.toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.75}
                  max={1.35}
                  step={0.05}
                  value={settings.voiceSpeed}
                  aria-label="Speech speed"
                  onChange={(e) =>
                    onChange({ voiceSpeed: Number(e.target.value) })
                  }
                  style={{
                    background: `linear-gradient(to right, rgba(168,85,247,0.85) 0%, rgba(168,85,247,0.85) ${((settings.voiceSpeed - 0.75) / 0.6) * 100}%, rgba(255,255,255,0.12) ${((settings.voiceSpeed - 0.75) / 0.6) * 100}%, rgba(255,255,255,0.12) 100%)`,
                  }}
                  className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-full accent-purple-400"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-white">Voice Pitch</span>
                  <span className={`font-mono-tabular font-semibold ${accentTextClass}`}>
                    {settings.voicePitch.toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.75}
                  max={1.25}
                  step={0.05}
                  value={settings.voicePitch}
                  aria-label="Voice pitch"
                  onChange={(e) =>
                    onChange({ voicePitch: Number(e.target.value) })
                  }
                  style={{
                    background: `linear-gradient(to right, rgba(56,189,248,0.85) 0%, rgba(56,189,248,0.85) ${((settings.voicePitch - 0.75) / 0.5) * 100}%, rgba(255,255,255,0.12) ${((settings.voicePitch - 0.75) / 0.5) * 100}%, rgba(255,255,255,0.12) 100%)`,
                  }}
                  className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-full accent-cyan-400"
                />
              </div>

              <button
                type="button"
                onClick={onOpenVoiceSettings}
                className="flex min-h-[38px] w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-400/35 hover:text-white"
              >
                <span>Open Full Voice Tuning Panel (Tone Profile)</span>
                <span className={accentTextClass}>Open →</span>
              </button>
            </div>
          </section>

          {/* 3D Camera Views, Graphics Quality & Optional GLB Loader */}
          <section className="rounded-2xl border border-white/10 bg-[#0d1222] p-4">
            <div className="flex items-center gap-2">
              <Camera className={`h-4 w-4 ${accentTextClass}`} />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Camera View &amp; 3D Stage
              </h3>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2">
              {CAMERA_OPTIONS.map((cam) => {
                const selected = cameraPreset === cam.id;
                return (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => onCameraPresetChange(cam.id)}
                    className={`min-h-[40px] rounded-xl border px-2 text-xs font-medium transition-colors ${
                      selected
                        ? 'border-cyan-400/50 bg-cyan-500/15 text-white'
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/20'
                    }`}
                  >
                    {cam.label}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex items-center gap-2">
              <Cpu className={`h-3.5 w-3.5 ${accentTextClass}`} />
              <span className="text-xs font-medium text-slate-300">
                Graphics Quality
              </span>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {QUALITY_OPTIONS.map((q) => {
                const selected = settings.graphicsQuality === q.id;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => onChange({ graphicsQuality: q.id })}
                    className={`flex min-h-[44px] flex-col items-start justify-center rounded-xl border px-2.5 py-1.5 text-left transition-colors ${
                      selected
                        ? 'border-cyan-400/50 bg-cyan-500/15 text-white'
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/20'
                    }`}
                  >
                    <span className="text-xs font-medium">{q.label}</span>
                    <span className="text-[10px] text-slate-400">{q.hint}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-3">
              <span className="text-xs text-slate-300">Atmosphere Glow</span>
              <div className="flex items-center gap-2">
                {MOOD_SWATCHES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-label={m.label}
                    onClick={() => onAmbientMoodChange(m.id)}
                    className={`flex h-7 w-7 items-center justify-center rounded-full border transition-transform ${
                      ambientMood === m.id
                        ? 'scale-110 border-white'
                        : 'border-transparent opacity-75 hover:opacity-100'
                    }`}
                  >
                    <span className={`h-4 w-4 rounded-full ${m.swatch}`} />
                  </button>
                ))}
              </div>
            </div>

            {/* Optional Custom GLB Blendshape Model Loader */}
            <div className="mt-3 border-t border-white/10 pt-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-200">
                    3D Model (.glb / .gltf)
                  </p>
                  <p className="truncate text-[11px] text-slate-400">
                    {customModelName
                      ? `Loaded: ${customModelName}`
                      : 'Built-in 360° seated MYRA & personal room'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 text-[11px] font-medium text-slate-200 hover:bg-white/[0.1]">
                    <Upload className="h-3 w-3" />
                    <span>Load GLB</span>
                    <input
                      type="file"
                      accept=".glb,.gltf"
                      onChange={handleFileChange}
                      className="sr-only"
                    />
                  </label>
                  {customModelName && (
                    <button
                      type="button"
                      onClick={onClearCustomModel}
                      className="min-h-[34px] rounded-lg border border-rose-400/30 bg-rose-500/15 px-2 text-[11px] text-rose-200 hover:bg-rose-500/25"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>
              {customModelError && (
                <p className="mt-1.5 text-[11px] text-rose-300">
                  {customModelError}
                </p>
              )}
            </div>
          </section>

          {/* Conversation Initiative & Personality */}
          <section className="rounded-2xl border border-white/10 bg-[#0d1222] p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Personality &amp; Initiative
            </h3>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'passive', label: 'Passive' },
                  { id: 'natural', label: 'Natural' },
                  { id: 'proactive', label: 'Proactive' },
                ] as const
              ).map((m) => {
                const selected = conversationMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onConversationModeChange(m.id)}
                    className={`min-h-[38px] rounded-xl border px-2 text-xs font-medium transition-colors ${
                      selected
                        ? 'border-cyan-400/50 bg-cyan-500/15 text-white'
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/20'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex items-center justify-between gap-3">
              <label
                htmlFor="myra-wittiness-slider"
                className="text-xs font-medium text-white"
              >
                Wittiness · {getWittinessDescriptor(settings.wittiness)}
              </label>
              <span
                className={`font-mono-tabular text-xs font-semibold ${accentTextClass}`}
              >
                {settings.wittiness}%
              </span>
            </div>
            <input
              id="myra-wittiness-slider"
              type="range"
              min={0}
              max={100}
              step={1}
              value={settings.wittiness}
              aria-label="Wittiness level"
              onChange={(e) => onChange({ wittiness: Number(e.target.value) })}
              style={{
                background: `linear-gradient(to right, rgba(56,189,248,0.85) 0%, rgba(56,189,248,0.85) ${settings.wittiness}%, rgba(255,255,255,0.12) ${settings.wittiness}%, rgba(255,255,255,0.12) 100%)`,
              }}
              className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-full accent-cyan-400"
            />

            <div className="mt-4 flex items-center justify-between gap-3">
              <label
                htmlFor="myra-confidence-slider"
                className="text-xs font-medium text-white"
              >
                Confidence · {getConfidenceDescriptor(settings.confidence)}
              </label>
              <span
                className={`font-mono-tabular text-xs font-semibold ${accentTextClass}`}
              >
                {settings.confidence}%
              </span>
            </div>
            <input
              id="myra-confidence-slider"
              type="range"
              min={0}
              max={100}
              step={1}
              value={settings.confidence}
              aria-label="Confidence level"
              onChange={(e) => onChange({ confidence: Number(e.target.value) })}
              style={{
                background: `linear-gradient(to right, rgba(168,85,247,0.85) 0%, rgba(168,85,247,0.85) ${settings.confidence}%, rgba(255,255,255,0.12) ${settings.confidence}%, rgba(255,255,255,0.12) 100%)`,
              }}
              className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-full accent-purple-400"
            />
          </section>

          {/* Laptop Bridge Link */}
          <button
            type="button"
            onClick={onOpenLaptopBridge}
            className="flex w-full items-center justify-between rounded-2xl border border-white/10 bg-[#0d1222] px-4 py-3.5 text-left transition-colors hover:border-cyan-400/35"
          >
            <div className="flex items-center gap-3">
              <Laptop className={`h-4 w-4 ${accentTextClass}`} />
              <div>
                <p className="text-xs font-medium text-white">
                  Laptop Companion Bridge &amp; Screen Vision
                </p>
                <p className="text-[11px] text-slate-400">
                  Manage local Windows agent, apps, YouTube &amp; live screen
                </p>
              </div>
            </div>
            <Sparkles className="h-3.5 w-3.5 text-slate-400" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-white/10 px-5 py-4">
          <button
            type="button"
            onClick={onReset}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.08] hover:text-white whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Defaults</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-cyan-400/35 bg-cyan-500/20 px-4 text-xs font-medium text-cyan-100 transition-colors hover:bg-cyan-500/30 whitespace-nowrap"
          >
            Done
          </button>
        </div>
      </aside>
    </div>
  );
}
