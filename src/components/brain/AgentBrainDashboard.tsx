import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  Check,
  Database,
  Download,
  Edit3,
  History,
  Lock,
  MessageSquare,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Shield,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AGENT_REGISTRY, type AgentId } from '../../types/agents';
import {
  AGENT_COGNITIVE_PROFILES,
  BRAIN_IDS,
  BRAIN_LABELS,
  BRAIN_MEMORY_TYPES,
  COGNITIVE_MODULES,
  type BrainExportBundle,
  type BrainLanguage,
  type BrainMemoryRecord,
  type BrainMemoryType,
  type BrainShareRequestRecord,
  type BrainSnapshot,
  type BrainVisibility,
  type CognitiveModuleDefinition,
  type CognitiveModuleId,
  type LearningCandidateRecord,
  type LearningCandidateStatus,
  type WorkingMemoryKind,
} from '../../types/brain';
import { brainClient } from '../../services/BrainClientService';
import { BrainNeuralMap3D } from './BrainNeuralMap3D';

interface AgentBrainDashboardProps {
  initialAgentId: AgentId;
  allowBrainSwitch?: boolean;
  onClose?: () => void;
}

type BrainTab = 'neural' | 'pipeline' | 'learning' | 'explorer' | 'conversations' | 'history' | 'permissions';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const AgentBrainDashboard: React.FC<AgentBrainDashboardProps> = ({
  initialAgentId,
  allowBrainSwitch = true,
}) => {
  const [brainId, setBrainId] = useState<AgentId>(initialAgentId);
  const [activeTab, setActiveTab] = useState<BrainTab>('neural');
  const [snap, setSnap] = useState<BrainSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [bannerMsg, setBannerMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Filters & retrieval highlighting
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | BrainMemoryType>('all');
  const [langFilter, setLangFilter] = useState<'all' | BrainLanguage>('all');
  const [highlightedIds, setHighlightedIds] = useState<Set<string>>(new Set());
  const [selectedMemoryId, setSelectedMemoryId] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [importantConvOnly, setImportantConvOnly] = useState(false);

  // Editor modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<BrainMemoryRecord | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formContent, setFormContent] = useState('');
  const [formType, setFormType] = useState<BrainMemoryType>('long_term');
  const [formCategory, setFormCategory] = useState('general');
  const [formTags, setFormTags] = useState('');
  const [formLanguage, setFormLanguage] = useState<BrainLanguage>('English');
  const [formImportance, setFormImportance] = useState(3);
  const [formVisibility, setFormVisibility] = useState<BrainVisibility>('private');

  // Confirmation dialogs
  const [deleteConfirmIds, setDeleteConfirmIds] = useState<string[] | null>(null);
  const [clearConvConfirm, setClearConvConfirm] = useState(false);
  const [shareConfirmReq, setShareConfirmReq] = useState<BrainShareRequestRecord | null>(null);

  // Cross-agent share request composer
  const [shareTargetAgent, setShareTargetAgent] = useState<AgentId>(
    BRAIN_IDS.find((id) => id !== initialAgentId) || 'friday'
  );
  const [shareableList, setShareableList] = useState<Array<{ id: string; title: string; memoryType: BrainMemoryType; category: string }>>([]);
  const [shareMemoryId, setShareMemoryId] = useState('');
  const [shareReason, setShareReason] = useState('');

  // Cognitive brain UI state
  const [selectedModuleId, setSelectedModuleId] = useState<CognitiveModuleId | null>(null);
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(null);
  const [wmTitle, setWmTitle] = useState('');
  const [wmContent, setWmContent] = useState('');
  const [wmKind, setWmKind] = useState<WorkingMemoryKind>('goal');
  const [wmPinned, setWmPinned] = useState(false);

  // Learning queue UI state
  const [learningFilter, setLearningFilter] = useState<'all' | LearningCandidateStatus>('all');
  const [lcTitle, setLcTitle] = useState('');
  const [lcLesson, setLcLesson] = useState('');
  const [lcType, setLcType] = useState<BrainMemoryType>('long_term');
  const [editingCandidate, setEditingCandidate] = useState<LearningCandidateRecord | null>(null);

  const importRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setBrainId(initialAgentId);
  }, [initialAgentId]);

  const accent = AGENT_REGISTRY[brainId].theme.accentHex;

  const loadSnapshot = async (id: AgentId) => {
    setLoading(true);
    setBannerMsg(null);
    try {
      const next = await brainClient.getSnapshot(id);
      setSnap(next);
      setCheckedIds(new Set());
      setHighlightedIds(new Set());
      setSelectedMemoryId((prev) =>
        prev && next.memories.some((m) => m.id === prev) ? prev : next.memories[0]?.id || null
      );
      setSelectedTraceId((prev) =>
        prev && (next.cognitiveTraces || []).some((t) => t.id === prev) ? prev : next.cognitiveTraces?.[0]?.id || null
      );
    } catch (err) {
      setBannerMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Unable to load brain.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSnapshot(brainId);
    const other = BRAIN_IDS.find((id) => id !== brainId) || 'myra';
    setShareTargetAgent(other);
  }, [brainId]);

  // Load only explicitly marked shareable titles from target agent
  useEffect(() => {
    if (activeTab !== 'permissions' || shareTargetAgent === brainId) return;
    let alive = true;
    void brainClient.listShareableIndex(shareTargetAgent).then((list) => {
      if (!alive) return;
      setShareableList(list);
      setShareMemoryId(list[0]?.id || '');
    });
    return () => {
      alive = false;
    };
  }, [activeTab, shareTargetAgent, brainId]);

  const filteredMemories = useMemo(() => {
    const all = snap?.memories || [];
    const q = searchQuery.trim().toLowerCase();
    return all.filter((m) => {
      if (typeFilter !== 'all' && m.memoryType !== typeFilter) return false;
      if (langFilter !== 'all' && m.language !== langFilter) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.content.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        m.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [snap?.memories, searchQuery, typeFilter, langFilter]);

  const selectedRecord = useMemo(
    () => (snap?.memories || []).find((m) => m.id === selectedMemoryId) || null,
    [snap?.memories, selectedMemoryId]
  );

  const runTrackedSearch = async () => {
    const q = searchQuery.trim();
    if (!q) {
      setHighlightedIds(new Set());
      return;
    }
    try {
      const hits = await brainClient.searchMemories(brainId, {
        q,
        type: typeFilter,
        language: langFilter,
        track: true,
      });
      setHighlightedIds(new Set(hits.map((h) => h.id)));
      setBannerMsg({ kind: 'ok', text: `Retrieved ${hits.length} matching node(s) in ${BRAIN_LABELS[brainId]}.` });
      if (hits[0]) setSelectedMemoryId(hits[0].id);
      const refreshed = await brainClient.getSnapshot(brainId);
      setSnap(refreshed);
    } catch (err) {
      setBannerMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Search failed.' });
    }
  };

  const openCreateEditor = (presetType?: BrainMemoryType) => {
    setEditingRecord(null);
    setFormTitle('');
    setFormContent('');
    setFormType(presetType || 'long_term');
    setFormCategory(presetType || 'general');
    setFormTags('');
    setFormLanguage('English');
    setFormImportance(3);
    setFormVisibility('private');
    setEditorOpen(true);
  };

  const openEditEditor = (rec: BrainMemoryRecord) => {
    setEditingRecord(rec);
    setFormTitle(rec.title);
    setFormContent(rec.content);
    setFormType(rec.memoryType);
    setFormCategory(rec.category);
    setFormTags(rec.tags.join(', '));
    setFormLanguage(rec.language);
    setFormImportance(rec.importance);
    setFormVisibility(rec.visibility);
    setEditorOpen(true);
  };

  const handleSaveMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    const tags = formTags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    try {
      if (editingRecord) {
        const res = await brainClient.updateMemory(brainId, editingRecord.id, {
          title: formTitle,
          content: formContent,
          memoryType: formType,
          category: formCategory,
          tags,
          language: formLanguage,
          importance: formImportance,
          visibility: formVisibility,
        });
        setBannerMsg({ kind: 'ok', text: `Updated "${res.record.title}".` });
      } else {
        const res = await brainClient.createMemory(brainId, {
          title: formTitle,
          content: formContent,
          memoryType: formType,
          category: formCategory,
          tags,
          language: formLanguage,
          importance: formImportance,
          visibility: formVisibility,
          source: 'manual',
        });
        setSelectedMemoryId(res.record.id);
        setBannerMsg({ kind: 'ok', text: `Saved "${res.record.title}" to ${BRAIN_LABELS[brainId]}.` });
      }
      setEditorOpen(false);
      await loadSnapshot(brainId);
    } catch (err) {
      setBannerMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Save failed.' });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirmIds || deleteConfirmIds.length === 0) return;
    try {
      const res = await brainClient.deleteMemories(brainId, deleteConfirmIds);
      setBannerMsg({ kind: 'ok', text: `Deleted ${res.deleted} memory record(s) from ${BRAIN_LABELS[brainId]}.` });
      setDeleteConfirmIds(null);
      await loadSnapshot(brainId);
    } catch (err) {
      setBannerMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Delete failed.' });
    }
  };

  const handleClearConversations = async () => {
    try {
      const res = await brainClient.clearConversations(brainId);
      setBannerMsg({ kind: 'ok', text: `Cleared ${res.cleared} short-term conversation message(s). Long-term memories untouched.` });
      setClearConvConfirm(false);
      await loadSnapshot(brainId);
    } catch (err) {
      setBannerMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Clear failed.' });
    }
  };

  const handleExport = async () => {
    try {
      const bundle = await brainClient.exportBrain(brainId);
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${brainId}_brain_backup.json`;
      a.click();
      URL.revokeObjectURL(url);
      setBannerMsg({ kind: 'ok', text: `Exported ${bundle.memories.length} memories from ${BRAIN_LABELS[brainId]}.` });
    } catch (err) {
      setBannerMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Export blocked.' });
    }
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      void (async () => {
        try {
          const parsed = JSON.parse(String(reader.result)) as Partial<BrainExportBundle>;
          const res = await brainClient.importBrain(brainId, parsed, 'import');
          setSnap(res.snapshot);
          setBannerMsg({
            kind: 'ok',
            text: `Imported ${res.added} record(s) into ${BRAIN_LABELS[brainId]} (${res.skipped} skipped, ${res.blocked} blocked by security filter).`,
          });
        } catch {
          setBannerMsg({ kind: 'err', text: 'Invalid JSON backup file.' });
        }
      })();
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleCopyLegacyMyra = async () => {
    try {
      const res = await brainClient.copyLegacyMyraMemoriesIntoBrain();
      setSnap(res.snapshot);
      setBannerMsg({
        kind: 'ok',
        text: `Copied ${res.added} existing MYRA memory record(s) into MYRA_BRAIN (${res.skipped} already present). Legacy data untouched.`,
      });
    } catch (err) {
      setBannerMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Migration failed.' });
    }
  };

  const handleSendShareRequest = async () => {
    if (!shareMemoryId) return;
    try {
      await brainClient.requestShare(brainId, shareTargetAgent, shareMemoryId, shareReason || `Requested from ${BRAIN_LABELS[brainId]}`);
      setShareReason('');
      setBannerMsg({ kind: 'ok', text: `Sent pending approval request to ${BRAIN_LABELS[shareTargetAgent]}. Nothing is shared until approved.` });
    } catch (err) {
      setBannerMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Request failed.' });
    }
  };

  const handleResolveShare = async (req: BrainShareRequestRecord, decision: 'approved' | 'denied') => {
    try {
      await brainClient.resolveShare(brainId, req.id, decision);
      setShareConfirmReq(null);
      setBannerMsg({
        kind: 'ok',
        text: decision === 'approved'
          ? `Approved sharing "${req.memoryTitle}" with ${BRAIN_LABELS[req.fromAgent]}.`
          : `Denied share request from ${BRAIN_LABELS[req.fromAgent]}.`,
      });
      await loadSnapshot(brainId);
    } catch (err) {
      setBannerMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to resolve request.' });
    }
  };

  const handleAddWorkingMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wmTitle.trim() || !wmContent.trim()) return;
    try {
      await brainClient.upsertWorkingMemory(brainId, {
        kind: wmKind,
        title: wmTitle.trim(),
        content: wmContent.trim(),
        pinned: wmPinned,
      });
      setWmTitle('');
      setWmContent('');
      setWmPinned(false);
      setBannerMsg({ kind: 'ok', text: `Added working memory item to ${BRAIN_LABELS[brainId]}.` });
      await loadSnapshot(brainId);
    } catch (err) {
      setBannerMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Could not add working memory.' });
    }
  };

  const handleProposeLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lcTitle.trim() || !lcLesson.trim()) return;
    try {
      await brainClient.proposeLearningCandidate(brainId, {
        title: lcTitle.trim(),
        lesson: lcLesson.trim(),
        memoryType: lcType,
        category: 'learning',
        sourceKind: 'task_outcome',
        sourceNote: 'Added manually to learning queue for review',
      });
      setLcTitle('');
      setLcLesson('');
      setBannerMsg({ kind: 'ok', text: `Queued learning proposal in ${BRAIN_LABELS[brainId]}. Approve it to promote to long-term memory.` });
      await loadSnapshot(brainId);
    } catch (err) {
      setBannerMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Could not propose lesson.' });
    }
  };

  const handleResolveLearning = async (
    cand: LearningCandidateRecord,
    decision: 'approved' | 'rejected'
  ) => {
    try {
      const res = await brainClient.resolveLearningCandidate(
        brainId,
        cand.id,
        decision,
        editingCandidate?.id === cand.id
          ? { title: editingCandidate.title, lesson: editingCandidate.lesson, memoryType: editingCandidate.memoryType }
          : undefined
      );
      setEditingCandidate(null);
      setBannerMsg({
        kind: 'ok',
        text:
          decision === 'approved'
            ? `Approved "${res.candidate.title}" and saved to long-term memory (source: learning).`
            : `Rejected learning proposal "${res.candidate.title}".`,
      });
      await loadSnapshot(brainId);
    } catch (err) {
      setBannerMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Could not resolve learning proposal.' });
    }
  };

  const stats = snap?.stats;
  const config = snap?.config;
  const profile = AGENT_COGNITIVE_PROFILES[brainId];
  const conversations = (snap?.conversations || []).filter((c) => !importantConvOnly || c.isImportant);
  const pendingCount = (snap?.incomingShareRequests || []).filter((r) => r.status === 'pending').length;
  const pendingLearningCount = (snap?.learningCandidates || []).filter((c) => c.status === 'pending').length;
  const workingMemoryItems = snap?.workingMemory || [];
  const cognitiveTraces = snap?.cognitiveTraces || [];
  const activeTrace = cognitiveTraces.find((t) => t.id === selectedTraceId) || cognitiveTraces[0] || null;
  const selectedModule: CognitiveModuleDefinition | null =
    selectedModuleId ? COGNITIVE_MODULES.find((m) => m.id === selectedModuleId) || null : null;
  const filteredLearning = (snap?.learningCandidates || []).filter(
    (c) => learningFilter === 'all' || c.status === learningFilter
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#060912] text-slate-100" data-brain-dashboard={brainId}>
      {/* Top Brain Header & Real Storage Info */}
      <div className="border-b border-white/10 bg-[#0a0f1c] px-4 py-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Brain className="h-4 w-4 shrink-0" style={{ color: accent }} />
            <h2 className="text-sm font-semibold tracking-wide text-white">{BRAIN_LABELS[brainId]}</h2>
            <span className="text-[11px] text-slate-400 tabular-nums">
              {stats
                ? `${stats.memoryCount} memories · ${stats.workingMemoryCount} working · ${stats.pendingLearningCount} pending lessons · ${stats.cognitiveTraceCount} traces · ${formatBytes(stats.totalDiskBytes)}`
                : 'Loading...'}
            </span>
          </div>

          {allowBrainSwitch && (
            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-white/10 bg-black/30 p-0.5" role="group" aria-label="Brain Selector">
              {BRAIN_IDS.map((id) => {
                const active = id === brainId;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setBrainId(id)}
                    data-brain-switch={id}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                      active ? 'bg-white/15 text-white' : 'text-slate-400 hover:bg-white/[0.06] hover:text-white'
                    }`}
                    style={active ? { color: AGENT_REGISTRY[id].theme.accentHex } : undefined}
                  >
                    {id.toUpperCase()}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Real DB & Firestore location line (unboxed metadata) */}
        {stats && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1 font-mono text-slate-300">
              <Database className="h-3 w-3" style={{ color: accent }} />
              {stats.dbFilePath}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-slate-400">{stats.firestoreCollectionPath}</span>
            <span aria-hidden="true">·</span>
            <span>
              Updated {stats.lastUpdatedAt ? new Date(stats.lastUpdatedAt).toLocaleString() : 'never'}
            </span>
            <button
              type="button"
              onClick={() => void loadSnapshot(brainId)}
              className="ml-auto inline-flex items-center gap-1 text-[11px] text-slate-300 hover:text-white"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        )}

        {/* Section Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex flex-wrap items-center gap-1">
            {([
              { id: 'neural' as const, label: 'Neural Map (3D)' },
              { id: 'pipeline' as const, label: `Cognitive Pipeline (${cognitiveTraces.length})` },
              { id: 'learning' as const, label: pendingLearningCount > 0 ? `Learning Queue (${pendingLearningCount})` : 'Learning Queue' },
              { id: 'explorer' as const, label: `Memory Explorer (${stats?.memoryCount ?? 0})` },
              { id: 'conversations' as const, label: `Conversations (${stats?.conversationCount ?? 0})` },
              { id: 'history' as const, label: `Audit History (${stats?.auditLogCount ?? 0})` },
              { id: 'permissions' as const, label: pendingCount > 0 ? `Permissions & Shares (${pendingCount})` : 'Permissions & Shares' },
            ]).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                data-brain-tab={tab.id}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                  activeTab === tab.id
                    ? 'border-white/25 bg-white/12 text-white'
                    : 'border-transparent text-slate-400 hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {brainId === 'myra' && (
              <button
                type="button"
                onClick={() => void handleCopyLegacyMyra()}
                className="rounded-md border border-white/15 bg-white/[0.05] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10"
              >
                Copy Legacy MYRA Memories
              </button>
            )}
            <button
              type="button"
              onClick={() => openCreateEditor()}
              className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold text-white"
              style={{ backgroundColor: accent }}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Memory</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExport()}
              className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/[0.05] px-2 py-1 text-[11px] text-slate-200 hover:bg-white/10"
              title="Export brain JSON"
            >
              <Download className="h-3 w-3" />
              <span className="hidden sm:inline">Export</span>
            </button>
            <button
              type="button"
              onClick={() => importRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/[0.05] px-2 py-1 text-[11px] text-slate-200 hover:bg-white/10"
              title="Import brain JSON"
            >
              <Upload className="h-3 w-3" />
              <span className="hidden sm:inline">Import</span>
            </button>
            <input ref={importRef} type="file" accept="application/json,.json" onChange={handleImportFile} className="hidden" />
          </div>
        </div>
      </div>

      {bannerMsg && (
        <div
          className={`flex items-center justify-between border-b px-4 py-1.5 text-xs ${
            bannerMsg.kind === 'err'
              ? 'border-rose-500/30 bg-rose-500/10 text-rose-200'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
          }`}
        >
          <span>{bannerMsg.text}</span>
          <button type="button" onClick={() => setBannerMsg(null)} className="text-current opacity-70 hover:opacity-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Content */}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {activeTab === 'neural' && (
          <div className="flex h-full min-h-0 flex-col">
            {/* Search bar driving live retrieval highlighting in 3D */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runTrackedSearch();
              }}
              className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-[#080d18] px-4 py-2"
            >
              <div className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-white/15 bg-black/40 px-3 py-1.5">
                <Search className="h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={`Search ${BRAIN_LABELS[brainId]} to highlight active retrieval nodes...`}
                  className="w-full bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="rounded-md px-3 py-1.5 text-xs font-medium text-white"
                style={{ backgroundColor: accent }}
              >
                Retrieve
              </button>
              {highlightedIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setHighlightedIds(new Set());
                  }}
                  className="rounded-md border border-white/15 px-2.5 py-1.5 text-xs text-slate-300"
                >
                  Reset Highlight
                </button>
              )}
            </form>

            {/* Interactive 3D Dual-Hemisphere Cognitive Brain */}
            <div className="min-h-[260px] flex-1">
              <BrainNeuralMap3D
                agentId={brainId}
                memories={snap?.memories || []}
                workingMemory={workingMemoryItems}
                learningCandidates={snap?.learningCandidates || []}
                selectedMemoryId={selectedMemoryId}
                selectedModuleId={selectedModuleId}
                highlightedIds={highlightedIds}
                onSelectMemory={(rec) => {
                  setSelectedModuleId(null);
                  setSelectedMemoryId(rec.id);
                }}
                onSelectModule={(mod) => setSelectedModuleId(mod.id)}
              />
            </div>

            {/* Bottom Inspector Dock for Selected Region or Memory Node */}
            <div className="border-t border-white/10 bg-[#0a0f1c] px-4 py-3">
              {selectedModule ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: selectedModule.color }} />
                      <span className="font-semibold text-white">{selectedModule.label}</span>
                      <span className="text-slate-500">·</span>
                      <span className="text-[11px] text-slate-400">
                        {selectedModule.id === 'working_memory'
                          ? `${workingMemoryItems.length} active item(s)`
                          : selectedModule.id === 'long_term_memory'
                            ? `${stats?.memoryCount ?? 0} stored record(s)`
                            : selectedModule.id === 'learning'
                              ? `${pendingLearningCount} pending · ${stats?.approvedLearningCount ?? 0} approved`
                              : `${cognitiveTraces.length} real trace(s)`}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300">{selectedModule.role}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setActiveTab(
                          selectedModule.id === 'learning'
                            ? 'learning'
                            : selectedModule.id === 'long_term_memory'
                              ? 'explorer'
                              : 'pipeline'
                        )
                      }
                      className="rounded-md border border-white/15 bg-white/[0.06] px-2.5 py-1.5 text-xs text-white hover:bg-white/10"
                    >
                      Inspect Module
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedModuleId(null)}
                      className="rounded-md border border-white/10 px-2 py-1.5 text-xs text-slate-400 hover:text-white"
                    >
                      Close
                    </button>
                  </div>
                </div>
              ) : selectedRecord ? (
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                      <span className="font-semibold text-white text-xs">{selectedRecord.title}</span>
                      <span>·</span>
                      <span className="capitalize">{selectedRecord.memoryType.replace('_', ' ')}</span>
                      <span>·</span>
                      <span>{selectedRecord.category}</span>
                      <span>·</span>
                      <span>Source: {selectedRecord.source}</span>
                      <span>·</span>
                      <span>{selectedRecord.visibility === 'shareable' ? 'Shareable' : 'Private'}</span>
                      <span>·</span>
                      <span className="tabular-nums">{selectedRecord.retrievalCount} retrievals</span>
                    </div>
                    <p className="text-xs text-slate-300 line-clamp-2">{selectedRecord.content}</p>
                    <p className="text-[10px] text-slate-500">
                      Created {new Date(selectedRecord.createdAt).toLocaleString()} · Updated {new Date(selectedRecord.updatedAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditEditor(selectedRecord)}
                      className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/[0.06] px-2.5 py-1.5 text-xs text-white hover:bg-white/10"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmIds([selectedRecord.id])}
                      className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-200 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  {BRAIN_LABELS[brainId]} holds {stats?.memoryCount ?? 0} memories, {workingMemoryItems.length} working items, and {pendingLearningCount} pending lessons. {profile.disclaimer}
                </p>
              )}
            </div>
          </div>
        )}

        {activeTab === 'pipeline' && (
          <div className="h-full overflow-y-auto p-4 space-y-4">
            {/* Specialist Cognitive Profile & Honest Disclaimer */}
            <div className="rounded-xl border border-white/10 bg-[#0b101d] p-4 flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 max-w-3xl">
                <h3 className="text-sm font-semibold text-white">{BRAIN_LABELS[brainId]} · {profile.title}</h3>
                <p className="text-xs text-slate-300">{profile.focus}</p>
                <p className="text-[11px] text-slate-500">{profile.disclaimer}</p>
              </div>
              {cognitiveTraces.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    void brainClient.clearCognitiveTraces(brainId).then(() => loadSnapshot(brainId))
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-white/10"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Clear Traces</span>
                </button>
              )}
            </div>

            <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
              {/* Left: Latest Real Cognitive Trace Across the 10 Modules */}
              <div className="space-y-3 rounded-xl border border-white/10 bg-[#0b101d] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-white">
                    Cognitive Trace Inspector
                  </h4>
                  {cognitiveTraces.length > 0 && (
                    <select
                      value={activeTrace?.id || ''}
                      onChange={(e) => setSelectedTraceId(e.target.value)}
                      className="max-w-[260px] rounded-md border border-white/15 bg-black/40 px-2 py-1 text-[11px] text-slate-200"
                    >
                      {cognitiveTraces.map((tr) => (
                        <option key={tr.id} value={tr.id}>
                          {new Date(tr.timestamp).toLocaleTimeString()} · {tr.decisionOutcome} · {tr.inputPreview.slice(0, 32)}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {!activeTrace ? (
                  <div className="rounded-lg border border-dashed border-white/15 p-6 text-center text-xs text-slate-400">
                    No cognitive traces recorded yet in {BRAIN_LABELS[brainId]}. Send a message or voice command to {brainId.toUpperCase()} to inspect its real 10-stage pipeline.
                  </div>
                ) : (
                  <div className="space-y-2.5 text-xs">
                    <div className="rounded-lg border border-white/10 bg-black/30 p-3 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                        <span>Input ({activeTrace.modality} · {activeTrace.language})</span>
                        <span className="tabular-nums">{activeTrace.durationMs} ms · {new Date(activeTrace.timestamp).toLocaleString()}</span>
                      </div>
                      <p className="text-white">{activeTrace.inputPreview}</p>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="rounded-lg border border-white/10 bg-black/25 p-2.5 space-y-1">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">2. Attention System</p>
                        <p className="text-slate-200 tabular-nums">Priority: {activeTrace.attentionPriority} ({activeTrace.attentionScore}/100)</p>
                        <p className="text-[11px] text-slate-400">{activeTrace.attentionRationale}</p>
                        {activeTrace.extractedEntities.length > 0 && (
                          <p className="text-[10px] text-slate-500">Entities: {activeTrace.extractedEntities.join(', ')}</p>
                        )}
                      </div>
                      <div className="rounded-lg border border-white/10 bg-black/25 p-2.5 space-y-1">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300">3 & 10. Memory & Retrieval</p>
                        <p className="text-slate-200 tabular-nums">
                          Retrieved {activeTrace.retrievedCount} long-term · {activeTrace.workingMemoryCount} working
                        </p>
                        <p className="text-[11px] text-slate-400">Strictly scoped to {BRAIN_LABELS[brainId]}.</p>
                      </div>
                    </div>

                    <div className="rounded-lg border border-white/10 bg-black/25 p-2.5 space-y-1">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-pink-300">6. Reasoning Engine</p>
                      <p className="text-slate-200">{activeTrace.reasoningSummary || '—'}</p>
                      {activeTrace.alternativesConsidered.length > 0 && (
                        <ul className="list-disc pl-4 text-[11px] text-slate-400 space-y-0.5">
                          {activeTrace.alternativesConsidered.map((alt, i) => (
                            <li key={i}>{alt}</li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {activeTrace.planSteps.length > 0 && (
                      <div className="rounded-lg border border-white/10 bg-black/25 p-2.5 space-y-1">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-orange-300">7. Planning System</p>
                        <ol className="list-decimal pl-4 text-[11px] text-slate-200 space-y-0.5">
                          {activeTrace.planSteps.map((step) => (
                            <li key={step.id}>
                              {step.label} <span className="text-slate-500">({step.status})</span>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}

                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="rounded-lg border border-white/10 bg-black/25 p-2.5 space-y-1">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-rose-300">8. Decision Engine</p>
                        <p className="text-slate-200 capitalize">{activeTrace.decisionOutcome.replace(/_/g, ' ')}</p>
                        <p className="text-[11px] text-slate-400">{activeTrace.decisionReason}</p>
                      </div>
                      <div className="rounded-lg border border-white/10 bg-black/25 p-2.5 space-y-1">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-violet-300">9. Self-Monitoring</p>
                        <p className="text-slate-200">
                          {activeTrace.selfMonitoringFlags.length > 0
                            ? activeTrace.selfMonitoringFlags.join(', ')
                            : 'No warnings flagged'}
                        </p>
                        {activeTrace.uncertaintyNote && (
                          <p className="text-[11px] text-amber-200">{activeTrace.uncertaintyNote}</p>
                        )}
                        {activeTrace.error && <p className="text-[11px] text-rose-300">{activeTrace.error}</p>}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Right: Editable Working Memory Scratchpad */}
              <div className="space-y-3 rounded-xl border border-white/10 bg-[#0b101d] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-white">
                    Working Memory ({workingMemoryItems.length})
                  </h4>
                  {workingMemoryItems.some((w) => !w.pinned) && (
                    <button
                      type="button"
                      onClick={() =>
                        void brainClient.clearWorkingMemory(brainId, true).then(() => loadSnapshot(brainId))
                      }
                      className="text-[11px] text-slate-400 hover:text-white"
                    >
                      Clear Unpinned
                    </button>
                  )}
                </div>

                <form onSubmit={handleAddWorkingMemory} className="space-y-2 rounded-lg border border-white/10 bg-black/30 p-3">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={wmTitle}
                      onChange={(e) => setWmTitle(e.target.value)}
                      placeholder="Active goal or note title..."
                      className="min-w-0 flex-1 rounded-md border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:outline-none"
                    />
                    <select
                      value={wmKind}
                      onChange={(e) => setWmKind(e.target.value as WorkingMemoryKind)}
                      className="rounded-md border border-white/15 bg-black/40 px-2 py-1.5 text-xs text-white"
                    >
                      <option value="goal">Goal</option>
                      <option value="task">Task</option>
                      <option value="note">Note</option>
                      <option value="context">Context</option>
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    value={wmContent}
                    onChange={(e) => setWmContent(e.target.value)}
                    placeholder="Short-lived context injected into this agent's reasoning..."
                    className="w-full rounded-md border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:outline-none"
                  />
                  <div className="flex items-center justify-between">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-300">
                      <input type="checkbox" checked={wmPinned} onChange={(e) => setWmPinned(e.target.checked)} />
                      <span>Pin item</span>
                    </label>
                    <button
                      type="submit"
                      className="rounded-md px-3 py-1 text-xs font-semibold text-white"
                      style={{ backgroundColor: accent }}
                    >
                      Add to Working Memory
                    </button>
                  </div>
                </form>

                {workingMemoryItems.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-500">
                    No active working memory items yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {workingMemoryItems.map((item) => (
                      <div key={item.id} className="rounded-lg border border-white/10 bg-black/25 p-2.5 text-xs space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-white">{item.title}</p>
                            <p className="text-[10px] uppercase tracking-wider text-teal-300">
                              {item.kind}{item.pinned ? ' · pinned' : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                void brainClient
                                  .upsertWorkingMemory(brainId, {
                                    id: item.id,
                                    kind: item.kind,
                                    title: item.title,
                                    content: item.content,
                                    pinned: !item.pinned,
                                  })
                                  .then(() => loadSnapshot(brainId))
                              }
                              className={`rounded p-1 ${item.pinned ? 'text-teal-300' : 'text-slate-500 hover:text-white'}`}
                              title={item.pinned ? 'Unpin' : 'Pin'}
                            >
                              <Pin className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void brainClient.deleteWorkingMemory(brainId, item.id).then(() => loadSnapshot(brainId))
                              }
                              className="rounded p-1 text-rose-300 hover:bg-rose-500/15"
                              title="Remove working memory item"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        <p className="text-slate-300">{item.content}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'learning' && (
          <div className="h-full overflow-y-auto p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-white">Approval-Gated Learning Queue</h3>
                <p className="text-xs text-slate-400">
                  Lessons proposed from conversations or feedback stay pending here until you approve them into long-term memory.
                </p>
              </div>
              <select
                value={learningFilter}
                onChange={(e) => setLearningFilter(e.target.value as 'all' | LearningCandidateStatus)}
                className="rounded-lg border border-white/15 bg-[#0b101d] px-2.5 py-1.5 text-xs text-white"
              >
                <option value="all">All Statuses</option>
                <option value="pending">Pending Review</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>

            {/* Manual Propose Lesson Composer */}
            <form onSubmit={handleProposeLesson} className="grid gap-2.5 rounded-xl border border-white/10 bg-[#0b101d] p-4 md:grid-cols-[1fr_1.6fr_140px_auto]">
              <input
                type="text"
                value={lcTitle}
                onChange={(e) => setLcTitle(e.target.value)}
                placeholder="Lesson title..."
                className="rounded-lg border border-white/15 bg-black/40 px-3 py-1.5 text-xs text-white focus:outline-none"
              />
              <input
                type="text"
                value={lcLesson}
                onChange={(e) => setLcLesson(e.target.value)}
                placeholder="What should this agent remember if approved?"
                className="rounded-lg border border-white/15 bg-black/40 px-3 py-1.5 text-xs text-white focus:outline-none"
              />
              <select
                value={lcType}
                onChange={(e) => setLcType(e.target.value as BrainMemoryType)}
                className="rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white"
              >
                {BRAIN_MEMORY_TYPES.map((mt) => (
                  <option key={mt.id} value={mt.id}>{mt.label}</option>
                ))}
              </select>
              <button
                type="submit"
                className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white"
                style={{ backgroundColor: accent }}
              >
                Queue Lesson
              </button>
            </form>

            {filteredLearning.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/15 bg-[#0b101d] p-8 text-center text-xs text-slate-400">
                No learning proposals in {BRAIN_LABELS[brainId]} matching this filter. Mark a reply Helpful or Needs Correction in chat, or queue a lesson above.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredLearning.map((cand) => {
                  const isEditing = editingCandidate?.id === cand.id;
                  return (
                    <div key={cand.id} className="rounded-xl border border-white/10 bg-[#0b101d] p-4 space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          {isEditing ? (
                            <div className="space-y-2">
                              <input
                                type="text"
                                value={editingCandidate.title}
                                onChange={(e) => setEditingCandidate({ ...editingCandidate, title: e.target.value })}
                                className="w-full rounded-md border border-white/20 bg-black/40 px-2.5 py-1 text-xs text-white"
                              />
                              <textarea
                                rows={2}
                                value={editingCandidate.lesson}
                                onChange={(e) => setEditingCandidate({ ...editingCandidate, lesson: e.target.value })}
                                className="w-full rounded-md border border-white/20 bg-black/40 px-2.5 py-1 text-xs text-white"
                              />
                            </div>
                          ) : (
                            <>
                              <div className="flex flex-wrap items-center gap-2">
                                <h4 className="text-xs font-semibold text-white">{cand.title}</h4>
                                <span
                                  className={`text-[10px] font-semibold uppercase tracking-wider ${
                                    cand.status === 'approved'
                                      ? 'text-emerald-300'
                                      : cand.status === 'rejected'
                                        ? 'text-rose-300'
                                        : 'text-amber-300'
                                  }`}
                                >
                                  {cand.status}
                                </span>
                              </div>
                              <p className="text-xs text-slate-300">{cand.lesson}</p>
                            </>
                          )}
                          <p className="text-[10px] text-slate-500">
                            {cand.memoryType.replace('_', ' ')} · {cand.sourceKind.replace('_', ' ')} · {new Date(cand.createdAt).toLocaleString()}
                            {cand.promotedMemoryId ? ` · Promoted to ${cand.promotedMemoryId}` : ''}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {cand.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                onClick={() => setEditingCandidate(isEditing ? null : cand)}
                                className="rounded-md border border-white/15 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10"
                              >
                                {isEditing ? 'Cancel Edit' : 'Edit'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleResolveLearning(cand, 'approved')}
                                className="inline-flex items-center gap-1 rounded-md bg-emerald-600/85 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-600"
                              >
                                <Check className="h-3 w-3" />
                                <span>Approve to Memory</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleResolveLearning(cand, 'rejected')}
                                className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] text-rose-200 hover:bg-rose-500/20"
                              >
                                Reject
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              void brainClient.deleteLearningCandidate(brainId, cand.id).then(() => loadSnapshot(brainId))
                            }
                            className="rounded-md border border-white/10 p-1 text-slate-400 hover:text-rose-300"
                            title="Delete learning entry"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'explorer' && (
          <div className="flex h-full min-h-0 flex-col p-4 space-y-3 overflow-y-auto">
            {/* Search & Filters */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-white/15 bg-[#0b101d] px-3 py-1.5">
                <Search className="h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search title, content, tags, category..."
                  className="w-full bg-transparent text-xs text-white focus:outline-none"
                />
              </div>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'all' | BrainMemoryType)}
                className="rounded-lg border border-white/15 bg-[#0b101d] px-2.5 py-1.5 text-xs text-white"
              >
                <option value="all">All Types</option>
                {BRAIN_MEMORY_TYPES.map((mt) => (
                  <option key={mt.id} value={mt.id}>
                    {mt.label}
                  </option>
                ))}
              </select>
              <select
                value={langFilter}
                onChange={(e) => setLangFilter(e.target.value as 'all' | BrainLanguage)}
                className="rounded-lg border border-white/15 bg-[#0b101d] px-2.5 py-1.5 text-xs text-white"
              >
                <option value="all">All Languages</option>
                <option value="English">English</option>
                <option value="Bengali">Bengali</option>
                <option value="Hindi">Hindi</option>
              </select>
              {checkedIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => setDeleteConfirmIds(Array.from(checkedIds))}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-medium text-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete Selected ({checkedIds.size})</span>
                </button>
              )}
            </div>

            {/* Type counts breakdown */}
            {stats && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
                {BRAIN_MEMORY_TYPES.map((mt) => (
                  <span key={mt.id}>
                    {mt.label}: <strong className="text-slate-200">{stats.countsByType[mt.id]}</strong>
                  </span>
                ))}
              </div>
            )}

            {/* Records list */}
            {filteredMemories.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/15 bg-[#0b101d] p-8 text-center text-xs text-slate-400">
                No memories found in {BRAIN_LABELS[brainId]} matching your filter. Click <strong>Add Memory</strong> to create a real record.
              </div>
            ) : (
              <div className="space-y-2">
                {filteredMemories.map((rec) => {
                  const isChecked = checkedIds.has(rec.id);
                  return (
                    <div
                      key={rec.id}
                      className="flex flex-wrap items-start gap-3 rounded-xl border border-white/10 bg-[#0b101d] p-3.5 hover:border-white/20"
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          const next = new Set(checkedIds);
                          if (e.target.checked) next.add(rec.id);
                          else next.delete(rec.id);
                          setCheckedIds(next);
                        }}
                        className="mt-1"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-xs font-semibold text-white">{rec.title}</h4>
                          <span className="text-[11px] text-slate-400">
                            {rec.memoryType.replace('_', ' ')} · {rec.category} · {rec.language} · Importance {rec.importance}/5
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap text-xs text-slate-300">{rec.content}</p>
                        <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            {rec.visibility === 'shareable' ? <Share2 className="h-3 w-3 text-emerald-400" /> : <Lock className="h-3 w-3" />}
                            {rec.visibility === 'shareable' ? 'Shareable' : 'Private'}
                          </span>
                          <span>·</span>
                          <span>Source: {rec.source}</span>
                          <span>·</span>
                          <span>Created: {new Date(rec.createdAt).toLocaleString()}</span>
                          <span>·</span>
                          <span>Updated: {new Date(rec.updatedAt).toLocaleString()}</span>
                          {rec.tags.length > 0 && (
                            <>
                              <span>·</span>
                              <span>Tags: {rec.tags.join(', ')}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditEditor(rec)}
                          className="rounded-md border border-white/10 p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
                          title="Edit memory"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmIds([rec.id])}
                          className="rounded-md border border-white/10 p-1.5 text-rose-300 hover:bg-rose-500/15"
                          title="Delete memory"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'conversations' && (
          <div className="flex h-full min-h-0 flex-col p-4 space-y-3 overflow-y-auto">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <MessageSquare className="h-4 w-4" style={{ color: accent }} />
                <span className="font-semibold text-white">Short-Term Conversation History</span>
                <label className="ml-2 inline-flex cursor-pointer items-center gap-1.5 text-slate-300">
                  <input type="checkbox" checked={importantConvOnly} onChange={(e) => setImportantConvOnly(e.target.checked)} />
                  <span>Important only</span>
                </label>
              </div>
              <button
                type="button"
                onClick={() => setClearConvConfirm(true)}
                disabled={(snap?.conversations.length || 0) === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-200 hover:bg-rose-500/20 disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear Conversation History</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-400">
              Clearing conversation history removes short-term turns only. Long-term memories remain untouched.
            </p>
            {conversations.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/15 bg-[#0b101d] p-8 text-center text-xs text-slate-400">
                No conversation turns logged inside {BRAIN_LABELS[brainId]} yet.
              </div>
            ) : (
              <div className="space-y-2">
                {conversations.map((msg) => (
                  <div key={msg.id} className="flex items-start justify-between gap-3 rounded-xl border border-white/10 bg-[#0b101d] p-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">
                        {msg.role} · {msg.language} · {new Date(msg.createdAt).toLocaleString()}
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-xs text-slate-100">{msg.text}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void brainClient.toggleConversationImportant(brainId, msg.id, !msg.isImportant).then((s) => setSnap(s))
                      }
                      className={`rounded-md border p-1.5 transition ${
                        msg.isImportant
                          ? 'border-amber-400/40 bg-amber-500/15 text-amber-300'
                          : 'border-white/10 text-slate-400 hover:text-white'
                      }`}
                      title={msg.isImportant ? 'Marked important' : 'Mark important & save to long-term memory'}
                    >
                      <Star className="h-3.5 w-3.5" fill={msg.isImportant ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'history' && (
          <div className="h-full overflow-y-auto p-4 space-y-2">
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-white">
              <History className="h-4 w-4" style={{ color: accent }} />
              <span>{BRAIN_LABELS[brainId]} Creation & Update History</span>
            </div>
            {(snap?.auditLogs || []).length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/15 bg-[#0b101d] p-8 text-center text-xs text-slate-400">
                No audit events recorded yet.
              </div>
            ) : (
              (snap?.auditLogs || []).map((log) => (
                <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0b101d] px-3 py-2 text-xs">
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold uppercase text-[10px] tracking-wider" style={{ color: accent }}>
                      {log.action.replace(/_/g, ' ')}
                    </span>
                    <span className="mx-2 text-slate-600">·</span>
                    <span className="text-slate-200">{log.summary}</span>
                  </div>
                  <span className="text-[10px] text-slate-500">{new Date(log.timestamp).toLocaleString()}</span>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'permissions' && config && (
          <div className="h-full overflow-y-auto p-4">
            <div className="mx-auto grid max-w-5xl gap-4 lg:grid-cols-2">
              {/* Brain privacy & retrieval configuration */}
              <div className="space-y-3 rounded-xl border border-white/10 bg-[#0b101d] p-4">
                <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white">
                  <Shield className="h-4 w-4" style={{ color: accent }} />
                  <span>{BRAIN_LABELS[brainId]} Permissions & Config</span>
                </h3>
                <label className="flex cursor-pointer items-center justify-between text-xs text-slate-300">
                  <span>Auto-capture important chat context</span>
                  <input
                    type="checkbox"
                    checked={config.autoCapture}
                    onChange={(e) =>
                      void brainClient.updateConfig(brainId, { autoCapture: e.target.checked }).then(() => loadSnapshot(brainId))
                    }
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between text-xs text-slate-300">
                  <span>Require confirmation before sharing private memory</span>
                  <input
                    type="checkbox"
                    checked={config.requireShareConfirmation}
                    onChange={(e) =>
                      void brainClient.updateConfig(brainId, { requireShareConfirmation: e.target.checked }).then(() => loadSnapshot(brainId))
                    }
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between text-xs text-slate-300">
                  <span>Allow JSON export backup</span>
                  <input
                    type="checkbox"
                    checked={config.allowExport}
                    onChange={(e) =>
                      void brainClient.updateConfig(brainId, { allowExport: e.target.checked }).then(() => loadSnapshot(brainId))
                    }
                  />
                </label>
                <label className="block text-xs text-slate-300">
                  Max retrieval items injected per turn: {config.maxContextItems}
                  <input
                    type="range"
                    min={1}
                    max={30}
                    value={config.maxContextItems}
                    onChange={(e) =>
                      void brainClient.updateConfig(brainId, { maxContextItems: Number(e.target.value) }).then(() => loadSnapshot(brainId))
                    }
                    className="mt-1 w-full accent-cyan-400"
                  />
                </label>
                <div className="space-y-1.5 pt-2 border-t border-white/10">
                  <p className="text-[11px] font-medium text-slate-300">Agents allowed to send share requests:</p>
                  <div className="flex flex-wrap gap-2">
                    {BRAIN_IDS.filter((id) => id !== brainId).map((otherId) => {
                      const allowed = config.allowedShareTargets.includes(otherId);
                      return (
                        <button
                          key={otherId}
                          type="button"
                          onClick={() => {
                            const nextTargets = allowed
                              ? config.allowedShareTargets.filter((x) => x !== otherId)
                              : [...config.allowedShareTargets, otherId];
                            void brainClient.updateConfig(brainId, { allowedShareTargets: nextTargets }).then(() => loadSnapshot(brainId));
                          }}
                          className={`rounded-md border px-2.5 py-1 text-[11px] font-medium ${
                            allowed
                              ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                              : 'border-white/10 bg-black/30 text-slate-400'
                          }`}
                        >
                          {otherId.toUpperCase()} {allowed ? '✓' : 'Blocked'}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Controlled Cross-Agent Sharing */}
              <div className="space-y-4">
                <div className="space-y-2.5 rounded-xl border border-white/10 bg-[#0b101d] p-4">
                  <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white">
                    <Share2 className="h-4 w-4" style={{ color: accent }} />
                    <span>Request Memory from Another Brain</span>
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Only titles marked <strong>Shareable</strong> are listed here. Private records stay hidden until explicitly approved.
                  </p>
                  <select
                    value={shareTargetAgent}
                    onChange={(e) => setShareTargetAgent(e.target.value as AgentId)}
                    className="w-full rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white"
                  >
                    {BRAIN_IDS.filter((id) => id !== brainId).map((id) => (
                      <option key={id} value={id}>
                        Request from {BRAIN_LABELS[id]}
                      </option>
                    ))}
                  </select>
                  <select
                    value={shareMemoryId}
                    onChange={(e) => setShareMemoryId(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white"
                  >
                    {shareableList.length === 0 ? (
                      <option value="">No shareable memories available in {BRAIN_LABELS[shareTargetAgent]}</option>
                    ) : (
                      shareableList.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.title} ({item.memoryType})
                        </option>
                      ))
                    )}
                  </select>
                  <input
                    type="text"
                    value={shareReason}
                    onChange={(e) => setShareReason(e.target.value)}
                    placeholder="Reason for request..."
                    className="w-full rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={!shareMemoryId}
                    onClick={() => void handleSendShareRequest()}
                    className="w-full rounded-lg px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                    style={{ backgroundColor: accent }}
                  >
                    Send Permission Request
                  </button>
                </div>

                {/* Incoming Share Requests Queue */}
                <div className="space-y-2 rounded-xl border border-white/10 bg-[#0b101d] p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
                    Incoming Requests to {BRAIN_LABELS[brainId]}
                  </h3>
                  {(snap?.incomingShareRequests || []).length === 0 ? (
                    <p className="text-xs text-slate-500">No share requests received by {BRAIN_LABELS[brainId]}.</p>
                  ) : (
                    (snap?.incomingShareRequests || []).map((req) => (
                      <div key={req.id} className="rounded-lg border border-white/10 bg-black/30 p-3 text-xs space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-white">
                            {BRAIN_LABELS[req.fromAgent]} wants &ldquo;{req.memoryTitle}&rdquo;
                          </span>
                          <span className="text-[10px] uppercase text-slate-400">{req.status}</span>
                        </div>
                        <p className="text-[11px] text-slate-400">{req.reason}</p>
                        {req.status === 'pending' && (
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setShareConfirmReq(req)}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-600/80 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-600"
                            >
                              <Check className="h-3 w-3" />
                              <span>Review & Approve</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleResolveShare(req, 'denied')}
                              className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] text-rose-200 hover:bg-rose-500/20"
                            >
                              Deny
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Memory Modal */}
      {editorOpen && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleSaveMemory}
            className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#0c1222] p-5 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">
                {editingRecord ? `Edit Memory in ${BRAIN_LABELS[brainId]}` : `New Memory in ${BRAIN_LABELS[brainId]}`}
              </h3>
              <button type="button" onClick={() => setEditorOpen(false)} className="text-slate-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="Memory title"
              className="w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-xs text-white focus:outline-none"
            />
            <textarea
              required
              rows={4}
              value={formContent}
              onChange={(e) => setFormContent(e.target.value)}
              placeholder="Memory content (passwords, API keys, and OTPs are automatically blocked)..."
              className="w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-xs text-white focus:outline-none"
            />
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <select value={formType} onChange={(e) => setFormType(e.target.value as BrainMemoryType)} className="rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-white">
                {BRAIN_MEMORY_TYPES.map((mt) => (
                  <option key={mt.id} value={mt.id}>{mt.label}</option>
                ))}
              </select>
              <input
                type="text"
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
                placeholder="Category"
                className="rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-white"
              />
              <select value={formLanguage} onChange={(e) => setFormLanguage(e.target.value as BrainLanguage)} className="rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-white">
                <option value="English">English</option>
                <option value="Bengali">Bengali</option>
                <option value="Hindi">Hindi</option>
              </select>
              <select value={formVisibility} onChange={(e) => setFormVisibility(e.target.value as BrainVisibility)} className="rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-white">
                <option value="private">Private (Hidden from other agents)</option>
                <option value="shareable">Shareable (Allow share requests)</option>
              </select>
            </div>
            <div className="grid grid-cols-[1fr_110px] gap-2.5 text-xs">
              <input
                type="text"
                value={formTags}
                onChange={(e) => setFormTags(e.target.value)}
                placeholder="Tags (comma-separated)"
                className="rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-white"
              />
              <label className="flex items-center justify-between rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-slate-300">
                <span>Imp</span>
                <input type="number" min={1} max={5} value={formImportance} onChange={(e) => setFormImportance(Number(e.target.value))} className="w-10 bg-transparent text-right text-white focus:outline-none" />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditorOpen(false)} className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-slate-300">
                Cancel
              </button>
              <button type="submit" className="rounded-lg px-4 py-1.5 text-xs font-semibold text-white" style={{ backgroundColor: accent }}>
                {editingRecord ? 'Save Changes' : 'Save Memory'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirmIds && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-2xl border border-rose-500/30 bg-[#0c1222] p-5 space-y-3 shadow-2xl">
            <div className="flex items-center gap-2 text-rose-300">
              <AlertTriangle className="h-5 w-5" />
              <h3 className="text-sm font-semibold text-white">Confirm Memory Deletion</h3>
            </div>
            <p className="text-xs text-slate-300">
              Permanently delete <strong>{deleteConfirmIds.length}</strong> memory record(s) from <strong>{BRAIN_LABELS[brainId]}</strong>? This cannot be undone.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setDeleteConfirmIds(null)} className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-slate-300">
                Cancel
              </button>
              <button type="button" onClick={() => void handleConfirmDelete()} className="rounded-lg bg-rose-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-rose-500">
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear Conversations Confirmation */}
      {clearConvConfirm && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-2xl border border-amber-500/30 bg-[#0c1222] p-5 space-y-3 shadow-2xl">
            <h3 className="text-sm font-semibold text-white">Clear Conversation History?</h3>
            <p className="text-xs text-slate-300">
              This clears short-term chat turns in <strong>{BRAIN_LABELS[brainId]}</strong> only. Your long-term memories stay completely intact.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setClearConvConfirm(false)} className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-slate-300">
                Cancel
              </button>
              <button type="button" onClick={() => void handleClearConversations()} className="rounded-lg bg-amber-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-amber-500">
                Clear History
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Controlled Cross-Agent Share Approval Confirmation */}
      {shareConfirmReq && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-2xl border border-emerald-500/30 bg-[#0c1222] p-5 space-y-3 shadow-2xl">
            <h3 className="text-sm font-semibold text-white">Permission Confirmation Required</h3>
            <p className="text-xs text-slate-300">
              <strong>{BRAIN_LABELS[shareConfirmReq.fromAgent]}</strong> is requesting access to <strong>&ldquo;{shareConfirmReq.memoryTitle}&rdquo;</strong> stored in <strong>{BRAIN_LABELS[shareConfirmReq.toAgent]}</strong>.
            </p>
            <p className="rounded-lg border border-white/10 bg-black/30 p-2.5 text-[11px] text-slate-400">
              Reason: {shareConfirmReq.reason}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => void handleResolveShare(shareConfirmReq, 'denied')} className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-200">
                Deny
              </button>
              <button type="button" onClick={() => void handleResolveShare(shareConfirmReq, 'approved')} className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500">
                Approve & Share Once
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
