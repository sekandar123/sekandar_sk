import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AudioLines,
  Camera,
  Check,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Keyboard,
  Laptop,
  Loader2,
  Lock,
  Maximize2,
  MessageCircle,
  MessageSquare,
  MessageSquareText,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  MonitorOff,
  MousePointerClick,
  PhoneOff,
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Square,
  Sun,
  SwitchCamera,
  Timer,
  Trash2,
  Video,
  VideoOff,
  Volume1,
  Volume2,
  VolumeX,
  Workflow,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { MyraAssistant } from '../services/MyraAssistant';
import {
  AssistantScene,
  type CameraZoomRequest,
} from '../three/AssistantScene';
import type {
  AmbientMood,
  AssistantSnapshot,
  AssistantState,
  AutomationWorkflowStep,
  CameraPreset,
  PendingLaptopAction,
  PreferredLanguage,
} from '../types/assistant';
import { ConversationPanel } from './ConversationPanel';
import { SettingsMenu } from './SettingsMenu';
import { VoiceSettingsPanel } from './VoiceSettingsPanel';

const MOOD_ACCENTS: Record<AmbientMood, string> = {
  cyan: 'text-cyan-300',
  violet: 'text-violet-300',
  rose: 'text-rose-300',
  emerald: 'text-emerald-300',
  amber: 'text-amber-300',
};

const QUICK_LANGUAGES: Array<{ id: PreferredLanguage; short: string }> = [
  { id: 'auto', short: 'Auto' },
  { id: 'bn', short: 'বাংলা' },
  { id: 'en', short: 'EN' },
  { id: 'hi', short: 'हिन्दी' },
];

const CAMERA_LABELS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'portrait', label: 'Portrait' },
  { id: 'fullbody', label: 'Full' },
  { id: 'closeup', label: 'Close-Up' },
  { id: 'threequarter', label: '3/4' },
  { id: 'leftside', label: 'Left' },
  { id: 'rightside', label: 'Right' },
  { id: 'back', label: 'Back' },
];

function formatCountdown(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

function getStateMeta(
  state: AssistantState,
  isMuted: boolean,
  isThinking: boolean,
  silenceRequested: boolean
): { label: string; dotClass: string } {
  if (isThinking) {
    return { label: 'Thinking', dotClass: 'bg-purple-400' };
  }
  switch (state) {
    case 'connecting':
      return { label: 'Connecting', dotClass: 'bg-amber-400' };
    case 'listening':
      if (isMuted) return { label: 'Mic Muted', dotClass: 'bg-amber-400' };
      if (silenceRequested) return { label: 'Quiet', dotClass: 'bg-slate-400' };
      return { label: 'Listening', dotClass: 'bg-cyan-400' };
    case 'speaking':
      return { label: 'Speaking', dotClass: 'bg-emerald-400' };
    case 'disconnecting':
      return { label: 'Disconnecting', dotClass: 'bg-slate-400' };
    case 'idle':
    default:
      return { label: 'Ready', dotClass: 'bg-sky-400' };
  }
}

export function AssistantUI() {
  const assistant = useMemo(() => new MyraAssistant(), []);
  const [snapshot, setSnapshot] = useState<AssistantSnapshot>(() =>
    assistant.getSnapshot()
  );
  const [actionsPanelOpen, setActionsPanelOpen] = useState(false);
  const [conversationOpen, setConversationOpen] = useState(false);
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const [voicePanelOpen, setVoicePanelOpen] = useState(false);
  const [volumePopoverOpen, setVolumePopoverOpen] = useState(false);
  const [hudHidden, setHudHidden] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('portrait');
  const [resetCameraTrigger, setResetCameraTrigger] = useState(0);
  const [zoomRequest, setZoomRequest] = useState<CameraZoomRequest | null>(null);

  const [customModelUrl, setCustomModelUrl] = useState<string | null>(null);
  const [customModelName, setCustomModelName] = useState<string | null>(null);
  const [customModelError, setCustomModelError] = useState<string | null>(null);

  const [copiedAgentCmd, setCopiedAgentCmd] = useState(false);
  const [showWindowsGuide, setShowWindowsGuide] = useState(true);
  const [appNameInput, setAppNameInput] = useState('notepad');
  const [windowTargetInput, setWindowTargetInput] = useState('');
  const [openUrlInput, setOpenUrlInput] = useState('https://google.com');
  const [typeTextInput, setTypeTextInput] = useState('');
  const [typeEnterChecked, setTypeEnterChecked] = useState(false);
  const [brightnessInput, setBrightnessInput] = useState(75);
  const [macroBuilderOpen, setMacroBuilderOpen] = useState(false);
  const [macroNameInput, setMacroNameInput] = useState('');
  const [macroAppInput, setMacroAppInput] = useState('notepad');
  const [macroUrlInput, setMacroUrlInput] = useState('');
  const [macroTextInput, setMacroTextInput] = useState('');
  const [macroBuilderError, setMacroBuilderError] = useState<string | null>(null);
  const [whatsappPhoneInput, setWhatsappPhoneInput] = useState('');
  const [whatsappMessageInput, setWhatsappMessageInput] = useState('');
  const [whatsappAutoSend, setWhatsappAutoSend] = useState(true);
  const [newContactName, setNewContactName] = useState('');
  const [newContactPhone, setNewContactPhone] = useState('');
  const [contactFormOpen, setContactFormOpen] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);
  const [whatsappValidationError, setWhatsappValidationError] = useState<
    string | null
  >(null);
  const [pendingConfirm, setPendingConfirm] =
    useState<PendingLaptopAction | null>(null);

  const pendingWaDraftRef = useRef<{
    targetLabel: string;
    message: string;
    waUrl?: string;
    autoSend: boolean;
  } | null>(null);
  const lastSeenCardIdRef = useRef<string | null>(null);
  const youtubeIframeRef = useRef<HTMLIFrameElement | null>(null);
  const panelScreenPreviewRef = useRef<HTMLVideoElement | null>(null);
  const floatingCameraPreviewRef = useRef<HTMLVideoElement | null>(null);
  const panelCameraPreviewRef = useRef<HTMLVideoElement | null>(null);
  const eqBarRefs = useRef<Array<HTMLSpanElement | null>>([]);

  useEffect(() => {
    const unsubscribe = assistant.subscribe(setSnapshot);
    return () => {
      unsubscribe();
      void assistant.destroy();
    };
  }, [assistant]);

  // Revoke any object URL on unmount
  useEffect(() => {
    return () => {
      if (customModelUrl) {
        URL.revokeObjectURL(customModelUrl);
      }
    };
  }, [customModelUrl]);

  // Drive live animated listening / speaking equalizer bars without CSS blur
  useEffect(() => {
    let rafId = 0;
    const weights = [0.55, 0.9, 1.0, 0.85, 0.6];
    const updateEq = () => {
      const frame = assistant.getLipSyncFrame();
      const level = frame.isSpeaking
        ? Math.max(0.25, frame.outputEnergy)
        : frame.state === 'listening'
          ? Math.max(0.18, frame.inputEnergy * 1.45)
          : 0.12;
      const t = performance.now() / 160;
      for (let i = 0; i < 5; i++) {
        const bar = eqBarRefs.current[i];
        if (!bar) continue;
        const wave = 0.6 + 0.4 * Math.sin(t + i * 1.15);
        const h = Math.round(4 + level * weights[i] * wave * 14);
        bar.style.height = `${h}px`;
      }
      rafId = window.requestAnimationFrame(updateEq);
    };
    rafId = window.requestAnimationFrame(updateEq);
    return () => window.cancelAnimationFrame(rafId);
  }, [assistant]);

  useEffect(() => {
    const stream =
      snapshot.screenShareStatus === 'active'
        ? assistant.getScreenStream()
        : null;
    const videoEl = panelScreenPreviewRef.current;
    if (!videoEl) return;
    if (videoEl.srcObject !== stream) {
      videoEl.srcObject = stream;
    }
    if (stream) {
      void videoEl.play().catch(() => {});
    }
  }, [assistant, snapshot.screenShareStatus, actionsPanelOpen]);

  useEffect(() => {
    const stream =
      snapshot.cameraStatus === 'active'
        ? assistant.getCameraStream()
        : null;
    for (const videoEl of [
      floatingCameraPreviewRef.current,
      panelCameraPreviewRef.current,
    ]) {
      if (!videoEl) continue;
      if (videoEl.srcObject !== stream) {
        videoEl.srcObject = stream;
      }
      if (stream) {
        void videoEl.play().catch(() => {});
      }
    }
  }, [
    assistant,
    snapshot.cameraStatus,
    snapshot.cameraFacingMode,
    actionsPanelOpen,
    hudHidden,
  ]);

  useEffect(() => {
    const newest = snapshot.actionCards[0];
    if (!newest || newest.id === lastSeenCardIdRef.current) return;
    lastSeenCardIdRef.current = newest.id;

    if (
      newest.kind === 'youtube' ||
      newest.kind === 'whatsapp' ||
      newest.kind === 'sms' ||
      newest.kind === 'search' ||
      (newest.kind === 'laptop' &&
        (Boolean(newest.actionError) || Boolean(newest.pendingLaptopAction))) ||
      snapshot.laptopBridgeStatus !== 'connected'
    ) {
      setActionsPanelOpen(true);
    }
  }, [snapshot.actionCards, snapshot.laptopBridgeStatus]);

  useEffect(() => {
    const cmd = snapshot.youtubeCommand;
    if (!cmd || !youtubeIframeRef.current?.contentWindow) return;
    youtubeIframeRef.current.contentWindow.postMessage(
      JSON.stringify({
        event: 'command',
        func: cmd.func,
        args: [],
      }),
      '*'
    );
  }, [snapshot.youtubeCommand]);

  const getLipSyncFrame = useCallback(
    () => assistant.getLipSyncFrame(),
    [assistant]
  );

  const handleSelectCustomModel = (file: File) => {
    if (customModelUrl) {
      URL.revokeObjectURL(customModelUrl);
    }
    setCustomModelError(null);
    const nextUrl = URL.createObjectURL(file);
    setCustomModelUrl(nextUrl);
    setCustomModelName(file.name);
  };

  const handleClearCustomModel = () => {
    if (customModelUrl) {
      URL.revokeObjectURL(customModelUrl);
    }
    setCustomModelUrl(null);
    setCustomModelName(null);
    setCustomModelError(null);
  };

  const accentTextClass = MOOD_ACCENTS[snapshot.ambientMood] ?? 'text-cyan-300';
  const stateMeta = getStateMeta(
    snapshot.state,
    snapshot.isMuted,
    snapshot.isThinking,
    snapshot.silenceRequested
  );
  const isLive =
    snapshot.state === 'listening' ||
    (snapshot.state === 'speaking' && snapshot.connectionStatus === 'connected');
  const isSpeakingNow = snapshot.state === 'speaking';
  const isTransitioning =
    snapshot.state === 'connecting' || snapshot.state === 'disconnecting';
  const anyDrawerOpen =
    conversationOpen || settingsMenuOpen || actionsPanelOpen || voicePanelOpen;

  const handleCopyAgentCommand = async (
    cmd = 'cd $env:USERPROFILE\\Downloads; node myra-laptop-agent.mjs'
  ) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedAgentCmd(true);
      window.setTimeout(() => setCopiedAgentCmd(false), 2000);
    } catch {
      // Ignore clipboard errors
    }
  };

  const runQuickOpenApp = (rawName: string) => {
    const clean = rawName.trim();
    if (!clean) return;
    assistant.clearLaptopActionFeedback();
    pendingWaDraftRef.current = null;
    setPendingConfirm(null);
    void assistant.runConfirmedLaptopAction('open_app', { appName: clean });
  };

  const runWindowControl = (
    command: 'minimize' | 'minimize_all' | 'maximize' | 'restore' | 'close_app'
  ) => {
    const target = windowTargetInput.trim();
    assistant.clearLaptopActionFeedback();
    pendingWaDraftRef.current = null;
    setPendingConfirm(null);
    void assistant.runConfirmedLaptopAction(
      'window_control',
      target ? { command, target } : { command }
    );
  };

  const requestOpenUrlConfirm = () => {
    let clean = openUrlInput.trim();
    if (!clean) return;
    if (!/^https?:\/\//i.test(clean)) {
      clean = `https://${clean}`;
    }
    assistant.clearLaptopActionFeedback();
    pendingWaDraftRef.current = null;
    setPendingConfirm(null);
    void assistant.runConfirmedLaptopAction('open_url', { url: clean });
  };

  const requestOpenYouTubeConfirm = () => {
    assistant.clearLaptopActionFeedback();
    pendingWaDraftRef.current = null;
    setPendingConfirm(null);
    void assistant.runConfirmedLaptopAction('open_url', {
      url: 'https://www.youtube.com',
    });
  };

  const requestWhatsAppConfirm = () => {
    const rawRecipient = whatsappPhoneInput.trim();
    const msg = whatsappMessageInput.trim();
    if (!rawRecipient) {
      setWhatsappValidationError(
        'Enter a contact name (e.g. Rahul) or phone number with country code.'
      );
      return;
    }
    if (!msg) {
      setWhatsappValidationError(
        'Please enter the message you want to send on WhatsApp.'
      );
      return;
    }
    const resolved = assistant.resolveWhatsAppRecipient(rawRecipient);
    if (!resolved.contactName && !resolved.phone) {
      setWhatsappValidationError(
        'Enter a valid contact name or phone number with country code.'
      );
      return;
    }

    setWhatsappValidationError(null);
    assistant.clearLaptopActionFeedback();

    const targetLabel = resolved.contactName
      ? resolved.phone
        ? `${resolved.contactName} (+${resolved.phone})`
        : resolved.contactName
      : `+${resolved.phone}`;
    const waUrl = resolved.phone
      ? `https://wa.me/${resolved.phone}?text=${encodeURIComponent(msg)}`
      : undefined;

    pendingWaDraftRef.current = {
      targetLabel,
      message: msg,
      waUrl,
      autoSend: whatsappAutoSend,
    };
    setPendingConfirm({
      action: 'send_whatsapp',
      payload: {
        ...(resolved.phone ? { phone: resolved.phone } : {}),
        ...(resolved.contactName ? { contactName: resolved.contactName } : {}),
        message: msg,
        autoSend: whatsappAutoSend,
      },
      description: whatsappAutoSend
        ? `Send WhatsApp message to ${targetLabel}: "${msg}"`
        : `Open WhatsApp draft for ${targetLabel}: "${msg}"`,
    });
  };

  const handleAddContact = () => {
    const res = assistant.addWhatsAppContact(newContactName, newContactPhone);
    if (!res.ok) {
      setContactError(res.error ?? 'Could not save contact.');
      return;
    }
    setContactError(null);
    setNewContactName('');
    setNewContactPhone('');
    setContactFormOpen(false);
    if (res.contact) {
      setWhatsappPhoneInput(res.contact.name);
      setWhatsappValidationError(null);
    }
  };

  const requestMediaConfirm = (mediaAction: string, _label: string) => {
    assistant.clearLaptopActionFeedback();
    pendingWaDraftRef.current = null;
    setPendingConfirm(null);
    void assistant.runConfirmedLaptopAction('media_control', {
      action: mediaAction,
    });
  };

  const requestSystemInfoConfirm = () => {
    assistant.clearLaptopActionFeedback();
    pendingWaDraftRef.current = null;
    setPendingConfirm(null);
    void assistant.runConfirmedLaptopAction('system_info', {});
  };

  const runQuickTypeText = () => {
    const clean = typeTextInput.trim();
    if (!clean) return;
    assistant.clearLaptopActionFeedback();
    pendingWaDraftRef.current = null;
    setPendingConfirm(null);
    void assistant.runConfirmedLaptopAction('type_text', {
      text: typeTextInput,
      pressEnter: typeEnterChecked,
    });
  };

  const runQuickHotkey = (shortcut: string) => {
    assistant.clearLaptopActionFeedback();
    pendingWaDraftRef.current = null;
    setPendingConfirm(null);
    void assistant.runConfirmedLaptopAction('press_hotkey', { shortcut });
  };

  const runQuickMouse = (
    action: 'click' | 'double_click' | 'right_click' | 'scroll_up' | 'scroll_down'
  ) => {
    assistant.clearLaptopActionFeedback();
    pendingWaDraftRef.current = null;
    setPendingConfirm(null);
    void assistant.runConfirmedLaptopAction('mouse_action', {
      action,
      amount: 4,
    });
  };

  const runQuickBrightness = (mode: 'up' | 'down' | 'set', level?: number) => {
    assistant.clearLaptopActionFeedback();
    pendingWaDraftRef.current = null;
    setPendingConfirm(null);
    void assistant.runConfirmedLaptopAction('brightness_control', {
      mode,
      ...(level !== undefined ? { level } : {}),
    });
  };

  const runTakeScreenshot = () => {
    assistant.clearLaptopActionFeedback();
    pendingWaDraftRef.current = null;
    setPendingConfirm(null);
    void assistant.runConfirmedLaptopAction('take_screenshot', {});
  };

  const requestPowerConfirm = (
    command: 'lock' | 'sleep' | 'shutdown' | 'restart' | 'cancel_shutdown',
    label: string
  ) => {
    assistant.clearLaptopActionFeedback();
    pendingWaDraftRef.current = null;
    if (command === 'lock' || command === 'cancel_shutdown') {
      setPendingConfirm(null);
      void assistant.runConfirmedLaptopAction('power_control', { command });
      return;
    }
    setPendingConfirm({
      action: 'power_control',
      payload: { command },
      description: `Execute "${label}" on your laptop?${command === 'shutdown' || command === 'restart' ? ' (15-second timer so you can still cancel.)' : ''}`,
    });
  };

  const handleCreateCustomMacro = () => {
    const steps: AutomationWorkflowStep[] = [];
    const app = macroAppInput.trim();
    const url = macroUrlInput.trim();
    const txt = macroTextInput.trim();
    if (app) {
      steps.push({ action: 'open_app', payload: { appName: app }, delayMs: 950 });
    }
    if (url) {
      const normalized = /^https?:\/\//i.test(url) ? url : `https://${url}`;
      steps.push({ action: 'open_url', payload: { url: normalized }, delayMs: 650 });
    }
    if (txt) {
      steps.push({
        action: 'type_text',
        payload: {
          text: txt,
          pressEnter: false,
          ...(app ? { targetApp: app } : {}),
        },
        delayMs: 200,
      });
    }
    const res = assistant.addAutomationMacro(
      macroNameInput,
      steps.map((s) => s.action.replace(/_/g, ' ')).join(' → '),
      steps
    );
    if (!res.ok) {
      setMacroBuilderError(res.error ?? 'Could not save automation.');
      return;
    }
    setMacroBuilderError(null);
    setMacroNameInput('');
    setMacroUrlInput('');
    setMacroTextInput('');
    setMacroBuilderOpen(false);
  };

  const handleConfirmAndRun = async () => {
    if (!pendingConfirm) return;
    const actionToRun = pendingConfirm;
    const waDraft = pendingWaDraftRef.current;
    pendingWaDraftRef.current = null;
    setPendingConfirm(null);
    const ok = await assistant.runConfirmedLaptopAction(
      actionToRun.action,
      actionToRun.payload
    );
    if (waDraft) {
      const fbMsg = assistant.getSnapshot().laptopActionFeedback?.message ?? '';
      const wasSent = ok && /^Sent WhatsApp message/i.test(fbMsg);
      await assistant.recordManualWhatsAppCard(
        waDraft.targetLabel,
        waDraft.message,
        waDraft.waUrl,
        ok,
        wasSent,
        ok ? undefined : fbMsg || 'Local agent did not return {"ok": true}.'
      );
    }
  };

  return (
    <div className="relative flex h-[100dvh] w-full flex-col justify-between overflow-hidden bg-[#050711] text-slate-100 select-none">
      {/* Full-Screen 3D WebGL Virtual Human Stage */}
      <AssistantScene
        graphicsQuality={snapshot.personalitySettings.graphicsQuality}
        ambientMood={snapshot.ambientMood}
        cameraPreset={cameraPreset}
        resetCameraTrigger={resetCameraTrigger}
        zoomRequest={zoomRequest}
        drawerOffsetActive={anyDrawerOpen}
        customModelUrl={customModelUrl}
        telemetry={snapshot.sceneTelemetry}
        onCustomModelError={(msg) => {
          setCustomModelError(msg);
          setCustomModelUrl(null);
          setCustomModelName(null);
        }}
        getLipSyncFrame={getLipSyncFrame}
      />

      {/* Top HUD */}
      <header className="pointer-events-none relative z-20 mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 pt-3 sm:px-8 sm:pt-5">
        <div className="pointer-events-auto flex items-center gap-3 rounded-xl border border-white/10 bg-[#080b16]/92 px-3.5 py-2 shadow-lg">
          {/* Animated Audio Listening / Speaking Indicator */}
          <div
            className="flex h-5 items-center gap-[3px]"
            aria-hidden="true"
          >
            {[0, 1, 2, 3, 4].map((idx) => (
              <span
                key={idx}
                ref={(el) => {
                  eqBarRefs.current[idx] = el;
                }}
                className={`w-[3px] rounded-full transition-colors ${
                  isSpeakingNow
                    ? 'bg-emerald-400'
                    : snapshot.state === 'listening' && !snapshot.isMuted
                      ? 'bg-cyan-400'
                      : 'bg-slate-600'
                }`}
                style={{ height: '5px' }}
              />
            ))}
          </div>

          <div className="flex flex-col">
            <span className="text-sm font-semibold tracking-tight text-white">
              MYRA AI
            </span>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
              <span
                className={`h-2 w-2 rounded-full ${stateMeta.dotClass}`}
                aria-hidden="true"
              />
              <span>{stateMeta.label}</span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className={accentTextClass}>{snapshot.detectedLanguage}</span>
              {snapshot.emotionalState.currentEmotion !== 'neutral' && (
                <>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span className="hidden capitalize text-slate-300 sm:inline">
                    {snapshot.emotionalState.currentEmotion}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
          {/* 360° Camera View Preset & Zoom Switcher */}
          {!hudHidden && (
            <div
              role="group"
              aria-label="Camera views"
              className="hidden items-center gap-0.5 rounded-xl border border-white/12 bg-[#080b16]/92 p-1 shadow-lg md:flex"
            >
              {CAMERA_LABELS.map((cam) => {
                const selected = cameraPreset === cam.id;
                return (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => {
                      setCameraPreset(cam.id);
                      setResetCameraTrigger((n) => n + 1);
                    }}
                    className={`min-h-[32px] rounded-lg px-2 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      selected
                        ? 'bg-cyan-500/20 text-cyan-200'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {cam.label}
                  </button>
                );
              })}
              <span className="mx-0.5 h-4 w-px bg-white/12" aria-hidden="true" />
              <button
                type="button"
                aria-label="Zoom in camera"
                onClick={() =>
                  setZoomRequest((prev) => ({
                    id: (prev?.id ?? 0) + 1,
                    dir: 'in',
                  }))
                }
                className="flex min-h-[32px] min-w-[30px] items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Zoom out camera"
                onClick={() =>
                  setZoomRequest((prev) => ({
                    id: (prev?.id ?? 0) + 1,
                    dir: 'out',
                  }))
                }
                className="flex min-h-[32px] min-w-[30px] items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {!hudHidden && (
            <>
              <button
                type="button"
                onClick={() => void assistant.toggleCamera()}
                disabled={snapshot.cameraStatus === 'starting'}
                aria-label={
                  snapshot.cameraStatus === 'active'
                    ? 'Stop live camera'
                    : 'Connect live camera'
                }
                aria-pressed={snapshot.cameraStatus === 'active'}
                className={`flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border transition-colors disabled:opacity-60 ${
                  snapshot.cameraStatus === 'active'
                    ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                    : 'border-white/12 bg-[#080b16]/92 text-slate-300 hover:border-white/25 hover:text-white'
                }`}
              >
                {snapshot.cameraStatus === 'starting' ? (
                  <Loader2 className="h-4 w-4 animate-spin text-cyan-300" />
                ) : snapshot.cameraStatus === 'active' ? (
                  <Video className="h-4 w-4" />
                ) : (
                  <VideoOff className="h-4 w-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() => void assistant.toggleScreenShare()}
                aria-label={
                  snapshot.screenShareStatus === 'active'
                    ? 'Stop live screen share'
                    : 'Share live screen'
                }
                aria-pressed={snapshot.screenShareStatus === 'active'}
                className={`flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border transition-colors ${
                  snapshot.screenShareStatus === 'active'
                    ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                    : 'border-white/12 bg-[#080b16]/92 text-slate-300 hover:border-white/25 hover:text-white'
                }`}
              >
                {snapshot.screenShareStatus === 'active' ? (
                  <Monitor className="h-4 w-4" />
                ) : (
                  <MonitorOff className="h-4 w-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setConversationOpen(false);
                  setSettingsMenuOpen(false);
                  setVolumePopoverOpen(false);
                  setActionsPanelOpen((v) => !v);
                }}
                aria-label="Open laptop bridge and actions"
                aria-expanded={actionsPanelOpen}
                className="relative flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-white/12 bg-[#080b16]/92 text-slate-300 transition-colors hover:border-white/25 hover:text-white"
              >
                <Laptop className="h-4 w-4" />
                <span
                  aria-hidden="true"
                  className={`absolute right-2 bottom-2 h-1.5 w-1.5 rounded-full ${
                    snapshot.laptopBridgeStatus === 'connected'
                      ? 'bg-emerald-400'
                      : snapshot.laptopBridgeStatus === 'checking'
                        ? 'bg-amber-400'
                        : 'bg-slate-500'
                  }`}
                />
                {snapshot.actionCards.length > 0 && (
                  <span className="font-mono-tabular absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-cyan-400 px-1 text-[10px] font-bold text-slate-950">
                    {snapshot.actionCards.length}
                  </span>
                )}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setHudHidden((v) => !v)}
            aria-label={hudHidden ? 'Show controls HUD' : 'Hide controls HUD'}
            className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-white/12 bg-[#080b16]/92 text-slate-300 transition-colors hover:border-white/25 hover:text-white"
          >
            {hudHidden ? (
              <Eye className="h-4 w-4" />
            ) : (
              <EyeOff className="h-4 w-4" />
            )}
          </button>
        </div>
      </header>

      {/* Center Stage Overlay (Transient captions, timers, error alerts) */}
      <main className="pointer-events-none relative z-10 flex flex-1 flex-col items-center justify-end px-4 pb-2">
        {!hudHidden && snapshot.activeTimer && (
          <div className="pointer-events-auto mb-3 flex items-center gap-3 rounded-xl border border-white/12 bg-[#080b16]/92 px-4 py-2 shadow-lg">
            <Timer className={`h-4 w-4 ${accentTextClass}`} />
            <span className="font-mono-tabular text-sm font-medium text-white">
              {snapshot.activeTimer.completed
                ? '00:00'
                : formatCountdown(snapshot.activeTimer.remainingSeconds)}
            </span>
            <span className="text-xs text-slate-300">
              {snapshot.activeTimer.label}
            </span>
            <button
              type="button"
              onClick={() => assistant.cancelTimer()}
              aria-label="Cancel timer"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {!hudHidden && !snapshot.activeTimer && snapshot.lastAction && (
          <div className="pointer-events-auto mb-3 flex items-center gap-2 rounded-xl border border-white/12 bg-[#080b16]/92 px-3.5 py-2 text-xs text-slate-200 shadow-lg">
            <span className={`font-medium ${accentTextClass}`}>
              {snapshot.lastAction.title}
            </span>
            <span aria-hidden="true" className="text-slate-500">
              ·
            </span>
            <span className="text-slate-300">{snapshot.lastAction.detail}</span>
            {snapshot.actionCards.length > 0 && (
              <button
                type="button"
                onClick={() => setActionsPanelOpen(true)}
                className="ml-1 font-medium text-white underline underline-offset-2 hover:text-cyan-300"
              >
                Open
              </button>
            )}
          </div>
        )}

        {/* Live Speech Transcription Subtitle Strip */}
        {!hudHidden && snapshot.liveTranscriptPreview && (
          <div className="mb-2.5 max-w-xl rounded-2xl border border-white/12 bg-[#070a15]/92 px-4 py-2 text-center shadow-xl">
            <p className="text-xs leading-relaxed text-slate-100 sm:text-sm">
              <span
                className={`mr-1.5 font-semibold ${
                  snapshot.liveTranscriptPreview.role === 'user'
                    ? 'text-cyan-300'
                    : 'text-purple-300'
                }`}
              >
                {snapshot.liveTranscriptPreview.role === 'user'
                  ? 'You:'
                  : 'MYRA:'}
              </span>
              <span>{snapshot.liveTranscriptPreview.text}</span>
            </p>
          </div>
        )}

        {!hudHidden && snapshot.cameraStatus === 'active' && !anyDrawerOpen && (
          <div className="pointer-events-auto fixed right-4 bottom-24 z-20 w-36 overflow-hidden rounded-2xl border border-emerald-400/40 bg-[#080b16]/95 shadow-2xl sm:right-8 sm:bottom-24 sm:w-44">
            <div className="flex items-center justify-between gap-1 border-b border-white/10 px-2.5 py-1.5">
              <div className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                <span className="text-[10px] font-semibold tracking-wide text-emerald-200 uppercase">
                  Live Cam
                </span>
              </div>
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => void assistant.switchCameraFacing()}
                  aria-label="Switch front or back camera"
                  className="flex h-6 w-6 items-center justify-center rounded-md text-slate-300 hover:bg-white/10 hover:text-white"
                >
                  <SwitchCamera className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => assistant.stopCamera()}
                  aria-label="Turn off live camera"
                  className="flex h-6 w-6 items-center justify-center rounded-md text-slate-300 hover:bg-rose-500/25 hover:text-rose-200"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            </div>
            <video
              ref={floatingCameraPreviewRef}
              muted
              playsInline
              autoPlay
              className={`aspect-video w-full bg-black object-cover ${
                snapshot.cameraFacingMode === 'user' ? '-scale-x-100' : ''
              }`}
            />
          </div>
        )}

        {!hudHidden && snapshot.cameraError && (
          <div
            role="alert"
            className="pointer-events-auto mb-2.5 flex w-full max-w-md items-start justify-between gap-3 rounded-2xl border border-amber-500/35 bg-[#1a1308]/95 px-4 py-3 text-left shadow-lg"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <p className="text-xs leading-relaxed text-amber-100">
                {snapshot.cameraError}
              </p>
            </div>
            <button
              type="button"
              onClick={() => assistant.clearCameraError()}
              aria-label="Dismiss camera error"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-amber-300 hover:bg-amber-500/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {!hudHidden && snapshot.screenShareError && (
          <div
            role="alert"
            className="pointer-events-auto mb-2.5 flex w-full max-w-md items-start justify-between gap-3 rounded-2xl border border-amber-500/35 bg-[#1a1308]/95 px-4 py-3 text-left shadow-lg"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <p className="text-xs leading-relaxed text-amber-100">
                {snapshot.screenShareError}
              </p>
            </div>
            <button
              type="button"
              onClick={() => assistant.clearScreenShareError()}
              aria-label="Dismiss screen share error"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-amber-300 hover:bg-amber-500/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {!hudHidden && snapshot.error && (
          <div
            role="alert"
            className="pointer-events-auto mb-2.5 flex w-full max-w-md items-start justify-between gap-3 rounded-2xl border border-rose-500/40 bg-[#1a0a12]/95 px-4 py-3 text-left shadow-lg"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <p className="text-xs leading-relaxed text-rose-100">
                {snapshot.error}
              </p>
            </div>
            <button
              type="button"
              onClick={() => assistant.clearError()}
              aria-label="Dismiss error"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-rose-300 hover:bg-rose-500/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
      </main>

      {/* Bottom Control Dock */}
      {!hudHidden && (
        <footer className="relative z-20 mx-auto mb-3 flex w-full max-w-3xl flex-col items-center gap-2 px-3 sm:mb-5">
          {/* Quick Inline Voice Volume Slider Popover */}
          {volumePopoverOpen && (
            <div className="flex items-center gap-3 rounded-xl border border-white/12 bg-[#080b16]/96 px-4 py-2.5 shadow-2xl">
              <button
                type="button"
                onClick={() => assistant.toggleSpeakerMute()}
                aria-label={snapshot.isSpeakerMuted ? 'Unmute speaker' : 'Mute speaker'}
                className="text-slate-300 hover:text-white"
              >
                {snapshot.isSpeakerMuted || snapshot.personalitySettings.outputVolume === 0 ? (
                  <VolumeX className="h-4 w-4 text-amber-300" />
                ) : (
                  <Volume2 className="h-4 w-4 text-cyan-300" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={snapshot.isSpeakerMuted ? 0 : snapshot.personalitySettings.outputVolume}
                aria-label="Voice output volume"
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (val > 0 && snapshot.isSpeakerMuted) {
                    assistant.setSpeakerMuted(false);
                  }
                  assistant.setPersonalitySettings({ outputVolume: val });
                }}
                className="h-2 w-32 cursor-pointer accent-cyan-400"
              />
              <span className="font-mono-tabular w-9 text-right text-xs text-slate-300">
                {snapshot.isSpeakerMuted ? 0 : snapshot.personalitySettings.outputVolume}%
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-white/12 bg-[#080b16]/94 p-1.5 shadow-2xl sm:gap-2 sm:p-2">
            {/* Primary Microphone Start / Stop Voice Session Button */}
            <button
              type="button"
              disabled={isTransitioning}
              onClick={() => void assistant.toggleConnection()}
              aria-label={
                isLive
                  ? 'Stop listening and disconnect voice'
                  : 'Start talking with MYRA'
              }
              className={`flex min-h-[46px] items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap disabled:cursor-wait ${
                isLive
                  ? 'border-rose-400/45 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30'
                  : 'border-cyan-400/45 bg-gradient-to-r from-cyan-500/25 to-purple-500/25 text-white hover:from-cyan-500/35 hover:to-purple-500/35'
              }`}
            >
              {isTransitioning ? (
                <Loader2 className="h-4 w-4 animate-spin text-cyan-300" />
              ) : isLive ? (
                <PhoneOff className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4 text-cyan-300" />
              )}
              <span>
                {snapshot.state === 'connecting'
                  ? 'Connecting...'
                  : snapshot.state === 'disconnecting'
                    ? 'Stopping...'
                    : isLive
                      ? 'Stop Mic'
                      : 'Talk to MYRA'}
              </span>
            </button>

            {/* Mic Mute / Unmute when live */}
            {isLive && (
              <button
                type="button"
                onClick={() => assistant.toggleMute()}
                aria-label={snapshot.isMuted ? 'Unmute microphone' : 'Mute microphone'}
                aria-pressed={snapshot.isMuted}
                className={`flex min-h-[46px] min-w-[46px] items-center justify-center rounded-xl border transition-colors ${
                  snapshot.isMuted
                    ? 'border-amber-400/45 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                    : 'border-white/12 bg-white/[0.04] text-slate-200 hover:bg-white/[0.1]'
                }`}
              >
                {snapshot.isMuted ? (
                  <MicOff className="h-4 w-4" />
                ) : (
                  <Mic className="h-4 w-4 text-cyan-300" />
                )}
              </button>
            )}

            {/* Stop Speaking Interrupt Button (visible whenever MYRA is talking) */}
            {isSpeakingNow && (
              <button
                type="button"
                onClick={() => assistant.stopSpeaking()}
                aria-label="Stop MYRA speaking"
                className="flex min-h-[46px] items-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-500/20 px-3 text-xs font-medium text-amber-100 transition-colors hover:bg-amber-500/30 whitespace-nowrap"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                <span>Stop Speaking</span>
              </button>
            )}

            {/* Voice Volume Control Button */}
            <button
              type="button"
              onClick={() => setVolumePopoverOpen((v) => !v)}
              aria-label="Voice volume control"
              aria-expanded={volumePopoverOpen}
              className={`flex min-h-[46px] min-w-[46px] items-center justify-center rounded-xl border transition-colors ${
                snapshot.isSpeakerMuted
                  ? 'border-amber-400/45 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                  : 'border-white/12 bg-white/[0.04] text-slate-200 hover:bg-white/[0.1]'
              }`}
            >
              {snapshot.isSpeakerMuted || snapshot.personalitySettings.outputVolume === 0 ? (
                <VolumeX className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4 text-purple-300" />
              )}
            </button>

            {/* Quick Language Selector (Auto / বাংলা / EN / हिन्दी) */}
            <div
              role="group"
              aria-label="Quick language selector"
              className="hidden items-center gap-1 rounded-xl border border-white/10 bg-[#050711] p-1 md:flex"
            >
              {QUICK_LANGUAGES.map((lang) => {
                const selected =
                  snapshot.personalitySettings.preferredLanguage === lang.id;
                return (
                  <button
                    key={lang.id}
                    type="button"
                    onClick={() =>
                      assistant.setPersonalitySettings({
                        preferredLanguage: lang.id,
                      })
                    }
                    className={`min-h-[36px] rounded-lg px-2 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      selected
                        ? 'bg-cyan-500/20 text-cyan-200'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {lang.short}
                  </button>
                );
              })}
            </div>

            {/* Conversation History & Text Chat Panel */}
            <button
              type="button"
              onClick={() => {
                setSettingsMenuOpen(false);
                setActionsPanelOpen(false);
                setVoicePanelOpen(false);
                setVolumePopoverOpen(false);
                setConversationOpen((v) => !v);
              }}
              aria-label="Open conversation panel"
              aria-expanded={conversationOpen}
              className={`relative flex min-h-[46px] items-center gap-2 rounded-xl border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                conversationOpen
                  ? 'border-cyan-400/45 bg-cyan-500/20 text-white'
                  : 'border-white/12 bg-white/[0.04] text-slate-200 hover:bg-white/[0.1]'
              }`}
            >
              <MessageSquareText className="h-4 w-4 text-cyan-300" />
              <span className="hidden sm:inline">Chat</span>
              {snapshot.conversationHistory.length > 0 && (
                <span className="font-mono-tabular rounded-md bg-white/15 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  {snapshot.conversationHistory.length > 99
                    ? '99+'
                    : snapshot.conversationHistory.length}
                </span>
              )}
            </button>

            {/* Voice Settings Panel Button */}
            <button
              type="button"
              onClick={() => {
                setConversationOpen(false);
                setActionsPanelOpen(false);
                setSettingsMenuOpen(false);
                setVolumePopoverOpen(false);
                setVoicePanelOpen((v) => !v);
              }}
              aria-label="Open voice settings"
              aria-expanded={voicePanelOpen}
              className={`flex min-h-[46px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                voicePanelOpen
                  ? 'border-cyan-400/45 bg-cyan-500/20 text-white'
                  : 'border-white/12 bg-white/[0.04] text-slate-200 hover:bg-white/[0.1]'
              }`}
            >
              <AudioLines className="h-4 w-4 text-purple-300" />
              <span className="hidden sm:inline">Voice</span>
            </button>

            {/* Settings Button */}
            <button
              type="button"
              onClick={() => {
                setConversationOpen(false);
                setActionsPanelOpen(false);
                setVoicePanelOpen(false);
                setVolumePopoverOpen(false);
                setSettingsMenuOpen((v) => !v);
              }}
              aria-label="Open settings"
              aria-expanded={settingsMenuOpen}
              className={`flex min-h-[46px] min-w-[46px] items-center justify-center rounded-xl border transition-colors ${
                settingsMenuOpen
                  ? 'border-purple-400/45 bg-purple-500/20 text-white'
                  : 'border-white/12 bg-white/[0.04] text-slate-200 hover:bg-white/[0.1]'
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>
          </div>
        </footer>
      )}

      {/* Conversation Slide-Over Panel */}
      {conversationOpen && (
        <ConversationPanel
          entries={snapshot.conversationHistory}
          detectedLanguage={snapshot.detectedLanguage}
          isThinking={snapshot.isThinking}
          accentTextClass={accentTextClass}
          onSendMessage={(text) => assistant.sendTextMessage(text)}
          onClose={() => setConversationOpen(false)}
          onClearHistory={() => assistant.clearConversationHistory()}
          onDeleteEntry={(id) => assistant.deleteConversationEntry(id)}
        />
      )}

      {/* Dedicated Voice Settings Slide-Over Panel */}
      {voicePanelOpen && (
        <VoiceSettingsPanel
          settings={snapshot.personalitySettings}
          isSpeakerMuted={snapshot.isSpeakerMuted}
          isSpeaking={isSpeakingNow}
          isLive={isLive}
          elevenLabsReady={snapshot.elevenLabsReady}
          elevenLabsError={snapshot.elevenLabsError}
          accentTextClass={accentTextClass}
          onChange={(partial) => assistant.setPersonalitySettings(partial)}
          onToggleSpeakerMute={() => assistant.toggleSpeakerMute()}
          onPreviewVoice={() => assistant.previewVoice()}
          onStopSpeaking={() => assistant.stopSpeaking()}
          onResetVoice={() => assistant.resetVoiceSettings()}
          onClose={() => setVoicePanelOpen(false)}
        />
      )}

      {/* Settings Slide-Over Panel */}
      {settingsMenuOpen && (
        <SettingsMenu
          settings={snapshot.personalitySettings}
          ambientMood={snapshot.ambientMood}
          conversationMode={snapshot.conversationMode}
          cameraPreset={cameraPreset}
          customModelName={customModelName}
          customModelError={customModelError}
          isLive={isLive}
          elevenLabsReady={snapshot.elevenLabsReady}
          elevenLabsError={snapshot.elevenLabsError}
          accentTextClass={accentTextClass}
          onChange={(partial) => assistant.setPersonalitySettings(partial)}
          onAmbientMoodChange={(mood) => assistant.setAmbientMood(mood)}
          onConversationModeChange={(mode) =>
            assistant.setConversationMode(mode)
          }
          onCameraPresetChange={(preset) => {
            setCameraPreset(preset);
            setResetCameraTrigger((n) => n + 1);
          }}
          onSelectCustomModel={handleSelectCustomModel}
          onClearCustomModel={handleClearCustomModel}
          onOpenLaptopBridge={() => {
            setSettingsMenuOpen(false);
            setActionsPanelOpen(true);
          }}
          onOpenVoiceSettings={() => {
            setSettingsMenuOpen(false);
            setVoicePanelOpen(true);
          }}
          onPreviewVoice={() => assistant.previewVoice()}
          onReset={() => assistant.resetPersonalitySettings()}
          onClose={() => setSettingsMenuOpen(false)}
        />
      )}

      {/* Laptop Bridge & Live Action Cards Slide-Over Drawer */}
      {actionsPanelOpen && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/45">
          <div
            className="flex-1"
            onClick={() => setActionsPanelOpen(false)}
            aria-hidden="true"
          />
          <aside
            aria-label="Laptop Bridge and Live Actions"
            className="flex h-full w-full max-w-md flex-col border-l border-white/12 bg-[#080b16]/96 p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
              <div className="flex items-center gap-2.5">
                <Laptop className={`h-5 w-5 ${accentTextClass}`} />
                <h2 className="text-base font-semibold text-white">
                  Laptop Control &amp; Actions
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActionsPanelOpen(false)}
                aria-label="Close panel"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex flex-1 flex-col gap-5 overflow-y-auto pr-1">
              <section className="rounded-2xl border border-white/10 bg-[#0d1222] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                      Laptop Companion Bridge
                    </p>
                    <p className="mt-1 text-sm font-medium text-white">
                      {snapshot.laptopBridgeStatus === 'connected' &&
                      snapshot.laptopInfo
                        ? `Connected · ${snapshot.laptopInfo.hostname} (${snapshot.laptopInfo.platform})${snapshot.laptopInfo.version ? ` · v${snapshot.laptopInfo.version}` : ''}`
                        : snapshot.laptopBridgeStatus === 'checking'
                          ? 'Checking local agent...'
                          : 'Disconnected · 127.0.0.1:3847'}
                    </p>
                  </div>
                  <span
                    className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${
                      snapshot.laptopBridgeStatus === 'connected'
                        ? 'bg-emerald-400'
                        : snapshot.laptopBridgeStatus === 'checking'
                          ? 'bg-amber-400'
                          : 'bg-slate-600'
                    }`}
                    aria-hidden="true"
                  />
                </div>

                {snapshot.laptopBridgeStatus === 'connected' &&
                  snapshot.laptopInfo &&
                  !snapshot.laptopInfo.capabilities?.includes('run_workflow') && (
                    <p className="mt-2 rounded-lg border border-amber-400/30 bg-amber-950/35 px-2.5 py-2 text-[11px] text-amber-200">
                      Connected agent is older than v3.0. Download the new Agent (.mjs) below and restart it to unlock Keyboard, Mouse, Brightness, Screenshot &amp; Workflow Automation.
                    </p>
                  )}

                <p className="mt-2 text-xs leading-relaxed text-slate-400">
                  Run the lightweight Node.js agent v3.0 on your laptop (127.0.0.1:3847).
                  Say or type automation commands like &ldquo;Notepad kholke hello likho&rdquo;, &ldquo;Screenshot lo&rdquo;, &ldquo;Brightness 60% karo&rdquo;, or &ldquo;Coding mode chalu karo&rdquo;.
                </p>

                {snapshot.laptopBridgeStatus !== 'connected' &&
                  snapshot.laptopBridgeError && (
                    <div
                      role="status"
                      className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-950/35 px-3 py-2.5 text-xs leading-relaxed text-amber-100"
                    >
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                      <div className="min-w-0 flex-1">
                        <p className="break-words">{snapshot.laptopBridgeError}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-3">
                          {typeof window !== 'undefined' &&
                            window.self !== window.top && (
                              <a
                                href={window.location.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-semibold text-cyan-300 underline underline-offset-2 hover:text-cyan-200"
                              >
                                <span>Open in Standalone Tab</span>
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          <a
                            href="http://127.0.0.1:3847/health"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-amber-300 underline underline-offset-2 hover:text-amber-200"
                          >
                            <span>Test 127.0.0.1:3847/health</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      </div>
                    </div>
                  )}

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void assistant.checkLaptopBridge()}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-3.5 text-xs font-medium text-slate-200 transition-colors hover:border-white/25 hover:bg-white/[0.1] whitespace-nowrap shrink-0"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${
                        snapshot.laptopBridgeStatus === 'checking'
                          ? 'animate-spin'
                          : ''
                      }`}
                    />
                    <span>Check Connection</span>
                  </button>

                  <a
                    href="/api/laptop-agent/download"
                    download="myra-laptop-agent.mjs"
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-3.5 text-xs font-medium text-cyan-200 transition-colors hover:bg-cyan-500/25 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Agent (.mjs)</span>
                  </a>

                  <a
                    href="/api/laptop-agent/download-bat"
                    download="myra-start-windows.bat"
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3.5 text-xs font-medium text-emerald-200 transition-colors hover:bg-emerald-500/25 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Windows (.bat)</span>
                  </a>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#050711] px-3 py-2">
                  <code className="font-mono-tabular truncate text-[11px] text-slate-300">
                    cd $env:USERPROFILE\Downloads; node myra-laptop-agent.mjs
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyAgentCommand()}
                    aria-label="Copy Windows PowerShell command"
                    className="flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
                  >
                    {copiedAgentCmd ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>

                <div className="mt-3 border-t border-white/10 pt-3">
                  <button
                    type="button"
                    onClick={() => setShowWindowsGuide((v) => !v)}
                    aria-expanded={showWindowsGuide}
                    className="flex w-full items-center justify-between text-left text-xs font-medium text-slate-300 transition-colors hover:text-white"
                  >
                    <span>Windows Setup Guide (127.0.0.1:3847)</span>
                    <span className="text-[11px] text-slate-400">
                      {showWindowsGuide ? 'Hide' : 'Show'}
                    </span>
                  </button>

                  {showWindowsGuide && (
                    <ol className="mt-2.5 list-decimal space-y-1.5 pl-4 text-[11px] leading-relaxed text-slate-400">
                      <li>
                        Install <span className="text-slate-200">Node.js 18+ LTS</span> on Windows if not installed.
                      </li>
                      <li>
                        Download <span className="text-slate-200">myra-laptop-agent.mjs</span> and <span className="text-slate-200">myra-start-windows.bat</span> into Downloads.
                      </li>
                      <li>
                        Double-click <span className="text-slate-200">myra-start-windows.bat</span> so it listens on <code className="text-cyan-300">127.0.0.1:3847</code>.
                      </li>
                      <li>
                        Tap <span className="text-slate-200">Check Connection</span> above. (If updating an older copy, re-download <span className="text-slate-200">Agent (.mjs)</span> and restart it for window minimize &amp; all-app search.)
                      </li>
                    </ol>
                  )}
                </div>
              </section>

              <section className="rounded-2xl border border-white/10 bg-[#0d1222] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
                      Live Laptop Screen
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      {snapshot.screenShareStatus === 'active'
                        ? isLive
                          ? `Streaming live frames${snapshot.screenShareResolution ? ` (${snapshot.screenShareResolution})` : ''}`
                          : 'Screen captured — connect voice to share'
                        : 'Share your screen or window live'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void assistant.toggleScreenShare()}
                    disabled={snapshot.screenShareStatus === 'starting'}
                    className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      snapshot.screenShareStatus === 'active'
                        ? 'border-rose-400/35 bg-rose-500/15 text-rose-100 hover:bg-rose-500/25'
                        : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-100 hover:bg-emerald-500/25'
                    }`}
                  >
                    {snapshot.screenShareStatus === 'active' ? (
                      <>
                        <MonitorOff className="h-3.5 w-3.5" />
                        <span>Stop Sharing</span>
                      </>
                    ) : (
                      <>
                        <Monitor className="h-3.5 w-3.5" />
                        <span>Share Screen</span>
                      </>
                    )}
                  </button>
                </div>

                {snapshot.screenShareStatus === 'active' && (
                  <div className="mt-3 overflow-hidden rounded-xl border border-emerald-400/25 bg-black">
                    <video
                      ref={panelScreenPreviewRef}
                      muted
                      playsInline
                      autoPlay
                      className="aspect-video w-full object-contain"
                    />
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-white/10 bg-[#0d1222] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
                      Live Camera Vision
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      {snapshot.cameraStatus === 'active'
                        ? isLive
                          ? `Streaming camera live${snapshot.cameraResolution ? ` (${snapshot.cameraResolution})` : ''}`
                          : `Camera live${snapshot.cameraResolution ? ` (${snapshot.cameraResolution})` : ''} — active for chat & voice`
                        : 'Connect webcam for live visual vision'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {snapshot.cameraStatus === 'active' && (
                      <button
                        type="button"
                        onClick={() => void assistant.switchCameraFacing()}
                        aria-label="Flip camera"
                        className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-white/15 bg-white/[0.05] px-2.5 text-slate-200 hover:bg-white/[0.1]"
                      >
                        <SwitchCamera className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void assistant.toggleCamera()}
                      disabled={snapshot.cameraStatus === 'starting'}
                      className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        snapshot.cameraStatus === 'active'
                          ? 'border-rose-400/35 bg-rose-500/15 text-rose-100 hover:bg-rose-500/25'
                          : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-100 hover:bg-emerald-500/25'
                      }`}
                    >
                      {snapshot.cameraStatus === 'active' ? (
                        <>
                          <VideoOff className="h-3.5 w-3.5" />
                          <span>Stop Cam</span>
                        </>
                      ) : (
                        <>
                          <Video className="h-3.5 w-3.5" />
                          <span>Connect Cam</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {snapshot.cameraStatus === 'active' && (
                  <div className="mt-3 overflow-hidden rounded-xl border border-emerald-400/25 bg-black">
                    <video
                      ref={panelCameraPreviewRef}
                      muted
                      playsInline
                      autoPlay
                      className={`aspect-video w-full object-cover ${
                        snapshot.cameraFacingMode === 'user' ? '-scale-x-100' : ''
                      }`}
                    />
                  </div>
                )}
              </section>

              {pendingConfirm && (
                <section
                  role="alertdialog"
                  aria-label="Confirm laptop action"
                  className="rounded-2xl border border-cyan-400/40 bg-cyan-950/35 p-4"
                >
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold tracking-wider text-cyan-200 uppercase">
                        Confirm Laptop Action
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-100">
                        {pendingConfirm.description}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      disabled={snapshot.laptopActionBusy}
                      onClick={() => void handleConfirmAndRun()}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-cyan-400/45 bg-cyan-500/20 px-4 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/30 disabled:opacity-50"
                    >
                      {snapshot.laptopActionBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Check className="h-3.5 w-3.5" />
                      )}
                      <span>Confirm &amp; Run</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingConfirm(null)}
                      className="inline-flex min-h-[42px] items-center rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-xs text-slate-300 hover:bg-white/[0.08]"
                    >
                      Cancel
                    </button>
                  </div>
                </section>
              )}

              {snapshot.laptopActionFeedback && (
                <div
                  role="status"
                  className={`flex items-start justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                    snapshot.laptopActionFeedback.ok
                      ? 'border-emerald-500/35 bg-emerald-950/35 text-emerald-100'
                      : 'border-rose-500/35 bg-rose-950/35 text-rose-100'
                  }`}
                >
                  <p className="leading-relaxed break-words">
                    {snapshot.laptopActionFeedback.message}
                  </p>
                  <button
                    type="button"
                    onClick={() => assistant.clearLaptopActionFeedback()}
                    aria-label="Dismiss action result"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg opacity-75 hover:bg-white/10 hover:opacity-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <section className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#0d1222] p-4">
                <p className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                  Laptop Controls
                </p>

                <div className="rounded-xl border border-white/10 bg-[#050711] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Cpu className="h-4 w-4 text-cyan-300" />
                      <span className="text-xs font-medium text-white">
                        System Information
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={snapshot.laptopActionBusy}
                      onClick={requestSystemInfoConfirm}
                      className="inline-flex min-h-[38px] items-center rounded-lg border border-white/15 bg-white/[0.06] px-3 text-xs font-medium text-slate-100 hover:bg-white/[0.12]"
                    >
                      Fetch Info
                    </button>
                  </div>
                  {snapshot.laptopSystemInfo && (
                    <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-white/10 pt-2.5 text-xs">
                      <div>
                        <dt className="text-[11px] text-slate-500">Hostname</dt>
                        <dd className="font-mono-tabular truncate text-slate-200">
                          {snapshot.laptopSystemInfo.hostname}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-slate-500">CPU</dt>
                        <dd className="font-mono-tabular text-cyan-200">
                          {snapshot.sceneTelemetry.cpuLabel} ({snapshot.laptopSystemInfo.cpuCount} cores)
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-slate-500">RAM</dt>
                        <dd className="font-mono-tabular text-slate-200">
                          {snapshot.laptopSystemInfo.freeRamGb} /{' '}
                          {snapshot.laptopSystemInfo.totalRamGb} GB free
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-slate-500">Battery</dt>
                        <dd className="font-mono-tabular text-emerald-200">
                          {snapshot.sceneTelemetry.batteryPercent !== null
                            ? `${snapshot.sceneTelemetry.batteryPercent}%${snapshot.sceneTelemetry.isCharging ? ' (Charging)' : ''}`
                            : 'AC / N/A'}
                        </dd>
                      </div>
                    </dl>
                  )}
                </div>

                <div className="rounded-xl border border-white/10 bg-[#050711] p-3">
                  <label
                    htmlFor="myra-laptop-app-input"
                    className="block text-xs font-medium text-white"
                  >
                    Open Any Application
                  </label>
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      id="myra-laptop-app-input"
                      type="text"
                      value={appNameInput}
                      onChange={(e) => setAppNameInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && appNameInput.trim()) {
                          runQuickOpenApp(appNameInput);
                        }
                      }}
                      placeholder="chrome, notepad, vscode, word, telegram..."
                      className="min-h-[40px] w-full min-w-0 rounded-lg border border-white/15 bg-[#0B0E15] px-3 text-xs text-white focus:border-cyan-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={snapshot.laptopActionBusy || !appNameInput.trim()}
                      onClick={() => runQuickOpenApp(appNameInput)}
                      className="min-h-[40px] shrink-0 rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-3 text-xs font-medium text-cyan-100 hover:bg-cyan-500/25 disabled:opacity-50"
                    >
                      Open App
                    </button>
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {[
                      { label: 'Chrome', value: 'chrome' },
                      { label: 'Notepad', value: 'notepad' },
                      { label: 'VS Code', value: 'vscode' },
                      { label: 'Explorer', value: 'explorer' },
                      { label: 'Calc', value: 'calculator' },
                      { label: 'Word', value: 'word' },
                      { label: 'Excel', value: 'excel' },
                      { label: 'Spotify', value: 'spotify' },
                    ].map((quick) => (
                      <button
                        key={quick.value}
                        type="button"
                        disabled={snapshot.laptopActionBusy}
                        onClick={() => runQuickOpenApp(quick.value)}
                        className="rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-cyan-400/35 hover:bg-cyan-500/15 hover:text-cyan-100 disabled:opacity-50"
                      >
                        {quick.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#050711] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="myra-window-target-input"
                      className="text-xs font-medium text-white"
                    >
                      Window Controls (Minimize / Maximize)
                    </label>
                  </div>
                  <input
                    id="myra-window-target-input"
                    type="text"
                    value={windowTargetInput}
                    onChange={(e) => setWindowTargetInput(e.target.value)}
                    placeholder="Optional app name (e.g. chrome, notepad) — blank = active"
                    className="mt-2 min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0B0E15] px-3 text-xs text-white focus:border-cyan-400 focus:outline-none"
                  />
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      disabled={snapshot.laptopActionBusy}
                      onClick={() => runWindowControl('minimize')}
                      className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 text-xs text-slate-200 hover:bg-white/[0.1] disabled:opacity-50"
                    >
                      <Minimize2 className="h-3 w-3" />
                      <span>Minimize</span>
                    </button>
                    <button
                      type="button"
                      disabled={snapshot.laptopActionBusy}
                      onClick={() => runWindowControl('minimize_all')}
                      className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg border border-cyan-400/25 bg-cyan-500/10 px-2 text-xs text-cyan-100 hover:bg-cyan-500/20 disabled:opacity-50"
                    >
                      <Minimize2 className="h-3 w-3" />
                      <span>Min All</span>
                    </button>
                    <button
                      type="button"
                      disabled={snapshot.laptopActionBusy}
                      onClick={() => runWindowControl('maximize')}
                      className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 text-xs text-slate-200 hover:bg-white/[0.1] disabled:opacity-50"
                    >
                      <Maximize2 className="h-3 w-3" />
                      <span>Maximize</span>
                    </button>
                    <button
                      type="button"
                      disabled={snapshot.laptopActionBusy}
                      onClick={() => runWindowControl('restore')}
                      className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 text-xs text-slate-200 hover:bg-white/[0.1] disabled:opacity-50"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Restore</span>
                    </button>
                    <button
                      type="button"
                      disabled={snapshot.laptopActionBusy}
                      onClick={() => runWindowControl('close_app')}
                      className="col-span-2 inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg border border-rose-400/25 bg-rose-500/10 px-2 text-xs text-rose-100 hover:bg-rose-500/20 disabled:opacity-50"
                    >
                      <X className="h-3 w-3" />
                      <span>Close App</span>
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#050711] p-3">
                  <label
                    htmlFor="myra-laptop-url-input"
                    className="block text-xs font-medium text-white"
                  >
                    Open URL in Browser
                  </label>
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      id="myra-laptop-url-input"
                      type="url"
                      value={openUrlInput}
                      onChange={(e) => setOpenUrlInput(e.target.value)}
                      placeholder="https://google.com"
                      className="min-h-[40px] w-full min-w-0 rounded-lg border border-white/15 bg-[#0B0E15] px-3 text-xs text-white focus:border-cyan-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={snapshot.laptopActionBusy || !openUrlInput.trim()}
                      onClick={requestOpenUrlConfirm}
                      className="min-h-[40px] shrink-0 rounded-lg border border-white/15 bg-white/[0.06] px-3 text-xs font-medium text-slate-100 hover:bg-white/[0.12]"
                    >
                      Open URL
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#050711] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-white">
                      YouTube &amp; WhatsApp
                    </span>
                    <button
                      type="button"
                      disabled={snapshot.laptopActionBusy}
                      onClick={requestOpenYouTubeConfirm}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/15 px-3 text-xs font-medium text-rose-100 hover:bg-rose-500/25"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>Open YouTube</span>
                    </button>
                  </div>
                  <div className="mt-3 space-y-2 border-t border-white/10 pt-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-emerald-200/90">
                        WhatsApp Quick Message (Voice, Chat, or Here)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setContactFormOpen((v) => !v);
                          setContactError(null);
                        }}
                        className="rounded-md border border-white/15 bg-white/[0.05] px-2 py-0.5 text-[11px] text-slate-200 hover:bg-white/[0.1]"
                      >
                        {contactFormOpen ? 'Close' : '+ Save Contact'}
                      </button>
                    </div>

                    {contactFormOpen && (
                      <div className="space-y-1.5 rounded-lg border border-emerald-400/25 bg-[#0B0E15] p-2">
                        <input
                          type="text"
                          value={newContactName}
                          onChange={(e) => setNewContactName(e.target.value)}
                          placeholder="Name (e.g. Rahul, Mom)"
                          className="min-h-[34px] w-full rounded-md border border-white/15 bg-[#050711] px-2.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
                        />
                        <div className="flex items-center gap-1.5">
                          <input
                            type="tel"
                            value={newContactPhone}
                            onChange={(e) => setNewContactPhone(e.target.value)}
                            placeholder="Phone w/ country code (9198...)"
                            className="min-h-[34px] w-full min-w-0 rounded-md border border-white/15 bg-[#050711] px-2.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={handleAddContact}
                            className="min-h-[34px] shrink-0 rounded-md border border-emerald-400/35 bg-emerald-500/20 px-2.5 text-[11px] font-medium text-emerald-100 hover:bg-emerald-500/30"
                          >
                            Save
                          </button>
                        </div>
                        {contactError && (
                          <p className="text-[11px] text-rose-300">{contactError}</p>
                        )}
                      </div>
                    )}

                    {snapshot.whatsappContacts.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {snapshot.whatsappContacts.map((c) => (
                          <div
                            key={c.id}
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-400/25 bg-emerald-500/10 pl-2 pr-1 py-0.5 text-[11px] text-emerald-100"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setWhatsappPhoneInput(c.name);
                                setWhatsappValidationError(null);
                              }}
                              title={`+${c.phone}`}
                              className="hover:text-white"
                            >
                              {c.name}
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove ${c.name}`}
                              onClick={() => assistant.removeWhatsAppContact(c.id)}
                              className="rounded p-0.5 text-emerald-200/70 hover:bg-white/10 hover:text-white"
                            >
                              <X className="h-2.5 w-2.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    <input
                      id="myra-wa-phone-input"
                      type="text"
                      value={whatsappPhoneInput}
                      onChange={(e) => {
                        setWhatsappPhoneInput(e.target.value);
                        if (whatsappValidationError) setWhatsappValidationError(null);
                      }}
                      placeholder="Contact name or phone (e.g. Rahul or 919876543210)"
                      className="min-h-[38px] w-full rounded-lg border border-white/15 bg-[#0B0E15] px-3 text-xs text-white focus:border-emerald-400 focus:outline-none"
                    />
                    <textarea
                      id="myra-wa-message-input"
                      rows={2}
                      value={whatsappMessageInput}
                      onChange={(e) => {
                        setWhatsappMessageInput(e.target.value);
                        if (whatsappValidationError) setWhatsappValidationError(null);
                      }}
                      placeholder="WhatsApp message..."
                      className="w-full rounded-lg border border-white/15 bg-[#0B0E15] px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none"
                    />
                    <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-300">
                      <input
                        type="checkbox"
                        checked={whatsappAutoSend}
                        onChange={(e) => setWhatsappAutoSend(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-white/25 bg-[#0B0E15] accent-emerald-400"
                      />
                      <span>Auto-send in WhatsApp Desktop (press Enter)</span>
                    </label>
                    {whatsappValidationError && (
                      <p className="text-[11px] text-rose-300">
                        {whatsappValidationError}
                      </p>
                    )}
                    <button
                      type="button"
                      disabled={snapshot.laptopActionBusy}
                      onClick={requestWhatsAppConfirm}
                      className="inline-flex min-h-[38px] w-full items-center justify-center gap-2 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-3 text-xs font-medium text-emerald-100 hover:bg-emerald-500/25"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>
                        {whatsappAutoSend ? 'Send on WhatsApp' : 'Open in WhatsApp'}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#050711] p-3">
                  <p className="text-xs font-medium text-white">Media Controls</p>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => requestMediaConfirm('play_pause', 'Play / Pause')}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] text-xs text-slate-200 hover:bg-white/[0.1]"
                    >
                      <Play className="h-3 w-3" />
                      <span>Play</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => requestMediaConfirm('volume_down', 'Volume Down')}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] text-xs text-slate-200 hover:bg-white/[0.1]"
                    >
                      <Volume1 className="h-3 w-3" />
                      <span>Vol -</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => requestMediaConfirm('volume_up', 'Volume Up')}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] text-xs text-slate-200 hover:bg-white/[0.1]"
                    >
                      <Volume2 className="h-3 w-3" />
                      <span>Vol +</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => requestMediaConfirm('mute', 'Mute')}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] text-xs text-slate-200 hover:bg-white/[0.1]"
                    >
                      <VolumeX className="h-3 w-3" />
                      <span>Mute</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => requestMediaConfirm('prev_track', 'Previous')}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] text-xs text-slate-200 hover:bg-white/[0.1]"
                    >
                      <SkipBack className="h-3 w-3" />
                      <span>Prev</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => requestMediaConfirm('next_track', 'Next')}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] text-xs text-slate-200 hover:bg-white/[0.1]"
                    >
                      <SkipForward className="h-3 w-3" />
                      <span>Next</span>
                    </button>
                  </div>
                </div>

                {/* 1-Click Automation Workflows & Custom Macro Builder */}
                <div className="rounded-xl border border-cyan-400/20 bg-[#050711] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Workflow className="h-4 w-4 text-cyan-300" />
                      <span className="text-xs font-semibold text-white">
                        1-Click Laptop Automations
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMacroBuilderOpen((v) => !v);
                        setMacroBuilderError(null);
                      }}
                      className="rounded-md border border-cyan-400/30 bg-cyan-500/15 px-2 py-0.5 text-[11px] font-medium text-cyan-100 hover:bg-cyan-500/25"
                    >
                      {macroBuilderOpen ? 'Close' : '+ New Macro'}
                    </button>
                  </div>

                  {macroBuilderOpen && (
                    <div className="mt-2.5 space-y-2 rounded-lg border border-cyan-400/25 bg-[#0B0E15] p-2.5">
                      <input
                        type="text"
                        value={macroNameInput}
                        onChange={(e) => setMacroNameInput(e.target.value)}
                        placeholder="Macro name (e.g. Study Setup)"
                        className="min-h-[34px] w-full rounded-md border border-white/15 bg-[#050711] px-2.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={macroAppInput}
                        onChange={(e) => setMacroAppInput(e.target.value)}
                        placeholder="Step 1 · Open app (optional, e.g. notepad, vscode)"
                        className="min-h-[34px] w-full rounded-md border border-white/15 bg-[#050711] px-2.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={macroUrlInput}
                        onChange={(e) => setMacroUrlInput(e.target.value)}
                        placeholder="Step 2 · Open URL (optional, e.g. youtube.com)"
                        className="min-h-[34px] w-full rounded-md border border-white/15 bg-[#050711] px-2.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={macroTextInput}
                        onChange={(e) => setMacroTextInput(e.target.value)}
                        placeholder="Step 3 · Type text (optional)"
                        className="min-h-[34px] w-full rounded-md border border-white/15 bg-[#050711] px-2.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                      />
                      {macroBuilderError && (
                        <p className="text-[11px] text-rose-300">
                          {macroBuilderError}
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={handleCreateCustomMacro}
                        className="inline-flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-md border border-cyan-400/35 bg-cyan-500/20 px-3 text-xs font-medium text-cyan-100 hover:bg-cyan-500/30"
                      >
                        <Zap className="h-3.5 w-3.5" />
                        <span>Save Automation Macro</span>
                      </button>
                    </div>
                  )}

                  <div className="mt-2.5 grid grid-cols-2 gap-2">
                    {snapshot.automationMacros.map((macro) => (
                      <div
                        key={macro.id}
                        className="group relative flex flex-col justify-between rounded-lg border border-white/10 bg-white/[0.03] p-2.5 transition-colors hover:border-cyan-400/35"
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span className="text-xs font-medium text-white">
                            {macro.name}
                          </span>
                          {!macro.builtin && (
                            <button
                              type="button"
                              aria-label={`Delete ${macro.name}`}
                              onClick={() => assistant.deleteAutomationMacro(macro.id)}
                              className="rounded p-0.5 text-slate-500 hover:bg-white/10 hover:text-rose-300"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                        <p className="mt-1 line-clamp-2 text-[10px] leading-snug text-slate-400">
                          {macro.description}
                        </p>
                        <button
                          type="button"
                          disabled={snapshot.laptopActionBusy}
                          onClick={() => void assistant.runAutomationMacro(macro.id)}
                          className="mt-2 inline-flex min-h-[30px] items-center justify-center gap-1 rounded-md border border-cyan-400/30 bg-cyan-500/15 px-2 text-[11px] font-medium text-cyan-100 hover:bg-cyan-500/25 disabled:opacity-50"
                        >
                          <Play className="h-3 w-3" />
                          <span>Run</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Keyboard Typing & Hotkey Automation */}
                <div className="rounded-xl border border-white/10 bg-[#050711] p-3">
                  <div className="flex items-center gap-2">
                    <Keyboard className="h-4 w-4 text-purple-300" />
                    <span className="text-xs font-medium text-white">
                      Keyboard Type &amp; Shortcut Keys
                    </span>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      type="text"
                      value={typeTextInput}
                      onChange={(e) => setTypeTextInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && typeTextInput.trim()) {
                          runQuickTypeText();
                        }
                      }}
                      placeholder="Type text into active laptop window..."
                      className="min-h-[38px] w-full min-w-0 rounded-lg border border-white/15 bg-[#0B0E15] px-3 text-xs text-white focus:border-purple-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={snapshot.laptopActionBusy || !typeTextInput.trim()}
                      onClick={runQuickTypeText}
                      className="min-h-[38px] shrink-0 rounded-lg border border-purple-400/35 bg-purple-500/15 px-3 text-xs font-medium text-purple-100 hover:bg-purple-500/25 disabled:opacity-50"
                    >
                      Type
                    </button>
                  </div>
                  <label className="mt-1.5 flex cursor-pointer items-center gap-2 text-[11px] text-slate-400">
                    <input
                      type="checkbox"
                      checked={typeEnterChecked}
                      onChange={(e) => setTypeEnterChecked(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-white/25 bg-[#0B0E15] accent-purple-400"
                    />
                    <span>Press Enter after typing</span>
                  </label>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {[
                      { label: 'Copy (Ctrl+C)', key: 'ctrl+c' },
                      { label: 'Paste (Ctrl+V)', key: 'ctrl+v' },
                      { label: 'Save (Ctrl+S)', key: 'ctrl+s' },
                      { label: 'Select All', key: 'ctrl+a' },
                      { label: 'Alt+Tab', key: 'alt+tab' },
                      { label: 'Desktop (Win+D)', key: 'win+d' },
                      { label: 'Enter', key: 'enter' },
                      { label: 'Esc', key: 'escape' },
                      { label: 'Fullscreen', key: 'f11' },
                    ].map((hk) => (
                      <button
                        key={hk.key}
                        type="button"
                        disabled={snapshot.laptopActionBusy}
                        onClick={() => runQuickHotkey(hk.key)}
                        className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-slate-200 hover:border-purple-400/35 hover:bg-purple-500/15 disabled:opacity-50"
                      >
                        {hk.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Display Brightness, Screenshot, Mouse & Power */}
                <div className="rounded-xl border border-white/10 bg-[#050711] p-3 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sun className="h-4 w-4 text-amber-300" />
                      <span className="text-xs font-medium text-white">
                        Brightness, Mouse &amp; Screenshot
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={snapshot.laptopActionBusy}
                      onClick={runTakeScreenshot}
                      className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-2.5 text-[11px] font-medium text-cyan-100 hover:bg-cyan-500/25 disabled:opacity-50"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      <span>Screenshot</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={snapshot.laptopActionBusy}
                      onClick={() => runQuickBrightness('down')}
                      className="min-h-[34px] rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-xs text-slate-200 hover:bg-white/[0.1] disabled:opacity-50"
                    >
                      Dim -
                    </button>
                    <input
                      type="range"
                      min={5}
                      max={100}
                      step={5}
                      value={brightnessInput}
                      aria-label="Laptop brightness level"
                      onChange={(e) => setBrightnessInput(Number(e.target.value))}
                      className="h-2 flex-1 cursor-pointer appearance-none rounded-full bg-white/15 accent-amber-400"
                    />
                    <button
                      type="button"
                      disabled={snapshot.laptopActionBusy}
                      onClick={() => runQuickBrightness('set', brightnessInput)}
                      className="min-h-[34px] rounded-lg border border-amber-400/30 bg-amber-500/15 px-2.5 text-[11px] font-medium text-amber-100 hover:bg-amber-500/25 disabled:opacity-50"
                    >
                      Set {brightnessInput}%
                    </button>
                    <button
                      type="button"
                      disabled={snapshot.laptopActionBusy}
                      onClick={() => runQuickBrightness('up')}
                      className="min-h-[34px] rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-xs text-slate-200 hover:bg-white/[0.1] disabled:opacity-50"
                    >
                      Bright +
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      disabled={snapshot.laptopActionBusy}
                      onClick={() => runQuickMouse('scroll_up')}
                      className="inline-flex min-h-[34px] items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-[11px] text-slate-200 hover:bg-white/[0.1] disabled:opacity-50"
                    >
                      Scroll Up
                    </button>
                    <button
                      type="button"
                      disabled={snapshot.laptopActionBusy}
                      onClick={() => runQuickMouse('scroll_down')}
                      className="inline-flex min-h-[34px] items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-[11px] text-slate-200 hover:bg-white/[0.1] disabled:opacity-50"
                    >
                      Scroll Down
                    </button>
                    <button
                      type="button"
                      disabled={snapshot.laptopActionBusy}
                      onClick={() => runQuickMouse('click')}
                      className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] text-[11px] text-slate-200 hover:bg-white/[0.1] disabled:opacity-50"
                    >
                      <MousePointerClick className="h-3 w-3" />
                      <span>Click</span>
                    </button>
                    <button
                      type="button"
                      disabled={snapshot.laptopActionBusy}
                      onClick={() => runQuickMouse('right_click')}
                      className="inline-flex min-h-[34px] items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-[11px] text-slate-200 hover:bg-white/[0.1] disabled:opacity-50"
                    >
                      Right Click
                    </button>
                  </div>

                  <div className="border-t border-white/10 pt-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
                      <Power className="h-3.5 w-3.5 text-rose-300" />
                      <span>Laptop Power &amp; Lock</span>
                    </div>
                    <div className="mt-2 grid grid-cols-4 gap-1.5">
                      <button
                        type="button"
                        disabled={snapshot.laptopActionBusy}
                        onClick={() => requestPowerConfirm('lock', 'Lock Screen')}
                        className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] text-[11px] text-slate-200 hover:bg-white/[0.1] disabled:opacity-50"
                      >
                        <Lock className="h-3 w-3" />
                        <span>Lock</span>
                      </button>
                      <button
                        type="button"
                        disabled={snapshot.laptopActionBusy}
                        onClick={() => requestPowerConfirm('sleep', 'Sleep Laptop')}
                        className="inline-flex min-h-[34px] items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-[11px] text-slate-200 hover:bg-white/[0.1] disabled:opacity-50"
                      >
                        Sleep
                      </button>
                      <button
                        type="button"
                        disabled={snapshot.laptopActionBusy}
                        onClick={() =>
                          requestPowerConfirm('restart', 'Restart Laptop')
                        }
                        className="inline-flex min-h-[34px] items-center justify-center rounded-lg border border-amber-400/25 bg-amber-500/10 text-[11px] text-amber-100 hover:bg-amber-500/20 disabled:opacity-50"
                      >
                        Restart
                      </button>
                      <button
                        type="button"
                        disabled={snapshot.laptopActionBusy}
                        onClick={() =>
                          requestPowerConfirm('shutdown', 'Shutdown Laptop')
                        }
                        className="inline-flex min-h-[34px] items-center justify-center rounded-lg border border-rose-400/25 bg-rose-500/10 text-[11px] text-rose-100 hover:bg-rose-500/20 disabled:opacity-50"
                      >
                        Shutdown
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              <section className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                    Active Voice Actions
                  </p>
                  {snapshot.actionCards.length > 0 && (
                    <button
                      type="button"
                      onClick={() => assistant.clearActionCards()}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2 text-xs text-slate-400 hover:bg-white/5 hover:text-white"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Clear</span>
                    </button>
                  )}
                </div>

                {snapshot.actionCards.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/10 p-5 text-center text-xs text-slate-500">
                    Ask MYRA to play a song on YouTube, draft a WhatsApp/SMS
                    message, search the web, or open an app.
                  </div>
                ) : (
                  snapshot.actionCards.map((card, cardIdx) => {
                    const isFirstYoutube =
                      card.kind === 'youtube' &&
                      Boolean(card.embedVideoId) &&
                      snapshot.actionCards.findIndex(
                        (c) => c.kind === 'youtube' && Boolean(c.embedVideoId)
                      ) === cardIdx;

                    return (
                      <div
                        key={card.id}
                        className="rounded-2xl border border-white/10 bg-[#0d1222] p-4"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-start gap-2.5">
                            {card.kind === 'youtube' ? (
                              <Play className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                            ) : card.kind === 'whatsapp' ? (
                              <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                            ) : card.kind === 'sms' ? (
                              <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
                            ) : card.kind === 'search' ? (
                              <Globe className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
                            ) : (
                              <Laptop className="mt-0.5 h-4 w-4 shrink-0 text-violet-400" />
                            )}
                            <div className="min-w-0">
                              <h3 className="truncate text-sm font-medium text-white">
                                {card.title}
                              </h3>
                              {card.subtitle && (
                                <p className="mt-1 text-xs text-slate-400">
                                  {card.subtitle}
                                </p>
                              )}
                              {card.whatsappMessage && (
                                <p className="mt-1.5 rounded-lg border border-white/10 bg-[#050711] px-2.5 py-1.5 text-xs text-slate-200 break-words">
                                  {card.whatsappMessage}
                                </p>
                              )}
                              {card.actionError && (
                                <p className="mt-1.5 text-xs text-rose-300 break-words">
                                  {card.actionError}
                                </p>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => assistant.dismissActionCard(card.id)}
                            aria-label="Dismiss card"
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {card.pendingLaptopAction && (
                          <div className="mt-3 flex flex-col gap-2 rounded-xl border border-cyan-400/25 bg-cyan-950/25 p-3">
                            <p className="text-xs text-cyan-100">
                              {card.pendingLaptopAction.description}
                            </p>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={snapshot.laptopActionBusy}
                                onClick={() =>
                                  void assistant.runConfirmedLaptopAction(
                                    card.pendingLaptopAction!.action,
                                    card.pendingLaptopAction!.payload,
                                    card.id
                                  )
                                }
                                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/20 px-3 text-xs font-semibold text-cyan-100"
                              >
                                <Check className="h-3.5 w-3.5" />
                                <span>Confirm &amp; Run</span>
                              </button>
                            </div>
                          </div>
                        )}

                        {card.kind === 'youtube' && card.embedVideoId && (
                          <div className="mt-3 overflow-hidden rounded-xl border border-white/10 bg-black aspect-video">
                            <iframe
                              ref={isFirstYoutube ? youtubeIframeRef : undefined}
                              src={`https://www.youtube.com/embed/${card.embedVideoId}?autoplay=${
                                card.autoPlayEmbed !== false ? 1 : 0
                              }&enablejsapi=1`}
                              title={card.title}
                              allow="autoplay; encrypted-media; picture-in-picture"
                              allowFullScreen
                              className="h-full w-full"
                            />
                          </div>
                        )}

                        {card.url && (
                          <div className="mt-3">
                            <a
                              href={card.url}
                              target={card.kind === 'sms' ? undefined : '_blank'}
                              rel={
                                card.kind === 'sms'
                                  ? undefined
                                  : 'noopener noreferrer'
                              }
                              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-3.5 text-xs font-medium text-slate-200 hover:bg-white/[0.1]"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              <span>Open Link</span>
                            </a>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </section>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
