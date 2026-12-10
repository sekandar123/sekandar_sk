export type AssistantState =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'speaking'
  | 'disconnecting';

export type ConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'disconnecting'
  | 'error';

export type MicPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported';

export type AmbientMood = 'cyan' | 'violet' | 'rose' | 'emerald' | 'amber';

export type ConversationMode = 'passive' | 'natural' | 'proactive';

export type PreferredLanguage = 'auto' | 'en' | 'hi' | 'bn';

export type DetectedLanguage = 'English' | 'Hindi' | 'Bengali';

export const ELEVENLABS_MYRA_VOICE_ID = 'sTuFDs5r9KT8f6JSiJbq' as const;
export const ELEVENLABS_LEGACY_VOICE_ID = '2lLgWMtK52t50e2eLKAk' as const;
export const ELEVENLABS_VOICE_IDS = [
  ELEVENLABS_MYRA_VOICE_ID,
  ELEVENLABS_LEGACY_VOICE_ID,
] as const;

export const GEMINI_VOICE_NAMES = [
  'Zephyr',
  'Kore',
  'Puck',
  'Charon',
  'Fenrir',
] as const;

export function isElevenLabsVoiceName(voiceName: string): boolean {
  const trimmed = voiceName.trim();
  if ((ELEVENLABS_VOICE_IDS as readonly string[]).includes(trimmed)) {
    return true;
  }
  if ((GEMINI_VOICE_NAMES as readonly string[]).includes(trimmed)) {
    return false;
  }
  return /^[A-Za-z0-9]{15,36}$/.test(trimmed);
}

export function isValidVoiceName(voiceName: unknown): voiceName is VoiceName {
  if (typeof voiceName !== 'string') return false;
  const trimmed = voiceName.trim();
  return (
    (GEMINI_VOICE_NAMES as readonly string[]).includes(trimmed) ||
    isElevenLabsVoiceName(trimmed)
  );
}

export type VoiceName =
  | (typeof GEMINI_VOICE_NAMES)[number]
  | typeof ELEVENLABS_MYRA_VOICE_ID
  | typeof ELEVENLABS_LEGACY_VOICE_ID
  | (string & {});

export type VoiceToneProfile =
  | 'balanced-ai'
  | 'calm-studio'
  | 'warm-companion'
  | 'crisp-synthetic';

export type GraphicsQuality = 'auto' | 'balanced' | 'high';

export type CameraPreset =
  | 'fullbody'
  | 'portrait'
  | 'closeup'
  | 'threequarter'
  | 'leftside'
  | 'rightside'
  | 'back';

export type EmotionState =
  | 'neutral'
  | 'happy'
  | 'excited'
  | 'playful'
  | 'amused'
  | 'curious'
  | 'surprised'
  | 'sad'
  | 'empathetic'
  | 'caring'
  | 'calm'
  | 'confident'
  | 'frustrated'
  | 'disappointed'
  | 'affectionate'
  | 'sarcastic'
  | 'thoughtful'
  | 'sleepy'
  | 'concerned';

export interface EmotionalMemoryEntry {
  emotion: EmotionState;
  note: string;
  userTone: string;
  timestamp: number;
}

export interface EmotionalMemorySnapshot {
  currentEmotion: EmotionState;
  previousEmotion: EmotionState;
  intensity: number;
  userTone: string;
  preferredStyle: string;
  recentMoments: EmotionalMemoryEntry[];
  trajectory: EmotionState[];
}

export interface LiveFunctionCall {
  id?: string;
  name?: string;
  args?: Record<string, unknown>;
}

export interface LiveFunctionResponse {
  id?: string;
  name?: string;
  response: Record<string, unknown>;
}

export interface ActiveTimer {
  id: string;
  label: string;
  totalSeconds: number;
  remainingSeconds: number;
  completed: boolean;
}

export interface ActionFeedback {
  id: string;
  title: string;
  detail: string;
  timestamp: number;
}

export type LaptopBridgeStatus = 'disconnected' | 'checking' | 'connected';

export type LaptopActionType =
  | 'system_info'
  | 'open_app'
  | 'open_url'
  | 'media_control'
  | 'window_control'
  | 'send_whatsapp'
  | 'type_text'
  | 'press_hotkey'
  | 'mouse_action'
  | 'brightness_control'
  | 'power_control'
  | 'take_screenshot'
  | 'run_workflow';

export interface AutomationWorkflowStep {
  action: Exclude<LaptopActionType, 'run_workflow'>;
  payload: Record<string, unknown>;
  delayMs?: number;
  label?: string;
}

export interface AutomationMacro {
  id: string;
  name: string;
  description: string;
  builtin?: boolean;
  steps: AutomationWorkflowStep[];
}

export interface WhatsAppContact {
  id: string;
  name: string;
  phone: string;
  createdAt: number;
}

export interface LaptopSystemInfo {
  hostname: string;
  platform: string;
  release: string;
  arch: string;
  cpuCount: number;
  cpuUsagePercent?: number | null;
  totalRamGb: number;
  freeRamGb: number;
  usedRamGb?: number | null;
  ramUsagePercent?: number | null;
  batteryPercent?: number | null;
  isCharging?: boolean | null;
  uptimeMinutes: number;
}

export interface SceneTelemetryData {
  cpuLabel: string;
  cpuPercent: number | null;
  cpuDetail: string;
  ramLabel: string;
  ramPercent: number | null;
  ramDetail: string;
  batteryPercent: number | null;
  isCharging: boolean | null;
  bridgeConnected: boolean;
  hostname: string | null;
}

export interface PendingLaptopAction {
  action: LaptopActionType;
  payload: Record<string, unknown>;
  description: string;
}

export interface YouTubePlayerCommand {
  id: number;
  func: 'playVideo' | 'pauseVideo' | 'mute' | 'unMute';
}

export interface ActionCard {
  id: string;
  kind: 'search' | 'youtube' | 'whatsapp' | 'sms' | 'laptop';
  title: string;
  subtitle?: string;
  mood?: string;
  url?: string;
  embedVideoId?: string;
  autoPlayEmbed?: boolean;
  sources?: Array<{ title: string; uri: string }>;
  whatsappContact?: string;
  whatsappMessage?: string;
  whatsappSent?: boolean;
  smsContact?: string;
  smsMessage?: string;
  autoCopied?: boolean;
  pendingLaptopAction?: PendingLaptopAction;
  actionCompleted?: boolean;
  actionError?: string;
  timestamp: number;
}

export interface ConversationLogEntry {
  id: string;
  role: 'user' | 'myra';
  text: string;
  language?: DetectedLanguage;
  timestamp: number;
  emotion?: EmotionState;
  isStreaming?: boolean;
}

export type ScreenShareStatus = 'inactive' | 'starting' | 'active' | 'error';

export type CameraStatus = 'inactive' | 'starting' | 'active' | 'error';

export type CameraFacingMode = 'user' | 'environment';

export interface PersonalitySettings {
  wittiness: number;
  confidence: number;
  preferredLanguage: PreferredLanguage;
  voiceName: VoiceName;
  voiceToneProfile: VoiceToneProfile;
  voicePitch: number;
  graphicsQuality: GraphicsQuality;
  voiceSpeed: number;
  outputVolume: number;
}

export interface LipSyncFrame {
  state: AssistantState;
  isSpeaking: boolean;
  isUserSpeaking: boolean;
  isThinking?: boolean;
  isWorking?: boolean;
  inputEnergy: number;
  outputEnergy: number;
  jawOpen: number;
  mouthWide: number;
  mouthRound: number;
  lipClose?: number;
  emotion: EmotionState;
  emotionIntensity: number;
}

export interface AssistantSnapshot {
  state: AssistantState;
  connectionStatus: ConnectionStatus;
  micPermission: MicPermissionState;
  isMuted: boolean;
  isSpeakerMuted: boolean;
  isAudioStreaming: boolean;
  isThinking: boolean;
  ambientMood: AmbientMood;
  conversationMode: ConversationMode;
  personalitySettings: PersonalitySettings;
  detectedLanguage: DetectedLanguage;
  liveTranscriptPreview: {
    role: 'user' | 'myra';
    text: string;
  } | null;
  silenceRequested: boolean;
  respectQuietHours: boolean;
  isQuietHoursNow: boolean;
  emotionalState: EmotionalMemorySnapshot;
  laptopBridgeStatus: LaptopBridgeStatus;
  laptopInfo: {
    hostname: string;
    platform: string;
    version?: string;
    capabilities?: string[];
  } | null;
  laptopBridgeError: string | null;
  laptopSystemInfo: LaptopSystemInfo | null;
  sceneTelemetry: SceneTelemetryData;
  laptopActionBusy: boolean;
  laptopActionFeedback: { ok: boolean; message: string } | null;
  automationMacros: AutomationMacro[];
  screenShareStatus: ScreenShareStatus;
  screenShareError: string | null;
  screenShareResolution: string | null;
  cameraStatus: CameraStatus;
  cameraError: string | null;
  cameraResolution: string | null;
  cameraFacingMode: CameraFacingMode;
  actionCards: ActionCard[];
  whatsappContacts: WhatsAppContact[];
  conversationHistory: ConversationLogEntry[];
  youtubeCommand: YouTubePlayerCommand | null;
  activeTimer: ActiveTimer | null;
  lastAction: ActionFeedback | null;
  elevenLabsReady: boolean;
  elevenLabsError: string | null;
  error: string | null;
}
