import { useEffect, useRef } from 'react';
import frontAvatarUrl from '../assets/images/myra_avatar_front_1796895800418.jpg';
import leftViewAvatarUrl from '../assets/images/myra_avatar_right_v2_1796895835891.jpg';
import rightViewAvatarUrl from '../assets/images/myra_avatar_left_1796895799387.jpg';
import backAvatarUrl from '../assets/images/myra_avatar_back_v2_1796895834444.jpg';
import type { RoomAvatarAnchor } from '../three/AssistantScene';
import type { AmbientMood, CameraPreset, LipSyncFrame } from '../types/assistant';

export type AvatarViewDirection = 'front' | 'left' | 'right' | 'back';

export function presetToAvatarView(preset: CameraPreset): AvatarViewDirection {
  switch (preset) {
    case 'leftside':
      return 'left';
    case 'rightside':
      return 'right';
    case 'back':
      return 'back';
    default:
      return 'front';
  }
}

export function azimuthToAvatarView(azimuthRad: number): AvatarViewDirection {
  const deg = (azimuthRad * 180) / Math.PI;
  if (deg >= 45 && deg <= 135) return 'left';
  if (deg <= -45 && deg >= -135) return 'right';
  if (Math.abs(deg) > 135) return 'back';
  return 'front';
}

interface Avatar2DStageProps {
  cameraPreset: CameraPreset;
  ambientMood: AmbientMood;
  anchorRef: { current: RoomAvatarAnchor | null };
  getLipSyncFrame: () => LipSyncFrame;
  onActiveViewChange?: (view: AvatarViewDirection) => void;
}

interface RegionBox {
  cx: number;
  cy: number;
  w: number;
  h: number;
}

interface ViewLandmarkPreset {
  hasFace: boolean;
  neckPivotY: number;
  headCenterX: number;
  leftEye: RegionBox;
  rightEye: RegionBox;
  mouth: RegionBox;
  headBottomSplitY: number;
}

const VIEW_URLS: Record<AvatarViewDirection, string> = {
  front: frontAvatarUrl,
  left: leftViewAvatarUrl,
  right: rightViewAvatarUrl,
  back: backAvatarUrl,
};

// Pixel-verified landmarks measured directly from the 896x1200 studio assets
const RAW_LANDMARKS: Record<AvatarViewDirection, ViewLandmarkPreset> = {
  front: {
    hasFace: true,
    neckPivotY: 0.236,
    headCenterX: 0.514,
    leftEye: { cx: 0.4821, cy: 0.1427, w: 0.036, h: 0.017 },
    rightEye: { cx: 0.5501, cy: 0.1409, w: 0.036, h: 0.017 },
    mouth: { cx: 0.514, cy: 0.1875, w: 0.0502, h: 0.018 },
    headBottomSplitY: 0.252,
  },
  left: {
    hasFace: true,
    neckPivotY: 0.232,
    headCenterX: 0.5,
    leftEye: { cx: 0.4609, cy: 0.137, w: 0.028, h: 0.016 },
    rightEye: { cx: 0.5079, cy: 0.1416, w: 0.033, h: 0.017 },
    mouth: { cx: 0.4877, cy: 0.1842, w: 0.037, h: 0.017 },
    headBottomSplitY: 0.246,
  },
  right: {
    hasFace: true,
    neckPivotY: 0.252,
    headCenterX: 0.5,
    leftEye: { cx: 0.4931, cy: 0.1611, w: 0.032, h: 0.017 },
    rightEye: { cx: 0.5328, cy: 0.1627, w: 0.026, h: 0.016 },
    mouth: { cx: 0.5112, cy: 0.2033, w: 0.037, h: 0.017 },
    headBottomSplitY: 0.264,
  },
  back: {
    hasFace: false,
    neckPivotY: 0.235,
    headCenterX: 0.505,
    leftEye: { cx: 0.5, cy: 0.15, w: 0.03, h: 0.015 },
    rightEye: { cx: 0.5, cy: 0.15, w: 0.03, h: 0.015 },
    mouth: { cx: 0.5, cy: 0.19, w: 0.04, h: 0.015 },
    headBottomSplitY: 0.25,
  },
};

interface CalibratedEye {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  skinR: number;
  skinG: number;
  skinB: number;
  lashR: number;
  lashG: number;
  lashB: number;
}

interface CalibratedMouth {
  cx: number;
  seamY: number;
  w: number;
  h: number;
  upperLipR: number;
  upperLipG: number;
  upperLipB: number;
  lowerLipR: number;
  lowerLipG: number;
  lowerLipB: number;
}

interface ProcessedViewAsset {
  direction: AvatarViewDirection;
  fullCanvas: HTMLCanvasElement;
  bodyCanvas: HTMLCanvasElement;
  headCanvas: HTMLCanvasElement;
  width: number;
  height: number;
  hasFace: boolean;
  neckPivotX: number;
  neckPivotY: number;
  leftEye: CalibratedEye | null;
  rightEye: CalibratedEye | null;
  mouth: CalibratedMouth | null;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

function rgbStr(r: number, g: number, b: number, a = 1): string {
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a})`;
}

function sampleAverageColor(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  cx: number,
  cy: number,
  radius: number
): [number, number, number] {
  let rs = 0;
  let gs = 0;
  let bs = 0;
  let count = 0;
  const x0 = Math.max(0, Math.floor(cx - radius));
  const x1 = Math.min(w - 1, Math.ceil(cx + radius));
  const y0 = Math.max(0, Math.floor(cy - radius));
  const y1 = Math.min(h - 1, Math.ceil(cy + radius));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const idx = (y * w + x) * 4;
      if (data[idx + 3] < 200) continue;
      rs += data[idx];
      gs += data[idx + 1];
      bs += data[idx + 2];
      count++;
    }
  }
  if (count === 0) return [214, 168, 138];
  return [rs / count, gs / count, bs / count];
}

function calibrateEye(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  exactX: number,
  exactY: number,
  exactW: number,
  exactH: number
): CalibratedEye {
  const rx = exactW * 0.56;
  const ry = exactH * 0.6;
  const [skinR, skinG, skinB] = sampleAverageColor(
    data,
    w,
    h,
    exactX,
    exactY - ry * 1.38,
    3
  );

  return {
    cx: exactX,
    cy: exactY,
    rx,
    ry,
    skinR,
    skinG,
    skinB,
    lashR: 36,
    lashG: 22,
    lashB: 18,
  };
}

function calibrateMouth(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  exactX: number,
  exactSeamY: number,
  exactW: number,
  exactH: number
): CalibratedMouth {
  // Fine ±3px crease lock weighted by pinkness above/below so it never jumps onto nostrils or chin shadow
  const halfSpanX = Math.max(6, Math.round(exactW * 0.34));
  const yStart = Math.max(3, Math.round(exactSeamY - 3));
  const yEnd = Math.min(h - 4, Math.round(exactSeamY + 3));

  let bestRow = Math.round(exactSeamY);
  let bestScore = -1;

  for (let y = yStart; y <= yEnd; y++) {
    let score = 0;
    for (
      let x = Math.round(exactX - halfSpanX);
      x <= Math.round(exactX + halfSpanX);
      x++
    ) {
      const cx = clamp(x, 0, w - 1);
      const i = (y * w + cx) * 4;
      const iu = ((y - 3) * w + cx) * 4;
      const id = ((y + 3) * w + cx) * 4;
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const lu = 0.299 * data[iu] + 0.587 * data[iu + 1] + 0.114 * data[iu + 2];
      const ld = 0.299 * data[id] + 0.587 * data[id + 1] + 0.114 * data[id + 2];
      const pink = Math.max(0, data[i] - data[i + 1] - 16);
      const valley = Math.max(0, (lu + ld) * 0.5 - lum);
      score += valley * (1 + pink / 36);
    }
    if (score > bestScore) {
      bestScore = score;
      bestRow = y;
    }
  }

  const [upperLipR, upperLipG, upperLipB] = sampleAverageColor(
    data,
    w,
    h,
    exactX,
    bestRow - 4,
    2
  );
  const [lowerLipR, lowerLipG, lowerLipB] = sampleAverageColor(
    data,
    w,
    h,
    exactX,
    bestRow + 5,
    2
  );

  return {
    cx: exactX,
    seamY: bestRow,
    w: exactW,
    h: exactH,
    upperLipR,
    upperLipG,
    upperLipB,
    lowerLipR,
    lowerLipG,
    lowerLipB,
  };
}

async function loadAndProcessAvatarView(
  direction: AvatarViewDirection,
  url: string
): Promise<ProcessedViewAsset> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.referrerPolicy = 'no-referrer';
    el.onload = () => resolve(el);
    el.onerror = () =>
      reject(new Error(`Failed to load avatar view: ${direction}`));
    el.src = url;
  });

  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  const workCanvas = document.createElement('canvas');
  workCanvas.width = srcW;
  workCanvas.height = srcH;
  const wCtx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!wCtx) {
    throw new Error('2D canvas context unavailable');
  }
  wCtx.drawImage(img, 0, 0, srcW, srcH);

  const imgData = wCtx.getImageData(0, 0, srcW, srcH);
  const px = imgData.data;

  let minX = srcW;
  let minY = srcH;
  let maxX = 0;
  let maxY = 0;

  for (let y = 0; y < srcH; y++) {
    for (let x = 0; x < srcW; x++) {
      const i = (y * srcW + x) * 4;
      const r = px[i];
      let g = px[i + 1];
      const b = px[i + 2];

      const maxRB = r > b ? r : b;
      const greenExcess = g - maxRB;

      let alpha = 255;
      if (g > 92 && greenExcess > 22) {
        const t = clamp((greenExcess - 22) / 34, 0, 1);
        alpha = Math.round((1 - t) * 255);
      }

      if (alpha > 0 && alpha < 254) {
        const neutralG = Math.round(r * 0.56 + b * 0.44 + 6);
        if (g > neutralG) {
          g = neutralG;
        }
      } else if (alpha >= 254 && greenExcess > 10 && g > 110) {
        const neutralG = Math.round(maxRB + 8);
        if (g > neutralG) {
          g = Math.round(g * 0.55 + neutralG * 0.45);
        }
      }

      px[i] = r;
      px[i + 1] = g;
      px[i + 2] = b;
      px[i + 3] = alpha;

      if (alpha > 26) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  wCtx.putImageData(imgData, 0, 0);

  if (maxX <= minX || maxY <= minY) {
    minX = 0;
    minY = 0;
    maxX = srcW - 1;
    maxY = srcH - 1;
  }

  const padX = 10;
  const cropX = Math.max(0, minX - padX);
  const cropY = Math.max(0, minY);
  const cropW = Math.min(srcW - cropX, maxX - minX + 1 + padX * 2);
  const cropH = Math.min(srcH - cropY, maxY - minY + 1);

  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = cropW;
  fullCanvas.height = cropH;
  const fullCtx = fullCanvas.getContext('2d', { willReadFrequently: true })!;
  fullCtx.drawImage(workCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

  const croppedData = fullCtx.getImageData(0, 0, cropW, cropH).data;
  const raw = RAW_LANDMARKS[direction];

  const mapX = (normX: number) => normX * srcW - cropX;
  const mapY = (normY: number) => normY * srcH - cropY;

  const neckPivotX = mapX(raw.headCenterX);
  const neckPivotY = mapY(raw.neckPivotY);
  const splitY = mapY(raw.headBottomSplitY);

  let leftEye: CalibratedEye | null = null;
  let rightEye: CalibratedEye | null = null;
  let mouth: CalibratedMouth | null = null;

  if (raw.hasFace) {
    leftEye = calibrateEye(
      croppedData,
      cropW,
      cropH,
      mapX(raw.leftEye.cx),
      mapY(raw.leftEye.cy),
      raw.leftEye.w * srcW,
      raw.leftEye.h * srcH
    );
    rightEye = calibrateEye(
      croppedData,
      cropW,
      cropH,
      mapX(raw.rightEye.cx),
      mapY(raw.rightEye.cy),
      raw.rightEye.w * srcW,
      raw.rightEye.h * srcH
    );
    mouth = calibrateMouth(
      croppedData,
      cropW,
      cropH,
      mapX(raw.mouth.cx),
      mapY(raw.mouth.cy),
      raw.mouth.w * srcW,
      raw.mouth.h * srcH
    );
  }

  const headCanvas = document.createElement('canvas');
  headCanvas.width = cropW;
  headCanvas.height = cropH;
  const hCtx = headCanvas.getContext('2d')!;
  hCtx.drawImage(fullCanvas, 0, 0);
  hCtx.globalCompositeOperation = 'destination-in';
  const headMask = hCtx.createLinearGradient(0, splitY - 38, 0, splitY + 34);
  headMask.addColorStop(0, 'rgba(255,255,255,1)');
  headMask.addColorStop(0.55, 'rgba(255,255,255,0.65)');
  headMask.addColorStop(1, 'rgba(255,255,255,0)');
  hCtx.fillStyle = headMask;
  hCtx.fillRect(0, 0, cropW, cropH);
  hCtx.globalCompositeOperation = 'source-over';

  const bodyCanvas = document.createElement('canvas');
  bodyCanvas.width = cropW;
  bodyCanvas.height = cropH;
  const bCtx = bodyCanvas.getContext('2d')!;
  bCtx.drawImage(fullCanvas, 0, 0);
  bCtx.globalCompositeOperation = 'destination-out';
  const eraseHead = bCtx.createRadialGradient(
    neckPivotX,
    neckPivotY * 0.56,
    cropW * 0.04,
    neckPivotX,
    neckPivotY * 0.62,
    cropW * 0.24
  );
  eraseHead.addColorStop(0, 'rgba(0,0,0,1)');
  eraseHead.addColorStop(0.68, 'rgba(0,0,0,0.85)');
  eraseHead.addColorStop(1, 'rgba(0,0,0,0)');
  bCtx.fillStyle = eraseHead;
  bCtx.fillRect(0, 0, cropW, Math.min(cropH, splitY + 30));
  bCtx.globalCompositeOperation = 'source-over';

  return {
    direction,
    fullCanvas,
    bodyCanvas,
    headCanvas,
    width: cropW,
    height: cropH,
    hasFace: raw.hasFace,
    neckPivotX,
    neckPivotY,
    leftEye,
    rightEye,
    mouth,
  };
}

function drawEyelidBlink(
  ctx: CanvasRenderingContext2D,
  eye: CalibratedEye,
  blinkAmount: number
): void {
  if (blinkAmount <= 0.03) return;
  const t = clamp(blinkAmount, 0, 1);

  ctx.save();
  ctx.beginPath();
  ctx.ellipse(eye.cx, eye.cy, eye.rx * 1.15, eye.ry * 1.38, 0, 0, Math.PI * 2);
  ctx.clip();

  const coverH = eye.ry * 2.55 * t;
  const topY = eye.cy - eye.ry * 1.32;
  const lidGrad = ctx.createLinearGradient(0, topY, 0, topY + coverH);
  lidGrad.addColorStop(
    0,
    rgbStr(eye.skinR * 0.96, eye.skinG * 0.96, eye.skinB * 0.96, 0.96)
  );
  lidGrad.addColorStop(
    0.75,
    rgbStr(eye.skinR * 0.9, eye.skinG * 0.88, eye.skinB * 0.88, 0.98)
  );
  lidGrad.addColorStop(
    1,
    rgbStr(eye.skinR * 0.78, eye.skinG * 0.74, eye.skinB * 0.73, 0.98)
  );
  ctx.fillStyle = lidGrad;
  ctx.fillRect(eye.cx - eye.rx * 1.25, topY - 2, eye.rx * 2.5, coverH + 2);

  const lashY = topY + coverH - 0.5;
  ctx.beginPath();
  ctx.moveTo(eye.cx - eye.rx * 0.96, eye.cy + eye.ry * 0.06 * (1 - t));
  ctx.quadraticCurveTo(
    eye.cx,
    lashY + eye.ry * 0.32 * t,
    eye.cx + eye.rx * 0.96,
    eye.cy + eye.ry * 0.04 * (1 - t)
  );
  ctx.strokeStyle = rgbStr(eye.lashR, eye.lashG, eye.lashB, 0.55 + 0.4 * t);
  ctx.lineWidth = Math.max(1.4, eye.ry * 0.28);
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.restore();
}

// Shared offscreen scratch canvas for feathered photographic lip-sync compositing
let lipScratchCanvas: HTMLCanvasElement | null = null;

function drawAnimatedMouth(
  ctx: CanvasRenderingContext2D,
  headSource: HTMLCanvasElement,
  mouth: CalibratedMouth,
  jawOpen: number,
  mouthWide: number,
  mouthRound: number,
  lipClose: number
): void {
  const cx = mouth.cx;
  const seamY = mouth.seamY;

  // Smooth non-linear speech articulation curve; returns cleanly to closed photo when silent
  const effectiveOpen = clamp(
    Math.pow(clamp(jawOpen, 0, 1), 0.85) * 1.08 * (1 - lipClose * 0.85),
    0,
    1
  );

  // Subtle bilabial press ("m/b/p") right before a vowel without any artificial dark gap
  if (effectiveOpen < 0.025) {
    if (lipClose > 0.55) {
      const pressAlpha = clamp((lipClose - 0.55) * 0.65, 0, 0.24);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx - mouth.w * 0.42, seamY);
      ctx.quadraticCurveTo(cx, seamY + 0.8, cx + mouth.w * 0.42, seamY);
      ctx.strokeStyle = rgbStr(
        mouth.upperLipR * 0.52,
        mouth.upperLipG * 0.46,
        mouth.upperLipB * 0.46,
        pressAlpha
      );
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    }
    return;
  }

  const roundHeightBoost = 1 + mouthRound * 0.14;
  const openPx = effectiveOpen * mouth.w * 0.35 * roundHeightBoost;
  const stretchX = clamp(1 + mouthWide * 0.15 - mouthRound * 0.24, 0.72, 1.18);
  const rx = mouth.w * 0.47 * stretchX;

  // 1. Displace real lower-lip & chin skin smoothly downward with soft radial feather mask
  const patchW = Math.ceil(mouth.w * 1.8);
  const patchH = Math.ceil(mouth.w * 1.12);
  const srcX = clamp(cx - patchW * 0.5, 0, headSource.width - patchW);
  const srcY = clamp(seamY - 1, 0, headSource.height - patchH - 6);

  if (!lipScratchCanvas) {
    lipScratchCanvas = document.createElement('canvas');
  }
  if (lipScratchCanvas.width !== patchW || lipScratchCanvas.height !== patchH) {
    lipScratchCanvas.width = patchW;
    lipScratchCanvas.height = patchH;
  }
  const sCtx = lipScratchCanvas.getContext('2d')!;
  sCtx.clearRect(0, 0, patchW, patchH);
  sCtx.globalCompositeOperation = 'source-over';
  sCtx.drawImage(headSource, srcX, srcY, patchW, patchH, 0, 0, patchW, patchH);

  // Soft elliptical alpha feather so moved chin blends invisibly into neck & cheeks
  sCtx.globalCompositeOperation = 'destination-in';
  const featherGrad = sCtx.createRadialGradient(
    patchW * 0.5,
    patchH * 0.45,
    patchW * 0.18,
    patchW * 0.5,
    patchH * 0.48,
    patchW * 0.5
  );
  featherGrad.addColorStop(0, 'rgba(255,255,255,1)');
  featherGrad.addColorStop(0.62, 'rgba(255,255,255,0.92)');
  featherGrad.addColorStop(1, 'rgba(255,255,255,0)');
  sCtx.fillStyle = featherGrad;
  sCtx.fillRect(0, 0, patchW, patchH);
  sCtx.globalCompositeOperation = 'source-over';

  // Slightly compress vertically at the bottom so jaw moves naturally without extending past chin border
  ctx.drawImage(
    lipScratchCanvas,
    0,
    0,
    patchW,
    patchH,
    srcX,
    srcY + openPx * 0.9,
    patchW,
    patchH * (1 - clamp(effectiveOpen * 0.06, 0, 0.07))
  );

  // 2. Lift real upper lip subtly (-12% of openPx) on open vowels
  const upperLipH = Math.max(6, Math.round(mouth.h * 0.65));
  const upperSrcY = clamp(seamY - upperLipH, 0, headSource.height - upperLipH);
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(
    cx,
    seamY - upperLipH * 0.35 - openPx * 0.1,
    rx * 1.15,
    upperLipH * 0.72,
    0,
    0,
    Math.PI * 2
  );
  ctx.clip();
  ctx.drawImage(
    headSource,
    cx - rx * 1.15,
    upperSrcY,
    rx * 2.3,
    upperLipH,
    cx - rx * 1.15,
    upperSrcY - openPx * 0.12,
    rx * 2.3,
    upperLipH
  );
  ctx.restore();

  // 3. Paint soft shaded photographic oral cavity between parted upper and lower lips (ZERO cartoon stroke lines)
  const leftCornerX = cx - rx;
  const rightCornerX = cx + rx;
  const upperCurveY = seamY - openPx * 0.22;
  const lowerCurveY = seamY + openPx * 1.04;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(leftCornerX, seamY + openPx * 0.1);
  ctx.quadraticCurveTo(cx, upperCurveY, rightCornerX, seamY + openPx * 0.1);
  ctx.quadraticCurveTo(cx, lowerCurveY, leftCornerX, seamY + openPx * 0.1);
  ctx.closePath();
  ctx.clip();

  // Deep organic oral cavity gradient with darker corner shadows
  const cavGrad = ctx.createLinearGradient(0, upperCurveY, 0, lowerCurveY);
  cavGrad.addColorStop(0, '#190608');
  cavGrad.addColorStop(0.5, '#3b1115');
  cavGrad.addColorStop(1, '#26090c');
  ctx.fillStyle = cavGrad;
  ctx.fillRect(leftCornerX - 2, upperCurveY - 2, rx * 2 + 4, openPx * 1.45 + 4);

  // Realistic soft-lit upper teeth (shaded naturally toward corners so never looks like a flat white sticker)
  if (effectiveOpen > 0.12) {
    const teethAlpha = clamp((effectiveOpen - 0.12) * 1.6, 0, 0.86);
    const teethGrad = ctx.createLinearGradient(leftCornerX, 0, rightCornerX, 0);
    teethGrad.addColorStop(0, `rgba(110, 78, 72, ${teethAlpha * 0.45})`);
    teethGrad.addColorStop(0.22, `rgba(232, 221, 210, ${teethAlpha})`);
    teethGrad.addColorStop(0.5, `rgba(246, 239, 231, ${teethAlpha})`);
    teethGrad.addColorStop(0.78, `rgba(232, 221, 210, ${teethAlpha})`);
    teethGrad.addColorStop(1, `rgba(110, 78, 72, ${teethAlpha * 0.45})`);

    ctx.fillStyle = teethGrad;
    ctx.beginPath();
    ctx.ellipse(
      cx,
      seamY + openPx * 0.03,
      rx * 0.74,
      Math.max(1.8, openPx * 0.25),
      0,
      0,
      Math.PI
    );
    ctx.fill();
  }

  // Soft muted tongue contour deeper inside open vowels
  if (effectiveOpen > 0.32) {
    const tongueAlpha = clamp((effectiveOpen - 0.32) * 1.35, 0, 0.68);
    ctx.fillStyle = `rgba(148, 70, 74, ${tongueAlpha})`;
    ctx.beginPath();
    ctx.ellipse(
      cx,
      lowerCurveY - openPx * 0.09,
      rx * 0.56,
      Math.max(1.8, openPx * 0.28),
      0,
      Math.PI,
      Math.PI * 2
    );
    ctx.fill();
  }

  // Soft corner & inner lip rim vignette so lip edges blend seamlessly into real skin tone
  const cornerShadow = ctx.createRadialGradient(
    cx,
    seamY + openPx * 0.35,
    rx * 0.35,
    cx,
    seamY + openPx * 0.35,
    rx * 1.05
  );
  cornerShadow.addColorStop(0, 'rgba(20, 4, 6, 0)');
  cornerShadow.addColorStop(
    1,
    rgbStr(mouth.lowerLipR * 0.24, mouth.lowerLipG * 0.14, mouth.lowerLipB * 0.14, 0.6)
  );
  ctx.fillStyle = cornerShadow;
  ctx.fillRect(leftCornerX - 2, upperCurveY - 2, rx * 2 + 4, openPx * 1.45 + 4);

  ctx.restore();
}

export function Avatar2DStage({
  cameraPreset,
  ambientMood,
  anchorRef,
  getLipSyncFrame,
  onActiveViewChange,
}: Avatar2DStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeViewRef = useRef<AvatarViewDirection>(
    presetToAvatarView(cameraPreset)
  );
  const prevViewRef = useRef<AvatarViewDirection>(
    presetToAvatarView(cameraPreset)
  );
  const viewTransitionRef = useRef<number>(1);
  const moodRef = useRef<AmbientMood>(ambientMood);
  moodRef.current = ambientMood;

  const getLipSyncRef = useRef(getLipSyncFrame);
  getLipSyncRef.current = getLipSyncFrame;

  const onActiveViewChangeRef = useRef(onActiveViewChange);
  onActiveViewChangeRef.current = onActiveViewChange;

  const assetsRef = useRef<
    Partial<Record<AvatarViewDirection, ProcessedViewAsset>>
  >({});

  useEffect(() => {
    const nextView = presetToAvatarView(cameraPreset);
    if (nextView !== activeViewRef.current) {
      prevViewRef.current = activeViewRef.current;
      activeViewRef.current = nextView;
      viewTransitionRef.current = 0;
    }
  }, [cameraPreset]);

  useEffect(() => {
    let cancelled = false;
    (Object.keys(VIEW_URLS) as AvatarViewDirection[]).forEach((dir) => {
      void loadAndProcessAvatarView(dir, VIEW_URLS[dir])
        .then((processed) => {
          if (!cancelled) {
            assetsRef.current[dir] = processed;
          }
        })
        .catch((err) => {
          console.warn('[Avatar2DStage]', err);
        });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    let nextBlinkAt = 1.8;
    let blinkProgress = 0;
    let isBlinking = false;
    let pendingDoubleBlink = false;

    let jawSmoothed = 0;
    let wideSmoothed = 0;
    let roundSmoothed = 0;
    let lipCloseSmoothed = 0;
    let headTiltSmoothed = 0;
    let headBobSmoothed = 0;
    let bodySwaySmoothed = 0;

    const renderViewAsset = (
      asset: ProcessedViewAsset,
      anchor: RoomAvatarAnchor,
      alpha: number,
      lipSync: LipSyncFrame,
      blinkAmt: number
    ) => {
      if (alpha <= 0.01) return;

      const rawSpan = Math.max(80, anchor.feetBottomY - anchor.headTopY);
      const scale = rawSpan / asset.height;
      const drawW = asset.width * scale;
      const drawH = rawSpan;

      const breathPhase = Math.sin(elapsed * 1.75);
      const breathScaleY = 1 + breathPhase * 0.0042;
      const breathScaleX = 1 + breathPhase * 0.0022;
      const baseX = anchor.centerX;
      const baseY = anchor.feetBottomY;

      ctx.save();
      ctx.globalAlpha = alpha;

      if (anchor.feetBottomY <= anchor.viewportHeight + 80) {
        const shadowW = drawW * 0.34;
        const shadowH = Math.max(6, rawSpan * 0.024);
        const shadowGrad = ctx.createRadialGradient(
          baseX,
          baseY - shadowH * 0.15,
          2,
          baseX,
          baseY - shadowH * 0.15,
          shadowW
        );
        shadowGrad.addColorStop(0, 'rgba(15, 16, 26, 0.34)');
        shadowGrad.addColorStop(1, 'rgba(15, 16, 26, 0)');
        ctx.fillStyle = shadowGrad;
        ctx.beginPath();
        ctx.ellipse(
          baseX,
          baseY - shadowH * 0.15,
          shadowW,
          shadowH,
          0,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }

      if (lipSync.isSpeaking || lipSync.state === 'listening') {
        const auraColor =
          moodRef.current === 'violet'
            ? 'rgba(168, 85, 247, 0.10)'
            : moodRef.current === 'rose'
              ? 'rgba(244, 114, 182, 0.10)'
              : moodRef.current === 'emerald'
                ? 'rgba(52, 211, 153, 0.10)'
                : moodRef.current === 'amber'
                  ? 'rgba(251, 191, 36, 0.09)'
                  : 'rgba(56, 189, 248, 0.10)';
        const auraCenterY = anchor.headTopY + rawSpan * 0.24;
        const auraR = Math.max(60, drawW * 0.45);
        const aura = ctx.createRadialGradient(
          baseX,
          auraCenterY,
          auraR * 0.15,
          baseX,
          auraCenterY,
          auraR
        );
        aura.addColorStop(0, auraColor);
        aura.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(baseX, auraCenterY, auraR, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.save();
      ctx.translate(baseX, baseY);
      ctx.rotate(bodySwaySmoothed);
      ctx.scale(breathScaleX, breathScaleY);
      ctx.drawImage(asset.bodyCanvas, -drawW * 0.5, -drawH, drawW, drawH);
      ctx.restore();

      const pivotX = baseX + (asset.neckPivotX / asset.width - 0.5) * drawW;
      const pivotY =
        baseY - (1 - asset.neckPivotY / asset.height) * drawH * breathScaleY;

      ctx.save();
      ctx.translate(pivotX, pivotY + headBobSmoothed);
      ctx.rotate(headTiltSmoothed);
      ctx.scale(scale, scale);
      ctx.translate(-asset.neckPivotX, -asset.neckPivotY);

      ctx.drawImage(asset.headCanvas, 0, 0);

      if (asset.hasFace) {
        if (asset.mouth && jawSmoothed > 0.025) {
          drawAnimatedMouth(
            ctx,
            asset.headCanvas,
            asset.mouth,
            jawSmoothed,
            wideSmoothed,
            roundSmoothed,
            lipCloseSmoothed
          );
        }
        if (asset.leftEye) {
          drawEyelidBlink(ctx, asset.leftEye, blinkAmt);
        }
        if (asset.rightEye) {
          drawEyelidBlink(ctx, asset.rightEye, blinkAmt);
        }
      }

      ctx.restore();
      ctx.restore();
    };

    const tick = () => {
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = Math.max(1, canvas.clientWidth);
      const cssH = Math.max(1, canvas.clientHeight);
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      if (!isBlinking && elapsed >= nextBlinkAt) {
        isBlinking = true;
        blinkProgress = 0;
        if (!pendingDoubleBlink && Math.random() < 0.2) {
          pendingDoubleBlink = true;
          nextBlinkAt = elapsed + 0.24;
        } else {
          pendingDoubleBlink = false;
          nextBlinkAt = elapsed + 2.4 + Math.random() * 2.8;
        }
      }
      let blinkAmt = 0;
      if (isBlinking) {
        blinkProgress += dt / 0.16;
        if (blinkProgress >= 1) {
          isBlinking = false;
          blinkAmt = 0;
        } else {
          blinkAmt = Math.sin(blinkProgress * Math.PI);
        }
      }

      const lipSync = getLipSyncRef.current();
      const targetJaw = lipSync.isSpeaking ? lipSync.jawOpen : 0;
      const targetWide = lipSync.isSpeaking ? lipSync.mouthWide : 0;
      const targetRound = lipSync.isSpeaking ? lipSync.mouthRound : 0;
      const targetClose = lipSync.isSpeaking ? (lipSync.lipClose ?? 0) : 0;

      jawSmoothed = damp(jawSmoothed, targetJaw, 28, dt);
      wideSmoothed = damp(wideSmoothed, targetWide, 24, dt);
      roundSmoothed = damp(roundSmoothed, targetRound, 24, dt);
      lipCloseSmoothed = damp(lipCloseSmoothed, targetClose, 28, dt);

      const isThinking = Boolean(lipSync.isThinking && !lipSync.isSpeaking);
      const isListening = Boolean(
        (lipSync.isUserSpeaking || lipSync.state === 'listening') &&
          !lipSync.isSpeaking
      );

      let targetTilt = Math.sin(elapsed * 0.65) * 0.012;
      let targetBob = Math.sin(elapsed * 1.75) * 1.1;
      let targetBodySway = Math.sin(elapsed * 0.45) * 0.005;

      if (lipSync.isSpeaking) {
        const speakBoost = 0.6 + lipSync.outputEnergy * 0.9;
        targetTilt =
          Math.sin(elapsed * 2.1) * 0.022 * speakBoost +
          Math.sin(elapsed * 0.9) * 0.01;
        targetBob =
          Math.sin(elapsed * 4.4) * 1.6 * lipSync.outputEnergy +
          Math.sin(elapsed * 1.75) * 1.2;
        targetBodySway = Math.sin(elapsed * 1.2) * 0.008;
      } else if (isThinking) {
        targetTilt = -0.028 + Math.sin(elapsed * 0.8) * 0.008;
        targetBob = -1.6 + Math.sin(elapsed * 1.4) * 0.8;
        targetBodySway = -0.006;
      } else if (isListening) {
        targetTilt = 0.024 + Math.sin(elapsed * 1.4) * 0.01;
        targetBob = Math.sin(elapsed * 3.1) * 1.2;
        targetBodySway = 0.006 + Math.sin(elapsed * 0.7) * 0.004;
      }

      headTiltSmoothed = damp(headTiltSmoothed, targetTilt, 6, dt);
      headBobSmoothed = damp(headBobSmoothed, targetBob, 8, dt);
      bodySwaySmoothed = damp(bodySwaySmoothed, targetBodySway, 5, dt);

      const fallbackAnchor: RoomAvatarAnchor = {
        centerX: cssW * 0.5,
        headTopY: cssH * 0.14,
        feetBottomY: cssH * 1.08,
        seatY: cssH * 0.68,
        viewportWidth: cssW,
        viewportHeight: cssH,
        azimuthRad: 0,
      };
      const anchor = anchorRef.current ?? fallbackAnchor;

      // Dynamically sync active 2D view to the live 360-degree camera azimuth
      const desiredView = azimuthToAvatarView(anchor.azimuthRad);
      if (desiredView !== activeViewRef.current) {
        prevViewRef.current = activeViewRef.current;
        activeViewRef.current = desiredView;
        viewTransitionRef.current = 0;
        onActiveViewChangeRef.current?.(desiredView);
      }

      if (viewTransitionRef.current < 1) {
        viewTransitionRef.current = Math.min(1, viewTransitionRef.current + dt * 4.5);
      }

      const curDir = activeViewRef.current;
      const prevDir = prevViewRef.current;
      const curAsset = assetsRef.current[curDir];
      const prevAsset = assetsRef.current[prevDir];
      const mix = viewTransitionRef.current;

      if (mix < 1 && prevAsset && curAsset && prevDir !== curDir) {
        renderViewAsset(prevAsset, anchor, 1 - mix, lipSync, blinkAmt);
        renderViewAsset(curAsset, anchor, mix, lipSync, blinkAmt);
      } else if (curAsset) {
        renderViewAsset(curAsset, anchor, 1, lipSync, blinkAmt);
      } else if (assetsRef.current.front) {
        renderViewAsset(assetsRef.current.front, anchor, 1, lipSync, blinkAmt);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [anchorRef]);

  return (
    <canvas
      ref={canvasRef}
      aria-label="MYRA photorealistic 2D human assistant"
      className="pointer-events-none fixed inset-0 z-[5] h-full w-full"
    />
  );
}
