import {
  AGENT_ORDER,
  AGENT_REGISTRY,
  SENSITIVE_AGENT_TOOLS,
  resolveAgentIdFromName,
  resolveCanonicalAgentId,
  type ActiveCallLink,
  type AgentChatEntry,
  type AgentConnectionState,
  type AgentId,
  type AgentMessage,
  type AgentSwitchState,
  type AgentTask,
  type AgentToolAction,
  type MultiAgentSnapshot,
  type PendingAgentConfirmation,
  type VoiceManagerSnapshot,
} from '../types/agents';
import type { DetectedLanguage, EmotionState, LaptopSystemInfo } from '../types/assistant';
import { ActiveAgentManager } from './ActiveAgentManager';
import { brainClient } from './BrainClientService';
import { authorizedFetch } from './DeviceAuthService';
import {
  SafeApiError,
  isRetryableHttpError,
  normalizeNetworkError,
  parseJsonResponse,
} from '../utils/safeFetchJson';
import {
  buildCognitiveTracePayload,
  runAttention,
  runPerception,
  type CognitiveBackendMeta,
} from './CognitivePipeline';

const HISTORIES_STORAGE_KEY = 'myra_multi_agent_histories_v1';
const MESSAGES_STORAGE_KEY = 'myra_multi_agent_messages_v1';
const TASKS_STORAGE_KEY = 'myra_multi_agent_tasks_v1';
const MAX_HISTORY_PER_AGENT = 60;
const MAX_MESSAGES = 80;
const MAX_TASKS = 40;
const MAX_CALL_DEPTH = 3;

export interface ParsedAgentIntent {
  kind: 'call_agent' | 'return_to_myra' | 'send_task' | 'none';
  targetAgent?: AgentId;
  taskText?: string;
}

export interface OrchestratorHostCallbacks {
  speakAsAgent: (
    agentId: AgentId,
    text: string,
    language: DetectedLanguage,
    emotion?: EmotionState
  ) => Promise<void>;
  stopAllSpeech?: () => void;
  stopPreviousAgentSpeech?: () => void;
  cancelPendingSpeech?: () => void;
  loadAgentVoice?: (agentId: AgentId) => unknown;
  onActiveAgentChanged?: (agentId: AgentId, previousAgent: AgentId) => void;
  onEnsureMicListening?: () => boolean | void;
  restoreMyraVoice?: () => void;
  testAgentVoice?: (agentId: AgentId, language: DetectedLanguage) => Promise<{ ok: boolean; error?: string }>;
  clearVoiceError?: (agentId?: AgentId) => void;
  executeToolAction: (
    action: AgentToolAction
  ) => Promise<{ ok: boolean; summary: string; data?: Record<string, unknown> }>;
  isLaptopConnected: () => boolean;
  getLaptopSystemInfo: () => LaptopSystemInfo | null;
  getPreferredLanguage: () => 'auto' | 'en' | 'hi' | 'bn';
  getMemorySummary: () => string;
}

function makeDefaultVoiceState(): VoiceManagerSnapshot {
  return {
    speakingAgent: null,
    activeVoiceLabel: AGENT_REGISTRY.myra.voice.voiceDisplayLabel,
    activeVoiceProvider: 'none',
    voiceStatusByAgent: {
      myra: 'ready',
      friday: 'ready',
      jarvis: 'ready',
      ultron: 'ready',
      venom: 'ready',
    },
    voiceErrorByAgent: {
      myra: null,
      friday: null,
      jarvis: null,
      ultron: null,
      venom: null,
    },
    voiceProviderByAgent: {
      myra: 'none',
      friday: 'none',
      jarvis: 'none',
      ultron: 'none',
      venom: 'none',
    },
    voiceLabelByAgent: {
      myra: AGENT_REGISTRY.myra.voice.voiceDisplayLabel,
      friday: AGENT_REGISTRY.friday.voice.voiceDisplayLabel,
      jarvis: AGENT_REGISTRY.jarvis.voice.voiceDisplayLabel,
      ultron: AGENT_REGISTRY.ultron.voice.voiceDisplayLabel,
      venom: AGENT_REGISTRY.venom.voice.voiceDisplayLabel,
    },
    lastVoiceError: null,
  };
}

function makeEmptyHistories(): Record<AgentId, AgentChatEntry[]> {
  return {
    myra: [],
    friday: [],
    jarvis: [],
    ultron: [],
    venom: [],
  };
}

function makeInitialStatuses(): Record<AgentId, AgentConnectionState> {
  return {
    myra: 'active',
    friday: 'online',
    jarvis: 'online',
    ultron: 'online',
    venom: 'online',
  };
}

function detectTextLanguage(text: string, fallback: DetectedLanguage = 'English'): DetectedLanguage {
  if (/[\u0980-\u09FF]/.test(text)) return 'Bengali';
  if (/[\u0900-\u097F]/.test(text)) return 'Hindi';
  if (
    /\b(dako|dakun|daken|deke\s+ano|deke\s+dao|songjog|kotha\s+bol(?:bo|te|o|un)?|ano|anun|firiy?e\s+dao|call\s+dao|connect\s+koro|koro|dao)\b/i.test(
      text
    )
  ) {
    return 'Bengali';
  }
  if (
    /\b(bulao|bulaiye|bula|karo|karao|karvao|karwao|karni|karna|wapas|lao|le\s+aao|baat|chalu|lagao|jodo|bolo|kaho|milao|kholo|aao)\b/i.test(
      text
    )
  ) {
    return 'Hindi';
  }
  if (/[a-zA-Z]/.test(text)) return 'English';
  return fallback;
}

function loadJsonStorage<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveJsonStorage(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Natural multilingual intent parser (English, Bengali, Hindi/Hinglish)
 * Recognizes natural voice or text commands without requiring rigid exact phrasing.
 */
export function parseNaturalAgentIntent(
  rawText: string,
  currentAgent: AgentId,
  options?: { interim?: boolean }
): ParsedAgentIntent {
  const isInterim = Boolean(options?.interim);
  // Normalize Unicode NFC so decomposed Bengali/Devanagari letters match consistently,
  // and strip zero-width joiners/non-joiners and danda punctuation.
  const text = rawText
    .normalize('NFC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim();
  if (!text) return { kind: 'none' };
  const cleanedText = text.replace(/[।॥]/g, '.').replace(/[’‘]/g, "'");
  const lower = cleanedText.toLowerCase();

  // Build dynamic alias table sorted longest-first for reliable matching across EN, HI & BN
  const aliasPairs: Array<{ id: AgentId; token: string }> = [];
  for (const id of AGENT_ORDER) {
    const def = AGENT_REGISTRY[id];
    for (const a of [...def.englishAliases, ...def.hindiAliases, ...def.bengaliAliases]) {
      const clean = a.normalize('NFC').toLowerCase().trim();
      if (clean && !clean.includes('.')) {
        aliasPairs.push({ id, token: clean });
      }
    }
  }
  aliasPairs.sort((a, b) => b.token.length - a.token.length);

  const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tokenMatches = (source: string, token: string): boolean => {
    if (/^[a-z\s]+$/i.test(token)) {
      // Match whole English word/phrase even when attached to Bengali/Hindi postposition like "JARVIS-কে" or "ULTRONকে"
      const re = new RegExp(`(?:^|[^a-z])${escapeRegex(token)}(?:$|[^a-z])`, 'i');
      return re.test(source);
    }
    return source.includes(token);
  };

  // Strip leading caller address (e.g. "FRIDAY, ...", "MYRA friday ko bulao", "ফ্রাইডে, ...", "मायरा ...")
  const curDef = AGENT_REGISTRY[currentAgent];
  const curTokens = [...curDef.englishAliases, ...curDef.hindiAliases, ...curDef.bengaliAliases]
    .filter((a) => a && !a.includes('.'))
    .map((a) => escapeRegex(a.normalize('NFC').toLowerCase()));
  const leadingPrefix = new RegExp(
    `^(?:hey|hi|hello|yo|ok|okay|please|are|arey|bhai|boss|হ্যালো|হাই|ওকে|এই|শোনো|দয়া\\s*করে|দয়া\\s*করে|हेलो|हाय|ओके|अरे|सुनो|प्लीज|प्लीज़)?[\\s,.:;!?\\-—]*(?:${curTokens.join('|')})[\\s,.:;!?\\-—]+(?:ko\\s+bolo\\s+|ko\\s+|se\\s+)?`,
    'i'
  );
  const strippedLower = lower.replace(leadingPrefix, '').trim();

  const findMentionedTarget = (sourceLower: string): AgentId | null => {
    // 1. Prefer any agent other than the currently active agent
    for (const p of aliasPairs) {
      if (p.id !== currentAgent && tokenMatches(sourceLower, p.token)) {
        return p.id;
      }
    }
    // 2. Fallback: explicit return to MYRA if mentioned
    for (const p of aliasPairs) {
      if (p.id === 'myra' && tokenMatches(sourceLower, p.token)) {
        return p.id;
      }
    }
    return null;
  };

  // Explicit task delegation ("ask ULTRON to...", "tell JARVIS to...", "আল্ট্রনকে বলো...", "JARVIS ko bolo...")
  // Skip partial task delegation during interim transcripts so the user finishes their sentence.
  const taskMatchEn = cleanedText.match(
    /(?:ask|tell|delegate(?:\s+to)?|send\s+(?:a\s+)?task\s+to|have)\s+(myra|friday|jarvis|ultron|venom)\s+(?:to\s+|that\s+)(.+)/i
  );
  if (taskMatchEn) {
    const target = resolveAgentIdFromName(taskMatchEn[1]);
    if (target && target !== currentAgent) {
      const rest = taskMatchEn[2].trim();
      // Treat "tell JARVIS to come online / join / answer / talk to me" as a direct agent call
      if (/^(?:come\s+(?:online|here)|join(?:\s+me)?|answer|speak(?:\s+(?:to|with)\s+me)?|talk(?:\s+(?:to|with)\s+me)?|say\s+hi|hello|wake\s+up|activate|connect)[.!?\s]*$/i.test(rest)) {
        return { kind: target === 'myra' ? 'return_to_myra' : 'call_agent', targetAgent: target };
      }
      if (isInterim) return { kind: 'none' };
      return { kind: 'send_task', targetAgent: target, taskText: rest };
    }
  }
  const taskMatchBn = cleanedText.match(
    /(মাইরা|মায়রা|মায়রা|ফ্রাইডে|জারভিস|জার্ভিস|জারভীস|জার্ভীস|জারবিস|আল্ট্রন|আলট্রন|আলট্রোন|আল্ট্রোন|অল্ট্রন|অলট্রন|উল্ট্রন|উলট্রন|ভেনম|ভেনোম)(?:কে|-কে|\s+কে)\s+বলো\s+(.+)/i
  );
  if (taskMatchBn) {
    const target = resolveAgentIdFromName(taskMatchBn[1]);
    if (target && target !== currentAgent) {
      const rest = taskMatchBn[2].trim();
      if (/^(?:আসতে|অনলাইনে?\s*আসতে|কথা\s*বলতে|জয়েন\s*করতে|চালু\s*হতে|কানেক্ট\s*হতে|হ্যালো\s*বলতে)[.!?\s]*$/i.test(rest)) {
        return { kind: target === 'myra' ? 'return_to_myra' : 'call_agent', targetAgent: target };
      }
      if (isInterim) return { kind: 'none' };
      return { kind: 'send_task', targetAgent: target, taskText: rest };
    }
  }
  const taskMatchHi = cleanedText.match(
    /(myra|friday|jarvis|ultron|venom|मायरा|माइरा|फ्राइडे|फ्रायडे|जार्विस|जारविस|अल्ट्रॉन|अल्ट्रन|वेनम|वैनम)\s+(?:ko|को)\s+(?:bolo|kaho|task\s+do|bhejo|बोलो|कहो|भेजो)\s+(.+)/i
  );
  if (taskMatchHi) {
    const target = resolveAgentIdFromName(taskMatchHi[1]);
    if (target && target !== currentAgent) {
      if (isInterim) return { kind: 'none' };
      return { kind: 'send_task', targetAgent: target, taskText: taskMatchHi[2].trim() };
    }
  }

  // Return to MYRA intents (English / Bengali / Banglish / Hindi Devanagari / Hinglish)
  if (
    currentAgent !== 'myra' &&
    /(return\s+to\s+myra|back\s+to\s+myra|switch\s+back\s+to\s+myra|hand\s+back\s+to\s+myra|bring\s+myra\s+back|call\s+back\s+myra|go\s+back\s+to\s+myra|call\s+myra|activate\s+myra|connect\s+(?:to\s+|with\s+)?myra|switch\s+to\s+myra|মাইরা\s*ফিরে|মাইরার\s*কাছে\s*ফিরে|(?:মাইরা|মায়রা|মায়রা|মিরা|myra)[\s\-]*(?:কে|র\s+সাথে|এর\s+সাথে)?\s*(?:ডাকো|ডাক|ডাকুন|ডেকে\s*আনো|ডেকে\s*দাও|আনো|আনুন|ফিরিয়ে\s*দাও|কানেক্ট|কল|সংযোগ|চালু\s*করো|অন\s*করো)|(?:ডাকো|ডাক|ডাকুন|আনো|কানেক্ট)\s*(?:মাইরা|মায়রা|মায়রা|মিরা|myra)|(?:मायरा|माइरा|मैरा|myra)\s*(?:को|से|पर|पे|का|की)?\s*(?:बुलाओ|बुला|बुलाइए|एक्टिव(?:\s*करो)?|एक्टिवेट(?:\s*करो)?|ऑन\s*करो|चालू\s*करो|स्टार्ट\s*करो|कनेक्ट(?:\s*करो)?|कॉल(?:\s*करो)?|स्विच(?:\s*करो)?|वापस(?:\s*आओ|\s*बुलाओ|\s*लाओ)?|बात\s*(?:कराओ|करवाओ|करनी)|लाओ|ले\s*आओ|खोलो|लगाओ|जोड़ो|मोड\s*ऑन)|(?:बुलाओ|बुला|कनेक्ट|कॉल|वापस\s*लाओ)\s*(?:मायरा|माइरा|मैरा|myra)|(?:myra|maira|mayra|mira)\s*(?:ke|ko|se|pe|par|er\s+sathe|re)?\s*(?:dako|dakun|dak|deke\s+ano|deke\s+dao|ano|anun|connect(?:\s+karo|\s+kar|\s+koro)?|call(?:\s+karo|\s+kar|\s+koro)?|bulao|bula|bulaiye|active(?:\s+karo|\s+kar|\s+mode\s+on)?|activate(?:\s+karo|\s+kar)?|on\s+karo|on\s+kar|chalu\s+karo|start\s+karo|lao|le\s+aao|baat\s+(?:karao|karvao|karwao|karni|karna)|milao|lagao|jodo|kholo|switch\s+karo|wapas(?:\s+aao|\s+bulao|\s+lao)?|pe\s+jao|par\s+jao|mode\s+on)|(?:dako|dakun|ano|bulao|bula|activate|connect|call|lao)\s+(?:myra|maira|mayra|mira)|myra\s+wapas|wapas\s+myra|myra\s+par\s+wapas|myra\s+pe\s+wapas)/i.test(
      lower
    )
  ) {
    return { kind: 'return_to_myra', targetAgent: 'myra' };
  }

  // Reject partial delegation phrasing on interim so "ask friday..." / "friday ko bolo..." waits for final
  if (
    isInterim &&
    /(?:^(?:ask|tell|delegate|have)\s+|\b(?:ko\s+bolo|ko\s+kaho|task\s+do|bhejo)\b|বলো|बोलो|कहो)/i.test(
      strippedLower
    )
  ) {
    return { kind: 'none' };
  }

  // Call / switch / summon / activate verbs (English, Bengali, Banglish, Hindi Devanagari, Hinglish)
  const isCallVerb =
    /\b(call|ring|dial|connect(?:\s+to|\s+with|\s+me\s+(?:to|with))?|switch(?:\s+to)?|summon|activate|active\s+mode|mode\s+on|bring(?:\s+in)?|patch(?:\s+in)?|talk\s+(?:to|with)|speak\s+(?:to|with)|hand\s*(?:over|off)\s+to|transfer\s+to|pass(?:\s+to)?|let\s+me\s+(?:talk|speak)\s+(?:to|with)|want\s+to\s+(?:talk|speak)\s+(?:to|with)|on\s+the\s+line|put\s+.+\s+on|give\s+me|wake(?:\s+up)?|ping|launch|turn\s+on|enable|start|open|get)\b/i.test(
      strippedLower
    ) ||
    /(কল\s*(?:করো|কর|করুন|দাও|দিন|লাগাও)|কল|ডাকো|ডাকুন|ডাকেন|ডাক|ডেকে\s*(?:আনো|দাও|নিয়ে\s*আসো)|কানেক্ট\s*(?:করো|কর|করুন|দাও|করে\s*দাও|করে)?|কানেক্ট|সংযোগ\s*(?:করো|দাও|দিন)|সংযুক্ত\s*(?:করো|করুন|দাও)|যুক্ত\s*করো|যোগাযোগ\s*করো|কথা\s*(?:বলব|বলতে\s*চাই|বলার|বলো|বলুন|বল)|লাইন\s*(?:দাও|এ\s*আনো)|লাইনে\s*আনো|নিয়ে\s*আসো|আনো|আনুন|আন|চালু\s*করো|চালাও|এক্টিভেট|অ্যাক্টিভেট|সুইচ\s*(?:করো|কর|দাও)|সুইচ|বদলাও|ওপেন\s*করো|অন\s*করো|পাঠাও)/i.test(
      strippedLower
    ) ||
    /(बुलाओ|बुलाइए|बुला\s*(?:दो|दे|लो|ले|आओ)|बुला|एक्टिव(?:\s*(?:करो|कर|दो|मोड))?|एक्टिवेट(?:\s*(?:करो|कर))?|ऑन\s*(?:करो|कर|दो)|चालू\s*(?:करो|कर|दो)|स्टार्ट\s*(?:करो|कर|दो)|लाओ|ले\s*आओ|बात\s*(?:कराओ|करवाओ|करनी|करना|करो)|मिलाओ|मिला\s*दो|कनेक्ट(?:\s*(?:करो|कर|दो))?|कॉल(?:\s*(?:करो|कर|दो))?|स्विच(?:\s*(?:करो|कर|दो))?|लगाओ|लगा\s*दो|जोड़ो|खोलो|खोल\s*दो|वापस(?:\s*आओ|\s*बुलाओ|\s*लाओ)?|मोड\s*ऑन|पे\s*जाओ|पर\s*जाओ)/i.test(
      strippedLower
    ) ||
    /\b(dako|dakun|daken|deke\s+ano|deke\s+dao|songjog\s+koro|kotha\s+bol(?:bo|te|o|un)?|line\s+e?\s*ano|call\s+dao|call\s+koro|call\s+karo|call\s+kar|connect\s+koro|connect\s+karo|connect\s+kar|switch\s+koro|switch\s+karo|switch\s+kar|active\s+karo|active\s+kar|active\s+do|active\s+ho|active\s+mode|activate\s+karo|activate\s+kar|on\s+karo|on\s+kar|on\s+koro|chalu\s+karo|chalu\s+kar|chalu\s+koro|start\s+karo|start\s+kar|open\s+karo|kholo|khol\s+do|ko\s+call|ko\s+bulao|ko\s+bula|ko\s+active|ko\s+activate|ko\s+on|ko\s+connect|ko\s+chalu|ko\s+start|ko\s+lao|ko\s+lagao|ko\s+jodo|se\s+baat|baat\s+(?:karao|karvao|karwao|karni|karna|karne)|milao|mila\s+do|lagao|laga\s+do|jodo|jod\s+do|pe\s+jao|par\s+jao|bulao|bulaiye|bula\s*(?:do|de|lo|aao)|anun|ano|lao|le\s+aao|bhej\s*do|wapas)\b/i.test(
      strippedLower
    );

  if (isCallVerb) {
    const target = findMentionedTarget(strippedLower) ?? findMentionedTarget(lower);
    if (target && target !== currentAgent) {
      // Guard against false interim switches on phrases like "friday is..." or "call me on friday"
      if (isInterim && /\b(on|next|last|every|this)\s+friday\b/i.test(strippedLower)) {
        return { kind: 'none' };
      }
      if (target === 'myra' && currentAgent !== 'myra') {
        return { kind: 'return_to_myra', targetAgent: 'myra' };
      }
      return { kind: 'call_agent', targetAgent: target };
    }
  }

  // On interim transcripts, never trigger bare-name shorthand so casual mentions don't falsely switch mid-sentence.
  if (isInterim) {
    return { kind: 'none' };
  }

  // Direct Bengali/Hindi object-call shorthand ("JARVIS-কে", "জারভিসকে", "फ्राइडे को", "friday ko!") or direct name address ("FRIDAY, JARVIS.")
  const directShort = strippedLower
    .replace(/[\s,.:;!?'"()\-—]+$/g, '')
    .replace(/^(?:hey|hi|hello|yo|ok|okay|please|হ্যালো|হাই|ওকে|हेलो|हाय|ओके)[\s,.:;!\-—]+/i, '')
    .replace(/[\s\-]*(?:কে|ke|को|ko)$/i, '')
    .trim();
  if (directShort) {
    const exactMatch = aliasPairs.find((p) => p.token === directShort);
    if (exactMatch && exactMatch.id !== currentAgent) {
      return {
        kind: exactMatch.id === 'myra' && currentAgent !== 'myra' ? 'return_to_myra' : 'call_agent',
        targetAgent: exactMatch.id,
      };
    }
  }

  return { kind: 'none' };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export class MultiAgentOrchestrator {
  private host: OrchestratorHostCallbacks;
  private activeAgentManager = new ActiveAgentManager();
  private listeners = new Set<(snap: MultiAgentSnapshot) => void>();
  private recentAutoCalls: Array<{ from: AgentId; to: AgentId; at: number }> = [];
  private snapshot: MultiAgentSnapshot;
  private switchClearTimer: number | null = null;
  private activeChatAbortController: AbortController | null = null;
  private activeChatDedupKey: string | null = null;
  private lastChatSentAt = 0;

  constructor(host: OrchestratorHostCallbacks) {
    this.host = host;
    const savedHistories = loadJsonStorage<Partial<Record<AgentId, AgentChatEntry[]>>>(
      HISTORIES_STORAGE_KEY,
      {}
    );
    const mergedHistories = makeEmptyHistories();
    for (const id of AGENT_ORDER) {
      if (Array.isArray(savedHistories[id])) {
        mergedHistories[id] = savedHistories[id]!.slice(-MAX_HISTORY_PER_AGENT);
      }
    }

    this.snapshot = {
      activeAgent: 'myra',
      statuses: makeInitialStatuses(),
      histories: mergedHistories,
      messages: loadJsonStorage<AgentMessage[]>(MESSAGES_STORAGE_KEY, []).slice(-MAX_MESSAGES),
      tasks: loadJsonStorage<AgentTask[]>(TASKS_STORAGE_KEY, []).slice(-MAX_TASKS),
      activeCall: null,
      switchOverlay: null,
      pendingConfirmation: null,
      callDepth: 0,
      maxCallDepth: MAX_CALL_DEPTH,
      loopGuardTriggered: false,
      busyAgent: null,
      speakingAgent: null,
      voiceState: makeDefaultVoiceState(),
      lastError: null,
      laptopInfo: null,
    };

    // Synchronize centralized ActiveAgentManager changes to VoiceManager, LiveSession, and mic routing
    this.activeAgentManager.subscribe((event) => {
      this.host.onActiveAgentChanged?.(event.activeAgent, event.previousAgent);
    });
  }

  getActiveAgent(): AgentId {
    return this.activeAgentManager.getActiveAgent();
  }

  setActiveAgent(agentId: AgentId, reason?: string): AgentId {
    this.host.stopPreviousAgentSpeech?.();
    this.host.cancelPendingSpeech?.();
    this.host.stopAllSpeech?.();
    const next = this.activeAgentManager.setActiveAgent(agentId, reason);
    this.host.loadAgentVoice?.(next);
    return next;
  }

  setVoiceState(voiceState: VoiceManagerSnapshot): void {
    this.emit({
      voiceState,
      speakingAgent: voiceState.speakingAgent,
    });
  }

  stopSpeech(): void {
    this.host.stopPreviousAgentSpeech?.();
    this.host.cancelPendingSpeech?.();
    this.host.stopAllSpeech?.();
    this.emit({ speakingAgent: null });
  }

  clearVoiceError(agentId?: AgentId): void {
    this.host.clearVoiceError?.(agentId);
  }

  async testAgentVoice(agentId: AgentId): Promise<{ ok: boolean; error?: string }> {
    const preferred = this.host.getPreferredLanguage();
    const language: DetectedLanguage =
      preferred === 'bn' ? 'Bengali' : preferred === 'hi' ? 'Hindi' : 'English';
    if (this.snapshot.activeAgent !== agentId) {
      return {
        ok: false,
        error: `Switch to ${AGENT_REGISTRY[agentId].name} first so ${AGENT_REGISTRY[agentId].name} owns the voice channel.`,
      };
    }
    if (this.host.testAgentVoice) {
      return this.host.testAgentVoice(agentId, language);
    }
    const def = AGENT_REGISTRY[agentId];
    const line = language === 'Bengali' ? def.onlineGreetingBn : def.onlineGreetingEn;
    await this.host.speakAsAgent(agentId, line, language, 'confident');
    return { ok: true };
  }

  getActiveAgentManager(): ActiveAgentManager {
    return this.activeAgentManager;
  }

  subscribe(listener: (snap: MultiAgentSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): MultiAgentSnapshot {
    return this.snapshot;
  }

  private emit(partial: Partial<MultiAgentSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...partial };
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  private setAgentStatus(agentId: AgentId, status: AgentConnectionState): void {
    this.emit({
      statuses: {
        ...this.snapshot.statuses,
        [agentId]: status,
      },
    });
  }

  private appendHistory(entry: AgentChatEntry): void {
    const prevList = this.snapshot.histories[entry.agentId] ?? [];
    const nextList = [...prevList, entry].slice(-MAX_HISTORY_PER_AGENT);
    const nextHistories = {
      ...this.snapshot.histories,
      [entry.agentId]: nextList,
    };
    saveJsonStorage(HISTORIES_STORAGE_KEY, nextHistories);
    this.emit({ histories: nextHistories });
  }

  private persistMessages(nextMessages: AgentMessage[]): void {
    const trimmed = nextMessages.slice(-MAX_MESSAGES);
    saveJsonStorage(MESSAGES_STORAGE_KEY, trimmed);
    this.emit({ messages: trimmed });
  }

  private persistTasks(nextTasks: AgentTask[]): void {
    const trimmed = nextTasks.slice(-MAX_TASKS);
    saveJsonStorage(TASKS_STORAGE_KEY, trimmed);
    this.emit({ tasks: trimmed });
  }

  private checkLoopGuard(from: AgentId, to: AgentId, isUserInitiated: boolean): string | null {
    if (from === to) {
      return `${AGENT_REGISTRY[from].name} is already active.`;
    }
    if (isUserInitiated) {
      // User-triggered call resets auto-depth cleanly
      this.emit({ callDepth: 0, loopGuardTriggered: false });
      return null;
    }

    const now = Date.now();
    this.recentAutoCalls = this.recentAutoCalls.filter((c) => now - c.at < 8000);

    if (this.snapshot.callDepth >= MAX_CALL_DEPTH) {
      this.emit({ loopGuardTriggered: true });
      return `Loop guard stopped automatic handoff after ${MAX_CALL_DEPTH} chained calls.`;
    }

    const pingPong = this.recentAutoCalls.some(
      (c) => (c.from === to && c.to === from) || (c.from === from && c.to === to)
    );
    if (pingPong) {
      this.emit({ loopGuardTriggered: true });
      return `Loop guard prevented repeated ${AGENT_REGISTRY[from].name} ↔ ${AGENT_REGISTRY[to].name} cycle.`;
    }

    this.recentAutoCalls.push({ from, to, at: now });
    return null;
  }

  /**
   * Records an agent-to-agent message into the shared Communication Panel log.
   */
  receive_message(
    from: AgentId,
    to: AgentId | 'user',
    text: string,
    kind: AgentMessage['kind'] = 'chat',
    taskId?: string
  ): AgentMessage {
    const msg: AgentMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      from,
      to,
      text: text.trim(),
      kind,
      taskId,
      timestamp: Date.now(),
    };
    this.persistMessages([...this.snapshot.messages, msg]);
    return msg;
  }

  private showSwitchOverlay(
    from: AgentId,
    to: AgentId,
    message: string,
    durationMs = 2100
  ): void {
    if (this.switchClearTimer !== null) {
      window.clearTimeout(this.switchClearTimer);
      this.switchClearTimer = null;
    }
    this.emit({
      switchOverlay: {
        active: true,
        from,
        to,
        message,
        startedAt: Date.now(),
      },
    });
    this.switchClearTimer = window.setTimeout(() => {
      this.emit({ switchOverlay: null });
      this.switchClearTimer = null;
    }, durationMs);
  }

  private abortPendingChatRequest(): void {
    if (this.activeChatAbortController) {
      try {
        this.activeChatAbortController.abort();
      } catch {
        // Ignore abort errors
      }
      this.activeChatAbortController = null;
    }
  }

  private buildPermittedHandoffContext(fromId: AgentId, targetId: AgentId): string {
    // Strictly share only the latest non-private conversation turn label; NEVER leak isolated private brain memory.
    const callerHistory = this.snapshot.histories[fromId] ?? [];
    const lastUserMsg = [...callerHistory]
      .reverse()
      .find((entry) => entry.role === 'user' && entry.text.trim().length > 0);
    if (!lastUserMsg) {
      return `Handover from ${AGENT_REGISTRY[fromId].name} to ${AGENT_REGISTRY[targetId].name}`;
    }
    const snippet = lastUserMsg.text.trim().slice(0, 140);
    return `Handover from ${AGENT_REGISTRY[fromId].name}: "${snippet}"`;
  }

  /**
   * Central Agent-to-Agent Voice Handoff Entry Point:
   *   `callAgent("ULTRON", "JARVIS")`
   * Accepts canonical IDs ('MYRA'..'VENOM' or 'myra'..'venom') and aliases.
   * Guarantees immediate silence of caller, abort of stuck THINKING requests,
   * exclusive voice ownership transfer, target interface + session activation,
   * target voice loading, mic restart, permitted context handoff, and timeout safety.
   */
  async callAgent(
    targetAgent: AgentId | string,
    callerAgent?: AgentId | string,
    options?: {
      reason?: string;
      language?: DetectedLanguage;
      isUserInitiated?: boolean;
      speak?: boolean;
      immediateSwitch?: boolean;
    }
  ): Promise<{ ok: boolean; error?: string; activeAgent: AgentId }> {
    const resolvedTarget = resolveCanonicalAgentId(targetAgent);
    if (!resolvedTarget) {
      const errMsg = `Unknown target agent "${String(targetAgent)}". Valid IDs: MYRA, FRIDAY, JARVIS, ULTRON, VENOM.`;
      this.emit({ busyAgent: null, lastError: errMsg });
      return { ok: false, error: errMsg, activeAgent: this.snapshot.activeAgent };
    }
    const resolvedCaller =
      resolveCanonicalAgentId(callerAgent) ?? this.activeAgentManager.getActiveAgent();

    console.info('[AgentHandover]', {
      callerAgent: resolvedCaller.toUpperCase(),
      targetAgent: resolvedTarget.toUpperCase(),
      status: 'callAgent_invoked',
      reason: options?.reason ?? '',
    });

    return this.call_agent(resolvedTarget, {
      ...options,
      fromId: resolvedCaller,
    });
  }

  /**
   * Core Agent-to-Agent Voice Handoff (kept compatible with existing callers).
   */
  async call_agent(
    targetId: AgentId,
    options?: {
      fromId?: AgentId;
      reason?: string;
      language?: DetectedLanguage;
      isUserInitiated?: boolean;
      speak?: boolean;
      immediateSwitch?: boolean;
    }
  ): Promise<{ ok: boolean; error?: string; activeAgent: AgentId }> {
    const isUserInitiated = options?.isUserInitiated !== false;
    const immediateSwitch = Boolean(options?.immediateSwitch);

    // Prevent duplicate activation from rapid double-click / double-tap
    if (
      isUserInitiated &&
      this.activeAgentManager.isDuplicateActivation(targetId, 380)
    ) {
      return { ok: true, activeAgent: this.snapshot.activeAgent };
    }

    const fromId = options?.fromId ?? this.activeAgentManager.getActiveAgent();
    const speak = options?.speak !== false;

    // Immediately abort any pending LLM THINKING request from the previous agent so it never stalls or overrides handover
    this.abortPendingChatRequest();

    // Prevent unnecessary self-activation when target is already active and settled
    if (
      targetId === this.activeAgentManager.getActiveAgent() &&
      !this.activeAgentManager.isHandoverInProgress()
    ) {
      if (this.snapshot.busyAgent !== null) {
        this.emit({ busyAgent: null });
      }
      this.setAgentStatus(targetId, 'active');
      return { ok: true, activeAgent: targetId };
    }

    // Allow user single-click & voice-command switching cleanly even if previous handover is mid-flight
    if (!isUserInitiated) {
      const guardError = this.checkLoopGuard(fromId, targetId, false);
      if (guardError) {
        console.warn('[AgentHandover]', {
          callerAgent: fromId.toUpperCase(),
          targetAgent: targetId.toUpperCase(),
          status: 'blocked_by_loop_guard',
          error: guardError,
        });
        this.emit({ busyAgent: null, lastError: guardError });
        this.setAgentStatus(this.snapshot.activeAgent, 'active');
        return { ok: false, error: guardError, activeAgent: this.snapshot.activeAgent };
      }
    } else {
      this.emit({ callDepth: 0, loopGuardTriggered: false, busyAgent: null });
    }

    // Clear any stale thinking state on caller immediately before handing over
    const resetStatuses = { ...this.snapshot.statuses };
    for (const id of AGENT_ORDER) {
      if (resetStatuses[id] === 'thinking' || resetStatuses[id] === 'calling') {
        resetStatuses[id] = id === fromId ? 'online' : resetStatuses[id];
      }
    }
    this.emit({ busyAgent: null, speakingAgent: null, statuses: resetStatuses });

    const fromDef = AGENT_REGISTRY[fromId];
    const targetDef = AGENT_REGISTRY[targetId];
    const preferred = this.host.getPreferredLanguage();
    const language: DetectedLanguage =
      options?.language ??
      (preferred === 'bn' ? 'Bengali' : preferred === 'hi' ? 'Hindi' : 'English');

    const connectingText =
      language === 'Bengali'
        ? fromDef.connectingTemplateBn(targetDef.name)
        : language === 'Hindi'
          ? fromDef.connectingTemplateHi(targetDef.name)
          : fromDef.connectingTemplateEn(targetDef.name);
    const greetingText =
      language === 'Bengali'
        ? targetDef.onlineGreetingBn
        : language === 'Hindi'
          ? targetDef.onlineGreetingHi
          : targetDef.onlineGreetingEn;

    const nextDepth = isUserInitiated ? 0 : this.snapshot.callDepth + 1;
    const nextStatuses = { ...this.snapshot.statuses };
    nextStatuses[fromId] = immediateSwitch ? 'online' : 'calling';
    nextStatuses[targetId] = immediateSwitch ? 'active' : 'calling';

    this.emit({
      statuses: nextStatuses,
      callDepth: nextDepth,
      lastError: null,
      activeCall: {
        from: fromId,
        to: targetId,
        status: immediateSwitch ? 'connected' : 'connecting',
        reason: options?.reason || `Voice call from ${fromDef.name}`,
        startedAt: Date.now(),
      },
      laptopInfo: this.host.getLaptopSystemInfo(),
    });

    this.receive_message(fromId, targetId, connectingText, 'call');
    this.appendHistory({
      id: `${Date.now()}-handoff-${Math.random().toString(36).slice(2, 6)}`,
      agentId: fromId,
      role: 'handoff',
      fromAgent: fromId,
      toAgent: targetId,
      text: connectingText,
      language,
      timestamp: Date.now(),
    });

    this.showSwitchOverlay(
      fromId,
      targetId,
      immediateSwitch ? greetingText : connectingText,
      immediateSwitch ? 850 : 2100
    );

    const handoffReason = options?.reason || this.buildPermittedHandoffContext(fromId, targetId);
    let handoverResult: {
      ok: boolean;
      activeAgent: AgentId;
      cancelled?: boolean;
      targetAgentInitialized?: boolean;
      voiceLoaded?: boolean;
      microphoneConnected?: boolean;
      handoverCompleted?: boolean;
      error?: string;
    } = {
      ok: false,
      activeAgent: this.snapshot.activeAgent,
    };

    let handoverTimeoutId: number | null = null;
    try {
      handoverResult = await Promise.race([
        this.activeAgentManager.performHandover({
          fromId,
          targetId,
          language,
          reason: handoffReason,
          speak,
          immediateSwitch: true,
          connectingText,
          greetingText,
          stopAllSpeech: () => {
            this.host.stopPreviousAgentSpeech?.();
            this.host.cancelPendingSpeech?.();
            this.host.stopAllSpeech?.();
          },
          loadAgentVoice: (aid) => {
            const loaded = this.host.loadAgentVoice?.(aid);
            return loaded !== false;
          },
          speakAs: async (aid, line, lang) => {
            // Double-check ownership before asking host to speak
            if (this.snapshot.activeAgent !== aid || this.activeAgentManager.getActiveAgent() !== aid) {
              return;
            }
            this.emit({ speakingAgent: aid });
            this.setAgentStatus(aid, 'speaking');
            try {
              await this.host.speakAsAgent(aid, line, lang, aid === targetId ? 'happy' : 'confident');
            } finally {
              if (this.snapshot.speakingAgent === aid) {
                this.emit({ speakingAgent: null });
              }
              this.setAgentStatus(aid, this.snapshot.activeAgent === aid ? 'active' : 'online');
            }
          },
          onRestoreMyraVoice: () => {
            this.host.restoreMyraVoice?.();
          },
          onActivated: (aid) => {
            const connectedStatuses = { ...this.snapshot.statuses };
            for (const id of AGENT_ORDER) {
              connectedStatuses[id] = id === aid ? 'active' : 'online';
            }
            this.emit({
              activeAgent: aid,
              statuses: connectedStatuses,
              busyAgent: null,
              speakingAgent: null,
              voiceState: {
                ...this.snapshot.voiceState,
                activeVoiceLabel:
                  this.snapshot.voiceState.voiceLabelByAgent[aid] ||
                  AGENT_REGISTRY[aid].voice.voiceDisplayLabel,
              },
              activeCall: {
                from: fromId,
                to: aid,
                status: 'connected',
                reason: handoffReason,
                startedAt: Date.now(),
              },
            });

            this.receive_message(aid, fromId, greetingText, 'handoff');
            this.appendHistory({
              id: `${Date.now()}-online-${Math.random().toString(36).slice(2, 6)}`,
              agentId: aid,
              role: 'agent',
              fromAgent: aid,
              toAgent: fromId,
              text: greetingText,
              language,
              timestamp: Date.now(),
            });

            // Re-sync microphone immediately on activation instead of waiting for greeting TTS
            const micResult = this.host.onEnsureMicListening?.();
            return micResult !== false;
          },
        }),
        new Promise<{
          ok: boolean;
          activeAgent: AgentId;
          handoverCompleted: boolean;
          error: string;
        }>((resolve) => {
          handoverTimeoutId = window.setTimeout(() => {
            handoverTimeoutId = null;
            this.activeAgentManager.cancelActiveHandover();
            const errText = `Handover from ${fromDef.name} to ${targetDef.name} timed out after 10s.`;
            resolve({
              ok: this.activeAgentManager.getActiveAgent() === targetId,
              activeAgent: this.activeAgentManager.getActiveAgent(),
              handoverCompleted: this.activeAgentManager.getActiveAgent() === targetId,
              error: errText,
            });
          }, 10000);
        }),
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : `Failed to activate ${targetDef.name}.`;
      handoverResult = {
        ok: false,
        activeAgent: this.activeAgentManager.getActiveAgent(),
        handoverCompleted: false,
        error: msg,
      };
    } finally {
      // CRITICAL: always clear the 10s handover timer so it never fires later and cancels a future JARVIS -> ULTRON call!
      if (handoverTimeoutId !== null) {
        window.clearTimeout(handoverTimeoutId);
        handoverTimeoutId = null;
      }
      // Never leave caller or target stuck in THINKING/CALLING after handover
      const settledActive = this.activeAgentManager.getActiveAgent();
      const cleanStatuses = { ...this.snapshot.statuses };
      for (const id of AGENT_ORDER) {
        if (cleanStatuses[id] === 'thinking' || cleanStatuses[id] === 'calling') {
          cleanStatuses[id] = id === settledActive ? 'active' : 'online';
        }
      }
      if (this.snapshot.busyAgent !== null || cleanStatuses[settledActive] !== 'active') {
        cleanStatuses[settledActive] = 'active';
      }
      const micReady = this.host.onEnsureMicListening?.();
      this.emit({
        busyAgent: null,
        statuses: cleanStatuses,
        ...(handoverResult.error && !handoverResult.cancelled ? { lastError: handoverResult.error } : {}),
      });
      console.info('[AgentHandoverDebug]', {
        stage: 'orchestrator_settled',
        callerAgent: fromId.toUpperCase(),
        recognizedCommand: handoffReason,
        targetAgent: targetId.toUpperCase(),
        callAgentStarted: true,
        targetAgentInitialized: handoverResult.targetAgentInitialized ?? settledActive === targetId,
        voiceLoaded: handoverResult.voiceLoaded ?? false,
        microphoneConnected: handoverResult.microphoneConnected ?? micReady !== false,
        handoverCompleted: handoverResult.handoverCompleted ?? handoverResult.ok,
        handoverError: handoverResult.error ?? null,
      });
    }

    // Settle call banner smoothly after handshake
    window.setTimeout(() => {
      if (
        this.snapshot.activeCall &&
        this.snapshot.activeCall.from === fromId &&
        this.snapshot.activeCall.to === targetId
      ) {
        this.emit({ activeCall: null });
      }
    }, 3200);

    return {
      ok: handoverResult.ok,
      activeAgent: this.snapshot.activeAgent,
      ...(handoverResult.error ? { error: handoverResult.error } : {}),
    };
  }

  /**
   * Returns active control cleanly back to MYRA with an optional task summary.
   */
  async return_to_myra(options?: {
    summary?: string;
    language?: DetectedLanguage;
    speak?: boolean;
    immediateSwitch?: boolean;
  }): Promise<{ ok: boolean; activeAgent: AgentId }> {
    const immediateSwitch = Boolean(options?.immediateSwitch);

    if (this.activeAgentManager.isDuplicateActivation('myra', 380)) {
      return { ok: true, activeAgent: 'myra' };
    }

    const fromId = this.snapshot.activeAgent;
    this.abortPendingChatRequest();
    if (fromId === 'myra' && !this.activeAgentManager.isHandoverInProgress()) {
      return { ok: true, activeAgent: 'myra' };
    }
    const preferred = this.host.getPreferredLanguage();
    const language: DetectedLanguage =
      options?.language ??
      (preferred === 'bn' ? 'Bengali' : preferred === 'hi' ? 'Hindi' : 'English');

    const handoffLine =
      language === 'Bengali'
        ? options?.summary
          ? `মাইরাকে কন্ট্রোল ফিরিয়ে দিচ্ছি। সারসংক্ষেপ: ${options.summary}`
          : 'মাইরাকে কন্ট্রোল ফিরিয়ে দিচ্ছি।'
        : language === 'Hindi'
          ? options?.summary
            ? `मायरा को कंट्रोल वापस दे रहा हूँ। सारांश: ${options.summary}`
            : 'मायरा को कंट्रोल वापस दे रहा हूँ।'
          : options?.summary
            ? `Returning control to MYRA. Summary: ${options.summary}`
            : 'Returning control to MYRA.';

    this.receive_message(fromId, 'myra', handoffLine, 'return');
    this.emit({
      activeCall: {
        from: fromId,
        to: 'myra',
        status: 'returning',
        reason: options?.summary || 'Returning control to MYRA',
        startedAt: Date.now(),
      },
      callDepth: 0,
      loopGuardTriggered: false,
    });

    this.showSwitchOverlay(
      fromId,
      'myra',
      immediateSwitch ? 'MYRA is active.' : handoffLine,
      immediateSwitch ? 750 : 2100
    );

    const myraLine =
      language === 'Bengali'
        ? AGENT_REGISTRY.myra.onlineGreetingBn
        : language === 'Hindi'
          ? AGENT_REGISTRY.myra.onlineGreetingHi
          : AGENT_REGISTRY.myra.onlineGreetingEn;

    await this.activeAgentManager.performHandover({
      fromId,
      targetId: 'myra',
      language,
      reason: options?.summary || 'Returning control to MYRA',
      speak: options?.speak !== false,
      immediateSwitch: true,
      connectingText: handoffLine,
      greetingText: myraLine,
      stopAllSpeech: () => {
        this.host.stopPreviousAgentSpeech?.();
        this.host.cancelPendingSpeech?.();
        this.host.stopAllSpeech?.();
      },
      loadAgentVoice: (aid) => {
        this.host.loadAgentVoice?.(aid);
      },
      speakAs: async (aid, line, lang) => {
        if (this.snapshot.activeAgent !== aid || this.activeAgentManager.getActiveAgent() !== aid) {
          return;
        }
        this.emit({ speakingAgent: aid });
        await this.host.speakAsAgent(aid, line, lang, aid === 'myra' ? 'caring' : 'calm');
        if (this.snapshot.speakingAgent === aid) {
          this.emit({ speakingAgent: null });
        }
      },
      onRestoreMyraVoice: () => {
        this.host.restoreMyraVoice?.();
      },
      onActivated: () => {
        const nextStatuses = makeInitialStatuses();
        nextStatuses.myra = 'active';
        this.emit({
          activeAgent: 'myra',
          statuses: nextStatuses,
          busyAgent: null,
          voiceState: {
            ...this.snapshot.voiceState,
            activeVoiceLabel:
              this.snapshot.voiceState.voiceLabelByAgent.myra ||
              AGENT_REGISTRY.myra.voice.voiceDisplayLabel,
          },
        });

        this.appendHistory({
          id: `${Date.now()}-myra-return`,
          agentId: 'myra',
          role: 'agent',
          fromAgent: 'myra',
          text: myraLine,
          language,
          timestamp: Date.now(),
        });

        // Re-sync microphone immediately on return to MYRA
        this.host.onEnsureMicListening?.();
      },
    });

    window.setTimeout(() => {
      if (this.snapshot.activeCall?.to === 'myra') {
        this.emit({ activeCall: null });
      }
    }, 2800);

    return { ok: true, activeAgent: this.snapshot.activeAgent };
  }

  /**
   * Asynchronous Agent-to-Agent Task Dispatch with Loop Protection & Backend AI execution.
   */
  async send_task(
    from: AgentId,
    to: AgentId,
    title: string,
    detail: string,
    options?: {
      language?: DetectedLanguage;
      switchToTarget?: boolean;
      speakResult?: boolean;
      isUserInitiated?: boolean;
    }
  ): Promise<AgentTask> {
    const taskId = `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const preferred = this.host.getPreferredLanguage();
    const language: DetectedLanguage =
      options?.language ??
      detectTextLanguage(
        detail,
        preferred === 'bn' ? 'Bengali' : preferred === 'hi' ? 'Hindi' : 'English'
      );

    const task: AgentTask = {
      id: taskId,
      from,
      to,
      title: title.trim() || `Task for ${AGENT_REGISTRY[to].name}`,
      detail: detail.trim(),
      status: 'queued',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    this.persistTasks([task, ...this.snapshot.tasks]);
    this.receive_message(from, to, `[TASK] ${task.title}: ${task.detail}`, 'task', taskId);

    const guardError = this.checkLoopGuard(from, to, options?.isUserInitiated === true);
    if (guardError) {
      return this.updateTask(taskId, { status: 'failed', error: guardError });
    }

    if (options?.switchToTarget) {
      await this.call_agent(to, {
        fromId: from,
        reason: task.title,
        language,
        isUserInitiated: options?.isUserInitiated === true,
        speak: false,
      });
    }

    this.updateTask(taskId, { status: 'running' });
    this.setAgentStatus(to, 'executing');

    try {
      const response = await this.invokeAgentBackend(to, detail, language, {
        fromAgent: from,
        isTask: true,
      });
      const resultText = response.reply;

      this.appendHistory({
        id: `${Date.now()}-taskres-${Math.random().toString(36).slice(2, 6)}`,
        agentId: to,
        role: 'agent',
        fromAgent: to,
        toAgent: from,
        text: resultText,
        language: response.detectedLanguage,
        timestamp: Date.now(),
        taskId,
      });
      this.receive_message(to, from, resultText, 'result', taskId);

      // Handle authorized tool action if requested
      if (response.toolAction && response.toolAction.type !== 'none') {
        if (response.toolAction.sensitive || SENSITIVE_AGENT_TOOLS.has(response.toolAction.type)) {
          this.updateTask(taskId, {
            status: 'awaiting_confirmation',
            result: resultText,
          });
          this.emit({
            pendingConfirmation: {
              id: `conf-${Date.now()}`,
              agentId: to,
              action: response.toolAction,
              reason: `Task "${task.title}" requested ${response.toolAction.label}`,
              createdAt: Date.now(),
            },
          });
        } else {
          const toolRes = await this.host.executeToolAction(response.toolAction);
          const merged = `${resultText}\n${toolRes.summary}`;
          this.updateTask(taskId, {
            status: toolRes.ok ? 'completed' : 'failed',
            result: merged,
            ...(toolRes.ok ? {} : { error: toolRes.summary }),
          });
        }
      } else {
        this.updateTask(taskId, { status: 'completed', result: resultText });
      }

      // Only speak task result if this agent currently owns voice control!
      if (options?.speakResult && this.snapshot.activeAgent === to) {
        this.setAgentStatus(to, 'speaking');
        this.emit({ speakingAgent: to });
        await this.host.speakAsAgent(to, resultText, response.detectedLanguage, response.emotion);
        if (this.snapshot.speakingAgent === to) {
          this.emit({ speakingAgent: null });
        }
      }
      this.setAgentStatus(to, this.snapshot.activeAgent === to ? 'active' : 'online');
      return this.snapshot.tasks.find((t) => t.id === taskId) ?? task;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Agent task failed';
      this.setAgentStatus(to, this.snapshot.activeAgent === to ? 'active' : 'online');
      return this.updateTask(taskId, { status: 'failed', error: msg });
    }
  }

  private updateTask(taskId: string, partial: Partial<AgentTask>): AgentTask {
    let updated: AgentTask | null = null;
    const next = this.snapshot.tasks.map((t) => {
      if (t.id === taskId) {
        updated = { ...t, ...partial, updatedAt: Date.now() };
        return updated;
      }
      return t;
    });
    this.persistTasks(next);
    return updated ?? next[0];
  }

  /**
   * Sends a user message/voice command to the specified (or active) specialist agent.
   * Automatically handles natural agent-calling, task delegation, sensitive confirmations, and return to MYRA.
   */
  async sendMessageToAgent(
    rawText: string,
    targetAgentId?: AgentId
  ): Promise<{ handledAsCommand: boolean; reply?: string }> {
    const text = rawText.trim();
    if (!text) return { handledAsCommand: false };

    const agentId = targetAgentId ?? this.snapshot.activeAgent;
    const language = detectTextLanguage(
      text,
      this.host.getPreferredLanguage() === 'bn'
        ? 'Bengali'
        : this.host.getPreferredLanguage() === 'hi'
          ? 'Hindi'
          : 'English'
    );

    // 1. Check natural voice/text inter-agent routing intent first (NEVER send calling commands to AI chat!)
    const cycleStart = Date.now();
    const brainLangForCycle: 'English' | 'Bengali' | 'Hindi' =
      language === 'Bengali' || language === 'Hindi' ? language : 'English';
    const perception = runPerception(text, { fallbackLanguage: brainLangForCycle });
    const attention = runAttention(perception);
    brainClient.emitCognitiveEvent({
      agentId,
      moduleId: 'perception',
      state: 'completed',
      label: `Parsed ${perception.modality} input (${perception.language})`,
      timestamp: Date.now(),
    });
    brainClient.emitCognitiveEvent({
      agentId,
      moduleId: 'attention',
      state: 'completed',
      label: `Priority: ${attention.priority} (${attention.score}/100)`,
      timestamp: Date.now(),
    });

    const intent = parseNaturalAgentIntent(text, agentId);
    console.info('[AgentCommandRouter]', {
      callerAgent: agentId.toUpperCase(),
      text,
      intent: intent.kind,
      targetAgent: intent.targetAgent ? intent.targetAgent.toUpperCase() : null,
    });
    if (intent.kind === 'return_to_myra') {
      brainClient.emitCognitiveEvent({
        agentId,
        moduleId: 'decision',
        state: 'completed',
        label: 'Direct handover to MYRA',
        timestamp: Date.now(),
      });
      void brainClient.appendCognitiveTrace(
        agentId,
        buildCognitiveTracePayload({
          agentId,
          perception,
          attention,
          retrievedMemoryIds: [],
          workingMemoryCount: 0,
          laptopConnected: this.host.isLaptopConnected(),
          decisionOutcome: 'handed_over',
          decisionReason: 'Matched direct return-to-MYRA command; bypassed LLM chat.',
          durationMs: Date.now() - cycleStart,
        })
      );
      this.appendHistory({
        id: `${Date.now()}-u`,
        agentId,
        role: 'user',
        text,
        language,
        timestamp: Date.now(),
      });
      await this.return_to_myra({ language, speak: true });
      this.host.onEnsureMicListening?.();
      return { handledAsCommand: true };
    }
    if (intent.kind === 'call_agent' && intent.targetAgent) {
      brainClient.emitCognitiveEvent({
        agentId,
        moduleId: 'decision',
        state: 'completed',
        label: `Direct handover to ${intent.targetAgent.toUpperCase()}`,
        timestamp: Date.now(),
      });
      void brainClient.appendCognitiveTrace(
        agentId,
        buildCognitiveTracePayload({
          agentId,
          perception,
          attention,
          retrievedMemoryIds: [],
          workingMemoryCount: 0,
          laptopConnected: this.host.isLaptopConnected(),
          decisionOutcome: 'handed_over',
          decisionReason: `Matched direct callAgent(${intent.targetAgent.toUpperCase()}) command; bypassed LLM chat.`,
          durationMs: Date.now() - cycleStart,
        })
      );
      this.appendHistory({
        id: `${Date.now()}-u`,
        agentId,
        role: 'user',
        text,
        language,
        timestamp: Date.now(),
      });
      const res = await this.callAgent(intent.targetAgent, agentId, {
        reason: text,
        language,
        isUserInitiated: true,
        speak: true,
      });
      if (!res.ok && res.error) {
        this.emit({ lastError: res.error });
      }
      return { handledAsCommand: true };
    }
    if (intent.kind === 'send_task' && intent.targetAgent && intent.taskText) {
      this.appendHistory({
        id: `${Date.now()}-u`,
        agentId,
        role: 'user',
        text,
        language,
        timestamp: Date.now(),
      });
      const task = await this.send_task(
        agentId,
        intent.targetAgent,
        intent.taskText.slice(0, 60),
        intent.taskText,
        {
          language,
          switchToTarget: true,
          speakResult: true,
          isUserInitiated: true,
        }
      );
      return { handledAsCommand: true, reply: task.result || task.error };
    }

    // 2. Normal conversation with active agent (with duplicate-send prevention across retrieval & retries)
    const chatDedupKey = `${agentId}:${text.toLowerCase().slice(0, 160)}`;
    if (
      (this.activeChatAbortController || this.snapshot.busyAgent === agentId) &&
      this.activeChatDedupKey === chatDedupKey &&
      Date.now() - this.lastChatSentAt < 8000
    ) {
      console.info('[AgentCommandRouter]', {
        callerAgent: agentId.toUpperCase(),
        status: 'duplicate_chat_suppressed',
        text: text.slice(0, 60),
      });
      return { handledAsCommand: true };
    }
    this.activeChatDedupKey = chatDedupKey;
    this.lastChatSentAt = Date.now();

    this.appendHistory({
      id: `${Date.now()}-u-${Math.random().toString(36).slice(2, 6)}`,
      agentId,
      role: 'user',
      text,
      language,
      timestamp: Date.now(),
    });
    this.emit({ busyAgent: agentId, lastError: null, laptopInfo: this.host.getLaptopSystemInfo() });
    this.setAgentStatus(agentId, 'thinking');

    const requestHandoverGen = this.activeAgentManager.getHandoverGeneration();

    try {
      const response = await this.invokeAgentBackend(agentId, text, language, {
        isTask: false,
        attentionNote: `${attention.priority} (${attention.score}/100): ${attention.rationale}`,
        expectedHandoverGen: requestHandoverGen,
      });

      // Backend deterministic router safety net: execute direct handover if matched server-side
      if (response.handoverCommand) {
        if (this.snapshot.busyAgent === agentId) {
          this.emit({ busyAgent: null });
        }
        await this.callAgent(
          response.handoverCommand.targetAgent,
          response.handoverCommand.callerAgent,
          { reason: text, language, isUserInitiated: true, speak: true }
        );
        return { handledAsCommand: true };
      }

      const reply = response.reply;

      // Record genuine cognitive trace & emit completion events
      const decisionOutcome = response.toolAction && response.toolAction.type !== 'none'
        ? response.toolAction.sensitive || SENSITIVE_AGENT_TOOLS.has(response.toolAction.type)
          ? 'awaiting_confirmation'
          : 'executed'
        : response.returnToMyra || response.delegateTo
          ? 'handed_over'
          : 'responded';

      brainClient.emitCognitiveEvent({
        agentId,
        moduleId: 'self_monitoring',
        state: (response.cognitive?.selfMonitoringFlags?.length ?? 0) > 0 ? 'warning' : 'completed',
        label:
          response.cognitive?.uncertaintyNote ||
          ((response.cognitive?.selfMonitoringFlags?.length ?? 0) > 0
            ? `Flags: ${response.cognitive!.selfMonitoringFlags!.join(', ')}`
            : 'Response checked'),
        timestamp: Date.now(),
      });
      brainClient.emitCognitiveEvent({
        agentId,
        moduleId: 'decision',
        state: 'completed',
        label: `Outcome: ${decisionOutcome}`,
        timestamp: Date.now(),
      });
      void brainClient.appendCognitiveTrace(
        agentId,
        buildCognitiveTracePayload({
          agentId,
          perception,
          attention,
          retrievedMemoryIds: response.retrievedMemoryIds ?? [],
          workingMemoryCount: response.workingMemoryCount ?? 0,
          laptopConnected: this.host.isLaptopConnected(),
          toolAction: response.toolAction,
          backendMeta: response.cognitive,
          decisionOutcome,
          decisionReason:
            decisionOutcome === 'awaiting_confirmation'
              ? `Sensitive tool "${response.toolAction?.label}" held for owner confirmation.`
              : decisionOutcome === 'handed_over'
                ? 'Specialist delegated or returned control cleanly.'
                : 'Completed direct response in specialist role.',
          durationMs: Date.now() - cycleStart,
        })
      );

      // Queue any AI-proposed durable learning as PENDING — NEVER auto-promote into long-term memory!
      if (response.cognitive?.learningCandidate?.title && response.cognitive?.learningCandidate?.lesson) {
        const lc = response.cognitive.learningCandidate;
        void brainClient
          .proposeLearningCandidate(agentId, {
            title: lc.title,
            lesson: lc.lesson,
            memoryType: lc.memoryType ?? 'long_term',
            category: lc.category ?? 'learning',
            language: brainLangForCycle,
            sourceKind: 'agent_proposal',
            sourceNote: `From turn: "${perception.inputPreview.slice(0, 120)}"`,
            relatedMemoryIds: response.retrievedMemoryIds ?? [],
            confidenceNote: lc.confidenceNote ?? 'Proposed by agent — awaiting owner approval',
          })
          .catch(() => {
            // Non-fatal if blocked by secret filter or offline
          });
      }

      this.appendHistory({
        id: `${Date.now()}-a-${Math.random().toString(36).slice(2, 6)}`,
        agentId,
        role: 'agent',
        fromAgent: agentId,
        text: reply,
        language: response.detectedLanguage,
        timestamp: Date.now(),
      });
      this.receive_message(agentId, 'user', reply, 'chat');

      // Critical safety check: if another agent took over while this LLM response was in flight,
      // DO NOT speak, DO NOT trigger handover, and DO NOT overwrite the new active agent!
      const stillOwnsVoice =
        this.snapshot.activeAgent === agentId &&
        this.activeAgentManager.getActiveAgent() === agentId &&
        this.activeAgentManager.getHandoverGeneration() === requestHandoverGen;

      if (!stillOwnsVoice) {
        if (this.snapshot.busyAgent === agentId) {
          this.emit({ busyAgent: null });
        }
        this.setAgentStatus(agentId, 'online');
        return { handledAsCommand: true, reply };
      }

      // Execute authorized tool action or ask confirmation for sensitive ops
      let finalSpokenReply = reply;
      if (response.toolAction && response.toolAction.type !== 'none') {
        if (response.toolAction.sensitive || SENSITIVE_AGENT_TOOLS.has(response.toolAction.type)) {
          this.emit({
            pendingConfirmation: {
              id: `conf-${Date.now()}`,
              agentId,
              action: response.toolAction,
              reason: `${AGENT_REGISTRY[agentId].name} wants to run: ${response.toolAction.label}`,
              createdAt: Date.now(),
            },
          });
        } else {
          const toolRes = await this.host.executeToolAction(response.toolAction);
          if (toolRes.summary) {
            this.appendHistory({
              id: `${Date.now()}-sys`,
              agentId,
              role: 'system',
              text: toolRes.summary,
              language: response.detectedLanguage,
              timestamp: Date.now(),
            });
            finalSpokenReply = `${reply} ${toolRes.summary}`;
          }
        }
      }

      // Re-verify ownership right before speaking
      if (
        this.snapshot.activeAgent !== agentId ||
        this.activeAgentManager.getHandoverGeneration() !== requestHandoverGen
      ) {
        if (this.snapshot.busyAgent === agentId) {
          this.emit({ busyAgent: null });
        }
        this.setAgentStatus(agentId, 'online');
        return { handledAsCommand: true, reply };
      }

      // Optional AI-initiated handoff/delegation happens IMMEDIATELY without the old agent speaking first!
      if (response.returnToMyra && agentId !== 'myra') {
        if (this.snapshot.busyAgent === agentId) {
          this.emit({ busyAgent: null });
        }
        await this.return_to_myra({
          summary: reply.slice(0, 140),
          language: response.detectedLanguage,
          speak: true,
        });
        this.host.onEnsureMicListening?.();
        return { handledAsCommand: true, reply };
      }
      if (
        response.delegateTo &&
        response.delegateTo.agentId !== agentId
      ) {
        if (this.snapshot.busyAgent === agentId) {
          this.emit({ busyAgent: null });
        }
        if (response.delegateTo.task) {
          await this.send_task(
            agentId,
            response.delegateTo.agentId,
            response.delegateTo.reason || 'Delegated task',
            response.delegateTo.task,
            {
              language: response.detectedLanguage,
              switchToTarget: true,
              speakResult: true,
              isUserInitiated: false,
            }
          );
        } else {
          await this.callAgent(response.delegateTo.agentId, agentId, {
            reason: response.delegateTo.reason,
            language: response.detectedLanguage,
            isUserInitiated: false,
            speak: true,
          });
        }
        return { handledAsCommand: true, reply };
      }

      this.emit({ busyAgent: null, speakingAgent: agentId });
      this.setAgentStatus(agentId, 'speaking');
      try {
        await this.host.speakAsAgent(
          agentId,
          finalSpokenReply,
          response.detectedLanguage,
          response.emotion
        );
      } finally {
        if (this.snapshot.speakingAgent === agentId) {
          this.emit({ speakingAgent: null });
        }
        this.setAgentStatus(agentId, this.snapshot.activeAgent === agentId ? 'active' : 'online');
      }

      return { handledAsCommand: true, reply };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError' && this.activeAgentManager.getHandoverGeneration() !== requestHandoverGen) {
        // Request was intentionally aborted by a direct handover command — exit silently without setting error!
        return { handledAsCommand: true };
      }
      const msg = err instanceof Error ? err.message : 'Unable to reach agent backend.';
      brainClient.emitCognitiveEvent({
        agentId,
        moduleId: 'self_monitoring',
        state: 'error',
        label: msg.slice(0, 80),
        timestamp: Date.now(),
      });
      void brainClient.appendCognitiveTrace(
        agentId,
        buildCognitiveTracePayload({
          agentId,
          perception,
          attention,
          retrievedMemoryIds: [],
          workingMemoryCount: 0,
          laptopConnected: this.host.isLaptopConnected(),
          decisionOutcome: 'error',
          decisionReason: 'Backend call failed before response.',
          durationMs: Date.now() - cycleStart,
          error: msg,
        })
      );
      this.emit({ busyAgent: null, speakingAgent: null, lastError: msg });
      this.setAgentStatus(agentId, this.snapshot.activeAgent === agentId ? 'active' : 'online');
      return { handledAsCommand: true, reply: msg };
    } finally {
      if (this.activeChatDedupKey === chatDedupKey) {
        this.activeChatDedupKey = null;
      }
      // Guarantee THINKING mode can NEVER get stuck regardless of exit path
      if (this.snapshot.busyAgent === agentId) {
        this.emit({ busyAgent: null });
      }
      if (this.snapshot.statuses[agentId] === 'thinking') {
        this.setAgentStatus(
          agentId,
          this.snapshot.activeAgent === agentId ? 'active' : 'online'
        );
      }
    }
  }

  /**
   * Queues explicit owner feedback on an agent reply into THAT agent's Learning Queue.
   * Always enters as `pending` so the user approves/edits/rejects before it becomes long-term memory.
   */
  async submitResponseFeedback(
    agentId: AgentId,
    entry: AgentChatEntry,
    kind: 'positive' | 'correction',
    correctionNote?: string
  ): Promise<{ ok: boolean; error?: string }> {
    const cleanNote = (correctionNote ?? '').trim();
    const title =
      kind === 'positive'
        ? `Helpful response pattern: ${entry.text.slice(0, 48)}`
        : `Correction: ${cleanNote ? cleanNote.slice(0, 56) : entry.text.slice(0, 48)}`;
    const lesson =
      kind === 'positive'
        ? `Owner marked this reply helpful: "${entry.text.slice(0, 320)}"`
        : cleanNote
          ? `Owner correction for "${entry.text.slice(0, 200)}": ${cleanNote}`
          : `Owner flagged this reply as needing correction: "${entry.text.slice(0, 260)}"`;
    try {
      await brainClient.proposeLearningCandidate(agentId, {
        title,
        lesson,
        memoryType: kind === 'positive' ? 'preference' : 'important_chat',
        category: kind === 'positive' ? 'feedback' : 'correction',
        tags: [kind === 'positive' ? 'helpful' : 'correction'],
        language: entry.language === 'Bengali' || entry.language === 'Hindi' ? entry.language : 'English',
        sourceKind: kind === 'positive' ? 'feedback_positive' : 'feedback_correction',
        sourceNote: 'Submitted from chat message feedback',
        confidenceNote: 'Queued from explicit owner feedback — review to promote',
      });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Could not queue feedback.' };
    }
  }

  async resolvePendingConfirmation(approved: boolean): Promise<void> {
    const pending = this.snapshot.pendingConfirmation;
    if (!pending) return;
    this.emit({ pendingConfirmation: null });

    if (!approved) {
      this.appendHistory({
        id: `${Date.now()}-cancel`,
        agentId: pending.agentId,
        role: 'system',
        text: `Cancelled sensitive action: ${pending.action.label}`,
        language: 'English',
        timestamp: Date.now(),
      });
      this.receive_message(
        pending.agentId,
        'user',
        `Cancelled: ${pending.action.label}`,
        'result'
      );
      return;
    }

    this.setAgentStatus(pending.agentId, 'executing');
    const res = await this.host.executeToolAction(pending.action);
    this.appendHistory({
      id: `${Date.now()}-exec`,
      agentId: pending.agentId,
      role: 'system',
      text: res.summary,
      language: 'English',
      timestamp: Date.now(),
    });
    this.receive_message(pending.agentId, 'user', res.summary, 'result');
    this.setAgentStatus(
      pending.agentId,
      this.snapshot.activeAgent === pending.agentId ? 'active' : 'online'
    );
  }

  clearAgentHistory(agentId: AgentId): void {
    const nextHistories = {
      ...this.snapshot.histories,
      [agentId]: [],
    };
    saveJsonStorage(HISTORIES_STORAGE_KEY, nextHistories);
    this.emit({ histories: nextHistories });
  }

  clearCommFeed(): void {
    this.persistMessages([]);
    this.persistTasks([]);
  }

  private async invokeAgentBackend(
    agentId: AgentId,
    message: string,
    language: DetectedLanguage,
    meta: { fromAgent?: AgentId; isTask: boolean; attentionNote?: string; expectedHandoverGen?: number }
  ): Promise<{
    reply: string;
    detectedLanguage: DetectedLanguage;
    emotion: EmotionState;
    delegateTo?: { agentId: AgentId; reason?: string; task?: string };
    returnToMyra?: boolean;
    toolAction?: AgentToolAction;
    cognitive?: CognitiveBackendMeta;
    retrievedMemoryIds?: string[];
    workingMemoryCount?: number;
    handoverCommand?: { action: 'call_agent'; callerAgent: string; targetAgent: string };
  }> {
    const history = (this.snapshot.histories[agentId] ?? []).slice(-12).map((h) => ({
      role: h.role === 'user' ? 'user' : 'agent',
      text: h.text,
    }));
    const recentTeamContext = this.snapshot.messages
      .slice(-8)
      .map((m) => `${m.from.toUpperCase()} -> ${m.to === 'user' ? 'BOSS' : m.to.toUpperCase()}: ${m.text}`)
      .join('\n');

    // Strict brain isolation: scoped retrieval + working memory from THIS agent's own brain ONLY (1.5s timeout).
    brainClient.emitCognitiveEvent({
      agentId,
      moduleId: 'knowledge_retrieval',
      state: 'active',
      label: `Searching ${agentId.toUpperCase()}_BRAIN`,
      timestamp: Date.now(),
    });
    const retrievedBundle = await Promise.race([
      brainClient.retrieveContext(agentId, message).catch(() => ({
        summary: '',
        workingMemorySummary: '',
        retrievedMemories: [],
        workingMemory: [],
      })),
      sleep(1500).then(() => ({
        summary: '',
        workingMemorySummary: '',
        retrievedMemories: [],
        workingMemory: [],
      })),
    ]);
    const retrievedMemoryIds = retrievedBundle.retrievedMemories.map((m) => m.id);
    brainClient.emitCognitiveEvent({
      agentId,
      moduleId: 'knowledge_retrieval',
      state: 'completed',
      label: `Retrieved ${retrievedMemoryIds.length} record(s)`,
      memoryIds: retrievedMemoryIds,
      timestamp: Date.now(),
    });
    if (retrievedBundle.workingMemory.length > 0) {
      brainClient.emitCognitiveEvent({
        agentId,
        moduleId: 'working_memory',
        state: 'completed',
        label: `Loaded ${retrievedBundle.workingMemory.length} working item(s)`,
        timestamp: Date.now(),
      });
    }
    const memorySummary =
      agentId === 'myra'
        ? [this.host.getMemorySummary(), retrievedBundle.summary].filter(Boolean).join('\n')
        : retrievedBundle.summary;

    const brainLang: 'English' | 'Bengali' | 'Hindi' =
      language === 'Bengali' || language === 'Hindi' ? language : 'English';
    void brainClient.appendConversation(agentId, {
      role: 'user',
      text: message,
      language: brainLang,
    });

    if (
      meta.expectedHandoverGen !== undefined &&
      (this.activeAgentManager.getHandoverGeneration() !== meta.expectedHandoverGen ||
        this.activeAgentManager.getActiveAgent() !== agentId)
    ) {
      throw new DOMException('Request superseded by agent handover.', 'AbortError');
    }

    brainClient.emitCognitiveEvent({
      agentId,
      moduleId: 'reasoning',
      state: 'active',
      label: `Reasoning in ${agentId.toUpperCase()} role`,
      timestamp: Date.now(),
    });
    const MAX_TRANSIENT_RETRIES = 2;
    const BACKOFF_MS = [600, 1400];
    let data: {
      ok?: boolean;
      reply?: string;
      bypassedLlm?: boolean;
      handoverCommand?: { action: 'call_agent'; callerAgent: string; targetAgent: string };
      detectedLanguage?: DetectedLanguage;
      emotion?: EmotionState;
      delegateTo?: { agentId?: string; reason?: string; task?: string } | null;
      returnToMyra?: boolean;
      toolAction?: AgentToolAction | null;
      cognitive?: CognitiveBackendMeta;
    } | null = null;
    let lastAttemptError: unknown = null;

    for (let attempt = 0; attempt <= MAX_TRANSIENT_RETRIES; attempt++) {
      if (
        meta.expectedHandoverGen !== undefined &&
        (this.activeAgentManager.getHandoverGeneration() !== meta.expectedHandoverGen ||
          this.activeAgentManager.getActiveAgent() !== agentId)
      ) {
        throw new DOMException('Request superseded by agent handover.', 'AbortError');
      }

      const controller = new AbortController();
      this.activeChatAbortController = controller;
      const timeoutId = window.setTimeout(() => controller.abort(), 24000);
      let res: Response | null = null;

      try {
        res = await authorizedFetch('/api/agents/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            agentId,
            message,
            preferredLanguage: this.host.getPreferredLanguage(),
            detectedLanguage: language,
            history,
            recentTeamContext,
            memorySummary,
            workingMemorySummary: retrievedBundle.workingMemorySummary,
            attentionNote: meta.attentionNote || '',
            laptopConnected: this.host.isLaptopConnected(),
            isTask: meta.isTask,
            fromAgent: meta.fromAgent,
          }),
        });
        data = await parseJsonResponse(res, AGENT_REGISTRY[agentId].name);
        lastAttemptError = null;
        break;
      } catch (attemptErr) {
        lastAttemptError = attemptErr;
        if (attemptErr instanceof DOMException && attemptErr.name === 'AbortError') {
          if (this.activeChatAbortController !== controller) {
            throw attemptErr;
          }
          brainClient.emitCognitiveEvent({
            agentId,
            moduleId: 'reasoning',
            state: 'error',
            label: 'Reasoning request timed out',
            timestamp: Date.now(),
          });
          throw new Error(`${AGENT_REGISTRY[agentId].name} response timed out after 24s. Please retry.`);
        }

        const retryable = isRetryableHttpError(attemptErr);
        console.warn('[AgentChatHTTP]', {
          agentId: agentId.toUpperCase(),
          attempt: attempt + 1,
          maxAttempts: MAX_TRANSIENT_RETRIES + 1,
          retryable,
          status: attemptErr instanceof SafeApiError ? attemptErr.status : null,
          code: attemptErr instanceof SafeApiError ? attemptErr.code : null,
          isHtml: attemptErr instanceof SafeApiError ? attemptErr.isHtml : false,
          quotaExhausted: attemptErr instanceof SafeApiError ? attemptErr.quotaExhausted : false,
          retryAfterSeconds:
            attemptErr instanceof SafeApiError ? attemptErr.retryAfterSeconds : null,
          message: attemptErr instanceof Error ? attemptErr.message : String(attemptErr),
        });

        if (retryable && attempt < MAX_TRANSIENT_RETRIES) {
          const delayMs = BACKOFF_MS[attempt] ?? 1400;
          await sleep(delayMs);
          continue;
        }
        break;
      } finally {
        window.clearTimeout(timeoutId);
        if (this.activeChatAbortController === controller) {
          this.activeChatAbortController = null;
        }
      }
    }

    if (lastAttemptError || !data) {
      brainClient.emitCognitiveEvent({
        agentId,
        moduleId: 'reasoning',
        state: 'error',
        label: 'Reasoning request failed',
        timestamp: Date.now(),
      });
      if (lastAttemptError instanceof SafeApiError) {
        throw lastAttemptError;
      }
      throw new Error(normalizeNetworkError(lastAttemptError, AGENT_REGISTRY[agentId].name));
    }

    if (data.bypassedLlm && data.handoverCommand?.targetAgent) {
      return {
        reply: '',
        detectedLanguage: language,
        emotion: 'confident',
        handoverCommand: data.handoverCommand,
      };
    }

    if (!data.ok || !data.reply) {
      throw new Error('Empty response from agent backend.');
    }

    brainClient.emitCognitiveEvent({
      agentId,
      moduleId: 'reasoning',
      state: 'completed',
      label: data.cognitive?.reasoningSummary?.slice(0, 72) || 'Reasoning complete',
      timestamp: Date.now(),
    });
    if ((data.cognitive?.planSteps?.length ?? 0) > 0) {
      brainClient.emitCognitiveEvent({
        agentId,
        moduleId: 'planning',
        state: 'completed',
        label: `${data.cognitive!.planSteps!.length} plan step(s) generated`,
        timestamp: Date.now(),
      });
    }

    const resolvedDelegate =
      data.delegateTo?.agentId && resolveAgentIdFromName(data.delegateTo.agentId)
        ? {
            agentId: resolveAgentIdFromName(data.delegateTo.agentId)!,
            reason: data.delegateTo.reason,
            task: data.delegateTo.task,
          }
        : undefined;

    const replyLang = data.detectedLanguage ?? language;
    const replyBrainLang: 'English' | 'Bengali' | 'Hindi' =
      replyLang === 'Bengali' || replyLang === 'Hindi' ? replyLang : 'English';
    void brainClient.appendConversation(agentId, {
      role: 'agent',
      text: data.reply,
      language: replyBrainLang,
    });

    return {
      reply: data.reply,
      detectedLanguage: replyLang,
      emotion: data.emotion ?? 'neutral',
      delegateTo: resolvedDelegate,
      returnToMyra: Boolean(data.returnToMyra),
      toolAction:
        data.toolAction && data.toolAction.type && data.toolAction.type !== 'none'
          ? {
              ...data.toolAction,
              sensitive:
                Boolean(data.toolAction.sensitive) ||
                SENSITIVE_AGENT_TOOLS.has(data.toolAction.type),
            }
          : undefined,
      cognitive: data.cognitive,
      retrievedMemoryIds,
      workingMemoryCount: retrievedBundle.workingMemory.length,
    };
  }
}
