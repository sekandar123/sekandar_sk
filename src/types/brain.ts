import type { AgentId } from './agents';

export const BRAIN_IDS: AgentId[] = ['myra', 'friday', 'jarvis', 'ultron', 'venom'];

export type BrainMemoryType =
  | 'long_term'
  | 'preference'
  | 'project'
  | 'coding'
  | 'important_chat';

export type BrainLanguage = 'English' | 'Bengali' | 'Hindi';

export type BrainMemorySource =
  | 'manual'
  | 'chat'
  | 'voice'
  | 'import'
  | 'migration'
  | 'shared'
  | 'learning';

export type BrainVisibility = 'private' | 'shareable';

export type CognitiveModuleId =
  | 'perception'
  | 'attention'
  | 'working_memory'
  | 'long_term_memory'
  | 'learning'
  | 'reasoning'
  | 'planning'
  | 'decision'
  | 'self_monitoring'
  | 'knowledge_retrieval';

export interface CognitiveModuleDefinition {
  id: CognitiveModuleId;
  label: string;
  shortLabel: string;
  color: string;
  role: string;
  /** Normalized anchor inside the dual-hemisphere 3D brain visualization. */
  anchor: [number, number, number];
}

export const COGNITIVE_MODULES: CognitiveModuleDefinition[] = [
  { id: 'perception', label: 'Perception System', shortLabel: 'Perception', color: '#38bdf8', role: 'Structures voice, text, images, and instructions.', anchor: [-3.1, 0.5, 2.2] },
  { id: 'attention', label: 'Attention System', shortLabel: 'Attention', color: '#f59e0b', role: 'Scores urgency, entities, and priority tasks.', anchor: [0.0, 2.45, 2.25] },
  { id: 'working_memory', label: 'Working Memory', shortLabel: 'Working Mem', color: '#2dd4bf', role: 'Holds active session goals, scratchpad, and context.', anchor: [-2.45, 0.85, 0.7] },
  { id: 'long_term_memory', label: 'Long-Term Memory', shortLabel: 'Long-Term', color: '#818cf8', role: 'Persists isolated facts, projects, and coding context.', anchor: [2.3, -0.4, -0.9] },
  { id: 'learning', label: 'Learning System', shortLabel: 'Learning', color: '#34d399', role: 'Queues lessons from feedback for user-approved retention.', anchor: [2.5, 1.1, 0.8] },
  { id: 'reasoning', label: 'Reasoning Engine', shortLabel: 'Reasoning', color: '#f472b6', role: 'Analyzes information, compares alternatives, and solves problems.', anchor: [-2.1, 1.5, -1.6] },
  { id: 'planning', label: 'Planning System', shortLabel: 'Planning', color: '#fb923c', role: 'Breaks multi-step objectives into trackable steps.', anchor: [1.4, 2.0, -1.5] },
  { id: 'decision', label: 'Decision Engine', shortLabel: 'Decision', color: '#ef4444', role: 'Selects actions and enforces permission boundaries.', anchor: [0.0, 0.3, 0.0] },
  { id: 'self_monitoring', label: 'Self-Monitoring', shortLabel: 'Monitoring', color: '#a78bfa', role: 'Flags uncertainty, missing context, and errors before replying.', anchor: [0.0, -1.6, -1.8] },
  { id: 'knowledge_retrieval', label: 'Knowledge Retrieval', shortLabel: 'Retrieval', color: '#22d3ee', role: 'Searches and ranks memories strictly inside this brain.', anchor: [3.0, -0.8, 1.9] },
];

export type WorkingMemoryKind = 'goal' | 'note' | 'task' | 'context';

export interface WorkingMemoryItem {
  id: string;
  agentId: AgentId;
  kind: WorkingMemoryKind;
  title: string;
  content: string;
  pinned: boolean;
  sessionId: string;
  createdAt: number;
  updatedAt: number;
}

export type LearningCandidateStatus = 'pending' | 'approved' | 'rejected';

export interface LearningCandidateRecord {
  id: string;
  agentId: AgentId;
  title: string;
  lesson: string;
  memoryType: BrainMemoryType;
  category: string;
  tags: string[];
  language: BrainLanguage;
  sourceKind: 'feedback_positive' | 'feedback_correction' | 'task_outcome' | 'agent_proposal';
  sourceNote: string;
  relatedMemoryIds: string[];
  confidenceNote: string;
  status: LearningCandidateStatus;
  promotedMemoryId?: string;
  createdAt: number;
  resolvedAt?: number;
}

export interface CognitivePlanStep {
  id: string;
  label: string;
  status: 'pending' | 'running' | 'completed' | 'awaiting_approval' | 'blocked';
}

export type CognitiveDecisionOutcome =
  | 'responded'
  | 'handed_over'
  | 'executed'
  | 'awaiting_confirmation'
  | 'blocked'
  | 'error';

export interface CognitiveTraceRecord {
  id: string;
  agentId: AgentId;
  inputPreview: string;
  modality: 'text' | 'voice' | 'image' | 'multimodal';
  language: BrainLanguage;
  attentionPriority: 'low' | 'normal' | 'high' | 'urgent';
  attentionScore: number; // 1..100 computed deterministically from input features
  attentionRationale: string;
  extractedEntities: string[];
  retrievedMemoryIds: string[];
  retrievedCount: number;
  workingMemoryCount: number;
  reasoningSummary: string;
  alternativesConsidered: string[];
  planSteps: CognitivePlanStep[];
  decisionOutcome: CognitiveDecisionOutcome;
  decisionReason: string;
  selfMonitoringFlags: string[];
  uncertaintyNote: string;
  durationMs: number;
  error?: string;
  timestamp: number;
}

export interface CognitiveActivityEvent {
  agentId: AgentId;
  moduleId: CognitiveModuleId;
  state: 'active' | 'completed' | 'warning' | 'error';
  label: string;
  memoryIds?: string[];
  timestamp: number;
}

export interface BrainMemoryRecord {
  id: string;
  agentId: AgentId;
  memoryType: BrainMemoryType;
  category: string;
  title: string;
  content: string;
  summary: string;
  tags: string[];
  language: BrainLanguage;
  importance: number; // 1..5
  source: BrainMemorySource;
  visibility: BrainVisibility;
  retrievalCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface BrainConversationRecord {
  id: string;
  agentId: AgentId;
  role: 'user' | 'agent' | 'system';
  text: string;
  language: BrainLanguage;
  isImportant: boolean;
  sessionId: string;
  createdAt: number;
}

export interface BrainAuditLogRecord {
  id: string;
  agentId: AgentId;
  action:
    | 'create'
    | 'update'
    | 'delete'
    | 'clear_conversations'
    | 'export'
    | 'import'
    | 'migrate'
    | 'share_request'
    | 'share_approved'
    | 'share_denied'
    | 'share_revoked'
    | 'config_update'
    | 'retrieve'
    | 'learning_proposed'
    | 'learning_approved'
    | 'learning_rejected'
    | 'working_memory_update'
    | 'working_memory_clear'
    | 'cognitive_cycle';
  targetType: 'memory' | 'conversation' | 'config' | 'share' | 'brain' | 'learning' | 'working_memory' | 'cognitive';
  targetId: string;
  summary: string;
  timestamp: number;
}

export interface BrainShareRequestRecord {
  id: string;
  fromAgent: AgentId;
  toAgent: AgentId;
  memoryId: string;
  memoryTitle: string;
  reason: string;
  status: 'pending' | 'approved' | 'denied' | 'revoked';
  createdAt: number;
  resolvedAt?: number;
}

export interface BrainConfig {
  agentId: AgentId;
  autoCapture: boolean;
  maxContextItems: number;
  retentionDays: number;
  requireShareConfirmation: boolean;
  allowExport: boolean;
  allowedShareTargets: AgentId[];
  updatedAt: number;
}

export interface BrainStorageStats {
  agentId: AgentId;
  brainLabel: string;
  engine: 'sqlite';
  dbFilePath: string;
  dbSizeBytes: number;
  walSizeBytes: number;
  totalDiskBytes: number;
  firestoreCollectionPath: string;
  memoryCount: number;
  workingMemoryCount: number;
  pendingLearningCount: number;
  approvedLearningCount: number;
  cognitiveTraceCount: number;
  conversationCount: number;
  importantConversationCount: number;
  auditLogCount: number;
  pendingShareRequests: number;
  countsByType: Record<BrainMemoryType, number>;
  countsByCategory: Record<string, number>;
  lastUpdatedAt: number | null;
}

export interface BrainExportBundle {
  schemaVersion: 1 | 2;
  brainId: AgentId;
  brainLabel: string;
  exportedAt: number;
  config: BrainConfig;
  memories: BrainMemoryRecord[];
  conversations: BrainConversationRecord[];
  workingMemory?: WorkingMemoryItem[];
  learningCandidates?: LearningCandidateRecord[];
  cognitiveTraces?: CognitiveTraceRecord[];
}

export interface BrainSnapshot {
  stats: BrainStorageStats;
  config: BrainConfig;
  memories: BrainMemoryRecord[];
  workingMemory: WorkingMemoryItem[];
  learningCandidates: LearningCandidateRecord[];
  cognitiveTraces: CognitiveTraceRecord[];
  conversations: BrainConversationRecord[];
  auditLogs: BrainAuditLogRecord[];
  incomingShareRequests: BrainShareRequestRecord[];
}

export const BRAIN_LABELS: Record<AgentId, string> = {
  myra: 'MYRA_BRAIN',
  friday: 'FRIDAY_BRAIN',
  jarvis: 'JARVIS_BRAIN',
  ultron: 'ULTRON_BRAIN',
  venom: 'VENOM_BRAIN',
};

export const BRAIN_MEMORY_TYPES: Array<{ id: BrainMemoryType; label: string; description: string }> = [
  { id: 'long_term', label: 'Long-Term', description: 'Durable facts, routines, and milestones.' },
  { id: 'preference', label: 'Preferences', description: 'Personal likes, dislikes, language, and style.' },
  { id: 'project', label: 'Projects', description: 'Active goals, architectures, and decisions.' },
  { id: 'coding', label: 'Coding Context', description: 'Stack details, bugs, snippets, and patterns.' },
  { id: 'important_chat', label: 'Important Chats', description: 'Saved highlights from conversations.' },
];

export const AGENT_COGNITIVE_PROFILES: Record<AgentId, { title: string; focus: string; disclaimer: string }> = {
  myra: {
    title: 'General Coordination & Synthesis',
    focus: 'Orchestrates all four specialist agents, balances context across conversations, and keeps goals aligned.',
    disclaimer: 'Functional software architecture inspired by human cognitive organization—not biologically human or conscious.',
  },
  friday: {
    title: 'Research & Analytical Reasoning',
    focus: 'Compares evidence, identifies gaps, structures trade-offs, and produces concise executive briefings.',
    disclaimer: 'Functional software architecture inspired by human cognitive organization—not biologically human or conscious.',
  },
  jarvis: {
    title: 'Technical & System Reasoning',
    focus: 'Evaluates system state, bridge connectivity, safety constraints, and step-by-step diagnostics.',
    disclaimer: 'Functional software architecture inspired by human cognitive organization—not biologically human or conscious.',
  },
  ultron: {
    title: 'Coding & Development Reasoning',
    focus: 'Analyzes architecture, debugs failures, weighs implementation trade-offs, and plans code changes.',
    disclaimer: 'Functional software architecture inspired by human cognitive organization—not biologically human or conscious.',
  },
  venom: {
    title: 'Creative & Design Reasoning',
    focus: 'Explores visual concepts, interaction alternatives, storytelling angles, and workflow automation ideas.',
    disclaimer: 'Functional software architecture inspired by human cognitive organization—not biologically human or conscious.',
  },
};
