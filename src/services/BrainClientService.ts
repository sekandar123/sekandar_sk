import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { parseJsonResponse, safeParseJsonBody } from '../utils/safeFetchJson';
import type { AgentId } from '../types/agents';
import type {
  BrainConfig,
  BrainConversationRecord,
  BrainExportBundle,
  BrainLanguage,
  BrainMemoryRecord,
  BrainMemorySource,
  BrainMemoryType,
  BrainShareRequestRecord,
  BrainSnapshot,
  BrainStorageStats,
  BrainVisibility,
  CognitiveActivityEvent,
  CognitiveTraceRecord,
  LearningCandidateRecord,
  LearningCandidateStatus,
  WorkingMemoryItem,
  WorkingMemoryKind,
} from '../types/brain';
import { memoryService } from './MemoryService';
import { authorizedFetch as fetch } from './DeviceAuthService';

function getOwnerHeader(): Record<string, string> {
  const uid = auth.currentUser?.uid;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (uid) headers['X-Owner-Uid'] = uid;
  return headers;
}

function getVerifiedUid(): string | null {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return null;
  return user.uid;
}

async function mirrorMemoryToFirestore(record: BrainMemoryRecord): Promise<void> {
  const uid = getVerifiedUid();
  if (!uid) return;
  const path = `users/${uid}/brains/${record.agentId}/memories`;
  try {
    await setDoc(doc(db, path, record.id), {
      id: record.id,
      ownerUid: uid,
      agentId: record.agentId,
      memoryType: record.memoryType,
      category: record.category,
      title: record.title,
      content: record.content,
      summary: record.summary,
      tags: record.tags.slice(0, 8),
      language: record.language,
      importance: record.importance,
      source: record.source,
      visibility: record.visibility,
      retrievalCount: record.retrievalCount,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    });
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, `${path}/${record.id}`);
    } catch {
      // Keep local SQLite write successful even if cloud sync is temporarily offline
    }
  }
}

async function deleteMemoryFromFirestore(agentId: AgentId, id: string): Promise<void> {
  const uid = getVerifiedUid();
  if (!uid) return;
  const path = `users/${uid}/brains/${agentId}/memories`;
  try {
    await deleteDoc(doc(db, path, id));
  } catch {
    // Non-fatal; local SQLite remains authoritative
  }
}

async function mirrorConfigToFirestore(cfg: BrainConfig): Promise<void> {
  const uid = getVerifiedUid();
  if (!uid) return;
  const path = `users/${uid}/brains/${cfg.agentId}/config/settings`;
  try {
    await setDoc(doc(db, path), {
      ownerUid: uid,
      agentId: cfg.agentId,
      autoCapture: cfg.autoCapture,
      maxContextItems: cfg.maxContextItems,
      retentionDays: cfg.retentionDays,
      requireShareConfirmation: cfg.requireShareConfirmation,
      allowExport: cfg.allowExport,
      allowedShareTargets: cfg.allowedShareTargets.slice(0, 5),
      updatedAt: cfg.updatedAt,
    });
  } catch {
    // Non-fatal
  }
}

export class BrainClientService {
  private cognitiveListeners = new Map<AgentId, Set<(event: CognitiveActivityEvent) => void>>();
  private lastEvents = new Map<AgentId, CognitiveActivityEvent[]>();

  /** Publishes a genuine real-time cognitive module event for the 3D brain visualization. */
  emitCognitiveEvent(event: CognitiveActivityEvent): void {
    const history = this.lastEvents.get(event.agentId) ?? [];
    history.push(event);
    if (history.length > 40) history.splice(0, history.length - 40);
    this.lastEvents.set(event.agentId, history);

    const set = this.cognitiveListeners.get(event.agentId);
    if (set) {
      for (const listener of set) listener(event);
    }
  }

  subscribeCognitiveEvents(
    agentId: AgentId,
    listener: (event: CognitiveActivityEvent) => void
  ): () => void {
    let set = this.cognitiveListeners.get(agentId);
    if (!set) {
      set = new Set();
      this.cognitiveListeners.set(agentId, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
    };
  }

  getRecentCognitiveEvents(agentId: AgentId): CognitiveActivityEvent[] {
    return this.lastEvents.get(agentId) ?? [];
  }

  async listBrainStats(): Promise<BrainStorageStats[]> {
    const res = await fetch('/api/brains', { headers: getOwnerHeader() });
    const data = await parseJsonResponse<{ brains?: BrainStorageStats[] }>(res, 'Brain Stats');
    return data.brains || [];
  }

  async getSnapshot(agentId: AgentId): Promise<BrainSnapshot> {
    const res = await fetch(`/api/brains/${agentId}/snapshot`, { headers: getOwnerHeader() });
    const data = await parseJsonResponse<{ snapshot: BrainSnapshot }>(res, `${agentId.toUpperCase()}_BRAIN`);
    return data.snapshot;
  }

  async getContextSummary(agentId: AgentId): Promise<string> {
    try {
      const res = await fetch(`/api/brains/${agentId}/context`, { headers: getOwnerHeader() });
      if (!res.ok) return '';
      const data = await safeParseJsonBody<{ summary?: string }>(res);
      return data?.summary || '';
    } catch {
      return '';
    }
  }

  async searchMemories(
    agentId: AgentId,
    opts: { q?: string; type?: string; category?: string; language?: string; track?: boolean }
  ): Promise<BrainMemoryRecord[]> {
    const sp = new URLSearchParams();
    if (opts.q) sp.set('q', opts.q);
    if (opts.type && opts.type !== 'all') sp.set('type', opts.type);
    if (opts.category && opts.category !== 'all') sp.set('category', opts.category);
    if (opts.language && opts.language !== 'all') sp.set('language', opts.language);
    if (opts.track) sp.set('track', '1');
    const res = await fetch(`/api/brains/${agentId}/memories?${sp.toString()}`, {
      headers: getOwnerHeader(),
    });
    const data = await parseJsonResponse<{ memories?: BrainMemoryRecord[] }>(res, 'Brain Search');
    return data.memories || [];
  }

  async createMemory(
    agentId: AgentId,
    input: {
      memoryType: BrainMemoryType;
      category: string;
      title: string;
      content: string;
      tags?: string[];
      language: BrainLanguage;
      importance: number;
      source?: BrainMemorySource;
      visibility: BrainVisibility;
    }
  ): Promise<{ record: BrainMemoryRecord; stats: BrainStorageStats }> {
    const res = await fetch(`/api/brains/${agentId}/memories`, {
      method: 'POST',
      headers: getOwnerHeader(),
      body: JSON.stringify(input),
    });
    const data = await parseJsonResponse<{ ok?: boolean; error?: string; record?: BrainMemoryRecord; stats?: BrainStorageStats }>(res, 'Save Memory');
    if (!data.record || !data.stats) {
      throw new Error(data.error || 'Could not save memory.');
    }
    void mirrorMemoryToFirestore(data.record);
    return { record: data.record, stats: data.stats };
  }

  async updateMemory(
    agentId: AgentId,
    memoryId: string,
    patch: Partial<BrainMemoryRecord>
  ): Promise<{ record: BrainMemoryRecord; stats: BrainStorageStats }> {
    const res = await fetch(`/api/brains/${agentId}/memories/${encodeURIComponent(memoryId)}`, {
      method: 'PUT',
      headers: getOwnerHeader(),
      body: JSON.stringify(patch),
    });
    const data = await parseJsonResponse<{ ok?: boolean; error?: string; record?: BrainMemoryRecord; stats?: BrainStorageStats }>(res, 'Update Memory');
    if (!data.record || !data.stats) {
      throw new Error(data.error || 'Could not update memory.');
    }
    void mirrorMemoryToFirestore(data.record);
    return { record: data.record, stats: data.stats };
  }

  async deleteMemories(agentId: AgentId, ids: string[]): Promise<{ deleted: number; stats: BrainStorageStats }> {
    const res = await fetch(`/api/brains/${agentId}/memories`, {
      method: 'DELETE',
      headers: getOwnerHeader(),
      body: JSON.stringify({ ids }),
    });
    const data = await parseJsonResponse<{ deleted?: number; stats?: BrainStorageStats; error?: string }>(res, 'Delete Memory');
    if (!data.stats) {
      throw new Error(data.error || 'Could not delete memories.');
    }
    for (const id of ids) {
      void deleteMemoryFromFirestore(agentId, id);
    }
    return { deleted: data.deleted || 0, stats: data.stats };
  }

  async appendConversation(
    agentId: AgentId,
    input: { role: 'user' | 'agent' | 'system'; text: string; language?: BrainLanguage; isImportant?: boolean; sessionId?: string }
  ): Promise<BrainConversationRecord | null> {
    try {
      const res = await fetch(`/api/brains/${agentId}/conversations`, {
        method: 'POST',
        headers: getOwnerHeader(),
        body: JSON.stringify(input),
      });
      if (!res.ok) return null;
      const data = await safeParseJsonBody<{ conversation?: BrainConversationRecord | null }>(res);
      return data?.conversation || null;
    } catch {
      return null;
    }
  }

  async toggleConversationImportant(agentId: AgentId, msgId: string, isImportant: boolean): Promise<BrainSnapshot> {
    const res = await fetch(`/api/brains/${agentId}/conversations/${encodeURIComponent(msgId)}/important`, {
      method: 'PATCH',
      headers: getOwnerHeader(),
      body: JSON.stringify({ isImportant }),
    });
    const data = await parseJsonResponse<{ snapshot?: BrainSnapshot }>(res, 'Conversation');
    if (!data.snapshot) throw new Error('Could not update message importance.');
    return data.snapshot;
  }

  async clearConversations(agentId: AgentId): Promise<{ cleared: number; stats: BrainStorageStats }> {
    const res = await fetch(`/api/brains/${agentId}/conversations`, {
      method: 'DELETE',
      headers: getOwnerHeader(),
    });
    const data = await parseJsonResponse<{ cleared?: number; stats?: BrainStorageStats }>(res, 'Clear Conversations');
    if (!data.stats) throw new Error('Could not clear conversation history.');
    return { cleared: data.cleared || 0, stats: data.stats };
  }

  async updateConfig(agentId: AgentId, partial: Partial<BrainConfig>): Promise<BrainConfig> {
    const res = await fetch(`/api/brains/${agentId}/config`, {
      method: 'PUT',
      headers: getOwnerHeader(),
      body: JSON.stringify(partial),
    });
    const data = await parseJsonResponse<{ config?: BrainConfig; error?: string }>(res, 'Brain Config');
    if (!data.config) throw new Error(data.error || 'Could not update brain config.');
    void mirrorConfigToFirestore(data.config);
    return data.config;
  }

  async listShareableIndex(agentId: AgentId): Promise<Array<{ id: string; title: string; memoryType: BrainMemoryType; category: string; language: BrainLanguage }>> {
    const res = await fetch(`/api/brains/${agentId}/shareable-index`, { headers: getOwnerHeader() });
    if (!res.ok) return [];
    const data = await safeParseJsonBody<{ shareable?: Array<{ id: string; title: string; memoryType: BrainMemoryType; category: string; language: BrainLanguage }> }>(res);
    return data?.shareable || [];
  }

  async requestShare(
    fromAgent: AgentId,
    toAgent: AgentId,
    memoryId: string,
    reason: string
  ): Promise<BrainShareRequestRecord> {
    const res = await fetch(`/api/brains/${toAgent}/share-requests`, {
      method: 'POST',
      headers: getOwnerHeader(),
      body: JSON.stringify({ fromAgent, memoryId, reason }),
    });
    const data = await parseJsonResponse<{ request?: BrainShareRequestRecord; error?: string }>(res, 'Share Request');
    if (!data.request) throw new Error(data.error || 'Share request denied.');
    return data.request;
  }

  async resolveShare(
    toAgent: AgentId,
    requestId: string,
    decision: 'approved' | 'denied'
  ): Promise<{ request: BrainShareRequestRecord; sharedRecord?: BrainMemoryRecord }> {
    const res = await fetch(`/api/brains/${toAgent}/share-requests/${encodeURIComponent(requestId)}/resolve`, {
      method: 'POST',
      headers: getOwnerHeader(),
      body: JSON.stringify({ decision }),
    });
    const data = await parseJsonResponse<{ request?: BrainShareRequestRecord; sharedRecord?: BrainMemoryRecord; error?: string }>(res, 'Resolve Share');
    if (!data.request) throw new Error(data.error || 'Could not resolve share request.');
    if (data.sharedRecord) {
      void mirrorMemoryToFirestore(data.sharedRecord);
    }
    return { request: data.request, sharedRecord: data.sharedRecord };
  }

  async exportBrain(agentId: AgentId): Promise<BrainExportBundle> {
    const res = await fetch(`/api/brains/${agentId}/export`, { headers: getOwnerHeader() });
    const data = await parseJsonResponse<{ bundle?: BrainExportBundle; error?: string }>(res, 'Export Brain');
    if (!data.bundle) throw new Error(data.error || 'Could not export brain.');
    return data.bundle;
  }

  async importBrain(
    agentId: AgentId,
    bundle: Partial<BrainExportBundle>,
    source: 'import' | 'migration' = 'import'
  ): Promise<{ added: number; skipped: number; blocked: number; snapshot: BrainSnapshot }> {
    const res = await fetch(`/api/brains/${agentId}/import`, {
      method: 'POST',
      headers: getOwnerHeader(),
      body: JSON.stringify({ bundle, source }),
    });
    const data = await parseJsonResponse<{ added?: number; skipped?: number; blocked?: number; snapshot?: BrainSnapshot; error?: string }>(res, 'Import Brain');
    if (!data.snapshot) throw new Error(data.error || 'Import failed.');
    return {
      added: data.added || 0,
      skipped: data.skipped || 0,
      blocked: data.blocked || 0,
      snapshot: data.snapshot,
    };
  }

  /**
   * Non-destructive one-time copy of MYRA's existing saved memories into MYRA_BRAIN SQLite.
   * Never deletes or modifies legacy /users/{uid}/memories or IndexedDB records.
   */
  async copyLegacyMyraMemoriesIntoBrain(): Promise<{ added: number; skipped: number; blocked: number; snapshot: BrainSnapshot }> {
    const legacy = memoryService.getMemories();
    const mapped = legacy.map((m) => ({
      id: `legacy_${m.id}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 72),
      agentId: 'myra' as AgentId,
      memoryType: (m.category === 'goals'
        ? 'project'
        : m.category === 'conversation'
        ? 'important_chat'
        : 'preference') as BrainMemoryType,
      category: m.category,
      title: m.title,
      content: m.value,
      summary: m.summary,
      tags: m.tags,
      language: (m.language === 'Bengali' || m.language === 'Hindi' ? m.language : 'English') as BrainLanguage,
      importance: Math.max(1, Math.min(5, Math.round((m.confidence || 0.8) * 5))),
      source: 'migration' as BrainMemorySource,
      visibility: 'private' as BrainVisibility,
      retrievalCount: 0,
      createdAt: m.createdAt || Date.now(),
      updatedAt: m.updatedAt || Date.now(),
    }));
    return this.importBrain('myra', { memories: mapped }, 'migration');
  }

  /**
   * Pulls cloud Firestore memories for the active brain only (bounded quota-safe query).
   */
  async pullCloudMemories(agentId: AgentId): Promise<number> {
    const uid = getVerifiedUid();
    if (!uid) return 0;
    const colPath = `users/${uid}/brains/${agentId}/memories`;
    try {
      const snap = await getDocs(
        query(collection(db, colPath), where('ownerUid', '==', uid), where('agentId', '==', agentId), limit(100))
      );
      if (snap.empty) return 0;
      const items: BrainMemoryRecord[] = [];
      snap.forEach((d) => {
        const raw = d.data() as BrainMemoryRecord;
        if (raw && raw.agentId === agentId && raw.title && raw.content) {
          items.push(raw);
        }
      });
      if (items.length === 0) return 0;
      const res = await this.importBrain(agentId, { memories: items }, 'import');
      return res.added;
    } catch {
      return 0;
    }
  }

  // --- Scoped Knowledge Retrieval ---

  async retrieveContext(
    agentId: AgentId,
    queryText: string
  ): Promise<{
    summary: string;
    workingMemorySummary: string;
    retrievedMemories: BrainMemoryRecord[];
    workingMemory: WorkingMemoryItem[];
  }> {
    try {
      const res = await fetch(`/api/brains/${agentId}/retrieve`, {
        method: 'POST',
        headers: getOwnerHeader(),
        body: JSON.stringify({ query: queryText }),
      });
      if (!res.ok) {
        return { summary: '', workingMemorySummary: '', retrievedMemories: [], workingMemory: [] };
      }
      const data = await safeParseJsonBody<{
        summary?: string;
        workingMemorySummary?: string;
        retrievedMemories?: BrainMemoryRecord[];
        workingMemory?: WorkingMemoryItem[];
      }>(res);
      return {
        summary: data?.summary || '',
        workingMemorySummary: data?.workingMemorySummary || '',
        retrievedMemories: data?.retrievedMemories || [],
        workingMemory: data?.workingMemory || [],
      };
    } catch {
      return { summary: '', workingMemorySummary: '', retrievedMemories: [], workingMemory: [] };
    }
  }

  // --- Working Memory CRUD ---

  async upsertWorkingMemory(
    agentId: AgentId,
    input: {
      id?: string;
      kind: WorkingMemoryKind;
      title: string;
      content: string;
      pinned?: boolean;
      sessionId?: string;
    }
  ): Promise<{ item: WorkingMemoryItem; stats: BrainStorageStats }> {
    const isEdit = Boolean(input.id);
    const url = isEdit
      ? `/api/brains/${agentId}/working-memory/${encodeURIComponent(input.id!)}`
      : `/api/brains/${agentId}/working-memory`;
    const res = await fetch(url, {
      method: isEdit ? 'PUT' : 'POST',
      headers: getOwnerHeader(),
      body: JSON.stringify(input),
    });
    const data = await parseJsonResponse<{ item?: WorkingMemoryItem; stats?: BrainStorageStats; error?: string }>(res, 'Working Memory');
    if (!data.item || !data.stats) {
      throw new Error(data.error || 'Could not save working memory item.');
    }
    this.emitCognitiveEvent({
      agentId,
      moduleId: 'working_memory',
      state: 'completed',
      label: `Working memory updated: ${data.item.title}`,
      timestamp: Date.now(),
    });
    return { item: data.item, stats: data.stats };
  }

  async deleteWorkingMemory(agentId: AgentId, itemId: string): Promise<BrainStorageStats> {
    const res = await fetch(`/api/brains/${agentId}/working-memory/${encodeURIComponent(itemId)}`, {
      method: 'DELETE',
      headers: getOwnerHeader(),
    });
    const data = await parseJsonResponse<{ stats?: BrainStorageStats; error?: string }>(res, 'Working Memory');
    if (!data.stats) throw new Error(data.error || 'Could not delete working memory item.');
    return data.stats;
  }

  async clearWorkingMemory(agentId: AgentId, keepPinned = true): Promise<{ cleared: number; stats: BrainStorageStats }> {
    const res = await fetch(`/api/brains/${agentId}/working-memory?keepPinned=${keepPinned ? '1' : '0'}`, {
      method: 'DELETE',
      headers: getOwnerHeader(),
    });
    const data = await parseJsonResponse<{ cleared?: number; stats?: BrainStorageStats; error?: string }>(res, 'Working Memory');
    if (!data.stats) throw new Error(data.error || 'Could not clear working memory.');
    return { cleared: data.cleared || 0, stats: data.stats };
  }

  // --- Learning Queue (Approval-Gated) ---

  async listLearningCandidates(
    agentId: AgentId,
    status: LearningCandidateStatus | 'all' = 'all'
  ): Promise<LearningCandidateRecord[]> {
    const res = await fetch(`/api/brains/${agentId}/learning-candidates?status=${encodeURIComponent(status)}`, {
      headers: getOwnerHeader(),
    });
    if (!res.ok) return [];
    const data = await safeParseJsonBody<{ candidates?: LearningCandidateRecord[] }>(res);
    return data?.candidates || [];
  }

  async proposeLearningCandidate(
    agentId: AgentId,
    input: {
      title: string;
      lesson: string;
      memoryType?: BrainMemoryType;
      category?: string;
      tags?: string[];
      language?: BrainLanguage;
      sourceKind?: LearningCandidateRecord['sourceKind'];
      sourceNote?: string;
      relatedMemoryIds?: string[];
      confidenceNote?: string;
    }
  ): Promise<{ candidate: LearningCandidateRecord; stats: BrainStorageStats }> {
    const res = await fetch(`/api/brains/${agentId}/learning-candidates`, {
      method: 'POST',
      headers: getOwnerHeader(),
      body: JSON.stringify(input),
    });
    const data = await parseJsonResponse<{ candidate?: LearningCandidateRecord; stats?: BrainStorageStats; error?: string }>(res, 'Learning Queue');
    if (!data.candidate || !data.stats) {
      throw new Error(data.error || 'Could not queue learning proposal.');
    }
    this.emitCognitiveEvent({
      agentId,
      moduleId: 'learning',
      state: 'active',
      label: `Queued lesson for review: ${data.candidate.title}`,
      timestamp: Date.now(),
    });
    return { candidate: data.candidate, stats: data.stats };
  }

  async resolveLearningCandidate(
    agentId: AgentId,
    candidateId: string,
    decision: 'approved' | 'rejected',
    overrides?: { title?: string; lesson?: string; category?: string; memoryType?: BrainMemoryType; tags?: string[] }
  ): Promise<{ candidate: LearningCandidateRecord; promotedMemory?: BrainMemoryRecord; stats: BrainStorageStats }> {
    const res = await fetch(
      `/api/brains/${agentId}/learning-candidates/${encodeURIComponent(candidateId)}/resolve`,
      {
        method: 'POST',
        headers: getOwnerHeader(),
        body: JSON.stringify({ decision, overrides }),
      }
    );
    const data = await parseJsonResponse<{
      candidate?: LearningCandidateRecord;
      promotedMemory?: BrainMemoryRecord;
      stats?: BrainStorageStats;
      error?: string;
    }>(res, 'Learning Queue');
    if (!data.candidate || !data.stats) {
      throw new Error(data.error || 'Could not resolve learning proposal.');
    }
    if (data.promotedMemory) {
      void mirrorMemoryToFirestore(data.promotedMemory);
      this.emitCognitiveEvent({
        agentId,
        moduleId: 'long_term_memory',
        state: 'completed',
        label: `Approved learning promoted: ${data.promotedMemory.title}`,
        memoryIds: [data.promotedMemory.id],
        timestamp: Date.now(),
      });
    } else {
      this.emitCognitiveEvent({
        agentId,
        moduleId: 'learning',
        state: 'completed',
        label: `Learning proposal rejected: ${data.candidate.title}`,
        timestamp: Date.now(),
      });
    }
    return { candidate: data.candidate, promotedMemory: data.promotedMemory, stats: data.stats };
  }

  async deleteLearningCandidate(agentId: AgentId, candidateId: string): Promise<BrainStorageStats> {
    const res = await fetch(`/api/brains/${agentId}/learning-candidates/${encodeURIComponent(candidateId)}`, {
      method: 'DELETE',
      headers: getOwnerHeader(),
    });
    const data = await parseJsonResponse<{ stats?: BrainStorageStats; error?: string }>(res, 'Learning Queue');
    if (!data.stats) throw new Error(data.error || 'Could not delete learning item.');
    return data.stats;
  }

  // --- Cognitive Traces ---

  async appendCognitiveTrace(
    agentId: AgentId,
    trace: Partial<CognitiveTraceRecord> & { inputPreview: string }
  ): Promise<CognitiveTraceRecord | null> {
    try {
      const res = await fetch(`/api/brains/${agentId}/cognitive-traces`, {
        method: 'POST',
        headers: getOwnerHeader(),
        body: JSON.stringify(trace),
      });
      if (!res.ok) return null;
      const data = await safeParseJsonBody<{ trace?: CognitiveTraceRecord }>(res);
      return data?.trace || null;
    } catch {
      return null;
    }
  }

  async clearCognitiveTraces(agentId: AgentId): Promise<{ cleared: number; stats: BrainStorageStats }> {
    const res = await fetch(`/api/brains/${agentId}/cognitive-traces`, {
      method: 'DELETE',
      headers: getOwnerHeader(),
    });
    const data = await parseJsonResponse<{ cleared?: number; stats?: BrainStorageStats; error?: string }>(res, 'Cognitive Traces');
    if (!data.stats) throw new Error(data.error || 'Could not clear cognitive traces.');
    return { cleared: data.cleared || 0, stats: data.stats };
  }
}

export const brainClient = new BrainClientService();
