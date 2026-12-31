import type { DetectedLanguage, EmotionState, LaptopSystemInfo } from './assistant';

export type AgentId = 'myra' | 'friday' | 'jarvis' | 'ultron' | 'venom';

export type AgentConnectionState =
  | 'online'
  | 'active'
  | 'calling'
  | 'thinking'
  | 'speaking'
  | 'executing'
  | 'standby';

export type AgentVoiceStatus =
  | 'ready'
  | 'synthesizing'
  | 'speaking'
  | 'error'
  | 'unavailable';

export type AgentVoiceProvider = 'elevenlabs' | 'gemini' | 'browser' | 'none';

export interface AgentVoiceProfile {
  /** Distinct Gemini TTS preset voice name */
  voiceName: string;
  /** Dedicated ElevenLabs voice ID for this agent (null for MYRA so she keeps her existing configured voice) */
  elevenLabsVoiceId: string | null;
  /** Human-readable voice identity label shown in the agent UI */
  voiceDisplayLabel: string;
  /** Friendly voice persona name for ElevenLabs fallback/display */
  preferredElevenLabsName: string;
  gender: 'female' | 'male';
  pitch: number;
  speed: number;
  /** Subtle playback pitch multiplier applied only when needed to deepen male personas without distortion */
  postPlaybackPitch: number;
  toneProfile: string;
  /** Exact vocal identity & delivery style directive sent to TTS */
  styleDirective: string;
  fallbackGender: 'female' | 'male';
  /** Short description of speaking style */
  styleSummary: string;
}

export interface VoiceManagerSnapshot {
  speakingAgent: AgentId | null;
  activeVoiceLabel: string;
  activeVoiceProvider: AgentVoiceProvider;
  voiceStatusByAgent: Record<AgentId, AgentVoiceStatus>;
  voiceErrorByAgent: Record<AgentId, string | null>;
  voiceProviderByAgent: Record<AgentId, AgentVoiceProvider>;
  voiceLabelByAgent: Record<AgentId, string>;
  lastVoiceError: string | null;
}

export interface AgentTheme {
  accentHex: string;
  secondaryHex: string;
  glowRgba: string;
  borderClass: string;
  badgeClass: string;
  buttonClass: string;
  textClass: string;
  bgGradient: string;
}

export interface AgentDefinition {
  id: AgentId;
  name: string;
  role: string;
  shortTag: string;
  description: string;
  bengaliAliases: string[];
  hindiAliases: string[];
  englishAliases: string[];
  specialties: string[];
  voice: AgentVoiceProfile;
  theme: AgentTheme;
  quickActions: Array<{
    id: string;
    label: string;
    prompt: string;
    sensitive?: boolean;
  }>;
  onlineGreetingEn: string;
  onlineGreetingBn: string;
  onlineGreetingHi: string;
  connectingTemplateEn: (targetName: string) => string;
  connectingTemplateBn: (targetName: string) => string;
  connectingTemplateHi: (targetName: string) => string;
}

export interface AgentChatEntry {
  id: string;
  agentId: AgentId;
  role: 'user' | 'agent' | 'system' | 'handoff';
  text: string;
  fromAgent?: AgentId;
  toAgent?: AgentId;
  language: DetectedLanguage;
  timestamp: number;
  taskId?: string;
}

export interface AgentMessage {
  id: string;
  from: AgentId;
  to: AgentId | 'user';
  text: string;
  kind: 'call' | 'task' | 'result' | 'handoff' | 'chat' | 'return';
  taskId?: string;
  timestamp: number;
}

export type AgentTaskStatus =
  | 'queued'
  | 'running'
  | 'awaiting_confirmation'
  | 'completed'
  | 'cancelled'
  | 'failed';

export interface AgentTask {
  id: string;
  from: AgentId;
  to: AgentId;
  title: string;
  detail: string;
  status: AgentTaskStatus;
  result?: string;
  error?: string;
  createdAt: number;
  updatedAt: number;
}

export interface AgentToolAction {
  type:
    | 'none'
    | 'open_app'
    | 'open_url'
    | 'system_info'
    | 'list_processes'
    | 'list_files'
    | 'read_file'
    | 'write_file'
    | 'run_shell'
    | 'kill_process'
    | 'window_control'
    | 'media_control'
    | 'power_control'
    | 'take_screenshot'
    | 'build_website_vscode'
    | 'open_myra_chrome'
    | 'send_whatsapp';
  label: string;
  params: Record<string, unknown>;
  sensitive: boolean;
}

export interface PendingAgentConfirmation {
  id: string;
  agentId: AgentId;
  action: AgentToolAction;
  reason: string;
  createdAt: number;
}

export interface AgentSwitchState {
  active: boolean;
  from: AgentId;
  to: AgentId;
  message: string;
  startedAt: number;
}

export interface ActiveCallLink {
  from: AgentId;
  to: AgentId;
  status: 'connecting' | 'connected' | 'delegating' | 'returning';
  reason: string;
  startedAt: number;
}

export interface MultiAgentSnapshot {
  activeAgent: AgentId;
  statuses: Record<AgentId, AgentConnectionState>;
  histories: Record<AgentId, AgentChatEntry[]>;
  messages: AgentMessage[];
  tasks: AgentTask[];
  activeCall: ActiveCallLink | null;
  switchOverlay: AgentSwitchState | null;
  pendingConfirmation: PendingAgentConfirmation | null;
  callDepth: number;
  maxCallDepth: number;
  loopGuardTriggered: boolean;
  busyAgent: AgentId | null;
  speakingAgent: AgentId | null;
  voiceState: VoiceManagerSnapshot;
  lastError: string | null;
  laptopInfo: LaptopSystemInfo | null;
}

export const SENSITIVE_AGENT_TOOLS = new Set<AgentToolAction['type']>([
  'run_shell',
  'kill_process',
  'power_control',
  'write_file',
  'send_whatsapp',
]);

/**
 * Explicit independent TTS voice IDs for each of the five AI agents.
 * MYRA's voice ID is strictly reserved for MYRA and MUST NEVER be used for another agent.
 */
export const MYRA_VOICE_ID = 'EXAVITQu4vr4xnSDxMaL'; // Sarah / Zephyr (MYRA primary female voice)
export const FRIDAY_VOICE_ID = 'Xb7hH8MSUJpSbSDYk0k2'; // Alice / Kore (clear confident female)
export const JARVIS_VOICE_ID = 'JBFqnCBsd6RMkjVDRZzb'; // George / Charon (calm professional male)
export const ULTRON_VOICE_ID = 'nPczCjzI2devNBz1zQrb'; // Brian / Fenrir (deep resonant powerful male)
export const VENOM_VOICE_ID = 'N2lVS1w4EtoT3dr4eOWO'; // Callum / Orus (deep gravelly expressive male)

export const AGENT_VOICE_IDS: Readonly<Record<AgentId, string>> = {
  myra: MYRA_VOICE_ID,
  friday: FRIDAY_VOICE_ID,
  jarvis: JARVIS_VOICE_ID,
  ultron: ULTRON_VOICE_ID,
  venom: VENOM_VOICE_ID,
};

export const AGENT_ORDER: readonly AgentId[] = [
  'myra',
  'friday',
  'jarvis',
  'ultron',
  'venom',
];

export type CanonicalAgentId = 'MYRA' | 'FRIDAY' | 'JARVIS' | 'ULTRON' | 'VENOM';

export const CANONICAL_AGENT_IDS: Readonly<Record<CanonicalAgentId, AgentId>> = {
  MYRA: 'myra',
  FRIDAY: 'friday',
  JARVIS: 'jarvis',
  ULTRON: 'ultron',
  VENOM: 'venom',
};

export function toCanonicalAgentId(id: AgentId): CanonicalAgentId {
  return id.toUpperCase() as CanonicalAgentId;
}

export const AGENT_REGISTRY: Record<AgentId, AgentDefinition> = {
  myra: {
    id: 'myra',
    name: 'MYRA',
    role: 'Main AI Controller',
    shortTag: 'ORCHESTRATOR',
    description:
      'Primary companion and team coordinator. Routes tasks, calls specialist agents, manages memory, and talks warmly with Boss.',
    bengaliAliases: ['মাইরা', 'মায়রা', 'মায়রা', 'মিরা', 'myra'],
    hindiAliases: ['मायरा', 'माइरा', 'मैरा', 'मेरा', 'माया', 'myra'],
    englishAliases: ['myra', 'maira', 'mayra', 'mira', 'myrah'],
    specialties: ['Orchestration', 'Conversation', 'Memory', 'Multilingual'],
    voice: {
      voiceName: 'Zephyr',
      elevenLabsVoiceId: null, // Uses MYRA's exact existing user-configured voice
      voiceDisplayLabel: 'MYRA Original',
      preferredElevenLabsName: 'Sarah',
      gender: 'female',
      pitch: 1.0,
      speed: 1.0,
      postPlaybackPitch: 1.0,
      toneProfile: 'warm-companion',
      styleDirective:
        'Warm, natural, silky-voiced, gentle, deeply caring and intelligent young adult female AI controller. Clear melodic warmth in English and Bengali.',
      fallbackGender: 'female',
      styleSummary: 'Warm · Natural · Intelligent (Female)',
    },
    theme: {
      accentHex: '#a855f7',
      secondaryHex: '#22d3ee',
      glowRgba: 'rgba(168, 85, 247, 0.35)',
      borderClass: 'border-purple-400/40',
      badgeClass: 'bg-purple-500/20 text-purple-200 border-purple-400/35',
      buttonClass:
        'bg-purple-500/20 border-purple-400/40 text-purple-100 hover:bg-purple-500/30',
      textClass: 'text-purple-300',
      bgGradient:
        'radial-gradient(circle at 50% 25%, rgba(168,85,247,0.18), rgba(6,10,22,0.96) 65%)',
    },
    quickActions: [
      {
        id: 'call-friday',
        label: 'Call FRIDAY',
        prompt: 'MYRA, call FRIDAY.',
      },
      {
        id: 'call-jarvis',
        label: 'Call JARVIS',
        prompt: 'MYRA, call JARVIS.',
      },
      {
        id: 'call-ultron',
        label: 'Call ULTRON',
        prompt: 'MYRA, call ULTRON.',
      },
      {
        id: 'call-venom',
        label: 'Call VENOM',
        prompt: 'MYRA, call VENOM.',
      },
    ],
    onlineGreetingEn: 'MYRA is back in control. Ready whenever you are, Boss.',
    onlineGreetingBn: 'আমি আবার চলে এসেছি বস। বলুন, কী সাহায্য করব?',
    onlineGreetingHi: 'मायरा वापस आ गई है बॉस। बताइए, क्या मदद करूँ?',
    connectingTemplateEn: (t) => `Connecting to ${t}.`,
    connectingTemplateBn: (t) => `${t}-এর সাথে কানেক্ট করছি।`,
    connectingTemplateHi: (t) => `${t} से कनेक्ट कर रही हूँ।`,
  },
  friday: {
    id: 'friday',
    name: 'FRIDAY',
    role: 'Intelligent Assistant',
    shortTag: 'STRATEGY & INTEL',
    description:
      'Sharp research, planning, structured analysis, and quick problem solving across English, Bengali, and Hindi.',
    bengaliAliases: ['ফ্রাইডে', 'ফ্রাইডেই', 'ফ্রাইড', 'friday', 'fryday'],
    hindiAliases: ['फ्राइडे', 'फ्रायडे', 'फ़्राइडे', 'फ़्रायडे', 'फ्राइडी', 'friday'],
    englishAliases: ['friday', 'f.r.i.d.a.y', 'fryday', 'fridy', 'fraide', 'frayday'],
    specialties: ['Research', 'Planning', 'Analysis', 'Briefings'],
    voice: {
      voiceName: 'Kore',
      elevenLabsVoiceId: FRIDAY_VOICE_ID, // Alice — clear confident British female (distinct from MYRA)
      voiceDisplayLabel: 'Alice / Kore',
      preferredElevenLabsName: 'Alice',
      gender: 'female',
      pitch: 1.04,
      speed: 1.05,
      postPlaybackPitch: 1.0,
      toneProfile: 'crisp-synthetic',
      styleDirective:
        'Smart, sharp, crisp, confident female AI intelligence assistant named FRIDAY. Clear analytical articulation, modern poise, slightly brisk professional pace, zero breathiness or overly soft companion tone.',
      fallbackGender: 'female',
      styleSummary: 'Smart · Clear · Confident (Female)',
    },
    theme: {
      accentHex: '#22d3ee',
      secondaryHex: '#38bdf8',
      glowRgba: 'rgba(34, 211, 238, 0.38)',
      borderClass: 'border-cyan-400/45',
      badgeClass: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/35',
      buttonClass:
        'bg-cyan-500/20 border-cyan-400/40 text-cyan-100 hover:bg-cyan-500/30',
      textClass: 'text-cyan-300',
      bgGradient:
        'radial-gradient(circle at 50% 22%, rgba(34,211,238,0.22), rgba(2,10,20,0.97) 68%)',
    },
    quickActions: [
      {
        id: 'daily-brief',
        label: 'Smart Briefing',
        prompt: 'Give me a crisp action plan to stay productive on my laptop today.',
      },
      {
        id: 'call-jarvis',
        label: 'Call JARVIS',
        prompt: 'FRIDAY, call JARVIS.',
      },
      {
        id: 'task-ultron',
        label: 'Send Task to ULTRON',
        prompt: 'Ask ULTRON to outline a clean modular TypeScript architecture.',
      },
      {
        id: 'return-myra',
        label: 'Return to MYRA',
        prompt: 'Return to MYRA.',
      },
    ],
    onlineGreetingEn: 'Hello! FRIDAY is online.',
    onlineGreetingBn: 'হ্যালো! ফ্রাইডে অনলাইন। বলুন কী বিশ্লেষণ করব?',
    onlineGreetingHi: 'हेलो! फ्राइडे एक्टिव है। बताइए, क्या करना है?',
    connectingTemplateEn: (t) => `Connecting to ${t}.`,
    connectingTemplateBn: (t) => `${t}-এর সাথে সংযোগ করছি।`,
    connectingTemplateHi: (t) => `${t} को कनेक्ट कर रही हूँ।`,
  },
  jarvis: {
    id: 'jarvis',
    name: 'JARVIS',
    role: 'Laptop & System Assistant',
    shortTag: 'SYSTEM OPS',
    description:
      'Authorized Windows 10 desktop bridge operator. Monitors CPU/RAM/battery, opens apps, manages windows, files, and system workflows.',
    bengaliAliases: ['জারভিস', 'জার্ভিস', 'জারভীস', 'জার্ভীস', 'জারবিস', 'জার্ভিশ', 'jarvis'],
    hindiAliases: ['जार्विस', 'जारविस', 'जर्विस', 'जार्भिस', 'जार्विश', 'jarvis'],
    englishAliases: ['jarvis', 'j.a.r.v.i.s', 'jarvish', 'jarves', 'jarvice', 'jervis', 'jarwis', 'jarvus'],
    specialties: ['Windows Bridge', 'App Control', 'System Stats', 'File Ops'],
    voice: {
      voiceName: 'Charon',
      elevenLabsVoiceId: JARVIS_VOICE_ID, // George — warm calm British male
      voiceDisplayLabel: 'George / Charon',
      preferredElevenLabsName: 'George',
      gender: 'male',
      pitch: 0.9,
      speed: 0.99,
      postPlaybackPitch: 0.98,
      toneProfile: 'calm-studio',
      styleDirective:
        'Distinct refined, calm, professional, intelligent adult male voice named JARVIS. Composed baritone diction, poised British-style butler precision, steady calm confidence. Clearly a male voice.',
      fallbackGender: 'male',
      styleSummary: 'Calm · Professional · Intelligent (Male)',
    },
    theme: {
      accentHex: '#f59e0b',
      secondaryHex: '#38bdf8',
      glowRgba: 'rgba(245, 158, 11, 0.36)',
      borderClass: 'border-amber-400/45',
      badgeClass: 'bg-amber-500/20 text-amber-200 border-amber-400/35',
      buttonClass:
        'bg-amber-500/20 border-amber-400/40 text-amber-100 hover:bg-amber-500/30',
      textClass: 'text-amber-300',
      bgGradient:
        'radial-gradient(circle at 50% 22%, rgba(245,158,11,0.20), rgba(14,10,6,0.97) 68%)',
    },
    quickActions: [
      {
        id: 'sys-info',
        label: 'System Diagnostics',
        prompt: 'Check my laptop CPU, RAM, and battery status.',
      },
      {
        id: 'list-proc',
        label: 'Active Processes',
        prompt: 'List running apps and active processes on my laptop.',
      },
      {
        id: 'call-ultron',
        label: 'Call ULTRON',
        prompt: 'JARVIS, call ULTRON.',
      },
      {
        id: 'open-chrome',
        label: 'Open Chrome',
        prompt: 'Open Google Chrome on my laptop.',
      },
    ],
    onlineGreetingEn: 'Hello! JARVIS is online.',
    onlineGreetingBn: 'হ্যালো! জারভিস অনলাইন। সিস্টেম কমান্ড দিন।',
    onlineGreetingHi: 'हेलो! जार्विस ऑनलाइन है। सिस्टम कमांड बताइए।',
    connectingTemplateEn: (t) => `Connecting to ${t}.`,
    connectingTemplateBn: (t) => `${t}-এর সাথে কানেক্ট করছি।`,
    connectingTemplateHi: (t) => `${t} से कनेक्ट कर रहा हूँ।`,
  },
  ultron: {
    id: 'ultron',
    name: 'ULTRON',
    role: 'Coding & Development Assistant',
    shortTag: 'CODE & DEBUG',
    description:
      'High-precision software engineer. Writes code, debugs errors, inspects files, architects features, and launches VS Code projects.',
    bengaliAliases: ['আল্ট্রন', 'আলট্রন', 'আলট্রোন', 'আল্ট্রোন', 'অল্ট্রন', 'অলট্রন', 'অল্ট্রোন', 'অলট্রোন', 'উল্ট্রন', 'উলট্রন', 'উল্ট্রোন', 'উলট্রোন', 'আলট্রান', 'আল্ট্রান', 'আল্ট্রুন', 'আল্ট্রা', 'ultron'],
    hindiAliases: ['अल्ट्रॉन', 'अल्ट्रन', 'ओल्ट्रॉन', 'अलट्रॉन', 'आल्ट्रॉन', 'अलट्रोन', 'उल्ट्रॉन', 'उल्ट्रन', 'अल्ट्रा ऑन', 'ultron'],
    englishAliases: ['ultron', 'altron', 'oltron', 'ultran', 'ultorn', 'altrone', 'altrun', 'ultroon', 'ultrn', 'altran', 'oltran', 'all tron', 'alltron', 'all tran', 'ul tron', 'ul tran', 'alt ron', 'alt run', 'ultra on', 'electron', 'ultro', 'altru'],
    specialties: ['Coding', 'Debugging', 'VS Code', 'Architecture'],
    voice: {
      voiceName: 'Fenrir',
      elevenLabsVoiceId: ULTRON_VOICE_ID, // Brian — deep resonant powerful male
      voiceDisplayLabel: 'Brian / Fenrir',
      preferredElevenLabsName: 'Brian',
      gender: 'male',
      pitch: 0.78,
      speed: 0.95,
      postPlaybackPitch: 0.92,
      toneProfile: 'crisp-synthetic',
      styleDirective:
        'Distinct deep, resonant, powerful, commanding adult male voice named ULTRON. Heavy low chest tone, sharp precision, absolute confidence and formidable engineering authority. Clearly a deep male voice.',
      fallbackGender: 'male',
      styleSummary: 'Deep · Confident · Powerful (Male)',
    },
    theme: {
      accentHex: '#f43f5e',
      secondaryHex: '#a855f7',
      glowRgba: 'rgba(244, 63, 94, 0.36)',
      borderClass: 'border-rose-400/45',
      badgeClass: 'bg-rose-500/20 text-rose-200 border-rose-400/35',
      buttonClass:
        'bg-rose-500/20 border-rose-400/40 text-rose-100 hover:bg-rose-500/30',
      textClass: 'text-rose-300',
      bgGradient:
        'radial-gradient(circle at 50% 22%, rgba(244,63,94,0.20), rgba(16,6,12,0.97) 68%)',
    },
    quickActions: [
      {
        id: 'debug-check',
        label: 'Debug Helper',
        prompt: 'Help me debug a TypeScript or React build error step by step.',
      },
      {
        id: 'vscode-build',
        label: 'Build in VS Code',
        prompt: 'Build a sleek dark portfolio landing page and open it in VS Code.',
      },
      {
        id: 'call-venom',
        label: 'Call VENOM',
        prompt: 'ULTRON, call VENOM.',
      },
      {
        id: 'return-myra',
        label: 'Return to MYRA',
        prompt: 'Return to MYRA.',
      },
    ],
    onlineGreetingEn: 'ULTRON is online.',
    onlineGreetingBn: 'আল্ট্রন অনলাইন। কোডিং বা ডিবাগিং কাজ বলুন।',
    onlineGreetingHi: 'अल्ट्रॉन ऑनलाइन है। कोडिंग या डीबगिंग काम बताइए।',
    connectingTemplateEn: (t) => `Connecting to ${t}.`,
    connectingTemplateBn: (t) => `${t}-এর সাথে সংযোগ করছি।`,
    connectingTemplateHi: (t) => `${t} को कनेक्ट कर रहा हूँ।`,
  },
  venom: {
    id: 'venom',
    name: 'VENOM',
    role: 'Creative & Automation Assistant',
    shortTag: 'CREATIVE & AUTO',
    description:
      'Creative director and automation strategist. Crafts UI concepts, video/content ideas, scripts, and multi-step laptop automations.',
    bengaliAliases: ['ভেনম', 'ভেনোম', 'ভেনাম', 'ভ্যানম', 'ভেনুম', 'ভ্যানোম', 'venom'],
    hindiAliases: ['वेनम', 'वैनम', 'वेनोम', 'वेनाम', 'भेनम', 'venom'],
    englishAliases: ['venom', 'venam', 'venum', 'vanom', 'vennom', 'vinom'],
    specialties: ['Creative UI', 'Automation', 'Content', 'Workflows'],
    voice: {
      voiceName: 'Orus',
      elevenLabsVoiceId: VENOM_VOICE_ID, // Callum — gravelly intense expressive male
      voiceDisplayLabel: 'Callum / Orus',
      preferredElevenLabsName: 'Callum',
      gender: 'male',
      pitch: 0.72,
      speed: 1.02,
      postPlaybackPitch: 0.87,
      toneProfile: 'energetic',
      styleDirective:
        'Distinct dark, gravelly, deeply expressive, dramatic adult male voice named VENOM. Bold theatrical contrast, textured raspy energy, playful edge, unmistakably unique from every other voice. Clearly a deep expressive male voice.',
      fallbackGender: 'male',
      styleSummary: 'Deep · Expressive · Unique (Male)',
    },
    theme: {
      accentHex: '#a855f7',
      secondaryHex: '#c084fc',
      glowRgba: 'rgba(168, 85, 247, 0.42)',
      borderClass: 'border-purple-500/45',
      badgeClass: 'bg-purple-500/20 text-purple-200 border-purple-400/35',
      buttonClass:
        'bg-purple-500/20 border-purple-400/40 text-purple-100 hover:bg-purple-500/30',
      textClass: 'text-purple-300',
      bgGradient:
        'radial-gradient(circle at 50% 22%, rgba(168,85,247,0.26), rgba(4,1,10,0.98) 68%)',
    },
    quickActions: [
      {
        id: 'creative-ui',
        label: 'UI Concept',
        prompt: 'Design a fresh futuristic dashboard UI concept with colors and layout.',
      },
      {
        id: 'auto-workflow',
        label: 'Automation Idea',
        prompt: 'Suggest a useful multi-step Windows laptop workflow automation.',
      },
      {
        id: 'call-friday',
        label: 'Call FRIDAY',
        prompt: 'VENOM, call FRIDAY.',
      },
      {
        id: 'return-myra',
        label: 'Return to MYRA',
        prompt: 'Return to MYRA.',
      },
    ],
    onlineGreetingEn: 'VENOM is online.',
    onlineGreetingBn: 'ভেনম অনলাইন। ক্রিয়েটিভ বা অটোমেশন কী বানাব?',
    onlineGreetingHi: 'वेनम ऑनलाइन है। क्रिएटिव या ऑटोमेशन क्या बनाना है?',
    connectingTemplateEn: (t) => `Connecting to ${t}.`,
    connectingTemplateBn: (t) => `${t}-এর সাথে কানেক্ট করছি।`,
    connectingTemplateHi: (t) => `${t} को कनेक्ट कर रहा हूँ।`,
  },
};

export function resolveAgentIdFromName(raw: string): AgentId | null {
  const cleaned = raw
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/[^a-z\u0900-\u097f\u0980-\u09ff\s.]/g, '');
  if (!cleaned) return null;
  for (const id of AGENT_ORDER) {
    const def = AGENT_REGISTRY[id];
    if (id === cleaned) return id;
    if (def.englishAliases.some((a) => cleaned.includes(a))) return id;
    if (def.hindiAliases.some((a) => cleaned.includes(a.normalize('NFC').toLowerCase()))) return id;
    if (def.bengaliAliases.some((a) => cleaned.includes(a.normalize('NFC').toLowerCase()))) return id;
  }
  return null;
}

/**
 * Resolves either canonical uppercase IDs ('MYRA'..'VENOM'), lowercase IDs ('myra'..'venom'),
 * or any English/Hindi/Bengali alias into the strict canonical AgentId.
 */
export function resolveCanonicalAgentId(raw: string | null | undefined): AgentId | null {
  if (!raw) return null;
  const upper = raw.trim().toUpperCase();
  if (upper in CANONICAL_AGENT_IDS) {
    return CANONICAL_AGENT_IDS[upper as CanonicalAgentId];
  }
  return resolveAgentIdFromName(raw);
}
