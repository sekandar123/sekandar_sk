import React from 'react';
import { ArrowRight } from 'lucide-react';
import { AGENT_REGISTRY, type AgentSwitchState } from '../types/agents';
import { AgentAvatarCrest } from './AgentAvatarCrest';

interface AgentSwitchOverlayProps {
  switchState: AgentSwitchState | null;
}

export const AgentSwitchOverlay: React.FC<AgentSwitchOverlayProps> = ({
  switchState,
}) => {
  if (!switchState || !switchState.active) return null;

  const fromDef = AGENT_REGISTRY[switchState.from];
  const toDef = AGENT_REGISTRY[switchState.to];

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center bg-[#040712]/72 backdrop-blur-md transition-opacity duration-300"
      role="status"
      aria-live="polite"
    >
      <div
        className="flex flex-col items-center gap-4 rounded-3xl border border-white/15 bg-[#080d1c]/90 px-8 py-7 text-center shadow-2xl"
        style={{
          boxShadow: `0 0 60px ${toDef.theme.glowRgba}`,
        }}
      >
        <div className="flex items-center gap-5">
          <AgentAvatarCrest agentId={switchState.from} size="md" status="calling" />
          <div className="flex flex-col items-center gap-1">
            <ArrowRight
              className="h-6 w-6 animate-pulse"
              style={{ color: toDef.theme.accentHex }}
            />
            <span className="text-[10px] font-medium tracking-widest text-slate-400">
              HANDOFF
            </span>
          </div>
          <AgentAvatarCrest
            agentId={switchState.to}
            size="md"
            status="speaking"
            speaking
          />
        </div>
        <div>
          <p className="text-sm font-semibold tracking-wide text-white">
            {fromDef.name}{' '}
            <span className="mx-1 text-slate-500">→</span>{' '}
            <span style={{ color: toDef.theme.accentHex }}>{toDef.name}</span>
          </p>
          <p className="mt-1 text-xs text-slate-300">{switchState.message}</p>
        </div>
      </div>
    </div>
  );
};
