import type { AgentId, AgentToolAction } from '../types/agents';
import type {
  BrainLanguage,
  CognitiveDecisionOutcome,
  CognitivePlanStep,
  CognitiveTraceRecord,
} from '../types/brain';

export interface PerceptionResult {
  modality: 'text' | 'voice' | 'image' | 'multimodal';
  language: BrainLanguage;
  cleanedText: string;
  inputPreview: string;
  isQuestion: boolean;
  hasCommandCue: boolean;
}

export interface AttentionResult {
  priority: 'low' | 'normal' | 'high' | 'urgent';
  score: number;
  rationale: string;
  extractedEntities: string[];
  sensitiveHint: boolean;
}

export interface CognitiveBackendMeta {
  reasoningSummary?: string;
  alternativesConsidered?: string[];
  planSteps?: CognitivePlanStep[];
  selfMonitoringFlags?: string[];
  uncertaintyNote?: string;
  learningCandidate?: {
    title: string;
    lesson: string;
    memoryType?: 'long_term' | 'preference' | 'project' | 'coding' | 'important_chat';
    category?: string;
    confidenceNote?: string;
  } | null;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'your', 'about',
  'what', 'when', 'where', 'which', 'please', 'could', 'would', 'should', 'can',
  'make', 'give', 'tell', 'need', 'want', 'into', 'just', 'help', 'boss', 'myra',
  'friday', 'jarvis', 'ultron', 'venom', 'করো', 'দাও', 'বলো', 'আমাকে', 'করে',
]);

/**
 * Deterministic Perception System: classifies input modality, language, and intent cues.
 * Strictly functional software logic — zero fabrication.
 */
export function runPerception(
  rawText: string,
  options?: { hasImage?: boolean; fromVoice?: boolean; fallbackLanguage?: BrainLanguage }
): PerceptionResult {
  const cleanedText = rawText.normalize('NFC').replace(/\s+/g, ' ').trim();
  let language: BrainLanguage = options?.fallbackLanguage ?? 'English';
  if (/[\u0980-\u09FF]/.test(cleanedText)) language = 'Bengali';
  else if (/[\u0900-\u097F]/.test(cleanedText)) language = 'Hindi';
  else if (/[a-zA-Z]/.test(cleanedText)) language = 'English';

  const hasImage = Boolean(options?.hasImage);
  const fromVoice = Boolean(options?.fromVoice);
  const modality: PerceptionResult['modality'] =
    hasImage && (fromVoice || cleanedText.length > 0)
      ? 'multimodal'
      : hasImage
        ? 'image'
        : fromVoice
          ? 'voice'
          : 'text';

  const isQuestion = /[?？]|^(what|why|how|when|where|who|can|could|is|are|do|does|কি|কী|কেন|কখন|কোথায়|কে|क्या|क्यों|कैसे)/i.test(
    cleanedText
  );
  const hasCommandCue =
    /\b(create|build|fix|debug|delete|remove|run|open|send|save|deploy|shutdown|restart|kill|write|call|connect|switch|ডাকো|কানেক্ট|তৈরি|ঠিক|চালু|বন্ধ)\b/i.test(
      cleanedText
    );

  return {
    modality,
    language,
    cleanedText,
    inputPreview: cleanedText.slice(0, 180),
    isQuestion,
    hasCommandCue,
  };
}

/**
 * Deterministic Attention System: computes priority score (1..100), rationale,
 * extracted entities, and sensitive-action hints from actual input features.
 */
export function runAttention(perception: PerceptionResult): AttentionResult {
  const lower = perception.cleanedText.toLowerCase();
  let score = 40;
  const reasons: string[] = [];
  let sensitiveHint = false;

  if (/\b(urgent|asap|emergency|immediately|critical|now|error|crash|broken|bug|failed|জরুরি|এখনই|সমস্যা|এরর)\b/i.test(lower)) {
    score += 35;
    reasons.push('Urgency or failure keywords detected');
  }
  if (/\b(delete|remove|shutdown|restart|kill|shell|command|password|token|secret|key|whatsapp|send\s+email|write\s+file|মুছে|ডিলিট|শাটডাউন)\b/i.test(lower)) {
    score += 20;
    sensitiveHint = true;
    reasons.push('Sensitive or state-changing action detected');
  }
  if (perception.hasCommandCue) {
    score += 12;
    reasons.push('Actionable instruction');
  }
  if (perception.isQuestion) {
    score += 6;
    reasons.push('Direct question');
  }
  if (perception.cleanedText.length > 140) {
    score += 8;
    reasons.push('Detailed multi-clause prompt');
  }
  if (perception.cleanedText.length < 18 && !perception.hasCommandCue) {
    score -= 18;
    reasons.push('Short conversational turn');
  }

  const clamped = Math.max(10, Math.min(100, score));
  const priority: AttentionResult['priority'] =
    clamped >= 80 ? 'urgent' : clamped >= 62 ? 'high' : clamped >= 38 ? 'normal' : 'low';

  // Extract distinct high-signal entities (capitalized phrases, filenames, URLs, or key terms)
  const entities = new Set<string>();
  const fileMatches = perception.cleanedText.match(/\b[\w-]+\.(?:ts|tsx|js|jsx|py|json|css|html|db|md)\b/gi) || [];
  for (const f of fileMatches) entities.add(f);
  const urlMatches = perception.cleanedText.match(/https?:\/\/[^\s]+/gi) || [];
  for (const u of urlMatches) entities.add(u.slice(0, 48));
  const words = perception.cleanedText.split(/[^\p{L}\p{N}_-]+/u);
  for (const w of words) {
    if (w.length >= 4 && !STOP_WORDS.has(w.toLowerCase())) {
      if (/^[A-Z]/.test(w) || entities.size < 5) {
        entities.add(w.slice(0, 32));
      }
    }
    if (entities.size >= 8) break;
  }

  return {
    priority,
    score: clamped,
    rationale: reasons.length > 0 ? reasons.join('; ') : 'Standard conversational turn',
    extractedEntities: Array.from(entities),
    sensitiveHint,
  };
}

/**
 * Builds deterministic self-monitoring flags & decision outcome before saving a real CognitiveTrace.
 */
export function buildCognitiveTracePayload(args: {
  agentId: AgentId;
  perception: PerceptionResult;
  attention: AttentionResult;
  retrievedMemoryIds: string[];
  workingMemoryCount: number;
  laptopConnected: boolean;
  toolAction?: AgentToolAction;
  backendMeta?: CognitiveBackendMeta;
  decisionOutcome: CognitiveDecisionOutcome;
  decisionReason: string;
  durationMs: number;
  error?: string;
}): Partial<CognitiveTraceRecord> & { inputPreview: string } {
  const flags = new Set<string>(args.backendMeta?.selfMonitoringFlags ?? []);
  if (args.error) {
    flags.add('execution_error');
  }
  if (args.toolAction && args.toolAction.type !== 'none') {
    if (!args.laptopConnected && args.toolAction.type !== 'open_url') {
      flags.add('bridge_offline');
    }
    if (args.toolAction.sensitive) {
      flags.add('needs_confirmation');
    }
  }
  if (args.attention.sensitiveHint && args.decisionOutcome !== 'awaiting_confirmation') {
    flags.add('sensitive_topic_checked');
  }
  if (args.retrievedMemoryIds.length === 0) {
    flags.add('no_long_term_memory_match');
  }

  return {
    agentId: args.agentId,
    inputPreview: args.perception.inputPreview,
    modality: args.perception.modality,
    language: args.perception.language,
    attentionPriority: args.attention.priority,
    attentionScore: args.attention.score,
    attentionRationale: args.attention.rationale,
    extractedEntities: args.attention.extractedEntities,
    retrievedMemoryIds: args.retrievedMemoryIds,
    retrievedCount: args.retrievedMemoryIds.length,
    workingMemoryCount: args.workingMemoryCount,
    reasoningSummary:
      args.backendMeta?.reasoningSummary?.trim() ||
      (args.decisionOutcome === 'handed_over'
        ? `Matched direct agent-calling command and transferred exclusive voice ownership cleanly.`
        : `Processed input directly in ${args.agentId.toUpperCase()} specialist role.`),
    alternativesConsidered: args.backendMeta?.alternativesConsidered ?? [],
    planSteps: args.backendMeta?.planSteps ?? [],
    decisionOutcome: args.decisionOutcome,
    decisionReason: args.decisionReason,
    selfMonitoringFlags: Array.from(flags).slice(0, 8),
    uncertaintyNote: args.backendMeta?.uncertaintyNote ?? '',
    durationMs: Math.max(0, Math.round(args.durationMs)),
    ...(args.error ? { error: args.error } : {}),
    timestamp: Date.now(),
  };
}
