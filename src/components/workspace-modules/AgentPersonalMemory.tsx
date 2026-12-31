import React, { useMemo, useState } from 'react';
import {
  Brain,
  Lock,
  Plus,
  Search,
  Share2,
  Trash2,
  Users,
} from 'lucide-react';
import { AGENT_REGISTRY, type AgentId } from '../../types/agents';
import { agentWorkspaceStore } from '../../services/AgentWorkspaceStore';
import type {
  AgentMemoryCategory,
  AgentPersonalMemoryEntry,
} from '../../types/agentWorkspace';

interface AgentPersonalMemoryProps {
  agentId: AgentId;
  memories: AgentPersonalMemoryEntry[];
  onChangeMemories: (next: AgentPersonalMemoryEntry[]) => void;
}

const CATEGORIES: AgentMemoryCategory[] = ['preference', 'project', 'knowledge', 'reminder', 'note'];

export const AgentPersonalMemory: React.FC<AgentPersonalMemoryProps> = ({
  agentId,
  memories,
  onChangeMemories,
}) => {
  const agent = AGENT_REGISTRY[agentId];
  const accent = agent.theme.accentHex;

  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState<AgentMemoryCategory | 'all'>('all');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<AgentMemoryCategory>('note');
  const [shared, setShared] = useState(false);

  const teamShared = useMemo(
    () => agentWorkspaceStore.getSharedTeamMemories(agentId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [agentId, memories]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return memories.filter((m) => {
      if (catFilter !== 'all' && m.category !== catFilter) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.content.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q)
      );
    });
  }, [memories, query, catFilter]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    const cleanContent = content.trim();
    if (!cleanTitle || !cleanContent) return;
    const t = Date.now();
    const entry: AgentPersonalMemoryEntry = {
      id: `${agentId}-mem-${t}-${Math.random().toString(36).slice(2, 5)}`,
      agentId,
      category,
      title: cleanTitle,
      content: cleanContent,
      shared,
      createdAt: t,
      updatedAt: t,
    };
    onChangeMemories([entry, ...memories]);
    setTitle('');
    setContent('');
    setShared(false);
  };

  const toggleShared = (id: string) => {
    onChangeMemories(
      memories.map((m) =>
        m.id === id ? { ...m, shared: !m.shared, updatedAt: Date.now() } : m
      )
    );
  };

  const deleteEntry = (id: string) => {
    onChangeMemories(memories.filter((m) => m.id !== id));
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-[#080c16] p-4 text-slate-100">
      <div className="mx-auto grid w-full max-w-6xl gap-4 lg:grid-cols-[1.4fr_1fr]">
        {/* Left: Private Agent Memory */}
        <div className="space-y-4">
          <div className="rounded-xl border border-white/10 bg-[#0d1322] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Brain className="h-4 w-4" style={{ color: accent }} />
                  <span>{agent.name} Personal Memory ({memories.length})</span>
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Private by default. Only entries marked <strong className="text-slate-200">Shared</strong> are visible to other agents.
                </p>
              </div>
              {memories.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChangeMemories([])}
                  className="text-[11px] text-rose-300 hover:underline"
                >
                  Clear Memory
                </button>
              )}
            </div>

            <form onSubmit={handleAdd} className="space-y-2.5 rounded-lg border border-white/10 bg-black/30 p-3">
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Memory title..."
                  className="min-w-[160px] flex-1 rounded-md border border-white/15 bg-[#080c16] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                />
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as AgentMemoryCategory)}
                  className="rounded-md border border-white/15 bg-[#080c16] px-2.5 py-1.5 text-xs text-white"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                rows={2}
                placeholder={`Write a preference, project detail, or reminder for ${agent.name}...`}
                className="w-full rounded-md border border-white/15 bg-[#080c16] px-2.5 py-1.5 text-xs text-white focus:outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={shared}
                    onChange={(e) => setShared(e.target.checked)}
                  />
                  <span>Share with other agents</span>
                </label>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold text-white"
                  style={{ backgroundColor: accent }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Save Memory</span>
                </button>
              </div>
            </form>
          </div>

          {/* Search & filter */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-white/10 bg-[#0d1322] px-3 py-1.5">
              <Search className="h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search ${agent.name} memory...`}
                className="w-full bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {(['all', ...CATEGORIES] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCatFilter(cat)}
                  className={`rounded-md border px-2 py-1 text-[10px] capitalize transition ${
                    catFilter === cat
                      ? 'border-white/30 bg-white/15 text-white'
                      : 'border-white/10 text-slate-400 hover:bg-white/[0.06]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Entries */}
          <div className="space-y-2">
            {filtered.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-[#0d1322] p-6 text-center text-xs text-slate-500">
                No matching memories in {agent.name}&apos;s vault.
              </div>
            ) : (
              filtered.map((mem) => (
                <div
                  key={mem.id}
                  className="rounded-xl border border-white/10 bg-[#0d1322] p-3.5 transition hover:border-white/20"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-xs font-semibold text-white">{mem.title}</h4>
                        <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] capitalize text-slate-300">
                          {mem.category}
                        </span>
                      </div>
                      <p className="mt-1.5 whitespace-pre-wrap text-xs text-slate-300">{mem.content}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleShared(mem.id)}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium transition ${
                          mem.shared
                            ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                            : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10'
                        }`}
                        title="Toggle team sharing"
                      >
                        {mem.shared ? <Share2 className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                        <span>{mem.shared ? 'Shared' : 'Private'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteEntry(mem.id)}
                        className="rounded-md border border-white/10 p-1 text-rose-300 hover:bg-rose-500/15"
                        title="Delete memory"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right: Controlled Sharing from Team */}
        <aside className="space-y-3 rounded-xl border border-white/10 bg-[#0d1322] p-4 h-fit">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Users className="h-4 w-4" style={{ color: accent }} />
              <span>Shared from Team ({teamShared.length})</span>
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Read-only notes explicitly shared by other agents.
            </p>
          </div>
          {teamShared.length === 0 ? (
            <div className="rounded-lg border border-dashed border-white/15 bg-black/20 p-5 text-center text-xs text-slate-500">
              No team memories shared yet. Mark any note &ldquo;Shared&rdquo; in another agent to see it here.
            </div>
          ) : (
            <div className="space-y-2">
              {teamShared.map((item) => {
                const owner = AGENT_REGISTRY[item.agentId];
                return (
                  <div
                    key={item.id}
                    className="rounded-lg border border-white/10 bg-black/30 p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-[10px] font-semibold uppercase tracking-wider"
                        style={{ color: owner.theme.accentHex }}
                      >
                        From {owner.name}
                      </span>
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] capitalize text-slate-300">
                        {item.category}
                      </span>
                    </div>
                    <h4 className="mt-1 text-xs font-semibold text-white">{item.title}</h4>
                    <p className="mt-1 text-[11px] text-slate-300">{item.content}</p>
                  </div>
                );
              })}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
