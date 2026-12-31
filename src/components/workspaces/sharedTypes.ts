import type { AgentId, MultiAgentSnapshot } from '../../types/agents';

export interface SpecialistInterfaceProps {
  agentSnap: MultiAgentSnapshot;
  laptopBridgeConnected: boolean;
  isLiveVoiceConnected: boolean;
  isMicMuted: boolean;
  isSpeakerMuted: boolean;
  getAudioLevel: () => number;
  onSendMessage: (text: string) => void;
  onCallAgent: (targetId: AgentId) => void;
  onReturnToMyra: () => void;
  onOpenCommPanel: () => void;
  onClearHistory: (agentId: AgentId) => void;
  onConfirmAction: (approved: boolean) => void;
  onToggleLiveVoice: () => void;
  onToggleMic: () => void;
  onToggleSpeaker: () => void;
  onOpenVoiceSettings: () => void;
  onTestAgentVoice?: (agentId: AgentId) => void;
  onStopSpeech?: () => void;
  onClearVoiceError?: (agentId: AgentId) => void;
}

export function getStatusWord(
  status: MultiAgentSnapshot['statuses'][AgentId],
  speaking: boolean,
  busy: boolean
): string {
  if (speaking || status === 'speaking') return 'SPEAKING';
  if (busy || status === 'thinking') return 'THINKING';
  if (status === 'executing') return 'EXECUTING';
  if (status === 'calling') return 'CONNECTING';
  if (status === 'active') return 'ONLINE';
  return 'READY';
}
