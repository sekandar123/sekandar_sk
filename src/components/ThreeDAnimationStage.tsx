import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  ArrowLeft,
  Camera,
  ChevronLeft,
  ChevronRight,
  Expand,
  Grid,
  Hand,
  Home,
  Minimize2,
  Orbit,
  RotateCcw,
  Search,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  AmbientMood,
  CameraStatus,
  DualHandFrameSnapshot,
  ParticleGestureState,
  ThreeDGalleryCategory,
  ThreeDModelPreset,
  TrackedHandData,
} from '../types/assistant';
import {
  THREE_D_GALLERY_CATEGORIES,
  THREE_D_GALLERY_ITEMS,
  getGalleryItemMeta,
  getGalleryThumbnail,
} from '../three/galleryCatalog';
import {
  GALLERY_PARTICLE_COUNT,
  buildGalleryObject,
  type BuiltGalleryObject,
} from '../three/GalleryObjectBuilders';
import { createStudioFloorTexture } from '../three/proceduralTextures';

interface ThreeDAnimationStageProps {
  modelPreset: ThreeDModelPreset;
  exploded: boolean;
  autoRotate: boolean;
  ambientMood: AmbientMood;
  gestureEnabled: boolean;
  cameraActive: boolean;
  cameraStatus: CameraStatus;
  sidebarCollapsed: boolean;
  subscribeDualHands: (
    listener: (frame: DualHandFrameSnapshot) => void
  ) => () => void;
  onSelectModel: (model: ThreeDModelPreset) => void;
  onToggleExploded: () => void;
  onSetExploded: (exploded: boolean) => void;
  onToggleAutoRotate: () => void;
  onToggleHandControl: () => void;
  onToggleCamera: () => void;
  onBackToAvatar: () => void;
  onGestureStateChange?: (state: ParticleGestureState) => void;
  onParticleVoiceEvent?: (event: 'welcome' | 'released' | 'together') => void;
}

const MOOD_COLORS: Record<
  AmbientMood,
  { key: number; accent: number; cssAccent: string }
> = {
  cyan: { key: 0x38bdf8, accent: 0x22d3ee, cssAccent: '#22d3ee' },
  violet: { key: 0xa78bfa, accent: 0xc084fc, cssAccent: '#c084fc' },
  rose: { key: 0xfb7185, accent: 0xf472b6, cssAccent: '#f472b6' },
  emerald: { key: 0x34d399, accent: 0x10b981, cssAccent: '#34d399' },
  amber: { key: 0xfbbf24, accent: 0xf59e0b, cssAccent: '#fbbf24' },
};

const HAND_BONE_PAIRS: ReadonlyArray<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [0, 9], [9, 10], [10, 11], [11, 12],
  [0, 13], [13, 14], [14, 15], [15, 16],
  [0, 17], [17, 18], [18, 19], [19, 20],
  [5, 9], [9, 13], [13, 17],
];

function detectSoftwareWebGL(): boolean {
  try {
    const testCanvas = document.createElement('canvas');
    const gl =
      testCanvas.getContext('webgl2') || testCanvas.getContext('webgl');
    if (!gl) return true;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(
      rendererStr
    );
  } catch {
    return true;
  }
}

function normalizeAngleDelta(delta: number): number {
  let d = delta;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

const GESTURE_BADGES: Record<ParticleGestureState, { label: string; color: string }> = {
  idle: { label: 'Ready · Show Hands or Drag', color: 'text-slate-300' },
  orbit_float: { label: 'Both Hands Open · Object Active', color: 'text-cyan-300' },
  explosion: { label: 'Fists Opened · Particle Burst', color: 'text-amber-300' },
  reconstruct_sphere: { label: 'Fists Closed · Reconstructing', color: 'text-violet-300' },
  expand: { label: 'Hands Apart · Expanding', color: 'text-sky-300' },
  compress: { label: 'Hands Together · Compressing', color: 'text-indigo-300' },
  magnetic_field: { label: 'One Hand · Magnetic Force Field', color: 'text-emerald-300' },
};

export function ThreeDAnimationStage({
  modelPreset,
  exploded,
  autoRotate,
  ambientMood,
  gestureEnabled,
  cameraActive,
  cameraStatus,
  sidebarCollapsed,
  subscribeDualHands,
  onSelectModel,
  onToggleExploded,
  onSetExploded,
  onToggleAutoRotate,
  onToggleHandControl,
  onToggleCamera,
  onBackToAvatar,
  onGestureStateChange,
  onParticleVoiceEvent,
}: ThreeDAnimationStageProps) {
  const stageRootRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);

  // Start on the Design Gallery when entering 3D Studio so user sees all 14 thumbnails first
  const [studioView, setStudioView] = useState<'gallery' | 'viewer'>('gallery');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] =
    useState<ThreeDGalleryCategory>('all');
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [gestureHud, setGestureHud] = useState<{
    handsCount: number;
    state: ParticleGestureState;
  }>({ handsCount: 0, state: 'idle' });

  const externalMountModelRef = useRef<ThreeDModelPreset>(modelPreset);
  useEffect(() => {
    if (externalMountModelRef.current !== modelPreset) {
      externalMountModelRef.current = modelPreset;
      setStudioView('viewer');
    }
  }, [modelPreset]);

  // Listen for native fullscreen exit
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen((prev) => (prev ? false : prev));
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleToggleFullscreen = async () => {
    const el = stageRootRef.current;
    if (!el) return;
    if (!isFullscreen) {
      setIsFullscreen(true);
      try {
        if (el.requestFullscreen) {
          await el.requestFullscreen();
        }
      } catch {
        // CSS fallback fixed inset-0 handles iframe restrictions cleanly
      }
    } else {
      setIsFullscreen(false);
      try {
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
        }
      } catch {
        // ignore
      }
    }
  };

  // Pre-build thumbnails synchronously once
  const thumbnails = useMemo(() => {
    const map = new Map<ThreeDModelPreset, string>();
    for (const item of THREE_D_GALLERY_ITEMS) {
      map.set(item.id, getGalleryThumbnail(item.id));
    }
    return map;
  }, []);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return THREE_D_GALLERY_ITEMS.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.categoryLabel.toLowerCase().includes(q) ||
        item.keywords.some((k) => k.includes(q))
      );
    });
  }, [searchQuery, categoryFilter]);

  const activeItemMeta = useMemo(
    () => getGalleryItemMeta(modelPreset),
    [modelPreset]
  );

  // Refs for WebGL render loop
  const explodedRef = useRef(exploded);
  explodedRef.current = exploded;
  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;
  const moodRef = useRef(ambientMood);
  moodRef.current = ambientMood;
  const gestureEnabledRef = useRef(gestureEnabled);
  gestureEnabledRef.current = gestureEnabled;
  const cameraActiveRef = useRef(cameraActive);
  cameraActiveRef.current = cameraActive;

  const sceneRefs = useRef<{
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    defaultDistance: number;
    targetScaleRef: { value: number };
    rotOffsetRef: { x: number; y: number };
    resetImpulse: () => void;
    triggerExplosionBurst: () => void;
  } | null>(null);

  const voiceEventRef = useRef(onParticleVoiceEvent);
  voiceEventRef.current = onParticleVoiceEvent;
  const gestureChangeRef = useRef(onGestureStateChange);
  gestureChangeRef.current = onGestureStateChange;
  const setExplodedCbRef = useRef(onSetExploded);
  setExplodedCbRef.current = onSetExploded;

  // Live dual-hand telemetry ref
  const dualHandsRef = useRef<{
    hands: TrackedHandData[];
    handsCount: number;
    handDistance: number | null;
    timestamp: number;
    prevBothFists: boolean;
    prevTwoHandAngle: number | null;
    baselineDistance: number;
  }>({
    hands: [],
    handsCount: 0,
    handDistance: null,
    timestamp: 0,
    prevBothFists: false,
    prevTwoHandAngle: null,
    baselineDistance: 0.36,
  });

  useEffect(() => {
    const unsub = subscribeDualHands((frame) => {
      dualHandsRef.current.hands = frame.hands;
      dualHandsRef.current.handsCount = frame.handsCount;
      dualHandsRef.current.handDistance = frame.handDistance;
      dualHandsRef.current.timestamp = frame.timestamp;
    });
    return unsub;
  }, [subscribeDualHands]);

  // Mount Three.js WebGL 3D Viewer when studioView === 'viewer'
  useEffect(() => {
    if (studioView !== 'viewer') return;
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x040712);
    scene.fog = new THREE.FogExp2(0x040712, 0.036);

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 120);
    camera.position.set(0, 1.45, 5.5);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 2.1;
    controls.maxDistance = 14.0;
    controls.target.set(0, 0, 0);

    // 3-point sci-fi studio lighting
    const hemiLight = new THREE.HemisphereLight(0xcbe8ff, 0x0f172a, 1.15);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.5);
    keyLight.position.set(5.5, 7.5, 6.0);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(
      MOOD_COLORS[moodRef.current].key,
      1.6
    );
    rimLight.position.set(-5.5, 2.5, -5.0);
    scene.add(rimLight);

    const coreLight = new THREE.PointLight(
      MOOD_COLORS[moodRef.current].accent,
      2.2,
      16
    );
    coreLight.position.set(0, 0.4, 2.5);
    scene.add(coreLight);

    // Ground floor reflection grid
    const floorTex = createStudioFloorTexture(
      Math.min(4, renderer.capabilities.getMaxAnisotropy())
    );
    const floorGeo = new THREE.CircleGeometry(9.5, 48);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.72,
      metalness: 0.3,
      transparent: true,
      opacity: 0.38,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = -2.4;
    floorMesh.receiveShadow = !isSoftwareGl;
    scene.add(floorMesh);

    // Ambient distant starfield backdrop
    const bgStarCount = 420;
    const bgPos = new Float32Array(bgStarCount * 3);
    for (let i = 0; i < bgStarCount; i++) {
      const r = 16 + Math.random() * 24;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      bgPos[i * 3] = Math.sin(ph) * Math.cos(th) * r;
      bgPos[i * 3 + 1] = Math.cos(ph) * r;
      bgPos[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * r;
    }
    const bgStarGeo = new THREE.BufferGeometry();
    bgStarGeo.setAttribute('position', new THREE.BufferAttribute(bgPos, 3));
    const bgStarMat = new THREE.PointsMaterial({
      color: 0xcbd5e1,
      size: 0.08,
      transparent: true,
      opacity: 0.55,
    });
    scene.add(new THREE.Points(bgStarGeo, bgStarMat));

    // Build selected 3D object + object-shaped GPU particles
    const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const builtObj: BuiltGalleryObject = buildGalleryObject(
      modelPreset,
      maxAniso,
      MOOD_COLORS[moodRef.current].accent
    );

    const objectRoot = new THREE.Group();
    objectRoot.add(builtObj.group);
    scene.add(objectRoot);

    camera.position.set(0, 1.35, builtObj.defaultDistance);
    controls.update();

    // Dynamic physics arrays for the object's 2600 glowing particles
    const pCount = GALLERY_PARTICLE_COUNT;
    const pPositions = new Float32Array(pCount * 3);
    const pVelocities = new Float32Array(pCount * 3);
    const pHome = builtObj.particleHomeCoords;
    pPositions.set(pHome);

    const pGeo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(pPositions, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    pGeo.setAttribute('position', posAttr);
    pGeo.setAttribute(
      'aColor',
      new THREE.BufferAttribute(builtObj.particleColors, 3)
    );
    pGeo.setAttribute(
      'aSize',
      new THREE.BufferAttribute(builtObj.particleSizes, 1)
    );

    const pUniforms = {
      uPixelRatio: { value: isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2) },
      uIntensity: { value: 1.0 },
    };

    const pMat = new THREE.ShaderMaterial({
      uniforms: pUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        varying vec3 vColor;
        uniform float uPixelRatio;
        uniform float uIntensity;
        void main() {
          vColor = aColor * uIntensity;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * 20.0 * uPixelRatio / max(0.6, -mv.z), 1.5, 18.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float glow = pow(1.0 - d * 2.0, 2.0);
          gl_FragColor = vec4(vColor, glow * 0.92);
        }
      `,
    });
    const particlePoints = new THREE.Points(pGeo, pMat);
    objectRoot.add(particlePoints);

    // Motion trails for particles during fast bursts/motion
    const trailPos = new Float32Array(pCount * 2 * 3);
    const trailCol = new Float32Array(pCount * 2 * 3);
    for (let i = 0; i < pCount; i++) {
      const i3 = i * 3;
      const i6 = i * 6;
      trailPos[i6] = pPositions[i3];
      trailPos[i6 + 1] = pPositions[i3 + 1];
      trailPos[i6 + 2] = pPositions[i3 + 2];
      trailPos[i6 + 3] = pPositions[i3];
      trailPos[i6 + 4] = pPositions[i3 + 1];
      trailPos[i6 + 5] = pPositions[i3 + 2];
      trailCol[i6] = builtObj.particleColors[i3] * 0.4;
      trailCol[i6 + 1] = builtObj.particleColors[i3 + 1] * 0.4;
      trailCol[i6 + 2] = builtObj.particleColors[i3 + 2] * 0.4;
      trailCol[i6 + 3] = builtObj.particleColors[i3];
      trailCol[i6 + 4] = builtObj.particleColors[i3 + 1];
      trailCol[i6 + 5] = builtObj.particleColors[i3 + 2];
    }
    const trailGeo = new THREE.BufferGeometry();
    const trailAttr = new THREE.BufferAttribute(trailPos, 3);
    trailAttr.setUsage(THREE.DynamicDrawUsage);
    trailGeo.setAttribute('position', trailAttr);
    trailGeo.setAttribute('color', new THREE.BufferAttribute(trailCol, 3));
    const trailMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const trailLines = new THREE.LineSegments(trailGeo, trailMat);
    objectRoot.add(trailLines);

    // Shockwave ring on explosion
    const shockMat = new THREE.MeshBasicMaterial({
      color: MOOD_COLORS[moodRef.current].accent,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const shockRing = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.05, 48),
      shockMat
    );
    scene.add(shockRing);

    // Two futuristic holographic wireframe hand rigs rendered around the 3D object
    const makeHoloHand = (colorHex: number) => {
      const grp = new THREE.Group();
      grp.visible = false;
      const jointPos = new Float32Array(21 * 3);
      const jointGeo = new THREE.BufferGeometry();
      jointGeo.setAttribute('position', new THREE.BufferAttribute(jointPos, 3));
      const jointMat = new THREE.PointsMaterial({
        color: colorHex,
        size: 0.08,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const joints = new THREE.Points(jointGeo, jointMat);

      const bonePos = new Float32Array(HAND_BONE_PAIRS.length * 2 * 3);
      const boneGeo = new THREE.BufferGeometry();
      boneGeo.setAttribute('position', new THREE.BufferAttribute(bonePos, 3));
      const boneMat = new THREE.LineBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const bones = new THREE.LineSegments(boneGeo, boneMat);
      grp.add(joints, bones);
      scene.add(grp);
      return { grp, jointPos, jointGeo, bonePos, boneGeo };
    };
    const holoLeft = makeHoloHand(0x22d3ee);
    const holoRight = makeHoloHand(0xa78bfa);

    // GPU postprocessing bloom ONLY on real hardware GPU
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    if (!isSoftwareGl) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        builtObj.bloomStrength,
        0.55,
        0.22
      );
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    }

    // Mouse / Touch hover fallback magnetic cursor when hands aren't active
    const pointerVec = new THREE.Vector3();
    let pointerActive = false;
    const onPointerMove = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      const nx = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ny = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
      pointerVec.set(nx * 2.4, ny * 1.7, 0.5);
      pointerActive = true;
    };
    const onPointerLeave = () => {
      pointerActive = false;
    };
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);

    // Physics state
    const targetScaleRef = { value: 1.0 };
    let currentScale = 1.0;
    const rotOffsetRef = { x: 0, y: 0 };
    let explodeProgress = explodedRef.current ? 1 : 0;
    let explosionImpulseTimer = 0;
    let shockAge = 99;
    let handBoost = 0;
    let lastUiHudSync = 0;
    let lastStateEmitted: ParticleGestureState = 'idle';

    const triggerExplosionBurst = () => {
      explosionImpulseTimer = 0.42;
      shockAge = 0;
      for (let i = 0; i < pCount; i++) {
        const i3 = i * 3;
        const px = pPositions[i3];
        const py = pPositions[i3 + 1];
        const pz = pPositions[i3 + 2];
        const len = Math.max(0.15, Math.hypot(px, py, pz));
        const speed = 5.5 + (i % 7) * 0.65;
        pVelocities[i3] += (px / len) * speed;
        pVelocities[i3 + 1] += (py / len) * speed;
        pVelocities[i3 + 2] += (pz / len) * speed;
      }
    };

    const resetImpulse = () => {
      targetScaleRef.value = 1.0;
      rotOffsetRef.x = 0;
      rotOffsetRef.y = 0;
      explosionImpulseTimer = 0;
      for (let i = 0; i < pCount; i++) {
        const i3 = i * 3;
        pPositions[i3] = pHome[i3];
        pPositions[i3 + 1] = pHome[i3 + 1];
        pPositions[i3 + 2] = pHome[i3 + 2];
        pVelocities[i3] = 0;
        pVelocities[i3 + 1] = 0;
        pVelocities[i3 + 2] = 0;
      }
      posAttr.needsUpdate = true;
    };

    sceneRefs.current = {
      camera,
      controls,
      defaultDistance: builtObj.defaultDistance,
      targetScaleRef,
      rotOffsetRef,
      resetImpulse,
      triggerExplosionBurst,
    };

    const onResize = () => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 300);
      const h = Math.max(container.clientHeight, 300);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (composer) composer.setSize(w, h);
    };
    const resizeObs = new ResizeObserver(onResize);
    resizeObs.observe(container);

    const projectHandTo3D = (hand: TrackedHandData): THREE.Vector3 => {
      const mx = (hand.mirroredX - 0.5) * 4.8;
      const my = (0.5 - hand.palmY) * 3.4;
      const mz = Math.max(-1.6, Math.min(1.6, -(hand.palmZ || 0) * 6));
      return new THREE.Vector3(mx, my, mz);
    };

    const updateHoloHand = (
      rig: ReturnType<typeof makeHoloHand>,
      hand: TrackedHandData | null
    ) => {
      if (!hand || !hand.landmarks || hand.landmarks.length < 21) {
        rig.grp.visible = false;
        return;
      }
      rig.grp.visible = true;
      for (let i = 0; i < 21; i++) {
        const lm = hand.landmarks[i];
        const mx = ((1 - lm.x) - 0.5) * 4.8;
        const my = (0.5 - lm.y) * 3.4;
        const mz = 0.85 - (lm.z ?? 0) * 4.5;
        rig.jointPos[i * 3] = mx;
        rig.jointPos[i * 3 + 1] = my;
        rig.jointPos[i * 3 + 2] = mz;
      }
      for (let b = 0; b < HAND_BONE_PAIRS.length; b++) {
        const [aIdx, bIdx] = HAND_BONE_PAIRS[b];
        const dst = b * 6;
        rig.bonePos[dst] = rig.jointPos[aIdx * 3];
        rig.bonePos[dst + 1] = rig.jointPos[aIdx * 3 + 1];
        rig.bonePos[dst + 2] = rig.jointPos[aIdx * 3 + 2];
        rig.bonePos[dst + 3] = rig.jointPos[bIdx * 3];
        rig.bonePos[dst + 4] = rig.jointPos[bIdx * 3 + 1];
        rig.bonePos[dst + 5] = rig.jointPos[bIdx * 3 + 2];
      }
      rig.jointGeo.attributes.position.needsUpdate = true;
      rig.boneGeo.attributes.position.needsUpdate = true;
    };

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let disposed = false;

    const animate = () => {
      if (disposed) return;
      rafId = window.requestAnimationFrame(animate);

      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      const moodTheme = MOOD_COLORS[moodRef.current];
      rimLight.color.setHex(moodTheme.key);
      coreLight.color.setHex(moodTheme.accent);
      shockMat.color.setHex(moodTheme.accent);

      // Evaluate Dual-Hand Gesture Inputs
      const dh = dualHandsRef.current;
      const handsFresh =
        gestureEnabledRef.current &&
        cameraActiveRef.current &&
        now - dh.timestamp < 750 &&
        dh.handsCount > 0;

      let leftHand: TrackedHandData | null = null;
      let rightHand: TrackedHandData | null = null;
      let singleHand: TrackedHandData | null = null;

      if (handsFresh) {
        for (const h of dh.hands) {
          if (h.handedness === 'Left' && !leftHand) leftHand = h;
          else if (h.handedness === 'Right' && !rightHand) rightHand = h;
        }
        // Fallback if handedness is Unknown
        if (!leftHand && !rightHand && dh.hands.length >= 1) {
          const sorted = [...dh.hands].sort((a, b) => a.mirroredX - b.mirroredX);
          leftHand = sorted[0] ?? null;
          rightHand = sorted[1] ?? null;
        } else if (dh.hands.length === 2 && (!leftHand || !rightHand)) {
          const sorted = [...dh.hands].sort((a, b) => a.mirroredX - b.mirroredX);
          leftHand = sorted[0] ?? null;
          rightHand = sorted[1] ?? null;
        }
        singleHand = leftHand ?? rightHand;
      }

      updateHoloHand(holoLeft, leftHand);
      updateHoloHand(holoRight, rightHand);

      let nextState: ParticleGestureState = 'idle';
      let attractorActive = false;
      const attractorPos = new THREE.Vector3();

      if (handsFresh && leftHand && rightHand) {
        const bothOpen = leftHand.isOpenPalm && rightHand.isOpenPalm;
        const bothFists = leftHand.isFist && rightHand.isFist;

        // 1. Open both fists -> Explosion burst!
        if (dh.prevBothFists && bothOpen) {
          nextState = 'explosion';
          triggerExplosionBurst();
          setExplodedCbRef.current(true);
          voiceEventRef.current?.('released');
        } else if (bothFists) {
          // 2. Close both fists -> Reconstruct original 3D object
          nextState = 'reconstruct_sphere';
          explosionImpulseTimer = 0;
          setExplodedCbRef.current(false);
          voiceEventRef.current?.('together');
        } else if (bothOpen) {
          // 3. Open both hands -> Activate & energy boost
          nextState = 'orbit_float';
        }

        dh.prevBothFists = bothFists;

        // 4. Move hands apart / together -> Expand / Compress
        if (dh.handDistance !== null) {
          const distDelta = dh.handDistance - dh.baselineDistance;
          if (dh.handDistance > 0.45 || distDelta > 0.08) {
            targetScaleRef.value = THREE.MathUtils.clamp(
              1.0 + (dh.handDistance - 0.36) * 2.1,
              1.0,
              1.68
            );
            if (nextState === 'orbit_float' || nextState === 'idle') {
              nextState = 'expand';
            }
          } else if (dh.handDistance < 0.23 || distDelta < -0.07) {
            targetScaleRef.value = THREE.MathUtils.clamp(
              0.52 + dh.handDistance * 1.4,
              0.52,
              0.92
            );
            if (nextState === 'orbit_float' || nextState === 'idle') {
              nextState = 'compress';
            }
          } else {
            targetScaleRef.value = THREE.MathUtils.lerp(targetScaleRef.value, 1.0, dt * 3);
          }
        }

        // 5. Rotate both hands -> Rotate the 3D object smoothly
        const dx = rightHand.mirroredX - leftHand.mirroredX;
        const dy = rightHand.palmY - leftHand.palmY;
        const angleNow = Math.atan2(dy, Math.max(0.05, Math.abs(dx)));
        if (dh.prevTwoHandAngle !== null) {
          const deltaAngle = normalizeAngleDelta(angleNow - dh.prevTwoHandAngle);
          if (Math.abs(deltaAngle) < 0.45) {
            rotOffsetRef.y += deltaAngle * 2.6;
          }
        }
        dh.prevTwoHandAngle = angleNow;
        handBoost = THREE.MathUtils.lerp(handBoost, bothOpen ? 1.0 : 0.45, dt * 4);
      } else if (handsFresh && singleHand) {
        // 6. Move one hand -> Magnetic particle force field + tilt control
        dh.prevBothFists = singleHand.isFist;
        dh.prevTwoHandAngle = null;
        nextState = 'magnetic_field';
        attractorActive = true;
        attractorPos.copy(projectHandTo3D(singleHand));
        rotOffsetRef.y += (singleHand.mirroredX - 0.5) * dt * 1.2;
        handBoost = THREE.MathUtils.lerp(handBoost, 0.55, dt * 4);
      } else {
        dh.prevBothFists = false;
        dh.prevTwoHandAngle = null;
        handBoost = THREE.MathUtils.lerp(handBoost, 0, dt * 2.5);
        if (pointerActive) {
          attractorActive = true;
          attractorPos.copy(pointerVec);
        }
      }

      if (explosionImpulseTimer > 0) {
        explosionImpulseTimer -= dt;
        nextState = 'explosion';
      }

      if (nextState !== lastStateEmitted) {
        lastStateEmitted = nextState;
        gestureChangeRef.current?.(nextState);
      }
      if (now - lastUiHudSync > 140) {
        lastUiHudSync = now;
        setGestureHud((prev) =>
          prev.handsCount === (handsFresh ? dh.handsCount : 0) &&
          prev.state === nextState
            ? prev
            : { handsCount: handsFresh ? dh.handsCount : 0, state: nextState }
        );
      }

      // Smoothly animate scale, rotation, and exploded parts
      currentScale = THREE.MathUtils.lerp(currentScale, targetScaleRef.value, dt * 6);
      objectRoot.scale.setScalar(currentScale);

      if (autoRotateRef.current && !handsFresh) {
        rotOffsetRef.y += dt * 0.28;
      }
      objectRoot.rotation.y = THREE.MathUtils.lerp(
        objectRoot.rotation.y,
        rotOffsetRef.y,
        dt * 7
      );
      objectRoot.rotation.x = THREE.MathUtils.lerp(
        objectRoot.rotation.x,
        rotOffsetRef.x,
        dt * 7
      );

      const targetExplode = explodedRef.current || explosionImpulseTimer > 0 ? 1 : 0;
      explodeProgress = THREE.MathUtils.lerp(explodeProgress, targetExplode, dt * 4.5);
      for (const part of builtObj.explodableParts) {
        part.obj.position
          .copy(part.basePos)
          .addScaledVector(part.explodeOffset, explodeProgress * 1.45);
      }

      // Update object procedural animation
      builtObj.updateAnimation(elapsed, dt, handBoost);

      // Update particle physics & trails
      const springK =
        nextState === 'reconstruct_sphere' ? 14.5 : explodedRef.current ? 1.8 : 6.4;
      const damping = nextState === 'reconstruct_sphere' ? 0.82 : 0.91;
      const explodeMult = explodedRef.current ? 1.75 : 1.0;

      for (let i = 0; i < pCount; i++) {
        const i3 = i * 3;
        const hx = pHome[i3] * explodeMult;
        const hy = pHome[i3 + 1] * explodeMult;
        const hz = pHome[i3 + 2] * explodeMult;

        let vx = pVelocities[i3];
        let vy = pVelocities[i3 + 1];
        let vz = pVelocities[i3 + 2];

        const px = pPositions[i3];
        const py = pPositions[i3 + 1];
        const pz = pPositions[i3 + 2];

        // Spring back toward home coordinate (weakened during explosion)
        if (explosionImpulseTimer <= 0) {
          vx += (hx - px) * springK * dt;
          vy += (hy - py) * springK * dt;
          vz += (hz - pz) * springK * dt;
        }

        // Subtle organic orbital swirl when active
        if (nextState === 'orbit_float' || handBoost > 0.2) {
          vx += -pz * 0.65 * dt;
          vz += px * 0.65 * dt;
        }

        // Localized magnetic force field around single hand or cursor
        if (attractorActive) {
          const dx = attractorPos.x - px;
          const dy = attractorPos.y - py;
          const dz = attractorPos.z - pz;
          const distSq = dx * dx + dy * dy + dz * dz;
          if (distSq < 4.4 && distSq > 0.02) {
            const force = (1.0 - distSq / 4.4) * (handsFresh ? 9.5 : 4.0) * dt;
            vx += dx * force - dy * force * 0.35;
            vy += dy * force + dx * force * 0.35;
            vz += dz * force;
          }
        }

        vx *= damping;
        vy *= damping;
        vz *= damping;

        const nx = px + vx * dt;
        const ny = py + vy * dt;
        const nz = pz + vz * dt;

        pVelocities[i3] = vx;
        pVelocities[i3 + 1] = vy;
        pVelocities[i3 + 2] = vz;

        pPositions[i3] = nx;
        pPositions[i3 + 1] = ny;
        pPositions[i3 + 2] = nz;

        const i6 = i * 6;
        trailPos[i6] = nx;
        trailPos[i6 + 1] = ny;
        trailPos[i6 + 2] = nz;
        trailPos[i6 + 3] = nx - vx * 0.04;
        trailPos[i6 + 4] = ny - vy * 0.04;
        trailPos[i6 + 5] = nz - vz * 0.04;
      }
      posAttr.needsUpdate = true;
      trailAttr.needsUpdate = true;
      pUniforms.uIntensity.value = 1.0 + handBoost * 0.55;

      // Update shockwave ring animation
      if (shockAge < 1.1) {
        shockAge += dt;
        const s = 0.6 + shockAge * 5.2;
        shockRing.scale.set(s, s, 1);
        shockMat.opacity = Math.max(0, 0.72 * (1 - shockAge / 1.1));
      } else {
        shockMat.opacity = 0;
      }

      controls.update();
      if (composer) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      sceneRefs.current = null;
      controls.dispose();
      for (const d of builtObj.disposables) d.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      floorTex.dispose();
      bgStarGeo.dispose();
      bgStarMat.dispose();
      pGeo.dispose();
      pMat.dispose();
      trailGeo.dispose();
      trailMat.dispose();
      shockRing.geometry.dispose();
      shockMat.dispose();
      holoLeft.jointGeo.dispose();
      holoLeft.boneGeo.dispose();
      holoRight.jointGeo.dispose();
      holoRight.boneGeo.dispose();
      if (composer) composer.dispose();
      renderer.dispose();
    };
  }, [studioView, modelPreset]);

  const handleOpenDesign = (id: ThreeDModelPreset) => {
    onSelectModel(id);
    onSetExploded(false);
    setStudioView('viewer');
  };

  const handleStepPreset = (dir: -1 | 1) => {
    const idx = THREE_D_GALLERY_ITEMS.findIndex((i) => i.id === modelPreset);
    const nextIdx =
      (Math.max(0, idx) + dir + THREE_D_GALLERY_ITEMS.length) %
      THREE_D_GALLERY_ITEMS.length;
    onSelectModel(THREE_D_GALLERY_ITEMS[nextIdx].id);
    onSetExploded(false);
  };

  const handleZoom = (factor: number) => {
    const sr = sceneRefs.current;
    if (!sr) return;
    const offset = sr.camera.position.clone().sub(sr.controls.target);
    const nextLen = THREE.MathUtils.clamp(
      offset.length() * factor,
      sr.controls.minDistance,
      sr.controls.maxDistance
    );
    offset.setLength(nextLen);
    sr.camera.position.copy(sr.controls.target).add(offset);
    sr.controls.update();
  };

  const handleResetView = () => {
    onSetExploded(false);
    const sr = sceneRefs.current;
    if (!sr) return;
    sr.resetImpulse();
    sr.camera.position.set(0, 1.35, sr.defaultDistance);
    sr.controls.target.set(0, 0, 0);
    sr.controls.update();
  };

  const handleToggleExplodeOrBurst = () => {
    if (!exploded) {
      sceneRefs.current?.triggerExplosionBurst();
    }
    onToggleExploded();
  };

  const gestureBadge = GESTURE_BADGES[gestureHud.state];

  // Clear right sidebar when sidebar is expanded on tablet/desktop
  const rightSidebarClearance = !isFullscreen && !sidebarCollapsed ? 'md:pr-[248px]' : '';

  return (
    <div
      ref={stageRootRef}
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 h-[100dvh] w-full overflow-hidden bg-[#040712]'
          : 'relative h-full w-full overflow-hidden bg-[#040712]'
      }
      data-testid="three-d-studio-root"
    >
      {studioView === 'gallery' ? (
        /* ───────────────── 3D DESIGN GALLERY VIEW ───────────────── */
        <div
          className={`flex h-full w-full flex-col overflow-y-auto px-4 pt-16 pb-28 sm:px-8 sm:pt-20 ${rightSidebarClearance}`}
          data-testid="three-d-gallery-view"
        >
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
            {/* Gallery Header Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#080d1d]/92 px-4 py-3.5 shadow-xl">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onBackToAvatar}
                  aria-label="Back to MYRA Avatar"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/12 hover:text-white"
                >
                  <ArrowLeft className="h-4 w-4 text-cyan-300" />
                  <span>Back</span>
                </button>
                <button
                  type="button"
                  onClick={onBackToAvatar}
                  aria-label="Home (MYRA)"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/12 hover:text-white"
                >
                  <Home className="h-4 w-4 text-violet-300" />
                  <span className="hidden sm:inline">Home</span>
                </button>
                <div>
                  <h1 className="flex items-center gap-2 text-base font-semibold tracking-tight text-white sm:text-lg">
                    <Sparkles className="h-4 w-4 text-cyan-300" />
                    <span>3D Design Gallery</span>
                  </h1>
                  <p className="text-[11px] text-slate-400">
                    Select any interactive 3D object · Dual-hand gesture ready
                  </p>
                </div>
              </div>

              {/* Search Input */}
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search 14 3D designs..."
                  aria-label="Search 3D designs"
                  className="w-full rounded-xl border border-white/12 bg-slate-950/90 py-2 pr-8 pl-9 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-cyan-400/50"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Category Filters */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                className="flex flex-wrap items-center gap-2"
                role="tablist"
                aria-label="3D design categories"
              >
                {THREE_D_GALLERY_CATEGORIES.map((cat) => {
                  const active = categoryFilter === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setCategoryFilter(cat.id)}
                      className={`rounded-xl border px-3.5 py-1.5 text-xs font-medium transition ${
                        active
                          ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200 shadow-sm'
                          : 'border-white/10 bg-[#090e20]/85 text-slate-300 hover:border-white/20 hover:text-white'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              <span className="text-xs text-slate-400">
                Showing {filteredItems.length} of {THREE_D_GALLERY_ITEMS.length}
              </span>
            </div>

            {/* 14-Object Responsive Thumbnail Grid */}
            {filteredItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-white/10 bg-[#080d1d]/80 px-6 py-16 text-center">
                <p className="text-sm font-medium text-slate-200">
                  No 3D designs matched &ldquo;{searchQuery}&rdquo;
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setCategoryFilter('all');
                  }}
                  className="mt-3 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-4 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25"
                >
                  Show All 14 Designs
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {filteredItems.map((item) => {
                  const thumbUrl = thumbnails.get(item.id) || '';
                  const isSelected = item.id === modelPreset;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleOpenDesign(item.id)}
                      data-testid={`gallery-card-${item.id}`}
                      className={`group flex flex-col overflow-hidden rounded-2xl border text-left transition duration-200 hover:-translate-y-0.5 ${
                        isSelected
                          ? 'border-cyan-400/60 bg-[#0d152e] shadow-lg shadow-cyan-500/15'
                          : 'border-white/10 bg-[#090e20]/95 hover:border-cyan-400/40 hover:bg-[#0d152b]'
                      }`}
                    >
                      <div className="relative aspect-[5/3] w-full overflow-hidden bg-[#04060e]">
                        {thumbUrl && (
                          <img
                            src={thumbUrl}
                            alt={`${item.title} 3D design preview`}
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                          />
                        )}
                        <span className="absolute top-2.5 right-2.5 rounded-lg border border-white/15 bg-slate-950/85 px-2 py-0.5 text-[10px] font-medium text-slate-200">
                          {item.categoryLabel}
                        </span>
                      </div>
                      <div className="flex flex-1 flex-col justify-between gap-1 p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-white group-hover:text-cyan-200">
                            {item.title}
                          </span>
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: item.accentHex }}
                          />
                        </div>
                        <p className="line-clamp-1 text-xs text-slate-400">
                          {item.subtitle}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ───────────────── INTERACTIVE 3D OBJECT VIEWER ───────────────── */
        <>
          <div
            ref={mountRef}
            className="h-full w-full"
            data-testid="three-d-viewer-canvas-host"
          />

          {/* Top Viewer Bar */}
          <div
            className={`pointer-events-none absolute top-14 right-3 left-3 z-20 flex flex-wrap items-center justify-between gap-2 sm:top-16 sm:right-6 sm:left-6 ${rightSidebarClearance}`}
          >
            <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-2xl border border-white/12 bg-[#080d1d]/90 px-3 py-2 shadow-xl">
              <button
                type="button"
                onClick={() => setStudioView('gallery')}
                aria-label="Back to 3D Gallery"
                data-testid="viewer-back-gallery"
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/12 hover:text-white"
              >
                <Grid className="h-3.5 w-3.5 text-cyan-300" />
                <span>Gallery</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (isFullscreen) {
                    void handleToggleFullscreen();
                  }
                  onBackToAvatar();
                }}
                aria-label="Home (MYRA Avatar)"
                data-testid="viewer-home-btn"
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/12 hover:text-white"
              >
                <Home className="h-3.5 w-3.5 text-violet-300" />
                <span className="hidden sm:inline">Home</span>
              </button>
              <div className="mx-1 h-4 w-px bg-white/10" aria-hidden="true" />
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: activeItemMeta.accentHex }}
                />
                <span
                  className="text-xs font-semibold text-white sm:text-sm"
                  data-testid="viewer-active-title"
                >
                  {activeItemMeta.title}
                </span>
                <span className="hidden rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-300 sm:inline">
                  {activeItemMeta.categoryLabel}
                </span>
              </div>
            </div>

            {/* Dual-hand live state readout */}
            <div className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-white/12 bg-[#080d1d]/90 px-3 py-2 text-xs shadow-xl">
              <Hand className="h-3.5 w-3.5 text-cyan-300" />
              <span className={`font-medium ${gestureBadge.color}`}>
                {gestureHud.handsCount > 0
                  ? `${gestureHud.handsCount} Hand${gestureHud.handsCount > 1 ? 's' : ''} · `
                  : ''}
                {gestureBadge.label}
              </span>
            </div>
          </div>

          {/* Bottom Viewer Controls Dock (cleared cleanly above voice dock) */}
          <div
            className={`pointer-events-none fixed right-3 left-3 z-30 flex justify-center sm:right-6 sm:left-6 ${
              isFullscreen ? 'bottom-6' : 'bottom-[152px] sm:bottom-[132px]'
            } ${rightSidebarClearance}`}
          >
            <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-white/12 bg-[#080d1d]/92 px-3 py-2 shadow-2xl">
              <button
                type="button"
                onClick={() => handleStepPreset(-1)}
                aria-label="Previous 3D object"
                className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-white/12"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Prev</span>
              </button>
              <button
                type="button"
                onClick={() => handleStepPreset(1)}
                aria-label="Next 3D object"
                className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-white/12"
              >
                <span className="hidden sm:inline">Next</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>

              <span className="mx-0.5 h-4 w-px bg-white/10" aria-hidden="true" />

              <button
                type="button"
                onClick={onToggleAutoRotate}
                aria-label="Toggle 3D object rotation"
                aria-pressed={autoRotate}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
                  autoRotate
                    ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200'
                    : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/12'
                }`}
              >
                <Orbit className="h-3.5 w-3.5" />
                <span>Spin</span>
              </button>

              <button
                type="button"
                onClick={() => handleZoom(0.82)}
                aria-label="Zoom In 3D object"
                className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-white/12"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleZoom(1.22)}
                aria-label="Zoom Out 3D object"
                className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-white/12"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={handleToggleExplodeOrBurst}
                aria-label={exploded ? 'Reconstruct 3D object' : 'Explode 3D object'}
                aria-pressed={exploded}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
                  exploded
                    ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                    : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/12'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{exploded ? 'Reconstruct' : 'Explode'}</span>
              </button>

              <button
                type="button"
                onClick={handleResetView}
                aria-label="Reset 3D object view"
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-white/12"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Reset</span>
              </button>

              <button
                type="button"
                onClick={() => void handleToggleFullscreen()}
                aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
                  isFullscreen
                    ? 'border-violet-400/50 bg-violet-500/20 text-violet-200'
                    : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/12'
                }`}
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Expand className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">
                  {isFullscreen ? 'Exit' : 'Fullscreen'}
                </span>
              </button>

              <span className="mx-0.5 h-4 w-px bg-white/10" aria-hidden="true" />

              <button
                type="button"
                onClick={onToggleCamera}
                aria-label={cameraActive ? 'Turn Camera Off' : 'Turn Camera On'}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
                  cameraStatus === 'active'
                    ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                    : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/12'
                }`}
              >
                <Camera className="h-3.5 w-3.5" />
                <span>{cameraActive ? 'Cam ON' : 'Cam'}</span>
              </button>

              <button
                type="button"
                onClick={onToggleHandControl}
                aria-label="Toggle two-hand gesture control"
                aria-pressed={gestureEnabled}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
                  gestureEnabled
                    ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200'
                    : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/12'
                }`}
              >
                <Hand className="h-3.5 w-3.5" />
                <span>{gestureEnabled ? 'Hands ON' : 'Hands'}</span>
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
