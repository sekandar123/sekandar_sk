import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Brain,
  Check,
  Cloud,
  CloudOff,
  Download,
  Loader2,
  LogIn,
  LogOut,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { memoryService } from '../services/MemoryService';
import {
  MEMORY_CATEGORY_META,
  VALID_MEMORY_CATEGORIES,
  type MemoryCategory,
  type MemoryLanguage,
  type MemoryPolarity,
  type MemoryRecord,
  type MemorySnapshot,
} from '../types/memory';

interface MemoryDashboardModalProps {
  open: boolean;
  accentTextClass: string;
  onClose: () => void;
}

const POLARITY_LABELS: Record<MemoryPolarity, string> = {
  like: 'Likes',
  dislike: 'Dislikes',
  goal: 'Goal',
  fact: 'Fact',
  neutral: 'Note',
};

const SOURCE_LABELS: Record<MemoryRecord['source'], string> = {
  voice: 'Voice',
  chat: 'Chat',
  manual: 'Manual',
  summary: 'Summary',
};

function formatMemoryTime(ms: number): string {
  try {
    return new Date(ms).toLocaleDateString([], {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return 'Saved';
  }
}

export function MemoryDashboardModal({
  open,
  accentTextClass,
  onClose,
}: MemoryDashboardModalProps) {
  const [snapshot, setSnapshot] = useState<MemorySnapshot>(() =>
    memoryService.getSnapshot()
  );
  const [selectedCategory, setSelectedCategory] = useState<
    MemoryCategory | 'all'
  >('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formCategory, setFormCategory] =
    useState<MemoryCategory>('personal_info');
  const [formTitle, setFormTitle] = useState('');
  const [formValue, setFormValue] = useState('');
  const [formPolarity, setFormPolarity] = useState<MemoryPolarity>('fact');
  const [formLanguage, setFormLanguage] = useState<MemoryLanguage>('English');
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearBusy, setClearBusy] = useState(false);

  useEffect(() => {
    const unsubscribe = memoryService.subscribe(setSnapshot);
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: snapshot.memories.length };
    for (const cat of VALID_MEMORY_CATEGORIES) {
      counts[cat] = 0;
    }
    for (const mem of snapshot.memories) {
      counts[mem.category] = (counts[mem.category] ?? 0) + 1;
    }
    return counts;
  }, [snapshot.memories]);

  const filteredMemories = useMemo(() => {
    if (!searchQuery.trim() && selectedCategory === 'all') {
      return snapshot.memories;
    }
    return memoryService.searchMemories({
      query: searchQuery,
      category: selectedCategory,
      limit: 250,
    });
  }, [snapshot.memories, searchQuery, selectedCategory]);

  if (!open) return null;

  const openCreateForm = () => {
    setEditingId(null);
    setFormCategory(selectedCategory === 'all' ? 'food' : selectedCategory);
    setFormTitle('');
    setFormValue('');
    setFormPolarity('like');
    setFormLanguage('English');
    setFormError(null);
    setFormOpen(true);
  };

  const openEditForm = (item: MemoryRecord) => {
    setEditingId(item.id);
    setFormCategory(item.category);
    setFormTitle(item.title);
    setFormValue(item.value);
    setFormPolarity(item.polarity);
    setFormLanguage(item.language);
    setFormError(null);
    setFormOpen(true);
  };

  const handleSaveForm = async () => {
    const cleanTitle = formTitle.trim();
    const cleanValue = formValue.trim();
    if (!cleanTitle || !cleanValue) {
      setFormError('Please enter both a short title and the detail to remember.');
      return;
    }

    setFormBusy(true);
    setFormError(null);
    try {
      const res = editingId
        ? await memoryService.updateMemoryById(editingId, {
            category: formCategory,
            title: cleanTitle,
            value: cleanValue,
            polarity: formPolarity,
          })
        : await memoryService.saveMemory({
            category: formCategory,
            title: cleanTitle,
            value: cleanValue,
            polarity: formPolarity,
            language: formLanguage,
            source: 'manual',
            forceSensitive: true,
          });

      if (!res.ok) {
        setFormError(res.error ?? 'Could not save memory.');
        return;
      }
      setFormOpen(false);
      setEditingId(null);
      setFormTitle('');
      setFormValue('');
    } finally {
      setFormBusy(false);
    }
  };

  const handleExportJson = () => {
    const payload = memoryService.exportMemoriesJson();
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `myra-personal-memories-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await memoryService.signInOwner();
      if (!res.ok && res.error) {
        setAuthError(res.error);
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleClearAll = async () => {
    setClearBusy(true);
    try {
      await memoryService.clearAllMemories();
      setConfirmClearAll(false);
    } finally {
      setClearBusy(false);
    }
  };

  const activeCategoryMeta = MEMORY_CATEGORY_META[formCategory];

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/55"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="MYRA Long-Term Memory Dashboard"
        className="flex h-full w-full max-w-2xl flex-col border-l border-white/12 bg-[#080b16]/98 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <Brain className={`h-5 w-5 shrink-0 ${accentTextClass}`} />
              <h2 className="text-base font-semibold text-white">
                Long-Term Memory
              </h2>
              <span className="font-mono-tabular text-xs text-slate-400">
                {snapshot.memories.length} saved
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Persistent IndexedDB vault · Bengali &amp; English recall
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Memory Dashboard"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Cloud Sync / Owner Account Bar */}
        <div className="border-b border-white/10 bg-[#0d1222] px-5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5 text-xs">
              {snapshot.auth.signedIn ? (
                <>
                  {snapshot.auth.cloudStatus === 'syncing' ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-300" />
                  ) : snapshot.auth.cloudStatus === 'error' ? (
                    <CloudOff className="h-4 w-4 shrink-0 text-rose-400" />
                  ) : (
                    <Cloud className="h-4 w-4 shrink-0 text-emerald-400" />
                  )}
                  <div className="min-w-0">
                    <p className="truncate font-medium text-white">
                      {snapshot.auth.email ?? snapshot.auth.displayName ?? 'Owner'}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {snapshot.auth.cloudStatus === 'syncing'
                        ? 'Syncing across devices...'
                        : snapshot.auth.cloudStatus === 'error'
                          ? 'Cloud sync issue · Local IndexedDB active'
                          : 'Private Cloud Sync active · Owner-only'}
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4 shrink-0 text-cyan-300" />
                  <div>
                    <p className="font-medium text-white">
                      Local IndexedDB Active
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Sign in with Google to sync memories across laptop &amp; phone
                    </p>
                  </div>
                </>
              )}
            </div>

            {snapshot.auth.signedIn ? (
              <button
                type="button"
                onClick={() => void memoryService.signOutOwnerAccount()}
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.1] whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void handleGoogleSignIn()}
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3 text-xs font-medium text-cyan-100 transition-colors hover:bg-cyan-500/25 disabled:opacity-60 whitespace-nowrap"
              >
                {authBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <LogIn className="h-3.5 w-3.5" />
                )}
                <span>Sync with Google</span>
              </button>
            )}
          </div>

          {(authError || snapshot.auth.cloudError) && (
            <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-950/35 px-3 py-2 text-[11px] text-rose-200">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
              <span className="break-words">
                {authError ?? snapshot.auth.cloudError}
              </span>
            </div>
          )}

          {/* User Consent Toggle for Automatic Conversation Memory */}
          <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-purple-400/25 bg-[#070a17] px-3 py-2.5">
            <div className="min-w-0">
              <p className="text-xs font-medium text-white">
                Conversation Memory Consent
              </p>
              <p className="text-[11px] text-slate-400">
                {snapshot.consentEnabled
                  ? 'Allowed — MYRA saves preferences shared in chat or voice (editable anytime).'
                  : 'Paused — MYRA will not save new conversation memories automatically.'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={snapshot.consentEnabled}
              aria-label="Toggle conversation memory saving consent"
              onClick={() =>
                memoryService.setMemoryConsent(!snapshot.consentEnabled)
              }
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
                snapshot.consentEnabled
                  ? 'border-purple-400/60 bg-purple-600/80'
                  : 'border-white/20 bg-white/10'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  snapshot.consentEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Search + Toolbar */}
        <div className="border-b border-white/10 px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[180px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search memories (English or বাংলা)..."
                aria-label="Search saved memories"
                className="min-h-[40px] w-full rounded-xl border border-white/12 bg-[#050711] pr-3 pl-9 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={openCreateForm}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/20 px-3 text-xs font-medium text-cyan-100 transition-colors hover:bg-cyan-500/30 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Memory</span>
            </button>

            <button
              type="button"
              disabled={snapshot.memories.length === 0}
              onClick={handleExportJson}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.1] disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export JSON</span>
            </button>

            {snapshot.memories.length > 0 && !confirmClearAll && (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 text-xs font-medium text-rose-200 transition-colors hover:bg-rose-500/20 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear All</span>
              </button>
            )}
          </div>

          {confirmClearAll && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/35 bg-rose-950/35 px-3.5 py-2.5 text-xs">
              <span className="text-rose-100">
                Permanently delete all {snapshot.memories.length} saved memories?
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={clearBusy}
                  onClick={() => void handleClearAll()}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-rose-400/50 bg-rose-500/25 px-3 font-medium text-rose-100 hover:bg-rose-500/35 disabled:opacity-50 whitespace-nowrap"
                >
                  {clearBusy ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Check className="h-3 w-3" />
                  )}
                  <span>Confirm Delete</span>
                </button>
                <button
                  type="button"
                  disabled={clearBusy}
                  onClick={() => setConfirmClearAll(false)}
                  className="inline-flex min-h-[34px] items-center rounded-lg border border-white/15 bg-white/[0.05] px-3 text-slate-200 hover:bg-white/[0.1] whitespace-nowrap"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Category Filter Strip */}
          <div
            role="tablist"
            aria-label="Memory categories"
            className="no-scrollbar mt-3 flex items-center gap-1.5 overflow-x-auto pb-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedCategory === 'all'}
              onClick={() => setSelectedCategory('all')}
              className={`min-h-[34px] shrink-0 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                selectedCategory === 'all'
                  ? 'border-cyan-400/45 bg-cyan-500/20 text-cyan-100'
                  : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
              }`}
            >
              All ({categoryCounts.all ?? 0})
            </button>
            {VALID_MEMORY_CATEGORIES.map((cat) => {
              const selected = selectedCategory === cat;
              const meta = MEMORY_CATEGORY_META[cat];
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setSelectedCategory(cat)}
                  className={`min-h-[34px] shrink-0 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    selected
                      ? 'border-cyan-400/45 bg-cyan-500/20 text-cyan-100'
                      : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
                  }`}
                >
                  {meta.label} ({categoryCounts[cat] ?? 0})
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {formOpen && (
            <section className="rounded-2xl border border-cyan-400/35 bg-[#0d1222] p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold tracking-wider text-cyan-200 uppercase">
                  {editingId ? 'Edit Saved Memory' : 'Add Personal Memory'}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setFormOpen(false);
                    setEditingId(null);
                  }}
                  aria-label="Cancel memory form"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="myra-mem-category"
                    className="block text-[11px] font-medium text-slate-300"
                  >
                    Category
                  </label>
                  <select
                    id="myra-mem-category"
                    value={formCategory}
                    onChange={(e) =>
                      setFormCategory(e.target.value as MemoryCategory)
                    }
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-white/12 bg-[#050711] px-3 text-xs text-white focus:border-cyan-400 focus:outline-none"
                  >
                    {VALID_MEMORY_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {MEMORY_CATEGORY_META[cat].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="myra-mem-polarity"
                    className="block text-[11px] font-medium text-slate-300"
                  >
                    Type / Sentiment
                  </label>
                  <select
                    id="myra-mem-polarity"
                    value={formPolarity}
                    onChange={(e) =>
                      setFormPolarity(e.target.value as MemoryPolarity)
                    }
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-white/12 bg-[#050711] px-3 text-xs text-white focus:border-cyan-400 focus:outline-none"
                  >
                    <option value="like">Preference / Like</option>
                    <option value="dislike">Dislike / Avoid</option>
                    <option value="fact">Personal Fact / Routine / Date</option>
                    <option value="goal">Goal / Project</option>
                    <option value="neutral">General Note</option>
                  </select>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="myra-mem-title"
                    className="block text-[11px] font-medium text-slate-300"
                  >
                    Label / Title
                  </label>
                  <input
                    id="myra-mem-title"
                    type="text"
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder={activeCategoryMeta.placeholderTitle}
                    maxLength={120}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-white/12 bg-[#050711] px-3 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
                {!editingId && (
                  <div>
                    <label
                      htmlFor="myra-mem-language"
                      className="block text-[11px] font-medium text-slate-300"
                    >
                      Language
                    </label>
                    <select
                      id="myra-mem-language"
                      value={formLanguage}
                      onChange={(e) =>
                        setFormLanguage(e.target.value as MemoryLanguage)
                      }
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-white/12 bg-[#050711] px-3 text-xs text-white focus:border-cyan-400 focus:outline-none"
                    >
                      <option value="English">English</option>
                      <option value="Bengali">Bengali (বাংলা)</option>
                      <option value="Hindi">Hindi</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="mt-3">
                <label
                  htmlFor="myra-mem-value"
                  className="block text-[11px] font-medium text-slate-300"
                >
                  Detail to Remember
                </label>
                <textarea
                  id="myra-mem-value"
                  rows={2}
                  value={formValue}
                  onChange={(e) => setFormValue(e.target.value)}
                  placeholder={activeCategoryMeta.placeholderValue}
                  maxLength={600}
                  className="mt-1 w-full rounded-xl border border-white/12 bg-[#050711] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                />
              </div>

              {formError && (
                <p className="mt-2 text-xs text-rose-300">{formError}</p>
              )}

              <div className="mt-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={formBusy}
                  onClick={() => {
                    setFormOpen(false);
                    setEditingId(null);
                  }}
                  className="min-h-[38px] rounded-xl border border-white/12 bg-white/[0.04] px-3.5 text-xs font-medium text-slate-300 hover:bg-white/[0.1]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={formBusy}
                  onClick={() => void handleSaveForm()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/20 px-4 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/30 disabled:opacity-60"
                >
                  {formBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  <span>{editingId ? 'Save Changes' : 'Save Memory'}</span>
                </button>
              </div>
            </section>
          )}

          {!snapshot.initialized ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
              <span>Loading encrypted local memories...</span>
            </div>
          ) : filteredMemories.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/12 bg-[#0d1222]/60 px-5 py-10 text-center">
              <Brain className="mx-auto h-7 w-7 text-slate-500" />
              <p className="mt-3 text-sm font-medium text-white">
                {snapshot.memories.length === 0
                  ? 'No memories saved yet'
                  : 'No memories match this filter'}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                {snapshot.memories.length === 0
                  ? 'Tell MYRA things like "Remember that I like biryani" or "My favorite color is black" in voice or chat, or add one manually.'
                  : 'Try clearing the search query or switching to another category tab.'}
              </p>
              {snapshot.memories.length === 0 && (
                <button
                  type="button"
                  onClick={openCreateForm}
                  className="mt-4 inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3.5 text-xs font-medium text-cyan-100 hover:bg-cyan-500/25"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add First Memory</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredMemories.map((item) => {
                const catMeta = MEMORY_CATEGORY_META[item.category];
                return (
                  <article
                    key={item.id}
                    className="rounded-2xl border border-white/10 bg-[#0d1222] p-4 transition-colors hover:border-white/20"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                          <span className={`font-medium ${accentTextClass}`}>
                            {catMeta.label}
                          </span>
                          <span aria-hidden="true" className="text-slate-600">
                            ·
                          </span>
                          <span
                            className={
                              item.polarity === 'dislike'
                                ? 'text-rose-300'
                                : item.polarity === 'like'
                                  ? 'text-emerald-300'
                                  : 'text-slate-300'
                            }
                          >
                            {POLARITY_LABELS[item.polarity]}
                          </span>
                          <span aria-hidden="true" className="text-slate-600">
                            ·
                          </span>
                          <span>{SOURCE_LABELS[item.source]}</span>
                          <span aria-hidden="true" className="text-slate-600">
                            ·
                          </span>
                          <span className="font-mono-tabular">
                            {formatMemoryTime(item.updatedAt)}
                          </span>
                        </div>

                        <h4 className="mt-1.5 text-sm font-semibold text-white">
                          {item.title}
                        </h4>
                        <p className="mt-1 text-xs leading-relaxed text-slate-300 break-words">
                          {item.value}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditForm(item)}
                          aria-label={`Edit ${item.title}`}
                          className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void memoryService.deleteMemory(item.id)}
                          aria-label={`Delete ${item.title}`}
                          className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-rose-500/20 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Privacy Notice */}
        <footer className="border-t border-white/10 bg-[#050711] px-5 py-3 text-[11px] leading-relaxed text-slate-400">
          Passwords, API keys, OTPs, and banking credentials are automatically
          blocked from saving. Memories stay private to your browser and verified
          Google owner account.
        </footer>
      </aside>
    </div>
  );
}
