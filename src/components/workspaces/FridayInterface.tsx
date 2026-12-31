import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  AudioLines,
  Check,
  MessageSquare,
  Mic,
  MicOff,
  PhoneCall,
  Radio,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AGENT_ORDER, AGENT_REGISTRY } from '../../types/agents';
import { AgentVoiceCanvas } from '../AgentVoiceCanvas';
import { AgentVoiceStatusBadge } from '../AgentVoiceStatusBadge';
import { ReplyFeedbackButtons } from '../brain/ReplyFeedbackButtons';
import { parseNaturalAgentIntent } from '../../services/MultiAgentOrchestrator';
import { getStatusWord, type SpecialistInterfaceProps } from './sharedTypes';

/**
 * FRIDAY — Futuristic Cyan & Electric Blue Aurora Intelligence Interface
 * Completely unique layout: wide aurora backdrop, crisp left intelligence metrics,
 * massive center sonar/radar voice core, right neural briefing & chat drawer,
 * and dedicated bottom cyan voice/mic/chat dock.
 */
export const FridayInterface: React.FC<SpecialistInterfaceProps> = ({
  agentSnap,
  laptopBridgeConnected,
  isLiveVoiceConnected,
  isMicMuted,
  isSpeakerMuted,
  getAudioLevel,
  onSendMessage,
  onCallAgent,
  onReturnToMyra,
  onOpenCommPanel,
  onClearHistory,
  onConfirmAction,
  onToggleLiveVoice,
  onToggleMic,
  onToggleSpeaker,
  onOpenVoiceSettings,
  onTestAgentVoice,
  onStopSpeech,
  onClearVoiceError,
}) => {
  const [input, setInput] = useState('');
  const [clock, setClock] = useState(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  );
  const feedRef = useRef<HTMLDivElement | null>(null);
  const def = AGENT_REGISTRY.friday;
  const history = agentSnap.histories.friday ?? [];
  const status = agentSnap.statuses.friday;
  const isBusy = agentSnap.busyAgent === 'friday';
  const isSpeaking = agentSnap.speakingAgent === 'friday';
  const statusWord = getStatusWord(status, isSpeaking, isBusy);
  const pendingConf =
    agentSnap.pendingConfirmation?.agentId === 'friday'
      ? agentSnap.pendingConfirmation
      : null;

  useEffect(() => {
    const id = window.setInterval(() => {
      setClock(
        new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (feedRef.current) feedRef.current.scrollTop = feedRef.current.scrollHeight;
  }, [history.length, isBusy]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const t = input.trim();
    if (!t) return;
    const intent = parseNaturalAgentIntent(t, 'friday');
    const isSwitch = intent.kind === 'call_agent' || intent.kind === 'return_to_myra';
    if (isBusy && !isSwitch) return;
    setInput('');
    onSendMessage(t);
  };

  return (
    <section
      aria-label="FRIDAY Interface"
      className="relative flex h-full w-full flex-col overflow-hidden text-cyan-50"
      style={{
        background:
          'radial-gradient(ellipse at 50% 95%, rgba(6,182,212,0.28), transparent 58%), radial-gradient(ellipse at 18% 20%, rgba(14,165,233,0.18), transparent 48%), linear-gradient(180deg, #020914 0%, #031526 55%, #042535 100%)',
      }}
    >
      {/* Subtle flowing aurora ribbon accent */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-56 opacity-45"
        style={{
          background:
            'radial-gradient(ellipse at 25% 100%, rgba(45,212,191,0.42), transparent 55%), radial-gradient(ellipse at 72% 100%, rgba(56,189,248,0.36), transparent 55%)',
          filter: 'blur(36px)',
        }}
      />

      <div className="relative mx-auto flex h-full w-full max-w-7xl flex-col gap-3 px-4 pt-4 pb-4 sm:px-6 sm:pt-5 sm:pb-5">
        {/* Main 3-Column Intelligence Command Layout */}
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[260px_minmax(0,1fr)_330px]">
          {/* Left Column — Cyan Telemetry & Quick Calls */}
          <aside className="hidden flex-col justify-between gap-3 rounded-2xl border border-cyan-400/20 bg-[#031222]/78 p-4 backdrop-blur-xl lg:flex">
            <div className="space-y-4">
              <div className="border-b border-cyan-400/15 pb-3">
                <p className="text-[11px] font-medium tracking-[0.22em] text-cyan-300 uppercase">
                  Intelligence Core
                </p>
                <p className="mt-1 font-mono text-2xl font-semibold tracking-wider text-white">
                  {clock}
                </p>
              </div>

              {/* Clean intelligence bars */}
              <div className="space-y-2.5 text-xs">
                {[
                  { label: 'Research Engine', val: 94 },
                  { label: 'Strategy Matrix', val: 88 },
                  { label: 'Multilingual NLP', val: 97 },
                  {
                    label: 'Bridge Telemetry',
                    val: laptopBridgeConnected ? 100 : 28,
                  },
                ].map((m) => (
                  <div key={m.label}>
                    <div className="mb-1 flex justify-between text-[11px] text-cyan-100/80">
                      <span>{m.label}</span>
                      <span className="font-mono text-cyan-300">{m.val}%</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-cyan-950/90">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-teal-400 to-sky-400 transition-all duration-700"
                        style={{ width: `${m.val}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Direct Handoff Triggers */}
              <div className="space-y-2 pt-1">
                <p className="text-[10px] font-semibold tracking-[0.2em] text-cyan-300/80 uppercase">
                  Patch Through
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {AGENT_ORDER.filter((id) => id !== 'friday').map((tid) => (
                    <button
                      key={tid}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCallAgent(tid);
                      }}
                      className="flex min-h-[34px] cursor-pointer touch-manipulation select-none items-center gap-1.5 rounded-lg border border-cyan-400/20 bg-cyan-500/8 px-2.5 text-[11px] font-medium text-cyan-100 transition hover:border-cyan-300/50 hover:bg-cyan-500/18"
                    >
                      <PhoneCall
                        className="h-3 w-3 shrink-0"
                        style={{ color: AGENT_REGISTRY[tid].theme.accentHex }}
                      />
                      <span>{AGENT_REGISTRY[tid].name}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onReturnToMyra();
              }}
              className="flex min-h-[38px] w-full cursor-pointer touch-manipulation select-none items-center justify-center gap-2 rounded-xl border border-cyan-300/35 bg-cyan-500/14 px-3 text-xs font-semibold text-cyan-50 transition hover:bg-cyan-500/25"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Return to MYRA
            </button>
          </aside>

          {/* Center Column — Iconic Cyan Sonar / Aurora Core */}
          <div className="relative flex min-h-[260px] flex-col items-center justify-center overflow-hidden rounded-2xl border border-cyan-400/18 bg-[#020f1c]/55 p-4 backdrop-blur-md">
            <div className="relative h-[260px] w-[260px] sm:h-[330px] sm:w-[330px]">
              <AgentVoiceCanvas
                variant="friday_aurora_radar"
                status={status}
                speaking={isSpeaking}
                listening={isLiveVoiceConnected && !isMicMuted}
                getAudioLevel={getAudioLevel}
              />
              {/* Centered Brand Mark inside Radar */}
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-3xl font-bold tracking-[0.26em] text-white drop-shadow-[0_0_20px_rgba(34,211,238,0.85)] sm:text-4xl">
                  FRIDAY
                </span>
                <span className="mt-1 text-[10px] font-semibold tracking-[0.28em] text-cyan-300 uppercase">
                  {statusWord}
                </span>
              </div>
            </div>

            <AgentVoiceStatusBadge
              agentId="friday"
              agentSnap={agentSnap}
              isLiveVoiceConnected={isLiveVoiceConnected}
              isMicMuted={isMicMuted}
              isSpeakerMuted={isSpeakerMuted}
              onTestVoice={onTestAgentVoice}
              onStopSpeech={onStopSpeech}
              onDismissError={onClearVoiceError}
            />

            {/* Quick briefing chips */}
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              {def.quickActions.map((qa) => (
                <button
                  key={qa.id}
                  type="button"
                  disabled={isBusy && parseNaturalAgentIntent(qa.prompt, 'friday').kind === 'none'}
                  onClick={() => onSendMessage(qa.prompt)}
                  className="min-h-[32px] rounded-full border border-cyan-400/28 bg-cyan-500/10 px-3.5 py-1 text-[11px] font-medium text-cyan-100 transition hover:border-cyan-300/60 hover:bg-cyan-500/22 disabled:opacity-45"
                >
                  {qa.label}
                </button>
              ))}
            </div>
          </div>

          {/* Right Column — Live Transcript & Briefing Feed */}
          <div className="flex min-h-0 flex-col rounded-2xl border border-cyan-400/20 bg-[#031222]/82 backdrop-blur-xl">
            <div className="flex items-center justify-between border-b border-cyan-400/15 px-4 py-2.5 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold tracking-wide text-cyan-100">
                <MessageSquare className="h-3.5 w-3.5 text-cyan-300" />
                Briefing Stream
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onOpenCommPanel}
                  className="rounded-md px-2 py-1 text-[11px] text-cyan-300 hover:bg-cyan-500/15"
                >
                  Comms
                </button>
                <button
                  type="button"
                  onClick={() => onClearHistory('friday')}
                  className="rounded-md p-1.5 text-cyan-300/75 hover:bg-cyan-500/15 hover:text-cyan-100"
                  title="Clear FRIDAY history"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {pendingConf && (
              <div className="mx-3 mt-2.5 rounded-xl border border-amber-400/50 bg-amber-500/14 p-3 text-xs">
                <p className="flex items-center gap-1.5 font-semibold text-amber-200">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Confirm action
                </p>
                <p className="mt-1 text-amber-100/85">{pendingConf.reason}</p>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => onConfirmAction(true)}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-xs font-semibold text-slate-950"
                  >
                    <Check className="h-3 w-3" /> Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => onConfirmAction(false)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/20 px-2.5 py-1 text-xs text-white"
                  >
                    <X className="h-3 w-3" /> Cancel
                  </button>
                </div>
              </div>
            )}

            <div ref={feedRef} className="flex-1 space-y-2.5 overflow-y-auto px-3.5 py-3 text-xs">
              {history.length === 0 ? (
                <p className="py-6 text-center text-cyan-200/70">
                  {def.onlineGreetingEn}
                </p>
              ) : (
                history.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-xl px-3 py-2 leading-relaxed ${
                      m.role === 'user'
                        ? 'ml-6 bg-cyan-500/20 text-white'
                        : m.role === 'handoff' || m.role === 'system'
                          ? 'border border-cyan-400/15 bg-cyan-950/50 text-center text-[11px] text-cyan-300'
                          : 'mr-4 border border-cyan-400/20 bg-[#051d33]/90 text-cyan-50'
                    }`}
                  >
                    {m.role !== 'handoff' && m.role !== 'system' && (
                      <div className="mb-0.5 text-[10px] font-semibold tracking-wider text-cyan-300 uppercase">
                        {m.role === 'user' ? 'Boss' : 'FRIDAY'}
                      </div>
                    )}
                    <p className="whitespace-pre-wrap">{m.text}</p>
                    <ReplyFeedbackButtons agentId="friday" entry={m} />
                  </div>
                ))
              )}
              {isBusy && (
                <p className="animate-pulse px-1 text-[11px] text-cyan-300">
                  FRIDAY is analyzing...
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Dedicated Bottom Cyan Voice / Mic / Chat Control Bar */}
        <form
          onSubmit={handleSubmit}
          className="flex flex-wrap items-center gap-2 rounded-2xl border border-cyan-400/28 bg-[#031222]/90 p-2 backdrop-blur-xl sm:flex-nowrap"
        >
          <button
            type="button"
            onClick={onToggleLiveVoice}
            className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition ${
              isLiveVoiceConnected
                ? 'bg-cyan-400 text-slate-950 shadow-[0_0_20px_rgba(34,211,238,0.55)]'
                : 'border border-cyan-400/35 bg-cyan-500/15 text-cyan-100 hover:bg-cyan-500/28'
            }`}
            title="Start/stop live voice conversation with FRIDAY"
          >
            <AudioLines className="h-4 w-4" />
            <span>{isLiveVoiceConnected ? 'Live' : 'Voice'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleMic}
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
              isMicMuted
                ? 'border-rose-400/45 bg-rose-500/20 text-rose-200'
                : 'border-cyan-400/25 bg-cyan-500/10 text-cyan-100 hover:bg-cyan-500/22'
            }`}
            aria-label={isMicMuted ? 'Unmute microphone' : 'Mute microphone'}
          >
            {isMicMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onToggleSpeaker}
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
              isSpeakerMuted
                ? 'border-rose-400/45 bg-rose-500/20 text-rose-200'
                : 'border-cyan-400/25 bg-cyan-500/10 text-cyan-100 hover:bg-cyan-500/22'
            }`}
            aria-label={isSpeakerMuted ? 'Unmute speaker' : 'Mute speaker'}
          >
            {isSpeakerMuted ? (
              <VolumeX className="h-4 w-4" />
            ) : (
              <Volume2 className="h-4 w-4" />
            )}
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Command FRIDAY in English, বাংলা, or हिन्दी..."
            className="h-10 min-w-[160px] flex-1 rounded-xl border border-cyan-400/20 bg-black/35 px-3.5 text-sm text-white placeholder-cyan-200/45 focus:border-cyan-300/60 focus:outline-none"
          />

          <button
            type="button"
            onClick={onOpenVoiceSettings}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-400/25 bg-cyan-500/10 text-cyan-100 hover:bg-cyan-500/22"
            title="Voice settings"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onOpenCommPanel}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-400/25 bg-cyan-500/10 text-cyan-100 hover:bg-cyan-500/22 lg:hidden"
            title="Agent Communications"
          >
            <Radio className="h-4 w-4" />
          </button>

          <button
            type="submit"
            disabled={
              !input.trim() ||
              (isBusy &&
                parseNaturalAgentIntent(input, 'friday').kind !== 'call_agent' &&
                parseNaturalAgentIntent(input, 'friday').kind !== 'return_to_myra')
            }
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-300 to-sky-400 text-slate-950 transition hover:brightness-110 disabled:opacity-40"
            aria-label="Send message to FRIDAY"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        </form>
      </div>
    </section>
  );
};
