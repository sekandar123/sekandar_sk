import { useEffect, useState } from 'react';
import {
  Box,
  Brain,
  Camera,
  Code2,
  Cpu,
  Gauge,
  Globe2,
  Hand,
  Laptop,
  Loader2,
  MapPin,
  MessageCircle,
  Mic,
  Phone,
  Play,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import {
  ELEVENLABS_LEGACY_VOICE_ID,
  ELEVENLABS_MYRA_VOICE_ID,
  ELEVENLABS_SWEET_PRESETS,
  isElevenLabsVoiceName,
  type AmbientMood,
  type CameraPreset,
  type ConversationMode,
  type ElevenLabsAccountStatus,
  type GraphicsQuality,
  type PersonalitySettings,
  type PreferredLanguage,
  type StageViewMode,
  type VoiceName,
} from '../types/assistant';
import type { RgbLightingSettings } from './LiveScreenRgbGlow';
import { RgbLightingControls } from './RgbLightingControls';

interface SettingsMenuProps {
  settings: PersonalitySettings;
  ambientMood: AmbientMood;
  conversationMode: ConversationMode;
  cameraPreset: CameraPreset;
  isLive: boolean;
  elevenLabsReady: boolean;
  elevenLabsError: string | null;
  elevenLabsStatus: ElevenLabsAccountStatus | null;
  accentTextClass: string;
  gestureControlEnabled: boolean;
  voiceControlEnabled: boolean;
  cameraActive: boolean;
  stageMode: StageViewMode;
  laptopConnected: boolean;
  memoryCount: number;
  rgbSettings: RgbLightingSettings;
  liveScreenActive: boolean;
  onChange: (partial: Partial<PersonalitySettings>) => void;
  onRgbSettingsChange: (partial: Partial<RgbLightingSettings>) => void;
  onAmbientMoodChange: (mood: AmbientMood) => void;
  onConversationModeChange: (mode: ConversationMode) => void;
  onCameraPresetChange: (preset: CameraPreset) => void;
  onToggleGestureControl: () => void;
  onToggleVoiceControl: () => void;
  onToggleCamera: () => void;
  onOpenDualControl: () => void;
  onOpen3DStudio: () => void;
  onOpenGoogleMaps: () => void;
  onOpenVsCodeStudio: () => void;
  onOpenWhatsapp: () => void;
  onOpenPhone: () => void;
  onOpenLaptopBridge: () => void;
  onOpenMemoryDashboard: () => void;
  onOpenVoiceSettings: () => void;
  onPreviewVoice: () => Promise<void>;
  onRefreshElevenLabs: () => Promise<unknown>;
  onReset: () => void;
  onClose: () => void;
}

type SettingsTabNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

const SETTINGS_TABS: ReadonlyArray<{
  num: SettingsTabNumber;
  label: string;
  subtitle: string;
}> = [
  { num: 1, label: 'Language', subtitle: 'Bengali · EN · HI' },
  { num: 2, label: 'Voice & Audio', subtitle: 'Sweet tone & speed' },
  { num: 3, label: 'Photo & Mood', subtitle: 'Framing & glow' },
  { num: 4, label: 'Personality', subtitle: 'Initiative & wit' },
  { num: 5, label: 'Hand & 3D', subtitle: 'Gestures & 3D stage' },
  { num: 6, label: 'VS Code Studio', subtitle: 'App & web builder' },
  { num: 7, label: 'Memory Vault', subtitle: 'Long-term recall' },
  { num: 8, label: 'Devices & Calls', subtitle: 'Laptop · WA · Phone' },
];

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
  ...ELEVENLABS_SWEET_PRESETS.slice(0, 2).map((v) => ({
    id: v.id,
    label: v.name,
    tone: v.hint,
  })),
  {
    id: ELEVENLABS_MYRA_VOICE_ID,
    label: 'Myra Custom ID',
    tone: `Paid/Library: ${ELEVENLABS_MYRA_VOICE_ID}`,
  },
  {
    id: ELEVENLABS_LEGACY_VOICE_ID,
    label: 'Myra Classic ID',
    tone: `Paid/Library: ${ELEVENLABS_LEGACY_VOICE_ID}`,
  },
  { id: 'Zephyr', label: 'Zephyr', tone: 'Warm Expressive Female' },
  { id: 'Kore', label: 'Kore', tone: 'Clear Poised Female' },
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
  { id: 'fullbody', label: 'Full Room' },
  { id: 'closeup', label: 'Close-Up' },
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
  isLive,
  elevenLabsReady,
  elevenLabsError,
  elevenLabsStatus,
  accentTextClass,
  gestureControlEnabled,
  voiceControlEnabled,
  cameraActive,
  stageMode,
  laptopConnected,
  memoryCount,
  rgbSettings,
  liveScreenActive,
  onChange,
  onRgbSettingsChange,
  onAmbientMoodChange,
  onConversationModeChange,
  onCameraPresetChange,
  onToggleGestureControl,
  onToggleVoiceControl,
  onToggleCamera,
  onOpenDualControl,
  onOpen3DStudio,
  onOpenGoogleMaps,
  onOpenVsCodeStudio,
  onOpenWhatsapp,
  onOpenPhone,
  onOpenLaptopBridge,
  onOpenMemoryDashboard,
  onOpenVoiceSettings,
  onPreviewVoice,
  onRefreshElevenLabs,
  onReset,
  onClose,
}: SettingsMenuProps) {
  const [activeTab, setActiveTab] = useState<SettingsTabNumber>(1);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [refreshBusy, setRefreshBusy] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/50"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="MYRA AI Settings"
        className="flex h-full w-full max-w-2xl flex-col border-l border-white/12 bg-[#080b16]/96 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <SlidersHorizontal
                className={`h-4 w-4 shrink-0 ${accentTextClass}`}
              />
              <h2 className="text-sm font-semibold text-white">
                MYRA AI Settings (1 – 8)
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Select any tab 1 to 8 from top to bottom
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

        {/* Main Split Layout: Top-to-Bottom 1..8 Numbered Clickable Tabs + Active Setting Panel */}
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          {/* Numbered Tabs 1..8 (Top to Bottom) */}
          <nav
            role="tablist"
            aria-label="MYRA Settings Sections 1 to 8"
            aria-orientation="vertical"
            className="flex w-full shrink-0 flex-col gap-1.5 overflow-y-auto border-b border-white/10 bg-[#060913] p-3 sm:w-56 sm:border-r sm:border-b-0"
          >
            {SETTINGS_TABS.map((tab) => {
              const selected = activeTab === tab.num;
              return (
                <button
                  key={tab.num}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.num)}
                  className={`flex min-h-[46px] w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                    selected
                      ? 'border-cyan-400/55 bg-cyan-500/18 text-white shadow-sm'
                      : 'border-white/8 bg-white/[0.02] text-slate-300 hover:border-white/20 hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  <span
                    className={`font-mono-tabular flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                      selected
                        ? 'bg-cyan-400 text-slate-950'
                        : 'bg-white/[0.08] text-slate-200'
                    }`}
                  >
                    {tab.num}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold">{tab.label}</p>
                    <p className="truncate text-[10px] text-slate-400">
                      {tab.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </nav>

          {/* Active Tab Content */}
          <div
            role="tabpanel"
            aria-label={`Setting ${activeTab}`}
            className="flex-1 space-y-4 overflow-y-auto p-5"
          >
            {/* Tab 1: Language */}
            {activeTab === 1 && (
              <section className="rounded-2xl border border-white/10 bg-[#0d1222] p-4">
                <div className="flex items-center gap-2">
                  <span className="font-mono-tabular flex h-6 w-6 items-center justify-center rounded-md bg-cyan-500/20 text-xs font-bold text-cyan-200">
                    1
                  </span>
                  <Globe2 className={`h-4 w-4 ${accentTextClass}`} />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                    Language (Bengali · English · Hindi)
                  </h3>
                </div>
                <p className="mt-1.5 text-xs text-slate-400">
                  Choose MYRA&apos;s primary conversation and voice language.
                </p>
                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  {LANGUAGE_OPTIONS.map((lang) => {
                    const selected = settings.preferredLanguage === lang.id;
                    return (
                      <button
                        key={lang.id}
                        type="button"
                        onClick={() => onChange({ preferredLanguage: lang.id })}
                        className={`flex min-h-[52px] flex-col items-start justify-center rounded-xl border px-3.5 py-2 text-left transition-colors ${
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
            )}

            {/* Tab 2: Voice Persona, Speed & Volume */}
            {activeTab === 2 && (
              <section className="rounded-2xl border border-white/10 bg-[#0d1222] p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular flex h-6 w-6 items-center justify-center rounded-md bg-cyan-500/20 text-xs font-bold text-cyan-200">
                      2
                    </span>
                    <Volume2 className={`h-4 w-4 ${accentTextClass}`} />
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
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
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-3 text-[11px] font-medium text-cyan-100 transition-colors hover:bg-cyan-500/25 disabled:opacity-60 whitespace-nowrap"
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
                        className={`flex min-h-[46px] flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors ${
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
                  <div className="mt-2.5 flex items-start justify-between gap-2 rounded-xl border border-white/10 bg-[#050711] px-3 py-2">
                    <p
                      className={`text-[11px] leading-relaxed ${
                        elevenLabsError
                          ? 'text-amber-300'
                          : elevenLabsReady
                            ? 'text-emerald-300'
                            : 'text-amber-300'
                      }`}
                    >
                      {elevenLabsError
                        ? `ElevenLabs: ${elevenLabsError}`
                        : elevenLabsStatus?.statusMessage ||
                          (elevenLabsReady
                            ? `ElevenLabs voice ${settings.voiceName} active.`
                            : `Update ELEVENLABS_API_KEY in AI Studio Secrets for ElevenLabs voice ${settings.voiceName}.`)}
                    </p>
                    <button
                      type="button"
                      disabled={refreshBusy}
                      onClick={() => {
                        setRefreshBusy(true);
                        void onRefreshElevenLabs().finally(() =>
                          setRefreshBusy(false)
                        );
                      }}
                      title="Refresh ElevenLabs API status"
                      className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-lg border border-white/12 bg-white/[0.04] px-2 text-[10px] font-medium text-slate-200 hover:border-cyan-400/40 whitespace-nowrap"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${refreshBusy ? 'animate-spin' : ''}`}
                      />
                      <span>Refresh</span>
                    </button>
                  </div>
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
                      <span
                        className={`font-mono-tabular font-semibold ${accentTextClass}`}
                      >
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
                      <span
                        className={`font-mono-tabular font-semibold ${accentTextClass}`}
                      >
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
                      <span
                        className={`font-mono-tabular font-semibold ${accentTextClass}`}
                      >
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
                    className="flex min-h-[42px] w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-400/35 hover:text-white"
                  >
                    <span>Open Full Voice Tuning &amp; Voice Lock Panel</span>
                    <span className={accentTextClass}>Open →</span>
                  </button>
                </div>
              </section>
            )}

            {/* Tab 3: Photo Framing, Graphics & Mood */}
            {activeTab === 3 && (
              <section className="rounded-2xl border border-white/10 bg-[#0d1222] p-4">
                <div className="flex items-center gap-2">
                  <span className="font-mono-tabular flex h-6 w-6 items-center justify-center rounded-md bg-cyan-500/20 text-xs font-bold text-cyan-200">
                    3
                  </span>
                  <Camera className={`h-4 w-4 ${accentTextClass}`} />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                    Photo Framing, Graphics &amp; Mood
                  </h3>
                </div>

                <p className="mt-3 text-xs font-medium text-slate-300">
                  Avatar Framing
                </p>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {CAMERA_OPTIONS.map((cam) => {
                    const selected = cameraPreset === cam.id;
                    return (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() => onCameraPresetChange(cam.id)}
                        className={`min-h-[42px] rounded-xl border px-2 text-xs font-medium transition-colors ${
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
                        className={`flex min-h-[46px] flex-col items-start justify-center rounded-xl border px-2.5 py-1.5 text-left transition-colors ${
                          selected
                            ? 'border-cyan-400/50 bg-cyan-500/15 text-white'
                            : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/20'
                        }`}
                      >
                        <span className="text-xs font-medium">{q.label}</span>
                        <span className="text-[10px] text-slate-400">
                          {q.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-4">
                  <span className="text-xs font-medium text-slate-300">
                    Atmosphere Glow
                  </span>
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

                <RgbLightingControls
                  settings={rgbSettings}
                  liveScreenActive={liveScreenActive}
                  onChange={onRgbSettingsChange}
                />
              </section>
            )}

            {/* Tab 4: Personality & Initiative */}
            {activeTab === 4 && (
              <section className="rounded-2xl border border-white/10 bg-[#0d1222] p-4">
                <div className="flex items-center gap-2">
                  <span className="font-mono-tabular flex h-6 w-6 items-center justify-center rounded-md bg-cyan-500/20 text-xs font-bold text-cyan-200">
                    4
                  </span>
                  <Sparkles className={`h-4 w-4 ${accentTextClass}`} />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                    Personality &amp; Initiative
                  </h3>
                </div>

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
                        className={`min-h-[42px] rounded-xl border px-2 text-xs font-medium transition-colors ${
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
            )}

            {/* Tab 5: Hand Gesture Control & 3D Studio */}
            {activeTab === 5 && (
              <section className="rounded-2xl border border-white/10 bg-[#0d1222] p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <span className="font-mono-tabular flex h-6 w-6 items-center justify-center rounded-md bg-cyan-500/20 text-xs font-bold text-cyan-200">
                    5
                  </span>
                  <Hand className={`h-4 w-4 ${accentTextClass}`} />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                    Hand Gesture, Voice &amp; 3D Animation Control
                  </h3>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={onToggleCamera}
                    className={`flex min-h-[46px] items-center justify-between rounded-xl border px-3.5 text-xs font-medium transition-colors ${
                      cameraActive
                        ? 'border-emerald-400/50 bg-emerald-500/18 text-emerald-100'
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Video className="h-4 w-4" />
                      <span>Webcam</span>
                    </span>
                    <span>{cameraActive ? 'ON' : 'OFF'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleGestureControl}
                    className={`flex min-h-[46px] items-center justify-between rounded-xl border px-3.5 text-xs font-medium transition-colors ${
                      gestureControlEnabled
                        ? 'border-emerald-400/50 bg-emerald-500/18 text-emerald-100'
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Hand className="h-4 w-4" />
                      <span>Hand Gestures</span>
                    </span>
                    <span>{gestureControlEnabled ? 'ON' : 'OFF'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleVoiceControl}
                    className={`flex min-h-[46px] items-center justify-between rounded-xl border px-3.5 text-xs font-medium transition-colors ${
                      voiceControlEnabled
                        ? 'border-cyan-400/50 bg-cyan-500/18 text-cyan-100'
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Mic className="h-4 w-4" />
                      <span>Voice Commands</span>
                    </span>
                    <span>{voiceControlEnabled ? 'ON' : 'OFF'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onOpen3DStudio}
                    className={`flex min-h-[46px] items-center justify-between rounded-xl border px-3.5 text-xs font-medium transition-colors ${
                      stageMode === '3d_studio'
                        ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100'
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-cyan-400/40'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Box className="h-4 w-4 text-cyan-300" />
                      <span>3D Animation Stage</span>
                    </span>
                    <span>{stageMode === '3d_studio' ? 'Active' : 'Open'}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onOpenGoogleMaps}
                  className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-3.5 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/25"
                >
                  <span className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-cyan-300" />
                    <span>Open Google Maps Gesture Dashboard</span>
                  </span>
                  <span>Launch →</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenDualControl}
                  className="flex min-h-[42px] w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-xs font-medium text-slate-200 hover:border-cyan-400/35 hover:text-white"
                >
                  <span>Open Full Dual Control Dashboard (7 Gestures)</span>
                  <span className={accentTextClass}>Open →</span>
                </button>
              </section>
            )}

            {/* Tab 6: VS Code Autonomous App & Web Designer */}
            {activeTab === 6 && (
              <section className="rounded-2xl border border-white/10 bg-[#0d1222] p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <span className="font-mono-tabular flex h-6 w-6 items-center justify-center rounded-md bg-cyan-500/20 text-xs font-bold text-cyan-200">
                    6
                  </span>
                  <Code2 className="h-4 w-4 text-emerald-300" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                    VS Code App &amp; Website Studio
                  </h3>
                </div>
                <p className="text-xs leading-relaxed text-slate-400">
                  Let MYRA autonomously design multi-file websites and web apps,
                  preview them live in your browser, save them to Desktop, and
                  launch VS Code automatically.
                </p>
                <button
                  type="button"
                  onClick={onOpenVsCodeStudio}
                  className="flex min-h-[46px] w-full items-center justify-between rounded-xl border border-emerald-400/45 bg-emerald-500/18 px-4 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/28"
                >
                  <span className="flex items-center gap-2">
                    <Code2 className="h-4 w-4" />
                    <span>Open MYRA VS Code Studio</span>
                  </span>
                  <span>Launch →</span>
                </button>
              </section>
            )}

            {/* Tab 7: Long-Term Memory Vault */}
            {activeTab === 7 && (
              <section className="rounded-2xl border border-white/10 bg-[#0d1222] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular flex h-6 w-6 items-center justify-center rounded-md bg-cyan-500/20 text-xs font-bold text-cyan-200">
                      7
                    </span>
                    <Brain className={`h-4 w-4 ${accentTextClass}`} />
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                      Long-Term Memory Vault
                    </h3>
                  </div>
                  <span className="font-mono-tabular rounded-lg bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-200">
                    {memoryCount} saved
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-slate-400">
                  View, edit, search, or delete your saved food, clothing, color,
                  routine, and personal preference memories synced with Firebase.
                </p>
                <button
                  type="button"
                  onClick={onOpenMemoryDashboard}
                  className="flex min-h-[46px] w-full items-center justify-between rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-4 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/25"
                >
                  <span className="flex items-center gap-2">
                    <Brain className="h-4 w-4" />
                    <span>Open Memory Vault</span>
                  </span>
                  <span>Open →</span>
                </button>
              </section>
            )}

            {/* Tab 8: Laptop Bridge, WhatsApp & Phone */}
            {activeTab === 8 && (
              <section className="rounded-2xl border border-white/10 bg-[#0d1222] p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <span className="font-mono-tabular flex h-6 w-6 items-center justify-center rounded-md bg-cyan-500/20 text-xs font-bold text-cyan-200">
                    8
                  </span>
                  <Laptop className={`h-4 w-4 ${accentTextClass}`} />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                    Laptop Bridge, WhatsApp &amp; AI Phone
                  </h3>
                </div>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={onOpenLaptopBridge}
                    className="flex min-h-[48px] w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-left hover:border-cyan-400/40"
                  >
                    <div className="flex items-center gap-2.5">
                      <Laptop className={`h-4 w-4 ${accentTextClass}`} />
                      <div>
                        <p className="text-xs font-semibold text-white">
                          Laptop Companion Bridge &amp; Automation
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {laptopConnected
                            ? 'Connected · Apps, Files, Terminal & Screen Ready'
                            : 'Disconnected · Setup local Windows agent'}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-medium text-cyan-300">
                      Open →
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenWhatsapp}
                    className="flex min-h-[48px] w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-left hover:border-emerald-400/40"
                  >
                    <div className="flex items-center gap-2.5">
                      <MessageCircle className="h-4 w-4 text-emerald-300" />
                      <div>
                        <p className="text-xs font-semibold text-white">
                          Personal WhatsApp &amp; Auto-Reply
                        </p>
                        <p className="text-[11px] text-slate-400">
                          Link WhatsApp QR, send SMS autonomously &amp; view chats
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-medium text-emerald-300">
                      Open →
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenPhone}
                    className="flex min-h-[48px] w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-left hover:border-cyan-400/40"
                  >
                    <div className="flex items-center gap-2.5">
                      <Phone className="h-4 w-4 text-cyan-300" />
                      <div>
                        <p className="text-xs font-semibold text-white">
                          Two-Way AI Phone Calling
                        </p>
                        <p className="text-[11px] text-slate-400">
                          Call my phone &amp; manage live Exotel call status
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-medium text-cyan-300">
                      Open →
                    </span>
                  </button>
                </div>
              </section>
            )}
          </div>
        </div>

        {/* Footer */}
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
