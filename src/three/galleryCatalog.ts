import type { ThreeDGalleryCategory, ThreeDModelPreset } from '../types/assistant';

export interface ThreeDGalleryItemMeta {
  id: ThreeDModelPreset;
  title: string;
  category: Exclude<ThreeDGalleryCategory, 'all'>;
  categoryLabel: string;
  subtitle: string;
  accentHex: string;
  keywords: string[];
}

export const THREE_D_GALLERY_CATEGORIES: ReadonlyArray<{
  id: ThreeDGalleryCategory;
  label: string;
}> = [
  { id: 'all', label: 'All (14)' },
  { id: 'space', label: 'Space' },
  { id: 'physics', label: 'Physics' },
  { id: 'nature', label: 'Nature & Bio' },
];

export const THREE_D_GALLERY_ITEMS: ReadonlyArray<ThreeDGalleryItemMeta> = [
  {
    id: 'sun',
    title: 'Sun',
    category: 'space',
    categoryLabel: 'Space',
    subtitle: 'Animated solar plasma & flare particles',
    accentHex: '#fb923c',
    keywords: ['star', 'solar', 'plasma', 'fire', 'corona'],
  },
  {
    id: 'earth',
    title: 'Earth',
    category: 'space',
    categoryLabel: 'Space',
    subtitle: 'Continents, oceans, clouds & atmosphere',
    accentHex: '#38bdf8',
    keywords: ['planet', 'world', 'globe', 'oceans', 'clouds'],
  },
  {
    id: 'moon',
    title: 'Moon',
    category: 'space',
    categoryLabel: 'Space',
    subtitle: 'Cratered lunar surface & orbital dust',
    accentHex: '#cbd5e1',
    keywords: ['lunar', 'crater', 'dust', 'orbit'],
  },
  {
    id: 'galaxy',
    title: 'Galaxy',
    category: 'space',
    categoryLabel: 'Space',
    subtitle: 'Spiral arms with thousands of glowing stars',
    accentHex: '#a78bfa',
    keywords: ['spiral', 'stars', 'milky way', 'cosmos'],
  },
  {
    id: 'saturn',
    title: 'Saturn',
    category: 'space',
    categoryLabel: 'Space',
    subtitle: 'Gas giant with animated Cassini rings',
    accentHex: '#fbbf24',
    keywords: ['planet', 'rings', 'cassini', 'ice'],
  },
  {
    id: 'solar_system',
    title: 'Solar System',
    category: 'space',
    categoryLabel: 'Space',
    subtitle: 'Central Sun & all orbiting planets',
    accentHex: '#f59e0b',
    keywords: ['planets', 'orrery', 'sun', 'asteroid'],
  },
  {
    id: 'energy_core',
    title: 'Energy Core',
    category: 'physics',
    categoryLabel: 'Physics',
    subtitle: 'Glowing plasma sphere & gyro rings',
    accentHex: '#22d3ee',
    keywords: ['reactor', 'sphere', 'plasma', 'quantum'],
  },
  {
    id: 'black_hole',
    title: 'Black Hole',
    category: 'space',
    categoryLabel: 'Space',
    subtitle: 'Accretion disk & gravitational lensing',
    accentHex: '#f97316',
    keywords: ['singularity', 'accretion', 'gravity', 'event horizon'],
  },
  {
    id: 'dna',
    title: 'DNA',
    category: 'nature',
    categoryLabel: 'Nature & Bio',
    subtitle: 'Animated double-helix molecular strands',
    accentHex: '#2dd4bf',
    keywords: ['helix', 'genetics', 'molecule', 'biology'],
  },
  {
    id: 'atom',
    title: 'Atom',
    category: 'physics',
    categoryLabel: 'Physics',
    subtitle: 'Nucleus & orbiting quantum electrons',
    accentHex: '#60a5fa',
    keywords: ['electron', 'nucleus', 'quantum', 'orbit'],
  },
  {
    id: 'heart',
    title: 'Heart',
    category: 'nature',
    categoryLabel: 'Nature & Bio',
    subtitle: 'Pulsing 3D radiant particle heart',
    accentHex: '#fb7185',
    keywords: ['love', 'pulse', 'bio', 'particles'],
  },
  {
    id: 'crystal',
    title: 'Crystal',
    category: 'nature',
    categoryLabel: 'Nature & Bio',
    subtitle: 'Translucent faceted quartz prism cluster',
    accentHex: '#67e8f9',
    keywords: ['quartz', 'gem', 'prism', 'mineral'],
  },
  {
    id: 'flower',
    title: 'Flower',
    category: 'nature',
    categoryLabel: 'Nature & Bio',
    subtitle: 'Blooming 3D lotus & glowing pollen',
    accentHex: '#f472b6',
    keywords: ['lotus', 'bloom', 'petals', 'pollen'],
  },
  {
    id: 'nebula',
    title: 'Nebula',
    category: 'space',
    categoryLabel: 'Space',
    subtitle: 'Multi-hued cosmic cloud & protostars',
    accentHex: '#c084fc',
    keywords: ['cloud', 'cosmos', 'stardust', 'space'],
  },
];

export function getGalleryItemMeta(
  id: ThreeDModelPreset
): ThreeDGalleryItemMeta {
  return (
    THREE_D_GALLERY_ITEMS.find((item) => item.id === id) ??
    THREE_D_GALLERY_ITEMS[6]
  );
}

const thumbnailCache = new Map<ThreeDModelPreset, string>();

function makeRng(seedStart: number): () => number {
  let seed = seedStart % 2147483647;
  if (seed <= 0) seed += 2147483646;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

/**
 * Generates crisp, zero-WebGL-overhead bespoke Canvas2D thumbnails representing each
 * exact 3D design so Gallery cards render instantaneously without exhausting WebGL contexts.
 */
export function getGalleryThumbnail(id: ThreeDModelPreset): string {
  const cached = thumbnailCache.get(id);
  if (cached) return cached;

  if (typeof document === 'undefined') return '';
  const w = 360;
  const h = 216;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const meta = getGalleryItemMeta(id);
  const cx = w * 0.5;
  const cy = h * 0.5;
  const rng = makeRng(id.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 7));

  // Deep space dark backdrop
  const bg = ctx.createRadialGradient(cx, cy, 8, cx, cy, w * 0.7);
  bg.addColorStop(0, '#101830');
  bg.addColorStop(0.55, '#070b18');
  bg.addColorStop(1, '#04060e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Accent ambient glow
  const glow = ctx.createRadialGradient(cx, cy, 6, cx, cy, 98);
  glow.addColorStop(0, `${meta.accentHex}55`);
  glow.addColorStop(0.55, `${meta.accentHex}18`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Subtle background star specks
  for (let i = 0; i < 42; i++) {
    ctx.fillStyle = `rgba(226, 232, 240, ${(0.18 + rng() * 0.45).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(rng() * w, rng() * h, 0.7 + rng() * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  switch (id) {
    case 'sun': {
      const corona = ctx.createRadialGradient(cx, cy, 24, cx, cy, 86);
      corona.addColorStop(0, 'rgba(255, 250, 220, 0.96)');
      corona.addColorStop(0.38, 'rgba(251, 146, 60, 0.72)');
      corona.addColorStop(0.75, 'rgba(234, 88, 12, 0.2)');
      corona.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = corona;
      ctx.beginPath();
      ctx.arc(cx, cy, 86, 0, Math.PI * 2);
      ctx.fill();

      const sphere = ctx.createRadialGradient(cx - 12, cy - 12, 6, cx, cy, 46);
      sphere.addColorStop(0, '#fffbeb');
      sphere.addColorStop(0.45, '#fbbf24');
      sphere.addColorStop(0.85, '#f97316');
      sphere.addColorStop(1, '#c2410c');
      ctx.fillStyle = sphere;
      ctx.beginPath();
      ctx.arc(cx, cy, 46, 0, Math.PI * 2);
      ctx.fill();

      for (let i = 0; i < 28; i++) {
        const a = rng() * Math.PI * 2;
        const r = 48 + rng() * 28;
        ctx.fillStyle = i % 2 === 0 ? '#fde047' : '#fb923c';
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1.4 + rng() * 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'earth': {
      const atm = ctx.createRadialGradient(cx, cy, 38, cx, cy, 62);
      atm.addColorStop(0, 'rgba(56, 189, 248, 0.5)');
      atm.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = atm;
      ctx.beginPath();
      ctx.arc(cx, cy, 62, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, 45, 0, Math.PI * 2);
      ctx.clip();
      const ocean = ctx.createRadialGradient(cx - 14, cy - 14, 5, cx, cy, 52);
      ocean.addColorStop(0, '#38bdf8');
      ocean.addColorStop(0.55, '#0369a1');
      ocean.addColorStop(1, '#082f49');
      ctx.fillStyle = ocean;
      ctx.fillRect(cx - 50, cy - 50, 100, 100);
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.ellipse(cx - 12, cy - 8, 16, 13, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx + 18, cy + 8, 14, 18, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.ellipse(cx - 6, cy - 22, 22, 6, 0.2, 0, Math.PI * 2);
      ctx.ellipse(cx + 8, cy + 20, 24, 5, -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Tiny orbiting Moon
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(cx + 68, cy - 24, 8, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'moon': {
      const moon = ctx.createRadialGradient(cx - 16, cy - 14, 6, cx, cy, 48);
      moon.addColorStop(0, '#f1f5f9');
      moon.addColorStop(0.65, '#94a3b8');
      moon.addColorStop(1, '#334155');
      ctx.fillStyle = moon;
      ctx.beginPath();
      ctx.arc(cx, cy, 46, 0, Math.PI * 2);
      ctx.fill();
      const craters: Array<[number, number, number]> = [
        [-14, -10, 9],
        [16, -6, 11],
        [-4, 18, 12],
        [18, 16, 6],
        [-22, 10, 5],
      ];
      for (const [dx, dy, r] of craters) {
        ctx.fillStyle = 'rgba(51, 65, 85, 0.45)';
        ctx.strokeStyle = 'rgba(241, 245, 249, 0.4)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(cx + dx, cy + dy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, 68, 22, -0.25, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'galaxy': {
      for (let i = 0; i < 480; i++) {
        const arm = i % 4;
        const r = Math.pow(rng(), 0.75) * 82;
        const angle = (arm * Math.PI) / 2 + r * 0.08 + (rng() - 0.5) * 0.45;
        const x = cx + Math.cos(angle) * r;
        const y = cy + Math.sin(angle) * r * 0.54;
        ctx.fillStyle =
          r < 22
            ? '#fef08a'
            : i % 3 === 0
              ? '#38bdf8'
              : i % 3 === 1
                ? '#c084fc'
                : '#f8fafc';
        ctx.beginPath();
        ctx.arc(x, y, r < 22 ? 1.6 : 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'saturn': {
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.65)';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 84, 24, -0.28, Math.PI, Math.PI * 2);
      ctx.stroke();

      const planet = ctx.createRadialGradient(cx - 12, cy - 10, 4, cx, cy, 38);
      planet.addColorStop(0, '#fef3c7');
      planet.addColorStop(0.55, '#d97706');
      planet.addColorStop(1, '#78350f');
      ctx.fillStyle = planet;
      ctx.beginPath();
      ctx.arc(cx, cy, 36, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 84, 24, -0.28, 0, Math.PI);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 72, 20.5, -0.28, 0, Math.PI);
      ctx.stroke();
      break;
    }

    case 'solar_system': {
      const sun = ctx.createRadialGradient(cx, cy, 2, cx, cy, 20);
      sun.addColorStop(0, '#fffbeb');
      sun.addColorStop(0.5, '#fbbf24');
      sun.addColorStop(1, '#ea580c');
      ctx.fillStyle = sun;
      ctx.beginPath();
      ctx.arc(cx, cy, 18, 0, Math.PI * 2);
      ctx.fill();
      const orbits: Array<[number, number, string, number]> = [
        [34, 15, '#94a3b8', 3],
        [54, 24, '#38bdf8', 5],
        [76, 34, '#ef4444', 4],
        [98, 44, '#f59e0b', 7],
      ];
      orbits.forEach(([rx, ry, col, pr], idx) => {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        const a = 0.6 + idx * 1.4;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, pr, 0, Math.PI * 2);
        ctx.fill();
      });
      break;
    }

    case 'energy_core': {
      for (let r = 0; r < 3; r++) {
        ctx.strokeStyle = r === 0 ? '#22d3ee' : r === 1 ? '#818cf8' : '#38bdf8';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 60, 26, (r * Math.PI) / 3, 0, Math.PI * 2);
        ctx.stroke();
      }
      const core = ctx.createRadialGradient(cx, cy, 4, cx, cy, 32);
      core.addColorStop(0, '#ffffff');
      core.addColorStop(0.45, '#22d3ee');
      core.addColorStop(1, '#3b82f6');
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(cx, cy, 26, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 64; i++) {
        const a = rng() * Math.PI * 2;
        const r = 34 + rng() * 34;
        ctx.fillStyle = i % 2 === 0 ? '#67e8f9' : '#c084fc';
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'black_hole': {
      // Relativistic Einstein ring & accretion disk
      ctx.strokeStyle = 'rgba(251, 146, 60, 0.8)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 86, 22, -0.15, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, 36, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#02040a';
      ctx.beginPath();
      ctx.arc(cx, cy, 33, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'dna': {
      for (let i = -8; i <= 8; i++) {
        const x = cx + i * 11;
        const phase = i * 0.45;
        const y1 = cy + Math.sin(phase) * 32;
        const y2 = cy - Math.sin(phase) * 32;
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.6)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, y1);
        ctx.lineTo(x, y2);
        ctx.stroke();

        ctx.fillStyle = '#2dd4bf';
        ctx.beginPath();
        ctx.arc(x, y1, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#a78bfa';
        ctx.beginPath();
        ctx.arc(x, y2, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'atom': {
      [0.45, -0.45, 1.57].forEach((rot, idx) => {
        ctx.strokeStyle = idx === 0 ? '#60a5fa' : idx === 1 ? '#38bdf8' : '#a78bfa';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 72, 24, rot, 0, Math.PI * 2);
        ctx.stroke();
        const ex = cx + Math.cos(rot) * 72;
        const ey = cy + Math.sin(rot) * 72 * 0.38;
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(ex, ey, 4.5, 0, Math.PI * 2);
        ctx.fill();
      });
      const nuc = ctx.createRadialGradient(cx, cy, 2, cx, cy, 15);
      nuc.addColorStop(0, '#fff');
      nuc.addColorStop(0.5, '#60a5fa');
      nuc.addColorStop(1, '#4f46e5');
      ctx.fillStyle = nuc;
      ctx.beginPath();
      ctx.arc(cx, cy, 14, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'heart': {
      const hg = ctx.createRadialGradient(cx, cy, 6, cx, cy, 55);
      hg.addColorStop(0, '#fecdd3');
      hg.addColorStop(0.4, '#fb7185');
      hg.addColorStop(1, '#9f1239');
      ctx.fillStyle = hg;
      ctx.beginPath();
      for (let t = 0; t <= Math.PI * 2; t += 0.05) {
        const x = 16 * Math.pow(Math.sin(t), 3);
        const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
        const px = cx + x * 3.1;
        const py = cy + y * 3.1;
        if (t === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'crystal': {
      const shards: Array<[number, number, number, number, string]> = [
        [cx, cy - 62, cx - 22, cy + 44, '#67e8f9'],
        [cx, cy - 62, cx + 22, cy + 44, '#22d3ee'],
        [cx - 32, cy - 34, cx - 44, cy + 48, '#a78bfa'],
        [cx + 34, cy - 28, cx + 46, cy + 48, '#38bdf8'],
      ];
      for (const [x1, y1, x2, y2, col] of shards) {
        ctx.fillStyle = col;
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.lineTo(cx, cy + 56);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      break;
    }

    case 'flower': {
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI * 2) / 10;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(a);
        const pg = ctx.createLinearGradient(0, 0, 0, -56);
        pg.addColorStop(0, '#ec4899');
        pg.addColorStop(0.65, '#f472b6');
        pg.addColorStop(1, '#fbcfe8');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.ellipse(0, -32, 13, 28, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(cx, cy, 12, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'nebula': {
      const clouds: Array<[number, number, number, string]> = [
        [-28, -14, 52, 'rgba(192, 132, 252, 0.55)'],
        [24, 10, 48, 'rgba(56, 189, 248, 0.5)'],
        [0, -4, 42, 'rgba(244, 114, 182, 0.5)'],
      ];
      for (const [dx, dy, r, col] of clouds) {
        const g = ctx.createRadialGradient(cx + dx, cy + dy, 4, cx + dx, cy + dy, r);
        g.addColorStop(0, col);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx + dx, cy + dy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let i = 0; i < 90; i++) {
        const rx = (rng() - 0.5) * 140;
        const ry = (rng() - 0.5) * 90;
        ctx.fillStyle = i % 2 === 0 ? '#f0abfc' : '#67e8f9';
        ctx.beginPath();
        ctx.arc(cx + rx, cy + ry, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
  }

  const dataUrl = canvas.toDataURL('image/png');
  thumbnailCache.set(id, dataUrl);
  return dataUrl;
}
