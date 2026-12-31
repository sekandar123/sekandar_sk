import * as THREE from 'three';

function finalizeTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  srgb = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an anatomical 2048x2048 UV-aligned young Indian female face skin texture.
 * Coordinate convention matches createSculptedFemaleHeadGeometry():
 * - u = 0.5 is dead-center front (+Z), azimuth = (u - 0.5) * 2 * PI
 * - canvasY / size = polar / PI (0 = top of crown, 1 = under-chin)
 */
export function createFaceSkinTexture(
  anisotropy: number,
  size = 2048
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Rich luminous Indian warm golden-caramel / olive complexion calibrated to avoid highlight clipping
    const base = ctx.createLinearGradient(0, 0, 0, size);
    base.addColorStop(0, '#b57b56');
    base.addColorStop(0.28, '#cb9069');
    base.addColorStop(0.55, '#c4865e');
    base.addColorStop(0.8, '#b2744d');
    base.addColorStop(1, '#9a5d39');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, size, size);

    const drawRadial = (
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      innerColor: string,
      outerColor: string
    ) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / rx);
      const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, rx);
      grad.addColorStop(0, innerColor);
      grad.addColorStop(1, outerColor);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    // Forehead & T-zone warm golden radiance
    drawRadial(
      size * 0.5,
      size * 0.345,
      size * 0.084,
      size * 0.055,
      'rgba(244, 202, 170, 0.28)',
      'rgba(244, 202, 170, 0)'
    );

    for (const side of [-1, 1]) {
      // Natural warm coral-terracotta cheek blush
      drawRadial(
        size * (0.5 + side * 0.081),
        size * 0.568,
        size * 0.048,
        size * 0.04,
        'rgba(196, 86, 74, 0.3)',
        'rgba(196, 86, 74, 0)'
      );
      // Soft golden-honey cheekbone highlight
      drawRadial(
        size * (0.5 + side * 0.084),
        size * 0.538,
        size * 0.035,
        size * 0.022,
        'rgba(246, 204, 172, 0.26)',
        'rgba(246, 204, 172, 0)'
      );
      // Warm bronze temple & cheek hollow sculpting
      drawRadial(
        size * (0.5 + side * 0.132),
        size * 0.465,
        size * 0.048,
        size * 0.082,
        'rgba(104, 56, 34, 0.28)',
        'rgba(104, 56, 34, 0)'
      );
      // Youthful smile-line & dimple warmth
      drawRadial(
        size * (0.5 + side * 0.056),
        size * 0.648,
        size * 0.017,
        size * 0.015,
        'rgba(132, 72, 48, 0.18)',
        'rgba(132, 72, 48, 0)'
      );
    }

    // Refined nasal bridge glow + nose tip warmth + nostril shadows
    drawRadial(
      size * 0.5,
      size * 0.534,
      size * 0.009,
      size * 0.045,
      'rgba(246, 208, 176, 0.3)',
      'rgba(246, 208, 176, 0)'
    );
    drawRadial(
      size * 0.5,
      size * 0.573,
      size * 0.014,
      size * 0.011,
      'rgba(194, 96, 82, 0.2)',
      'rgba(194, 96, 82, 0)'
    );
    for (const side of [-1, 1]) {
      drawRadial(
        size * (0.5 + side * 0.0175),
        size * 0.588,
        size * 0.009,
        size * 0.0055,
        'rgba(78, 36, 24, 0.44)',
        'rgba(78, 36, 24, 0)'
      );
    }

    // Expressive almond eye socket warm bronze-kohl shading
    for (const side of [-1, 1]) {
      const ex = size * (0.5 + side * 0.0565);
      const ey = size * 0.47;
      drawRadial(
        ex,
        ey,
        size * 0.036,
        size * 0.026,
        'rgba(92, 46, 34, 0.38)',
        'rgba(92, 46, 34, 0)'
      );
      // Warm golden-shimmer upper lid crease glow
      drawRadial(
        ex,
        ey - size * 0.012,
        size * 0.024,
        size * 0.009,
        'rgba(202, 140, 102, 0.24)',
        'rgba(202, 140, 102, 0)'
      );
      // Tear-trough natural depth
      drawRadial(
        ex - side * size * 0.016,
        ey + size * 0.005,
        size * 0.012,
        size * 0.009,
        'rgba(96, 48, 38, 0.28)',
        'rgba(96, 48, 38, 0)'
      );
      // Subtle kohl/kajal outer-corner wing on skin around socket
      ctx.save();
      ctx.strokeStyle = 'rgba(18, 11, 12, 0.52)';
      ctx.lineWidth = Math.max(2.5, size * 0.0024);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex + side * size * 0.015, ey - size * 0.004);
      ctx.quadraticCurveTo(
        ex + side * size * 0.025,
        ey - size * 0.005,
        ex + side * size * 0.032,
        ey - size * 0.011
      );
      ctx.stroke();
      ctx.restore();
    }

    // Soft chin radiance & sculpted under-jaw shadow
    drawRadial(
      size * 0.5,
      size * 0.775,
      size * 0.024,
      size * 0.017,
      'rgba(240, 198, 166, 0.22)',
      'rgba(240, 198, 166, 0)'
    );
    drawRadial(
      size * 0.5,
      size * 0.855,
      size * 0.19,
      size * 0.084,
      'rgba(92, 48, 30, 0.42)',
      'rgba(92, 48, 30, 0)'
    );

    // Natural expressive dark Indian eyebrows with organic tapered strokes
    const scaleFactor = size / 2048;
    for (const side of [-1, 1]) {
      const innerX = size * (0.5 + side * 0.022);
      const peakX = size * (0.5 + side * 0.06);
      const outerX = size * (0.5 + side * 0.09);
      const innerY = size * 0.414;
      const peakY = size * 0.392;
      const outerY = size * 0.408;

      ctx.strokeStyle = 'rgba(18, 12, 10, 0.38)';
      ctx.lineWidth = 10.5 * scaleFactor;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(innerX, innerY);
      ctx.quadraticCurveTo(peakX, peakY, outerX, outerY);
      ctx.stroke();

      for (let s = 0; s <= 76; s++) {
        const t = s / 76;
        const bx =
          (1 - t) * (1 - t) * innerX +
          2 * (1 - t) * t * peakX +
          t * t * outerX;
        const by =
          (1 - t) * (1 - t) * innerY +
          2 * (1 - t) * t * peakY +
          t * t * outerY;
        const density = 1 - Math.abs(t - 0.38) * 0.72;
        const len = density * 11.5 * scaleFactor;
        ctx.strokeStyle =
          s % 3 === 0
            ? 'rgba(10, 7, 8, 0.9)'
            : s % 2 === 0
              ? 'rgba(20, 13, 11, 0.74)'
              : 'rgba(36, 22, 18, 0.52)';
        ctx.lineWidth = 2.0 * scaleFactor;
        ctx.beginPath();
        ctx.moveTo(bx, by + 4.4 * scaleFactor);
        ctx.lineTo(bx + side * (4.8 + t * 7.2) * scaleFactor, by - len);
        ctx.stroke();
      }
    }

    // Natural sculpted Cupid's bow lips in soft terracotta rose-pink
    const lx = size * 0.5;
    const ly = size * 0.668;
    const lw = size * 0.0365;
    ctx.save();
    const lipGrad = ctx.createLinearGradient(
      0,
      ly - 34 * scaleFactor,
      0,
      ly + 44 * scaleFactor
    );
    lipGrad.addColorStop(0, '#ae545c');
    lipGrad.addColorStop(0.4, '#9a424b');
    lipGrad.addColorStop(0.5, '#68242d');
    lipGrad.addColorStop(0.62, '#b45861');
    lipGrad.addColorStop(1, '#c46d75');
    ctx.fillStyle = lipGrad;
    ctx.beginPath();
    ctx.moveTo(lx - lw, ly);
    ctx.quadraticCurveTo(
      lx - lw * 0.45,
      ly - 25 * scaleFactor,
      lx - lw * 0.16,
      ly - 18 * scaleFactor
    );
    ctx.quadraticCurveTo(lx, ly - 11 * scaleFactor, lx + lw * 0.16, ly - 18 * scaleFactor);
    ctx.quadraticCurveTo(lx + lw * 0.45, ly - 25 * scaleFactor, lx + lw, ly);
    ctx.quadraticCurveTo(lx + lw * 0.58, ly + 34 * scaleFactor, lx, ly + 37 * scaleFactor);
    ctx.quadraticCurveTo(lx - lw * 0.58, ly + 34 * scaleFactor, lx - lw, ly);
    ctx.closePath();
    ctx.fill();

    // Soft natural lip moisture sheen & crisp inner lip seam shadow
    drawRadial(
      lx,
      ly + 16 * scaleFactor,
      lw * 0.4,
      9 * scaleFactor,
      'rgba(248, 210, 210, 0.24)',
      'rgba(248, 210, 210, 0)'
    );

    ctx.strokeStyle = 'rgba(54, 14, 20, 0.78)';
    ctx.lineWidth = Math.max(2, 3.6 * scaleFactor);
    ctx.beginPath();
    ctx.moveTo(lx - lw * 0.94, ly + 1 * scaleFactor);
    ctx.quadraticCurveTo(lx, ly + 4 * scaleFactor, lx + lw * 0.94, ly + 1 * scaleFactor);
    ctx.stroke();
    ctx.restore();

    // Silky natural jet-black hairline fade along top scalp
    const hairlineGrad = ctx.createLinearGradient(0, size * 0.215, 0, size * 0.304);
    hairlineGrad.addColorStop(0, 'rgba(8, 6, 7, 0.97)');
    hairlineGrad.addColorStop(0.62, 'rgba(20, 12, 10, 0.34)');
    hairlineGrad.addColorStop(1, 'rgba(20, 12, 10, 0)');
    ctx.fillStyle = hairlineGrad;
    ctx.fillRect(0, 0, size, size * 0.304);

    // Subtle realistic micro-pores & organic skin variation
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const poreCount = Math.round(9000 * scaleFactor);
    for (let i = 0; i < poreCount; i++) {
      const x = rand() * size;
      const y = size * 0.25 + rand() * size * 0.68;
      const r = (1.0 + rand() * 1.8) * scaleFactor;
      ctx.fillStyle =
        rand() > 0.5
          ? 'rgba(248, 214, 184, 0.025)'
          : 'rgba(104, 52, 30, 0.028)';
      ctx.fillRect(x, y, r, r);
    }
  }
  return finalizeTexture(canvas, anisotropy, true);
}

export function createSkinTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Seamlessly color-matched warm Indian golden-caramel body & neck skin
    const base = ctx.createLinearGradient(0, 0, 0, size);
    base.addColorStop(0, '#c68a63');
    base.addColorStop(0.5, '#be8058');
    base.addColorStop(1, '#ad6e48');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, size, size);

    // Subtle natural collarbone/sternum shadow modulation
    const collarGrad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.36,
      8,
      size * 0.5,
      size * 0.36,
      size * 0.24
    );
    collarGrad.addColorStop(0, 'rgba(98, 48, 28, 0.16)');
    collarGrad.addColorStop(1, 'rgba(98, 48, 28, 0)');
    ctx.fillStyle = collarGrad;
    ctx.fillRect(0, 0, size, size);

    let seed = 4242;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 1800; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 0.7 + rand() * 1.2;
      ctx.fillStyle =
        rand() > 0.5
          ? 'rgba(246, 210, 180, 0.026)'
          : 'rgba(104, 54, 32, 0.028)';
      ctx.fillRect(x, y, r, r);
    }
  }
  return finalizeTexture(canvas, anisotropy, true);
}

export function createSkinNormalTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;
    let seed = 9091;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < size * size; i++) {
      const nx = 128 + Math.round((rand() - 0.5) * 12);
      const ny = 128 + Math.round((rand() - 0.5) * 12);
      data[i * 4] = nx;
      data[i * 4 + 1] = ny;
      data[i * 4 + 2] = 250;
      data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = finalizeTexture(canvas, anisotropy, false);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

export function createFaceRoughnessTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgb(118, 118, 118)';
    ctx.fillRect(0, 0, size, size);

    const tZone = ctx.createRadialGradient(
      size * 0.5,
      size * 0.48,
      8,
      size * 0.5,
      size * 0.48,
      size * 0.14
    );
    tZone.addColorStop(0, 'rgb(88, 88, 88)');
    tZone.addColorStop(1, 'rgba(88, 88, 88, 0)');
    ctx.fillStyle = tZone;
    ctx.fillRect(0, 0, size, size);

    const lipShine = ctx.createRadialGradient(
      size * 0.5,
      size * 0.67,
      2,
      size * 0.5,
      size * 0.67,
      size * 0.044
    );
    lipShine.addColorStop(0, 'rgb(52, 52, 52)');
    lipShine.addColorStop(1, 'rgba(52, 52, 52, 0)');
    ctx.fillStyle = lipShine;
    ctx.fillRect(0, 0, size, size);
  }
  return finalizeTexture(canvas, anisotropy, false);
}

export function createScleraTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size / 2;
    const grad = ctx.createRadialGradient(c, c, size * 0.06, c, c, size * 0.52);
    grad.addColorStop(0, '#fcfbf9');
    grad.addColorStop(0.55, '#f4f0ec');
    grad.addColorStop(0.85, '#e2d0cb');
    grad.addColorStop(1, '#c8a6a0');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  return finalizeTexture(canvas, anisotropy, true);
}

export function createIrisTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size / 2;
    ctx.fillStyle = '#060403';
    ctx.fillRect(0, 0, size, size);

    // Rich expressive Indian deep chestnut-espresso brown iris with crisp limbal ring
    const irisGrad = ctx.createRadialGradient(c, c, size * 0.08, c, c, size * 0.48);
    irisGrad.addColorStop(0, '#5a3216');
    irisGrad.addColorStop(0.26, '#44220d');
    irisGrad.addColorStop(0.56, '#2a1306');
    irisGrad.addColorStop(0.84, '#140803');
    irisGrad.addColorStop(0.95, '#090402');
    irisGrad.addColorStop(1, '#040202');
    ctx.fillStyle = irisGrad;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.48, 0, Math.PI * 2);
    ctx.fill();

    let seed = 7711;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 340; i++) {
      const angle = (i / 340) * Math.PI * 2 + (rand() - 0.5) * 0.03;
      const innerR = size * (0.14 + rand() * 0.04);
      const outerR = size * (0.37 + rand() * 0.08);
      ctx.strokeStyle =
        i % 4 === 0
          ? 'rgba(164, 102, 48, 0.36)'
          : i % 3 === 0
            ? 'rgba(104, 58, 24, 0.42)'
            : 'rgba(14, 7, 4, 0.56)';
      ctx.lineWidth = 0.8 + rand() * 1.4;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(angle) * innerR, c + Math.sin(angle) * innerR);
      ctx.lineTo(c + Math.cos(angle) * outerR, c + Math.sin(angle) * outerR);
      ctx.stroke();
    }

    ctx.fillStyle = '#020102';
    ctx.beginPath();
    ctx.arc(c, c, size * 0.165, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 252, 246, 0.92)';
    ctx.beginPath();
    ctx.arc(c - size * 0.09, c - size * 0.09, size * 0.045, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeTexture(canvas, anisotropy, true);
}

export function createHairTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Rich silky natural Indian jet-black / dark-espresso hair with fine chestnut specular strands
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, '#0b0807');
    grad.addColorStop(0.35, '#19110d');
    grad.addColorStop(0.72, '#140d0a');
    grad.addColorStop(1, '#0a0706');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    let seed = 31337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 1400; i++) {
      const x = rand() * size;
      ctx.strokeStyle =
        i % 9 === 0
          ? 'rgba(92, 58, 38, 0.34)'
          : i % 3 === 0
            ? 'rgba(42, 26, 18, 0.45)'
            : 'rgba(8, 5, 4, 0.62)';
      ctx.lineWidth = 0.6 + rand() * 1.3;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(
        x + (rand() - 0.5) * 14,
        size * 0.33,
        x - (rand() - 0.5) * 14,
        size * 0.66,
        x + (rand() - 0.5) * 8,
        size
      );
      ctx.stroke();
    }
  }
  const tex = finalizeTexture(canvas, anisotropy, true);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Feathered strand alpha map so hair ribbon tips separate into delicate wisps instead of hard rectangles.
 */
export function createHairAlphaTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);

    // Solid core along upper 72%, wispy individual strands tapering at bottom & side margins
    let seed = 8819;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 240; i++) {
      const x = (i / 240) * size;
      const edgeFade = Math.sin((i / 240) * Math.PI);
      const maxLen = size * (0.76 + rand() * 0.24 * (0.45 + 0.55 * edgeFade));
      const grad = ctx.createLinearGradient(0, 0, 0, maxLen);
      const peak = Math.round((0.65 + 0.35 * edgeFade) * 255);
      grad.addColorStop(0, `rgb(${peak},${peak},${peak})`);
      grad.addColorStop(0.68, `rgb(${peak},${peak},${peak})`);
      grad.addColorStop(1, 'rgb(0,0,0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2.2 + rand() * 2.6;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + (rand() - 0.5) * 6, maxLen);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createFabricTexture(
  baseHex: string,
  accentHex: string,
  anisotropy: number
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 1;
    const step = 6;
    for (let i = -size; i < size * 2; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size, size);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.05)';
    for (let y = 0; y < size; y += 5) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }

    ctx.fillStyle = accentHex;
    ctx.globalAlpha = 0.14;
    ctx.fillRect(0, size * 0.495, size, 1.5);
    ctx.globalAlpha = 1;
  }
  const tex = finalizeTexture(canvas, anisotropy, true);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

/**
 * Generates a fine woven Indian Banarasi/Chanderi silk jacquard texture with subtle zari motifs.
 */
export function createIndianSilkTexture(
  baseHex: string,
  zariHex: string,
  anisotropy: number
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);

    // Horizontal silk slub threads
    for (let y = 0; y < size; y += 3) {
      ctx.fillStyle =
        y % 6 === 0 ? 'rgba(255, 255, 255, 0.045)' : 'rgba(10, 14, 30, 0.055)';
      ctx.fillRect(0, y, size, 1.2);
    }

    // Fine vertical silk warp threads
    for (let x = 0; x < size; x += 4) {
      ctx.fillStyle = 'rgba(255, 248, 220, 0.025)';
      ctx.fillRect(x, 0, 1, size);
    }

    // Subtle woven diamond buti motif grid in muted zari gold
    ctx.save();
    ctx.strokeStyle = zariHex;
    ctx.fillStyle = zariHex;
    const cell = 64;
    for (let gy = cell / 2; gy < size; gy += cell) {
      for (let gx = cell / 2; gx < size; gx += cell) {
        const offsetX = ((gy / cell) | 0) % 2 === 0 ? 0 : cell / 2;
        const cx = (gx + offsetX) % size;
        ctx.globalAlpha = 0.18;
        ctx.beginPath();
        ctx.moveTo(cx, gy - 6);
        ctx.lineTo(cx + 5, gy);
        ctx.lineTo(cx, gy + 6);
        ctx.lineTo(cx - 5, gy);
        ctx.closePath();
        ctx.fill();

        ctx.globalAlpha = 0.08;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, gy, 11, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  const tex = finalizeTexture(canvas, anisotropy, true);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

/**
 * Embroidered zari border pattern for Indian kurti hem, sleeves, and dupatta edge.
 */
export function createZariBorderTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#9a712a');
    bg.addColorStop(0.2, '#e2be6e');
    bg.addColorStop(0.5, '#f6dc96');
    bg.addColorStop(0.8, '#d4aa52');
    bg.addColorStop(1, '#8c6422');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Deep sapphire band in middle of zari border with gold diamond lace
    ctx.fillStyle = '#172e6e';
    ctx.fillRect(0, h * 0.24, w, h * 0.52);

    ctx.strokeStyle = '#f8e2a2';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.22);
    ctx.lineTo(w, h * 0.22);
    ctx.moveTo(0, h * 0.78);
    ctx.lineTo(w, h * 0.78);
    ctx.stroke();

    const step = 32;
    ctx.fillStyle = '#f8e2a2';
    for (let x = step / 2; x < w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, h * 0.34);
      ctx.lineTo(x + 9, h * 0.5);
      ctx.lineTo(x, h * 0.66);
      ctx.lineTo(x - 9, h * 0.5);
      ctx.closePath();
      ctx.fill();
    }
  }
  const tex = finalizeTexture(canvas, anisotropy, true);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(5, 1);
  return tex;
}

export function createStudioFloorTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size / 2;
    const bg = ctx.createRadialGradient(c, c, 20, c, c, size * 0.5);
    bg.addColorStop(0, '#0f172a');
    bg.addColorStop(0.38, '#090d1c');
    bg.addColorStop(0.75, '#060812');
    bg.addColorStop(1, '#04060d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.07)';
    ctx.lineWidth = 1;
    const grid = 32;
    for (let i = 0; i <= size; i += grid) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }

    const ringColors = [
      { r: 0.12, color: 'rgba(56, 189, 248, 0.42)', width: 2.5 },
      { r: 0.2, color: 'rgba(168, 85, 247, 0.34)', width: 2 },
      { r: 0.31, color: 'rgba(56, 189, 248, 0.18)', width: 1.5 },
      { r: 0.44, color: 'rgba(139, 92, 246, 0.12)', width: 1 },
    ];
    for (const ring of ringColors) {
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = ring.width;
      ctx.beginPath();
      ctx.arc(c, c, size * ring.r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  return finalizeTexture(canvas, anisotropy, true);
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size / 2;
    const grad = ctx.createRadialGradient(c, c, size * 0.05, c, c, size * 0.48);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createStarGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size / 2;
    const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.22, 'rgba(235, 246, 255, 0.85)');
    grad.addColorStop(0.5, 'rgba(186, 224, 255, 0.25)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  return finalizeTexture(canvas, 1, true);
}

export function createSunPhotosphereTexture(
  anisotropy: number
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const base = ctx.createLinearGradient(0, 0, size, size);
    base.addColorStop(0, '#ff7b00');
    base.addColorStop(0.5, '#ffb703');
    base.addColorStop(1, '#fb5607');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, size, size);

    // Deterministic pseudo-random solar plasma granulation & magnetic swirls
    let seed = 4219;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 420; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 8 + rand() * 34;
      const bright = rand() > 0.38;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      if (bright) {
        g.addColorStop(0, 'rgba(255, 246, 185, 0.42)');
        g.addColorStop(0.6, 'rgba(255, 188, 52, 0.18)');
        g.addColorStop(1, 'rgba(255, 140, 0, 0)');
      } else {
        g.addColorStop(0, 'rgba(188, 44, 6, 0.34)');
        g.addColorStop(1, 'rgba(188, 44, 6, 0)');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle glowing solar flare filaments
    for (let i = 0; i < 36; i++) {
      const y = rand() * size;
      ctx.strokeStyle =
        i % 2 === 0
          ? 'rgba(255, 250, 210, 0.22)'
          : 'rgba(255, 136, 20, 0.22)';
      ctx.lineWidth = 1.5 + rand() * 3;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(
        size * 0.33,
        y + (rand() - 0.5) * 44,
        size * 0.66,
        y + (rand() - 0.5) * 44,
        size,
        y
      );
      ctx.stroke();
    }
  }
  const tex = finalizeTexture(canvas, anisotropy, true);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function createSunCoronaTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size / 2;
    const grad = ctx.createRadialGradient(c, c, size * 0.04, c, c, c);
    grad.addColorStop(0, 'rgba(255, 252, 224, 0.96)');
    grad.addColorStop(0.18, 'rgba(255, 212, 102, 0.72)');
    grad.addColorStop(0.42, 'rgba(255, 132, 28, 0.28)');
    grad.addColorStop(0.72, 'rgba(249, 82, 12, 0.07)');
    grad.addColorStop(1, 'rgba(249, 82, 12, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Soft radial sunbeams
    ctx.save();
    ctx.translate(c, c);
    for (let i = 0; i < 16; i++) {
      ctx.rotate((Math.PI * 2) / 16);
      const beam = ctx.createLinearGradient(0, 0, c, 0);
      beam.addColorStop(0, 'rgba(255, 232, 160, 0.24)');
      beam.addColorStop(0.55, 'rgba(255, 160, 48, 0.06)');
      beam.addColorStop(1, 'rgba(255, 140, 20, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(0, -3);
      ctx.lineTo(c, -18);
      ctx.lineTo(c, 18);
      ctx.lineTo(0, 3);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  return finalizeTexture(canvas, 1, true);
}

/**
 * Champagne-cream georgette-silk fabric with scattered antique-gold floral embroidery motifs
 * matching MYRA's salwar-kurti & dupatta in the uploaded reference image.
 */
export function createCreamZariSilkTexture(
  anisotropy: number,
  isDupatta = false
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Rich champagne-ivory silk base calibrated so highlights stay cream instead of clipping white
    ctx.fillStyle = isDupatta ? '#decba7' : '#d8c29b';
    ctx.fillRect(0, 0, size, size);

    // Delicate woven cotton-georgette grain
    for (let y = 0; y < size; y += 3) {
      ctx.fillStyle =
        y % 6 === 0 ? 'rgba(252, 245, 232, 0.18)' : 'rgba(154, 122, 76, 0.11)';
      ctx.fillRect(0, y, size, 1.2);
    }
    for (let x = 0; x < size; x += 4) {
      ctx.fillStyle = 'rgba(250, 240, 224, 0.1)';
      ctx.fillRect(x, 0, 1, size);
    }

    // Scattered rich antique-gold embroidered floral motifs (buti)
    const drawFlower = (cx: number, cy: number, scale: number) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);
      ctx.fillStyle = 'rgba(162, 114, 34, 0.88)';
      ctx.strokeStyle = 'rgba(122, 82, 22, 0.82)';
      ctx.lineWidth = 1.5;
      for (let p = 0; p < 6; p++) {
        ctx.save();
        ctx.rotate((p * Math.PI) / 3);
        ctx.beginPath();
        ctx.ellipse(0, -7, 2.8, 5.4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = 'rgba(218, 174, 78, 0.96)';
      ctx.beginPath();
      ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const cell = 64;
    for (let gy = cell / 2; gy < size; gy += cell) {
      for (let gx = cell / 2; gx < size; gx += cell) {
        const shift = ((gy / cell) | 0) % 2 === 0 ? 0 : cell / 2;
        const x = (gx + shift) % size;
        drawFlower(x, gy, 0.9 + ((gx + gy) % 3) * 0.15);
        ctx.fillStyle = 'rgba(168, 120, 40, 0.56)';
        ctx.beginPath();
        ctx.arc((x + 26) % size, (gy + 22) % size, 1.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  const tex = finalizeTexture(canvas, anisotropy, true);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(isDupatta ? 2 : 3.5, isDupatta ? 4 : 3.5);
  return tex;
}

/**
 * Cream & antique-gold embroidered floral hem/cuff/dupatta border matching reference outfit.
 */
export function createCreamZariBorderTexture(
  anisotropy: number
): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#d6bf95';
    ctx.fillRect(0, 0, w, h);

    // Double metallic antique-gold lace rails
    const railGrad = ctx.createLinearGradient(0, 0, 0, h);
    railGrad.addColorStop(0, '#845c1b');
    railGrad.addColorStop(0.5, '#d4ab50');
    railGrad.addColorStop(1, '#7a5216');
    ctx.fillStyle = railGrad;
    ctx.fillRect(0, 8, w, 14);
    ctx.fillRect(0, h - 22, w, 14);

    // Repeating embroidered floral vines along the border band
    ctx.fillStyle = '#a47222';
    ctx.strokeStyle = '#785014';
    ctx.lineWidth = 2;
    const step = 48;
    for (let x = step / 2; x < w; x += step) {
      ctx.save();
      ctx.translate(x, h * 0.5);
      for (let p = 0; p < 8; p++) {
        ctx.save();
        ctx.rotate((p * Math.PI) / 4);
        ctx.beginPath();
        ctx.ellipse(0, -14, 4.5, 9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#e4be66';
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  const tex = finalizeTexture(canvas, anisotropy, true);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(4, 1);
  return tex;
}

export function createMyraNeonSignTexture(
  anisotropy: number
): THREE.CanvasTexture {
  const w = 1024;
  const h = 768;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#181822';
    ctx.fillRect(0, 0, w, h);

    // Subtle dark vignette + magenta-cyan ambient bounce inside sign box
    const glowBg = ctx.createRadialGradient(
      w * 0.5,
      h * 0.34,
      20,
      w * 0.5,
      h * 0.45,
      w * 0.65
    );
    glowBg.addColorStop(0, 'rgba(232, 60, 210, 0.24)');
    glowBg.addColorStop(0.55, 'rgba(56, 189, 248, 0.08)');
    glowBg.addColorStop(1, 'rgba(15, 16, 26, 0)');
    ctx.fillStyle = glowBg;
    ctx.fillRect(0, 0, w, h);

    // Thin neon border edge highlight inside sign frame
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    // Magenta Neon "MYRA"
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 184px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.shadowColor = '#f43ff0';
    ctx.shadowBlur = 46;
    ctx.fillStyle = '#ff4cf6';
    ctx.fillText('MYRA', w * 0.5, h * 0.27);
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#ffd6fd';
    ctx.fillText('MYRA', w * 0.5, h * 0.27);
    ctx.restore();

    // Crisp handwritten-look white neon subtitle "Your Personal / AI Assistant"
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'italic 600 72px "Georgia", "Segoe UI", serif';
    ctx.shadowColor = '#c084fc';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('Your Personal', w * 0.5, h * 0.5);
    ctx.fillText('AI Assistant', w * 0.5, h * 0.63);
    ctx.restore();

    // Glowing Cyan Heart below text
    ctx.save();
    ctx.translate(w * 0.5, h * 0.8);
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 28;
    ctx.strokeStyle = '#67e8f9';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 44);
    ctx.bezierCurveTo(-64, -2, -52, -58, 0, -24);
    ctx.bezierCurveTo(52, -58, 64, -2, 0, 44);
    ctx.stroke();
    ctx.strokeStyle = '#e0f7ff';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();
  }
  return finalizeTexture(canvas, anisotropy, true);
}

export function createLaptopScreenTexture(
  anisotropy: number
): {
  texture: THREE.CanvasTexture;
  update: (
    cpuPercent: number | null,
    ramPercent: number | null,
    batteryPercent: number | null,
    bridgeConnected: boolean
  ) => void;
} {
  const w = 1024;
  const h = 640;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const tex = finalizeTexture(canvas, anisotropy, true);

  let lastSig = '';
  const update = (
    cpuPercent: number | null,
    ramPercent: number | null,
    batteryPercent: number | null,
    bridgeConnected: boolean
  ) => {
    const sig = `${cpuPercent ?? '-'}|${ramPercent ?? '-'}|${batteryPercent ?? '-'}|${bridgeConnected ? 1 : 0}`;
    if (sig === lastSig || !ctx) return;
    lastSig = sig;

    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#070b18');
    bg.addColorStop(1, '#0d152a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Female AI profile silhouette + glowing headset + "MYRA AI Assistant"
    const cx = w * 0.5;
    const cy = h * 0.36;
    const halo = ctx.createRadialGradient(cx, cy, 20, cx, cy, 175);
    halo.addColorStop(0, 'rgba(168, 85, 247, 0.45)');
    halo.addColorStop(0.6, 'rgba(56, 189, 248, 0.16)');
    halo.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, 175, 0, Math.PI * 2);
    ctx.fill();

    // Crisp outer tech ring
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 128, -Math.PI * 0.78, Math.PI * 0.78);
    ctx.stroke();

    // Profile silhouette
    const silGrad = ctx.createLinearGradient(cx - 70, cy - 90, cx + 70, cy + 90);
    silGrad.addColorStop(0, '#f472b6');
    silGrad.addColorStop(0.5, '#a855f7');
    silGrad.addColorStop(1, '#38bdf8');
    ctx.fillStyle = silGrad;
    ctx.beginPath();
    ctx.arc(cx - 8, cy - 18, 58, Math.PI * 0.75, Math.PI * 2.25);
    ctx.quadraticCurveTo(cx + 55, cy + 12, cx + 32, cy + 36);
    ctx.quadraticCurveTo(cx + 12, cy + 56, cx + 40, cy + 92);
    ctx.lineTo(cx - 64, cy + 92);
    ctx.quadraticCurveTo(cx - 56, cy + 34, cx - 64, cy - 8);
    ctx.closePath();
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 66px "Segoe UI", sans-serif';
    ctx.fillText('MYRA', cx, h * 0.69);
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '500 32px "Segoe UI", sans-serif';
    ctx.fillText('AI Assistant', cx, h * 0.77);

    // Subtle footer status bar for real laptop stats
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(64, h - 94, w - 128, 54);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
    ctx.lineWidth = 2;
    ctx.strokeRect(64, h - 94, w - 128, 54);

    ctx.font = '600 22px monospace';
    ctx.fillStyle = '#cbd5e1';
    const cpuTxt = cpuPercent !== null ? `CPU ${Math.round(cpuPercent)}%` : 'CPU READY';
    const ramTxt = ramPercent !== null ? `RAM ${Math.round(ramPercent)}%` : 'SYS ACTIVE';
    const batTxt =
      batteryPercent !== null ? `BAT ${Math.round(batteryPercent)}%` : 'ONLINE';
    const linkTxt = bridgeConnected ? 'BRIDGE LINKED' : 'LOCAL STUDIO';
    ctx.fillText(`${cpuTxt}   ·   ${ramTxt}   ·   ${batTxt}   ·   ${linkTxt}`, cx, h - 60);

    tex.needsUpdate = true;
  };

  update(null, null, null, false);
  return { texture: tex, update };
}

export function createOakWoodTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const base = ctx.createLinearGradient(0, 0, size, 0);
    base.addColorStop(0, '#b5804f');
    base.addColorStop(0.5, '#c48f5c');
    base.addColorStop(1, '#ac7646');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, size, size);

    let seed = 2026;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 240; i++) {
      const y = rand() * size;
      ctx.strokeStyle =
        i % 3 === 0 ? 'rgba(92, 54, 24, 0.16)' : 'rgba(222, 182, 134, 0.12)';
      ctx.lineWidth = 0.8 + rand() * 2.2;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(
        size * 0.35,
        y + (rand() - 0.5) * 14,
        size * 0.7,
        y + (rand() - 0.5) * 14,
        size,
        y
      );
      ctx.stroke();
    }
  }
  const tex = finalizeTexture(canvas, anisotropy, true);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createTileFloorTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ddd7cf';
    ctx.fillRect(0, 0, size, size);

    const tile = size / 2;
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 2; c++) {
        const g = ctx.createLinearGradient(
          c * tile,
          r * tile,
          (c + 1) * tile,
          (r + 1) * tile
        );
        g.addColorStop(0, '#e8e3dc');
        g.addColorStop(0.5, '#dfd9d1');
        g.addColorStop(1, '#d6cfc6');
        ctx.fillStyle = g;
        ctx.fillRect(c * tile + 2, r * tile + 2, tile - 4, tile - 4);
      }
    }
    ctx.strokeStyle = '#bcb5ab';
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, size, size);
    ctx.beginPath();
    ctx.moveTo(tile, 0);
    ctx.lineTo(tile, size);
    ctx.moveTo(0, tile);
    ctx.lineTo(size, tile);
    ctx.stroke();
  }
  const tex = finalizeTexture(canvas, anisotropy, true);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

export function createShaggyRugTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#73767d';
    ctx.fillRect(0, 0, size, size);
    let seed = 6543;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 6500; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const v = 90 + Math.floor(rand() * 68);
      ctx.strokeStyle = `rgb(${v},${v + 2},${v + 6})`;
      ctx.lineWidth = 1.4 + rand() * 1.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rand() - 0.5) * 8, y + (rand() - 0.5) * 8);
      ctx.stroke();
    }
  }
  const tex = finalizeTexture(canvas, anisotropy, true);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

export function createBlueFloralBedTexture(
  anisotropy: number
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#4c8ce0';
    ctx.fillRect(0, 0, size, size);
    let seed = 7781;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 42; i++) {
      const fx = rand() * size;
      const fy = rand() * size;
      const sc = 0.7 + rand() * 0.7;
      ctx.save();
      ctx.translate(fx, fy);
      ctx.scale(sc, sc);
      ctx.fillStyle = i % 2 === 0 ? '#f8e9f0' : '#cde4ff';
      for (let p = 0; p < 5; p++) {
        ctx.save();
        ctx.rotate((p * Math.PI * 2) / 5);
        ctx.beginPath();
        ctx.ellipse(0, -14, 7, 11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  const tex = finalizeTexture(canvas, anisotropy, true);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.5, 2.5);
  return tex;
}

export function createBlueLeafCurtainTexture(
  anisotropy: number
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#eef4fb';
    ctx.fillRect(0, 0, size, size);

    // Sheer vertical curtain folds
    for (let x = 0; x < size; x += 28) {
      const fg = ctx.createLinearGradient(x, 0, x + 28, 0);
      fg.addColorStop(0, 'rgba(204, 218, 236, 0.36)');
      fg.addColorStop(0.5, 'rgba(255, 255, 255, 0.2)');
      fg.addColorStop(1, 'rgba(196, 212, 232, 0.36)');
      ctx.fillStyle = fg;
      ctx.fillRect(x, 0, 28, size);
    }

    // Blue trailing foliage leaves matching reference curtain
    ctx.fillStyle = '#2c5ca8';
    ctx.strokeStyle = '#1e4687';
    ctx.lineWidth = 2;
    for (let col = 48; col < size; col += 96) {
      ctx.beginPath();
      ctx.moveTo(col, 0);
      ctx.bezierCurveTo(col + 14, size * 0.33, col - 14, size * 0.66, col, size);
      ctx.stroke();
      for (let y = 26; y < size; y += 44) {
        const dir = ((y / 44) | 0) % 2 === 0 ? 1 : -1;
        ctx.save();
        ctx.translate(col, y);
        ctx.rotate(dir * 0.65);
        ctx.beginPath();
        ctx.ellipse(dir * 14, 0, 15, 7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }
  const tex = finalizeTexture(canvas, anisotropy, true);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createFramedQuoteTexture(
  anisotropy: number
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#faf8f5';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#e5e0d8';
    ctx.lineWidth = 10;
    ctx.strokeRect(24, 24, size - 48, size - 48);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#18181b';
    ctx.font = 'italic 700 66px Georgia, serif';
    ctx.fillText('Dream Big', size * 0.5, size * 0.31);
    ctx.fillText('Study Hard', size * 0.5, size * 0.51);
    ctx.fillText('Achieve IAS', size * 0.5, size * 0.71);

    ctx.strokeStyle = '#be185d';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, size * 0.87);
    ctx.bezierCurveTo(
      size * 0.42,
      size * 0.8,
      size * 0.44,
      size * 0.75,
      size * 0.5,
      size * 0.8
    );
    ctx.bezierCurveTo(
      size * 0.56,
      size * 0.75,
      size * 0.58,
      size * 0.8,
      size * 0.5,
      size * 0.87
    );
    ctx.stroke();
  }
  return finalizeTexture(canvas, anisotropy, true);
}

export function createYouTubePlaqueTexture(
  anisotropy: number
): THREE.CanvasTexture {
  const w = 512;
  const h = 640;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#e2e8f0');
    bg.addColorStop(0.45, '#f8fafc');
    bg.addColorStop(1, '#cbd5e1');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, w - 14, h - 14);

    // Rounded Play Button emblem
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.roundRect(w * 0.24, h * 0.28, w * 0.52, h * 0.26, 26);
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(w * 0.44, h * 0.35);
    ctx.lineTo(w * 0.61, h * 0.41);
    ctx.lineTo(w * 0.44, h * 0.47);
    ctx.closePath();
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#475569';
    ctx.font = '700 34px "Segoe UI", sans-serif';
    ctx.fillText('MYRA STUDIO', w * 0.5, h * 0.7);
    ctx.font = '600 24px "Segoe UI", sans-serif';
    ctx.fillText('▶ YouTube', w * 0.5, h * 0.81);
  }
  return finalizeTexture(canvas, anisotropy, true);
}

export function createMugWrapTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f9c8df';
    ctx.fillRect(0, 0, w, h);

    // Crown icon + "MYRA" centered on front face of cylindrical mug
    const cx = w * 0.5;
    ctx.fillStyle = '#18181b';
    ctx.beginPath();
    ctx.moveTo(cx - 26, 100);
    ctx.lineTo(cx - 32, 68);
    ctx.lineTo(cx - 12, 86);
    ctx.lineTo(cx, 62);
    ctx.lineTo(cx + 12, 86);
    ctx.lineTo(cx + 32, 68);
    ctx.lineTo(cx + 26, 100);
    ctx.closePath();
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.font = '800 52px "Segoe UI", sans-serif';
    ctx.fillText('MYRA', cx, 165);
  }
  return finalizeTexture(canvas, anisotropy, true);
}

// ─────────────────────────────────────────────────────────────────────────────
// Planetary & Space Gallery Procedural Textures (Zero External Assets)
// ─────────────────────────────────────────────────────────────────────────────

function createSeededRng(seedInit: number): () => number {
  let seed = seedInit % 2147483647;
  if (seed <= 0) seed += 2147483646;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

export function createEarthSurfaceTexture(
  anisotropy: number
): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Deep ocean gradient
    const ocean = ctx.createLinearGradient(0, 0, 0, h);
    ocean.addColorStop(0, '#0c2d5e');
    ocean.addColorStop(0.25, '#0b3c78');
    ocean.addColorStop(0.5, '#0d4f94');
    ocean.addColorStop(0.75, '#0b3c78');
    ocean.addColorStop(1, '#0c2d5e');
    ctx.fillStyle = ocean;
    ctx.fillRect(0, 0, w, h);

    const rng = createSeededRng(9127);

    // Subtle ocean bathymetry swirls
    for (let i = 0; i < 80; i++) {
      const cx = rng() * w;
      const cy = h * 0.14 + rng() * h * 0.72;
      const rx = 30 + rng() * 95;
      const ry = 14 + rng() * 42;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rx);
      grad.addColorStop(0, 'rgba(34, 211, 238, 0.16)');
      grad.addColorStop(1, 'rgba(13, 79, 148, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    // Continental landmass clusters (Americas, Eurasia/Africa, Australia, Islands)
    const continentSeeds = [
      { cx: 0.24, cy: 0.34, rx: 0.09, ry: 0.14, color: '#2d7a47' }, // North America
      { cx: 0.29, cy: 0.62, rx: 0.055, ry: 0.14, color: '#2b8249' }, // South America
      { cx: 0.54, cy: 0.33, rx: 0.16, ry: 0.13, color: '#3b8246' }, // Eurasia
      { cx: 0.53, cy: 0.54, rx: 0.08, ry: 0.14, color: '#8f7d42' }, // Africa
      { cx: 0.74, cy: 0.36, rx: 0.11, ry: 0.11, color: '#4d8a4b' }, // East Asia
      { cx: 0.79, cy: 0.66, rx: 0.06, ry: 0.065, color: '#9c7143' }, // Australia
      { cx: 0.43, cy: 0.2, rx: 0.045, ry: 0.045, color: '#649468' }, // Greenland / Northern
    ];

    for (const c of continentSeeds) {
      for (let k = 0; k < 28; k++) {
        const px = (c.cx + (rng() - 0.5) * c.rx * 1.45) * w;
        const py = (c.cy + (rng() - 0.5) * c.ry * 1.45) * h;
        const rad = (12 + rng() * 34) * (0.7 + c.rx * 3.2);
        // Coastal shallow rim
        ctx.fillStyle = 'rgba(45, 212, 191, 0.22)';
        ctx.beginPath();
        ctx.arc(px, py, rad + 6, 0, Math.PI * 2);
        ctx.fill();

        // Landmass core
        ctx.fillStyle = k % 5 === 0 ? '#9f8b52' : c.color;
        ctx.beginPath();
        ctx.ellipse(
          px,
          py,
          rad * (0.85 + rng() * 0.4),
          rad * (0.7 + rng() * 0.4),
          rng() * Math.PI,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }

    // Mountain & forest texture details
    for (let i = 0; i < 160; i++) {
      const px = rng() * w;
      const py = h * 0.15 + rng() * h * 0.7;
      const r = 3 + rng() * 10;
      ctx.fillStyle =
        rng() > 0.5 ? 'rgba(20, 83, 45, 0.28)' : 'rgba(214, 186, 120, 0.22)';
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Polar ice caps
    const northCap = ctx.createLinearGradient(0, 0, 0, h * 0.12);
    northCap.addColorStop(0, '#f8fafc');
    northCap.addColorStop(0.65, 'rgba(226, 240, 255, 0.85)');
    northCap.addColorStop(1, 'rgba(226, 240, 255, 0)');
    ctx.fillStyle = northCap;
    ctx.fillRect(0, 0, w, h * 0.12);

    const southCap = ctx.createLinearGradient(0, h * 0.88, 0, h);
    southCap.addColorStop(0, 'rgba(226, 240, 255, 0)');
    southCap.addColorStop(0.35, 'rgba(226, 240, 255, 0.85)');
    southCap.addColorStop(1, '#f8fafc');
    ctx.fillStyle = southCap;
    ctx.fillRect(0, h * 0.88, w, h * 0.12);
  }
  const tex = finalizeTexture(canvas, anisotropy, true);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function createEarthCloudsTexture(
  anisotropy: number
): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    const rng = createSeededRng(3319);
    for (let i = 0; i < 260; i++) {
      const cx = rng() * w;
      const cy = h * 0.08 + rng() * h * 0.84;
      const rx = 24 + rng() * 90;
      const ry = 8 + rng() * 24;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rx);
      const alpha = 0.22 + rng() * 0.48;
      grad.addColorStop(0, `rgba(255, 255, 255, ${alpha.toFixed(2)})`);
      grad.addColorStop(0.55, `rgba(241, 245, 249, ${(alpha * 0.45).toFixed(2)})`);
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, (rng() - 0.5) * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = finalizeTexture(canvas, anisotropy, true);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function createMoonSurfaceTexture(
  anisotropy: number
): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#9ca3af';
    ctx.fillRect(0, 0, w, h);
    const rng = createSeededRng(7741);

    // Lunar maria (dark basaltic plains)
    for (let i = 0; i < 42; i++) {
      const cx = rng() * w;
      const cy = rng() * h;
      const r = 34 + rng() * 95;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, 'rgba(71, 78, 92, 0.52)');
      g.addColorStop(0.65, 'rgba(92, 99, 114, 0.28)');
      g.addColorStop(1, 'rgba(156, 163, 175, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Impact craters with bright ejecta rims and shadowed bowls
    for (let i = 0; i < 240; i++) {
      const cx = rng() * w;
      const cy = 18 + rng() * (h - 36);
      const r = 4 + rng() * 28;
      // Bright ejecta rim
      ctx.strokeStyle = 'rgba(229, 231, 235, 0.45)';
      ctx.lineWidth = Math.max(1, r * 0.14);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      // Shaded bowl
      const bowl = ctx.createRadialGradient(cx - r * 0.22, cy - r * 0.22, 0, cx, cy, r);
      bowl.addColorStop(0, 'rgba(55, 65, 81, 0.48)');
      bowl.addColorStop(0.72, 'rgba(107, 114, 128, 0.3)');
      bowl.addColorStop(1, 'rgba(209, 213, 219, 0.18)');
      ctx.fillStyle = bowl;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = finalizeTexture(canvas, anisotropy, true);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function createSaturnAtmosphereTexture(
  anisotropy: number
): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const band = ctx.createLinearGradient(0, 0, 0, h);
    band.addColorStop(0, '#9c8660');
    band.addColorStop(0.14, '#cdb487');
    band.addColorStop(0.26, '#e8d5ae');
    band.addColorStop(0.38, '#d2b483');
    band.addColorStop(0.49, '#f6e7c4');
    band.addColorStop(0.6, '#d9ba85');
    band.addColorStop(0.74, '#b89460');
    band.addColorStop(0.88, '#cbb082');
    band.addColorStop(1, '#8c7550');
    ctx.fillStyle = band;
    ctx.fillRect(0, 0, w, h);

    const rng = createSeededRng(5021);
    for (let i = 0; i < 65; i++) {
      const y = rng() * h;
      const bandH = 2 + rng() * 9;
      ctx.fillStyle =
        i % 2 === 0
          ? 'rgba(255, 248, 225, 0.16)'
          : 'rgba(138, 102, 58, 0.15)';
      ctx.fillRect(0, y, w, bandH);
    }
  }
  const tex = finalizeTexture(canvas, anisotropy, true);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function createSaturnRingsTexture(
  anisotropy: number
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const c = size / 2;
    const bands: Array<[number, number, string]> = [
      [0.42, 0.49, 'rgba(196, 174, 140, 0.25)'],
      [0.49, 0.57, 'rgba(232, 212, 174, 0.72)'],
      [0.57, 0.68, 'rgba(246, 232, 200, 0.9)'],
      // Cassini division gap around 0.69–0.73
      [0.73, 0.86, 'rgba(218, 198, 164, 0.76)'],
      [0.86, 0.94, 'rgba(182, 166, 142, 0.42)'],
    ];
    for (const [rIn, rOut, color] of bands) {
      const mid = (rIn + rOut) * 0.5 * c;
      const width = (rOut - rIn) * c;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.arc(c, c, mid, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Fine ice-ring striations
    for (let r = 0.43; r < 0.93; r += 0.014) {
      if (r > 0.68 && r < 0.73) continue;
      ctx.strokeStyle =
        Math.round(r * 100) % 2 === 0
          ? 'rgba(255, 250, 235, 0.2)'
          : 'rgba(110, 92, 68, 0.16)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(c, c, r * c, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  return finalizeTexture(canvas, anisotropy, true);
}



