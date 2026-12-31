import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Box,
  Brain,
  Camera,
  Code2,
  FolderOpen,
  Globe,
  LayoutDashboard,
  Menu,
  Radio,
  Settings,
  Volume2,
  X,
} from 'lucide-react';
import { AGENT_REGISTRY, type AgentId } from '../../types/agents';
import { agentWorkspaceStore } from '../../services/AgentWorkspaceStore';
import type {
  AgentWorkspaceSnapshot,
  WorkspaceSectionId,
} from '../../types/agentWorkspace';
import { AgentPersonalBrowser } from './AgentPersonalBrowser';
import { AgentThreeDStudio } from './AgentThreeDStudio';
import { AgentCodingStudio } from './AgentCodingStudio';
import { AgentCameraScreenTools } from './AgentCameraScreenTools';
import { AgentBrainDashboard } from '../brain/AgentBrainDashboard';
import { AgentPersonalFiles } from './AgentPersonalFiles';
import { AgentPersonalSettings } from './AgentPersonalSettings';

interface AgentPersonalWorkspaceShellProps {
  agentId: AgentId;
  dashboardContent?: React.ReactNode;
  laptopBridgeConnected: boolean;
  onSendMessage: (text: string) => void;
  onOpenCommPanel: () => void;
  onReturnToPrimary: () => void;
  primaryButtonLabel?: string;
  onTestAgentVoice?: (agentId: AgentId) => void;
  /** Optional externally requested section override */
  initialSection?: WorkspaceSectionId;
}

const NAV_ITEMS: Array<{ id: WorkspaceSectionId; label: string; icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'browser', label: 'Browser', icon: Globe },
  { id: 'studio3d', label: '3D Studio', icon: Box },
  { id: 'coding', label: 'Coding', icon: Code2 },
  { id: 'camera', label: 'Camera', icon: Camera },
  { id: 'memory', label: 'Brain', icon: Brain },
  { id: 'files', label: 'Files', icon: FolderOpen },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const AgentPersonalWorkspaceShell: React.FC<AgentPersonalWorkspaceShellProps> = ({
  agentId,
  dashboardContent,
  laptopBridgeConnected,
  onSendMessage,
  onOpenCommPanel,
  onReturnToPrimary,
  primaryButtonLabel,
  onTestAgentVoice,
  initialSection,
}) => {
  const agent = AGENT_REGISTRY[agentId];
  const [snap, setSnap] = useState<AgentWorkspaceSnapshot>(() =>
    agentWorkspaceStore.loadSnapshot(agentId)
  );
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Reload isolated workspace state cleanly whenever agentId changes
  useEffect(() => {
    const loaded = agentWorkspaceStore.loadSnapshot(agentId);
    if (initialSection) {
      loaded.activeSection = initialSection;
      agentWorkspaceStore.setSection(agentId, initialSection);
    }
    setSnap(loaded);
    setMobileNavOpen(false);
  }, [agentId, initialSection]);

  const accent = snap.settings.appearance.accentHex || agent.theme.accentHex;
  const activeSection = snap.activeSection;

  const setSection = (section: WorkspaceSectionId) => {
    agentWorkspaceStore.setSection(agentId, section);
    setSnap((prev) => ({ ...prev, activeSection: section }));
    setMobileNavOpen(false);
  };

  const updateBrowser = (browser: AgentWorkspaceSnapshot['browser']) => {
    agentWorkspaceStore.saveBrowser(agentId, browser);
    setSnap((prev) => ({ ...prev, browser }));
  };

  const update3D = (studio3d: AgentWorkspaceSnapshot['studio3d']) => {
    agentWorkspaceStore.save3DStudio(agentId, studio3d);
    setSnap((prev) => ({ ...prev, studio3d }));
  };

  const updateCoding = (coding: AgentWorkspaceSnapshot['coding']) => {
    agentWorkspaceStore.saveCoding(agentId, coding);
    setSnap((prev) => ({ ...prev, coding }));
  };

  const updateCamera = (camera: AgentWorkspaceSnapshot['camera']) => {
    agentWorkspaceStore.saveCamera(agentId, camera);
    setSnap((prev) => ({ ...prev, camera }));
  };

  const updateMemories = (memories: AgentWorkspaceSnapshot['memories']) => {
    agentWorkspaceStore.saveMemories(agentId, memories);
    setSnap((prev) => ({ ...prev, memories }));
  };

  const updateFiles = (files: AgentWorkspaceSnapshot['files']) => {
    agentWorkspaceStore.saveFiles(agentId, files);
    setSnap((prev) => ({ ...prev, files }));
  };

  const updateSettings = (settings: AgentWorkspaceSnapshot['settings']) => {
    agentWorkspaceStore.saveSettings(agentId, settings);
    setSnap((prev) => ({ ...prev, settings }));
  };

  const handleResetWorkspace = () => {
    const fresh = agentWorkspaceStore.resetAgentWorkspace(agentId);
    setSnap(fresh);
  };

  const handleAskAgent = (prompt: string) => {
    onSendMessage(prompt);
    if (dashboardContent) {
      setSection('dashboard');
    } else {
      onReturnToPrimary();
    }
  };

  const renderMyraDefaultDashboard = () => (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-[#080c16] p-5 text-slate-100">
      <div className="mx-auto w-full max-w-5xl space-y-5">
        <div
          className="rounded-2xl border border-white/10 p-6"
          style={{ background: `linear-gradient(135deg, ${accent}22, #0c1220 65%)` }}
        >
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: accent }}>
            {agent.name} · {agent.role}
          </p>
          <h2 className="mt-1.5 text-2xl font-bold text-white">{agent.name} Personal Workspace</h2>
          <p className="mt-2 max-w-2xl text-sm text-slate-300">
            Your private command suite for browsing, 3D modeling, coding, camera/screen checks, memory, and files — fully isolated from specialist agents while your original avatar stage stays untouched.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            { id: 'browser' as const, title: 'Personal Browser', desc: `${snap.browser.tabs.length} tabs · ${snap.browser.bookmarks.length} bookmarks`, icon: Globe },
            { id: 'studio3d' as const, title: '3D Studio', desc: `${snap.studio3d.projects.length} saved 3D scene${snap.studio3d.projects.length === 1 ? '' : 's'}`, icon: Box },
            { id: 'coding' as const, title: 'Coding Studio', desc: `${snap.coding.files.length} project files · live preview`, icon: Code2 },
            { id: 'camera' as const, title: 'Camera & Screen', desc: `${snap.camera.captures.length} saved captures`, icon: Camera },
            { id: 'memory' as const, title: 'Personal Memory', desc: `${snap.memories.length} isolated memory entries`, icon: Brain },
            { id: 'files' as const, title: 'File Manager', desc: `${snap.files.files.length} files across ${snap.files.folders.length} folders`, icon: FolderOpen },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => setSection(card.id)}
                className="flex flex-col items-start rounded-xl border border-white/10 bg-[#0d1322] p-4 text-left transition hover:border-white/25 hover:bg-white/[0.06]"
              >
                <div
                  className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10"
                  style={{ backgroundColor: `${accent}1e`, color: accent }}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-semibold text-white">{card.title}</h3>
                <p className="mt-1 text-xs text-slate-400">{card.desc}</p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  const railContent = (
    <div className="flex h-full flex-col bg-[#0a0f1c]">
      {/* Agent crest */}
      <div className="border-b border-white/10 px-3 py-3">
        <div className="flex items-center gap-2.5">
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 text-xs font-bold text-white"
            style={{ backgroundColor: `${accent}33`, borderColor: `${accent}77` }}
          >
            {agent.name.slice(0, 1)}
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-bold tracking-wide text-white">{agent.name}</p>
            <p className="truncate text-[10px] text-slate-400">{agent.role}</p>
          </div>
        </div>
      </div>

      {/* Section nav */}
      <nav className="flex-1 overflow-y-auto p-2 space-y-1" aria-label={`${agent.name} workspace navigation`}>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              data-workspace-tab={item.id}
              className={`flex w-full touch-manipulation select-none items-center gap-2.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition ${
                active
                  ? 'border-white/20 bg-white/12 text-white'
                  : 'border-transparent text-slate-400 hover:bg-white/[0.06] hover:text-slate-100'
              }`}
              style={active ? { borderLeftColor: accent, borderLeftWidth: '3px' } : undefined}
            >
              <Icon className="h-4 w-4 shrink-0" style={active ? { color: accent } : undefined} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Bottom utilities */}
      <div className="space-y-1.5 border-t border-white/10 p-2">
        {onTestAgentVoice && (
          <button
            type="button"
            onClick={() => onTestAgentVoice(agentId)}
            className="flex w-full items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <Volume2 className="h-3.5 w-3.5" style={{ color: accent }} />
            <span>Test Voice</span>
          </button>
        )}
        <button
          type="button"
          onClick={onOpenCommPanel}
          className="flex w-full items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-white/10 hover:text-white"
        >
          <Radio className="h-3.5 w-3.5 text-cyan-300" />
          <span>Team Comm</span>
        </button>
        <button
          type="button"
          onClick={onReturnToPrimary}
          className="flex w-full items-center gap-2 rounded-lg border border-white/15 bg-white/[0.08] px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-white/14"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{primaryButtonLabel || (agentId === 'myra' ? 'Back to Stage' : 'Return to MYRA')}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-[18] flex bg-[#060912] pt-16 sm:pt-[70px] text-slate-100"
      data-agent-workspace={agentId}
      data-active-section={activeSection}
    >
      {/* Desktop persistent left rail */}
      <aside className="hidden w-48 shrink-0 border-r border-white/10 md:block">
        {railContent}
      </aside>

      {/* Mobile drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-[30] flex bg-black/70 pt-16 sm:pt-[70px] md:hidden">
          <div className="relative h-full w-60 border-r border-white/10">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="absolute top-3 right-2 rounded-md p-1 text-slate-300 hover:bg-white/10"
              aria-label="Close workspace navigation"
            >
              <X className="h-4 w-4" />
            </button>
            {railContent}
          </div>
          <div className="flex-1" onClick={() => setMobileNavOpen(false)} />
        </div>
      )}

      {/* Main section viewport */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile workspace header */}
        <div className="flex items-center justify-between border-b border-white/10 bg-[#0b101d] px-3 py-2 md:hidden">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1 text-xs text-white"
          >
            <Menu className="h-4 w-4" />
            <span>{agent.name}</span>
          </button>
          <span className="text-[11px] font-medium uppercase tracking-wider" style={{ color: accent }}>
            {NAV_ITEMS.find((n) => n.id === activeSection)?.label || 'Workspace'}
          </span>
          <button
            type="button"
            onClick={onReturnToPrimary}
            className="text-xs text-slate-300 hover:text-white"
          >
            {agentId === 'myra' ? 'Stage' : 'MYRA'}
          </button>
        </div>

        {/* Section body */}
        <div className="relative min-h-0 flex-1 overflow-hidden">
          {activeSection === 'dashboard' && (
            dashboardContent ? (
              <div className="h-full w-full overflow-hidden">
                {dashboardContent}
              </div>
            ) : (
              renderMyraDefaultDashboard()
            )
          )}
          {activeSection === 'browser' && (
            <AgentPersonalBrowser
              agentId={agentId}
              browser={snap.browser}
              settings={snap.settings}
              laptopBridgeConnected={laptopBridgeConnected}
              onChangeBrowser={updateBrowser}
              onChangeSettings={updateSettings}
            />
          )}
          {activeSection === 'studio3d' && (
            <AgentThreeDStudio
              agentId={agentId}
              studio={snap.studio3d}
              onChangeStudio={update3D}
            />
          )}
          {activeSection === 'coding' && (
            <AgentCodingStudio
              agentId={agentId}
              coding={snap.coding}
              onChangeCoding={updateCoding}
              onAskAgentDebug={handleAskAgent}
            />
          )}
          {activeSection === 'camera' && (
            <AgentCameraScreenTools
              agentId={agentId}
              camera={snap.camera}
              settings={snap.settings}
              onChangeCamera={updateCamera}
              onChangeSettings={updateSettings}
              onAskAgentAnalyze={handleAskAgent}
            />
          )}
          {activeSection === 'memory' && (
            <AgentBrainDashboard
              initialAgentId={agentId}
              allowBrainSwitch={true}
            />
          )}
          {activeSection === 'files' && (
            <AgentPersonalFiles
              agentId={agentId}
              files={snap.files}
              studio={snap.studio3d}
              coding={snap.coding}
              onChangeFiles={updateFiles}
              onOpenSection={(sec) => setSection(sec)}
            />
          )}
          {activeSection === 'settings' && (
            <AgentPersonalSettings
              agentId={agentId}
              settings={snap.settings}
              speechHistory={snap.speechHistory}
              onChangeSettings={updateSettings}
              onResetWorkspace={handleResetWorkspace}
              onTestAgentVoice={onTestAgentVoice}
            />
          )}
        </div>
      </div>
    </div>
  );
};
