import { useEffect, useRef } from 'react';
import myraHuman0Url from '../assets/images/myra_human_0.jpg';
import myraHuman35Url from '../assets/images/myra_human_35.jpg';
import myraHuman65Url from '../assets/images/myra_human_65.jpg';
import myraHuman125Url from '../assets/images/myra_human_125.jpg';
import myraHuman180Url from '../assets/images/myra_human_180.jpg';
import myraHuman270Url from '../assets/images/myra_human_270.jpg';
import myraRoom1920x1080Url from '../assets/images/myra_room_1920x1080.jpg';
import type {
  AmbientMood,
  CameraPreset,
  LipSyncFrame,
} from '../types/assistant';

export interface CameraZoomRequest {
  id: number;
  dir: 'in' | 'out';
}

export interface CharacterTurnRequest {
  id: number;
  deltaDeg?: number;
  setDeg?: number;
  toggleSpin?: boolean;
}

interface Avatar1DStageProps {
  cameraPreset: CameraPreset;
  ambientMood: AmbientMood;
  resetCameraTrigger: number;
  zoomRequest?: CameraZoomRequest | null;
  turnRequest?: CharacterTurnRequest | null;
  drawerOffsetActive: boolean;
  getLipSyncFrame: () => LipSyncFrame;
  /** Gently closes MYRA's eyelids while resting in Sleep Mode and smoothly opens them on wake. */
  eyesClosed?: boolean;
  onYawChange?: (yawDeg: number, autoSpin: boolean) => void;
}

interface EyeSpec {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  angle: number;
}

interface MouthSpec {
  cx: number;
  seamY: number;
  upperLipTopY: number;
  upperLipInnerY: number;
  noseBottomY: number;
  lowerLipBottomY: number;
  chinBottomY: number;
  cornerLiftPx: number;
  w: number;
  h: number;
  angle: number;
}

interface FrontalLandmarks {
  leftEye: EyeSpec;
  rightEye: EyeSpec;
  mouth: MouthSpec;
  headPivot: { cx: number; cy: number };
  headBounds: { x: number; y: number; w: number; h: number };
  torsoBounds: { x: number; y: number; w: number; h: number; pivotX: number; pivotY: number };
  rightArmBounds?: { x: number; y: number; w: number; h: number; pivotX: number; pivotY: number };
  leftArmBounds?: { x: number; y: number; w: number; h: number; pivotX: number; pivotY: number };
}

interface KeyframeSpec {
  yaw: number;
  url: string;
  landmarks?: FrontalLandmarks;
}

const KEYFRAMES: KeyframeSpec[] = [
  {
    yaw: 0,
    url: myraHuman0Url,
    landmarks: {
      leftEye: { cx: 952, cy: 242, rx: 14, ry: 7, angle: -0.02 },
      rightEye: { cx: 1003, cy: 241, rx: 13.5, ry: 7, angle: -0.02 },
      mouth: {
        cx: 980,
        seamY: 295,
        upperLipTopY: 285,
        upperLipInnerY: 290,
        noseBottomY: 277,
        lowerLipBottomY: 304,
        chinBottomY: 325,
        cornerLiftPx: 6.5,
        w: 52,
        h: 19,
        angle: -0.096,
      },
      headPivot: { cx: 978, cy: 336 },
      headBounds: { x: 828, y: 118, w: 304, h: 248 },
      torsoBounds: { x: 816, y: 344, w: 320, h: 236, pivotX: 976, pivotY: 540 },
      rightArmBounds: { x: 832, y: 526, w: 186, h: 142, pivotX: 868, pivotY: 572 },
      leftArmBounds: { x: 892, y: 518, w: 244, h: 152, pivotX: 1096, pivotY: 590 },
    },
  },
  {
    yaw: 35,
    url: myraHuman35Url,
    landmarks: {
      leftEye: { cx: 985, cy: 256, rx: 13, ry: 6.5, angle: -0.04 },
      rightEye: { cx: 1030, cy: 252, rx: 11.5, ry: 6.2, angle: -0.04 },
      mouth: {
        cx: 1006,
        seamY: 303,
        upperLipTopY: 293,
        upperLipInnerY: 298,
        noseBottomY: 285,
        lowerLipBottomY: 310,
        chinBottomY: 330,
        cornerLiftPx: 5.4,
        w: 45,
        h: 17,
        angle: -0.112,
      },
      headPivot: { cx: 1002, cy: 340 },
      headBounds: { x: 856, y: 128, w: 290, h: 240 },
      torsoBounds: { x: 840, y: 348, w: 305, h: 230, pivotX: 992, pivotY: 540 },
    },
  },
  {
    yaw: 65,
    url: myraHuman65Url,
    landmarks: {
      leftEye: { cx: 948, cy: 244, rx: 12, ry: 6.2, angle: -0.02 },
      rightEye: { cx: 992, cy: 245, rx: 11.5, ry: 6.2, angle: -0.02 },
      mouth: {
        cx: 970,
        seamY: 293,
        upperLipTopY: 282,
        upperLipInnerY: 287,
        noseBottomY: 277,
        lowerLipBottomY: 301,
        chinBottomY: 319,
        cornerLiftPx: 6.0,
        w: 47,
        h: 19,
        angle: 0.042,
      },
      headPivot: { cx: 968, cy: 332 },
      headBounds: { x: 822, y: 122, w: 292, h: 238 },
      torsoBounds: { x: 816, y: 342, w: 310, h: 232, pivotX: 968, pivotY: 536 },
    },
  },
  { yaw: 125, url: myraHuman125Url },
  { yaw: 180, url: myraHuman180Url },
  { yaw: 270, url: myraHuman270Url },
];

interface RigPatchCache {
  yaw: number;
  landmarks: FrontalLandmarks;
  headPatch: HTMLCanvasElement;
  headBackdropPatch: HTMLCanvasElement | null;
  torsoPatch: HTMLCanvasElement;
  rightArmPatch: HTMLCanvasElement | null;
  leftArmPatch: HTMLCanvasElement | null;
  jawDropPatch: HTMLCanvasElement;
  jawOriginX: number;
  jawOriginY: number;
  faceWarpSource: HTMLCanvasElement;
  faceWarpX: number;
  faceWarpY: number;
  faceWarpW: number;
  faceWarpH: number;
  faceWarpSeamY: number;
  faceWarpUpperInnerY: number;
  leftBrowPatch: HTMLCanvasElement;
  leftBrowOriginX: number;
  leftBrowOriginY: number;
  rightBrowPatch: HTMLCanvasElement;
  rightBrowOriginX: number;
  rightBrowOriginY: number;
  leftLidColor: string;
  rightLidColor: string;
  lipBaseColor: string;
  lashColor: string;
}

interface LoadedKeyframe {
  yaw: number;
  img: HTMLImageElement;
  rig: RigPatchCache | null;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

function wrap360(deg: number): number {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
}

function shortestAngleDiff(fromDeg: number, toDeg: number): number {
  return ((((toDeg - fromDeg) % 360) + 540) % 360) - 180;
}

function easeCosine01(t: number): number {
  const c = clamp(t, 0, 1);
  return 0.5 - 0.5 * Math.cos(c * Math.PI);
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load MYRA visual asset: ${url}`));
    img.src = url;
  });
}

function makeFeatheredEllipsePatch(
  src: CanvasImageSource,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  featherFrac = 0.22
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(sw));
  canvas.height = Math.max(1, Math.round(sh));
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.drawImage(src, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

  // Soft elliptical radial mask so edges dissolve seamlessly into the photograph
  const cx = canvas.width * 0.5;
  const cy = canvas.height * 0.5;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  ctx.translate(cx, cy);
  ctx.scale(canvas.width * 0.5, canvas.height * 0.5);
  const grad = ctx.createRadialGradient(0, 0, Math.max(0.25, 1 - featherFrac), 0, 0, 1);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.75, 'rgba(255,255,255,0.92)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  return canvas;
}

/**
 * Extracts a single unified lower-lip + chin jaw patch whose top rim stays crisp
 * along the lower-lip contour (no ghost transparency over the lower lip) while
 * smoothly feathering sides and bottom chin into the cheeks and neck.
 */
function makeAnatomicalJawPatch(
  src: CanvasImageSource,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  mouthW: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(sw));
  canvas.height = Math.max(1, Math.round(sh));
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.drawImage(src, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imgData.data;
  const w = canvas.width;
  const h = canvas.height;
  const cx = w * 0.5;
  const lipHalfW = Math.max(10, mouthW * 0.52);

  for (let y = 0; y < h; y++) {
    const ny = y / Math.max(1, h - 1); // 0 at lip seam, 1 at bottom of chin
    // Bottom feather starts around 58% down so chin blends smoothly
    const bottomFade =
      ny <= 0.56 ? 1 : 0.5 + 0.5 * Math.cos(((ny - 0.56) / 0.44) * Math.PI);

    for (let x = 0; x < w; x++) {
      const dx = (x - cx) / (w * 0.5); // -1..1
      const absDx = Math.abs(dx);
      const distFromMouth = Math.abs(x - cx) / lipHalfW;

      // Natural upward curve toward mouth corners so top border hugs lower lip contour
      const cornerLift = Math.min(2.6, distFromMouth * distFromMouth * 2.1);
      const topLimit = distFromMouth <= 1.0 ? -0.5 + cornerLift : cornerLift + (distFromMouth - 1.0) * 8.0;

      let topFade = 1;
      if (y < topLimit) {
        topFade = 0;
      } else if (y < topLimit + 1.4 && distFromMouth > 0.92) {
        topFade = (y - topLimit) / 1.4;
      }

      // Horizontal side fade widens cleanly below the lip so chin skin blends seamlessly
      const sideStart = ny < 0.25 ? 0.55 : 0.58;
      const sideFade =
        absDx <= sideStart
          ? 1
          : absDx >= 0.98
            ? 0
            : 0.5 + 0.5 * Math.cos(((absDx - sideStart) / (0.98 - sideStart)) * Math.PI);

      const alphaScale = clamp(topFade * bottomFade * sideFade, 0, 1);
      const idx = (y * w + x) * 4 + 3;
      data[idx] = Math.round(data[idx] * alphaScale);
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

function sampleAverageRgb(
  data: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  cx: number,
  cy: number,
  radius = 3
): [number, number, number] {
  let r = 0;
  let g = 0;
  let b = 0;
  let count = 0;
  const x0 = Math.max(0, Math.round(cx - radius));
  const x1 = Math.min(imgW - 1, Math.round(cx + radius));
  const y0 = Math.max(0, Math.round(cy - radius));
  const y1 = Math.min(imgH - 1, Math.round(cy + radius));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const idx = (y * imgW + x) * 4;
      r += data[idx];
      g += data[idx + 1];
      b += data[idx + 2];
      count++;
    }
  }
  if (count === 0) return [214, 168, 146];
  return [Math.round(r / count), Math.round(g / count), Math.round(b / count)];
}

function buildRigCache(
  yaw: number,
  img: HTMLImageElement,
  landmarks: FrontalLandmarks,
  roomImg: HTMLImageElement | null
): RigPatchCache {
  const imgW = img.naturalWidth || 1920;
  const imgH = img.naturalHeight || 1080;

  // Temporary canvas to sample authentic skin/eyelid/lip RGB tones directly from photo
  const sampler = document.createElement('canvas');
  sampler.width = imgW;
  sampler.height = imgH;
  const sCtx = sampler.getContext('2d', { willReadFrequently: true });
  let leftLidRgb: [number, number, number] = [208, 160, 134];
  let rightLidRgb: [number, number, number] = [208, 160, 134];
  let lipRgb: [number, number, number] = [176, 102, 102];

  if (sCtx) {
    sCtx.drawImage(img, 0, 0, imgW, imgH);
    const { leftEye, rightEye, mouth } = landmarks;
    const minX = Math.max(0, Math.floor(Math.min(leftEye.cx - 40, mouth.cx - 50)));
    const maxX = Math.min(imgW, Math.ceil(Math.max(rightEye.cx + 40, mouth.cx + 50)));
    const minY = Math.max(0, Math.floor(Math.min(leftEye.cy, rightEye.cy) - 36));
    const maxY = Math.min(imgH, Math.ceil(mouth.seamY + mouth.h + 24));
    const roi = sCtx.getImageData(minX, minY, maxX - minX, maxY - minY);
    leftLidRgb = sampleAverageRgb(
      roi.data,
      roi.width,
      roi.height,
      leftEye.cx - minX,
      leftEye.cy - leftEye.ry * 1.38 - minY,
      3
    );
    rightLidRgb = sampleAverageRgb(
      roi.data,
      roi.width,
      roi.height,
      rightEye.cx - minX,
      rightEye.cy - rightEye.ry * 1.38 - minY,
      3
    );
    lipRgb = sampleAverageRgb(
      roi.data,
      roi.width,
      roi.height,
      mouth.cx - minX,
      mouth.seamY + 4 - minY,
      3
    );
  }

  const { headBounds, torsoBounds, rightArmBounds, leftArmBounds, mouth } = landmarks;
  const headPatch = makeFeatheredEllipsePatch(
    img,
    headBounds.x,
    headBounds.y,
    headBounds.w,
    headBounds.h,
    0.16
  );

  // Clean room halo patch strictly behind the upper hair/head (above chair backrest y~285)
  let headBackdropPatch: HTMLCanvasElement | null = null;
  if (roomImg) {
    const backdropH = Math.max(80, Math.min(headBounds.h, 290 - headBounds.y));
    headBackdropPatch = makeFeatheredEllipsePatch(
      roomImg,
      headBounds.x - 10,
      headBounds.y - 8,
      headBounds.w + 20,
      backdropH,
      0.26
    );
  }

  const torsoPatch = makeFeatheredEllipsePatch(
    img,
    torsoBounds.x,
    torsoBounds.y,
    torsoBounds.w,
    torsoBounds.h,
    0.26
  );

  const rightArmPatch = rightArmBounds
    ? makeFeatheredEllipsePatch(
        img,
        rightArmBounds.x,
        rightArmBounds.y,
        rightArmBounds.w,
        rightArmBounds.h,
        0.28
      )
    : null;
  const leftArmPatch = leftArmBounds
    ? makeFeatheredEllipsePatch(
        img,
        leftArmBounds.x,
        leftArmBounds.y,
        leftArmBounds.w,
        leftArmBounds.h,
        0.28
      )
    : null;

  // Single unified lower-lip + jaw/chin patch (kept for fallback compatibility)
  const jawPatchW = Math.round(mouth.w * 2.1);
  const jawPatchH = Math.round(mouth.h * 2.3);
  const jawOriginX = Math.round(mouth.cx - jawPatchW * 0.5);
  const jawOriginY = Math.round(mouth.seamY);
  const jawDropPatch = makeAnatomicalJawPatch(
    img,
    jawOriginX,
    jawOriginY,
    jawPatchW,
    jawPatchH,
    mouth.w
  );

  // Clean unedited lower-face crop strictly BELOW the nose base for identity-locked 2D lip warp
  // (Pins nostrils, eyes, cheeks & outer jawline 100% untouched; preserves real photographic upper teeth!)
  const faceWarpW = Math.round(mouth.w * 1.68);
  const faceWarpSeamY = Math.max(12, Math.round(mouth.seamY - mouth.noseBottomY));
  const faceWarpUpperInnerY = Math.max(
    4,
    faceWarpSeamY - Math.max(3, Math.round(mouth.seamY - mouth.upperLipInnerY))
  );
  const faceWarpBelowH = Math.max(22, Math.round(mouth.chinBottomY - mouth.seamY));
  const faceWarpH = faceWarpSeamY + faceWarpBelowH;
  const faceWarpX = Math.round(mouth.cx - faceWarpW * 0.5);
  const faceWarpY = Math.round(mouth.seamY - faceWarpSeamY);
  const faceWarpSource = document.createElement('canvas');
  faceWarpSource.width = faceWarpW;
  faceWarpSource.height = faceWarpH;
  const fwCtx = faceWarpSource.getContext('2d');
  if (fwCtx) {
    fwCtx.save();
    // Counter-rotate around mouth center so mesh rows align horizontally to MYRA's real bite line!
    fwCtx.translate(faceWarpW * 0.5, faceWarpSeamY);
    fwCtx.rotate(-mouth.angle);
    fwCtx.translate(-mouth.cx, -mouth.seamY);
    fwCtx.drawImage(img, 0, 0);
    fwCtx.restore();
  }

  // Subtle eyebrow patches for gentle conversational expression (<= 1.2px micro-lift)
  const { leftEye, rightEye } = landmarks;
  const browW = Math.round(leftEye.rx * 2.6);
  const browH = Math.round(leftEye.ry * 2.1);
  const leftBrowOriginX = Math.round(leftEye.cx - browW * 0.52);
  const leftBrowOriginY = Math.round(leftEye.cy - leftEye.ry * 3.1);
  const leftBrowPatch = makeFeatheredEllipsePatch(
    img,
    leftBrowOriginX,
    leftBrowOriginY,
    browW,
    browH,
    0.34
  );
  const rightBrowW = Math.round(rightEye.rx * 2.6);
  const rightBrowH = Math.round(rightEye.ry * 2.1);
  const rightBrowOriginX = Math.round(rightEye.cx - rightBrowW * 0.48);
  const rightBrowOriginY = Math.round(rightEye.cy - rightEye.ry * 3.1);
  const rightBrowPatch = makeFeatheredEllipsePatch(
    img,
    rightBrowOriginX,
    rightBrowOriginY,
    rightBrowW,
    rightBrowH,
    0.34
  );

  return {
    yaw,
    landmarks,
    headPatch,
    headBackdropPatch,
    torsoPatch,
    rightArmPatch,
    leftArmPatch,
    jawDropPatch,
    jawOriginX,
    jawOriginY,
    faceWarpSource,
    faceWarpX,
    faceWarpY,
    faceWarpW,
    faceWarpH,
    faceWarpSeamY,
    faceWarpUpperInnerY,
    leftBrowPatch,
    leftBrowOriginX,
    leftBrowOriginY,
    rightBrowPatch,
    rightBrowOriginX,
    rightBrowOriginY,
    leftLidColor: `rgb(${leftLidRgb[0]}, ${leftLidRgb[1]}, ${leftLidRgb[2]})`,
    rightLidColor: `rgb(${rightLidRgb[0]}, ${rightLidRgb[1]}, ${rightLidRgb[2]})`,
    lipBaseColor: `rgb(${lipRgb[0]}, ${lipRgb[1]}, ${lipRgb[2]})`,
    lashColor: 'rgba(34, 22, 20, 0.88)',
  };
}

function drawNaturalBlink(
  ctx: CanvasRenderingContext2D,
  eye: EyeSpec,
  lidColor: string,
  lashColor: string,
  blink01: number,
  gazeX: number,
  gazeY: number,
  eyeBrighten: number,
  sadSoften: number
): void {
  // Subtle eye contact catchlight & iris micro-look even when eyes are open
  ctx.save();
  ctx.translate(eye.cx, eye.cy);
  ctx.rotate(eye.angle);

  if (blink01 < 0.25) {
    // Tiny specular corneal catchlight shift tracking user pointer + happy eye sparkle
    const sparkleAlpha = (0.22 + eyeBrighten * 0.16 - sadSoften * 0.08) * (1 - blink01 * 4);
    const sparkleR = 1.35 + eyeBrighten * 0.42;
    ctx.fillStyle = `rgba(255, 255, 255, ${clamp(sparkleAlpha, 0.06, 0.46).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(gazeX * 1.45 - 1.2, gazeY * 0.9 - 1.3, sparkleR, 0, Math.PI * 2);
    ctx.fill();
    if (eyeBrighten > 0.25) {
      // Secondary tiny warm catchlight glint for happy/caring expression
      ctx.fillStyle = `rgba(255, 248, 236, ${(eyeBrighten * 0.18 * (1 - blink01 * 4)).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(gazeX * 1.2 + 1.5, gazeY * 0.8 + 0.9, 0.85, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Subtle lower-eyelid gentle softness when smiling warmly or feeling sad
  if (blink01 <= 0.025 && sadSoften > 0.15) {
    ctx.fillStyle = lidColor;
    ctx.globalAlpha = clamp(sadSoften * 0.22, 0, 0.26);
    ctx.beginPath();
    ctx.ellipse(0, -eye.ry * 0.72, eye.rx * 1.05, eye.ry * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  if (blink01 <= 0.025) {
    ctx.restore();
    return;
  }

  // Softly clip inside slightly padded eye ellipse
  ctx.beginPath();
  ctx.ellipse(0, 0, eye.rx * 1.18, eye.ry * 1.28, 0, 0, Math.PI * 2);
  ctx.clip();

  const lidTop = -eye.ry * 1.35;
  const lidTravel = eye.ry * 2.55 * blink01;

  // Natural upper eyelid skin cover descending cleanly
  ctx.fillStyle = lidColor;
  ctx.beginPath();
  ctx.moveTo(-eye.rx * 1.25, lidTop);
  ctx.lineTo(eye.rx * 1.25, lidTop);
  ctx.quadraticCurveTo(
    0,
    lidTop + lidTravel + eye.ry * 0.35 * (1 - blink01 * 0.5),
    -eye.rx * 1.25,
    lidTop + lidTravel * 0.92
  );
  ctx.closePath();
  ctx.fill();

  // Delicate curved lash crease along lower edge of closing upper lid
  ctx.strokeStyle = lashColor;
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-eye.rx * 0.98, lidTop + lidTravel * 0.9);
  ctx.quadraticCurveTo(
    0,
    lidTop + lidTravel + eye.ry * 0.32 * (1 - blink01 * 0.45),
    eye.rx * 0.98,
    lidTop + lidTravel * 0.9
  );
  ctx.stroke();

  ctx.restore();
}

function drawSubtleCheekLift(
  ctx: CanvasRenderingContext2D,
  landmarks: FrontalLandmarks,
  cheekLift: number
): void {
  if (cheekLift < 0.1) return;
  const { leftEye, rightEye, mouth } = landmarks;
  const cy = (Math.max(leftEye.cy, rightEye.cy) + mouth.seamY) * 0.54 - cheekLift * 1.4;
  const r = mouth.w * 0.5;
  const alpha = clamp(cheekLift * 0.062, 0, 0.065);

  const drawCheek = (cx: number) => {
    const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
    grad.addColorStop(0, `rgba(232, 138, 136, ${alpha.toFixed(3)})`);
    grad.addColorStop(0.55, `rgba(222, 128, 126, ${(alpha * 0.45).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(222, 128, 126, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r, r * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
  };

  ctx.save();
  drawCheek(leftEye.cx - 4);
  drawCheek(rightEye.cx + 4);
  ctx.restore();
}

/**
 * Draws a single affine-textured triangle from srcCanvas into ctx with a tiny
 * centroid expansion to eliminate hairline sub-pixel cracks between adjacent mesh triangles.
 */
function drawTexturedTriangle(
  ctx: CanvasRenderingContext2D,
  srcCanvas: HTMLCanvasElement,
  sx0: number,
  sy0: number,
  sx1: number,
  sy1: number,
  sx2: number,
  sy2: number,
  dx0: number,
  dy0: number,
  dx1: number,
  dy1: number,
  dx2: number,
  dy2: number
): void {
  const denom = (sx1 - sx0) * (sy2 - sy0) - (sx2 - sx0) * (sy1 - sy0);
  if (Math.abs(denom) < 0.0001) return;

  const cx = (dx0 + dx1 + dx2) / 3;
  const cy = (dy0 + dy1 + dy2) / 3;
  const pad = (x: number, y: number): [number, number] => {
    const vx = x - cx;
    const vy = y - cy;
    const len = Math.hypot(vx, vy) || 1;
    return [x + (vx / len) * 0.55, y + (vy / len) * 0.55];
  };
  const [p0x, p0y] = pad(dx0, dy0);
  const [p1x, p1y] = pad(dx1, dy1);
  const [p2x, p2y] = pad(dx2, dy2);

  const a = ((dx1 - dx0) * (sy2 - sy0) - (dx2 - dx0) * (sy1 - sy0)) / denom;
  const b = ((dy1 - dy0) * (sy2 - sy0) - (dy2 - dy0) * (sy1 - sy0)) / denom;
  const c = ((sx1 - sx0) * (dx2 - dx0) - (sx2 - sx0) * (dx1 - dx0)) / denom;
  const d = ((sx1 - sx0) * (dy2 - dy0) - (sx2 - sx0) * (dy1 - dy0)) / denom;
  const e = dx0 - a * sx0 - c * sy0;
  const f = dy0 - b * sx0 - d * sy0;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(p0x, p0y);
  ctx.lineTo(p1x, p1y);
  ctx.lineTo(p2x, p2y);
  ctx.closePath();
  ctx.clip();
  ctx.transform(a, b, c, d, e, f);
  ctx.drawImage(srcCanvas, 0, 0);
  ctx.restore();
}

const MESH_U = [-1, -0.78, -0.58, -0.38, -0.19, 0, 0.19, 0.38, 0.58, 0.78, 1];

/**
 * Identity-locked photorealistic split-lip mesh animation built directly on MYRA's
 * real smiling-teeth photographs:
 *  - Preserves 100% of her real eyes, nose, nostrils, cheeks, dimples & real upper teeth.
 *  - Zero fake white cartoon teeth rectangles!
 *  - Lower lip + chin drop along the exact curved real bite line below her upper teeth.
 *  - F / V gently tuck her real lower lip up against her real photographic upper teeth.
 *  - M / B / P bring her real upper lip down and real lower lip up to seal cleanly.
 *  - O / U round and purse her real lip corners inward with gentle depth shading.
 *  - Outer borders (nose base, chin bottom, cheeks) stay 100% pinned to exact 0,0.
 */
function drawPhotorealisticLipSync(
  ctx: CanvasRenderingContext2D,
  rig: RigPatchCache,
  jawOpen: number,
  mouthWide: number,
  mouthRound: number,
  lipClose: number,
  labiodental: number,
  tongueTip: number,
  lipPucker: number,
  smileAmt: number,
  sadAmt: number
): void {
  const { mouth } = rig.landmarks;
  const srcW = rig.faceWarpW;
  const srcH = rig.faceWarpH;
  const seamY = rig.faceWarpSeamY;
  const upperInnerY = rig.faceWarpUpperInnerY;
  const halfSrcW = srcW * 0.5;
  const halfMouthW = mouth.w * 0.5;
  const toothBandH = Math.max(2.5, seamY - upperInnerY);

  const puckerMix = clamp(Math.max(mouthRound, lipPucker), 0, 1);
  const bilabialSeal = clamp(lipClose * (1 - labiodental * 0.72), 0, 1);
  const bilabialSuppression = bilabialSeal * 0.96;
  const effectiveJaw = clamp(
    Math.max(jawOpen, puckerMix * 0.34) * (1 - bilabialSuppression) * (1 - labiodental * 0.68),
    0,
    1
  );

  // Proportional, natural conversational speech travel (never grotesque or identity-breaking!)
  const curvedJaw = effectiveJaw < 0.014 ? 0 : Math.pow(effectiveJaw, 0.88);
  const maxOpenPx = mouth.h * 0.44; // ~8.4px on a 19px-tall mouth
  const dropPx = curvedJaw * maxOpenPx;

  const isTalking =
    dropPx > 0.22 ||
    puckerMix > 0.08 ||
    mouthWide > 0.08 ||
    labiodental > 0.08 ||
    bilabialSeal > 0.12;
  if (!isTalking && sadAmt < 0.2) return;

  // Parabolic smile contour hugging MYRA's exact real corner-to-center-to-corner curves
  const mouthNormU = (u: number): number => clamp((u * halfSrcW) / Math.max(1, halfMouthW), -1, 1);
  const seamCurveY = (u: number): number => {
    const mu = mouthNormU(u);
    return seamY - mouth.cornerLiftPx * mu * mu;
  };
  const upperInnerCurveY = (u: number): number => {
    const mu = mouthNormU(u);
    const localToothH = toothBandH * Math.max(0, 1 - mu * mu * 0.92);
    return seamCurveY(u) - localToothH;
  };

  // Preserve MYRA's signature warm smile identity while giving clear vowel rounding/stretching
  const cornerScaleX = clamp(
    mouthWide * 0.08 +
      (smileAmt - 0.34) * 0.025 -
      puckerMix * 0.36 -
      bilabialSeal * 0.06,
    -0.38,
    0.1
  );
  const cornerDropPx =
    (puckerMix * 1.45 + sadAmt * 1.0 - mouthWide * 0.35) * (mouth.h / 19);

  // Real upper lip vertical motion:
  //  - Slight natural lift on wide A/I (<= 1.2px so nose stays totally calm & no gums flash)
  //  - Smooth downward drape over her real teeth on M/B/P (bilabialSeal) and softer drape on O/U
  const upperDropForSeal = bilabialSeal * (toothBandH * 0.62);
  const upperDipForRound = puckerMix * (toothBandH * 0.56) * (1 - bilabialSeal);
  const upperLiftForOpen =
    -(effectiveJaw * 1.05 + mouthWide * 0.48) * (1 - bilabialSeal) * (1 - puckerMix * 0.8);
  const upperCenterDy = clamp(
    upperDropForSeal + upperDipForRound + upperLiftForOpen,
    -1.25,
    toothBandH * 0.72
  );

  // Real lower lip vertical motion:
  //  - Drops down proportionally on A/O/E/I/U (natural rounded open jaw on A)
  //  - Lifts smoothly up onto the bottom edge of her real upper teeth on F/V (labiodental)
  //  - Lifts smoothly up to meet her upper lip seamlessly on M/B/P (bilabialSeal)
  const lowerLiftForSeal = bilabialSeal * (toothBandH * 0.46);
  const lowerLiftForFV = labiodental * (1 - bilabialSeal * 0.7) * Math.min(2.4, toothBandH * 0.45);
  const lowerCenterDy = clamp(
    dropPx - lowerLiftForSeal - lowerLiftForFV + (puckerMix > 0.5 ? (puckerMix - 0.5) * 1.4 : 0),
    -toothBandH * 0.52,
    maxOpenPx + 1.2
  );

  // Bell curve strictly active across the lip span; smooth fade to exact 0 at u = ±1
  const mouthApertureBell = (u: number): number => {
    const mu = Math.abs((u * halfSrcW) / Math.max(1, halfMouthW));
    const widthScale = 1 - puckerMix * 0.24; // Narrower central opening on rounded O / U
    const n = mu / Math.max(0.55, widthScale);
    if (n >= 1.0) return 0;
    return Math.pow(Math.cos(n * Math.PI * 0.5), 1.38);
  };
  const cornerMaskAt = (u: number): number => {
    const absMu = Math.abs((u * halfSrcW) / Math.max(1, halfMouthW));
    return Math.exp(-Math.pow((absMu - 0.85) / 0.36, 2));
  };
  const outerPinX = (u: number): number => {
    const a = Math.abs(u);
    return a >= 1 ? 0 : Math.pow(1 - a * a, 1.3);
  };

  const mapUpper = (u: number, sy: number, baseBottomY: number): [number, number] => {
    const sx = halfSrcW + u * halfSrcW;
    const v = clamp(sy / Math.max(1, baseBottomY), 0, 1); // 0 (pinned nose base) -> 1 (upper lip inner edge)
    const fallY = v * v;
    const bell = mouthApertureBell(u);
    const pinX = outerPinX(u);
    const dx = u * mouth.w * 0.78 * cornerScaleX * fallY * pinX;
    const dy = (upperCenterDy * bell + cornerDropPx * cornerMaskAt(u) * pinX) * fallY;
    return [sx + dx, sy + dy];
  };

  const mapLower = (u: number, sy: number, baseTopY: number): [number, number] => {
    const sx = halfSrcW + u * halfSrcW;
    const span = Math.max(1, srcH - baseTopY);
    const v = clamp((sy - baseTopY) / span, 0, 1); // 0 (lower lip top rim) -> 1 (pinned jawline)
    // Lower lip carries full motion; chin follows smoothly and pins to exact 0 at bottom edge
    const fallY = Math.pow(1 - v, 1.24);
    const chinFollow = v < 0.28 ? 1 : 0.72 + 0.28 * (1 - v);
    const bell = mouthApertureBell(u);
    const pinX = outerPinX(u);
    const dx = u * mouth.w * 0.78 * cornerScaleX * Math.pow(1 - v, 1.15) * pinX;
    const dy =
      (lowerCenterDy * (bell * 0.9 + 0.1 * pinX) * chinFollow +
        cornerDropPx * cornerMaskAt(u) * pinX * (1 - v)) *
      fallY;
    return [sx + dx, sy + dy];
  };

  const cols = MESH_U.length;
  const upperBaseYs = MESH_U.map((u) => upperInnerCurveY(u));
  const lowerBaseYs = MESH_U.map((u) => seamCurveY(u));

  // Warped lip seam polylines (used both for cavity clipping and subtle shading)
  const upperWarpedEdge = MESH_U.map((u, i) => mapUpper(u, upperBaseYs[i], upperBaseYs[i]));
  const lowerWarpedEdge = MESH_U.map((u, i) => mapLower(u, lowerBaseYs[i], lowerBaseYs[i]));

  ctx.save();
  ctx.translate(mouth.cx, mouth.seamY);
  ctx.rotate(mouth.angle);
  ctx.translate(-halfSrcW, -seamY);

  // 1. Warm realistic oral cavity & soft tongue strictly between REAL upper teeth and warped lower lip
  //    Tapered inward (cols 2..cols-3) so there is NO harsh black outline reaching the mouth corners!
  const centerIdx = 5;
  const cavityGap = Math.max(0, lowerWarpedEdge[centerIdx][1] - lowerBaseYs[centerIdx]);
  if (cavityGap > 0.75 && bilabialSeal < 0.68) {
    ctx.save();
    ctx.beginPath();
    const startCol = puckerMix > 0.45 ? 3 : 2;
    const endCol = cols - 1 - startCol;
    const topLeftX = lowerWarpedEdge[startCol][0];
    ctx.moveTo(topLeftX, lowerBaseYs[startCol] + 0.4);
    for (let i = startCol + 1; i <= endCol; i++) {
      // Smoothly dip cavity top edge down at the ends so corners remain bright & organic
      const edgeFade = i === startCol || i === endCol ? 0.5 : -0.15;
      ctx.lineTo(lowerWarpedEdge[i][0], lowerBaseYs[i] + edgeFade);
    }
    for (let i = endCol; i >= startCol; i--) {
      ctx.lineTo(lowerWarpedEdge[i][0], lowerWarpedEdge[i][1] + 0.4);
    }
    ctx.closePath();
    ctx.clip();

    const cavTop = lowerBaseYs[centerIdx] - 0.6;
    const cavBot = lowerWarpedEdge[centerIdx][1] + 1.0;
    const cavGrad = ctx.createLinearGradient(0, cavTop, 0, cavBot);
    cavGrad.addColorStop(0, '#361016');
    cavGrad.addColorStop(0.42, '#531922');
    cavGrad.addColorStop(1, '#752931');
    ctx.fillStyle = cavGrad;
    ctx.fillRect(0, cavTop - 1, srcW, cavBot - cavTop + 3);

    // Subtle warm natural tongue body (open A/O) or tongue tip behind teeth (L/TH)
    const apertureHalfW = mouth.w * (0.38 - puckerMix * 0.14 + mouthWide * 0.04);
    if (cavityGap > 2.6 || (tongueTip > 0.35 && cavityGap > 1.6)) {
      const tAlpha = clamp((cavityGap > 2.6 ? 0.66 : 0) + tongueTip * 0.24, 0, 0.8);
      const tY =
        tongueTip > 0.45
          ? lowerBaseYs[centerIdx] + cavityGap * 0.5
          : cavBot - cavityGap * 0.08;
      const tGrad = ctx.createRadialGradient(
        halfSrcW,
        tY,
        0.5,
        halfSrcW,
        tY,
        Math.max(4, apertureHalfW * 0.78)
      );
      tGrad.addColorStop(0, `rgba(186, 98, 100, ${tAlpha.toFixed(3)})`);
      tGrad.addColorStop(0.7, `rgba(154, 70, 74, ${(tAlpha * 0.85).toFixed(3)})`);
      tGrad.addColorStop(1, 'rgba(110, 42, 48, 0)');
      ctx.fillStyle = tGrad;
      ctx.beginPath();
      ctx.ellipse(
        halfSrcW,
        tY,
        apertureHalfW * (tongueTip > 0.45 ? 0.52 : 0.78),
        Math.max(2.0, cavityGap * (tongueTip > 0.45 ? 0.4 : 0.54)),
        0,
        Math.PI,
        Math.PI * 2
      );
      ctx.fill();
    }

    // Soft ambient occlusion shadow right below her real photographic upper teeth (never a black line!)
    const aoGrad = ctx.createLinearGradient(0, lowerBaseYs[centerIdx] - 0.2, 0, lowerBaseYs[centerIdx] + 2.2);
    aoGrad.addColorStop(0, 'rgba(32, 8, 12, 0.34)');
    aoGrad.addColorStop(1, 'rgba(32, 8, 12, 0)');
    ctx.fillStyle = aoGrad;
    ctx.fillRect(0, lowerBaseYs[centerIdx] - 0.2, srcW, 2.5);

    // Very soft edge vignette on left/right corners of the cavity for true 3D roundness
    const cavSpanW = Math.max(8, lowerWarpedEdge[endCol][0] - lowerWarpedEdge[startCol][0]);
    const sideGrad = ctx.createLinearGradient(
      lowerWarpedEdge[startCol][0],
      0,
      lowerWarpedEdge[endCol][0],
      0
    );
    sideGrad.addColorStop(0, 'rgba(42, 12, 16, 0.45)');
    sideGrad.addColorStop(0.18, 'rgba(42, 12, 16, 0)');
    sideGrad.addColorStop(0.82, 'rgba(42, 12, 16, 0)');
    sideGrad.addColorStop(1, 'rgba(42, 12, 16, 0.45)');
    ctx.fillStyle = sideGrad;
    ctx.fillRect(lowerWarpedEdge[startCol][0], cavTop, cavSpanW, cavBot - cavTop + 2);

    ctx.restore();
  }

  // 2. Render warped UPPER-LIP mesh (pinned at nose base; NEVER touches her real upper teeth on A/E/I!)
  const upperFracs = [0, 0.38, 0.72, 1];
  for (let r = 0; r < upperFracs.length - 1; r++) {
    const f0 = upperFracs[r];
    const f1 = upperFracs[r + 1];
    for (let c = 0; c < cols - 1; c++) {
      const u0 = MESH_U[c];
      const u1 = MESH_U[c + 1];
      const sx0 = halfSrcW + u0 * halfSrcW;
      const sx1 = halfSrcW + u1 * halfSrcW;
      const b0 = upperBaseYs[c];
      const b1 = upperBaseYs[c + 1];
      const sy00 = b0 * f0;
      const sy10 = b1 * f0;
      const sy01 = b0 * f1;
      const sy11 = b1 * f1;
      const [d00x, d00y] = mapUpper(u0, sy00, b0);
      const [d10x, d10y] = mapUpper(u1, sy10, b1);
      const [d01x, d01y] = mapUpper(u0, sy01, b0);
      const [d11x, d11y] = mapUpper(u1, sy11, b1);

      drawTexturedTriangle(
        ctx, rig.faceWarpSource,
        sx0, sy00, sx1, sy10, sx1, sy11,
        d00x, d00y, d10x, d10y, d11x, d11y
      );
      drawTexturedTriangle(
        ctx, rig.faceWarpSource,
        sx0, sy00, sx1, sy11, sx0, sy01,
        d00x, d00y, d11x, d11y, d01x, d01y
      );
    }
  }

  // 3. Render warped LOWER-LIP + CHIN mesh (pinned at jawline & cheeks)
  const lowerFracs = [0, 0.22, 0.48, 0.75, 1];
  for (let r = 0; r < lowerFracs.length - 1; r++) {
    const f0 = lowerFracs[r];
    const f1 = lowerFracs[r + 1];
    for (let c = 0; c < cols - 1; c++) {
      const u0 = MESH_U[c];
      const u1 = MESH_U[c + 1];
      const sx0 = halfSrcW + u0 * halfSrcW;
      const sx1 = halfSrcW + u1 * halfSrcW;
      const b0 = lowerBaseYs[c];
      const b1 = lowerBaseYs[c + 1];
      const sy00 = b0 + (srcH - b0) * f0;
      const sy10 = b1 + (srcH - b1) * f0;
      const sy01 = b0 + (srcH - b0) * f1;
      const sy11 = b1 + (srcH - b1) * f1;
      const [d00x, d00y] = mapLower(u0, sy00, b0);
      const [d10x, d10y] = mapLower(u1, sy10, b1);
      const [d01x, d01y] = mapLower(u0, sy01, b0);
      const [d11x, d11y] = mapLower(u1, sy11, b1);

      drawTexturedTriangle(
        ctx, rig.faceWarpSource,
        sx0, sy00, sx1, sy10, sx1, sy11,
        d00x, d00y, d10x, d10y, d11x, d11y
      );
      drawTexturedTriangle(
        ctx, rig.faceWarpSource,
        sx0, sy00, sx1, sy11, sx0, sy01,
        d00x, d00y, d11x, d11y, d01x, d01y
      );
    }
  }

  // 4. Crisp natural lip-parting crease when real upper & lower lips press together on M / B / P
  if (bilabialSeal > 0.25 && labiodental < 0.4) {
    const midY = (upperWarpedEdge[centerIdx][1] + lowerWarpedEdge[centerIdx][1]) * 0.5;
    ctx.strokeStyle = `rgba(98, 44, 48, ${(0.34 * bilabialSeal).toFixed(3)})`;
    ctx.lineWidth = 1.05 + bilabialSeal * 0.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(upperWarpedEdge[2][0], upperWarpedEdge[2][1] + 0.4);
    ctx.quadraticCurveTo(
      upperWarpedEdge[centerIdx][0],
      midY + 0.3,
      upperWarpedEdge[cols - 3][0],
      upperWarpedEdge[cols - 3][1] + 0.4
    );
    ctx.stroke();
  }

  // 5. Soft contact shadow along tucked real lower lip under real upper teeth on F / V
  if (labiodental > 0.32 && bilabialSeal < 0.55) {
    const fvAlpha = clamp((labiodental - 0.28) * 0.24, 0, 0.2);
    ctx.strokeStyle = `rgba(88, 34, 38, ${fvAlpha.toFixed(3)})`;
    ctx.lineWidth = 0.95;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(lowerWarpedEdge[3][0], lowerWarpedEdge[3][1] + 0.2);
    ctx.quadraticCurveTo(
      lowerWarpedEdge[centerIdx][0],
      lowerWarpedEdge[centerIdx][1] + 0.4,
      lowerWarpedEdge[cols - 4][0],
      lowerWarpedEdge[cols - 4][1] + 0.2
    );
    ctx.stroke();
  }

  ctx.restore();
}

function findSurroundingKeyframes(
  frames: LoadedKeyframe[],
  yawDeg: number
): { a: LoadedKeyframe; b: LoadedKeyframe; t: number } {
  const sorted = frames;
  if (sorted.length === 1) {
    return { a: sorted[0], b: sorted[0], t: 0 };
  }
  const y = wrap360(yawDeg);
  for (let i = 0; i < sorted.length; i++) {
    const curr = sorted[i];
    const next = sorted[(i + 1) % sorted.length];
    const span = next.yaw > curr.yaw ? next.yaw - curr.yaw : 360 - curr.yaw + next.yaw;
    const dist = y >= curr.yaw ? y - curr.yaw : 360 - curr.yaw + y;
    if (dist <= span + 0.0001) {
      const t = span > 0 ? clamp(dist / span, 0, 1) : 0;
      return { a: curr, b: next, t };
    }
  }
  return { a: sorted[0], b: sorted[0], t: 0 };
}

export function Avatar1DStage({
  cameraPreset,
  ambientMood: _ambientMood,
  resetCameraTrigger,
  zoomRequest,
  turnRequest,
  drawerOffsetActive,
  getLipSyncFrame,
  eyesClosed = false,
  onYawChange,
}: Avatar1DStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedFramesRef = useRef<LoadedKeyframe[]>([]);
  const roomFallbackRef = useRef<HTMLImageElement | null>(null);

  const presetRef = useRef<CameraPreset>(cameraPreset);
  presetRef.current = cameraPreset;

  const drawerOffsetRef = useRef<boolean>(drawerOffsetActive);
  drawerOffsetRef.current = drawerOffsetActive;

  const lipSyncFnRef = useRef(getLipSyncFrame);
  lipSyncFnRef.current = getLipSyncFrame;

  const eyesClosedRef = useRef<boolean>(eyesClosed);
  eyesClosedRef.current = eyesClosed;

  const onYawChangeRef = useRef(onYawChange);
  onYawChangeRef.current = onYawChange;

  const userZoomRef = useRef<number>(1);
  const userPanRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const targetYawRef = useRef<number>(0);
  const autoSpinRef = useRef<boolean>(false);
  const pointerLookRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
    origYaw: number;
    mode: 'rotate' | 'pan';
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    origPanX: 0,
    origPanY: 0,
    origYaw: 0,
    mode: 'rotate',
  });

  useEffect(() => {
    userZoomRef.current = 1;
    userPanRef.current = { x: 0, y: 0 };
    if (cameraPreset === 'leftside') {
      targetYawRef.current = 270;
    } else if (cameraPreset === 'rightside') {
      targetYawRef.current = 65;
    } else if (cameraPreset === 'back') {
      targetYawRef.current = 180;
    } else if (cameraPreset === 'threequarter') {
      targetYawRef.current = 35;
    } else {
      targetYawRef.current = 0;
    }
    autoSpinRef.current = false;
  }, [cameraPreset, resetCameraTrigger]);

  useEffect(() => {
    if (!zoomRequest) return;
    const factor = zoomRequest.dir === 'in' ? 1.18 : 1 / 1.18;
    userZoomRef.current = clamp(userZoomRef.current * factor, 1.0, 2.8);
  }, [zoomRequest]);

  useEffect(() => {
    if (!turnRequest) return;
    if (turnRequest.toggleSpin) {
      autoSpinRef.current = !autoSpinRef.current;
    } else {
      autoSpinRef.current = false;
      if (typeof turnRequest.setDeg === 'number') {
        targetYawRef.current = wrap360(turnRequest.setDeg);
      } else if (typeof turnRequest.deltaDeg === 'number') {
        targetYawRef.current = wrap360(targetYawRef.current + turnRequest.deltaDeg);
      }
    }
    onYawChangeRef.current?.(Math.round(targetYawRef.current), autoSpinRef.current);
  }, [turnRequest]);

  // Preload clean room backdrop + all 6 photorealistic keyframes & build offscreen patches once
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const roomImg = await loadImage(myraRoom1920x1080Url).catch(() => null);
        if (cancelled) return;
        roomFallbackRef.current = roomImg;

        const loaded: LoadedKeyframe[] = [];
        for (const spec of KEYFRAMES) {
          const img = await loadImage(spec.url);
          if (cancelled) return;
          const rig = spec.landmarks
            ? buildRigCache(spec.yaw, img, spec.landmarks, roomImg)
            : null;
          loaded.push({ yaw: spec.yaw, img, rig });
          loaded.sort((a, b) => a.yaw - b.yaw);
          loadedFramesRef.current = [...loaded];
        }
      } catch (err) {
        console.warn('[Avatar1DStage]', err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Reusable 1920x1080 compositing stage canvas (zero per-frame allocations)
    const stageCanvas = document.createElement('canvas');
    stageCanvas.width = 1920;
    stageCanvas.height = 1080;
    const stageCtx = stageCanvas.getContext('2d');
    if (!stageCtx) return;

    let rafId = 0;
    let lastTime = performance.now();
    let zoomSmoothed = 0;
    let focusXSmoothed = 0.51;
    let focusYSmoothed = 0.38;
    let yawSmoothed = 0;
    let lastReportedYaw = -1;
    let lastReportedSpin = false;

    // Smooth facial, lip, blink & gesture springs
    let jawSmoothed = 0;
    let wideSmoothed = 0;
    let roundSmoothed = 0;
    let closeSmoothed = 0;
    let labiodentalSmoothed = 0;
    let tongueSmoothed = 0;
    let puckerSmoothed = 0;
    let cheekSmoothed = 0.14;
    let speechEnergySmoothed = 0;
    let speakActivitySmoothed = 0;
    let listenActivitySmoothed = 0;
    let smileSmoothed = 0.28;
    let sadSmoothed = 0;
    let browLiftSmoothed = 0;
    let browTiltSmoothed = 0;
    let eyeBrightSmoothed = 0.2;
    let lookXSmoothed = 0;
    let lookYSmoothed = 0;

    // Natural human blinking clock (2.6s - 5.2s + occasional double blink)
    let blinkTimer = 1.6;
    let blinkPhase = -1; // -1 = eyes open, 0..1 = blink cycle
    let sleepBlink01 = eyesClosedRef.current ? 1 : 0;
    let pendingDoubleBlink = false;

    const renderKeyframeWithHumanLife = (
      frame: LoadedKeyframe,
      nowSec: number,
      blink01: number,
      jaw: number,
      wide: number,
      round: number,
      lipClose: number,
      labiodental: number,
      tongueTip: number,
      lipPucker: number,
      cheekLift: number,
      speakAmt: number,
      listenAmt: number,
      speechEnergy: number,
      smileAmt: number,
      sadAmt: number,
      browLiftPx: number,
      browTiltDeg: number,
      eyeBright: number,
      lookX: number,
      lookY: number,
      alpha: number,
      animateMouthOnThisFrame: boolean
    ) => {
      if (alpha <= 0.01) return;
      stageCtx.save();
      stageCtx.globalAlpha = alpha;
      stageCtx.drawImage(frame.img, 0, 0, 1920, 1080);

      const rig = frame.rig;
      if (rig) {
        const { landmarks } = rig;

        // 1. Natural breathing & gentle posture sway (chest/shoulders)
        const breathFreq = 1.45 + speakAmt * 0.32;
        const breathWave = Math.sin(nowSec * breathFreq);
        const swayWave = Math.sin(nowSec * 0.68 + 0.8);
        const chestLiftY = (-1.3 - speakAmt * 0.6) * breathWave;
        const chestScaleY = 1 + (0.0065 + speakAmt * 0.003) * breathWave;
        const chestShiftX = swayWave * (0.9 + speakAmt * 0.5);
        const tb = landmarks.torsoBounds;

        stageCtx.save();
        stageCtx.translate(tb.pivotX + chestShiftX, tb.pivotY + chestLiftY);
        stageCtx.scale(1 + 0.0025 * breathWave, chestScaleY);
        stageCtx.rotate(swayWave * 0.005);
        stageCtx.drawImage(
          rig.torsoPatch,
          tb.x - tb.pivotX,
          tb.y - tb.pivotY
        );
        stageCtx.restore();

        // 2. Subtle natural forearm breathing poise (avoids harsh sleeve ghosting)
        if (speakAmt > 0.03 && rig.rightArmPatch && landmarks.rightArmBounds) {
          const rb = landmarks.rightArmBounds;
          const gWave1 = Math.sin(nowSec * 2.4) * 0.65 + Math.sin(nowSec * 4.1) * 0.35;
          stageCtx.save();
          stageCtx.globalAlpha = alpha * clamp(speakAmt, 0, 0.9);
          stageCtx.translate(rb.pivotX, rb.pivotY - (1.2 + gWave1 * 1.4) * speakAmt);
          stageCtx.rotate((-0.014 + gWave1 * 0.016) * speakAmt);
          stageCtx.drawImage(rig.rightArmPatch, rb.x - rb.pivotX, rb.y - rb.pivotY);
          stageCtx.restore();
        }
        if (speakAmt > 0.03 && rig.leftArmPatch && landmarks.leftArmBounds) {
          const lb = landmarks.leftArmBounds;
          const gWave1 = Math.sin(nowSec * 2.1 + 1.1) * 0.65 + Math.cos(nowSec * 3.8) * 0.35;
          stageCtx.save();
          stageCtx.globalAlpha = alpha * clamp(speakAmt, 0, 0.9);
          stageCtx.translate(lb.pivotX, lb.pivotY - (1.4 + gWave1 * 1.5) * speakAmt);
          stageCtx.rotate((0.015 - gWave1 * 0.017) * speakAmt);
          stageCtx.drawImage(rig.leftArmPatch, lb.x - lb.pivotX, lb.y - lb.pivotY);
          stageCtx.restore();
        }

        // 3. Natural human head rotation, listening tilt, damped speech nods & pointer gaze
        const idleTilt = Math.sin(nowSec * 0.56) * 0.014 + Math.sin(nowSec * 0.25 + 1.4) * 0.009;
        const listenTilt = listenAmt * (0.026 + Math.sin(nowSec * 1.05) * 0.009);
        const speakNod = speakAmt * (Math.sin(nowSec * 2.9) * 1.25 + speechEnergy * 1.1);
        const speakTilt = speakAmt * Math.sin(nowSec * 1.6 + 0.4) * 0.018;
        const headRot = idleTilt + listenTilt + speakTilt + lookX * 0.018;
        const headDx = swayWave * 1.1 + lookX * 2.1;
        const headDy = chestLiftY * 0.6 + speakNod + lookY * 1.4 - listenAmt * 0.9;
        const headScaleY = 1 - Math.abs(lookY) * 0.006;

        // Clean room halo under hair so tilting never shows double silhouette against shelves
        if (rig.headBackdropPatch && (Math.abs(headRot) > 0.004 || Math.abs(headDx) > 0.6 || Math.abs(headDy) > 0.6)) {
          stageCtx.drawImage(
            rig.headBackdropPatch,
            landmarks.headBounds.x - 10,
            landmarks.headBounds.y - 8
          );
        }

        stageCtx.save();
        stageCtx.translate(landmarks.headPivot.cx + headDx, landmarks.headPivot.cy + headDy);
        stageCtx.rotate(headRot);
        stageCtx.scale(1, headScaleY);
        stageCtx.translate(-landmarks.headPivot.cx, -landmarks.headPivot.cy);

        stageCtx.drawImage(
          rig.headPatch,
          landmarks.headBounds.x,
          landmarks.headBounds.y
        );

        // Subtle conversational eyebrow lift & gentle concern tilt synced to emotion + vocal phrasing
        if (Math.abs(browLiftPx) > 0.08 || Math.abs(browTiltDeg) > 0.002) {
          const leftCx = rig.leftBrowOriginX + rig.leftBrowPatch.width * 0.5;
          const leftCy = rig.leftBrowOriginY + rig.leftBrowPatch.height * 0.5;
          stageCtx.save();
          stageCtx.translate(leftCx, leftCy - browLiftPx);
          stageCtx.rotate(-browTiltDeg);
          stageCtx.drawImage(
            rig.leftBrowPatch,
            -rig.leftBrowPatch.width * 0.5,
            -rig.leftBrowPatch.height * 0.5
          );
          stageCtx.restore();

          const rightCx = rig.rightBrowOriginX + rig.rightBrowPatch.width * 0.5;
          const rightCy = rig.rightBrowOriginY + rig.rightBrowPatch.height * 0.5;
          stageCtx.save();
          stageCtx.translate(rightCx, rightCy - browLiftPx);
          stageCtx.rotate(browTiltDeg);
          stageCtx.drawImage(
            rig.rightBrowPatch,
            -rig.rightBrowPatch.width * 0.5,
            -rig.rightBrowPatch.height * 0.5
          );
          stageCtx.restore();
        }

        // Subtle warm cheek lift during happy/caring speech & 'I' smile viseme
        drawSubtleCheekLift(stageCtx, landmarks, cheekLift);

        // 4. Natural blinking, eye contact catchlights & emotion brightness
        drawNaturalBlink(
          stageCtx,
          landmarks.leftEye,
          rig.leftLidColor,
          rig.lashColor,
          blink01,
          lookX,
          lookY,
          eyeBright,
          sadAmt
        );
        drawNaturalBlink(
          stageCtx,
          landmarks.rightEye,
          rig.rightLidColor,
          rig.lashColor,
          blink01,
          lookX,
          lookY,
          eyeBright,
          sadAmt
        );

        // 5. Real-time single-controller audio-driven lip-sync (strictly zero when silent or during crossfade)
        if (animateMouthOnThisFrame) {
          drawPhotorealisticLipSync(
            stageCtx,
            rig,
            jaw,
            wide,
            round,
            lipClose,
            labiodental,
            tongueTip,
            lipPucker,
            smileAmt,
            sadAmt
          );
        }

        stageCtx.restore();
      }

      stageCtx.restore();
    };

    const tick = () => {
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const nowSec = now / 1000;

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
      ctx.fillStyle = '#070913';
      ctx.fillRect(0, 0, cssW, cssH);

      const frames = loadedFramesRef.current;
      if (frames.length === 0) {
        const room = roomFallbackRef.current;
        if (room) {
          const coverScale = Math.max(cssW / 1920, cssH / 1080);
          const drawW = 1920 * coverScale;
          const drawH = 1080 * coverScale;
          ctx.drawImage(room, (cssW - drawW) * 0.5, (cssH - drawH) * 0.5, drawW, drawH);
        }
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      // Auto 360-degree spin if toggled on
      if (autoSpinRef.current) {
        targetYawRef.current = wrap360(targetYawRef.current + dt * 44);
      }
      const yawDiff = shortestAngleDiff(yawSmoothed, targetYawRef.current);
      if (Math.abs(yawDiff) < 0.08 && !autoSpinRef.current) {
        yawSmoothed = targetYawRef.current;
      } else {
        yawSmoothed = wrap360(yawSmoothed + yawDiff * (1 - Math.exp(-9.5 * dt)));
      }

      const roundedYaw = Math.round(yawSmoothed);
      if (roundedYaw !== lastReportedYaw || autoSpinRef.current !== lastReportedSpin) {
        lastReportedYaw = roundedYaw;
        lastReportedSpin = autoSpinRef.current;
        onYawChangeRef.current?.(roundedYaw, autoSpinRef.current);
      }

      // Blink clock update
      if (blinkPhase >= 0) {
        blinkPhase += dt / 0.16;
        if (blinkPhase >= 1) {
          blinkPhase = -1;
          if (pendingDoubleBlink) {
            pendingDoubleBlink = false;
            blinkTimer = 0.14;
          } else {
            blinkTimer = 2.6 + Math.random() * 2.6;
          }
        }
      } else {
        blinkTimer -= dt;
        if (blinkTimer <= 0) {
          blinkPhase = 0;
          pendingDoubleBlink = Math.random() < 0.22;
        }
      }
      // Smooth eye rest / wake opening spring (closes over ~0.35s, opens gently over ~0.65s)
      const targetSleepBlink = eyesClosedRef.current ? 1 : 0;
      const eyeLambda = targetSleepBlink > sleepBlink01 ? 8.5 : 4.2;
      sleepBlink01 = damp(sleepBlink01, targetSleepBlink, eyeLambda, dt);
      if (sleepBlink01 < 0.008 && targetSleepBlink === 0) sleepBlink01 = 0;
      if (sleepBlink01 > 0.992 && targetSleepBlink === 1) sleepBlink01 = 1;

      const rawBlink01 =
        blinkPhase < 0
          ? 0
          : blinkPhase < 0.38
            ? easeCosine01(blinkPhase / 0.38)
            : easeCosine01((1 - blinkPhase) / 0.62);
      const blink01 = Math.max(rawBlink01, sleepBlink01);

      // Read audio-driven lip-sync frame & enforce absolute silence/interrupt lock
      const lip = lipSyncFnRef.current();
      const audioLive = lip.isSpeaking && lip.outputEnergy >= 0.03;
      const targetJaw = audioLive ? clamp(lip.jawOpen, 0, 1) : 0;
      const targetWide = audioLive ? clamp(lip.mouthWide, 0, 1) : 0;
      const targetRound = audioLive ? clamp(lip.mouthRound, 0, 1) : 0;
      const targetClose = audioLive ? clamp(lip.lipClose ?? 0, 0, 1) : 0;
      const targetLabiodental = audioLive ? clamp(lip.labiodental ?? 0, 0, 1) : 0;
      const targetTongue = audioLive ? clamp(lip.tongueTip ?? 0, 0, 1) : 0;
      const targetPucker = audioLive ? clamp(lip.lipPucker ?? 0, 0, 1) : 0;

      // Crisp physiological labial springs:
      // - Fast rest/interruption closure (38) & bilabial M/B/P seal (36)
      // - Responsive vowel onset (28) & smooth pucker/labiodental transition (24)
      const jawLambda = audioLive ? (targetClose > 0.7 ? 36 : 28) : 38;
      const shapeLambda = audioLive ? 24 : 38;
      jawSmoothed = damp(jawSmoothed, targetJaw, jawLambda, dt);
      wideSmoothed = damp(wideSmoothed, targetWide, shapeLambda, dt);
      roundSmoothed = damp(roundSmoothed, targetRound, shapeLambda, dt);
      closeSmoothed = damp(closeSmoothed, targetClose, audioLive ? 34 : 38, dt);
      labiodentalSmoothed = damp(labiodentalSmoothed, targetLabiodental, shapeLambda, dt);
      tongueSmoothed = damp(tongueSmoothed, targetTongue, audioLive ? 26 : 38, dt);
      puckerSmoothed = damp(puckerSmoothed, targetPucker, shapeLambda, dt);
      if (!audioLive) {
        if (jawSmoothed < 0.012) jawSmoothed = 0;
        if (wideSmoothed < 0.012) wideSmoothed = 0;
        if (roundSmoothed < 0.012) roundSmoothed = 0;
        if (closeSmoothed < 0.012) closeSmoothed = 0;
        if (labiodentalSmoothed < 0.012) labiodentalSmoothed = 0;
        if (tongueSmoothed < 0.012) tongueSmoothed = 0;
        if (puckerSmoothed < 0.012) puckerSmoothed = 0;
      }

      speechEnergySmoothed = damp(
        speechEnergySmoothed,
        audioLive ? clamp(lip.outputEnergy, 0, 1) : 0,
        audioLive ? 6.0 : 12.0,
        dt
      );
      speakActivitySmoothed = damp(speakActivitySmoothed, audioLive ? 1 : 0, 6.5, dt);
      const isListening = !audioLive && lip.state === 'listening';
      listenActivitySmoothed = damp(listenActivitySmoothed, isListening ? 1 : 0, 4.5, dt);

      const happyEmotion =
        lip.emotion === 'happy' ||
        lip.emotion === 'playful' ||
        lip.emotion === 'excited';
      const caringEmotion =
        lip.emotion === 'caring' ||
        lip.emotion === 'affectionate';
      const sadEmotion =
        lip.emotion === 'sad' ||
        lip.emotion === 'disappointed' ||
        lip.emotion === 'concerned';
      const warmEmotion = happyEmotion || caringEmotion;

      const targetSmile = sadEmotion
        ? 0
        : happyEmotion
          ? 0.56 + lip.emotionIntensity * 0.28
          : caringEmotion
            ? 0.44 + lip.emotionIntensity * 0.22
            : lip.emotion === 'calm'
              ? 0.24
              : 0.1;
      const targetSad = sadEmotion ? clamp(0.45 + lip.emotionIntensity * 0.4, 0, 0.85) : 0;
      const targetCheek = clamp(
        (audioLive ? (lip.cheekRaise ?? 0) * 0.72 : 0) +
          (happyEmotion ? 0.48 : caringEmotion ? 0.3 : 0.06) -
          targetSad * 0.3,
        0,
        0.95
      );
      const targetEyeBright = sadEmotion
        ? 0
        : happyEmotion
          ? 0.78
          : caringEmotion
            ? 0.52
            : audioLive
              ? 0.32
              : 0.16;

      smileSmoothed = damp(smileSmoothed, targetSmile, 3.6, dt);
      sadSmoothed = damp(sadSmoothed, targetSad, 3.2, dt);
      cheekSmoothed = damp(cheekSmoothed, targetCheek, 4.4, dt);
      eyeBrightSmoothed = damp(eyeBrightSmoothed, targetEyeBright, 3.8, dt);

      const browWave = Math.sin(nowSec * 1.9 + 0.3) * 0.5 + 0.5;
      const targetBrowLift = audioLive
        ? clamp(
            speechEnergySmoothed * 0.85 * browWave +
              (warmEmotion ? 0.32 : sadEmotion ? 0.22 : 0),
            0,
            1.2
          )
        : isListening
          ? 0.28
          : sadEmotion
            ? 0.18
            : 0;
      const targetBrowTilt = sadEmotion ? 0.055 * (0.6 + lip.emotionIntensity * 0.4) : 0;
      browLiftSmoothed = damp(browLiftSmoothed, targetBrowLift, 4.2, dt);
      browTiltSmoothed = damp(browTiltSmoothed, targetBrowTilt, 3.4, dt);

      lookXSmoothed = damp(lookXSmoothed, pointerLookRef.current.x, 5.0, dt);
      const sadGazeOffset = sadEmotion ? 0.22 : 0;
      lookYSmoothed = damp(lookYSmoothed, clamp(pointerLookRef.current.y + sadGazeOffset, -1, 1), 5.0, dt);

      // Render current angle onto 1920x1080 compositing stage
      stageCtx.clearRect(0, 0, 1920, 1080);
      const { a, b, t } = findSurroundingKeyframes(frames, yawSmoothed);
      const blendT = easeCosine01(t);

      if (a === b || blendT < 0.015) {
        renderKeyframeWithHumanLife(
          a,
          nowSec,
          blink01,
          jawSmoothed,
          wideSmoothed,
          roundSmoothed,
          closeSmoothed,
          labiodentalSmoothed,
          tongueSmoothed,
          puckerSmoothed,
          cheekSmoothed,
          speakActivitySmoothed,
          listenActivitySmoothed,
          speechEnergySmoothed,
          smileSmoothed,
          sadSmoothed,
          browLiftSmoothed,
          browTiltSmoothed,
          eyeBrightSmoothed,
          lookXSmoothed,
          lookYSmoothed,
          1,
          true
        );
      } else if (blendT > 0.985) {
        renderKeyframeWithHumanLife(
          b,
          nowSec,
          blink01,
          jawSmoothed,
          wideSmoothed,
          roundSmoothed,
          closeSmoothed,
          labiodentalSmoothed,
          tongueSmoothed,
          puckerSmoothed,
          cheekSmoothed,
          speakActivitySmoothed,
          listenActivitySmoothed,
          speechEnergySmoothed,
          smileSmoothed,
          sadSmoothed,
          browLiftSmoothed,
          browTiltSmoothed,
          eyeBrightSmoothed,
          lookXSmoothed,
          lookYSmoothed,
          1,
          true
        );
      } else {
        // Never draw two animated mouths simultaneously while cross-fading two yaw keyframes
        const dominantIsA = blendT < 0.5;
        const fadeEdge = clamp(Math.abs(blendT - 0.5) * 2.4, 0, 1);
        renderKeyframeWithHumanLife(
          a,
          nowSec,
          blink01,
          jawSmoothed * fadeEdge,
          wideSmoothed * fadeEdge,
          roundSmoothed * fadeEdge,
          closeSmoothed * fadeEdge,
          labiodentalSmoothed * fadeEdge,
          tongueSmoothed * fadeEdge,
          puckerSmoothed * fadeEdge,
          cheekSmoothed,
          speakActivitySmoothed,
          listenActivitySmoothed,
          speechEnergySmoothed,
          smileSmoothed,
          sadSmoothed,
          browLiftSmoothed,
          browTiltSmoothed,
          eyeBrightSmoothed,
          lookXSmoothed,
          lookYSmoothed,
          1,
          dominantIsA
        );
        renderKeyframeWithHumanLife(
          b,
          nowSec,
          blink01,
          jawSmoothed * fadeEdge,
          wideSmoothed * fadeEdge,
          roundSmoothed * fadeEdge,
          closeSmoothed * fadeEdge,
          labiodentalSmoothed * fadeEdge,
          tongueSmoothed * fadeEdge,
          puckerSmoothed * fadeEdge,
          cheekSmoothed,
          speakActivitySmoothed,
          listenActivitySmoothed,
          speechEnergySmoothed,
          smileSmoothed,
          sadSmoothed,
          browLiftSmoothed,
          browTiltSmoothed,
          eyeBrightSmoothed,
          lookXSmoothed,
          lookYSmoothed,
          blendT,
          !dominantIsA
        );
      }

      // Compute camera framing & crop onto viewport canvas
      const imgW = 1920;
      const imgH = 1080;
      const coverScale = Math.max(cssW / imgW, cssH / imgH);

      let presetScale = coverScale * 1.22;
      let targetFocusX = 0.51;
      let targetFocusY = 0.36;

      if (presetRef.current === 'closeup') {
        presetScale = coverScale * 1.72;
        targetFocusX = 0.514;
        targetFocusY = 0.27;
      } else if (presetRef.current === 'fullbody') {
        presetScale = coverScale;
        targetFocusX = 0.5;
        targetFocusY = 0.5;
      }

      if (drawerOffsetRef.current && cssW >= 768) {
        targetFocusX += presetRef.current === 'closeup' ? 0.045 : 0.075;
      }

      const targetZoom = clamp(
        presetScale * userZoomRef.current,
        coverScale,
        coverScale * 3.0
      );
      if (zoomSmoothed === 0) {
        zoomSmoothed = targetZoom;
      } else {
        zoomSmoothed = damp(zoomSmoothed, targetZoom, 8, dt);
      }

      focusXSmoothed = damp(
        focusXSmoothed,
        clamp(targetFocusX - userPanRef.current.x / (imgW * zoomSmoothed), 0.14, 0.86),
        8,
        dt
      );
      focusYSmoothed = damp(
        focusYSmoothed,
        clamp(targetFocusY - userPanRef.current.y / (imgH * zoomSmoothed), 0.14, 0.86),
        8,
        dt
      );

      const drawW = imgW * zoomSmoothed;
      const drawH = imgH * zoomSmoothed;
      const drawX = clamp(cssW * 0.5 - focusXSmoothed * drawW, cssW - drawW, 0);
      const drawY = clamp(cssH * 0.5 - focusYSmoothed * drawH, cssH - drawH, 0);

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(stageCanvas, drawX, drawY, drawW, drawH);

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-label="MYRA AI photorealistic assistant seated in her studio room"
      onPointerDown={(e) => {
        autoSpinRef.current = false;
        const mode: 'rotate' | 'pan' = userZoomRef.current > 1.4 ? 'pan' : 'rotate';
        dragStateRef.current = {
          active: true,
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          origPanX: userPanRef.current.x,
          origPanY: userPanRef.current.y,
          origYaw: targetYawRef.current,
          mode,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          pointerLookRef.current = {
            x: clamp(((e.clientX - rect.left) / rect.width - 0.5) * 2, -1, 1),
            y: clamp(((e.clientY - rect.top) / rect.height - 0.35) * 2, -1, 1),
          };
        }

        if (
          !dragStateRef.current.active ||
          dragStateRef.current.pointerId !== e.pointerId
        ) {
          return;
        }
        const dx = e.clientX - dragStateRef.current.startX;
        const dy = e.clientY - dragStateRef.current.startY;
        if (dragStateRef.current.mode === 'rotate') {
          targetYawRef.current = wrap360(dragStateRef.current.origYaw + dx * 0.42);
          userPanRef.current = {
            x: dragStateRef.current.origPanX,
            y: clamp(dragStateRef.current.origPanY + dy * 0.45, -260, 260),
          };
        } else {
          userPanRef.current = {
            x: clamp(dragStateRef.current.origPanX + dx, -420, 420),
            y: clamp(dragStateRef.current.origPanY + dy, -420, 420),
          };
        }
      }}
      onPointerUp={(e) => {
        if (dragStateRef.current.pointerId === e.pointerId) {
          dragStateRef.current.active = false;
        }
      }}
      onPointerCancel={() => {
        dragStateRef.current.active = false;
      }}
      onPointerLeave={() => {
        pointerLookRef.current = { x: 0, y: 0 };
      }}
      onWheel={(e) => {
        const factor = e.deltaY < 0 ? 1.09 : 1 / 1.09;
        userZoomRef.current = clamp(userZoomRef.current * factor, 1.0, 2.8);
      }}
      className="fixed inset-0 z-0 h-full w-full touch-none cursor-grab border-[#baa712] active:cursor-grabbing"
    />
  );
}
