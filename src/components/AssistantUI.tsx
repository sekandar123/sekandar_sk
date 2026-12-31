import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { authorizedFetch as fetch } from '../services/DeviceAuthService';
import {
  normalizeNetworkError,
  parseJsonResponse,
  safeParseJsonBody,
} from '../utils/safeFetchJson';
import {
  AlertCircle,
  AppWindow,
  ArrowUp,
  AudioLines,
  Camera,
  Check,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  FileText,
  Folder,
  Globe,
  Hand,
  HardDrive,
  Keyboard,
  Laptop,
  LayoutGrid,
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
  Moon,
  MousePointerClick,
  OctagonAlert,
  Phone,
  PhoneOff,
  Play,
  Power,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Square,
  Sun,
  SwitchCamera,
  Terminal,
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
} from 'lucide-react';
import { HAND_CONNECTIONS } from '../services/HandGestureEngine';
import { MyraAssistant } from '../services/MyraAssistant';
import type {
  AmbientMood,
  AssistantSnapshot,
  AssistantState,
  AutomationWorkflowStep,
  CameraPreset,
  IncomingWhatsAppEvent,
  PendingLaptopAction,
  PersonalWhatsAppSnapshot,
  PhoneCallSnapshot,
  PreferredLanguage,
} from '../types/assistant';
import {
  Avatar1DStage,
  type CameraZoomRequest,
  type CharacterTurnRequest,
} from './Avatar1DStage';
import { ConversationPanel } from './ConversationPanel';
import { DualControlPanel } from './DualControlPanel';
import { GoogleMapsModal } from './GoogleMapsModal';
import { MemoryDashboardModal } from './MemoryDashboardModal';
import { MobileConnectModal } from './MobileConnectModal';
import { MyraBrowserModal } from './MyraBrowserModal';
import { PersonalWhatsAppModal } from './PersonalWhatsAppModal';
import { PhoneCallDrawer } from './PhoneCallDrawer';
import { RightControlSidebar } from './RightControlSidebar';
import { SettingsMenu } from './SettingsMenu';
import { ThreeDAnimationStage } from './ThreeDAnimationStage';
import { VoiceSettingsPanel } from './VoiceSettingsPanel';
import { VSCodeStudioModal } from './VSCodeStudioModal';
import {
  LiveScreenRgbGlow,
  loadRgbLightingSettings,
  saveRgbLightingSettings,
  type RgbLightingSettings,
} from './LiveScreenRgbGlow';
import { RgbLightingControls } from './RgbLightingControls';
import { AgentCommPanel } from './AgentCommPanel';
import { AgentIntroSequence } from './AgentIntroSequence';
import { AgentWorkspaceView } from './AgentWorkspaceView';
import { AgentPersonalWorkspaceShell } from './workspace-modules/AgentPersonalWorkspaceShell';
import {
  AGENT_ORDER,
  AGENT_REGISTRY,
  type MultiAgentSnapshot,
} from '../types/agents';
import { memoryService } from '../services/MemoryService';
import {
  ClapDetector,
  type ClapDetectorSnapshot,
  type ClapSensitivity,
} from '../services/ClapDetector';
import { MyraHoloStageOverlay } from './MyraHoloStageOverlay';
import { MyraWakeSleepOverlay } from './MyraWakeSleepOverlay';
import {
  MyraStatusTranscriptHud,
  type MyraLifecycleState,
} from './MyraStatusTranscriptHud';
import { MyraBootSequence } from './MyraBootSequence';
import {
  CommandCentreShell,
  type CommandNavKey,
} from './CommandCentreShell';
import type { AgentId } from '../types/agents';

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

const REMIX_STARTER_PROMPTS = [
  'Remix a sleek futuristic personal AI studio website with glassmorphism showcase cards, interactive theme switcher, live waveform visualizer, and responsive navigation.',
  'Remix an ultra-clean SaaS creative workspace dashboard with modular KPI tiles, interactive charts, command palette modal, and dark glass surfaces.',
  'Remix an atmospheric audio & 3D motion portfolio with animated hero typography, filterable project grid, and interactive project preview drawer.',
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
  silenceRequested: boolean,
  voiceLockBlocked: boolean,
  awaitingMyraFirstTurn?: boolean
): { label: string; dotClass: string } {
  if (isThinking) {
    return { label: 'Thinking', dotClass: 'bg-purple-400' };
  }
  switch (state) {
    case 'connecting':
      return { label: 'Connecting', dotClass: 'bg-amber-400' };
    case 'listening':
      if (awaitingMyraFirstTurn) {
        return { label: 'MYRA Speaking First', dotClass: 'bg-emerald-400' };
      }
      if (isMuted) return { label: 'Mic Muted', dotClass: 'bg-amber-400' };
      if (voiceLockBlocked) {
        return { label: 'Other Voice Ignored', dotClass: 'bg-amber-400' };
      }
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
  const [phonePanelOpen, setPhonePanelOpen] = useState(false);
  const [browserModalOpen, setBrowserModalOpen] = useState(false);
  const [browserRequestedUrl, setBrowserRequestedUrl] = useState<string | null>(
    null
  );
  const [mobileModalOpen, setMobileModalOpen] = useState(false);
  const [memoryModalOpen, setMemoryModalOpen] = useState(false);
  const [vsCodeModalOpen, setVsCodeModalOpen] = useState(false);
  const [mapsModalOpen, setMapsModalOpen] = useState(false);
  const [dualControlPanelOpen, setDualControlPanelOpen] = useState(false);
  const [agentCommOpen, setAgentCommOpen] = useState(false);
  const [myraWorkspaceOpen, setMyraWorkspaceOpen] = useState(false);
  const [agentSnap, setAgentSnap] = useState<MultiAgentSnapshot>(() =>
    assistant.getAgentOrchestrator().getSnapshot()
  );
  useEffect(() => {
    if (agentSnap.activeAgent !== 'myra' && myraWorkspaceOpen) {
      setMyraWorkspaceOpen(false);
    }
  }, [agentSnap.activeAgent, myraWorkspaceOpen]);

  // ── Cinematic Boot Sequence & Command Centre State ──
  const [bootDone, setBootDone] = useState(false);
  const [centerView, setCenterView] = useState<'orb' | 'avatar'>('orb');
  const [commandMode, setCommandMode] = useState<'voice' | 'chat'>('voice');
  const [activeNav, setActiveNav] = useState<CommandNavKey>('overview');

  // ── Double-Clap Wake / Standby Sleep Mode State ──
  const [isSleeping, setIsSleeping] = useState(false);
  const [wakePulseId, setWakePulseId] = useState(0);
  const [isWakingPulse, setIsWakingPulse] = useState(false);
  const [interruptedPulse, setInterruptedPulse] = useState(false);
  const [clapWindowMs, setClapWindowMs] = useState(700);
  const [clapSensitivity, setClapSensitivity] = useState<ClapSensitivity>('balanced');
  const [clapSnap, setClapSnap] = useState<ClapDetectorSnapshot>({
    enabled: false,
    listening: false,
    permission: 'idle',
    clapProgress: 0,
    error: null,
    lastClapAt: null,
  });
  const clapDetectorRef = useRef<ClapDetector | null>(null);
  const wakePulseTimerRef = useRef<number | null>(null);
  const isSleepingRef = useRef(isSleeping);
  const snapshotRef = useRef(snapshot);
  const agentSnapRef = useRef(agentSnap);
  isSleepingRef.current = isSleeping;
  snapshotRef.current = snapshot;
  agentSnapRef.current = agentSnap;

  // Flash explicit INTERRUPTED state briefly whenever owner interrupts MYRA mid-speech
  useEffect(() => {
    if (!snapshot.lastInterruptedAt) return;
    setInterruptedPulse(true);
    const t = window.setTimeout(() => setInterruptedPulse(false), 1400);
    return () => window.clearTimeout(t);
  }, [snapshot.lastInterruptedAt]);

  const handleChangeClapWindow = useCallback((maxMs: number) => {
    setClapWindowMs(maxMs);
    clapDetectorRef.current?.setDoubleClapWindow(180, maxMs);
  }, []);

  const handleChangeClapSensitivity = useCallback((level: ClapSensitivity) => {
    setClapSensitivity(level);
    clapDetectorRef.current?.setSensitivity(level);
  }, []);

  const triggerWakeMyra = useCallback(async () => {
    setIsSleeping(false);
    setWakePulseId((n) => n + 1);
    setIsWakingPulse(true);
    if (wakePulseTimerRef.current !== null) {
      window.clearTimeout(wakePulseTimerRef.current);
    }
    wakePulseTimerRef.current = window.setTimeout(() => {
      setIsWakingPulse(false);
    }, 1150);

    if (agentSnapRef.current.activeAgent !== 'myra') {
      await assistant
        .getAgentOrchestrator()
        .return_to_myra({ speak: false, immediateSwitch: true });
    }
    if (snapshotRef.current.state === 'idle') {
      void assistant.connect({ skipOpeningGreeting: true });
    }
    void assistant.playWakeGreeting();
  }, [assistant]);

  const triggerSleepMyra = useCallback(() => {
    setIsSleeping(true);
    setIsWakingPulse(false);
    assistant.stopSpeaking();
    void assistant.disconnect();
  }, [assistant]);

  const handleToggleClapWake = useCallback(() => {
    const detector = clapDetectorRef.current;
    if (!detector) return;
    if (detector.getSnapshot().enabled) {
      detector.disable();
    } else {
      void detector.enable();
    }
  }, []);

  const handleSelectCommandAgent = useCallback(
    (id: AgentId) => {
      if (id === 'myra') {
        if (agentSnapRef.current.activeAgent !== 'myra') {
          void assistant
            .getAgentOrchestrator()
            .return_to_myra({ speak: true, immediateSwitch: true });
        } else {
          setMyraWorkspaceOpen(false);
          setActiveNav('overview');
        }
        return;
      }
      void assistant.getAgentOrchestrator().call_agent(id, {
        isUserInitiated: true,
        speak: true,
        immediateSwitch: true,
      });
    },
    [assistant]
  );

  const handleCommandNav = useCallback(
    (key: CommandNavKey) => {
      setActiveNav(key);
      if (key === 'overview') {
        assistant.setStageMode('avatar');
        setBrowserModalOpen(false);
        setVsCodeModalOpen(false);
        setMemoryModalOpen(false);
        setSettingsMenuOpen(false);
        setMyraWorkspaceOpen(false);
        setConversationOpen(false);
      } else if (key === 'browser') {
        setBrowserModalOpen(true);
      } else if (key === 'studio3d') {
        assistant.setStageMode('3d_studio');
      } else if (key === 'coding') {
        setVsCodeModalOpen(true);
      } else if (key === 'camera') {
        void assistant.toggleCamera();
      } else if (key === 'memory') {
        setMemoryModalOpen(true);
      } else if (key === 'files') {
        setMyraWorkspaceOpen(true);
      } else if (key === 'settings') {
        setSettingsMenuOpen(true);
      }
    },
    [assistant]
  );

  const handleSendCommandText = useCallback(
    (text: string) => {
      void assistant.sendTextMessage(text);
    },
    [assistant]
  );

  const handleToggleCommandMic = useCallback(() => {
    if (snapshotRef.current.state === 'idle') {
      void assistant.connect();
    } else {
      assistant.toggleMute();
    }
  }, [assistant]);

  const handleChangeCommandMode = useCallback((mode: 'voice' | 'chat') => {
    setCommandMode(mode);
    if (mode === 'chat') {
      setConversationOpen(true);
    } else {
      setConversationOpen(false);
    }
  }, []);

  useEffect(() => {
    const detector = new ClapDetector({
      isSuppressed: () =>
        snapshotRef.current.state === 'speaking' ||
        agentSnapRef.current.speakingAgent !== null,
      onStateChange: (next) => setClapSnap(next),
      onDoubleClap: () => {
        if (isSleepingRef.current || snapshotRef.current.state === 'idle') {
          void triggerWakeMyra();
        } else {
          triggerSleepMyra();
        }
      },
    });
    detector.setDoubleClapWindow(180, 700);
    detector.setSensitivity('balanced');
    clapDetectorRef.current = detector;
    return () => {
      if (wakePulseTimerRef.current !== null) {
        window.clearTimeout(wakePulseTimerRef.current);
        wakePulseTimerRef.current = null;
      }
      detector.destroy();
      clapDetectorRef.current = null;
    };
  }, [triggerWakeMyra, triggerSleepMyra]);
  const [memoryCount, setMemoryCount] = useState<number>(
    () => memoryService.getMemories().length
  );
  const [rgbSettings, setRgbSettings] = useState<RgbLightingSettings>(() =>
    loadRgbLightingSettings()
  );
  const updateRgbSettings = useCallback(
    (partial: Partial<RgbLightingSettings>) => {
      setRgbSettings((prev) => {
        const next = { ...prev, ...partial };
        saveRgbLightingSettings(next);
        return next;
      });
    },
    []
  );
  const [whatsappModalOpen, setWhatsappModalOpen] = useState(false);
  const [whatsappSnapshot, setWhatsappSnapshot] =
    useState<PersonalWhatsAppSnapshot>({
      phase: 'disconnected',
      qrDataUrl: null,
      profileName: null,
      phoneFormatted: null,
      lastError: null,
      autoReplyEnabled: true,
      chats: [],
    });
  const [volumePopoverOpen, setVolumePopoverOpen] = useState(false);
  const [phoneActionBusy, setPhoneActionBusy] = useState(false);
  const [phoneActionError, setPhoneActionError] = useState<string | null>(null);
  const [phoneEndedDismissed, setPhoneEndedDismissed] = useState(false);
  const [phoneSnapshot, setPhoneSnapshot] = useState<PhoneCallSnapshot>({
    configured: false,
    missingConfigKeys: [],
    hasGeminiKey: true,
    hasElevenLabsKey: false,
    hasWebhookSecret: false,
    voiceId: 'sTuFDs5r9KT8f6JSiJbq',
    subdomain: 'api.in.exotel.com',
    virtualNumberMasked: null,
    verifiedNumberMasked: null,
    phase: 'idle',
    direction: null,
    callSid: null,
    streamSid: null,
    startedAt: null,
    connectedAt: null,
    endedAt: null,
    endReason: null,
    lastError: null,
    transcript: [],
  });
  const [hudHidden, setHudHidden] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [vsCodeRemixPrompt, setVsCodeRemixPrompt] = useState<string | null>(
    null
  );
  const [remixCycleIndex, setRemixCycleIndex] = useState(0);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('portrait');
  const [resetCameraTrigger, setResetCameraTrigger] = useState(0);
  const [zoomRequest, setZoomRequest] = useState<CameraZoomRequest | null>(null);
  const [turnRequest, setTurnRequest] = useState<CharacterTurnRequest | null>(null);
  const [characterYawDeg, setCharacterYawDeg] = useState(0);
  const [characterAutoSpin, setCharacterAutoSpin] = useState(false);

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

  // Laptop Full Access v4.0 Interactive Panels
  const [remoteScreenDataUrl, setRemoteScreenDataUrl] = useState<string | null>(null);
  const [remoteScreenLive, setRemoteScreenLive] = useState(false);
  const [remoteScreenBusy, setRemoteScreenBusy] = useState(false);
  const [remoteScreenError, setRemoteScreenError] = useState<string | null>(null);
  const [floatingScreenExpanded, setFloatingScreenExpanded] = useState(false);
  const [laptopFilesPath, setLaptopFilesPath] = useState<string>('');
  const [laptopFilesParent, setLaptopFilesParent] = useState<string | null>(null);
  const [laptopFiles, setLaptopFiles] = useState<
    Array<{ name: string; path: string; isDir: boolean; sizeBytes: number }>
  >([]);
  const [laptopFilesBusy, setLaptopFilesBusy] = useState(false);
  const [laptopFilesError, setLaptopFilesError] = useState<string | null>(null);
  const [laptopFilePreview, setLaptopFilePreview] = useState<{
    path: string;
    content: string;
    truncated?: boolean;
  } | null>(null);
  const [laptopProcesses, setLaptopProcesses] = useState<
    Array<{ pid: number; name: string; title: string }>
  >([]);
  const [laptopProcessesBusy, setLaptopProcessesBusy] = useState(false);
  const [laptopProcessesError, setLaptopProcessesError] = useState<string | null>(null);
  const [shellCmdInput, setShellCmdInput] = useState('whoami');
  const [shellOutput, setShellOutput] = useState<{
    stdout: string;
    stderr: string;
    exitCode: number;
  } | null>(null);
  const [shellBusy, setShellBusy] = useState(false);
  const [shellError, setShellError] = useState<string | null>(null);

  const pendingWaDraftRef = useRef<{
    targetLabel: string;
    message: string;
    waUrl?: string;
    autoSend: boolean;
  } | null>(null);
  const lastSeenCardIdRef = useRef<string | null>(null);
  const lastBrowserReqIdRef = useRef<number>(0);
  const lastVsCodeReqIdRef = useRef<number>(0);
  const lastMapsReqIdRef = useRef<number>(0);
  const youtubeIframeRef = useRef<HTMLIFrameElement | null>(null);
  const floatingScreenPreviewRef = useRef<HTMLVideoElement | null>(null);
  const panelScreenPreviewRef = useRef<HTMLVideoElement | null>(null);
  const floatingCameraPreviewRef = useRef<HTMLVideoElement | null>(null);
  const floatingCameraCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const panelCameraPreviewRef = useRef<HTMLVideoElement | null>(null);
  const eqBarRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const voiceOrbRingRef = useRef<HTMLDivElement | null>(null);
  const voiceOrbCoreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const unsubscribe = assistant.subscribe(setSnapshot);
    const unsubMem = memoryService.subscribe((memSnap) => {
      setMemoryCount(memSnap.memories.length);
    });
    const unsubAgents = assistant
      .getAgentOrchestrator()
      .subscribe(setAgentSnap);
    return () => {
      unsubscribe();
      unsubMem();
      unsubAgents();
      void assistant.destroy();
    };
  }, [assistant]);

  const refreshPhoneStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/phone/status');
      if (!res.ok) return;
      const data = await safeParseJsonBody<PhoneCallSnapshot & { ok?: boolean }>(res);
      if (!data) return;
      setPhoneSnapshot((prev) => ({
        ...prev,
        ...data,
        endpoints: data.endpoints ?? prev.endpoints,
      }));
    } catch {
      // Ignore transient offline status fetch error
    }
  }, []);

  useEffect(() => {
    let active = true;
    let reconnectTimer: number | null = null;
    let ws: WebSocket | null = null;

    void refreshPhoneStatus();

    const connectPhoneEvents = () => {
      if (!active) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${proto}//${window.location.host}/ws/phone-events`);
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            snapshot?: PhoneCallSnapshot;
          };
          if (msg.type === 'phoneStatus' && msg.snapshot) {
            const incoming = msg.snapshot;
            if (incoming.phase !== 'ended') {
              setPhoneEndedDismissed(false);
            }
            setPhoneSnapshot((prev) => ({
              ...incoming,
              endpoints: prev.endpoints ?? incoming.endpoints,
            }));
          }
        } catch {
          // Ignore malformed WS message
        }
      };
      ws.onclose = () => {
        if (!active) return;
        reconnectTimer = window.setTimeout(connectPhoneEvents, 4000);
      };
    };

    connectPhoneEvents();

    return () => {
      active = false;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
    };
  }, [refreshPhoneStatus]);

  const refreshWhatsappStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/whatsapp/status');
      if (!res.ok) return;
      const data = await safeParseJsonBody<PersonalWhatsAppSnapshot & { ok?: boolean }>(res);
      if (data) {
        setWhatsappSnapshot(data);
      }
    } catch {
      // Ignore offline fetch error
    }
  }, []);

  useEffect(() => {
    let active = true;
    let reconnectTimer: number | null = null;
    let ws: WebSocket | null = null;

    void refreshWhatsappStatus();

    const connectWhatsAppEvents = () => {
      if (!active) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${proto}//${window.location.host}/ws/whatsapp-events`);
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            snapshot?: PersonalWhatsAppSnapshot;
            event?: IncomingWhatsAppEvent;
          };
          if (msg.type === 'whatsappState' && msg.snapshot) {
            setWhatsappSnapshot(msg.snapshot);
          } else if (msg.type === 'whatsappIncomingResolved' && msg.event) {
            assistant.handleIncomingWhatsAppEvent(msg.event);
          }
        } catch {
          // Ignore malformed event
        }
      };
      ws.onclose = () => {
        if (!active) return;
        reconnectTimer = window.setTimeout(connectWhatsAppEvents, 4000);
      };
    };

    connectWhatsAppEvents();

    return () => {
      active = false;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
    };
  }, [refreshWhatsappStatus]);

  useEffect(() => {
    const req = snapshot.browserOpenRequest;
    if (!req || req.id === lastBrowserReqIdRef.current) return;
    lastBrowserReqIdRef.current = req.id;
    if (req.url) setBrowserRequestedUrl(req.url);
    setBrowserModalOpen(true);
  }, [snapshot.browserOpenRequest]);

  useEffect(() => {
    const req = snapshot.vsCodeOpenRequest;
    if (!req || req.id === lastVsCodeReqIdRef.current) return;
    lastVsCodeReqIdRef.current = req.id;
    setVsCodeModalOpen(true);
  }, [snapshot.vsCodeOpenRequest]);

  useEffect(() => {
    const req = snapshot.mapsOpenRequest;
    if (!req || req.id === lastMapsReqIdRef.current) return;
    lastMapsReqIdRef.current = req.id;
    setMapsModalOpen(true);
  }, [snapshot.mapsOpenRequest]);

  useEffect(() => {
    assistant.setGoogleMapsOpen(mapsModalOpen);
  }, [assistant, mapsModalOpen]);

  const captureRemoteScreen = useCallback(async () => {
    setRemoteScreenBusy(true);
    setRemoteScreenError(null);
    const res = await assistant.executeLaptopBridgeDirect('capture_screen', {});
    setRemoteScreenBusy(false);
    if (!res.ok || !res.data?.imageDataUrl) {
      setRemoteScreenError(
        res.error || 'Download Agent v5.0 (.mjs) to enable live laptop screen view.'
      );
      setRemoteScreenLive(false);
      assistant.setRemoteScreenFrame(null);
      return;
    }
    const dataUrl = String(res.data.imageDataUrl);
    setRemoteScreenDataUrl(dataUrl);
    assistant.setRemoteScreenFrame(dataUrl);
  }, [assistant]);

  useEffect(() => {
    if (!remoteScreenLive) {
      assistant.setRemoteScreenFrame(null);
      return;
    }
    let active = true;
    const id = window.setInterval(() => {
      if (active) void captureRemoteScreen();
    }, 1800);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [assistant, remoteScreenLive, captureRemoteScreen]);

  const handleRemoteScreenClick = async (
    e: React.MouseEvent<HTMLImageElement>,
    button: 'left' | 'right'
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const xPct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const yPct = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const res = await assistant.executeLaptopBridgeDirect('mouse_move_click', {
      xPct,
      yPct,
      button,
    });
    if (!res.ok) {
      setRemoteScreenError(res.error || 'Remote click failed.');
    } else {
      window.setTimeout(() => void captureRemoteScreen(), 350);
    }
  };

  const loadLaptopFiles = async (dirPath: string) => {
    setLaptopFilesBusy(true);
    setLaptopFilesError(null);
    const action = dirPath === 'drives' ? 'list_drives' : 'list_files';
    const res = await assistant.executeLaptopBridgeDirect(action, { dirPath });
    setLaptopFilesBusy(false);
    if (!res.ok || !res.data) {
      setLaptopFilesError(
        res.error || 'Download Agent v5.0 (.mjs) to browse laptop drives & files.'
      );
      return;
    }
    setLaptopFilesPath(String(res.data.currentPath ?? dirPath));
    setLaptopFilesParent(
      typeof res.data.parentPath === 'string' ? res.data.parentPath : null
    );
    setLaptopFiles(
      Array.isArray(res.data.entries)
        ? (res.data.entries as Array<{
            name: string;
            path: string;
            isDir: boolean;
            sizeBytes: number;
          }>)
        : []
    );
  };

  const handleOpenLaptopPath = async (targetPath: string) => {
    const res = await assistant.executeLaptopBridgeDirect('open_path', { targetPath });
    if (!res.ok) {
      setLaptopFilesError(res.error || 'Could not open file.');
    }
  };

  const handleReadLaptopFile = async (filePath: string) => {
    setLaptopFilesBusy(true);
    setLaptopFilesError(null);
    const res = await assistant.executeLaptopBridgeDirect('read_file', { filePath });
    setLaptopFilesBusy(false);
    if (!res.ok || !res.data) {
      setLaptopFilesError(
        res.error || 'Could not read file preview (try Open instead).'
      );
      return;
    }
    setLaptopFilePreview({
      path: String(res.data.filePath ?? filePath),
      content: String(res.data.content ?? ''),
      truncated: Boolean(res.data.truncated),
    });
  };

  const loadLaptopProcesses = async () => {
    setLaptopProcessesBusy(true);
    setLaptopProcessesError(null);
    const res = await assistant.executeLaptopBridgeDirect('list_processes', {});
    setLaptopProcessesBusy(false);
    if (!res.ok || !res.data) {
      setLaptopProcessesError(
        res.error || 'Download Agent v5.0 (.mjs) to inspect open windows.'
      );
      return;
    }
    setLaptopProcesses(
      Array.isArray(res.data.processes)
        ? (res.data.processes as Array<{ pid: number; name: string; title: string }>)
        : []
    );
  };

  const handleKillLaptopProcess = async (pid: number, name: string) => {
    const ok = await assistant.runConfirmedLaptopAction('kill_process', { pid, name });
    if (ok) {
      window.setTimeout(() => void loadLaptopProcesses(), 450);
    }
  };

  const handleRunLaptopShell = async () => {
    const cmd = shellCmdInput.trim();
    if (!cmd) return;
    setShellBusy(true);
    setShellError(null);
    const res = await assistant.executeLaptopBridgeDirect('run_shell', { command: cmd });
    setShellBusy(false);
    if (!res.ok || !res.data) {
      setShellError(
        res.error || 'Command failed — ensure Laptop Agent v5.0 is running.'
      );
      return;
    }
    setShellOutput({
      stdout: String(res.data.stdout ?? ''),
      stderr: String(res.data.stderr ?? ''),
      exitCode: Number(res.data.exitCode ?? 0),
    });
  };

  const handleCallMeConfirmed = useCallback(async (): Promise<boolean> => {
    setPhoneActionBusy(true);
    setPhoneActionError(null);
    setPhoneEndedDismissed(false);
    try {
      const res = await fetch('/api/phone/call-me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ explicitConfirm: true }),
      });
      const data = await parseJsonResponse<
        PhoneCallSnapshot & { ok?: boolean; error?: string }
      >(res, 'Phone Call');
      setPhoneSnapshot((prev) => ({
        ...prev,
        ...data,
        endpoints: data.endpoints ?? prev.endpoints,
      }));
      if (data.ok === false) {
        setPhoneActionError(data.error || 'Could not initiate phone call.');
        return false;
      }
      return true;
    } catch (err) {
      setPhoneActionError(normalizeNetworkError(err, 'Phone Call'));
      return false;
    } finally {
      setPhoneActionBusy(false);
    }
  }, []);

  const handlePhoneHangup = useCallback(async (): Promise<void> => {
    setPhoneActionBusy(true);
    try {
      const res = await fetch('/api/phone/hangup', { method: 'POST' });
      const data = await parseJsonResponse<PhoneCallSnapshot & { ok?: boolean }>(
        res,
        'Phone Hangup'
      );
      setPhoneSnapshot((prev) => ({
        ...prev,
        ...data,
        endpoints: data.endpoints ?? prev.endpoints,
      }));
    } catch (err) {
      setPhoneActionError(normalizeNetworkError(err, 'Phone Hangup'));
    } finally {
      setPhoneActionBusy(false);
    }
  }, []);

  // Drive live animated listening / speaking equalizer bars + glowing circular voice visualizer
  useEffect(() => {
    let rafId = 0;
    const weights = [0.55, 0.9, 1.0, 0.85, 0.6];
    const updateEq = () => {
      const metrics = assistant.getVisualizerMetrics();
      const level =
        metrics.state === 'speaking'
          ? Math.max(0.22, metrics.outputEnergy)
          : metrics.state === 'listening'
            ? Math.max(0.18, metrics.inputEnergy * 1.45)
            : 0.12;
      const t = performance.now() / 160;
      for (let i = 0; i < 5; i++) {
        const bar = eqBarRefs.current[i];
        if (!bar) continue;
        const wave = 0.6 + 0.4 * Math.sin(t + i * 1.15);
        const h = Math.round(4 + level * weights[i] * wave * 14);
        bar.style.height = `${h}px`;
      }

      const ringEl = voiceOrbRingRef.current;
      const coreEl = voiceOrbCoreRef.current;
      if (ringEl && coreEl) {
        const clamped = Math.min(1, Math.max(0, level));
        const breathe = 0.5 + 0.5 * Math.sin(performance.now() / 420);
        const ringScale = 1 + clamped * 0.28 + breathe * 0.04;
        const glowBlur = Math.round(14 + clamped * 26);
        const glowAlpha = (0.34 + clamped * 0.5).toFixed(2);
        ringEl.style.transform = `scale(${ringScale.toFixed(3)})`;
        ringEl.style.boxShadow =
          metrics.state === 'speaking'
            ? `0 0 ${glowBlur}px rgba(168, 85, 247, ${glowAlpha}), 0 0 ${Math.round(glowBlur * 1.35)}px rgba(34, 211, 238, 0.35)`
            : `0 0 ${glowBlur}px rgba(139, 92, 246, ${glowAlpha})`;
        coreEl.style.transform = `scale(${(0.92 + clamped * 0.16).toFixed(3)})`;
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
    for (const videoEl of [
      floatingScreenPreviewRef.current,
      panelScreenPreviewRef.current,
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
    snapshot.screenShareStatus,
    actionsPanelOpen,
    hudHidden,
    floatingScreenExpanded,
  ]);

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
    if (
      snapshot.cameraStatus !== 'active' ||
      !snapshot.dualControl.gestureControlEnabled ||
      hudHidden
    ) {
      const c = floatingCameraCanvasRef.current;
      if (c) {
        c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
      }
      return;
    }
    const mirrored = snapshot.cameraFacingMode === 'user';
    return assistant.subscribeDualHands((frame) => {
      const canvas = floatingCameraCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      if (!frame.hands.length) return;

      const mapX = (x: number) => (mirrored ? (1 - x) * w : x * w);
      const mapY = (y: number) => y * h;
      const strokeColors = ['rgba(34, 211, 238, 0.92)', 'rgba(192, 132, 252, 0.92)'];
      const tipColors = ['#34d399', '#e879f9'];

      for (let hIdx = 0; hIdx < frame.hands.length; hIdx++) {
        const landmarks = frame.hands[hIdx].landmarks;
        if (!landmarks || landmarks.length < 21) continue;

        ctx.lineWidth = 1.6;
        ctx.strokeStyle = strokeColors[hIdx % strokeColors.length];
        ctx.beginPath();
        for (const [aIdx, bIdx] of HAND_CONNECTIONS) {
          const a = landmarks[aIdx];
          const b = landmarks[bIdx];
          if (!a || !b) continue;
          ctx.moveTo(mapX(a.x), mapY(a.y));
          ctx.lineTo(mapX(b.x), mapY(b.y));
        }
        ctx.stroke();

        for (let i = 0; i < landmarks.length; i++) {
          const pt = landmarks[i];
          ctx.beginPath();
          ctx.arc(mapX(pt.x), mapY(pt.y), 2.2, 0, Math.PI * 2);
          ctx.fillStyle = tipColors[hIdx % tipColors.length];
          ctx.fill();
        }
      }
    });
  }, [
    assistant,
    snapshot.cameraStatus,
    snapshot.cameraFacingMode,
    snapshot.dualControl.gestureControlEnabled,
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

  const getRgbAudioPulse = useCallback(() => {
    const f = assistant.getLipSyncFrame();
    return f.isSpeaking ? f.outputEnergy : f.inputEnergy;
  }, [assistant]);

  const accentTextClass = MOOD_ACCENTS[snapshot.ambientMood] ?? 'text-cyan-300';
  const stateMeta = getStateMeta(
    snapshot.state,
    snapshot.isMuted,
    snapshot.isThinking,
    snapshot.silenceRequested,
    false,
    snapshot.awaitingMyraFirstTurn
  );
  const isLive =
    snapshot.state === 'listening' ||
    (snapshot.state === 'speaking' && snapshot.connectionStatus === 'connected');
  const isSpeakingNow = snapshot.state === 'speaking';
  const liveScreenActive =
    snapshot.screenShareStatus === 'active' ||
    (remoteScreenLive && Boolean(remoteScreenDataUrl));
  const isTransitioning =
    snapshot.state === 'connecting' || snapshot.state === 'disconnecting';
  const anyDrawerOpen =
    conversationOpen ||
    settingsMenuOpen ||
    actionsPanelOpen ||
    voicePanelOpen ||
    phonePanelOpen ||
    dualControlPanelOpen ||
    browserModalOpen ||
    mobileModalOpen ||
    memoryModalOpen ||
    vsCodeModalOpen ||
    mapsModalOpen ||
    whatsappModalOpen ||
    agentCommOpen;

  const commandCentreActive =
    bootDone &&
    !isSleeping &&
    snapshot.stageMode === 'avatar' &&
    agentSnap.activeAgent === 'myra' &&
    !myraWorkspaceOpen &&
    !anyDrawerOpen;

  const laptopLinks = assistant.getLaptopDownloadLinks();

  const handleCopyAgentCommand = async (cmd = laptopLinks.psCommand) => {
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

  useEffect(() => {
    if (!pendingConfirm) {
      assistant.setPendingUiConfirmationHandlers({});
      return;
    }
    assistant.setPendingUiConfirmationHandlers({
      onConfirm: () => {
        void handleConfirmAndRun();
      },
      onCancel: () => {
        pendingWaDraftRef.current = null;
        setPendingConfirm(null);
      },
    });
    return () => {
      assistant.setPendingUiConfirmationHandlers({});
    };
  }, [assistant, pendingConfirm]);

  return (
    <div className="relative flex h-[100dvh] w-full flex-col justify-between overflow-hidden bg-[#050711] text-slate-100 select-none">
      {/* Stage Switcher: Hand-Controlled 3D Studio OR Original 1D MYRA Companion */}
      {snapshot.stageMode === '3d_studio' ? (
        <ThreeDAnimationStage
          modelPreset={snapshot.threeDModel}
          exploded={snapshot.threeDExploded}
          autoRotate={snapshot.threeDAutoRotate}
          ambientMood={snapshot.ambientMood}
          gestureEnabled={snapshot.dualControl.gestureControlEnabled}
          cameraActive={snapshot.cameraStatus === 'active'}
          cameraStatus={snapshot.cameraStatus}
          sidebarCollapsed={sidebarCollapsed}
          subscribeDualHands={(cb) => assistant.subscribeDualHands(cb)}
          onSelectModel={(model) => assistant.setThreeDModel(model)}
          onToggleExploded={() =>
            assistant.setThreeDExploded(!snapshot.threeDExploded)
          }
          onSetExploded={(exp) => assistant.setThreeDExploded(exp)}
          onToggleAutoRotate={() =>
            assistant.setThreeDAutoRotate(!snapshot.threeDAutoRotate)
          }
          onToggleHandControl={() =>
            void assistant.setGestureControlEnabled(
              !snapshot.dualControl.gestureControlEnabled
            )
          }
          onToggleCamera={() => void assistant.toggleCamera()}
          onBackToAvatar={() => assistant.setStageMode('avatar')}
          onGestureStateChange={(state) =>
            assistant.setParticleGestureState(state)
          }
          onParticleVoiceEvent={(evt) =>
            assistant.speakParticleFeedback(evt)
          }
        />
      ) : (
        <Avatar1DStage
          cameraPreset={cameraPreset}
          ambientMood={snapshot.ambientMood}
          resetCameraTrigger={resetCameraTrigger}
          zoomRequest={zoomRequest}
          turnRequest={turnRequest}
          drawerOffsetActive={anyDrawerOpen}
          getLipSyncFrame={getLipSyncFrame}
          eyesClosed={isSleeping}
          onYawChange={(yawDeg, autoSpin) => {
            setCharacterYawDeg(yawDeg);
            setCharacterAutoSpin(autoSpin);
          }}
        />
      )}

      {/* Futuristic holographic rings, drifting particles & live waveform framing MYRA's exact Avatar1DStage */}
      <MyraHoloStageOverlay
        assistant={assistant}
        state={snapshot.state}
        isMuted={snapshot.isMuted}
        isSleeping={isSleeping}
        isWaking={isWakingPulse}
        visible={
          snapshot.stageMode === 'avatar' &&
          agentSnap.activeAgent === 'myra' &&
          centerView === 'avatar'
        }
      />

      {/* Deep navy Command Centre atmosphere backdrop when viewing the 3D AI Brain/Orb */}
      {bootDone &&
        !isSleeping &&
        centerView === 'orb' &&
        snapshot.stageMode === 'avatar' &&
        agentSnap.activeAgent === 'myra' &&
        !myraWorkspaceOpen &&
        !anyDrawerOpen && (
          <div
            className="pointer-events-none fixed inset-0 z-[24] bg-[#020612]/94"
            style={{
              backgroundImage:
                'radial-gradient(circle at 50% 45%, rgba(14, 165, 233, 0.16) 0%, rgba(2, 6, 23, 0.92) 52%, #020510 100%), linear-gradient(rgba(56, 189, 248, 0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(56, 189, 248, 0.045) 1px, transparent 1px)',
              backgroundSize: '100% 100%, 44px 44px, 44px 44px',
            }}
            aria-hidden="true"
          />
        )}

      {/* GPU-composited RGB LED Ambient Lighting around all 4 edges when Live Screen is active */}
      <LiveScreenRgbGlow
        active={liveScreenActive}
        settings={rgbSettings}
        assistantState={snapshot.state}
        isThinking={snapshot.isThinking}
        getAudioPulse={getRgbAudioPulse}
      />

      {/* Top HUD (hidden while Command Centre shell is active to avoid duplicate bars) */}
      <header
        className={`pointer-events-none relative z-[25] mx-auto flex w-full max-w-6xl flex-wrap items-center justify-start gap-2 px-3 pt-2.5 sm:flex-nowrap sm:gap-2.5 sm:px-8 sm:pt-5 ${
          sidebarCollapsed ? 'sm:pr-20' : 'sm:pr-[252px]'
        } ${commandCentreActive ? 'hidden' : ''}`}
      >
        <div className="pointer-events-auto flex shrink-0 items-center gap-2.5 rounded-xl border border-white/10 bg-[#080b16]/92 px-3 py-1.5 shadow-lg sm:gap-3 sm:px-3.5 sm:py-2">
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
            <span className="text-xs font-semibold tracking-tight text-white sm:text-sm">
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

        {/* Keep right edge clear when sidebar is open */}
        <div className="pointer-events-auto flex items-center gap-1 rounded-xl border border-white/10 bg-[#080b16]/90 p-1 shadow-lg backdrop-blur-md">
          <div className="hidden items-center gap-1 md:flex" role="group" aria-label="AI Agents">
            {AGENT_ORDER.map((id) => {
              const def = AGENT_REGISTRY[id];
              const isActive = agentSnap.activeAgent === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isActive) return;
                    if (id === 'myra') {
                      void assistant
                        .getAgentOrchestrator()
                        .return_to_myra({ speak: true, immediateSwitch: true });
                    } else {
                      void assistant
                        .getAgentOrchestrator()
                        .call_agent(id, {
                          isUserInitiated: true,
                          speak: true,
                          immediateSwitch: true,
                        });
                    }
                  }}
                  className={`flex min-h-[30px] cursor-pointer touch-manipulation select-none items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
                    isActive
                      ? 'bg-white/14 text-white'
                      : 'text-slate-400 hover:bg-white/[0.06] hover:text-slate-200'
                  }`}
                  title={`Switch to ${def.name} (${def.role})`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      agentSnap.speakingAgent === id ? 'animate-ping' : ''
                    }`}
                    style={{ backgroundColor: def.theme.accentHex }}
                    aria-hidden="true"
                  />
                  <span>{def.name}</span>
                </button>
              );
            })}
          </div>
          {agentSnap.activeAgent === 'myra' && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setMyraWorkspaceOpen((v) => !v);
              }}
              aria-pressed={myraWorkspaceOpen}
              className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
                myraWorkspaceOpen
                  ? 'bg-violet-500/30 text-violet-100'
                  : 'text-violet-200 hover:bg-white/[0.08] hover:text-white'
              }`}
              title="Open MYRA Personal Workspace"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Workspace</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setAgentCommOpen((v) => !v)}
            className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              agentCommOpen
                ? 'bg-cyan-500/25 text-cyan-100'
                : 'text-cyan-200 hover:bg-white/[0.08] hover:text-white'
            }`}
            title="Open Agent Communication Panel"
          >
            <Radio className="h-3.5 w-3.5" />
            <span>Team</span>
            {agentSnap.activeAgent !== 'myra' && (
              <span
                className="text-[10px] md:hidden"
                style={{ color: AGENT_REGISTRY[agentSnap.activeAgent].theme.accentHex }}
              >
                {AGENT_REGISTRY[agentSnap.activeAgent].name}
              </span>
            )}
          </button>
        </div>
      </header>

      <RightControlSidebar
        collapsed={sidebarCollapsed}
        onToggleCollapsed={() => setSidebarCollapsed((v) => !v)}
        hudHidden={hudHidden}
        onToggleHudHidden={() => setHudHidden((v) => !v)}
        suppressedByOverlay={
          anyDrawerOpen ||
          myraWorkspaceOpen ||
          agentSnap.activeAgent !== 'myra' ||
          commandCentreActive
        }
        stageMode={snapshot.stageMode}
        cameraPreset={cameraPreset}
        characterYawDeg={characterYawDeg}
        characterAutoSpin={characterAutoSpin}
        threeDAutoRotate={snapshot.threeDAutoRotate}
        cameraStatus={snapshot.cameraStatus}
        screenShareStatus={snapshot.screenShareStatus}
        vsCodeOpen={vsCodeModalOpen}
        vsCodeGenerating={snapshot.vsCodeGenerating}
        mapsOpen={mapsModalOpen}
        browserOpen={browserModalOpen}
        whatsappOpen={whatsappModalOpen}
        whatsappPhase={whatsappSnapshot.phase}
        laptopPanelOpen={actionsPanelOpen}
        laptopBridgeStatus={snapshot.laptopBridgeStatus}
        actionCardsCount={snapshot.actionCards.length}
        mobileModalOpen={mobileModalOpen}
        memoryModalOpen={memoryModalOpen}
        memoryCount={memoryCount}
        phonePanelOpen={phonePanelOpen}
        phonePhase={phoneSnapshot.phase}
        phoneConfigured={phoneSnapshot.configured}
        dualControlOpen={dualControlPanelOpen}
        gestureControlEnabled={snapshot.dualControl.gestureControlEnabled}
        voiceControlEnabled={snapshot.dualControl.voiceControlEnabled}
        particleModeEnabled={snapshot.particleModeEnabled}
        voicePanelOpen={voicePanelOpen}
        settingsMenuOpen={settingsMenuOpen}
        onSelectCameraPreset={(preset) => {
          if (snapshot.stageMode === '3d_studio') {
            assistant.setStageMode('avatar');
          }
          setCameraPreset(preset);
          setResetCameraTrigger((n) => n + 1);
        }}
        onZoomIn={() => {
          if (snapshot.stageMode === '3d_studio') {
            assistant.setStageMode('avatar');
          }
          setZoomRequest((prev) => ({
            id: (prev?.id ?? 0) + 1,
            dir: 'in',
          }));
        }}
        onZoomOut={() => {
          if (snapshot.stageMode === '3d_studio') {
            assistant.setStageMode('avatar');
          }
          setZoomRequest((prev) => ({
            id: (prev?.id ?? 0) + 1,
            dir: 'out',
          }));
        }}
        onFaceFront={() => {
          if (snapshot.stageMode === '3d_studio') {
            assistant.setStageMode('avatar');
          }
          setTurnRequest((prev) => ({
            id: (prev?.id ?? 0) + 1,
            setDeg: 0,
          }));
        }}
        onTurnLeft={() => {
          if (snapshot.stageMode === '3d_studio') {
            assistant.setStageMode('avatar');
          }
          setTurnRequest((prev) => ({
            id: (prev?.id ?? 0) + 1,
            deltaDeg: -45,
          }));
        }}
        onTurnRight={() => {
          if (snapshot.stageMode === '3d_studio') {
            assistant.setStageMode('avatar');
          }
          setTurnRequest((prev) => ({
            id: (prev?.id ?? 0) + 1,
            deltaDeg: 45,
          }));
        }}
        onToggle360Rotation={() => {
          if (snapshot.stageMode === '3d_studio') {
            assistant.setThreeDAutoRotate(!snapshot.threeDAutoRotate);
          } else {
            setTurnRequest((prev) => ({
              id: (prev?.id ?? 0) + 1,
              toggleSpin: true,
            }));
          }
        }}
        onToggleDualVision={() => {
          if (
            snapshot.cameraStatus === 'active' &&
            snapshot.screenShareStatus === 'active'
          ) {
            assistant.stopCamera();
            assistant.stopScreenShare();
          } else {
            void assistant.startDualVision();
          }
        }}
        onToggleCamera={() => void assistant.toggleCamera()}
        onToggleScreenShare={() => void assistant.toggleScreenShare()}
        onToggle3DStudio={() => {
          if (snapshot.stageMode === '3d_studio') {
            assistant.setStageMode('avatar');
          } else {
            void assistant.enableThreeDWithHandControl();
          }
        }}
        onToggleParticles={() => {
          if (snapshot.stageMode === '3d_studio') {
            assistant.setStageMode('avatar');
          } else {
            void assistant.enableThreeDWithHandControl();
          }
        }}
        onOpenVsCode={() => {
          setConversationOpen(false);
          setSettingsMenuOpen(false);
          setVoicePanelOpen(false);
          setActionsPanelOpen(false);
          setPhonePanelOpen(false);
          setDualControlPanelOpen(false);
          setBrowserModalOpen(false);
          setWhatsappModalOpen(false);
          setMobileModalOpen(false);
          setMemoryModalOpen(false);
          setMapsModalOpen(false);
          setVolumePopoverOpen(false);
          setVsCodeRemixPrompt(null);
          setVsCodeModalOpen(true);
        }}
        onRemix={() => {
          setConversationOpen(false);
          setSettingsMenuOpen(false);
          setVoicePanelOpen(false);
          setActionsPanelOpen(false);
          setPhonePanelOpen(false);
          setDualControlPanelOpen(false);
          setBrowserModalOpen(false);
          setWhatsappModalOpen(false);
          setMobileModalOpen(false);
          setMemoryModalOpen(false);
          setMapsModalOpen(false);
          setVolumePopoverOpen(false);
          const nextRemix = snapshot.vsCodeProject
            ? `Remix "${snapshot.vsCodeProject.projectName}" (${snapshot.vsCodeProject.framework}) with a refreshed dark glassmorphism aesthetic, interactive motion accents, and responsive mobile polish.`
            : REMIX_STARTER_PROMPTS[
                remixCycleIndex % REMIX_STARTER_PROMPTS.length
              ];
          setRemixCycleIndex((n) => n + 1);
          setVsCodeRemixPrompt(nextRemix);
          setVsCodeModalOpen(true);
        }}
        onOpenDeviceConnect={() => {
          setConversationOpen(false);
          setSettingsMenuOpen(false);
          setVoicePanelOpen(false);
          setActionsPanelOpen(false);
          setPhonePanelOpen(false);
          setDualControlPanelOpen(false);
          setBrowserModalOpen(false);
          setWhatsappModalOpen(false);
          setMemoryModalOpen(false);
          setMapsModalOpen(false);
          setVsCodeModalOpen(false);
          setVolumePopoverOpen(false);
          setMobileModalOpen(true);
        }}
        onOpenMaps={() => {
          setConversationOpen(false);
          setSettingsMenuOpen(false);
          setVoicePanelOpen(false);
          setActionsPanelOpen(false);
          setPhonePanelOpen(false);
          setDualControlPanelOpen(false);
          setBrowserModalOpen(false);
          setWhatsappModalOpen(false);
          setMobileModalOpen(false);
          setMemoryModalOpen(false);
          setVsCodeModalOpen(false);
          setVolumePopoverOpen(false);
          setMapsModalOpen(true);
        }}
        onOpenBrowser={() => {
          setConversationOpen(false);
          setSettingsMenuOpen(false);
          setVoicePanelOpen(false);
          setActionsPanelOpen(false);
          setPhonePanelOpen(false);
          setDualControlPanelOpen(false);
          setWhatsappModalOpen(false);
          setMobileModalOpen(false);
          setMemoryModalOpen(false);
          setMapsModalOpen(false);
          setVsCodeModalOpen(false);
          setVolumePopoverOpen(false);
          setBrowserModalOpen(true);
        }}
        onOpenWhatsapp={() => {
          setConversationOpen(false);
          setSettingsMenuOpen(false);
          setVoicePanelOpen(false);
          setActionsPanelOpen(false);
          setPhonePanelOpen(false);
          setDualControlPanelOpen(false);
          setBrowserModalOpen(false);
          setMobileModalOpen(false);
          setMemoryModalOpen(false);
          setMapsModalOpen(false);
          setVsCodeModalOpen(false);
          setVolumePopoverOpen(false);
          setWhatsappModalOpen(true);
        }}
        onToggleLaptopBridge={() => {
          setConversationOpen(false);
          setSettingsMenuOpen(false);
          setVoicePanelOpen(false);
          setPhonePanelOpen(false);
          setDualControlPanelOpen(false);
          setMobileModalOpen(false);
          setMemoryModalOpen(false);
          setVolumePopoverOpen(false);
          setActionsPanelOpen((v) => !v);
        }}
        onToggleMemory={() => {
          setConversationOpen(false);
          setSettingsMenuOpen(false);
          setVoicePanelOpen(false);
          setActionsPanelOpen(false);
          setPhonePanelOpen(false);
          setDualControlPanelOpen(false);
          setBrowserModalOpen(false);
          setWhatsappModalOpen(false);
          setMobileModalOpen(false);
          setVolumePopoverOpen(false);
          setMemoryModalOpen((v) => !v);
        }}
        onTogglePhone={() => {
          setConversationOpen(false);
          setSettingsMenuOpen(false);
          setVoicePanelOpen(false);
          setActionsPanelOpen(false);
          setDualControlPanelOpen(false);
          setVolumePopoverOpen(false);
          setMobileModalOpen(false);
          setMemoryModalOpen(false);
          setPhonePanelOpen((v) => !v);
        }}
        onToggleDualControl={() => {
          setConversationOpen(false);
          setActionsPanelOpen(false);
          setVoicePanelOpen(false);
          setPhonePanelOpen(false);
          setVolumePopoverOpen(false);
          setMemoryModalOpen(false);
          setSettingsMenuOpen(false);
          setDualControlPanelOpen((v) => !v);
        }}
        onToggleVoiceSettings={() => {
          setConversationOpen(false);
          setActionsPanelOpen(false);
          setSettingsMenuOpen(false);
          setPhonePanelOpen(false);
          setDualControlPanelOpen(false);
          setVolumePopoverOpen(false);
          setMemoryModalOpen(false);
          setVoicePanelOpen((v) => !v);
        }}
        onToggleSettingsMenu={() => {
          setConversationOpen(false);
          setActionsPanelOpen(false);
          setVoicePanelOpen(false);
          setPhonePanelOpen(false);
          setVolumePopoverOpen(false);
          setMemoryModalOpen(false);
          setDualControlPanelOpen(false);
          setSettingsMenuOpen((v) => !v);
        }}
      />

      {/* Center Stage Overlay (Transient captions, phone status, timers, error alerts) */}
      <main className="pointer-events-none relative z-10 flex flex-1 flex-col items-center justify-end px-4 pb-2">
        {!hudHidden &&
          (phoneSnapshot.phase === 'connecting' ||
            phoneSnapshot.phase === 'ringing' ||
            phoneSnapshot.phase === 'connected' ||
            (phoneSnapshot.phase === 'ended' && !phoneEndedDismissed)) && (
            <div className="pointer-events-auto mb-3 flex items-center gap-3 rounded-xl border border-white/15 bg-[#080b16]/94 px-4 py-2 text-xs shadow-lg">
              <span
                className={`h-2 w-2 rounded-full ${
                  phoneSnapshot.phase === 'connected'
                    ? 'animate-pulse bg-emerald-400'
                    : phoneSnapshot.phase === 'ended'
                      ? 'bg-slate-400'
                      : 'animate-ping bg-amber-400'
                }`}
              />
              <span className="font-semibold text-white">
                Phone:{' '}
                {phoneSnapshot.phase === 'connecting'
                  ? 'Connecting'
                  : phoneSnapshot.phase === 'ringing'
                    ? 'Ringing'
                    : phoneSnapshot.phase === 'connected'
                      ? 'Connected'
                      : 'Ended'}
              </span>
              <button
                type="button"
                onClick={() => setPhonePanelOpen(true)}
                className="font-medium text-cyan-300 underline underline-offset-2 hover:text-cyan-200"
              >
                Open
              </button>
              {phoneSnapshot.phase === 'ended' ? (
                <button
                  type="button"
                  onClick={() => setPhoneEndedDismissed(true)}
                  aria-label="Dismiss phone call status"
                  className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={phoneActionBusy}
                  onClick={() => void handlePhoneHangup()}
                  className="rounded-lg border border-rose-400/40 bg-rose-500/20 px-2 py-0.5 text-[11px] font-medium text-rose-100 hover:bg-rose-500/30"
                >
                  End
                </button>
              )}
            </div>
          )}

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

        {!hudHidden &&
          !anyDrawerOpen &&
          !myraWorkspaceOpen &&
          (snapshot.screenShareStatus === 'active' ||
            snapshot.cameraStatus === 'active' ||
            (remoteScreenLive && Boolean(remoteScreenDataUrl))) && (
            <div
              className={`pointer-events-auto fixed bottom-24 z-20 flex flex-col items-end gap-2.5 transition-all duration-200 sm:bottom-28 ${
                sidebarCollapsed
                  ? 'right-4 sm:right-6'
                  : 'right-4 md:right-[252px]'
              }`}
            >
              {snapshot.screenShareStatus === 'active' && (
                <div
                  className={`overflow-hidden rounded-2xl border border-emerald-400/40 bg-[#080b16]/95 shadow-2xl transition-all ${
                    floatingScreenExpanded
                      ? 'w-[min(90vw,540px)]'
                      : 'w-44 sm:w-52'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 border-b border-white/10 px-2.5 py-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-emerald-400" />
                      <span className="truncate text-[10px] font-semibold tracking-wide text-emerald-200 uppercase">
                        Live Screen
                      </span>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          updateRgbSettings({ enabled: !rgbSettings.enabled })
                        }
                        aria-label={
                          rgbSettings.enabled
                            ? 'Turn off RGB screen lighting'
                            : 'Turn on RGB screen lighting'
                        }
                        title={
                          rgbSettings.enabled
                            ? 'RGB Lighting ON (click to turn off)'
                            : 'RGB Lighting OFF (click to turn on)'
                        }
                        className={`flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                          rgbSettings.enabled
                            ? 'bg-fuchsia-500/20 text-fuchsia-200 hover:bg-fuchsia-500/30'
                            : 'text-slate-400 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <Sparkles className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setFloatingScreenExpanded((v) => !v)}
                        aria-label={
                          floatingScreenExpanded
                            ? 'Minimize live screen preview'
                            : 'Expand live screen preview'
                        }
                        className="flex h-6 w-6 items-center justify-center rounded-md text-slate-300 hover:bg-white/10 hover:text-white"
                      >
                        {floatingScreenExpanded ? (
                          <Minimize2 className="h-3 w-3" />
                        ) : (
                          <Maximize2 className="h-3 w-3" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => assistant.stopScreenShare()}
                        aria-label="Stop live screen share"
                        className="flex h-6 w-6 items-center justify-center rounded-md text-slate-300 hover:bg-rose-500/25 hover:text-rose-200"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                  <video
                    ref={floatingScreenPreviewRef}
                    muted
                    playsInline
                    autoPlay
                    className="aspect-video w-full bg-black object-contain"
                  />
                </div>
              )}

              {snapshot.screenShareStatus !== 'active' &&
                remoteScreenLive &&
                remoteScreenDataUrl && (
                  <div
                    className={`overflow-hidden rounded-2xl border border-cyan-400/40 bg-[#080b16]/95 shadow-2xl transition-all ${
                      floatingScreenExpanded
                        ? 'w-[min(90vw,540px)]'
                        : 'w-44 sm:w-52'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 border-b border-white/10 px-2.5 py-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-cyan-400" />
                        <span className="truncate text-[10px] font-semibold tracking-wide text-cyan-200 uppercase">
                          Laptop Screen
                        </span>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setFloatingScreenExpanded((v) => !v)}
                          aria-label={
                            floatingScreenExpanded
                              ? 'Minimize laptop screen preview'
                              : 'Expand laptop screen preview'
                          }
                          className="flex h-6 w-6 items-center justify-center rounded-md text-slate-300 hover:bg-white/10 hover:text-white"
                        >
                          {floatingScreenExpanded ? (
                            <Minimize2 className="h-3 w-3" />
                          ) : (
                            <Maximize2 className="h-3 w-3" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRemoteScreenLive(false);
                            assistant.setRemoteScreenFrame(null);
                          }}
                          aria-label="Stop remote laptop live screen"
                          className="flex h-6 w-6 items-center justify-center rounded-md text-slate-300 hover:bg-rose-500/25 hover:text-rose-200"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                    <img
                      src={remoteScreenDataUrl}
                      alt="Live laptop screen"
                      onClick={(e) => void handleRemoteScreenClick(e, 'left')}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        void handleRemoteScreenClick(e, 'right');
                      }}
                      className="aspect-video w-full cursor-crosshair bg-black object-contain"
                    />
                  </div>
                )}

              {snapshot.cameraStatus === 'active' && (
                <div className="w-36 overflow-hidden rounded-2xl border border-emerald-400/40 bg-[#080b16]/95 shadow-2xl sm:w-44">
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
                  <div className="relative">
                    <video
                      ref={floatingCameraPreviewRef}
                      muted
                      playsInline
                      autoPlay
                      className={`aspect-video w-full bg-black object-cover ${
                        snapshot.cameraFacingMode === 'user' ? '-scale-x-100' : ''
                      }`}
                    />
                    <canvas
                      ref={floatingCameraCanvasRef}
                      width={320}
                      height={180}
                      className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                    />
                    {snapshot.dualControl.gestureControlEnabled &&
                      snapshot.dualControl.currentGesture !== 'none' && (
                        <div className="pointer-events-none absolute inset-x-1.5 bottom-1.5 rounded bg-[#070a15]/90 px-2 py-0.5 text-center text-[10px] font-semibold text-cyan-200">
                          {snapshot.dualControl.currentGestureLabel}
                        </div>
                      )}
                  </div>
                </div>
              )}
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

        {!hudHidden && snapshot.dualControl.pendingConfirmation && (
          <div
            role="alertdialog"
            aria-label="Action confirmation required"
            className="pointer-events-auto mb-2.5 flex w-full max-w-md flex-col gap-2.5 rounded-2xl border border-amber-400/55 bg-[#1b1507]/96 px-4 py-3 text-left shadow-xl"
          >
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold tracking-wider text-amber-200 uppercase">
                  Confirmation Required
                </p>
                <p className="mt-0.5 text-xs font-medium text-white">
                  {snapshot.dualControl.pendingConfirmation.description}
                </p>
                <p className="mt-0.5 text-[11px] text-amber-200/80">
                  Thumbs Up / &ldquo;Confirm&rdquo; to proceed · Thumbs Down /
                  &ldquo;Cancel&rdquo; to abort
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void assistant.confirmPendingDualAction()}
                className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-3 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/30"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Confirm</span>
              </button>
              <button
                type="button"
                onClick={() => assistant.cancelPendingDualAction()}
                className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-rose-400/45 bg-rose-500/15 px-3 text-xs font-semibold text-rose-100 hover:bg-rose-500/25"
              >
                <X className="h-3.5 w-3.5" />
                <span>Cancel</span>
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Bottom Control Dock (MYRA mode only; hidden while Command Centre shell is active) */}
      {!hudHidden && !myraWorkspaceOpen && !commandCentreActive && agentSnap.activeAgent === 'myra' && (
        <footer className="relative z-20 mx-auto mb-2.5 flex w-full max-w-3xl flex-col items-center gap-2 px-3 pb-[env(safe-area-inset-bottom)] sm:mb-5">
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

          <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-purple-500/25 bg-[#070614]/95 p-1.5 shadow-[0_0_40px_rgba(139,92,246,0.2)] sm:gap-2 sm:p-2">
            {/* Glowing Circular Voice Visualizer Orb */}
            <button
              type="button"
              disabled={isTransitioning}
              onClick={() => void assistant.toggleConnection()}
              aria-label={
                isLive
                  ? 'Voice visualizer — tap to end conversation'
                  : 'Voice visualizer — tap to start conversation'
              }
              title={isLive ? 'End Conversation' : 'Start Conversation'}
              className="relative flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full focus:outline-none disabled:cursor-wait"
            >
              <div
                ref={voiceOrbRingRef}
                aria-hidden="true"
                className={`absolute inset-1 rounded-full border transition-colors ${
                  isSpeakingNow
                    ? 'border-purple-400/80 bg-gradient-to-tr from-purple-600/35 via-fuchsia-500/25 to-cyan-400/35'
                    : isLive
                      ? 'border-violet-400/75 bg-gradient-to-tr from-violet-600/30 to-cyan-500/25'
                      : 'border-purple-500/45 bg-purple-950/50'
                }`}
              />
              <div
                ref={voiceOrbCoreRef}
                className={`relative flex h-7 w-7 items-center justify-center rounded-full border ${
                  isLive
                    ? 'border-purple-300/60 bg-[#0d0720] text-purple-200'
                    : 'border-purple-400/35 bg-[#090616] text-purple-300'
                }`}
              >
                {isTransitioning ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-purple-300" />
                ) : (
                  <AudioLines className="h-3.5 w-3.5" />
                )}
              </div>
            </button>

            {/* Primary Start / End Conversation Button */}
            <button
              type="button"
              disabled={isTransitioning}
              onClick={() => void assistant.toggleConnection()}
              aria-label={
                isLive
                  ? 'End conversation with MYRA'
                  : 'Start conversation with MYRA'
              }
              className={`flex min-h-[46px] items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap disabled:cursor-wait ${
                isLive
                  ? 'border-rose-400/50 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30'
                  : 'border-purple-400/55 bg-gradient-to-r from-purple-600/35 via-violet-500/30 to-cyan-500/25 text-white hover:from-purple-600/45 hover:to-cyan-500/35'
              }`}
            >
              {isTransitioning ? (
                <Loader2 className="h-4 w-4 animate-spin text-purple-300" />
              ) : isLive ? (
                <PhoneOff className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4 text-purple-300" />
              )}
              <span>
                {snapshot.state === 'connecting'
                  ? 'Connecting...'
                  : snapshot.state === 'disconnecting'
                    ? 'Ending...'
                    : isLive
                      ? (
                        <>
                          End<span className="hidden sm:inline"> Conversation</span>
                        </>
                      )
                      : (
                        <>
                          Start<span className="hidden sm:inline"> Conversation</span>
                        </>
                      )}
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

            {/* Double-Clap Wake Toggle Button */}
            <button
              type="button"
              onClick={handleToggleClapWake}
              aria-label={
                clapSnap.enabled
                  ? 'Disable double-clap wake'
                  : 'Enable double-clap wake'
              }
              aria-pressed={clapSnap.enabled}
              title={
                clapSnap.error
                  ? clapSnap.error
                  : clapSnap.enabled
                    ? 'Double-clap twice to wake or sleep MYRA (listening)'
                    : 'Turn on microphone double-clap activation & sleep'
              }
              className={`relative flex min-h-[46px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                clapSnap.enabled
                  ? 'border-sky-400/50 bg-sky-500/20 text-sky-100 hover:bg-sky-500/30'
                  : clapSnap.permission === 'denied'
                    ? 'border-amber-400/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                    : 'border-white/12 bg-white/[0.04] text-slate-300 hover:bg-white/[0.1] hover:text-white'
              }`}
            >
              <Hand
                className={`h-4 w-4 ${
                  clapSnap.enabled ? 'text-sky-300' : 'text-slate-300'
                }`}
              />
              <span className="hidden lg:inline">
                {clapSnap.enabled
                  ? clapSnap.clapProgress === 1
                    ? 'Clap 1/2'
                    : 'Clap On'
                  : 'Clap Wake'}
              </span>
            </button>

            {/* Standby Sleep Mode Button */}
            <button
              type="button"
              onClick={triggerSleepMyra}
              aria-label="Enter MYRA Standby Sleep Mode"
              title="Put MYRA into low-power standby mode"
              className="flex min-h-[46px] min-w-[46px] items-center justify-center rounded-xl border border-white/12 bg-white/[0.04] text-slate-300 transition-colors hover:bg-white/[0.1] hover:text-sky-200"
            >
              <Moon className="h-4 w-4" />
            </button>

            {/* Compact 1-tap Language Cycler on Mobile Screens */}
            <button
              type="button"
              onClick={() => {
                const idx = QUICK_LANGUAGES.findIndex(
                  (l) => l.id === snapshot.personalitySettings.preferredLanguage
                );
                const next =
                  QUICK_LANGUAGES[(idx + 1) % QUICK_LANGUAGES.length];
                assistant.setPersonalitySettings({
                  preferredLanguage: next.id,
                });
              }}
              aria-label="Switch voice language"
              className="flex min-h-[46px] min-w-[46px] items-center justify-center rounded-xl border border-white/12 bg-white/[0.04] px-2.5 text-xs font-medium text-cyan-200 transition-colors hover:bg-white/[0.1] whitespace-nowrap md:hidden"
            >
              {QUICK_LANGUAGES.find(
                (l) => l.id === snapshot.personalitySettings.preferredLanguage
              )?.short ?? 'Auto'}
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
                setPhonePanelOpen(false);
                setVolumePopoverOpen(false);
                setMemoryModalOpen(false);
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
                setPhonePanelOpen(false);
                setVolumePopoverOpen(false);
                setMemoryModalOpen(false);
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

            {/* Dual Gesture & Voice Control Panel Button */}
            <button
              type="button"
              onClick={() => {
                setConversationOpen(false);
                setActionsPanelOpen(false);
                setVoicePanelOpen(false);
                setPhonePanelOpen(false);
                setVolumePopoverOpen(false);
                setMemoryModalOpen(false);
                setSettingsMenuOpen(false);
                setDualControlPanelOpen((v) => !v);
              }}
              aria-label="Open dual gesture and voice controls"
              aria-expanded={dualControlPanelOpen}
              className={`relative flex min-h-[46px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                dualControlPanelOpen ||
                snapshot.dualControl.gestureControlEnabled ||
                snapshot.dualControl.voiceControlEnabled
                  ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100'
                  : 'border-white/12 bg-white/[0.04] text-slate-200 hover:bg-white/[0.1]'
              }`}
            >
              <Hand className="h-4 w-4 text-cyan-300" />
              <span className="hidden sm:inline">Controls</span>
              {(snapshot.dualControl.gestureControlEnabled ||
                snapshot.dualControl.voiceControlEnabled) && (
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full bg-emerald-400"
                />
              )}
            </button>

            {(snapshot.dualControl.gestureControlEnabled ||
              snapshot.dualControl.voiceControlEnabled) && (
              <button
                type="button"
                onClick={() => void assistant.triggerEmergencyStop()}
                aria-label="Emergency stop voice and gesture control"
                title="Emergency Stop"
                className="flex min-h-[46px] min-w-[46px] items-center justify-center rounded-xl border border-rose-500/50 bg-rose-600/20 text-rose-200 transition-colors hover:bg-rose-600/35"
              >
                <OctagonAlert className="h-4 w-4" />
              </button>
            )}

            {/* Settings Button */}
            <button
              type="button"
              onClick={() => {
                setConversationOpen(false);
                setActionsPanelOpen(false);
                setVoicePanelOpen(false);
                setPhonePanelOpen(false);
                setVolumePopoverOpen(false);
                setMemoryModalOpen(false);
                setDualControlPanelOpen(false);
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

      {/* Dual Hand Gesture & Voice Control Slide-Over Panel */}
      {dualControlPanelOpen && (
        <DualControlPanel
          assistant={assistant}
          snapshot={snapshot}
          accentTextClass={accentTextClass}
          onClose={() => setDualControlPanelOpen(false)}
        />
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
          elevenLabsStatus={snapshot.elevenLabsStatus}
          accentTextClass={accentTextClass}
          onChange={(partial) => assistant.setPersonalitySettings(partial)}
          onToggleSpeakerMute={() => assistant.toggleSpeakerMute()}
          onPreviewVoice={(lang) => assistant.previewVoice(lang)}
          onRefreshElevenLabs={() => assistant.refreshElevenLabsStatus()}
          onStopSpeaking={() => assistant.stopSpeaking()}
          onResetVoice={() => assistant.resetVoiceSettings()}
          onClose={() => setVoicePanelOpen(false)}
        />
      )}

      {/* Two-Way Exotel AI Phone Call Drawer */}
      {phonePanelOpen && (
        <PhoneCallDrawer
          snapshot={phoneSnapshot}
          busy={phoneActionBusy}
          actionError={phoneActionError}
          accentTextClass={accentTextClass}
          onRefresh={refreshPhoneStatus}
          onCallMeConfirmed={handleCallMeConfirmed}
          onHangup={handlePhoneHangup}
          onClearActionError={() => setPhoneActionError(null)}
          onClose={() => setPhonePanelOpen(false)}
        />
      )}

      {/* Settings Slide-Over Panel */}
      {settingsMenuOpen && (
        <SettingsMenu
          settings={snapshot.personalitySettings}
          ambientMood={snapshot.ambientMood}
          conversationMode={snapshot.conversationMode}
          cameraPreset={cameraPreset}
          isLive={isLive}
          elevenLabsReady={snapshot.elevenLabsReady}
          elevenLabsError={snapshot.elevenLabsError}
          elevenLabsStatus={snapshot.elevenLabsStatus}
          accentTextClass={accentTextClass}
          gestureControlEnabled={snapshot.dualControl.gestureControlEnabled}
          voiceControlEnabled={snapshot.dualControl.voiceControlEnabled}
          cameraActive={snapshot.cameraStatus === 'active'}
          stageMode={snapshot.stageMode}
          laptopConnected={snapshot.laptopBridgeStatus === 'connected'}
          memoryCount={memoryCount}
          rgbSettings={rgbSettings}
          liveScreenActive={liveScreenActive}
          onChange={(partial) => assistant.setPersonalitySettings(partial)}
          onRgbSettingsChange={updateRgbSettings}
          onAmbientMoodChange={(mood) => assistant.setAmbientMood(mood)}
          onConversationModeChange={(mode) =>
            assistant.setConversationMode(mode)
          }
          onCameraPresetChange={(preset) => {
            setCameraPreset(preset);
            setResetCameraTrigger((n) => n + 1);
          }}
          onToggleGestureControl={() =>
            void assistant.setGestureControlEnabled(
              !snapshot.dualControl.gestureControlEnabled
            )
          }
          onToggleVoiceControl={() =>
            assistant.setVoiceControlEnabled(
              !snapshot.dualControl.voiceControlEnabled
            )
          }
          onToggleCamera={() => void assistant.toggleCamera()}
          onOpenDualControl={() => {
            setSettingsMenuOpen(false);
            setDualControlPanelOpen(true);
          }}
          onOpen3DStudio={() => {
            setSettingsMenuOpen(false);
            if (snapshot.stageMode === '3d_studio') {
              assistant.setStageMode('avatar');
            } else {
              void assistant.enableThreeDWithHandControl();
            }
          }}
          onOpenGoogleMaps={() => {
            setSettingsMenuOpen(false);
            setMapsModalOpen(true);
          }}
          onOpenVsCodeStudio={() => {
            setSettingsMenuOpen(false);
            setVsCodeModalOpen(true);
          }}
          onOpenWhatsapp={() => {
            setSettingsMenuOpen(false);
            setWhatsappModalOpen(true);
          }}
          onOpenPhone={() => {
            setSettingsMenuOpen(false);
            setPhonePanelOpen(true);
          }}
          onOpenLaptopBridge={() => {
            setSettingsMenuOpen(false);
            setMemoryModalOpen(false);
            setActionsPanelOpen(true);
          }}
          onOpenMemoryDashboard={() => {
            setSettingsMenuOpen(false);
            setActionsPanelOpen(false);
            setMemoryModalOpen(true);
          }}
          onOpenVoiceSettings={() => {
            setSettingsMenuOpen(false);
            setMemoryModalOpen(false);
            setVoicePanelOpen(true);
          }}
          onPreviewVoice={() => assistant.previewVoice()}
          onRefreshElevenLabs={() => assistant.refreshElevenLabsStatus()}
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
                        ? `Connected (${snapshot.laptopInfo.transport === 'relay' ? 'Cloud Relay' : 'Direct'}) · ${snapshot.laptopInfo.hostname} (${snapshot.laptopInfo.platform})${snapshot.laptopInfo.version ? ` · v${snapshot.laptopInfo.version}` : ''}`
                        : snapshot.laptopBridgeStatus === 'checking'
                          ? 'Checking laptop agent...'
                          : 'Disconnected · Cloud Relay / 127.0.0.1:3847'}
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
                  !snapshot.laptopInfo.capabilities?.includes('run_shell') && (
                    <p className="mt-2 rounded-lg border border-amber-400/30 bg-amber-950/35 px-2.5 py-2 text-[11px] text-amber-200">
                      Connected agent is older than v5.0. Download the updated Agent (.mjs) or Windows (.bat) below and restart it to unlock Cloud Relay (mobile/iframe access), Drives Explorer, File Reader &amp; Terminal Runner.
                    </p>
                  )}

                <p className="mt-2 text-xs leading-relaxed text-slate-400">
                  Run the lightweight Node.js agent v5.0 on your laptop. Works directly on <code className="text-slate-300">127.0.0.1:3847</code> and automatically via HTTPS Cloud Relay from embedded preview &amp; mobile phones.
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
                    href={laptopLinks.agentUrl}
                    download="myra-laptop-agent.mjs"
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-3.5 text-xs font-medium text-cyan-200 transition-colors hover:bg-cyan-500/25 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Agent (.mjs)</span>
                  </a>

                  <a
                    href={laptopLinks.batUrl}
                    download="myra-start-windows.bat"
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3.5 text-xs font-medium text-emerald-200 transition-colors hover:bg-emerald-500/25 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Windows (.bat)</span>
                  </a>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#050711] px-3 py-2">
                  <code className="font-mono-tabular truncate text-[11px] text-slate-300">
                    {laptopLinks.psCommand}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyAgentCommand(laptopLinks.psCommand)}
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
                    <span>Setup Guide (Pair Key: {laptopLinks.pairKey.slice(0, 8)}…)</span>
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
                        Download <span className="text-slate-200">Agent (.mjs)</span> and <span className="text-slate-200">Windows (.bat)</span> above — your Pair Key is pre-baked inside both files.
                      </li>
                      <li>
                        Double-click <span className="text-slate-200">myra-start-windows.bat</span> (or run the copied PowerShell command). It connects both locally and over HTTPS Cloud Relay.
                      </li>
                      <li>
                        Tap <span className="text-slate-200">Check Connection</span> above — MYRA will also auto-detect it every few seconds.
                      </li>
                    </ol>
                  )}
                </div>
              </section>

              <button
                type="button"
                onClick={() => {
                  if (
                    snapshot.cameraStatus === 'active' &&
                    snapshot.screenShareStatus === 'active'
                  ) {
                    assistant.stopCamera();
                    assistant.stopScreenShare();
                  } else {
                    void assistant.startDualVision();
                  }
                }}
                className={`flex min-h-[42px] w-full items-center justify-center gap-2 rounded-2xl border px-4 text-xs font-semibold transition-colors ${
                  snapshot.cameraStatus === 'active' &&
                  snapshot.screenShareStatus === 'active'
                    ? 'border-emerald-400/45 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30'
                    : 'border-cyan-400/35 bg-cyan-500/15 text-cyan-100 hover:bg-cyan-500/25'
                }`}
              >
                <Zap className="h-4 w-4" />
                <span>
                  {snapshot.cameraStatus === 'active' &&
                  snapshot.screenShareStatus === 'active'
                    ? 'Both Live Screen + Live Camera ON (Tap to Stop)'
                    : 'Turn On Live Screen + Live Camera Together'}
                </span>
              </button>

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
                          : `Screen live${snapshot.screenShareResolution ? ` (${snapshot.screenShareResolution})` : ''} — active for voice & chat`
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

              <RgbLightingControls
                settings={rgbSettings}
                liveScreenActive={liveScreenActive}
                onChange={updateRgbSettings}
                compact
              />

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

              {/* MYRA Built-In Chrome, Personal WhatsApp & Laptop Dedicated Chrome Shortcuts */}
              <section className="rounded-2xl border border-cyan-400/25 bg-[#0d1222] p-4 space-y-2.5">
                <p className="text-xs font-semibold tracking-wider text-cyan-200 uppercase">
                  MYRA Browser &amp; Personal WhatsApp
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActionsPanelOpen(false);
                      setBrowserModalOpen(true);
                    }}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-2.5 text-xs font-medium text-cyan-100 hover:bg-cyan-500/25"
                  >
                    <Globe className="h-3.5 w-3.5" />
                    <span>MYRA Chrome</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActionsPanelOpen(false);
                      setWhatsappModalOpen(true);
                    }}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-2.5 text-xs font-medium text-emerald-100 hover:bg-emerald-500/25"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>Personal WhatsApp</span>
                  </button>
                </div>
                <button
                  type="button"
                  disabled={snapshot.laptopActionBusy}
                  onClick={() =>
                    void assistant.runConfirmedLaptopAction('open_myra_chrome', {
                      url: 'https://www.google.com',
                    })
                  }
                  className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3 text-xs font-medium text-slate-200 hover:bg-white/[0.1] disabled:opacity-50"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-cyan-300" />
                  <span>Open Dedicated MYRA Chrome on Laptop</span>
                </button>
              </section>

              {/* Remote Laptop Screen View & Coordinate Mouse Click (Agent v4.0) */}
              <section className="rounded-2xl border border-white/10 bg-[#0d1222] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
                      Remote Laptop Screen &amp; Click
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Click or right-click anywhere on screenshot
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={remoteScreenBusy}
                      onClick={() => void captureRemoteScreen()}
                      className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-2.5 text-[11px] font-medium text-cyan-100 hover:bg-cyan-500/25 disabled:opacity-50"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      <span>Capture</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!remoteScreenLive && !remoteScreenDataUrl) {
                          void captureRemoteScreen();
                        }
                        setRemoteScreenLive((v) => !v);
                      }}
                      className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-medium ${
                        remoteScreenLive
                          ? 'border-emerald-400/45 bg-emerald-500/20 text-emerald-100'
                          : 'border-white/15 bg-white/[0.05] text-slate-200'
                      }`}
                    >
                      <span>{remoteScreenLive ? 'Live On' : 'Auto Live'}</span>
                    </button>
                  </div>
                </div>
                {remoteScreenError && (
                  <p className="text-[11px] text-rose-300">{remoteScreenError}</p>
                )}
                {remoteScreenDataUrl && (
                  <div className="overflow-hidden rounded-xl border border-cyan-400/25 bg-black">
                    <img
                      src={remoteScreenDataUrl}
                      alt="Remote laptop screen"
                      onClick={(e) => void handleRemoteScreenClick(e, 'left')}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        void handleRemoteScreenClick(e, 'right');
                      }}
                      className="aspect-video w-full cursor-crosshair object-contain"
                    />
                  </div>
                )}
              </section>

              {/* Laptop Drives & File Explorer (Agent v5.0) */}
              <section className="rounded-2xl border border-white/10 bg-[#0d1222] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Folder className="h-4 w-4 text-amber-300" />
                    <p className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
                      Laptop Drives &amp; Files
                    </p>
                  </div>
                  {laptopFilesParent && (
                    <button
                      type="button"
                      disabled={laptopFilesBusy}
                      onClick={() => void loadLaptopFiles(laptopFilesParent)}
                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/15 bg-white/[0.05] px-2 text-[11px] text-slate-200 hover:bg-white/[0.1]"
                    >
                      <ArrowUp className="h-3 w-3" />
                      <span>Up</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {(['drives', 'desktop', 'downloads', 'documents', 'pictures', 'home'] as const).map(
                    (shortcut) => (
                      <button
                        key={shortcut}
                        type="button"
                        disabled={laptopFilesBusy}
                        onClick={() => void loadLaptopFiles(shortcut)}
                        className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] capitalize text-slate-200 hover:border-amber-400/35 hover:bg-amber-500/15"
                      >
                        {shortcut === 'drives' && <HardDrive className="h-3 w-3 text-amber-300" />}
                        <span>{shortcut}</span>
                      </button>
                    )
                  )}
                </div>

                {laptopFilesPath && (
                  <p className="truncate font-mono text-[10px] text-slate-400">
                    {laptopFilesPath}
                  </p>
                )}
                {laptopFilesError && (
                  <p className="text-[11px] text-rose-300">{laptopFilesError}</p>
                )}
                {laptopFiles.length > 0 && (
                  <div className="max-h-44 space-y-1 overflow-y-auto rounded-xl border border-white/10 bg-[#050711] p-2">
                    {laptopFiles.map((entry) => (
                      <div
                        key={entry.path}
                        className="flex items-center justify-between gap-1.5 rounded-lg px-2 py-1 text-xs text-slate-200 hover:bg-white/[0.07]"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            entry.isDir
                              ? void loadLaptopFiles(entry.path)
                              : void handleReadLaptopFile(entry.path)
                          }
                          className="flex min-w-0 flex-1 items-center gap-2 py-0.5 text-left"
                        >
                          {entry.isDir ? (
                            <Folder className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                          ) : (
                            <FileText className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                          )}
                          <span className="truncate">{entry.name}</span>
                        </button>
                        {!entry.isDir && (
                          <div className="flex shrink-0 items-center gap-1.5">
                            {entry.sizeBytes > 0 && (
                              <span className="font-mono text-[10px] text-slate-500">
                                {entry.sizeBytes > 1024 * 1024
                                  ? `${(entry.sizeBytes / (1024 * 1024)).toFixed(1)}MB`
                                  : `${Math.max(1, Math.round(entry.sizeBytes / 1024))}KB`}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleOpenLaptopPath(entry.path)}
                              className="rounded border border-white/10 bg-white/[0.05] px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-white/[0.15]"
                            >
                              Open
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {laptopFilePreview && (
                  <div className="rounded-xl border border-cyan-400/30 bg-[#050711] p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate font-mono text-[10px] text-cyan-200">
                        {laptopFilePreview.path}
                      </p>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleOpenLaptopPath(laptopFilePreview.path)}
                          className="rounded border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10px] text-slate-200 hover:bg-white/[0.12]"
                        >
                          Launch App
                        </button>
                        <button
                          type="button"
                          onClick={() => setLaptopFilePreview(null)}
                          className="rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
                          aria-label="Close file preview"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <pre className="max-h-36 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-black/50 p-2 font-mono text-[10px] leading-relaxed text-slate-200">
                      {laptopFilePreview.content || '(empty file)'}
                    </pre>
                  </div>
                )}
              </section>

              {/* Running Laptop Apps Manager (Agent v5.0) */}
              <section className="rounded-2xl border border-white/10 bg-[#0d1222] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AppWindow className="h-4 w-4 text-violet-300" />
                    <p className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
                      Open Laptop Windows
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={laptopProcessesBusy}
                    onClick={() => void loadLaptopProcesses()}
                    className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 text-[11px] text-slate-200 hover:bg-white/[0.1]"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${laptopProcessesBusy ? 'animate-spin' : ''}`}
                    />
                    <span>Refresh</span>
                  </button>
                </div>
                {laptopProcessesError && (
                  <p className="text-[11px] text-rose-300">{laptopProcessesError}</p>
                )}
                {laptopProcesses.length > 0 && (
                  <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-white/10 bg-[#050711] p-2">
                    {laptopProcesses.map((proc) => (
                      <div
                        key={proc.pid}
                        className="flex items-center justify-between gap-2 rounded-lg border border-white/5 bg-white/[0.03] px-2.5 py-1.5"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-medium text-white">
                            {proc.name}
                          </p>
                          <p className="truncate text-[10px] text-slate-400">
                            {proc.title}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              void assistant.runConfirmedLaptopAction('window_control', {
                                command: 'restore',
                                target: proc.name,
                              })
                            }
                            className="rounded border border-white/10 bg-white/[0.05] px-1.5 py-0.5 text-[10px] text-slate-200 hover:bg-white/[0.12]"
                          >
                            Focus
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void assistant.runConfirmedLaptopAction('window_control', {
                                command: 'minimize',
                                target: proc.name,
                              })
                            }
                            className="rounded border border-white/10 bg-white/[0.05] px-1.5 py-0.5 text-[10px] text-slate-200 hover:bg-white/[0.12]"
                          >
                            Min
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleKillLaptopProcess(proc.pid, proc.name)}
                            className="rounded border border-rose-400/25 bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-200 hover:bg-rose-500/25"
                          >
                            End
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Direct Laptop Terminal / PowerShell Runner (Agent v5.0) */}
              <section className="rounded-2xl border border-white/10 bg-[#0d1222] p-4 space-y-2.5">
                <div className="flex items-center gap-2">
                  <Terminal className="h-4 w-4 text-emerald-300" />
                  <p className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
                    Laptop Terminal / PowerShell
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={shellCmdInput}
                    onChange={(e) => setShellCmdInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && shellCmdInput.trim()) {
                        void handleRunLaptopShell();
                      }
                    }}
                    placeholder="whoami, ipconfig, dir, node -v..."
                    className="min-h-[38px] w-full min-w-0 rounded-lg border border-white/15 bg-[#050711] px-3 font-mono text-xs text-white focus:border-emerald-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={shellBusy || !shellCmdInput.trim()}
                    onClick={() => void handleRunLaptopShell()}
                    className="min-h-[38px] shrink-0 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-3 text-xs font-medium text-emerald-100 hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    {shellBusy ? 'Running...' : 'Run'}
                  </button>
                </div>
                {shellError && (
                  <p className="text-[11px] text-rose-300">{shellError}</p>
                )}
                {shellOutput && (
                  <div className="rounded-xl border border-white/10 bg-[#050711] p-2.5">
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>Exit code: {shellOutput.exitCode}</span>
                      <button
                        type="button"
                        onClick={() => setShellOutput(null)}
                        className="text-slate-400 hover:text-white"
                      >
                        Clear
                      </button>
                    </div>
                    <pre className="mt-1.5 max-h-36 overflow-auto whitespace-pre-wrap break-all font-mono text-[10px] leading-relaxed text-emerald-100">
                      {[shellOutput.stdout, shellOutput.stderr].filter(Boolean).join('\n') || '(no output)'}
                    </pre>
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
      <MyraBrowserModal
        open={browserModalOpen}
        initialUrl={browserRequestedUrl}
        laptopConnected={snapshot.laptopBridgeStatus === 'connected'}
        onOpenOnLaptopChrome={(url) => {
          void assistant.runConfirmedLaptopAction('open_myra_chrome', { url });
        }}
        onClose={() => setBrowserModalOpen(false)}
      />

      <PersonalWhatsAppModal
        open={whatsappModalOpen}
        snapshot={whatsappSnapshot}
        onRefreshStatus={refreshWhatsappStatus}
        onOpenWebWhatsAppInChrome={() => {
          setWhatsappModalOpen(false);
          setBrowserRequestedUrl('https://web.whatsapp.com');
          setBrowserModalOpen(true);
        }}
        onClose={() => setWhatsappModalOpen(false)}
      />

      <MobileConnectModal
        open={mobileModalOpen}
        accentTextClass={accentTextClass}
        onOpenPhoneDrawer={() => {
          setMobileModalOpen(false);
          setPhonePanelOpen(true);
        }}
        onClose={() => setMobileModalOpen(false)}
      />

      <MemoryDashboardModal
        open={memoryModalOpen}
        accentTextClass={accentTextClass}
        onClose={() => setMemoryModalOpen(false)}
      />

      <VSCodeStudioModal
        open={vsCodeModalOpen}
        project={snapshot.vsCodeProject}
        generating={snapshot.vsCodeGenerating}
        error={snapshot.vsCodeError}
        initialPrompt={
          vsCodeRemixPrompt ?? snapshot.vsCodeOpenRequest?.initialPrompt
        }
        laptopConnected={snapshot.laptopBridgeStatus === 'connected'}
        onGenerateProject={(opts) => assistant.generateAndOpenVsCodeProject(opts)}
        onPushToVsCode={(proj) => assistant.pushProjectToLaptopVsCode(proj)}
        onClose={() => {
          setVsCodeModalOpen(false);
          setVsCodeRemixPrompt(null);
        }}
      />

      <GoogleMapsModal
        open={mapsModalOpen}
        mapsCommand={snapshot.mapsCommand}
        mapsTelemetry={snapshot.mapsTelemetry}
        dualControl={snapshot.dualControl}
        cameraStatus={snapshot.cameraStatus}
        cameraFacingMode={snapshot.cameraFacingMode}
        cameraStream={assistant.getCameraStream()}
        subscribeHandLandmarks={(cb) => assistant.subscribeHandLandmarks(cb)}
        subscribeHandPose={(cb) => assistant.subscribeHandPose(cb)}
        onToggleCamera={() => void assistant.toggleCamera()}
        onToggleGestureControl={() =>
          void assistant.setGestureControlEnabled(
            !snapshot.dualControl.gestureControlEnabled
          )
        }
        onToggleVoiceControl={() =>
          assistant.setVoiceControlEnabled(
            !snapshot.dualControl.voiceControlEnabled
          )
        }
        onToggleGesturePause={(active) =>
          assistant.setGoogleMapsTelemetry({
            gestureControlActive: active,
            rotationModeActive: false,
          })
        }
        onTelemetryChange={(partial) =>
          assistant.setGoogleMapsTelemetry(partial)
        }
        onClose={() => setMapsModalOpen(false)}
      />

      {agentSnap.activeAgent !== 'myra' && (
        <AgentWorkspaceView
          agentSnap={agentSnap}
          laptopBridgeConnected={snapshot.laptopBridgeStatus === 'connected'}
          isLiveVoiceConnected={snapshot.connectionStatus === 'connected'}
          isMicMuted={snapshot.isMuted}
          isSpeakerMuted={snapshot.isSpeakerMuted}
          getAudioLevel={getRgbAudioPulse}
          onSendMessage={(text) => {
            void assistant
              .getAgentOrchestrator()
              .sendMessageToAgent(text, agentSnap.activeAgent);
          }}
          onCallAgent={(targetId) => {
            void assistant
              .getAgentOrchestrator()
              .callAgent(targetId, agentSnap.activeAgent, {
                isUserInitiated: true,
                speak: true,
                immediateSwitch: true,
              });
          }}
          onReturnToMyra={() => {
            void assistant
              .getAgentOrchestrator()
              .return_to_myra({ speak: true, immediateSwitch: true });
          }}
          onOpenCommPanel={() => setAgentCommOpen(true)}
          onClearHistory={(agentId) => {
            assistant.getAgentOrchestrator().clearAgentHistory(agentId);
          }}
          onConfirmAction={(approved) => {
            void assistant
              .getAgentOrchestrator()
              .resolvePendingConfirmation(approved);
          }}
          onToggleLiveVoice={() => void assistant.toggleConnection()}
          onToggleMic={() => assistant.toggleMute()}
          onToggleSpeaker={() => assistant.toggleSpeakerMute()}
          onOpenVoiceSettings={() => setVoicePanelOpen(true)}
          onTestAgentVoice={(agentId) => {
            void assistant.getAgentOrchestrator().testAgentVoice(agentId);
          }}
          onStopSpeech={() => {
            assistant.getAgentOrchestrator().stopSpeech();
          }}
          onClearVoiceError={(agentId) => {
            assistant.getAgentOrchestrator().clearVoiceError(agentId);
          }}
        />
      )}

      {myraWorkspaceOpen && agentSnap.activeAgent === 'myra' && (
        <AgentPersonalWorkspaceShell
          agentId="myra"
          laptopBridgeConnected={snapshot.laptopBridgeStatus === 'connected'}
          onSendMessage={(text) => {
            void assistant.getAgentOrchestrator().sendMessageToAgent(text, 'myra');
          }}
          onOpenCommPanel={() => setAgentCommOpen(true)}
          onReturnToPrimary={() => setMyraWorkspaceOpen(false)}
          primaryButtonLabel="Back to Stage"
          onTestAgentVoice={(agentId) => {
            void assistant.getAgentOrchestrator().testAgentVoice(agentId);
          }}
        />
      )}

      <AgentCommPanel
        open={agentCommOpen}
        agentSnap={agentSnap}
        onClose={() => setAgentCommOpen(false)}
        onCallAgent={(targetId) => {
          setAgentCommOpen(false);
          void assistant
            .getAgentOrchestrator()
            .callAgent(targetId, agentSnap.activeAgent, {
              isUserInitiated: true,
              speak: true,
              immediateSwitch: true,
            });
        }}
        onSendTask={(from, to, detail) => {
          void assistant
            .getAgentOrchestrator()
            .send_task(from, to, detail.slice(0, 60), detail, {
              switchToTarget: false,
              speakResult: true,
              isUserInitiated: true,
            });
        }}
        onReturnToMyra={() => {
          setAgentCommOpen(false);
          void assistant
            .getAgentOrchestrator()
            .return_to_myra({ speak: true, immediateSwitch: true });
        }}
        onClearComms={() => {
          assistant.getAgentOrchestrator().clearCommFeed();
        }}
        onTestAgentVoice={(agentId) => {
          void assistant.getAgentOrchestrator().testAgentVoice(agentId);
        }}
      />

      <AgentIntroSequence switchState={agentSnap.switchOverlay} />

      {/* Explicit 7-state status, mic status, error recovery & compact live transcript HUD (outside Command Centre) */}
      {bootDone &&
        !isSleeping &&
        !commandCentreActive &&
        centerView === 'avatar' &&
        snapshot.stageMode === 'avatar' &&
        agentSnap.activeAgent === 'myra' && (() => {
        const activeError = snapshot.error || clapSnap.error;
        const lifecycleState: MyraLifecycleState = activeError
          ? 'ERROR'
          : isWakingPulse
            ? 'WAKING'
            : interruptedPulse
              ? 'INTERRUPTED'
              : snapshot.isThinking
                ? 'THINKING'
                : snapshot.state === 'speaking'
                  ? 'SPEAKING'
                  : snapshot.state === 'listening'
                    ? 'LISTENING'
                    : snapshot.state === 'connecting'
                      ? 'WAKING'
                      : 'SLEEP';
        const micBlocked =
          snapshot.micPermission === 'denied' || clapSnap.permission === 'denied';
        const micActive =
          (snapshot.state === 'listening' || snapshot.state === 'speaking') &&
          !snapshot.isMuted;
        const micLabel = micBlocked
          ? 'Mic Blocked'
          : snapshot.isMuted
            ? 'Mic Muted'
            : micActive
              ? 'Mic Live'
              : clapSnap.enabled
                ? 'Clap Mic Ready'
                : 'Mic Standby';

        return (
          <MyraStatusTranscriptHud
            lifecycleState={lifecycleState}
            micLabel={micLabel}
            micActive={micActive || clapSnap.enabled}
            micBlocked={micBlocked}
            recentHistory={snapshot.conversationHistory}
            livePreview={snapshot.liveTranscriptPreview}
            errorMessage={activeError}
            onRetryError={() => {
              assistant.clearError();
              void assistant.connect({ skipOpeningGreeting: true });
            }}
            onDismissError={() => {
              assistant.clearError();
              if (clapSnap.error) {
                clapDetectorRef.current?.disable();
              }
            }}
            onOpenTranscript={() => {
              setActionsPanelOpen(false);
              setSettingsMenuOpen(false);
              setVoicePanelOpen(false);
              setPhonePanelOpen(false);
              setConversationOpen(true);
            }}
          />
        );
      })()}

      {/* Main Futuristic JARVIS-Style Command Centre Shell */}
      {bootDone &&
        !isSleeping &&
        snapshot.stageMode === 'avatar' &&
        agentSnap.activeAgent === 'myra' &&
        !myraWorkspaceOpen &&
        !anyDrawerOpen &&
        !agentCommOpen && (
          <CommandCentreShell
            assistant={assistant}
            snapshot={snapshot}
            agentSnap={agentSnap}
            centerView={centerView}
            onChangeCenterView={setCenterView}
            commandMode={commandMode}
            onChangeCommandMode={handleChangeCommandMode}
            clapEnabled={clapSnap.enabled}
            clapProgress={clapSnap.clapProgress}
            onToggleClapWake={handleToggleClapWake}
            onSleep={triggerSleepMyra}
            onSelectAgent={handleSelectCommandAgent}
            onOpenTeamControl={() => setAgentCommOpen(true)}
            onNavSelect={handleCommandNav}
            activeNav={activeNav}
            onSendCommand={handleSendCommandText}
            onToggleVoiceMic={handleToggleCommandMic}
            onToggleSpeakerMute={() => assistant.toggleSpeakerMute()}
            onTestVoice={() => {
              void assistant.previewVoice();
            }}
            onRetryError={() => {
              assistant.unlockAudio();
              void assistant.retryLastMessage();
            }}
            onChangeLanguage={(lang) =>
              assistant.setPersonalitySettings({ preferredLanguage: lang })
            }
          />
        )}

      <MyraWakeSleepOverlay
        isSleeping={isSleeping}
        wakePulseId={wakePulseId}
        clapEnabled={clapSnap.enabled}
        clapProgress={clapSnap.clapProgress}
        clapPermission={clapSnap.permission}
        clapError={clapSnap.error}
        clapWindowMs={clapWindowMs}
        clapSensitivity={clapSensitivity}
        onChangeClapWindow={handleChangeClapWindow}
        onChangeClapSensitivity={handleChangeClapSensitivity}
        onWake={() => {
          void triggerWakeMyra();
        }}
        onToggleClap={handleToggleClapWake}
      />

      {!bootDone && (
        <MyraBootSequence onComplete={() => setBootDone(true)} />
      )}
    </div>
  );
}
