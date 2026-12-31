import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  AudioLines,
  Check,
  Code2,
  Mic,
  MicOff,
  PhoneCall,
  Radio,
  ShieldAlert,
  SlidersHorizontal,
  Terminal,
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
 * ULTRON — Powerful Crimson Red Tactical Engineering Interface
 * Sharp angular geometry, diagonal red hazard edge strips, pulsing octagonal
 * crimson core eye, dev terminal chat stream, and dedicated red voice/mic/chat controls.
 */
export const UltronInterface: React.FC<SpecialistInterfaceProps> = ({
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
  const def = AGENT_REGISTRY.ultron;
  const history = agentSnap.histories.ultron ?? [];
  const status = agentSnap.statuses.ultron;
  const isBusy = agentSnap.busyAgent === 'ultron';
  const isSpeaking = agentSnap.speakingAgent === 'ultron';
  const statusWord = getStatusWord(status, isSpeaking, isBusy);
  const pendingConf =
    agentSnap.pendingConfirmation?.agentId === 'ultron'
      ? agentSnap.pendingConfirmation
      : null;

  useEffect(() => {
    if (feedRef.current) feedRef.current.scrollTop = feedRef.current.scrollHeight;
  }, [history.length, isBusy]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const t = input.trim();
    if (!t) return;
    const intent = parseNaturalAgentIntent(t, 'ultron');
    const isSwitch = intent.kind === 'call_agent' || intent.kind === 'return_to_myra';
    if (isBusy && !isSwitch) return;
    setInput('');
    onSendMessage(t);
  };

  return (
    <section
      aria-label="ULTRON Interface"
      className="relative flex h-full w-full flex-col overflow-hidden text-rose-50"
      style={{
        backgroundColor: '#060104',
        backgroundImage:
          'radial-gradient(circle at 50% 42%, rgba(225,29,72,0.32), rgba(24,4,9,0.98) 54%, #060104 100%)',
      }}
    >
      {/* Subtle diagonal red hazard edges */}
      <div
        className="pointer-events-none absolute inset-y-0 left-0 w-1.5 opacity-65"
        style={{
          backgroundImage:
            'repeating-linear-gradient(135deg, #f43f5e 0 10px, transparent 10px 20px)',
        }}
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 w-1.5 opacity-65"
        style={{
          backgroundImage:
            'repeating-linear-gradient(135deg, #f43f5e 0 10px, transparent 10px 20px)',
        }}
      />

      <div className="relative mx-auto flex h-full w-full max-w-7xl flex-col gap-3 px-4 pt-4 pb-4 sm:px-6 sm:pt-5 sm:pb-5">
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[268px_minmax(0,1fr)_360px]">
          {/* Left Tactical Engineering Readout */}
          <aside className="hidden flex-col justify-between gap-3 rounded-lg border border-rose-500/35 bg-[#120408]/86 p-4 backdrop-blur-xl lg:flex">
            <div className="space-y-4">
              <div className="border-b border-rose-500/25 pb-2.5">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-[0.22em] text-rose-400 uppercase">
                  <Code2 className="h-3.5 w-3.5" />
                  Tactical Core
                </p>
                <p className="mt-1 text-xs text-rose-200/70">
                  Coding · Debugging · VS Code Studio
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 text-center font-mono">
                <div className="border border-rose-500/30 bg-rose-950/30 p-2.5">
                  <div className="text-lg font-black text-rose-400">99%</div>
                  <div className="text-[9px] tracking-widest text-rose-200/70 uppercase">
                    Precision
                  </div>
                </div>
                <div className="border border-rose-500/30 bg-rose-950/30 p-2.5">
                  <div className="text-lg font-black text-rose-400">SAFE</div>
                  <div className="text-[9px] tracking-widest text-rose-200/70 uppercase">
                    Shell Guard
                  </div>
                </div>
              </div>

              <div className="space-y-2 text-[11px]">
                {[
                  { label: 'Compiler Diagnostics', val: 96 },
                  { label: 'Architecture Synth', val: 91 },
                  { label: 'VS Code Bridge', val: 85 },
                ].map((b) => (
                  <div key={b.label}>
                    <div className="mb-1 flex justify-between font-mono text-rose-200/80">
                      <span>{b.label}</span>
                      <span className="text-rose-400">{b.val}%</span>
                    </div>
                    <div className="h-1.5 bg-rose-950">
                      <div
                        className="h-full bg-gradient-to-r from-rose-600 to-red-400"
                        style={{ width: `${b.val}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-1.5">
                <p className="text-[10px] font-bold tracking-[0.2em] text-rose-400 uppercase">
                  Route Signal
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {AGENT_ORDER.filter((id) => id !== 'ultron').map((tid) => (
                    <button
                      key={tid}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCallAgent(tid);
                      }}
                      className="flex min-h-[34px] cursor-pointer touch-manipulation select-none items-center gap-1.5 border border-rose-500/28 bg-rose-500/10 px-2.5 text-[11px] font-semibold text-rose-100 transition hover:border-rose-400 hover:bg-rose-500/24"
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
              className="flex min-h-[38px] w-full cursor-pointer touch-manipulation select-none items-center justify-center gap-2 border border-rose-400/45 bg-rose-600/22 px-3 text-xs font-bold tracking-wider text-rose-50 uppercase transition hover:bg-rose-600/38"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Return to MYRA
            </button>
          </aside>

          {/* Center Pulsing Crimson Octagonal Core Eye */}
          <div className="relative flex min-h-[260px] flex-col items-center justify-center overflow-hidden rounded-lg border border-rose-500/28 bg-[#0e0306]/60 p-4 backdrop-blur-md">
            <div className="relative h-[265px] w-[265px] sm:h-[330px] sm:w-[330px]">
              <AgentVoiceCanvas
                variant="ultron_crimson_eye"
                status={status}
                speaking={isSpeaking}
                listening={isLiveVoiceConnected && !isMicMuted}
                getAudioLevel={getAudioLevel}
              />
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-3xl font-black tracking-[0.24em] text-white drop-shadow-[0_0_26px_rgba(244,63,94,0.95)] sm:text-4xl">
                  ULTRON
                </span>
                <span className="mt-1 font-mono text-[10px] font-bold tracking-[0.3em] text-rose-300 uppercase">
                  {statusWord}
                </span>
              </div>
            </div>

            <AgentVoiceStatusBadge
              agentId="ultron"
              agentSnap={agentSnap}
              isLiveVoiceConnected={isLiveVoiceConnected}
              isMicMuted={isMicMuted}
              isSpeakerMuted={isSpeakerMuted}
              onTestVoice={onTestAgentVoice}
              onStopSpeech={onStopSpeech}
              onDismissError={onClearVoiceError}
            />

            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              {def.quickActions.map((qa) => (
                <button
                  key={qa.id}
                  type="button"
                  disabled={isBusy && parseNaturalAgentIntent(qa.prompt, 'ultron').kind === 'none'}
                  onClick={() => onSendMessage(qa.prompt)}
                  className="min-h-[32px] border border-rose-500/38 bg-rose-600/14 px-3.5 py-1 text-[11px] font-semibold text-rose-100 transition hover:border-rose-400 hover:bg-rose-600/28 disabled:opacity-45"
                >
                  {qa.label}
                </button>
              ))}
            </div>
          </div>

          {/* Right Dev Terminal & Conversation Console */}
          <div className="flex min-h-0 flex-col rounded-lg border border-rose-500/35 bg-[#100307]/88 backdrop-blur-xl">
            <div className="flex items-center justify-between border-b border-rose-500/25 px-4 py-2.5 text-xs">
              <span className="inline-flex items-center gap-1.5 font-mono font-bold tracking-wider text-rose-300 uppercase">
                <Terminal className="h-3.5 w-3.5" />
                Dev Console
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onOpenCommPanel}
                  className="px-2 py-1 font-mono text-[11px] text-rose-300 hover:bg-rose-500/20"
                >
                  Comms
                </button>
                <button
                  type="button"
                  onClick={() => onClearHistory('ultron')}
                  className="p-1.5 text-rose-300/75 hover:bg-rose-500/20"
                  title="Clear ULTRON history"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {pendingConf && (
              <div className="mx-3 mt-2.5 border border-rose-400 bg-rose-950/60 p-3 text-xs">
                <p className="flex items-center gap-1.5 font-mono font-bold text-rose-200 uppercase">
                  <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
                  Boss Confirmation Gate
                </p>
                <p className="mt-1 text-rose-100/90">{pendingConf.reason}</p>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => onConfirmAction(true)}
                    className="inline-flex items-center gap-1 bg-rose-500 px-3 py-1 text-xs font-bold text-white hover:bg-rose-400"
                  >
                    <Check className="h-3 w-3" /> Execute
                  </button>
                  <button
                    type="button"
                    onClick={() => onConfirmAction(false)}
                    className="inline-flex items-center gap-1 border border-white/25 px-3 py-1 text-xs text-white"
                  >
                    <X className="h-3 w-3" /> Abort
                  </button>
                </div>
              </div>
            )}

            {agentSnap.lastError && (
              <div className="mx-3 mt-2.5 border border-rose-400/60 bg-rose-950/75 px-3 py-2 font-mono text-[11px] text-rose-100">
                <span className="font-bold text-rose-300">ERR // </span>
                <span>{agentSnap.lastError}</span>
              </div>
            )}

            <div
              ref={feedRef}
              className="flex-1 space-y-2.5 overflow-y-auto px-3.5 py-3 font-mono text-xs"
            >
              {history.length === 0 ? (
                <p className="py-6 text-center text-rose-200/70">
                  {def.onlineGreetingEn}
                </p>
              ) : (
                history.map((m) => (
                  <div
                    key={m.id}
                    className={`border px-3 py-2 leading-relaxed ${
                      m.role === 'user'
                        ? 'ml-5 border-rose-400/35 bg-rose-500/18 text-white'
                        : m.role === 'handoff' || m.role === 'system'
                          ? 'border-rose-500/20 bg-rose-950/40 text-center text-[11px] text-rose-300'
                          : 'mr-3 border-rose-500/30 bg-[#1b050b]/90 text-rose-50'
                    }`}
                  >
                    {m.role !== 'handoff' && m.role !== 'system' && (
                      <div className="mb-0.5 text-[10px] font-bold tracking-widest text-rose-400 uppercase">
                        {m.role === 'user' ? 'Boss >' : 'ULTRON //'}
                      </div>
                    )}
                    <p className="whitespace-pre-wrap">{m.text}</p>
                    <ReplyFeedbackButtons agentId="ultron" entry={m} />
                  </div>
                ))
              )}
              {isBusy && (
                <p className="animate-pulse px-1 text-[11px] text-rose-400">
                  ULTRON compiling response...
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Dedicated Red Tactical Voice / Mic / Chat Dock */}
        <form
          onSubmit={handleSubmit}
          className="flex flex-wrap items-center gap-2 rounded-lg border border-rose-500/40 bg-[#120408]/94 p-2 backdrop-blur-xl sm:flex-nowrap"
        >
          <button
            type="button"
            onClick={onToggleLiveVoice}
            className={`inline-flex h-10 shrink-0 items-center gap-1.5 px-3.5 text-xs font-bold tracking-wider uppercase transition ${
              isLiveVoiceConnected
                ? 'bg-rose-500 text-white shadow-[0_0_22px_rgba(244,63,94,0.6)]'
                : 'border border-rose-500/45 bg-rose-600/20 text-rose-100 hover:bg-rose-600/35'
            }`}
          >
            <AudioLines className="h-4 w-4" />
            <span>{isLiveVoiceConnected ? 'Live' : 'Voice'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleMic}
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center border transition ${
              isMicMuted
                ? 'border-white/40 bg-white/15 text-white'
                : 'border-rose-500/35 bg-rose-500/12 text-rose-100 hover:bg-rose-500/25'
            }`}
            aria-label={isMicMuted ? 'Unmute microphone' : 'Mute microphone'}
          >
            {isMicMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onToggleSpeaker}
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center border transition ${
              isSpeakerMuted
                ? 'border-white/40 bg-white/15 text-white'
                : 'border-rose-500/35 bg-rose-500/12 text-rose-100 hover:bg-rose-500/25'
            }`}
            aria-label={isSpeakerMuted ? 'Unmute speaker' : 'Mute speaker'}
          >
            {isSpeakerMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Code, debug, or deploy command for ULTRON..."
            className="h-10 min-w-[160px] flex-1 border border-rose-500/28 bg-black/50 px-3.5 font-mono text-sm text-white placeholder-rose-200/45 focus:border-rose-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onOpenVoiceSettings}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center border border-rose-500/35 bg-rose-500/12 text-rose-100 hover:bg-rose-500/25"
            title="Voice settings"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onOpenCommPanel}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center border border-rose-500/35 bg-rose-500/12 text-rose-100 hover:bg-rose-500/25 lg:hidden"
            title="Agent Communications"
          >
            <Radio className="h-4 w-4" />
          </button>
          <button
            type="submit"
            disabled={
              !input.trim() ||
              (isBusy &&
                parseNaturalAgentIntent(input, 'ultron').kind !== 'call_agent' &&
                parseNaturalAgentIntent(input, 'ultron').kind !== 'return_to_myra')
            }
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center bg-gradient-to-br from-rose-500 to-red-600 text-white transition hover:brightness-110 disabled:opacity-40"
            aria-label="Send message to ULTRON"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        </form>
      </div>
    </section>
  );
};
