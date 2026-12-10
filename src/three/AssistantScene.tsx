import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type {
  AmbientMood,
  CameraPreset,
  GraphicsQuality,
  LipSyncFrame,
  SceneTelemetryData,
} from '../types/assistant';
import { HumanoidCharacter } from './HumanoidCharacter';
import { MyraRoomEnvironment } from './MyraRoomEnvironment';

export interface CameraZoomRequest {
  id: number;
  dir: 'in' | 'out';
}

interface AssistantSceneProps {
  graphicsQuality: GraphicsQuality;
  ambientMood: AmbientMood;
  cameraPreset: CameraPreset;
  resetCameraTrigger: number;
  zoomRequest?: CameraZoomRequest | null;
  drawerOffsetActive: boolean;
  customModelUrl: string | null;
  telemetry: SceneTelemetryData;
  onCustomModelError?: (msg: string) => void;
  getLipSyncFrame: () => LipSyncFrame;
}

const CAMERA_PRESETS: Record<
  CameraPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  portrait: { pos: [0.05, 1.12, 1.96], target: [0.07, 0.94, 0.0] },
  fullbody: { pos: [0.16, 0.98, 2.24], target: [0.1, 0.72, 0.08] },
  closeup: { pos: [0.02, 1.13, 0.74], target: [0.02, 1.09, 0.04] },
  threequarter: { pos: [-0.94, 1.22, 1.66], target: [0.1, 0.88, 0.02] },
  leftside: { pos: [1.54, 1.14, 0.34], target: [0.0, 0.9, 0.02] },
  rightside: { pos: [-1.42, 1.12, 0.56], target: [0.0, 0.88, 0.02] },
  back: { pos: [-0.3, 1.24, -1.4], target: [0.0, 0.94, 0.06] },
};

const MOOD_COLORS: Record<AmbientMood, { primary: string; secondary: string }> = {
  cyan: { primary: '#38bdf8', secondary: '#e879f9' },
  violet: { primary: '#a855f7', secondary: '#ec4899' },
  rose: { primary: '#f472b6', secondary: '#38bdf8' },
  emerald: { primary: '#34d399', secondary: '#38bdf8' },
  amber: { primary: '#fbbf24', secondary: '#ec4899' },
};

function detectSoftwareRenderer(canvas: HTMLCanvasElement): boolean {
  try {
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    if (!gl) return true;
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    if (!debugInfo) return false;
    const rendererStr = String(
      gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) ?? ''
    );
    return /SwiftShader|llvmpipe|softpipe|Software|Microsoft Basic Render/i.test(
      rendererStr
    );
  } catch {
    return false;
  }
}

interface CustomGlbRig {
  group: THREE.Object3D;
  morphMeshes: THREE.Mesh[];
  headBone: THREE.Object3D | null;
  neckBone: THREE.Object3D | null;
  spineBone: THREE.Object3D | null;
  leftEyeBone: THREE.Object3D | null;
  rightEyeBone: THREE.Object3D | null;
  leftArmBone: THREE.Object3D | null;
  rightArmBone: THREE.Object3D | null;
  mixer: THREE.AnimationMixer | null;
}

function driveCustomGlbRig(
  rig: CustomGlbRig,
  dt: number,
  elapsed: number,
  lipSync: LipSyncFrame
): void {
  if (rig.mixer) {
    rig.mixer.update(dt);
  }
  const blinkWave = Math.sin(elapsed * 0.85);
  const blinkPulse = blinkWave > 0.978 ? 1 : 0;
  const isWorking = Boolean(lipSync.isWorking && !lipSync.isSpeaking);
  const isThinking = Boolean(
    lipSync.isThinking && !lipSync.isSpeaking && !isWorking
  );

  for (const mesh of rig.morphMeshes) {
    const dict = mesh.morphTargetDictionary;
    const inf = mesh.morphTargetInfluences;
    if (!dict || !inf) continue;

    const setMorph = (keys: string[], value: number) => {
      for (const k of keys) {
        const idx = dict[k];
        if (idx !== undefined) {
          inf[idx] = THREE.MathUtils.damp(inf[idx] ?? 0, value, 20, dt);
        }
      }
    };

    const jaw = lipSync.isSpeaking ? lipSync.jawOpen : 0;
    const round = lipSync.isSpeaking ? lipSync.mouthRound : 0;
    const wide = lipSync.isSpeaking ? lipSync.mouthWide : 0;
    const close = lipSync.isSpeaking ? (lipSync.lipClose ?? 0) : 0.12;

    setMorph(
      ['jawOpen', 'mouthOpen', 'viseme_aa', 'viseme_AA', 'A', 'aa'],
      jaw
    );
    setMorph(
      ['viseme_O', 'viseme_U', 'mouthFunnel', 'mouthPucker', 'O', 'oh'],
      round
    );
    setMorph(
      ['viseme_E', 'viseme_I', 'viseme_CH', 'mouthStretchLeft', 'mouthStretchRight', 'E', 'ee'],
      wide
    );
    setMorph(
      ['mouthClose', 'viseme_PP', 'viseme_sil', 'viseme_FF', 'viseme_TH', 'M', 'B', 'P'],
      close
    );
    setMorph(
      ['mouthSmile', 'mouthSmileLeft', 'mouthSmileRight', 'smile', 'Joy'],
      lipSync.emotion === 'happy' || lipSync.emotion === 'excited'
        ? 0.62
        : 0.22
    );
    setMorph(['eyeBlinkLeft', 'eyeBlinkRight', 'blink', 'Blink'], blinkPulse);
  }

  if (rig.headBone) {
    const pitch = isWorking
      ? 0.22
      : isThinking
        ? -0.06
        : lipSync.isUserSpeaking
          ? Math.sin(elapsed * 4.0) * 0.055
          : lipSync.isSpeaking
            ? Math.sin(elapsed * 3.4) * 0.032
            : Math.sin(elapsed * 0.8) * 0.015;
    const yaw = isWorking
      ? 0.26
      : isThinking
        ? -0.14
        : lipSync.isSpeaking
          ? Math.sin(elapsed * 1.9) * 0.04
          : Math.sin(elapsed * 0.55) * 0.03;
    const roll = isThinking
      ? 0.07
      : lipSync.isUserSpeaking
        ? 0.04
        : Math.sin(elapsed * 1.4) * 0.025;

    rig.headBone.rotation.x = THREE.MathUtils.damp(
      rig.headBone.rotation.x,
      pitch,
      5.5,
      dt
    );
    rig.headBone.rotation.y = THREE.MathUtils.damp(
      rig.headBone.rotation.y,
      yaw,
      5.5,
      dt
    );
    rig.headBone.rotation.z = THREE.MathUtils.damp(
      rig.headBone.rotation.z,
      roll,
      5.5,
      dt
    );
  }

  if (rig.neckBone) {
    rig.neckBone.rotation.y = THREE.MathUtils.damp(
      rig.neckBone.rotation.y,
      isWorking ? 0.14 : Math.sin(elapsed * 0.6) * 0.02,
      4.5,
      dt
    );
  }

  if (rig.spineBone) {
    const breathPitch = Math.sin(elapsed * 1.7) * 0.012 + (isWorking ? 0.06 : 0);
    rig.spineBone.rotation.x = THREE.MathUtils.damp(
      rig.spineBone.rotation.x,
      breathPitch,
      4.5,
      dt
    );
  }

  const eyeYaw = isWorking ? 0.14 : isThinking ? -0.12 : Math.sin(elapsed * 0.65) * 0.04;
  if (rig.leftEyeBone) {
    rig.leftEyeBone.rotation.y = THREE.MathUtils.damp(
      rig.leftEyeBone.rotation.y,
      eyeYaw,
      12,
      dt
    );
  }
  if (rig.rightEyeBone) {
    rig.rightEyeBone.rotation.y = THREE.MathUtils.damp(
      rig.rightEyeBone.rotation.y,
      eyeYaw,
      12,
      dt
    );
  }

  if (rig.leftArmBone) {
    const lPose = isWorking
      ? -0.45 + Math.sin(elapsed * 9.0) * 0.03
      : lipSync.isSpeaking
        ? -0.12 + Math.sin(elapsed * 2.5) * 0.08
        : 0;
    rig.leftArmBone.rotation.x = THREE.MathUtils.damp(
      rig.leftArmBone.rotation.x,
      lPose,
      5,
      dt
    );
  }
  if (rig.rightArmBone) {
    const rPose = isWorking
      ? -0.45 + Math.cos(elapsed * 9.4) * 0.03
      : lipSync.isSpeaking
        ? -0.1 + Math.cos(elapsed * 2.2) * 0.07
        : 0;
    rig.rightArmBone.rotation.x = THREE.MathUtils.damp(
      rig.rightArmBone.rotation.x,
      rPose,
      5,
      dt
    );
  }
}

export function AssistantScene({
  graphicsQuality,
  ambientMood,
  cameraPreset,
  resetCameraTrigger,
  zoomRequest,
  drawerOffsetActive,
  customModelUrl,
  telemetry,
  onCustomModelError,
  getLipSyncFrame,
}: AssistantSceneProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const getLipSyncRef = useRef(getLipSyncFrame);
  getLipSyncRef.current = getLipSyncFrame;

  const telemetryRef = useRef(telemetry);
  telemetryRef.current = telemetry;

  const moodRef = useRef(ambientMood);
  moodRef.current = ambientMood;

  const drawerOffsetRef = useRef(drawerOffsetActive);
  drawerOffsetRef.current = drawerOffsetActive;

  const presetRef = useRef<CameraPreset>(cameraPreset);
  const cameraTransitionActiveRef = useRef(false);
  const pendingZoomDirRef = useRef<'in' | 'out' | null>(null);
  const onCustomModelErrorRef = useRef(onCustomModelError);
  onCustomModelErrorRef.current = onCustomModelError;

  const sceneRef = useRef<THREE.Scene | null>(null);
  const builtInCharRef = useRef<HumanoidCharacter | null>(null);
  const customRigRef = useRef<CustomGlbRig | null>(null);

  const [webglUnavailable, setWebglUnavailable] = useState(false);

  useEffect(() => {
    presetRef.current = cameraPreset;
    cameraTransitionActiveRef.current = true;
  }, [cameraPreset, resetCameraTrigger]);

  useEffect(() => {
    if (zoomRequest) {
      cameraTransitionActiveRef.current = false;
      pendingZoomDirRef.current = zoomRequest.dir;
    }
  }, [zoomRequest]);

  // Load or unload user-selected .glb/.gltf model with blendshapes inside MYRA's 3D room
  useEffect(() => {
    const scene = sceneRef.current;
    const builtIn = builtInCharRef.current;
    if (!scene || !builtIn) return;

    const cleanupCustom = () => {
      const existing = customRigRef.current;
      if (existing) {
        scene.remove(existing.group);
        existing.group.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.geometry) mesh.geometry.dispose();
          if (mesh.material) {
            const mats = Array.isArray(mesh.material)
              ? mesh.material
              : [mesh.material];
            mats.forEach((m) => m.dispose());
          }
        });
        customRigRef.current = null;
      }
      builtIn.root.visible = true;
    };

    if (!customModelUrl) {
      cleanupCustom();
      return;
    }

    let cancelled = false;
    const loader = new GLTFLoader();
    loader.load(
      customModelUrl,
      (gltf) => {
        if (cancelled) return;
        cleanupCustom();

        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        box.getSize(size);
        const targetHeight = 1.62;
        const scale = size.y > 0.01 ? targetHeight / size.y : 1;
        model.scale.setScalar(scale);

        box.setFromObject(model);
        const center = new THREE.Vector3();
        box.getCenter(center);
        model.position.x -= center.x;
        model.position.z -= center.z - 0.14;
        model.position.y -= box.min.y - 0.012;

        const morphMeshes: THREE.Mesh[] = [];
        let headBone: THREE.Object3D | null = null;
        let neckBone: THREE.Object3D | null = null;
        let spineBone: THREE.Object3D | null = null;
        let leftEyeBone: THREE.Object3D | null = null;
        let rightEyeBone: THREE.Object3D | null = null;
        let leftArmBone: THREE.Object3D | null = null;
        let rightArmBone: THREE.Object3D | null = null;

        model.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
              morphMeshes.push(mesh);
            }
          }
          const lower = obj.name.toLowerCase();
          if (!headBone && /\bhead\b|mixamorighead/i.test(lower)) {
            headBone = obj;
          } else if (!neckBone && /\bneck\b|mixamorigneck/i.test(lower)) {
            neckBone = obj;
          } else if (!spineBone && /spine1|upperchest|chest/i.test(lower)) {
            spineBone = obj;
          } else if (!leftEyeBone && /lefteye|eye_l|eyel/i.test(lower)) {
            leftEyeBone = obj;
          } else if (!rightEyeBone && /righteye|eye_r|eyer/i.test(lower)) {
            rightEyeBone = obj;
          } else if (!leftArmBone && /leftarm|upperarm_l|leftupperarm/i.test(lower)) {
            leftArmBone = obj;
          } else if (!rightArmBone && /rightarm|upperarm_r|rightupperarm/i.test(lower)) {
            rightArmBone = obj;
          }
        });

        let mixer: THREE.AnimationMixer | null = null;
        if (gltf.animations && gltf.animations.length > 0) {
          mixer = new THREE.AnimationMixer(model);
          mixer.clipAction(gltf.animations[0]).play();
        }

        builtIn.root.visible = false;
        scene.add(model);
        customRigRef.current = {
          group: model,
          morphMeshes,
          headBone,
          neckBone,
          spineBone,
          leftEyeBone,
          rightEyeBone,
          leftArmBone,
          rightArmBone,
          mixer,
        };
      },
      undefined,
      (err) => {
        if (cancelled) return;
        cleanupCustom();
        onCustomModelErrorRef.current?.(
          err instanceof Error
            ? err.message
            : 'Unable to load custom 3D GLB file.'
        );
      }
    );

    return () => {
      cancelled = true;
      cleanupCustom();
    };
  }, [customModelUrl]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const probeCanvas = document.createElement('canvas');
    const isSoftwareGl = detectSoftwareRenderer(probeCanvas);
    const highDetail =
      graphicsQuality === 'high'
        ? true
        : graphicsQuality === 'balanced'
          ? false
          : !isSoftwareGl;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: highDetail,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const dprCap = isSoftwareGl ? 1 : highDetail ? 2 : 1.35;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.9;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    scene.background = new THREE.Color('#dfd7de');
    scene.fog = null;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.24;
    roomEnv.dispose();
    pmrem.dispose();

    const initialPreset = CAMERA_PRESETS[presetRef.current];
    const camera = new THREE.PerspectiveCamera(
      38,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.08,
      35
    );
    camera.position.set(...initialPreset.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initialPreset.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 0.45;
    controls.maxDistance = 2.38;
    controls.minPolarAngle = Math.PI * 0.16;
    controls.maxPolarAngle = Math.PI * 0.62;
    controls.update();

    const onControlsStart = () => {
      cameraTransitionActiveRef.current = false;
    };
    controls.addEventListener('start', onControlsStart);

    // Calibrated 3-point warm portrait & studio bedroom lighting preventing highlight clipping
    const hemiLight = new THREE.HemisphereLight('#fff7f0', '#5e505a', 0.48);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#fff2e4', 1.12);
    keyLight.position.set(-1.2, 2.35, 2.05);
    if (!isSoftwareGl) {
      const shadowRes = highDetail ? 1024 : 512;
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(shadowRes, shadowRes);
      keyLight.shadow.camera.left = -2.2;
      keyLight.shadow.camera.right = 2.2;
      keyLight.shadow.camera.top = 2.4;
      keyLight.shadow.camera.bottom = -0.8;
      keyLight.shadow.camera.near = 0.4;
      keyLight.shadow.camera.far = 7.5;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    // Cool daylight window fill from left curtains
    const windowFillLight = new THREE.DirectionalLight('#e6f0ff', 0.42);
    windowFillLight.position.set(-2.1, 1.8, 0.35);
    scene.add(windowFillLight);

    // Subtle neon sign & desk accent rim bounce
    const neonAmbientLight = new THREE.PointLight('#e879f9', 0.58, 3.6, 1.6);
    neonAmbientLight.position.set(0.84, 1.62, -1.45);
    scene.add(neonAmbientLight);

    const deskGlowLight = new THREE.PointLight('#38bdf8', 0.34, 2.2, 1.6);
    deskGlowLight.position.set(0.55, 0.96, 0.08);
    scene.add(deskGlowLight);

    const anisotropy = renderer.capabilities.getMaxAnisotropy();
    const roomEnvironment = new MyraRoomEnvironment(
      !isSoftwareGl,
      anisotropy
    );
    scene.add(roomEnvironment.root);

    const character = new HumanoidCharacter(anisotropy, highDetail);
    builtInCharRef.current = character;
    scene.add(character.root);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const colorPrimary = new THREE.Color('#38bdf8');
    const colorSecondary = new THREE.Color('#e879f9');
    const lookTarget = new THREE.Vector3(...initialPreset.pos);
    const zoomDirVec = new THREE.Vector3();

    const handleResize = () => {
      if (!container) return;
      const width = Math.max(1, container.clientWidth);
      const height = Math.max(1, container.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    let contextLost = false;
    const onContextLost = (event: Event) => {
      event.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    let rafId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;

    const afterDraw = (callback: () => void) => {
      if (disposed) return;
      if (isSoftwareGl) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          if (sync) {
            const checkFence = () => {
              if (disposed) return;
              const status = gl.clientWaitSync(sync, 0, 0);
              if (
                status === gl.ALREADY_SIGNALED ||
                status === gl.CONDITION_SATISFIED ||
                status === gl.WAIT_FAILED
              ) {
                gl.deleteSync(sync);
                callback();
              } else {
                rafId = window.requestAnimationFrame(checkFence);
              }
            };
            rafId = window.requestAnimationFrame(checkFence);
            return;
          }
        }
      }
      rafId = window.requestAnimationFrame(callback);
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      if (!contextLost) {
        const moodPalette = MOOD_COLORS[moodRef.current] ?? MOOD_COLORS.cyan;
        colorPrimary.set(moodPalette.primary);
        colorSecondary.set(moodPalette.secondary);
        deskGlowLight.color.lerp(colorPrimary, dt * 3);
        neonAmbientLight.color.lerp(colorSecondary, dt * 3);

        // Handle explicit Zoom In / Zoom Out toolbar steps smoothly
        if (pendingZoomDirRef.current) {
          const dir = pendingZoomDirRef.current;
          pendingZoomDirRef.current = null;
          zoomDirVec.subVectors(camera.position, controls.target);
          const curDist = zoomDirVec.length();
          if (curDist > 0.001) {
            const nextDist = THREE.MathUtils.clamp(
              dir === 'in' ? curDist * 0.82 : curDist * 1.22,
              controls.minDistance,
              controls.maxDistance
            );
            zoomDirVec.normalize().multiplyScalar(nextDist);
            camera.position.copy(controls.target).add(zoomDirVec);
          }
        }

        const targetPreset = CAMERA_PRESETS[presetRef.current];
        const drawerShiftX = drawerOffsetRef.current
          ? presetRef.current === 'closeup'
            ? 0.1
            : 0.28
          : 0;

        if (cameraTransitionActiveRef.current) {
          camera.position.x = THREE.MathUtils.damp(
            camera.position.x,
            targetPreset.pos[0],
            6.2,
            dt
          );
          camera.position.y = THREE.MathUtils.damp(
            camera.position.y,
            targetPreset.pos[1],
            6.2,
            dt
          );
          camera.position.z = THREE.MathUtils.damp(
            camera.position.z,
            targetPreset.pos[2],
            6.2,
            dt
          );
          controls.target.y = THREE.MathUtils.damp(
            controls.target.y,
            targetPreset.target[1],
            6.2,
            dt
          );
          controls.target.z = THREE.MathUtils.damp(
            controls.target.z,
            targetPreset.target[2],
            6.2,
            dt
          );

          const dist = Math.hypot(
            camera.position.x - targetPreset.pos[0],
            camera.position.y - targetPreset.pos[1],
            camera.position.z - targetPreset.pos[2]
          );
          if (dist < 0.015) {
            cameraTransitionActiveRef.current = false;
          }
        }

        controls.target.x = THREE.MathUtils.damp(
          controls.target.x,
          targetPreset.target[0] + drawerShiftX,
          6,
          dt
        );
        controls.update();

        // Keep 360-degree camera safely inside interior room walls
        camera.position.x = THREE.MathUtils.clamp(camera.position.x, -1.96, 1.96);
        camera.position.y = THREE.MathUtils.clamp(camera.position.y, 0.34, 2.55);
        camera.position.z = THREE.MathUtils.clamp(camera.position.z, -1.62, 2.24);

        const lipSync = getLipSyncRef.current();
        roomEnvironment.update(
          dt,
          elapsed,
          telemetryRef.current,
          Boolean(lipSync.isWorking)
        );

        lookTarget.copy(camera.position);

        if (customRigRef.current) {
          driveCustomGlbRig(customRigRef.current, dt, elapsed, lipSync);
        } else {
          character.update(
            dt,
            elapsed,
            lipSync,
            lookTarget,
            roomEnvironment.laptopAnchor
          );
        }

        renderer.render(scene, camera);
      }

      afterDraw(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlsStart);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener(
        'webglcontextrestored',
        onContextRestored
      );

      sceneRef.current = null;
      builtInCharRef.current = null;

      controls.dispose();
      character.dispose();
      roomEnvironment.dispose();
      envTarget.dispose();
      renderer.dispose();

      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [graphicsQuality]);

  if (webglUnavailable) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-[#050711] px-6 text-center">
        <div className="max-w-md rounded-2xl border border-cyan-500/30 bg-[#0b1020] p-6">
          <h2 className="text-base font-semibold text-white">
            WebGL 3D Context Unavailable
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-slate-300">
            Your browser or graphics driver blocked WebGL hardware acceleration.
            Voice &amp; text conversation still work normally. Enable hardware
            acceleration in Chrome/Edge settings to view MYRA in 3D.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      aria-label="MYRA AI 3D Room and Interactive Human Assistant"
      className="fixed inset-0 z-0 h-full w-full overflow-hidden bg-[#eae4ea]"
    />
  );
}
