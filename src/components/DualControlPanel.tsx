import { useEffect, useRef } from 'react';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  Check,
  Hand,
  Mic,
  MicOff,
  OctagonAlert,
  ShieldAlert,
  ShieldCheck,
  SwitchCamera,
  Volume2,
  X,
} from 'lucide-react';
import { HAND_CONNECTIONS } from '../services/HandGestureEngine';
import type { MyraAssistant } from '../services/MyraAssistant';
import type {
  AssistantSnapshot,
  HandDetectionStatus,
  TrackedHandData,
  VoiceRecognitionStatus,
} from '../types/assistant';

interface DualControlPanelProps {
  assistant: MyraAssistant;
  snapshot: AssistantSnapshot;
  accentTextClass: string;
  onClose: () => void;
}

function drawDualHandsOverlay(
  canvas: HTMLCanvasElement,
  hands: TrackedHandData[],
  mirrored: boolean
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  if (!hands.length) return;

  const mapX = (x: number) => (mirrored ? (1 - x) * w : x * w);
  const mapY = (y: number) => y * h;
  const lineColors = ['rgba(34, 211, 238, 0.92)', 'rgba(192, 132, 252, 0.92)'];
  const tipColors = ['#34d399', '#e879f9'];

  for (let hIdx = 0; hIdx < hands.length; hIdx++) {
    const landmarks = hands[hIdx].landmarks;
    if (!landmarks || landmarks.length < 21) continue;

    ctx.lineWidth = 2;
    ctx.strokeStyle = lineColors[hIdx % lineColors.length];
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
      const x = mapX(pt.x);
      const y = mapY(pt.y);
      const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
      ctx.beginPath();
      ctx.arc(x, y, isTip ? 4.2 : 2.8, 0, Math.PI * 2);
      ctx.fillStyle = isTip ? tipColors[hIdx % tipColors.length] : '#e2e8f0';
      ctx.fill();
    }
  }
}

function formatHandStatusLabel(status: HandDetectionStatus): {
  text: string;
  toneClass: string;
} {
  switch (status) {
    case 'hand_detected':
      return { text: 'Hand Detected', toneClass: 'text-emerald-300' };
    case 'ready':
    case 'no_hand':
      return { text: 'Ready · Show Hand', toneClass: 'text-cyan-300' };
    case 'loading':
      return { text: 'Loading Hand Model…', toneClass: 'text-amber-300' };
    case 'error':
      return { text: 'Camera / Model Error', toneClass: 'text-rose-300' };
    case 'off':
    default:
      return { text: 'Off', toneClass: 'text-slate-400' };
  }
}

function formatMicStatusLabel(
  snapshot: AssistantSnapshot,
  voiceStatus: VoiceRecognitionStatus
): { text: string; toneClass: string } {
  if (snapshot.micPermission === 'denied') {
    return { text: 'Mic Permission Denied', toneClass: 'text-rose-300' };
  }
  if (snapshot.isMuted) {
    return { text: 'Muted', toneClass: 'text-amber-300' };
  }
  if (snapshot.connectionStatus === 'connected') {
    return { text: 'Live Voice Mic Active', toneClass: 'text-emerald-300' };
  }
  switch (voiceStatus) {
    case 'listening':
      return { text: 'Listening (Commands)', toneClass: 'text-emerald-300' };
    case 'paused':
      return { text: 'Paused During Speech', toneClass: 'text-cyan-300' };
    case 'unsupported':
      return { text: 'Use Live Mic (API Unsupported)', toneClass: 'text-amber-300' };
    case 'error':
      return { text: 'Mic Error', toneClass: 'text-rose-300' };
    case 'off':
    default:
      return { text: 'Standby (Off)', toneClass: 'text-slate-400' };
  }
}

export function DualControlPanel({
  assistant,
  snapshot,
  accentTextClass,
  onClose,
}: DualControlPanelProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const dual = snapshot.dualControl;
  const mirrored = snapshot.cameraFacingMode === 'user';
  const cameraOn = snapshot.cameraStatus === 'active';
  const controlsList = assistant.getNavigationControls();

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    const stream = cameraOn ? assistant.getCameraStream() : null;
    if (videoEl.srcObject !== stream) {
      videoEl.srcObject = stream;
    }
    if (stream) {
      void videoEl.play().catch(() => {});
    }
  }, [assistant, cameraOn, snapshot.cameraFacingMode]);

  useEffect(() => {
    const unsub = assistant.subscribeDualHands((frame) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      drawDualHandsOverlay(canvas, frame.hands, mirrored);
    });
    return unsub;
  }, [assistant, mirrored]);

  const handStatus = formatHandStatusLabel(dual.handDetectionStatus);
  const micStatus = formatMicStatusLabel(snapshot, dual.voiceRecognitionStatus);

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/50">
      <div
        className="flex-1"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        aria-label="MYRA Dual Control Panel"
        className="flex h-full w-full max-w-lg flex-col border-l border-white/12 bg-[#080b16]/98 p-5 shadow-2xl"
      >
        {/* Header + Emergency Stop */}
        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <Hand className={`h-5 w-5 shrink-0 ${accentTextClass}`} />
            <div className="min-w-0">
              <h2 className="truncate text-base font-semibold text-white">
                MYRA Dual Control Panel
              </h2>
              <p className="truncate text-[11px] text-slate-400">
                Hand Gestures &amp; Bengali / English Voice Commands
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void assistant.triggerEmergencyStop()}
              aria-label="Emergency Stop All Controls"
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-500/60 bg-rose-600/25 px-3 text-xs font-semibold text-rose-100 transition-colors hover:bg-rose-600/40 whitespace-nowrap"
            >
              <OctagonAlert className="h-4 w-4 text-rose-300" />
              <span>Emergency Stop</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close control panel"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="mt-4 flex flex-1 flex-col gap-4 overflow-y-auto pr-1">
          {/* Pending Confirmation Banner */}
          {dual.pendingConfirmation && (
            <section
              role="alertdialog"
              aria-label="Confirm sensitive action"
              className="rounded-xl border border-amber-400/55 bg-[#1b1507] p-4"
            >
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
                <div className="flex-1">
                  <p className="text-xs font-semibold tracking-wider text-amber-200 uppercase">
                    Confirmation Required
                  </p>
                  <p className="mt-1 text-sm font-medium text-white">
                    {dual.pendingConfirmation.description}
                  </p>
                  <p className="mt-1 text-xs text-amber-200/80">
                    Show <strong>Thumbs Up</strong> or say{' '}
                    <strong>&ldquo;Confirm / হ্যাঁ&rdquo;</strong> to proceed, or{' '}
                    <strong>Thumbs Down / &ldquo;Cancel / না&rdquo;</strong>.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void assistant.confirmPendingDualAction()}
                      className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-3 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/30 whitespace-nowrap"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Confirm Action</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => assistant.cancelPendingDualAction()}
                      className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-rose-400/45 bg-rose-500/15 px-3 text-xs font-semibold text-rose-100 hover:bg-rose-500/25 whitespace-nowrap"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Cancel</span>
                    </button>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Master Toggles: Camera ON/OFF, Gesture Control ON/OFF, Voice Control ON/OFF */}
          <section className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => void assistant.toggleCamera()}
              aria-pressed={cameraOn}
              className={`flex min-h-[54px] items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                cameraOn
                  ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-100'
                  : 'border-white/12 bg-[#0d1222] text-slate-300 hover:border-white/25'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {cameraOn ? (
                  <Camera className="h-4 w-4 shrink-0 text-emerald-300" />
                ) : (
                  <CameraOff className="h-4 w-4 shrink-0 text-slate-400" />
                )}
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-400">
                    Camera
                  </div>
                  <div className="truncate text-xs font-semibold">
                    {cameraOn
                      ? 'ON'
                      : snapshot.cameraStatus === 'starting'
                        ? 'Starting…'
                        : 'OFF'}
                  </div>
                </div>
              </div>
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  cameraOn ? 'bg-emerald-400' : 'bg-slate-600'
                }`}
              />
            </button>

            <button
              type="button"
              onClick={() =>
                void assistant.setGestureControlEnabled(!dual.gestureControlEnabled)
              }
              aria-pressed={dual.gestureControlEnabled}
              className={`flex min-h-[54px] items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                dual.gestureControlEnabled
                  ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-100'
                  : 'border-white/12 bg-[#0d1222] text-slate-300 hover:border-white/25'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Hand
                  className={`h-4 w-4 shrink-0 ${
                    dual.gestureControlEnabled ? 'text-cyan-300' : 'text-slate-400'
                  }`}
                />
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-400">
                    Gesture Control
                  </div>
                  <div className="truncate text-xs font-semibold">
                    {dual.gestureControlEnabled ? 'ON' : 'OFF'}
                  </div>
                </div>
              </div>
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  dual.gestureControlEnabled ? 'bg-cyan-400' : 'bg-slate-600'
                }`}
              />
            </button>

            <button
              type="button"
              onClick={() =>
                assistant.setVoiceControlEnabled(!dual.voiceControlEnabled)
              }
              aria-pressed={dual.voiceControlEnabled}
              className={`flex min-h-[54px] items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                dual.voiceControlEnabled
                  ? 'border-sky-400/50 bg-sky-500/15 text-sky-100'
                  : 'border-white/12 bg-[#0d1222] text-slate-300 hover:border-white/25'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {dual.voiceControlEnabled ? (
                  <Mic className="h-4 w-4 shrink-0 text-sky-300" />
                ) : (
                  <MicOff className="h-4 w-4 shrink-0 text-slate-400" />
                )}
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-400">
                    Voice Control
                  </div>
                  <div className="truncate text-xs font-semibold">
                    {dual.voiceControlEnabled ? 'ON' : 'OFF'}
                  </div>
                </div>
              </div>
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  dual.voiceControlEnabled ? 'bg-sky-400' : 'bg-slate-600'
                }`}
              />
            </button>
          </section>

          {/* Error Messages (Camera or Microphone permissions / errors) */}
          {(snapshot.cameraError ||
            dual.handDetectionError ||
            dual.voiceRecognitionError) && (
            <section className="rounded-xl border border-rose-500/40 bg-rose-950/35 p-3 text-xs text-rose-100">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
                <div className="space-y-1">
                  {snapshot.cameraError && <p>{snapshot.cameraError}</p>}
                  {dual.handDetectionError &&
                    dual.handDetectionError !== snapshot.cameraError && (
                      <p>{dual.handDetectionError}</p>
                    )}
                  {dual.voiceRecognitionError && (
                    <p>{dual.voiceRecognitionError}</p>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* Live Camera Preview + 21-Point Hand Skeleton Canvas */}
          <section className="overflow-hidden rounded-xl border border-white/10 bg-[#0d1222]">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 px-3.5 py-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    cameraOn ? 'bg-emerald-400' : 'bg-slate-600'
                  }`}
                />
                <span className="truncate text-xs font-semibold text-white">
                  Live Camera &amp; Hand Tracking
                </span>
                {dual.lowLightCompensation && cameraOn && (
                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-200 whitespace-nowrap">
                    Low-Light Boost
                  </span>
                )}
              </div>

              {cameraOn && (
                <button
                  type="button"
                  onClick={() => void assistant.switchCameraFacing()}
                  aria-label="Switch camera facing mode"
                  className="flex min-h-[34px] items-center gap-1 rounded-lg border border-white/10 px-2 text-[11px] font-medium text-slate-300 hover:bg-white/10 hover:text-white whitespace-nowrap"
                >
                  <SwitchCamera className="h-3.5 w-3.5" />
                  <span>{mirrored ? 'Front' : 'Rear'}</span>
                </button>
              )}
            </div>

            <div className="relative aspect-video w-full bg-[#04060d]">
              {cameraOn ? (
                <>
                  <video
                    ref={videoRef}
                    muted
                    playsInline
                    autoPlay
                    className={`h-full w-full object-cover ${
                      mirrored ? '-scale-x-100' : ''
                    }`}
                  />
                  <canvas
                    ref={canvasRef}
                    width={640}
                    height={360}
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                  />
                  {dual.currentGesture !== 'none' && (
                    <div className="pointer-events-none absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 rounded-lg border border-cyan-400/40 bg-[#070a15]/90 px-3 py-1.5">
                      <span className="truncate text-xs font-semibold text-cyan-200">
                        {dual.currentGestureLabel}
                      </span>
                      <span className="font-mono-tabular shrink-0 text-[11px] text-emerald-300">
                        {Math.round(dual.currentGestureConfidence * 100)}%
                      </span>
                    </div>
                  )}
                </>
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center">
                  <CameraOff className="h-7 w-7 text-slate-600" />
                  <p className="text-xs text-slate-400">
                    Camera is currently off. Turn on Camera or Gesture Control to
                    track hand gestures locally.
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-white/10 px-3.5 py-2 text-[11px] text-slate-400">
              <div className="flex items-center gap-1.5 min-w-0">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span className="truncate">
                  Local MediaPipe tracking · Never recorded or uploaded
                </span>
              </div>
              {snapshot.cameraResolution && (
                <span className="font-mono-tabular shrink-0 text-slate-500">
                  {snapshot.cameraResolution}
                </span>
              )}
            </div>
          </section>

          {/* Status & Recognition Readout Grid */}
          <section className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-white/10 bg-[#0d1222] p-3">
              <div className="text-[11px] font-medium text-slate-400">
                Microphone Status
              </div>
              <div className={`mt-1 text-xs font-semibold ${micStatus.toneClass}`}>
                {micStatus.text}
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#0d1222] p-3">
              <div className="text-[11px] font-medium text-slate-400">
                Hand Detection
              </div>
              <div className={`mt-1 text-xs font-semibold ${handStatus.toneClass}`}>
                {handStatus.text}
              </div>
            </div>

            <div className="col-span-2 rounded-xl border border-white/10 bg-[#0d1222] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-400">
                  Recognized Gesture
                </span>
                {dual.gestureHoldProgress > 0 && (
                  <span className="font-mono-tabular text-[11px] text-cyan-300">
                    Hold {Math.round(dual.gestureHoldProgress * 100)}%
                  </span>
                )}
              </div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-white">
                  {dual.currentGestureLabel}
                </span>
                {dual.lastExecutedGesture && (
                  <span className="truncate text-[11px] text-emerald-300">
                    Last: {dual.lastExecutedGesture.action}
                  </span>
                )}
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full bg-cyan-400 transition-all duration-100"
                  style={{
                    width: `${Math.round(dual.gestureHoldProgress * 100)}%`,
                  }}
                />
              </div>
            </div>

            <div className="col-span-2 rounded-xl border border-white/10 bg-[#0d1222] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-400">
                  Recognized Voice Command
                </span>
                {dual.lastVoiceCommand && (
                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                    {dual.lastVoiceCommand.language}
                  </span>
                )}
              </div>
              {dual.lastVoiceCommand ? (
                <div className="mt-1">
                  <div className="text-sm font-semibold text-white">
                    {dual.lastVoiceCommand.intent}
                  </div>
                  <div className="mt-0.5 truncate text-xs text-slate-400">
                    &ldquo;{dual.lastVoiceCommand.transcript}&rdquo;
                  </div>
                </div>
              ) : (
                <div className="mt-1 text-xs text-slate-400">
                  Say &ldquo;Hey MYRA, wake up&rdquo;, &ldquo;MYRA, open
                  YouTube&rdquo;, or &ldquo;সময় কত&rdquo;
                </div>
              )}
            </div>
          </section>

          {/* Interactive On-Screen Controls (Index Finger Up -> Highlight, Pinch -> Select) */}
          <section className="rounded-xl border border-white/10 bg-[#0d1222] p-3.5">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/10">
              <div>
                <h3 className="text-xs font-semibold text-white">
                  On-Screen Quick Controls
                </h3>
                <p className="text-[11px] text-slate-400">
                  Index Finger Up navigates · Pinch or click triggers
                </p>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
                <Volume2 className="h-3.5 w-3.5 text-cyan-300" />
                <span className="font-mono-tabular">
                  {snapshot.isSpeakerMuted
                    ? '0%'
                    : `${snapshot.personalitySettings.outputVolume}%`}
                </span>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              {controlsList.map((item, idx) => {
                const isSelected = dual.navigationIndex === idx;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() =>
                      void assistant.triggerOnScreenControl(idx, 'ui')
                    }
                    className={`flex min-h-[44px] items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                      isSelected
                        ? item.destructive
                          ? 'border-amber-400/70 bg-amber-500/20 text-amber-100'
                          : 'border-cyan-400/75 bg-cyan-500/20 text-white'
                        : 'border-white/10 bg-[#080b16] text-slate-300 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <span className="truncate">{item.label}</span>
                    {isSelected && (
                      <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-cyan-300">
                        Focus
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Bilingual Gesture & Voice Reference */}
          <section className="rounded-xl border border-white/10 bg-[#0d1222] p-3.5">
            <h3 className="text-xs font-semibold text-white">
              Supported Gestures &amp; Voice Commands
            </h3>
            <div className="mt-2.5 grid grid-cols-1 gap-3 text-[11px] text-slate-300 sm:grid-cols-2">
              <div className="space-y-1">
                <p className="font-semibold text-cyan-300">Hand Gestures</p>
                <p>Open Palm — Activate MYRA</p>
                <p>Open Palm (Hold) — Stop MYRA speech</p>
                <p>Thumbs Up — Confirm action</p>
                <p>Thumbs Down — Cancel action</p>
                <p>Index Finger Up — Next control</p>
                <p>Two Fingers — Pause / resume media</p>
                <p>Pinch — Select focused control</p>
              </div>
              <div className="space-y-1">
                <p className="font-semibold text-sky-300">
                  Voice (English &amp; বাংলা)
                </p>
                <p>&ldquo;Hey MYRA, wake up&rdquo; / &ldquo;মাইরা জাগো&rdquo;</p>
                <p>&ldquo;MYRA, open YouTube&rdquo; / &ldquo;ইউটিউব খোলো&rdquo;</p>
                <p>&ldquo;Increase / decrease volume&rdquo; / &ldquo;ভলিউম বাড়াও&rdquo;</p>
                <p>&ldquo;Pause&rdquo; / &ldquo;Resume&rdquo; / &ldquo;পজ করো&rdquo;</p>
                <p>&ldquo;Stop speaking&rdquo; / &ldquo;কথা বলা থামাও&rdquo;</p>
                <p>&ldquo;Tell me the time&rdquo; / &ldquo;সময় কত&rdquo;</p>
                <p>&ldquo;Close current tab&rdquo; (asks confirmation)</p>
              </div>
            </div>
            <p className="mt-2.5 border-t border-white/10 pt-2 text-[11px] text-slate-400">
              Automation scope: controls MYRA&apos;s audio, embedded YouTube, and
              MYRA Chrome tabs directly. Full OS actions require connecting the
              optional Laptop Bridge ({snapshot.laptopBridgeStatus === 'connected' ? 'connected' : 'not connected'}).
            </p>
          </section>
        </div>
      </aside>
    </div>
  );
}
