import {
  FilesetResolver,
  HandLandmarker,
  type HandLandmarkerResult,
} from '@mediapipe/tasks-vision';
import type {
  HandDetectionStatus,
  HandGestureName,
  HandLandmarkPoint,
  HandPoseData,
  TrackedHandData,
} from '../types/assistant';

export interface GestureClassification {
  gesture: Exclude<HandGestureName, 'open_palm_hold'>;
  confidence: number;
  label: string;
}

export interface HandGestureFrameUpdate {
  status: HandDetectionStatus;
  handsCount: number;
  landmarks: HandLandmarkPoint[] | null;
  hands: TrackedHandData[];
  handPose: HandPoseData;
  currentGesture: HandGestureName;
  currentLabel: string;
  confidence: number;
  holdProgress: number;
  lowLightCompensation: boolean;
  error?: string | null;
}

export interface HandGestureTriggeredEvent {
  gesture: HandGestureName;
  label: string;
  confidence: number;
}

export const GESTURE_LABELS: Record<HandGestureName, string> = {
  none: 'No Gesture',
  open_palm: 'Open Palm (Activate / Pause)',
  open_palm_hold: 'Open Palm Hold (Stop Speech)',
  five_fingers: 'Five Fingers (Zoom In)',
  thumbs_up: 'Thumbs Up (Confirm)',
  thumbs_down: 'Thumbs Down (Cancel)',
  index_up: 'Index Finger Up (Navigate)',
  two_fingers: 'Two Fingers (Rotate Map / Media)',
  three_fingers: 'Three Fingers (Roadmap / Satellite)',
  closed_fist: 'Closed Fist (Zoom Out)',
  pinch: 'Pinch (Select Control)',
};

export const HAND_CONNECTIONS: ReadonlyArray<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

function dist2D(a: HandLandmarkPoint, b: HandLandmarkPoint): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

function isFingerExtended(
  landmarks: ReadonlyArray<HandLandmarkPoint>,
  mcpIdx: number,
  pipIdx: number,
  dipIdx: number,
  tipIdx: number,
  palmScale: number
): boolean {
  const wrist = landmarks[0];
  const mcp = landmarks[mcpIdx];
  const pip = landmarks[pipIdx];
  const dip = landmarks[dipIdx];
  const tip = landmarks[tipIdx];

  const dTipWrist = dist2D(tip, wrist);
  const dPipWrist = dist2D(pip, wrist);
  const dDipWrist = dist2D(dip, wrist);
  const dMcpWrist = dist2D(mcp, wrist);

  return (
    dTipWrist > dPipWrist * 1.12 &&
    dTipWrist > dDipWrist * 1.02 &&
    dTipWrist - dMcpWrist > palmScale * 0.48
  );
}

function isFingerCurled(
  landmarks: ReadonlyArray<HandLandmarkPoint>,
  mcpIdx: number,
  pipIdx: number,
  tipIdx: number,
  palmScale: number
): boolean {
  const wrist = landmarks[0];
  const mcp = landmarks[mcpIdx];
  const pip = landmarks[pipIdx];
  const tip = landmarks[tipIdx];

  const dTipWrist = dist2D(tip, wrist);
  const dPipWrist = dist2D(pip, wrist);
  const dTipMcp = dist2D(tip, mcp);

  return dTipWrist <= dPipWrist * 1.05 || dTipMcp < palmScale * 0.56;
}

/**
 * Pure scale-invariant 21-landmark classifier for MYRA's Dual Control & Google Maps hand gestures.
 * Coordinate convention follows MediaPipe normalized image coordinates (y increases downward).
 */
export function classifyHandLandmarks(
  landmarks: ReadonlyArray<HandLandmarkPoint>
): GestureClassification {
  if (!landmarks || landmarks.length < 21) {
    return { gesture: 'none', confidence: 0, label: GESTURE_LABELS.none };
  }

  const wrist = landmarks[0];
  const thumbCmc = landmarks[1];
  const thumbMcp = landmarks[2];
  const thumbIp = landmarks[3];
  const thumbTip = landmarks[4];
  const indexMcp = landmarks[5];
  const indexTip = landmarks[8];
  const middleMcp = landmarks[9];
  const middleTip = landmarks[12];
  const ringTip = landmarks[16];
  const pinkyMcp = landmarks[17];
  const pinkyTip = landmarks[20];

  const palmScale = Math.max(0.05, dist2D(wrist, middleMcp));
  const indexExt = isFingerExtended(landmarks, 5, 6, 7, 8, palmScale);
  const middleExt = isFingerExtended(landmarks, 9, 10, 11, 12, palmScale);
  const ringExt = isFingerExtended(landmarks, 13, 14, 15, 16, palmScale);
  const pinkyExt = isFingerExtended(landmarks, 17, 18, 19, 20, palmScale);

  const indexCurled = isFingerCurled(landmarks, 5, 6, 8, palmScale);
  const middleCurled = isFingerCurled(landmarks, 9, 10, 12, palmScale);
  const ringCurled = isFingerCurled(landmarks, 13, 14, 16, palmScale);
  const pinkyCurled = isFingerCurled(landmarks, 17, 18, 20, palmScale);

  const palmCenter = {
    x: (indexMcp.x + pinkyMcp.x + wrist.x) / 3,
    y: (indexMcp.y + pinkyMcp.y + wrist.y) / 3,
  };
  const thumbOutDist = dist2D(thumbTip, indexMcp) / palmScale;
  const thumbReach = dist2D(thumbTip, palmCenter) / palmScale;
  const thumbStraight = dist2D(thumbTip, thumbCmc) > dist2D(thumbIp, thumbCmc) * 1.12;
  const thumbExtended = thumbStraight && (thumbOutDist > 0.56 || thumbReach > 0.72);

  // Pinch distance between thumb tip (4) and index tip (8)
  const pinchRatio = dist2D(thumbTip, indexTip) / palmScale;

  // 1. Pinch Gesture (Thumb + Index tips meet cleanly, other fingers not clenched)
  if (
    pinchRatio < 0.34 &&
    (middleExt || ringExt || pinkyExt || dist2D(middleTip, wrist) > palmScale * 1.08)
  ) {
    const conf = Math.min(0.99, Math.max(0.7, 1 - pinchRatio * 0.8));
    return {
      gesture: 'pinch',
      confidence: Number(conf.toFixed(2)),
      label: GESTURE_LABELS.pinch,
    };
  }

  // 2. Thumbs Up / Thumbs Down vs Closed Fist (all 4 fingers curled)
  if (indexCurled && middleCurled && ringCurled && pinkyCurled) {
    const dyFromMcp = (thumbTip.y - thumbMcp.y) / palmScale;
    const dyFromIndex = (thumbTip.y - indexMcp.y) / palmScale;
    const dxFromMcp = Math.abs(thumbTip.x - thumbMcp.x) / palmScale;

    if (
      thumbStraight &&
      thumbOutDist > 0.58 &&
      dyFromMcp < -0.3 &&
      dyFromIndex < -0.2 &&
      Math.abs(dyFromMcp) > dxFromMcp * 0.85
    ) {
      const conf = Math.min(0.98, Math.max(0.74, 0.76 + Math.abs(dyFromMcp) * 0.22));
      return {
        gesture: 'thumbs_up',
        confidence: Number(conf.toFixed(2)),
        label: GESTURE_LABELS.thumbs_up,
      };
    }

    if (
      thumbStraight &&
      thumbOutDist > 0.58 &&
      dyFromMcp > 0.3 &&
      dyFromIndex > 0.18 &&
      Math.abs(dyFromMcp) > dxFromMcp * 0.85
    ) {
      const conf = Math.min(0.98, Math.max(0.74, 0.76 + Math.abs(dyFromMcp) * 0.22));
      return {
        gesture: 'thumbs_down',
        confidence: Number(conf.toFixed(2)),
        label: GESTURE_LABELS.thumbs_down,
      };
    }

    // All fingers folded with thumb tucked / non-vertical -> Closed Fist
    return {
      gesture: 'closed_fist',
      confidence: 0.92,
      label: GESTURE_LABELS.closed_fist,
    };
  }

  // 3. All 5 fingers open -> Spread Five Fingers (Zoom In) vs Calm Flat Open Palm (Activate / Pause)
  if (indexExt && middleExt && ringExt && pinkyExt && (thumbExtended || thumbOutDist > 0.45)) {
    const spreadRatio =
      (dist2D(indexTip, middleTip) +
        dist2D(middleTip, ringTip) +
        dist2D(ringTip, pinkyTip)) /
      palmScale;
    if (spreadRatio >= 0.96 && thumbOutDist >= 0.58) {
      return {
        gesture: 'five_fingers',
        confidence: 0.93,
        label: GESTURE_LABELS.five_fingers,
      };
    }
    return {
      gesture: 'open_palm',
      confidence: 0.94,
      label: GESTURE_LABELS.open_palm,
    };
  }

  // 4. Three Fingers (Index + Middle + Ring extended, Pinky curled)
  if (
    indexExt &&
    middleExt &&
    ringExt &&
    pinkyCurled &&
    !pinkyExt &&
    pinchRatio > 0.38 &&
    dist2D(ringTip, wrist) > dist2D(pinkyTip, wrist) * 1.15
  ) {
    return {
      gesture: 'three_fingers',
      confidence: 0.91,
      label: GESTURE_LABELS.three_fingers,
    };
  }

  // 5. Two Fingers (Index + Middle extended, Ring + Pinky curled)
  if (indexExt && middleExt && ringCurled && pinkyCurled && pinchRatio > 0.42) {
    return {
      gesture: 'two_fingers',
      confidence: 0.9,
      label: GESTURE_LABELS.two_fingers,
    };
  }

  // 6. Index Finger Up (Only Index extended; Middle, Ring, Pinky curled)
  if (indexExt && middleCurled && ringCurled && pinkyCurled && pinchRatio > 0.4) {
    return {
      gesture: 'index_up',
      confidence: 0.89,
      label: GESTURE_LABELS.index_up,
    };
  }

  return { gesture: 'none', confidence: 0, label: GESTURE_LABELS.none };
}

export function createEmptyHandPose(timestamp = 0): HandPoseData {
  return {
    detected: false,
    palmX: 0.5,
    palmY: 0.5,
    palmScale: 0,
    pinchRatio: 1,
    tiltRad: 0,
    extendedCount: 0,
    gesture: 'none',
    mirroredX: 0.5,
    timestamp,
  };
}

export function extractHandPose(
  landmarks: ReadonlyArray<HandLandmarkPoint>,
  gesture: HandGestureName = 'none',
  mirroredCamera = true,
  timestamp = performance.now()
): HandPoseData {
  if (!landmarks || landmarks.length < 21) {
    return createEmptyHandPose(timestamp);
  }
  const wrist = landmarks[0];
  const thumbTip = landmarks[4];
  const indexMcp = landmarks[5];
  const indexTip = landmarks[8];
  const middleMcp = landmarks[9];
  const pinkyMcp = landmarks[17];

  const palmScale = Math.max(0.04, dist2D(wrist, middleMcp));
  const palmX = Math.max(
    0,
    Math.min(1, (wrist.x + indexMcp.x + middleMcp.x + pinkyMcp.x) / 4)
  );
  const palmY = Math.max(
    0,
    Math.min(1, (wrist.y + indexMcp.y + middleMcp.y + pinkyMcp.y) / 4)
  );
  const mirroredX = mirroredCamera ? 1 - palmX : palmX;
  const pinchRatio = Math.max(
    0.05,
    Math.min(2.2, dist2D(thumbTip, indexTip) / palmScale)
  );
  const tiltRad = Math.atan2(middleMcp.x - wrist.x, -(middleMcp.y - wrist.y));

  let extendedCount = 0;
  if (isFingerExtended(landmarks, 5, 6, 7, 8, palmScale)) extendedCount++;
  if (isFingerExtended(landmarks, 9, 10, 11, 12, palmScale)) extendedCount++;
  if (isFingerExtended(landmarks, 13, 14, 15, 16, palmScale)) extendedCount++;
  if (isFingerExtended(landmarks, 17, 18, 19, 20, palmScale)) extendedCount++;
  const thumbOut = dist2D(thumbTip, indexMcp) / palmScale;
  const thumbStraight =
    dist2D(thumbTip, landmarks[1]) > dist2D(landmarks[3], landmarks[1]) * 1.12;
  if (thumbStraight && thumbOut > 0.56) extendedCount++;

  return {
    detected: true,
    palmX,
    palmY,
    palmScale,
    pinchRatio,
    tiltRad,
    extendedCount,
    gesture,
    mirroredX,
    timestamp,
  };
}

export function extractTrackedHandData(
  landmarks: ReadonlyArray<HandLandmarkPoint>,
  index: number,
  handedness: 'Left' | 'Right' | 'Unknown',
  gesture: HandGestureName,
  mirroredCamera = true,
  timestamp = performance.now()
): TrackedHandData {
  const pose = extractHandPose(landmarks, gesture, mirroredCamera, timestamp);
  const wrist = landmarks[0];
  const indexMcp = landmarks[5];
  const middleMcp = landmarks[9];
  const pinkyMcp = landmarks[17];

  const palmZ =
    ((wrist?.z ?? 0) +
      (indexMcp?.z ?? 0) +
      (middleMcp?.z ?? 0) +
      (pinkyMcp?.z ?? 0)) /
    4;
  const yawRad = Math.atan2(
    (indexMcp?.z ?? 0) - (pinkyMcp?.z ?? 0),
    Math.max(0.01, Math.abs((indexMcp?.x ?? 0) - (pinkyMcp?.x ?? 0)))
  );

  const isFist =
    gesture === 'closed_fist' ||
    (pose.extendedCount === 0 && gesture !== 'thumbs_up' && gesture !== 'thumbs_down');
  const isOpenPalm =
    gesture === 'open_palm' ||
    gesture === 'five_fingers' ||
    gesture === 'open_palm_hold' ||
    pose.extendedCount >= 4;

  return {
    index,
    handedness,
    detected: pose.detected,
    palmX: pose.palmX,
    palmY: pose.palmY,
    palmZ,
    mirroredX: pose.mirroredX,
    palmScale: pose.palmScale,
    pinchRatio: pose.pinchRatio,
    tiltRad: pose.tiltRad,
    yawRad,
    extendedCount: pose.extendedCount,
    isFist,
    isOpenPalm,
    gesture,
    landmarks: landmarks.map((p) => ({ x: p.x, y: p.y, z: p.z })),
    timestamp,
  };
}

export class HandGestureEngine {
  private landmarker: HandLandmarker | null = null;
  private initPromise: Promise<HandLandmarker> | null = null;
  private running = false;
  private rafId: number | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private lastProcessMs = 0;
  private lastVideoTime = -1;

  // Low-light compensation state
  private workCanvas: HTMLCanvasElement | null = null;
  private lumaCanvas: HTMLCanvasElement | null = null;
  private frameCounter = 0;
  private lowLightMode = false;

  // Stability + Cooldown + Neutral-return latch state
  private mapModeActive = false;
  private candidateGesture: Exclude<HandGestureName, 'open_palm_hold'> = 'none';
  private candidateFrames = 0;
  private candidateStartMs = 0;
  private openPalmHoldFired = false;
  private openPalmQuickFired = false;
  private lastTriggeredByGesture = new Map<HandGestureName, number>();
  private lastGlobalTriggerMs = 0;
  private latchedNeutralGestures = new Set<HandGestureName>();
  private nonMatchFrames = new Map<HandGestureName, number>();

  private isSpeakingProvider: () => boolean = () => false;
  private onFrameCallback: ((update: HandGestureFrameUpdate) => void) | null = null;
  private onTriggerCallback: ((event: HandGestureTriggeredEvent) => void) | null = null;

  setMapModeActive(active: boolean): void {
    this.mapModeActive = active;
    this.latchedNeutralGestures.clear();
    this.nonMatchFrames.clear();
  }

  setCallbacks(
    onFrame: (update: HandGestureFrameUpdate) => void,
    onTrigger: (event: HandGestureTriggeredEvent) => void,
    isSpeakingProvider: () => boolean
  ): void {
    this.onFrameCallback = onFrame;
    this.onTriggerCallback = onTrigger;
    this.isSpeakingProvider = isSpeakingProvider;
  }

  private async ensureLandmarker(): Promise<HandLandmarker> {
    if (this.landmarker) return this.landmarker;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
      try {
        const lm = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: '/mediapipe/hand_landmarker.task',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.55,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
        this.landmarker = lm;
        return lm;
      } catch {
        const lmCpu = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: '/mediapipe/hand_landmarker.task',
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.55,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
        this.landmarker = lmCpu;
        return lmCpu;
      }
    })().catch((err) => {
      this.initPromise = null;
      throw err;
    });

    return this.initPromise;
  }

  async start(videoEl: HTMLVideoElement): Promise<void> {
    this.videoEl = videoEl;
    if (this.running) return;
    this.running = true;

    this.onFrameCallback?.({
      status: 'loading',
      handsCount: 0,
      landmarks: null,
      hands: [],
      handPose: createEmptyHandPose(performance.now()),
      currentGesture: 'none',
      currentLabel: GESTURE_LABELS.none,
      confidence: 0,
      holdProgress: 0,
      lowLightCompensation: this.lowLightMode,
      error: null,
    });

    try {
      await this.ensureLandmarker();
    } catch (err) {
      this.running = false;
      const msg =
        err instanceof Error
          ? err.message
          : 'Failed to initialize MediaPipe HandLandmarker.';
      this.onFrameCallback?.({
        status: 'error',
        handsCount: 0,
        landmarks: null,
        hands: [],
        handPose: createEmptyHandPose(performance.now()),
        currentGesture: 'none',
        currentLabel: GESTURE_LABELS.none,
        confidence: 0,
        holdProgress: 0,
        lowLightCompensation: false,
        error: msg,
      });
      return;
    }

    if (!this.running) return;

    this.onFrameCallback?.({
      status: 'ready',
      handsCount: 0,
      landmarks: null,
      hands: [],
      handPose: createEmptyHandPose(performance.now()),
      currentGesture: 'none',
      currentLabel: GESTURE_LABELS.none,
      confidence: 0,
      holdProgress: 0,
      lowLightCompensation: this.lowLightMode,
      error: null,
    });

    const loop = () => {
      if (!this.running) return;
      this.processCurrentFrame();
      this.rafId = window.requestAnimationFrame(loop);
    };
    this.rafId = window.requestAnimationFrame(loop);
  }

  stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.videoEl = null;
    this.lastVideoTime = -1;
    this.candidateGesture = 'none';
    this.candidateFrames = 0;
    this.openPalmHoldFired = false;
    this.openPalmQuickFired = false;
    this.latchedNeutralGestures.clear();
    this.nonMatchFrames.clear();
    this.onFrameCallback?.({
      status: 'off',
      handsCount: 0,
      landmarks: null,
      hands: [],
      handPose: createEmptyHandPose(performance.now()),
      currentGesture: 'none',
      currentLabel: GESTURE_LABELS.none,
      confidence: 0,
      holdProgress: 0,
      lowLightCompensation: false,
      error: null,
    });
  }

  dispose(): void {
    this.stop();
    if (this.landmarker) {
      try {
        this.landmarker.close();
      } catch {
        // Ignore close errors
      }
      this.landmarker = null;
    }
    this.initPromise = null;
    this.workCanvas = null;
    this.lumaCanvas = null;
  }

  private sampleLowLight(video: HTMLVideoElement): void {
    if (this.frameCounter % 24 !== 0) return;
    if (!this.lumaCanvas) {
      this.lumaCanvas = document.createElement('canvas');
      this.lumaCanvas.width = 64;
      this.lumaCanvas.height = 48;
    }
    const ctx = this.lumaCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, 64, 48);
    const data = ctx.getImageData(0, 0, 64, 48).data;
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) {
      sum += data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
    }
    const avgLuma = sum / (data.length / 4);
    this.lowLightMode = avgLuma < 72;
  }

  private getDetectionSource(
    video: HTMLVideoElement
  ): HTMLVideoElement | HTMLCanvasElement {
    this.sampleLowLight(video);
    if (!this.lowLightMode) {
      return video;
    }
    const targetW = Math.min(640, Math.max(320, video.videoWidth || 640));
    const targetH = Math.min(480, Math.max(240, video.videoHeight || 480));
    if (!this.workCanvas) {
      this.workCanvas = document.createElement('canvas');
    }
    if (this.workCanvas.width !== targetW || this.workCanvas.height !== targetH) {
      this.workCanvas.width = targetW;
      this.workCanvas.height = targetH;
    }
    const ctx = this.workCanvas.getContext('2d');
    if (!ctx) return video;
    ctx.filter = 'brightness(1.38) contrast(1.22)';
    ctx.drawImage(video, 0, 0, targetW, targetH);
    ctx.filter = 'none';
    return this.workCanvas;
  }

  private canTrigger(gesture: HandGestureName, nowMs: number): boolean {
    if (this.latchedNeutralGestures.has(gesture)) {
      return false;
    }
    const minGlobalGap = this.mapModeActive ? 320 : 460;
    if (nowMs - this.lastGlobalTriggerMs < minGlobalGap) {
      return false;
    }
    const cooldownMs =
      gesture === 'index_up'
        ? 950
        : gesture === 'five_fingers' || gesture === 'closed_fist' || gesture === 'three_fingers'
          ? 1100
          : gesture === 'open_palm' || gesture === 'two_fingers'
            ? this.mapModeActive
              ? 1250
              : 1800
            : 1450;
    const last = this.lastTriggeredByGesture.get(gesture) ?? 0;
    return nowMs - last >= cooldownMs;
  }

  private updateNeutralLatches(activeGesture: HandGestureName): void {
    for (const latched of Array.from(this.latchedNeutralGestures)) {
      if (activeGesture === latched) {
        this.nonMatchFrames.set(latched, 0);
      } else {
        const nextCount = (this.nonMatchFrames.get(latched) ?? 0) + 1;
        if (nextCount >= 2) {
          this.latchedNeutralGestures.delete(latched);
          this.nonMatchFrames.delete(latched);
        } else {
          this.nonMatchFrames.set(latched, nextCount);
        }
      }
    }
  }

  private fireTrigger(
    gesture: HandGestureName,
    confidence: number,
    nowMs: number,
    latchUntilNeutral = false
  ): void {
    this.lastTriggeredByGesture.set(gesture, nowMs);
    this.lastGlobalTriggerMs = nowMs;
    if (latchUntilNeutral) {
      this.latchedNeutralGestures.add(gesture);
      this.nonMatchFrames.set(gesture, 0);
    }
    this.onTriggerCallback?.({
      gesture,
      label: GESTURE_LABELS[gesture],
      confidence,
    });
  }

  private processCurrentFrame(): void {
    const video = this.videoEl;
    const lm = this.landmarker;
    if (!video || !lm || video.readyState < 2 || !video.videoWidth) {
      return;
    }

    const nowMs = performance.now();
    // Cap inference rate around ~18 FPS so CPU/GPU stays smooth alongside avatar rendering
    if (nowMs - this.lastProcessMs < 54) {
      return;
    }
    if (video.currentTime === this.lastVideoTime) {
      return;
    }
    this.lastProcessMs = nowMs;
    this.lastVideoTime = video.currentTime;
    this.frameCounter += 1;

    let result: HandLandmarkerResult;
    try {
      const source = this.getDetectionSource(video);
      result = lm.detectForVideo(source, Math.round(nowMs));
    } catch {
      return;
    }

    const rawHands = result.landmarks ?? [];
    if (rawHands.length === 0) {
      this.candidateGesture = 'none';
      this.candidateFrames = 0;
      this.openPalmHoldFired = false;
      this.openPalmQuickFired = false;
      this.latchedNeutralGestures.clear();
      this.nonMatchFrames.clear();
      this.onFrameCallback?.({
        status: 'no_hand',
        handsCount: 0,
        landmarks: null,
        hands: [],
        handPose: createEmptyHandPose(nowMs),
        currentGesture: 'none',
        currentLabel: GESTURE_LABELS.none,
        confidence: 0,
        holdProgress: 0,
        lowLightCompensation: this.lowLightMode,
        error: null,
      });
      return;
    }

    const handLandmarks: HandLandmarkPoint[] = rawHands[0].map((p) => ({
      x: p.x,
      y: p.y,
      z: p.z,
    }));

    const rawClassified = classifyHandLandmarks(handLandmarks);
    // Outside Map Mode, fold five_fingers into open_palm so existing MYRA gestures stay identical
    const classified: GestureClassification =
      !this.mapModeActive && rawClassified.gesture === 'five_fingers'
        ? {
            gesture: 'open_palm',
            confidence: rawClassified.confidence,
            label: GESTURE_LABELS.open_palm,
          }
        : rawClassified;

    this.updateNeutralLatches(classified.gesture);

    if (classified.gesture !== this.candidateGesture) {
      this.candidateGesture = classified.gesture;
      this.candidateFrames = classified.gesture === 'none' ? 0 : 1;
      this.candidateStartMs = nowMs;
      this.openPalmHoldFired = false;
      this.openPalmQuickFired = false;
    } else if (classified.gesture !== 'none') {
      this.candidateFrames += 1;
    }

    let displayGesture: HandGestureName = classified.gesture;
    let displayLabel = classified.label;
    let holdProgress = 0;

    if (classified.gesture === 'open_palm') {
      const heldMs = nowMs - this.candidateStartMs;
      const myraSpeaking = this.isSpeakingProvider();
      if (this.mapModeActive) {
        holdProgress = Math.min(1, this.candidateFrames / 4);
        if (
          this.candidateFrames >= 4 &&
          heldMs >= 200 &&
          !this.openPalmQuickFired &&
          this.canTrigger('open_palm', nowMs)
        ) {
          this.openPalmQuickFired = true;
          this.fireTrigger('open_palm', classified.confidence, nowMs, true);
        }
      } else {
        const holdTargetMs = myraSpeaking ? 580 : 980;
        holdProgress = Math.min(1, heldMs / holdTargetMs);

        if (myraSpeaking) {
          displayGesture = 'open_palm_hold';
          displayLabel = GESTURE_LABELS.open_palm_hold;
          if (
            this.candidateFrames >= 4 &&
            heldMs >= holdTargetMs &&
            !this.openPalmHoldFired &&
            this.canTrigger('open_palm_hold', nowMs)
          ) {
            this.openPalmHoldFired = true;
            this.fireTrigger('open_palm_hold', classified.confidence, nowMs);
          }
        } else {
          if (
            this.candidateFrames >= 4 &&
            heldMs >= 260 &&
            !this.openPalmQuickFired &&
            this.canTrigger('open_palm', nowMs)
          ) {
            this.openPalmQuickFired = true;
            this.fireTrigger('open_palm', classified.confidence, nowMs);
          } else if (
            this.candidateFrames >= 6 &&
            heldMs >= holdTargetMs &&
            !this.openPalmHoldFired &&
            this.canTrigger('open_palm_hold', nowMs)
          ) {
            this.openPalmHoldFired = true;
            displayGesture = 'open_palm_hold';
            displayLabel = GESTURE_LABELS.open_palm_hold;
            this.fireTrigger('open_palm_hold', classified.confidence, nowMs);
          }
        }
      }
    } else if (classified.gesture !== 'none') {
      const requiredFrames =
        this.mapModeActive && classified.gesture === 'two_fingers' ? 3 : 4;
      holdProgress = Math.min(1, this.candidateFrames / requiredFrames);
      const shouldLatchUntilNeutral =
        classified.gesture === 'three_fingers' ||
        classified.gesture === 'closed_fist' ||
        classified.gesture === 'five_fingers';
      if (
        this.candidateFrames === requiredFrames &&
        this.canTrigger(classified.gesture, nowMs)
      ) {
        this.fireTrigger(
          classified.gesture,
          classified.confidence,
          nowMs,
          shouldLatchUntilNeutral
        );
      }
    }

    const handPose = extractHandPose(handLandmarks, displayGesture, true, nowMs);
    const trackedHands: TrackedHandData[] = rawHands.slice(0, 2).map((pts, idx) => {
      const mappedPts: HandLandmarkPoint[] = pts.map((p) => ({
        x: p.x,
        y: p.y,
        z: p.z,
      }));
      const rawCat = result.handednesses?.[idx]?.[0]?.categoryName;
      const handedness: 'Left' | 'Right' | 'Unknown' =
        rawCat === 'Left' || rawCat === 'Right' ? rawCat : 'Unknown';
      const handClass =
        idx === 0 ? displayGesture : classifyHandLandmarks(mappedPts).gesture;
      return extractTrackedHandData(
        mappedPts,
        idx,
        handedness,
        handClass,
        true,
        nowMs
      );
    });

    this.onFrameCallback?.({
      status: 'hand_detected',
      handsCount: rawHands.length,
      landmarks: handLandmarks,
      hands: trackedHands,
      handPose,
      currentGesture: displayGesture,
      currentLabel: displayLabel,
      confidence: classified.confidence,
      holdProgress,
      lowLightCompensation: this.lowLightMode,
      error: null,
    });
  }
}
