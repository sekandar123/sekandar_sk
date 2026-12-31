import { useState, type FormEvent } from 'react';
import {
  Activity,
  AlertCircle,
  Bell,
  Box,
  Brain,
  Camera,
  Code2,
  FolderOpen,
  Globe,
  Hand,
  LayoutDashboard,
  ListChecks,
  MessageSquare,
  Mic,
  MicOff,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Radio,
  RefreshCw,
  Send,
  Settings,
  Sparkles,
  UserRound,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  AGENT_ORDER,
  AGENT_REGISTRY,
  type AgentId,
  type MultiAgentSnapshot,
} from '../types/agents';
import type {
  AssistantSnapshot,
  PreferredLanguage,
} from '../types/assistant';
import { AgentAvatarCrest } from './AgentAvatarCrest';
import { MyraAiOrb } from './MyraAiOrb';
import type { MyraAssistant } from '../services/MyraAssistant';

export type CommandNavKey =
  | 'overview'
  | 'browser'
  | 'studio3d'
  | 'coding'
  | 'camera'
  | 'memory'
  | 'files'
  | 'settings';

type RightTabKey = 'activity' | 'responses' | 'tasks' | 'logs';

export interface CommandCentreShellProps {
  assistant: MyraAssistant;
  snapshot: AssistantSnapshot;
  agentSnap: MultiAgentSnapshot;
  centerView: 'orb' | 'avatar';
  onChangeCenterView: (view: 'orb' | 'avatar') => void;
  commandMode: 'voice' | 'chat';
  onChangeCommandMode: (mode: 'voice' | 'chat') => void;
  clapEnabled: boolean;
  clapProgress: 0 | 1 | 2;
  onToggleClapWake: () => void;
  onSleep: () => void;
  onSelectAgent: (id: AgentId) => void;
  onOpenTeamControl: () => void;
  onNavSelect: (key: CommandNavKey) => void;
  activeNav: CommandNavKey;
  onSendCommand: (text: string) => void;
  onToggleVoiceMic: () => void;
  onToggleSpeakerMute: () => void;
  onTestVoice: () => void;
  onRetryError: () => void;
  onChangeLanguage: (lang: PreferredLanguage) => void;
}

const LEFT_NAV_ITEMS: Array<{
  key: CommandNavKey;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'browser', label: 'Browser', icon: Globe },
  { key: 'studio3d', label: '3D Studio', icon: Box },
  { key: 'coding', label: 'Coding Studio', icon: Code2 },
  { key: 'camera', label: 'Camera', icon: Camera },
  { key: 'memory', label: 'Brain & Memory', icon: Brain },
  { key: 'files', label: 'Files', icon: FolderOpen },
  { key: 'settings', label: 'Settings', icon: Settings },
];

function getAgentDisplayStatus(
  id: AgentId,
  agentSnap: MultiAgentSnapshot,
  snapshot: AssistantSnapshot
): 'Online' | 'Offline' | 'Listening' | 'Speaking' {
  if (agentSnap.speakingAgent === id) return 'Speaking';
  if (id === 'myra' && agentSnap.activeAgent === 'myra') {
    if (snapshot.state === 'speaking') return 'Speaking';
    if (snapshot.state === 'listening' && !snapshot.isMuted) return 'Listening';
  }
  const st = agentSnap.statuses[id];
  if (st === 'standby') return 'Offline';
  if (st === 'speaking') return 'Speaking';
  if (agentSnap.activeAgent === id && snapshot.state === 'listening' && !snapshot.isMuted) {
    return 'Listening';
  }
  return 'Online';
}

function formatClock(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Futuristic JARVIS-style Command Centre framing layer.
 * Uses pure glassmorphism panels + CSS 3D AI Orb optimized for Windows 10 / 8GB RAM.
 * Reuses all existing modals, Firebase memory, voice pipeline, and five-agent orchestrator.
 */
export function CommandCentreShell({
  assistant,
  snapshot,
  agentSnap,
  centerView,
  onChangeCenterView,
  commandMode,
  onChangeCommandMode,
  clapEnabled,
  clapProgress,
  onToggleClapWake,
  onSleep,
  onSelectAgent,
  onOpenTeamControl,
  onNavSelect,
  activeNav,
  onSendCommand,
  onToggleVoiceMic,
  onToggleSpeakerMute,
  onTestVoice,
  onRetryError,
  onChangeLanguage,
}: CommandCentreShellProps) {
  const [commandInput, setCommandInput] = useState('');
  const [rightTab, setRightTab] = useState<RightTabKey>('activity');
  const [rightOpen, setRightOpen] = useState(true);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = commandInput.trim();
    if (!trimmed) return;
    assistant.unlockAudio();
    setCommandInput('');
    onSendCommand(trimmed);
  };

  const activeDef = AGENT_REGISTRY[agentSnap.activeAgent];
  const isMicActive =
    (snapshot.state === 'listening' || snapshot.state === 'speaking') &&
    !snapshot.isMuted;
  const recentHistory = snapshot.conversationHistory.slice(-10);
  const recentLogs = agentSnap.messages.slice(-12);
  const recentTasks = agentSnap.tasks.slice(-8);

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[26] flex flex-col justify-between overflow-hidden"
      aria-label="MYRA AI Command Centre"
    >
      {/* ── TOP COMMAND BAR: 5 Agents + Team Control + View Switch ── */}
      <header className="pointer-events-auto flex w-full flex-wrap items-center justify-between gap-2 border-b border-cyan-400/15 bg-[#030714]/88 px-3 py-2 backdrop-blur-xl sm:px-5">
        {/* Brand */}
        <div className="flex shrink-0 items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-400/40 bg-cyan-500/15 shadow-[0_0_16px_rgba(34,211,238,0.22)]">
            <Sparkles className="h-4 w-4 text-cyan-300" />
          </div>
          <div className="leading-tight">
            <p className="font-mono-tabular text-xs font-bold tracking-[0.2em] text-cyan-100 uppercase">
              MYRA OS
            </p>
            <p className="text-[10px] text-sky-300/75">
              Command Centre
            </p>
          </div>
        </div>

        {/* Top 5-Agent Selector + TEAM CONTROL */}
        <nav
          aria-label="Primary AI Agents"
          className="no-scrollbar flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-white/10 bg-[#050b1c]/90 p-1"
        >
          {AGENT_ORDER.map((id) => {
            const def = AGENT_REGISTRY[id];
            const selected = agentSnap.activeAgent === id;
            const status = getAgentDisplayStatus(id, agentSnap, snapshot);
            return (
              <button
                key={id}
                type="button"
                aria-pressed={selected}
                onClick={() => onSelectAgent(id)}
                className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold tracking-wider uppercase transition-colors ${
                  selected
                    ? 'border-cyan-400/50 bg-cyan-500/20 text-white'
                    : 'border-transparent text-slate-400 hover:bg-white/[0.06] hover:text-slate-100'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    status === 'Speaking'
                      ? 'animate-ping'
                      : status === 'Listening'
                        ? 'animate-pulse'
                        : ''
                  }`}
                  style={{ backgroundColor: def.theme.accentHex }}
                  aria-hidden="true"
                />
                <span>{def.name}</span>
              </button>
            );
          })}
          <span className="mx-0.5 h-4 w-px bg-white/12" aria-hidden="true" />
          <button
            type="button"
            onClick={onOpenTeamControl}
            className="flex shrink-0 items-center gap-1.5 rounded-lg border border-sky-400/35 bg-sky-500/15 px-2.5 py-1.5 text-[11px] font-semibold tracking-wider text-sky-100 uppercase transition-colors hover:bg-sky-500/25"
          >
            <Radio className="h-3.5 w-3.5 text-sky-300" />
            <span>TEAM CONTROL</span>
          </button>
        </nav>

        {/* Right Quick Controls: AI Orb / Avatar toggle + Sleep + Right panel toggle */}
        <div className="flex shrink-0 items-center gap-1.5">
          <div
            role="group"
            aria-label="Center stage view"
            className="flex items-center rounded-lg border border-white/10 bg-[#050b1c]/90 p-0.5"
          >
            <button
              type="button"
              aria-pressed={centerView === 'orb'}
              onClick={() => onChangeCenterView('orb')}
              className={`flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold tracking-wider uppercase transition-colors ${
                centerView === 'orb'
                  ? 'bg-cyan-500/25 text-cyan-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              <span className="hidden sm:inline">Orb</span>
            </button>
            <button
              type="button"
              aria-pressed={centerView === 'avatar'}
              onClick={() => onChangeCenterView('avatar')}
              className={`flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold tracking-wider uppercase transition-colors ${
                centerView === 'avatar'
                  ? 'bg-cyan-500/25 text-cyan-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <UserRound className="h-3 w-3" />
              <span className="hidden sm:inline">Avatar</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              assistant.unlockAudio();
              onTestVoice();
            }}
            aria-label="Test MYRA voice"
            title="Play MYRA voice check"
            className="hidden h-8 items-center gap-1 rounded-lg border border-cyan-400/30 bg-cyan-500/12 px-2 text-[10px] font-semibold tracking-wider text-cyan-100 uppercase transition-colors hover:bg-cyan-500/25 sm:flex"
          >
            <Volume2 className="h-3.5 w-3.5 text-cyan-300" />
            <span>Voice</span>
          </button>

          <button
            type="button"
            onClick={() => {
              assistant.unlockAudio();
              onToggleSpeakerMute();
            }}
            aria-label={snapshot.isSpeakerMuted ? 'Unmute speaker' : 'Mute speaker'}
            aria-pressed={snapshot.isSpeakerMuted}
            title={snapshot.isSpeakerMuted ? 'Unmute MYRA voice' : 'Mute MYRA voice'}
            className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
              snapshot.isSpeakerMuted
                ? 'border-amber-400/45 bg-amber-500/20 text-amber-200'
                : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.1] hover:text-cyan-200'
            }`}
          >
            {snapshot.isSpeakerMuted ? (
              <VolumeX className="h-3.5 w-3.5" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onSleep}
            aria-label="Enter MYRA Standby Sleep Mode"
            title="Put MYRA to sleep"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-300 transition-colors hover:bg-white/[0.1] hover:text-cyan-200"
          >
            <Moon className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setRightOpen((v) => !v)}
            aria-label={rightOpen ? 'Collapse live dashboard' : 'Expand live dashboard'}
            className="hidden h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-300 transition-colors hover:bg-white/[0.1] hover:text-cyan-200 lg:flex"
          >
            {rightOpen ? (
              <PanelRightClose className="h-4 w-4" />
            ) : (
              <PanelRightOpen className="h-4 w-4" />
            )}
          </button>
        </div>
      </header>

      {/* ── MIDDLE 3-COLUMN COMMAND CENTRE WORKSPACE ── */}
      <div className="relative flex min-h-0 flex-1 items-stretch justify-between px-2 py-2.5 sm:px-3.5">
        {/* LEFT DASHBOARD RAIL */}
        <aside
          aria-label="Command Centre Navigation"
          className="pointer-events-auto hidden w-[190px] shrink-0 flex-col gap-1 overflow-y-auto rounded-2xl border border-cyan-400/15 bg-[#040918]/80 p-2 shadow-xl backdrop-blur-xl md:flex"
        >
          <p className="px-2.5 pb-1 pt-1 text-[10px] font-semibold tracking-[0.2em] text-cyan-300/70 uppercase">
            Systems
          </p>
          {LEFT_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onNavSelect(item.key)}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-[38px] items-center gap-2.5 rounded-xl border px-2.5 text-left text-xs font-medium transition-colors ${
                  active
                    ? 'border-cyan-400/40 bg-cyan-500/18 text-cyan-50'
                    : 'border-transparent text-slate-300 hover:border-white/10 hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? 'text-cyan-300' : 'text-sky-400/75'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}

          <div className="mt-auto rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-[10px]">
            <p className="font-semibold tracking-wider text-slate-300 uppercase">
              Active Brain
            </p>
            <p
              className="mt-0.5 text-xs font-bold"
              style={{ color: activeDef.theme.accentHex }}
            >
              {activeDef.name}
            </p>
            <p className="mt-0.5 line-clamp-1 text-slate-400">{activeDef.role}</p>
          </div>
        </aside>

        {/* CENTER: Animated 3D AI Brain/Orb (when centerView === 'orb') OR transparent window for MYRA's real Avatar1DStage */}
        <main className="relative flex min-w-0 flex-1 flex-col items-center justify-center">
          {centerView === 'orb' && (
            <div className="pointer-events-auto relative flex flex-col items-center justify-center">
              <MyraAiOrb
                assistant={assistant}
                assistantState={snapshot.state}
                isThinking={snapshot.isThinking}
                isMuted={snapshot.isMuted}
                accentHex={activeDef.theme.accentHex}
                activeAgentName={activeDef.name}
                onClick={onToggleVoiceMic}
              />
              {snapshot.liveTranscriptPreview?.text && (
                <div className="mt-3 max-w-md rounded-xl border border-cyan-400/25 bg-[#050b1c]/82 px-4 py-2 text-center text-xs text-slate-100 shadow-lg backdrop-blur-md">
                  <span className="mr-1.5 font-semibold text-cyan-300 uppercase">
                    {snapshot.liveTranscriptPreview.role === 'user' ? 'You' : activeDef.name}:
                  </span>
                  <span>{snapshot.liveTranscriptPreview.text}</span>
                </div>
              )}

              {snapshot.error && (
                <div
                  role="alert"
                  className="mt-2.5 flex max-w-md items-center gap-2 rounded-xl border border-rose-400/40 bg-[#18070e]/90 px-3 py-2 text-[11px] text-rose-100 shadow-lg"
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-300" />
                  <span className="line-clamp-2 flex-1">{snapshot.error}</span>
                  <button
                    type="button"
                    onClick={onRetryError}
                    className="flex shrink-0 items-center gap-1 rounded-md border border-rose-300/35 bg-rose-500/20 px-2 py-0.5 font-semibold text-rose-50 hover:bg-rose-500/35"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Retry
                  </button>
                </div>
              )}

              {/* Quick action chips for instant voice/AI/agent testing */}
              <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
                {[
                  { label: 'Hi MYRA, kaise ho?', cmd: 'Hi MYRA, kaise ho?' },
                  { label: 'তুমি কেমন আছো?', cmd: 'MYRA তুমি কেমন আছো?' },
                  { label: 'Call FRIDAY', cmd: 'MYRA, call FRIDAY' },
                  { label: 'Open Browser', cmd: 'Open MYRA Browser' },
                ].map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => {
                      assistant.unlockAudio();
                      onSendCommand(chip.cmd);
                    }}
                    className="rounded-lg border border-white/10 bg-[#050b1c]/75 px-2.5 py-1 text-[11px] text-slate-300 transition-colors hover:border-cyan-400/40 hover:bg-cyan-500/15 hover:text-cyan-50"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </main>

        {/* RIGHT DASHBOARD: Live Activity, AI Responses, Notifications, Task Progress & Agent Logs */}
        {rightOpen && (
          <aside
            aria-label="Live Telemetry and Activity"
            className="pointer-events-auto hidden w-[264px] shrink-0 flex-col overflow-hidden rounded-2xl border border-cyan-400/15 bg-[#040918]/80 shadow-xl backdrop-blur-xl lg:flex"
          >
            {/* Compact Tab Bar */}
            <div
              role="tablist"
              aria-label="Dashboard panels"
              className="grid grid-cols-4 border-b border-white/10 bg-[#030712]/60 p-1 text-[10px]"
            >
              {(
                [
                  { key: 'activity', label: 'Live', icon: Activity },
                  { key: 'responses', label: 'AI', icon: MessageSquare },
                  { key: 'tasks', label: 'Tasks', icon: ListChecks },
                  { key: 'logs', label: 'Logs', icon: Bell },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = rightTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setRightTab(tab.key)}
                    className={`flex flex-col items-center gap-0.5 rounded-lg py-1.5 font-semibold tracking-wider uppercase transition-colors ${
                      active
                        ? 'bg-cyan-500/20 text-cyan-100'
                        : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="no-scrollbar flex-1 space-y-2.5 overflow-y-auto p-3 text-xs">
              {rightTab === 'activity' && (
                <>
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
                    <p className="text-[10px] font-semibold tracking-wider text-cyan-300/80 uppercase">
                      Live Activity
                    </p>
                    <div className="mt-2 space-y-1.5 text-[11px]">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Voice Core</span>
                        <span className="font-medium text-cyan-200 capitalize">
                          {snapshot.isThinking ? 'Thinking' : snapshot.state}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Microphone</span>
                        <span
                          className={
                            snapshot.micPermission === 'denied'
                              ? 'text-rose-300'
                              : isMicActive
                                ? 'text-emerald-300'
                                : 'text-slate-300'
                          }
                        >
                          {snapshot.micPermission === 'denied'
                            ? 'Blocked'
                            : snapshot.isMuted
                              ? 'Muted'
                              : isMicActive
                                ? 'Live'
                                : 'Standby'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Clap Wake</span>
                        <span className={clapEnabled ? 'text-cyan-300' : 'text-slate-400'}>
                          {clapEnabled ? 'Listening' : 'Off'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Language</span>
                        <span className="text-slate-200 uppercase">
                          {snapshot.personalitySettings.preferredLanguage}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* System Notifications */}
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
                    <p className="mb-1.5 text-[10px] font-semibold tracking-wider text-sky-300/80 uppercase">
                      Notifications
                    </p>
                    {snapshot.lastAction ? (
                      <div className="rounded-lg border border-cyan-400/20 bg-cyan-500/10 px-2.5 py-2 text-[11px]">
                        <p className="font-semibold text-cyan-100">
                          {snapshot.lastAction.title}
                        </p>
                        <p className="mt-0.5 text-slate-300">
                          {snapshot.lastAction.detail}
                        </p>
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-500">
                        All systems nominal. No alerts.
                      </p>
                    )}
                    {snapshot.error && (
                      <div className="mt-2 rounded-lg border border-rose-400/35 bg-rose-500/15 px-2.5 py-1.5 text-[11px] text-rose-100">
                        {snapshot.error}
                      </div>
                    )}
                  </div>
                </>
              )}

              {rightTab === 'responses' && (
                <div className="space-y-2">
                  <p className="text-[10px] font-semibold tracking-wider text-cyan-300/80 uppercase">
                    AI Responses
                  </p>
                  {recentHistory.length === 0 ? (
                    <p className="text-[11px] text-slate-500">
                      Start speaking or type a command below.
                    </p>
                  ) : (
                    recentHistory.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-2 text-[11px]"
                      >
                        <div className="mb-0.5 flex items-center justify-between">
                          <span
                            className={`font-semibold ${
                              entry.role === 'user' ? 'text-sky-300' : 'text-cyan-300'
                            }`}
                          >
                            {entry.role === 'user' ? 'Owner' : activeDef.name}
                          </span>
                          <span className="font-mono-tabular text-[10px] text-slate-500">
                            {formatClock(entry.timestamp)}
                          </span>
                        </div>
                        <p className="line-clamp-3 leading-snug text-slate-200">
                          {entry.text}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              )}

              {rightTab === 'tasks' && (
                <div className="space-y-2">
                  <p className="text-[10px] font-semibold tracking-wider text-cyan-300/80 uppercase">
                    Task Progress
                  </p>
                  {recentTasks.length === 0 ? (
                    <p className="text-[11px] text-slate-500">
                      No active delegated tasks yet.
                    </p>
                  ) : (
                    recentTasks.map((t) => (
                      <div
                        key={t.id}
                        className="rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-2 text-[11px]"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-100">
                            {t.from.toUpperCase()} &rarr; {t.to.toUpperCase()}
                          </span>
                          <span className="text-[10px] capitalize text-cyan-300">
                            {t.status.replace('_', ' ')}
                          </span>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-slate-300">
                          {t.title}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              )}

              {rightTab === 'logs' && (
                <div className="space-y-2">
                  <p className="text-[10px] font-semibold tracking-wider text-cyan-300/80 uppercase">
                    Agent Comm Logs
                  </p>
                  {recentLogs.length === 0 ? (
                    <p className="text-[11px] text-slate-500">
                      Agent handovers &amp; logs will appear here.
                    </p>
                  ) : (
                    recentLogs.map((msg) => (
                      <div
                        key={msg.id}
                        className="rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-2 text-[11px]"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-sky-300">
                            {msg.from.toUpperCase()} &rarr; {String(msg.to).toUpperCase()}
                          </span>
                          <span className="font-mono-tabular text-[10px] text-slate-500">
                            {formatClock(msg.timestamp)}
                          </span>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-slate-300">
                          {msg.text}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* ── BOTTOM COMMAND DECK: Voice/Text Bar + Five Individual Agent Avatars ── */}
      <footer className="pointer-events-auto border-t border-cyan-400/15 bg-[#030714]/90 px-3 pb-2.5 pt-2 backdrop-blur-xl sm:px-5">
        {/* Five Individual Agent Avatars Strip */}
        <div
          aria-label="Five AI Agent Workspaces"
          className="no-scrollbar mx-auto mb-2 flex max-w-5xl items-center justify-between gap-2 overflow-x-auto"
        >
          {AGENT_ORDER.map((id) => {
            const def = AGENT_REGISTRY[id];
            const selected = agentSnap.activeAgent === id;
            const status = getAgentDisplayStatus(id, agentSnap, snapshot);
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectAgent(id)}
                className={`flex min-w-[116px] flex-1 items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left transition-colors ${
                  selected
                    ? 'border-cyan-400/50 bg-cyan-500/15'
                    : 'border-white/10 bg-white/[0.03] hover:border-cyan-400/30 hover:bg-white/[0.07]'
                }`}
              >
                <AgentAvatarCrest
                  agentId={id}
                  size="xs"
                  status={agentSnap.statuses[id]}
                  speaking={status === 'Speaking'}
                />
                <div className="min-w-0 leading-tight">
                  <p className="truncate text-[11px] font-bold text-white">
                    {def.name}
                  </p>
                  <p className="flex items-center gap-1 text-[10px]">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        status === 'Speaking'
                          ? 'bg-cyan-300'
                          : status === 'Listening'
                            ? 'bg-sky-400'
                            : status === 'Online'
                              ? 'bg-emerald-400'
                              : 'bg-slate-500'
                      }`}
                    />
                    <span className="truncate text-slate-300">{status}</span>
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Bottom Command Controls */}
        <form
          onSubmit={handleSubmit}
          className="mx-auto flex max-w-5xl flex-wrap items-center gap-2 sm:flex-nowrap"
        >
          {/* Voice Activation (Clap-to-Wake) */}
          <button
            type="button"
            onClick={onToggleClapWake}
            aria-pressed={clapEnabled}
            aria-label={clapEnabled ? 'Disable Clap Wake' : 'Enable Clap Wake'}
            className={`flex h-10 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
              clapEnabled
                ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100'
                : 'border-white/12 bg-white/[0.05] text-slate-300 hover:bg-white/[0.1]'
            }`}
          >
            <Hand className="h-3.5 w-3.5 text-cyan-300" />
            <span className="hidden md:inline">
              {clapEnabled ? (clapProgress === 1 ? 'Clap 1/2' : 'Clap On') : 'Clap Wake'}
            </span>
          </button>

          {/* Primary Microphone Button */}
          <button
            type="button"
            onClick={onToggleVoiceMic}
            aria-label={isMicActive ? 'Stop or mute microphone' : 'Start microphone'}
            className={`flex h-10 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
              isMicActive
                ? 'border-emerald-400/55 bg-emerald-500/20 text-emerald-100'
                : 'border-cyan-400/45 bg-cyan-500/20 text-cyan-50 hover:bg-cyan-500/30'
            }`}
          >
            {isMicActive ? (
              <Mic className="h-4 w-4 text-emerald-300" />
            ) : (
              <MicOff className="h-4 w-4 text-cyan-200" />
            )}
            <span className="hidden sm:inline">{isMicActive ? 'Mic Live' : 'Speak'}</span>
          </button>

          {/* Text Command Input */}
          <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-xl border border-white/12 bg-[#060d20]/90 px-3 focus-within:border-cyan-400/55">
            <input
              type="text"
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              placeholder='Type a command… e.g. "MYRA, call FRIDAY"'
              aria-label="Command input"
              className="h-10 min-w-0 flex-1 bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Send command"
              disabled={!commandInput.trim()}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-cyan-500/25 text-cyan-200 transition-colors hover:bg-cyan-500/40 disabled:opacity-35"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Language Selection: English, Hindi & Bengali */}
          <div
            role="group"
            aria-label="Language selection"
            className="flex shrink-0 items-center rounded-xl border border-white/12 bg-[#050b1c] p-0.5 text-[11px]"
          >
            <button
              type="button"
              aria-pressed={snapshot.personalitySettings.preferredLanguage === 'en'}
              onClick={() => onChangeLanguage('en')}
              className={`rounded-lg px-2 py-1.5 font-semibold transition-colors ${
                snapshot.personalitySettings.preferredLanguage === 'en'
                  ? 'bg-cyan-500/25 text-cyan-100'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              aria-pressed={snapshot.personalitySettings.preferredLanguage === 'hi'}
              onClick={() => onChangeLanguage('hi')}
              className={`rounded-lg px-2 py-1.5 font-semibold transition-colors ${
                snapshot.personalitySettings.preferredLanguage === 'hi'
                  ? 'bg-cyan-500/25 text-cyan-100'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              HI
            </button>
            <button
              type="button"
              aria-pressed={snapshot.personalitySettings.preferredLanguage === 'bn'}
              onClick={() => onChangeLanguage('bn')}
              className={`rounded-lg px-2 py-1.5 font-semibold transition-colors ${
                snapshot.personalitySettings.preferredLanguage === 'bn'
                  ? 'bg-cyan-500/25 text-cyan-100'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              বাংলা
            </button>
          </div>

          {/* Chat & Voice Mode Switch */}
          <div
            role="group"
            aria-label="Interaction mode"
            className="hidden shrink-0 items-center rounded-xl border border-white/12 bg-[#050b1c] p-0.5 text-[11px] sm:flex"
          >
            <button
              type="button"
              aria-pressed={commandMode === 'voice'}
              onClick={() => onChangeCommandMode('voice')}
              className={`rounded-lg px-2.5 py-1.5 font-semibold transition-colors ${
                commandMode === 'voice'
                  ? 'bg-sky-500/25 text-sky-100'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Voice
            </button>
            <button
              type="button"
              aria-pressed={commandMode === 'chat'}
              onClick={() => onChangeCommandMode('chat')}
              className={`rounded-lg px-2.5 py-1.5 font-semibold transition-colors ${
                commandMode === 'chat'
                  ? 'bg-sky-500/25 text-sky-100'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Chat
            </button>
          </div>
        </form>
      </footer>
    </div>
  );
}
