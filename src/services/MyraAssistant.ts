import { AudioStreamer } from './AudioStreamer';
import { EmotionalEngine, type EmotionVisualProfile } from './EmotionalEngine';
import { LaptopBridge } from './LaptopBridge';
import { LiveSession } from './LiveSession';
import {
  ELEVENLABS_LEGACY_VOICE_ID,
  ELEVENLABS_MYRA_VOICE_ID,
  isValidVoiceName,
  type ActionCard,
  type ActionFeedback,
  type ActiveTimer,
  type AmbientMood,
  type AssistantSnapshot,
  type AssistantState,
  type AutomationMacro,
  type AutomationWorkflowStep,
  type CameraFacingMode,
  type CameraStatus,
  type ConversationLogEntry,
  type ConversationMode,
  type DetectedLanguage,
  type EmotionState,
  type GraphicsQuality,
  type LaptopActionType,
  type LaptopSystemInfo,
  type LipSyncFrame,
  type LiveFunctionCall,
  type LiveFunctionResponse,
  type MicPermissionState,
  type PersonalitySettings,
  type PreferredLanguage,
  type SceneTelemetryData,
  type VoiceName,
  type VoiceToneProfile,
  type WhatsAppContact,
} from '../types/assistant';

type SnapshotListener = (snapshot: AssistantSnapshot) => void;

const VALID_MOODS: AmbientMood[] = ['cyan', 'violet', 'rose', 'emerald', 'amber'];
const VALID_MODES: ConversationMode[] = ['passive', 'natural', 'proactive'];
const VALID_LANGUAGES: PreferredLanguage[] = ['auto', 'en', 'hi', 'bn'];
const VALID_VOICES: VoiceName[] = [
  ELEVENLABS_MYRA_VOICE_ID,
  ELEVENLABS_LEGACY_VOICE_ID,
  'Zephyr',
  'Kore',
  'Puck',
  'Charon',
  'Fenrir',
];
const VALID_TONE_PROFILES: VoiceToneProfile[] = [
  'balanced-ai',
  'calm-studio',
  'warm-companion',
  'crisp-synthetic',
];
const VALID_QUALITY: GraphicsQuality[] = ['auto', 'balanced', 'high'];
const STORAGE_MODE_KEY = 'myra_conversation_mode';
const STORAGE_QUIET_HOURS_KEY = 'myra_respect_quiet_hours';
const STORAGE_HISTORY_KEY = 'myra_conversation_history_v1';
const STORAGE_PERSONALITY_KEY = 'myra_personality_settings_v1';
const STORAGE_ELEVENLABS_VOICE_MIGRATION_KEY = 'myra_voice_sTuFDs5r9KT8f6JSiJbq_v1';
const STORAGE_CONTACTS_KEY = 'myra_whatsapp_contacts_v1';
const STORAGE_AUTOMATION_MACROS_KEY = 'myra_automation_macros_v1';
const MAX_HISTORY_ENTRIES = 200;

const BUILTIN_AUTOMATION_MACROS: AutomationMacro[] = [
  {
    id: 'builtin-coding-mode',
    name: 'Coding Mode',
    description: 'Open VS Code, launch YouTube Music, and maximize editor',
    builtin: true,
    steps: [
      { action: 'open_app', payload: { appName: 'vscode' }, delayMs: 1100 },
      {
        action: 'open_url',
        payload: { url: 'https://music.youtube.com' },
        delayMs: 600,
      },
      {
        action: 'window_control',
        payload: { command: 'maximize', target: 'code' },
        delayMs: 200,
      },
    ],
  },
  {
    id: 'builtin-quick-note',
    name: 'Quick Note Pad',
    description: 'Open Notepad and stamp a fresh daily checklist header',
    builtin: true,
    steps: [
      { action: 'open_app', payload: { appName: 'notepad' }, delayMs: 950 },
      {
        action: 'type_text',
        payload: {
          text: `MYRA Notes (${new Date().toLocaleDateString()}):\n- `,
          pressEnter: false,
          targetApp: 'notepad',
        },
        delayMs: 200,
      },
    ],
  },
  {
    id: 'builtin-privacy-lock',
    name: 'Privacy & Lock',
    description: 'Minimize all windows, mute audio, and lock laptop screen',
    builtin: true,
    steps: [
      {
        action: 'window_control',
        payload: { command: 'minimize_all' },
        delayMs: 350,
      },
      { action: 'media_control', payload: { action: 'mute' }, delayMs: 250 },
      { action: 'power_control', payload: { command: 'lock' }, delayMs: 100 },
    ],
  },
  {
    id: 'builtin-focus-study',
    name: 'Research Setup',
    description: 'Open Chrome and launch Google Search + YouTube Study',
    builtin: true,
    steps: [
      {
        action: 'open_url',
        payload: { url: 'https://www.google.com' },
        delayMs: 550,
      },
      {
        action: 'open_url',
        payload: { url: 'https://www.youtube.com' },
        delayMs: 200,
      },
    ],
  },
];
const DEFAULT_PERSONALITY_SETTINGS: PersonalitySettings = {
  wittiness: 72,
  confidence: 78,
  preferredLanguage: 'auto',
  voiceName: ELEVENLABS_MYRA_VOICE_ID,
  voiceToneProfile: 'balanced-ai',
  voicePitch: 1.0,
  graphicsQuality: 'auto',
  voiceSpeed: 1.0,
  outputVolume: 90,
};

function clampVoiceSpeed(value: unknown, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0.75, Math.min(1.35, Math.round(num * 100) / 100));
}

function clampVoicePitch(value: unknown, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0.75, Math.min(1.25, Math.round(num * 100) / 100));
}

export function detectLanguageFromText(text: string): DetectedLanguage {
  const sample = text.trim();
  if (!sample) return 'English';
  if (/[\u0980-\u09FF]/.test(sample)) return 'Bengali';
  if (/[\u0900-\u097F]/.test(sample)) return 'Hindi';

  const lower = sample.toLowerCase();
  if (
    /\b(kemon|bhalo|ami|tumi|tui|apni|tomar|amar|korcho|korchho|ki\s+khobor|dhonnobad|nomoshkar|bangla|achho|acho|kothay|khabar)\b/i.test(
      lower
    )
  ) {
    return 'Bengali';
  }
  if (
    /\b(kaise|kaisa|kaisi|namaste|namaskar|shukriya|dhanyawad|kya\s+haal|bhai|yaar|mera|tera|hum|tum|aap|karo|kholo|batao|theek|accha|achha|gaana|bajao)\b/i.test(
      lower
    )
  ) {
    return 'Hindi';
  }
  return 'English';
}

function clampPersonalityLevel(value: number, fallback: number): number {
  if (typeof value !== 'number' || Number.isNaN(value)) return fallback;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function readStoredPersonalitySettings(): PersonalitySettings {
  try {
    const raw = localStorage.getItem(STORAGE_PERSONALITY_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_ELEVENLABS_VOICE_MIGRATION_KEY, '1');
      return { ...DEFAULT_PERSONALITY_SETTINGS };
    }
    const parsed = JSON.parse(raw) as Partial<PersonalitySettings> | null;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_PERSONALITY_SETTINGS };
    }
    let resolvedVoice: VoiceName = isValidVoiceName(parsed.voiceName)
      ? parsed.voiceName.trim()
      : DEFAULT_PERSONALITY_SETTINGS.voiceName;

    if (!localStorage.getItem(STORAGE_ELEVENLABS_VOICE_MIGRATION_KEY)) {
      localStorage.setItem(STORAGE_ELEVENLABS_VOICE_MIGRATION_KEY, '1');
      resolvedVoice = ELEVENLABS_MYRA_VOICE_ID;
      localStorage.setItem(
        STORAGE_PERSONALITY_KEY,
        JSON.stringify({ ...parsed, voiceName: resolvedVoice })
      );
    }

    return {
      wittiness: clampPersonalityLevel(
        parsed.wittiness as number,
        DEFAULT_PERSONALITY_SETTINGS.wittiness
      ),
      confidence: clampPersonalityLevel(
        parsed.confidence as number,
        DEFAULT_PERSONALITY_SETTINGS.confidence
      ),
      preferredLanguage: VALID_LANGUAGES.includes(
        parsed.preferredLanguage as PreferredLanguage
      )
        ? (parsed.preferredLanguage as PreferredLanguage)
        : DEFAULT_PERSONALITY_SETTINGS.preferredLanguage,
      voiceName: resolvedVoice,
      voiceToneProfile: VALID_TONE_PROFILES.includes(
        parsed.voiceToneProfile as VoiceToneProfile
      )
        ? (parsed.voiceToneProfile as VoiceToneProfile)
        : DEFAULT_PERSONALITY_SETTINGS.voiceToneProfile,
      voicePitch: clampVoicePitch(
        parsed.voicePitch,
        DEFAULT_PERSONALITY_SETTINGS.voicePitch
      ),
      graphicsQuality: VALID_QUALITY.includes(
        parsed.graphicsQuality as GraphicsQuality
      )
        ? (parsed.graphicsQuality as GraphicsQuality)
        : DEFAULT_PERSONALITY_SETTINGS.graphicsQuality,
      voiceSpeed: clampVoiceSpeed(
        parsed.voiceSpeed,
        DEFAULT_PERSONALITY_SETTINGS.voiceSpeed
      ),
      outputVolume: clampPersonalityLevel(
        parsed.outputVolume as number,
        DEFAULT_PERSONALITY_SETTINGS.outputVolume
      ),
    };
  } catch {
    return { ...DEFAULT_PERSONALITY_SETTINGS };
  }
}

function persistPersonalitySettings(settings: PersonalitySettings): void {
  try {
    localStorage.setItem(STORAGE_PERSONALITY_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function readStoredConversationHistory(): ConversationLogEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ConversationLogEntry =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          (item.role === 'user' || item.role === 'myra') &&
          typeof item.text === 'string' &&
          item.text.trim().length > 0 &&
          typeof item.timestamp === 'number'
      )
      .slice(-MAX_HISTORY_ENTRIES)
      .map((item) => ({
        id: item.id,
        role: item.role,
        text: item.text,
        timestamp: item.timestamp,
        ...(typeof item.emotion === 'string' ? { emotion: item.emotion } : {}),
      }));
  } catch {
    return [];
  }
}

function persistConversationHistory(entries: ConversationLogEntry[]): void {
  try {
    const cleaned = entries
      .filter((entry) => entry.text.trim().length > 0)
      .slice(-MAX_HISTORY_ENTRIES)
      .map(({ isStreaming: _streaming, ...rest }) => rest);
    localStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(cleaned));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function readStoredWhatsAppContacts(): WhatsAppContact[] {
  try {
    const raw = localStorage.getItem(STORAGE_CONTACTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is WhatsAppContact =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          item.name.trim().length > 0 &&
          typeof item.phone === 'string' &&
          /^\d{7,15}$/.test(item.phone) &&
          typeof item.createdAt === 'number'
      )
      .slice(0, 100);
  } catch {
    return [];
  }
}

function persistWhatsAppContacts(contacts: WhatsAppContact[]): void {
  try {
    localStorage.setItem(STORAGE_CONTACTS_KEY, JSON.stringify(contacts.slice(0, 100)));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function readStoredAutomationMacros(): AutomationMacro[] {
  try {
    const raw = localStorage.getItem(STORAGE_AUTOMATION_MACROS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is AutomationMacro =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          item.name.trim().length > 0 &&
          Array.isArray(item.steps) &&
          item.steps.length > 0
      )
      .slice(0, 30);
  } catch {
    return [];
  }
}

function persistAutomationMacros(macros: AutomationMacro[]): void {
  try {
    const customOnly = macros.filter((m) => !m.builtin).slice(0, 30);
    localStorage.setItem(STORAGE_AUTOMATION_MACROS_KEY, JSON.stringify(customOnly));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function isCurrentlyQuietHours(now = new Date()): boolean {
  const hour = now.getHours();
  return hour >= 23 || hour < 7;
}

function readStoredMode(): ConversationMode {
  try {
    const val = localStorage.getItem(STORAGE_MODE_KEY) as ConversationMode | null;
    if (val && VALID_MODES.includes(val)) return val;
  } catch {
    // Ignore storage errors
  }
  return 'natural';
}

function pickOrganicDelayMs(mode: ConversationMode): number {
  if (mode === 'proactive') {
    return 8000 + Math.floor(Math.random() * 9000);
  }
  return 14000 + Math.floor(Math.random() * 14000);
}

function readStoredQuietHoursPreference(): boolean {
  try {
    const val = localStorage.getItem(STORAGE_QUIET_HOURS_KEY);
    if (val === 'false') return false;
  } catch {
    // Ignore storage errors
  }
  return true;
}

interface VisemePose {
  jaw: number;
  wide: number;
  round: number;
  close: number;
  pause: boolean;
}

const SILENT_VISEME: VisemePose = {
  jaw: 0,
  wide: 0,
  round: 0,
  close: 0.32,
  pause: true,
};

function classifyCharViseme(ch: string): VisemePose {
  if (!ch) return SILENT_VISEME;
  if (/[.,!?;:।|—\-\n]/.test(ch)) {
    return { jaw: 0, wide: 0, round: 0, close: 0.36, pause: true };
  }
  if (/\s/.test(ch)) {
    return { jaw: 0.05, wide: 0.08, round: 0.02, close: 0.24, pause: true };
  }

  const lower = ch.toLowerCase();

  // Bilabial lip-closure consonants (Latin + Devanagari + Bengali)
  if (/[mbpमबभपफমবভপফ]/.test(lower)) {
    return { jaw: 0.04, wide: 0.06, round: 0.08, close: 0.96, pause: false };
  }

  // Labiodental / slight lip-tuck consonants
  if (/[fvफ़व]/.test(lower)) {
    return { jaw: 0.14, wide: 0.22, round: 0.06, close: 0.56, pause: false };
  }

  // Open jaw vowels
  if (/[aअआाঅআা]/.test(lower)) {
    return { jaw: 0.92, wide: 0.26, round: 0.12, close: 0, pause: false };
  }

  // Rounded vowels
  if (/[ouwउऊओऔुूोौউঊওঔুূোৌ]/.test(lower)) {
    return { jaw: 0.48, wide: 0.04, round: 0.92, close: 0, pause: false };
  }

  // Wide front vowels
  if (/[eiyइईएऐिीेैইঈএঐিীেৈ]/.test(lower)) {
    return { jaw: 0.44, wide: 0.88, round: 0.04, close: 0, pause: false };
  }

  // Nasal/other voiced & alveolar/velar consonants carry mild mouth opening
  if (/[rln]/.test(lower)) {
    return { jaw: 0.34, wide: 0.42, round: 0.1, close: 0.06, pause: false };
  }

  // Devanagari / Bengali consonants often include an inherent 'a' vowel sound
  if (/[\u0915-\u0939\u0995-\u09B9]/.test(ch)) {
    return { jaw: 0.52, wide: 0.32, round: 0.1, close: 0.06, pause: false };
  }

  // Sibilants & general consonants
  if (/[szcjtkdghqx]/.test(lower)) {
    return { jaw: 0.26, wide: 0.46, round: 0.08, close: 0.08, pause: false };
  }

  return { jaw: 0.32, wide: 0.35, round: 0.1, close: 0.05, pause: false };
}

function getCharTimelineWeight(ch: string): number {
  if (/[.!?।]/.test(ch)) return 4.2;
  if (/[,;:—\-]/.test(ch)) return 2.8;
  if (/\s/.test(ch)) return 1.3;
  if (/[्্]/.test(ch)) return 0.25;
  if (/[aeiouअआइईउऊएऐओऔािीुूेैोौঅআএঐওঔািীুূেৈোৌ]/i.test(ch)) return 1.25;
  return 0.9;
}

function findCharIndexAtProgress(text: string, progress01: number): number {
  if (!text) return 0;
  const clamped = Math.max(0, Math.min(1, progress01));
  let totalWeight = 0;
  for (let i = 0; i < text.length; i++) {
    totalWeight += getCharTimelineWeight(text[i]);
  }
  if (totalWeight <= 0) return 0;
  const target = clamped * totalWeight;
  let accum = 0;
  for (let i = 0; i < text.length; i++) {
    const w = getCharTimelineWeight(text[i]);
    if (accum + w >= target) {
      const frac = w > 0 ? (target - accum) / w : 0;
      return Math.min(text.length - 1, i + frac);
    }
    accum += w;
  }
  return text.length - 1;
}

function sampleWordViseme(text: string, floatCharIdx: number): VisemePose {
  if (!text) return SILENT_VISEME;
  const len = text.length;
  const clampedIdx = Math.max(0, Math.min(len - 1, floatCharIdx));
  const i0 = Math.floor(clampedIdx);
  const i1 = Math.min(len - 1, i0 + 1);
  const t = clampedIdx - i0;

  const v0 = classifyCharViseme(text[i0]);
  const v1 = classifyCharViseme(text[i1]);

  return {
    jaw: v0.jaw + (v1.jaw - v0.jaw) * t,
    wide: v0.wide + (v1.wide - v0.wide) * t,
    round: v0.round + (v1.round - v0.round) * t,
    close: v0.close + (v1.close - v0.close) * t,
    pause: t < 0.5 ? v0.pause : v1.pause,
  };
}

export class MyraAssistant {
  private audioStreamer: AudioStreamer;
  private emotionalEngine: EmotionalEngine;
  private laptopBridge: LaptopBridge;
  private liveSession: LiveSession;
  private listeners = new Set<SnapshotListener>();

  private timerIntervalId: number | null = null;
  private initiativeIntervalId: number | null = null;
  private greetingTimeoutId: number | null = null;
  private actionFeedbackTimeoutId: number | null = null;
  private personalitySyncTimeoutId: number | null = null;
  private pendingDisconnectAfterSpeech = false;
  private pendingDisconnectFallbackId: number | null = null;

  private lastActivityAt = Date.now();
  private nextInitiativeDelayMs = pickOrganicDelayMs('natural');
  private consecutiveInitiatives = 0;
  private youtubeCommandCounter = 0;
  private activeTranscriptIds: Record<'user' | 'myra', string | null> = {
    user: null,
    myra: null,
  };
  private screenStream: MediaStream | null = null;
  private screenVideoEl: HTMLVideoElement | null = null;
  private screenCanvas: HTMLCanvasElement | null = null;
  private screenFrameIntervalId: number | null = null;
  private cameraStream: MediaStream | null = null;
  private cameraVideoEl: HTMLVideoElement | null = null;
  private cameraCanvas: HTMLCanvasElement | null = null;
  private cameraFrameIntervalId: number | null = null;
  private ttsSpeaking = false;
  private ttsStartedAt = 0;
  private ttsBoundaryImpulse = 0;
  private ttsActiveText = '';
  private ttsCharIndex = 0;
  private ttsLastBoundaryAt = 0;
  private ttsHasBoundaryEvents = false;
  private ttsEstDurationMs = 3000;
  private ttsFallbackTimeoutId: number | null = null;
  private ttsAbortController: AbortController | null = null;
  private cachedSpeechVoices: SpeechSynthesisVoice[] = [];
  private isSwitchingVoice = false;
  private batteryPercent: number | null = null;
  private isCharging: boolean | null = null;
  private telemetryIntervalId: number | null = null;
  private telemetryFetchInFlight = false;
  private batteryCleanup: (() => void) | null = null;
  private workingUntilAt = 0;

  private snapshot: AssistantSnapshot;

  private handleVisibilityChange = () => {
    this.lastActivityAt = Date.now();
    this.updateSnapshot({ isQuietHoursNow: isCurrentlyQuietHours() });
    if (
      typeof document !== 'undefined' &&
      document.visibilityState === 'visible' &&
      this.snapshot.laptopBridgeStatus === 'connected'
    ) {
      void this.refreshLaptopTelemetry();
    }
  };

  constructor() {
    this.audioStreamer = new AudioStreamer();
    this.emotionalEngine = new EmotionalEngine();
    this.laptopBridge = new LaptopBridge();
    const storedSettings = readStoredPersonalitySettings();
    this.audioStreamer.setVolume(storedSettings.outputVolume / 100);
    this.audioStreamer.setVoicePitch(storedSettings.voicePitch);
    this.audioStreamer.setVoiceToneProfile(storedSettings.voiceToneProfile);
    this.snapshot = {
      state: 'idle',
      connectionStatus: 'disconnected',
      micPermission: 'prompt',
      isMuted: false,
      isSpeakerMuted: false,
      isAudioStreaming: false,
      isThinking: false,
      ambientMood: 'cyan',
      personalitySettings: storedSettings,
      conversationMode: readStoredMode(),
      detectedLanguage: 'English',
      liveTranscriptPreview: null,
      silenceRequested: false,
      respectQuietHours: readStoredQuietHoursPreference(),
      isQuietHoursNow: isCurrentlyQuietHours(),
      emotionalState: this.emotionalEngine.getSnapshot(),
      laptopBridgeStatus: 'disconnected',
      laptopInfo: null,
      laptopBridgeError: null,
      laptopSystemInfo: null,
      sceneTelemetry: this.buildSceneTelemetry(null, false),
      laptopActionBusy: false,
      laptopActionFeedback: null,
      automationMacros: [
        ...BUILTIN_AUTOMATION_MACROS,
        ...readStoredAutomationMacros(),
      ],
      screenShareStatus: 'inactive',
      screenShareError: null,
      screenShareResolution: null,
      cameraStatus: 'inactive',
      cameraError: null,
      cameraResolution: null,
      cameraFacingMode: 'user',
      actionCards: [],
      whatsappContacts: readStoredWhatsAppContacts(),
      conversationHistory: readStoredConversationHistory(),
      youtubeCommand: null,
      activeTimer: null,
      lastAction: null,
      elevenLabsReady: false,
      elevenLabsError: null,
      error: null,
    };

    void this.initBatteryMonitor();
    this.startTelemetryPolling();
    void this.checkLaptopBridge();
    void this.checkVoiceProviderHealth();

    this.liveSession = new LiveSession({
      onStatusChange: (connectionStatus) => {
        this.updateSnapshot({ connectionStatus });
      },
      onSessionReady: () => {
        this.audioStreamer.playChime('connect');
        this.triggerHaptic(14);
        this.lastActivityAt = Date.now();
        this.consecutiveInitiatives = 0;
        this.nextInitiativeDelayMs = pickOrganicDelayMs(
          this.snapshot.conversationMode
        );
        this.startInitiativeMonitor();
        this.updateSnapshot({
          state: 'listening',
          connectionStatus: 'connected',
          silenceRequested: false,
          isQuietHoursNow: isCurrentlyQuietHours(),
          error: null,
        });
        if (this.snapshot.conversationMode !== 'passive') {
          this.liveSession.sendModeContext(this.snapshot.conversationMode);
        }
        this.liveSession.sendPersonalitySettings(
          this.snapshot.personalitySettings.wittiness,
          this.snapshot.personalitySettings.confidence
        );
        if (this.snapshot.personalitySettings.preferredLanguage !== 'auto') {
          this.liveSession.sendLanguageContext(
            this.snapshot.personalitySettings.preferredLanguage
          );
        }
        if (this.emotionalEngine.hasSessionMemory()) {
          this.liveSession.sendEmotionalMemory(
            this.emotionalEngine.buildMemorySummary()
          );
        }
        if (this.snapshot.whatsappContacts.length > 0) {
          this.liveSession.sendWhatsAppContactsContext(
            this.snapshot.whatsappContacts.map((c) => ({
              name: c.name,
              phone: c.phone,
            }))
          );
        }
        if (this.screenStream && this.snapshot.screenShareStatus === 'active') {
          this.liveSession.sendScreenShareContext(true);
          this.captureAndSendScreenFrame();
        }
        if (this.cameraStream && this.snapshot.cameraStatus === 'active') {
          this.liveSession.sendCameraContext(true);
          this.captureAndSendCameraFrame();
        }
        this.scheduleSpontaneousGreeting();
      },
      onAudio: (base64Pcm) => {
        this.stopTtsPlayback();
        this.audioStreamer.enqueueOutputAudio(base64Pcm);
      },
      onElevenLabsAudio: (base64Audio, serverSpokenText) => {
        if (this.snapshot.elevenLabsError) {
          this.updateSnapshot({ elevenLabsError: null });
        }
        if (this.snapshot.isSpeakerMuted) return;
        const preview = this.snapshot.liveTranscriptPreview;
        const spokenText =
          serverSpokenText?.trim() ||
          (preview?.role === 'myra' ? preview.text : '');
        this.stopTtsPlayback();
        this.ttsActiveText = spokenText;
        void this.audioStreamer
          .playWavBase64(
            base64Audio,
            this.snapshot.personalitySettings.voiceSpeed,
            this.snapshot.personalitySettings.voicePitch
          )
          .finally(() => {
            if (this.ttsActiveText === spokenText) {
              this.ttsActiveText = '';
            }
          });
      },
      onVoiceNotice: (message) => {
        this.updateSnapshot({ elevenLabsError: message });
        this.pushActionFeedback('Voice Notice', message);
      },
      onInputTranscription: (text, finished) => {
        this.handleTranscription('user', text, finished);
      },
      onOutputTranscription: (text, finished) => {
        this.handleTranscription('myra', text, finished);
      },
      onInterrupted: () => {
        this.audioStreamer.interruptPlayback();
        this.finalizeTranscriptRole('myra');
        this.lastActivityAt = Date.now();
        if (
          this.snapshot.state === 'speaking' ||
          this.snapshot.state === 'listening'
        ) {
          this.updateSnapshot({ state: 'listening' });
        }
      },
      onTurnComplete: () => {
        this.finalizeTranscriptRole('myra');
        this.lastActivityAt = Date.now();
      },
      onToolCall: (calls) => {
        void this.handleToolCalls(calls);
      },
      onError: (message) => {
        this.updateSnapshot({ error: message });
        void this.cleanupOnFailure(message);
      },
      onClose: (reason) => {
        if (
          this.snapshot.state !== 'idle' &&
          this.snapshot.state !== 'disconnecting'
        ) {
          void this.cleanupOnFailure(
            reason ?? 'Connection closed unexpectedly.'
          );
        }
      },
    });

    this.audioStreamer.setCallbacks(
      (base64Pcm) => {
        this.liveSession.sendAudioChunk(base64Pcm);
      },
      (isPlaying) => {
        this.lastActivityAt = Date.now();
        if (this.snapshot.state === 'disconnecting') {
          return;
        }
        if (isPlaying) {
          this.updateSnapshot({ state: 'speaking' });
        } else {
          const nextState: AssistantState =
            this.snapshot.connectionStatus === 'connected' ? 'listening' : 'idle';
          this.updateSnapshot({ state: nextState });
          if (this.pendingDisconnectAfterSpeech) {
            this.pendingDisconnectAfterSpeech = false;
            window.setTimeout(() => {
              void this.disconnect();
            }, 220);
          }
        }
      },
      () => {
        this.audioStreamer.interruptPlayback();
        this.stopTtsPlayback();
        this.liveSession.sendCancelPlayback();
        this.finalizeTranscriptRole('myra');
        this.lastActivityAt = Date.now();
        if (this.snapshot.connectionStatus === 'connected') {
          this.updateSnapshot({ state: 'listening' });
        }
      }
    );

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.cachedSpeechVoices = window.speechSynthesis.getVoices();
      window.speechSynthesis.onvoiceschanged = () => {
        this.cachedSpeechVoices = window.speechSynthesis.getVoices();
      };
    }

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
    void this.checkInitialMicPermission();
  }

  subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): AssistantSnapshot {
    return this.snapshot;
  }

  private updateSnapshot(partial: Partial<AssistantSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...partial };
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  private async checkVoiceProviderHealth(): Promise<void> {
    try {
      const res = await fetch('/api/health');
      if (!res.ok) return;
      const data = (await res.json()) as { hasElevenLabsKey?: boolean };
      if (typeof data.hasElevenLabsKey === 'boolean') {
        this.updateSnapshot({ elevenLabsReady: data.hasElevenLabsKey });
      }
    } catch {
      // Ignore transient health check error
    }
  }

  private async checkInitialMicPermission(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      this.updateSnapshot({ micPermission: 'unsupported' });
      return;
    }
    if (!navigator.permissions?.query) return;

    try {
      const result = await navigator.permissions.query({
        name: 'microphone' as PermissionName,
      });
      const mapState = (state: PermissionState): MicPermissionState => {
        if (state === 'granted') return 'granted';
        if (state === 'denied') return 'denied';
        return 'prompt';
      };
      this.updateSnapshot({ micPermission: mapState(result.state) });
      result.onchange = () => {
        this.updateSnapshot({ micPermission: mapState(result.state) });
      };
    } catch {
      // Permissions API for microphone is not supported in all browsers
    }
  }

  async toggleConnection(): Promise<void> {
    const current = this.snapshot.state;
    if (current === 'connecting' || current === 'disconnecting') {
      return;
    }
    if (current === 'idle') {
      await this.connect();
    } else {
      await this.disconnect();
    }
  }

  async connect(): Promise<void> {
    if (this.snapshot.state !== 'idle') return;

    this.stopTtsPlayback();
    this.pendingDisconnectAfterSpeech = false;
    this.updateSnapshot({
      state: 'connecting',
      connectionStatus: 'connecting',
      liveTranscriptPreview: null,
      error: null,
    });

    try {
      await this.audioStreamer.startMicrophone();
      this.updateSnapshot({
        micPermission: 'granted',
        isAudioStreaming: true,
        isMuted: false,
      });

      await this.liveSession.connect({
        voiceName: this.snapshot.personalitySettings.voiceName,
        preferredLanguage: this.snapshot.personalitySettings.preferredLanguage,
        voiceToneProfile: this.snapshot.personalitySettings.voiceToneProfile,
        voicePitch: this.snapshot.personalitySettings.voicePitch,
        voiceSpeed: this.snapshot.personalitySettings.voiceSpeed,
      });
    } catch (err) {
      const { message, micDenied } = this.formatConnectError(err);
      if (micDenied) {
        this.updateSnapshot({ micPermission: 'denied' });
      }
      await this.cleanupOnFailure(message);
    }
  }

  async disconnect(): Promise<void> {
    if (
      this.snapshot.state === 'idle' ||
      this.snapshot.state === 'disconnecting'
    ) {
      return;
    }

    this.pendingDisconnectAfterSpeech = false;
    if (this.pendingDisconnectFallbackId !== null) {
      window.clearTimeout(this.pendingDisconnectFallbackId);
      this.pendingDisconnectFallbackId = null;
    }

    this.updateSnapshot({
      state: 'disconnecting',
      connectionStatus: 'disconnecting',
    });

    this.audioStreamer.playChime('disconnect');
    this.triggerHaptic(10);

    this.stopTtsPlayback();
    this.stopInitiativeMonitor();
    this.finalizeTranscriptRole('user');
    this.finalizeTranscriptRole('myra');
    this.liveSession.disconnect();
    await new Promise((resolve) => window.setTimeout(resolve, 180));
    await this.audioStreamer.stop();

    this.updateSnapshot({
      state: 'idle',
      connectionStatus: 'disconnected',
      isAudioStreaming: false,
      isMuted: false,
      liveTranscriptPreview: null,
      silenceRequested: false,
    });
  }

  setMuted(muted: boolean): void {
    this.audioStreamer.setMuted(muted);
    this.lastActivityAt = Date.now();
    this.triggerHaptic(8);
    this.updateSnapshot({ isMuted: muted });
  }

  toggleMute(): void {
    this.setMuted(!this.snapshot.isMuted);
  }

  setSpeakerMuted(muted: boolean): void {
    this.audioStreamer.setSpeakerMuted(muted);
    if (muted) {
      this.stopTtsPlayback();
    }
    this.triggerHaptic(8);
    this.updateSnapshot({ isSpeakerMuted: muted });
  }

  toggleSpeakerMute(): void {
    this.setSpeakerMuted(!this.snapshot.isSpeakerMuted);
  }

  stopSpeaking(): void {
    this.audioStreamer.interruptPlayback();
    this.stopTtsPlayback();
    this.finalizeTranscriptRole('myra');
    this.triggerHaptic(8);
    if (this.snapshot.connectionStatus === 'connected') {
      this.updateSnapshot({ state: 'listening' });
    } else if (this.snapshot.state === 'speaking') {
      this.updateSnapshot({ state: 'idle' });
    }
  }

  setAmbientMood(mood: AmbientMood): void {
    this.updateSnapshot({ ambientMood: mood });
  }

  setPersonalitySettings(partial: Partial<PersonalitySettings>): void {
    const prev = this.snapshot.personalitySettings;
    const next: PersonalitySettings = {
      wittiness:
        partial.wittiness !== undefined
          ? clampPersonalityLevel(partial.wittiness, prev.wittiness)
          : prev.wittiness,
      confidence:
        partial.confidence !== undefined
          ? clampPersonalityLevel(partial.confidence, prev.confidence)
          : prev.confidence,
      preferredLanguage:
        partial.preferredLanguage &&
        VALID_LANGUAGES.includes(partial.preferredLanguage)
          ? partial.preferredLanguage
          : prev.preferredLanguage,
      voiceName:
        partial.voiceName && isValidVoiceName(partial.voiceName)
          ? partial.voiceName.trim()
          : prev.voiceName,
      voiceToneProfile:
        partial.voiceToneProfile &&
        VALID_TONE_PROFILES.includes(partial.voiceToneProfile)
          ? partial.voiceToneProfile
          : prev.voiceToneProfile,
      voicePitch:
        partial.voicePitch !== undefined
          ? clampVoicePitch(partial.voicePitch, prev.voicePitch)
          : prev.voicePitch,
      graphicsQuality:
        partial.graphicsQuality &&
        VALID_QUALITY.includes(partial.graphicsQuality)
          ? partial.graphicsQuality
          : prev.graphicsQuality,
      voiceSpeed:
        partial.voiceSpeed !== undefined
          ? clampVoiceSpeed(partial.voiceSpeed, prev.voiceSpeed)
          : prev.voiceSpeed,
      outputVolume:
        partial.outputVolume !== undefined
          ? clampPersonalityLevel(partial.outputVolume, prev.outputVolume)
          : prev.outputVolume,
    };

    if (partial.outputVolume !== undefined) {
      this.audioStreamer.setVolume(next.outputVolume / 100);
    }
    if (partial.voicePitch !== undefined) {
      this.audioStreamer.setVoicePitch(next.voicePitch);
    }
    if (partial.voiceToneProfile !== undefined) {
      this.audioStreamer.setVoiceToneProfile(next.voiceToneProfile);
    }

    const voiceChanged =
      partial.voiceName !== undefined && next.voiceName !== prev.voiceName;
    persistPersonalitySettings(next);
    this.updateSnapshot({
      personalitySettings: next,
      ...(voiceChanged ? { elevenLabsError: null } : {}),
    });

    if (this.personalitySyncTimeoutId !== null) {
      window.clearTimeout(this.personalitySyncTimeoutId);
    }

    const voiceTuningChanged =
      partial.voiceToneProfile !== undefined ||
      partial.voicePitch !== undefined ||
      partial.voiceSpeed !== undefined;

    if (this.snapshot.connectionStatus === 'connected') {
      if (voiceChanged && !this.isSwitchingVoice) {
        void this.reconnectForVoiceChange();
        return;
      }
      if (partial.preferredLanguage !== undefined) {
        this.liveSession.sendLanguageContext(next.preferredLanguage);
      }
      this.personalitySyncTimeoutId = window.setTimeout(() => {
        this.personalitySyncTimeoutId = null;
        if (this.snapshot.connectionStatus === 'connected') {
          this.liveSession.sendPersonalitySettings(
            next.wittiness,
            next.confidence
          );
          if (voiceTuningChanged) {
            this.liveSession.sendVoiceCalibration({
              voiceToneProfile: next.voiceToneProfile,
              voicePitch: next.voicePitch,
              voiceSpeed: next.voiceSpeed,
            });
          }
        }
      }, 220);
    }
  }

  private async reconnectForVoiceChange(): Promise<void> {
    if (this.isSwitchingVoice || this.snapshot.connectionStatus !== 'connected') {
      return;
    }
    this.isSwitchingVoice = true;
    try {
      await this.disconnect();
      await this.connect();
    } finally {
      this.isSwitchingVoice = false;
    }
  }

  async previewVoice(): Promise<void> {
    void this.audioStreamer.ensureOutputContext();
    if (this.snapshot.isSpeakerMuted) {
      this.setSpeakerMuted(false);
    }
    const lang = this.snapshot.personalitySettings.preferredLanguage;
    const sampleText =
      lang === 'bn'
        ? 'নমস্কার! আমি মাইরা, আপনার থ্রিডি ভার্চুয়াল এআই অ্যাসিস্ট্যান্ট। এখন আমার কণ্ঠস্বর ও পিচ পরিষ্কার এবং স্বাভাবিক শোনাচ্ছে।'
        : lang === 'hi'
          ? 'नमस्ते! मैं मायरा हूँ, आपकी 3D वर्चुअल AI असिस्टेंट। मेरी आवाज़, गति और टोन अब आपके अनुसार सेट हैं।'
          : 'Hello. I am MYRA, your 3D virtual AI assistant. My pitch, speaking rate, and vocal profile are calibrated.';
    const targetLang: DetectedLanguage =
      lang === 'bn' ? 'Bengali' : lang === 'hi' ? 'Hindi' : 'English';
    await this.speakReply(sampleText, targetLang);
  }

  resetVoiceSettings(): void {
    this.setPersonalitySettings({
      voiceName: DEFAULT_PERSONALITY_SETTINGS.voiceName,
      voiceToneProfile: DEFAULT_PERSONALITY_SETTINGS.voiceToneProfile,
      voicePitch: DEFAULT_PERSONALITY_SETTINGS.voicePitch,
      voiceSpeed: DEFAULT_PERSONALITY_SETTINGS.voiceSpeed,
      outputVolume: DEFAULT_PERSONALITY_SETTINGS.outputVolume,
    });
  }

  resetPersonalitySettings(): void {
    this.setPersonalitySettings({ ...DEFAULT_PERSONALITY_SETTINGS });
  }

  async sendTextMessage(rawText: string): Promise<void> {
    const text = rawText.trim();
    if (!text) return;

    this.lastActivityAt = Date.now();
    this.stopTtsPlayback();
    this.audioStreamer.interruptPlayback();
    void this.audioStreamer.ensureOutputContext();

    const detected =
      this.snapshot.personalitySettings.preferredLanguage === 'bn'
        ? 'Bengali'
        : this.snapshot.personalitySettings.preferredLanguage === 'hi'
          ? 'Hindi'
          : this.snapshot.personalitySettings.preferredLanguage === 'en'
            ? 'English'
            : detectLanguageFromText(text);

    const userEntry: ConversationLogEntry = {
      id: `${Date.now()}-user-${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      text,
      language: detected,
      timestamp: Date.now(),
    };

    const nextHistory = [...this.snapshot.conversationHistory, userEntry].slice(
      -MAX_HISTORY_ENTRIES
    );
    persistConversationHistory(nextHistory);
    this.updateSnapshot({
      conversationHistory: nextHistory,
      detectedLanguage: detected,
      liveTranscriptPreview: { role: 'user', text },
      error: null,
    });

    if (this.snapshot.connectionStatus === 'connected') {
      this.liveSession.sendUserText(text);
      return;
    }

    this.updateSnapshot({ isThinking: true });
    try {
      const cameraFrameBase64 =
        this.snapshot.cameraStatus === 'active'
          ? this.captureCameraJpegBase64()
          : null;
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          preferredLanguage: this.snapshot.personalitySettings.preferredLanguage,
          wittiness: this.snapshot.personalitySettings.wittiness,
          confidence: this.snapshot.personalitySettings.confidence,
          ...(cameraFrameBase64 ? { cameraFrameBase64 } : {}),
          whatsappContacts: this.snapshot.whatsappContacts.map((c) => ({
            name: c.name,
            phone: c.phone,
          })),
          history: nextHistory.slice(-14).map((e) => ({
            role: e.role,
            text: e.text,
          })),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        reply?: string;
        detectedLanguage?: DetectedLanguage;
        emotion?: EmotionState;
        laptopAction?: {
          type?: string;
          appName?: string;
          windowCommand?: string;
          windowTarget?: string;
          url?: string;
          title?: string;
          mediaAction?: string;
          textToType?: string;
          pressEnter?: boolean;
          shortcut?: string;
          mouseAction?: string;
          mouseAmount?: number;
          brightnessMode?: string;
          brightnessLevel?: number;
          powerCommand?: string;
          workflowName?: string;
          workflowStepsJson?: string;
          whatsappContact?: string;
          whatsappPhone?: string;
          whatsappMessage?: string;
          autoSend?: boolean;
        };
        error?: string;
      };

      if (!res.ok || !data.ok || !data.reply) {
        throw new Error(data.error || 'MYRA could not generate a reply right now.');
      }

      let finalReply = data.reply.trim();
      const actionSpec = data.laptopAction;
      if (actionSpec && actionSpec.type && actionSpec.type !== 'none') {
        let actionResult: Record<string, unknown> | null = null;
        if (actionSpec.type === 'open_app' && actionSpec.appName) {
          actionResult = await this.executeBrowserAction('laptop_open_app', {
            app_name: actionSpec.appName,
          });
        } else if (actionSpec.type === 'window_control' && actionSpec.windowCommand) {
          actionResult = await this.executeBrowserAction('laptop_window_control', {
            command: actionSpec.windowCommand,
            ...(actionSpec.windowTarget ? { target: actionSpec.windowTarget } : {}),
          });
        } else if (actionSpec.type === 'open_url' && actionSpec.url) {
          actionResult = await this.executeBrowserAction('laptop_open_url', {
            url: actionSpec.url,
            ...(actionSpec.title ? { title: actionSpec.title } : {}),
          });
        } else if (actionSpec.type === 'media_control' && actionSpec.mediaAction) {
          actionResult = await this.executeBrowserAction('laptop_media_control', {
            action: actionSpec.mediaAction,
          });
        } else if (actionSpec.type === 'type_text' && actionSpec.textToType) {
          actionResult = await this.executeBrowserAction('laptop_type_text', {
            text: actionSpec.textToType,
            press_enter: Boolean(actionSpec.pressEnter),
            ...(actionSpec.appName ? { target_app: actionSpec.appName } : {}),
          });
        } else if (actionSpec.type === 'press_hotkey' && actionSpec.shortcut) {
          actionResult = await this.executeBrowserAction('laptop_press_hotkey', {
            shortcut: actionSpec.shortcut,
            ...(actionSpec.appName ? { target_app: actionSpec.appName } : {}),
          });
        } else if (actionSpec.type === 'mouse_action' && actionSpec.mouseAction) {
          actionResult = await this.executeBrowserAction('laptop_mouse_action', {
            action: actionSpec.mouseAction,
            ...(actionSpec.mouseAmount !== undefined
              ? { amount: actionSpec.mouseAmount }
              : {}),
          });
        } else if (
          actionSpec.type === 'brightness_control' &&
          actionSpec.brightnessMode
        ) {
          actionResult = await this.executeBrowserAction(
            'laptop_brightness_control',
            {
              mode: actionSpec.brightnessMode,
              ...(actionSpec.brightnessLevel !== undefined
                ? { level: actionSpec.brightnessLevel }
                : {}),
            }
          );
        } else if (actionSpec.type === 'power_control' && actionSpec.powerCommand) {
          actionResult = await this.executeBrowserAction('laptop_power_control', {
            command: actionSpec.powerCommand,
          });
        } else if (actionSpec.type === 'take_screenshot') {
          actionResult = await this.executeBrowserAction(
            'laptop_take_screenshot',
            {}
          );
        } else if (
          actionSpec.type === 'run_workflow' &&
          actionSpec.workflowStepsJson
        ) {
          try {
            const parsedSteps = JSON.parse(actionSpec.workflowStepsJson);
            if (Array.isArray(parsedSteps)) {
              actionResult = await this.executeBrowserAction(
                'laptop_run_workflow',
                {
                  name: actionSpec.workflowName || 'Automation Workflow',
                  steps: parsedSteps.map((s) => ({
                    action: String(s.action || ''),
                    payload_json:
                      typeof s.payload_json === 'string'
                        ? s.payload_json
                        : JSON.stringify(s.payload || {}),
                    delay_ms: s.delay_ms ?? s.delayMs ?? 650,
                  })),
                }
              );
            }
          } catch {
            actionResult = { ok: false, error: 'Invalid workflow steps format.' };
          }
        } else if (actionSpec.type === 'send_whatsapp') {
          actionResult = await this.executeBrowserAction('prepare_whatsapp_message', {
            contact: actionSpec.whatsappContact || actionSpec.whatsappPhone || '',
            ...(actionSpec.whatsappPhone ? { phone: actionSpec.whatsappPhone } : {}),
            message: actionSpec.whatsappMessage || '',
            auto_send: actionSpec.autoSend !== false,
          });
        } else if (actionSpec.type === 'save_whatsapp_contact') {
          actionResult = await this.executeBrowserAction('save_whatsapp_contact', {
            name: actionSpec.whatsappContact || '',
            phone: actionSpec.whatsappPhone || '',
          });
        } else if (actionSpec.type === 'system_info') {
          actionResult = await this.executeBrowserAction('laptop_system_info', {});
        }

        if (actionResult && actionResult.ok !== true) {
          const actionErr =
            typeof actionResult.error === 'string'
              ? actionResult.error
              : 'Local laptop agent is not connected on 127.0.0.1:3847.';
          finalReply = `${finalReply}\n\nNote: Action did not complete (${actionErr})`;
        } else if (
          actionSpec.type === 'send_whatsapp' &&
          actionResult?.ok === true &&
          actionResult.sent === false
        ) {
          finalReply = `${finalReply}\n\nNote: WhatsApp opened with your message pre-filled — please tap Send in WhatsApp.`;
        }
      }

      const replyLang: DetectedLanguage =
        data.detectedLanguage === 'Bengali' ||
        data.detectedLanguage === 'Hindi' ||
        data.detectedLanguage === 'English'
          ? data.detectedLanguage
          : detectLanguageFromText(finalReply);

      const emotionSnap = data.emotion
        ? this.emotionalEngine.applyShift({ emotion: data.emotion })
        : this.emotionalEngine.getSnapshot();

      const replyEntry: ConversationLogEntry = {
        id: `${Date.now()}-myra-${Math.random().toString(36).slice(2, 6)}`,
        role: 'myra',
        text: finalReply,
        language: replyLang,
        emotion: emotionSnap.currentEmotion,
        timestamp: Date.now(),
      };

      const updatedHistory = [
        ...this.snapshot.conversationHistory,
        replyEntry,
      ].slice(-MAX_HISTORY_ENTRIES);
      persistConversationHistory(updatedHistory);
      this.updateSnapshot({
        conversationHistory: updatedHistory,
        emotionalState: emotionSnap,
        detectedLanguage: replyLang,
        liveTranscriptPreview: { role: 'myra', text: finalReply },
        isThinking: false,
      });

      if (!this.snapshot.isSpeakerMuted) {
        await this.speakReply(finalReply, replyLang);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to send message to MYRA.';
      this.updateSnapshot({ isThinking: false, error: msg });
    }
  }

  private async speakReply(
    text: string,
    lang: DetectedLanguage
  ): Promise<void> {
    if (this.snapshot.isSpeakerMuted) return;

    this.stopTtsPlayback();
    this.audioStreamer.interruptPlayback();

    const controller = new AbortController();
    this.ttsAbortController = controller;

    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          text,
          voiceName: this.snapshot.personalitySettings.voiceName,
          voiceToneProfile: this.snapshot.personalitySettings.voiceToneProfile,
          voicePitch: this.snapshot.personalitySettings.voicePitch,
          voiceSpeed: this.snapshot.personalitySettings.voiceSpeed,
          language: lang,
        }),
      });

      if (!res.ok) {
        throw new Error(`TTS HTTP ${res.status}`);
      }

      const data = (await res.json()) as {
        ok?: boolean;
        audioBase64?: string;
        provider?: 'elevenlabs' | 'gemini' | 'gemini-fallback';
        elevenLabsConfigured?: boolean;
        fallbackReason?: string;
      };

      if (typeof data.elevenLabsConfigured === 'boolean') {
        this.updateSnapshot({ elevenLabsReady: data.elevenLabsConfigured });
      }

      if (controller.signal.aborted || this.snapshot.isSpeakerMuted) {
        return;
      }

      if (data.provider === 'elevenlabs') {
        if (this.snapshot.elevenLabsError) {
          this.updateSnapshot({ elevenLabsError: null });
        }
      } else if (data.provider === 'gemini-fallback' && data.fallbackReason) {
        this.updateSnapshot({ elevenLabsError: data.fallbackReason });
        this.pushActionFeedback('ElevenLabs Fallback', data.fallbackReason);
      }

      if (data.ok && data.audioBase64) {
        this.ttsActiveText = text;
        this.ttsCharIndex = 0;
        try {
          await this.audioStreamer.playWavBase64(
            data.audioBase64,
            this.snapshot.personalitySettings.voiceSpeed,
            this.snapshot.personalitySettings.voicePitch
          );
        } finally {
          if (this.ttsActiveText === text) {
            this.ttsActiveText = '';
          }
        }
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      // Fall back to browser speechSynthesis below if Gemini TTS is temporarily rate-limited
    } finally {
      if (this.ttsAbortController === controller) {
        this.ttsAbortController = null;
      }
    }

    if (!this.snapshot.isSpeakerMuted) {
      this.speakWithBrowserTts(text, lang);
    }
  }

  private speakWithBrowserTts(text: string, lang: DetectedLanguage): void {
    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      this.snapshot.isSpeakerMuted
    ) {
      return;
    }

    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      const targetTag =
        lang === 'Bengali' ? 'bn' : lang === 'Hindi' ? 'hi' : 'en';
      utterance.lang =
        lang === 'Bengali' ? 'bn-IN' : lang === 'Hindi' ? 'hi-IN' : 'en-US';

      const freshVoices = window.speechSynthesis.getVoices();
      const voices =
        freshVoices.length > 0 ? freshVoices : this.cachedSpeechVoices;
      const langMatches = voices.filter((v) =>
        v.lang.toLowerCase().startsWith(targetTag)
      );
      const femalePattern =
        /female|woman|zira|aria|jenny|natasha|neerja|kalpana|lekha|tanishaa|heera|swara|shreya|samantha|victoria|google.*(বাংলা|हिन्दी|uk|us)/i;

      // Never bind an English voice to Bengali/Hindi script (causes silence on Windows/Chrome);
      // let the browser pick its native language synthesizer when no matching voice is listed.
      const matchedVoice =
        langMatches.find((v) => femalePattern.test(v.name)) ??
        langMatches[0] ??
        (targetTag === 'en'
          ? voices.find(
              (v) =>
                v.lang.toLowerCase().startsWith('en') &&
                femalePattern.test(v.name)
            ) ?? voices.find((v) => v.lang.toLowerCase().startsWith('en'))
          : undefined);

      if (matchedVoice) {
        utterance.voice = matchedVoice;
      }

      const speechRate = Math.max(
        0.65,
        Math.min(1.5, this.snapshot.personalitySettings.voiceSpeed)
      );
      utterance.rate = speechRate;
      utterance.volume = Math.max(
        0,
        Math.min(1, this.snapshot.personalitySettings.outputVolume / 100)
      );
      utterance.pitch = this.snapshot.personalitySettings.voicePitch;

      const estDurationMs = Math.max(
        1800,
        Math.min(35000, Math.round((text.length * 74) / speechRate))
      );

      this.ttsSpeaking = true;
      this.ttsStartedAt = performance.now();
      this.ttsLastBoundaryAt = this.ttsStartedAt;
      this.ttsBoundaryImpulse = 0.7;
      this.ttsActiveText = text;
      this.ttsCharIndex = 0;
      this.ttsHasBoundaryEvents = false;
      this.ttsEstDurationMs = estDurationMs;
      this.audioStreamer.setExternalSpeaking(true);
      this.updateSnapshot({ state: 'speaking' });

      const finishTts = () => {
        if (this.ttsFallbackTimeoutId !== null) {
          window.clearTimeout(this.ttsFallbackTimeoutId);
          this.ttsFallbackTimeoutId = null;
        }
        this.ttsSpeaking = false;
        this.audioStreamer.setExternalSpeaking(false);
        this.ttsBoundaryImpulse = 0;
        this.ttsActiveText = '';
        this.ttsCharIndex = 0;
        this.ttsHasBoundaryEvents = false;
        if (this.snapshot.connectionStatus !== 'connected') {
          this.updateSnapshot({ state: 'idle' });
        } else {
          this.updateSnapshot({ state: 'listening' });
        }
      };

      utterance.onboundary = (event: SpeechSynthesisEvent) => {
        this.ttsBoundaryImpulse = 1.0;
        this.ttsLastBoundaryAt = performance.now();
        if (typeof event.charIndex === 'number' && event.charIndex >= 0) {
          this.ttsCharIndex = Math.min(text.length - 1, event.charIndex);
          this.ttsHasBoundaryEvents = true;
        }
      };
      utterance.onend = finishTts;
      utterance.onerror = finishTts;

      this.ttsFallbackTimeoutId = window.setTimeout(() => {
        if (this.ttsSpeaking) finishTts();
      }, estDurationMs + 1400);

      window.speechSynthesis.speak(utterance);
    } catch {
      this.ttsSpeaking = false;
      this.ttsActiveText = '';
      if (this.snapshot.connectionStatus !== 'connected') {
        this.updateSnapshot({ state: 'idle' });
      }
    }
  }

  private stopTtsPlayback(): void {
    if (this.ttsAbortController) {
      this.ttsAbortController.abort();
      this.ttsAbortController = null;
    }
    if (this.ttsFallbackTimeoutId !== null) {
      window.clearTimeout(this.ttsFallbackTimeoutId);
      this.ttsFallbackTimeoutId = null;
    }
    this.ttsSpeaking = false;
    this.audioStreamer.setExternalSpeaking(false);
    this.ttsBoundaryImpulse = 0;
    this.ttsActiveText = '';
    this.ttsCharIndex = 0;
    this.ttsHasBoundaryEvents = false;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speechSynthesis cancel errors
      }
    }
  }

  setConversationMode(mode: ConversationMode, notifySession = true): void {
    try {
      localStorage.setItem(STORAGE_MODE_KEY, mode);
    } catch {
      // Ignore storage errors
    }
    this.lastActivityAt = Date.now();
    this.consecutiveInitiatives = 0;
    this.nextInitiativeDelayMs = pickOrganicDelayMs(mode);
    this.updateSnapshot({
      conversationMode: mode,
      silenceRequested:
        mode === 'passive' ? this.snapshot.silenceRequested : false,
    });
    if (notifySession && this.snapshot.connectionStatus === 'connected') {
      this.liveSession.sendModeContext(mode);
    }
  }

  toggleQuietHoursRespect(): void {
    const next = !this.snapshot.respectQuietHours;
    try {
      localStorage.setItem(STORAGE_QUIET_HOURS_KEY, String(next));
    } catch {
      // Ignore storage errors
    }
    this.lastActivityAt = Date.now();
    this.updateSnapshot({
      respectQuietHours: next,
      isQuietHoursNow: isCurrentlyQuietHours(),
    });
  }

  clearError(): void {
    this.updateSnapshot({ error: null });
  }

  getScreenStream(): MediaStream | null {
    return this.screenStream;
  }

  clearScreenShareError(): void {
    this.updateSnapshot({ screenShareError: null });
  }

  async toggleScreenShare(): Promise<boolean> {
    if (
      this.snapshot.screenShareStatus === 'active' ||
      this.snapshot.screenShareStatus === 'starting'
    ) {
      this.stopScreenShare();
      return false;
    }
    return this.startScreenShare();
  }

  async startScreenShare(): Promise<boolean> {
    if (this.screenStream) {
      return true;
    }
    if (this.cameraStream) {
      this.stopCamera();
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getDisplayMedia !== 'function'
    ) {
      const msg =
        'Screen sharing (getDisplayMedia) is not supported in this browser.';
      this.updateSnapshot({
        screenShareStatus: 'error',
        screenShareError: msg,
        screenShareResolution: null,
      });
      return false;
    }

    this.updateSnapshot({
      screenShareStatus: 'starting',
      screenShareError: null,
    });

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          frameRate: { ideal: 2, max: 5 },
          width: { max: 1280 },
          height: { max: 720 },
        },
        audio: false,
      });

      const videoTrack = stream.getVideoTracks()[0];
      if (!videoTrack) {
        stream.getTracks().forEach((t) => t.stop());
        this.updateSnapshot({
          screenShareStatus: 'error',
          screenShareError: 'No screen video track was selected.',
        });
        return false;
      }

      this.screenStream = stream;
      videoTrack.onended = () => {
        this.stopScreenShare();
      };

      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      this.screenVideoEl = video;

      const canvas = document.createElement('canvas');
      this.screenCanvas = canvas;

      video.onloadedmetadata = () => {
        const vw = video.videoWidth || 1280;
        const vh = video.videoHeight || 720;
        this.updateSnapshot({
          screenShareResolution: `${vw}x${vh}`,
        });
        void video.play().catch(() => {});
        this.captureAndSendScreenFrame();
      };

      await video.play().catch(() => {});

      if (this.screenFrameIntervalId !== null) {
        window.clearInterval(this.screenFrameIntervalId);
      }
      this.screenFrameIntervalId = window.setInterval(() => {
        this.captureAndSendScreenFrame();
      }, 1000);

      this.updateSnapshot({
        screenShareStatus: 'active',
        screenShareError: null,
      });
      this.pushActionFeedback('Live Screen Active', 'MYRA can see your screen');
      if (this.snapshot.connectionStatus === 'connected') {
        this.liveSession.sendScreenShareContext(true);
      }
      return true;
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      const raw = err instanceof Error ? err.message : String(err);
      const isCancelled = name === 'AbortError' || /cancelled|canceled/i.test(raw);
      const inIframe =
        typeof window !== 'undefined' && window.self !== window.top;

      let msg = raw || 'Unable to start screen sharing.';
      if (isCancelled) {
        msg = 'Screen sharing selection was cancelled.';
      } else if (name === 'NotAllowedError' || name === 'SecurityError') {
        msg = inIframe
          ? 'Screen sharing was denied or blocked by iframe display-capture policy — allow screen sharing or open the app in a standalone tab.'
          : 'Screen sharing permission was denied. Allow screen capture when prompted.';
      }

      this.updateSnapshot({
        screenShareStatus: isCancelled ? 'inactive' : 'error',
        screenShareError: isCancelled ? null : msg,
        screenShareResolution: null,
      });
      return false;
    }
  }

  stopScreenShare(): void {
    if (this.screenFrameIntervalId !== null) {
      window.clearInterval(this.screenFrameIntervalId);
      this.screenFrameIntervalId = null;
    }
    if (this.screenStream) {
      for (const track of this.screenStream.getTracks()) {
        track.onended = null;
        track.stop();
      }
      this.screenStream = null;
    }
    if (this.screenVideoEl) {
      this.screenVideoEl.srcObject = null;
      this.screenVideoEl = null;
    }
    this.screenCanvas = null;

    const wasActive = this.snapshot.screenShareStatus === 'active';
    this.updateSnapshot({
      screenShareStatus: 'inactive',
      screenShareError: null,
      screenShareResolution: null,
    });
    if (wasActive && this.snapshot.connectionStatus === 'connected') {
      this.liveSession.sendScreenShareContext(false);
    }
  }

  private captureAndSendScreenFrame(): void {
    if (
      !this.screenVideoEl ||
      !this.screenCanvas ||
      this.snapshot.connectionStatus !== 'connected'
    ) {
      return;
    }

    const vw = this.screenVideoEl.videoWidth;
    const vh = this.screenVideoEl.videoHeight;
    if (!vw || !vh) return;

    const maxWidth = 1024;
    const scale = vw > maxWidth ? maxWidth / vw : 1;
    const targetW = Math.max(1, Math.round(vw * scale));
    const targetH = Math.max(1, Math.round(vh * scale));

    if (
      this.screenCanvas.width !== targetW ||
      this.screenCanvas.height !== targetH
    ) {
      this.screenCanvas.width = targetW;
      this.screenCanvas.height = targetH;
    }

    const ctx = this.screenCanvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(this.screenVideoEl, 0, 0, targetW, targetH);
    const dataUrl = this.screenCanvas.toDataURL('image/jpeg', 0.72);
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return;
    const base64Jpeg = dataUrl.slice(commaIdx + 1);
    if (base64Jpeg) {
      this.liveSession.sendVideoFrame(base64Jpeg, 'image/jpeg');
    }
  }

  getCameraStream(): MediaStream | null {
    return this.cameraStream;
  }

  clearCameraError(): void {
    this.updateSnapshot({ cameraError: null });
  }

  async toggleCamera(): Promise<boolean> {
    if (
      this.snapshot.cameraStatus === 'active' ||
      this.snapshot.cameraStatus === 'starting'
    ) {
      this.stopCamera();
      return false;
    }
    return this.startCamera();
  }

  async switchCameraFacing(): Promise<boolean> {
    const nextFacing: CameraFacingMode =
      this.snapshot.cameraFacingMode === 'user' ? 'environment' : 'user';
    this.updateSnapshot({ cameraFacingMode: nextFacing });
    if (
      this.snapshot.cameraStatus === 'active' ||
      this.snapshot.cameraStatus === 'starting'
    ) {
      this.stopCamera(true);
      return this.startCamera(nextFacing);
    }
    return false;
  }

  async startCamera(facingOverride?: CameraFacingMode): Promise<boolean> {
    if (this.cameraStream) {
      return true;
    }

    if (this.screenStream) {
      this.stopScreenShare();
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      const msg =
        'Live camera (getUserMedia) is not supported in this browser.';
      this.updateSnapshot({
        cameraStatus: 'error',
        cameraError: msg,
        cameraResolution: null,
      });
      return false;
    }

    const facing = facingOverride ?? this.snapshot.cameraFacingMode;
    this.updateSnapshot({
      cameraStatus: 'starting',
      cameraError: null,
      cameraFacingMode: facing,
    });

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facing },
            width: { ideal: 1280, max: 1280 },
            height: { ideal: 720, max: 720 },
            frameRate: { ideal: 15, max: 30 },
          },
          audio: false,
        });
      } catch (constraintErr) {
        const errName =
          constraintErr instanceof DOMException ? constraintErr.name : '';
        if (errName === 'OverconstrainedError') {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        } else {
          throw constraintErr;
        }
      }

      const videoTrack = stream.getVideoTracks()[0];
      if (!videoTrack) {
        stream.getTracks().forEach((t) => t.stop());
        this.updateSnapshot({
          cameraStatus: 'error',
          cameraError: 'No camera video track was found.',
          cameraResolution: null,
        });
        return false;
      }

      this.cameraStream = stream;
      videoTrack.onended = () => {
        this.stopCamera();
      };

      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      this.cameraVideoEl = video;

      const canvas = document.createElement('canvas');
      this.cameraCanvas = canvas;

      video.onloadedmetadata = () => {
        const vw = video.videoWidth || 1280;
        const vh = video.videoHeight || 720;
        this.updateSnapshot({
          cameraResolution: `${vw}x${vh}`,
        });
        void video.play().catch(() => {});
        this.captureAndSendCameraFrame();
      };

      await video.play().catch(() => {});

      if (this.cameraFrameIntervalId !== null) {
        window.clearInterval(this.cameraFrameIntervalId);
      }
      this.cameraFrameIntervalId = window.setInterval(() => {
        this.captureAndSendCameraFrame();
      }, 1000);

      this.updateSnapshot({
        cameraStatus: 'active',
        cameraError: null,
      });
      this.pushActionFeedback('Live Camera On', 'MYRA can see your live camera');
      if (this.snapshot.connectionStatus === 'connected') {
        this.liveSession.sendCameraContext(true);
      }
      return true;
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      const raw = err instanceof Error ? err.message : String(err);
      const inIframe =
        typeof window !== 'undefined' && window.self !== window.top;

      let msg = raw || 'Unable to access camera.';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        msg = inIframe
          ? 'Camera access was denied or blocked by iframe policy — allow camera permission or open MYRA in a standalone tab.'
          : 'Camera permission was denied. Allow camera access in your browser and try again.';
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        msg = 'No webcam or camera device was detected on this system.';
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        msg = 'Camera is currently in use by another application.';
      }

      this.updateSnapshot({
        cameraStatus: 'error',
        cameraError: msg,
        cameraResolution: null,
      });
      return false;
    }
  }

  stopCamera(preserveContext = false): void {
    if (this.cameraFrameIntervalId !== null) {
      window.clearInterval(this.cameraFrameIntervalId);
      this.cameraFrameIntervalId = null;
    }
    if (this.cameraStream) {
      for (const track of this.cameraStream.getTracks()) {
        track.onended = null;
        track.stop();
      }
      this.cameraStream = null;
    }
    if (this.cameraVideoEl) {
      this.cameraVideoEl.srcObject = null;
      this.cameraVideoEl = null;
    }
    this.cameraCanvas = null;

    const wasActive = this.snapshot.cameraStatus === 'active';
    this.updateSnapshot({
      cameraStatus: 'inactive',
      cameraError: null,
      cameraResolution: null,
    });
    if (
      !preserveContext &&
      wasActive &&
      this.snapshot.connectionStatus === 'connected'
    ) {
      this.liveSession.sendCameraContext(false);
    }
  }

  private captureCameraJpegBase64(): string | null {
    if (!this.cameraVideoEl || !this.cameraCanvas) {
      return null;
    }

    const vw = this.cameraVideoEl.videoWidth;
    const vh = this.cameraVideoEl.videoHeight;
    if (!vw || !vh) return null;

    const maxWidth = 1024;
    const scale = vw > maxWidth ? maxWidth / vw : 1;
    const targetW = Math.max(1, Math.round(vw * scale));
    const targetH = Math.max(1, Math.round(vh * scale));

    if (
      this.cameraCanvas.width !== targetW ||
      this.cameraCanvas.height !== targetH
    ) {
      this.cameraCanvas.width = targetW;
      this.cameraCanvas.height = targetH;
    }

    const ctx = this.cameraCanvas.getContext('2d');
    if (!ctx) return null;

    ctx.drawImage(this.cameraVideoEl, 0, 0, targetW, targetH);
    const dataUrl = this.cameraCanvas.toDataURL('image/jpeg', 0.74);
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    return dataUrl.slice(commaIdx + 1) || null;
  }

  private captureAndSendCameraFrame(): void {
    if (this.snapshot.connectionStatus !== 'connected') {
      return;
    }
    const base64Jpeg = this.captureCameraJpegBase64();
    if (base64Jpeg) {
      this.liveSession.sendVideoFrame(base64Jpeg, 'image/jpeg');
    }
  }

  cancelTimer(): void {
    if (this.timerIntervalId !== null) {
      window.clearInterval(this.timerIntervalId);
      this.timerIntervalId = null;
    }
    this.updateSnapshot({ activeTimer: null });
  }

  async checkLaptopBridge(): Promise<boolean> {
    this.updateSnapshot({
      laptopBridgeStatus: 'checking',
      laptopBridgeError: null,
    });
    const result = await this.laptopBridge.checkHealth();
    const connected = result.connected;
    this.updateSnapshot({
      laptopBridgeStatus: connected ? 'connected' : 'disconnected',
      laptopInfo: result.info,
      laptopBridgeError: result.error,
      sceneTelemetry: this.buildSceneTelemetry(
        connected ? this.snapshot.laptopSystemInfo : null,
        connected
      ),
    });
    if (connected) {
      void this.refreshLaptopTelemetry();
    }
    return connected;
  }

  clearLaptopActionFeedback(): void {
    this.updateSnapshot({ laptopActionFeedback: null });
  }

  async runConfirmedLaptopAction(
    action: LaptopActionType,
    payload: Record<string, unknown> = {},
    cardId?: string
  ): Promise<boolean> {
    this.workingUntilAt = Date.now() + 4500;
    this.updateSnapshot({
      laptopActionBusy: true,
      laptopActionFeedback: null,
    });

    try {
      const result = await this.laptopBridge.execute(action, payload);
      let nextSystemInfo = this.snapshot.laptopSystemInfo;

      if (result.ok && result.data) {
        if (action === 'system_info') {
          nextSystemInfo = this.parseSystemInfo(result.data);
        }

        const winCmd = String(payload.command ?? 'minimize');
        const winTarget = String(payload.target ?? '').trim();
        const waTarget = String(
          payload.contactName ?? (payload.phone ? `+${payload.phone}` : '')
        ).trim();
        const waSent = Boolean(result.data.sent);
        const successMessage =
          action === 'system_info' && nextSystemInfo
            ? `Fetched system info from ${nextSystemInfo.hostname}`
            : action === 'open_app'
              ? `Opened app "${String(result.data.openedApp ?? payload.appName ?? '')}" on laptop`
              : action === 'open_url'
                ? `Opened URL "${String(payload.url ?? '')}" on laptop`
                : action === 'window_control'
                  ? `Window "${winCmd.replace(/_/g, ' ')}" applied${winTarget ? ` to ${winTarget}` : ''}`
                  : action === 'send_whatsapp'
                    ? waSent
                      ? `Sent WhatsApp message to ${waTarget || 'recipient'}`
                      : `Opened WhatsApp for ${waTarget || 'recipient'} — press Send`
                    : action === 'type_text'
                      ? `Typed ${String(result.data.typedLength ?? String(payload.text ?? '').length)} characters on laptop`
                      : action === 'press_hotkey'
                        ? `Pressed shortcut "${String(payload.shortcut ?? '')}"`
                        : action === 'mouse_action'
                          ? `Mouse "${String(payload.action ?? '').replace(/_/g, ' ')}" done`
                          : action === 'brightness_control'
                            ? `Brightness updated${result.data.brightness !== undefined ? ` to ${result.data.brightness}%` : ''}`
                            : action === 'power_control'
                              ? String(result.data.message ?? `Power command "${String(payload.command ?? '')}" executed`)
                              : action === 'take_screenshot'
                                ? `Screenshot saved: ${String(result.data.savedPath ?? 'Desktop/MYRA-Screenshots')}`
                                : action === 'run_workflow'
                                  ? `Automation "${String(result.data.workflowName ?? payload.name ?? 'Workflow')}" completed (${String(result.data.completedSteps ?? '')} steps)`
                                  : `Sent media control "${String(payload.action ?? '')}"`;

        this.audioStreamer.playChime('action');
        this.pushActionFeedback('Laptop Action Done', successMessage);

        this.updateSnapshot({
          laptopBridgeStatus: 'connected',
          laptopInfo: this.laptopBridge.getInfo(),
          laptopBridgeError: null,
          laptopSystemInfo: nextSystemInfo,
          sceneTelemetry: this.buildSceneTelemetry(nextSystemInfo, true),
          laptopActionFeedback: { ok: true, message: successMessage },
          actionCards: cardId
            ? this.snapshot.actionCards.map((c) =>
                c.id === cardId
                  ? {
                      ...c,
                      subtitle: successMessage,
                      pendingLaptopAction: undefined,
                      whatsappSent: action === 'send_whatsapp' ? waSent : c.whatsappSent,
                      actionCompleted: true,
                      actionError: undefined,
                    }
                  : c
              )
            : this.snapshot.actionCards,
        });
        return true;
      }

      const rawErr =
        result.error ?? 'Local agent did not return {"ok": true}.';
      const errMsg = /unknown action:\s*(window_control|send_whatsapp|type_text|press_hotkey|mouse_action|brightness_control|power_control|take_screenshot|run_workflow)/i.test(rawErr)
        ? 'Your running myra-laptop-agent.mjs is an older version. Download the updated Agent (.mjs) v3.0 in Laptop Controls and restart it.'
        : rawErr;
      this.updateSnapshot({
        laptopBridgeStatus: result.bridgeConnected ? 'connected' : 'disconnected',
        laptopInfo: this.laptopBridge.getInfo(),
        laptopBridgeError: result.bridgeConnected ? null : errMsg,
        laptopActionFeedback: { ok: false, message: errMsg },
        actionCards: cardId
          ? this.snapshot.actionCards.map((c) =>
              c.id === cardId ? { ...c, actionError: errMsg } : c
            )
          : this.snapshot.actionCards,
      });
      return false;
    } finally {
      this.workingUntilAt = Math.max(this.workingUntilAt, Date.now() + 3600);
      this.updateSnapshot({ laptopActionBusy: false });
    }
  }

  async runAutomationMacro(macroId: string): Promise<boolean> {
    const macro = this.snapshot.automationMacros.find((m) => m.id === macroId);
    if (!macro) return false;
    return this.runConfirmedLaptopAction('run_workflow', {
      name: macro.name,
      steps: macro.steps.map((s) => ({
        action: s.action,
        payload: s.payload,
        delayMs: s.delayMs ?? 650,
      })),
    });
  }

  addAutomationMacro(
    rawName: string,
    rawDescription: string,
    steps: AutomationWorkflowStep[]
  ): { ok: boolean; error?: string } {
    const name = rawName.trim().slice(0, 48);
    if (!name) {
      return { ok: false, error: 'Automation name is required.' };
    }
    if (!Array.isArray(steps) || steps.length === 0) {
      return { ok: false, error: 'Add at least one automation step.' };
    }
    const macro: AutomationMacro = {
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      description:
        rawDescription.trim().slice(0, 120) || `${steps.length}-step automation`,
      builtin: false,
      steps: steps.slice(0, 12),
    };
    const next = [...this.snapshot.automationMacros, macro];
    persistAutomationMacros(next);
    this.updateSnapshot({ automationMacros: next });
    return { ok: true };
  }

  deleteAutomationMacro(macroId: string): void {
    const next = this.snapshot.automationMacros.filter(
      (m) => m.builtin || m.id !== macroId
    );
    persistAutomationMacros(next);
    this.updateSnapshot({ automationMacros: next });
  }

  addWhatsAppContact(
    rawName: string,
    rawPhone: string
  ): { ok: boolean; contact?: WhatsAppContact; error?: string } {
    const name = rawName.trim().replace(/\s+/g, ' ').slice(0, 60);
    const digits = rawPhone.replace(/[^\d]/g, '');
    if (!name) {
      return { ok: false, error: 'Contact name is required.' };
    }
    if (digits.length < 7 || digits.length > 15) {
      return {
        ok: false,
        error: 'Enter a valid phone number with country code (7 to 15 digits).',
      };
    }

    const existing = this.snapshot.whatsappContacts.find(
      (c) => c.name.toLowerCase() === name.toLowerCase()
    );
    const entry: WhatsAppContact = existing
      ? { ...existing, name, phone: digits }
      : {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name,
          phone: digits,
          createdAt: Date.now(),
        };

    const nextContacts = [
      entry,
      ...this.snapshot.whatsappContacts.filter((c) => c.id !== entry.id),
    ].slice(0, 100);

    persistWhatsAppContacts(nextContacts);
    this.updateSnapshot({ whatsappContacts: nextContacts });
    if (this.snapshot.connectionStatus === 'connected') {
      this.liveSession.sendWhatsAppContactsContext(
        nextContacts.map((c) => ({ name: c.name, phone: c.phone }))
      );
    }
    return { ok: true, contact: entry };
  }

  removeWhatsAppContact(id: string): void {
    const nextContacts = this.snapshot.whatsappContacts.filter((c) => c.id !== id);
    persistWhatsAppContacts(nextContacts);
    this.updateSnapshot({ whatsappContacts: nextContacts });
    if (this.snapshot.connectionStatus === 'connected') {
      this.liveSession.sendWhatsAppContactsContext(
        nextContacts.map((c) => ({ name: c.name, phone: c.phone }))
      );
    }
  }

  resolveWhatsAppRecipient(
    rawContact: string,
    explicitPhone?: string
  ): { contactName: string | null; phone: string | null } {
    const cleanedExplicit = String(explicitPhone ?? '').replace(/[^\d]/g, '');
    const trimmed = String(rawContact ?? '').trim();

    if (cleanedExplicit.length >= 7 && cleanedExplicit.length <= 15) {
      return {
        contactName: trimmed && !/^[\d+\s().-]+$/.test(trimmed) ? trimmed : null,
        phone: cleanedExplicit,
      };
    }

    if (trimmed) {
      const lower = trimmed.toLowerCase();
      const exactMatch = this.snapshot.whatsappContacts.find(
        (c) => c.name.toLowerCase() === lower
      );
      if (exactMatch) {
        return { contactName: exactMatch.name, phone: exactMatch.phone };
      }

      const partialMatch = this.snapshot.whatsappContacts.find((c) => {
        const cLower = c.name.toLowerCase();
        return cLower.includes(lower) || lower.includes(cLower);
      });
      if (partialMatch) {
        return { contactName: partialMatch.name, phone: partialMatch.phone };
      }

      const rawDigits = trimmed.replace(/[^\d]/g, '');
      if (
        rawDigits.length >= 7 &&
        rawDigits.length <= 15 &&
        /^[\d+\s().-]+$/.test(trimmed)
      ) {
        return { contactName: null, phone: rawDigits };
      }

      return { contactName: trimmed, phone: null };
    }

    return { contactName: null, phone: null };
  }

  async recordManualWhatsAppCard(
    targetLabel: string,
    message: string,
    waUrl: string | undefined,
    openedOk: boolean,
    sent = false,
    error?: string
  ): Promise<void> {
    const copied = await this.copyText(message);
    this.pushActionCard({
      kind: 'whatsapp',
      title: sent
        ? `WhatsApp Sent · ${targetLabel}`
        : `WhatsApp · ${targetLabel}`,
      subtitle: sent
        ? 'Sent via WhatsApp Desktop'
        : openedOk
          ? 'Opened in WhatsApp — review & press Send'
          : 'Could not send via local agent',
      url: waUrl,
      whatsappContact: targetLabel,
      whatsappMessage: message,
      whatsappSent: sent,
      autoCopied: copied,
      actionCompleted: openedOk,
      actionError: openedOk ? undefined : error,
    });
  }

  dismissActionCard(id: string): void {
    this.updateSnapshot({
      actionCards: this.snapshot.actionCards.filter((card) => card.id !== id),
    });
  }

  clearActionCards(): void {
    this.updateSnapshot({ actionCards: [] });
  }

  private pushActionCard(card: Omit<ActionCard, 'id' | 'timestamp'>): void {
    const entry: ActionCard = {
      ...card,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
    };
    const next = [entry, ...this.snapshot.actionCards].slice(0, 6);
    this.updateSnapshot({ actionCards: next });
  }

  getVisualizerMetrics(
    inputBins?: Uint8Array<ArrayBuffer>,
    outputBins?: Uint8Array<ArrayBuffer>
  ): {
    state: AssistantState;
    inputEnergy: number;
    outputEnergy: number;
    mood: AmbientMood;
    isMuted: boolean;
    emotion: EmotionState;
    emotionIntensity: number;
    emotionProfile: EmotionVisualProfile;
  } {
    const emotionSnap = this.emotionalEngine.getSnapshot();
    return {
      state: this.snapshot.state,
      inputEnergy: this.audioStreamer.getInputMetrics(inputBins),
      outputEnergy: this.audioStreamer.getOutputMetrics(outputBins),
      mood: this.snapshot.ambientMood,
      isMuted: this.snapshot.isMuted,
      emotion: emotionSnap.currentEmotion,
      emotionIntensity: emotionSnap.intensity,
      emotionProfile: this.emotionalEngine.getVisualProfile(),
    };
  }

  getLipSyncFrame(): LipSyncFrame {
    const emotionSnap = this.emotionalEngine.getSnapshot();
    const inputEnergy = this.audioStreamer.getInputMetrics();
    const bands = this.audioStreamer.getOutputLipSyncBands();
    const isLiveAudioSpeaking = this.audioStreamer.hasActivePlayback();

    let jawOpen = bands.jawOpen;
    let mouthWide = bands.mouthWide;
    let mouthRound = bands.mouthRound;
    let lipClose = bands.lipClose;
    let outputEnergy = bands.energy;

    if (isLiveAudioSpeaking) {
      const wavProgress = this.audioStreamer.getWavPlaybackProgress();
      const spokenText =
        this.ttsActiveText ||
        (this.snapshot.liveTranscriptPreview?.role === 'myra'
          ? this.snapshot.liveTranscriptPreview.text
          : '');

      if (wavProgress !== null && spokenText) {
        const floatIdx = findCharIndexAtProgress(spokenText, wavProgress);
        const viseme = sampleWordViseme(spokenText, floatIdx);

        if (bands.energy < 0.055 || (viseme.pause && bands.energy < 0.095)) {
          // Audio pause/silence: keep mouth naturally closed rather than hovering open
          jawOpen = 0;
          mouthWide = 0;
          mouthRound = 0;
          lipClose = Math.max(bands.lipClose, viseme.close * 0.72, 0.26);
        } else {
          const voicedScale = Math.min(1, bands.energy * 1.48);
          jawOpen = Math.min(
            1,
            bands.jawOpen * 0.56 + viseme.jaw * voicedScale * 0.44
          );
          mouthWide = Math.min(
            1,
            bands.mouthWide * 0.42 + viseme.wide * voicedScale * 0.58
          );
          mouthRound = Math.min(
            1,
            bands.mouthRound * 0.4 + viseme.round * voicedScale * 0.6
          );
          // Trigger crisp lip closure on bilabial M/B/P consonants when acoustic jaw dips
          lipClose = Math.min(
            1,
            Math.max(
              bands.lipClose,
              viseme.close * Math.max(0.2, 1 - bands.jawOpen * 0.72)
            )
          );
          if (viseme.close > 0.72 && bands.jawOpen < 0.38) {
            jawOpen *= 0.32;
          }
        }
      }
    } else if (this.ttsSpeaking) {
      const now = performance.now();
      const text = this.ttsActiveText;
      this.ttsBoundaryImpulse = Math.max(0, this.ttsBoundaryImpulse - 0.055);

      if (text) {
        let charPos: number;
        if (this.ttsHasBoundaryEvents) {
          // Locate current word boundaries around ttsCharIndex and sweep cleanly across its syllables
          let wordEnd = this.ttsCharIndex;
          while (wordEnd < text.length && !/\s/.test(text[wordEnd])) {
            wordEnd++;
          }
          const wordLen = Math.max(1, wordEnd - this.ttsCharIndex);
          const rate = Math.max(
            0.65,
            Math.min(1.5, this.snapshot.personalitySettings.voiceSpeed)
          );
          const estWordMs = Math.max(150, (wordLen * 72) / rate);
          const withinWord = Math.min(
            0.96,
            (now - this.ttsLastBoundaryAt) / estWordMs
          );
          charPos = Math.min(
            text.length - 1,
            this.ttsCharIndex + withinWord * wordLen
          );
        } else {
          const progress = Math.max(
            0,
            Math.min(1, (now - this.ttsStartedAt) / this.ttsEstDurationMs)
          );
          charPos = findCharIndexAtProgress(text, progress);
        }

        const viseme = sampleWordViseme(text, charPos);
        const syllableMicro =
          0.78 + 0.22 * Math.sin(((now - this.ttsStartedAt) / 1000) * 18.0);
        const impulseBoost = 1 + this.ttsBoundaryImpulse * 0.16;

        if (viseme.pause) {
          jawOpen = 0;
          mouthWide = 0;
          mouthRound = 0;
          lipClose = viseme.close;
          outputEnergy = 0.08;
        } else {
          jawOpen = Math.min(1, viseme.jaw * syllableMicro * impulseBoost);
          mouthWide = Math.min(1, viseme.wide * syllableMicro);
          mouthRound = Math.min(1, viseme.round * syllableMicro);
          lipClose = viseme.close;
          outputEnergy = Math.min(
            1,
            0.28 + jawOpen * 0.56 + this.ttsBoundaryImpulse * 0.22
          );
        }
      } else {
        const t = (now - this.ttsStartedAt) / 1000;
        const syllable =
          0.5 + 0.5 * Math.sin(t * 15.5) * Math.cos(t * 6.2 + 0.4);
        outputEnergy = Math.min(
          1,
          0.35 + syllable * 0.45 + this.ttsBoundaryImpulse * 0.25
        );
        jawOpen = Math.min(1, 0.16 + syllable * 0.52);
        mouthWide = Math.min(1, 0.22 + 0.4 * Math.abs(Math.sin(t * 9.5)));
        mouthRound = Math.min(1, 0.18 + 0.35 * Math.abs(Math.cos(t * 7.2)));
        lipClose = syllable < 0.18 ? 0.5 : 0;
      }
    }

    const isSpeaking =
      this.snapshot.state === 'speaking' || isLiveAudioSpeaking || this.ttsSpeaking;
    const isUserSpeaking =
      this.snapshot.state === 'listening' &&
      !this.snapshot.isMuted &&
      inputEnergy > 0.06;

    const isWorking =
      !isSpeaking &&
      (this.snapshot.laptopActionBusy || Date.now() < this.workingUntilAt);

    return {
      state: this.snapshot.state,
      isSpeaking,
      isUserSpeaking,
      isThinking: this.snapshot.isThinking,
      isWorking,
      inputEnergy,
      outputEnergy,
      jawOpen,
      mouthWide,
      mouthRound,
      lipClose,
      emotion: emotionSnap.currentEmotion,
      emotionIntensity: emotionSnap.intensity,
    };
  }

  clearConversationHistory(): void {
    this.activeTranscriptIds = { user: null, myra: null };
    try {
      localStorage.removeItem(STORAGE_HISTORY_KEY);
    } catch {
      // Ignore storage errors
    }
    this.updateSnapshot({
      conversationHistory: [],
      liveTranscriptPreview: null,
    });
  }

  deleteConversationEntry(id: string): void {
    if (this.activeTranscriptIds.user === id) {
      this.activeTranscriptIds.user = null;
    }
    if (this.activeTranscriptIds.myra === id) {
      this.activeTranscriptIds.myra = null;
    }
    const next = this.snapshot.conversationHistory.filter(
      (entry) => entry.id !== id
    );
    persistConversationHistory(next);
    this.updateSnapshot({ conversationHistory: next });
  }

  private handleTranscription(
    role: 'user' | 'myra',
    chunk: string,
    finished: boolean
  ): void {
    const otherRole = role === 'user' ? 'myra' : 'user';
    if (this.activeTranscriptIds[otherRole]) {
      this.finalizeTranscriptRole(otherRole);
    }

    const activeId = this.activeTranscriptIds[role];
    const currentEmotion = this.snapshot.emotionalState.currentEmotion;
    let nextHistory = this.snapshot.conversationHistory;

    if (activeId) {
      let updated = false;
      let latestCombined = '';
      nextHistory = nextHistory.map((entry) => {
        if (entry.id !== activeId) return entry;
        updated = true;
        let combined = entry.text;
        if (chunk) {
          if (
            chunk.length >= entry.text.length &&
            chunk.startsWith(entry.text)
          ) {
            combined = chunk;
          } else {
            combined = `${entry.text}${chunk}`;
          }
        }
        latestCombined = finished ? combined.trim() : combined;
        const detectedLang = detectLanguageFromText(latestCombined);
        return {
          ...entry,
          text: latestCombined,
          language: detectedLang,
          isStreaming: !finished,
          ...(role === 'myra' && currentEmotion !== 'neutral'
            ? { emotion: currentEmotion }
            : {}),
        };
      });

      if (updated) {
        const detectedLang = latestCombined
          ? detectLanguageFromText(latestCombined)
          : this.snapshot.detectedLanguage;
        if (finished) {
          this.activeTranscriptIds[role] = null;
          nextHistory = nextHistory.filter((e) => e.text.trim().length > 0);
          persistConversationHistory(nextHistory);
        }
        this.updateSnapshot({
          conversationHistory: nextHistory,
          detectedLanguage: detectedLang,
          liveTranscriptPreview: latestCombined.trim()
            ? { role, text: latestCombined.trim() }
            : this.snapshot.liveTranscriptPreview,
        });
        return;
      }
    }

    if (!chunk.trim()) {
      return;
    }

    const textClean = finished ? chunk.trim() : chunk.trimStart();
    const detectedLang = detectLanguageFromText(textClean);
    const newId = `${Date.now()}-${role}-${Math.random().toString(36).slice(2, 6)}`;
    const newEntry: ConversationLogEntry = {
      id: newId,
      role,
      text: textClean,
      language: detectedLang,
      timestamp: Date.now(),
      isStreaming: !finished,
      ...(role === 'myra' && currentEmotion !== 'neutral'
        ? { emotion: currentEmotion }
        : {}),
    };
    this.activeTranscriptIds[role] = finished ? null : newId;
    nextHistory = [...nextHistory, newEntry].slice(-MAX_HISTORY_ENTRIES);
    if (finished) {
      persistConversationHistory(nextHistory);
    }
    this.updateSnapshot({
      conversationHistory: nextHistory,
      detectedLanguage: detectedLang,
      liveTranscriptPreview: { role, text: textClean.trim() },
    });
  }

  private finalizeTranscriptRole(role: 'user' | 'myra'): void {
    const activeId = this.activeTranscriptIds[role];
    if (!activeId) return;
    this.activeTranscriptIds[role] = null;
    const nextHistory = this.snapshot.conversationHistory
      .map((entry) =>
        entry.id === activeId
          ? { ...entry, text: entry.text.trim(), isStreaming: false }
          : entry
      )
      .filter((entry) => entry.text.length > 0);
    persistConversationHistory(nextHistory);
    this.updateSnapshot({ conversationHistory: nextHistory });
  }

  private async cleanupOnFailure(errorMessage: string): Promise<void> {
    this.pendingDisconnectAfterSpeech = false;
    this.stopInitiativeMonitor();
    this.finalizeTranscriptRole('user');
    this.finalizeTranscriptRole('myra');
    if (this.pendingDisconnectFallbackId !== null) {
      window.clearTimeout(this.pendingDisconnectFallbackId);
      this.pendingDisconnectFallbackId = null;
    }
    this.liveSession.disconnect();
    await this.audioStreamer.stop();

    this.updateSnapshot({
      state: 'idle',
      connectionStatus: 'error',
      isAudioStreaming: false,
      isMuted: false,
      silenceRequested: false,
      error: errorMessage,
    });
  }

  private startInitiativeMonitor(): void {
    this.stopInitiativeMonitor();
    this.initiativeIntervalId = window.setInterval(() => {
      const quietHoursNow = isCurrentlyQuietHours();
      if (quietHoursNow !== this.snapshot.isQuietHoursNow) {
        this.updateSnapshot({ isQuietHoursNow: quietHoursNow });
      }

      if (this.snapshot.state !== 'listening' || this.snapshot.isMuted) {
        return;
      }

      const inputEnergy = this.audioStreamer.getInputMetrics();
      if (inputEnergy > 0.085) {
        this.cancelSpontaneousGreeting();
        this.lastActivityAt = Date.now();
        this.consecutiveInitiatives = 0;
        this.nextInitiativeDelayMs = pickOrganicDelayMs(
          this.snapshot.conversationMode
        );
        if (this.snapshot.silenceRequested) {
          this.updateSnapshot({ silenceRequested: false });
        }
        return;
      }

      const mode = this.snapshot.conversationMode;
      if (mode === 'passive' || this.snapshot.silenceRequested) {
        return;
      }

      if (
        typeof document !== 'undefined' &&
        document.visibilityState !== 'visible'
      ) {
        return;
      }

      if (this.snapshot.respectQuietHours && quietHoursNow) {
        return;
      }

      if (this.consecutiveInitiatives >= 2) {
        return;
      }

      const decayed = this.emotionalEngine.decayDuringIdle();
      if (decayed) {
        this.updateSnapshot({ emotionalState: decayed });
      }

      const elapsedMs = Date.now() - this.lastActivityAt;
      if (elapsedMs >= this.nextInitiativeDelayMs) {
        this.consecutiveInitiatives += 1;
        this.lastActivityAt = Date.now();
        this.nextInitiativeDelayMs = pickOrganicDelayMs(mode);
        this.liveSession.sendInitiativePrompt(
          mode,
          Math.round(elapsedMs / 1000),
          this.emotionalEngine.buildMemorySummary()
        );
      }
    }, 350);
  }

  private stopInitiativeMonitor(): void {
    this.cancelSpontaneousGreeting();
    if (this.initiativeIntervalId !== null) {
      window.clearInterval(this.initiativeIntervalId);
      this.initiativeIntervalId = null;
    }
  }

  private scheduleSpontaneousGreeting(): void {
    this.cancelSpontaneousGreeting();
    const mode = this.snapshot.conversationMode;
    if (mode === 'passive') return;
    if (
      typeof document !== 'undefined' &&
      document.visibilityState !== 'visible'
    ) {
      return;
    }

    this.greetingTimeoutId = window.setTimeout(() => {
      this.greetingTimeoutId = null;
      if (
        this.snapshot.state === 'listening' &&
        !this.snapshot.isMuted &&
        !this.snapshot.silenceRequested &&
        this.snapshot.conversationMode !== 'passive' &&
        !this.audioStreamer.hasActivePlayback()
      ) {
        this.lastActivityAt = Date.now();
        this.liveSession.sendSessionGreeting(
          this.emotionalEngine.buildMemorySummary()
        );
      }
    }, 450);
  }

  private cancelSpontaneousGreeting(): void {
    if (this.greetingTimeoutId !== null) {
      window.clearTimeout(this.greetingTimeoutId);
      this.greetingTimeoutId = null;
    }
  }

  private formatConnectError(err: unknown): {
    message: string;
    micDenied: boolean;
  } {
    if (err instanceof DOMException) {
      if (
        err.name === 'NotAllowedError' ||
        err.name === 'PermissionDeniedError'
      ) {
        return {
          message:
            'Microphone access was denied. Allow microphone permissions in your browser settings to talk with MYRA.',
          micDenied: true,
        };
      }
      if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        return {
          message:
            'No microphone was detected on this device. Connect a mic and try again.',
          micDenied: false,
        };
      }
      if (err.name === 'NotReadableError') {
        return {
          message:
            'Your microphone is currently busy in another app. Close it and tap to reconnect.',
          micDenied: false,
        };
      }
    }

    const message =
      err instanceof Error ? err.message : 'Unable to start voice session.';
    return { message, micDenied: false };
  }

  private async handleToolCalls(calls: LiveFunctionCall[]): Promise<void> {
    const responses: LiveFunctionResponse[] = [];

    for (const call of calls) {
      const name = call.name ?? '';
      const args = call.args ?? {};
      const result = await this.executeBrowserAction(name, args);
      responses.push({
        id: call.id,
        name,
        response: result,
      });
    }

    this.liveSession.sendToolResponses(responses);
  }

  private async executeBrowserAction(
    name: string,
    args: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    switch (name) {
      case 'chooseSilence': {
        this.lastActivityAt = Date.now();
        this.nextInitiativeDelayMs = pickOrganicDelayMs(
          this.snapshot.conversationMode
        );
        return { ok: true, stayedQuiet: true };
      }

      case 'updateEmotionalState': {
        const updated = this.emotionalEngine.applyShift({
          emotion: typeof args.emotion === 'string' ? args.emotion : undefined,
          intensity:
            typeof args.intensity === 'number' ? args.intensity : undefined,
          userTone: typeof args.userTone === 'string' ? args.userTone : undefined,
          preferredStyle:
            typeof args.preferredStyle === 'string'
              ? args.preferredStyle
              : undefined,
          momentNote:
            typeof args.momentNote === 'string' ? args.momentNote : undefined,
        });
        this.updateSnapshot({ emotionalState: updated });
        return {
          ok: true,
          currentEmotion: updated.currentEmotion,
          trajectory: updated.trajectory,
        };
      }

      case 'setConversationMode': {
        const rawMode = String(args.mode ?? '').toLowerCase() as ConversationMode;
        const mode = VALID_MODES.includes(rawMode) ? rawMode : 'natural';
        this.setConversationMode(mode, false);
        const label =
          mode === 'passive'
            ? 'Passive'
            : mode === 'proactive'
              ? 'Proactive'
              : 'Natural';
        this.pushActionFeedback('Initiative Mode', `Switched to ${label}`);
        return { ok: true, mode };
      }

      case 'silenceNow': {
        this.audioStreamer.interruptPlayback();
        this.lastActivityAt = Date.now();
        this.updateSnapshot({
          silenceRequested: true,
          state:
            this.snapshot.state === 'speaking'
              ? 'listening'
              : this.snapshot.state,
        });
        this.pushActionFeedback('Quiet Listening', 'Paused until you speak');
        return { ok: true, silenced: true };
      }

      case 'setAmbientMood': {
        const rawMood = String(args.mood ?? '').toLowerCase() as AmbientMood;
        const mood = VALID_MOODS.includes(rawMood) ? rawMood : 'cyan';
        this.setAmbientMood(mood);
        this.audioStreamer.playChime('action');
        this.pushActionFeedback('Ambient Aura', `Shifted lighting to ${mood}`);
        return { ok: true, appliedMood: mood };
      }

      case 'setTimer': {
        const rawSeconds = Number(args.seconds ?? 60);
        const totalSeconds = Math.max(
          1,
          Math.min(86400, Math.round(Number.isFinite(rawSeconds) ? rawSeconds : 60))
        );
        const label =
          typeof args.label === 'string' && args.label.trim().length > 0
            ? args.label.trim().slice(0, 32)
            : 'Timer';

        this.startTimer(totalSeconds, label);
        this.audioStreamer.playChime('action');
        this.pushActionFeedback('Timer Started', `${label} · ${totalSeconds}s`);
        return { ok: true, label, seconds: totalSeconds };
      }

      case 'cancelTimer': {
        const hadTimer = Boolean(this.snapshot.activeTimer);
        this.cancelTimer();
        this.pushActionFeedback(
          'Timer Cleared',
          hadTimer ? 'Active countdown cancelled' : 'No timer was running'
        );
        return { ok: true, cancelled: hadTimer };
      }

      case 'copyToClipboard': {
        const text = typeof args.text === 'string' ? args.text : '';
        const label =
          typeof args.label === 'string' && args.label.trim()
            ? args.label.trim()
            : 'Text';
        const copied = await this.copyText(text);
        if (copied) {
          this.audioStreamer.playChime('action');
          this.pushActionFeedback('Copied to Clipboard', `${label} ready to paste`);
        }
        return { ok: copied, characterCount: text.length };
      }

      case 'getDeviceStatus': {
        const status = await this.collectDeviceStatus();
        this.pushActionFeedback(
          'Device Checked',
          `${status.localTime} · ${status.timezone}`
        );
        return status;
      }

      case 'setMicMuted': {
        const muted = Boolean(args.muted);
        this.setMuted(muted);
        this.pushActionFeedback(
          muted ? 'Microphone Muted' : 'Microphone Live',
          muted ? 'Tap unmute anytime' : 'MYRA can hear you'
        );
        return { ok: true, muted };
      }

      case 'disconnectAssistant': {
        this.pendingDisconnectAfterSpeech = true;
        if (this.pendingDisconnectFallbackId !== null) {
          window.clearTimeout(this.pendingDisconnectFallbackId);
        }
        this.pendingDisconnectFallbackId = window.setTimeout(() => {
          if (this.pendingDisconnectAfterSpeech) {
            this.pendingDisconnectAfterSpeech = false;
            void this.disconnect();
          }
        }, 4500);
        return { ok: true, disconnectingAfterResponse: true };
      }

      case 'laptop_open_app': {
        const appName = String(args.app_name ?? '').trim();
        if (!appName) return { ok: false, error: 'Application name is required.' };

        const bridgeResult = await this.laptopBridge.execute('open_app', { appName });
        if (bridgeResult.ok) {
          const launchedLabel = String(bridgeResult.data?.openedApp ?? appName);
          const successMsg = `Opened "${launchedLabel}" on your laptop`;
          this.audioStreamer.playChime('action');
          this.pushActionFeedback('App Opened', launchedLabel);
          this.updateSnapshot({
            laptopBridgeStatus: 'connected',
            laptopInfo: this.laptopBridge.getInfo(),
            laptopBridgeError: null,
            laptopActionFeedback: { ok: true, message: successMsg },
          });
          this.pushActionCard({
            kind: 'laptop',
            title: `Opened app: ${launchedLabel}`,
            subtitle: successMsg,
            actionCompleted: true,
          });
          return {
            ok: true,
            executed: true,
            action: 'open_app',
            appName: launchedLabel,
            message: successMsg,
          };
        }

        const errMsg =
          bridgeResult.error ?? 'Local agent did not return {"ok": true}.';
        this.updateSnapshot({
          laptopBridgeStatus: bridgeResult.bridgeConnected
            ? 'connected'
            : 'disconnected',
          laptopInfo: this.laptopBridge.getInfo(),
          laptopBridgeError: bridgeResult.bridgeConnected ? null : errMsg,
          laptopActionFeedback: { ok: false, message: errMsg },
        });
        this.pushActionCard({
          kind: 'laptop',
          title: `Open app: ${appName}`,
          subtitle: 'Could not launch via local agent',
          actionError: errMsg,
          pendingLaptopAction: {
            action: 'open_app',
            payload: { appName },
            description: `Retry opening "${appName}" on laptop`,
          },
        });
        return {
          ok: false,
          executed: false,
          action: 'open_app',
          appName,
          error: errMsg,
          message: `Could not open ${appName}: ${errMsg}. Never claim it succeeded.`,
        };
      }

      case 'laptop_window_control': {
        const command = String(args.command ?? 'minimize').toLowerCase().trim();
        const target =
          typeof args.target === 'string' ? args.target.trim() : '';
        const payload = target ? { command, target } : { command };
        const bridgeResult = await this.laptopBridge.execute(
          'window_control',
          payload
        );

        const labelCmd = command.replace(/_/g, ' ');
        if (bridgeResult.ok) {
          const successMsg = `Window "${labelCmd}" executed${target ? ` for ${target}` : ''}`;
          this.audioStreamer.playChime('action');
          this.pushActionFeedback(
            'Window Control',
            target ? `${labelCmd}: ${target}` : labelCmd
          );
          this.updateSnapshot({
            laptopBridgeStatus: 'connected',
            laptopInfo: this.laptopBridge.getInfo(),
            laptopBridgeError: null,
            laptopActionFeedback: { ok: true, message: successMsg },
          });
          this.pushActionCard({
            kind: 'laptop',
            title: `Window: ${labelCmd}${target ? ` (${target})` : ''}`,
            subtitle: successMsg,
            actionCompleted: true,
          });
          return {
            ok: true,
            executed: true,
            action: 'window_control',
            command,
            target: target || null,
            message: successMsg,
          };
        }

        const rawErr =
          bridgeResult.error ?? 'Local agent did not return {"ok": true}.';
        const errMsg = /unknown action:\s*window_control/i.test(rawErr)
          ? 'Your running myra-laptop-agent.mjs is an older version without window_control. Download the updated Agent (.mjs) in Laptop Controls and restart it.'
          : rawErr;

        this.updateSnapshot({
          laptopBridgeStatus: bridgeResult.bridgeConnected
            ? 'connected'
            : 'disconnected',
          laptopInfo: this.laptopBridge.getInfo(),
          laptopBridgeError: bridgeResult.bridgeConnected ? null : errMsg,
          laptopActionFeedback: { ok: false, message: errMsg },
        });
        this.pushActionCard({
          kind: 'laptop',
          title: `Window: ${labelCmd}${target ? ` (${target})` : ''}`,
          subtitle: 'Could not run window control via local agent',
          actionError: errMsg,
          pendingLaptopAction: {
            action: 'window_control',
            payload,
            description: `Retry "${labelCmd}"${target ? ` for ${target}` : ''}`,
          },
        });
        return {
          ok: false,
          executed: false,
          action: 'window_control',
          command,
          target: target || null,
          error: errMsg,
          message: `Window command failed: ${errMsg}. Never claim it succeeded.`,
        };
      }

      case 'laptop_open_url': {
        let url = String(args.url ?? '').trim();
        if (url && !/^https?:\/\//i.test(url)) {
          url = `https://${url}`;
        }
        if (/^https?:\/\/(www\.)?youtube\.com\/?$/i.test(url)) {
          url = 'https://www.youtube.com';
        }
        const title =
          typeof args.title === 'string' && args.title.trim()
            ? args.title.trim()
            : url === 'https://www.youtube.com'
              ? 'YouTube'
              : url;

        const bridgeResult = await this.laptopBridge.execute('open_url', {
          url,
        });
        if (bridgeResult.ok) {
          const successMsg = `Opened ${url} via local agent`;
          this.audioStreamer.playChime('action');
          this.pushActionFeedback('Website Opened', title);
          this.updateSnapshot({
            laptopBridgeStatus: 'connected',
            laptopInfo: this.laptopBridge.getInfo(),
            laptopBridgeError: null,
            laptopActionFeedback: { ok: true, message: successMsg },
          });
          this.pushActionCard({
            kind: 'laptop',
            title: `Open URL: ${title}`,
            subtitle: successMsg,
            url,
            actionCompleted: true,
          });
          return {
            ok: true,
            executed: true,
            openedOnLaptop: true,
            action: 'open_url',
            url,
            message: successMsg,
          };
        }

        const errMsg =
          bridgeResult.error ?? 'Local agent did not return {"ok": true}.';
        this.updateSnapshot({
          laptopBridgeStatus: bridgeResult.bridgeConnected
            ? 'connected'
            : 'disconnected',
          laptopInfo: this.laptopBridge.getInfo(),
          laptopBridgeError: bridgeResult.bridgeConnected ? null : errMsg,
          laptopActionFeedback: { ok: false, message: errMsg },
        });
        this.pushActionCard({
          kind: 'laptop',
          title: `Open URL: ${title}`,
          subtitle: 'Failed to open via local agent',
          url,
          actionError: errMsg,
          pendingLaptopAction: {
            action: 'open_url',
            payload: { url },
            description: `Retry opening ${url} via local agent`,
          },
        });
        return {
          ok: false,
          executed: false,
          openedOnLaptop: false,
          url,
          error: errMsg,
          message: `Could not open ${title} via local agent: ${errMsg}. Never claim it succeeded.`,
        };
      }

      case 'laptop_media_control': {
        const action = String(args.action ?? '').trim();
        if (!action) return { ok: false, error: 'Media action is required.' };

        const bridgeResult = await this.laptopBridge.execute('media_control', {
          action,
        });
        if (bridgeResult.ok) {
          const label = action.replace(/_/g, ' ');
          const successMsg = `Executed media command: ${label}`;
          this.audioStreamer.playChime('action');
          this.pushActionFeedback('Media Control', label);
          this.updateSnapshot({
            laptopBridgeStatus: 'connected',
            laptopInfo: this.laptopBridge.getInfo(),
            laptopBridgeError: null,
            laptopActionFeedback: { ok: true, message: successMsg },
          });
          this.pushActionCard({
            kind: 'laptop',
            title: `Media: ${label}`,
            subtitle: successMsg,
            actionCompleted: true,
          });
          return {
            ok: true,
            executed: true,
            action,
            message: successMsg,
          };
        }

        const errMsg =
          bridgeResult.error ?? 'Local agent did not return {"ok": true}.';
        this.updateSnapshot({
          laptopBridgeStatus: bridgeResult.bridgeConnected
            ? 'connected'
            : 'disconnected',
          laptopInfo: this.laptopBridge.getInfo(),
          laptopBridgeError: bridgeResult.bridgeConnected ? null : errMsg,
          laptopActionFeedback: { ok: false, message: errMsg },
        });
        this.pushActionCard({
          kind: 'laptop',
          title: `Media control: ${action.replace(/_/g, ' ')}`,
          subtitle: 'Could not run media command via local agent',
          actionError: errMsg,
          pendingLaptopAction: {
            action: 'media_control',
            payload: { action },
            description: `Retry media command "${action}"`,
          },
        });
        return {
          ok: false,
          executed: false,
          action,
          error: errMsg,
          message: `Media command failed: ${errMsg}. Never claim it succeeded.`,
        };
      }

      case 'laptop_system_info': {
        const bridgeResult = await this.laptopBridge.execute('system_info', {});
        if (bridgeResult.ok && bridgeResult.data) {
          const nextSystemInfo = this.parseSystemInfo(bridgeResult.data);
          const cpuBit =
            typeof nextSystemInfo.cpuUsagePercent === 'number'
              ? ` · CPU ${nextSystemInfo.cpuUsagePercent}%`
              : '';
          const batBit =
            typeof nextSystemInfo.batteryPercent === 'number'
              ? ` · Battery ${nextSystemInfo.batteryPercent}%`
              : '';
          const successMsg = `${nextSystemInfo.hostname}${cpuBit} · ${nextSystemInfo.freeRamGb}/${nextSystemInfo.totalRamGb} GB RAM free${batBit}`;
          this.audioStreamer.playChime('action');
          this.pushActionFeedback('Laptop Info', successMsg);
          this.updateSnapshot({
            laptopBridgeStatus: 'connected',
            laptopInfo: this.laptopBridge.getInfo(),
            laptopBridgeError: null,
            laptopSystemInfo: nextSystemInfo,
            sceneTelemetry: this.buildSceneTelemetry(nextSystemInfo, true),
            laptopActionFeedback: { ok: true, message: successMsg },
          });
          return {
            ok: true,
            executed: true,
            ...nextSystemInfo,
          };
        }

        const errMsg =
          bridgeResult.error ?? 'Local agent did not return {"ok": true}.';
        this.updateSnapshot({
          laptopBridgeStatus: bridgeResult.bridgeConnected
            ? 'connected'
            : 'disconnected',
          laptopInfo: this.laptopBridge.getInfo(),
          laptopBridgeError: bridgeResult.bridgeConnected ? null : errMsg,
          laptopActionFeedback: { ok: false, message: errMsg },
        });
        return {
          ok: false,
          executed: false,
          error: errMsg,
          message: `Could not read laptop info: ${errMsg}. Never claim it succeeded.`,
        };
      }

      case 'laptop_type_text': {
        const text = String(args.text ?? '');
        if (!text.trim()) return { ok: false, error: 'Text to type is required.' };
        const pressEnter = Boolean(args.press_enter);
        const targetApp =
          typeof args.target_app === 'string' ? args.target_app.trim() : '';
        const payload = {
          text,
          pressEnter,
          ...(targetApp ? { targetApp } : {}),
        };
        const bridgeResult = await this.laptopBridge.execute('type_text', payload);
        if (bridgeResult.ok) {
          const successMsg = `Typed ${text.length} chars${targetApp ? ` into ${targetApp}` : ''}`;
          this.audioStreamer.playChime('action');
          this.pushActionFeedback('Keyboard Automation', successMsg);
          this.updateSnapshot({
            laptopBridgeStatus: 'connected',
            laptopInfo: this.laptopBridge.getInfo(),
            laptopBridgeError: null,
            laptopActionFeedback: { ok: true, message: successMsg },
          });
          this.pushActionCard({
            kind: 'laptop',
            title: `Typed Text${targetApp ? ` (${targetApp})` : ''}`,
            subtitle: successMsg,
            actionCompleted: true,
          });
          return { ok: true, executed: true, message: successMsg };
        }
        const rawErr = bridgeResult.error ?? 'Local agent did not return {"ok": true}.';
        const errMsg = /unknown action:\s*type_text/i.test(rawErr)
          ? 'Download the updated myra-laptop-agent.mjs (v3.0) in Laptop Controls and restart it.'
          : rawErr;
        this.updateSnapshot({
          laptopBridgeStatus: bridgeResult.bridgeConnected ? 'connected' : 'disconnected',
          laptopInfo: this.laptopBridge.getInfo(),
          laptopBridgeError: bridgeResult.bridgeConnected ? null : errMsg,
          laptopActionFeedback: { ok: false, message: errMsg },
        });
        return { ok: false, executed: false, error: errMsg, message: errMsg };
      }

      case 'laptop_press_hotkey': {
        const shortcut = String(args.shortcut ?? '').trim();
        if (!shortcut) return { ok: false, error: 'Shortcut is required.' };
        const targetApp =
          typeof args.target_app === 'string' ? args.target_app.trim() : '';
        const payload = {
          shortcut,
          ...(targetApp ? { targetApp } : {}),
        };
        const bridgeResult = await this.laptopBridge.execute('press_hotkey', payload);
        if (bridgeResult.ok) {
          const successMsg = `Pressed shortcut ${shortcut.toUpperCase()}`;
          this.audioStreamer.playChime('action');
          this.pushActionFeedback('Hotkey Pressed', shortcut.toUpperCase());
          this.updateSnapshot({
            laptopBridgeStatus: 'connected',
            laptopInfo: this.laptopBridge.getInfo(),
            laptopBridgeError: null,
            laptopActionFeedback: { ok: true, message: successMsg },
          });
          this.pushActionCard({
            kind: 'laptop',
            title: `Shortcut: ${shortcut.toUpperCase()}`,
            subtitle: successMsg,
            actionCompleted: true,
          });
          return { ok: true, executed: true, shortcut, message: successMsg };
        }
        const rawErr = bridgeResult.error ?? 'Local agent did not return {"ok": true}.';
        const errMsg = /unknown action:\s*press_hotkey/i.test(rawErr)
          ? 'Download the updated myra-laptop-agent.mjs (v3.0) in Laptop Controls and restart it.'
          : rawErr;
        this.updateSnapshot({
          laptopBridgeStatus: bridgeResult.bridgeConnected ? 'connected' : 'disconnected',
          laptopInfo: this.laptopBridge.getInfo(),
          laptopBridgeError: bridgeResult.bridgeConnected ? null : errMsg,
          laptopActionFeedback: { ok: false, message: errMsg },
        });
        return { ok: false, executed: false, error: errMsg, message: errMsg };
      }

      case 'laptop_mouse_action': {
        const action = String(args.action ?? 'click').trim();
        const amount =
          args.amount !== undefined ? Number(args.amount) : undefined;
        const bridgeResult = await this.laptopBridge.execute('mouse_action', {
          action,
          ...(amount !== undefined ? { amount } : {}),
        });
        if (bridgeResult.ok) {
          const successMsg = `Mouse "${action.replace(/_/g, ' ')}" done`;
          this.audioStreamer.playChime('action');
          this.pushActionFeedback('Mouse Automation', successMsg);
          this.updateSnapshot({
            laptopBridgeStatus: 'connected',
            laptopInfo: this.laptopBridge.getInfo(),
            laptopBridgeError: null,
            laptopActionFeedback: { ok: true, message: successMsg },
          });
          return { ok: true, executed: true, action, message: successMsg };
        }
        const rawErr = bridgeResult.error ?? 'Local agent did not return {"ok": true}.';
        const errMsg = /unknown action:\s*mouse_action/i.test(rawErr)
          ? 'Download the updated myra-laptop-agent.mjs (v3.0) in Laptop Controls and restart it.'
          : rawErr;
        this.updateSnapshot({
          laptopBridgeStatus: bridgeResult.bridgeConnected ? 'connected' : 'disconnected',
          laptopInfo: this.laptopBridge.getInfo(),
          laptopBridgeError: bridgeResult.bridgeConnected ? null : errMsg,
          laptopActionFeedback: { ok: false, message: errMsg },
        });
        return { ok: false, executed: false, error: errMsg, message: errMsg };
      }

      case 'laptop_brightness_control': {
        const mode = String(args.mode ?? 'up').trim();
        const level =
          args.level !== undefined ? Number(args.level) : undefined;
        const bridgeResult = await this.laptopBridge.execute(
          'brightness_control',
          { mode, ...(level !== undefined ? { level } : {}) }
        );
        if (bridgeResult.ok) {
          const nextLvl = bridgeResult.data?.brightness;
          const successMsg =
            nextLvl !== undefined
              ? `Laptop brightness set to ${nextLvl}%`
              : `Brightness ${mode} done`;
          this.audioStreamer.playChime('action');
          this.pushActionFeedback('Display Brightness', successMsg);
          this.updateSnapshot({
            laptopBridgeStatus: 'connected',
            laptopInfo: this.laptopBridge.getInfo(),
            laptopBridgeError: null,
            laptopActionFeedback: { ok: true, message: successMsg },
          });
          return { ok: true, executed: true, brightness: nextLvl, message: successMsg };
        }
        const rawErr = bridgeResult.error ?? 'Local agent did not return {"ok": true}.';
        const errMsg = /unknown action:\s*brightness_control/i.test(rawErr)
          ? 'Download the updated myra-laptop-agent.mjs (v3.0) in Laptop Controls and restart it.'
          : rawErr;
        this.updateSnapshot({
          laptopBridgeStatus: bridgeResult.bridgeConnected ? 'connected' : 'disconnected',
          laptopInfo: this.laptopBridge.getInfo(),
          laptopBridgeError: bridgeResult.bridgeConnected ? null : errMsg,
          laptopActionFeedback: { ok: false, message: errMsg },
        });
        return { ok: false, executed: false, error: errMsg, message: errMsg };
      }

      case 'laptop_power_control': {
        const command = String(args.command ?? 'lock').trim();
        const bridgeResult = await this.laptopBridge.execute('power_control', {
          command,
        });
        if (bridgeResult.ok) {
          const successMsg = String(
            bridgeResult.data?.message ?? `Power "${command}" executed`
          );
          this.audioStreamer.playChime('action');
          this.pushActionFeedback('Power Control', successMsg);
          this.updateSnapshot({
            laptopBridgeStatus: 'connected',
            laptopInfo: this.laptopBridge.getInfo(),
            laptopBridgeError: null,
            laptopActionFeedback: { ok: true, message: successMsg },
          });
          this.pushActionCard({
            kind: 'laptop',
            title: `Power: ${command.replace(/_/g, ' ')}`,
            subtitle: successMsg,
            actionCompleted: true,
          });
          return { ok: true, executed: true, command, message: successMsg };
        }
        const rawErr = bridgeResult.error ?? 'Local agent did not return {"ok": true}.';
        const errMsg = /unknown action:\s*power_control/i.test(rawErr)
          ? 'Download the updated myra-laptop-agent.mjs (v3.0) in Laptop Controls and restart it.'
          : rawErr;
        this.updateSnapshot({
          laptopBridgeStatus: bridgeResult.bridgeConnected ? 'connected' : 'disconnected',
          laptopInfo: this.laptopBridge.getInfo(),
          laptopBridgeError: bridgeResult.bridgeConnected ? null : errMsg,
          laptopActionFeedback: { ok: false, message: errMsg },
        });
        return { ok: false, executed: false, error: errMsg, message: errMsg };
      }

      case 'laptop_take_screenshot': {
        const bridgeResult = await this.laptopBridge.execute(
          'take_screenshot',
          {}
        );
        if (bridgeResult.ok) {
          const savedPath = String(
            bridgeResult.data?.savedPath ?? 'Desktop/MYRA-Screenshots'
          );
          const successMsg = `Screenshot saved at ${savedPath}`;
          this.audioStreamer.playChime('action');
          this.pushActionFeedback('Screenshot Captured', savedPath);
          this.updateSnapshot({
            laptopBridgeStatus: 'connected',
            laptopInfo: this.laptopBridge.getInfo(),
            laptopBridgeError: null,
            laptopActionFeedback: { ok: true, message: successMsg },
          });
          this.pushActionCard({
            kind: 'laptop',
            title: 'Laptop Screenshot Saved',
            subtitle: savedPath,
            actionCompleted: true,
          });
          return { ok: true, executed: true, savedPath, message: successMsg };
        }
        const rawErr = bridgeResult.error ?? 'Local agent did not return {"ok": true}.';
        const errMsg = /unknown action:\s*take_screenshot/i.test(rawErr)
          ? 'Download the updated myra-laptop-agent.mjs (v3.0) in Laptop Controls and restart it.'
          : rawErr;
        this.updateSnapshot({
          laptopBridgeStatus: bridgeResult.bridgeConnected ? 'connected' : 'disconnected',
          laptopInfo: this.laptopBridge.getInfo(),
          laptopBridgeError: bridgeResult.bridgeConnected ? null : errMsg,
          laptopActionFeedback: { ok: false, message: errMsg },
        });
        return { ok: false, executed: false, error: errMsg, message: errMsg };
      }

      case 'laptop_run_workflow': {
        const workflowName =
          typeof args.name === 'string' && args.name.trim()
            ? args.name.trim()
            : 'Automation Workflow';
        const rawSteps = Array.isArray(args.steps) ? args.steps : [];
        const steps = rawSteps.slice(0, 12).map((item) => {
          const rec = (item ?? {}) as Record<string, unknown>;
          let parsedPayload: Record<string, unknown> = {};
          if (typeof rec.payload_json === 'string') {
            try {
              const p = JSON.parse(rec.payload_json);
              if (p && typeof p === 'object') {
                parsedPayload = p as Record<string, unknown>;
              }
            } catch {
              parsedPayload = {};
            }
          } else if (rec.payload && typeof rec.payload === 'object') {
            parsedPayload = rec.payload as Record<string, unknown>;
          }
          return {
            action: String(rec.action ?? '').trim(),
            payload: parsedPayload,
            delayMs:
              rec.delay_ms !== undefined
                ? Number(rec.delay_ms)
                : rec.delayMs !== undefined
                  ? Number(rec.delayMs)
                  : 650,
          };
        });

        if (steps.length === 0) {
          return { ok: false, error: 'Workflow requires at least one step.' };
        }

        const bridgeResult = await this.laptopBridge.execute('run_workflow', {
          name: workflowName,
          steps,
        });
        if (bridgeResult.ok) {
          const completed = bridgeResult.data?.completedSteps ?? steps.length;
          const successMsg = `Workflow "${workflowName}" completed (${completed} steps)`;
          this.audioStreamer.playChime('action');
          this.pushActionFeedback('Automation Complete', successMsg);
          this.updateSnapshot({
            laptopBridgeStatus: 'connected',
            laptopInfo: this.laptopBridge.getInfo(),
            laptopBridgeError: null,
            laptopActionFeedback: { ok: true, message: successMsg },
          });
          this.pushActionCard({
            kind: 'laptop',
            title: `Automation: ${workflowName}`,
            subtitle: successMsg,
            actionCompleted: true,
          });
          return {
            ok: true,
            executed: true,
            workflowName,
            completedSteps: completed,
            message: successMsg,
          };
        }
        const rawErr = bridgeResult.error ?? 'Local agent did not return {"ok": true}.';
        const errMsg = /unknown action:\s*run_workflow/i.test(rawErr)
          ? 'Download the updated myra-laptop-agent.mjs (v3.0) in Laptop Controls and restart it.'
          : rawErr;
        this.updateSnapshot({
          laptopBridgeStatus: bridgeResult.bridgeConnected ? 'connected' : 'disconnected',
          laptopInfo: this.laptopBridge.getInfo(),
          laptopBridgeError: bridgeResult.bridgeConnected ? null : errMsg,
          laptopActionFeedback: { ok: false, message: errMsg },
        });
        this.pushActionCard({
          kind: 'laptop',
          title: `Automation: ${workflowName}`,
          subtitle: 'Automation workflow failed',
          actionError: errMsg,
          pendingLaptopAction: {
            action: 'run_workflow',
            payload: { name: workflowName, steps },
            description: `Retry automation "${workflowName}"`,
          },
        });
        return { ok: false, executed: false, error: errMsg, message: errMsg };
      }

      case 'search_web': {
        const query = String(args.query ?? '').trim();
        if (!query) return { ok: false, error: 'Search query is required.' };

        try {
          const res = await fetch('/api/tools/search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query, kind: 'web' }),
          });
          const data = (await res.json()) as {
            ok?: boolean;
            summary?: string;
            sources?: Array<{ title: string; uri: string }>;
            error?: string;
          };

          if (!res.ok || !data.ok) {
            return {
              ok: false,
              error: data.error ?? 'Web search failed.',
            };
          }

          const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(query)}`;
          this.audioStreamer.playChime('action');
          this.pushActionFeedback('Web Search Ready', query);
          this.pushActionCard({
            kind: 'search',
            title: query,
            subtitle: data.summary || 'Search results ready',
            url: searchUrl,
            sources: data.sources ?? [],
          });
          return {
            ok: true,
            summary: data.summary ?? '',
            sources: data.sources ?? [],
            url: searchUrl,
          };
        } catch (err) {
          return {
            ok: false,
            error: err instanceof Error ? err.message : 'Web search failed.',
          };
        }
      }

      case 'play_youtube_video': {
        const query = String(args.query ?? '').trim();
        const mood =
          typeof args.mood === 'string' && args.mood.trim()
            ? args.mood.trim()
            : undefined;
        if (!query) return { ok: false, error: 'Video query is required.' };

        try {
          const res = await fetch('/api/tools/youtube', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query }),
          });
          const data = (await res.json()) as {
            ok?: boolean;
            bestVideo?: {
              videoId: string;
              title: string;
              channel: string;
              url: string;
            } | null;
            fallbackSearchUrl?: string;
            error?: string;
          };

          const video = data.bestVideo ?? null;
          const url =
            video?.url ??
            data.fallbackSearchUrl ??
            `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;

          this.audioStreamer.playChime('action');
          this.pushActionFeedback(
            video ? 'Now Playing on YouTube' : 'YouTube Ready',
            video?.title ?? query
          );
          this.pushActionCard({
            kind: 'youtube',
            title: video?.title ?? query,
            subtitle: video
              ? `${video.channel} · Playing inside MYRA`
              : 'Tap Open on YouTube below',
            mood,
            url,
            embedVideoId: video?.videoId,
            autoPlayEmbed: Boolean(video?.videoId),
          });
          return {
            ok: true,
            title: video?.title ?? query,
            channel: video?.channel ?? 'YouTube',
            embedVideoId: video?.videoId ?? null,
            url,
            mood: mood ?? null,
          };
        } catch (err) {
          const fallbackUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
          this.pushActionCard({
            kind: 'youtube',
            title: query,
            subtitle: 'Tap Open on YouTube below',
            mood,
            url: fallbackUrl,
          });
          return {
            ok: false,
            url: fallbackUrl,
            error:
              err instanceof Error
                ? err.message
                : 'Unable to resolve YouTube video.',
          };
        }
      }

      case 'control_youtube_player': {
        const rawAction = String(args.action ?? '').toLowerCase().trim();
        const funcMap: Record<
          string,
          'playVideo' | 'pauseVideo' | 'mute' | 'unMute'
        > = {
          play: 'playVideo',
          resume: 'playVideo',
          pause: 'pauseVideo',
          stop: 'pauseVideo',
          mute: 'mute',
          unmute: 'unMute',
        };
        const func = funcMap[rawAction];
        if (!func) {
          return {
            ok: false,
            error: 'Unsupported YouTube player command. Use play, pause, mute, or unmute.',
          };
        }
        this.youtubeCommandCounter += 1;
        this.updateSnapshot({
          youtubeCommand: { id: this.youtubeCommandCounter, func },
        });
        this.pushActionFeedback('YouTube Player', `Command: ${rawAction}`);
        return { ok: true, action: rawAction, func };
      }

      case 'save_whatsapp_contact': {
        const name = String(args.name ?? '').trim();
        const phone = String(args.phone ?? '').trim();
        const saved = this.addWhatsAppContact(name, phone);
        if (!saved.ok || !saved.contact) {
          return {
            ok: false,
            error: saved.error ?? 'Could not save WhatsApp contact.',
          };
        }
        this.audioStreamer.playChime('action');
        this.pushActionFeedback(
          'Contact Saved',
          `${saved.contact.name} (+${saved.contact.phone})`
        );
        return {
          ok: true,
          contact: saved.contact,
          message: `Saved ${saved.contact.name} (+${saved.contact.phone}) to WhatsApp Contacts.`,
        };
      }

      case 'prepare_whatsapp_message': {
        const rawContact = String(args.contact ?? '').trim();
        const rawPhone = typeof args.phone === 'string' ? args.phone.trim() : '';
        const message = String(args.message ?? '').trim();
        const autoSend = args.auto_send !== false;

        const resolved = this.resolveWhatsAppRecipient(rawContact, rawPhone);
        if (!resolved.contactName && !resolved.phone) {
          return {
            ok: false,
            needsRecipient: true,
            error:
              'Recipient name or phone number is missing. Ask the user who they want to message on WhatsApp.',
          };
        }

        if (!message) {
          return {
            ok: false,
            needsMessage: true,
            error:
              'Message text is missing. Ask the user what message they want to send on WhatsApp.',
          };
        }

        const displayTarget = resolved.contactName
          ? resolved.phone
            ? `${resolved.contactName} (+${resolved.phone})`
            : resolved.contactName
          : `+${resolved.phone}`;
        const waUrl = resolved.phone
          ? `https://wa.me/${resolved.phone}?text=${encodeURIComponent(message)}`
          : undefined;
        const copied = await this.copyText(message);

        const waPayload: Record<string, unknown> = {
          ...(resolved.phone ? { phone: resolved.phone } : {}),
          ...(resolved.contactName ? { contactName: resolved.contactName } : {}),
          message,
          autoSend,
        };

        let bridgeResult = await this.laptopBridge.execute(
          'send_whatsapp',
          waPayload
        );
        let usedLegacyFallback = false;

        // If user is running an older agent without send_whatsapp AND we have a phone number,
        // gracefully fall back to open_url with https://wa.me/ click-to-chat.
        if (
          !bridgeResult.ok &&
          waUrl &&
          /unknown action:\s*send_whatsapp/i.test(bridgeResult.error ?? '')
        ) {
          bridgeResult = await this.laptopBridge.execute('open_url', {
            url: waUrl,
          });
          usedLegacyFallback = true;
        }

        const rawErr =
          bridgeResult.error ?? 'Local agent did not return {"ok": true}.';
        const formattedErr = /unknown action:\s*send_whatsapp/i.test(rawErr)
          ? 'Your running myra-laptop-agent.mjs is an older version without send_whatsapp. Download the updated Agent (.mjs) in Laptop Controls and restart it.'
          : rawErr;

        if (bridgeResult.ok) {
          const actuallySent =
            !usedLegacyFallback && Boolean(bridgeResult.data?.sent);
          const statusMsg = actuallySent
            ? `Sent WhatsApp message to ${displayTarget}`
            : `Opened WhatsApp for ${displayTarget} — review & press Send`;

          this.audioStreamer.playChime('action');
          this.pushActionFeedback(
            actuallySent ? 'WhatsApp Sent' : 'WhatsApp Opened',
            displayTarget
          );
          this.updateSnapshot({
            laptopBridgeStatus: 'connected',
            laptopInfo: this.laptopBridge.getInfo(),
            laptopBridgeError: null,
            laptopActionFeedback: { ok: true, message: statusMsg },
          });
          this.pushActionCard({
            kind: 'whatsapp',
            title: actuallySent
              ? `WhatsApp Sent · ${displayTarget}`
              : `WhatsApp · ${displayTarget}`,
            subtitle: actuallySent
              ? usedLegacyFallback
                ? 'Opened via wa.me'
                : 'Sent via WhatsApp Desktop'
              : 'Opened in WhatsApp — review & press Send',
            url: waUrl,
            whatsappContact: displayTarget,
            whatsappMessage: message,
            whatsappSent: actuallySent,
            autoCopied: copied,
            actionCompleted: true,
          });

          return {
            ok: true,
            sent: actuallySent,
            messageSent: actuallySent,
            requiresManualSend: !actuallySent,
            method: usedLegacyFallback
              ? 'wa-me-web'
              : String(bridgeResult.data?.method ?? 'whatsapp-desktop'),
            contact: displayTarget,
            phone: resolved.phone,
            contactName: resolved.contactName,
            message,
            ...(waUrl ? { url: waUrl } : {}),
            note: actuallySent
              ? `WhatsApp Desktop sent the message to ${displayTarget}.`
              : `WhatsApp opened with the message pre-filled for ${displayTarget}; tell the user to tap Send if needed.`,
          };
        }

        this.updateSnapshot({
          laptopBridgeStatus: bridgeResult.bridgeConnected
            ? 'connected'
            : 'disconnected',
          laptopInfo: this.laptopBridge.getInfo(),
          laptopBridgeError: bridgeResult.bridgeConnected ? null : formattedErr,
          laptopActionFeedback: { ok: false, message: formattedErr },
        });
        this.pushActionCard({
          kind: 'whatsapp',
          title: `WhatsApp · ${displayTarget}`,
          subtitle: 'Could not send via local agent',
          url: waUrl,
          whatsappContact: displayTarget,
          whatsappMessage: message,
          whatsappSent: false,
          autoCopied: copied,
          actionCompleted: false,
          actionError: formattedErr,
          pendingLaptopAction: {
            action: 'send_whatsapp',
            payload: waPayload,
            description: `Send WhatsApp message to ${displayTarget}: "${message}"`,
          },
        });

        return {
          ok: false,
          sent: false,
          messageSent: false,
          contact: displayTarget,
          phone: resolved.phone,
          contactName: resolved.contactName,
          message,
          ...(waUrl ? { url: waUrl } : {}),
          error: formattedErr,
          note: 'Do NOT claim the message was sent! Explain the exact error clearly (e.g., start or update myra-laptop-agent.mjs on Windows).',
        };
      }

      case 'prepare_sms_message': {
        const contact = String(args.contact ?? '').trim();
        const message = String(args.message ?? '').trim();
        if (!contact || !message) {
          return {
            ok: false,
            error: 'Both recipient contact and message text are required.',
          };
        }

        const smsUrl = `sms:${encodeURIComponent(contact)}?body=${encodeURIComponent(message)}`;
        const copied = await this.copyText(message);
        this.audioStreamer.playChime('action');
        this.pushActionFeedback('SMS Ready', `Prepared for ${contact}`);
        this.pushActionCard({
          kind: 'sms',
          title: `SMS to ${contact}`,
          subtitle: 'Review & tap Open Messages App to send manually',
          url: smsUrl,
          smsContact: contact,
          smsMessage: message,
          autoCopied: copied,
        });
        return {
          ok: true,
          url: smsUrl,
          contact,
          message,
          messageSent: false,
          requiresManualSend: true,
        };
      }

      default:
        return { ok: false, error: `Unknown action: ${name}` };
    }
  }

  private startTimer(totalSeconds: number, label: string): void {
    this.cancelTimer();
    const timer: ActiveTimer = {
      id: `${Date.now()}`,
      label,
      totalSeconds,
      remainingSeconds: totalSeconds,
      completed: false,
    };
    this.updateSnapshot({ activeTimer: timer });

    this.timerIntervalId = window.setInterval(() => {
      const current = this.snapshot.activeTimer;
      if (!current || current.id !== timer.id) return;

      if (current.remainingSeconds <= 1) {
        if (this.timerIntervalId !== null) {
          window.clearInterval(this.timerIntervalId);
          this.timerIntervalId = null;
        }
        this.audioStreamer.playChime('timer');
        this.triggerHaptic([80, 50, 80]);
        this.updateSnapshot({
          activeTimer: {
            ...current,
            remainingSeconds: 0,
            completed: true,
          },
        });
        return;
      }

      this.updateSnapshot({
        activeTimer: {
          ...current,
          remainingSeconds: current.remainingSeconds - 1,
        },
      });
    }, 1000);
  }

  private async copyText(text: string): Promise<boolean> {
    if (!text) return false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Ignore clipboard write errors
    }
    return false;
  }

  private async collectDeviceStatus(): Promise<{
    ok: boolean;
    localTime: string;
    localDate: string;
    timezone: string;
    online: boolean;
    language: string;
    screen: string;
    batteryPercentage: number | null;
    isCharging: boolean | null;
  }> {
    const now = new Date();
    const localTime = now.toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit',
    });
    const localDate = now.toLocaleDateString([], {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
    const timezone =
      Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';

    let batteryPercentage: number | null = null;
    let isCharging: boolean | null = null;
    const nav = navigator as Navigator & {
      getBattery?: () => Promise<{ level: number; charging: boolean }>;
    };

    if (typeof nav.getBattery === 'function') {
      try {
        const battery = await nav.getBattery();
        batteryPercentage = Math.round(battery.level * 100);
        isCharging = battery.charging;
      } catch {
        // Ignore unsupported battery API errors
      }
    }

    return {
      ok: true,
      localTime,
      localDate,
      timezone,
      online: navigator.onLine,
      language: navigator.language,
      screen: `${window.innerWidth}x${window.innerHeight}`,
      batteryPercentage,
      isCharging,
    };
  }

  private pushActionFeedback(title: string, detail: string): void {
    if (this.actionFeedbackTimeoutId !== null) {
      window.clearTimeout(this.actionFeedbackTimeoutId);
    }

    const feedback: ActionFeedback = {
      id: `${Date.now()}`,
      title,
      detail,
      timestamp: Date.now(),
    };
    this.updateSnapshot({ lastAction: feedback });

    this.actionFeedbackTimeoutId = window.setTimeout(() => {
      if (this.snapshot.lastAction?.id === feedback.id) {
        this.updateSnapshot({ lastAction: null });
      }
    }, 4200);
  }

  private triggerHaptic(pattern: number | number[]): void {
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    ) {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore haptic errors
      }
    }
  }

  private parseSystemInfo(d: Record<string, unknown>): LaptopSystemInfo {
    return {
      hostname: String(d.hostname ?? 'Unknown'),
      platform: String(d.platform ?? 'unknown'),
      release: String(d.release ?? ''),
      arch: String(d.arch ?? ''),
      cpuCount: Number(d.cpuCount ?? 0),
      cpuUsagePercent:
        typeof d.cpuUsagePercent === 'number' && Number.isFinite(d.cpuUsagePercent)
          ? Math.max(0, Math.min(100, Math.round(d.cpuUsagePercent)))
          : null,
      totalRamGb: Number(d.totalRamGb ?? 0),
      freeRamGb: Number(d.freeRamGb ?? 0),
      usedRamGb:
        typeof d.usedRamGb === 'number' && Number.isFinite(d.usedRamGb)
          ? d.usedRamGb
          : null,
      ramUsagePercent:
        typeof d.ramUsagePercent === 'number' && Number.isFinite(d.ramUsagePercent)
          ? Math.max(0, Math.min(100, Math.round(d.ramUsagePercent)))
          : null,
      batteryPercent:
        typeof d.batteryPercent === 'number' && Number.isFinite(d.batteryPercent)
          ? Math.max(0, Math.min(100, Math.round(d.batteryPercent)))
          : null,
      isCharging:
        typeof d.isCharging === 'boolean' ? d.isCharging : null,
      uptimeMinutes: Number(d.uptimeMinutes ?? 0),
    };
  }

  private buildSceneTelemetry(
    laptopSysInfo?: LaptopSystemInfo | null,
    bridgeConnected?: boolean
  ): SceneTelemetryData {
    const sys =
      laptopSysInfo !== undefined
        ? laptopSysInfo
        : this.snapshot?.laptopSystemInfo ?? null;
    const connected =
      bridgeConnected !== undefined
        ? bridgeConnected
        : this.snapshot?.laptopBridgeStatus === 'connected';

    const nav =
      typeof navigator !== 'undefined'
        ? (navigator as Navigator & { deviceMemory?: number })
        : undefined;
    const hwCores =
      nav && typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency > 0
        ? nav.hardwareConcurrency
        : 0;
    const deviceMem =
      nav && typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0
        ? nav.deviceMemory
        : null;

    let cpuPercent: number | null = null;
    let cpuLabel = hwCores ? `${hwCores} Cores` : 'Offline';
    let cpuDetail = hwCores ? `${hwCores} Threads` : 'Agent offline';

    let ramPercent: number | null = null;
    let ramLabel = deviceMem !== null ? `~${deviceMem} GB` : 'Offline';
    let ramDetail = deviceMem !== null ? 'Device Memory' : 'Agent offline';

    if (connected && sys) {
      cpuPercent =
        typeof sys.cpuUsagePercent === 'number'
          ? Math.max(0, Math.min(100, Math.round(sys.cpuUsagePercent)))
          : null;
      const coreCount = sys.cpuCount || hwCores;
      cpuLabel =
        cpuPercent !== null
          ? `${cpuPercent}%`
          : coreCount > 0
            ? `${coreCount} Cores`
            : 'Online';
      cpuDetail =
        coreCount > 0
          ? `${coreCount} Cores · ${sys.platform}`
          : sys.platform || 'Laptop CPU';

      if (sys.totalRamGb > 0) {
        const usedGb =
          typeof sys.usedRamGb === 'number'
            ? sys.usedRamGb
            : Math.max(0, Math.round((sys.totalRamGb - sys.freeRamGb) * 10) / 10);
        ramPercent =
          typeof sys.ramUsagePercent === 'number'
            ? Math.max(0, Math.min(100, Math.round(sys.ramUsagePercent)))
            : Math.max(0, Math.min(100, Math.round((usedGb / sys.totalRamGb) * 100)));
        ramLabel = `${ramPercent}%`;
        ramDetail = `${usedGb.toFixed(1)} / ${sys.totalRamGb.toFixed(1)} GB`;
      }
    }

    const batteryPercent =
      connected && sys && typeof sys.batteryPercent === 'number'
        ? sys.batteryPercent
        : this.batteryPercent;
    const isCharging =
      connected && sys && typeof sys.isCharging === 'boolean'
        ? sys.isCharging
        : this.isCharging;
    const hostname =
      connected && sys?.hostname
        ? sys.hostname
        : this.snapshot?.laptopInfo?.hostname ?? null;

    return {
      cpuLabel,
      cpuPercent,
      cpuDetail,
      ramLabel,
      ramPercent,
      ramDetail,
      batteryPercent,
      isCharging,
      bridgeConnected: connected,
      hostname,
    };
  }

  private async initBatteryMonitor(): Promise<void> {
    if (typeof navigator === 'undefined') return;
    const nav = navigator as Navigator & {
      getBattery?: () => Promise<{
        level: number;
        charging: boolean;
        addEventListener?: (type: string, listener: () => void) => void;
        removeEventListener?: (type: string, listener: () => void) => void;
      }>;
    };
    if (typeof nav.getBattery !== 'function') return;

    try {
      const battery = await nav.getBattery();
      const syncBattery = () => {
        this.batteryPercent = Math.max(
          0,
          Math.min(100, Math.round(battery.level * 100))
        );
        this.isCharging = Boolean(battery.charging);
        this.updateSnapshot({
          sceneTelemetry: this.buildSceneTelemetry(),
        });
      };
      syncBattery();
      battery.addEventListener?.('levelchange', syncBattery);
      battery.addEventListener?.('chargingchange', syncBattery);
      this.batteryCleanup = () => {
        battery.removeEventListener?.('levelchange', syncBattery);
        battery.removeEventListener?.('chargingchange', syncBattery);
      };
    } catch {
      // Ignore unsupported Battery API errors
    }
  }

  private startTelemetryPolling(): void {
    if (typeof window === 'undefined' || this.telemetryIntervalId !== null) {
      return;
    }
    this.telemetryIntervalId = window.setInterval(() => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState !== 'visible'
      ) {
        return;
      }
      if (this.snapshot.laptopBridgeStatus === 'connected') {
        void this.refreshLaptopTelemetry();
      }
    }, 4500);
  }

  private async refreshLaptopTelemetry(): Promise<void> {
    if (this.telemetryFetchInFlight) return;
    this.telemetryFetchInFlight = true;
    try {
      const bridgeResult = await this.laptopBridge.execute('system_info', {});
      if (bridgeResult.ok && bridgeResult.data) {
        const nextSystemInfo = this.parseSystemInfo(bridgeResult.data);
        this.updateSnapshot({
          laptopBridgeStatus: 'connected',
          laptopInfo: this.laptopBridge.getInfo(),
          laptopBridgeError: null,
          laptopSystemInfo: nextSystemInfo,
          sceneTelemetry: this.buildSceneTelemetry(nextSystemInfo, true),
        });
      } else if (!bridgeResult.bridgeConnected) {
        this.updateSnapshot({
          laptopBridgeStatus: 'disconnected',
          sceneTelemetry: this.buildSceneTelemetry(null, false),
        });
      }
    } finally {
      this.telemetryFetchInFlight = false;
    }
  }

  async destroy(): Promise<void> {
    this.stopTtsPlayback();
    this.stopInitiativeMonitor();
    this.stopScreenShare();
    this.stopCamera(true);
    if (typeof document !== 'undefined') {
      document.removeEventListener(
        'visibilitychange',
        this.handleVisibilityChange
      );
    }
    if (this.timerIntervalId !== null) {
      window.clearInterval(this.timerIntervalId);
    }
    if (this.telemetryIntervalId !== null) {
      window.clearInterval(this.telemetryIntervalId);
      this.telemetryIntervalId = null;
    }
    if (this.batteryCleanup) {
      this.batteryCleanup();
      this.batteryCleanup = null;
    }
    if (this.actionFeedbackTimeoutId !== null) {
      window.clearTimeout(this.actionFeedbackTimeoutId);
    }
    if (this.personalitySyncTimeoutId !== null) {
      window.clearTimeout(this.personalitySyncTimeoutId);
    }
    this.liveSession.disconnect();
    await this.audioStreamer.stop();
    this.listeners.clear();
  }
}