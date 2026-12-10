import { useEffect, useState } from 'react';
import {
  AudioLines,
  Gauge,
  Loader2,
  Play,
  RotateCcw,
  Sliders,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  ELEVENLABS_LEGACY_VOICE_ID,
  ELEVENLABS_MYRA_VOICE_ID,
  isElevenLabsVoiceName,
  type PersonalitySettings,
  type VoiceName,
  type VoiceToneProfile,
} from '../types/assistant';

interface VoiceSettingsPanelProps {
  settings: PersonalitySettings;
  isSpeakerMuted: boolean;
  isSpeaking: boolean;
  isLive: boolean;
  elevenLabsReady: boolean;
  elevenLabsError: string | null;
  accentTextClass: string;
  onChange: (partial: Partial<PersonalitySettings>) => void;
  onToggleSpeakerMute: () => void;
  onPreviewVoice: () => Promise<void>;
  onStopSpeaking: () => void;
  onResetVoice: () => void;
  onClose: () => void;
}

const VOICE_PROFILES: Array<{
  id: VoiceName;
  label: string;
  character: string;
}> = [
  {
    id: ELEVENLABS_MYRA_VOICE_ID,
    label: 'Myra ElevenLabs',
    character: `Custom ID: ${ELEVENLABS_MYRA_VOICE_ID}`,
  },
  {
    id: ELEVENLABS_LEGACY_VOICE_ID,
    label: 'Myra Classic',
    character: `Custom ID: ${ELEVENLABS_LEGACY_VOICE_ID}`,
  },
  { id: 'Zephyr', label: 'Zephyr', character: 'Smooth Female · Gemini' },
  { id: 'Kore', label: 'Kore', character: 'Clear Studio Female' },
  { id: 'Charon', label: 'Charon', character: 'Calm Lower Register' },
  { id: 'Puck', label: 'Puck', character: 'Crisp & Energetic' },
  { id: 'Fenrir', label: 'Fenrir', character: 'Steady Narrative' },
];

const TONE_STYLES: Array<{
  id: VoiceToneProfile;
  label: string;
  description: string;
}> = [
  {
    id: 'balanced-ai',
    label: 'Balanced AI',
    description: 'Natural, composed & steady without exaggerated human quirks',
  },
  {
    id: 'crisp-synthetic',
    label: 'Crisp Synthetic',
    description: 'Clean precision articulation & poised virtual-assistant tone',
  },
  {
    id: 'calm-studio',
    label: 'Calm Studio',
    description: 'Measured, soft-edged studio delivery with minimal inflection',
  },
  {
    id: 'warm-companion',
    label: 'Warm Companion',
    description: 'Friendly conversational flow with gentler emotional lift',
  },
];

function getPitchDescriptor(pitch: number): string {
  if (pitch <= 0.85) return 'Deep Register';
  if (pitch < 0.96) return 'Calm Lower';
  if (pitch <= 1.04) return 'Balanced Natural';
  if (pitch <= 1.14) return 'Clear Bright';
  return 'High Bright';
}

function getRateDescriptor(rate: number): string {
  if (rate <= 0.85) return 'Slow & Deliberate';
  if (rate < 0.96) return 'Measured';
  if (rate <= 1.05) return 'Natural Pace';
  if (rate <= 1.2) return 'Brisk';
  return 'Fast';
}

export function VoiceSettingsPanel({
  settings,
  isSpeakerMuted,
  isSpeaking,
  isLive,
  elevenLabsReady,
  elevenLabsError,
  accentTextClass,
  onChange,
  onToggleSpeakerMute,
  onPreviewVoice,
  onStopSpeaking,
  onResetVoice,
  onClose,
}: VoiceSettingsPanelProps) {
  const [previewBusy, setPreviewBusy] = useState(false);
  const [customVoiceInput, setCustomVoiceInput] = useState(
    isElevenLabsVoiceName(settings.voiceName) ? settings.voiceName : ''
  );
  const [customVoiceHint, setCustomVoiceHint] = useState<string | null>(null);

  useEffect(() => {
    if (isElevenLabsVoiceName(settings.voiceName)) {
      setCustomVoiceInput(settings.voiceName);
    }
  }, [settings.voiceName]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const pitchPct = ((settings.voicePitch - 0.75) / 0.5) * 100;
  const ratePct = ((settings.voiceSpeed - 0.75) / 0.6) * 100;
  const displayVolume = isSpeakerMuted ? 0 : settings.outputVolume;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/45"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="MYRA Voice Settings"
        className="flex h-full w-full max-w-md flex-col border-l border-white/12 bg-[#080b16]/96 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <AudioLines className={`h-4 w-4 shrink-0 ${accentTextClass}`} />
              <h2 className="text-sm font-semibold text-white">
                Voice Settings
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Tune pitch, speaking rate &amp; AI voice profile
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close voice settings"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {/* Voice Profile Selection */}
          <section className="rounded-2xl border border-white/10 bg-[#0d1222] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sliders className={`h-4 w-4 ${accentTextClass}`} />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Voice Profile
                </h3>
              </div>
              {isLive && (
                <span className="text-[10px] font-medium text-cyan-300">
                  Live Auto-Sync
                </span>
              )}
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              {VOICE_PROFILES.map((voice) => {
                const selected = settings.voiceName === voice.id;
                return (
                  <button
                    key={voice.id}
                    type="button"
                    onClick={() => onChange({ voiceName: voice.id })}
                    className={`flex min-h-[48px] flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors ${
                      selected
                        ? 'border-cyan-400/55 bg-cyan-500/15 text-white'
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/20'
                    }`}
                  >
                    <span className="text-xs font-semibold">{voice.label}</span>
                    <span className="max-w-full truncate text-[10px] text-slate-400">
                      {voice.character}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex items-center gap-2">
              <input
                type="text"
                value={customVoiceInput}
                onChange={(e) => {
                  setCustomVoiceInput(e.target.value);
                  if (customVoiceHint) setCustomVoiceHint(null);
                }}
                placeholder="Paste ElevenLabs Voice ID..."
                aria-label="Custom ElevenLabs Voice ID"
                className="min-h-[38px] flex-1 rounded-xl border border-white/12 bg-white/[0.04] px-3 font-mono text-[11px] text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const trimmed = customVoiceInput.trim();
                  if (!isElevenLabsVoiceName(trimmed)) {
                    setCustomVoiceHint(
                      'Enter a valid 15–36 character alphanumeric ElevenLabs Voice ID.'
                    );
                    return;
                  }
                  setCustomVoiceHint(null);
                  onChange({ voiceName: trimmed });
                }}
                className="min-h-[38px] rounded-xl border border-cyan-400/35 bg-cyan-500/20 px-3 text-[11px] font-medium text-cyan-100 transition-colors hover:bg-cyan-500/30"
              >
                Use ID
              </button>
            </div>
            {customVoiceHint && (
              <p className="mt-1.5 text-[11px] text-rose-300">
                {customVoiceHint}
              </p>
            )}
            {isElevenLabsVoiceName(settings.voiceName) && (
              <p
                className={`mt-2.5 text-[11px] leading-relaxed ${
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
                    ? `ElevenLabs voice ${settings.voiceName} is active for MYRA replies.`
                    : `Voice ID ${settings.voiceName} selected. Add ELEVENLABS_API_KEY in AI Studio Secrets to synthesize with ElevenLabs (Zephyr fallback active until configured).`}
              </p>
            )}
          </section>

          {/* Tone & Delivery Style */}
          <section className="rounded-2xl border border-white/10 bg-[#0d1222] p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Tone &amp; Delivery Character
            </h3>
            <p className="mt-1 text-[11px] text-slate-400">
              Choose how balanced, crisp, or warm MYRA sounds across replies.
            </p>
            <div className="mt-3 space-y-2">
              {TONE_STYLES.map((style) => {
                const selected = settings.voiceToneProfile === style.id;
                return (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => onChange({ voiceToneProfile: style.id })}
                    className={`flex w-full flex-col items-start rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                      selected
                        ? 'border-purple-400/55 bg-purple-500/15 text-white'
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/20'
                    }`}
                  >
                    <span className="text-xs font-semibold">{style.label}</span>
                    <span className="mt-0.5 text-[11px] leading-snug text-slate-400">
                      {style.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Pitch, Speaking Rate & Volume Sliders */}
          <section className="space-y-5 rounded-2xl border border-white/10 bg-[#0d1222] p-4">
            {/* Pitch Slider */}
            <div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <label
                  htmlFor="voice-panel-pitch"
                  className="font-medium text-white"
                >
                  Pitch · {getPitchDescriptor(settings.voicePitch)}
                </label>
                <span
                  className={`font-mono-tabular font-semibold ${accentTextClass}`}
                >
                  {settings.voicePitch.toFixed(2)}x
                </span>
              </div>
              <input
                id="voice-panel-pitch"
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
                  background: `linear-gradient(to right, rgba(56,189,248,0.85) 0%, rgba(56,189,248,0.85) ${pitchPct}%, rgba(255,255,255,0.12) ${pitchPct}%, rgba(255,255,255,0.12) 100%)`,
                }}
                className="mt-2.5 h-2 w-full cursor-pointer appearance-none rounded-full accent-cyan-400"
              />
              <div className="mt-1 flex justify-between text-[10px] text-slate-500">
                <span>0.75x Lower</span>
                <span>1.00x Neutral</span>
                <span>1.25x Higher</span>
              </div>
            </div>

            {/* Speaking Rate Slider */}
            <div className="border-t border-white/10 pt-4">
              <div className="flex items-center justify-between gap-2 text-xs">
                <label
                  htmlFor="voice-panel-rate"
                  className="flex items-center gap-1.5 font-medium text-white"
                >
                  <Gauge className="h-3.5 w-3.5 text-purple-300" />
                  <span>
                    Speaking Rate · {getRateDescriptor(settings.voiceSpeed)}
                  </span>
                </label>
                <span
                  className={`font-mono-tabular font-semibold ${accentTextClass}`}
                >
                  {settings.voiceSpeed.toFixed(2)}x
                </span>
              </div>
              <input
                id="voice-panel-rate"
                type="range"
                min={0.75}
                max={1.35}
                step={0.05}
                value={settings.voiceSpeed}
                aria-label="Speaking rate"
                onChange={(e) =>
                  onChange({ voiceSpeed: Number(e.target.value) })
                }
                style={{
                  background: `linear-gradient(to right, rgba(168,85,247,0.85) 0%, rgba(168,85,247,0.85) ${ratePct}%, rgba(255,255,255,0.12) ${ratePct}%, rgba(255,255,255,0.12) 100%)`,
                }}
                className="mt-2.5 h-2 w-full cursor-pointer appearance-none rounded-full accent-purple-400"
              />
              <div className="mt-1 flex justify-between text-[10px] text-slate-500">
                <span>0.75x Slower</span>
                <span>1.00x Normal</span>
                <span>1.35x Faster</span>
              </div>
            </div>

            {/* Output Volume */}
            <div className="border-t border-white/10 pt-4">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onToggleSpeakerMute}
                    aria-label={isSpeakerMuted ? 'Unmute voice' : 'Mute voice'}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-300 hover:text-white"
                  >
                    {isSpeakerMuted || settings.outputVolume === 0 ? (
                      <VolumeX className="h-3.5 w-3.5 text-amber-300" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5 text-cyan-300" />
                    )}
                  </button>
                  <label
                    htmlFor="voice-panel-volume"
                    className="font-medium text-white"
                  >
                    Voice Volume
                  </label>
                </div>
                <span
                  className={`font-mono-tabular font-semibold ${accentTextClass}`}
                >
                  {displayVolume}%
                </span>
              </div>
              <input
                id="voice-panel-volume"
                type="range"
                min={0}
                max={100}
                step={1}
                value={displayVolume}
                aria-label="Voice volume"
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (val > 0 && isSpeakerMuted) {
                    onToggleSpeakerMute();
                  }
                  onChange({ outputVolume: val });
                }}
                style={{
                  background: `linear-gradient(to right, rgba(56,189,248,0.85) 0%, rgba(56,189,248,0.85) ${displayVolume}%, rgba(255,255,255,0.12) ${displayVolume}%, rgba(255,255,255,0.12) 100%)`,
                }}
                className="mt-2.5 h-2 w-full cursor-pointer appearance-none rounded-full accent-cyan-400"
              />
            </div>
          </section>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-2 border-t border-white/10 px-5 py-4">
          <button
            type="button"
            onClick={onResetVoice}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.08] hover:text-white whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>

          <div className="flex items-center gap-2">
            {isSpeaking ? (
              <button
                type="button"
                onClick={onStopSpeaking}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-500/20 px-3.5 text-xs font-medium text-amber-100 transition-colors hover:bg-amber-500/30 whitespace-nowrap"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={previewBusy}
                onClick={() => {
                  setPreviewBusy(true);
                  void onPreviewVoice().finally(() => setPreviewBusy(false));
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-purple-400/40 bg-purple-500/20 px-3.5 text-xs font-medium text-purple-100 transition-colors hover:bg-purple-500/30 disabled:opacity-60 whitespace-nowrap"
              >
                {previewBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5 fill-current" />
                )}
                <span>{previewBusy ? 'Loading...' : 'Test Voice'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-cyan-400/35 bg-cyan-500/20 px-4 text-xs font-medium text-cyan-100 transition-colors hover:bg-cyan-500/30 whitespace-nowrap"
            >
              Done
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
