import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  AudioLines,
  Check,
  Mic,
  MicOff,
  PhoneCall,
  Radio,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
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
 * VENOM — Dark Obsidian Black & Neon Purple Symbiote Interface
 * Living organic violet tendrils cradling a pulsing neural particle-web orb,
 * pitch-black abyss depth, creative & automation studio stream, and dedicated
 * purple voice/mic/chat controls.
 */
export const VenomInterface: React.FC<SpecialistInterfaceProps> = ({
  agentSnap,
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
  const feedRef = useRef<HTMLDivElement | null>(null);
  const def = AGENT_REGISTRY.venom;
  const history = agentSnap.histories.venom ?? [];
  const status = agentSnap.statuses.venom;
  const isBusy = agentSnap.busyAgent === 'venom';
  const isSpeaking = agentSnap.speakingAgent === 'venom';
  const statusWord = getStatusWord(status, isSpeaking, isBusy);
  const pendingConf =
    agentSnap.pendingConfirmation?.agentId === 'venom'
      ? agentSnap.pendingConfirmation
      : null;

  useEffect(() => {
    if (feedRef.current) feedRef.current.scrollTop = feedRef.current.scrollHeight;
  }, [history.length, isBusy]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const t = input.trim();
    if (!t) return;
    const intent = parseNaturalAgentIntent(t, 'venom');
    const isSwitch = intent.kind === 'call_agent' || intent.kind === 'return_to_myra';
    if (isBusy && !isSwitch) return;
    setInput('');
    onSendMessage(t);
  };

  return (
    <section
      aria-label="VENOM Interface"
      className="relative flex h-full w-full flex-col overflow-hidden text-purple-50"
      style={{
        backgroundColor: '#020105',
        backgroundImage:
          'radial-gradient(ellipse at 50% 42%, rgba(107,33,168,0.38), rgba(10,4,18,0.98) 54%, #020105 100%)',
      }}
    >
      {/* Subtle glowing violet edge fog */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          boxShadow: 'inset 0 0 130px rgba(147, 51, 234, 0.25)',
        }}
      />

      <div className="relative mx-auto flex h-full w-full max-w-7xl flex-col gap-3 px-4 pt-4 pb-4 sm:px-6 sm:pt-5 sm:pb-5">
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[260px_minmax(0,1fr)_330px]">
          {/* Left Symbiote Creative Matrix */}
          <aside className="hidden flex-col justify-between gap-3 rounded-3xl border border-purple-500/30 bg-[#07020e]/86 p-4 backdrop-blur-xl lg:flex">
            <div className="space-y-4">
              <div className="border-b border-purple-500/20 pb-3">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-[0.22em] text-purple-300 uppercase">
                  <Sparkles className="h-3.5 w-3.5 text-purple-400" />
                  Symbiote Core
                </p>
                <p className="mt-1 text-xs text-purple-200/70">
                  Creative UI · Workflows · Content
                </p>
              </div>

              <div className="space-y-3 text-xs">
                {[
                  { label: 'Creative Pulse', val: 95 },
                  { label: 'Automation Sync', val: 90 },
                  { label: 'Concept Depth', val: 93 },
                ].map((m) => (
                  <div key={m.label}>
                    <div className="mb-1 flex justify-between text-[11px] text-purple-200/80">
                      <span>{m.label}</span>
                      <span className="font-mono text-purple-300">{m.val}%</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-purple-950/90">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-400"
                        style={{ width: `${m.val}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-1.5 pt-1">
                <p className="text-[10px] font-bold tracking-[0.2em] text-purple-300/80 uppercase">
                  Summon Host
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {AGENT_ORDER.filter((id) => id !== 'venom').map((tid) => (
                    <button
                      key={tid}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCallAgent(tid);
                      }}
                      className="flex min-h-[34px] cursor-pointer touch-manipulation select-none items-center gap-1.5 rounded-xl border border-purple-500/24 bg-purple-500/10 px-2.5 text-[11px] font-medium text-purple-100 transition hover:border-purple-400/60 hover:bg-purple-500/24"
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
              className="flex min-h-[38px] w-full cursor-pointer touch-manipulation select-none items-center justify-center gap-2 rounded-2xl border border-purple-400/40 bg-purple-600/22 px-3 text-xs font-semibold text-purple-50 transition hover:bg-purple-600/35"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Return to MYRA
            </button>
          </aside>

          {/* Center Organic Living Tendrils + Violet Particle Orb */}
          <div className="relative flex min-h-[260px] flex-col items-center justify-center overflow-hidden rounded-3xl border border-purple-500/22 bg-[#04010a]/55 p-4 backdrop-blur-md">
            <div className="relative h-[270px] w-[270px] sm:h-[345px] sm:w-[345px]">
              <AgentVoiceCanvas
                variant="venom_symbiote_web"
                status={status}
                speaking={isSpeaking}
                listening={isLiveVoiceConnected && !isMicMuted}
                getAudioLevel={getAudioLevel}
              />
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-[10px] font-bold tracking-[0.34em] text-purple-300/80 uppercase">
                  Bonded
                </span>
                <span className="text-3xl font-black tracking-[0.22em] text-white drop-shadow-[0_0_28px_rgba(168,85,247,0.95)] sm:text-5xl">
                  VENOM
                </span>
                <span className="mt-1 text-[10px] font-semibold tracking-[0.3em] text-fuchsia-300 uppercase">
                  {statusWord}
                </span>
              </div>
            </div>

            <AgentVoiceStatusBadge
              agentId="venom"
              agentSnap={agentSnap}
              isLiveVoiceConnected={isLiveVoiceConnected}
              isMicMuted={isMicMuted}
              isSpeakerMuted={isSpeakerMuted}
              onTestVoice={onTestAgentVoice}
              onStopSpeech={onStopSpeech}
              onDismissError={onClearVoiceError}
            />

            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
              {def.quickActions.map((qa) => (
                <button
                  key={qa.id}
                  type="button"
                  disabled={isBusy && parseNaturalAgentIntent(qa.prompt, 'venom').kind === 'none'}
                  onClick={() => onSendMessage(qa.prompt)}
                  className="min-h-[32px] rounded-full border border-purple-400/32 bg-purple-600/14 px-3.5 py-1 text-[11px] font-medium text-purple-100 transition hover:border-fuchsia-300/60 hover:bg-purple-600/28 disabled:opacity-45"
                >
                  {qa.label}
                </button>
              ))}
            </div>
          </div>

          {/* Right Creative & Automation Feed */}
          <div className="flex min-h-0 flex-col rounded-3xl border border-purple-500/30 bg-[#07020e]/88 backdrop-blur-xl">
            <div className="flex items-center justify-between border-b border-purple-500/20 px-4 py-2.5 text-xs">
              <span className="font-semibold tracking-[0.16em] text-purple-200 uppercase">
                Hive Stream
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onOpenCommPanel}
                  className="rounded-lg px-2 py-1 text-[11px] text-purple-300 hover:bg-purple-500/20"
                >
                  Comms
                </button>
                <button
                  type="button"
                  onClick={() => onClearHistory('venom')}
                  className="rounded-lg p-1.5 text-purple-300/75 hover:bg-purple-500/20"
                  title="Clear VENOM history"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {pendingConf && (
              <div className="mx-3 mt-2.5 rounded-2xl border border-purple-400/60 bg-purple-950/60 p-3 text-xs">
                <p className="flex items-center gap-1.5 font-semibold text-purple-100">
                  <ShieldAlert className="h-3.5 w-3.5 text-fuchsia-300" />
                  Confirm action
                </p>
                <p className="mt-1 text-purple-100/85">{pendingConf.reason}</p>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => onConfirmAction(true)}
                    className="inline-flex items-center gap-1 rounded-xl bg-purple-500 px-3 py-1 text-xs font-semibold text-white"
                  >
                    <Check className="h-3 w-3" /> Unleash
                  </button>
                  <button
                    type="button"
                    onClick={() => onConfirmAction(false)}
                    className="inline-flex items-center gap-1 rounded-xl border border-white/20 px-3 py-1 text-xs text-white"
                  >
                    <X className="h-3 w-3" /> Cancel
                  </button>
                </div>
              </div>
            )}

            <div ref={feedRef} className="flex-1 space-y-2.5 overflow-y-auto px-3.5 py-3 text-xs">
              {history.length === 0 ? (
                <p className="py-6 text-center text-purple-200/70">
                  {def.onlineGreetingEn}
                </p>
              ) : (
                history.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-2xl px-3.5 py-2 leading-relaxed ${
                      m.role === 'user'
                        ? 'ml-6 bg-purple-600/26 text-white'
                        : m.role === 'handoff' || m.role === 'system'
                          ? 'border border-purple-500/20 bg-purple-950/45 text-center text-[11px] text-purple-300'
                          : 'mr-4 border border-purple-500/25 bg-[#120521]/92 text-purple-50'
                    }`}
                  >
                    {m.role !== 'handoff' && m.role !== 'system' && (
                      <div className="mb-0.5 text-[10px] font-bold tracking-wider text-purple-300 uppercase">
                        {m.role === 'user' ? 'Boss' : 'VENOM'}
                      </div>
                    )}
                    <p className="whitespace-pre-wrap">{m.text}</p>
                    <ReplyFeedbackButtons agentId="venom" entry={m} />
                  </div>
                ))
              )}
              {isBusy && (
                <p className="animate-pulse px-1 text-[11px] text-fuchsia-300">
                  VENOM is crafting...
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Dedicated Dark-Violet Voice / Mic / Chat Dock */}
        <form
          onSubmit={handleSubmit}
          className="flex flex-wrap items-center gap-2 rounded-2xl border border-purple-500/38 bg-[#07020e]/94 p-2 backdrop-blur-xl sm:flex-nowrap"
        >
          <button
            type="button"
            onClick={onToggleLiveVoice}
            className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition ${
              isLiveVoiceConnected
                ? 'bg-gradient-to-r from-purple-500 to-fuchsia-500 text-white shadow-[0_0_24px_rgba(168,85,247,0.65)]'
                : 'border border-purple-400/40 bg-purple-600/20 text-purple-100 hover:bg-purple-600/35'
            }`}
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
                : 'border-purple-500/35 bg-purple-600/14 text-purple-100 hover:bg-purple-600/28'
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
                : 'border-purple-500/35 bg-purple-600/14 text-purple-100 hover:bg-purple-600/28'
            }`}
            aria-label={isSpeakerMuted ? 'Unmute speaker' : 'Mute speaker'}
          >
            {isSpeakerMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Unleash a creative or automation request for VENOM..."
            className="h-10 min-w-[160px] flex-1 rounded-xl border border-purple-500/28 bg-black/50 px-3.5 text-sm text-white placeholder-purple-200/45 focus:border-purple-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onOpenVoiceSettings}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-purple-500/35 bg-purple-600/14 text-purple-100 hover:bg-purple-600/28"
            title="Voice settings"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onOpenCommPanel}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-purple-500/35 bg-purple-600/14 text-purple-100 hover:bg-purple-600/28 lg:hidden"
            title="Agent Communications"
          >
            <Radio className="h-4 w-4" />
          </button>
          <button
            type="submit"
            disabled={
              !input.trim() ||
              (isBusy &&
                parseNaturalAgentIntent(input, 'venom').kind !== 'call_agent' &&
                parseNaturalAgentIntent(input, 'venom').kind !== 'return_to_myra')
            }
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-purple-500 to-fuchsia-500 text-white transition hover:brightness-110 disabled:opacity-40"
            aria-label="Send message to VENOM"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        </form>
      </div>
    </section>
  );
};
