import React from 'react';
import { AGENT_REGISTRY, type AgentConnectionState, type AgentId } from '../types/agents';

interface AgentAvatarCrestProps {
  agentId: AgentId;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  status?: AgentConnectionState;
  speaking?: boolean;
  className?: string;
}

const SIZE_MAP: Record<NonNullable<AgentAvatarCrestProps['size']>, string> = {
  xs: 'h-7 w-7',
  sm: 'h-10 w-10',
  md: 'h-14 w-14',
  lg: 'h-24 w-24',
  xl: 'h-36 w-36',
};

export const AgentAvatarCrest: React.FC<AgentAvatarCrestProps> = ({
  agentId,
  size = 'md',
  status = 'online',
  speaking = false,
  className = '',
}) => {
  const def = AGENT_REGISTRY[agentId];
  const isCalling = status === 'calling';
  const isThinking = status === 'thinking' || status === 'executing';
  const isActivePulse = speaking || isCalling || status === 'speaking';
  const accent = def.theme.accentHex;
  const secondary = def.theme.secondaryHex;

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full select-none ${SIZE_MAP[size]} ${className}`}
      style={{
        boxShadow: isActivePulse
          ? `0 0 28px ${def.theme.glowRgba}, inset 0 0 18px ${def.theme.glowRgba}`
          : status === 'active'
            ? `0 0 16px ${def.theme.glowRgba}`
            : undefined,
      }}
      aria-label={`${def.name} avatar`}
    >
      {/* Animated pulse halo */}
      {(isActivePulse || isThinking) && (
        <span
          className={`pointer-events-none absolute -inset-1 rounded-full border opacity-75 ${
            isActivePulse ? 'animate-ping' : 'animate-pulse'
          }`}
          style={{ borderColor: accent }}
        />
      )}

      {/* Dark metallic core */}
      <svg
        viewBox="0 0 100 100"
        className="h-full w-full overflow-visible"
        role="img"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id={`crest-bg-${agentId}`} cx="50%" cy="38%" r="65%">
            <stop offset="0%" stopColor={accent} stopOpacity="0.34" />
            <stop offset="65%" stopColor="#090e1d" stopOpacity="0.96" />
            <stop offset="100%" stopColor="#050814" stopOpacity="1" />
          </radialGradient>
          <linearGradient id={`crest-stroke-${agentId}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={accent} />
            <stop offset="100%" stopColor={secondary} />
          </linearGradient>
        </defs>

        <circle
          cx="50"
          cy="50"
          r="46"
          fill={`url(#crest-bg-${agentId})`}
          stroke={`url(#crest-stroke-${agentId})`}
          strokeWidth="2.5"
        />
        <circle
          cx="50"
          cy="50"
          r="39"
          fill="none"
          stroke={accent}
          strokeOpacity="0.35"
          strokeWidth="1"
          strokeDasharray={isThinking ? '8 5' : '3 4'}
          className={isThinking ? 'origin-center animate-spin' : ''}
          style={isThinking ? { animationDuration: '6s' } : undefined}
        />

        {/* Agent-specific geometric signature */}
        {agentId === 'myra' && (
          <g fill="none" stroke={`url(#crest-stroke-${agentId})`} strokeLinecap="round">
            <path d="M50 24 C63 32 69 44 69 55 C69 66 60 75 50 75 C40 75 31 66 31 55 C31 44 37 32 50 24 Z" strokeWidth="2.5" />
            <circle cx="50" cy="52" r={isActivePulse ? 10 : 8} fill={accent} fillOpacity="0.45" strokeWidth="2" />
            <circle cx="50" cy="52" r="3.5" fill="#ffffff" />
          </g>
        )}

        {agentId === 'friday' && (
          <g fill="none" stroke={`url(#crest-stroke-${agentId})`} strokeLinecap="round" strokeLinejoin="round">
            <polygon points="50,20 76,35 76,65 50,80 24,65 24,35" strokeWidth="2.2" />
            <polygon points="50,31 66,40 66,60 50,69 34,60 34,40" strokeWidth="1.6" strokeOpacity="0.7" />
            <circle cx="50" cy="50" r={isActivePulse ? 9.5 : 7} fill={accent} fillOpacity="0.55" />
            <line x1="24" y1="50" x2="38" y2="50" strokeWidth="1.8" />
            <line x1="62" y1="50" x2="76" y2="50" strokeWidth="1.8" />
          </g>
        )}

        {agentId === 'jarvis' && (
          <g fill="none" stroke={`url(#crest-stroke-${agentId})`}>
            <circle cx="50" cy="50" r="26" strokeWidth="2.2" strokeDasharray="12 4" />
            <polygon points="50,28 69,62 31,62" strokeWidth="2.4" strokeLinejoin="round" />
            <polygon points="50,72 64,45 36,45" strokeWidth="1.4" strokeOpacity="0.55" strokeLinejoin="round" />
            <circle cx="50" cy="52" r={isActivePulse ? 7.5 : 5.5} fill={accent} stroke="#fef3c7" strokeWidth="1.4" />
          </g>
        )}

        {agentId === 'ultron' && (
          <g fill="none" stroke={`url(#crest-stroke-${agentId})`} strokeLinecap="round" strokeLinejoin="round">
            <path d="M27 40 L50 22 L73 40 L67 70 L50 78 L33 70 Z" strokeWidth="2.4" />
            <path d="M35 46 L46 50 L37 54" strokeWidth="2.5" stroke={accent} />
            <path d="M65 46 L54 50 L63 54" strokeWidth="2.5" stroke={accent} />
            <rect
              x="40"
              y="62"
              width="20"
              height={isActivePulse ? 6 : 3}
              rx="1.5"
              fill={accent}
              fillOpacity={isActivePulse ? 0.95 : 0.65}
            />
          </g>
        )}

        {agentId === 'venom' && (
          <g fill="none" stroke={`url(#crest-stroke-${agentId})`} strokeLinecap="round" strokeLinejoin="round">
            <path d="M26 52 Q36 22 50 24 Q64 22 74 52 Q64 78 50 76 Q36 78 26 52 Z" strokeWidth="2.3" />
            <path
              d="M34 45 Q44 37 47 50 Q39 54 34 45 Z"
              fill="#ecfdf5"
              stroke={accent}
              strokeWidth="1.2"
            />
            <path
              d="M66 45 Q56 37 53 50 Q61 54 66 45 Z"
              fill="#ecfdf5"
              stroke={accent}
              strokeWidth="1.2"
            />
            <path
              d={isActivePulse ? 'M37 64 Q50 71 63 64' : 'M39 63 Q50 67 61 63'}
              stroke={accent}
              strokeWidth="2.2"
            />
          </g>
        )}
      </svg>
    </div>
  );
};
