import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { AgentId } from '../types/agents.ts';
import {
  BRAIN_IDS,
  BRAIN_LABELS,
  type BrainAuditLogRecord,
  type BrainConfig,
  type BrainConversationRecord,
  type BrainExportBundle,
  type BrainLanguage,
  type BrainMemoryRecord,
  type BrainMemorySource,
  type BrainMemoryType,
  type BrainShareRequestRecord,
  type BrainSnapshot,
  type BrainStorageStats,
  type BrainVisibility,
  type CognitiveDecisionOutcome,
  type CognitivePlanStep,
  type CognitiveTraceRecord,
  type LearningCandidateRecord,
  type LearningCandidateStatus,
  type WorkingMemoryItem,
  type WorkingMemoryKind,
} from '../types/brain.ts';
import { detectSensitiveSecret } from '../services/MemorySecurity.ts';

const DATA_ROOT = path.resolve(process.cwd(), 'data', 'brains');

const VALID_TYPES = new Set<BrainMemoryType>([
  'long_term',
  'preference',
  'project',
  'coding',
  'important_chat',
]);
const VALID_LANGS = new Set<BrainLanguage>(['English', 'Bengali', 'Hindi']);
const VALID_SOURCES = new Set<BrainMemorySource>([
  'manual',
  'chat',
  'voice',
  'import',
  'migration',
  'shared',
  'learning',
]);
const VALID_WM_KINDS = new Set<WorkingMemoryKind>(['goal', 'note', 'task', 'context']);
const VALID_LEARNING_SOURCES = new Set<LearningCandidateRecord['sourceKind']>([
  'feedback_positive',
  'feedback_correction',
  'task_outcome',
  'agent_proposal',
]);
const VALID_DECISION_OUTCOMES = new Set<CognitiveDecisionOutcome>([
  'responded',
  'handed_over',
  'executed',
  'awaiting_confirmation',
  'blocked',
  'error',
]);
const MAX_COGNITIVE_TRACES = 100;

export function isValidBrainId(raw: unknown): raw is AgentId {
  return typeof raw === 'string' && (BRAIN_IDS as string[]).includes(raw);
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
}

function cleanTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out = new Set<string>();
  for (const t of raw) {
    if (typeof t === 'string') {
      const c = t.trim().toLowerCase().slice(0, 32);
      if (c.length >= 2) out.add(c);
    }
    if (out.size >= 8) break;
  }
  return Array.from(out);
}

function safeJsonParseArray(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

class FiveBrainSQLiteStore {
  private dbs = new Map<AgentId, DatabaseSync>();

  constructor() {
    fs.mkdirSync(DATA_ROOT, { recursive: true });
    for (const id of BRAIN_IDS) {
      this.getDb(id);
    }
  }

  getDbPath(agentId: AgentId): string {
    return path.join(DATA_ROOT, `${agentId}_brain.db`);
  }

  getDb(agentId: AgentId): DatabaseSync {
    const existing = this.dbs.get(agentId);
    if (existing) return existing;

    fs.mkdirSync(DATA_ROOT, { recursive: true });
    const filePath = this.getDbPath(agentId);
    const db = new DatabaseSync(filePath);
    db.exec(`PRAGMA journal_mode = WAL;`);
    db.exec(`PRAGMA foreign_keys = ON;`);
    db.exec(`
      CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        memory_type TEXT NOT NULL,
        category TEXT NOT NULL,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        summary TEXT NOT NULL,
        tags_json TEXT NOT NULL,
        language TEXT NOT NULL,
        importance INTEGER NOT NULL,
        source TEXT NOT NULL,
        visibility TEXT NOT NULL,
        retrieval_count INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_memories_agent_type ON memories(agent_id, memory_type);
      CREATE INDEX IF NOT EXISTS idx_memories_updated ON memories(updated_at DESC);

      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        role TEXT NOT NULL,
        text TEXT NOT NULL,
        language TEXT NOT NULL,
        is_important INTEGER NOT NULL DEFAULT 0,
        session_id TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_conv_created ON conversations(created_at DESC);

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        action TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        summary TEXT NOT NULL,
        timestamp INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_audit_ts ON audit_logs(timestamp DESC);

      CREATE TABLE IF NOT EXISTS share_requests (
        id TEXT PRIMARY KEY,
        from_agent TEXT NOT NULL,
        to_agent TEXT NOT NULL,
        memory_id TEXT NOT NULL,
        memory_title TEXT NOT NULL,
        reason TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        resolved_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS config (
        agent_id TEXT PRIMARY KEY,
        auto_capture INTEGER NOT NULL,
        max_context_items INTEGER NOT NULL,
        retention_days INTEGER NOT NULL,
        require_share_confirmation INTEGER NOT NULL,
        allow_export INTEGER NOT NULL,
        allowed_share_targets_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS working_memory (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        pinned INTEGER NOT NULL DEFAULT 0,
        session_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_wm_updated ON working_memory(pinned DESC, updated_at DESC);

      CREATE TABLE IF NOT EXISTS learning_candidates (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        title TEXT NOT NULL,
        lesson TEXT NOT NULL,
        memory_type TEXT NOT NULL,
        category TEXT NOT NULL,
        tags_json TEXT NOT NULL,
        language TEXT NOT NULL,
        source_kind TEXT NOT NULL,
        source_note TEXT NOT NULL,
        related_memory_ids_json TEXT NOT NULL,
        confidence_note TEXT NOT NULL,
        status TEXT NOT NULL,
        promoted_memory_id TEXT,
        created_at INTEGER NOT NULL,
        resolved_at INTEGER
      );

      CREATE INDEX IF NOT EXISTS idx_lc_status_created ON learning_candidates(status, created_at DESC);

      CREATE TABLE IF NOT EXISTS cognitive_traces (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        input_preview TEXT NOT NULL,
        modality TEXT NOT NULL,
        language TEXT NOT NULL,
        attention_priority TEXT NOT NULL,
        attention_score INTEGER NOT NULL,
        attention_rationale TEXT NOT NULL,
        extracted_entities_json TEXT NOT NULL,
        retrieved_memory_ids_json TEXT NOT NULL,
        retrieved_count INTEGER NOT NULL,
        working_memory_count INTEGER NOT NULL,
        reasoning_summary TEXT NOT NULL,
        alternatives_json TEXT NOT NULL,
        plan_steps_json TEXT NOT NULL,
        decision_outcome TEXT NOT NULL,
        decision_reason TEXT NOT NULL,
        monitoring_flags_json TEXT NOT NULL,
        uncertainty_note TEXT NOT NULL,
        duration_ms INTEGER NOT NULL,
        error TEXT,
        timestamp INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_ct_ts ON cognitive_traces(timestamp DESC);
    `);

    // Ensure default config row exists for this brain
    const cfgRow = db.prepare(`SELECT agent_id FROM config WHERE agent_id = ?`).get(agentId);
    if (!cfgRow) {
      const others = BRAIN_IDS.filter((b) => b !== agentId);
      db.prepare(`
        INSERT INTO config (
          agent_id, auto_capture, max_context_items, retention_days,
          require_share_confirmation, allow_export, allowed_share_targets_json, updated_at
        ) VALUES (?, 1, 10, 365, 1, 1, ?, ?)
      `).run(agentId, JSON.stringify(others), Date.now());
    }

    this.dbs.set(agentId, db);
    return db;
  }

  private logAudit(
    agentId: AgentId,
    action: BrainAuditLogRecord['action'],
    targetType: BrainAuditLogRecord['targetType'],
    targetId: string,
    summary: string
  ): void {
    const db = this.getDb(agentId);
    db.prepare(`
      INSERT INTO audit_logs (id, agent_id, action, target_type, target_id, summary, timestamp)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(makeId('aud'), agentId, action, targetType, targetId.slice(0, 80), summary.slice(0, 300), Date.now());
  }

  private mapMemory(row: Record<string, unknown>): BrainMemoryRecord {
    return {
      id: String(row.id),
      agentId: row.agent_id as AgentId,
      memoryType: row.memory_type as BrainMemoryType,
      category: String(row.category),
      title: String(row.title),
      content: String(row.content),
      summary: String(row.summary),
      tags: safeJsonParseArray(row.tags_json),
      language: row.language as BrainLanguage,
      importance: Number(row.importance) || 3,
      source: row.source as BrainMemorySource,
      visibility: row.visibility as BrainVisibility,
      retrievalCount: Number(row.retrieval_count) || 0,
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
    };
  }

  private mapConversation(row: Record<string, unknown>): BrainConversationRecord {
    return {
      id: String(row.id),
      agentId: row.agent_id as AgentId,
      role: row.role as BrainConversationRecord['role'],
      text: String(row.text),
      language: row.language as BrainLanguage,
      isImportant: Number(row.is_important) === 1,
      sessionId: String(row.session_id),
      createdAt: Number(row.created_at),
    };
  }

  private mapAudit(row: Record<string, unknown>): BrainAuditLogRecord {
    return {
      id: String(row.id),
      agentId: row.agent_id as AgentId,
      action: row.action as BrainAuditLogRecord['action'],
      targetType: row.target_type as BrainAuditLogRecord['targetType'],
      targetId: String(row.target_id),
      summary: String(row.summary),
      timestamp: Number(row.timestamp),
    };
  }

  private mapShare(row: Record<string, unknown>): BrainShareRequestRecord {
    return {
      id: String(row.id),
      fromAgent: row.from_agent as AgentId,
      toAgent: row.to_agent as AgentId,
      memoryId: String(row.memory_id),
      memoryTitle: String(row.memory_title),
      reason: String(row.reason),
      status: row.status as BrainShareRequestRecord['status'],
      createdAt: Number(row.created_at),
      ...(row.resolved_at != null ? { resolvedAt: Number(row.resolved_at) } : {}),
    };
  }

  private mapWorkingMemory(row: Record<string, unknown>): WorkingMemoryItem {
    return {
      id: String(row.id),
      agentId: row.agent_id as AgentId,
      kind: (VALID_WM_KINDS.has(row.kind as WorkingMemoryKind) ? row.kind : 'note') as WorkingMemoryKind,
      title: String(row.title),
      content: String(row.content),
      pinned: Number(row.pinned) === 1,
      sessionId: String(row.session_id || 'active'),
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
    };
  }

  private mapLearningCandidate(row: Record<string, unknown>): LearningCandidateRecord {
    const statusRaw = String(row.status);
    const status: LearningCandidateStatus =
      statusRaw === 'approved' || statusRaw === 'rejected' ? statusRaw : 'pending';
    return {
      id: String(row.id),
      agentId: row.agent_id as AgentId,
      title: String(row.title),
      lesson: String(row.lesson),
      memoryType: (VALID_TYPES.has(row.memory_type as BrainMemoryType) ? row.memory_type : 'long_term') as BrainMemoryType,
      category: String(row.category || 'general'),
      tags: safeJsonParseArray(row.tags_json),
      language: (VALID_LANGS.has(row.language as BrainLanguage) ? row.language : 'English') as BrainLanguage,
      sourceKind: (VALID_LEARNING_SOURCES.has(row.source_kind as LearningCandidateRecord['sourceKind'])
        ? row.source_kind
        : 'agent_proposal') as LearningCandidateRecord['sourceKind'],
      sourceNote: String(row.source_note || ''),
      relatedMemoryIds: safeJsonParseArray(row.related_memory_ids_json),
      confidenceNote: String(row.confidence_note || ''),
      status,
      ...(row.promoted_memory_id ? { promotedMemoryId: String(row.promoted_memory_id) } : {}),
      createdAt: Number(row.created_at),
      ...(row.resolved_at != null ? { resolvedAt: Number(row.resolved_at) } : {}),
    };
  }

  private mapCognitiveTrace(row: Record<string, unknown>): CognitiveTraceRecord {
    let planSteps: CognitivePlanStep[] = [];
    if (typeof row.plan_steps_json === 'string') {
      try {
        const parsed = JSON.parse(row.plan_steps_json);
        if (Array.isArray(parsed)) {
          planSteps = parsed
            .filter((s) => s && typeof s === 'object' && typeof s.label === 'string')
            .slice(0, 12)
            .map((s, idx) => ({
              id: typeof s.id === 'string' ? s.id.slice(0, 40) : `step_${idx + 1}`,
              label: String(s.label).slice(0, 220),
              status:
                s.status === 'running' ||
                s.status === 'completed' ||
                s.status === 'awaiting_approval' ||
                s.status === 'blocked'
                  ? s.status
                  : 'pending',
            }));
        }
      } catch {
        planSteps = [];
      }
    }
    const modalityRaw = String(row.modality);
    const modality: CognitiveTraceRecord['modality'] =
      modalityRaw === 'voice' || modalityRaw === 'image' || modalityRaw === 'multimodal' ? modalityRaw : 'text';
    const prioRaw = String(row.attention_priority);
    const attentionPriority: CognitiveTraceRecord['attentionPriority'] =
      prioRaw === 'low' || prioRaw === 'high' || prioRaw === 'urgent' ? prioRaw : 'normal';
    const outcomeRaw = String(row.decision_outcome);
    const decisionOutcome: CognitiveDecisionOutcome = VALID_DECISION_OUTCOMES.has(outcomeRaw as CognitiveDecisionOutcome)
      ? (outcomeRaw as CognitiveDecisionOutcome)
      : 'responded';

    return {
      id: String(row.id),
      agentId: row.agent_id as AgentId,
      inputPreview: String(row.input_preview || ''),
      modality,
      language: (VALID_LANGS.has(row.language as BrainLanguage) ? row.language : 'English') as BrainLanguage,
      attentionPriority,
      attentionScore: Math.max(1, Math.min(100, Number(row.attention_score) || 50)),
      attentionRationale: String(row.attention_rationale || ''),
      extractedEntities: safeJsonParseArray(row.extracted_entities_json),
      retrievedMemoryIds: safeJsonParseArray(row.retrieved_memory_ids_json),
      retrievedCount: Number(row.retrieved_count) || 0,
      workingMemoryCount: Number(row.working_memory_count) || 0,
      reasoningSummary: String(row.reasoning_summary || ''),
      alternativesConsidered: safeJsonParseArray(row.alternatives_json),
      planSteps,
      decisionOutcome,
      decisionReason: String(row.decision_reason || ''),
      selfMonitoringFlags: safeJsonParseArray(row.monitoring_flags_json),
      uncertaintyNote: String(row.uncertainty_note || ''),
      durationMs: Math.max(0, Number(row.duration_ms) || 0),
      ...(row.error ? { error: String(row.error) } : {}),
      timestamp: Number(row.timestamp),
    };
  }

  getConfig(agentId: AgentId): BrainConfig {
    const db = this.getDb(agentId);
    const row = db
      .prepare(`SELECT * FROM config WHERE agent_id = ?`)
      .get(agentId) as Record<string, unknown> | undefined;
    if (!row) {
      return {
        agentId,
        autoCapture: true,
        maxContextItems: 10,
        retentionDays: 365,
        requireShareConfirmation: true,
        allowExport: true,
        allowedShareTargets: BRAIN_IDS.filter((b) => b !== agentId),
        updatedAt: Date.now(),
      };
    }
    return {
      agentId,
      autoCapture: Number(row.auto_capture) === 1,
      maxContextItems: Math.max(1, Math.min(50, Number(row.max_context_items) || 10)),
      retentionDays: Math.max(1, Math.min(3650, Number(row.retention_days) || 365)),
      requireShareConfirmation: Number(row.require_share_confirmation) === 1,
      allowExport: Number(row.allow_export) === 1,
      allowedShareTargets: safeJsonParseArray(row.allowed_share_targets_json).filter((id): id is AgentId =>
        isValidBrainId(id) && id !== agentId
      ),
      updatedAt: Number(row.updated_at),
    };
  }

  updateConfig(agentId: AgentId, partial: Partial<BrainConfig>): BrainConfig {
    const cur = this.getConfig(agentId);
    const next: BrainConfig = {
      agentId,
      autoCapture: typeof partial.autoCapture === 'boolean' ? partial.autoCapture : cur.autoCapture,
      maxContextItems:
        typeof partial.maxContextItems === 'number'
          ? Math.max(1, Math.min(50, Math.round(partial.maxContextItems)))
          : cur.maxContextItems,
      retentionDays:
        typeof partial.retentionDays === 'number'
          ? Math.max(1, Math.min(3650, Math.round(partial.retentionDays)))
          : cur.retentionDays,
      requireShareConfirmation:
        typeof partial.requireShareConfirmation === 'boolean'
          ? partial.requireShareConfirmation
          : cur.requireShareConfirmation,
      allowExport: typeof partial.allowExport === 'boolean' ? partial.allowExport : cur.allowExport,
      allowedShareTargets: Array.isArray(partial.allowedShareTargets)
        ? partial.allowedShareTargets.filter((id): id is AgentId => isValidBrainId(id) && id !== agentId)
        : cur.allowedShareTargets,
      updatedAt: Date.now(),
    };
    const db = this.getDb(agentId);
    db.prepare(`
      UPDATE config SET
        auto_capture = ?, max_context_items = ?, retention_days = ?,
        require_share_confirmation = ?, allow_export = ?,
        allowed_share_targets_json = ?, updated_at = ?
      WHERE agent_id = ?
    `).run(
      next.autoCapture ? 1 : 0,
      next.maxContextItems,
      next.retentionDays,
      next.requireShareConfirmation ? 1 : 0,
      next.allowExport ? 1 : 0,
      JSON.stringify(next.allowedShareTargets),
      next.updatedAt,
      agentId
    );
    this.logAudit(agentId, 'config_update', 'config', agentId, `Updated ${BRAIN_LABELS[agentId]} retrieval & privacy settings.`);
    return next;
  }

  getStats(agentId: AgentId, ownerUid = 'local'): BrainStorageStats {
    const db = this.getDb(agentId);
    const dbPath = this.getDbPath(agentId);
    let dbSizeBytes = 0;
    let walSizeBytes = 0;
    try {
      if (fs.existsSync(dbPath)) dbSizeBytes = fs.statSync(dbPath).size;
      const walPath = `${dbPath}-wal`;
      if (fs.existsSync(walPath)) walSizeBytes = fs.statSync(walPath).size;
    } catch {
      // keep 0 if stat unavailable
    }

    const memCountRow = db.prepare(`SELECT COUNT(*) AS c, MAX(updated_at) AS mx FROM memories WHERE agent_id = ?`).get(agentId) as { c: number; mx: number | null };
    const wmCountRow = db.prepare(`SELECT COUNT(*) AS c, MAX(updated_at) AS mx FROM working_memory WHERE agent_id = ?`).get(agentId) as { c: number; mx: number | null };
    const lcPendingRow = db.prepare(`SELECT COUNT(*) AS c FROM learning_candidates WHERE agent_id = ? AND status = 'pending'`).get(agentId) as { c: number };
    const lcApprovedRow = db.prepare(`SELECT COUNT(*) AS c FROM learning_candidates WHERE agent_id = ? AND status = 'approved'`).get(agentId) as { c: number };
    const ctCountRow = db.prepare(`SELECT COUNT(*) AS c, MAX(timestamp) AS mx FROM cognitive_traces WHERE agent_id = ?`).get(agentId) as { c: number; mx: number | null };
    const convCountRow = db.prepare(`SELECT COUNT(*) AS c, SUM(CASE WHEN is_important = 1 THEN 1 ELSE 0 END) AS imp, MAX(created_at) AS mx FROM conversations WHERE agent_id = ?`).get(agentId) as { c: number; imp: number | null; mx: number | null };
    const auditCountRow = db.prepare(`SELECT COUNT(*) AS c FROM audit_logs WHERE agent_id = ?`).get(agentId) as { c: number };
    const shareCountRow = db.prepare(`SELECT COUNT(*) AS c FROM share_requests WHERE to_agent = ? AND status = 'pending'`).get(agentId) as { c: number };

    const countsByType: Record<BrainMemoryType, number> = {
      long_term: 0,
      preference: 0,
      project: 0,
      coding: 0,
      important_chat: 0,
    };
    const typeRows = db.prepare(`SELECT memory_type, COUNT(*) AS c FROM memories WHERE agent_id = ? GROUP BY memory_type`).all(agentId) as Array<{ memory_type: string; c: number }>;
    for (const r of typeRows) {
      if (VALID_TYPES.has(r.memory_type as BrainMemoryType)) {
        countsByType[r.memory_type as BrainMemoryType] = Number(r.c);
      }
    }

    const countsByCategory: Record<string, number> = {};
    const catRows = db.prepare(`SELECT category, COUNT(*) AS c FROM memories WHERE agent_id = ? GROUP BY category`).all(agentId) as Array<{ category: string; c: number }>;
    for (const r of catRows) {
      countsByCategory[String(r.category)] = Number(r.c);
    }

    const lastUpdatedAt =
      Math.max(
        Number(memCountRow.mx || 0),
        Number(convCountRow.mx || 0),
        Number(wmCountRow.mx || 0),
        Number(ctCountRow.mx || 0)
      ) || null;
    const safeUid = ownerUid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'local';

    return {
      agentId,
      brainLabel: BRAIN_LABELS[agentId],
      engine: 'sqlite',
      dbFilePath: path.relative(process.cwd(), dbPath).replace(/\\/g, '/'),
      dbSizeBytes,
      walSizeBytes,
      totalDiskBytes: dbSizeBytes + walSizeBytes,
      firestoreCollectionPath: `/users/${safeUid}/brains/${agentId}`,
      memoryCount: Number(memCountRow.c || 0),
      workingMemoryCount: Number(wmCountRow.c || 0),
      pendingLearningCount: Number(lcPendingRow.c || 0),
      approvedLearningCount: Number(lcApprovedRow.c || 0),
      cognitiveTraceCount: Number(ctCountRow.c || 0),
      conversationCount: Number(convCountRow.c || 0),
      importantConversationCount: Number(convCountRow.imp || 0),
      auditLogCount: Number(auditCountRow.c || 0),
      pendingShareRequests: Number(shareCountRow.c || 0),
      countsByType,
      countsByCategory,
      lastUpdatedAt,
    };
  }

  listMemories(
    agentId: AgentId,
    opts?: { query?: string; memoryType?: string; category?: string; language?: string; recordRetrieval?: boolean }
  ): BrainMemoryRecord[] {
    const db = this.getDb(agentId);
    const clauses: string[] = ['agent_id = ?'];
    const params: Array<string | number> = [agentId];

    if (opts?.memoryType && opts.memoryType !== 'all' && VALID_TYPES.has(opts.memoryType as BrainMemoryType)) {
      clauses.push('memory_type = ?');
      params.push(opts.memoryType);
    }
    if (opts?.category && opts.category !== 'all') {
      clauses.push('category = ?');
      params.push(opts.category.slice(0, 40));
    }
    if (opts?.language && opts.language !== 'all' && VALID_LANGS.has(opts.language as BrainLanguage)) {
      clauses.push('language = ?');
      params.push(opts.language);
    }
    const q = opts?.query?.trim();
    if (q) {
      const like = `%${q.slice(0, 120)}%`;
      clauses.push('(title LIKE ? OR content LIKE ? OR summary LIKE ? OR tags_json LIKE ? OR category LIKE ?)');
      params.push(like, like, like, like, like);
    }

    const rows = db
      .prepare(`SELECT * FROM memories WHERE ${clauses.join(' AND ')} ORDER BY updated_at DESC LIMIT 300`)
      .all(...params) as Array<Record<string, unknown>>;
    const results = rows.map((r) => this.mapMemory(r));

    if (opts?.recordRetrieval && q && results.length > 0) {
      const incStmt = db.prepare(`UPDATE memories SET retrieval_count = retrieval_count + 1 WHERE id = ? AND agent_id = ?`);
      for (const rec of results.slice(0, 12)) {
        incStmt.run(rec.id, agentId);
        rec.retrievalCount += 1;
      }
      this.logAudit(agentId, 'retrieve', 'memory', results[0].id, `Retrieved ${results.length} record(s) for query "${q.slice(0, 60)}".`);
    }

    return results;
  }

  createMemory(
    agentId: AgentId,
    input: {
      id?: string;
      memoryType?: BrainMemoryType;
      category?: string;
      title: string;
      content: string;
      summary?: string;
      tags?: string[];
      language?: BrainLanguage;
      importance?: number;
      source?: BrainMemorySource;
      visibility?: BrainVisibility;
      createdAt?: number;
      updatedAt?: number;
    },
    skipAudit = false
  ): { ok: true; record: BrainMemoryRecord } | { ok: false; error: string } {
    const title = String(input.title || '').trim().slice(0, 140);
    const content = String(input.content || '').trim().slice(0, 2000);
    if (!title || !content) {
      return { ok: false, error: 'Title and content are required.' };
    }
    const secretCheck = detectSensitiveSecret(`${title}\n${content}`);
    if (secretCheck.blocked) {
      return { ok: false, error: secretCheck.reason || 'Sensitive secret blocked.' };
    }

    const memoryType: BrainMemoryType = input.memoryType && VALID_TYPES.has(input.memoryType) ? input.memoryType : 'long_term';
    const category = String(input.category || memoryType).trim().slice(0, 40) || 'general';
    const summary = String(input.summary || `${title}: ${content}`).trim().slice(0, 400);
    const language: BrainLanguage = input.language && VALID_LANGS.has(input.language) ? input.language : 'English';
    const source: BrainMemorySource = input.source && VALID_SOURCES.has(input.source) ? input.source : 'manual';
    const visibility: BrainVisibility = input.visibility === 'shareable' ? 'shareable' : 'private';
    const importance = Math.max(1, Math.min(5, Math.round(Number(input.importance) || 3)));
    const tags = cleanTags(input.tags);
    const now = Date.now();
    const id = (input.id && /^[a-zA-Z0-9_-]{4,80}$/.test(input.id)) ? input.id : makeId(`${agentId}_m`);

    const record: BrainMemoryRecord = {
      id,
      agentId,
      memoryType,
      category,
      title,
      content,
      summary,
      tags,
      language,
      importance,
      source,
      visibility,
      retrievalCount: 0,
      createdAt: typeof input.createdAt === 'number' && input.createdAt > 0 ? input.createdAt : now,
      updatedAt: typeof input.updatedAt === 'number' && input.updatedAt > 0 ? input.updatedAt : now,
    };

    const db = this.getDb(agentId);
    db.prepare(`
      INSERT OR REPLACE INTO memories (
        id, agent_id, memory_type, category, title, content, summary, tags_json,
        language, importance, source, visibility, retrieval_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      record.id, record.agentId, record.memoryType, record.category, record.title,
      record.content, record.summary, JSON.stringify(record.tags), record.language,
      record.importance, record.source, record.visibility, record.retrievalCount,
      record.createdAt, record.updatedAt
    );

    if (!skipAudit) {
      this.logAudit(agentId, source === 'migration' ? 'migrate' : 'create', 'memory', record.id, `Saved "${record.title}" (${record.memoryType}).`);
    }
    return { ok: true, record };
  }

  updateMemory(
    agentId: AgentId,
    memoryId: string,
    patch: Partial<BrainMemoryRecord>
  ): { ok: true; record: BrainMemoryRecord } | { ok: false; error: string } {
    const db = this.getDb(agentId);
    const existingRow = db
      .prepare(`SELECT * FROM memories WHERE id = ? AND agent_id = ?`)
      .get(memoryId, agentId) as Record<string, unknown> | undefined;
    if (!existingRow) {
      return { ok: false, error: `Memory not found in ${BRAIN_LABELS[agentId]}.` };
    }
    const existing = this.mapMemory(existingRow);

    const title = typeof patch.title === 'string' ? patch.title.trim().slice(0, 140) : existing.title;
    const content = typeof patch.content === 'string' ? patch.content.trim().slice(0, 2000) : existing.content;
    if (!title || !content) {
      return { ok: false, error: 'Title and content cannot be empty.' };
    }
    const secretCheck = detectSensitiveSecret(`${title}\n${content}`);
    if (secretCheck.blocked) {
      return { ok: false, error: secretCheck.reason || 'Sensitive secret blocked.' };
    }

    const updated: BrainMemoryRecord = {
      ...existing,
      memoryType: patch.memoryType && VALID_TYPES.has(patch.memoryType) ? patch.memoryType : existing.memoryType,
      category: typeof patch.category === 'string' && patch.category.trim() ? patch.category.trim().slice(0, 40) : existing.category,
      title,
      content,
      summary: typeof patch.summary === 'string' && patch.summary.trim() ? patch.summary.trim().slice(0, 400) : `${title}: ${content}`.slice(0, 400),
      tags: Array.isArray(patch.tags) ? cleanTags(patch.tags) : existing.tags,
      language: patch.language && VALID_LANGS.has(patch.language) ? patch.language : existing.language,
      importance: typeof patch.importance === 'number' ? Math.max(1, Math.min(5, Math.round(patch.importance))) : existing.importance,
      visibility: patch.visibility === 'shareable' || patch.visibility === 'private' ? patch.visibility : existing.visibility,
      updatedAt: Date.now(),
    };

    db.prepare(`
      UPDATE memories SET
        memory_type = ?, category = ?, title = ?, content = ?, summary = ?,
        tags_json = ?, language = ?, importance = ?, visibility = ?, updated_at = ?
      WHERE id = ? AND agent_id = ?
    `).run(
      updated.memoryType, updated.category, updated.title, updated.content, updated.summary,
      JSON.stringify(updated.tags), updated.language, updated.importance, updated.visibility,
      updated.updatedAt, updated.id, agentId
    );
    this.logAudit(agentId, 'update', 'memory', updated.id, `Updated "${updated.title}".`);
    return { ok: true, record: updated };
  }

  deleteMemories(agentId: AgentId, ids: string[]): number {
    if (!Array.isArray(ids) || ids.length === 0) return 0;
    const db = this.getDb(agentId);
    const delStmt = db.prepare(`DELETE FROM memories WHERE id = ? AND agent_id = ?`);
    let removed = 0;
    for (const id of ids.slice(0, 200)) {
      const res = delStmt.run(String(id), agentId);
      if (res.changes && Number(res.changes) > 0) removed += Number(res.changes);
    }
    if (removed > 0) {
      this.logAudit(agentId, 'delete', 'memory', String(ids[0]), `Deleted ${removed} memory record(s).`);
    }
    return removed;
  }

  listConversations(agentId: AgentId, importantOnly = false): BrainConversationRecord[] {
    const db = this.getDb(agentId);
    const sql = importantOnly
      ? `SELECT * FROM conversations WHERE agent_id = ? AND is_important = 1 ORDER BY created_at DESC LIMIT 200`
      : `SELECT * FROM conversations WHERE agent_id = ? ORDER BY created_at DESC LIMIT 200`;
    const rows = db.prepare(sql).all(agentId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapConversation(r));
  }

  appendConversation(
    agentId: AgentId,
    input: { role: 'user' | 'agent' | 'system'; text: string; language?: BrainLanguage; isImportant?: boolean; sessionId?: string }
  ): BrainConversationRecord | null {
    const text = String(input.text || '').trim().slice(0, 2000);
    if (!text) return null;
    if (detectSensitiveSecret(text).blocked) return null;
    const rec: BrainConversationRecord = {
      id: makeId(`${agentId}_c`),
      agentId,
      role: input.role === 'user' || input.role === 'system' ? input.role : 'agent',
      text,
      language: input.language && VALID_LANGS.has(input.language) ? input.language : 'English',
      isImportant: Boolean(input.isImportant),
      sessionId: String(input.sessionId || 'default').slice(0, 80),
      createdAt: Date.now(),
    };
    const db = this.getDb(agentId);
    db.prepare(`
      INSERT INTO conversations (id, agent_id, role, text, language, is_important, session_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(rec.id, rec.agentId, rec.role, rec.text, rec.language, rec.isImportant ? 1 : 0, rec.sessionId, rec.createdAt);
    return rec;
  }

  toggleConversationImportant(agentId: AgentId, msgId: string, isImportant: boolean): boolean {
    const db = this.getDb(agentId);
    const res = db.prepare(`UPDATE conversations SET is_important = ? WHERE id = ? AND agent_id = ?`).run(isImportant ? 1 : 0, msgId, agentId);
    if (Number(res.changes || 0) > 0 && isImportant) {
      const row = db.prepare(`SELECT * FROM conversations WHERE id = ? AND agent_id = ?`).get(msgId, agentId) as Record<string, unknown> | undefined;
      if (row) {
        this.createMemory(agentId, {
          memoryType: 'important_chat',
          category: 'important_chat',
          title: `Highlight (${row.role}): ${String(row.text).slice(0, 48)}`,
          content: String(row.text),
          language: row.language as BrainLanguage,
          source: 'chat',
          importance: 4,
          visibility: 'private',
        });
      }
    }
    return Number(res.changes || 0) > 0;
  }

  clearConversations(agentId: AgentId): number {
    const db = this.getDb(agentId);
    const res = db.prepare(`DELETE FROM conversations WHERE agent_id = ?`).run(agentId);
    const count = Number(res.changes || 0);
    this.logAudit(agentId, 'clear_conversations', 'conversation', agentId, `Cleared ${count} short-term conversation message(s). Long-term memory untouched.`);
    return count;
  }

  listAuditLogs(agentId: AgentId): BrainAuditLogRecord[] {
    const db = this.getDb(agentId);
    const rows = db.prepare(`SELECT * FROM audit_logs WHERE agent_id = ? ORDER BY timestamp DESC LIMIT 120`).all(agentId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapAudit(r));
  }

  listIncomingShareRequests(agentId: AgentId): BrainShareRequestRecord[] {
    const db = this.getDb(agentId);
    const rows = db.prepare(`SELECT * FROM share_requests WHERE to_agent = ? ORDER BY created_at DESC LIMIT 60`).all(agentId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapShare(r));
  }

  createShareRequest(
    fromAgent: AgentId,
    toAgent: AgentId,
    memoryId: string,
    reason: string
  ): { ok: true; request: BrainShareRequestRecord } | { ok: false; error: string } {
    if (fromAgent === toAgent) {
      return { ok: false, error: 'Cannot request memory from the same brain.' };
    }
    const targetConfig = this.getConfig(toAgent);
    if (!targetConfig.allowedShareTargets.includes(fromAgent)) {
      return { ok: false, error: `${BRAIN_LABELS[toAgent]} does not allow share requests from ${BRAIN_LABELS[fromAgent]}.` };
    }
    const targetDb = this.getDb(toAgent);
    const memRow = targetDb.prepare(`SELECT id, title FROM memories WHERE id = ? AND agent_id = ?`).get(memoryId, toAgent) as { id: string; title: string } | undefined;
    if (!memRow) {
      return { ok: false, error: `Requested memory not found inside ${BRAIN_LABELS[toAgent]}.` };
    }

    const req: BrainShareRequestRecord = {
      id: makeId('shr'),
      fromAgent,
      toAgent,
      memoryId: memRow.id,
      memoryTitle: memRow.title,
      reason: String(reason || `Context requested by ${BRAIN_LABELS[fromAgent]}`).slice(0, 300),
      status: 'pending',
      createdAt: Date.now(),
    };
    targetDb.prepare(`
      INSERT INTO share_requests (id, from_agent, to_agent, memory_id, memory_title, reason, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(req.id, req.fromAgent, req.toAgent, req.memoryId, req.memoryTitle, req.reason, req.status, req.createdAt);
    this.logAudit(toAgent, 'share_request', 'share', req.id, `${BRAIN_LABELS[fromAgent]} requested "${req.memoryTitle}". Waiting for user approval.`);
    return { ok: true, request: req };
  }

  resolveShareRequest(
    toAgent: AgentId,
    requestId: string,
    decision: 'approved' | 'denied'
  ): { ok: true; request: BrainShareRequestRecord; sharedRecord?: BrainMemoryRecord } | { ok: false; error: string } {
    const targetDb = this.getDb(toAgent);
    const row = targetDb.prepare(`SELECT * FROM share_requests WHERE id = ? AND to_agent = ?`).get(requestId, toAgent) as Record<string, unknown> | undefined;
    if (!row) {
      return { ok: false, error: 'Share request not found.' };
    }
    const req = this.mapShare(row);
    const resolvedAt = Date.now();
    targetDb.prepare(`UPDATE share_requests SET status = ?, resolved_at = ? WHERE id = ? AND to_agent = ?`).run(decision, resolvedAt, requestId, toAgent);
    req.status = decision;
    req.resolvedAt = resolvedAt;

    if (decision === 'approved') {
      const memRow = targetDb.prepare(`SELECT * FROM memories WHERE id = ? AND agent_id = ?`).get(req.memoryId, toAgent) as Record<string, unknown> | undefined;
      if (!memRow) {
        return { ok: false, error: 'Source memory was deleted before approval.' };
      }
      const srcMem = this.mapMemory(memRow);
      // Copy ONLY this explicitly approved record into the requester's brain
      const created = this.createMemory(req.fromAgent, {
        memoryType: srcMem.memoryType,
        category: `shared_from_${toAgent}`,
        title: `[From ${toAgent.toUpperCase()}] ${srcMem.title}`.slice(0, 140),
        content: srcMem.content,
        summary: srcMem.summary,
        tags: [...srcMem.tags.slice(0, 6), `from_${toAgent}`, 'shared'],
        language: srcMem.language,
        importance: srcMem.importance,
        source: 'shared',
        visibility: 'private',
      });
      this.logAudit(toAgent, 'share_approved', 'share', req.id, `Approved sharing "${srcMem.title}" with ${BRAIN_LABELS[req.fromAgent]}.`);
      return {
        ok: true,
        request: req,
        sharedRecord: created.ok ? created.record : undefined,
      };
    }

    this.logAudit(toAgent, 'share_denied', 'share', req.id, `Denied ${BRAIN_LABELS[req.fromAgent]} request for "${req.memoryTitle}".`);
    return { ok: true, request: req };
  }

  // --- Working Memory (active session goals, scratchpad, tasks) ---

  listWorkingMemory(agentId: AgentId): WorkingMemoryItem[] {
    const db = this.getDb(agentId);
    const rows = db
      .prepare(`SELECT * FROM working_memory WHERE agent_id = ? ORDER BY pinned DESC, updated_at DESC LIMIT 60`)
      .all(agentId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapWorkingMemory(r));
  }

  upsertWorkingMemory(
    agentId: AgentId,
    input: {
      id?: string;
      kind?: WorkingMemoryKind;
      title: string;
      content: string;
      pinned?: boolean;
      sessionId?: string;
    }
  ): { ok: true; item: WorkingMemoryItem } | { ok: false; error: string } {
    const title = String(input.title || '').trim().slice(0, 120);
    const content = String(input.content || '').trim().slice(0, 1000);
    if (!title || !content) {
      return { ok: false, error: 'Title and content are required.' };
    }
    const secretCheck = detectSensitiveSecret(`${title}\n${content}`);
    if (secretCheck.blocked) {
      return { ok: false, error: secretCheck.reason || 'Sensitive secret blocked.' };
    }
    const db = this.getDb(agentId);
    const now = Date.now();
    const id =
      input.id && /^[a-zA-Z0-9_-]{4,80}$/.test(input.id) ? input.id : makeId(`${agentId}_wm`);
    const existing = db
      .prepare(`SELECT created_at FROM working_memory WHERE id = ? AND agent_id = ?`)
      .get(id, agentId) as { created_at: number } | undefined;

    const item: WorkingMemoryItem = {
      id,
      agentId,
      kind: input.kind && VALID_WM_KINDS.has(input.kind) ? input.kind : 'note',
      title,
      content,
      pinned: Boolean(input.pinned),
      sessionId: String(input.sessionId || 'active').slice(0, 80),
      createdAt: existing?.created_at ? Number(existing.created_at) : now,
      updatedAt: now,
    };
    db.prepare(`
      INSERT OR REPLACE INTO working_memory (
        id, agent_id, kind, title, content, pinned, session_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      item.id,
      item.agentId,
      item.kind,
      item.title,
      item.content,
      item.pinned ? 1 : 0,
      item.sessionId,
      item.createdAt,
      item.updatedAt
    );
    this.logAudit(
      agentId,
      'working_memory_update',
      'working_memory',
      item.id,
      `${existing ? 'Updated' : 'Added'} working memory "${item.title}".`
    );
    return { ok: true, item };
  }

  deleteWorkingMemory(agentId: AgentId, itemId: string): boolean {
    const db = this.getDb(agentId);
    const res = db
      .prepare(`DELETE FROM working_memory WHERE id = ? AND agent_id = ?`)
      .run(itemId, agentId);
    if (Number(res.changes || 0) > 0) {
      this.logAudit(agentId, 'working_memory_update', 'working_memory', itemId, 'Removed a working memory item.');
      return true;
    }
    return false;
  }

  clearWorkingMemory(agentId: AgentId, keepPinned = true): number {
    const db = this.getDb(agentId);
    const res = keepPinned
      ? db.prepare(`DELETE FROM working_memory WHERE agent_id = ? AND pinned = 0`).run(agentId)
      : db.prepare(`DELETE FROM working_memory WHERE agent_id = ?`).run(agentId);
    const count = Number(res.changes || 0);
    if (count > 0) {
      this.logAudit(
        agentId,
        'working_memory_clear',
        'working_memory',
        agentId,
        `Cleared ${count} working memory item(s)${keepPinned ? ' (kept pinned)' : ''}.`
      );
    }
    return count;
  }

  // --- Learning System (Pending queue -> explicit Approve promotes to long-term memory) ---

  listLearningCandidates(
    agentId: AgentId,
    status?: LearningCandidateStatus | 'all'
  ): LearningCandidateRecord[] {
    const db = this.getDb(agentId);
    const rows =
      status && status !== 'all'
        ? (db
            .prepare(`SELECT * FROM learning_candidates WHERE agent_id = ? AND status = ? ORDER BY created_at DESC LIMIT 120`)
            .all(agentId, status) as Array<Record<string, unknown>>)
        : (db
            .prepare(`SELECT * FROM learning_candidates WHERE agent_id = ? ORDER BY created_at DESC LIMIT 120`)
            .all(agentId) as Array<Record<string, unknown>>);
    return rows.map((r) => this.mapLearningCandidate(r));
  }

  proposeLearningCandidate(
    agentId: AgentId,
    input: {
      id?: string;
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
  ): { ok: true; candidate: LearningCandidateRecord } | { ok: false; error: string } {
    const title = String(input.title || '').trim().slice(0, 140);
    const lesson = String(input.lesson || '').trim().slice(0, 1500);
    if (!title || !lesson) {
      return { ok: false, error: 'Title and lesson are required.' };
    }
    const secretCheck = detectSensitiveSecret(`${title}\n${lesson}`);
    if (secretCheck.blocked) {
      return { ok: false, error: secretCheck.reason || 'Sensitive secret blocked.' };
    }
    const db = this.getDb(agentId);
    const candidate: LearningCandidateRecord = {
      id:
        input.id && /^[a-zA-Z0-9_-]{4,80}$/.test(input.id)
          ? input.id
          : makeId(`${agentId}_lc`),
      agentId,
      title,
      lesson,
      memoryType:
        input.memoryType && VALID_TYPES.has(input.memoryType) ? input.memoryType : 'long_term',
      category: String(input.category || 'learning').trim().slice(0, 40) || 'learning',
      tags: cleanTags(input.tags),
      language: input.language && VALID_LANGS.has(input.language) ? input.language : 'English',
      sourceKind:
        input.sourceKind && VALID_LEARNING_SOURCES.has(input.sourceKind)
          ? input.sourceKind
          : 'agent_proposal',
      sourceNote: String(input.sourceNote || '').trim().slice(0, 300),
      relatedMemoryIds: Array.isArray(input.relatedMemoryIds)
        ? input.relatedMemoryIds
            .filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 80)
            .slice(0, 10)
        : [],
      confidenceNote: String(input.confidenceNote || 'Awaiting user review').trim().slice(0, 200),
      status: 'pending',
      createdAt: Date.now(),
    };
    db.prepare(`
      INSERT INTO learning_candidates (
        id, agent_id, title, lesson, memory_type, category, tags_json, language,
        source_kind, source_note, related_memory_ids_json, confidence_note, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
    `).run(
      candidate.id,
      candidate.agentId,
      candidate.title,
      candidate.lesson,
      candidate.memoryType,
      candidate.category,
      JSON.stringify(candidate.tags),
      candidate.language,
      candidate.sourceKind,
      candidate.sourceNote,
      JSON.stringify(candidate.relatedMemoryIds),
      candidate.confidenceNote,
      candidate.createdAt
    );
    this.logAudit(
      agentId,
      'learning_proposed',
      'learning',
      candidate.id,
      `Queued learning proposal "${candidate.title}" for owner approval.`
    );
    return { ok: true, candidate };
  }

  updateLearningCandidate(
    agentId: AgentId,
    candidateId: string,
    patch: Partial<Pick<LearningCandidateRecord, 'title' | 'lesson' | 'memoryType' | 'category' | 'tags' | 'language'>>
  ): { ok: true; candidate: LearningCandidateRecord } | { ok: false; error: string } {
    const db = this.getDb(agentId);
    const row = db
      .prepare(`SELECT * FROM learning_candidates WHERE id = ? AND agent_id = ?`)
      .get(candidateId, agentId) as Record<string, unknown> | undefined;
    if (!row) return { ok: false, error: 'Learning proposal not found.' };
    const cur = this.mapLearningCandidate(row);
    const title = typeof patch.title === 'string' ? patch.title.trim().slice(0, 140) : cur.title;
    const lesson = typeof patch.lesson === 'string' ? patch.lesson.trim().slice(0, 1500) : cur.lesson;
    if (!title || !lesson) return { ok: false, error: 'Title and lesson cannot be empty.' };
    const secretCheck = detectSensitiveSecret(`${title}\n${lesson}`);
    if (secretCheck.blocked) return { ok: false, error: secretCheck.reason || 'Sensitive secret blocked.' };

    const updated: LearningCandidateRecord = {
      ...cur,
      title,
      lesson,
      memoryType: patch.memoryType && VALID_TYPES.has(patch.memoryType) ? patch.memoryType : cur.memoryType,
      category: typeof patch.category === 'string' && patch.category.trim() ? patch.category.trim().slice(0, 40) : cur.category,
      tags: Array.isArray(patch.tags) ? cleanTags(patch.tags) : cur.tags,
      language: patch.language && VALID_LANGS.has(patch.language) ? patch.language : cur.language,
    };
    db.prepare(`
      UPDATE learning_candidates SET
        title = ?, lesson = ?, memory_type = ?, category = ?, tags_json = ?, language = ?
      WHERE id = ? AND agent_id = ?
    `).run(
      updated.title,
      updated.lesson,
      updated.memoryType,
      updated.category,
      JSON.stringify(updated.tags),
      updated.language,
      candidateId,
      agentId
    );
    return { ok: true, candidate: updated };
  }

  resolveLearningCandidate(
    agentId: AgentId,
    candidateId: string,
    decision: 'approved' | 'rejected',
    overrides?: { title?: string; lesson?: string; category?: string; memoryType?: BrainMemoryType; tags?: string[] }
  ): { ok: true; candidate: LearningCandidateRecord; promotedMemory?: BrainMemoryRecord } | { ok: false; error: string } {
    const db = this.getDb(agentId);
    const row = db
      .prepare(`SELECT * FROM learning_candidates WHERE id = ? AND agent_id = ?`)
      .get(candidateId, agentId) as Record<string, unknown> | undefined;
    if (!row) {
      return { ok: false, error: 'Learning proposal not found.' };
    }
    const cur = this.mapLearningCandidate(row);
    if (cur.status !== 'pending') {
      return { ok: false, error: `Learning proposal was already ${cur.status}.` };
    }

    const finalTitle = typeof overrides?.title === 'string' && overrides.title.trim()
      ? overrides.title.trim().slice(0, 140)
      : cur.title;
    const finalLesson = typeof overrides?.lesson === 'string' && overrides.lesson.trim()
      ? overrides.lesson.trim().slice(0, 1500)
      : cur.lesson;
    const finalCategory = typeof overrides?.category === 'string' && overrides.category.trim()
      ? overrides.category.trim().slice(0, 40)
      : cur.category;
    const finalType: BrainMemoryType =
      overrides?.memoryType && VALID_TYPES.has(overrides.memoryType) ? overrides.memoryType : cur.memoryType;
    const finalTags = Array.isArray(overrides?.tags) ? cleanTags(overrides.tags) : cur.tags;
    const resolvedAt = Date.now();

    if (decision === 'approved') {
      const memResult = this.createMemory(
        agentId,
        {
          memoryType: finalType,
          category: finalCategory,
          title: finalTitle,
          content: finalLesson,
          tags: Array.from(new Set([...finalTags, 'learned'])).slice(0, 8),
          language: cur.language,
          importance: 4,
          source: 'learning',
          visibility: 'private',
        },
        true
      );
      if (!memResult.ok) {
        return { ok: false, error: memResult.error };
      }
      db.prepare(`
        UPDATE learning_candidates
        SET title = ?, lesson = ?, category = ?, memory_type = ?, tags_json = ?,
            status = 'approved', promoted_memory_id = ?, resolved_at = ?
        WHERE id = ? AND agent_id = ?
      `).run(
        finalTitle,
        finalLesson,
        finalCategory,
        finalType,
        JSON.stringify(finalTags),
        memResult.record.id,
        resolvedAt,
        candidateId,
        agentId
      );
      this.logAudit(
        agentId,
        'learning_approved',
        'learning',
        candidateId,
        `Approved "${finalTitle}" and promoted to long-term memory (${memResult.record.id}).`
      );
      return {
        ok: true,
        candidate: {
          ...cur,
          title: finalTitle,
          lesson: finalLesson,
          category: finalCategory,
          memoryType: finalType,
          tags: finalTags,
          status: 'approved',
          promotedMemoryId: memResult.record.id,
          resolvedAt,
        },
        promotedMemory: memResult.record,
      };
    }

    db.prepare(`
      UPDATE learning_candidates SET status = 'rejected', resolved_at = ?
      WHERE id = ? AND agent_id = ?
    `).run(resolvedAt, candidateId, agentId);
    this.logAudit(
      agentId,
      'learning_rejected',
      'learning',
      candidateId,
      `Rejected learning proposal "${cur.title}".`
    );
    return {
      ok: true,
      candidate: {
        ...cur,
        status: 'rejected',
        resolvedAt,
      },
    };
  }

  deleteLearningCandidate(agentId: AgentId, candidateId: string): boolean {
    const db = this.getDb(agentId);
    const res = db
      .prepare(`DELETE FROM learning_candidates WHERE id = ? AND agent_id = ?`)
      .run(candidateId, agentId);
    return Number(res.changes || 0) > 0;
  }

  // --- Cognitive Traces (bounded rolling cap = 100 per brain) ---

  listCognitiveTraces(agentId: AgentId, limitCount = 40): CognitiveTraceRecord[] {
    const db = this.getDb(agentId);
    const safeLimit = Math.max(1, Math.min(100, Math.round(limitCount)));
    const rows = db
      .prepare(`SELECT * FROM cognitive_traces WHERE agent_id = ? ORDER BY timestamp DESC LIMIT ?`)
      .all(agentId, safeLimit) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapCognitiveTrace(r));
  }

  appendCognitiveTrace(
    agentId: AgentId,
    input: Partial<CognitiveTraceRecord> & { inputPreview: string }
  ): CognitiveTraceRecord {
    const db = this.getDb(agentId);
    const modality: CognitiveTraceRecord['modality'] =
      input.modality === 'voice' || input.modality === 'image' || input.modality === 'multimodal'
        ? input.modality
        : 'text';
    const attentionPriority: CognitiveTraceRecord['attentionPriority'] =
      input.attentionPriority === 'low' ||
      input.attentionPriority === 'high' ||
      input.attentionPriority === 'urgent'
        ? input.attentionPriority
        : 'normal';
    const decisionOutcome: CognitiveDecisionOutcome =
      input.decisionOutcome && VALID_DECISION_OUTCOMES.has(input.decisionOutcome)
        ? input.decisionOutcome
        : 'responded';
    const planSteps: CognitivePlanStep[] = Array.isArray(input.planSteps)
      ? input.planSteps
          .filter((s) => s && typeof s.label === 'string' && s.label.trim().length > 0)
          .slice(0, 12)
          .map((s, idx) => ({
            id: typeof s.id === 'string' && s.id.trim() ? s.id.slice(0, 40) : `step_${idx + 1}`,
            label: s.label.trim().slice(0, 220),
            status:
              s.status === 'running' ||
              s.status === 'completed' ||
              s.status === 'awaiting_approval' ||
              s.status === 'blocked'
                ? s.status
                : 'pending',
          }))
      : [];

    const rec: CognitiveTraceRecord = {
      id:
        input.id && /^[a-zA-Z0-9_-]{4,80}$/.test(input.id)
          ? input.id
          : makeId(`${agentId}_tr`),
      agentId,
      inputPreview: String(input.inputPreview || '').trim().slice(0, 240),
      modality,
      language: input.language && VALID_LANGS.has(input.language) ? input.language : 'English',
      attentionPriority,
      attentionScore: Math.max(1, Math.min(100, Math.round(Number(input.attentionScore) || 50))),
      attentionRationale: String(input.attentionRationale || '').trim().slice(0, 240),
      extractedEntities: Array.isArray(input.extractedEntities)
        ? input.extractedEntities.filter((x): x is string => typeof x === 'string').map((s) => s.slice(0, 60)).slice(0, 10)
        : [],
      retrievedMemoryIds: Array.isArray(input.retrievedMemoryIds)
        ? input.retrievedMemoryIds.filter((x): x is string => typeof x === 'string').map((s) => s.slice(0, 80)).slice(0, 16)
        : [],
      retrievedCount: Math.max(0, Math.round(Number(input.retrievedCount) || 0)),
      workingMemoryCount: Math.max(0, Math.round(Number(input.workingMemoryCount) || 0)),
      reasoningSummary: String(input.reasoningSummary || '').trim().slice(0, 900),
      alternativesConsidered: Array.isArray(input.alternativesConsidered)
        ? input.alternativesConsidered.filter((x): x is string => typeof x === 'string').map((s) => s.slice(0, 200)).slice(0, 6)
        : [],
      planSteps,
      decisionOutcome,
      decisionReason: String(input.decisionReason || '').trim().slice(0, 320),
      selfMonitoringFlags: Array.isArray(input.selfMonitoringFlags)
        ? input.selfMonitoringFlags.filter((x): x is string => typeof x === 'string').map((s) => s.slice(0, 180)).slice(0, 8)
        : [],
      uncertaintyNote: String(input.uncertaintyNote || '').trim().slice(0, 300),
      durationMs: Math.max(0, Math.round(Number(input.durationMs) || 0)),
      ...(input.error ? { error: String(input.error).slice(0, 300) } : {}),
      timestamp: typeof input.timestamp === 'number' && input.timestamp > 0 ? input.timestamp : Date.now(),
    };

    db.prepare(`
      INSERT INTO cognitive_traces (
        id, agent_id, input_preview, modality, language, attention_priority,
        attention_score, attention_rationale, extracted_entities_json,
        retrieved_memory_ids_json, retrieved_count, working_memory_count,
        reasoning_summary, alternatives_json, plan_steps_json,
        decision_outcome, decision_reason, monitoring_flags_json,
        uncertainty_note, duration_ms, error, timestamp
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      rec.id,
      rec.agentId,
      rec.inputPreview,
      rec.modality,
      rec.language,
      rec.attentionPriority,
      rec.attentionScore,
      rec.attentionRationale,
      JSON.stringify(rec.extractedEntities),
      JSON.stringify(rec.retrievedMemoryIds),
      rec.retrievedCount,
      rec.workingMemoryCount,
      rec.reasoningSummary,
      JSON.stringify(rec.alternativesConsidered),
      JSON.stringify(rec.planSteps),
      rec.decisionOutcome,
      rec.decisionReason,
      JSON.stringify(rec.selfMonitoringFlags),
      rec.uncertaintyNote,
      rec.durationMs,
      rec.error ?? null,
      rec.timestamp
    );

    // Enforce bounded rolling cap (100 traces per brain)
    db.prepare(`
      DELETE FROM cognitive_traces
      WHERE agent_id = ? AND id NOT IN (
        SELECT id FROM cognitive_traces WHERE agent_id = ? ORDER BY timestamp DESC LIMIT ?
      )
    `).run(agentId, agentId, MAX_COGNITIVE_TRACES);

    this.logAudit(
      agentId,
      'cognitive_cycle',
      'cognitive',
      rec.id,
      `Trace (${rec.decisionOutcome}, priority: ${rec.attentionPriority}, retrieved: ${rec.retrievedCount}).`
    );
    return rec;
  }

  clearCognitiveTraces(agentId: AgentId): number {
    const db = this.getDb(agentId);
    const res = db.prepare(`DELETE FROM cognitive_traces WHERE agent_id = ?`).run(agentId);
    return Number(res.changes || 0);
  }

  exportBrain(agentId: AgentId, ownerUid = 'local'): BrainExportBundle {
    const bundle: BrainExportBundle = {
      schemaVersion: 2,
      brainId: agentId,
      brainLabel: BRAIN_LABELS[agentId],
      exportedAt: Date.now(),
      config: this.getConfig(agentId),
      memories: this.listMemories(agentId),
      conversations: this.listConversations(agentId),
      workingMemory: this.listWorkingMemory(agentId),
      learningCandidates: this.listLearningCandidates(agentId),
      cognitiveTraces: this.listCognitiveTraces(agentId, 100),
    };
    this.logAudit(
      agentId,
      'export',
      'brain',
      agentId,
      `Exported ${bundle.memories.length} memories, ${bundle.workingMemory?.length ?? 0} working items, ${bundle.learningCandidates?.length ?? 0} learning proposals (${ownerUid.slice(0, 12)}).`
    );
    return bundle;
  }

  importBrain(
    agentId: AgentId,
    bundle: Partial<BrainExportBundle>,
    source: BrainMemorySource = 'import'
  ): { added: number; skipped: number; blocked: number } {
    const db = this.getDb(agentId);
    const items = Array.isArray(bundle.memories) ? bundle.memories.slice(0, 500) : [];
    let added = 0;
    let skipped = 0;
    let blocked = 0;

    for (const item of items) {
      if (!item || typeof item.title !== 'string' || typeof item.content !== 'string') {
        skipped++;
        continue;
      }
      if (item.id && /^[a-zA-Z0-9_-]{4,80}$/.test(item.id)) {
        const exists = db.prepare(`SELECT id FROM memories WHERE id = ? AND agent_id = ?`).get(item.id, agentId);
        if (exists) {
          skipped++;
          continue;
        }
      }
      const res = this.createMemory(
        agentId,
        {
          id: item.id,
          memoryType: item.memoryType,
          category: item.category,
          title: item.title,
          content: item.content,
          summary: item.summary,
          tags: item.tags,
          language: item.language,
          importance: item.importance,
          source,
          visibility: item.visibility === 'shareable' ? 'shareable' : 'private',
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
        },
        true
      );
      if (res.ok) added++;
      else blocked++;
    }

    // Optional v2 working memory restore
    if (Array.isArray(bundle.workingMemory)) {
      for (const wm of bundle.workingMemory.slice(0, 60)) {
        if (!wm || typeof wm.title !== 'string' || typeof wm.content !== 'string') continue;
        this.upsertWorkingMemory(agentId, {
          id: wm.id,
          kind: wm.kind,
          title: wm.title,
          content: wm.content,
          pinned: wm.pinned,
          sessionId: wm.sessionId,
        });
      }
    }

    this.logAudit(agentId, source === 'migration' ? 'migrate' : 'import', 'brain', agentId, `Imported ${added} record(s); skipped ${skipped}; blocked ${blocked}.`);
    return { added, skipped, blocked };
  }

  getContextSummary(agentId: AgentId): string {
    const cfg = this.getConfig(agentId);
    const memories = this.listMemories(agentId).slice(0, cfg.maxContextItems);
    if (memories.length === 0) return '';
    return memories
      .map((m) => `- [${m.memoryType}/${m.category}] ${m.title}: ${m.content.slice(0, 220)}`)
      .join('\n');
  }

  /**
   * Scoped Knowledge Retrieval strictly within THIS agent's SQLite brain.
   * Increments real retrieval_count on matched memories and bundles active working memory.
   */
  retrieveContextForQuery(
    agentId: AgentId,
    rawQuery: string
  ): {
    summary: string;
    workingMemorySummary: string;
    retrievedMemories: BrainMemoryRecord[];
    workingMemory: WorkingMemoryItem[];
  } {
    const db = this.getDb(agentId);
    const cfg = this.getConfig(agentId);
    const maxItems = Math.max(1, Math.min(20, cfg.maxContextItems));
    const workingMemory = this.listWorkingMemory(agentId);
    const allRecent = this.listMemories(agentId);

    const tokens = Array.from(
      new Set(
        String(rawQuery || '')
          .toLowerCase()
          .split(/[^\p{L}\p{N}_-]+/u)
          .filter((t) => t.length >= 3)
      )
    ).slice(0, 12);

    let scored: Array<{ rec: BrainMemoryRecord; score: number }> = [];
    for (const rec of allRecent) {
      const hay = `${rec.title} ${rec.content} ${rec.category} ${rec.tags.join(' ')}`.toLowerCase();
      let score = 0;
      for (const tok of tokens) {
        if (hay.includes(tok)) score += rec.title.toLowerCase().includes(tok) ? 3 : 1;
      }
      if (score > 0 || rec.importance >= 4) {
        scored.push({ rec, score: score * 10 + rec.importance });
      }
    }
    scored.sort((a, b) => b.score - a.score || b.rec.updatedAt - a.rec.updatedAt);
    const retrievedMemories = scored.slice(0, maxItems).map((s) => s.rec);

    // Increment real retrieval_count only for keyword-matched hits
    const matchedIds = scored.filter((s) => s.score >= 10).slice(0, maxItems).map((s) => s.rec.id);
    if (matchedIds.length > 0) {
      const incStmt = db.prepare(`UPDATE memories SET retrieval_count = retrieval_count + 1 WHERE id = ? AND agent_id = ?`);
      for (const id of matchedIds) {
        incStmt.run(id, agentId);
        const target = retrievedMemories.find((m) => m.id === id);
        if (target) target.retrievalCount += 1;
      }
    }

    const summary = retrievedMemories
      .map((m) => `- [${m.memoryType}/${m.category}] ${m.title}: ${m.content.slice(0, 220)}`)
      .join('\n');
    const workingMemorySummary = workingMemory
      .slice(0, 10)
      .map((w) => `- [${w.kind}${w.pinned ? '/pinned' : ''}] ${w.title}: ${w.content.slice(0, 180)}`)
      .join('\n');

    return { summary, workingMemorySummary, retrievedMemories, workingMemory };
  }

  getSnapshot(agentId: AgentId, ownerUid = 'local'): BrainSnapshot {
    return {
      stats: this.getStats(agentId, ownerUid),
      config: this.getConfig(agentId),
      memories: this.listMemories(agentId),
      workingMemory: this.listWorkingMemory(agentId),
      learningCandidates: this.listLearningCandidates(agentId),
      cognitiveTraces: this.listCognitiveTraces(agentId, 40),
      conversations: this.listConversations(agentId),
      auditLogs: this.listAuditLogs(agentId),
      incomingShareRequests: this.listIncomingShareRequests(agentId),
    };
  }
}

export const fiveBrainStore = new FiveBrainSQLiteStore();
