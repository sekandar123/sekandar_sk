import React from 'react';
import {
  AlertTriangle,
  Mic,
  MicOff,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import {
  AGENT_REGISTRY,
  type AgentId,
  type MultiAgentSnapshot,
} from '../types/agents';

interface AgentVoiceStatusBadgeProps {
  agentId: AgentId;
  agentSnap: MultiAgentSnapshot;
  isLiveVoiceConnected: boolean;
  isMicMuted: boolean;
  isSpeakerMuted: boolean;
  onTestVoice?: (agentId: AgentId) => void;
  onStopSpeech?: () => void;
  onDismissError?: (agentId: AgentId) => void;
}

/**
 * Compact theme-aware live voice status & mic badge shown inside each
 * agent's independent interface. Displays the exact voice identity,
 * speaking/synthesizing state, microphone status, a one-tap Voice Test
 * button, and a clear error banner whenever the agent's voice service is
 * unavailable (instead of silently using another agent's voice).
 */
export const AgentVoiceStatusBadge: React.FC<AgentVoiceStatusBadgeProps> = ({
  agentId,
  agentSnap,
  isLiveVoiceConnected,
  isMicMuted,
  isSpeakerMuted,
  onTestVoice,
  onStopSpeech,
  onDismissError,
}) => {
  const def = AGENT_REGISTRY[agentId];
  const voiceState = agentSnap.voiceState;
  const vStatus = voiceState?.voiceStatusByAgent?.[agentId] ?? 'ready';
  const vError = voiceState?.voiceErrorByAgent?.[agentId] ?? null;
  const vLabel =
    voiceState?.voiceLabelByAgent?.[agentId] ?? def.voice.voiceDisplayLabel;
  const isSpeaking =
    agentSnap.speakingAgent === agentId || vStatus === 'speaking';
  const isSynthesizing = vStatus === 'synthesizing';
  const hasError = vStatus === 'error' || vStatus === 'unavailable' || Boolean(vError);

  const micLabel = !isLiveVoiceConnected
    ? 'Mic Standby'
    : isMicMuted
      ? 'Mic Muted'
      : 'Mic Live';

  const voiceStatusText = isSpeaking
    ? 'SPEAKING'
    : isSynthesizing
      ? 'SYNTHESIZING'
      : isSpeakerMuted
        ? 'MUTED'
        : hasError
          ? 'UNAVAILABLE'
          : 'READY';

  return (
    <div className="mt-2.5 flex w-full max-w-md flex-col items-center gap-2">
      <div
        className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 rounded-full border bg-black/45 px-3.5 py-1.5 text-[11px] backdrop-blur-md"
        style={{ borderColor: `${def.theme.accentHex}45` }}
      >
        <span className="inline-flex items-center gap-1.5 font-medium text-white">
          <span
            className={`h-2 w-2 rounded-full ${
              isSpeaking
                ? 'animate-ping'
                : hasError
                  ? 'bg-rose-400'
                  : 'opacity-85'
            }`}
            style={
              hasError ? undefined : { backgroundColor: def.theme.accentHex }
            }
          />
          <span className="uppercase tracking-wider">{def.voice.gender}</span>
          <span aria-hidden="true" className="text-white/30">
            ·
          </span>
          <span className="text-white/90">{vLabel}</span>
        </span>

        <span aria-hidden="true" className="text-white/25">
          |
        </span>

        <span
          className={`font-mono text-[10px] font-semibold tracking-wider uppercase ${
            hasError
              ? 'text-rose-300'
              : isSpeaking || isSynthesizing
                ? 'text-white'
                : 'text-white/65'
          }`}
        >
          {voiceStatusText}
        </span>

        <span aria-hidden="true" className="text-white/25">
          |
        </span>

        <span
          className={`inline-flex items-center gap-1 text-[10px] font-medium ${
            !isLiveVoiceConnected
              ? 'text-white/55'
              : isMicMuted
                ? 'text-rose-300'
                : 'text-emerald-300'
          }`}
        >
          {isMicMuted || !isLiveVoiceConnected ? (
            <MicOff className="h-3 w-3" />
          ) : (
            <Mic className="h-3 w-3" />
          )}
          {micLabel}
        </span>

        {isSpeaking || isSynthesizing ? (
          onStopSpeech && (
            <button
              type="button"
              onClick={onStopSpeech}
              className="ml-0.5 inline-flex items-center gap-1 rounded-full border border-rose-400/45 bg-rose-500/20 px-2 py-0.5 text-[10px] font-semibold text-rose-100 transition hover:bg-rose-500/35"
              title="Stop speaking"
            >
              <Square className="h-2.5 w-2.5 fill-current" />
              Stop
            </button>
          )
        ) : (
          onTestVoice && (
            <button
              type="button"
              onClick={() => onTestVoice(agentId)}
              disabled={isSpeakerMuted}
              className="ml-0.5 inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-white transition hover:bg-white/20 disabled:opacity-40"
              title={`Test ${def.name}'s independent voice`}
            >
              <Volume2 className="h-2.5 w-2.5" />
              Test
            </button>
          )
        )}
      </div>

      {vError && (
        <div
          role="alert"
          className="flex w-full items-start gap-2 rounded-xl border border-rose-400/45 bg-rose-950/75 px-3 py-2 text-left text-[11px] leading-snug text-rose-100 backdrop-blur-md"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-300" />
          <div className="min-w-0 flex-1">
            <span className="font-semibold text-rose-200">
              {def.name} voice unavailable:{' '}
            </span>
            <span>{vError}</span>
          </div>
          {onDismissError && (
            <button
              type="button"
              onClick={() => onDismissError(agentId)}
              className="shrink-0 rounded p-0.5 text-rose-200/75 hover:bg-rose-500/20 hover:text-white"
              aria-label="Dismiss voice error"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
