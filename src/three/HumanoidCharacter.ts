import * as THREE from 'three';
import type { EmotionState, LipSyncFrame } from '../types/assistant';
import {
  createCreamZariBorderTexture,
  createCreamZariSilkTexture,
  createFaceRoughnessTexture,
  createFaceSkinTexture,
  createHairAlphaTexture,
  createHairTexture,
  createIrisTexture,
  createScleraTexture,
  createSkinNormalTexture,
  createSkinTexture,
} from './proceduralTextures';

const _vec3A = new THREE.Vector3();
const _targetWorld = new THREE.Vector3();
const _localTarget = new THREE.Vector3();

interface EyeRig {
  group: THREE.Group;
  eyeball: THREE.Mesh;
  iris: THREE.Mesh;
  upperLid: THREE.Mesh;
  lowerLid: THREE.Mesh;
}

interface ArmRig {
  shoulderPivot: THREE.Group;
  elbowPivot: THREE.Group;
  wristPivot: THREE.Group;
  fingers: THREE.Group[];
  distalFingers: THREE.Group[];
  thumb: THREE.Group;
}

interface LegRig {
  hipPivot: THREE.Group;
  kneePivot: THREE.Group;
  anklePivot: THREE.Group;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function gaussian2D(
  dx: number,
  dy: number,
  sx: number,
  sy: number
): number {
  const nx = dx / sx;
  const ny = dy / sy;
  return Math.exp(-(nx * nx + ny * ny));
}

/**
 * Anatomically sculpted young Indian female head mesh (96x72) with
 * heart-oval jawline, refined nasal bridge, expressive almond eye sockets,
 * sculpted cupid's bow lips, genuine parting oral aperture, and 7 morph targets:
 * smile, browSad, browLift, visemeAa, visemeOh, visemeEe, lipClose.
 */
function createSculptedFemaleHeadGeometry(): THREE.BufferGeometry {
  const cols = 96;
  const rows = 72;
  const vertCount = (rows + 1) * (cols + 1);

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  const rx = 0.0835;
  const ry = 0.114;
  const rz = 0.0985;

  const pNormArr = new Float32Array(vertCount);
  const azimArr = new Float32Array(vertCount);

  const mouthSeamRow = Math.round(((0.668 - 0.03) / 0.91) * rows);

  let ptr = 0;
  for (let r = 0; r <= rows; r++) {
    let pNorm = 0.03 + (r / rows) * 0.91;
    if (r === mouthSeamRow) pNorm = 0.6665;
    if (r === mouthSeamRow + 1) pNorm = 0.6695;

    const v = 1 - pNorm;
    const polar = pNorm * Math.PI;
    const sinP = Math.sin(polar);
    const cosP = Math.cos(polar);

    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const azimuth = (u - 0.5) * Math.PI * 2;
      const sinA = Math.sin(azimuth);
      const cosA = Math.cos(azimuth);

      let x = rx * sinA * sinP;
      let y = ry * cosP;
      let z = rz * cosA * sinP;

      if (pNorm > 0.54) {
        const jawT = smoothstep(0.54, 0.88, pNorm);
        x *= 1 - jawT * 0.365;
        if (z < 0) z *= 1 - jawT * 0.25;
      }
      if (pNorm < 0.45 && z < 0) {
        z *= 1.04;
      }
      if (pNorm > 0.8) {
        const tuckT = smoothstep(0.8, 0.94, pNorm);
        if (z > 0) z *= 1 - tuckT * 0.52;
        x *= 1 - tuckT * 0.29;
      }

      // Expressive almond eye sockets
      const eyeSocketL = gaussian2D(azimuth - 0.355, pNorm - 0.47, 0.195, 0.05);
      const eyeSocketR = gaussian2D(azimuth + 0.355, pNorm - 0.47, 0.195, 0.05);
      z -= Math.max(eyeSocketL, eyeSocketR) * 0.0126;

      // Supraorbital brow arch
      const browArchL = gaussian2D(
        azimuth - 0.36,
        pNorm - 0.4 + Math.pow((azimuth - 0.36) * 1.1, 2) * 0.042,
        0.22,
        0.025
      );
      const browArchR = gaussian2D(
        azimuth + 0.36,
        pNorm - 0.4 + Math.pow((azimuth + 0.36) * 1.1, 2) * 0.042,
        0.22,
        0.025
      );
      z += (browArchL + browArchR) * 0.0044;

      // Soft cheekbones & mid-face fullness
      const cheekL = gaussian2D(azimuth - 0.52, pNorm - 0.558, 0.265, 0.07);
      const cheekR = gaussian2D(azimuth + 0.52, pNorm - 0.558, 0.265, 0.07);
      z += (cheekL + cheekR) * 0.0086;
      x += Math.sign(x) * (cheekL + cheekR) * 0.0044;

      // Delicate nose bridge & tip
      const noseBridge =
        gaussian2D(azimuth, pNorm - 0.504, 0.08, 0.068) *
        smoothstep(0.41, 0.46, pNorm) *
        (1 - smoothstep(0.568, 0.608, pNorm));
      const noseTip = gaussian2D(azimuth, pNorm - 0.566, 0.095, 0.031);
      const nostrilL = gaussian2D(azimuth - 0.118, pNorm - 0.574, 0.06, 0.021);
      const nostrilR = gaussian2D(azimuth + 0.118, pNorm - 0.574, 0.06, 0.021);
      z +=
        noseBridge * 0.0144 +
        noseTip * 0.018 +
        (nostrilL + nostrilR) * 0.005;
      y -= noseTip * 0.0016;

      // Philtrum
      const philtrum = gaussian2D(azimuth, pNorm - 0.625, 0.044, 0.024);
      z -= philtrum * 0.0031;

      // Cupid's bow lips & parting seam
      const cupidsDip = Math.exp(-Math.pow(azimuth / 0.055, 2)) * 0.0052;
      const upperLip = gaussian2D(
        azimuth,
        pNorm - (0.653 + cupidsDip),
        0.168,
        0.0155
      );
      const mouthSeam = gaussian2D(azimuth, pNorm - 0.668, 0.185, 0.0075);
      const lowerLip = gaussian2D(azimuth, pNorm - 0.684, 0.158, 0.0185);
      z += upperLip * 0.0086 - mouthSeam * 0.007 + lowerLip * 0.0096;

      if ((r === mouthSeamRow || r === mouthSeamRow + 1) && Math.abs(azimuth) < 0.21) {
        const edgeFade = smoothstep(0.21, 0.05, Math.abs(azimuth));
        z -= edgeFade * 0.0065;
      }

      // Soft delicate chin
      const chin = gaussian2D(azimuth, pNorm - 0.78, 0.21, 0.048);
      z += chin * 0.0074;
      y -= chin * 0.0024;

      // Subtle temple contour
      const templeL = gaussian2D(azimuth - 0.85, pNorm - 0.43, 0.2, 0.07);
      const templeR = gaussian2D(azimuth + 0.85, pNorm - 0.43, 0.2, 0.07);
      x -= Math.sign(x) * (templeL + templeR) * 0.0032;

      positions[ptr * 3] = x;
      positions[ptr * 3 + 1] = y;
      positions[ptr * 3 + 2] = z;

      uvs[ptr * 2] = u;
      uvs[ptr * 2 + 1] = v;

      pNormArr[ptr] = pNorm;
      azimArr[ptr] = azimuth;
      ptr++;
    }
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const midAzim = ((c + 0.5) / cols - 0.5) * Math.PI * 2;
      if (r === mouthSeamRow && Math.abs(midAzim) < 0.195) {
        continue;
      }

      const a = r * (cols + 1) + c;
      const b = (r + 1) * (cols + 1) + c;
      const d = r * (cols + 1) + (c + 1);
      const e = (r + 1) * (cols + 1) + (c + 1);
      indices.push(a, b, e);
      indices.push(a, e, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // 7 Morph targets: smile, browSad, browLift, visemeAa, visemeOh, visemeEe, lipClose
  const smileArr = new Float32Array(vertCount * 3);
  const browSadArr = new Float32Array(vertCount * 3);
  const browLiftArr = new Float32Array(vertCount * 3);
  const visemeAaArr = new Float32Array(vertCount * 3);
  const visemeOhArr = new Float32Array(vertCount * 3);
  const visemeEeArr = new Float32Array(vertCount * 3);
  const lipCloseArr = new Float32Array(vertCount * 3);

  for (let i = 0; i < vertCount; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    const pNorm = pNormArr[i];
    const azim = azimArr[i];
    const rowIdx = Math.floor(i / (cols + 1));
    const isLowerMouth = rowIdx >= mouthSeamRow + 1;

    // 0. Smile: warm upward cheek/corner lift & slight parting happy grin
    const cornerMask = Math.max(
      gaussian2D(azim - 0.21, pNorm - 0.665, 0.14, 0.045),
      gaussian2D(azim + 0.21, pNorm - 0.665, 0.14, 0.045)
    );
    const cheekLift = Math.max(
      gaussian2D(azim - 0.45, pNorm - 0.56, 0.24, 0.06),
      gaussian2D(azim + 0.45, pNorm - 0.56, 0.24, 0.06)
    );
    const upperSmilePart = !isLowerMouth
      ? gaussian2D(azim, pNorm - 0.658, 0.15, 0.015)
      : 0;
    const lowerSmilePart = isLowerMouth
      ? gaussian2D(azim, pNorm - 0.678, 0.15, 0.016)
      : 0;
    smileArr[i * 3] = x + Math.sign(x) * cornerMask * 0.0055;
    smileArr[i * 3 + 1] =
      y +
      cornerMask * 0.0072 +
      cheekLift * 0.005 +
      upperSmilePart * 0.0018 -
      lowerSmilePart * 0.0016;
    smileArr[i * 3 + 2] = z + cheekLift * 0.004 - cornerMask * 0.0015;

    // 1. Brow Sad / Thoughtful draw
    const innerBrow = gaussian2D(azim, pNorm - 0.4, 0.22, 0.04);
    browSadArr[i * 3] = x * (1 - innerBrow * 0.03);
    browSadArr[i * 3 + 1] = y + innerBrow * 0.005;
    browSadArr[i * 3 + 2] = z;

    // 2. Brow Lift
    const browArchMask = Math.max(
      gaussian2D(azim - 0.36, pNorm - 0.398, 0.22, 0.042),
      gaussian2D(azim + 0.36, pNorm - 0.398, 0.22, 0.042)
    );
    browLiftArr[i * 3] = x;
    browLiftArr[i * 3 + 1] = y + browArchMask * 0.0068;
    browLiftArr[i * 3 + 2] = z + browArchMask * 0.0015;

    // 3. Viseme AA
    const lowerJawMask = isLowerMouth
      ? gaussian2D(azim, pNorm - 0.72, 0.32, 0.09) *
        smoothstep(0.666, 0.671, pNorm)
      : 0;
    const upperLipLift = !isLowerMouth
      ? gaussian2D(azim, pNorm - 0.655, 0.17, 0.022)
      : 0;
    visemeAaArr[i * 3] = x * (1 - lowerJawMask * 0.045);
    visemeAaArr[i * 3 + 1] = y - lowerJawMask * 0.0175 + upperLipLift * 0.0044;
    visemeAaArr[i * 3 + 2] = z - lowerJawMask * 0.003;

    // 4. Viseme OH
    const mouthRing = gaussian2D(azim, pNorm - 0.668, 0.21, 0.042);
    const mouthCore = gaussian2D(azim, pNorm - 0.668, 0.11, 0.022);
    visemeOhArr[i * 3] = x * (1 - mouthRing * 0.16);
    visemeOhArr[i * 3 + 1] =
      y - (isLowerMouth ? mouthCore * 0.0072 : -mouthCore * 0.0035);
    visemeOhArr[i * 3 + 2] = z + mouthRing * 0.0105;

    // 5. Viseme EE
    const eeCorner = Math.max(
      gaussian2D(azim - 0.2, pNorm - 0.668, 0.15, 0.035),
      gaussian2D(azim + 0.2, pNorm - 0.668, 0.15, 0.035)
    );
    visemeEeArr[i * 3] = x + Math.sign(x) * eeCorner * 0.0065;
    visemeEeArr[i * 3 + 1] =
      y + (!isLowerMouth ? eeCorner * 0.0026 : -eeCorner * 0.003);
    visemeEeArr[i * 3 + 2] = z;

    // 6. Lip Close (Bilabial M/B/P & silent rest seal)
    const upperSeal = !isLowerMouth
      ? gaussian2D(azim, pNorm - 0.656, 0.19, 0.02)
      : 0;
    const lowerSeal = isLowerMouth
      ? gaussian2D(azim, pNorm - 0.68, 0.19, 0.022)
      : 0;
    lipCloseArr[i * 3] = x;
    lipCloseArr[i * 3 + 1] = y - upperSeal * 0.0038 + lowerSeal * 0.0044;
    lipCloseArr[i * 3 + 2] = z - (upperSeal + lowerSeal) * 0.0028;
  }

  geo.morphAttributes.position = [
    new THREE.BufferAttribute(smileArr, 3),
    new THREE.BufferAttribute(browSadArr, 3),
    new THREE.BufferAttribute(browLiftArr, 3),
    new THREE.BufferAttribute(visemeAaArr, 3),
    new THREE.BufferAttribute(visemeOhArr, 3),
    new THREE.BufferAttribute(visemeEeArr, 3),
    new THREE.BufferAttribute(lipCloseArr, 3),
  ];

  return geo;
}

function createLoftedKurtiBodiceGeometry(): {
  geo: THREE.BufferGeometry;
  necklinePoints: THREE.Vector3[];
} {
  const rings = 32;
  const segs = 48;
  const vertCount = (rings + 1) * (segs + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  const yStart = -0.05;
  const yEnd = 0.376;
  const necklinePoints: THREE.Vector3[] = [];

  let ptr = 0;
  for (let r = 0; r <= rings; r++) {
    const t = r / rings;
    const baseY = yStart + t * (yEnd - yStart);

    let rx = 0.104;
    let rz = 0.074;
    let zShift = 0;

    if (t < 0.22) {
      const k = t / 0.22;
      rx = THREE.MathUtils.lerp(0.128, 0.103, smoothstep(0, 1, k));
      rz = THREE.MathUtils.lerp(0.092, 0.073, smoothstep(0, 1, k));
    } else if (t < 0.72) {
      const k = (t - 0.22) / 0.5;
      rx = THREE.MathUtils.lerp(0.103, 0.148, smoothstep(0, 1, k));
      rz = THREE.MathUtils.lerp(0.073, 0.098, smoothstep(0, 1, k));
    } else {
      const k = (t - 0.72) / 0.28;
      rx = THREE.MathUtils.lerp(0.148, 0.07, Math.pow(k, 1.32));
      rz = THREE.MathUtils.lerp(0.098, 0.056, Math.pow(k, 1.25));
      zShift = THREE.MathUtils.lerp(0, -0.006, k);
    }

    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const angle = u * Math.PI * 2;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      let x = rx * sinA;
      let y = baseY;
      let z = rz * cosA + zShift;

      // Natural feminine silhouette
      if (cosA > 0.1 && t > 0.34 && t < 0.82) {
        const bustY = Math.exp(-Math.pow((t - 0.56) / 0.14, 2));
        const bustCenterGap = 1 - Math.exp(-Math.pow(sinA / 0.16, 2)) * 0.26;
        const bustSides = Math.pow(Math.max(0, cosA), 1.35) * bustCenterGap;
        z += bustY * bustSides * 0.036;
      }

      // Elegant V / Sweetheart kurti neckline matching cream-gold outfit in reference photo
      if (cosA > 0.05 && t > 0.72) {
        const frontBlend = Math.pow(smoothstep(0.05, 0.98, cosA), 1.15);
        const topBlend = smoothstep(0.72, 1.0, t);
        const vNotch = Math.exp(-Math.pow(sinA / 0.2, 2)) * 0.022;
        y -= (frontBlend * 0.078 + vNotch * frontBlend) * topBlend;
      }

      // Subtle dorsal spine fold
      if (cosA < -0.5) {
        z += Math.exp(-Math.pow(sinA / 0.18, 2)) * 0.008;
      }

      if (r === rings) {
        necklinePoints.push(new THREE.Vector3(x, y, z));
      }

      positions[ptr * 3] = x;
      positions[ptr * 3 + 1] = y;
      positions[ptr * 3 + 2] = z;
      uvs[ptr * 2] = u;
      uvs[ptr * 2 + 1] = t;
      ptr++;
    }
  }

  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * (segs + 1) + s;
      const b = (r + 1) * (segs + 1) + s;
      const d = r * (segs + 1) + (s + 1);
      const e = (r + 1) * (segs + 1) + (s + 1);
      indices.push(a, d, e);
      indices.push(a, e, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return { geo, necklinePoints };
}

/**
 * Generates a natural seated kurti hip/lap drape that covers the pelvis and sweeps cleanly
 * over the front of the seated thighs without clipping downward through the chair cushion.
 */
function createSeatedKurtiSkirtGeometry(): THREE.BufferGeometry {
  const rings = 22;
  const segs = 48;
  const vertCount = (rings + 1) * (segs + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  let ptr = 0;
  for (let r = 0; r <= rings; r++) {
    const t = r / rings; // 0 = hem, 1 = waist
    const flare = Math.pow(1 - t, 0.92);

    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const angle = u * Math.PI * 2;
      const sinA = Math.sin(angle);
      const cosA = Math.cos(angle);

      const frontAmt = Math.max(0, cosA);
      const backAmt = Math.max(0, -cosA);

      // Seated lap projection: front hem sweeps outward (+Z) across the seated thighs
      const yBase = THREE.MathUtils.lerp(-0.085, 0.095, t);
      const frontLiftY = frontAmt * flare * 0.055;
      const backSitClampY = backAmt * flare * 0.032; // stops cleanly at chair cushion top!
      const y = yBase + frontLiftY + backSitClampY;

      const rx = THREE.MathUtils.lerp(0.122, 0.195, flare);
      const rz = THREE.MathUtils.lerp(0.088, 0.145, flare);
      const pleat = Math.sin(angle * 8) * 0.005 * flare;

      const x = (rx + pleat) * sinA;
      const z =
        (rz + pleat * 0.8) * cosA + frontAmt * flare * 0.165; // extends neatly onto lap!

      positions[ptr * 3] = x;
      positions[ptr * 3 + 1] = y;
      positions[ptr * 3 + 2] = z;
      uvs[ptr * 2] = u;
      uvs[ptr * 2 + 1] = t;
      ptr++;
    }
  }

  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * (segs + 1) + s;
      const b = (r + 1) * (segs + 1) + s;
      const d = r * (segs + 1) + (s + 1);
      const e = (r + 1) * (segs + 1) + (s + 1);
      indices.push(a, d, e);
      indices.push(a, e, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createCamberedRibbonGeometry(
  points: THREE.Vector3[],
  baseHalfWidth: number,
  tipHalfWidth: number,
  camber = 0.008,
  tubularSegments = 26,
  acrossSegments = 6
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const vertCount = (tubularSegments + 1) * (acrossSegments + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  const pt = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const side = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const radial = new THREE.Vector3();
  const upHint = new THREE.Vector3(0, 0, 1);

  let ptr = 0;
  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    curve.getPointAt(t, pt);
    curve.getTangentAt(t, tangent).normalize();

    radial.copy(pt).setY(0);
    if (radial.lengthSq() > 0.0001) {
      radial.normalize();
    } else {
      radial.set(0, 0, 1);
    }
    side.crossVectors(tangent, radial);
    if (side.lengthSq() < 0.02) {
      side.crossVectors(tangent, upHint);
    }
    side.normalize();
    normal.crossVectors(side, tangent).normalize();

    const widthScale = THREE.MathUtils.lerp(
      baseHalfWidth,
      tipHalfWidth,
      Math.pow(t, 0.85)
    );

    for (let j = 0; j <= acrossSegments; j++) {
      const s = j / acrossSegments;
      const k = (s - 0.5) * 2;
      const arch = (1 - k * k) * camber * (1 - t * 0.4);

      positions[ptr * 3] = pt.x + side.x * k * widthScale + normal.x * arch;
      positions[ptr * 3 + 1] = pt.y + side.y * k * widthScale + normal.y * arch;
      positions[ptr * 3 + 2] = pt.z + side.z * k * widthScale + normal.z * arch;
      uvs[ptr * 2] = s;
      uvs[ptr * 2 + 1] = 1 - t;
      ptr++;
    }
  }

  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < acrossSegments; j++) {
      const a = i * (acrossSegments + 1) + j;
      const b = (i + 1) * (acrossSegments + 1) + j;
      const d = i * (acrossSegments + 1) + (j + 1);
      const e = (i + 1) * (acrossSegments + 1) + (j + 1);
      indices.push(a, b, e);
      indices.push(a, e, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createConformalIrisGeometry(
  sphereRadius: number,
  irisRadius: number
): THREE.BufferGeometry {
  const maxTheta = Math.asin(Math.min(0.95, irisRadius / sphereRadius));
  const geo = new THREE.SphereGeometry(
    sphereRadius,
    32,
    14,
    0,
    Math.PI * 2,
    0,
    maxTheta
  );
  geo.rotateX(Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uv.setXY(i, 0.5 + x / (irisRadius * 2), 0.5 + y / (irisRadius * 2));
  }
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

export class HumanoidCharacter {
  public readonly root = new THREE.Group();

  private hipsPivot = new THREE.Group();
  private spinePivot = new THREE.Group();
  private chestPivot = new THREE.Group();
  private neckPivot = new THREE.Group();
  private headPivot = new THREE.Group();
  private jawPivot = new THREE.Group();

  private headMorphMesh!: THREE.Mesh;
  private leftEye!: EyeRig;
  private rightEye!: EyeRig;
  private tongueMesh!: THREE.Mesh;

  // Anatomical Right (-X, window side) & Left (+X, laptop desk side)
  private rightArm!: ArmRig;
  private leftArm!: ArmRig;
  private rightLeg!: LegRig;
  private leftLeg!: LegRig;

  private hairBackGroup = new THREE.Group();
  private hairLeftWaveGroup = new THREE.Group();
  private hairRightWaveGroup = new THREE.Group();
  private zariAccentMat!: THREE.MeshPhysicalMaterial;

  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];
  private textures: THREE.Texture[] = [];

  private blinkTimer = 2.0;
  private blinkProgress = -1;
  private doubleBlinkQueued = false;
  private currentSmile = 0.28;
  private currentBrowLift = 0.08;
  private currentBrowTilt = 0;
  private currentJaw = 0;
  private currentWide = 0;
  private currentRound = 0;
  private currentLipClose = 0.14;

  // Seat base world height aligned cleanly onto chair cushion top (y = 0.468)
  private readonly baseHipY = 0.506;
  private readonly baseHipZ = 0.015;

  constructor(anisotropy: number, highDetail = true) {
    this.buildCharacter(anisotropy, highDetail);
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.materials.push(mat);
    return mat;
  }

  private trackTex<T extends THREE.Texture>(tex: T): T {
    this.textures.push(tex);
    return tex;
  }

  private buildCharacter(anisotropy: number, highDetail: boolean): void {
    const faceSkinTex = this.trackTex(
      createFaceSkinTexture(anisotropy, highDetail ? 2048 : 1024)
    );
    const bodySkinTex = this.trackTex(createSkinTexture(anisotropy));
    const skinNormalTex = this.trackTex(createSkinNormalTexture(anisotropy));
    const faceRoughTex = this.trackTex(createFaceRoughnessTexture(anisotropy));
    const scleraTex = this.trackTex(createScleraTexture(anisotropy));
    const irisTex = this.trackTex(createIrisTexture(anisotropy));
    const hairTex = this.trackTex(createHairTexture(anisotropy));
    const hairAlphaTex = this.trackTex(createHairAlphaTexture());

    const creamZariTex = this.trackTex(createCreamZariSilkTexture(anisotropy, false));
    const dupattaZariTex = this.trackTex(createCreamZariSilkTexture(anisotropy, true));
    const zariBorderTex = this.trackTex(createCreamZariBorderTexture(anisotropy));

    const faceSkinMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        map: faceSkinTex,
        normalMap: skinNormalTex,
        normalScale: new THREE.Vector2(0.16, 0.16),
        roughnessMap: faceRoughTex,
        roughness: 1.0,
        metalness: 0.0,
        sheen: 0.46,
        sheenColor: new THREE.Color('#b84b34'),
        sheenRoughness: 0.68,
        clearcoat: 0.03,
        clearcoatRoughness: 0.58,
      })
    );

    const bodySkinMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        map: bodySkinTex,
        normalMap: skinNormalTex,
        normalScale: new THREE.Vector2(0.14, 0.14),
        roughness: 0.54,
        metalness: 0.0,
        sheen: 0.42,
        sheenColor: new THREE.Color('#b84b34'),
        sheenRoughness: 0.72,
      })
    );

    const innerMouthMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#2c0a12',
        roughness: 0.92,
      })
    );

    const teethMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#f2ece4',
        roughness: 0.25,
        clearcoat: 0.3,
        clearcoatRoughness: 0.24,
      })
    );

    const tongueMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#b44f5c',
        roughness: 0.66,
      })
    );

    const hairCapMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        map: hairTex,
        roughness: 0.36,
        metalness: 0.04,
        sheen: 0.56,
        sheenColor: new THREE.Color('#4a2e20'),
        sheenRoughness: 0.38,
        clearcoat: 0.14,
        clearcoatRoughness: 0.36,
      })
    );

    const hairRibbonMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        map: hairTex,
        alphaMap: hairAlphaTex,
        alphaTest: 0.14,
        side: THREE.DoubleSide,
        roughness: 0.34,
        metalness: 0.04,
        sheen: 0.6,
        sheenColor: new THREE.Color('#4e3222'),
        sheenRoughness: 0.34,
        clearcoat: 0.15,
        clearcoatRoughness: 0.34,
      })
    );

    const lashMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#090606',
        roughness: 0.35,
      })
    );

    const creamKurtiMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        map: creamZariTex,
        roughness: 0.54,
        metalness: 0.04,
        sheen: 0.44,
        sheenColor: new THREE.Color('#e6d2ae'),
        sheenRoughness: 0.56,
      })
    );

    const creamSkirtMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        map: creamZariTex,
        side: THREE.DoubleSide,
        roughness: 0.54,
        metalness: 0.04,
        sheen: 0.44,
        sheenColor: new THREE.Color('#e6d2ae'),
        sheenRoughness: 0.56,
      })
    );

    const creamDupattaMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        map: dupattaZariTex,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        roughness: 0.46,
        metalness: 0.06,
        sheen: 0.54,
        sheenColor: new THREE.Color('#ebd9b6'),
        sheenRoughness: 0.44,
      })
    );

    const creamTrouserMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        map: creamZariTex,
        roughness: 0.56,
        metalness: 0.04,
        sheen: 0.4,
        sheenColor: new THREE.Color('#e2cea8'),
        sheenRoughness: 0.58,
      })
    );

    const zariBorderMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        map: zariBorderTex,
        side: THREE.DoubleSide,
        roughness: 0.32,
        metalness: 0.46,
        sheen: 0.45,
        sheenColor: new THREE.Color('#fde68a'),
        clearcoat: 0.2,
      })
    );

    const goldMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#e5be67',
        roughness: 0.2,
        metalness: 0.88,
        clearcoat: 0.45,
      })
    );

    this.zariAccentMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#dfba68',
        emissive: '#785212',
        emissiveIntensity: 0.14,
        roughness: 0.28,
        metalness: 0.68,
        clearcoat: 0.3,
      })
    );

    const creamSandalMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#f5efe4',
        roughness: 0.38,
        metalness: 0.08,
        clearcoat: 0.25,
      })
    );

    const scleraMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        map: scleraTex,
        roughness: 0.12,
        clearcoat: 0.65,
        clearcoatRoughness: 0.08,
      })
    );

    const irisMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: irisTex,
        roughness: 0.16,
        metalness: 0.02,
      })
    );

    const corneaMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        roughness: 0.02,
        clearcoat: 1.0,
        clearcoatRoughness: 0.02,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      })
    );

    // Seated Hips Pivot aligned cleanly onto the ergonomic office chair cushion
    this.hipsPivot.position.set(0, this.baseHipY, this.baseHipZ);
    this.hipsPivot.rotation.y = 0.12;
    this.root.add(this.hipsPivot);

    // Contoured Female Pelvis in Cream-Gold Embroidered Salwar Trousers
    const pelvisPoints = [
      new THREE.Vector2(0.086, -0.05),
      new THREE.Vector2(0.128, -0.005),
      new THREE.Vector2(0.124, 0.045),
      new THREE.Vector2(0.102, 0.085),
    ];
    const pelvisMesh = new THREE.Mesh(
      this.trackGeo(new THREE.LatheGeometry(pelvisPoints, 32)),
      creamTrouserMat
    );
    pelvisMesh.scale.set(1.06, 1, 0.78);
    pelvisMesh.castShadow = true;
    pelvisMesh.receiveShadow = true;
    this.hipsPivot.add(pelvisMesh);

    // Seated Articulated Legs (Right = -X crossed over Left = +X, Cream Bow Sandals)
    this.rightLeg = this.buildSeatedLeg(
      -1,
      creamTrouserMat,
      zariBorderMat,
      creamSandalMat,
      goldMat,
      bodySkinMat
    );
    this.leftLeg = this.buildSeatedLeg(
      1,
      creamTrouserMat,
      zariBorderMat,
      creamSandalMat,
      goldMat,
      bodySkinMat
    );
    this.hipsPivot.add(this.rightLeg.hipPivot, this.leftLeg.hipPivot);

    // Spine & Chest Pivots
    this.spinePivot.position.set(0, 0.065, 0);
    this.hipsPivot.add(this.spinePivot);

    // Seated Kurti Skirt Drape sweeping forward onto lap without clipping through chair
    const seatedSkirtMesh = new THREE.Mesh(
      this.trackGeo(createSeatedKurtiSkirtGeometry()),
      creamSkirtMat
    );
    seatedSkirtMesh.castShadow = true;
    seatedSkirtMesh.receiveShadow = true;
    this.spinePivot.add(seatedSkirtMesh);

    this.chestPivot.position.set(0, 0.065, 0);
    this.spinePivot.add(this.chestPivot);

    // Sculpted Upper Chest, Trapezius Slope & Collarbone Skin (seamless into neck)
    const chestCollarPoints = [
      new THREE.Vector2(0.104, -0.06),
      new THREE.Vector2(0.092, -0.02),
      new THREE.Vector2(0.068, 0.025),
      new THREE.Vector2(0.048, 0.056),
    ];
    const upperChestSkin = new THREE.Mesh(
      this.trackGeo(new THREE.LatheGeometry(chestCollarPoints, 28)),
      bodySkinMat
    );
    upperChestSkin.scale.set(1.22, 1, 0.72);
    upperChestSkin.position.set(0, 0.33, 0.002);
    upperChestSkin.castShadow = true;
    upperChestSkin.receiveShadow = true;
    this.chestPivot.add(upperChestSkin);

    // Cream-Gold Embroidered Kurti Bodice
    const { geo: torsoGeo, necklinePoints } = createLoftedKurtiBodiceGeometry();
    this.trackGeo(torsoGeo);
    const torsoMesh = new THREE.Mesh(torsoGeo, creamKurtiMat);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    this.chestPivot.add(torsoMesh);

    // Antique-Gold Zari Embroidery Trim around Kurti Neckline
    if (necklinePoints.length >= 4) {
      const closedNeckPts = [...necklinePoints, necklinePoints[0].clone()];
      const neckTrimCurve = new THREE.CatmullRomCurve3(closedNeckPts, true);
      const neckTrim = new THREE.Mesh(
        this.trackGeo(new THREE.TubeGeometry(neckTrimCurve, 56, 0.0048, 8, true)),
        this.zariAccentMat
      );
      this.chestPivot.add(neckTrim);
    }

    // Center V-neck Zari Placket matching model_2_50610211.jpeg
    const placketCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.295, 0.074),
      new THREE.Vector3(0, 0.23, 0.112),
      new THREE.Vector3(0, 0.155, 0.098),
    ]);
    const centerPlacket = new THREE.Mesh(
      this.trackGeo(new THREE.TubeGeometry(placketCurve, 14, 0.0045, 8, false)),
      this.zariAccentMat
    );
    centerPlacket.scale.set(1.5, 1, 0.45);
    this.chestPivot.add(centerPlacket);

    // Sheer Cream-Gold Embroidered Dupatta Draped Over Right Shoulder (-X) Down to Rug
    this.buildSeatedDupattaDrape(creamDupattaMat, zariBorderMat);

    // Anatomical Right (-X) & Left (+X, Gold Wristwatch on Desk Side) Articulated Arms
    this.rightArm = this.buildArm(
      -1,
      creamKurtiMat,
      zariBorderMat,
      goldMat,
      bodySkinMat,
      false
    );
    this.leftArm = this.buildArm(
      1,
      creamKurtiMat,
      zariBorderMat,
      goldMat,
      bodySkinMat,
      true
    );
    this.chestPivot.add(this.rightArm.shoulderPivot, this.leftArm.shoulderPivot);

    // Anatomical Graceful Human Neck (tapered trapezius base into jawline)
    this.neckPivot.position.set(0, 0.37, -0.002);
    this.chestPivot.add(this.neckPivot);

    const neckPoints = [
      new THREE.Vector2(0.068, -0.026),
      new THREE.Vector2(0.052, 0.015),
      new THREE.Vector2(0.044, 0.058),
      new THREE.Vector2(0.045, 0.104),
    ];
    const neckMesh = new THREE.Mesh(
      this.trackGeo(new THREE.LatheGeometry(neckPoints, 26)),
      bodySkinMat
    );
    neckMesh.scale.set(0.98, 1, 0.96);
    neckMesh.castShadow = true;
    neckMesh.receiveShadow = true;
    this.neckPivot.add(neckMesh);

    this.headPivot.position.set(0, 0.092, 0.008);
    this.neckPivot.add(this.headPivot);

    this.buildHead(
      faceSkinMat,
      bodySkinMat,
      innerMouthMat,
      teethMat,
      tongueMat,
      hairCapMat,
      hairRibbonMat,
      lashMat,
      scleraMat,
      irisMat,
      corneaMat,
      goldMat
    );
  }

  private buildSeatedLeg(
    side: -1 | 1,
    trouserMat: THREE.Material,
    zariBorderMat: THREE.Material,
    sandalMat: THREE.Material,
    goldMat: THREE.Material,
    skinMat: THREE.Material
  ): LegRig {
    const hipPivot = new THREE.Group();
    if (side === -1) {
      // Crossed Right Thigh (-X) lifted gently over Left Thigh
      hipPivot.position.set(-0.076, 0.02, 0.03);
      hipPivot.rotation.set(-1.66, 0.28, -0.04);
    } else {
      // Supporting Left Thigh (+X) resting solidly on chair cushion
      hipPivot.position.set(0.078, -0.015, 0.02);
      hipPivot.rotation.set(-1.42, -0.1, 0.02);
    }

    const thighPoints = [
      new THREE.Vector2(0.046, -0.365),
      new THREE.Vector2(0.056, -0.22),
      new THREE.Vector2(0.065, -0.04),
      new THREE.Vector2(0.062, 0.0),
    ];
    const thighMesh = new THREE.Mesh(
      this.trackGeo(new THREE.LatheGeometry(thighPoints, 22)),
      trouserMat
    );
    thighMesh.scale.set(1.02, 1, 0.86);
    thighMesh.castShadow = true;
    thighMesh.receiveShadow = true;
    hipPivot.add(thighMesh);

    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -0.36, 0);
    kneePivot.rotation.x = side === -1 ? 1.38 : 1.37;
    hipPivot.add(kneePivot);

    const kneeJointCap = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.047, 16, 14)),
      trouserMat
    );
    kneeJointCap.scale.set(1.0, 0.9, 0.92);
    kneePivot.add(kneeJointCap);

    // Calf Trousers with Gold Embroidered Cuff above Exposed Ankle
    const calfPoints = [
      new THREE.Vector2(0.04, -0.305),
      new THREE.Vector2(0.043, -0.2),
      new THREE.Vector2(0.047, -0.08),
      new THREE.Vector2(0.045, 0.0),
    ];
    const calfMesh = new THREE.Mesh(
      this.trackGeo(new THREE.LatheGeometry(calfPoints, 22)),
      trouserMat
    );
    calfMesh.castShadow = true;
    calfMesh.receiveShadow = true;
    kneePivot.add(calfMesh);

    const trouserCuff = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.041, 0.042, 0.042, 20)),
      zariBorderMat
    );
    trouserCuff.position.y = -0.29;
    kneePivot.add(trouserCuff);

    const bareAnkle = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.025, 0.028, 0.068, 16)),
      skinMat
    );
    bareAnkle.position.y = -0.335;
    kneePivot.add(bareAnkle);

    const anklePivot = new THREE.Group();
    anklePivot.position.set(0, -0.365, 0);
    anklePivot.rotation.x = side === -1 ? 0.22 : 0.04;
    kneePivot.add(anklePivot);

    // Natural Bare Foot + Cream Satin Bow Sandal matching model_2_50610211.jpeg
    const footSkin = new THREE.Mesh(
      this.trackGeo(new THREE.CapsuleGeometry(0.026, 0.095, 8, 14)),
      skinMat
    );
    footSkin.rotation.x = Math.PI / 2;
    footSkin.scale.set(0.92, 1, 0.5);
    footSkin.position.set(0, -0.022, 0.048);
    footSkin.castShadow = true;
    anklePivot.add(footSkin);

    const shoeSole = new THREE.Mesh(
      this.trackGeo(new THREE.CapsuleGeometry(0.028, 0.104, 8, 14)),
      sandalMat
    );
    shoeSole.rotation.x = Math.PI / 2;
    shoeSole.scale.set(0.95, 1, 0.26);
    shoeSole.position.set(0, -0.036, 0.046);
    shoeSole.castShadow = true;
    anklePivot.add(shoeSole);

    // Cream Front Toe Strap + Cute Satin Bow Knot
    const toeStrap = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.028, 0.0055, 8, 18, Math.PI)),
      sandalMat
    );
    toeStrap.position.set(0, -0.022, 0.072);
    anklePivot.add(toeStrap);

    for (const bw of [-1, 1]) {
      const bowLoop = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.011, 10, 8)),
        sandalMat
      );
      bowLoop.scale.set(1.25, 0.55, 0.8);
      bowLoop.rotation.z = bw * 0.28;
      bowLoop.position.set(bw * 0.012, -0.002, 0.074);
      anklePivot.add(bowLoop);
    }
    const bowCenter = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.005, 8, 8)),
      goldMat
    );
    bowCenter.position.set(0, -0.001, 0.076);
    anklePivot.add(bowCenter);

    // Low Kitten Heel
    const heel = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.009, 0.007, 0.026, 10)),
      sandalMat
    );
    heel.position.set(0, -0.048, -0.015);
    anklePivot.add(heel);

    return { hipPivot, kneePivot, anklePivot };
  }

  private buildSeatedDupattaDrape(
    dupattaMat: THREE.Material,
    zariBorderMat: THREE.Material
  ): void {
    // Draped neatly over her anatomical RIGHT shoulder (-X, viewer's left), sweeping behind
    // chest down onto the shaggy rug beside chair base (matching model_2_50610211.jpeg)
    const frontDropPts = [
      new THREE.Vector3(-0.088, 0.366, -0.022),
      new THREE.Vector3(-0.095, 0.352, 0.056),
      new THREE.Vector3(-0.128, 0.215, 0.075),
      new THREE.Vector3(-0.195, 0.045, 0.035),
      new THREE.Vector3(-0.245, -0.15, -0.035),
      new THREE.Vector3(-0.295, -0.355, -0.065),
      new THREE.Vector3(-0.34, -0.52, -0.035),
    ];
    const frontPanel = new THREE.Mesh(
      this.trackGeo(
        createCamberedRibbonGeometry(frontDropPts, 0.056, 0.115, 0.014, 30, 8)
      ),
      dupattaMat
    );
    frontPanel.castShadow = true;
    this.chestPivot.add(frontPanel);

    // Embroidered gold edge trim along outer dupatta margin
    const edgePts = frontDropPts.map(
      (p) => new THREE.Vector3(p.x - 0.022, p.y, p.z + 0.008)
    );
    const edgeTrim = new THREE.Mesh(
      this.trackGeo(
        createCamberedRibbonGeometry(edgePts, 0.012, 0.02, 0.003, 28, 3)
      ),
      zariBorderMat
    );
    this.chestPivot.add(edgeTrim);

    // Soft rear back fold draping down behind right shoulder blade
    const backFoldPts = [
      new THREE.Vector3(-0.088, 0.366, -0.022),
      new THREE.Vector3(-0.115, 0.25, -0.09),
      new THREE.Vector3(-0.145, 0.09, -0.112),
      new THREE.Vector3(-0.18, -0.08, -0.105),
    ];
    const backPanel = new THREE.Mesh(
      this.trackGeo(
        createCamberedRibbonGeometry(backFoldPts, 0.058, 0.092, 0.012, 20, 6)
      ),
      dupattaMat
    );
    backPanel.castShadow = true;
    this.chestPivot.add(backPanel);
  }

  private buildArm(
    side: -1 | 1,
    sleeveMat: THREE.Material,
    zariCuffMat: THREE.Material,
    goldMat: THREE.Material,
    skinMat: THREE.Material,
    hasWatch: boolean
  ): ArmRig {
    const shoulderPivot = new THREE.Group();
    shoulderPivot.position.set(side * 0.148, 0.334, -0.004);

    const shoulderCap = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.039, 18, 16)),
      sleeveMat
    );
    shoulderCap.scale.set(0.95, 0.88, 0.9);
    shoulderCap.castShadow = true;
    shoulderPivot.add(shoulderCap);

    const upperPoints = [
      new THREE.Vector2(0.03, -0.244),
      new THREE.Vector2(0.034, -0.12),
      new THREE.Vector2(0.037, 0.0),
    ];
    const upperArm = new THREE.Mesh(
      this.trackGeo(new THREE.LatheGeometry(upperPoints, 18)),
      sleeveMat
    );
    upperArm.castShadow = true;
    shoulderPivot.add(upperArm);

    const elbowPivot = new THREE.Group();
    elbowPivot.position.set(0, -0.242, 0);
    shoulderPivot.add(elbowPivot);

    // Tailored Cream-Gold 3/4 Sleeve ending delicately on forearm with Zari cuff
    const forearmPoints = [
      new THREE.Vector2(0.024, -0.165),
      new THREE.Vector2(0.028, -0.08),
      new THREE.Vector2(0.03, 0.0),
    ];
    const forearm = new THREE.Mesh(
      this.trackGeo(new THREE.LatheGeometry(forearmPoints, 18)),
      sleeveMat
    );
    forearm.castShadow = true;
    elbowPivot.add(forearm);

    const sleeveZariCuff = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.025, 0.0255, 0.026, 20)),
      zariCuffMat
    );
    sleeveZariCuff.position.y = -0.155;
    elbowPivot.add(sleeveZariCuff);

    const wristSkin = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.019, 0.0225, 0.06, 16)),
      skinMat
    );
    wristSkin.scale.set(1.04, 1, 0.78);
    wristSkin.position.y = -0.194;
    elbowPivot.add(wristSkin);

    // Classic Slim Gold Wristwatch on Anatomical Left Wrist (+X, matching reference photo)
    if (hasWatch) {
      const watchStrap = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.021, 0.0028, 8, 22)),
        goldMat
      );
      watchStrap.rotation.x = Math.PI / 2;
      watchStrap.scale.set(1.06, 0.82, 1);
      watchStrap.position.y = -0.198;
      elbowPivot.add(watchStrap);

      const watchDial = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.0105, 0.0105, 0.004, 16)),
        goldMat
      );
      watchDial.position.set(0.018, -0.198, 0.005);
      watchDial.rotation.z = Math.PI / 2;
      elbowPivot.add(watchDial);
    }

    const wristPivot = new THREE.Group();
    wristPivot.position.set(0, -0.222, 0);
    elbowPivot.add(wristPivot);

    const palm = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.025, 18, 14)),
      skinMat
    );
    palm.scale.set(0.82, 1.15, 0.35);
    palm.position.y = -0.028;
    palm.castShadow = true;
    wristPivot.add(palm);

    const fingers: THREE.Group[] = [];
    const distalFingers: THREE.Group[] = [];
    const fingerSpecs = [
      { x: -0.0145, len: 0.036, r: 0.0043 },
      { x: -0.0048, len: 0.042, r: 0.0045 },
      { x: 0.005, len: 0.039, r: 0.0043 },
      { x: 0.0145, len: 0.03, r: 0.0039 },
    ];
    for (const spec of fingerSpecs) {
      const proximalLen = spec.len * 0.56;
      const distalLen = spec.len * 0.44;
      const fPivot = new THREE.Group();
      fPivot.position.set(side * spec.x, -0.054, 0);

      const proximalMesh = new THREE.Mesh(
        this.trackGeo(new THREE.CapsuleGeometry(spec.r, proximalLen, 6, 10)),
        skinMat
      );
      proximalMesh.position.y = -proximalLen * 0.5;
      proximalMesh.scale.set(0.94, 1, 0.86);
      proximalMesh.castShadow = true;
      fPivot.add(proximalMesh);

      const distalPivot = new THREE.Group();
      distalPivot.position.set(0, -proximalLen, 0);
      const distalMesh = new THREE.Mesh(
        this.trackGeo(new THREE.CapsuleGeometry(spec.r * 0.85, distalLen, 6, 10)),
        skinMat
      );
      distalMesh.position.y = -distalLen * 0.5;
      distalMesh.scale.set(0.9, 1, 0.84);
      distalPivot.add(distalMesh);
      fPivot.add(distalPivot);

      wristPivot.add(fPivot);
      fingers.push(fPivot);
      distalFingers.push(distalPivot);
    }

    const thumb = new THREE.Group();
    thumb.position.set(-side * 0.019, -0.026, 0.008);
    const thumbMesh = new THREE.Mesh(
      this.trackGeo(new THREE.CapsuleGeometry(0.0048, 0.025, 6, 12)),
      skinMat
    );
    thumbMesh.position.y = -0.013;
    thumb.add(thumbMesh);
    thumb.rotation.z = side * 0.48;
    wristPivot.add(thumb);

    return {
      shoulderPivot,
      elbowPivot,
      wristPivot,
      fingers,
      distalFingers,
      thumb,
    };
  }

  private buildHead(
    faceSkinMat: THREE.Material,
    bodySkinMat: THREE.Material,
    innerMouthMat: THREE.Material,
    teethMat: THREE.Material,
    tongueMat: THREE.Material,
    hairCapMat: THREE.Material,
    hairRibbonMat: THREE.Material,
    lashMat: THREE.Material,
    scleraMat: THREE.Material,
    irisMat: THREE.Material,
    corneaMat: THREE.Material,
    goldMat: THREE.Material
  ): void {
    const headGeo = this.trackGeo(createSculptedFemaleHeadGeometry());
    this.headMorphMesh = new THREE.Mesh(headGeo, faceSkinMat);
    this.headMorphMesh.position.set(0, 0.11, 0.002);
    this.headMorphMesh.castShadow = true;
    this.headMorphMesh.receiveShadow = true;
    this.headMorphMesh.morphTargetDictionary = {
      smile: 0,
      browSad: 1,
      browLift: 2,
      visemeAa: 3,
      visemeOh: 4,
      visemeEe: 5,
      lipClose: 6,
    };
    this.headMorphMesh.morphTargetInfluences = [0, 0, 0, 0, 0, 0, 0];
    this.headPivot.add(this.headMorphMesh);

    // Natural Sculpted Ears + Tiny Subtle Gold Studs (matching clean modern look of model_2)
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.0145, 14, 14)),
        bodySkinMat
      );
      ear.scale.set(0.35, 1.22, 0.66);
      ear.rotation.z = side * -0.1;
      ear.position.set(side * 0.081, 0.102, -0.006);
      this.headPivot.add(ear);

      const tinyStud = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.0022, 10, 10)),
        goldMat
      );
      tinyStud.position.set(side * 0.0835, 0.085, -0.002);
      this.headPivot.add(tinyStud);
    }

    // Photorealistic Multi-Layer Expressive Eyes
    this.leftEye = this.buildEye(
      -0.0294,
      0.1205,
      0.0725,
      scleraMat,
      irisMat,
      corneaMat,
      bodySkinMat,
      lashMat
    );
    this.rightEye = this.buildEye(
      0.0294,
      0.1205,
      0.0725,
      scleraMat,
      irisMat,
      corneaMat,
      bodySkinMat,
      lashMat
    );
    this.headPivot.add(this.leftEye.group, this.rightEye.group);

    // Recessed Oral Cavity + Natural Teeth
    const mouthCavity = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.02, 16, 12)),
      innerMouthMat
    );
    mouthCavity.scale.set(1.02, 0.56, 0.72);
    mouthCavity.position.set(0, 0.052, 0.068);
    this.headPivot.add(mouthCavity);

    const upperTeeth = new THREE.Mesh(
      this.trackGeo(
        new THREE.CylinderGeometry(
          0.0156,
          0.0156,
          0.0052,
          16,
          1,
          false,
          -Math.PI * 0.34,
          Math.PI * 0.68
        )
      ),
      teethMat
    );
    upperTeeth.position.set(0, 0.0558, 0.0695);
    this.headPivot.add(upperTeeth);

    this.jawPivot.position.set(0, 0.072, 0.014);
    this.headPivot.add(this.jawPivot);

    const lowerTeeth = new THREE.Mesh(
      this.trackGeo(
        new THREE.CylinderGeometry(
          0.0144,
          0.0144,
          0.0048,
          16,
          1,
          false,
          -Math.PI * 0.32,
          Math.PI * 0.64
        )
      ),
      teethMat
    );
    lowerTeeth.position.set(0, -0.0235, 0.0545);
    this.jawPivot.add(lowerTeeth);

    this.tongueMesh = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.012, 12, 10)),
      tongueMat
    );
    this.tongueMesh.scale.set(0.92, 0.34, 1.12);
    this.tongueMesh.position.set(0, -0.0245, 0.0525);
    this.jawPivot.add(this.tongueMesh);

    // Long, Voluminous, Wavy Dark Espresso-Brown Layered Hairstyle matching model_2
    this.buildHair(hairCapMat, hairRibbonMat);
  }

  private buildHair(
    hairCapMat: THREE.Material,
    hairRibbonMat: THREE.Material
  ): void {
    const scalpPoints = [
      new THREE.Vector2(0.001, 0.122),
      new THREE.Vector2(0.066, 0.116),
      new THREE.Vector2(0.094, 0.086),
      new THREE.Vector2(0.096, 0.04),
      new THREE.Vector2(0.088, -0.016),
    ];
    const hairCrown = new THREE.Mesh(
      this.trackGeo(new THREE.LatheGeometry(scalpPoints, 32)),
      hairCapMat
    );
    hairCrown.position.set(0, 0.125, -0.013);
    hairCrown.scale.set(1.02, 1.0, 1.08);
    hairCrown.rotation.x = -0.17;
    hairCrown.castShadow = true;
    this.headPivot.add(hairCrown);

    this.headPivot.add(this.hairBackGroup);
    this.headPivot.add(this.hairLeftWaveGroup, this.hairRightWaveGroup);

    // Lush 360-degree cascading wavy dark Indian back hair strands
    for (let i = -7; i <= 7; i++) {
      const frac = i / 7;
      const spreadX = frac * 0.104;
      const backZ = -0.086 + Math.abs(frac) * 0.028;
      const wave = Math.sin(i * 1.35) * 0.014;
      const lenDrop = -0.345 + Math.abs(frac) * 0.055;

      const geo = this.trackGeo(
        createCamberedRibbonGeometry(
          [
            new THREE.Vector3(spreadX * 0.44, 0.218, -0.03),
            new THREE.Vector3(spreadX * 0.88, 0.122, backZ),
            new THREE.Vector3(spreadX * 1.1 + wave, 0.0, backZ - 0.02),
            new THREE.Vector3(spreadX * 1.16 - wave, -0.15, backZ - 0.026),
            new THREE.Vector3(spreadX * 1.06 + wave * 0.6, lenDrop, backZ - 0.014),
          ],
          0.036,
          0.02,
          0.009
        )
      );
      const ribbon = new THREE.Mesh(geo, hairRibbonMat);
      ribbon.castShadow = true;
      this.hairBackGroup.add(ribbon);
    }

    // Voluminous temple-and-cheek framing waves cascading over shoulders matching reference
    for (const side of [-1, 1]) {
      const targetGroup =
        side === -1 ? this.hairRightWaveGroup : this.hairLeftWaveGroup;
      const waveVolumeBoost = side === 1 ? 1.1 : 0.96;

      const curtainGeo = this.trackGeo(
        createCamberedRibbonGeometry(
          [
            new THREE.Vector3(side * 0.008, 0.228, 0.044),
            new THREE.Vector3(side * 0.058 * waveVolumeBoost, 0.184, 0.056),
            new THREE.Vector3(side * 0.08 * waveVolumeBoost, 0.112, 0.034),
            new THREE.Vector3(side * 0.084 * waveVolumeBoost, 0.02, 0.024),
            new THREE.Vector3(side * 0.098 * waveVolumeBoost, -0.11, 0.036),
            new THREE.Vector3(side * 0.09 * waveVolumeBoost, -0.265, 0.05),
          ],
          0.04,
          0.019,
          0.01
        )
      );
      const curtain = new THREE.Mesh(curtainGeo, hairRibbonMat);
      curtain.castShadow = true;
      targetGroup.add(curtain);

      const outerWaveGeo = this.trackGeo(
        createCamberedRibbonGeometry(
          [
            new THREE.Vector3(side * 0.026, 0.22, 0.014),
            new THREE.Vector3(side * 0.084 * waveVolumeBoost, 0.156, 0.012),
            new THREE.Vector3(side * 0.098 * waveVolumeBoost, 0.052, -0.008),
            new THREE.Vector3(side * 0.112 * waveVolumeBoost, -0.08, 0.002),
            new THREE.Vector3(side * 0.104 * waveVolumeBoost, -0.255, 0.024),
          ],
          0.042,
          0.022,
          0.01
        )
      );
      const outerWave = new THREE.Mesh(outerWaveGeo, hairRibbonMat);
      outerWave.castShadow = true;
      targetGroup.add(outerWave);

      const cheekWaveGeo = this.trackGeo(
        createCamberedRibbonGeometry(
          [
            new THREE.Vector3(side * 0.014, 0.218, 0.058),
            new THREE.Vector3(side * 0.064, 0.165, 0.064),
            new THREE.Vector3(side * 0.078, 0.098, 0.048),
            new THREE.Vector3(side * 0.072, 0.015, 0.042),
            new THREE.Vector3(side * 0.084, -0.095, 0.052),
          ],
          0.022,
          0.009,
          0.005,
          20,
          5
        )
      );
      const cheekWave = new THREE.Mesh(cheekWaveGeo, hairRibbonMat);
      targetGroup.add(cheekWave);
    }
  }

  private buildEye(
    x: number,
    y: number,
    z: number,
    scleraMat: THREE.Material,
    irisMat: THREE.Material,
    corneaMat: THREE.Material,
    skinMat: THREE.Material,
    lashMat: THREE.Material
  ): EyeRig {
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const eyeball = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.0156, 24, 20)),
      scleraMat
    );
    group.add(eyeball);

    const iris = new THREE.Mesh(
      this.trackGeo(createConformalIrisGeometry(0.0157, 0.0084)),
      irisMat
    );
    eyeball.add(iris);

    const cornea = new THREE.Mesh(
      this.trackGeo(
        new THREE.SphereGeometry(
          0.0161,
          20,
          14,
          0,
          Math.PI * 2,
          0,
          Math.PI * 0.35
        )
      ),
      corneaMat
    );
    cornea.rotation.x = Math.PI / 2;
    eyeball.add(cornea);

    // Subtle natural pink inner tear caruncle
    const innerSign = x < 0 ? 1 : -1;
    const caruncle = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.0022, 8, 8)),
      this.trackMat(
        new THREE.MeshStandardMaterial({ color: '#c46a6c', roughness: 0.42 })
      )
    );
    caruncle.position.set(innerSign * 0.013, -0.0024, 0.0076);
    group.add(caruncle);

    const upperLid = new THREE.Mesh(
      this.trackGeo(
        new THREE.SphereGeometry(
          0.0168,
          22,
          14,
          0,
          Math.PI * 2,
          0,
          Math.PI * 0.52
        )
      ),
      skinMat
    );
    upperLid.rotation.x = -0.9;
    group.add(upperLid);

    const outerSign = Math.sign(x) || 1;
    const lashCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.014, -0.0022, 0.0064),
      new THREE.Vector3(-0.0072, 0.0014, 0.0152),
      new THREE.Vector3(0, 0.0022, 0.0176),
      new THREE.Vector3(0.0072, 0.0014, 0.0152),
      new THREE.Vector3(
        outerSign > 0 ? 0.0156 : 0.0142,
        outerSign > 0 ? -0.0004 : -0.0022,
        0.0062
      ),
    ]);
    const lashRim = new THREE.Mesh(
      this.trackGeo(new THREE.TubeGeometry(lashCurve, 16, 0.0014, 6, false)),
      lashMat
    );
    lashRim.rotation.x = 0.8;
    upperLid.add(lashRim);

    const lowerLid = new THREE.Mesh(
      this.trackGeo(
        new THREE.SphereGeometry(
          0.0166,
          20,
          10,
          0,
          Math.PI * 2,
          Math.PI * 0.6,
          Math.PI * 0.4
        )
      ),
      skinMat
    );
    lowerLid.rotation.x = 0.34;
    group.add(lowerLid);

    const kajalCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.0122, -0.0046, 0.0094),
      new THREE.Vector3(0, -0.0058, 0.0158),
      new THREE.Vector3(0.0122, -0.0046, 0.0094),
    ]);
    const kajalRim = new THREE.Mesh(
      this.trackGeo(new THREE.TubeGeometry(kajalCurve, 12, 0.00072, 6, false)),
      lashMat
    );
    kajalRim.rotation.x = -0.26;
    lowerLid.add(kajalRim);

    return { group, eyeball, iris, upperLid, lowerLid };
  }

  public update(
    dt: number,
    elapsed: number,
    lipSync: LipSyncFrame,
    cameraWorldPos: THREE.Vector3,
    laptopWorldPos: THREE.Vector3
  ): void {
    const clampedDt = Math.min(dt, 0.05);
    const isWorking = Boolean(lipSync.isWorking && !lipSync.isSpeaking);
    const isThinking = Boolean(
      lipSync.isThinking && !lipSync.isSpeaking && !isWorking
    );

    // 1. Natural Single & Double Eye Blinking
    this.blinkTimer -= clampedDt;
    if (this.blinkTimer <= 0 && this.blinkProgress < 0) {
      this.blinkProgress = 0;
      this.doubleBlinkQueued = Math.random() < 0.24;
      this.blinkTimer = 2.4 + Math.random() * 3.0;
    }

    let blinkAmount = 0;
    if (this.blinkProgress >= 0) {
      this.blinkProgress += clampedDt * 7.8;
      if (this.blinkProgress >= 1) {
        if (this.doubleBlinkQueued) {
          this.doubleBlinkQueued = false;
          this.blinkProgress = 0.05;
        } else {
          this.blinkProgress = -1;
        }
      } else {
        blinkAmount = Math.sin(this.blinkProgress * Math.PI);
      }
    }

    // 2. Emotional Facial Expressions & Blendshapes
    const emoTargets = this.getEmotionExpression(
      lipSync.emotion,
      lipSync.emotionIntensity,
      lipSync.isSpeaking
    );
    const smileBoost = isWorking ? 0.14 : isThinking ? 0.18 : emoTargets.smile;
    this.currentSmile = THREE.MathUtils.damp(
      this.currentSmile,
      smileBoost,
      7,
      clampedDt
    );
    this.currentBrowLift = THREE.MathUtils.damp(
      this.currentBrowLift,
      emoTargets.browLift +
        (lipSync.isSpeaking ? lipSync.jawOpen * 0.32 : 0) +
        (lipSync.isUserSpeaking ? 0.14 : 0),
      7,
      clampedDt
    );
    this.currentBrowTilt = THREE.MathUtils.damp(
      this.currentBrowTilt,
      isThinking ? 0.26 : emoTargets.browTilt,
      7,
      clampedDt
    );

    const upperLidOpen = -0.9 + blinkAmount * 1.02 - this.currentBrowLift * 0.24;
    const lowerLidClose = 0.34 - blinkAmount * 0.22 + this.currentSmile * 0.16;

    // 3. Natural Gaze Target (Laptop when WORKING, Off-center upward when THINKING, User camera otherwise)
    if (isWorking) {
      _targetWorld.copy(laptopWorldPos).add(new THREE.Vector3(0, 0.1, 0));
    } else if (isThinking) {
      _targetWorld.set(
        cameraWorldPos.x * 0.25 - 0.55,
        1.48,
        Math.max(1.2, cameraWorldPos.z)
      );
    } else {
      // Micro eye saccade for lifelike human focus
      const glanceX =
        !lipSync.isSpeaking && Math.sin(elapsed * 0.55) > 0.85
          ? Math.sin(elapsed * 1.1) * 0.16
          : 0;
      _targetWorld.set(
        cameraWorldPos.x + glanceX,
        cameraWorldPos.y,
        cameraWorldPos.z
      );
    }

    this.headPivot.updateWorldMatrix(true, false);
    _localTarget.copy(_targetWorld);
    this.headPivot.worldToLocal(_localTarget);

    const eyeYaw = THREE.MathUtils.clamp(
      Math.atan2(_localTarget.x, Math.max(0.35, _localTarget.z)),
      -0.26,
      0.26
    );
    const eyePitch = THREE.MathUtils.clamp(
      -Math.atan2(_localTarget.y - 0.12, Math.max(0.35, _localTarget.z)),
      -0.18,
      0.18
    );

    for (const eye of [this.leftEye, this.rightEye]) {
      eye.upperLid.rotation.x = THREE.MathUtils.damp(
        eye.upperLid.rotation.x,
        upperLidOpen,
        18,
        clampedDt
      );
      eye.lowerLid.rotation.x = THREE.MathUtils.damp(
        eye.lowerLid.rotation.x,
        lowerLidClose,
        14,
        clampedDt
      );
      eye.eyeball.rotation.y = THREE.MathUtils.damp(
        eye.eyeball.rotation.y,
        eyeYaw,
        15,
        clampedDt
      );
      eye.eyeball.rotation.x = THREE.MathUtils.damp(
        eye.eyeball.rotation.x,
        eyePitch,
        15,
        clampedDt
      );
    }

    // 4. Advanced Phoneme/Viseme Lip-Sync (clean pauses & bilabial M/B/P closure)
    const rawClose = lipSync.lipClose ?? 0;
    const targetJaw = lipSync.isSpeaking ? lipSync.jawOpen : 0;
    const targetWide = lipSync.isSpeaking ? lipSync.mouthWide : 0;
    const targetRound = lipSync.isSpeaking ? lipSync.mouthRound : 0;
    const targetClose = lipSync.isSpeaking ? rawClose : 0.16;

    this.currentJaw = THREE.MathUtils.damp(this.currentJaw, targetJaw, 25, clampedDt);
    this.currentWide = THREE.MathUtils.damp(this.currentWide, targetWide, 21, clampedDt);
    this.currentRound = THREE.MathUtils.damp(
      this.currentRound,
      targetRound,
      21,
      clampedDt
    );
    this.currentLipClose = THREE.MathUtils.damp(
      this.currentLipClose,
      targetClose,
      24,
      clampedDt
    );

    const influences = this.headMorphMesh.morphTargetInfluences;
    if (influences) {
      influences[0] = Math.max(0, Math.min(1, this.currentSmile));
      influences[1] = Math.max(0, Math.min(1, -this.currentBrowTilt));
      influences[2] = Math.max(0, Math.min(1, this.currentBrowLift));
      influences[3] = Math.max(0, Math.min(1, this.currentJaw));
      influences[4] = Math.max(0, Math.min(1, this.currentRound));
      influences[5] = Math.max(0, Math.min(1, this.currentWide));
      influences[6] = Math.max(0, Math.min(1, this.currentLipClose));
    }

    const effectiveJawRot = Math.max(
      0,
      this.currentJaw * 0.25 - this.currentLipClose * 0.08
    );
    this.jawPivot.rotation.x = effectiveJawRot;
    this.tongueMesh.position.y = -0.0245 + this.currentJaw * 0.0036;

    // 5. Seated Spine, Chest & Head Language across all 6 Interaction States
    this.root.updateWorldMatrix(true, false);
    _vec3A.copy(_targetWorld);
    this.root.worldToLocal(_vec3A);

    const rawYawToTarget = Math.atan2(_vec3A.x, Math.max(0.35, _vec3A.z));
    const headLookYaw = isWorking
      ? THREE.MathUtils.clamp(rawYawToTarget * 0.48, -0.52, 0.52)
      : isThinking
        ? -0.2
        : THREE.MathUtils.clamp(rawYawToTarget * 0.36, -0.32, 0.32);

    const headLookPitch = isWorking
      ? 0.24
      : isThinking
        ? -0.08
        : THREE.MathUtils.clamp(
            -Math.atan2(_vec3A.y - 1.08, Math.max(0.45, _vec3A.z)) * 0.26,
            -0.16,
            0.16
          );

    let extraHeadPitch = 0;
    let extraHeadRoll = 0;
    let extraHeadYaw = 0;

    if (lipSync.isUserSpeaking) {
      extraHeadPitch =
        Math.sin(elapsed * 4.1) *
        0.054 *
        Math.min(1, 0.35 + lipSync.inputEnergy * 1.4);
      extraHeadRoll = 0.045 + Math.sin(elapsed * 1.5) * 0.018;
    } else if (lipSync.isSpeaking) {
      extraHeadPitch =
        Math.sin(elapsed * 3.6) * 0.034 * (0.3 + lipSync.outputEnergy);
      extraHeadYaw = Math.sin(elapsed * 2.0) * 0.042;
      extraHeadRoll = Math.sin(elapsed * 1.4) * 0.028;
    } else if (isWorking) {
      extraHeadYaw = Math.sin(elapsed * 1.4) * 0.025;
      extraHeadPitch = Math.sin(elapsed * 1.9) * 0.015;
    } else if (isThinking) {
      extraHeadRoll = 0.085 + Math.sin(elapsed * 0.8) * 0.014;
      extraHeadYaw = -0.08 + Math.sin(elapsed * 0.5) * 0.02;
    } else {
      extraHeadYaw = Math.sin(elapsed * 0.58) * 0.036;
      extraHeadPitch = Math.sin(elapsed * 0.82) * 0.016;
      extraHeadRoll = Math.cos(elapsed * 0.48) * 0.02;
    }

    this.headPivot.rotation.y = THREE.MathUtils.damp(
      this.headPivot.rotation.y,
      headLookYaw + extraHeadYaw,
      5.2,
      clampedDt
    );
    this.headPivot.rotation.x = THREE.MathUtils.damp(
      this.headPivot.rotation.x,
      headLookPitch + extraHeadPitch + emoTargets.headPitch,
      5.2,
      clampedDt
    );
    this.headPivot.rotation.z = THREE.MathUtils.damp(
      this.headPivot.rotation.z,
      extraHeadRoll + emoTargets.headRoll,
      4.8,
      clampedDt
    );

    // Secondary Wavy Hair Physics Inertia
    this.hairBackGroup.rotation.z = THREE.MathUtils.damp(
      this.hairBackGroup.rotation.z,
      -this.headPivot.rotation.z * 0.4,
      4.5,
      clampedDt
    );
    this.hairBackGroup.rotation.x = THREE.MathUtils.damp(
      this.hairBackGroup.rotation.x,
      Math.max(-0.08, -this.headPivot.rotation.x * 0.32),
      4.5,
      clampedDt
    );
    this.hairLeftWaveGroup.rotation.z = THREE.MathUtils.damp(
      this.hairLeftWaveGroup.rotation.z,
      -this.headPivot.rotation.z * 0.28 + Math.sin(elapsed * 1.25) * 0.01,
      5,
      clampedDt
    );
    this.hairRightWaveGroup.rotation.z = THREE.MathUtils.damp(
      this.hairRightWaveGroup.rotation.z,
      -this.headPivot.rotation.z * 0.28 - Math.sin(elapsed * 1.25) * 0.01,
      5,
      clampedDt
    );

    // Natural Seated Breathing & Torso Angle
    const breath = Math.sin(elapsed * 1.72);
    const sway = Math.sin(elapsed * 0.62);
    this.hipsPivot.position.y = this.baseHipY + breath * 0.0018;
    this.spinePivot.rotation.x = THREE.MathUtils.damp(
      this.spinePivot.rotation.x,
      breath * 0.013 +
        (isWorking ? 0.095 : lipSync.isUserSpeaking ? 0.042 : 0.01),
      4.5,
      clampedDt
    );
    this.chestPivot.rotation.y = THREE.MathUtils.damp(
      this.chestPivot.rotation.y,
      isWorking
        ? 0.46
        : headLookYaw * 0.24 + sway * 0.022,
      4.5,
      clampedDt
    );

    // Subtle idle ankle/toe micro-life on crossed top foot
    this.rightLeg.anklePivot.rotation.x =
      0.22 + Math.sin(elapsed * 1.15) * 0.025;

    // 6. Natural Seated Arms, Chin-Poise, Conversational Gestures & Laptop Typing
    this.updateSeatedArms(clampedDt, elapsed, lipSync, isWorking, isThinking);

    this.zariAccentMat.emissiveIntensity = THREE.MathUtils.damp(
      this.zariAccentMat.emissiveIntensity,
      0.14 + (lipSync.isSpeaking ? lipSync.outputEnergy * 0.12 : 0),
      6,
      clampedDt
    );
  }

  private updateSeatedArms(
    dt: number,
    elapsed: number,
    lipSync: LipSyncFrame,
    isWorking: boolean,
    isThinking: boolean
  ): void {
    const speakAmp = lipSync.isSpeaking ? 0.58 + lipSync.outputEnergy * 0.65 : 0;

    // Default relaxed seated pose: forearms comfortably angled above lap/armrests
    let lShoulderX = -0.34 + Math.sin(elapsed * 1.2) * 0.016;
    let lShoulderZ = 0.14;
    let lShoulderY = -0.1;
    let lElbowX = -1.04;
    let lWristX = 0.06;
    let lWristZ = -0.14;

    let rShoulderX = -0.3 + Math.cos(elapsed * 1.15) * 0.016;
    let rShoulderZ = -0.14;
    let rShoulderY = 0.12;
    let rElbowX = -0.96;
    let rWristX = 0.08;
    let rWristZ = 0.14;

    let fingerCurl = 0.26;
    let typingAnim = false;

    if (isWorking) {
      // Both hands placed over laptop keyboard on desk (+X) with realistic typing articulation
      typingAnim = true;
      lShoulderX = -0.78;
      lShoulderZ = 0.04;
      lShoulderY = -0.12;
      lElbowX = -0.94 + Math.sin(elapsed * 9.5) * 0.025;
      lWristX = -0.18;
      lWristZ = 0.04;

      rShoulderX = -0.86;
      rShoulderZ = 0.18;
      rShoulderY = 0.22;
      rElbowX = -0.84 + Math.cos(elapsed * 10.2) * 0.025;
      rWristX = -0.16;
      rWristZ = -0.05;
      fingerCurl = 0.34;
    } else if (isThinking) {
      // Graceful thoughtful poise with left hand raised gently near left cheek/chin
      lShoulderX = -0.78;
      lShoulderZ = 0.12;
      lShoulderY = 0.14;
      lElbowX = -1.48;
      lWristX = -0.12;
      lWristZ = 0.1;

      rShoulderX = -0.32;
      rShoulderZ = -0.12;
      rShoulderY = 0.18;
      rElbowX = -1.08;
      fingerCurl = 0.24;
    } else if (lipSync.isSpeaking) {
      // Expressive seated conversational hand gestures staying clear of the desk (+X)
      const g1 = Math.sin(elapsed * 2.9);
      const g2 = Math.cos(elapsed * 2.1);

      rShoulderX = -0.52 - speakAmp * 0.22 + g1 * 0.14 * speakAmp;
      rShoulderZ = -0.16 - Math.abs(g2) * 0.08 * speakAmp;
      rShoulderY = 0.14;
      rElbowX = -1.06 - g2 * 0.22 * speakAmp;
      rWristZ = 0.16 + g1 * 0.18 * speakAmp;

      lShoulderX = -0.44 - speakAmp * 0.18 - g2 * 0.1 * speakAmp;
      lShoulderZ = 0.14 + Math.abs(g1) * 0.06 * speakAmp;
      lShoulderY = -0.12;
      lElbowX = -1.02 + g1 * 0.16 * speakAmp;
      lWristZ = -0.14 - g2 * 0.14 * speakAmp;

      fingerCurl = 0.12 + (1 - Math.abs(g1)) * 0.18;
    } else if (lipSync.isUserSpeaking) {
      // Attentive relaxed listening posture with clasped lap/desk-clear hands
      lShoulderX = -0.38;
      lShoulderZ = 0.12;
      lShoulderY = -0.16;
      lElbowX = -1.12;

      rShoulderX = -0.38;
      rShoulderZ = -0.12;
      rShoulderY = 0.18;
      rElbowX = -1.1;
      fingerCurl = 0.2;
    }

    const applyArm = (
      arm: ArmRig,
      sx: number,
      sy: number,
      sz: number,
      ex: number,
      wx: number,
      wz: number,
      handOffset: number
    ) => {
      arm.shoulderPivot.rotation.x = THREE.MathUtils.damp(
        arm.shoulderPivot.rotation.x,
        sx,
        5.5,
        dt
      );
      arm.shoulderPivot.rotation.y = THREE.MathUtils.damp(
        arm.shoulderPivot.rotation.y,
        sy,
        5.5,
        dt
      );
      arm.shoulderPivot.rotation.z = THREE.MathUtils.damp(
        arm.shoulderPivot.rotation.z,
        sz,
        5.5,
        dt
      );
      arm.elbowPivot.rotation.x = THREE.MathUtils.damp(
        arm.elbowPivot.rotation.x,
        ex,
        6.0,
        dt
      );
      arm.wristPivot.rotation.x = THREE.MathUtils.damp(
        arm.wristPivot.rotation.x,
        wx,
        6.5,
        dt
      );
      arm.wristPivot.rotation.z = THREE.MathUtils.damp(
        arm.wristPivot.rotation.z,
        wz,
        6.5,
        dt
      );

      for (let i = 0; i < arm.fingers.length; i++) {
        const tap = typingAnim
          ? Math.max(0, Math.sin(elapsed * 14.0 + i * 1.45 + handOffset)) * 0.34
          : 0;
        const proxCurl = -(fingerCurl + i * 0.04 + tap);
        arm.fingers[i].rotation.x = THREE.MathUtils.damp(
          arm.fingers[i].rotation.x,
          proxCurl,
          11,
          dt
        );
        if (arm.distalFingers[i]) {
          arm.distalFingers[i].rotation.x = THREE.MathUtils.damp(
            arm.distalFingers[i].rotation.x,
            proxCurl * 0.72,
            11,
            dt
          );
        }
      }
    };

    applyArm(
      this.leftArm,
      lShoulderX,
      lShoulderY,
      lShoulderZ,
      lElbowX,
      lWristX,
      lWristZ,
      0
    );
    applyArm(
      this.rightArm,
      rShoulderX,
      rShoulderY,
      rShoulderZ,
      rElbowX,
      rWristX,
      rWristZ,
      2.1
    );
  }

  private getEmotionExpression(
    emotion: EmotionState,
    intensity: number,
    isSpeaking: boolean
  ): {
    smile: number;
    browLift: number;
    browTilt: number;
    headPitch: number;
    headRoll: number;
  } {
    const k = Math.max(0.35, Math.min(1, intensity));
    switch (emotion) {
      case 'happy':
      case 'excited':
      case 'amused':
      case 'playful':
      case 'affectionate':
        return {
          smile: (isSpeaking ? 0.56 : 0.74) * k,
          browLift: 0.38 * k,
          browTilt: -0.14 * k,
          headPitch: -0.026 * k,
          headRoll: 0.038 * k,
        };
      case 'surprised':
        return {
          smile: 0.16 * k,
          browLift: 0.82 * k,
          browTilt: 0,
          headPitch: -0.042 * k,
          headRoll: 0,
        };
      case 'curious':
      case 'thoughtful':
        return {
          smile: 0.24 * k,
          browLift: 0.32 * k,
          browTilt: 0.28 * k,
          headPitch: 0.025 * k,
          headRoll: 0.07 * k,
        };
      case 'sad':
      case 'concerned':
      case 'disappointed':
      case 'empathetic':
        return {
          smile: -0.14 * k,
          browLift: 0.18 * k,
          browTilt: -0.48 * k,
          headPitch: 0.065 * k,
          headRoll: -0.036 * k,
        };
      case 'frustrated':
      case 'sarcastic':
        return {
          smile: emotion === 'sarcastic' ? 0.3 * k : -0.08 * k,
          browLift: -0.2 * k,
          browTilt: 0.42 * k,
          headPitch: 0.02 * k,
          headRoll: -0.042 * k,
        };
      case 'sleepy':
        return {
          smile: 0.12,
          browLift: -0.28 * k,
          browTilt: 0,
          headPitch: 0.07 * k,
          headRoll: 0.025 * k,
        };
      default:
        return {
          smile: 0.28,
          browLift: 0.08,
          browTilt: 0,
          headPitch: 0,
          headRoll: 0,
        };
    }
  }

  public dispose(): void {
    for (const geo of this.geometries) geo.dispose();
    for (const mat of this.materials) mat.dispose();
    for (const tex of this.textures) tex.dispose();
    this.geometries = [];
    this.materials = [];
    this.textures = [];
  }
}
