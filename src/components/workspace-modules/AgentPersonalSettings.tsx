import React, { useEffect, useState } from 'react';
import { authorizedFetch as fetch } from '../../services/DeviceAuthService';
import { safeParseJsonBody } from '../../utils/safeFetchJson';
import {
  CheckCircle2,
  Palette,
  RefreshCw,
  RotateCcw,
  Server,
  Shield,
  Volume2,
} from 'lucide-react';
import { AGENT_REGISTRY, type AgentId } from '../../types/agents';
import type {
  AgentPersonalSettings as AgentPersonalSettingsData,
  AgentSpeechHistoryEntry,
  StudioLightingPreset,
  WorkspaceSectionId,
} from '../../types/agentWorkspace';

interface AgentPersonalSettingsProps {
  agentId: AgentId;
  settings: AgentPersonalSettingsData;
  speechHistory: AgentSpeechHistoryEntry[];
  onChangeSettings: (next: AgentPersonalSettingsData) => void;
  onResetWorkspace: () => void;
  onTestAgentVoice?: (agentId: AgentId) => void;
}

interface IntegrationStatus {
  healthy: boolean;
  serverStatus: string;
  voiceProviderLabel: string;
  voiceConfigured: boolean;
}

export const AgentPersonalSettings: React.FC<AgentPersonalSettingsProps> = ({
  agentId,
  settings,
  speechHistory,
  onChangeSettings,
  onResetWorkspace,
  onTestAgentVoice,
}) => {
  const agent = AGENT_REGISTRY[agentId];
  const accent = settings.appearance.accentHex || agent.theme.accentHex;
  const [status, setStatus] = useState<IntegrationStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);

  const loadStatus = async () => {
    setLoadingStatus(true);
    try {
      const [hResp, vResp] = await Promise.all([
        fetch('/api/health').catch(() => null),
        fetch('/api/voices/agents/status').catch(() => null),
      ]);
      const health =
        hResp && hResp.ok ? await safeParseJsonBody<{ status?: string }>(hResp) : null;
      const voices =
        vResp && vResp.ok
          ? await safeParseJsonBody<{
              agents?: Record<string, { voiceId?: string; configured?: boolean; label?: string }>;
            }>(vResp)
          : null;
      const agentVoiceInfo = voices?.agents?.[agentId];
      setStatus({
        healthy: Boolean(hResp?.ok),
        serverStatus: health?.status || (hResp?.ok ? 'online' : 'unreachable'),
        voiceProviderLabel: agentVoiceInfo?.label || agent.voice.voiceDisplayLabel,
        voiceConfigured: Boolean(agentVoiceInfo?.configured || agent.voice.elevenLabsVoiceId),
      });
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    void loadStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentId]);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-[#080c16] p-4 text-slate-100">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0d1322] p-4">
          <div>
            <h3 className="text-sm font-semibold text-white">{agent.name} Personal Settings</h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Preferences saved strictly under {agent.name}&apos;s isolated workspace profile.
            </p>
          </div>
          <button
            type="button"
            onClick={onResetWorkspace}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset {agent.name} Workspace</span>
          </button>
        </div>

        {/* Read-only server/API integration status (no API key entry boxes) */}
        <section className="rounded-xl border border-white/10 bg-[#0d1322] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <Server className="h-3.5 w-3.5" style={{ color: accent }} />
              <span>Integration Status (Read-Only)</span>
            </h4>
            <button
              type="button"
              onClick={() => void loadStatus()}
              className="inline-flex items-center gap-1 rounded border border-white/10 px-2 py-1 text-[10px] text-slate-300 hover:bg-white/10"
            >
              <RefreshCw className={`h-3 w-3 ${loadingStatus ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3 text-xs">
            <div className="rounded-lg border border-white/10 bg-black/30 p-3">
              <p className="text-[10px] uppercase text-slate-400">Backend API</p>
              <p className="mt-1 flex items-center gap-1.5 font-medium text-white">
                <CheckCircle2 className={`h-3.5 w-3.5 ${status?.healthy ? 'text-emerald-400' : 'text-amber-400'}`} />
                <span>{status ? status.serverStatus.toUpperCase() : 'Checking...'}</span>
              </p>
            </div>
            <div className="rounded-lg border border-white/10 bg-black/30 p-3">
              <p className="text-[10px] uppercase text-slate-400">Assigned Voice ID</p>
              <p className="mt-1 truncate font-medium text-white">
                {agent.voice.voiceDisplayLabel}
              </p>
              <p className="text-[10px] text-slate-400">
                {status?.voiceConfigured ? 'Configured on server' : 'Browser fallback ready'}
              </p>
            </div>
            <div className="rounded-lg border border-white/10 bg-black/30 p-3">
              <p className="text-[10px] uppercase text-slate-400">Isolation Namespace</p>
              <p className="mt-1 font-mono text-[11px] text-slate-200">myra_ws_v2_{agentId}_*</p>
            </div>
          </div>
        </section>

        {/* Voice Settings */}
        <section className="rounded-xl border border-white/10 bg-[#0d1322] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <Volume2 className="h-3.5 w-3.5" style={{ color: accent }} />
              <span>Voice & Language</span>
            </h4>
            {onTestAgentVoice && (
              <button
                type="button"
                onClick={() => onTestAgentVoice(agentId)}
                className="rounded-md px-3 py-1 text-[11px] font-semibold text-white"
                style={{ backgroundColor: accent }}
              >
                Test {agent.name} Voice
              </button>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2 text-xs">
            <label className="space-y-1 text-slate-300">
              <span>Pitch: {settings.voice.pitch.toFixed(2)}</span>
              <input
                type="range"
                min={0.6}
                max={1.4}
                step={0.05}
                value={settings.voice.pitch}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    voice: { ...settings.voice, pitch: Number(e.target.value) },
                  })
                }
                className="w-full accent-cyan-400"
              />
            </label>
            <label className="space-y-1 text-slate-300">
              <span>Speed: {settings.voice.speed.toFixed(2)}x</span>
              <input
                type="range"
                min={0.7}
                max={1.4}
                step={0.05}
                value={settings.voice.speed}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    voice: { ...settings.voice, speed: Number(e.target.value) },
                  })
                }
                className="w-full accent-cyan-400"
              />
            </label>
            <label className="space-y-1 text-slate-300">
              <span>Preferred Language</span>
              <select
                value={settings.voice.preferredLanguage}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    voice: {
                      ...settings.voice,
                      preferredLanguage: e.target.value as AgentPersonalSettingsData['voice']['preferredLanguage'],
                    },
                  })
                }
                className="w-full rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="auto">Auto (English / Bengali)</option>
                <option value="en">English</option>
                <option value="bn">Bengali (বাংলা)</option>
                <option value="hi">Hindi (हिन्दी)</option>
              </select>
            </label>
            <label className="flex cursor-pointer items-center gap-2 pt-5 text-slate-300">
              <input
                type="checkbox"
                checked={settings.voice.autoSpeak}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    voice: { ...settings.voice, autoSpeak: e.target.checked },
                  })
                }
              />
              <span>Auto-speak responses when active</span>
            </label>
          </div>
        </section>

        {/* Appearance & Workspace */}
        <section className="rounded-xl border border-white/10 bg-[#0d1322] p-4 space-y-3">
          <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Palette className="h-3.5 w-3.5" style={{ color: accent }} />
            <span>Appearance, Browser & 3D Defaults</span>
          </h4>
          <div className="grid gap-4 sm:grid-cols-2 text-xs">
            <label className="flex items-center justify-between rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-slate-300">
              <span>Accent Color</span>
              <input
                type="color"
                value={accent}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    appearance: { ...settings.appearance, accentHex: e.target.value },
                  })
                }
                className="h-6 w-10 cursor-pointer rounded border border-white/15 bg-transparent"
              />
            </label>
            <label className="space-y-1 text-slate-300">
              <span>Default Landing Section</span>
              <select
                value={settings.workspace.defaultSection}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    workspace: { defaultSection: e.target.value as WorkspaceSectionId },
                  })
                }
                className="w-full rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="dashboard">Dashboard</option>
                <option value="browser">Personal Browser</option>
                <option value="studio3d">3D Studio</option>
                <option value="coding">Coding Studio</option>
                <option value="camera">Camera & Screen</option>
                <option value="memory">Personal Memory</option>
                <option value="files">File Manager</option>
              </select>
            </label>
            <label className="space-y-1 text-slate-300">
              <span>Browser Home URL</span>
              <input
                type="text"
                value={settings.browser.homeUrl}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    browser: { ...settings.browser, homeUrl: e.target.value },
                  })
                }
                className="w-full rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:outline-none"
              />
            </label>
            <label className="space-y-1 text-slate-300">
              <span>Default 3D Lighting</span>
              <select
                value={settings.studio3d.defaultLighting}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    studio3d: {
                      ...settings.studio3d,
                      defaultLighting: e.target.value as StudioLightingPreset,
                    },
                  })
                }
                className="w-full rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="studio_warm">Studio Warm</option>
                <option value="neon_cyber">Neon Cyan</option>
                <option value="golden_holo">Golden Lab</option>
                <option value="crimson_forge">Crimson Forge</option>
                <option value="void_purple">Void Purple</option>
              </select>
            </label>
          </div>
        </section>

        {/* Permissions */}
        <section className="rounded-xl border border-white/10 bg-[#0d1322] p-4 space-y-2.5">
          <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Shield className="h-3.5 w-3.5" style={{ color: accent }} />
            <span>Permissions & Safety</span>
          </h4>
          <div className="grid gap-2 sm:grid-cols-2 text-xs">
            {[
              { key: 'allowBrowserTools' as const, label: 'Allow browser automation bridge' },
              { key: 'allowCameraTools' as const, label: 'Allow camera preview access' },
              { key: 'allowScreenTools' as const, label: 'Allow screen viewing access' },
              { key: 'allowDesktopBridge' as const, label: 'Allow desktop relay actions' },
              { key: 'confirmSensitiveOps' as const, label: 'Confirm sensitive system operations' },
            ].map((perm) => (
              <label
                key={perm.key}
                className="flex cursor-pointer items-center gap-2 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-slate-300"
              >
                <input
                  type="checkbox"
                  checked={settings.permissions[perm.key]}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      permissions: { ...settings.permissions, [perm.key]: e.target.checked },
                    })
                  }
                />
                <span>{perm.label}</span>
              </label>
            ))}
          </div>
        </section>

        {/* Recent Speech History */}
        <section className="rounded-xl border border-white/10 bg-[#0d1322] p-4">
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            {agent.name} Speech History ({speechHistory.length})
          </h4>
          {speechHistory.length === 0 ? (
            <p className="text-xs text-slate-500">No recorded spoken replies for {agent.name} yet.</p>
          ) : (
            <div className="max-h-40 space-y-1.5 overflow-y-auto">
              {speechHistory.map((item) => (
                <div key={item.id} className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs">
                  <p className="text-slate-100">{item.text}</p>
                  <p className="mt-0.5 text-[10px] text-slate-500">
                    {item.voiceLabel} · {item.language} · {new Date(item.spokenAt).toLocaleTimeString()}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
