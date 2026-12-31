import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Box,
  Camera,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eye,
  EyeOff,
  FolderPlus,
  Image as ImageIcon,
  Layers,
  Plus,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { AGENT_REGISTRY, type AgentId } from '../../types/agents';
import { agentWorkspaceStore } from '../../services/AgentWorkspaceStore';
import type {
  StudioCameraPreset,
  StudioLightingPreset,
  StudioMaterialPreset,
  StudioObjectKind,
  StudioProject3D,
  StudioSceneObject,
  Workspace3DStudioState,
} from '../../types/agentWorkspace';

interface AgentThreeDStudioProps {
  agentId: AgentId;
  studio: Workspace3DStudioState;
  onChangeStudio: (next: Workspace3DStudioState) => void;
}

const OBJECT_CATALOG: Array<{ kind: StudioObjectKind; label: string; group: 'Composite' | 'Primitive' }> = [
  { kind: 'holo_drone', label: 'Recon Drone', group: 'Composite' },
  { kind: 'arc_core', label: 'Arc Core', group: 'Composite' },
  { kind: 'crystal_spire', label: 'Crystal Spire', group: 'Composite' },
  { kind: 'command_podium', label: 'Display Podium', group: 'Composite' },
  { kind: 'mecha_head', label: 'Mecha Head', group: 'Composite' },
  { kind: 'box', label: 'Cube', group: 'Primitive' },
  { kind: 'sphere', label: 'Sphere', group: 'Primitive' },
  { kind: 'cylinder', label: 'Cylinder', group: 'Primitive' },
  { kind: 'torus', label: 'Torus Ring', group: 'Primitive' },
  { kind: 'cone', label: 'Cone', group: 'Primitive' },
];

const LIGHTING_PRESETS: Record<
  StudioLightingPreset,
  { label: string; bg: string; fog: string; key: number; keyInt: number; hemiSky: number; hemiGnd: number; rim: number; exposure: number }
> = {
  studio_warm: { label: 'Studio Warm', bg: '#101522', fog: '#101522', key: 0xffe6cc, keyInt: 2.8, hemiSky: 0xaad4ff, hemiGnd: 0x262938, rim: 0x9b7dff, exposure: 1.08 },
  neon_cyber: { label: 'Neon Cyan', bg: '#071524', fog: '#071524', key: 0xdff6ff, keyInt: 2.7, hemiSky: 0x67e8f9, hemiGnd: 0x0b1a2e, rim: 0x38bdf8, exposure: 1.1 },
  golden_holo: { label: 'Golden Lab', bg: '#14100a', fog: '#14100a', key: 0xffdfab, keyInt: 3.1, hemiSky: 0xfde68a, hemiGnd: 0x231a10, rim: 0xf59e0b, exposure: 1.08 },
  crimson_forge: { label: 'Crimson Forge', bg: '#14080b', fog: '#14080b', key: 0xffe1dc, keyInt: 2.9, hemiSky: 0xf87171, hemiGnd: 0x1d0b10, rim: 0xef4444, exposure: 1.08 },
  void_purple: { label: 'Void Purple', bg: '#0a0514', fog: '#0a0514', key: 0xf3e8ff, keyInt: 2.8, hemiSky: 0xc084fc, hemiGnd: 0x160b26, rim: 0xa855f7, exposure: 1.12 },
};

const MATERIAL_PRESETS: Record<StudioMaterialPreset, { label: string; roughness: number; metalness: number; emissiveIntensity: number; wireframe: boolean }> = {
  polished_metal: { label: 'Polished Metal', roughness: 0.16, metalness: 0.92, emissiveIntensity: 0.12, wireframe: false },
  anodized: { label: 'Anodized Alloy', roughness: 0.42, metalness: 0.68, emissiveIntensity: 0.1, wireframe: false },
  ceramic_matte: { label: 'Matte Ceramic', roughness: 0.78, metalness: 0.08, emissiveIntensity: 0.0, wireframe: false },
  emissive_core: { label: 'Emissive Core', roughness: 0.2, metalness: 0.25, emissiveIntensity: 0.95, wireframe: false },
  holo_glass: { label: 'Holo Wire', roughness: 0.1, metalness: 0.4, emissiveIntensity: 0.5, wireframe: true },
};

const CAMERA_PRESETS: Record<StudioCameraPreset, { label: string; pos: [number, number, number]; target: [number, number, number] }> = {
  hero: { label: 'Hero 3/4', pos: [3.8, 2.5, 4.4], target: [0, 1.0, 0] },
  front: { label: 'Front', pos: [0, 1.5, 5.2], target: [0, 1.0, 0] },
  side: { label: 'Side', pos: [5.2, 1.6, 0], target: [0, 1.0, 0] },
  top: { label: 'Top', pos: [0, 5.8, 0.8], target: [0, 0.5, 0] },
  closeup: { label: 'Closeup', pos: [2.0, 1.6, 2.2], target: [0, 1.15, 0] },
};

function makeContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 12, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(0,0,0,0.68)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.22)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildCompositeObject(spec: StudioSceneObject, castShadows: boolean): THREE.Group {
  const group = new THREE.Group();
  group.name = spec.id;
  group.userData.objectId = spec.id;

  const mainMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.color),
    roughness: spec.roughness,
    metalness: spec.metalness,
    emissive: new THREE.Color(spec.emissive || spec.color),
    emissiveIntensity: spec.emissiveIntensity,
    wireframe: spec.wireframe,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#27303f'),
    roughness: 0.36,
    metalness: 0.82,
    wireframe: spec.wireframe,
  });

  const glowMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.emissive || spec.color),
    roughness: 0.15,
    metalness: 0.1,
    emissive: new THREE.Color(spec.emissive || spec.color),
    emissiveIntensity: Math.max(0.45, spec.emissiveIntensity + 0.35),
    wireframe: spec.wireframe,
  });

  const addPart = (mesh: THREE.Mesh, y = 0, x = 0, z = 0) => {
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadows;
    mesh.receiveShadow = castShadows;
    mesh.userData.objectId = spec.id;
    group.add(mesh);
    return mesh;
  };

  switch (spec.kind) {
    case 'command_podium': {
      addPart(new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.56, 0.16, 40), trimMat), 0.08);
      addPart(new THREE.Mesh(new THREE.CylinderGeometry(1.16, 1.28, 0.22, 40), mainMat), 0.27);
      addPart(new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.12, 0.08, 40), trimMat), 0.42);
      const trimRing = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.025, 16, 64), glowMat);
      trimRing.rotation.x = Math.PI / 2;
      addPart(trimRing, 0.38);
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.26, 0.26), trimMat);
        fin.rotation.y = -ang;
        addPart(fin, 0.22, Math.cos(ang) * 1.28, Math.sin(ang) * 1.28);
      }
      break;
    }
    case 'arc_core': {
      addPart(new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 0.12, 32), trimMat), 0.06);
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 2), glowMat);
      addPart(core, 0.92);
      const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.045, 20, 48), mainMat);
      addPart(innerRing, 0.92);
      const outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.055, 20, 64), trimMat);
      outerRing.rotation.x = Math.PI / 2.2;
      addPart(outerRing, 0.92);
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const coil = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.14), mainMat);
        coil.rotation.z = ang + Math.PI / 2;
        addPart(coil, 0.92 + Math.sin(ang) * 0.56, Math.cos(ang) * 0.56, 0);
      }
      addPart(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.18, 0.45, 16), trimMat), 0.34);
      break;
    }
    case 'holo_drone': {
      const hull = new THREE.Mesh(new THREE.SphereGeometry(0.42, 32, 24), mainMat);
      hull.scale.set(1.2, 0.72, 1.35);
      addPart(hull, 0.95);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.14, 24, 16), glowMat);
      addPart(eye, 0.96, 0, 0.48);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.03, 14, 32), trimMat);
      addPart(collar, 0.96, 0, 0.46);
      const wingPositions: Array<[number, number]> = [
        [-0.78, 0.36],
        [0.78, 0.36],
        [-0.78, -0.38],
        [0.78, -0.38],
      ];
      wingPositions.forEach(([wx, wz]) => {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.07, 0.1), trimMat);
        arm.rotation.y = wx > 0 ? (wz > 0 ? -0.35 : 0.35) : wz > 0 ? 0.35 : -0.35;
        addPart(arm, 0.95, wx * 0.55, wz * 0.55);
        const shroud = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.035, 12, 32), trimMat);
        shroud.rotation.x = Math.PI / 2;
        addPart(shroud, 0.98, wx, wz);
        const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.025, 24), glowMat);
        addPart(rotor, 0.98, wx, wz);
      });
      break;
    }
    case 'crystal_spire': {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.64, 0.22, 8), trimMat);
      addPart(base, 0.11);
      const mainSpire = new THREE.Mesh(new THREE.OctahedronGeometry(0.44, 0), mainMat);
      mainSpire.scale.set(0.86, 2.35, 0.86);
      addPart(mainSpire, 1.05);
      const shards: Array<[number, number, number, number]> = [
        [0.42, 0.58, 0.14, -0.26],
        [-0.4, 0.52, -0.18, 0.28],
        [0.12, 0.48, -0.42, 0.22],
        [-0.14, 0.45, 0.4, -0.2],
      ];
      shards.forEach(([sx, sy, sz, tilt]) => {
        const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.19, 0), glowMat);
        shard.scale.set(0.7, 2.0, 0.7);
        shard.rotation.z = tilt;
        shard.rotation.x = tilt * 0.5;
        addPart(shard, sy, sx, sz);
      });
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.025, 16, 48), glowMat);
      halo.rotation.x = Math.PI / 2.6;
      addPart(halo, 1.08);
      break;
    }
    case 'mecha_head': {
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.34, 16), trimMat);
      addPart(neck, 0.17);
      const skull = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.94, 0.92), trimMat);
      addPart(skull, 0.82);
      const crest = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.42, 0.98), mainMat);
      addPart(crest, 1.15, 0, 0.04);
      const faceplate = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.52, 0.18), mainMat);
      addPart(faceplate, 0.72, 0, 0.46);
      const visorL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.12), glowMat);
      visorL.rotation.z = -0.18;
      addPart(visorL, 0.86, -0.2, 0.52);
      const visorR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.12), glowMat);
      visorR.rotation.z = 0.18;
      addPart(visorR, 0.86, 0.2, 0.52);
      const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.2, 0.24), trimMat);
      addPart(jaw, 0.42, 0, 0.44);
      const earL = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.16, 16), mainMat);
      earL.rotation.z = Math.PI / 2;
      addPart(earL, 0.84, -0.5, 0);
      const earR = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.16, 16), mainMat);
      earR.rotation.z = Math.PI / 2;
      addPart(earR, 0.84, 0.5, 0);
      break;
    }
    case 'sphere':
      addPart(new THREE.Mesh(new THREE.SphereGeometry(0.56, 36, 28), mainMat), 0.56);
      break;
    case 'cylinder':
      addPart(new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.0, 32), mainMat), 0.5);
      break;
    case 'torus':
      addPart(new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.032, 20, 72), mainMat), 0.12);
      break;
    case 'cone':
      addPart(new THREE.Mesh(new THREE.ConeGeometry(0.52, 1.15, 28), mainMat), 0.575);
      break;
    case 'box':
    default:
      addPart(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), mainMat), 0.45);
      break;
  }

  group.position.set(spec.position[0], spec.position[1], spec.position[2]);
  group.rotation.set(spec.rotation[0], spec.rotation[1], spec.rotation[2]);
  group.scale.set(spec.scale[0], spec.scale[1], spec.scale[2]);
  group.visible = spec.visible;
  return group;
}

export const AgentThreeDStudio: React.FC<AgentThreeDStudioProps> = ({
  agentId,
  studio,
  onChangeStudio,
}) => {
  const agent = AGENT_REGISTRY[agentId];
  const accent = agent.theme.accentHex;

  const activeProject = useMemo(
    () => studio.projects.find((p) => p.id === studio.activeProjectId) || studio.projects[0],
    [studio.projects, studio.activeProjectId]
  );

  const [selectedId, setSelectedId] = useState<string | null>(
    activeProject?.objects[1]?.id || activeProject?.objects[0]?.id || null
  );
  const [dockOpen, setDockOpen] = useState(true);
  const [dockTab, setDockTab] = useState<'scene' | 'add' | 'inspect' | 'lighting' | 'projects'>('inspect');
  const [newProjectName, setNewProjectName] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [isGlReady, setIsGlReady] = useState(false);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sceneCtxRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    objectsRoot: THREE.Group;
    grid: THREE.GridHelper;
    shadowPlane: THREE.Mesh;
    keyLight: THREE.DirectionalLight;
    hemiLight: THREE.HemisphereLight;
    rimLight: THREE.DirectionalLight;
    isSoftwareGl: boolean;
    requestRender: () => void;
    moveCameraTo: (preset: StudioCameraPreset) => void;
    dispose: () => void;
  } | null>(null);

  const selectedObj = useMemo(
    () => activeProject?.objects.find((o) => o.id === selectedId) || null,
    [activeProject, selectedId]
  );

  useEffect(() => {
    if (!activeProject) return;
    if (selectedId && !activeProject.objects.some((o) => o.id === selectedId)) {
      setSelectedId(activeProject.objects[0]?.id || null);
    }
  }, [activeProject, selectedId]);

  const updateActiveProject = (updater: (proj: StudioProject3D) => StudioProject3D) => {
    if (!activeProject) return;
    const nextProjects = studio.projects.map((p) =>
      p.id === activeProject.id ? { ...updater(p), updatedAt: Date.now() } : p
    );
    onChangeStudio({ ...studio, projects: nextProjects });
  };

  const updateSelectedObject = (patch: Partial<StudioSceneObject>) => {
    if (!selectedId) return;
    updateActiveProject((proj) => ({
      ...proj,
      objects: proj.objects.map((o) => (o.id === selectedId ? { ...o, ...patch } : o)),
    }));
  };

  // Initialize Three.js WebGL scene once on mount
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const testCanvas = document.createElement('canvas');
    const gl =
      testCanvas.getContext('webgl2') ||
      testCanvas.getContext('webgl') ||
      (testCanvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
    const debugInfo = gl?.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = debugInfo ? String(gl?.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '') : '';
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#101522');
    scene.fog = new THREE.Fog('#101522', 9, 24);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 80);
    camera.position.set(3.8, 2.5, 4.4);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.0, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 1.2;
    controls.maxDistance = 18;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.update();

    const hemiLight = new THREE.HemisphereLight(0xaad4ff, 0x262938, 0.72);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffe6cc, 2.8);
    keyLight.position.set(4.5, 6.8, 5.2);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 20;
    keyLight.shadow.camera.left = -5;
    keyLight.shadow.camera.right = 5;
    keyLight.shadow.camera.top = 5;
    keyLight.shadow.camera.bottom = -5;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x9b7dff, 1.0);
    rimLight.position.set(-4.5, 3.2, -4.8);
    scene.add(rimLight);

    const grid = new THREE.GridHelper(14, 14, 0x475569, 0x1e293b);
    grid.position.y = 0.002;
    scene.add(grid);

    const shadowTex = makeContactShadowTexture();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 5.6),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.004;
    scene.add(shadowPlane);

    const objectsRoot = new THREE.Group();
    scene.add(objectsRoot);

    let rafId = 0;
    let disposed = false;
    let cameraAnim: { start: number; fromPos: THREE.Vector3; toPos: THREE.Vector3; fromTgt: THREE.Vector3; toTgt: THREE.Vector3 } | null = null;

    const renderFrame = () => {
      rafId = 0;
      if (disposed) return;

      if (cameraAnim) {
        const elapsed = (performance.now() - cameraAnim.start) / 380;
        const t = Math.min(1, elapsed);
        const ease = 1 - Math.pow(1 - t, 3);
        camera.position.lerpVectors(cameraAnim.fromPos, cameraAnim.toPos, ease);
        controls.target.lerpVectors(cameraAnim.fromTgt, cameraAnim.toTgt, ease);
        controls.update();
        if (t >= 1) {
          cameraAnim = null;
        } else {
          requestRender();
        }
      } else if (controls.enableDamping) {
        controls.update();
      }

      renderer.render(scene, camera);
    };

    const requestRender = () => {
      if (disposed || rafId) return;
      rafId = window.requestAnimationFrame(renderFrame);
    };

    controls.addEventListener('change', requestRender);

    // Raycast click-to-select objects inside the 3D scene
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const handlePointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };
    const handlePointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(objectsRoot.children, true);
      if (hits.length > 0) {
        const oid = hits[0].object.userData.objectId as string | undefined;
        if (oid) {
          setSelectedId(oid);
          setDockTab('inspect');
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    const resizeObs = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(Math.floor(entry.contentRect.width), 200);
      const h = Math.max(Math.floor(entry.contentRect.height), 180);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObs.observe(container);

    const moveCameraTo = (preset: StudioCameraPreset) => {
      const cfg = CAMERA_PRESETS[preset];
      const toPos = new THREE.Vector3(...cfg.pos);
      const toTgt = new THREE.Vector3(...cfg.target);
      if (isSoftwareGl) {
        camera.position.copy(toPos);
        controls.target.copy(toTgt);
        controls.update();
        requestRender();
      } else {
        cameraAnim = {
          start: performance.now(),
          fromPos: camera.position.clone(),
          toPos,
          fromTgt: controls.target.clone(),
          toTgt,
        };
        requestRender();
      }
    };

    sceneCtxRef.current = {
      renderer,
      scene,
      camera,
      controls,
      objectsRoot,
      grid,
      shadowPlane,
      keyLight,
      hemiLight,
      rimLight,
      isSoftwareGl,
      requestRender,
      moveCameraTo,
      dispose: () => {
        disposed = true;
        if (rafId) window.cancelAnimationFrame(rafId);
        resizeObs.disconnect();
        controls.removeEventListener('change', requestRender);
        renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
        renderer.domElement.removeEventListener('pointerup', handlePointerUp);
        controls.dispose();
        envTarget.dispose();
        shadowTex.dispose();
        objectsRoot.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry?.dispose();
            if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
            else obj.material?.dispose();
          }
        });
        renderer.dispose();
      },
    };

    setIsGlReady(true);
    requestRender();

    return () => {
      sceneCtxRef.current?.dispose();
      sceneCtxRef.current = null;
      setIsGlReady(false);
    };
  }, []);

  // Rebuild objects and lighting whenever activeProject changes
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx || !activeProject) return;

    const lp = LIGHTING_PRESETS[activeProject.lightingPreset] || LIGHTING_PRESETS.studio_warm;
    const bgHex = activeProject.backgroundHex || lp.bg;
    ctx.scene.background = new THREE.Color(bgHex);
    if (ctx.scene.fog instanceof THREE.Fog) {
      ctx.scene.fog.color = new THREE.Color(bgHex);
    }
    ctx.keyLight.color.setHex(lp.key);
    ctx.keyLight.intensity = lp.keyInt;
    ctx.hemiLight.color.setHex(lp.hemiSky);
    ctx.hemiLight.groundColor.setHex(lp.hemiGnd);
    ctx.rimLight.color.setHex(lp.rim);
    ctx.renderer.toneMappingExposure = lp.exposure;
    ctx.grid.visible = activeProject.gridVisible;
    ctx.shadowPlane.visible = activeProject.contactShadow;

    // Clear old meshes & dispose geometries/materials cleanly
    while (ctx.objectsRoot.children.length > 0) {
      const child = ctx.objectsRoot.children[0];
      ctx.objectsRoot.remove(child);
      child.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          node.geometry?.dispose();
          if (Array.isArray(node.material)) node.material.forEach((m) => m.dispose());
          else node.material?.dispose();
        }
      });
    }

    for (const spec of activeProject.objects) {
      const group = buildCompositeObject(spec, !ctx.isSoftwareGl);
      ctx.objectsRoot.add(group);
    }

    ctx.requestRender();
  }, [activeProject, isGlReady]);

  const handleAddObject = (kind: StudioObjectKind, label: string) => {
    const id = `${agentId}-obj-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const offset = ((activeProject?.objects.length || 0) % 4) * 0.65 - 0.8;
    const newObj: StudioSceneObject = {
      id,
      name: `${label} ${(activeProject?.objects.length || 0) + 1}`,
      kind,
      position: [offset, 0.46, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      color: accent,
      roughness: 0.25,
      metalness: 0.78,
      emissive: accent,
      emissiveIntensity: 0.25,
      wireframe: false,
      materialPreset: 'polished_metal',
      visible: true,
    };
    updateActiveProject((proj) => ({ ...proj, objects: [...proj.objects, newObj] }));
    setSelectedId(id);
    setDockTab('inspect');
    setStatusMsg(`Added ${newObj.name}`);
  };

  const handleDuplicateSelected = () => {
    if (!selectedObj) return;
    const id = `${agentId}-obj-${Date.now()}`;
    const copy: StudioSceneObject = {
      ...selectedObj,
      id,
      name: `${selectedObj.name} Copy`,
      position: [selectedObj.position[0] + 0.9, selectedObj.position[1], selectedObj.position[2]],
    };
    updateActiveProject((proj) => ({ ...proj, objects: [...proj.objects, copy] }));
    setSelectedId(id);
    setStatusMsg(`Duplicated ${selectedObj.name}`);
  };

  const handleDeleteSelected = () => {
    if (!selectedObj) return;
    updateActiveProject((proj) => ({
      ...proj,
      objects: proj.objects.filter((o) => o.id !== selectedObj.id),
    }));
    setStatusMsg(`Deleted ${selectedObj.name}`);
  };

  const handleCreateProject = () => {
    const fresh = agentWorkspaceStore.createNew3DProject(agentId, newProjectName || `${agent.name} Project ${studio.projects.length + 1}`);
    onChangeStudio({
      projects: [fresh, ...studio.projects],
      activeProjectId: fresh.id,
    });
    setNewProjectName('');
    setSelectedId(fresh.objects[1]?.id || fresh.objects[0]?.id || null);
    setStatusMsg(`Created "${fresh.name}"`);
  };

  const handleExportJson = () => {
    if (!activeProject) return;
    const blob = new Blob([JSON.stringify(activeProject, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.3d.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg('Exported project JSON');
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as StudioProject3D;
        if (!parsed || !Array.isArray(parsed.objects)) {
          setStatusMsg('Invalid 3D project JSON.');
          return;
        }
        const imported: StudioProject3D = {
          ...parsed,
          id: `${agentId}-3d-imp-${Date.now()}`,
          name: parsed.name || file.name.replace(/\.json$/i, ''),
          updatedAt: Date.now(),
        };
        onChangeStudio({
          projects: [imported, ...studio.projects],
          activeProjectId: imported.id,
        });
        setSelectedId(imported.objects[0]?.id || null);
        setStatusMsg(`Imported "${imported.name}"`);
      } catch {
        setStatusMsg('Could not parse JSON file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleExportPng = () => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;
    ctx.renderer.render(ctx.scene, ctx.camera);
    const dataUrl = ctx.renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${(activeProject?.name || 'scene').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
    a.click();
    setStatusMsg('Captured PNG snapshot');
  };

  const applyCameraPreset = (preset: StudioCameraPreset) => {
    updateActiveProject((proj) => ({ ...proj, cameraPreset: preset }));
    sceneCtxRef.current?.moveCameraTo(preset);
  };

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-[#070b14] text-slate-100">
      {/* Slim top toolbar (zero backdrop-blur over WebGL) */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-[#0b101d] px-3 py-2">
        <div className="flex items-center gap-2">
          <Box className="h-4 w-4" style={{ color: accent }} />
          <span className="text-xs font-semibold text-white">{activeProject?.name || `${agent.name} 3D Studio`}</span>
          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-300">
            {activeProject?.objects.length || 0} objects
          </span>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {(['hero', 'front', 'side', 'top', 'closeup'] as StudioCameraPreset[]).map((cam) => (
            <button
              key={cam}
              type="button"
              onClick={() => applyCameraPreset(cam)}
              className={`rounded-md border px-2 py-1 text-[10px] font-medium transition ${
                activeProject?.cameraPreset === cam
                  ? 'border-white/30 bg-white/15 text-white'
                  : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10'
              }`}
            >
              {CAMERA_PRESETS[cam].label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              onChangeStudio({ ...studio });
              setStatusMsg(`Saved to ${agent.name} workspace`);
            }}
            className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[10px] font-semibold text-white"
            style={{ backgroundColor: accent }}
          >
            <Save className="h-3 w-3" />
            <span>Save</span>
          </button>
          <button
            type="button"
            onClick={handleExportPng}
            className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/[0.06] px-2 py-1 text-[10px] text-slate-200 hover:bg-white/10"
            title="Export PNG Snapshot"
          >
            <ImageIcon className="h-3 w-3" />
            <span className="hidden sm:inline">PNG</span>
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/[0.06] px-2 py-1 text-[10px] text-slate-200 hover:bg-white/10"
            title="Export Project JSON"
          >
            <Download className="h-3 w-3" />
            <span className="hidden sm:inline">Export</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/[0.06] px-2 py-1 text-[10px] text-slate-200 hover:bg-white/10"
            title="Import Project JSON"
          >
            <Upload className="h-3 w-3" />
            <span className="hidden sm:inline">Import</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportJson}
            className="hidden"
          />
        </div>
      </div>

      {/* Isolated WebGL Viewport — no backdrop-filter overlay */}
      <div className="relative min-h-[260px] flex-1 overflow-hidden">
        <div ref={mountRef} className="h-full w-full" aria-label={`${agent.name} 3D Studio Viewport`} />

        {/* Subtle status notice in bottom-left when triggered */}
        {statusMsg && (
          <div className="pointer-events-none absolute top-3 left-3 rounded-md border border-white/15 bg-[#0c1222] px-2.5 py-1 text-[11px] text-slate-100 shadow-lg">
            {statusMsg}
          </div>
        )}

        {/* Quiet corner hint */}
        <div className="pointer-events-none absolute top-3 right-3 hidden rounded-md border border-white/10 bg-[#0c1222]/90 px-2 py-1 text-[10px] text-slate-400 sm:block">
          Drag to orbit · Scroll to zoom · Click model to edit
        </div>
      </div>

      {/* Collapsible Bottom Control Dock (never covers center model) */}
      <div className="border-t border-white/10 bg-[#0b101d]">
        <div className="flex items-center justify-between gap-2 px-3 py-1.5">
          <div className="flex flex-wrap items-center gap-1">
            {[
              { id: 'inspect' as const, label: 'Transform & Material', icon: Sliders },
              { id: 'add' as const, label: 'Add Models', icon: Plus },
              { id: 'scene' as const, label: 'Hierarchy', icon: Layers },
              { id: 'lighting' as const, label: 'Lighting', icon: Sun },
              { id: 'projects' as const, label: `Projects (${studio.projects.length})`, icon: FolderPlus },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = dockOpen && dockTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setDockTab(tab.id);
                    setDockOpen(true);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                    active
                      ? 'border-white/25 bg-white/12 text-white'
                      : 'border-transparent text-slate-400 hover:bg-white/[0.06] hover:text-white'
                  }`}
                  style={active ? { borderColor: `${accent}88` } : undefined}
                >
                  <Icon className="h-3.5 w-3.5" style={active ? { color: accent } : undefined} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setDockOpen((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-[10px] text-slate-300 hover:bg-white/10"
          >
            {dockOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
            <span>{dockOpen ? 'Collapse' : 'Controls'}</span>
          </button>
        </div>

        {dockOpen && (
          <div className="max-h-52 overflow-y-auto border-t border-white/10 bg-[#080c16] px-3 py-3">
            {dockTab === 'inspect' && (
              selectedObj ? (
                <div className="grid gap-4 md:grid-cols-3">
                  {/* Transform */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-white">{selectedObj.name}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={handleDuplicateSelected}
                          className="rounded p-1 text-slate-300 hover:bg-white/10"
                          title="Duplicate"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => updateSelectedObject({ visible: !selectedObj.visible })}
                          className="rounded p-1 text-slate-300 hover:bg-white/10"
                          title={selectedObj.visible ? 'Hide' : 'Show'}
                        >
                          {selectedObj.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={handleDeleteSelected}
                          className="rounded p-1 text-rose-300 hover:bg-rose-500/15"
                          title="Delete"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-[10px]">
                      {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                        <label key={axis} className="space-y-0.5 text-slate-400">
                          <span>Pos {axis}: {selectedObj.position[idx].toFixed(2)}</span>
                          <input
                            type="range"
                            min={-3.5}
                            max={3.5}
                            step={0.05}
                            value={selectedObj.position[idx]}
                            onChange={(e) => {
                              const pos: [number, number, number] = [...selectedObj.position];
                              pos[idx] = Number(e.target.value);
                              updateSelectedObject({ position: pos });
                            }}
                            className="w-full accent-cyan-400"
                          />
                        </label>
                      ))}
                      {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                        <label key={`r-${axis}`} className="space-y-0.5 text-slate-400">
                          <span>Rot {axis}</span>
                          <input
                            type="range"
                            min={-Math.PI}
                            max={Math.PI}
                            step={0.05}
                            value={selectedObj.rotation[idx]}
                            onChange={(e) => {
                              const rot: [number, number, number] = [...selectedObj.rotation];
                              rot[idx] = Number(e.target.value);
                              updateSelectedObject({ rotation: rot });
                            }}
                            className="w-full accent-cyan-400"
                          />
                        </label>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="flex-1 text-[10px] text-slate-400">
                        Uniform Scale: {selectedObj.scale[0].toFixed(2)}x
                        <input
                          type="range"
                          min={0.25}
                          max={2.4}
                          step={0.05}
                          value={selectedObj.scale[0]}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            updateSelectedObject({ scale: [v, v, v] });
                          }}
                          className="mt-0.5 w-full accent-cyan-400"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => updateSelectedObject({ rotation: [0, 0, 0], scale: [1, 1, 1] })}
                        className="rounded border border-white/15 p-1.5 text-slate-300 hover:bg-white/10"
                        title="Reset rotation & scale"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Material */}
                  <div className="space-y-2">
                    <span className="text-[11px] font-semibold text-white">Material Finish</span>
                    <div className="flex flex-wrap gap-1.5">
                      {(Object.keys(MATERIAL_PRESETS) as StudioMaterialPreset[]).map((presetKey) => {
                        const mp = MATERIAL_PRESETS[presetKey];
                        return (
                          <button
                            key={presetKey}
                            type="button"
                            onClick={() =>
                              updateSelectedObject({
                                materialPreset: presetKey,
                                roughness: mp.roughness,
                                metalness: mp.metalness,
                                emissiveIntensity: mp.emissiveIntensity,
                                wireframe: mp.wireframe,
                              })
                            }
                            className={`rounded border px-2 py-1 text-[10px] ${
                              selectedObj.materialPreset === presetKey
                                ? 'border-white/35 bg-white/15 text-white'
                                : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10'
                            }`}
                          >
                            {mp.label}
                          </button>
                        );
                      })}
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[10px] text-slate-400">
                      <label className="flex items-center gap-2">
                        <span>Base</span>
                        <input
                          type="color"
                          value={selectedObj.color}
                          onChange={(e) => updateSelectedObject({ color: e.target.value })}
                          className="h-6 w-10 cursor-pointer rounded border border-white/15 bg-transparent"
                        />
                      </label>
                      <label className="flex items-center gap-2">
                        <span>Glow</span>
                        <input
                          type="color"
                          value={selectedObj.emissive}
                          onChange={(e) => updateSelectedObject({ emissive: e.target.value })}
                          className="h-6 w-10 cursor-pointer rounded border border-white/15 bg-transparent"
                        />
                      </label>
                    </div>
                  </div>

                  {/* Surface sliders */}
                  <div className="space-y-2 text-[10px] text-slate-400">
                    <span className="text-[11px] font-semibold text-white">PBR Tuning</span>
                    <label className="block">
                      Roughness: {selectedObj.roughness.toFixed(2)}
                      <input
                        type="range"
                        min={0.05}
                        max={1}
                        step={0.02}
                        value={selectedObj.roughness}
                        onChange={(e) => updateSelectedObject({ roughness: Number(e.target.value) })}
                        className="w-full accent-cyan-400"
                      />
                    </label>
                    <label className="block">
                      Metalness: {selectedObj.metalness.toFixed(2)}
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.02}
                        value={selectedObj.metalness}
                        onChange={(e) => updateSelectedObject({ metalness: Number(e.target.value) })}
                        className="w-full accent-cyan-400"
                      />
                    </label>
                    <label className="block">
                      Emissive Glow: {selectedObj.emissiveIntensity.toFixed(2)}
                      <input
                        type="range"
                        min={0}
                        max={1.6}
                        step={0.05}
                        value={selectedObj.emissiveIntensity}
                        onChange={(e) => updateSelectedObject({ emissiveIntensity: Number(e.target.value) })}
                        className="w-full accent-cyan-400"
                      />
                    </label>
                  </div>
                </div>
              ) : (
                <p className="py-4 text-center text-xs text-slate-400">Select an object in the viewport or Hierarchy tab to edit it.</p>
              )
            )}

            {dockTab === 'add' && (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {OBJECT_CATALOG.map((item) => (
                  <button
                    key={item.kind}
                    type="button"
                    onClick={() => handleAddObject(item.kind, item.label)}
                    className="flex flex-col items-start rounded-lg border border-white/10 bg-white/[0.04] p-2.5 text-left transition hover:border-white/25 hover:bg-white/[0.09]"
                  >
                    <span className="text-[10px] uppercase tracking-wider text-slate-400">{item.group}</span>
                    <span className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-white">
                      <Sparkles className="h-3 w-3" style={{ color: accent }} />
                      {item.label}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {dockTab === 'scene' && (
              <div className="grid gap-1.5 sm:grid-cols-2 md:grid-cols-3">
                {activeProject?.objects.map((obj) => {
                  const sel = obj.id === selectedId;
                  return (
                    <button
                      key={obj.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(obj.id);
                        setDockTab('inspect');
                      }}
                      className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition ${
                        sel
                          ? 'border-white/30 bg-white/12 text-white'
                          : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.07]'
                      }`}
                    >
                      <span className="truncate font-medium">{obj.name}</span>
                      <span className="ml-2 text-[10px] text-slate-400">{obj.kind.replace('_', ' ')}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {dockTab === 'lighting' && activeProject && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(LIGHTING_PRESETS) as StudioLightingPreset[]).map((lk) => (
                    <button
                      key={lk}
                      type="button"
                      onClick={() =>
                        updateActiveProject((proj) => ({
                          ...proj,
                          lightingPreset: lk,
                          backgroundHex: LIGHTING_PRESETS[lk].bg,
                        }))
                      }
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs ${
                        activeProject.lightingPreset === lk
                          ? 'border-white/35 bg-white/15 text-white'
                          : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <Camera className="h-3 w-3" />
                      <span>{LIGHTING_PRESETS[lk].label}</span>
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeProject.gridVisible}
                      onChange={(e) => updateActiveProject((proj) => ({ ...proj, gridVisible: e.target.checked }))}
                    />
                    <span>Show Grid Floor</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeProject.contactShadow}
                      onChange={(e) => updateActiveProject((proj) => ({ ...proj, contactShadow: e.target.checked }))}
                    />
                    <span>Soft Contact Shadow</span>
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <span>Backdrop</span>
                    <input
                      type="color"
                      value={activeProject.backgroundHex}
                      onChange={(e) => updateActiveProject((proj) => ({ ...proj, backgroundHex: e.target.value }))}
                      className="h-6 w-10 cursor-pointer rounded border border-white/15 bg-transparent"
                    />
                  </label>
                </div>
              </div>
            )}

            {dockTab === 'projects' && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                    placeholder={`New ${agent.name} 3D project name...`}
                    className="min-w-[200px] flex-1 rounded-md border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleCreateProject}
                    className="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium text-white"
                    style={{ backgroundColor: accent }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>New Project</span>
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3">
                  {studio.projects.map((proj) => {
                    const isCur = proj.id === activeProject?.id;
                    return (
                      <div
                        key={proj.id}
                        className={`flex items-center justify-between rounded-lg border px-3 py-2 ${
                          isCur
                            ? 'border-white/30 bg-white/12 text-white'
                            : 'border-white/10 bg-white/[0.03] text-slate-300'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onChangeStudio({ ...studio, activeProjectId: proj.id });
                            setSelectedId(proj.objects[0]?.id || null);
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="truncate text-xs font-semibold">{proj.name}</p>
                          <p className="text-[10px] text-slate-400">{proj.objects.length} objects</p>
                        </button>
                        {studio.projects.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              const next = studio.projects.filter((p) => p.id !== proj.id);
                              onChangeStudio({
                                projects: next,
                                activeProjectId: isCur ? next[0].id : studio.activeProjectId,
                              });
                            }}
                            className="ml-2 rounded p-1 text-rose-300 hover:bg-rose-500/15"
                            title="Delete project"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
