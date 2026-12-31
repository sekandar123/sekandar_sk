import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RotateCcw } from 'lucide-react';
import { AGENT_REGISTRY, type AgentId } from '../../types/agents';
import {
  BRAIN_LABELS,
  COGNITIVE_MODULES,
  type BrainMemoryRecord,
  type BrainMemoryType,
  type CognitiveActivityEvent,
  type CognitiveModuleDefinition,
  type CognitiveModuleId,
  type LearningCandidateRecord,
  type WorkingMemoryItem,
} from '../../types/brain';
import { brainClient } from '../../services/BrainClientService';

interface BrainNeuralMap3DProps {
  agentId: AgentId;
  memories: BrainMemoryRecord[];
  workingMemory?: WorkingMemoryItem[];
  learningCandidates?: LearningCandidateRecord[];
  selectedMemoryId: string | null;
  selectedModuleId?: CognitiveModuleId | null;
  highlightedIds: Set<string>;
  onSelectMemory: (record: BrainMemoryRecord) => void;
  onSelectModule?: (mod: CognitiveModuleDefinition) => void;
}

const TYPE_COLORS: Record<BrainMemoryType, string> = {
  long_term: '#38bdf8',
  preference: '#a855f7',
  project: '#f59e0b',
  coding: '#f43f5e',
  important_chat: '#10b981',
};

const COGNITIVE_FLOW_EDGES: Array<[CognitiveModuleId, CognitiveModuleId]> = [
  ['perception', 'attention'],
  ['attention', 'working_memory'],
  ['attention', 'knowledge_retrieval'],
  ['working_memory', 'reasoning'],
  ['knowledge_retrieval', 'long_term_memory'],
  ['knowledge_retrieval', 'reasoning'],
  ['reasoning', 'planning'],
  ['planning', 'decision'],
  ['reasoning', 'self_monitoring'],
  ['self_monitoring', 'decision'],
  ['long_term_memory', 'learning'],
  ['learning', 'reasoning'],
];

function makeSpriteLabel(text: string, hex: string, fontSize = 20): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 52;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(6, 9, 18, 0.94)';
    ctx.strokeText(text.slice(0, 20), 128, 26);
    ctx.fillStyle = hex;
    ctx.fillText(text.slice(0, 20), 128, 26);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.85, 0.38, 1);
  sprite.renderOrder = 10;
  return sprite;
}

/**
 * Generates an organic dual-hemisphere cortical lobe geometry by subtly rippling
 * a scaled icosahedron along anatomical longitudinal/parietal contours.
 */
function createHemisphereGeometry(side: -1 | 1): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 3);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Elongate front-to-back (Z), widen slightly outward, flatten bottom slightly
    v.x *= 2.1;
    v.y *= v.y < 0 ? 1.85 : 2.35;
    v.z *= 3.35;

    // Subtle medial wall flattening facing the longitudinal fissure
    if (side === -1 && v.x > 0) v.x *= 0.28;
    if (side === 1 && v.x < 0) v.x *= 0.28;

    // Gentle frontal/occipital contour & subtle cortical folds
    const fold =
      Math.sin(v.z * 1.45 + v.y * 0.9) * 0.08 +
      Math.cos(v.x * 1.7 + v.z * 1.1) * 0.06;
    const len = Math.max(0.001, v.length());
    v.addScaledVector(v.clone().divideScalar(len), fold);

    // Slight temporal bulge outward & downward
    if (v.y < 0.2 && Math.abs(v.z) < 1.6) {
      v.x += side * 0.16;
    }
    v.x += side * 1.55;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((node) => {
    if (node instanceof THREE.Mesh || node instanceof THREE.Line || node instanceof THREE.LineSegments) {
      node.geometry?.dispose();
      if (Array.isArray(node.material)) node.material.forEach((m) => m.dispose());
      else node.material?.dispose();
    } else if (node instanceof THREE.Sprite) {
      node.material.map?.dispose();
      node.material.dispose();
    }
  });
}

export const BrainNeuralMap3D: React.FC<BrainNeuralMap3DProps> = ({
  agentId,
  memories,
  workingMemory = [],
  learningCandidates = [],
  selectedMemoryId,
  selectedModuleId = null,
  highlightedIds,
  onSelectMemory,
  onSelectModule,
}) => {
  const accent = AGENT_REGISTRY[agentId].theme.accentHex;
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [hoveredTitle, setHoveredTitle] = useState<string | null>(null);
  const [liveEvents, setLiveEvents] = useState<Record<string, CognitiveActivityEvent>>({});

  // Keep latest callbacks in refs so Three.js scene doesn't re-init
  const callbacksRef = useRef({ onSelectMemory, onSelectModule });
  callbacksRef.current = { onSelectMemory, onSelectModule };

  // Subscribe strictly to genuine real-time cognitive module events for THIS agent
  useEffect(() => {
    setLiveEvents({});
    const unsub = brainClient.subscribeCognitiveEvents(agentId, (evt) => {
      setLiveEvents((prev) => ({ ...prev, [evt.moduleId]: evt }));
    });
    return unsub;
  }, [agentId]);

  const edgeStats = useMemo(() => {
    let tagEdges = 0;
    for (let i = 0; i < memories.length; i++) {
      for (let j = i + 1; j < memories.length && tagEdges < 100; j++) {
        if (memories[i].tags.some((t) => memories[j].tags.includes(t))) {
          tagEdges++;
        }
      }
    }
    const promotedLinks = learningCandidates.filter((c) => c.promotedMemoryId).length;
    return {
      nodes: COGNITIVE_MODULES.length + memories.length + workingMemory.length + learningCandidates.length,
      connections:
        COGNITIVE_FLOW_EDGES.length +
        memories.length +
        workingMemory.length +
        learningCandidates.length +
        promotedLinks +
        tagEdges,
      tagEdges,
    };
  }, [memories, workingMemory, learningCandidates]);

  const ctxRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    graphRoot: THREE.Group;
    rimLight: THREE.DirectionalLight;
    moduleMeshes: Map<CognitiveModuleId, THREE.Mesh>;
    isSoftwareGl: boolean;
    requestRender: () => void;
    resetCamera: () => void;
    dispose: () => void;
  } | null>(null);

  // Initialize Three.js WebGL stage once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    try {
      const testCanvas = document.createElement('canvas');
      const gl =
        testCanvas.getContext('webgl2') ||
        testCanvas.getContext('webgl') ||
        (testCanvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
      if (!gl) {
        setWebglError('WebGL is unavailable on this browser; use Cognitive Pipeline and Memory Explorer tabs.');
        return;
      }
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      const rendererStr = debugInfo ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '') : '';
      const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);

      const width = Math.max(container.clientWidth, 320);
      const height = Math.max(container.clientHeight, 260);

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: false,
        preserveDrawingBuffer: false,
      });
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.1;
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#060912');
      scene.fog = new THREE.Fog('#060912', 13, 36);

      const pmrem = new THREE.PMREMGenerator(renderer);
      const env = pmrem.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = env.texture;
      pmrem.dispose();

      const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 100);
      camera.position.set(7.8, 3.8, 9.8);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(0, 0.1, 0);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.07;
      controls.minDistance = 4.6;
      controls.maxDistance = 24;
      controls.update();

      const hemi = new THREE.HemisphereLight(0xb2d8ff, 0x161b2c, 0.62);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xffe9d6, 1.55);
      keyLight.position.set(7, 9, 8);
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(new THREE.Color(accent), 1.35);
      rimLight.position.set(-8, 1, -7);
      scene.add(rimLight);

      const graphRoot = new THREE.Group();
      scene.add(graphRoot);

      const moduleMeshes = new Map<CognitiveModuleId, THREE.Mesh>();

      let rafId = 0;
      let disposed = false;

      const renderFrame = () => {
        rafId = 0;
        if (disposed) return;
        if (controls.enableDamping) controls.update();
        renderer.render(scene, camera);
      };

      const requestRender = () => {
        if (disposed || rafId) return;
        rafId = window.requestAnimationFrame(renderFrame);
      };

      controls.addEventListener('change', requestRender);

      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      let downPos = { x: 0, y: 0 };

      const onPointerDown = (e: PointerEvent) => {
        downPos = { x: e.clientX, y: e.clientY };
      };
      const onPointerMove = (e: PointerEvent) => {
        if (isSoftwareGl) return;
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(graphRoot.children, true);
        const hit = hits.find((h) => h.object.userData?.record || h.object.userData?.module || h.object.userData?.hoverLabel);
        if (hit) {
          const label = hit.object.userData?.record
            ? String((hit.object.userData.record as BrainMemoryRecord).title)
            : hit.object.userData?.module
              ? String((hit.object.userData.module as CognitiveModuleDefinition).label)
              : String(hit.object.userData.hoverLabel);
          setHoveredTitle(label);
          renderer.domElement.style.cursor = 'pointer';
        } else {
          setHoveredTitle(null);
          renderer.domElement.style.cursor = 'grab';
        }
      };
      const onPointerUp = (e: PointerEvent) => {
        if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 6) return;
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(graphRoot.children, true);
        const hit = hits.find((h) => h.object.userData?.record || h.object.userData?.module);
        if (!hit) return;
        if (hit.object.userData.record) {
          callbacksRef.current.onSelectMemory(hit.object.userData.record as BrainMemoryRecord);
        } else if (hit.object.userData.module && callbacksRef.current.onSelectModule) {
          callbacksRef.current.onSelectModule(hit.object.userData.module as CognitiveModuleDefinition);
        }
      };

      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointermove', onPointerMove);
      renderer.domElement.addEventListener('pointerup', onPointerUp);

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

      const resetCamera = () => {
        camera.position.set(7.8, 3.8, 9.8);
        controls.target.set(0, 0.1, 0);
        controls.update();
        requestRender();
      };

      ctxRef.current = {
        renderer,
        scene,
        camera,
        controls,
        graphRoot,
        rimLight,
        moduleMeshes,
        isSoftwareGl,
        requestRender,
        resetCamera,
        dispose: () => {
          disposed = true;
          if (rafId) window.cancelAnimationFrame(rafId);
          resizeObs.disconnect();
          controls.removeEventListener('change', requestRender);
          renderer.domElement.removeEventListener('pointerdown', onPointerDown);
          renderer.domElement.removeEventListener('pointermove', onPointerMove);
          renderer.domElement.removeEventListener('pointerup', onPointerUp);
          controls.dispose();
          env.dispose();
          disposeObjectTree(graphRoot);
          renderer.dispose();
        },
      };

      requestRender();
      return () => {
        ctxRef.current?.dispose();
        ctxRef.current = null;
      };
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'Unable to initialize 3D neural brain map.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Rebuild dual-hemisphere cognitive brain graph on data/selection/live-event changes
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx) return;

    ctx.rimLight.color.set(accent);
    ctx.moduleMeshes.clear();

    while (ctx.graphRoot.children.length > 0) {
      const child = ctx.graphRoot.children[0];
      ctx.graphRoot.remove(child);
      disposeObjectTree(child);
    }

    // 1. Sculpted Translucent Dual-Hemisphere Cognitive Shell
    const shellColor = new THREE.Color(accent);
    const leftGeo = createHemisphereGeometry(-1);
    const rightGeo = createHemisphereGeometry(1);

    const shellMat = new THREE.MeshPhysicalMaterial({
      color: shellColor.clone().lerp(new THREE.Color('#94a3b8'), 0.45),
      roughness: 0.42,
      metalness: 0.08,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const wireMat = new THREE.LineBasicMaterial({
      color: shellColor,
      transparent: true,
      opacity: 0.24,
    });

    const leftShell = new THREE.Mesh(leftGeo, shellMat);
    const rightShell = new THREE.Mesh(rightGeo, shellMat);
    const leftWire = new THREE.LineSegments(new THREE.WireframeGeometry(leftGeo), wireMat);
    const rightWire = new THREE.LineSegments(new THREE.WireframeGeometry(rightGeo), wireMat);
    ctx.graphRoot.add(leftShell, rightShell, leftWire, rightWire);

    // Subtle corpus callosum bridge linking left & right hemispheres
    const bridgeGeo = new THREE.CylinderGeometry(0.45, 0.45, 2.2, 16, 1, true);
    bridgeGeo.rotateZ(Math.PI / 2);
    const bridgeMat = new THREE.MeshStandardMaterial({
      color: shellColor,
      emissive: shellColor,
      emissiveIntensity: 0.12,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    });
    const bridge = new THREE.Mesh(bridgeGeo, bridgeMat);
    bridge.position.set(0, 0.4, 0.05);
    ctx.graphRoot.add(bridge);

    // 2. Ten Cognitive Module Anchor Nodes inside the dual hemispheres
    const anchorMap = new Map<CognitiveModuleId, THREE.Vector3>();
    const now = Date.now();
    for (const mod of COGNITIVE_MODULES) {
      const pos = new THREE.Vector3(mod.anchor[0], mod.anchor[1], mod.anchor[2]);
      anchorMap.set(mod.id, pos);

      const evt = liveEvents[mod.id];
      const isLiveRecent = Boolean(evt && now - evt.timestamp < 15000);
      const isSelected = selectedModuleId === mod.id;
      const baseCol = new THREE.Color(mod.color);
      const emissiveCol = evt?.state === 'error'
        ? new THREE.Color('#ef4444')
        : evt?.state === 'warning'
          ? new THREE.Color('#f59e0b')
          : baseCol;

      const radius = isSelected ? 0.36 : isLiveRecent ? 0.31 : 0.24;
      const mat = new THREE.MeshStandardMaterial({
        color: isSelected ? new THREE.Color('#ffffff') : baseCol,
        emissive: emissiveCol,
        emissiveIntensity: isSelected ? 1.15 : isLiveRecent ? 0.95 : 0.28,
        roughness: 0.24,
        metalness: 0.58,
      });
      const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(radius, 1), mat);
      mesh.position.copy(pos);
      mesh.userData.module = mod;
      ctx.graphRoot.add(mesh);
      ctx.moduleMeshes.set(mod.id, mesh);

      // Halo ring for genuine live activity or active selection only
      if (isSelected || isLiveRecent) {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(radius + 0.16, 0.02, 12, 36),
          new THREE.MeshBasicMaterial({ color: emissiveCol, transparent: true, opacity: 0.72 })
        );
        ring.position.copy(pos);
        ring.rotation.x = Math.PI / 2.2;
        ctx.graphRoot.add(ring);
      }

      const label = makeSpriteLabel(mod.shortLabel, isSelected || isLiveRecent ? '#ffffff' : mod.color, 19);
      label.position.set(pos.x, pos.y + 0.55, pos.z);
      ctx.graphRoot.add(label);
    }

    // 3. Functional pathway links connecting the 10 cognitive modules
    for (const [aId, bId] of COGNITIVE_FLOW_EDGES) {
      const pa = anchorMap.get(aId);
      const pb = anchorMap.get(bId);
      if (!pa || !pb) continue;
      const active =
        selectedModuleId === aId ||
        selectedModuleId === bId ||
        (liveEvents[aId] && now - liveEvents[aId].timestamp < 15000) ||
        (liveEvents[bId] && now - liveEvents[bId].timestamp < 15000);
      const geo = new THREE.BufferGeometry().setFromPoints([pa, pb]);
      const mat = new THREE.LineBasicMaterial({
        color: active ? shellColor : new THREE.Color('#64748b'),
        transparent: true,
        opacity: active ? 0.85 : 0.28,
      });
      ctx.graphRoot.add(new THREE.Line(geo, mat));
    }

    // 4. Real Long-Term Memory Nodes orbiting the Long-Term Memory anchor
    const ltmCenter = anchorMap.get('long_term_memory')!;
    const memoryPositions = new Map<string, THREE.Vector3>();
    memories.forEach((rec, i) => {
      const ringRad = 1.15 + Math.floor(i / 8) * 0.6;
      const ang = (i / Math.max(memories.length, 1)) * Math.PI * 2 + i * 0.4;
      const yOff = ((i % 3) - 1) * 0.48;
      const pos = new THREE.Vector3(
        ltmCenter.x + 1.1 + Math.cos(ang) * ringRad,
        ltmCenter.y + yOff,
        ltmCenter.z - 0.6 + Math.sin(ang) * ringRad
      );
      memoryPositions.set(rec.id, pos);

      const isSelected = rec.id === selectedMemoryId;
      const isHit = highlightedIds.size > 0 && highlightedIds.has(rec.id);
      const isDimmed = highlightedIds.size > 0 && !highlightedIds.has(rec.id) && !isSelected;
      const baseColor = TYPE_COLORS[rec.memoryType];
      const size = 0.14 + rec.importance * 0.025 + (isSelected ? 0.09 : isHit ? 0.05 : 0);

      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(isSelected ? '#ffffff' : baseColor),
        emissive: new THREE.Color(isSelected ? accent : baseColor),
        emissiveIntensity: isSelected ? 1.1 : isHit ? 0.9 : isDimmed ? 0.08 : 0.42,
        roughness: 0.22,
        metalness: 0.58,
        transparent: isDimmed,
        opacity: isDimmed ? 0.28 : 1,
      });
      const nodeMesh = new THREE.Mesh(new THREE.SphereGeometry(size, 18, 14), mat);
      nodeMesh.position.copy(pos);
      nodeMesh.userData.record = rec;
      ctx.graphRoot.add(nodeMesh);

      const edgeGeo = new THREE.BufferGeometry().setFromPoints([ltmCenter, pos]);
      const edgeMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(isSelected || isHit ? accent : baseColor),
        transparent: true,
        opacity: isSelected ? 0.95 : isHit ? 0.8 : isDimmed ? 0.08 : 0.34,
      });
      ctx.graphRoot.add(new THREE.Line(edgeGeo, edgeMat));
    });

    // 5. Real Working Memory Nodes orbiting the Working Memory anchor
    const wmCenter = anchorMap.get('working_memory')!;
    workingMemory.slice(0, 18).forEach((item, i) => {
      const ang = (i / Math.max(workingMemory.length, 1)) * Math.PI * 2;
      const rad = 0.85 + Math.floor(i / 6) * 0.4;
      const pos = new THREE.Vector3(
        wmCenter.x - 1.15 + Math.cos(ang) * rad,
        wmCenter.y + ((i % 2) === 0 ? 0.28 : -0.28),
        wmCenter.z + Math.sin(ang) * rad
      );
      const mesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(item.pinned ? 0.17 : 0.13, 0),
        new THREE.MeshStandardMaterial({
          color: new THREE.Color('#2dd4bf'),
          emissive: new THREE.Color('#14b8a6'),
          emissiveIntensity: item.pinned ? 0.8 : 0.36,
          roughness: 0.25,
          metalness: 0.55,
        })
      );
      mesh.position.copy(pos);
      mesh.userData.hoverLabel = `Working: ${item.title}`;
      ctx.graphRoot.add(mesh);

      const geo = new THREE.BufferGeometry().setFromPoints([wmCenter, pos]);
      const mat = new THREE.LineBasicMaterial({ color: 0x2dd4bf, transparent: true, opacity: 0.38 });
      ctx.graphRoot.add(new THREE.Line(geo, mat));
    });

    // 6. Real Learning Queue Nodes (pending = amber, approved = emerald linked to promoted memory)
    const learnCenter = anchorMap.get('learning')!;
    learningCandidates.slice(0, 18).forEach((cand, i) => {
      if (cand.status === 'rejected') return;
      const ang = (i / Math.max(learningCandidates.length, 1)) * Math.PI * 2 + 0.5;
      const rad = 0.95 + Math.floor(i / 6) * 0.45;
      const pos = new THREE.Vector3(
        learnCenter.x + 1.05 + Math.cos(ang) * rad,
        learnCenter.y + 0.45 + ((i % 3) - 1) * 0.28,
        learnCenter.z + 0.65 + Math.sin(ang) * rad
      );
      const col = cand.status === 'approved' ? '#34d399' : '#f59e0b';
      const mesh = new THREE.Mesh(
        new THREE.TetrahedronGeometry(0.16, 0),
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(col),
          emissive: new THREE.Color(col),
          emissiveIntensity: cand.status === 'pending' ? 0.68 : 0.42,
          roughness: 0.28,
          metalness: 0.45,
        })
      );
      mesh.position.copy(pos);
      mesh.userData.hoverLabel = `Learning (${cand.status}): ${cand.title}`;
      ctx.graphRoot.add(mesh);

      ctx.graphRoot.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([learnCenter, pos]),
          new THREE.LineBasicMaterial({ color: new THREE.Color(col), transparent: true, opacity: 0.42 })
        )
      );

      // Link approved learning directly to its promoted Long-Term Memory node!
      if (cand.promotedMemoryId) {
        const targetPos = memoryPositions.get(cand.promotedMemoryId);
        if (targetPos) {
          ctx.graphRoot.add(
            new THREE.Line(
              new THREE.BufferGeometry().setFromPoints([pos, targetPos]),
              new THREE.LineBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.78 })
            )
          );
        }
      }
    });

    // 7. Real shared-tag connections inside this brain
    let addedTagEdges = 0;
    for (let i = 0; i < memories.length && addedTagEdges < 100; i++) {
      const a = memories[i];
      if (!a.tags.length) continue;
      for (let j = i + 1; j < memories.length && addedTagEdges < 100; j++) {
        const b = memories[j];
        if (!a.tags.some((t) => b.tags.includes(t))) continue;
        const pa = memoryPositions.get(a.id);
        const pb = memoryPositions.get(b.id);
        if (!pa || !pb) continue;
        const active =
          (highlightedIds.has(a.id) && highlightedIds.has(b.id)) ||
          a.id === selectedMemoryId ||
          b.id === selectedMemoryId;
        ctx.graphRoot.add(
          new THREE.Line(
            new THREE.BufferGeometry().setFromPoints([pa, pb]),
            new THREE.LineBasicMaterial({
              color: new THREE.Color(active ? accent : '#94a3b8'),
              transparent: true,
              opacity: active ? 0.75 : 0.16,
            })
          )
        );
        addedTagEdges++;
      }
    }

    ctx.requestRender();
  }, [agentId, accent, memories, workingMemory, learningCandidates, selectedMemoryId, selectedModuleId, highlightedIds, liveEvents]);

  if (webglError) {
    return (
      <div className="flex h-full items-center justify-center bg-[#060912] p-6 text-center text-xs text-slate-400">
        {webglError}
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#060912]">
      <div ref={mountRef} className="h-full w-full" aria-label={`${BRAIN_LABELS[agentId]} Dual-Hemisphere 3D Cognitive Brain`} />

      {/* Quiet top-left telemetry (no pills, no backdrop-filter over WebGL) */}
      <div className="pointer-events-none absolute top-3 left-3 text-[11px] text-slate-300">
        <span className="font-semibold text-white">{BRAIN_LABELS[agentId]}</span>
        <span className="mx-1.5 text-slate-500">·</span>
        <span className="tabular-nums">{edgeStats.nodes} nodes</span>
        <span className="mx-1.5 text-slate-500">·</span>
        <span className="tabular-nums">{edgeStats.connections} links</span>
        <p className="mt-0.5 text-[10px] text-slate-500">
          Dual-hemisphere functional model · Click any region or stored node to inspect
        </p>
      </div>

      {/* Hover caption */}
      {hoveredTitle && (
        <div className="pointer-events-none absolute bottom-3 left-3 rounded-md border border-white/15 bg-[#0b101d] px-2.5 py-1 text-xs text-white">
          {hoveredTitle}
        </div>
      )}

      {/* Legend + reset camera */}
      <div className="absolute top-3 right-3 flex items-center gap-3 text-[10px] text-slate-300">
        <div className="hidden items-center gap-2.5 lg:flex">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-teal-400" />
            <span>Working</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-indigo-400" />
            <span>Long-Term</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            <span>Learning</span>
          </span>
        </div>
        <button
          type="button"
          onClick={() => ctxRef.current?.resetCamera()}
          className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#0c1222] px-2 py-1 text-[10px] text-slate-200 hover:bg-white/10"
        >
          <RotateCcw className="h-3 w-3" />
          <span>Reset</span>
        </button>
      </div>
    </div>
  );
};
