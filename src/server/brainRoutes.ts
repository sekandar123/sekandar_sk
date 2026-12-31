import express, { type Express, type Request, type Response } from 'express';
import { fiveBrainStore, isValidBrainId } from './brainStore.ts';
import type { AuthenticatedRequest } from './authDeviceMiddleware.ts';
import { BRAIN_IDS, BRAIN_LABELS } from '../types/brain.ts';
import type { AgentId } from '../types/agents.ts';

function readOwnerUid(req: Request): string {
  const verified = (req as AuthenticatedRequest).verifiedUser?.uid;
  if (verified && /^[a-zA-Z0-9_-]{4,128}$/.test(verified)) {
    return verified;
  }
  throw new Error('Verified owner identity is missing.');
}

function parseAgentParam(req: Request, res: Response): AgentId | null {
  const raw = req.params.agentId;
  if (!isValidBrainId(raw)) {
    res.status(400).json({ ok: false, error: `Invalid brain ID. Allowed: ${BRAIN_IDS.join(', ')}` });
    return null;
  }
  return raw;
}

export function registerBrainRoutes(app: Express): void {
  const jsonLarge = express.json({ limit: '2mb' });

  // Overview stats for all 5 brains (never returns private memory contents!)
  app.get('/api/brains', (req, res) => {
    const ownerUid = readOwnerUid(req);
    const brains = BRAIN_IDS.map((id) => fiveBrainStore.getStats(id, ownerUid));
    res.json({ ok: true, brains });
  });

  // Full isolated snapshot for one brain ONLY
  app.get('/api/brains/:agentId/snapshot', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    const ownerUid = readOwnerUid(req);
    res.json({ ok: true, snapshot: fiveBrainStore.getSnapshot(agentId, ownerUid) });
  });

  app.get('/api/brains/:agentId/stats', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    res.json({ ok: true, stats: fiveBrainStore.getStats(agentId, readOwnerUid(req)) });
  });

  app.get('/api/brains/:agentId/context', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    res.json({
      ok: true,
      agentId,
      brainLabel: BRAIN_LABELS[agentId],
      summary: fiveBrainStore.getContextSummary(agentId),
    });
  });

  // Search / list memories strictly inside one brain
  app.get('/api/brains/:agentId/memories', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    const query = typeof req.query.q === 'string' ? req.query.q : undefined;
    const memoryType = typeof req.query.type === 'string' ? req.query.type : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const language = typeof req.query.language === 'string' ? req.query.language : undefined;
    const recordRetrieval = req.query.track === '1';
    const memories = fiveBrainStore.listMemories(agentId, {
      query,
      memoryType,
      category,
      language,
      recordRetrieval,
    });
    res.json({ ok: true, agentId, memories });
  });

  // Create memory in one brain
  app.post('/api/brains/:agentId/memories', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    const result = fiveBrainStore.createMemory(agentId, req.body || {});
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    res.status(201).json({
      ok: true,
      record: result.record,
      stats: fiveBrainStore.getStats(agentId, readOwnerUid(req)),
    });
  });

  // Update memory in one brain
  app.put('/api/brains/:agentId/memories/:memoryId', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    const memoryId = String(req.params.memoryId || '').trim();
    const result = fiveBrainStore.updateMemory(agentId, memoryId, req.body || {});
    if (!result.ok) {
      res.status(404).json({ ok: false, error: result.error });
      return;
    }
    res.json({
      ok: true,
      record: result.record,
      stats: fiveBrainStore.getStats(agentId, readOwnerUid(req)),
    });
  });

  // Batch delete memories strictly inside one brain
  app.delete('/api/brains/:agentId/memories', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const deleted = fiveBrainStore.deleteMemories(agentId, ids);
    res.json({
      ok: true,
      deleted,
      stats: fiveBrainStore.getStats(agentId, readOwnerUid(req)),
    });
  });

  // Short-term conversation history (kept completely separate from long-term memory)
  app.get('/api/brains/:agentId/conversations', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    const importantOnly = req.query.important === '1';
    res.json({ ok: true, conversations: fiveBrainStore.listConversations(agentId, importantOnly) });
  });

  app.post('/api/brains/:agentId/conversations', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    const rec = fiveBrainStore.appendConversation(agentId, req.body || {});
    res.status(201).json({ ok: true, conversation: rec });
  });

  app.patch('/api/brains/:agentId/conversations/:msgId/important', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    const msgId = String(req.params.msgId || '');
    const isImportant = Boolean(req.body?.isImportant);
    const updated = fiveBrainStore.toggleConversationImportant(agentId, msgId, isImportant);
    res.json({ ok: updated, snapshot: fiveBrainStore.getSnapshot(agentId, readOwnerUid(req)) });
  });

  app.delete('/api/brains/:agentId/conversations', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    const cleared = fiveBrainStore.clearConversations(agentId);
    res.json({ ok: true, cleared, stats: fiveBrainStore.getStats(agentId, readOwnerUid(req)) });
  });

  // Audit logs
  app.get('/api/brains/:agentId/audit-logs', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    res.json({ ok: true, auditLogs: fiveBrainStore.listAuditLogs(agentId) });
  });

  // Per-brain config & privacy permissions
  app.put('/api/brains/:agentId/config', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    const config = fiveBrainStore.updateConfig(agentId, req.body || {});
    res.json({ ok: true, config });
  });

  // Controlled cross-agent sharing: request MUST be approved by user before any memory is copied!
  app.post('/api/brains/:agentId/share-requests', (req, res) => {
    const toAgent = parseAgentParam(req, res);
    if (!toAgent) return;
    const fromAgent = req.body?.fromAgent;
    if (!isValidBrainId(fromAgent)) {
      res.status(400).json({ ok: false, error: 'Invalid requesting agent ID.' });
      return;
    }
    const result = fiveBrainStore.createShareRequest(
      fromAgent,
      toAgent,
      String(req.body?.memoryId || ''),
      String(req.body?.reason || '')
    );
    if (!result.ok) {
      res.status(403).json({ ok: false, error: result.error });
      return;
    }
    res.status(201).json({ ok: true, request: result.request });
  });

  app.post('/api/brains/:agentId/share-requests/:requestId/resolve', (req, res) => {
    const toAgent = parseAgentParam(req, res);
    if (!toAgent) return;
    const decision = req.body?.decision === 'approved' ? 'approved' : 'denied';
    const result = fiveBrainStore.resolveShareRequest(toAgent, String(req.params.requestId || ''), decision);
    if (!result.ok) {
      res.status(404).json({ ok: false, error: result.error });
      return;
    }
    res.json(result);
  });

  // Export / Import
  app.get('/api/brains/:agentId/export', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    const cfg = fiveBrainStore.getConfig(agentId);
    if (!cfg.allowExport) {
      res.status(403).json({ ok: false, error: `Export is disabled in ${BRAIN_LABELS[agentId]} permissions.` });
      return;
    }
    const bundle = fiveBrainStore.exportBrain(agentId, readOwnerUid(req));
    res.json({ ok: true, bundle });
  });

  app.post('/api/brains/:agentId/import', jsonLarge, (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    const source = req.body?.source === 'migration' ? 'migration' : 'import';
    const bundle = req.body?.bundle || req.body || {};
    const result = fiveBrainStore.importBrain(agentId, bundle, source);
    res.json({
      ok: true,
      ...result,
      snapshot: fiveBrainStore.getSnapshot(agentId, readOwnerUid(req)),
    });
  });

  // List only shareable memory titles (for controlled share request picker — NEVER exposes private content!)
  app.get('/api/brains/:agentId/shareable-index', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    const list = fiveBrainStore
      .listMemories(agentId)
      .filter((m) => m.visibility === 'shareable')
      .map((m) => ({
        id: m.id,
        title: m.title,
        memoryType: m.memoryType,
        category: m.category,
        language: m.language,
      }));
    res.json({ ok: true, agentId, shareable: list });
  });

  // Scoped Knowledge Retrieval strictly within THIS brain (tracks real retrievalCount)
  app.post('/api/brains/:agentId/retrieve', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    const query = typeof req.body?.query === 'string' ? req.body.query.slice(0, 1000) : '';
    const bundle = fiveBrainStore.retrieveContextForQuery(agentId, query);
    res.json({ ok: true, agentId, ...bundle });
  });

  // Working Memory CRUD (active session scratchpad, goals, pinned notes)
  app.get('/api/brains/:agentId/working-memory', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    res.json({ ok: true, items: fiveBrainStore.listWorkingMemory(agentId) });
  });

  app.post('/api/brains/:agentId/working-memory', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    const result = fiveBrainStore.upsertWorkingMemory(agentId, req.body || {});
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    res.status(201).json({
      ok: true,
      item: result.item,
      stats: fiveBrainStore.getStats(agentId, readOwnerUid(req)),
    });
  });

  app.put('/api/brains/:agentId/working-memory/:itemId', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    const itemId = String(req.params.itemId || '').trim();
    const result = fiveBrainStore.upsertWorkingMemory(agentId, { ...(req.body || {}), id: itemId });
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    res.json({
      ok: true,
      item: result.item,
      stats: fiveBrainStore.getStats(agentId, readOwnerUid(req)),
    });
  });

  app.delete('/api/brains/:agentId/working-memory/:itemId', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    const deleted = fiveBrainStore.deleteWorkingMemory(agentId, String(req.params.itemId || ''));
    res.json({
      ok: deleted,
      stats: fiveBrainStore.getStats(agentId, readOwnerUid(req)),
    });
  });

  app.delete('/api/brains/:agentId/working-memory', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    const keepPinned = req.query.keepPinned !== '0';
    const cleared = fiveBrainStore.clearWorkingMemory(agentId, keepPinned);
    res.json({
      ok: true,
      cleared,
      stats: fiveBrainStore.getStats(agentId, readOwnerUid(req)),
    });
  });

  // Learning Queue (pending proposals MUST be explicitly approved before promoting to long-term memory)
  app.get('/api/brains/:agentId/learning-candidates', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    const statusRaw = typeof req.query.status === 'string' ? req.query.status : 'all';
    const status =
      statusRaw === 'pending' || statusRaw === 'approved' || statusRaw === 'rejected'
        ? statusRaw
        : 'all';
    res.json({ ok: true, candidates: fiveBrainStore.listLearningCandidates(agentId, status) });
  });

  app.post('/api/brains/:agentId/learning-candidates', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    const result = fiveBrainStore.proposeLearningCandidate(agentId, req.body || {});
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    res.status(201).json({
      ok: true,
      candidate: result.candidate,
      stats: fiveBrainStore.getStats(agentId, readOwnerUid(req)),
    });
  });

  app.put('/api/brains/:agentId/learning-candidates/:candidateId', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    const result = fiveBrainStore.updateLearningCandidate(
      agentId,
      String(req.params.candidateId || ''),
      req.body || {}
    );
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, candidate: result.candidate });
  });

  app.post('/api/brains/:agentId/learning-candidates/:candidateId/resolve', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    const decision = req.body?.decision === 'approved' ? 'approved' : 'rejected';
    const result = fiveBrainStore.resolveLearningCandidate(
      agentId,
      String(req.params.candidateId || ''),
      decision,
      req.body?.overrides
    );
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    res.json({
      ok: true,
      candidate: result.candidate,
      promotedMemory: result.promotedMemory,
      stats: fiveBrainStore.getStats(agentId, readOwnerUid(req)),
    });
  });

  app.delete('/api/brains/:agentId/learning-candidates/:candidateId', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    const deleted = fiveBrainStore.deleteLearningCandidate(agentId, String(req.params.candidateId || ''));
    res.json({
      ok: deleted,
      stats: fiveBrainStore.getStats(agentId, readOwnerUid(req)),
    });
  });

  // Cognitive Traces (bounded rolling cap = 100 per brain)
  app.get('/api/brains/:agentId/cognitive-traces', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    const limitNum = Number(req.query.limit) || 40;
    res.json({ ok: true, traces: fiveBrainStore.listCognitiveTraces(agentId, limitNum) });
  });

  app.post('/api/brains/:agentId/cognitive-traces', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    const body = req.body || {};
    if (typeof body.inputPreview !== 'string' || !body.inputPreview.trim()) {
      res.status(400).json({ ok: false, error: 'inputPreview is required.' });
      return;
    }
    const trace = fiveBrainStore.appendCognitiveTrace(agentId, body);
    res.status(201).json({
      ok: true,
      trace,
      stats: fiveBrainStore.getStats(agentId, readOwnerUid(req)),
    });
  });

  app.delete('/api/brains/:agentId/cognitive-traces', (req, res) => {
    const agentId = parseAgentParam(req, res);
    if (!agentId) return;
    const cleared = fiveBrainStore.clearCognitiveTraces(agentId);
    res.json({
      ok: true,
      cleared,
      stats: fiveBrainStore.getStats(agentId, readOwnerUid(req)),
    });
  });
}
