import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {
  AmbientMood,
  CameraPreset,
  GraphicsQuality,
  LipSyncFrame,
  SceneTelemetryData,
} from '../types/assistant';
import { MyraRoomEnvironment } from './MyraRoomEnvironment';

export interface CameraZoomRequest {
  id: number;
  dir: 'in' | 'out';
}

export interface RoomAvatarAnchor {
  centerX: number;
  headTopY: number;
  feetBottomY: number;
  seatY: number;
  viewportWidth: number;
  viewportHeight: number;
  azimuthRad: number;
}

interface AssistantSceneProps {
  graphicsQuality: GraphicsQuality;
  ambientMood: AmbientMood;
  cameraPreset: CameraPreset;
  autoRotate360: boolean;
  resetCameraTrigger: number;
  zoomRequest?: CameraZoomRequest | null;
  drawerOffsetActive: boolean;
  telemetry: SceneTelemetryData;
  getLipSyncFrame: () => LipSyncFrame;
  onAnchorUpdate?: (anchor: RoomAvatarAnchor) => void;
  onUserOrbitStart?: () => void;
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

export function AssistantScene({
  graphicsQuality,
  ambientMood,
  cameraPreset,
  autoRotate360,
  resetCameraTrigger,
  zoomRequest,
  drawerOffsetActive,
  telemetry,
  getLipSyncFrame,
  onAnchorUpdate,
  onUserOrbitStart,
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

  const autoRotateRef = useRef(autoRotate360);
  autoRotateRef.current = autoRotate360;

  const onAnchorUpdateRef = useRef(onAnchorUpdate);
  onAnchorUpdateRef.current = onAnchorUpdate;

  const onUserOrbitStartRef = useRef(onUserOrbitStart);
  onUserOrbitStartRef.current = onUserOrbitStart;

  const presetRef = useRef<CameraPreset>(cameraPreset);
  const cameraTransitionActiveRef = useRef(false);
  const pendingZoomDirRef = useRef<'in' | 'out' | null>(null);

  const [webglUnavailable, setWebglUnavailable] = useState(false);

  useEffect(() => {
    presetRef.current = cameraPreset;
    cameraTransitionActiveRef.current = true;
  }, [cameraPreset, resetCameraTrigger]);

  useEffect(() => {
    if (autoRotate360) {
      cameraTransitionActiveRef.current = false;
    }
  }, [autoRotate360]);

  useEffect(() => {
    if (zoomRequest) {
      cameraTransitionActiveRef.current = false;
      pendingZoomDirRef.current = zoomRequest.dir;
    }
  }, [zoomRequest]);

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
    renderer.domElement.style.cursor = 'grab';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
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
    const initWidth = Math.max(1, container.clientWidth);
    const initHeight = Math.max(1, container.clientHeight);
    const initAspect = initWidth / initHeight;
    const camera = new THREE.PerspectiveCamera(
      initAspect < 0.78 ? 44 : 38,
      initAspect,
      0.08,
      35
    );
    camera.position.set(...initialPreset.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initialPreset.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.075;
    controls.enablePan = false;
    // Enable full 360-degree horizontal rotation around MYRA and her room
    controls.enableRotate = true;
    controls.rotateSpeed = 0.72;
    controls.autoRotateSpeed = 1.85;
    controls.minDistance = 0.45;
    controls.maxDistance = 2.38;
    controls.minPolarAngle = Math.PI * 0.16;
    controls.maxPolarAngle = Math.PI * 0.62;
    controls.update();

    const onControlsStart = () => {
      cameraTransitionActiveRef.current = false;
      renderer.domElement.style.cursor = 'grabbing';
      onUserOrbitStartRef.current?.();
    };
    const onControlsEnd = () => {
      renderer.domElement.style.cursor = 'grab';
    };
    controls.addEventListener('start', onControlsStart);
    controls.addEventListener('end', onControlsEnd);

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

    const windowFillLight = new THREE.DirectionalLight('#e6f0ff', 0.42);
    windowFillLight.position.set(-2.1, 1.8, 0.35);
    scene.add(windowFillLight);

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

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const colorPrimary = new THREE.Color('#38bdf8');
    const colorSecondary = new THREE.Color('#e879f9');
    const zoomDirVec = new THREE.Vector3();
    const headWorld = new THREE.Vector3(0, 1.38, 0.03);
    const feetWorld = new THREE.Vector3(0, 0.016, 0.06);
    const seatWorld = new THREE.Vector3(0, 0.456, 0.03);
    const projVec = new THREE.Vector3();

    const handleResize = () => {
      if (!container) return;
      const width = Math.max(1, container.clientWidth);
      const height = Math.max(1, container.clientHeight);
      const aspect = width / height;
      camera.fov = aspect < 0.78 ? 44 : 38;
      camera.aspect = aspect;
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

        controls.autoRotate = Boolean(autoRotateRef.current);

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
        const drawerShiftX =
          drawerOffsetRef.current && container.clientWidth >= 768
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

        if (!autoRotateRef.current) {
          controls.target.x = THREE.MathUtils.damp(
            controls.target.x,
            targetPreset.target[0] + drawerShiftX,
            6,
            dt
          );
        } else {
          controls.target.x = THREE.MathUtils.damp(
            controls.target.x,
            0.02 + drawerShiftX,
            4,
            dt
          );
        }
        controls.update();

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

        renderer.render(scene, camera);

        const anchorCb = onAnchorUpdateRef.current;
        if (anchorCb) {
          const vw = Math.max(1, container.clientWidth);
          const vh = Math.max(1, container.clientHeight);
          camera.updateMatrixWorld();

          projVec.copy(headWorld).project(camera);
          const headTopY = (-projVec.y * 0.5 + 0.5) * vh;

          projVec.copy(feetWorld).project(camera);
          const feetBottomY = (-projVec.y * 0.5 + 0.5) * vh;

          projVec.copy(seatWorld).project(camera);
          const centerX = (projVec.x * 0.5 + 0.5) * vw;
          const seatY = (-projVec.y * 0.5 + 0.5) * vh;

          const azimuthRad = Math.atan2(
            camera.position.x - seatWorld.x,
            camera.position.z - seatWorld.z
          );

          anchorCb({
            centerX,
            headTopY,
            feetBottomY,
            seatY,
            viewportWidth: vw,
            viewportHeight: vh,
            azimuthRad,
          });
        }
      }

      afterDraw(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlsStart);
      controls.removeEventListener('end', onControlsEnd);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener(
        'webglcontextrestored',
        onContextRestored
      );

      controls.dispose();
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
      <div className="fixed inset-0 z-0 bg-gradient-to-b from-[#e4dce2] via-[#d7ced8] to-[#bfb6c4]" />
    );
  }

  return (
    <div
      ref={mountRef}
      aria-label="MYRA Personal Studio Room Background"
      className="fixed inset-0 z-0 h-full w-full overflow-hidden bg-[#eae4ea]"
    />
  );
}
