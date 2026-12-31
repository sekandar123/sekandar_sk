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

export const ELEVENLABS_SWEET_PRESETS: ReadonlyArray<{
  id: string;
  name: string;
  hint: string;
}> = [
  {
    id: 'EXAVITQu4vr4xnSDxMaL',
    name: 'Sarah · Sweet & Caring',
    hint: 'Soft, reassuring & emotional female (All ElevenLabs plans)',
  },
  {
    id: 'pFZP5JQG7iQjIQuC4Bku',
    name: 'Lily · Velvety Warm',
    hint: 'Gentle, tender & heartfelt female (All ElevenLabs plans)',
  },
  {
    id: 'cgSgspJ2msm6clMCkdW9',
    name: 'Jessica · Expressive',
    hint: 'Sweet, natural & lively female (All ElevenLabs plans)',
  },
  {
    id: '21m00Tcm4TlvDq8ikWAM',
    name: 'Rachel · Calm & Gentle',
    hint: 'Soft, careful & soothing female (All ElevenLabs plans)',
  },
];

export const ELEVENLABS_VOICE_IDS = [
  ELEVENLABS_MYRA_VOICE_ID,
  ELEVENLABS_LEGACY_VOICE_ID,
  ...ELEVENLABS_SWEET_PRESETS.map((v) => v.id),
] as const;

export interface GeminiVoiceCatalogItem {
  id: string;
  name: string;
  description: string;
  languageCode?: string | null;
  accent?: string | null;
  pitch?: string | null;
}

export const GEMINI_CURATED_FEMALE_VOICES: ReadonlyArray<GeminiVoiceCatalogItem> = [
  {
    id: 'Zephyr',
    name: 'Zephyr',
    description: 'Smooth, sweet & expressive female · Gemini 4 Live',
    languageCode: 'en-US',
    accent: 'Neutral',
  },
  {
    id: 'Kore',
    name: 'Kore',
    description: 'Clear, silky studio female · Gemini 4 Live',
    languageCode: 'en-US',
    accent: 'Neutral',
  },
  {
    id: 'Aoede',
    name: 'Aoede',
    description: 'Warm, melodic & gentle female · Gemini 4 Live',
    languageCode: 'en-US',
    accent: 'Neutral',
  },
  {
    id: 'Leda',
    name: 'Leda',
    description: 'Youthful, soft & caring female · Gemini 4 Live',
    languageCode: 'en-US',
    accent: 'Neutral',
  },
  {
    id: 'Callirrhoe',
    name: 'Callirrhoe',
    description: 'Calm, velvety & relaxed female · Gemini 4 Live',
    languageCode: 'en-US',
    accent: 'Neutral',
  },
  {
    id: 'Sulafat',
    name: 'Sulafat',
    description: 'Bright, friendly & natural female · Gemini 4 Live',
    languageCode: 'en-US',
    accent: 'Neutral',
  },
];

export const GEMINI_VOICE_NAMES = [
  'Zephyr',
  'Kore',
  'Aoede',
  'Leda',
  'Callirrhoe',
  'Sulafat',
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
  // ElevenLabs IDs are 15-36 alphanumeric tokens without hyphens/underscores and typically mix case/digits
  if (/^[A-Za-z0-9]{18,36}$/.test(trimmed)) {
    return true;
  }
  if (/^[A-Za-z0-9]{15,17}$/.test(trimmed) && /\d/.test(trimmed)) {
    return true;
  }
  return false;
}

export function isValidVoiceName(voiceName: unknown): voiceName is VoiceName {
  if (typeof voiceName !== 'string') return false;
  const trimmed = voiceName.trim();
  return (
    (GEMINI_VOICE_NAMES as readonly string[]).includes(trimmed) ||
    isElevenLabsVoiceName(trimmed) ||
    /^[A-Za-z][A-Za-z0-9_-]{2,31}$/.test(trimmed)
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

export type TtsQualityMode = 'expressive' | 'fast';

export type GraphicsQuality = 'auto' | 'balanced' | 'high';

export type VoiceLockSensitivity = 'balanced' | 'strict';

export type VoiceLockDecision =
  | 'disabled'
  | 'unenrolled'
  | 'idle'
  | 'verifying'
  | 'owner'
  | 'blocked_other';

export interface VoiceLockSnapshot {
  enrolled: boolean;
  enabled: boolean;
  sensitivity: VoiceLockSensitivity;
  decision: VoiceLockDecision;
  lastScore: number;
  lastPitchHz: number | null;
  enrolling: boolean;
  enrollProgress: number;
  enrollLevel: number;
  enrollError: string | null;
  profileSummary: {
    createdAt: number;
    medianF0: number;
    voicedFrameCount: number;
  } | null;
}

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
  | 'capture_screen'
  | 'mouse_move_click'
  | 'list_files'
  | 'list_drives'
  | 'read_file'
  | 'write_file'
  | 'open_path'
  | 'list_processes'
  | 'kill_process'
  | 'run_shell'
  | 'clipboard_get'
  | 'clipboard_set'
  | 'open_myra_chrome'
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
  ttsQualityMode?: TtsQualityMode;
  voiceStudioClarity?: boolean;
}

export type VisemeId =
  | 'REST'
  | 'A'
  | 'E'
  | 'I'
  | 'O'
  | 'U'
  | 'M'
  | 'B'
  | 'P'
  | 'F'
  | 'V'
  | 'L'
  | 'TH'
  | 'SH';

export interface CharacterAlignment {
  characters: string[];
  characterStartTimesSeconds: number[];
  characterEndTimesSeconds: number[];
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
  labiodental?: number;
  tongueTip?: number;
  lipPucker?: number;
  cheekRaise?: number;
  viseme?: VisemeId;
  detectedLanguage?: DetectedLanguage;
  emotion: EmotionState;
  emotionIntensity: number;
}

export type HandGestureName =
  | 'none'
  | 'open_palm'
  | 'open_palm_hold'
  | 'five_fingers'
  | 'thumbs_up'
  | 'thumbs_down'
  | 'index_up'
  | 'two_fingers'
  | 'three_fingers'
  | 'closed_fist'
  | 'pinch';

export type HandDetectionStatus =
  | 'off'
  | 'loading'
  | 'ready'
  | 'hand_detected'
  | 'no_hand'
  | 'error';

export type VoiceRecognitionStatus =
  | 'off'
  | 'listening'
  | 'paused'
  | 'unsupported'
  | 'error';

export interface HandLandmarkPoint {
  x: number;
  y: number;
  z?: number;
}

export interface HandPoseData {
  detected: boolean;
  palmX: number;
  palmY: number;
  palmScale: number;
  pinchRatio: number;
  tiltRad: number;
  extendedCount: number;
  gesture: HandGestureName;
  mirroredX: number;
  timestamp: number;
}

export interface TrackedHandData {
  index: number;
  handedness: 'Left' | 'Right' | 'Unknown';
  detected: boolean;
  palmX: number;
  palmY: number;
  palmZ: number;
  mirroredX: number;
  palmScale: number;
  pinchRatio: number;
  tiltRad: number;
  yawRad: number;
  extendedCount: number;
  isFist: boolean;
  isOpenPalm: boolean;
  gesture: HandGestureName;
  landmarks: HandLandmarkPoint[];
  timestamp: number;
}

export interface DualHandFrameSnapshot {
  hands: TrackedHandData[];
  handsCount: number;
  handDistance: number | null;
  timestamp: number;
}

export type ParticleGestureState =
  | 'idle'
  | 'orbit_float'
  | 'explosion'
  | 'reconstruct_sphere'
  | 'expand'
  | 'compress'
  | 'magnetic_field';

export type StageViewMode = 'avatar' | '3d_studio';

export type ThreeDGalleryCategory = 'all' | 'space' | 'physics' | 'nature';

export type ThreeDModelPreset =
  | 'sun'
  | 'earth'
  | 'moon'
  | 'galaxy'
  | 'saturn'
  | 'solar_system'
  | 'energy_core'
  | 'black_hole'
  | 'dna'
  | 'atom'
  | 'heart'
  | 'crystal'
  | 'flower'
  | 'nebula';

export const THREE_D_MODEL_PRESETS: readonly ThreeDModelPreset[] = [
  'sun',
  'earth',
  'moon',
  'galaxy',
  'saturn',
  'solar_system',
  'energy_core',
  'black_hole',
  'dna',
  'atom',
  'heart',
  'crystal',
  'flower',
  'nebula',
] as const;

export function normalizeThreeDModelPreset(raw?: string | null): ThreeDModelPreset {
  const key = (raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if ((THREE_D_MODEL_PRESETS as readonly string[]).includes(key)) {
    return key as ThreeDModelPreset;
  }
  switch (key) {
    case 'cyber_core':
    case 'core':
    case 'energy':
      return 'energy_core';
    case 'solar_orrery':
    case 'orrery':
    case 'planets':
      return 'solar_system';
    case 'concept_racer':
    case 'diamond':
    case 'gem':
      return 'crystal';
    case 'double_helix':
    case 'helix':
    case 'molecule':
      return 'dna';
    case 'blackhole':
    case 'singularity':
      return 'black_hole';
    case 'lotus':
    case 'rose':
    case 'bloom':
      return 'flower';
    case 'cosmos':
    case 'cosmic_cloud':
      return 'nebula';
    default:
      return 'energy_core';
  }
}

export type GoogleMapViewType = 'roadmap' | 'satellite';

export type GoogleMapCommandType =
  | 'open'
  | 'current_location'
  | 'zoom_in'
  | 'zoom_out'
  | 'rotate'
  | 'set_view'
  | 'find_place'
  | 'find_nearby'
  | 'reset';

export interface GoogleMapControlCommand {
  id: number;
  type: GoogleMapCommandType;
  query?: string;
  mapType?: GoogleMapViewType;
  deltaHeading?: number;
  timestamp: number;
}

export interface GoogleMapTelemetrySnapshot {
  isOpen: boolean;
  gestureControlActive: boolean;
  rotationModeActive: boolean;
  zoom: number;
  heading: number;
  mapType: GoogleMapViewType;
  activeLocationLabel: string;
}

export interface GeneratedProjectFile {
  path: string;
  content: string;
  language?: string;
}

export interface VsCodeProjectSnapshot {
  id: string;
  projectName: string;
  slug: string;
  summary: string;
  framework: string;
  prompt: string;
  files: GeneratedProjectFile[];
  previewHtml: string;
  createdAt: number;
  localPath?: string | null;
  openedInVsCode?: boolean;
  error?: string | null;
}

export interface DualControlPendingConfirmation {
  id: string;
  source: 'voice' | 'gesture' | 'ui';
  actionKey: string;
  description: string;
  language: DetectedLanguage;
  timestamp: number;
}

export interface DualControlSnapshot {
  gestureControlEnabled: boolean;
  voiceControlEnabled: boolean;
  handDetectionStatus: HandDetectionStatus;
  handDetectionError: string | null;
  handsDetectedCount: number;
  currentGesture: HandGestureName;
  currentGestureLabel: string;
  currentGestureConfidence: number;
  gestureHoldProgress: number;
  lowLightCompensation: boolean;
  lastExecutedGesture: {
    gesture: HandGestureName;
    label: string;
    action: string;
    timestamp: number;
  } | null;
  voiceRecognitionStatus: VoiceRecognitionStatus;
  voiceRecognitionError: string | null;
  lastVoiceCommand: {
    transcript: string;
    intent: string;
    language: DetectedLanguage;
    executed: boolean;
    awaitingConfirmation?: boolean;
    timestamp: number;
  } | null;
  pendingConfirmation: DualControlPendingConfirmation | null;
  navigationIndex: number;
  navigationLabel: string;
  mediaPaused: boolean;
  emergencyStoppedAt: number | null;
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
    transport?: 'local' | 'relay';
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
  browserOpenRequest: { id: number; url?: string } | null;
  elevenLabsReady: boolean;
  elevenLabsError: string | null;
  elevenLabsStatus: ElevenLabsAccountStatus | null;
  voiceLock: VoiceLockSnapshot;
  dualControl: DualControlSnapshot;
  stageMode: StageViewMode;
  threeDModel: ThreeDModelPreset;
  threeDExploded: boolean;
  threeDAutoRotate: boolean;
  vsCodeProject: VsCodeProjectSnapshot | null;
  vsCodeGenerating: boolean;
  vsCodeError: string | null;
  vsCodeOpenRequest: { id: number; initialPrompt?: string } | null;
  mapsOpenRequest: { id: number } | null;
  mapsCommand: GoogleMapControlCommand | null;
  mapsTelemetry: GoogleMapTelemetrySnapshot;
  particleModeEnabled: boolean;
  particleGestureState: ParticleGestureState;
  awaitingMyraFirstTurn?: boolean;
  lastInterruptedAt?: number;
  error: string | null;
}

export interface ElevenLabsAccountVoice {
  voiceId: string;
  name: string;
  category: string;
  gender: string | null;
  accent: string | null;
  age: string | null;
  description: string | null;
  useCase: string | null;
  recommended: boolean;
}

export interface ElevenLabsAccountStatus {
  configured: boolean;
  valid: boolean;
  tier: string | null;
  characterCount: number | null;
  characterLimit: number | null;
  remainingCharacters: number | null;
  preferredFemaleVoice: { voiceId: string; name: string } | null;
  voices: ElevenLabsAccountVoice[];
  error: string | null;
  statusMessage: string;
  checkedAt: number;
}

export interface BrowserTabSummary {
  id: string;
  title: string;
  url: string;
  active: boolean;
}

export interface BrowserSnapshot {
  running: boolean;
  loading: boolean;
  activeTabId: string | null;
  activeUrl: string;
  activeTitle: string;
  canGoBack: boolean;
  canGoForward: boolean;
  tabs: BrowserTabSummary[];
  lastError: string | null;
}

export type PersonalWhatsAppPhase =
  | 'disconnected'
  | 'connecting'
  | 'qr_ready'
  | 'connected'
  | 'logged_out'
  | 'error';

export interface PersonalWhatsAppMessage {
  id: string;
  jid: string;
  fromMe: boolean;
  senderName: string;
  text: string;
  timestamp: number;
}

export interface PersonalWhatsAppChat {
  jid: string;
  name: string;
  phone: string | null;
  isGroup: boolean;
  unreadCount: number;
  lastMessage: string;
  lastTimestamp: number;
}

export interface PersonalWhatsAppSnapshot {
  phase: PersonalWhatsAppPhase;
  qrDataUrl: string | null;
  profileName: string | null;
  phoneFormatted: string | null;
  lastError: string | null;
  autoReplyEnabled?: boolean;
  chats: PersonalWhatsAppChat[];
}

export interface IncomingWhatsAppEvent {
  id: string;
  jid: string;
  senderName: string;
  phone: string | null;
  isGroup: boolean;
  text: string;
  timestamp: number;
  autoReplied: boolean;
  replyText: string | null;
  replyError?: string | null;
}

export type PhoneCallPhase =
  | 'idle'
  | 'connecting'
  | 'ringing'
  | 'connected'
  | 'ended';

export type PhoneCallDirection = 'inbound' | 'outbound';

export interface PhoneTranscriptLine {
  id: string;
  role: 'caller' | 'myra' | 'system';
  text: string;
  timestamp: number;
}

export interface PhoneCallEndpoints {
  mediaStreamWssUrl: string;
  statusWebhookUrl: string;
  voiceWebhookUrl: string;
}

export interface PhoneCallSnapshot {
  configured: boolean;
  missingConfigKeys: string[];
  hasGeminiKey: boolean;
  hasElevenLabsKey: boolean;
  hasWebhookSecret: boolean;
  voiceId: string;
  subdomain: string;
  virtualNumberMasked: string | null;
  verifiedNumberMasked: string | null;
  phase: PhoneCallPhase;
  direction: PhoneCallDirection | null;
  callSid: string | null;
  streamSid: string | null;
  startedAt: number | null;
  connectedAt: number | null;
  endedAt: number | null;
  endReason: string | null;
  lastError: string | null;
  transcript: PhoneTranscriptLine[];
  endpoints?: PhoneCallEndpoints;
}

