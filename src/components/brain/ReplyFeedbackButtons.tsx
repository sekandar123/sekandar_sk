import React, { useState } from 'react';
import { ThumbsUp, AlertCircle, Check } from 'lucide-react';
import type { AgentChatEntry, AgentId } from '../../types/agents';
import { brainClient } from '../../services/BrainClientService';

interface ReplyFeedbackButtonsProps {
  agentId: AgentId;
  entry: AgentChatEntry;
}

/**
 * Quiet owner feedback trigger on agent replies.
 * Queues a pending learning proposal in THAT agent's isolated Learning Queue —
 * never modifies long-term memory until explicitly approved by the owner.
 */
export const ReplyFeedbackButtons: React.FC<ReplyFeedbackButtonsProps> = ({ agentId, entry }) => {
  const [status, setStatus] = useState<'idle' | 'positive' | 'correction' | 'err'>('idle');

  if (entry.role !== 'agent') return null;

  const submit = async (kind: 'positive' | 'correction') => {
    const title =
      kind === 'positive'
        ? `Helpful reply: ${entry.text.slice(0, 48)}`
        : `Needs correction: ${entry.text.slice(0, 48)}`;
    const lesson =
      kind === 'positive'
        ? `Owner marked this reply helpful: "${entry.text.slice(0, 320)}"`
        : `Owner flagged this reply as needing correction: "${entry.text.slice(0, 320)}"`;
    try {
      await brainClient.proposeLearningCandidate(agentId, {
        title,
        lesson,
        memoryType: kind === 'positive' ? 'preference' : 'important_chat',
        category: kind === 'positive' ? 'feedback' : 'correction',
        tags: [kind === 'positive' ? 'helpful' : 'correction'],
        language: entry.language === 'Bengali' || entry.language === 'Hindi' ? entry.language : 'English',
        sourceKind: kind === 'positive' ? 'feedback_positive' : 'feedback_correction',
        sourceNote: 'Queued from chat reply feedback',
        confidenceNote: 'Awaiting owner approval in Learning Queue',
      });
      setStatus(kind);
    } catch {
      setStatus('err');
    }
  };

  if (status === 'positive' || status === 'correction') {
    return (
      <span className="mt-1 inline-flex items-center gap-1 text-[10px] text-emerald-300/80">
        <Check className="h-3 w-3" />
        <span>Queued in Learning Queue</span>
      </span>
    );
  }

  return (
    <div className="mt-1 flex items-center gap-2 text-[10px] text-slate-500">
      <button
        type="button"
        onClick={() => void submit('positive')}
        className="inline-flex items-center gap-1 hover:text-emerald-300 transition"
        title="Queue as helpful lesson for review"
      >
        <ThumbsUp className="h-3 w-3" />
        <span>Helpful</span>
      </button>
      <button
        type="button"
        onClick={() => void submit('correction')}
        className="inline-flex items-center gap-1 hover:text-amber-300 transition"
        title="Flag as needing correction in Learning Queue"
      >
        <AlertCircle className="h-3 w-3" />
        <span>Needs correction</span>
      </button>
      {status === 'err' && <span className="text-rose-300">Could not queue</span>}
    </div>
  );
};
