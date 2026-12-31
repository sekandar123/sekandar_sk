import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  FlipHorizontal,
  Monitor,
  Shield,
  Sparkles,
  Square,
  Trash2,
  Video,
} from 'lucide-react';
import { AGENT_REGISTRY, type AgentId } from '../../types/agents';
import type {
  AgentPersonalSettings,
  WorkspaceCameraState,
} from '../../types/agentWorkspace';

interface AgentCameraScreenToolsProps {
  agentId: AgentId;
  camera: WorkspaceCameraState;
  settings: AgentPersonalSettings;
  onChangeCamera: (next: WorkspaceCameraState) => void;
  onChangeSettings: (next: AgentPersonalSettings) => void;
  onAskAgentAnalyze: (prompt: string) => void;
}

export const AgentCameraScreenTools: React.FC<AgentCameraScreenToolsProps> = ({
  agentId,
  camera,
  settings,
  onChangeCamera,
  onChangeSettings,
  onAskAgentAnalyze,
}) => {
  const agent = AGENT_REGISTRY[agentId];
  const accent = agent.theme.accentHex;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [activeSource, setActiveSource] = useState<'none' | 'camera' | 'screen'>('none');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noteInput, setNoteInput] = useState('');

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setActiveSource('none');
  };

  useEffect(() => {
    return () => stopStream();
  }, [agentId]);

  const startCamera = async () => {
    setErrorMsg(null);
    if (!settings.permissions.allowCameraTools) {
      setErrorMsg('Enable "Camera Tools" permission below before starting the camera.');
      return;
    }
    stopStream();
    try {
      const constraints: MediaStreamConstraints = {
        video:
          camera.preferredResolution === '1080p'
            ? { width: { ideal: 1920 }, height: { ideal: 1080 } }
            : { width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setActiveSource('camera');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Camera permission was denied or unavailable.');
    }
  };

  const startScreen = async () => {
    setErrorMsg(null);
    if (!settings.permissions.allowScreenTools) {
      setErrorMsg('Enable "Screen Viewing Tools" permission below before sharing your screen.');
      return;
    }
    stopStream();
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      if (track) {
        track.addEventListener('ended', () => stopStream());
      }
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setActiveSource('screen');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Screen capture was cancelled or unavailable.');
    }
  };

  const captureSnapshot = () => {
    const video = videoRef.current;
    if (!video || activeSource === 'none') return;
    const canvas = document.createElement('canvas');
    const w = Math.min(video.videoWidth || 640, 640);
    const h = Math.round(((video.videoHeight || 360) / (video.videoWidth || 640)) * w);
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (activeSource === 'camera' && camera.mirrorCamera) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, w, h);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    const entry = {
      id: `${agentId}-cap-${Date.now()}`,
      source: activeSource,
      note: noteInput.trim() || `${activeSource === 'camera' ? 'Camera' : 'Screen'} snapshot`,
      thumbnailDataUrl: dataUrl,
      capturedAt: Date.now(),
    };
    onChangeCamera({
      ...camera,
      captures: [entry, ...camera.captures].slice(0, 12),
    });
    setNoteInput('');
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-[#080c16] p-4 text-slate-100">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
        {/* Header & permissions */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0d1322] p-4">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Camera className="h-4 w-4" style={{ color: accent }} />
              <span>{agent.name} Camera & Screen Tools</span>
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Permission-gated local previews isolated to {agent.name}. Streams stop automatically when you switch agents.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5">
              <input
                type="checkbox"
                checked={settings.permissions.allowCameraTools}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    permissions: { ...settings.permissions, allowCameraTools: e.target.checked },
                  })
                }
              />
              <Shield className="h-3.5 w-3.5" style={{ color: accent }} />
              <span>Camera Tools</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5">
              <input
                type="checkbox"
                checked={settings.permissions.allowScreenTools}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    permissions: { ...settings.permissions, allowScreenTools: e.target.checked },
                  })
                }
              />
              <Monitor className="h-3.5 w-3.5" style={{ color: accent }} />
              <span>Screen Viewing</span>
            </label>
          </div>
        </div>

        {/* Live stage */}
        <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
          <div className="flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#05080f]">
            <div className="relative flex aspect-video w-full items-center justify-center bg-black">
              <video
                ref={videoRef}
                playsInline
                muted
                className={`h-full w-full object-contain ${
                  activeSource === 'camera' && camera.mirrorCamera ? 'scale-x-[-1]' : ''
                } ${activeSource === 'none' ? 'hidden' : ''}`}
              />
              {activeSource === 'none' && (
                <div className="flex flex-col items-center gap-2 p-6 text-center text-slate-400">
                  <Video className="h-10 w-10 opacity-40" />
                  <p className="text-xs font-medium text-slate-300">No active camera or screen stream</p>
                  <p className="text-[11px] text-slate-500">Enable permissions above, then start Camera or Screen Preview.</p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-white/10 bg-[#0b101d] p-3">
              <button
                type="button"
                onClick={() => void startCamera()}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white"
                style={{ backgroundColor: accent }}
              >
                <Camera className="h-3.5 w-3.5" />
                <span>Start Camera</span>
              </button>
              <button
                type="button"
                onClick={() => void startScreen()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10"
              >
                <Monitor className="h-3.5 w-3.5" />
                <span>Share Screen</span>
              </button>
              {activeSource !== 'none' && (
                <>
                  <button
                    type="button"
                    onClick={captureSnapshot}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-100"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Capture Frame</span>
                  </button>
                  <button
                    type="button"
                    onClick={stopStream}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-xs font-medium text-rose-100"
                  >
                    <Square className="h-3.5 w-3.5" />
                    <span>Stop</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => onChangeCamera({ ...camera, mirrorCamera: !camera.mirrorCamera })}
                className="ml-auto inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-white/10"
              >
                <FlipHorizontal className="h-3.5 w-3.5" />
                <span>{camera.mirrorCamera ? 'Mirrored' : 'Normal'}</span>
              </button>
            </div>
            {errorMsg && (
              <div className="border-t border-rose-500/20 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {errorMsg}
              </div>
            )}
          </div>

          {/* Controls & notes */}
          <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-[#0d1322] p-4">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">Capture Settings</h4>
            <label className="space-y-1 text-xs text-slate-300">
              <span>Preferred Camera Resolution</span>
              <select
                value={camera.preferredResolution}
                onChange={(e) =>
                  onChangeCamera({
                    ...camera,
                    preferredResolution: e.target.value === '1080p' ? '1080p' : '720p',
                  })
                }
                className="w-full rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="720p">720p HD (Balanced)</option>
                <option value="1080p">1080p Full HD</option>
              </select>
            </label>
            <label className="space-y-1 text-xs text-slate-300">
              <span>Note for Next Snapshot</span>
              <input
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="e.g., Check layout spacing..."
                className="w-full rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:outline-none"
              />
            </label>
            <div className="mt-auto rounded-lg border border-white/10 bg-black/30 p-3 text-[11px] text-slate-400">
              Saved snapshots live only in <strong className="text-slate-200">{agent.name}</strong> storage.
              Use <strong className="text-slate-200">Ask {agent.name}</strong> on any capture to send its context into chat.
            </div>
          </div>
        </div>

        {/* Capture gallery */}
        <div className="rounded-xl border border-white/10 bg-[#0d1322] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              {agent.name} Capture Gallery ({camera.captures.length})
            </h4>
            {camera.captures.length > 0 && (
              <button
                type="button"
                onClick={() => onChangeCamera({ ...camera, captures: [] })}
                className="text-[11px] text-rose-300 hover:underline"
              >
                Clear All
              </button>
            )}
          </div>
          {camera.captures.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">No captures saved for {agent.name} yet.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {camera.captures.map((cap) => (
                <div key={cap.id} className="overflow-hidden rounded-lg border border-white/10 bg-black/40">
                  {cap.thumbnailDataUrl && (
                    <img src={cap.thumbnailDataUrl} alt={cap.note} className="aspect-video w-full object-cover" />
                  )}
                  <div className="space-y-2 p-2.5">
                    <div>
                      <p className="truncate text-xs font-medium text-white">{cap.note}</p>
                      <p className="text-[10px] text-slate-400">
                        {cap.source.toUpperCase()} · {new Date(cap.capturedAt).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onAskAgentAnalyze(
                            `I just captured a ${cap.source} frame in my ${agent.name} Camera/Screen tool with the note: "${cap.note}". How should we inspect or improve what I'm working on?`
                          )
                        }
                        className="flex-1 rounded border border-white/15 bg-white/[0.06] px-2 py-1 text-[10px] font-medium text-white hover:bg-white/10"
                      >
                        Ask {agent.name}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onChangeCamera({
                            ...camera,
                            captures: camera.captures.filter((c) => c.id !== cap.id),
                          })
                        }
                        className="rounded border border-white/10 p-1 text-rose-300 hover:bg-rose-500/15"
                        title="Delete capture"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
