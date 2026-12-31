import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  PhoneCall,
  Radio,
  RotateCcw,
  Send,
  ShieldAlert,
  Trash2,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import {
  AGENT_ORDER,
  AGENT_REGISTRY,
  type AgentId,
  type AgentTaskStatus,
  type MultiAgentSnapshot,
} from '../types/agents';
import { AgentAvatarCrest } from './AgentAvatarCrest';

interface AgentCommPanelProps {
  open: boolean;
  agentSnap: MultiAgentSnapshot;
  onClose: () => void;
  onCallAgent: (targetId: AgentId) => void;
  onSendTask: (from: AgentId, to: AgentId, detail: string) => void;
  onReturnToMyra: () => void;
  onClearComms: () => void;
  onTestAgentVoice?: (agentId: AgentId) => void;
}

const TASK_STATUS_META: Record<
  AgentTaskStatus,
  { label: string; colorClass: string; Icon: React.FC<{ className?: string }> }
> = {
  queued: { label: 'Queued', colorClass: 'text-slate-300', Icon: Clock },
  running: { label: 'Running', colorClass: 'text-sky-300', Icon: Loader2 },
  awaiting_confirmation: {
    label: 'Needs approval',
    colorClass: 'text-amber-300',
    Icon: ShieldAlert,
  },
  completed: {
    label: 'Completed',
    colorClass: 'text-emerald-300',
    Icon: CheckCircle2,
  },
  cancelled: { label: 'Cancelled', colorClass: 'text-slate-400', Icon: XCircle },
  failed: { label: 'Failed', colorClass: 'text-rose-300', Icon: XCircle },
};

export const AgentCommPanel: React.FC<AgentCommPanelProps> = ({
  open,
  agentSnap,
  onClose,
  onCallAgent,
  onSendTask,
  onReturnToMyra,
  onClearComms,
  onTestAgentVoice,
}) => {
  const [tab, setTab] = useState<'network' | 'messages' | 'tasks'>('network');
  const [taskTarget, setTaskTarget] = useState<AgentId>('ultron');
  const [taskInput, setTaskInput] = useState('');

  if (!open) return null;

  const handleDispatchTask = (e: React.FormEvent) => {
    e.preventDefault();
    const detail = taskInput.trim();
    if (!detail) return;
    setTaskInput('');
    onSendTask(agentSnap.activeAgent, taskTarget, detail);
    setTab('tasks');
  };

  const activeCall = agentSnap.activeCall;

  return (
    <div
      className="fixed inset-0 z-[55] flex justify-end bg-black/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Agent Communication Panel"
    >
      <button
        type="button"
        className="flex-1 cursor-default"
        onClick={onClose}
        aria-label="Close communication panel backdrop"
      />
      <div className="flex h-full w-full max-w-md flex-col border-l border-white/12 bg-[#070b16]/96 text-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-white/10 px-5 py-4">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight text-white">
              <Radio className="h-4 w-4 text-cyan-300" />
              Agent Communications
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Active: {AGENT_REGISTRY[agentSnap.activeAgent].name} · Chain depth{' '}
              {agentSnap.callDepth}/{agentSnap.maxCallDepth}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-300 transition hover:bg-white/[0.1] hover:text-white"
            aria-label="Close agent communication panel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Active Call Banner */}
        {activeCall && (
          <div className="mx-4 mt-3 flex items-center justify-between gap-2 rounded-xl border border-cyan-400/40 bg-cyan-500/12 px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2 font-medium text-cyan-100">
              <span>{AGENT_REGISTRY[activeCall.from].name}</span>
              <ArrowRight className="h-3.5 w-3.5 animate-pulse text-cyan-300" />
              <span>{AGENT_REGISTRY[activeCall.to].name}</span>
            </div>
            <span className="capitalize text-cyan-200/80">{activeCall.status}</span>
          </div>
        )}

        {/* Loop Guard Alert */}
        {agentSnap.loopGuardTriggered && (
          <div className="mx-4 mt-3 flex items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/12 px-3.5 py-2 text-xs text-amber-100">
            <ShieldAlert className="h-4 w-4 shrink-0 text-amber-300" />
            <span>
              Loop guard active: prevented repeated agent-to-agent cycling.
            </span>
          </div>
        )}

        {/* Segmented Tabs */}
        <div className="mx-4 mt-3 flex gap-1 rounded-xl bg-white/[0.04] p-1">
          {(
            [
              { id: 'network', label: 'Agents (5)' },
              { id: 'messages', label: `Log (${agentSnap.messages.length})` },
              { id: 'tasks', label: `Tasks (${agentSnap.tasks.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[34px] flex-1 rounded-lg px-2 py-1 text-xs font-medium transition ${
                tab === item.id
                  ? 'bg-white/14 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4">
          {tab === 'network' && (
            <div className="space-y-2.5">
              {AGENT_ORDER.map((id) => {
                const def = AGENT_REGISTRY[id];
                const status = agentSnap.statuses[id];
                const isActive = agentSnap.activeAgent === id;
                const msgCount = (agentSnap.histories[id] ?? []).length;

                return (
                  <div
                    key={id}
                    className={`flex items-center gap-3 rounded-xl border p-3 transition ${
                      isActive
                        ? 'border-white/25 bg-white/[0.09]'
                        : 'border-white/8 bg-white/[0.03] hover:bg-white/[0.06]'
                    }`}
                  >
                    <AgentAvatarCrest
                      agentId={id}
                      size="sm"
                      status={status}
                      speaking={agentSnap.speakingAgent === id}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold text-white">
                          {def.name}
                        </span>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span
                          className="text-[11px] capitalize"
                          style={{ color: isActive ? def.theme.accentHex : '#94a3b8' }}
                        >
                          {status}
                        </span>
                      </div>
                      <p className="truncate text-xs text-slate-400">
                        {def.role} · {msgCount} turns
                      </p>
                      <p className="mt-0.5 truncate text-[10px] text-slate-300/80">
                        Voice: {agentSnap.voiceState?.voiceLabelByAgent?.[id] ?? def.voice.voiceDisplayLabel} ({def.voice.gender})
                        {agentSnap.voiceState?.voiceErrorByAgent?.[id] ? ' · Unavailable' : ''}
                      </p>
                    </div>
                    {onTestAgentVoice && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onTestAgentVoice(id);
                        }}
                        className="inline-flex h-8 w-8 shrink-0 cursor-pointer touch-manipulation select-none items-center justify-center rounded-lg border border-white/15 bg-white/[0.05] text-slate-200 transition hover:bg-white/[0.14] hover:text-white"
                        title={`Test ${def.name}'s voice`}
                        aria-label={`Test ${def.name}'s voice`}
                      >
                        <Volume2 className="h-3.5 w-3.5" style={{ color: def.theme.accentHex }} />
                      </button>
                    )}
                    {isActive ? (
                      id !== 'myra' ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onReturnToMyra();
                          }}
                          className="inline-flex min-h-[34px] shrink-0 cursor-pointer touch-manipulation select-none items-center gap-1 rounded-lg border border-purple-400/40 bg-purple-500/18 px-2.5 py-1 text-xs font-medium text-purple-100 hover:bg-purple-500/28"
                        >
                          <RotateCcw className="h-3 w-3" />
                          MYRA
                        </button>
                      ) : (
                        <span className="px-2 text-[11px] font-medium text-purple-300">
                          In control
                        </span>
                      )
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onCallAgent(id);
                        }}
                        className="inline-flex min-h-[34px] shrink-0 cursor-pointer touch-manipulation select-none items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-3 py-1 text-xs font-medium text-white transition hover:bg-white/[0.14]"
                      >
                        <PhoneCall
                          className="h-3 w-3"
                          style={{ color: def.theme.accentHex }}
                        />
                        Call
                      </button>
                    )}
                  </div>
                );
              })}

              {/* Quick task dispatcher */}
              <form
                onSubmit={handleDispatchTask}
                className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-3"
              >
                <div className="mb-2 flex items-center justify-between text-xs text-slate-300">
                  <span className="font-medium">Send task to agent</span>
                  <select
                    value={taskTarget}
                    onChange={(e) => setTaskTarget(e.target.value as AgentId)}
                    className="rounded-lg border border-white/15 bg-[#0c1324] px-2 py-1 text-xs text-white focus:outline-none"
                    aria-label="Target agent for task"
                  >
                    {AGENT_ORDER.map((id) => (
                      <option key={id} value={id}>
                        {AGENT_REGISTRY[id].name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={taskInput}
                    onChange={(e) => setTaskInput(e.target.value)}
                    placeholder="e.g. Check laptop RAM or outline a React page..."
                    className="min-h-[38px] flex-1 rounded-lg border border-white/12 bg-black/35 px-3 text-xs text-white placeholder-slate-400 focus:border-white/30 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!taskInput.trim()}
                    className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg bg-cyan-400 text-slate-950 transition hover:bg-cyan-300 disabled:opacity-40"
                    aria-label="Dispatch agent task"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </div>
              </form>
            </div>
          )}

          {tab === 'messages' && (
            <div className="space-y-2.5">
              {agentSnap.messages.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-400">
                  No agent-to-agent messages yet. Try saying &ldquo;MYRA, call FRIDAY&rdquo;.
                </p>
              ) : (
                [...agentSnap.messages].reverse().map((m) => {
                  const fromDef = AGENT_REGISTRY[m.from];
                  const toLabel = m.to === 'user' ? 'BOSS' : AGENT_REGISTRY[m.to].name;
                  return (
                    <div
                      key={m.id}
                      className="rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          <span style={{ color: fromDef.theme.accentHex }}>
                            {fromDef.name}
                          </span>
                          <ArrowRight className="h-3 w-3 text-slate-500" />
                          <span className="text-slate-200">{toLabel}</span>
                          <span aria-hidden="true" className="text-slate-600">
                            ·
                          </span>
                          <span className="capitalize text-slate-400">{m.kind}</span>
                        </span>
                        <span className="text-[10px] text-slate-500">
                          {new Date(m.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap leading-relaxed text-slate-200">
                        {m.text}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'tasks' && (
            <div className="space-y-2.5">
              {agentSnap.tasks.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-400">
                  No delegated tasks yet. Use the Agents tab or say &ldquo;Ask ULTRON to...&rdquo;.
                </p>
              ) : (
                agentSnap.tasks.map((task) => {
                  const meta = TASK_STATUS_META[task.status];
                  const StatusIcon = meta.Icon;
                  return (
                    <div
                      key={task.id}
                      className="rounded-xl border border-white/8 bg-white/[0.03] p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white">
                          {AGENT_REGISTRY[task.from].name} →{' '}
                          {AGENT_REGISTRY[task.to].name}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] ${meta.colorClass}`}
                        >
                          <StatusIcon
                            className={`h-3 w-3 ${
                              task.status === 'running' ? 'animate-spin' : ''
                            }`}
                          />
                          {meta.label}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-200">{task.detail}</p>
                      {task.result && (
                        <p className="mt-2 border-t border-white/8 pt-2 text-slate-300">
                          {task.result}
                        </p>
                      )}
                      {task.error && (
                        <p className="mt-2 text-rose-300">{task.error}</p>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-white/10 px-4 py-3 text-xs">
          <button
            type="button"
            onClick={onClearComms}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-slate-400 transition hover:bg-white/[0.06] hover:text-slate-200"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear log
          </button>
          <span className="text-[11px] text-slate-500">
            Voice: &ldquo;MYRA, call FRIDAY&rdquo;
          </span>
        </div>
      </div>
    </div>
  );
};
