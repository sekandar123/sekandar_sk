import {
  AudioLines,
  Box,
  Brain,
  ChevronRight,
  Code2,
  Eye,
  EyeOff,
  Focus,
  Globe,
  Hand,
  Laptop,
  Loader2,
  MapPin,
  Maximize2,
  MessageCircle,
  Monitor,
  MonitorOff,
  PanelRightOpen,
  Phone,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  User,
  Video,
  VideoOff,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  CameraPreset,
  CameraStatus,
  LaptopBridgeStatus,
  PersonalWhatsAppPhase,
  PhoneCallPhase,
  ScreenShareStatus,
  StageViewMode,
} from '../types/assistant';
import { PWAInstallButton } from './PWAInstallButton';

interface RightControlSidebarProps {
  collapsed: boolean;
  onToggleCollapsed: () => void;
  hudHidden: boolean;
  onToggleHudHidden: () => void;
  suppressedByOverlay: boolean;
  stageMode: StageViewMode;
  cameraPreset: CameraPreset;
  characterYawDeg: number;
  characterAutoSpin: boolean;
  threeDAutoRotate: boolean;
  cameraStatus: CameraStatus;
  screenShareStatus: ScreenShareStatus;
  vsCodeOpen: boolean;
  vsCodeGenerating: boolean;
  mapsOpen: boolean;
  browserOpen: boolean;
  whatsappOpen: boolean;
  whatsappPhase: PersonalWhatsAppPhase;
  laptopPanelOpen: boolean;
  laptopBridgeStatus: LaptopBridgeStatus;
  actionCardsCount: number;
  mobileModalOpen: boolean;
  memoryModalOpen: boolean;
  memoryCount: number;
  phonePanelOpen: boolean;
  phonePhase: PhoneCallPhase;
  phoneConfigured: boolean;
  dualControlOpen: boolean;
  gestureControlEnabled: boolean;
  voiceControlEnabled: boolean;
  particleModeEnabled: boolean;
  voicePanelOpen: boolean;
  settingsMenuOpen: boolean;
  onSelectCameraPreset: (preset: CameraPreset) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFaceFront: () => void;
  onTurnLeft: () => void;
  onTurnRight: () => void;
  onToggle360Rotation: () => void;
  onToggleDualVision: () => void;
  onToggleCamera: () => void;
  onToggleScreenShare: () => void;
  onToggle3DStudio: () => void;
  onToggleParticles: () => void;
  onOpenVsCode: () => void;
  onRemix: () => void;
  onOpenDeviceConnect: () => void;
  onOpenMaps: () => void;
  onOpenBrowser: () => void;
  onOpenWhatsapp: () => void;
  onToggleLaptopBridge: () => void;
  onToggleMemory: () => void;
  onTogglePhone: () => void;
  onToggleDualControl: () => void;
  onToggleVoiceSettings: () => void;
  onToggleSettingsMenu: () => void;
}

const BASE_BTN_CLASS =
  'group flex min-h-[42px] w-full shrink-0 items-center justify-between gap-2 rounded-xl border px-3 text-left text-xs font-medium transition-all duration-150 active:scale-[0.98] disabled:opacity-55 whitespace-nowrap';

const INACTIVE_BTN_CLASS =
  'border-white/10 bg-white/[0.04] text-slate-200 hover:border-white/25 hover:bg-white/[0.1] hover:text-white';

const ACTIVE_CYAN_CLASS =
  'border-cyan-400/50 bg-cyan-500/20 text-cyan-100 hover:bg-cyan-500/28';

const ACTIVE_EMERALD_CLASS =
  'border-emerald-400/50 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/28';

const ACTIVE_AMBER_CLASS =
  'border-amber-400/50 bg-amber-500/20 text-amber-100 hover:bg-amber-500/28';

const ACTIVE_PURPLE_CLASS =
  'border-purple-400/50 bg-purple-500/20 text-purple-100 hover:bg-purple-500/28';

export function RightControlSidebar({
  collapsed,
  onToggleCollapsed,
  hudHidden,
  onToggleHudHidden,
  suppressedByOverlay,
  stageMode,
  cameraPreset,
  characterYawDeg,
  characterAutoSpin,
  threeDAutoRotate,
  cameraStatus,
  screenShareStatus,
  vsCodeOpen,
  vsCodeGenerating,
  mapsOpen,
  browserOpen,
  whatsappOpen,
  whatsappPhase,
  laptopPanelOpen,
  laptopBridgeStatus,
  actionCardsCount,
  mobileModalOpen,
  memoryModalOpen,
  memoryCount,
  phonePanelOpen,
  phonePhase,
  phoneConfigured,
  dualControlOpen,
  gestureControlEnabled,
  voiceControlEnabled,
  particleModeEnabled,
  voicePanelOpen,
  settingsMenuOpen,
  onSelectCameraPreset,
  onZoomIn,
  onZoomOut,
  onFaceFront,
  onTurnLeft,
  onTurnRight,
  onToggle360Rotation,
  onToggleDualVision,
  onToggleCamera,
  onToggleScreenShare,
  onToggle3DStudio,
  onToggleParticles,
  onOpenVsCode,
  onRemix,
  onOpenDeviceConnect,
  onOpenMaps,
  onOpenBrowser,
  onOpenWhatsapp,
  onToggleLaptopBridge,
  onToggleMemory,
  onTogglePhone,
  onToggleDualControl,
  onToggleVoiceSettings,
  onToggleSettingsMenu,
}: RightControlSidebarProps) {
  if (hudHidden) {
    return (
      <div className="pointer-events-auto fixed top-3 right-3 z-30 sm:top-5 sm:right-5">
        <button
          type="button"
          onClick={onToggleHudHidden}
          aria-label="Show controls HUD"
          title="Show controls HUD"
          className="flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-[#080b16]/85 px-3 text-xs font-medium text-slate-200 shadow-xl backdrop-blur-xl transition-all duration-150 hover:border-white/30 hover:bg-[#0d1326]/95 hover:text-white active:scale-[0.98]"
        >
          <Eye className="h-4 w-4 text-cyan-300" />
          <span className="hidden sm:inline">Show Controls</span>
        </button>
      </div>
    );
  }

  const is3D = stageMode === '3d_studio';
  const isFrontActive =
    !is3D &&
    !characterAutoSpin &&
    (characterYawDeg <= 12 || characterYawDeg >= 348);
  const is360Active = is3D ? threeDAutoRotate : characterAutoSpin;
  const dualVisionActive =
    cameraStatus === 'active' && screenShareStatus === 'active';

  if (collapsed) {
    return (
      <div
        className={`pointer-events-auto fixed top-2.5 right-3 z-30 flex items-center gap-2 transition-opacity duration-150 sm:top-5 sm:right-5 ${
          suppressedByOverlay ? 'pointer-events-none opacity-0' : 'opacity-100'
        }`}
      >
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-label="Expand right control sidebar"
          aria-expanded={false}
          title="Expand Controls Sidebar"
          className="flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-[#080b16]/85 px-3.5 text-xs font-semibold text-slate-100 shadow-xl backdrop-blur-xl transition-all duration-150 hover:border-cyan-400/45 hover:bg-[#0d1326]/95 hover:text-white active:scale-[0.98]"
        >
          <PanelRightOpen className="h-4 w-4 text-cyan-300" />
          <span>Controls</span>
        </button>
      </div>
    );
  }

  return (
    <>
      {/* Mobile backdrop so tapping outside closes the expanded sidebar */}
      {!suppressedByOverlay && (
        <div
          className="fixed inset-0 z-20 bg-black/35 backdrop-blur-[1px] md:hidden"
          onClick={onToggleCollapsed}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="MYRA vertical control sidebar"
        className={`pointer-events-auto fixed top-2.5 right-2.5 bottom-[136px] z-30 flex w-[228px] flex-col rounded-2xl border border-white/15 bg-[#080b16]/84 shadow-[0_18px_52px_rgba(0,0,0,0.6)] backdrop-blur-xl transition-all duration-200 sm:top-5 sm:right-5 sm:bottom-[152px] sm:w-[220px] ${
          suppressedByOverlay
            ? 'pointer-events-none translate-x-3 opacity-0'
            : 'translate-x-0 opacity-100'
        }`}
      >
        {/* Sidebar Header + Collapse Button */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
            <span className="truncate text-[11px] font-semibold tracking-wider text-slate-200 uppercase">
              Control Panel
            </span>
          </div>
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-label="Collapse right control sidebar"
            aria-expanded={true}
            title="Collapse Sidebar"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-300 transition-all duration-150 hover:border-white/25 hover:bg-white/10 hover:text-white active:scale-95"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Single-Column Independently Scrollable Vertical Controls */}
        <div className="flex flex-1 flex-col gap-1.5 overflow-y-auto px-2.5 py-2.5">
          {/* 1. Portrait */}
          <button
            type="button"
            onClick={() => onSelectCameraPreset('portrait')}
            aria-pressed={!is3D && cameraPreset === 'portrait'}
            className={`${BASE_BTN_CLASS} ${
              !is3D && cameraPreset === 'portrait'
                ? ACTIVE_CYAN_CLASS
                : INACTIVE_BTN_CLASS
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <User className="h-4 w-4 shrink-0 text-cyan-300" />
              <span className="truncate">Portrait</span>
            </span>
          </button>

          {/* 2. Full */}
          <button
            type="button"
            onClick={() => onSelectCameraPreset('fullbody')}
            aria-pressed={!is3D && cameraPreset === 'fullbody'}
            className={`${BASE_BTN_CLASS} ${
              !is3D && cameraPreset === 'fullbody'
                ? ACTIVE_CYAN_CLASS
                : INACTIVE_BTN_CLASS
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <Maximize2 className="h-4 w-4 shrink-0 text-cyan-300" />
              <span className="truncate">Full</span>
            </span>
          </button>

          {/* 3. Close-Up */}
          <button
            type="button"
            onClick={() => onSelectCameraPreset('closeup')}
            aria-pressed={!is3D && cameraPreset === 'closeup'}
            className={`${BASE_BTN_CLASS} ${
              !is3D && cameraPreset === 'closeup'
                ? ACTIVE_CYAN_CLASS
                : INACTIVE_BTN_CLASS
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <Focus className="h-4 w-4 shrink-0 text-cyan-300" />
              <span className="truncate">Close-Up</span>
            </span>
          </button>

          {/* 4. Zoom In */}
          <button
            type="button"
            onClick={onZoomIn}
            aria-label="Zoom in camera"
            className={`${BASE_BTN_CLASS} ${INACTIVE_BTN_CLASS}`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <ZoomIn className="h-4 w-4 shrink-0 text-slate-300 group-hover:text-white" />
              <span className="truncate">Zoom In</span>
            </span>
          </button>

          {/* 5. Zoom Out */}
          <button
            type="button"
            onClick={onZoomOut}
            aria-label="Zoom out camera"
            className={`${BASE_BTN_CLASS} ${INACTIVE_BTN_CLASS}`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <ZoomOut className="h-4 w-4 shrink-0 text-slate-300 group-hover:text-white" />
              <span className="truncate">Zoom Out</span>
            </span>
          </button>

          {/* 6. Front */}
          <button
            type="button"
            onClick={onFaceFront}
            aria-label="Face front"
            aria-pressed={isFrontActive}
            className={`${BASE_BTN_CLASS} ${
              isFrontActive ? ACTIVE_CYAN_CLASS : INACTIVE_BTN_CLASS
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <User className="h-4 w-4 shrink-0 text-cyan-300" />
              <span className="truncate">Front</span>
            </span>
          </button>

          {/* 7. 360° Rotation */}
          <button
            type="button"
            onClick={onToggle360Rotation}
            aria-label="Toggle 360 degree rotation"
            aria-pressed={is360Active}
            className={`${BASE_BTN_CLASS} ${
              is360Active ? ACTIVE_CYAN_CLASS : INACTIVE_BTN_CLASS
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <RotateCw
                className={`h-4 w-4 shrink-0 text-cyan-300 ${
                  is360Active ? 'animate-spin' : ''
                }`}
              />
              <span className="truncate">360° Rotation</span>
            </span>
          </button>

          {/* 8. Screen + Camera */}
          <button
            type="button"
            onClick={onToggleDualVision}
            aria-label="Turn on Live Screen and Live Camera together"
            aria-pressed={dualVisionActive}
            className={`${BASE_BTN_CLASS} ${
              dualVisionActive ? ACTIVE_EMERALD_CLASS : INACTIVE_BTN_CLASS
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <Zap className="h-4 w-4 shrink-0 text-cyan-300" />
              <span className="truncate">Screen + Camera</span>
            </span>
            {dualVisionActive && (
              <span
                className="h-2 w-2 shrink-0 rounded-full bg-emerald-400"
                aria-hidden="true"
              />
            )}
          </button>

          {/* 9. 3D Studio */}
          <button
            type="button"
            onClick={onToggle3DStudio}
            aria-label="Toggle Hand-Controlled 3D Animation Stage"
            aria-pressed={is3D}
            className={`${BASE_BTN_CLASS} ${
              is3D ? ACTIVE_CYAN_CLASS : INACTIVE_BTN_CLASS
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <Box className="h-4 w-4 shrink-0 text-cyan-300" />
              <span className="truncate">3D Studio</span>
            </span>
            {is3D && (
              <span className="rounded-md bg-cyan-400/20 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-200">
                ON
              </span>
            )}
          </button>

          {/* 10. VS Code */}
          <button
            type="button"
            onClick={onOpenVsCode}
            aria-label="Open MYRA VS Code App Studio"
            className={`${BASE_BTN_CLASS} ${
              vsCodeOpen || vsCodeGenerating
                ? ACTIVE_EMERALD_CLASS
                : INACTIVE_BTN_CLASS
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              {vsCodeGenerating ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-emerald-300" />
              ) : (
                <Code2 className="h-4 w-4 shrink-0 text-emerald-300" />
              )}
              <span className="truncate">VS Code</span>
            </span>
          </button>

          {/* 11. Remix */}
          <button
            type="button"
            onClick={onRemix}
            aria-label="Remix web app or studio design"
            className={`${BASE_BTN_CLASS} ${INACTIVE_BTN_CLASS}`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <Sparkles className="h-4 w-4 shrink-0 text-purple-300" />
              <span className="truncate">Remix</span>
            </span>
          </button>

          {/* 12. Device */}
          <button
            type="button"
            onClick={onOpenDeviceConnect}
            aria-label="Connect phone or tablet device via QR code"
            className={`${BASE_BTN_CLASS} ${
              mobileModalOpen ? ACTIVE_CYAN_CLASS : INACTIVE_BTN_CLASS
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <Smartphone className="h-4 w-4 shrink-0 text-cyan-300" />
              <span className="truncate">Device</span>
            </span>
          </button>

          {/* Divider for Section 13: All Other Existing Settings & Controls */}
          <div className="my-1 flex items-center gap-2 px-1">
            <span className="h-px flex-1 bg-white/10" aria-hidden="true" />
            <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              More Controls
            </span>
            <span className="h-px flex-1 bg-white/10" aria-hidden="true" />
          </div>

          {/* Dual-Hand 3D Particle Visualization */}
          <button
            type="button"
            onClick={onToggleParticles}
            aria-label="Toggle 3D Particle Gesture Visualization"
            aria-pressed={particleModeEnabled}
            className={`${BASE_BTN_CLASS} ${
              particleModeEnabled ? ACTIVE_CYAN_CLASS : INACTIVE_BTN_CLASS
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <Sparkles className="h-4 w-4 shrink-0 text-cyan-300" />
              <span className="truncate">3D Particles</span>
            </span>
            {particleModeEnabled && (
              <span className="rounded-md bg-cyan-400/20 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-200">
                ON
              </span>
            )}
          </button>

          {/* Turn Left / Turn Right */}
          <button
            type="button"
            onClick={onTurnLeft}
            aria-label="Turn MYRA left"
            className={`${BASE_BTN_CLASS} ${INACTIVE_BTN_CLASS}`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <RotateCcw className="h-4 w-4 shrink-0 text-slate-300 group-hover:text-white" />
              <span className="truncate">Turn Left</span>
            </span>
          </button>

          <button
            type="button"
            onClick={onTurnRight}
            aria-label="Turn MYRA right"
            className={`${BASE_BTN_CLASS} ${INACTIVE_BTN_CLASS}`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <RotateCw className="h-4 w-4 shrink-0 text-slate-300 group-hover:text-white" />
              <span className="truncate">Turn Right</span>
            </span>
          </button>

          {/* Live Camera */}
          <button
            type="button"
            onClick={onToggleCamera}
            disabled={cameraStatus === 'starting'}
            aria-label={
              cameraStatus === 'active'
                ? 'Stop live camera'
                : 'Connect live camera'
            }
            aria-pressed={cameraStatus === 'active'}
            className={`${BASE_BTN_CLASS} ${
              cameraStatus === 'active'
                ? ACTIVE_EMERALD_CLASS
                : INACTIVE_BTN_CLASS
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              {cameraStatus === 'starting' ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-cyan-300" />
              ) : cameraStatus === 'active' ? (
                <Video className="h-4 w-4 shrink-0 text-emerald-300" />
              ) : (
                <VideoOff className="h-4 w-4 shrink-0 text-slate-300" />
              )}
              <span className="truncate">
                {cameraStatus === 'active' ? 'Camera On' : 'Live Camera'}
              </span>
            </span>
            {cameraStatus === 'active' && (
              <span
                className="h-2 w-2 shrink-0 rounded-full bg-emerald-400"
                aria-hidden="true"
              />
            )}
          </button>

          {/* Live Screen Share */}
          <button
            type="button"
            onClick={onToggleScreenShare}
            disabled={screenShareStatus === 'starting'}
            aria-label={
              screenShareStatus === 'active'
                ? 'Stop live screen share'
                : 'Share live screen'
            }
            aria-pressed={screenShareStatus === 'active'}
            className={`${BASE_BTN_CLASS} ${
              screenShareStatus === 'active'
                ? ACTIVE_EMERALD_CLASS
                : INACTIVE_BTN_CLASS
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              {screenShareStatus === 'starting' ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-cyan-300" />
              ) : screenShareStatus === 'active' ? (
                <Monitor className="h-4 w-4 shrink-0 text-emerald-300" />
              ) : (
                <MonitorOff className="h-4 w-4 shrink-0 text-slate-300" />
              )}
              <span className="truncate">
                {screenShareStatus === 'active'
                  ? 'Screen On'
                  : 'Share Screen'}
              </span>
            </span>
            {screenShareStatus === 'active' && (
              <span
                className="h-2 w-2 shrink-0 rounded-full bg-emerald-400"
                aria-hidden="true"
              />
            )}
          </button>

          {/* Google Maps */}
          <button
            type="button"
            onClick={onOpenMaps}
            aria-label="Open Interactive Google Maps Dashboard"
            className={`${BASE_BTN_CLASS} ${
              mapsOpen ? ACTIVE_CYAN_CLASS : INACTIVE_BTN_CLASS
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <MapPin className="h-4 w-4 shrink-0 text-cyan-300" />
              <span className="truncate">Google Maps</span>
            </span>
          </button>

          {/* Chrome Browser */}
          <button
            type="button"
            onClick={onOpenBrowser}
            aria-label="Open MYRA Chrome browser"
            className={`${BASE_BTN_CLASS} ${
              browserOpen ? ACTIVE_CYAN_CLASS : INACTIVE_BTN_CLASS
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <Globe className="h-4 w-4 shrink-0 text-cyan-300" />
              <span className="truncate">Chrome Browser</span>
            </span>
          </button>

          {/* Personal WhatsApp */}
          <button
            type="button"
            onClick={onOpenWhatsapp}
            aria-label="Open Personal WhatsApp"
            className={`${BASE_BTN_CLASS} ${
              whatsappOpen || whatsappPhase === 'connected'
                ? ACTIVE_EMERALD_CLASS
                : whatsappPhase === 'qr_ready' ||
                    whatsappPhase === 'connecting'
                  ? ACTIVE_AMBER_CLASS
                  : INACTIVE_BTN_CLASS
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <MessageCircle className="h-4 w-4 shrink-0 text-emerald-300" />
              <span className="truncate">WhatsApp</span>
            </span>
            <span
              aria-hidden="true"
              className={`h-2 w-2 shrink-0 rounded-full ${
                whatsappPhase === 'connected'
                  ? 'bg-emerald-400'
                  : whatsappPhase === 'qr_ready' ||
                      whatsappPhase === 'connecting'
                    ? 'animate-ping bg-amber-400'
                    : 'bg-slate-500'
              }`}
            />
          </button>

          {/* Laptop Bridge */}
          <button
            type="button"
            onClick={onToggleLaptopBridge}
            aria-label="Open laptop bridge and actions"
            aria-expanded={laptopPanelOpen}
            className={`${BASE_BTN_CLASS} ${
              laptopPanelOpen ? ACTIVE_CYAN_CLASS : INACTIVE_BTN_CLASS
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <Laptop className="h-4 w-4 shrink-0 text-slate-300" />
              <span className="truncate">Laptop Bridge</span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              {actionCardsCount > 0 && (
                <span className="font-mono-tabular flex h-4 min-w-[16px] items-center justify-center rounded-full bg-cyan-400 px-1 text-[10px] font-bold text-slate-950">
                  {actionCardsCount}
                </span>
              )}
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${
                  laptopBridgeStatus === 'connected'
                    ? 'bg-emerald-400'
                    : laptopBridgeStatus === 'checking'
                      ? 'bg-amber-400'
                      : 'bg-slate-500'
                }`}
              />
            </span>
          </button>

          {/* Memory Vault */}
          <button
            type="button"
            onClick={onToggleMemory}
            aria-label="Open Long-Term Memory Dashboard"
            aria-expanded={memoryModalOpen}
            className={`${BASE_BTN_CLASS} ${
              memoryModalOpen ? ACTIVE_CYAN_CLASS : INACTIVE_BTN_CLASS
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <Brain className="h-4 w-4 shrink-0 text-purple-300" />
              <span className="truncate">Memory Vault</span>
            </span>
            {memoryCount > 0 && (
              <span className="font-mono-tabular flex h-4 min-w-[18px] shrink-0 items-center justify-center rounded-full bg-cyan-400 px-1 text-[10px] font-bold text-slate-950">
                {memoryCount > 99 ? '99+' : memoryCount}
              </span>
            )}
          </button>

          {/* Two-Way AI Phone Call */}
          <button
            type="button"
            onClick={onTogglePhone}
            aria-label="Open two-way AI phone calling"
            aria-expanded={phonePanelOpen}
            className={`${BASE_BTN_CLASS} ${
              phonePhase === 'connected'
                ? ACTIVE_EMERALD_CLASS
                : phonePhase === 'connecting' || phonePhase === 'ringing'
                  ? ACTIVE_AMBER_CLASS
                  : phonePanelOpen
                    ? ACTIVE_CYAN_CLASS
                    : INACTIVE_BTN_CLASS
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <Phone className="h-4 w-4 shrink-0 text-cyan-300" />
              <span className="truncate">Phone Call</span>
            </span>
            <span
              aria-hidden="true"
              className={`h-2 w-2 shrink-0 rounded-full ${
                phonePhase === 'connected'
                  ? 'animate-pulse bg-emerald-400'
                  : phonePhase === 'connecting' || phonePhase === 'ringing'
                    ? 'animate-ping bg-amber-400'
                    : phoneConfigured
                      ? 'bg-cyan-400'
                      : 'bg-slate-500'
              }`}
            />
          </button>

          {/* Gesture & Voice Controls */}
          <button
            type="button"
            onClick={onToggleDualControl}
            aria-label="Open dual gesture and voice controls"
            aria-expanded={dualControlOpen}
            className={`${BASE_BTN_CLASS} ${
              dualControlOpen || gestureControlEnabled || voiceControlEnabled
                ? ACTIVE_CYAN_CLASS
                : INACTIVE_BTN_CLASS
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <Hand className="h-4 w-4 shrink-0 text-cyan-300" />
              <span className="truncate">Gesture &amp; Voice</span>
            </span>
            {(gestureControlEnabled || voiceControlEnabled) && (
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-full bg-emerald-400"
              />
            )}
          </button>

          {/* Voice Settings */}
          <button
            type="button"
            onClick={onToggleVoiceSettings}
            aria-label="Open voice settings"
            aria-expanded={voicePanelOpen}
            className={`${BASE_BTN_CLASS} ${
              voicePanelOpen ? ACTIVE_PURPLE_CLASS : INACTIVE_BTN_CLASS
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <AudioLines className="h-4 w-4 shrink-0 text-purple-300" />
              <span className="truncate">Voice Settings</span>
            </span>
          </button>

          {/* Full Settings (Tabs 1-8) */}
          <button
            type="button"
            onClick={onToggleSettingsMenu}
            aria-label="Open full settings"
            aria-expanded={settingsMenuOpen}
            className={`${BASE_BTN_CLASS} ${
              settingsMenuOpen ? ACTIVE_PURPLE_CLASS : INACTIVE_BTN_CLASS
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <SlidersHorizontal className="h-4 w-4 shrink-0 text-purple-300" />
              <span className="truncate">All Settings</span>
            </span>
          </button>

          {/* Install App (when available on browser / iOS) */}
          <PWAInstallButton variant="sidebar" />

          {/* Hide HUD */}
          <button
            type="button"
            onClick={onToggleHudHidden}
            aria-label="Hide controls HUD"
            className={`${BASE_BTN_CLASS} ${INACTIVE_BTN_CLASS}`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <EyeOff className="h-4 w-4 shrink-0 text-slate-300" />
              <span className="truncate">Hide HUD</span>
            </span>
          </button>
        </div>
      </aside>
    </>
  );
}
