import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  AudioLines,
  BatteryCharging,
  Check,
  Cpu,
  HardDrive,
  Mic,
  MicOff,
  PhoneCall,
  Radio,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { AGENT_ORDER, AGENT_REGISTRY } from '../../types/agents';
import { AgentVoiceCanvas } from '../AgentVoiceCanvas';
import { AgentVoiceStatusBadge } from '../AgentVoiceStatusBadge';
import { ReplyFeedbackButtons } from '../brain/ReplyFeedbackButtons';
import { parseNaturalAgentIntent } from '../../services/MultiAgentOrchestrator';
import { getStatusWord, type SpecialistInterfaceProps } from './sharedTypes';

const CircularDial: React.FC<{ label: string; value: number; unit?: string }> = ({
  label,
  value,
  unit = '%',
}) => {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  const circ = 2 * Math.PI * 28;
  const offset = circ - (clamped / 100) * circ;
  return (
    <div className="flex flex-col items-center gap-1 rounded-xl border border-amber-400/20 bg-amber-950/18 p-2.5">
      <svg viewBox="0 0 68 68" className="h-16 w-16 -rotate-90">
        <circle cx="34" cy="34" r="28" fill="none" stroke="rgba(245,158,11,0.16)" strokeWidth="5" />
        <circle
          cx="34"
          cy="34"
          r="28"
          fill="none"
          stroke="#fbbf24"
          strokeWidth="5"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <div className="-mt-[46px] mb-5 text-xs font-bold text-amber-100">
        {clamped}
        {unit}
      </div>
      <span className="text-[10px] font-medium tracking-[0.16em] text-amber-300/80 uppercase">
        {label}
      </span>
    </div>
  );
};

/**
 * JARVIS — Premium Golden Holographic Circular Command Interface
 * Inspired by Stark HUD: obsidian-navy starfield, golden concentric arc dials,
 * massive spinning holographic particle sphere, system bridge telemetry,
 * and dedicated gold mic/chat/voice controls.
 */
export const JarvisInterface: React.FC<SpecialistInterfaceProps> = ({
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
  const feedRef = useRef<HTMLDivElement | null>(null);
  const def = AGENT_REGISTRY.jarvis;
  const history = agentSnap.histories.jarvis ?? [];
  const status = agentSnap.statuses.jarvis;
  const isBusy = agentSnap.busyAgent === 'jarvis';
  const isSpeaking = agentSnap.speakingAgent === 'jarvis';
  const statusWord = getStatusWord(status, isSpeaking, isBusy);
  const pendingConf =
    agentSnap.pendingConfirmation?.agentId === 'jarvis'
      ? agentSnap.pendingConfirmation
      : null;

  const cpuVal = agentSnap.laptopInfo?.cpuUsagePercent ?? (laptopBridgeConnected ? 22 : 12);
  const ramVal = agentSnap.laptopInfo?.ramUsagePercent ?? (laptopBridgeConnected ? 54 : 38);
  const batVal = agentSnap.laptopInfo?.batteryPercent ?? 100;

  useEffect(() => {
    if (feedRef.current) feedRef.current.scrollTop = feedRef.current.scrollHeight;
  }, [history.length, isBusy]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const t = input.trim();
    if (!t) return;
    const intent = parseNaturalAgentIntent(t, 'jarvis');
    const isSwitch = intent.kind === 'call_agent' || intent.kind === 'return_to_myra';
    if (isBusy && !isSwitch) return;
    setInput('');
    onSendMessage(t);
  };

  return (
    <section
      aria-label="JARVIS Interface"
      className="relative flex h-full w-full flex-col overflow-hidden text-amber-50"
      style={{
        backgroundColor: '#040710',
        backgroundImage:
          'radial-gradient(circle at 50% 45%, rgba(217,119,6,0.28), rgba(10,14,26,0.96) 52%, #040710 100%)',
      }}
    >
      {/* Golden subtle perimeter crosshair frame */}
      <div className="pointer-events-none absolute inset-3 rounded-3xl border border-amber-400/12" />

      <div className="relative mx-auto flex h-full w-full max-w-7xl flex-col gap-3 px-4 pt-4 pb-4 sm:px-6 sm:pt-5 sm:pb-5">
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[276px_minmax(0,1fr)_320px]">
          {/* Left Arc Gauges & Windows Diagnostics */}
          <aside className="hidden flex-col justify-between gap-3 rounded-2xl border border-amber-400/24 bg-[#0c0a06]/80 p-4 backdrop-blur-xl lg:flex">
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-amber-400/15 pb-2.5">
                <span className="text-[11px] font-semibold tracking-[0.22em] text-amber-300 uppercase">
                  System Vitals
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-semibold uppercase ${
                    laptopBridgeConnected ? 'text-emerald-300' : 'text-amber-200/60'
                  }`}
                >
                  {laptopBridgeConnected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                  {laptopBridgeConnected ? 'Linked' : 'Standby'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <CircularDial label="CPU" value={cpuVal} />
                <CircularDial label="RAM" value={ramVal} />
              </div>

              <div className="space-y-2 rounded-xl border border-amber-400/15 bg-amber-950/12 p-3 text-xs">
                <div className="flex items-center justify-between text-amber-100/85">
                  <span className="inline-flex items-center gap-1.5">
                    <BatteryCharging className="h-3.5 w-3.5 text-amber-300" />
                    Power Cell
                  </span>
                  <span className="font-mono text-amber-300">{Math.round(batVal)}%</span>
                </div>
                <div className="flex items-center justify-between text-amber-100/85">
                  <span className="inline-flex items-center gap-1.5">
                    <Cpu className="h-3.5 w-3.5 text-amber-300" />
                    Diagnostics
                  </span>
                  <span className="font-mono text-amber-300">NOMINAL</span>
                </div>
                <div className="flex items-center justify-between text-amber-100/85">
                  <span className="inline-flex items-center gap-1.5">
                    <HardDrive className="h-3.5 w-3.5 text-amber-300" />
                    Host OS
                  </span>
                  <span className="font-mono text-amber-300">WIN-10</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-[10px] font-semibold tracking-[0.2em] text-amber-300/80 uppercase">
                  Direct Comms
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {AGENT_ORDER.filter((id) => id !== 'jarvis').map((tid) => (
                    <button
                      key={tid}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCallAgent(tid);
                      }}
                      className="flex min-h-[34px] cursor-pointer touch-manipulation select-none items-center gap-1.5 rounded-lg border border-amber-400/20 bg-amber-500/8 px-2.5 text-[11px] font-medium text-amber-100 transition hover:border-amber-300/50 hover:bg-amber-500/18"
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
              className="flex min-h-[38px] w-full cursor-pointer touch-manipulation select-none items-center justify-center gap-2 rounded-xl border border-amber-300/35 bg-amber-500/16 px-3 text-xs font-semibold text-amber-50 transition hover:bg-amber-500/28"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Return to MYRA
            </button>
          </aside>

          {/* Center Golden Holographic Sphere */}
          <div className="relative flex min-h-[260px] flex-col items-center justify-center overflow-hidden rounded-2xl border border-amber-400/18 bg-[#090805]/45 p-4 backdrop-blur-md">
            <div className="mb-1 flex items-center gap-4 text-[10px] font-semibold tracking-[0.24em] text-amber-300/75 uppercase">
              <span>Link Secure</span>
              <span>·</span>
              <span>Pwr Nominal</span>
              <span>·</span>
              <span>Sys 100%</span>
            </div>

            <div className="relative h-[265px] w-[265px] sm:h-[330px] sm:w-[330px]">
              <AgentVoiceCanvas
                variant="jarvis_gold_reactor"
                status={status}
                speaking={isSpeaking}
                listening={isLiveVoiceConnected && !isMicMuted}
                getAudioLevel={getAudioLevel}
              />
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-3xl font-bold tracking-[0.3em] text-amber-50 drop-shadow-[0_0_24px_rgba(245,158,11,0.92)] sm:text-4xl">
                  JARVIS
                </span>
                <span className="mt-1 text-[10px] font-semibold tracking-[0.3em] text-amber-300 uppercase">
                  {statusWord}
                </span>
              </div>
            </div>

            <AgentVoiceStatusBadge
              agentId="jarvis"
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
                  disabled={isBusy && parseNaturalAgentIntent(qa.prompt, 'jarvis').kind === 'none'}
                  onClick={() => onSendMessage(qa.prompt)}
                  className="min-h-[32px] rounded-full border border-amber-400/30 bg-amber-500/10 px-3.5 py-1 text-[11px] font-medium text-amber-100 transition hover:border-amber-300/60 hover:bg-amber-500/22 disabled:opacity-45"
                >
                  {qa.label}
                </button>
              ))}
            </div>
          </div>

          {/* Right Log & Command Channel */}
          <div className="flex min-h-0 flex-col rounded-2xl border border-amber-400/24 bg-[#0c0a06]/82 backdrop-blur-xl">
            <div className="flex items-center justify-between border-b border-amber-400/15 px-4 py-2.5 text-xs">
              <span className="font-semibold tracking-[0.16em] text-amber-200 uppercase">
                Command Log
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onOpenCommPanel}
                  className="rounded-md px-2 py-1 text-[11px] text-amber-300 hover:bg-amber-500/15"
                >
                  Comms
                </button>
                <button
                  type="button"
                  onClick={() => onClearHistory('jarvis')}
                  className="rounded-md p-1.5 text-amber-300/75 hover:bg-amber-500/15"
                  title="Clear JARVIS history"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {pendingConf && (
              <div className="mx-3 mt-2.5 rounded-xl border border-amber-300/60 bg-amber-500/18 p-3 text-xs">
                <p className="flex items-center gap-1.5 font-semibold text-amber-100">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Authorization required
                </p>
                <p className="mt-1 text-amber-50/90">{pendingConf.reason}</p>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => onConfirmAction(true)}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-xs font-semibold text-slate-950"
                  >
                    <Check className="h-3 w-3" /> Authorize
                  </button>
                  <button
                    type="button"
                    onClick={() => onConfirmAction(false)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/20 px-2.5 py-1 text-xs text-white"
                  >
                    <X className="h-3 w-3" /> Abort
                  </button>
                </div>
              </div>
            )}

            {agentSnap.lastError && (
              <div className="mx-3 mt-2.5 rounded-xl border border-rose-400/50 bg-rose-950/60 px-3 py-2 text-[11px] text-rose-100">
                <span className="font-semibold text-rose-300">Handover / Agent Error: </span>
                <span>{agentSnap.lastError}</span>
              </div>
            )}

            <div ref={feedRef} className="flex-1 space-y-2.5 overflow-y-auto px-3.5 py-3 text-xs">
              {history.length === 0 ? (
                <p className="py-6 text-center text-amber-200/70">
                  {def.onlineGreetingEn}
                </p>
              ) : (
                history.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-xl px-3 py-2 leading-relaxed ${
                      m.role === 'user'
                        ? 'ml-6 bg-amber-500/20 text-white'
                        : m.role === 'handoff' || m.role === 'system'
                          ? 'border border-amber-400/15 bg-amber-950/35 text-center text-[11px] text-amber-300'
                          : 'mr-4 border border-amber-400/22 bg-[#161106]/90 text-amber-50'
                    }`}
                  >
                    {m.role !== 'handoff' && m.role !== 'system' && (
                      <div className="mb-0.5 text-[10px] font-semibold tracking-wider text-amber-300 uppercase">
                        {m.role === 'user' ? 'Boss' : 'JARVIS'}
                      </div>
                    )}
                    <p className="whitespace-pre-wrap">{m.text}</p>
                    <ReplyFeedbackButtons agentId="jarvis" entry={m} />
                  </div>
                ))
              )}
              {isBusy && (
                <p className="animate-pulse px-1 text-[11px] text-amber-300">
                  JARVIS is processing diagnostics...
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Dedicated Golden Voice / Mic / Chat Console */}
        <form
          onSubmit={handleSubmit}
          className="flex flex-wrap items-center gap-2 rounded-2xl border border-amber-400/32 bg-[#0c0a06]/92 p-2 backdrop-blur-xl sm:flex-nowrap"
        >
          <button
            type="button"
            onClick={onToggleLiveVoice}
            className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition ${
              isLiveVoiceConnected
                ? 'bg-amber-400 text-slate-950 shadow-[0_0_20px_rgba(245,158,11,0.55)]'
                : 'border border-amber-400/35 bg-amber-500/16 text-amber-100 hover:bg-amber-500/28'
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
                : 'border-amber-400/25 bg-amber-500/10 text-amber-100 hover:bg-amber-500/22'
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
                : 'border-amber-400/25 bg-amber-500/10 text-amber-100 hover:bg-amber-500/22'
            }`}
            aria-label={isSpeakerMuted ? 'Unmute speaker' : 'Mute speaker'}
          >
            {isSpeakerMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Issue laptop or system command to JARVIS..."
            className="h-10 min-w-[160px] flex-1 rounded-xl border border-amber-400/22 bg-black/40 px-3.5 text-sm text-white placeholder-amber-200/45 focus:border-amber-300/65 focus:outline-none"
          />
          <button
            type="button"
            onClick={onOpenVoiceSettings}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/25 bg-amber-500/10 text-amber-100 hover:bg-amber-500/22"
            title="Voice settings"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onOpenCommPanel}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/25 bg-amber-500/10 text-amber-100 hover:bg-amber-500/22 lg:hidden"
            title="Agent Communications"
          >
            <Radio className="h-4 w-4" />
          </button>
          <button
            type="submit"
            disabled={
              !input.trim() ||
              (isBusy &&
                parseNaturalAgentIntent(input, 'jarvis').kind !== 'call_agent' &&
                parseNaturalAgentIntent(input, 'jarvis').kind !== 'return_to_myra')
            }
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-300 to-yellow-500 text-slate-950 transition hover:brightness-110 disabled:opacity-40"
            aria-label="Send message to JARVIS"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        </form>
      </div>
    </section>
  );
};
