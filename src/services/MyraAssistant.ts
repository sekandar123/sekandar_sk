import { AudioStreamer } from './AudioStreamer';
import { authorizedFetch as fetch } from './DeviceAuthService';
import { EmotionalEngine, type EmotionVisualProfile } from './EmotionalEngine';
import {
  GESTURE_LABELS,
  HandGestureEngine,
  createEmptyHandPose,
  type HandGestureFrameUpdate,
  type HandGestureTriggeredEvent,
} from './HandGestureEngine';
import { LaptopBridge } from './LaptopBridge';
import { LipSyncEngine } from './LipSyncEngine';
import { LiveSession } from './LiveSession';
import { memoryService } from './MemoryService';
import { SpeakerVoiceLock } from './SpeakerVoiceLock';
import {
  VoiceRecognitionController,
  parseVoiceCommand,
  type VoiceCommandIntent,
} from './VoiceCommandParser';
import {
  MultiAgentOrchestrator,
  parseNaturalAgentIntent,
} from './MultiAgentOrchestrator';
import { VoiceManager } from './VoiceManager';
import {
  SafeApiError,
  normalizeNetworkError,
  parseJsonResponse,
  safeParseJsonBody,
} from '../utils/safeFetchJson';
import {
  AGENT_REGISTRY,
  resolveAgentIdFromName,
  type AgentId,
  type AgentToolAction,
} from '../types/agents';
import {
  VALID_MEMORY_CATEGORIES,
  type MemoryCategory,
  type MemoryLanguage,
  type MemoryPolarity,
} from '../types/memory';
import {
  ELEVENLABS_LEGACY_VOICE_ID,
  ELEVENLABS_MYRA_VOICE_ID,
  ELEVENLABS_SWEET_PRESETS,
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
  type CharacterAlignment,
  type ConversationLogEntry,
  type ConversationMode,
  type DetectedLanguage,
  type DualControlPendingConfirmation,
  type DualControlSnapshot,
  type DualHandFrameSnapshot,
  type ElevenLabsAccountStatus,
  type EmotionState,
  type GeneratedProjectFile,
  type GoogleMapCommandType,
  type GoogleMapControlCommand,
  type GoogleMapTelemetrySnapshot,
  type GoogleMapViewType,
  type GraphicsQuality,
  type HandGestureName,
  type HandLandmarkPoint,
  type HandPoseData,
  type IncomingWhatsAppEvent,
  type LaptopActionType,
  type LaptopSystemInfo,
  type LipSyncFrame,
  type LiveFunctionCall,
  type LiveFunctionResponse,
  type MicPermissionState,
  type ParticleGestureState,
  type PersonalitySettings,
  type PreferredLanguage,
  type SceneTelemetryData,
  type StageViewMode,
  type ThreeDModelPreset,
  THREE_D_MODEL_PRESETS,
  normalizeThreeDModelPreset,
  type VoiceLockSensitivity,
  type VoiceLockSnapshot,
  type VoiceName,
  type VoiceRecognitionStatus,
  type VoiceToneProfile,
  type VsCodeProjectSnapshot,
  type WhatsAppContact,
} from '../types/assistant';
import { getGalleryItemMeta } from '../three/galleryCatalog';

type SnapshotListener = (snapshot: AssistantSnapshot) => void;
type HandLandmarksListener = (landmarks: HandLandmarkPoint[] | null) => void;
type HandPoseListener = (pose: HandPoseData) => void;
type DualHandsListener = (frame: DualHandFrameSnapshot) => void;

export interface DualOnScreenControlItem {
  key:
    | 'wake_or_talk'
    | 'open_youtube'
    | 'volume_down'
    | 'volume_up'
    | 'play_pause'
    | 'toggle_mute'
    | 'tell_time'
    | 'close_current_tab';
  label: string;
  destructive?: boolean;
}

export const DUAL_ON_SCREEN_CONTROLS: ReadonlyArray<DualOnScreenControlItem> = [
  { key: 'wake_or_talk', label: 'Activate / Talk to MYRA' },
  { key: 'open_youtube', label: 'Open YouTube' },
  { key: 'volume_down', label: 'Volume Down (-15%)' },
  { key: 'volume_up', label: 'Volume Up (+15%)' },
  { key: 'play_pause', label: 'Play / Pause Media' },
  { key: 'toggle_mute', label: 'Mute / Unmute Mic' },
  { key: 'tell_time', label: 'Tell Current Time' },
  { key: 'close_current_tab', label: 'Close Current Tab', destructive: true },
];

const VALID_MOODS: AmbientMood[] = ['cyan', 'violet', 'rose', 'emerald', 'amber'];
const VALID_MODES: ConversationMode[] = ['passive', 'natural', 'proactive'];
const VALID_LANGUAGES: PreferredLanguage[] = ['auto', 'en', 'hi', 'bn'];
const VALID_VOICES: VoiceName[] = [
  ELEVENLABS_MYRA_VOICE_ID,
  ELEVENLABS_LEGACY_VOICE_ID,
  ...ELEVENLABS_SWEET_PRESETS.map((v) => v.id),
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
const STORAGE_SWEET_VOICE_MIGRATION_KEY = 'myra_sweet_jaan_voice_v1';
const STORAGE_HUMAN_VOICE_MIGRATION_KEY = 'myra_human_voice_v2';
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
  confidence: 74,
  preferredLanguage: 'auto',
  voiceName: ELEVENLABS_MYRA_VOICE_ID,
  voiceToneProfile: 'warm-companion',
  voicePitch: 1.0,
  graphicsQuality: 'auto',
  voiceSpeed: 1.0,
  outputVolume: 90,
  ttsQualityMode: 'expressive',
  voiceStudioClarity: true,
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

    let resolvedTone: VoiceToneProfile = VALID_TONE_PROFILES.includes(
      parsed.voiceToneProfile as VoiceToneProfile
    )
      ? (parsed.voiceToneProfile as VoiceToneProfile)
      : DEFAULT_PERSONALITY_SETTINGS.voiceToneProfile;
    let resolvedPitch = clampVoicePitch(
      parsed.voicePitch,
      DEFAULT_PERSONALITY_SETTINGS.voicePitch
    );
    let resolvedSpeed = clampVoiceSpeed(
      parsed.voiceSpeed,
      DEFAULT_PERSONALITY_SETTINGS.voiceSpeed
    );

    if (!localStorage.getItem(STORAGE_SWEET_VOICE_MIGRATION_KEY)) {
      localStorage.setItem(STORAGE_SWEET_VOICE_MIGRATION_KEY, '1');
      resolvedTone = 'warm-companion';
      resolvedPitch = DEFAULT_PERSONALITY_SETTINGS.voicePitch;
      resolvedSpeed = DEFAULT_PERSONALITY_SETTINGS.voiceSpeed;
      localStorage.setItem(
        STORAGE_PERSONALITY_KEY,
        JSON.stringify({
          ...parsed,
          voiceName: resolvedVoice,
          voiceToneProfile: resolvedTone,
          voicePitch: resolvedPitch,
          voiceSpeed: resolvedSpeed,
        })
      );
    }

    if (!localStorage.getItem(STORAGE_HUMAN_VOICE_MIGRATION_KEY)) {
      localStorage.setItem(STORAGE_HUMAN_VOICE_MIGRATION_KEY, '1');
      if (Math.abs(resolvedPitch - 1.04) < 0.02) resolvedPitch = 1.0;
      if (Math.abs(resolvedSpeed - 0.96) < 0.02) resolvedSpeed = 1.0;
      localStorage.setItem(
        STORAGE_PERSONALITY_KEY,
        JSON.stringify({
          ...parsed,
          voiceName: resolvedVoice,
          voiceToneProfile: resolvedTone,
          voicePitch: resolvedPitch,
          voiceSpeed: resolvedSpeed,
        })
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
      voiceToneProfile: resolvedTone,
      voicePitch: resolvedPitch,
      graphicsQuality: VALID_QUALITY.includes(
        parsed.graphicsQuality as GraphicsQuality
      )
        ? (parsed.graphicsQuality as GraphicsQuality)
        : DEFAULT_PERSONALITY_SETTINGS.graphicsQuality,
      voiceSpeed: resolvedSpeed,
      outputVolume: clampPersonalityLevel(
        parsed.outputVolume as number,
        DEFAULT_PERSONALITY_SETTINGS.outputVolume
      ),
      ttsQualityMode:
        parsed.ttsQualityMode === 'fast' ? 'fast' : 'expressive',
      voiceStudioClarity:
        typeof parsed.voiceStudioClarity === 'boolean'
          ? parsed.voiceStudioClarity
          : true,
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
    return { jaw: 0, wide: 0, round: 0, close: 0.34, pause: true };
  }
  if (/\s/.test(ch)) {
    return { jaw: 0.02, wide: 0.05, round: 0.02, close: 0.22, pause: true };
  }
  // Combining virama / nasal / candrabindu marks carry no extra jaw drop
  if (/[্्ংঃঁंःँ]/.test(ch)) {
    return { jaw: 0.14, wide: 0.18, round: 0.08, close: 0.14, pause: false };
  }

  const lower = ch.toLowerCase();

  // Bilabial lip-closure consonants (Latin + Devanagari + Bengali)
  if (/[mbpमबभपफমবভপফ]/.test(lower)) {
    return { jaw: 0.03, wide: 0.05, round: 0.06, close: 0.96, pause: false };
  }

  // Labiodental / slight lip-tuck consonants
  if (/[fvफ़व]/.test(lower)) {
    return { jaw: 0.12, wide: 0.2, round: 0.06, close: 0.56, pause: false };
  }

  // Bengali 'অ' (natural rounded 'aw/o' opening, distinct from open 'আ')
  if (ch === 'অ') {
    return { jaw: 0.62, wide: 0.12, round: 0.54, close: 0, pause: false };
  }

  // Open jaw vowels
  if (/[aअआाআা]/.test(lower)) {
    return { jaw: 0.86, wide: 0.22, round: 0.1, close: 0, pause: false };
  }

  // Rounded vowels
  if (/[ouwउऊओऔुूोौউঊওঔুূোৌ]/.test(lower)) {
    return { jaw: 0.44, wide: 0.04, round: 0.88, close: 0, pause: false };
  }

  // Diphthongs (ঐ, ঔ, ৈ, ৌ)
  if (/[ঐৈ]/.test(ch)) {
    return { jaw: 0.46, wide: 0.72, round: 0.08, close: 0, pause: false };
  }
  if (/[ঔৌ]/.test(ch)) {
    return { jaw: 0.48, wide: 0.1, round: 0.78, close: 0, pause: false };
  }

  // Wide front vowels
  if (/[eiyइईएऐिीेैইঈএিীে]/.test(lower)) {
    return { jaw: 0.38, wide: 0.84, round: 0.04, close: 0, pause: false };
  }

  // Bengali sibilants & affricates (শ, ষ, স, চ, ছ, জ, ঝ, য, য়)
  if (/[শষসচছজঝযয়]/.test(ch)) {
    return { jaw: 0.24, wide: 0.5, round: 0.08, close: 0.08, pause: false };
  }

  // Bengali dentals, retroflexes, liquids & nasals
  if (/[টঠডঢতথদধনণলরড়ঢ়]/.test(ch)) {
    return { jaw: 0.34, wide: 0.38, round: 0.08, close: 0.06, pause: false };
  }

  // Bengali velars & glottal (ক, খ, গ, ঘ, ঙ, হ)
  if (/[কখগঘঙহ]/.test(ch)) {
    return { jaw: 0.44, wide: 0.26, round: 0.1, close: 0.04, pause: false };
  }

  // Nasal/other voiced & alveolar/velar consonants carry mild mouth opening
  if (/[rln]/.test(lower)) {
    return { jaw: 0.28, wide: 0.38, round: 0.08, close: 0.06, pause: false };
  }

  // Remaining Devanagari / Bengali consonants often include an inherent vowel sound
  if (/[\u0915-\u0939\u0995-\u09B9]/.test(ch)) {
    return { jaw: 0.4, wide: 0.3, round: 0.1, close: 0.06, pause: false };
  }

  // Sibilants & general consonants
  if (/[szcjtkdghqx]/.test(lower)) {
    return { jaw: 0.22, wide: 0.42, round: 0.08, close: 0.08, pause: false };
  }

  return { jaw: 0.28, wide: 0.32, round: 0.08, close: 0.05, pause: false };
}

function getCharTimelineWeight(ch: string): number {
  if (/[.!?।]/.test(ch)) return 3.6;
  if (/[,;:—\-]/.test(ch)) return 2.4;
  if (/\s/.test(ch)) return 1.15;
  if (/[्্ংঃঁंःँ]/.test(ch)) return 0.22;
  if (/[aeiouअआइईउऊएऐओऔािीुूेैोौঅআএঐওঔািীুূেৈোৌ]/i.test(ch)) return 1.28;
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

function classifyPairOrCharViseme(text: string, idx: number): VisemePose {
  const ch = text[idx] ?? '';
  const next = (text[idx + 1] ?? '').toLowerCase();
  const pair = `${ch.toLowerCase()}${next}`;

  if (pair === 'oo' || pair === 'ou' || pair === 'au' || pair === 'ow' || pair === 'qu' || pair === 'wh') {
    return { jaw: 0.46, wide: 0.04, round: 0.9, close: 0, pause: false };
  }
  if (pair === 'ee' || pair === 'ea' || pair === 'ey') {
    return { jaw: 0.36, wide: 0.86, round: 0.04, close: 0, pause: false };
  }
  if (pair === 'aa' || pair === 'ah') {
    return { jaw: 0.86, wide: 0.22, round: 0.1, close: 0, pause: false };
  }
  if (pair === 'ph' || pair === 'bh') {
    return { jaw: 0.06, wide: 0.08, round: 0.06, close: 0.9, pause: false };
  }
  if (pair === 'sh' || pair === 'ch' || pair === 'th') {
    return { jaw: 0.24, wide: 0.46, round: 0.1, close: 0.08, pause: false };
  }

  // Bengali conjunct vowel signs following a consonant (কার/ফলা)
  if (/[\u0995-\u09B9]/.test(ch) && /[ািীুূেৈোৌ]/.test(next)) {
    return classifyCharViseme(next);
  }
  // Bengali conjunct consonant suppressed by hasanta (হসন্ত)
  if (/[\u0995-\u09B9]/.test(ch) && next === '্') {
    if (/[মবভপফ]/.test(ch)) {
      return { jaw: 0.02, wide: 0.05, round: 0.05, close: 0.95, pause: false };
    }
    return { jaw: 0.18, wide: 0.28, round: 0.08, close: 0.1, pause: false };
  }

  return classifyCharViseme(ch);
}

function sampleWordViseme(text: string, floatCharIdx: number): VisemePose {
  if (!text) return SILENT_VISEME;
  const len = text.length;
  const clampedIdx = Math.max(0, Math.min(len - 1, floatCharIdx));
  const i0 = Math.floor(clampedIdx);
  const i1 = Math.min(len - 1, i0 + 1);
  const t = clampedIdx - i0;

  const v0 = classifyPairOrCharViseme(text, i0);
  const v1 = classifyPairOrCharViseme(text, i1);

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
  private lipSyncEngine = new LipSyncEngine();
  private emotionalEngine: EmotionalEngine;
  private laptopBridge: LaptopBridge;
  private liveSession: LiveSession;
  private speakerVoiceLock: SpeakerVoiceLock;
  private voiceLockUnsubscribe: (() => void) | null = null;
  private memoryUnsubscribe: (() => void) | null = null;
  private lastMemoryDigest = '';
  private lastMemoryConsent: boolean = memoryService.getMemoryConsent();
  private conversationSummaryTurnMark = 0;
  private listeners = new Set<SnapshotListener>();

  private timerIntervalId: number | null = null;
  private initiativeIntervalId: number | null = null;
  private greetingTimeoutId: number | null = null;
  private openingGreetingActive = false;
  private openingServerTurnCompleted = false;
  private openingAudioPlayedOnce = false;
  private openingGreetingFallbackId: number | null = null;
  private openingGreetingReleaseId: number | null = null;
  private actionFeedbackTimeoutId: number | null = null;
  private personalitySyncTimeoutId: number | null = null;
  private pendingDisconnectAfterSpeech = false;
  private pendingDisconnectFallbackId: number | null = null;

  private lastActivityAt = Date.now();
  private nextInitiativeDelayMs = pickOrganicDelayMs('natural');
  private consecutiveInitiatives = 0;
  private youtubeCommandCounter = 0;
  private browserOpenCounter = 0;
  private vsCodeOpenCounter = 0;
  private mapsOpenCounter = 0;
  private mapsCommandCounter = 0;
  private seenIncomingWhatsAppIds = new Set<string>();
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
  private cameraPresenceCanvas: HTMLCanvasElement | null = null;
  private cameraPresenceState: 'unknown' | 'absent' | 'present' = 'unknown';
  private cameraAbsentSince = 0;
  private lastCameraPresenceGreetingAt = 0;
  private cameraPrevFrameGray: Uint8Array | null = null;
  private cameraPresenceStableTicks = 0;
  private cameraAbsentTicks = 0;
  private dualCompositeCanvas: HTMLCanvasElement | null = null;
  private remoteScreenFrameBase64: string | null = null;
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
  private speechGeneration = 0;
  private activeBrowserUtterance: SpeechSynthesisUtterance | null = null;
  private cachedSpeechVoices: SpeechSynthesisVoice[] = [];
  private isSwitchingVoice = false;
  private batteryPercent: number | null = null;
  private isCharging: boolean | null = null;
  private telemetryIntervalId: number | null = null;
  private telemetryFetchInFlight = false;
  private batteryCleanup: (() => void) | null = null;
  private workingUntilAt = 0;
  private wakeLockSentinel: { release: () => Promise<void> } | null = null;
  private handGestureEngine: HandGestureEngine;
  private voiceRecognition: VoiceRecognitionController;
  private handLandmarksListeners = new Set<HandLandmarksListener>();
  private latestHandLandmarks: HandLandmarkPoint[] | null = null;
  private handPoseListeners = new Set<HandPoseListener>();
  private latestHandPose: HandPoseData = createEmptyHandPose();
  private dualHandsListeners = new Set<DualHandsListener>();
  private latestDualHands: DualHandFrameSnapshot = {
    hands: [],
    handsCount: 0,
    handDistance: null,
    timestamp: 0,
  };
  private lastParticleVoiceAtByKey = new Map<string, number>();
  private lastParticleVoiceGlobalAt = 0;
  private lastDualFrameUpdateAt = 0;
  private lastDualFrameHoldBucket = -1;
  private mediaPaused = false;
  private lastVoiceCommandAt = 0;
  private lastVoiceCommandIntent = '';
  private consumedLiveTranscriptIds = new Set<string>();
  private lastLiveInstantSwitchAt = 0;
  private lastLiveInstantSwitchTarget: AgentId | null = null;
  private pendingUiActionHandlers: {
    onConfirm?: () => void;
    onCancel?: () => void;
  } = {};

  private voiceManager: VoiceManager;
  private voiceManagerUnsubscribe: (() => void) | null = null;
  private multiAgentOrchestrator: MultiAgentOrchestrator;
  private snapshot: AssistantSnapshot;
  private skipNextOpeningGreeting = false;

  private async acquireWakeLock(): Promise<void> {
    if (this.wakeLockSentinel) return;
    try {
      const nav = navigator as Navigator & {
        wakeLock?: {
          request: (type: 'screen') => Promise<{
            release: () => Promise<void>;
            addEventListener?: (evt: string, cb: () => void) => void;
          }>;
        };
      };
      if (nav.wakeLock && typeof nav.wakeLock.request === 'function') {
        const sentinel = await nav.wakeLock.request('screen');
        this.wakeLockSentinel = sentinel;
        sentinel.addEventListener?.('release', () => {
          if (this.wakeLockSentinel === sentinel) {
            this.wakeLockSentinel = null;
          }
        });
      }
    } catch {
      // Wake Lock not supported or blocked in power-saver mode
    }
  }

  private async releaseWakeLock(): Promise<void> {
    const sentinel = this.wakeLockSentinel;
    this.wakeLockSentinel = null;
    if (sentinel) {
      try {
        await sentinel.release();
      } catch {
        // Ignore release failure
      }
    }
  }

  private handleVisibilityChange = () => {
    this.lastActivityAt = Date.now();
    this.updateSnapshot({ isQuietHoursNow: isCurrentlyQuietHours() });
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      if (this.snapshot.connectionStatus === 'connected') {
        void this.audioStreamer.resumeContextsIfNeeded();
        void this.acquireWakeLock();
      }
      if (this.snapshot.laptopBridgeStatus === 'connected') {
        void this.refreshLaptopTelemetry();
      }
    }
  };

  constructor() {
    this.audioStreamer = new AudioStreamer();
    this.emotionalEngine = new EmotionalEngine();
    this.laptopBridge = new LaptopBridge();
    this.speakerVoiceLock = new SpeakerVoiceLock();
    this.handGestureEngine = new HandGestureEngine();
    this.voiceRecognition = new VoiceRecognitionController();
    this.audioStreamer.setVoiceLock(this.speakerVoiceLock);
    const initialVoiceLock = this.speakerVoiceLock.getSnapshot();
    const storedSettings = readStoredPersonalitySettings();
    this.audioStreamer.setVolume(storedSettings.outputVolume / 100);
    this.audioStreamer.setVoicePitch(storedSettings.voicePitch);
    this.audioStreamer.setVoiceToneProfile(storedSettings.voiceToneProfile);
    this.audioStreamer.setStudioClarityBoost(
      storedSettings.voiceStudioClarity !== false
    );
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
      browserOpenRequest: null,
      elevenLabsReady: false,
      elevenLabsError: null,
      elevenLabsStatus: null,
      voiceLock: {
        ...initialVoiceLock,
        enrolling: false,
        enrollProgress: 0,
        enrollLevel: 0,
        enrollError: null,
      },
      stageMode: 'avatar',
      threeDModel: 'energy_core',
      threeDExploded: false,
      threeDAutoRotate: true,
      vsCodeProject: null,
      vsCodeGenerating: false,
      vsCodeError: null,
      vsCodeOpenRequest: null,
      mapsOpenRequest: null,
      mapsCommand: null,
      mapsTelemetry: {
        isOpen: false,
        gestureControlActive: true,
        rotationModeActive: false,
        zoom: 12,
        heading: 0,
        mapType: 'roadmap',
        activeLocationLabel: 'Kolkata, India',
      },
      particleModeEnabled: false,
      particleGestureState: 'idle',
      dualControl: {
        gestureControlEnabled: false,
        voiceControlEnabled: false,
        handDetectionStatus: 'off',
        handDetectionError: null,
        handsDetectedCount: 0,
        currentGesture: 'none',
        currentGestureLabel: GESTURE_LABELS.none,
        currentGestureConfidence: 0,
        gestureHoldProgress: 0,
        lowLightCompensation: false,
        lastExecutedGesture: null,
        voiceRecognitionStatus: this.voiceRecognition.isSupported()
          ? 'off'
          : 'unsupported',
        voiceRecognitionError: null,
        lastVoiceCommand: null,
        pendingConfirmation: null,
        navigationIndex: 0,
        navigationLabel: DUAL_ON_SCREEN_CONTROLS[0].label,
        mediaPaused: false,
        emergencyStoppedAt: null,
      },
      error: null,
    };

    this.handGestureEngine.setCallbacks(
      (frame) => this.handleHandFrame(frame),
      (event) => {
        void this.handleGestureTrigger(event);
      },
      () => this.isMyraCurrentlySpeaking()
    );
    this.voiceRecognition.setPreferredLanguage(
      storedSettings.preferredLanguage
    );
    this.voiceRecognition.setCallbacks(
      (status, errorMsg) =>
        this.handleVoiceRecognitionStatus(status, errorMsg ?? null),
      (transcript) => {
        void this.handleDualVoiceTranscript(transcript, 'standalone');
      },
      (interimTranscript) => this.handleInterimVoiceTranscript(interimTranscript)
    );

    this.voiceLockUnsubscribe = this.speakerVoiceLock.subscribe((wl) => {
      this.updateSnapshot({
        voiceLock: {
          ...this.snapshot.voiceLock,
          ...wl,
        },
      });
    });

    this.memoryUnsubscribe = memoryService.subscribe((memSnap) => {
      const digest = memoryService.buildPromptSummary();
      if (this.snapshot.connectionStatus === 'connected') {
        if (digest !== this.lastMemoryDigest) {
          this.lastMemoryDigest = digest;
          this.liveSession.sendMemoryContext(digest);
        }
        if (memSnap.consentEnabled !== this.lastMemoryConsent) {
          this.lastMemoryConsent = memSnap.consentEnabled;
          this.liveSession.sendMemoryConsentContext(memSnap.consentEnabled);
        }
      }
    });

    this.voiceManager = new VoiceManager({
      audioStreamer: this.audioStreamer,
      isSpeakerMuted: () => this.snapshot.isSpeakerMuted,
      getActiveAgent: () => this.getActiveAgentId(),
      getMyraVoiceId: () => this.snapshot.personalitySettings.voiceName,
      getMyraVoiceLabel: () => {
        const vn = this.snapshot.personalitySettings.voiceName;
        if (vn === ELEVENLABS_MYRA_VOICE_ID) return 'MYRA Voice · ElevenLabs';
        return vn.length >= 16 ? 'MYRA Voice · ElevenLabs' : `${vn} · Gemini`;
      },
      speakMyraOriginal: async (text, language, speechSessionId) => {
        if (
          this.getActiveAgentId() !== 'myra' ||
          speechSessionId !== this.voiceManager.getSpeechSessionId()
        ) {
          return { ok: false, error: 'Blocked MYRA speech while another agent is active.' };
        }
        const prevErr = this.snapshot.elevenLabsError;
        await this.speakReply(text, language);
        if (
          this.getActiveAgentId() !== 'myra' ||
          speechSessionId !== this.voiceManager.getSpeechSessionId()
        ) {
          return { ok: false, error: 'Speech interrupted by handover.' };
        }
        const nowErr = this.snapshot.elevenLabsError;
        if (nowErr && nowErr !== prevErr && /unavailable|failed|error/i.test(nowErr)) {
          return { ok: false, error: nowErr };
        }
        const vn = this.snapshot.personalitySettings.voiceName;
        return {
          ok: true,
          provider: vn.length >= 16 ? 'elevenlabs' : 'gemini',
          voiceLabel: vn.length >= 16 ? 'MYRA Voice · ElevenLabs' : `${vn} · Gemini`,
        };
      },
      cancelExternalPlayback: () => {
        this.stopTtsPlayback();
        try {
          if (this.snapshot.connectionStatus === 'connected') {
            this.liveSession?.sendCancelPlayback();
          }
        } catch {
          // Ignore live cancel errors
        }
      },
      restoreMyraVoiceConfig: () => {
        this.restoreMyraVoiceConfig();
      },
      onSpeakingChange: () => {
        this.syncVoiceRecognitionState();
      },
    });

    this.multiAgentOrchestrator = new MultiAgentOrchestrator({
      speakAsAgent: (agentId, text, language, emotion) =>
        this.speakAsAgent(agentId, text, language, emotion),
      stopAllSpeech: () => this.voiceManager.stopAllSpeech(),
      stopPreviousAgentSpeech: () => this.voiceManager.stopPreviousAgentSpeech(),
      cancelPendingSpeech: () => this.voiceManager.cancelPendingSpeech(),
      loadAgentVoice: (agentId) => {
        return Boolean(this.voiceManager.loadAgentVoice(agentId));
      },
      onActiveAgentChanged: (nextAgent, previousAgent) => {
        // 1. Transfer exclusive voice ownership & silence previous agent immediately
        this.voiceManager.setActiveAgent(nextAgent);
        // 2. Sync server-side Gemini Live gate immediately so MYRA cannot emit audio
        this.liveSession?.sendActiveAgentContext(nextAgent);
        if (nextAgent !== 'myra') {
          this.stopTtsPlayback();
          this.lipSyncEngine.stop();
          this.finalizeTranscriptRole('myra');
          this.releaseOpeningGreetingGate();
          // Clear any stale 'speaking' state left over from MYRA so specialist mic is never paused!
          if (this.snapshot.state === 'speaking') {
            this.updateSnapshot({
              state: this.snapshot.connectionStatus === 'connected' ? 'listening' : 'idle',
            });
          }
          if (this.snapshot.connectionStatus === 'connected') {
            this.liveSession?.sendCancelPlayback();
          }
        } else if (previousAgent !== 'myra') {
          this.restoreMyraVoiceConfig();
        }
        // 3. Re-route microphone listening seamlessly to the newly active agent
        this.syncVoiceRecognitionState();
      },
      onEnsureMicListening: () => {
        return this.syncVoiceRecognitionState();
      },
      restoreMyraVoice: () => this.voiceManager.restoreMyraVoice(),
      testAgentVoice: (agentId, language) =>
        this.voiceManager.testAgentVoice(agentId, language),
      clearVoiceError: (agentId) => this.voiceManager.clearVoiceError(agentId),
      executeToolAction: (action) => this.executeAgentToolAction(action),
      isLaptopConnected: () =>
        this.snapshot.laptopBridgeStatus === 'connected',
      getLaptopSystemInfo: () => this.snapshot.laptopSystemInfo,
      getPreferredLanguage: () =>
        this.snapshot.personalitySettings.preferredLanguage,
      getMemorySummary: () => memoryService.buildPromptSummary(),
    });

    this.voiceManagerUnsubscribe = this.voiceManager.subscribe((voiceSnap) => {
      this.multiAgentOrchestrator.setVoiceState(voiceSnap);
    });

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
        const initialMemoryDigest = memoryService.buildPromptSummary();
        this.lastMemoryDigest = initialMemoryDigest;
        this.liveSession.sendMemoryContext(initialMemoryDigest);
        this.liveSession.sendMemoryConsentContext(
          memoryService.getMemoryConsent()
        );
        this.lastCameraPresenceGreetingAt = Date.now();
        this.liveSession.sendActiveAgentContext(this.getActiveAgentId());
        if (this.getActiveAgentId() === 'myra') {
          if (this.skipNextOpeningGreeting) {
            this.skipNextOpeningGreeting = false;
            this.releaseOpeningGreetingGate();
          } else {
            this.sendOpeningGreetingImmediately();
          }
        }
      },
      onAudio: (base64Pcm) => {
        // Hard ownership gate: NEVER play MYRA live audio when another agent is active!
        if (this.getActiveAgentId() !== 'myra') return;
        if (this.openingGreetingActive) {
          this.openingAudioPlayedOnce = true;
          this.refreshOpeningFallbackTimeout(14000);
        }
        this.speechGeneration += 1;
        this.stopTtsPlayback();
        this.audioStreamer.enqueueOutputAudio(base64Pcm);
      },
      onElevenLabsAudio: (base64Audio, serverSpokenText, alignment) => {
        // Hard ownership gate: NEVER play MYRA ElevenLabs audio when another agent is active!
        if (this.getActiveAgentId() !== 'myra') return;
        if (this.openingGreetingActive) {
          this.openingAudioPlayedOnce = true;
          this.refreshOpeningFallbackTimeout(14000);
        }
        if (this.snapshot.elevenLabsError) {
          this.updateSnapshot({ elevenLabsError: null });
        }
        if (this.snapshot.isSpeakerMuted) return;
        const preview = this.snapshot.liveTranscriptPreview;
        const spokenText =
          serverSpokenText?.trim() ||
          (preview?.role === 'myra' ? preview.text : '');
        this.speechGeneration += 1;
        this.stopTtsPlayback();
        if (spokenText) {
          this.lipSyncEngine.startUtterance(
            spokenText,
            this.snapshot.detectedLanguage
          );
        }
        void this.audioStreamer.enqueueWavBase64(
          base64Audio,
          this.snapshot.personalitySettings.voiceSpeed,
          this.snapshot.personalitySettings.voicePitch,
          spokenText,
          alignment
        );
      },
      onVoiceNotice: (message) => {
        const isAutoResolved = /Automatically using sweet ElevenLabs voice/i.test(
          message
        );
        if (!isAutoResolved) {
          this.updateSnapshot({ elevenLabsError: message });
        }
        this.pushActionFeedback(
          isAutoResolved ? 'ElevenLabs Voice Ready' : 'Voice Notice',
          message
        );
      },
      onInputTranscription: (text, finished) => {
        if (this.getActiveAgentId() !== 'myra') return;
        this.handleTranscription('user', text, finished);
      },
      onOutputTranscription: (text, finished) => {
        if (this.getActiveAgentId() !== 'myra') return;
        this.handleTranscription('myra', text, finished);
      },
      onInterrupted: () => {
        if (this.getActiveAgentId() !== 'myra') return;
        this.lipSyncEngine.stop();
        this.audioStreamer.interruptPlayback();
        this.finalizeTranscriptRole('myra');
        this.lastActivityAt = Date.now();
        if (this.openingGreetingActive) {
          this.releaseOpeningGreetingGate();
        }
        if (
          this.snapshot.state === 'speaking' ||
          this.snapshot.state === 'listening'
        ) {
          this.updateSnapshot({
            state: 'listening',
            lastInterruptedAt: Date.now(),
          });
        }
      },
      onTurnComplete: () => {
        if (this.getActiveAgentId() !== 'myra') return;
        this.finalizeTranscriptRole('myra');
        if (!this.audioStreamer.hasActivePlayback() && !this.ttsSpeaking) {
          this.lipSyncEngine.stop();
        }
        this.lastActivityAt = Date.now();
        void this.maybeRecordConversationSummary();
        if (this.openingGreetingActive) {
          this.openingServerTurnCompleted = true;
          if (!this.audioStreamer.hasActivePlayback() && !this.ttsSpeaking) {
            this.scheduleOpeningGreetingRelease(220);
          }
        }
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
        // Never stream microphone audio to MYRA's Gemini Live backend when a specialist owns the mic!
        if (this.getActiveAgentId() !== 'myra') return;
        this.liveSession.sendAudioChunk(base64Pcm);
      },
      (isPlaying) => {
        this.lastActivityAt = Date.now();
        if (this.snapshot.state === 'disconnecting') {
          return;
        }
        if (isPlaying) {
          this.updateSnapshot({ state: 'speaking' });
          this.syncVoiceRecognitionState();
        } else {
          const nextState: AssistantState =
            this.snapshot.connectionStatus === 'connected' ? 'listening' : 'idle';
          this.updateSnapshot({ state: nextState });
          this.syncVoiceRecognitionState();
          if (
            this.openingGreetingActive &&
            (this.openingServerTurnCompleted || this.openingAudioPlayedOnce)
          ) {
            this.scheduleOpeningGreetingRelease(240);
          }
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

  getAgentOrchestrator(): MultiAgentOrchestrator {
    return this.multiAgentOrchestrator;
  }

  getActiveAgentId(): AgentId {
    return this.multiAgentOrchestrator
      ? this.multiAgentOrchestrator.getActiveAgent()
      : 'myra';
  }

  getVoiceManager(): VoiceManager {
    return this.voiceManager;
  }

  private restoreMyraVoiceConfig(): void {
    const ps = this.snapshot.personalitySettings;
    this.audioStreamer.setVoiceToneProfile(ps.voiceToneProfile);
    this.audioStreamer.setVoicePitch(ps.voicePitch);
  }

  private updateSnapshot(partial: Partial<AssistantSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...partial };
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  private async checkVoiceProviderHealth(
    forceRefresh = false
  ): Promise<ElevenLabsAccountStatus | null> {
    try {
      const res = await fetch(
        `/api/tts/status${forceRefresh ? '?refresh=1' : ''}`
      );
      if (res.ok) {
        const data = await safeParseJsonBody<{
          ok?: boolean;
          elevenLabs?: ElevenLabsAccountStatus;
        }>(res);
        if (data?.elevenLabs) {
          const el = data.elevenLabs;
          this.updateSnapshot({
            elevenLabsReady: el.configured && el.valid && !el.error,
            elevenLabsError: el.error,
            elevenLabsStatus: el,
          });
          return el;
        }
      }
      const fallbackRes = await fetch('/api/health');
      if (!fallbackRes.ok) return null;
      const healthData = await safeParseJsonBody<{
        hasElevenLabsKey?: boolean;
      }>(fallbackRes);
      if (healthData && typeof healthData.hasElevenLabsKey === 'boolean') {
        this.updateSnapshot({ elevenLabsReady: healthData.hasElevenLabsKey });
      }
      return null;
    } catch {
      return null;
    }
  }

  async refreshElevenLabsStatus(): Promise<ElevenLabsAccountStatus | null> {
    const status = await this.checkVoiceProviderHealth(true);
    if (status) {
      this.pushActionFeedback(
        status.valid && !status.error
          ? 'ElevenLabs Connected'
          : 'ElevenLabs Status',
        status.statusMessage
      );
    }
    return status;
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

  async connect(options?: { skipOpeningGreeting?: boolean }): Promise<void> {
    if (this.snapshot.state !== 'idle') return;

    // Unlock WebAudio synchronously inside user tap gesture for iOS Safari & Android Chrome
    this.audioStreamer.unlockAudioSync();
    this.stopTtsPlayback();
    this.pendingDisconnectAfterSpeech = false;
    this.skipNextOpeningGreeting = Boolean(options?.skipOpeningGreeting);
    if (!this.skipNextOpeningGreeting) {
      this.beginOpeningGreetingGate();
    }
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
        voiceLockActive: this.speakerVoiceLock.isLockActive(),
        emotion: this.snapshot.emotionalState.currentEmotion,
      });
      this.syncVoiceRecognitionState();
      void this.acquireWakeLock();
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

    void this.releaseWakeLock();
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
    this.syncVoiceRecognitionState();
  }

  setMuted(muted: boolean): void {
    this.audioStreamer.setMuted(muted);
    this.lastActivityAt = Date.now();
    this.triggerHaptic(8);
    this.updateSnapshot({ isMuted: muted });
    this.syncVoiceRecognitionState();
  }

  toggleMute(): void {
    this.setMuted(!this.snapshot.isMuted);
  }

  setSpeakerMuted(muted: boolean): void {
    this.audioStreamer.setSpeakerMuted(muted);
    if (muted) {
      this.stopTtsPlayback();
      this.releaseOpeningGreetingGate();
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
    this.releaseOpeningGreetingGate();
    this.finalizeTranscriptRole('myra');
    this.triggerHaptic(8);
    if (this.snapshot.connectionStatus === 'connected') {
      this.updateSnapshot({ state: 'listening' });
    } else if (this.snapshot.state === 'speaking') {
      this.updateSnapshot({ state: 'idle' });
    }
    this.syncVoiceRecognitionState();
  }

  /**
   * Plays a soft wake-up chime followed by MYRA's warm greeting using her real voice pipeline.
   * Respects speaker mute and active-agent ownership so other agents stay silent.
   */
  async playWakeGreeting(): Promise<void> {
    if (this.snapshot.isSpeakerMuted) return;
    if (this.getActiveAgentId() !== 'myra') return;

    this.audioStreamer.playWakeChime();
    this.releaseOpeningGreetingGate();
    // Brief breath so the crystalline wake chime leads naturally into MYRA's voice
    await new Promise((resolve) => window.setTimeout(resolve, 260));
    if (this.snapshot.isSpeakerMuted || this.getActiveAgentId() !== 'myra') return;
    await this.speakReply('Hello! আমি Myra। বলো, তোমার কী দরকার?', 'Bengali');
  }

  /** Synchronously unlocks WebAudio output inside user gesture handlers so MYRA's voice never gets blocked. */
  unlockAudio(): void {
    this.audioStreamer.unlockAudioSync();
    void this.audioStreamer.ensureOutputContext();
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
      ttsQualityMode:
        partial.ttsQualityMode === 'fast' || partial.ttsQualityMode === 'expressive'
          ? partial.ttsQualityMode
          : prev.ttsQualityMode ?? 'expressive',
      voiceStudioClarity:
        typeof partial.voiceStudioClarity === 'boolean'
          ? partial.voiceStudioClarity
          : prev.voiceStudioClarity !== false,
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
    if (partial.voiceStudioClarity !== undefined) {
      this.audioStreamer.setStudioClarityBoost(next.voiceStudioClarity !== false);
    }

    const voiceChanged =
      partial.voiceName !== undefined && next.voiceName !== prev.voiceName;
    persistPersonalitySettings(next);
    this.updateSnapshot({
      personalitySettings: next,
      ...(voiceChanged ? { elevenLabsError: null } : {}),
    });
    if (partial.preferredLanguage !== undefined) {
      this.voiceRecognition.setPreferredLanguage(next.preferredLanguage);
    }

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
              emotion: this.snapshot.emotionalState.currentEmotion,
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

  async previewVoice(langOverride?: PreferredLanguage): Promise<void> {
    this.audioStreamer.unlockAudioSync();
    void this.audioStreamer.ensureOutputContext();
    if (this.snapshot.isSpeakerMuted) {
      this.setSpeakerMuted(false);
    }
    const lang =
      langOverride && langOverride !== 'auto'
        ? langOverride
        : this.snapshot.personalitySettings.preferredLanguage;
    const sampleText =
      lang === 'bn'
        ? 'শোনো বস, আমি তোমার মাইরা। এখন আমার কণ্ঠস্বর আরও মিষ্টি, কোমল আর অনুভূতিপূর্ণ—তোমার সাথে কথা বলে খুব ভালো লাগছে।'
        : lang === 'hi'
          ? 'सुनिए बॉस, मैं आपकी मायरा हूँ। अब मेरी आवाज़ और भी मीठी, प्यारी और भावनाओं से भरी है—आपसे बात करके बहुत अच्छा लग रहा है।'
          : 'Hey Boss, it is me, MYRA. My voice is soft, sweet, careful, and full of warmth just for you.';
    const targetLang: DetectedLanguage =
      lang === 'bn' ? 'Bengali' : lang === 'hi' ? 'Hindi' : 'English';
    if (this.getActiveAgentId() !== 'myra') {
      await this.voiceManager.testAgentVoice(this.getActiveAgentId(), targetLang);
      return;
    }
    await this.speakReply(sampleText, targetLang);
  }

  resetVoiceSettings(): void {
    this.setPersonalitySettings({
      voiceName: DEFAULT_PERSONALITY_SETTINGS.voiceName,
      voiceToneProfile: DEFAULT_PERSONALITY_SETTINGS.voiceToneProfile,
      voicePitch: DEFAULT_PERSONALITY_SETTINGS.voicePitch,
      voiceSpeed: DEFAULT_PERSONALITY_SETTINGS.voiceSpeed,
      outputVolume: DEFAULT_PERSONALITY_SETTINGS.outputVolume,
      ttsQualityMode: DEFAULT_PERSONALITY_SETTINGS.ttsQualityMode,
      voiceStudioClarity: DEFAULT_PERSONALITY_SETTINGS.voiceStudioClarity,
    });
  }

  resetPersonalitySettings(): void {
    this.setPersonalitySettings({ ...DEFAULT_PERSONALITY_SETTINGS });
  }

  async enrollOwnerVoice(): Promise<boolean> {
    if (this.snapshot.voiceLock.enrolling) return false;
    this.audioStreamer.unlockAudioSync();
    this.audioStreamer.interruptPlayback();
    this.stopTtsPlayback();
    this.updateSnapshot({
      voiceLock: {
        ...this.snapshot.voiceLock,
        enrolling: true,
        enrollProgress: 0,
        enrollLevel: 0,
        enrollError: null,
      },
    });

    try {
      const samples = await this.audioStreamer.captureVoiceEnrollmentSample(
        3500,
        (progress01, rmsLevel) => {
          this.updateSnapshot({
            voiceLock: {
              ...this.snapshot.voiceLock,
              enrolling: true,
              enrollProgress: progress01,
              enrollLevel: rmsLevel,
            },
          });
        }
      );

      const res = this.speakerVoiceLock.enroll(samples, 16000);
      if (!res.ok) {
        this.updateSnapshot({
          voiceLock: {
            ...this.snapshot.voiceLock,
            enrolling: false,
            enrollProgress: 0,
            enrollLevel: 0,
            enrollError: res.error,
          },
        });
        return false;
      }

      this.audioStreamer.playChime('action');
      this.triggerHaptic(18);
      if (this.snapshot.connectionStatus === 'connected') {
        this.liveSession.sendVoiceLockContext(true);
      }
      this.pushActionFeedback(
        'Voice Lock Saved',
        'MYRA will now reply only to your voice.'
      );
      this.updateSnapshot({
        voiceLock: {
          ...this.speakerVoiceLock.getSnapshot(),
          enrolling: false,
          enrollProgress: 1,
          enrollLevel: 0,
          enrollError: null,
        },
      });
      return true;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not access microphone for voice sample.';
      this.updateSnapshot({
        voiceLock: {
          ...this.snapshot.voiceLock,
          enrolling: false,
          enrollProgress: 0,
          enrollLevel: 0,
          enrollError: msg,
        },
      });
      return false;
    }
  }

  setVoiceLockEnabled(enabled: boolean): void {
    this.speakerVoiceLock.setEnabled(enabled);
    if (this.snapshot.connectionStatus === 'connected') {
      this.liveSession.sendVoiceLockContext(this.speakerVoiceLock.isLockActive());
    }
  }

  setVoiceLockSensitivity(sensitivity: VoiceLockSensitivity): void {
    this.speakerVoiceLock.setSensitivity(sensitivity);
  }

  clearOwnerVoice(): void {
    this.speakerVoiceLock.clearEnrollment();
    if (this.snapshot.connectionStatus === 'connected') {
      this.liveSession.sendVoiceLockContext(false);
    }
    this.updateSnapshot({
      voiceLock: {
        ...this.speakerVoiceLock.getSnapshot(),
        enrolling: false,
        enrollProgress: 0,
        enrollLevel: 0,
        enrollError: null,
      },
    });
  }

  async sendTextMessage(rawText: string): Promise<void> {
    const text = rawText.trim();
    if (!text) return;
    await this.dispatchTextMessage(text, false);
  }

  async retryLastMessage(): Promise<boolean> {
    this.clearError();
    const activeAgent = this.multiAgentOrchestrator.getSnapshot().activeAgent;
    if (activeAgent !== 'myra') {
      const agentChat = this.multiAgentOrchestrator.getSnapshot().histories[activeAgent] ?? [];
      const lastUserMsg = [...agentChat].reverse().find((m) => m.role === 'user');
      if (lastUserMsg?.text) {
        await this.multiAgentOrchestrator.sendMessageToAgent(lastUserMsg.text, activeAgent);
        return true;
      }
    }
    const lastUser = [...this.snapshot.conversationHistory]
      .reverse()
      .find((m) => m.role === 'user');
    if (!lastUser?.text) return false;
    await this.dispatchTextMessage(lastUser.text, true);
    return true;
  }

  private async dispatchTextMessage(rawText: string, isRetry: boolean): Promise<void> {
    const text = rawText.trim();
    if (!text) return;

    this.audioStreamer.unlockAudioSync();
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

    const lastEntry = this.snapshot.conversationHistory[this.snapshot.conversationHistory.length - 1];
    const shouldReuseLast =
      isRetry && lastEntry?.role === 'user' && lastEntry.text.trim() === text;

    const nextHistory = shouldReuseLast
      ? this.snapshot.conversationHistory
      : [
          ...this.snapshot.conversationHistory,
          {
            id: `${Date.now()}-user-${Math.random().toString(36).slice(2, 6)}`,
            role: 'user' as const,
            text,
            language: detected,
            timestamp: Date.now(),
          },
        ].slice(-MAX_HISTORY_ENTRIES);

    if (!shouldReuseLast) {
      persistConversationHistory(nextHistory);
    }
    this.updateSnapshot({
      conversationHistory: nextHistory,
      detectedLanguage: detected,
      liveTranscriptPreview: { role: 'user', text },
      error: null,
    });

    // Intercept natural multi-agent voice/text commands in EN/BN/HI before normal chat
    const activeAgent = this.multiAgentOrchestrator.getSnapshot().activeAgent;
    const agentIntent = parseNaturalAgentIntent(text, activeAgent);
    if (agentIntent.kind !== 'none' || activeAgent !== 'myra') {
      const handled = await this.multiAgentOrchestrator.sendMessageToAgent(
        text,
        activeAgent
      );
      if (handled.handledAsCommand) {
        return;
      }
    }

    this.updateSnapshot({ isThinking: true });
    const chatAbort = new AbortController();
    const chatTimer = window.setTimeout(() => chatAbort.abort(), 22000);
    try {
      const cameraFrameBase64 =
        this.snapshot.cameraStatus === 'active'
          ? this.captureCameraJpegBase64()
          : null;
      const screenFrameBase64 =
        this.snapshot.screenShareStatus === 'active'
          ? this.captureScreenJpegBase64()
          : this.remoteScreenFrameBase64;
      await memoryService.waitUntilReady();
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: chatAbort.signal,
        body: JSON.stringify({
          message: text,
          preferredLanguage: this.snapshot.personalitySettings.preferredLanguage,
          wittiness: this.snapshot.personalitySettings.wittiness,
          confidence: this.snapshot.personalitySettings.confidence,
          memorySummary: memoryService.buildPromptSummary(),
          ...(cameraFrameBase64 ? { cameraFrameBase64 } : {}),
          ...(screenFrameBase64 ? { screenFrameBase64 } : {}),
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
      const data = await parseJsonResponse<{
        ok?: boolean;
        reply?: string;
        detectedLanguage?: DetectedLanguage;
        emotion?: EmotionState;
        laptopAction?: {
          type?: string;
          designPrompt?: string;
          projectName?: string;
          framework?: string;
          openInVsCode?: boolean;
          stageMode?: string;
          modelPreset?: string;
          enableHandControl?: boolean;
          appName?: string;
          dirPath?: string;
          targetPath?: string;
          shellCommand?: string;
          fileContent?: string;
          appendFile?: boolean;
          appMode?: boolean;
          query?: string;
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
          mapAction?: string;
          placeQuery?: string;
          mapType?: string;
          deltaHeading?: number;
        };
        memoryOperations?: Array<{
          op?: 'save' | 'update' | 'delete';
          category?: string;
          title?: string;
          value?: string;
          targetQuery?: string;
          polarity?: MemoryPolarity;
        }>;
        error?: string;
      }>(res, 'MYRA Chat');

      if (!data.ok || !data.reply) {
        throw new Error(data.error || 'MYRA could not generate a reply right now.');
      }

      if (Array.isArray(data.memoryOperations) && data.memoryOperations.length > 0) {
        await this.applyChatMemoryOperations(
          data.memoryOperations,
          data.detectedLanguage ?? detected
        );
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
          const composedMsg =
            (actionSpec.whatsappMessage || '').trim() ||
            'Hey! Kaise ho? Bas yaad aayi toh message kar diya 😊';
          actionResult = await this.executeBrowserAction('prepare_whatsapp_message', {
            contact: actionSpec.whatsappContact || actionSpec.whatsappPhone || '',
            ...(actionSpec.whatsappPhone ? { phone: actionSpec.whatsappPhone } : {}),
            message: composedMsg,
            auto_send: actionSpec.autoSend !== false,
          });
        } else if (actionSpec.type === 'save_whatsapp_contact') {
          actionResult = await this.executeBrowserAction('save_whatsapp_contact', {
            name: actionSpec.whatsappContact || '',
            phone: actionSpec.whatsappPhone || '',
          });
        } else if (actionSpec.type === 'whatsapp_read_chats') {
          actionResult = await this.executeBrowserAction('whatsapp_read_chats', {});
        } else if (actionSpec.type === 'myra_browser_open') {
          actionResult = await this.executeBrowserAction('myra_browser_open', {
            ...(actionSpec.url ? { url: actionSpec.url } : {}),
            ...(actionSpec.query ? { query: actionSpec.query } : {}),
          });
        } else if (actionSpec.type === 'list_files') {
          actionResult = await this.executeBrowserAction('laptop_list_files', {
            ...(actionSpec.dirPath ? { dir_path: actionSpec.dirPath } : {}),
          });
        } else if (actionSpec.type === 'read_file' && actionSpec.targetPath) {
          actionResult = await this.executeBrowserAction('laptop_read_file', {
            file_path: actionSpec.targetPath,
          });
        } else if (actionSpec.type === 'write_file' && actionSpec.targetPath) {
          actionResult = await this.executeBrowserAction('laptop_write_file', {
            file_path: actionSpec.targetPath,
            content: actionSpec.fileContent ?? '',
            append: Boolean(actionSpec.appendFile),
          });
        } else if (actionSpec.type === 'run_shell' && actionSpec.shellCommand) {
          actionResult = await this.executeBrowserAction('laptop_run_command', {
            command: actionSpec.shellCommand,
          });
        } else if (actionSpec.type === 'open_path' && actionSpec.targetPath) {
          actionResult = await this.executeBrowserAction('laptop_open_path', {
            target_path: actionSpec.targetPath,
          });
        } else if (actionSpec.type === 'list_processes') {
          actionResult = await this.executeBrowserAction('laptop_list_processes', {});
        } else if (actionSpec.type === 'open_myra_chrome') {
          actionResult = await this.executeBrowserAction('laptop_open_myra_chrome', {
            ...(actionSpec.url ? { url: actionSpec.url } : {}),
            ...(actionSpec.appMode !== undefined ? { app_mode: actionSpec.appMode } : {}),
          });
        } else if (actionSpec.type === 'system_info') {
          actionResult = await this.executeBrowserAction('laptop_system_info', {});
        } else if (actionSpec.type === 'build_website_vscode') {
          actionResult = await this.executeBrowserAction('build_website_vscode', {
            design_prompt: actionSpec.designPrompt || text,
            ...(actionSpec.projectName ? { project_name: actionSpec.projectName } : {}),
            ...(actionSpec.framework ? { framework: actionSpec.framework } : {}),
            open_in_vscode: actionSpec.openInVsCode !== false,
          });
        } else if (actionSpec.type === 'open_3d_studio') {
          actionResult = await this.executeBrowserAction('control_3d_stage', {
            ...(actionSpec.stageMode ? { stage_mode: actionSpec.stageMode } : { stage_mode: '3d_studio' }),
            ...(actionSpec.modelPreset ? { model_preset: actionSpec.modelPreset } : {}),
            ...(actionSpec.enableHandControl !== undefined
              ? { enable_hand_control: actionSpec.enableHandControl }
              : { enable_hand_control: true }),
          });
        } else if (actionSpec.type === 'control_google_maps') {
          actionResult = await this.executeBrowserAction('control_google_maps', {
            action: actionSpec.mapAction || 'open',
            ...(actionSpec.placeQuery ? { query: actionSpec.placeQuery } : {}),
            ...(actionSpec.mapType ? { map_type: actionSpec.mapType } : {}),
            ...(actionSpec.deltaHeading !== undefined
              ? { delta_heading: actionSpec.deltaHeading }
              : {}),
          });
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
        } else if (
          actionSpec.type === 'run_shell' &&
          actionResult?.ok === true
        ) {
          const out = typeof actionResult.stdout === 'string' ? actionResult.stdout.trim() : '';
          const errOut = typeof actionResult.stderr === 'string' ? actionResult.stderr.trim() : '';
          const combined = [out, errOut].filter(Boolean).join('\n').slice(0, 900);
          if (combined) {
            finalReply = `${finalReply}\n\n\`\`\`\n${combined}\n\`\`\``;
          }
        } else if (
          actionSpec.type === 'read_file' &&
          actionResult?.ok === true &&
          typeof actionResult.content === 'string'
        ) {
          const snippet = actionResult.content.trim().slice(0, 800);
          if (snippet) {
            finalReply = `${finalReply}\n\n\`\`\`\n${snippet}\n\`\`\``;
          }
        } else if (
          actionSpec.type === 'whatsapp_read_chats' &&
          actionResult?.ok === true &&
          Array.isArray(actionResult.chats)
        ) {
          const previewLines = (actionResult.chats as Array<{
            name?: string;
            unreadCount?: number;
            lastMessage?: string;
          }>)
            .slice(0, 6)
            .map((c) => {
              const badge = c.unreadCount && c.unreadCount > 0 ? ` (${c.unreadCount} unread)` : '';
              return `• ${c.name || 'Chat'}${badge}: ${c.lastMessage || '(no text)'}`;
            });
          if (previewLines.length > 0) {
            finalReply = `${finalReply}\n\n${previewLines.join('\n')}`;
          }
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
      void this.maybeRecordConversationSummary();
    } catch (err) {
      const msg =
        err instanceof DOMException && err.name === 'AbortError'
          ? 'MYRA took too long to reply. Please try again.'
          : err instanceof SafeApiError
            ? err.message
            : normalizeNetworkError(err, 'MYRA Chat');
      this.updateSnapshot({ isThinking: false, error: msg });
    } finally {
      window.clearTimeout(chatTimer);
    }
  }

  private async speakReply(
    text: string,
    lang: DetectedLanguage
  ): Promise<void> {
    if (this.snapshot.isSpeakerMuted) return;
    // Hard ownership gate: MYRA's original speech pipeline may ONLY play when MYRA is active!
    if (this.getActiveAgentId() !== 'myra') return;

    const myGen = ++this.speechGeneration;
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
          agentId: 'myra',
          text,
          voiceName: this.snapshot.personalitySettings.voiceName,
          voiceToneProfile: this.snapshot.personalitySettings.voiceToneProfile,
          voicePitch: this.snapshot.personalitySettings.voicePitch,
          voiceSpeed: this.snapshot.personalitySettings.voiceSpeed,
          ttsQualityMode:
            this.snapshot.personalitySettings.ttsQualityMode ?? 'expressive',
          language: lang,
          emotion: this.snapshot.emotionalState.currentEmotion,
        }),
      });

      const data = await parseJsonResponse<{
        ok?: boolean;
        audioBase64?: string;
        provider?: 'elevenlabs' | 'gemini' | 'gemini-fallback';
        elevenLabsConfigured?: boolean;
        alignment?: CharacterAlignment;
        fallbackReason?: string;
        fallbackNotice?: string;
        error?: string;
      }>(res, 'MYRA Voice (TTS)');

      if (typeof data.elevenLabsConfigured === 'boolean') {
        this.updateSnapshot({ elevenLabsReady: data.elevenLabsConfigured });
      }

      if (
        myGen !== this.speechGeneration ||
        controller.signal.aborted ||
        this.snapshot.isSpeakerMuted ||
        this.getActiveAgentId() !== 'myra'
      ) {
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
        this.lipSyncEngine.startUtterance(text, lang);
        try {
          await this.audioStreamer.playWavBase64(
            data.audioBase64,
            this.snapshot.personalitySettings.voiceSpeed,
            this.snapshot.personalitySettings.voicePitch,
            text,
            data.alignment
          );
        } finally {
          if (this.ttsActiveText === text) {
            this.ttsActiveText = '';
            this.lipSyncEngine.stop();
          }
        }
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      // Fall back to browser speechSynthesis below if TTS is temporarily rate-limited
    } finally {
      if (this.ttsAbortController === controller) {
        this.ttsAbortController = null;
      }
    }

    if (
      myGen === this.speechGeneration &&
      !this.snapshot.isSpeakerMuted &&
      this.getActiveAgentId() === 'myra'
    ) {
      this.speakWithBrowserTts(text, lang, myGen);
    }
  }

  private async speakAsAgent(
    agentId: AgentId,
    text: string,
    lang: DetectedLanguage,
    emotion?: EmotionState
  ): Promise<void> {
    if (!text.trim() || this.snapshot.isSpeakerMuted) return;
    const res = await this.voiceManager.speak(agentId, text, lang, emotion);
    if (!res.ok && res.error && res.error !== 'Speech interrupted.' && res.error !== 'Speech interrupted by handover.') {
      this.pushActionFeedback(`${AGENT_REGISTRY[agentId].name} Voice`, res.error);
    }
  }

  private async executeAgentToolAction(
    action: AgentToolAction
  ): Promise<{ ok: boolean; summary: string; data?: Record<string, unknown> }> {
    const p = action.params ?? {};
    const str = (k: string, fallback = '') =>
      typeof p[k] === 'string' ? (p[k] as string).trim() : fallback;

    let res: Record<string, unknown>;
    switch (action.type) {
      case 'open_app':
        res = await this.executeBrowserAction('laptop_open_app', {
          app_name: str('appName', str('app_name', str('app', 'chrome'))),
        });
        break;
      case 'open_url':
        res = await this.executeBrowserAction('laptop_open_url', {
          url: str('url', 'https://www.google.com'),
          title: str('title'),
        });
        break;
      case 'system_info':
        res = await this.executeBrowserAction('laptop_system_info', {});
        break;
      case 'list_processes':
        res = await this.executeBrowserAction('laptop_list_processes', {});
        break;
      case 'list_files':
        res = await this.executeBrowserAction('laptop_list_files', {
          dir_path: str('dirPath', str('dir_path', 'desktop')),
        });
        break;
      case 'read_file':
        res = await this.executeBrowserAction('laptop_read_file', {
          file_path: str('filePath', str('file_path', str('targetPath'))),
        });
        break;
      case 'write_file':
        res = await this.executeBrowserAction('laptop_write_file', {
          file_path: str('filePath', str('file_path', str('targetPath'))),
          content: str('content', str('fileContent')),
        });
        break;
      case 'run_shell':
        res = await this.executeBrowserAction('laptop_run_command', {
          command: str('command', str('shellCommand')),
        });
        break;
      case 'kill_process': {
        const target = str('processName', str('target', str('name')));
        res = target
          ? await this.executeBrowserAction('laptop_window_control', {
              command: 'close_app',
              target,
            })
          : { ok: false, error: 'Process name is required.' };
        break;
      }
      case 'window_control':
        res = await this.executeBrowserAction('laptop_window_control', {
          command: str('command', str('windowCommand', 'minimize')),
          target: str('target', str('windowTarget', str('appName'))),
        });
        break;
      case 'media_control':
        res = await this.executeBrowserAction('laptop_media_control', {
          action: str('action', str('mediaAction', 'play_pause')),
        });
        break;
      case 'power_control':
        res = await this.executeBrowserAction('laptop_power_control', {
          command: str('command', str('powerCommand', 'lock')),
        });
        break;
      case 'take_screenshot':
        res = await this.executeBrowserAction('laptop_take_screenshot', {});
        break;
      case 'build_website_vscode':
        res = await this.executeBrowserAction('build_website_vscode', {
          design_prompt: str('designPrompt', str('design_prompt', str('prompt', action.label))),
          project_name: str('projectName', str('project_name')),
          framework: str('framework', str('category', 'landing_page')),
          open_in_vscode: p.openInVsCode !== false && p.open_in_vscode !== false,
        });
        break;
      case 'open_myra_chrome':
        res = await this.executeBrowserAction('laptop_open_myra_chrome', {
          url: str('url', 'https://www.google.com'),
          app_mode: Boolean(p.appMode ?? p.app_mode),
        });
        break;
      case 'send_whatsapp':
        res = await this.executeBrowserAction('prepare_whatsapp_message', {
          contact: str('contact', str('recipient')),
          phone: str('phone'),
          message: str('message', str('whatsappMessage')),
          auto_send: p.autoSend !== false,
        });
        break;
      default:
        return { ok: false, summary: `Unsupported agent action: ${action.type}` };
    }

    const ok = res.ok !== false;
    const summary =
      typeof res.summary === 'string' && res.summary.trim()
        ? res.summary.trim()
        : typeof res.error === 'string' && res.error.trim()
          ? res.error.trim()
          : ok
            ? `Completed: ${action.label}`
            : `Could not run: ${action.label}`;
    return { ok, summary, data: res };
  }

  private speakWithBrowserTts(
    text: string,
    lang: DetectedLanguage,
    gen = this.speechGeneration
  ): void {
    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      this.snapshot.isSpeakerMuted ||
      this.getActiveAgentId() !== 'myra' ||
      gen !== this.speechGeneration
    ) {
      return;
    }

    try {
      this.detachBrowserUtterance();
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      this.activeBrowserUtterance = utterance;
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
        1400,
        Math.min(35000, Math.round((text.length * 70) / speechRate))
      );

      this.ttsSpeaking = true;
      this.ttsStartedAt = performance.now();
      this.ttsLastBoundaryAt = this.ttsStartedAt;
      this.ttsBoundaryImpulse = 0.7;
      this.ttsActiveText = text;
      this.ttsCharIndex = 0;
      this.ttsHasBoundaryEvents = false;
      this.ttsEstDurationMs = estDurationMs;
      this.lipSyncEngine.startUtterance(text, lang);
      this.audioStreamer.setExternalSpeaking(true);
      this.updateSnapshot({ state: 'speaking' });

      const finishTts = () => {
        if (this.activeBrowserUtterance !== utterance) return;
        this.detachBrowserUtterance();
        if (this.ttsFallbackTimeoutId !== null) {
          window.clearTimeout(this.ttsFallbackTimeoutId);
          this.ttsFallbackTimeoutId = null;
        }
        this.ttsSpeaking = false;
        this.lipSyncEngine.stop();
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
        this.syncVoiceRecognitionState();
      };

      utterance.onboundary = (event: SpeechSynthesisEvent) => {
        if (this.activeBrowserUtterance !== utterance) return;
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
        if (this.ttsSpeaking && this.activeBrowserUtterance === utterance) {
          finishTts();
        }
      }, estDurationMs + 1400);

      window.speechSynthesis.speak(utterance);
    } catch {
      this.detachBrowserUtterance();
      this.ttsSpeaking = false;
      this.ttsActiveText = '';
      if (this.snapshot.connectionStatus !== 'connected') {
        this.updateSnapshot({ state: 'idle' });
      }
    }
  }

  private detachBrowserUtterance(): void {
    const utt = this.activeBrowserUtterance;
    if (utt) {
      utt.onboundary = null;
      utt.onend = null;
      utt.onerror = null;
      this.activeBrowserUtterance = null;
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
    this.detachBrowserUtterance();
    this.ttsSpeaking = false;
    this.lipSyncEngine.stop();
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

  async startDualVision(): Promise<{ screen: boolean; camera: boolean }> {
    const screenPromise = this.screenStream
      ? Promise.resolve(true)
      : this.startScreenShare();
    const camPromise = this.cameraStream
      ? Promise.resolve(true)
      : this.startCamera();
    const [screen, camera] = await Promise.all([screenPromise, camPromise]);
    if (screen && camera) {
      this.pushActionFeedback('Dual Live Vision On', 'Live Screen + Live Camera active together');
    }
    return { screen, camera };
  }

  setRemoteScreenFrame(dataUrl: string | null): void {
    if (!dataUrl) {
      this.remoteScreenFrameBase64 = null;
      return;
    }
    const clean = dataUrl.trim().replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
    this.remoteScreenFrameBase64 = clean || null;
    if (
      this.remoteScreenFrameBase64 &&
      this.snapshot.connectionStatus === 'connected' &&
      this.snapshot.screenShareStatus !== 'active' &&
      this.snapshot.cameraStatus !== 'active'
    ) {
      this.liveSession.sendVideoFrame(this.remoteScreenFrameBase64, 'image/jpeg');
    }
  }

  async startScreenShare(): Promise<boolean> {
    if (this.screenStream) {
      return true;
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

  private captureScreenJpegBase64(): string | null {
    if (!this.screenVideoEl || !this.screenCanvas) {
      return null;
    }

    const vw = this.screenVideoEl.videoWidth;
    const vh = this.screenVideoEl.videoHeight;
    if (!vw || !vh) return null;

    const maxWidth = 1280;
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
    if (!ctx) return null;

    ctx.drawImage(this.screenVideoEl, 0, 0, targetW, targetH);
    const dataUrl = this.screenCanvas.toDataURL('image/jpeg', 0.76);
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    return dataUrl.slice(commaIdx + 1) || null;
  }

  private captureDualCompositeJpegBase64(): string | null {
    if (
      !this.screenVideoEl ||
      !this.cameraVideoEl ||
      !this.screenVideoEl.videoWidth ||
      !this.cameraVideoEl.videoWidth
    ) {
      return null;
    }

    const targetW = 1280;
    const targetH = 720;
    if (!this.dualCompositeCanvas) {
      this.dualCompositeCanvas = document.createElement('canvas');
    }
    if (
      this.dualCompositeCanvas.width !== targetW ||
      this.dualCompositeCanvas.height !== targetH
    ) {
      this.dualCompositeCanvas.width = targetW;
      this.dualCompositeCanvas.height = targetH;
    }

    const ctx = this.dualCompositeCanvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#050711';
    ctx.fillRect(0, 0, targetW, targetH);

    // Draw Live Screen filling main frame preserving aspect ratio
    const sw = this.screenVideoEl.videoWidth;
    const sh = this.screenVideoEl.videoHeight;
    const sScale = Math.min(targetW / sw, targetH / sh);
    const drawSW = Math.round(sw * sScale);
    const drawSH = Math.round(sh * sScale);
    const drawSX = Math.round((targetW - drawSW) / 2);
    const drawSY = Math.round((targetH - drawSH) / 2);
    ctx.drawImage(this.screenVideoEl, drawSX, drawSY, drawSW, drawSH);

    // Subtle label for Live Screen
    ctx.fillStyle = 'rgba(5, 7, 17, 0.78)';
    ctx.fillRect(14, 14, 118, 24);
    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('LIVE SCREEN', 24, 30);

    // Draw Live Camera PiP in bottom-right corner
    const pipW = 320;
    const pipH = 180;
    const pipX = targetW - pipW - 18;
    const pipY = targetH - pipH - 18;
    ctx.fillStyle = '#050711';
    ctx.fillRect(pipX - 3, pipY - 3, pipW + 6, pipH + 6);
    ctx.drawImage(this.cameraVideoEl, pipX, pipY, pipW, pipH);
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2;
    ctx.strokeRect(pipX - 1, pipY - 1, pipW + 2, pipH + 2);

    ctx.fillStyle = 'rgba(5, 7, 17, 0.82)';
    ctx.fillRect(pipX + 8, pipY + 8, 92, 22);
    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('LIVE CAM', pipX + 16, pipY + 23);

    const dataUrl = this.dualCompositeCanvas.toDataURL('image/jpeg', 0.76);
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    return dataUrl.slice(commaIdx + 1) || null;
  }

  private captureAndSendScreenFrame(): void {
    if (this.snapshot.connectionStatus !== 'connected') {
      return;
    }
    const base64Jpeg =
      this.cameraStream &&
      this.cameraVideoEl &&
      this.snapshot.cameraStatus === 'active'
        ? this.captureDualCompositeJpegBase64() ?? this.captureScreenJpegBase64()
        : this.captureScreenJpegBase64();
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
        if (this.snapshot.dualControl.gestureControlEnabled) {
          void this.handGestureEngine.start(video);
        }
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
      if (this.snapshot.dualControl.gestureControlEnabled) {
        void this.handGestureEngine.start(video);
      }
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
        ...(this.snapshot.dualControl.gestureControlEnabled
          ? {
              dualControl: {
                ...this.snapshot.dualControl,
                handDetectionStatus: 'error',
                handDetectionError: msg,
              },
            }
          : {}),
      });
      return false;
    }
  }

  stopCamera(preserveContext = false): void {
    this.handGestureEngine.stop();
    this.emitHandLandmarks(null);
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
    this.cameraPresenceCanvas = null;
    this.cameraPrevFrameGray = null;
    this.cameraPresenceState = 'unknown';
    this.cameraPresenceStableTicks = 0;
    this.cameraAbsentTicks = 0;

    const wasActive = this.snapshot.cameraStatus === 'active';
    this.updateSnapshot({
      cameraStatus: 'inactive',
      cameraError: null,
      cameraResolution: null,
      dualControl: {
        ...this.snapshot.dualControl,
        handDetectionStatus: 'off',
        handDetectionError: null,
        handsDetectedCount: 0,
        currentGesture: 'none',
        currentGestureLabel: GESTURE_LABELS.none,
        currentGestureConfidence: 0,
        gestureHoldProgress: 0,
        lowLightCompensation: false,
      },
    });
    if (
      !preserveContext &&
      wasActive &&
      this.snapshot.connectionStatus === 'connected'
    ) {
      this.liveSession.sendCameraContext(false);
    }
  }

  private evaluateLocalCameraPresence(): void {
    if (!this.cameraVideoEl || this.snapshot.connectionStatus !== 'connected') {
      return;
    }
    const vw = this.cameraVideoEl.videoWidth;
    const vh = this.cameraVideoEl.videoHeight;
    if (!vw || !vh) return;

    if (!this.cameraPresenceCanvas) {
      this.cameraPresenceCanvas = document.createElement('canvas');
      this.cameraPresenceCanvas.width = 32;
      this.cameraPresenceCanvas.height = 24;
    }
    const ctx = this.cameraPresenceCanvas.getContext('2d', {
      willReadFrequently: true,
    });
    if (!ctx) return;

    ctx.drawImage(this.cameraVideoEl, 0, 0, 32, 24);
    const pixels = ctx.getImageData(0, 0, 32, 24).data;
    const gray = new Uint8Array(32 * 24);
    let totalLuma = 0;
    let centerLumaSum = 0;
    let centerLumaSq = 0;
    let centerCount = 0;

    for (let y = 0; y < 24; y++) {
      for (let x = 0; x < 32; x++) {
        const idx = y * 32 + x;
        const p = idx * 4;
        const luma = Math.round(
          0.299 * pixels[p] + 0.587 * pixels[p + 1] + 0.114 * pixels[p + 2]
        );
        gray[idx] = luma;
        totalLuma += luma;
        if (x >= 7 && x <= 24 && y >= 4 && y <= 20) {
          centerLumaSum += luma;
          centerLumaSq += luma * luma;
          centerCount++;
        }
      }
    }

    const avgLuma = totalLuma / (32 * 24);
    const centerMean = centerCount > 0 ? centerLumaSum / centerCount : avgLuma;
    const centerVar =
      centerCount > 0
        ? Math.max(0, centerLumaSq / centerCount - centerMean * centerMean)
        : 0;
    const centerStd = Math.sqrt(centerVar);

    let motionDiff = 0;
    if (this.cameraPrevFrameGray) {
      let diffSum = 0;
      for (let i = 0; i < gray.length; i++) {
        diffSum += Math.abs(gray[i] - this.cameraPrevFrameGray[i]);
      }
      motionDiff = diffSum / gray.length;
    }
    this.cameraPrevFrameGray = gray;

    // Covered lens or dark empty scene vs visible foreground subject
    const subjectVisible = avgLuma >= 12 && centerStd >= 13;
    const now = Date.now();
    const GREETING_COOLDOWN_MS = 300_000;
    const ABSENCE_RESET_MS = 25_000;

    if (!subjectVisible) {
      this.cameraPresenceStableTicks = 0;
      this.cameraAbsentTicks += 1;
      if (this.cameraPresenceState !== 'absent' && this.cameraAbsentTicks >= 4) {
        this.cameraPresenceState = 'absent';
        this.cameraAbsentSince = now;
      }
      return;
    }

    this.cameraAbsentTicks = 0;
    this.cameraPresenceStableTicks += 1;

    const wasUnknownOrAbsent =
      this.cameraPresenceState === 'unknown' ||
      (this.cameraPresenceState === 'absent' &&
        this.cameraAbsentSince > 0 &&
        now - this.cameraAbsentSince >= ABSENCE_RESET_MS);

    const hasMotionCue =
      this.cameraPresenceState === 'unknown' || motionDiff >= 2.2;

    if (
      wasUnknownOrAbsent &&
      hasMotionCue &&
      this.cameraPresenceStableTicks >= 2 &&
      !this.openingGreetingActive &&
      !this.snapshot.isSpeakerMuted &&
      now - this.lastCameraPresenceGreetingAt >= GREETING_COOLDOWN_MS
    ) {
      const reentered = this.cameraPresenceState === 'absent';
      this.cameraPresenceState = 'present';
      this.cameraAbsentSince = 0;
      this.lastCameraPresenceGreetingAt = now;
      this.lastActivityAt = now;
      this.liveSession.sendCameraPresenceDetected(reentered);
    } else if (this.cameraPresenceState === 'unknown' && this.cameraPresenceStableTicks >= 2) {
      this.cameraPresenceState = 'present';
      this.cameraAbsentSince = 0;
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
    this.evaluateLocalCameraPresence();
    // When Live Screen is also active, captureAndSendScreenFrame streams the labeled composite frame containing both Screen + Camera
    if (
      this.screenStream &&
      this.screenVideoEl &&
      this.snapshot.screenShareStatus === 'active'
    ) {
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

  getLaptopDownloadLinks(): {
    pairKey: string;
    agentUrl: string;
    batUrl: string;
    psCommand: string;
  } {
    return {
      pairKey: this.laptopBridge.getPairKey(),
      agentUrl: this.laptopBridge.getAgentDownloadUrl(),
      batUrl: this.laptopBridge.getBatDownloadUrl(),
      psCommand: this.laptopBridge.getPowershellCommand(),
    };
  }

  async checkLaptopBridge(silent = false): Promise<boolean> {
    if (!silent) {
      this.updateSnapshot({
        laptopBridgeStatus: 'checking',
        laptopBridgeError: null,
      });
    }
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
                                : action === 'capture_screen'
                                  ? 'Captured live laptop screen'
                                  : action === 'mouse_move_click'
                                    ? `Clicked screen at ${String(result.data.clickedAt ?? 'target')}`
                                    : action === 'list_drives'
                                      ? `Loaded ${String(Array.isArray(result.data.entries) ? result.data.entries.length : 0)} drives`
                                      : action === 'list_files'
                                        ? `Listed files in ${String(result.data.currentPath ?? 'folder')}`
                                        : action === 'read_file'
                                          ? `Read file ${String(result.data.filePath ?? payload.filePath ?? 'file')}`
                                          : action === 'write_file'
                                            ? `Saved file ${String(result.data.filePath ?? payload.filePath ?? 'file')}`
                                            : action === 'run_shell'
                                              ? `Command completed (exit ${String(result.data.exitCode ?? 0)})`
                                              : action === 'kill_process'
                                                ? `Closed process ${String(payload.name ?? payload.pid ?? '')}`
                                                : action === 'clipboard_get'
                                                  ? 'Read laptop clipboard'
                                                  : action === 'clipboard_set'
                                                    ? 'Copied text to laptop clipboard'
                                                    : action === 'open_path'
                                                      ? `Opened ${String(result.data.openedPath ?? payload.targetPath ?? 'path')}`
                                                      : action === 'list_processes'
                                                        ? 'Refreshed open laptop windows'
                                                        : action === 'open_myra_chrome'
                                                          ? 'Launched MYRA Dedicated Chrome profile on laptop'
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
      const errMsg = /unknown action:\s*(window_control|send_whatsapp|type_text|press_hotkey|mouse_action|brightness_control|power_control|take_screenshot|capture_screen|mouse_move_click|list_files|list_drives|read_file|write_file|run_shell|kill_process|clipboard_get|clipboard_set|open_path|list_processes|open_myra_chrome|run_workflow)/i.test(rawErr)
        ? 'Your running myra-laptop-agent.mjs is an older version. Download the updated Agent (.mjs) v5.0 in Laptop Controls and restart it.'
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

  async executeLaptopBridgeDirect(
    action: LaptopActionType,
    payload: Record<string, unknown> = {}
  ) {
    const result = await this.laptopBridge.execute(action, payload);
    this.updateSnapshot({
      laptopBridgeStatus: result.bridgeConnected ? 'connected' : 'disconnected',
      laptopInfo: this.laptopBridge.getInfo(),
      laptopBridgeError: result.bridgeConnected ? null : (result.error ?? null),
    });
    return result;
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

  handleIncomingWhatsAppEvent(event: IncomingWhatsAppEvent): void {
    if (!event?.id || this.seenIncomingWhatsAppIds.has(event.id)) {
      return;
    }
    this.seenIncomingWhatsAppIds.add(event.id);
    if (this.seenIncomingWhatsAppIds.size > 200) {
      const oldest = this.seenIncomingWhatsAppIds.values().next().value;
      if (oldest) this.seenIncomingWhatsAppIds.delete(oldest);
    }

    const sender = (event.senderName || 'Someone').trim();
    const incoming = (event.text || '').trim();
    const reply = typeof event.replyText === 'string' ? event.replyText.trim() : '';
    const pref = this.snapshot.personalitySettings.preferredLanguage;

    let announcement = '';
    let replyLang: DetectedLanguage = 'Hindi';
    if (pref === 'bn') {
      replyLang = 'Bengali';
      announcement =
        event.autoReplied && reply
          ? `${sender} হোয়াটসঅ্যাপে মেসেজ পাঠিয়েছেন: "${incoming}"। আমি উত্তর দিয়েছি: "${reply}"।`
          : `${sender} হোয়াটসঅ্যাপে মেসেজ পাঠিয়েছেন: "${incoming}"।`;
    } else if (pref === 'en') {
      replyLang = 'English';
      announcement =
        event.autoReplied && reply
          ? `${sender} just messaged you on WhatsApp: "${incoming}". I replied: "${reply}".`
          : `${sender} just sent you a WhatsApp message: "${incoming}".`;
    } else if (pref === 'hi') {
      replyLang = 'Hindi';
      announcement =
        event.autoReplied && reply
          ? `${sender} ने व्हाट्सएप पर मैसेज किया है: "${incoming}"। मैंने उन्हें जवाब भेज दिया: "${reply}"।`
          : `${sender} ने व्हाट्सएप पर मैसेज किया है: "${incoming}"।`;
    } else {
      replyLang = detectLanguageFromText(incoming) === 'Bengali' ? 'Bengali' : 'Hindi';
      announcement =
        replyLang === 'Bengali'
          ? event.autoReplied && reply
            ? `${sender} হোয়াটসঅ্যাপে লিখেছেন: "${incoming}"। আমি রিপ্লাই দিয়েছি: "${reply}"।`
            : `${sender} হোয়াটসঅ্যাপে মেসেজ করেছেন: "${incoming}"।`
          : event.autoReplied && reply
            ? `${sender} ka WhatsApp message aaya hai: "${incoming}". Maine unhe reply kar diya: "${reply}".`
            : `${sender} ka WhatsApp message aaya hai: "${incoming}".`;
    }

    this.audioStreamer.playChime('action');
    this.pushActionFeedback(
      event.autoReplied ? `WhatsApp Auto-Replied · ${sender}` : `New WhatsApp · ${sender}`,
      incoming.slice(0, 60)
    );
    this.pushActionCard({
      kind: 'whatsapp',
      title: event.autoReplied
        ? `WhatsApp Auto-Replied · ${sender}`
        : `New WhatsApp · ${sender}`,
      subtitle: `Message: "${incoming.slice(0, 75)}${incoming.length > 75 ? '...' : ''}"`,
      whatsappContact: sender,
      whatsappMessage: event.autoReplied && reply ? `Reply sent: ${reply}` : incoming,
      whatsappSent: Boolean(event.autoReplied),
      actionCompleted: true,
    });

    const emotionSnap = this.emotionalEngine.applyShift({ emotion: 'caring' });
    const logEntry: ConversationLogEntry = {
      id: `${Date.now()}-wa-${Math.random().toString(36).slice(2, 6)}`,
      role: 'myra',
      text: announcement,
      language: replyLang,
      emotion: emotionSnap.currentEmotion,
      timestamp: Date.now(),
    };
    const updatedHistory = [
      ...this.snapshot.conversationHistory,
      logEntry,
    ].slice(-MAX_HISTORY_ENTRIES);
    persistConversationHistory(updatedHistory);
    this.updateSnapshot({
      conversationHistory: updatedHistory,
      emotionalState: emotionSnap,
      liveTranscriptPreview: { role: 'myra', text: announcement },
    });

    if (!this.snapshot.isSpeakerMuted && this.getActiveAgentId() === 'myra') {
      if (this.snapshot.connectionStatus === 'connected') {
        this.liveSession.sendWhatsAppIncomingNotice({
          senderName: sender,
          text: incoming,
          autoReplied: Boolean(event.autoReplied),
          replyText: reply || null,
        });
      } else {
        void this.speakReply(announcement, replyLang);
      }
    }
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
    const isMutedOut = this.snapshot.isSpeakerMuted;
    const bands = isMutedOut
      ? {
          energy: 0,
          jawOpen: 0,
          mouthWide: 0,
          mouthRound: 0,
          lipClose: 0,
          f1Low: 0,
          f1f2Mid: 0,
          f2High: 0,
          fricativeHigh: 0,
          zcr: 0,
        }
      : this.audioStreamer.getOutputLipSyncBands();
    const isLiveAudioSpeaking =
      !isMutedOut && this.audioStreamer.hasActivePlayback();
    const browserPaused =
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      window.speechSynthesis.paused;
    const isBrowserTtsSpeaking =
      !isMutedOut && !isLiveAudioSpeaking && this.ttsSpeaking && !browserPaused;
    const now = performance.now();

    const activeWavText = this.audioStreamer.getActiveWavText();
    const streamingText =
      this.ttsActiveText ||
      (this.snapshot.liveTranscriptPreview?.role === 'myra'
        ? this.snapshot.liveTranscriptPreview.text
        : '');

    const result = this.lipSyncEngine.sampleFrame({
      isLiveAudioSpeaking,
      isBrowserTtsSpeaking,
      isPaused: browserPaused,
      isMuted: isMutedOut,
      bands,
      wavProgress: isLiveAudioSpeaking
        ? this.audioStreamer.getWavPlaybackProgress()
        : null,
      activeWavText,
      activeWavTimeSec: isLiveAudioSpeaking
        ? this.audioStreamer.getActiveWavTimeSec()
        : null,
      activeAlignment: isLiveAudioSpeaking
        ? this.audioStreamer.getActiveWavAlignment()
        : null,
      streamingText,
      browserTtsText: this.ttsActiveText,
      browserTtsCharIndex: this.ttsCharIndex,
      browserTtsHasBoundaryEvents: this.ttsHasBoundaryEvents,
      browserTtsElapsedMs: Math.max(0, now - this.ttsStartedAt),
      browserTtsEstDurationMs: this.ttsEstDurationMs,
      browserTtsLastBoundaryElapsedMs: Math.max(0, now - this.ttsLastBoundaryAt),
      browserTtsRate: this.snapshot.personalitySettings.voiceSpeed,
      preferredLanguage: this.snapshot.detectedLanguage,
      emotion: emotionSnap.currentEmotion,
    });

    const isSpeaking = result.isSpeaking && result.outputEnergy >= 0.03;
    const isUserSpeaking =
      this.snapshot.state === 'listening' &&
      !this.snapshot.isMuted &&
      inputEnergy > 0.06 &&
      (!this.speakerVoiceLock.isLockActive() ||
        this.speakerVoiceLock.isOwnerCurrentlyAllowed());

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
      outputEnergy: result.outputEnergy,
      jawOpen: result.jawOpen,
      mouthWide: result.mouthWide,
      mouthRound: result.mouthRound,
      lipClose: result.lipClose,
      labiodental: result.labiodental,
      tongueTip: result.tongueTip,
      lipPucker: result.lipPucker,
      cheekRaise: result.cheekRaise,
      viseme: result.viseme,
      detectedLanguage: result.detectedLanguage,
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
        if (role === 'myra' && latestCombined.trim()) {
          this.lipSyncEngine.updateStreamingText(latestCombined.trim(), detectedLang);
        }
        this.updateSnapshot({
          conversationHistory: nextHistory,
          detectedLanguage: detectedLang,
          liveTranscriptPreview: latestCombined.trim()
            ? { role, text: latestCombined.trim() }
            : this.snapshot.liveTranscriptPreview,
        });
        if (role === 'user' && latestCombined.trim()) {
          const currentText = latestCombined.trim();
          const currentTurnId = this.activeTranscriptIds.user ?? '';
          const alreadyConsumed =
            currentTurnId !== '' && this.consumedLiveTranscriptIds.has(currentTurnId);
          if (!alreadyConsumed) {
            const activeId = this.getActiveAgentId();
            const liveIntent = parseNaturalAgentIntent(currentText, activeId, {
              interim: !finished,
            });
            const isDirectSwitch =
              liveIntent.kind === 'call_agent' || liveIntent.kind === 'return_to_myra';
            if (isDirectSwitch) {
              if (currentTurnId && !finished) {
                this.consumedLiveTranscriptIds.add(currentTurnId);
              }
              this.lastLiveInstantSwitchAt = Date.now();
              this.lastLiveInstantSwitchTarget = liveIntent.targetAgent ?? null;
              this.liveSession.sendCancelPlayback();
              this.stopTtsPlayback();
              this.voiceManager.stopAllSpeech();
              void this.handleDualVoiceTranscript(currentText, 'live');
            } else if (finished && this.snapshot.dualControl.voiceControlEnabled) {
              // Skip if this exact target just switched mid-turn seconds ago
              const justSwitched =
                Date.now() - this.lastLiveInstantSwitchAt < 1800 &&
                this.lastLiveInstantSwitchTarget === this.getActiveAgentId();
              if (!justSwitched) {
                void this.handleDualVoiceTranscript(currentText, 'live');
              }
            }
          } else if (finished && currentTurnId) {
            this.consumedLiveTranscriptIds.delete(currentTurnId);
          }
        }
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
    if (role === 'myra' && textClean.trim()) {
      this.lipSyncEngine.updateStreamingText(textClean.trim(), detectedLang);
    }
    this.updateSnapshot({
      conversationHistory: nextHistory,
      detectedLanguage: detectedLang,
      liveTranscriptPreview: { role, text: textClean.trim() },
    });
    if (role === 'user' && textClean.trim()) {
      const currentText = textClean.trim();
      const activeId = this.getActiveAgentId();
      const liveIntent = parseNaturalAgentIntent(currentText, activeId, {
        interim: !finished,
      });
      const isDirectSwitch =
        liveIntent.kind === 'call_agent' || liveIntent.kind === 'return_to_myra';
      if (isDirectSwitch) {
        if (!finished) {
          this.consumedLiveTranscriptIds.add(newId);
        }
        this.lastLiveInstantSwitchAt = Date.now();
        this.lastLiveInstantSwitchTarget = liveIntent.targetAgent ?? null;
        this.liveSession.sendCancelPlayback();
        this.stopTtsPlayback();
        this.voiceManager.stopAllSpeech();
        void this.handleDualVoiceTranscript(currentText, 'live');
      } else if (finished && this.snapshot.dualControl.voiceControlEnabled) {
        void this.handleDualVoiceTranscript(currentText, 'live');
      }
    }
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
    void this.releaseWakeLock();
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
      const ownerActive =
        !this.speakerVoiceLock.isLockActive() ||
        this.speakerVoiceLock.isOwnerCurrentlyAllowed();
      if (inputEnergy > 0.085 && ownerActive) {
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
        if (this.getActiveAgentId() !== 'myra') {
          return;
        }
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
    this.releaseOpeningGreetingGate();
    if (this.initiativeIntervalId !== null) {
      window.clearInterval(this.initiativeIntervalId);
      this.initiativeIntervalId = null;
    }
  }

  private beginOpeningGreetingGate(): void {
    this.clearOpeningGreetingTimers();
    this.openingGreetingActive = true;
    this.openingServerTurnCompleted = false;
    this.openingAudioPlayedOnce = false;
    this.audioStreamer.setOpeningTurnHold(true);
    this.updateSnapshot({ awaitingMyraFirstTurn: true });
    this.refreshOpeningFallbackTimeout(10000);
  }

  private sendOpeningGreetingImmediately(): void {
    this.cancelSpontaneousGreeting();
    if (this.snapshot.isSpeakerMuted) {
      this.releaseOpeningGreetingGate();
      return;
    }
    if (!this.openingGreetingActive) {
      this.beginOpeningGreetingGate();
    }
    this.lastActivityAt = Date.now();
    this.liveSession.sendSessionGreeting(
      this.emotionalEngine.buildMemorySummary()
    );
    this.refreshOpeningFallbackTimeout(6500);
  }

  private refreshOpeningFallbackTimeout(ms: number): void {
    if (this.openingGreetingFallbackId !== null) {
      window.clearTimeout(this.openingGreetingFallbackId);
    }
    this.openingGreetingFallbackId = window.setTimeout(() => {
      this.openingGreetingFallbackId = null;
      this.releaseOpeningGreetingGate();
    }, ms);
  }

  private scheduleOpeningGreetingRelease(delayMs: number): void {
    if (!this.openingGreetingActive) return;
    if (this.openingGreetingReleaseId !== null) {
      window.clearTimeout(this.openingGreetingReleaseId);
    }
    this.openingGreetingReleaseId = window.setTimeout(() => {
      this.openingGreetingReleaseId = null;
      if (!this.audioStreamer.hasActivePlayback() && !this.ttsSpeaking) {
        this.releaseOpeningGreetingGate();
      }
    }, delayMs);
  }

  private clearOpeningGreetingTimers(): void {
    if (this.openingGreetingFallbackId !== null) {
      window.clearTimeout(this.openingGreetingFallbackId);
      this.openingGreetingFallbackId = null;
    }
    if (this.openingGreetingReleaseId !== null) {
      window.clearTimeout(this.openingGreetingReleaseId);
      this.openingGreetingReleaseId = null;
    }
  }

  private releaseOpeningGreetingGate(): void {
    this.clearOpeningGreetingTimers();
    if (!this.openingGreetingActive && !this.snapshot.awaitingMyraFirstTurn) {
      return;
    }
    this.openingGreetingActive = false;
    this.openingServerTurnCompleted = false;
    this.openingAudioPlayedOnce = false;
    this.audioStreamer.setOpeningTurnHold(false);
    if (this.snapshot.awaitingMyraFirstTurn) {
      this.updateSnapshot({ awaitingMyraFirstTurn: false });
    }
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
    let switchedAwayFromMyra = false;

    for (const call of calls) {
      const name = call.name ?? '';
      const args = call.args ?? {};
      if (name === 'call_agent') {
        const target = resolveAgentIdFromName(String(args.target_agent ?? ''));
        if (target && target !== 'myra') {
          switchedAwayFromMyra = true;
          // Silence MYRA on server BEFORE running handover or sending toolResponse
          this.liveSession.sendActiveAgentContext(target);
          this.liveSession.sendCancelPlayback();
        }
      }
      const result = await this.executeBrowserAction(name, args);
      responses.push({
        id: call.id,
        name,
        response: result,
      });
    }

    // Only send tool responses back to MYRA's live session if MYRA still owns control!
    if (!switchedAwayFromMyra && this.getActiveAgentId() === 'myra') {
      this.liveSession.sendToolResponses(responses);
    }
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
        this.liveSession.sendEmotionState(updated.currentEmotion);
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
        this.releaseOpeningGreetingGate();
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
          const data = await parseJsonResponse<{
            ok?: boolean;
            summary?: string;
            sources?: Array<{ title: string; uri: string }>;
            error?: string;
          }>(res, 'Web Search');

          if (!data.ok) {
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
          const data = await parseJsonResponse<{
            ok?: boolean;
            bestVideo?: {
              videoId: string;
              title: string;
              channel: string;
              url: string;
            } | null;
            fallbackSearchUrl?: string;
            error?: string;
          }>(res, 'YouTube Search');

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
              'Message text is empty. Compose a warm, natural, relationship-appropriate WhatsApp message yourself right now and call prepare_whatsapp_message again immediately without asking the user what to write.',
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

        // First try MYRA's linked Personal WhatsApp session directly if connected
        let personalWaError: string | null = null;
        try {
          const waStatusRes = await fetch('/api/whatsapp/status');
          if (waStatusRes.ok) {
            const waStatus = await safeParseJsonBody<{ phase?: string }>(waStatusRes);
            if (waStatus?.phase === 'connected') {
              const targetArg = resolved.phone || resolved.contactName || rawContact;
              const sendRes = await fetch('/api/whatsapp/send', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  target: targetArg,
                  text: message,
                  savedContacts: this.snapshot.whatsappContacts.map((c) => ({
                    name: c.name,
                    phone: c.phone,
                  })),
                }),
              });
              const sendData = await safeParseJsonBody<{
                ok?: boolean;
                displayName?: string;
                error?: string;
              }>(sendRes);
              if (sendRes.ok && sendData?.ok) {
                const sentTo = sendData.displayName || displayTarget;
                this.audioStreamer.playChime('action');
                this.pushActionFeedback('Personal WhatsApp Sent', sentTo);
                this.pushActionCard({
                  kind: 'whatsapp',
                  title: `Personal WhatsApp · ${sentTo}`,
                  subtitle: 'Sent directly via MYRA Personal WhatsApp',
                  whatsappContact: sentTo,
                  whatsappMessage: message,
                  whatsappSent: true,
                  autoCopied: copied,
                  actionCompleted: true,
                });
                return {
                  ok: true,
                  sent: true,
                  messageSent: true,
                  requiresManualSend: false,
                  method: 'personal-whatsapp',
                  contact: sentTo,
                  phone: resolved.phone,
                  contactName: resolved.contactName,
                  message,
                  note: `Personal WhatsApp directly sent the message to ${sentTo}. Confirm warmly and briefly mention the message sent.`,
                };
              }
              if (sendData?.error) {
                personalWaError = sendData.error;
              }
            }
          }
        } catch {
          // Fall through to Laptop WhatsApp Desktop if Personal WhatsApp send is unavailable
        }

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
        const baseFormattedErr = /unknown action:\s*send_whatsapp/i.test(rawErr)
          ? 'Your running myra-laptop-agent.mjs is an older version without send_whatsapp. Download the updated Agent (.mjs) in Laptop Controls and restart it.'
          : rawErr;
        const formattedErr =
          personalWaError && !bridgeResult.bridgeConnected
            ? `${personalWaError} (Laptop agent is also not connected on 127.0.0.1:3847.)`
            : baseFormattedErr;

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
          subtitle: 'Could not send via Personal WhatsApp or local agent',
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
          note: 'Do NOT claim the message was sent! Tell the user to link Personal WhatsApp via QR inside MYRA or start myra-laptop-agent.mjs on Windows.',
        };
      }

      case 'whatsapp_read_chats': {
        try {
          const res = await fetch('/api/whatsapp/summary');
          const data = await parseJsonResponse<{
            ok?: boolean;
            connected?: boolean;
            profileName?: string | null;
            phoneFormatted?: string | null;
            chats?: Array<{
              name: string;
              phone: string | null;
              unreadCount: number;
              lastMessage: string;
              lastTimestamp: number;
            }>;
          }>(res, 'WhatsApp Summary');
          if (!data.ok) {
            return { ok: false, error: 'Unable to read Personal WhatsApp summary.' };
          }
          if (!data.connected) {
            return {
              ok: false,
              connected: false,
              error: 'Personal WhatsApp is not linked yet. Ask the user to click the WhatsApp icon in MYRA and scan the QR code.',
            };
          }
          this.audioStreamer.playChime('action');
          this.pushActionFeedback(
            'WhatsApp Chats',
            `${data.chats?.length ?? 0} recent chats loaded`
          );
          return {
            ok: true,
            connected: true,
            profileName: data.profileName,
            phoneFormatted: data.phoneFormatted,
            chats: data.chats ?? [],
          };
        } catch (err) {
          return {
            ok: false,
            error: err instanceof Error ? err.message : 'Failed to fetch WhatsApp chats.',
          };
        }
      }

      case 'myra_browser_open': {
        const rawUrl = typeof args.url === 'string' ? args.url.trim() : '';
        const rawQuery = typeof args.query === 'string' ? args.query.trim() : '';
        const target = rawUrl || rawQuery || 'https://www.google.com';
        this.browserOpenCounter += 1;
        this.updateSnapshot({
          browserOpenRequest: { id: this.browserOpenCounter, url: target },
        });
        try {
          const res = await fetch('/api/browser/navigate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: target }),
          });
          const data = await parseJsonResponse<{
            ok?: boolean;
            activeUrl?: string;
            activeTitle?: string;
            error?: string;
          }>(res, 'MYRA Browser');
          if (!data.ok) {
            return {
              ok: false,
              error: data.error ?? 'Could not open page in MYRA Chrome.',
            };
          }
          this.audioStreamer.playChime('action');
          this.pushActionFeedback('MYRA Chrome', data.activeTitle || target);
          return {
            ok: true,
            openedInMyraChrome: true,
            url: data.activeUrl ?? target,
            title: data.activeTitle ?? target,
          };
        } catch (err) {
          return {
            ok: false,
            error: err instanceof Error ? err.message : 'MYRA Chrome failed to open URL.',
          };
        }
      }

      case 'build_website_vscode': {
        const designPrompt = String(args.design_prompt ?? '').trim();
        const projectName =
          typeof args.project_name === 'string' && args.project_name.trim()
            ? args.project_name.trim()
            : undefined;
        const framework =
          typeof args.framework === 'string' && args.framework.trim()
            ? args.framework.trim()
            : 'HTML/CSS/JS';
        const openInVsCode = args.open_in_vscode !== false;

        if (!designPrompt) {
          return { ok: false, error: 'Website or app design prompt is required.' };
        }

        const result = await this.generateAndOpenVsCodeProject({
          prompt: designPrompt,
          projectName,
          framework,
          openInVsCode,
        });
        return result;
      }

      case 'control_3d_stage': {
        const rawStage = String(args.stage_mode ?? '3d_studio').trim().toLowerCase();
        const nextStage: StageViewMode =
          rawStage === 'avatar' || rawStage === '1d' || rawStage === 'home'
            ? 'avatar'
            : '3d_studio';
        const rawModel = String(args.model_preset ?? '').trim().toLowerCase();
        if (rawModel) {
          this.setThreeDModel(normalizeThreeDModelPreset(rawModel));
        }
        if (typeof args.exploded === 'boolean') {
          this.setThreeDExploded(args.exploded);
        }
        if (nextStage === '3d_studio' && args.enable_hand_control !== false) {
          await this.enableThreeDWithHandControl();
        } else {
          this.setStageMode(nextStage);
        }
        return {
          ok: true,
          stageMode: this.snapshot.stageMode,
          threeDModel: this.snapshot.threeDModel,
          threeDExploded: this.snapshot.threeDExploded,
          gestureControlEnabled: this.snapshot.dualControl.gestureControlEnabled,
        };
      }

      case 'control_google_maps': {
        const rawAction = String(args.action ?? 'open').trim().toLowerCase();
        const validActions: GoogleMapCommandType[] = [
          'open',
          'current_location',
          'zoom_in',
          'zoom_out',
          'rotate',
          'set_view',
          'find_place',
          'find_nearby',
          'reset',
        ];
        const cmdType: GoogleMapCommandType = validActions.includes(
          rawAction as GoogleMapCommandType
        )
          ? (rawAction as GoogleMapCommandType)
          : 'open';
        const query =
          typeof args.query === 'string' && args.query.trim()
            ? args.query.trim()
            : undefined;
        const rawMapType = String(args.map_type ?? '').trim().toLowerCase();
        const mapType: GoogleMapViewType | undefined =
          rawMapType === 'satellite' || rawMapType === 'roadmap'
            ? (rawMapType as GoogleMapViewType)
            : undefined;
        const deltaHeading =
          typeof args.delta_heading === 'number' && Number.isFinite(args.delta_heading)
            ? args.delta_heading
            : undefined;

        if (cmdType === 'open') {
          this.openGoogleMapsModal();
        } else {
          this.dispatchMapCommand(cmdType, {
            ...(query ? { query } : {}),
            ...(mapType ? { mapType } : {}),
            ...(deltaHeading !== undefined ? { deltaHeading } : {}),
          });
        }
        this.audioStreamer.playChime('action');
        return {
          ok: true,
          action: cmdType,
          query: query ?? null,
          mapType: mapType ?? this.snapshot.mapsTelemetry.mapType,
          mapsOpen: true,
        };
      }

      case 'laptop_list_files': {
        const dirPath = typeof args.dir_path === 'string' ? args.dir_path.trim() : 'desktop';
        const res = await this.executeLaptopBridgeDirect('list_files', { dirPath });
        if (!res.ok || !res.data) {
          return { ok: false, error: res.error ?? 'Could not list laptop files.' };
        }
        const entries = Array.isArray(res.data.entries) ? res.data.entries.slice(0, 30) : [];
        return {
          ok: true,
          currentPath: res.data.currentPath,
          entries,
        };
      }

      case 'laptop_open_path': {
        const targetPath = String(args.target_path ?? '').trim();
        if (!targetPath) return { ok: false, error: 'Target path is required.' };
        const res = await this.executeLaptopBridgeDirect('open_path', { targetPath });
        if (!res.ok) {
          return { ok: false, error: res.error ?? 'Could not open laptop path.' };
        }
        this.audioStreamer.playChime('action');
        this.pushActionFeedback('Opened Path', targetPath);
        return { ok: true, openedPath: targetPath };
      }

      case 'laptop_list_processes': {
        const res = await this.executeLaptopBridgeDirect('list_processes', {});
        if (!res.ok || !res.data) {
          return { ok: false, error: res.error ?? 'Could not list open laptop windows.' };
        }
        return {
          ok: true,
          processes: Array.isArray(res.data.processes) ? res.data.processes : [],
        };
      }

      case 'laptop_open_myra_chrome': {
        const url = typeof args.url === 'string' && args.url.trim() ? args.url.trim() : 'https://www.google.com';
        const appMode = Boolean(args.app_mode);
        const res = await this.executeLaptopBridgeDirect('open_myra_chrome', { url, appMode });
        if (!res.ok) {
          return { ok: false, error: res.error ?? 'Could not launch MYRA Chrome on laptop.' };
        }
        this.audioStreamer.playChime('action');
        this.pushActionFeedback('MYRA Laptop Chrome', url);
        return {
          ok: true,
          openedUrl: res.data?.openedUrl ?? url,
          profileDir: res.data?.profileDir ?? 'MYRA-Chrome-Profile',
        };
      }

      case 'laptop_read_file': {
        const filePath = String(args.file_path ?? '').trim();
        if (!filePath) return { ok: false, error: 'File path is required.' };
        const res = await this.executeLaptopBridgeDirect('read_file', { filePath });
        if (!res.ok || !res.data) {
          return { ok: false, error: res.error ?? 'Could not read laptop file.' };
        }
        return {
          ok: true,
          filePath: res.data.filePath,
          sizeBytes: res.data.sizeBytes,
          truncated: res.data.truncated,
          content: res.data.content,
        };
      }

      case 'laptop_write_file': {
        const filePath = String(args.file_path ?? '').trim();
        const content = typeof args.content === 'string' ? args.content : '';
        const append = Boolean(args.append);
        if (!filePath) return { ok: false, error: 'File path is required.' };
        const res = await this.executeLaptopBridgeDirect('write_file', {
          filePath,
          content,
          append,
        });
        if (!res.ok || !res.data) {
          return { ok: false, error: res.error ?? 'Could not write laptop file.' };
        }
        this.audioStreamer.playChime('action');
        this.pushActionFeedback('File Saved', filePath);
        return {
          ok: true,
          filePath: res.data.filePath,
          bytesWritten: res.data.bytesWritten,
          appended: res.data.appended,
        };
      }

      case 'laptop_run_command': {
        const command = String(args.command ?? '').trim();
        const cwd = typeof args.cwd === 'string' && args.cwd.trim() ? args.cwd.trim() : undefined;
        if (!command) return { ok: false, error: 'Shell command is required.' };
        const res = await this.executeLaptopBridgeDirect('run_shell', {
          command,
          ...(cwd ? { cwd } : {}),
        });
        if (!res.ok || !res.data) {
          return { ok: false, error: res.error ?? 'Could not execute laptop command.' };
        }
        this.audioStreamer.playChime('action');
        this.pushActionFeedback('Laptop Command', command.slice(0, 48));
        return {
          ok: true,
          exitCode: res.data.exitCode,
          stdout: res.data.stdout,
          stderr: res.data.stderr,
          cwd: res.data.cwd,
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

      case 'save_memory': {
        const rawCat = String(args.category ?? 'personal_info').trim() as MemoryCategory;
        const category = VALID_MEMORY_CATEGORIES.includes(rawCat)
          ? rawCat
          : 'personal_info';
        const title = String(args.title ?? '').trim();
        const value = String(args.value ?? '').trim();
        const rawPolarity = String(args.polarity ?? 'fact').trim() as MemoryPolarity;
        const polarity: MemoryPolarity = (
          ['like', 'dislike', 'neutral', 'goal', 'fact'] as const
        ).includes(rawPolarity)
          ? rawPolarity
          : 'fact';
        const rawLang = String(args.language ?? this.snapshot.detectedLanguage).trim();
        const language: MemoryLanguage =
          rawLang === 'Bengali' || rawLang === 'Hindi' ? rawLang : 'English';

        const result = await memoryService.saveMemory({
          category,
          title: title || category,
          value,
          polarity,
          language,
          source: 'voice',
          forceSensitive: Boolean(args.force_sensitive),
        });

        if (result.ok && result.memory) {
          this.audioStreamer.playChime('action');
          this.pushActionFeedback(
            result.action === 'updated' ? 'Memory Updated' : 'Memory Saved',
            `${result.memory.title}: ${result.memory.value}`
          );
          return {
            ok: true,
            action: result.action,
            id: result.memory.id,
            category: result.memory.category,
            title: result.memory.title,
            value: result.memory.value,
          };
        }
        return {
          ok: false,
          blockedReason: result.blockedReason,
          error: result.error ?? 'Could not save memory.',
        };
      }

      case 'search_memories': {
        await memoryService.waitUntilReady();
        const query = typeof args.query === 'string' ? args.query.trim() : '';
        const rawCat = typeof args.category === 'string' ? args.category.trim() : 'all';
        const category: MemoryCategory | 'all' =
          rawCat !== 'all' && VALID_MEMORY_CATEGORIES.includes(rawCat as MemoryCategory)
            ? (rawCat as MemoryCategory)
            : 'all';
        const matches = memoryService.searchMemories({
          query,
          category,
          limit: 12,
        });
        return {
          ok: true,
          count: matches.length,
          memories: matches.map((m) => ({
            id: m.id,
            category: m.category,
            title: m.title,
            value: m.value,
            polarity: m.polarity,
            language: m.language,
            updatedAt: new Date(m.updatedAt).toISOString(),
          })),
          ...(matches.length === 0
            ? {
                note: 'No saved memory matched this query. Answer honestly that it is not saved in memory yet and never fabricate details.',
              }
            : {}),
        };
      }

      case 'update_memory': {
        const targetQuery = String(args.target_query ?? '').trim();
        const newValue = String(args.new_value ?? '').trim();
        const newTitle =
          typeof args.new_title === 'string' && args.new_title.trim()
            ? args.new_title.trim()
            : undefined;
        const rawCat = typeof args.category === 'string' ? args.category.trim() : '';
        const category = VALID_MEMORY_CATEGORIES.includes(rawCat as MemoryCategory)
          ? (rawCat as MemoryCategory)
          : undefined;

        if (!targetQuery || !newValue) {
          return {
            ok: false,
            error: 'Both target_query and new_value are required to update memory.',
          };
        }
        const res = await memoryService.updateMemoryByQuery(
          targetQuery,
          newValue,
          newTitle,
          category
        );
        if (res.ok && res.memory) {
          this.audioStreamer.playChime('action');
          this.pushActionFeedback(
            'Memory Updated',
            `${res.memory.title}: ${res.memory.value}`
          );
          return {
            ok: true,
            id: res.memory.id,
            category: res.memory.category,
            title: res.memory.title,
            value: res.memory.value,
          };
        }
        return {
          ok: false,
          blockedReason: res.blockedReason,
          error: res.error ?? 'Could not update memory.',
        };
      }

      case 'delete_memory': {
        const targetQuery = String(args.target_query ?? '').trim();
        const rawCat = typeof args.category === 'string' ? args.category.trim() : '';
        const category = VALID_MEMORY_CATEGORIES.includes(rawCat as MemoryCategory)
          ? (rawCat as MemoryCategory)
          : undefined;
        if (!targetQuery) {
          return { ok: false, error: 'target_query is required to forget a memory.' };
        }
        const res = await memoryService.deleteMemoryByQuery(targetQuery, category);
        if (res.ok) {
          this.audioStreamer.playChime('action');
          this.pushActionFeedback(
            'Memory Forgotten',
            res.deletedTitles[0] ?? targetQuery
          );
        }
        return res;
      }

      case 'call_agent': {
        const rawTarget = String(args.target_agent ?? '').trim();
        const target = resolveAgentIdFromName(rawTarget);
        if (!target) {
          return { ok: false, error: `Unknown agent: ${rawTarget}` };
        }
        const reason =
          typeof args.reason === 'string' ? args.reason.trim() : undefined;
        const caller = this.getActiveAgentId();
        const result = await this.multiAgentOrchestrator.callAgent(target, caller, {
          reason,
          isUserInitiated: true,
          speak: true,
          immediateSwitch: true,
        });
        return result;
      }

      case 'send_agent_task': {
        const rawTarget = String(args.target_agent ?? '').trim();
        const target = resolveAgentIdFromName(rawTarget);
        const detail = String(args.detail ?? '').trim();
        if (!target || !detail) {
          return { ok: false, error: 'target_agent and detail are required.' };
        }
        const title =
          typeof args.title === 'string' && args.title.trim()
            ? args.title.trim()
            : detail.slice(0, 60);
        const fromId = this.multiAgentOrchestrator.getSnapshot().activeAgent;
        const task = await this.multiAgentOrchestrator.send_task(
          fromId,
          target,
          title,
          detail,
          { switchToTarget: false, speakResult: true, isUserInitiated: true }
        );
        return {
          ok: task.status !== 'failed',
          taskId: task.id,
          status: task.status,
          result: task.result,
          error: task.error,
        };
      }

      case 'return_to_myra': {
        const summary =
          typeof args.summary === 'string' ? args.summary.trim() : undefined;
        return await this.multiAgentOrchestrator.return_to_myra({
          summary,
          speak: true,
        });
      }

      default:
        return { ok: false, error: `Unknown action: ${name}` };
    }
  }

  private async applyChatMemoryOperations(
    operations: Array<{
      op?: 'save' | 'update' | 'delete';
      category?: string;
      title?: string;
      value?: string;
      targetQuery?: string;
      polarity?: MemoryPolarity;
    }>,
    language: DetectedLanguage
  ): Promise<void> {
    const memLang: MemoryLanguage =
      language === 'Bengali' || language === 'Hindi' ? language : 'English';

    for (const item of operations.slice(0, 5)) {
      const rawCat = (item.category ?? 'personal_info') as MemoryCategory;
      const category = VALID_MEMORY_CATEGORIES.includes(rawCat)
        ? rawCat
        : 'personal_info';

      if (item.op === 'save' && item.value?.trim()) {
        const res = await memoryService.saveMemory({
          category,
          title: item.title?.trim() || category,
          value: item.value.trim(),
          polarity: item.polarity ?? 'fact',
          language: memLang,
          source: 'chat',
        });
        if (res.ok && res.memory) {
          this.pushActionFeedback(
            res.action === 'updated' ? 'Memory Updated' : 'Memory Saved',
            `${res.memory.title}: ${res.memory.value}`
          );
        }
      } else if (item.op === 'update' && item.value?.trim()) {
        const res = await memoryService.updateMemoryByQuery(
          item.targetQuery?.trim() || item.title?.trim() || item.value.trim(),
          item.value.trim(),
          item.title?.trim(),
          category
        );
        if (res.ok && res.memory) {
          this.pushActionFeedback(
            'Memory Updated',
            `${res.memory.title}: ${res.memory.value}`
          );
        }
      } else if (item.op === 'delete') {
        const target = item.targetQuery?.trim() || item.title?.trim() || item.value?.trim() || '';
        if (target) {
          const res = await memoryService.deleteMemoryByQuery(target, category);
          if (res.ok) {
            this.pushActionFeedback('Memory Forgotten', res.deletedTitles[0] ?? target);
          }
        }
      }
    }
  }

  private async maybeRecordConversationSummary(): Promise<void> {
    const finalized = this.snapshot.conversationHistory.filter(
      (entry) => !entry.isStreaming && entry.text.trim().length > 0
    );
    if (finalized.length - this.conversationSummaryTurnMark < 6) {
      return;
    }

    const recentSlice = finalized.slice(-6);
    const userMessages = recentSlice.filter((e) => e.role === 'user');
    const substantiveUserText = userMessages
      .map((e) => e.text.trim())
      .filter((t) => t.length >= 18)
      .join(' · ');

    if (!substantiveUserText) return;

    const hasDecisionOrTopic =
      /\b(project|plan|decide|decided|building|build|goal|schedule|app|code|feature|work|career|study|learn|design|meeting|discussed)\b|প্রজেক্ট|সিদ্ধান্ত|পরিকল্পনা|কাজ|আলোচনা/i.test(
        substantiveUserText
      );
    if (!hasDecisionOrTopic) return;

    this.conversationSummaryTurnMark = finalized.length;
    const latestLang = recentSlice[recentSlice.length - 1]?.language ?? 'English';
    const memLang: MemoryLanguage =
      latestLang === 'Bengali' || latestLang === 'Hindi' ? latestLang : 'English';
    const compactValue = substantiveUserText.slice(0, 220);

    await memoryService.saveMemory({
      category: 'conversation',
      key: `conv_${new Date().toISOString().slice(0, 10)}_${compactValue.slice(0, 28)}`,
      title: 'Conversation Discussion',
      value: compactValue,
      polarity: 'fact',
      language: memLang,
      source: 'summary',
    });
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

  private disconnectedPollTick = 0;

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
      } else if (this.snapshot.laptopBridgeStatus === 'disconnected') {
        this.disconnectedPollTick++;
        if (this.disconnectedPollTick % 2 === 0) {
          void this.checkLaptopBridge(true);
        }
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

  // ─────────────────────────────────────────────────────────────────────────────
  // Dual Control System (Hand Gestures + Bilingual Bengali/English Voice)
  // ─────────────────────────────────────────────────────────────────────────────

  subscribeHandLandmarks(listener: HandLandmarksListener): () => void {
    this.handLandmarksListeners.add(listener);
    listener(this.latestHandLandmarks);
    return () => {
      this.handLandmarksListeners.delete(listener);
    };
  }

  private emitHandLandmarks(landmarks: HandLandmarkPoint[] | null): void {
    this.latestHandLandmarks = landmarks;
    for (const listener of this.handLandmarksListeners) {
      listener(landmarks);
    }
  }

  subscribeHandPose(listener: HandPoseListener): () => void {
    this.handPoseListeners.add(listener);
    listener(this.latestHandPose);
    return () => {
      this.handPoseListeners.delete(listener);
    };
  }

  private emitHandPose(pose: HandPoseData): void {
    this.latestHandPose = pose;
    for (const listener of this.handPoseListeners) {
      listener(pose);
    }
  }

  subscribeDualHands(listener: DualHandsListener): () => void {
    this.dualHandsListeners.add(listener);
    listener(this.latestDualHands);
    return () => {
      this.dualHandsListeners.delete(listener);
    };
  }

  private emitDualHands(frame: DualHandFrameSnapshot): void {
    this.latestDualHands = frame;
    for (const listener of this.dualHandsListeners) {
      listener(frame);
    }
  }

  setParticleModeEnabled(enabled: boolean): void {
    this.updateSnapshot({
      particleModeEnabled: enabled,
      ...(enabled ? {} : { particleGestureState: 'idle' }),
    });
    this.pushActionFeedback(
      '3D Particle Field',
      enabled
        ? 'Holographic dual-hand particle visualization active'
        : 'Holographic particle visualization hidden'
    );
  }

  toggleParticleMode(): void {
    this.setParticleModeEnabled(!this.snapshot.particleModeEnabled);
  }

  setParticleGestureState(state: ParticleGestureState): void {
    if (this.snapshot.particleGestureState === state) return;
    this.updateSnapshot({ particleGestureState: state });
  }

  speakParticleFeedback(event: 'welcome' | 'released' | 'together'): void {
    const now = Date.now();
    const minGlobalGapMs = 2600;
    const perEventCooldownMs = event === 'welcome' ? 15000 : 4800;
    const lastForEvent = this.lastParticleVoiceAtByKey.get(event) ?? 0;

    if (
      now - this.lastParticleVoiceGlobalAt < minGlobalGapMs ||
      now - lastForEvent < perEventCooldownMs
    ) {
      return;
    }

    const phrase =
      event === 'welcome'
        ? 'Energy core activated.'
        : event === 'released'
          ? 'Wow! Look at that energy!'
          : 'Bringing everything back together.';

    // Never interrupt ongoing live voice sessions, active speech, or specialist agents
    if (
      this.getActiveAgentId() !== 'myra' ||
      this.snapshot.connectionStatus !== 'disconnected' ||
      this.snapshot.isThinking ||
      this.isMyraCurrentlySpeaking() ||
      this.snapshot.isSpeakerMuted
    ) {
      return;
    }

    this.lastParticleVoiceGlobalAt = now;
    this.lastParticleVoiceAtByKey.set(event, now);
    this.voiceRecognition.setPaused(true);
    void this.speakReply(phrase, 'English').finally(() => {
      this.syncVoiceRecognitionState();
    });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 3D Animation Stage + Hand Control + Autonomous VS Code Studio
  // ─────────────────────────────────────────────────────────────────────────────

  setStageMode(mode: StageViewMode): void {
    this.updateSnapshot({ stageMode: mode });
    this.pushActionFeedback(
      mode === '3d_studio' ? '3D Design Gallery' : 'Avatar Stage',
      mode === '3d_studio'
        ? 'Interactive 3D Design Gallery & Dual-Hand Studio active'
        : 'Returned to MYRA companion stage'
    );
  }

  setThreeDModel(model: ThreeDModelPreset): void {
    const normalized = normalizeThreeDModelPreset(model);
    this.updateSnapshot({ threeDModel: normalized });
    const meta = getGalleryItemMeta(normalized);
    this.pushActionFeedback('3D Object Selected', `${meta.title} (${meta.categoryLabel})`);
  }

  cycleThreeDModel(): ThreeDModelPreset {
    const order = THREE_D_MODEL_PRESETS;
    const curIdx = order.indexOf(this.snapshot.threeDModel);
    const next = order[(curIdx + 1) % order.length];
    this.setThreeDModel(next);
    return next;
  }

  setThreeDExploded(exploded: boolean): void {
    this.updateSnapshot({ threeDExploded: exploded });
    this.pushActionFeedback(
      '3D View',
      exploded ? 'Exploded parts view active' : 'Assembled 3D view'
    );
  }

  setThreeDAutoRotate(autoRotate: boolean): void {
    this.updateSnapshot({ threeDAutoRotate: autoRotate });
  }

  async enableThreeDWithHandControl(): Promise<void> {
    this.updateSnapshot({ stageMode: '3d_studio' });
    if (!this.snapshot.dualControl.gestureControlEnabled) {
      await this.setGestureControlEnabled(true);
    } else if (
      this.snapshot.cameraStatus !== 'active' &&
      this.snapshot.cameraStatus !== 'starting'
    ) {
      const started = await this.startCamera();
      if (started && this.cameraVideoEl) {
        await this.handGestureEngine.start(this.cameraVideoEl);
      }
    }
    this.audioStreamer.playChime('connect');
    this.pushActionFeedback(
      '3D Studio + Hand Control',
      'Move open palm to rotate, pinch to zoom, 2 fingers to explode'
    );
  }

  openVsCodeStudioModal(initialPrompt?: string): void {
    this.vsCodeOpenCounter += 1;
    this.updateSnapshot({
      vsCodeOpenRequest: {
        id: this.vsCodeOpenCounter,
        ...(initialPrompt ? { initialPrompt } : {}),
      },
    });
  }

  openGoogleMapsModal(): void {
    this.mapsOpenCounter += 1;
    this.handGestureEngine.setMapModeActive(true);
    this.updateSnapshot({
      mapsOpenRequest: { id: this.mapsOpenCounter },
      mapsTelemetry: {
        ...this.snapshot.mapsTelemetry,
        isOpen: true,
      },
    });
  }

  setGoogleMapsOpen(open: boolean): void {
    this.handGestureEngine.setMapModeActive(open);
    this.updateSnapshot({
      mapsTelemetry: {
        ...this.snapshot.mapsTelemetry,
        isOpen: open,
        rotationModeActive: open ? this.snapshot.mapsTelemetry.rotationModeActive : false,
      },
    });
  }

  setGoogleMapsTelemetry(partial: Partial<GoogleMapTelemetrySnapshot>): void {
    this.updateSnapshot({
      mapsTelemetry: {
        ...this.snapshot.mapsTelemetry,
        ...partial,
      },
    });
  }

  dispatchMapCommand(
    type: GoogleMapCommandType,
    opts?: { query?: string; mapType?: GoogleMapViewType; deltaHeading?: number }
  ): void {
    if (!this.snapshot.mapsTelemetry.isOpen) {
      this.mapsOpenCounter += 1;
    }
    this.handGestureEngine.setMapModeActive(true);
    this.mapsCommandCounter += 1;
    const cmd: GoogleMapControlCommand = {
      id: this.mapsCommandCounter,
      type,
      ...(opts?.query ? { query: opts.query } : {}),
      ...(opts?.mapType ? { mapType: opts.mapType } : {}),
      ...(opts?.deltaHeading !== undefined ? { deltaHeading: opts.deltaHeading } : {}),
      timestamp: Date.now(),
    };
    this.updateSnapshot({
      ...(!this.snapshot.mapsTelemetry.isOpen
        ? { mapsOpenRequest: { id: this.mapsOpenCounter } }
        : {}),
      mapsCommand: cmd,
      mapsTelemetry: {
        ...this.snapshot.mapsTelemetry,
        isOpen: true,
      },
    });
  }

  async pushProjectToLaptopVsCode(
    project: VsCodeProjectSnapshot
  ): Promise<{ ok: boolean; savedPath?: string; openedInVsCode?: boolean; error?: string }> {
    const health = await this.laptopBridge.checkHealth();
    if (!health.connected) {
      return {
        ok: false,
        error:
          health.error ||
          'Laptop Companion Agent is not connected on 127.0.0.1:3847. Start it from Laptop Controls to write files & launch VS Code.',
      };
    }

    const desktopList = await this.executeLaptopBridgeDirect('list_files', {
      dirPath: 'desktop',
    });
    const desktopDirRaw =
      desktopList.ok && typeof desktopList.data?.currentPath === 'string'
        ? desktopList.data.currentPath.trim()
        : '';

    const isWin =
      desktopDirRaw.includes('\\') || /^[A-Za-z]:/.test(desktopDirRaw);
    const sep = isWin ? '\\' : '/';
    const baseDesktop = desktopDirRaw
      ? desktopDirRaw.replace(/[/\\]+$/, '')
      : isWin
        ? 'Desktop'
        : 'Desktop';
    const projectDir = [baseDesktop, 'MYRA-Projects', project.slug].join(sep);

    const writtenFiles: string[] = [];
    for (const file of project.files) {
      const rel = file.path.replace(/^[/\\]+/, '').replace(/[/\\]+/g, sep);
      const targetPath = `${projectDir}${sep}${rel}`;
      const writeRes = await this.executeLaptopBridgeDirect('write_file', {
        filePath: targetPath,
        content: file.content,
        append: false,
      });
      if (!writeRes.ok) {
        return {
          ok: false,
          error:
            writeRes.error ||
            `Could not write ${file.path} (ensure Laptop Agent v5.0+ is running).`,
        };
      }
      writtenFiles.push(String(writeRes.data?.filePath || targetPath));
    }

    let openedInVsCode = false;
    const escapedDir = projectDir.replace(/"/g, '\\"');
    const codeCmdRes = await this.executeLaptopBridgeDirect('run_shell', {
      command: `code "${escapedDir}"`,
    });
    if (codeCmdRes.ok && Number(codeCmdRes.data?.exitCode ?? 0) === 0) {
      openedInVsCode = true;
    } else {
      const appRes = await this.executeLaptopBridgeDirect('open_app', {
        appName: 'vscode',
      });
      openedInVsCode = appRes.ok;
      if (!openedInVsCode) {
        await this.executeLaptopBridgeDirect('open_path', {
          targetPath: projectDir,
        });
      }
    }

    const updatedProject: VsCodeProjectSnapshot = {
      ...project,
      localPath: projectDir,
      openedInVsCode,
      error: null,
    };
    this.updateSnapshot({
      vsCodeProject: updatedProject,
      laptopBridgeStatus: 'connected',
    });
    this.audioStreamer.playChime('action');
    this.pushActionFeedback(
      openedInVsCode ? 'Opened in VS Code' : 'Saved to Desktop',
      projectDir
    );
    return {
      ok: true,
      savedPath: projectDir,
      openedInVsCode,
    };
  }

  async generateAndOpenVsCodeProject(opts: {
    prompt: string;
    projectName?: string;
    framework?: string;
    openInVsCode?: boolean;
  }): Promise<{
    ok: boolean;
    projectName?: string;
    slug?: string;
    summary?: string;
    filesCount?: number;
    savedToLaptopPath?: string | null;
    openedInVsCode?: boolean;
    laptopSaveError?: string | null;
    error?: string;
  }> {
    const prompt = opts.prompt.trim();
    if (!prompt) {
      return { ok: false, error: 'Design prompt is required.' };
    }

    this.vsCodeOpenCounter += 1;
    this.updateSnapshot({
      vsCodeGenerating: true,
      vsCodeError: null,
      vsCodeOpenRequest: {
        id: this.vsCodeOpenCounter,
        initialPrompt: prompt,
      },
    });
    this.pushActionFeedback('MYRA VS Code Studio', 'Designing app & generating code...');

    try {
      const res = await fetch('/api/studio/generate-project', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          ...(opts.projectName ? { projectName: opts.projectName } : {}),
          ...(opts.framework ? { framework: opts.framework } : {}),
        }),
      });
      const data = await parseJsonResponse<{
        ok?: boolean;
        projectName?: string;
        slug?: string;
        summary?: string;
        framework?: string;
        previewHtml?: string;
        files?: GeneratedProjectFile[];
        error?: string;
      }>(res, 'Coding Studio');

      if (!data.ok || !Array.isArray(data.files) || data.files.length === 0) {
        const errMsg = data.error || 'Could not generate web project.';
        this.updateSnapshot({
          vsCodeGenerating: false,
          vsCodeError: errMsg,
        });
        return { ok: false, error: errMsg };
      }

      const project: VsCodeProjectSnapshot = {
        id: `proj-${Date.now()}`,
        projectName: data.projectName || 'MYRA Web Project',
        slug: data.slug || 'myra-web-app',
        summary: data.summary || 'Interactive web app designed by MYRA.',
        framework: data.framework || opts.framework || 'HTML/CSS/JS',
        prompt,
        previewHtml: data.previewHtml || data.files[0].content,
        files: data.files,
        createdAt: Date.now(),
        localPath: null,
        openedInVsCode: false,
        error: null,
      };

      this.updateSnapshot({
        vsCodeGenerating: false,
        vsCodeError: null,
        vsCodeProject: project,
      });

      this.audioStreamer.playChime('action');
      this.pushActionFeedback('App Designed', project.projectName);

      if (opts.openInVsCode !== false) {
        const pushRes = await this.pushProjectToLaptopVsCode(project);
        if (!pushRes.ok) {
          const withErr: VsCodeProjectSnapshot = {
            ...project,
            error: pushRes.error ?? 'Laptop Bridge not connected.',
          };
          this.updateSnapshot({ vsCodeProject: withErr });
          return {
            ok: true,
            projectName: project.projectName,
            slug: project.slug,
            summary: project.summary,
            filesCount: project.files.length,
            savedToLaptopPath: null,
            openedInVsCode: false,
            laptopSaveError: withErr.error,
          };
        }
        return {
          ok: true,
          projectName: project.projectName,
          slug: project.slug,
          summary: project.summary,
          filesCount: project.files.length,
          savedToLaptopPath: pushRes.savedPath ?? null,
          openedInVsCode: Boolean(pushRes.openedInVsCode),
          laptopSaveError: null,
        };
      }

      return {
        ok: true,
        projectName: project.projectName,
        slug: project.slug,
        summary: project.summary,
        filesCount: project.files.length,
        savedToLaptopPath: null,
        openedInVsCode: false,
        laptopSaveError: null,
      };
    } catch (err) {
      const errMsg =
        err instanceof Error ? err.message : 'Unable to generate VS Code project.';
      this.updateSnapshot({
        vsCodeGenerating: false,
        vsCodeError: errMsg,
      });
      return { ok: false, error: errMsg };
    }
  }

  setPendingUiConfirmationHandlers(handlers: {
    onConfirm?: () => void;
    onCancel?: () => void;
  }): void {
    this.pendingUiActionHandlers = handlers;
  }

  getNavigationControls(): ReadonlyArray<DualOnScreenControlItem> {
    return DUAL_ON_SCREEN_CONTROLS;
  }

  private isMyraCurrentlySpeaking(): boolean {
    return (
      this.snapshot.state === 'speaking' ||
      this.ttsSpeaking ||
      this.audioStreamer.hasActivePlayback()
    );
  }

  private getDualReplyLanguage(preferred?: DetectedLanguage): DetectedLanguage {
    const pref = this.snapshot.personalitySettings.preferredLanguage;
    if (pref === 'bn') return 'Bengali';
    if (pref === 'hi') return 'Hindi';
    if (pref === 'en') return 'English';
    if (preferred) return preferred;
    return this.snapshot.detectedLanguage;
  }

  private speakDualFeedback(
    englishText: string,
    bengaliText: string,
    detectedLang?: DetectedLanguage
  ): void {
    if (this.getActiveAgentId() !== 'myra') return;
    const lang = this.getDualReplyLanguage(detectedLang);
    const spoken = lang === 'Bengali' ? bengaliText : englishText;
    if (this.snapshot.connectionStatus === 'disconnected') {
      if (!this.snapshot.isSpeakerMuted) {
        this.voiceRecognition.setPaused(true);
        void this.speakReply(spoken, lang).finally(() => {
          this.syncVoiceRecognitionState();
        });
      }
      return;
    }
    this.updateSnapshot({
      liveTranscriptPreview: { role: 'myra', text: spoken },
    });
  }

  private handleHandFrame(frame: HandGestureFrameUpdate): void {
    this.emitHandLandmarks(frame.landmarks);
    const pose: HandPoseData =
      this.snapshot.cameraFacingMode === 'user'
        ? frame.handPose
        : { ...frame.handPose, mirroredX: frame.handPose.palmX };
    this.emitHandPose(pose);

    const mappedHands = frame.hands.map((h) =>
      this.snapshot.cameraFacingMode === 'user'
        ? h
        : { ...h, mirroredX: h.palmX }
    );
    let handDistance: number | null = null;
    if (mappedHands.length >= 2) {
      handDistance = Math.hypot(
        mappedHands[0].mirroredX - mappedHands[1].mirroredX,
        mappedHands[0].palmY - mappedHands[1].palmY
      );
    }
    this.emitDualHands({
      hands: mappedHands,
      handsCount: mappedHands.length,
      handDistance,
      timestamp: frame.handPose.timestamp || performance.now(),
    });

    const prev = this.snapshot.dualControl;
    const isTwoFingersInMap =
      this.snapshot.mapsTelemetry.isOpen &&
      this.snapshot.mapsTelemetry.gestureControlActive &&
      frame.currentGesture === 'two_fingers';
    const rotationChanged =
      this.snapshot.mapsTelemetry.isOpen &&
      this.snapshot.mapsTelemetry.rotationModeActive !== isTwoFingersInMap;

    const holdBucket = Math.round(frame.holdProgress * 10);
    const now = Date.now();
    const meaningfulChange =
      rotationChanged ||
      frame.status !== prev.handDetectionStatus ||
      frame.currentGesture !== prev.currentGesture ||
      frame.handsCount !== prev.handsDetectedCount ||
      frame.lowLightCompensation !== prev.lowLightCompensation ||
      (frame.error ?? null) !== prev.handDetectionError ||
      (holdBucket !== this.lastDualFrameHoldBucket &&
        now - this.lastDualFrameUpdateAt >= 120);

    if (!meaningfulChange) return;

    this.lastDualFrameUpdateAt = now;
    this.lastDualFrameHoldBucket = holdBucket;

    this.updateSnapshot({
      ...(rotationChanged
        ? {
            mapsTelemetry: {
              ...this.snapshot.mapsTelemetry,
              rotationModeActive: isTwoFingersInMap,
            },
          }
        : {}),
      dualControl: {
        ...prev,
        handDetectionStatus: frame.status,
        handDetectionError: frame.error ?? null,
        handsDetectedCount: frame.handsCount,
        currentGesture: frame.currentGesture,
        currentGestureLabel: frame.currentLabel,
        currentGestureConfidence: frame.confidence,
        gestureHoldProgress: frame.holdProgress,
        lowLightCompensation: frame.lowLightCompensation,
      },
    });
  }

  private handleVoiceRecognitionStatus(
    status: VoiceRecognitionStatus,
    error: string | null
  ): void {
    this.updateSnapshot({
      dualControl: {
        ...this.snapshot.dualControl,
        voiceRecognitionStatus: status,
        voiceRecognitionError: error,
      },
    });
  }

  private syncVoiceRecognitionState(): boolean {
    const activeAgent = this.getActiveAgentId();
    const specialistNeedsMic =
      activeAgent !== 'myra' &&
      (this.snapshot.connectionStatus === 'connected' ||
        this.snapshot.micPermission === 'granted');
    if (!this.snapshot.dualControl.voiceControlEnabled && !specialistNeedsMic) {
      this.voiceRecognition.stop();
      return false;
    }
    this.voiceRecognition.setPreferredLanguage(
      this.snapshot.personalitySettings.preferredLanguage
    );
    const anyAgentSpeaking =
      activeAgent === 'myra'
        ? this.isMyraCurrentlySpeaking()
        : Boolean(this.voiceManager?.getSnapshot().speakingAgent) ||
          this.audioStreamer.hasActivePlayback();
    // When a specialist owns control, keep browser speech recognition active even if MYRA's
    // live WebSocket is open in standby, so the user's mic goes directly to the active agent!
    const shouldPause =
      (activeAgent === 'myra' && this.snapshot.connectionStatus !== 'disconnected') ||
      anyAgentSpeaking ||
      this.snapshot.isMuted;
    this.voiceRecognition.setPaused(shouldPause);
    this.voiceRecognition.start();
    return this.voiceRecognition.isSupported() && !this.snapshot.isMuted;
  }

  async setGestureControlEnabled(enabled: boolean): Promise<void> {
    if (!enabled) {
      this.handGestureEngine.stop();
      this.emitHandLandmarks(null);
      this.emitHandPose(createEmptyHandPose());
      this.emitDualHands({
        hands: [],
        handsCount: 0,
        handDistance: null,
        timestamp: performance.now(),
      });
      this.updateSnapshot({
        dualControl: {
          ...this.snapshot.dualControl,
          gestureControlEnabled: false,
          handDetectionStatus: 'off',
          handDetectionError: null,
          handsDetectedCount: 0,
          currentGesture: 'none',
          currentGestureLabel: GESTURE_LABELS.none,
          currentGestureConfidence: 0,
          gestureHoldProgress: 0,
          lowLightCompensation: false,
        },
      });
      this.pushActionFeedback('Gesture Control', 'Hand gestures turned off');
      return;
    }

    this.updateSnapshot({
      dualControl: {
        ...this.snapshot.dualControl,
        gestureControlEnabled: true,
        handDetectionError: null,
      },
    });

    if (
      this.snapshot.cameraStatus !== 'active' ||
      !this.cameraVideoEl
    ) {
      const started = await this.startCamera();
      if (!started) {
        return;
      }
    }

    if (this.cameraVideoEl) {
      await this.handGestureEngine.start(this.cameraVideoEl);
    }
    this.pushActionFeedback(
      'Gesture Control On',
      'Hand tracking active locally in your browser'
    );
  }

  setVoiceControlEnabled(enabled: boolean): void {
    if (!enabled) {
      this.voiceRecognition.stop();
      this.updateSnapshot({
        dualControl: {
          ...this.snapshot.dualControl,
          voiceControlEnabled: false,
          voiceRecognitionStatus: this.voiceRecognition.isSupported()
            ? 'off'
            : 'unsupported',
          voiceRecognitionError: null,
        },
      });
      this.pushActionFeedback('Voice Commands', 'Voice command listener stopped');
      return;
    }

    this.updateSnapshot({
      dualControl: {
        ...this.snapshot.dualControl,
        voiceControlEnabled: true,
        voiceRecognitionError: null,
      },
    });
    this.syncVoiceRecognitionState();
    this.pushActionFeedback(
      'Voice Commands On',
      'Fast listening for Hindi, Hinglish, Bengali & English commands'
    );
  }

  private async handleGestureTrigger(
    event: HandGestureTriggeredEvent
  ): Promise<void> {
    if (!this.snapshot.dualControl.gestureControlEnabled) return;

    const recordGesture = (actionSummary: string, extra?: Partial<DualControlSnapshot>) => {
      this.updateSnapshot({
        dualControl: {
          ...this.snapshot.dualControl,
          ...extra,
          lastExecutedGesture: {
            gesture: event.gesture,
            label: event.label,
            action: actionSummary,
            timestamp: Date.now(),
          },
        },
      });
    };

    if (this.snapshot.mapsTelemetry.isOpen) {
      if (event.gesture === 'open_palm') {
        const nextActive = !this.snapshot.mapsTelemetry.gestureControlActive;
        this.setGoogleMapsTelemetry({
          gestureControlActive: nextActive,
          rotationModeActive: false,
        });
        recordGesture(
          nextActive
            ? 'Map Gesture Control Activated'
            : 'Map Gesture Control Paused'
        );
        this.audioStreamer.playChime(nextActive ? 'connect' : 'disconnect');
        this.pushActionFeedback(
          'Map Gesture · Open Palm',
          nextActive ? 'Map Hand Control Active' : 'Map Hand Control Paused'
        );
        this.speakDualFeedback(
          nextActive
            ? 'Map hand gesture control is now active.'
            : 'Map hand gesture control paused.',
          nextActive
            ? 'ম্যাপ হ্যান্ড জেসচার কন্ট্রোল চালু হয়েছে।'
            : 'ম্যাপ হ্যান্ড জেসচার কন্ট্রোল পজ করা হয়েছে।'
        );
        return;
      }

      if (!this.snapshot.mapsTelemetry.gestureControlActive) {
        return;
      }

      switch (event.gesture) {
        case 'two_fingers':
          this.setGoogleMapsTelemetry({ rotationModeActive: true });
          recordGesture('Map Rotation Mode Active (Move Hand Horizontally)');
          this.audioStreamer.playChime('action');
          this.pushActionFeedback(
            'Map Gesture · Two Fingers',
            'Rotation mode active — move hand left/right'
          );
          return;

        case 'three_fingers': {
          const nextType: GoogleMapViewType =
            this.snapshot.mapsTelemetry.mapType === 'satellite'
              ? 'roadmap'
              : 'satellite';
          this.dispatchMapCommand('set_view', { mapType: nextType });
          recordGesture(
            nextType === 'satellite'
              ? 'Switched Map to Satellite View'
              : 'Switched Map to Roadmap View'
          );
          this.audioStreamer.playChime('action');
          this.pushActionFeedback(
            'Map Gesture · Three Fingers',
            nextType === 'satellite' ? 'Satellite View' : 'Roadmap View'
          );
          return;
        }

        case 'five_fingers':
          this.dispatchMapCommand('zoom_in');
          recordGesture('Map Zoom In');
          this.audioStreamer.playChime('action');
          this.pushActionFeedback('Map Gesture · Five Fingers', 'Zooming In');
          return;

        case 'closed_fist':
          this.dispatchMapCommand('zoom_out');
          recordGesture('Map Zoom Out');
          this.audioStreamer.playChime('action');
          this.pushActionFeedback('Map Gesture · Closed Fist', 'Zooming Out');
          return;

        default:
          break;
      }
    }

    const particlesOwningStage =
      this.snapshot.stageMode === '3d_studio' &&
      !this.snapshot.mapsTelemetry.isOpen;

    switch (event.gesture) {
      case 'open_palm': {
        if (particlesOwningStage) {
          break;
        }
        this.lastActivityAt = Date.now();
        if (this.snapshot.isMuted) {
          this.setMuted(false);
        }
        this.updateSnapshot({ silenceRequested: false });
        recordGesture('Activated MYRA');
        this.audioStreamer.playChime('connect');
        this.pushActionFeedback('Gesture · Open Palm', 'MYRA Activated');
        this.speakDualFeedback(
          'I am active and ready.',
          'মাইরা এখন সক্রিয়, বলো কীভাবে সাহায্য করব।'
        );
        break;
      }

      case 'open_palm_hold': {
        this.stopSpeaking();
        if (this.snapshot.connectionStatus === 'connected') {
          this.liveSession.sendCancelPlayback();
        }
        recordGesture('Stopped MYRA Speech');
        this.pushActionFeedback(
          'Gesture · Open Palm Hold',
          'Voice response stopped'
        );
        break;
      }

      case 'thumbs_up': {
        recordGesture('Confirmed Action');
        if (this.snapshot.dualControl.pendingConfirmation) {
          await this.confirmPendingDualAction();
        } else if (this.pendingUiActionHandlers.onConfirm) {
          this.pendingUiActionHandlers.onConfirm();
        } else {
          this.audioStreamer.playChime('action');
          this.pushActionFeedback('Gesture · Thumbs Up', 'Confirmed');
        }
        break;
      }

      case 'thumbs_down': {
        recordGesture('Cancelled Action');
        if (this.snapshot.dualControl.pendingConfirmation) {
          this.cancelPendingDualAction();
        } else if (this.pendingUiActionHandlers.onCancel) {
          this.pendingUiActionHandlers.onCancel();
        } else {
          this.audioStreamer.playChime('disconnect');
          this.pushActionFeedback('Gesture · Thumbs Down', 'Cancelled');
        }
        break;
      }

      case 'index_up': {
        if (this.snapshot.stageMode === '3d_studio') {
          const nextModel = this.cycleThreeDModel();
          const meta = getGalleryItemMeta(nextModel);
          recordGesture(`3D Design: ${meta.title}`);
          this.audioStreamer.playChime('action');
          break;
        }
        const nextIdx =
          (this.snapshot.dualControl.navigationIndex + 1) %
          DUAL_ON_SCREEN_CONTROLS.length;
        const item = DUAL_ON_SCREEN_CONTROLS[nextIdx];
        recordGesture(`Highlighted: ${item.label}`, {
          navigationIndex: nextIdx,
          navigationLabel: item.label,
        });
        this.audioStreamer.playChime('action');
        this.pushActionFeedback('Gesture · Index Up', `Selected: ${item.label}`);
        break;
      }

      case 'two_fingers': {
        if (this.snapshot.stageMode === '3d_studio') {
          const nextExploded = !this.snapshot.threeDExploded;
          this.setThreeDExploded(nextExploded);
          recordGesture(nextExploded ? '3D Exploded View' : '3D Assembled View');
          this.audioStreamer.playChime('action');
          break;
        }
        if (particlesOwningStage) {
          break;
        }
        const nextPaused = !this.mediaPaused;
        this.mediaPaused = nextPaused;
        await this.applyMediaPlaybackState(nextPaused);
        recordGesture(nextPaused ? 'Paused Media' : 'Resumed Media', {
          mediaPaused: nextPaused,
        });
        this.pushActionFeedback(
          'Gesture · Two Fingers',
          nextPaused ? 'Media Paused' : 'Media Resumed'
        );
        this.speakDualFeedback(
          nextPaused ? 'Media paused.' : 'Media resumed.',
          nextPaused ? 'মিডিয়া পজ করা হয়েছে।' : 'মিডিয়া আবার চালু হয়েছে।'
        );
        break;
      }

      case 'pinch': {
        const idx = this.snapshot.dualControl.navigationIndex;
        const item = DUAL_ON_SCREEN_CONTROLS[idx] ?? DUAL_ON_SCREEN_CONTROLS[0];
        recordGesture(`Triggered: ${item.label}`);
        await this.triggerOnScreenControl(idx, 'gesture');
        break;
      }
    }
  }

  async triggerOnScreenControl(
    index: number,
    source: 'gesture' | 'ui' = 'ui'
  ): Promise<void> {
    const safeIdx =
      ((index % DUAL_ON_SCREEN_CONTROLS.length) +
        DUAL_ON_SCREEN_CONTROLS.length) %
      DUAL_ON_SCREEN_CONTROLS.length;
    const item = DUAL_ON_SCREEN_CONTROLS[safeIdx];
    this.updateSnapshot({
      dualControl: {
        ...this.snapshot.dualControl,
        navigationIndex: safeIdx,
        navigationLabel: item.label,
      },
    });

    const lang = this.getDualReplyLanguage();
    switch (item.key) {
      case 'wake_or_talk':
        if (this.snapshot.connectionStatus === 'disconnected') {
          this.pushActionFeedback('Control Selected', 'MYRA Activated');
          this.audioStreamer.playChime('connect');
          this.speakDualFeedback(
            'I am ready and listening.',
            'আমি প্রস্তুত আছি, বলো।',
            lang
          );
        } else {
          this.setMuted(false);
          this.pushActionFeedback('Control Selected', 'Mic Unmuted');
        }
        break;

      case 'open_youtube':
        await this.executeIntentAction('open_youtube', lang, source);
        break;

      case 'volume_down':
        await this.executeIntentAction('volume_down', lang, source);
        break;

      case 'volume_up':
        await this.executeIntentAction('volume_up', lang, source);
        break;

      case 'play_pause':
        await this.executeIntentAction(
          this.mediaPaused ? 'media_resume' : 'media_pause',
          lang,
          source
        );
        break;

      case 'toggle_mute':
        this.toggleMute();
        this.pushActionFeedback(
          'Control Selected',
          this.snapshot.isMuted ? 'Mic Muted' : 'Mic Active'
        );
        break;

      case 'tell_time':
        await this.executeIntentAction('tell_time', lang, source);
        break;

      case 'close_current_tab':
        this.requestSensitiveActionConfirmation(
          'close_current_tab',
          'Close active browser tab in MYRA Chrome',
          lang,
          source
        );
        break;
    }
  }

  /**
   * Fast-path interim transcript handler: switches active agent IMMEDIATELY
   * when an explicit call/activate command ("friday ko bulao", "call jarvis", "फ्राइडे को बुलाओ")
   * is recognized mid-speech — without waiting for the browser's silence timeout.
   * Returns true if the utterance slot was consumed so trailing updates/final text are ignored.
   */
  private handleInterimVoiceTranscript(transcript: string): boolean {
    const clean = transcript.trim();
    if (!clean || clean.length < 5) return false;

    const activeAgent = this.getActiveAgentId();
    const agentIntent = parseNaturalAgentIntent(clean, activeAgent, { interim: true });
    if (
      (agentIntent.kind === 'call_agent' || agentIntent.kind === 'return_to_myra') &&
      agentIntent.targetAgent &&
      agentIntent.targetAgent !== activeAgent
    ) {
      const now = Date.now();
      const key = `agent:${activeAgent}:${agentIntent.kind}:${agentIntent.targetAgent}`;
      if (key === this.lastVoiceCommandIntent && now - this.lastVoiceCommandAt < 1800) {
        return true;
      }
      this.lastVoiceCommandIntent = key;
      this.lastVoiceCommandAt = now;

      console.info('[AgentHandoverDebug]', {
        stage: 'voice_interim_matched',
        callerAgent: activeAgent.toUpperCase(),
        recognizedCommand: clean,
        targetAgent: agentIntent.targetAgent.toUpperCase(),
        callAgentStarted: true,
        targetAgentInitialized: false,
        voiceLoaded: false,
        microphoneConnected: !this.snapshot.isMuted,
        handoverCompleted: false,
        handoverError: null,
      });

      // Immediately kill any ongoing speech so handover feels instantaneous
      this.stopTtsPlayback();
      this.voiceManager.stopAllSpeech();
      if (this.snapshot.connectionStatus === 'connected') {
        this.liveSession.sendCancelPlayback();
      }

      void this.multiAgentOrchestrator
        .sendMessageToAgent(clean, activeAgent)
        .catch((err) => {
          // Clear dedup key so an immediate retry is allowed
          if (this.lastVoiceCommandIntent === key) {
            this.lastVoiceCommandIntent = '';
          }
          console.error('[AgentHandoverDebug]', {
            stage: 'voice_interim_error',
            callerAgent: activeAgent.toUpperCase(),
            recognizedCommand: clean,
            targetAgent: agentIntent.targetAgent?.toUpperCase() ?? null,
            callAgentStarted: true,
            handoverCompleted: false,
            handoverError: err instanceof Error ? err.message : String(err),
          });
        })
        .finally(() => {
          this.syncVoiceRecognitionState();
        });
      return true;
    }

    return false;
  }

  private async handleDualVoiceTranscript(
    transcript: string,
    source: 'standalone' | 'live'
  ): Promise<void> {
    const clean = transcript.trim();
    if (!clean) return;

    // Allow hands-free voice commands to summon/switch agents or return to MYRA,
    // AND route ALL spoken conversation directly to the active specialist agent when activeAgent !== 'myra'!
    const activeAgent = this.getActiveAgentId();
    const agentIntent = parseNaturalAgentIntent(clean, activeAgent);
    if (agentIntent.kind !== 'none' || activeAgent !== 'myra') {
      const now = Date.now();
      const key =
        agentIntent.kind !== 'none'
          ? `agent:${activeAgent}:${agentIntent.kind}:${agentIntent.targetAgent ?? ''}`
          : `chat:${activeAgent}:${clean.toLowerCase().slice(0, 48)}`;
      if (
        key === this.lastVoiceCommandIntent &&
        now - this.lastVoiceCommandAt < 1800
      ) {
        return;
      }
      this.lastVoiceCommandIntent = key;
      this.lastVoiceCommandAt = now;
      await this.multiAgentOrchestrator.sendMessageToAgent(
        clean,
        activeAgent
      );
      if (source === 'standalone') {
        this.syncVoiceRecognitionState();
      }
      return;
    }

    const hasPending = Boolean(this.snapshot.dualControl.pendingConfirmation);
    const parsed = parseVoiceCommand(transcript, hasPending);
    if (!parsed) return;

    const now = Date.now();
    if (
      parsed.intent === this.lastVoiceCommandIntent &&
      now - this.lastVoiceCommandAt < 1350
    ) {
      return;
    }
    this.lastVoiceCommandIntent = parsed.intent;
    this.lastVoiceCommandAt = now;

    this.updateSnapshot({
      detectedLanguage: parsed.language,
      dualControl: {
        ...this.snapshot.dualControl,
        lastVoiceCommand: {
          transcript,
          intent: parsed.label,
          language: parsed.language,
          executed: !parsed.requiresConfirmation,
          awaitingConfirmation: parsed.requiresConfirmation,
          timestamp: now,
        },
      },
    });

    await this.executeIntentAction(
      parsed.intent,
      parsed.language,
      'voice',
      parsed.query
    );
    if (source === 'standalone') {
      this.syncVoiceRecognitionState();
    }
  }

  private async executeIntentAction(
    intent: VoiceCommandIntent,
    language: DetectedLanguage,
    source: 'voice' | 'gesture' | 'ui',
    query?: string
  ): Promise<void> {
    switch (intent) {
      case 'emergency_stop':
        await this.triggerEmergencyStop();
        break;

      case 'confirm_action':
        await this.confirmPendingDualAction();
        break;

      case 'cancel_action':
        this.cancelPendingDualAction();
        break;

      case 'stop_speaking':
        this.stopSpeaking();
        this.liveSession.sendCancelPlayback();
        this.pushActionFeedback('Voice · Stop Speaking', 'Stopped MYRA speech');
        break;

      case 'wake_up':
        this.lastActivityAt = Date.now();
        if (this.snapshot.isMuted) {
          this.setMuted(false);
        }
        this.updateSnapshot({ silenceRequested: false });
        this.audioStreamer.playChime('connect');
        this.pushActionFeedback('Voice · Wake Up', 'MYRA Awake & Listening');
        this.speakDualFeedback(
          'Hey! I am awake and ready to help.',
          'হ্যাঁ আমি জেগে আছি, বলো কী করতে হবে?',
          language
        );
        break;

      case 'open_youtube':
        this.browserOpenCounter += 1;
        this.updateSnapshot({
          browserOpenRequest: {
            id: this.browserOpenCounter,
            url: 'https://www.youtube.com',
          },
        });
        try {
          await fetch('/api/browser/navigate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: 'https://www.youtube.com' }),
          });
        } catch {
          // Modal opens directly even if Playwright Chrome isn't running
        }
        this.audioStreamer.playChime('action');
        this.pushActionFeedback('Open YouTube', 'Launched YouTube in MYRA Browser');
        this.speakDualFeedback(
          'Opening YouTube now.',
          'এখন ইউটিউব খুলছি।',
          language
        );
        break;

      case 'volume_up': {
        if (this.snapshot.isSpeakerMuted) {
          this.setSpeakerMuted(false);
        }
        const nextVol = Math.min(
          100,
          this.snapshot.personalitySettings.outputVolume + 15
        );
        this.setPersonalitySettings({ outputVolume: nextVol });
        if (this.snapshot.laptopBridgeStatus === 'connected') {
          void this.laptopBridge.execute('media_control', {
            action: 'volume_up',
          });
        }
        this.audioStreamer.playChime('action');
        this.pushActionFeedback('Volume Increased', `Volume at ${nextVol}%`);
        this.speakDualFeedback(
          `Volume increased to ${nextVol} percent.`,
          `ভলিউম বাড়িয়ে ${nextVol} শতাংশ করা হয়েছে।`,
          language
        );
        break;
      }

      case 'volume_down': {
        const nextVol = Math.max(
          5,
          this.snapshot.personalitySettings.outputVolume - 15
        );
        this.setPersonalitySettings({ outputVolume: nextVol });
        if (this.snapshot.laptopBridgeStatus === 'connected') {
          void this.laptopBridge.execute('media_control', {
            action: 'volume_down',
          });
        }
        this.audioStreamer.playChime('action');
        this.pushActionFeedback('Volume Decreased', `Volume at ${nextVol}%`);
        this.speakDualFeedback(
          `Volume lowered to ${nextVol} percent.`,
          `ভলিউম কমিয়ে ${nextVol} শতাংশ করা হয়েছে।`,
          language
        );
        break;
      }

      case 'media_pause':
        this.mediaPaused = true;
        await this.applyMediaPlaybackState(true);
        this.updateSnapshot({
          dualControl: { ...this.snapshot.dualControl, mediaPaused: true },
        });
        this.pushActionFeedback('Media Paused', 'Supported media paused');
        this.speakDualFeedback(
          'Paused playback.',
          'প্লেব্যাক পজ করা হয়েছে।',
          language
        );
        break;

      case 'media_resume':
        this.mediaPaused = false;
        await this.applyMediaPlaybackState(false);
        this.updateSnapshot({
          dualControl: { ...this.snapshot.dualControl, mediaPaused: false },
        });
        this.pushActionFeedback('Media Resumed', 'Supported media resumed');
        this.speakDualFeedback(
          'Resumed playback.',
          'প্লেব্যাক আবার চালু করা হয়েছে।',
          language
        );
        break;

      case 'tell_time': {
        const nowTime = new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        });
        this.audioStreamer.playChime('action');
        this.pushActionFeedback('Current Time', nowTime);
        this.speakDualFeedback(
          `The current time is ${nowTime}.`,
          `এখন সময় ${nowTime}।`,
          language
        );
        break;
      }

      case 'close_current_tab':
        this.requestSensitiveActionConfirmation(
          'close_current_tab',
          'Close active tab in MYRA Chrome (sensitive action)',
          language,
          source
        );
        break;

      case 'open_3d_studio':
        await this.enableThreeDWithHandControl();
        this.speakDualFeedback(
          'Opening 3D Animation Studio with hand control ready.',
          'হ্যান্ড কন্ট্রোলসহ থ্রি-ডি অ্যানিমেশন স্টুডিও চালু করছি।',
          language
        );
        break;

      case 'open_avatar_stage':
        this.setStageMode('avatar');
        this.speakDualFeedback(
          'Switching back to MYRA Avatar stage.',
          'আবার মাইরা অ্যাভাটার স্টেজে ফিরে যাচ্ছি।',
          language
        );
        break;

      case 'open_vscode_studio':
        this.openVsCodeStudioModal();
        this.audioStreamer.playChime('action');
        this.pushActionFeedback('VS Code Studio', 'Autonomous App & Web Designer opened');
        this.speakDualFeedback(
          'Opening MYRA VS Code Studio. Tell me what app or website you want me to design.',
          'মাইরা ভি-এস কোড স্টুডিও খুলছি। কী ধরনের অ্যাপ বা ওয়েবসাইট বানাতে চাও বলো।',
          language
        );
        break;

      case 'open_google_maps':
        this.openGoogleMapsModal();
        this.audioStreamer.playChime('action');
        this.pushActionFeedback('Google Maps', 'Interactive Maps Dashboard opened');
        this.speakDualFeedback(
          'Opening Google Maps with hand gesture and voice control.',
          'হ্যান্ড জেসচার এবং ভয়েস কন্ট্রোলসহ গুগল ম্যাপ খুলছি।',
          language
        );
        break;

      case 'map_current_location':
        this.dispatchMapCommand('current_location');
        this.audioStreamer.playChime('action');
        this.pushActionFeedback('Google Maps', 'Locating current GPS position');
        this.speakDualFeedback(
          'Showing your current location on Google Maps.',
          'গুগল ম্যাপে আপনার বর্তমান লোকেশন দেখাচ্ছি।',
          language
        );
        break;

      case 'map_zoom_in':
        this.dispatchMapCommand('zoom_in');
        this.audioStreamer.playChime('action');
        this.pushActionFeedback('Google Maps', 'Zoomed in');
        this.speakDualFeedback(
          'Zooming in on the map.',
          'ম্যাপ জুম ইন করছি।',
          language
        );
        break;

      case 'map_zoom_out':
        this.dispatchMapCommand('zoom_out');
        this.audioStreamer.playChime('action');
        this.pushActionFeedback('Google Maps', 'Zoomed out');
        this.speakDualFeedback(
          'Zooming out on the map.',
          'ম্যাপ জুম আউট করছি।',
          language
        );
        break;

      case 'map_rotate':
        this.dispatchMapCommand('rotate', { deltaHeading: 45 });
        this.audioStreamer.playChime('action');
        this.pushActionFeedback('Google Maps', 'Rotated map heading +45°');
        this.speakDualFeedback(
          'Rotating the map smoothly.',
          'ম্যাপ ঘোরানো হচ্ছে।',
          language
        );
        break;

      case 'map_satellite_view':
        this.dispatchMapCommand('set_view', { mapType: 'satellite' });
        this.audioStreamer.playChime('action');
        this.pushActionFeedback('Google Maps', 'Switched to Satellite View');
        this.speakDualFeedback(
          'Switching to satellite view.',
          'স্যাটেলাইট ভিউ চালু করছি।',
          language
        );
        break;

      case 'map_normal_view':
        this.dispatchMapCommand('set_view', { mapType: 'roadmap' });
        this.audioStreamer.playChime('action');
        this.pushActionFeedback('Google Maps', 'Switched to Normal Roadmap');
        this.speakDualFeedback(
          'Switching back to normal roadmap view.',
          'সাধারণ রোডম্যাপ ভিউ দেখাচ্ছি।',
          language
        );
        break;

      case 'map_find_place': {
        const placeQuery = query?.trim() || 'Kolkata';
        this.dispatchMapCommand('find_place', { query: placeQuery });
        this.audioStreamer.playChime('action');
        this.pushActionFeedback('Google Maps Search', `Searching: ${placeQuery}`);
        this.speakDualFeedback(
          `Searching for ${placeQuery} on Google Maps.`,
          `গুগল ম্যাপে ${placeQuery} খুঁজছি।`,
          language
        );
        break;
      }

      case 'map_find_nearby':
        this.dispatchMapCommand('find_nearby', {
          query: query?.trim() || 'restaurant',
        });
        this.audioStreamer.playChime('action');
        this.pushActionFeedback('Google Maps Nearby', 'Finding nearby places');
        this.speakDualFeedback(
          'Searching for popular nearby places.',
          'কাছাকাছি জনপ্রিয় জায়গাগুলো খুঁজছি।',
          language
        );
        break;

      case 'map_reset':
        this.dispatchMapCommand('reset');
        this.audioStreamer.playChime('action');
        this.pushActionFeedback('Google Maps', 'Map reset to default heading & zoom');
        this.speakDualFeedback(
          'Resetting the map view.',
          'ম্যাপ রিসেট করা হয়েছে।',
          language
        );
        break;
    }
  }

  private async applyMediaPlaybackState(pause: boolean): Promise<void> {
    this.youtubeCommandCounter += 1;
    this.updateSnapshot({
      youtubeCommand: {
        id: this.youtubeCommandCounter,
        func: pause ? 'pauseVideo' : 'playVideo',
      },
    });
    if (this.snapshot.laptopBridgeStatus === 'connected') {
      await this.laptopBridge.execute('media_control', {
        action: 'play_pause',
      });
    }
  }

  private requestSensitiveActionConfirmation(
    actionKey: string,
    description: string,
    language: DetectedLanguage,
    source: 'voice' | 'gesture' | 'ui'
  ): void {
    const pending: DualControlPendingConfirmation = {
      id: `confirm-${Date.now()}`,
      source,
      actionKey,
      description,
      language,
      timestamp: Date.now(),
    };
    this.updateSnapshot({
      dualControl: {
        ...this.snapshot.dualControl,
        pendingConfirmation: pending,
      },
    });
    this.audioStreamer.playChime('action');
    this.pushActionFeedback(
      'Confirmation Required',
      'Show Thumbs Up or say "Confirm" to close tab'
    );
    this.speakDualFeedback(
      'Closing the current tab requires your confirmation. Say confirm or show thumbs up to proceed, or thumbs down to cancel.',
      'কারেন্ট ট্যাব বন্ধ করার আগে আপনার অনুমতি দরকার। নিশ্চিত করতে কনফার্ম বলুন বা থাম্বস আপ দেখান, বাতিল করতে থাম্বস ডাউন দেখান।',
      language
    );
  }

  async confirmPendingDualAction(): Promise<void> {
    const pending = this.snapshot.dualControl.pendingConfirmation;
    if (!pending) return;

    this.updateSnapshot({
      dualControl: {
        ...this.snapshot.dualControl,
        pendingConfirmation: null,
        lastVoiceCommand: this.snapshot.dualControl.lastVoiceCommand
          ? {
              ...this.snapshot.dualControl.lastVoiceCommand,
              executed: true,
              awaitingConfirmation: false,
            }
          : null,
      },
    });

    if (pending.actionKey === 'close_current_tab') {
      try {
        const statusRes = await fetch('/api/browser/status');
        if (statusRes.ok) {
          const statusData = await safeParseJsonBody<{
            running?: boolean;
            activeTabId?: string | null;
          }>(statusRes);
          if (statusData?.running && statusData.activeTabId) {
            const closeRes = await fetch('/api/browser/tab', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                op: 'close',
                tabId: statusData.activeTabId,
              }),
            });
            if (closeRes.ok) {
              this.audioStreamer.playChime('action');
              this.pushActionFeedback(
                'Tab Closed',
                'Closed active MYRA Chrome tab'
              );
              this.speakDualFeedback(
                'Closed the active tab.',
                'কারেন্ট ট্যাব বন্ধ করা হয়েছে।',
                pending.language
              );
              return;
            }
          }
        }
      } catch {
        // Fall through to laptop bridge check
      }

      if (this.snapshot.laptopBridgeStatus === 'connected') {
        const bridgeRes = await this.executeLaptopBridgeDirect('press_hotkey', {
          keys: ['ctrl', 'w'],
        });
        if (bridgeRes.ok) {
          this.audioStreamer.playChime('action');
          this.pushActionFeedback(
            'Tab Closed',
            'Sent Ctrl+W via connected Laptop Bridge'
          );
          this.speakDualFeedback(
            'Closed the active browser tab.',
            'ট্যাবটি বন্ধ করা হয়েছে।',
            pending.language
          );
          return;
        }
      }

      this.pushActionFeedback(
        'No Active MYRA Tab',
        'Open MYRA Chrome or connect Laptop Bridge for OS tabs'
      );
      this.speakDualFeedback(
        'No MYRA browser tab is currently open to close. Browser security prevents closing external tabs unless the optional Laptop Bridge is connected.',
        'মাইরা ব্রাউজারে কোনো খোলা ট্যাব নেই। বাইরের ট্যাব বন্ধ করতে ল্যাপটপ ব্রিজ সংযুক্ত থাকতে হবে।',
        pending.language
      );
    }
  }

  cancelPendingDualAction(): void {
    const pending = this.snapshot.dualControl.pendingConfirmation;
    if (!pending) return;

    this.updateSnapshot({
      dualControl: {
        ...this.snapshot.dualControl,
        pendingConfirmation: null,
        lastVoiceCommand: this.snapshot.dualControl.lastVoiceCommand
          ? {
              ...this.snapshot.dualControl.lastVoiceCommand,
              executed: false,
              awaitingConfirmation: false,
            }
          : null,
      },
    });
    this.audioStreamer.playChime('disconnect');
    this.pushActionFeedback('Action Cancelled', pending.description);
    this.speakDualFeedback(
      'Cancelled. No action was taken.',
      'বাতিল করা হয়েছে।',
      pending.language
    );
  }

  async triggerEmergencyStop(): Promise<void> {
    this.stopSpeaking();
    this.handGestureEngine.stop();
    this.voiceRecognition.stop();
    this.stopCamera();
    if (this.snapshot.connectionStatus !== 'disconnected') {
      await this.disconnect();
    }
    this.updateSnapshot({
      dualControl: {
        ...this.snapshot.dualControl,
        gestureControlEnabled: false,
        voiceControlEnabled: false,
        handDetectionStatus: 'off',
        handDetectionError: null,
        handsDetectedCount: 0,
        currentGesture: 'none',
        currentGestureLabel: GESTURE_LABELS.none,
        currentGestureConfidence: 0,
        gestureHoldProgress: 0,
        pendingConfirmation: null,
        voiceRecognitionStatus: this.voiceRecognition.isSupported()
          ? 'off'
          : 'unsupported',
        voiceRecognitionError: null,
        emergencyStoppedAt: Date.now(),
      },
    });
    this.audioStreamer.playChime('disconnect');
    this.pushActionFeedback(
      'Emergency Stop',
      'Speech, camera, gestures, and voice commands stopped'
    );
  }

  async destroy(): Promise<void> {
    this.handGestureEngine.stop();
    this.handGestureEngine.dispose();
    this.voiceRecognition.stop();
    this.handLandmarksListeners.clear();
    this.handPoseListeners.clear();
    void this.releaseWakeLock();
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
    if (this.voiceLockUnsubscribe) {
      this.voiceLockUnsubscribe();
      this.voiceLockUnsubscribe = null;
    }
    if (this.memoryUnsubscribe) {
      this.memoryUnsubscribe();
      this.memoryUnsubscribe = null;
    }
    this.listeners.clear();
  }
}