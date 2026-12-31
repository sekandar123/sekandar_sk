import React, { useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { FridayInterface } from './workspaces/FridayInterface';
import { JarvisInterface } from './workspaces/JarvisInterface';
import { UltronInterface } from './workspaces/UltronInterface';
import { VenomInterface } from './workspaces/VenomInterface';
import { AgentPersonalWorkspaceShell } from './workspace-modules/AgentPersonalWorkspaceShell';
import type { SpecialistInterfaceProps } from './workspaces/sharedTypes';

/**
 * Dispatcher that renders each specialist AI agent's signature dashboard
 * inside its own isolated Personal Workspace Shell (Browser, 3D Studio,
 * Coding Studio, Camera/Screen Tools, Brain, Files, and Settings).
 * MYRA retains her original photorealistic Avatar1DStage untouched.
 */
export const AgentWorkspaceView: React.FC<SpecialistInterfaceProps> = (props) => {
  const [dismissedError, setDismissedError] = useState<string | null>(null);
  const activeId = props.agentSnap.activeAgent;
  let dashboardContent: React.ReactNode = null;

  switch (activeId) {
    case 'friday':
      dashboardContent = <FridayInterface {...props} />;
      break;
    case 'jarvis':
      dashboardContent = <JarvisInterface {...props} />;
      break;
    case 'ultron':
      dashboardContent = <UltronInterface {...props} />;
      break;
    case 'venom':
      dashboardContent = <VenomInterface {...props} />;
      break;
    default:
      return null;
  }

  const visibleError =
    props.agentSnap.lastError && props.agentSnap.lastError !== dismissedError
      ? props.agentSnap.lastError
      : null;

  return (
    <>
      <AgentPersonalWorkspaceShell
        agentId={activeId}
        dashboardContent={dashboardContent}
        laptopBridgeConnected={props.laptopBridgeConnected}
        onSendMessage={props.onSendMessage}
        onOpenCommPanel={props.onOpenCommPanel}
        onReturnToPrimary={props.onReturnToMyra}
        primaryButtonLabel="Return to MYRA"
        onTestAgentVoice={props.onTestAgentVoice}
      />
      {visibleError && (
        <div
          role="alert"
          className="fixed bottom-4 left-1/2 z-[60] flex max-w-lg -translate-x-1/2 items-center gap-2.5 rounded-xl border border-rose-500/40 bg-[#1a0b12] px-4 py-2.5 text-xs text-rose-100 shadow-2xl"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
          <span className="flex-1">{visibleError}</span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setDismissedError(props.agentSnap.lastError)}
            className="rounded p-0.5 text-rose-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </>
  );
};
