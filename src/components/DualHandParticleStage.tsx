import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  Camera,
  CameraOff,
  EyeOff,
  Hand,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { EnergyCoreSystem } from '../three/EnergyCoreSystem';
import { HolographicHandRig } from '../three/HolographicHandRig';
import type {
  AmbientMood,
  DualHandFrameSnapshot,
  ParticleGestureState,
  TrackedHandData,
} from '../types/assistant';

interface DualHandParticleStageProps {
  ambientMood: AmbientMood;
  cameraStatus: 'off' | 'starting' | 'active' | 'error' | 'inactive';
  gestureEnabled: boolean;
  hudHidden: boolean;
  suppressedByOverlay: boolean;
  subscribeDualHands: (
    listener: (frame: DualHandFrameSnapshot) => void
  ) => () => void;
  onGestureStateChange: (state: ParticleGestureState) => void;
  onParticleVoiceEvent: (event: 'welcome' | 'released' | 'together') => void;
  onToggleCamera: () => void;
  onToggleGestureControl: () => void;
  onHideParticles: () => void;
}

const STATE_LABELS: Record<ParticleGestureState, string> = {
  idle: 'Energy Core · Standby',
  orbit_float: 'Both Hands Open · Core Active',
  explosion: 'Fists Opened · Energy Shockwave',
  reconstruct_sphere: 'Fists Closed · Core Reconstructing',
  expand: 'Hands Apart · Core Expanding',
  compress: 'Hands Together · Core Compressing',
  magnetic_field: 'One Hand · Magnetic Manipulation',
};

const STATE_TONE_CLASSES: Record<ParticleGestureState, string> = {
  idle: 'text-cyan-200',
  orbit_float: 'text-cyan-200',
  explosion: 'text-purple-200',
  reconstruct_sphere: 'text-emerald-200',
  expand: 'text-sky-200',
  compress: 'text-indigo-200',
  magnetic_field: 'text-cyan-100',
};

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
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(
      rendererStr
    );
  } catch {
    return true;
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

interface SmoothedHand {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  tiltRad: number;
  isFist: boolean;
  isOpenPalm: boolean;
}

function createEmptySmoothedHand(): SmoothedHand {
  return {
    active: false,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    scale: 0.14,
    tiltRad: 0,
    isFist: false,
    isOpenPalm: false,
  };
}

export function DualHandParticleStage({
  ambientMood,
  cameraStatus,
  gestureEnabled,
  hudHidden,
  suppressedByOverlay,
  subscribeDualHands,
  onGestureStateChange,
  onParticleVoiceEvent,
  onToggleCamera,
  onToggleGestureControl,
  onHideParticles,
}: DualHandParticleStageProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [gestureState, setGestureState] = useState<ParticleGestureState>('idle');
  const [handsCount, setHandsCount] = useState(0);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [useScreenBlend, setUseScreenBlend] = useState(false);

  const latestDualFrameRef = useRef<DualHandFrameSnapshot>({
    hands: [],
    handsCount: 0,
    handDistance: null,
    timestamp: 0,
  });
  const gestureEnabledRef = useRef(gestureEnabled);
  gestureEnabledRef.current = gestureEnabled;

  const ambientMoodRef = useRef(ambientMood);
  ambientMoodRef.current = ambientMood;

  const callbacksRef = useRef({
    onGestureStateChange,
    onParticleVoiceEvent,
  });
  callbacksRef.current = {
    onGestureStateChange,
    onParticleVoiceEvent,
  };

  const resetPulseRef = useRef<(() => void) | null>(null);
  const pointerWorldRef = useRef({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    lastMoveMs: 0,
  });
  const welcomedForEnableRef = useRef(false);

  useEffect(() => {
    if (gestureEnabled) {
      if (!welcomedForEnableRef.current) {
        welcomedForEnableRef.current = true;
        callbacksRef.current.onParticleVoiceEvent('welcome');
      }
    } else {
      welcomedForEnableRef.current = false;
    }
  }, [gestureEnabled]);

  useEffect(() => {
    return subscribeDualHands((frame) => {
      latestDualFrameRef.current = frame;
      setHandsCount(frame.handsCount);
    });
  }, [subscribeDualHands]);

  // Pointer fallback for mouse magnetic exploration when webcam hands are absent
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = -((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1);
      const wx = nx * 4.4;
      const wy = ny * 2.55;
      const prev = pointerWorldRef.current;
      pointerWorldRef.current = {
        active: true,
        x: wx,
        y: wy,
        vx: wx - prev.x,
        vy: wy - prev.y,
        lastMoveMs: performance.now(),
      };
    };
    const onPointerLeave = () => {
      pointerWorldRef.current.active = false;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerleave', onPointerLeave);
    };
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    // On GPU hardware we run EffectComposer + UnrealBloomPass over opaque black clear + screen blend,
    // keeping MYRA's face 100% visible while radiating real HDR bloom.
    const enableBloomComposer = !isSoftwareGl;
    setUseScreenBlend(enableBloomComposer);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: !enableBloomComposer,
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const pixelRatio = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.setClearColor(0x000000, enableBloomComposer ? 1 : 0);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    const scene = new THREE.Scene();

    // Balanced studio key, fill & rim lighting paired with dynamic core + hand point lights
    const hemiLight = new THREE.HemisphereLight(0x67e8f9, 0x1e1b4b, 1.05);
    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 1.35);
    keyLight.position.set(4, 6, 5);
    const rimLight = new THREE.DirectionalLight(0xa855f7, 0.95);
    rimLight.position.set(-5, 3, -4);
    scene.add(hemiLight, keyLight, rimLight);

    const camera = new THREE.PerspectiveCamera(48, width / Math.max(1, height), 0.1, 60);
    camera.position.set(0, 0.06, 7.6);
    camera.lookAt(0, -0.22, 0);

    // ─── Composite 3D Energy Core & Two Realistic Holographic Hands ──────
    const energyCore = new EnergyCoreSystem(pixelRatio);
    scene.add(energyCore.group);

    const leftHoloHand = new HolographicHandRig({
      side: 'left',
      primaryColor: 0x22d3ee,
      accentColor: 0x3b82f6,
    });
    const rightHoloHand = new HolographicHandRig({
      side: 'right',
      primaryColor: 0xa855f7,
      accentColor: 0x38bdf8,
    });
    scene.add(leftHoloHand.group, rightHoloHand.group);

    // ─── Post-Processing Volumetric Bloom (GPU) ──────────────────────────
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    if (enableBloomComposer) {
      composer = new EffectComposer(renderer);
      composer.setSize(width, height);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.floor(width / 2), Math.floor(height / 2)),
        0.72, // strength
        0.54, // radius
        0.26  // threshold
      );
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    }

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // ─── Physics & Camera Choreography State ──────────────────────────────
    const smoothedHands: [SmoothedHand, SmoothedHand] = [
      createEmptySmoothedHand(),
      createEmptySmoothedHand(),
    ];
    let currentState: ParticleGestureState = 'idle';
    let lastReportedState: ParticleGestureState = 'idle';
    let wasBothFists = false;
    let bothFistsSeenAt = 0;
    let explosionTimer = 0;
    let explosionCooldown = 0;
    let prevHandSeparation = 0.36;
    let formationScale = 1.0;
    let targetFormationScale = 1.0;
    let sphereYaw = 0;
    let spherePitch = 0;
    let gestureStabilityFrames = 0;
    let candidateState: ParticleGestureState = 'idle';

    // Camera smooth targets
    let camX = 0;
    let camY = 0.06;
    let camZ = 7.6;
    let lookX = 0;
    let lookY = -0.22;

    const reportState = (next: ParticleGestureState) => {
      currentState = next;
      if (next !== lastReportedState) {
        if (next === 'orbit_float' && lastReportedState === 'idle') {
          callbacksRef.current.onParticleVoiceEvent('welcome');
        }
        lastReportedState = next;
        setGestureState(next);
        callbacksRef.current.onGestureStateChange(next);
      }
    };

    resetPulseRef.current = () => {
      explosionTimer = 0;
      wasBothFists = false;
      targetFormationScale = 1.0;
      reportState('reconstruct_sphere');
      energyCore.resetReconstruct();
    };

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      const pr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(pr);
      renderer.setSize(w, h);
      energyCore.setPixelRatio(pr);
      if (composer) {
        composer.setSize(w, h);
      }
      if (bloomPass) {
        bloomPass.resolution.set(Math.floor(w / 2), Math.floor(h / 2));
      }
    };
    window.addEventListener('resize', handleResize);

    // ─── Animation & Physics Tick ─────────────────────────────────────────
    let frameId = 0;
    let destroyed = false;
    let lastTimeMs = performance.now();
    let elapsed = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (destroyed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const mapHandToWorld = (hand: TrackedHandData) => {
      const wx = (hand.mirroredX - 0.5) * 8.0;
      const wy = -(hand.palmY - 0.5) * 5.0 + energyCore.coreCenter.y * 0.45;
      const wz = clamp(
        (hand.palmScale - 0.14) * 12.0 - hand.palmZ * 5.5,
        -1.6,
        2.0
      );
      return { wx, wy, wz };
    };

    const tick = () => {
      if (destroyed) return;
      const nowMs = performance.now();
      const dt = clamp((nowMs - lastTimeMs) / 1000, 0.008, 0.05);
      lastTimeMs = nowMs;
      elapsed += dt;

      if (explosionTimer > 0) explosionTimer = Math.max(0, explosionTimer - dt);
      if (explosionCooldown > 0) explosionCooldown = Math.max(0, explosionCooldown - dt);

      const frame = latestDualFrameRef.current;
      const trackingActive =
        gestureEnabledRef.current &&
        nowMs - frame.timestamp < 1400 &&
        frame.handsCount > 0;
      const activeHands = trackingActive ? frame.hands : [];

      // Assign live tracked hands cleanly to Left (Cyan) and Right (Violet) holographic rigs
      let trackedLeft: TrackedHandData | null = null;
      let trackedRight: TrackedHandData | null = null;
      if (activeHands.length >= 2) {
        const sorted = [...activeHands].sort((a, b) => a.mirroredX - b.mirroredX);
        trackedLeft = sorted[0];
        trackedRight = sorted[1];
      } else if (activeHands.length === 1) {
        if (activeHands[0].mirroredX < 0.5) {
          trackedLeft = activeHands[0];
        } else {
          trackedRight = activeHands[0];
        }
      }

      // Bind smoothedHands[0] strictly to trackedLeft and smoothedHands[1] to trackedRight
      // so dropping one hand never causes the remaining hand to jump across the screen.
      const slotSources: [TrackedHandData | null, TrackedHandData | null] = [
        trackedLeft,
        trackedRight,
      ];
      for (let h = 0; h < 2; h++) {
        const src = slotSources[h];
        const sm = smoothedHands[h];
        if (src && src.detected) {
          const { wx, wy, wz } = mapHandToWorld(src);
          if (!sm.active) {
            sm.active = true;
            sm.x = wx;
            sm.y = wy;
            sm.z = wz;
            sm.vx = 0;
            sm.vy = 0;
            sm.vz = 0;
            sm.scale = src.palmScale;
            sm.tiltRad = src.tiltRad;
          } else {
            const nx = damp(sm.x, wx, 17, dt);
            const ny = damp(sm.y, wy, 17, dt);
            const nz = damp(sm.z, wz, 14, dt);
            sm.vx = (nx - sm.x) / dt;
            sm.vy = (ny - sm.y) / dt;
            sm.vz = (nz - sm.z) / dt;
            sm.x = nx;
            sm.y = ny;
            sm.z = nz;
            sm.scale = damp(sm.scale, src.palmScale, 12, dt);
            sm.tiltRad = damp(sm.tiltRad, src.tiltRad, 12, dt);
          }
          sm.isFist = src.isFist;
          sm.isOpenPalm = src.isOpenPalm;
        } else {
          sm.active = false;
          sm.vx *= 0.8;
          sm.vy *= 0.8;
          sm.vz *= 0.8;
        }
      }

      // ─── Evaluate Dual-Hand & Single-Hand Gesture States ───────────────
      let desiredState: ParticleGestureState = 'idle';
      const pointerActive =
        pointerWorldRef.current.active &&
        nowMs - pointerWorldRef.current.lastMoveMs < 900;

      let targetCamX = Math.sin(elapsed * 0.28) * 0.26;
      let targetCamY = 0.06 + Math.cos(elapsed * 0.35) * 0.08;
      let targetCamZ = 7.6;
      let targetLookX = 0;
      let targetLookY = -0.22;

      if (smoothedHands[0].active && smoothedHands[1].active) {
        const h0 = smoothedHands[0];
        const h1 = smoothedHands[1];
        const sep = Math.hypot(h0.x - h1.x, h0.y - h1.y);
        const sepVel = (sep - prevHandSeparation) / dt;
        prevHandSeparation = damp(prevHandSeparation, sep, 12, dt);

        const mappedScale = clamp(0.5 + (sep / 5.4) * 1.85, 0.52, 2.35);
        targetFormationScale = damp(targetFormationScale, mappedScale, 9, dt);

        const midX = (h0.x + h1.x) * 0.5;
        const midY = (h0.y + h1.y) * 0.5;
        sphereYaw = damp(sphereYaw, midX * 0.28 + elapsed * 0.24, 5, dt);
        spherePitch = damp(spherePitch, -midY * 0.22, 5, dt);

        targetCamX = clamp(midX * 0.26, -0.7, 0.7);
        targetCamY = 0.08 + clamp(midY * 0.14, -0.3, 0.3);
        targetLookX = midX * 0.1;

        const bothFists = h0.isFist && h1.isFist;
        const bothOpen = h0.isOpenPalm && h1.isOpenPalm;

        if (bothFists) {
          wasBothFists = true;
          bothFistsSeenAt = nowMs;
          desiredState = 'reconstruct_sphere';
          targetCamZ = 7.15;
        } else if (
          bothOpen &&
          wasBothFists &&
          nowMs - bothFistsSeenAt < 1350 &&
          explosionCooldown <= 0
        ) {
          wasBothFists = false;
          explosionTimer = 1.35;
          explosionCooldown = 1.45;
          desiredState = 'explosion';
          targetCamZ = 8.3;
          energyCore.triggerExplosionShockwave();
          callbacksRef.current.onParticleVoiceEvent('released');
        } else if (explosionTimer > 0) {
          desiredState = 'explosion';
          targetCamZ = 8.25;
        } else if (!bothFists && (sepVel > 0.5 || sep > 2.95)) {
          desiredState = 'expand';
          targetCamZ = 8.05;
        } else if (!bothFists && (sepVel < -0.5 || sep < 1.45)) {
          desiredState = 'compress';
          targetCamZ = 7.25;
        } else if (bothOpen) {
          if (nowMs - bothFistsSeenAt > 1400) {
            wasBothFists = false;
          }
          desiredState = 'orbit_float';
          targetCamZ = 7.65;
        } else {
          desiredState = 'orbit_float';
          targetCamZ = 7.6;
        }

        if (
          desiredState === 'reconstruct_sphere' &&
          currentState !== 'reconstruct_sphere'
        ) {
          callbacksRef.current.onParticleVoiceEvent('together');
        }
      } else if (smoothedHands[0].active !== smoothedHands[1].active) {
        wasBothFists = false;
        const singleHand = smoothedHands[0].active
          ? smoothedHands[0]
          : smoothedHands[1];
        if (explosionTimer > 0) {
          desiredState = 'explosion';
          targetCamZ = 8.2;
        } else {
          desiredState = 'magnetic_field';
          targetCamX = clamp(singleHand.x * 0.2, -0.55, 0.55);
          targetLookX = singleHand.x * 0.08;
        }
        targetFormationScale = damp(
          targetFormationScale,
          singleHand.isFist ? 0.78 : 1.08,
          4,
          dt
        );
        sphereYaw += dt * 0.25;
      } else {
        wasBothFists = false;
        if (explosionTimer > 0) {
          desiredState = 'explosion';
          targetCamZ = 8.2;
        } else if (pointerActive) {
          desiredState = 'magnetic_field';
        } else {
          desiredState = 'idle';
        }
        targetFormationScale = damp(targetFormationScale, 1.0, 3.2, dt);
        sphereYaw += dt * 0.28;
        spherePitch = damp(spherePitch, Math.sin(elapsed * 0.45) * 0.14, 3, dt);
      }

      if (desiredState === 'explosion' || desiredState === 'reconstruct_sphere') {
        gestureStabilityFrames = 3;
        reportState(desiredState);
      } else if (desiredState === candidateState) {
        gestureStabilityFrames += 1;
        if (gestureStabilityFrames >= 2) {
          reportState(desiredState);
        }
      } else {
        candidateState = desiredState;
        gestureStabilityFrames = 1;
      }

      formationScale = damp(formationScale, targetFormationScale, 8, dt);

      // Dynamic UnrealBloom boost during explosion/expansion
      if (bloomPass) {
        const targetBloom =
          currentState === 'explosion'
            ? 1.18
            : currentState === 'expand' || currentState === 'reconstruct_sphere'
              ? 0.9
              : 0.72;
        bloomPass.strength = damp(bloomPass.strength, targetBloom, 6, dt);
      }

      // Smooth 3D Camera Movement
      camX = damp(camX, targetCamX, 3.6, dt);
      camY = damp(camY, targetCamY, 3.6, dt);
      camZ = damp(camZ, targetCamZ, 3.8, dt);
      lookX = damp(lookX, targetLookX, 3.6, dt);
      lookY = damp(lookY, targetLookY, 3.6, dt);
      camera.position.set(camX, camY, camZ);
      camera.lookAt(lookX, lookY, 0);

      // Update Articulated Holographic 3D Hands
      const arcBoost =
        currentState === 'reconstruct_sphere' || currentState === 'magnetic_field'
          ? 1.0
          : currentState === 'orbit_float'
            ? 0.65
            : 0.4;
      leftHoloHand.update(trackedLeft, elapsed, dt, energyCore.coreCenter, arcBoost);
      rightHoloHand.update(trackedRight, elapsed, dt, energyCore.coreCenter, arcBoost);

      const singleActiveHand =
        smoothedHands[0].active !== smoothedHands[1].active
          ? smoothedHands[0].active
            ? smoothedHands[0]
            : smoothedHands[1]
          : null;
      const magActive =
        Boolean(singleActiveHand) ||
        (!smoothedHands[0].active &&
          !smoothedHands[1].active &&
          pointerActive);

      energyCore.step({
        dt,
        elapsed,
        currentState,
        formationScale,
        sphereYaw,
        spherePitch,
        dualHandsActive: smoothedHands[0].active && smoothedHands[1].active,
        hand0: smoothedHands[0],
        hand1: smoothedHands[1],
        magActive,
        magX: singleActiveHand ? singleActiveHand.x : pointerWorldRef.current.x,
        magY: singleActiveHand ? singleActiveHand.y : pointerWorldRef.current.y,
        magZ: singleActiveHand ? singleActiveHand.z : 0.45,
        magVx: singleActiveHand
          ? singleActiveHand.vx
          : pointerWorldRef.current.vx * 18,
        magVy: singleActiveHand
          ? singleActiveHand.vy
          : pointerWorldRef.current.vy * 18,
        magIsFist: Boolean(singleActiveHand && singleActiveHand.isFist),
        magRadiusSq: (singleActiveHand ? 2.85 : 2.15) ** 2,
      });

      if (composer) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = window.requestAnimationFrame(tick);
    }

    return () => {
      destroyed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener(
        'webglcontextlost',
        handleContextLost
      );
      energyCore.dispose();
      leftHoloHand.dispose();
      rightHoloHand.dispose();
      composer?.dispose();
      renderer.dispose();
      if (container) container.innerHTML = '';
    };
  }, []);

  if (webglUnavailable) {
    return null;
  }

  return (
    <>
      {/* Isolated WebGL Energy Core Canvas (uses screen-blend HDR bloom on GPU & transparent alpha on software GL) */}
      <div
        ref={mountRef}
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 z-[5] overflow-hidden ${
          useScreenBlend ? 'mix-blend-screen' : ''
        }`}
      />

      {/* Compact Non-Occluding Energy Core Gesture HUD (Solid dark surface — zero backdrop-blur over WebGL, zero pulsing dots) */}
      {!hudHidden && !suppressedByOverlay && (
        <div
          aria-label="3D Particle Gesture Control Status"
          className="pointer-events-auto fixed top-[68px] left-1/2 z-20 flex max-w-[94vw] -translate-x-1/2 items-center gap-1.5 rounded-2xl border border-cyan-400/25 bg-[#080b16]/94 px-2.5 py-1.5 shadow-xl sm:top-[84px] sm:max-w-[calc(100vw-270px)] md:left-[calc(50%-115px)] lg:top-5 lg:left-1/2 lg:max-w-[calc(100vw-520px)]"
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
          <span
            className={`truncate text-[11px] font-semibold whitespace-nowrap ${STATE_TONE_CLASSES[gestureState]}`}
          >
            {STATE_LABELS[gestureState]}
          </span>

          <span className="h-3.5 w-px bg-white/15" aria-hidden="true" />

          <span className="font-mono-tabular shrink-0 text-[11px] text-slate-300 whitespace-nowrap">
            {gestureEnabled
              ? `${handsCount} ${handsCount === 1 ? 'Hand' : 'Hands'}`
              : 'Mouse / Off'}
          </span>

          <button
            type="button"
            onClick={onToggleCamera}
            aria-label={
              cameraStatus === 'active'
                ? 'Turn off webcam for energy core tracking'
                : 'Turn on webcam for energy core tracking'
            }
            aria-pressed={cameraStatus === 'active'}
            title="Webcam Permission (Processed Locally · Never Uploaded)"
            className={`inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors whitespace-nowrap ${
              cameraStatus === 'active'
                ? 'border-emerald-400/45 bg-emerald-500/20 text-emerald-100'
                : 'border-white/12 bg-white/[0.04] text-slate-300 hover:bg-white/[0.1] hover:text-white'
            }`}
          >
            {cameraStatus === 'active' ? (
              <Camera className="h-3 w-3" />
            ) : (
              <CameraOff className="h-3 w-3" />
            )}
            <span className="hidden sm:inline">Cam</span>
          </button>

          <button
            type="button"
            onClick={onToggleGestureControl}
            aria-label={
              gestureEnabled
                ? 'Disable dual-hand energy core control'
                : 'Enable dual-hand energy core control'
            }
            aria-pressed={gestureEnabled}
            title="Enable / Disable Dual-Hand Energy Core Gestures (Local Only)"
            className={`inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition-colors whitespace-nowrap ${
              gestureEnabled
                ? 'border-cyan-400/50 bg-cyan-500/22 text-cyan-100'
                : 'border-white/12 bg-white/[0.04] text-slate-300 hover:bg-white/[0.1] hover:text-white'
            }`}
          >
            <Hand className="h-3 w-3" />
            <span>{gestureEnabled ? 'Gestures On' : 'Enable Hands'}</span>
          </button>

          <button
            type="button"
            onClick={() => resetPulseRef.current?.()}
            aria-label="Reset 3D particle sphere"
            title="Reconstruct Energy Core Sphere"
            className="inline-flex min-h-[28px] shrink-0 items-center justify-center rounded-lg border border-white/12 bg-white/[0.04] px-2 text-slate-300 transition-colors hover:bg-white/[0.1] hover:text-white"
          >
            <RotateCcw className="h-3 w-3" />
          </button>

          <button
            type="button"
            onClick={onHideParticles}
            aria-label="Hide 3D particle visualization"
            title="Hide 3D Energy Core"
            className="inline-flex min-h-[28px] shrink-0 items-center justify-center rounded-lg border border-white/12 bg-white/[0.04] px-2 text-slate-300 transition-colors hover:bg-white/[0.1] hover:text-white"
          >
            <EyeOff className="h-3 w-3" />
          </button>
        </div>
      )}
    </>
  );
}
