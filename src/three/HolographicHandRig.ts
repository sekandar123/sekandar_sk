import * as THREE from 'three';
import { HAND_CONNECTIONS } from '../services/HandGestureEngine';
import type { HandLandmarkPoint, TrackedHandData } from '../types/assistant';

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _zAxis = new THREE.Vector3(0, 0, 1);
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _palmNormal = new THREE.Vector3();
const _edge1 = new THREE.Vector3();
const _edge2 = new THREE.Vector3();

// Anatomically proportioned 21-landmark template in local normalized hand coordinates
// Origin roughly at wrist (0, -0.45, 0), pointing upward/inward toward the Energy Core.
const BASE_HAND_TEMPLATE: ReadonlyArray<readonly [number, number, number]> = [
  [0.0, -0.52, 0.0], // 0: Wrist
  [-0.17, -0.39, 0.04], // 1: Thumb CMC
  [-0.29, -0.21, 0.07], // 2: Thumb MCP
  [-0.36, -0.04, 0.09], // 3: Thumb IP
  [-0.41, 0.12, 0.11], // 4: Thumb TIP
  [-0.14, -0.06, 0.02], // 5: Index MCP
  [-0.17, 0.15, 0.04], // 6: Index PIP
  [-0.18, 0.31, 0.06], // 7: Index DIP
  [-0.18, 0.45, 0.08], // 8: Index TIP
  [-0.02, -0.03, 0.0], // 9: Middle MCP
  [-0.02, 0.21, 0.02], // 10: Middle PIP
  [-0.02, 0.38, 0.05], // 11: Middle DIP
  [-0.02, 0.52, 0.07], // 12: Middle TIP
  [0.10, -0.06, -0.01], // 13: Ring MCP
  [0.12, 0.16, 0.01], // 14: Ring PIP
  [0.13, 0.32, 0.04], // 15: Ring DIP
  [0.14, 0.45, 0.06], // 16: Ring TIP
  [0.21, -0.13, -0.03], // 17: Pinky MCP
  [0.25, 0.04, -0.01], // 18: Pinky PIP
  [0.28, 0.17, 0.02], // 19: Pinky DIP
  [0.30, 0.29, 0.04], // 20: Pinky TIP
];

function damp(current: number, target: number, lambda: number, dt: number): number {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export interface HolographicHandRigOptions {
  side: 'left' | 'right';
  primaryColor: number;
  accentColor: number;
}

export class HolographicHandRig {
  public readonly group: THREE.Group;
  public readonly palmPosition = new THREE.Vector3();
  public readonly wristPosition = new THREE.Vector3();
  public readonly pointLight: THREE.PointLight;

  private readonly side: 'left' | 'right';
  private readonly jointsMesh: THREE.InstancedMesh;
  private readonly bonesMesh: THREE.InstancedMesh;
  private readonly jointMat: THREE.MeshStandardMaterial;
  private readonly boneMat: THREE.MeshStandardMaterial;
  private readonly palmGroup: THREE.Group;
  private readonly palmOuterRing: THREE.Mesh;
  private readonly palmInnerRing: THREE.Mesh;
  private readonly palmDisc: THREE.Mesh;
  private readonly wristCuff: THREE.Mesh;
  private readonly arcLine: THREE.Line;
  private readonly arcPositions: Float32Array;
  private readonly arcMat: THREE.LineBasicMaterial;

  private readonly smoothedJoints: Float32Array = new Float32Array(21 * 3);
  private initializedJoints = false;
  private currentOpacity = 0.26;
  private targetOpacity = 0.26;

  constructor(options: HolographicHandRigOptions) {
    this.side = options.side;
    this.group = new THREE.Group();

    const jointGeo = new THREE.IcosahedronGeometry(0.036, 1);
    this.jointMat = new THREE.MeshStandardMaterial({
      color: options.primaryColor,
      emissive: options.primaryColor,
      emissiveIntensity: 1.5,
      roughness: 0.22,
      metalness: 0.45,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.jointsMesh = new THREE.InstancedMesh(jointGeo, this.jointMat, 21);
    this.jointsMesh.frustumCulled = false;

    const boneGeo = new THREE.CylinderGeometry(0.015, 0.021, 1, 8);
    this.boneMat = new THREE.MeshStandardMaterial({
      color: options.accentColor,
      emissive: options.primaryColor,
      emissiveIntensity: 1.05,
      roughness: 0.3,
      metalness: 0.5,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.bonesMesh = new THREE.InstancedMesh(
      boneGeo,
      this.boneMat,
      HAND_CONNECTIONS.length
    );
    this.bonesMesh.frustumCulled = false;

    // Holographic Palm Telemetry Projector + Wrist Collar
    this.palmGroup = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({
      color: options.primaryColor,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const innerRingMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const discMat = new THREE.MeshBasicMaterial({
      color: options.accentColor,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.palmOuterRing = new THREE.Mesh(
      new THREE.RingGeometry(0.16, 0.195, 32),
      ringMat
    );
    this.palmInnerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.08, 0.105, 24),
      innerRingMat
    );
    this.palmDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.075, 24),
      discMat
    );
    this.palmGroup.add(this.palmOuterRing, this.palmInnerRing, this.palmDisc);

    // Metallic/Holographic Wrist Tech Collar
    const cuffMat = new THREE.MeshStandardMaterial({
      color: options.accentColor,
      emissive: options.primaryColor,
      emissiveIntensity: 0.95,
      roughness: 0.2,
      metalness: 0.6,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.wristCuff = new THREE.Mesh(
      new THREE.TorusGeometry(0.145, 0.018, 10, 28),
      cuffMat
    );

    // Magnetic Energy Arc Filament toward Energy Core
    this.arcPositions = new Float32Array(18 * 3);
    const arcGeo = new THREE.BufferGeometry();
    const arcAttr = new THREE.BufferAttribute(this.arcPositions, 3);
    arcAttr.setUsage(THREE.DynamicDrawUsage);
    arcGeo.setAttribute('position', arcAttr);
    this.arcMat = new THREE.LineBasicMaterial({
      color: options.primaryColor,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.arcLine = new THREE.Line(arcGeo, this.arcMat);
    this.arcLine.frustumCulled = false;

    this.pointLight = new THREE.PointLight(options.primaryColor, 0.65, 5.5, 1.8);

    this.group.add(
      this.jointsMesh,
      this.bonesMesh,
      this.palmGroup,
      this.wristCuff,
      this.arcLine,
      this.pointLight
    );

    // Seed initial standby joint positions
    this.seedStandbyPose();
  }

  private mapStandbyJoint(
    idx: number,
    elapsed: number,
    orbCenter: THREE.Vector3
  ): [number, number, number] {
    const t = BASE_HAND_TEMPLATE[idx];
    const sign = this.side === 'left' ? -1 : 1;
    const mirrorX = this.side === 'left' ? -t[0] : t[0];

    // Gentle levitation + slight inward framing around the Energy Core
    const bob = Math.sin(elapsed * 1.4 + (this.side === 'left' ? 0 : 1.1)) * 0.08;
    const anchorX = orbCenter.x + sign * 2.25;
    const anchorY = orbCenter.y - 0.1 + bob;
    const anchorZ = orbCenter.z + 0.55;

    // Slight finger curl & tilt toward center
    const lx = mirrorX * 1.12;
    const ly = t[1] * 1.12;
    const lz = t[2] * 1.35 + (idx >= 5 ? 0.08 : 0);

    const tilt = sign * -0.44;
    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);
    const rx = lx * cosT - lz * sinT;
    const rz = lx * sinT + lz * cosT;

    return [anchorX + rx, anchorY + ly, anchorZ + rz];
  }

  private mapLiveLandmark(
    lm: HandLandmarkPoint,
    orbCenter: THREE.Vector3,
    palmZ: number,
    palmScale: number
  ): [number, number, number] {
    const mirroredX = 1 - lm.x;
    const wx = (mirroredX - 0.5) * 8.0;
    const wy = -(lm.y - 0.5) * 5.0 + orbCenter.y * 0.45;
    const wz =
      THREE.MathUtils.clamp((palmScale - 0.14) * 12.0 - palmZ * 5.5, -1.6, 2.0) -
      (lm.z ?? 0) * 3.8;
    return [wx, wy, wz];
  }

  private seedStandbyPose(): void {
    const center = new THREE.Vector3(0, -0.44, 0);
    for (let i = 0; i < 21; i++) {
      const [x, y, z] = this.mapStandbyJoint(i, 0, center);
      this.smoothedJoints[i * 3] = x;
      this.smoothedJoints[i * 3 + 1] = y;
      this.smoothedJoints[i * 3 + 2] = z;
    }
    this.initializedJoints = true;
    this.syncMeshes(0, 0.016, center, false, 0);
  }

  public update(
    trackedHand: TrackedHandData | null,
    elapsed: number,
    dt: number,
    orbCenter: THREE.Vector3,
    arcIntensity: number
  ): void {
    const isTracked = Boolean(trackedHand && trackedHand.detected && trackedHand.landmarks?.length === 21);

    this.targetOpacity = isTracked ? 0.92 : 0.25;
    this.currentOpacity = damp(this.currentOpacity, this.targetOpacity, 8, dt);

    const lambda = isTracked ? 20 : 6;
    for (let i = 0; i < 21; i++) {
      let tx: number;
      let ty: number;
      let tz: number;
      if (isTracked && trackedHand) {
        [tx, ty, tz] = this.mapLiveLandmark(
          trackedHand.landmarks[i],
          orbCenter,
          trackedHand.palmZ,
          trackedHand.palmScale
        );
      } else {
        [tx, ty, tz] = this.mapStandbyJoint(i, elapsed, orbCenter);
      }

      const idx3 = i * 3;
      if (!this.initializedJoints) {
        this.smoothedJoints[idx3] = tx;
        this.smoothedJoints[idx3 + 1] = ty;
        this.smoothedJoints[idx3 + 2] = tz;
      } else {
        this.smoothedJoints[idx3] = damp(this.smoothedJoints[idx3], tx, lambda, dt);
        this.smoothedJoints[idx3 + 1] = damp(this.smoothedJoints[idx3 + 1], ty, lambda, dt);
        this.smoothedJoints[idx3 + 2] = damp(this.smoothedJoints[idx3 + 2], tz, lambda, dt);
      }
    }
    this.initializedJoints = true;

    this.syncMeshes(elapsed, dt, orbCenter, isTracked, arcIntensity);
  }

  private syncMeshes(
    elapsed: number,
    dt: number,
    orbCenter: THREE.Vector3,
    isTracked: boolean,
    arcIntensity: number
  ): void {
    // 1. Update 21 glowing joint instances
    for (let i = 0; i < 21; i++) {
      const idx3 = i * 3;
      _vA.set(
        this.smoothedJoints[idx3],
        this.smoothedJoints[idx3 + 1],
        this.smoothedJoints[idx3 + 2]
      );
      const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
      const isWrist = i === 0;
      const s = isWrist ? 1.45 : isTip ? 1.18 : 0.88;
      _scale.setScalar(s);
      _quat.identity();
      _mat4.compose(_vA, _quat, _scale);
      this.jointsMesh.setMatrixAt(i, _mat4);
    }
    this.jointsMesh.instanceMatrix.needsUpdate = true;

    // 2. Update 21 bone conduits along HAND_CONNECTIONS
    for (let c = 0; c < HAND_CONNECTIONS.length; c++) {
      const [aIdx, bIdx] = HAND_CONNECTIONS[c];
      const a3 = aIdx * 3;
      const b3 = bIdx * 3;
      _vA.set(
        this.smoothedJoints[a3],
        this.smoothedJoints[a3 + 1],
        this.smoothedJoints[a3 + 2]
      );
      _vB.set(
        this.smoothedJoints[b3],
        this.smoothedJoints[b3 + 1],
        this.smoothedJoints[b3 + 2]
      );
      _dir.subVectors(_vB, _vA);
      const len = Math.max(0.004, _dir.length());
      _dir.multiplyScalar(1 / len);
      _quat.setFromUnitVectors(_up, _dir);
      _vA.addScaledVector(_dir, len * 0.5);
      _scale.set(1, len, 1);
      _mat4.compose(_vA, _quat, _scale);
      this.bonesMesh.setMatrixAt(c, _mat4);
    }
    this.bonesMesh.instanceMatrix.needsUpdate = true;

    // 3. Position Palm Telemetry Disc at palm centroid (wrist + MCPs)
    const palmIndices = [0, 5, 9, 13, 17];
    this.palmPosition.set(0, 0, 0);
    for (const idx of palmIndices) {
      const k = idx * 3;
      this.palmPosition.x += this.smoothedJoints[k];
      this.palmPosition.y += this.smoothedJoints[k + 1];
      this.palmPosition.z += this.smoothedJoints[k + 2];
    }
    this.palmPosition.multiplyScalar(1 / palmIndices.length);

    this.wristPosition.set(
      this.smoothedJoints[0],
      this.smoothedJoints[1],
      this.smoothedJoints[2]
    );

    // Orient palm disc along palm normal (cross product of wrist->indexMCP and wrist->pinkyMCP)
    _vA.set(
      this.smoothedJoints[5 * 3],
      this.smoothedJoints[5 * 3 + 1],
      this.smoothedJoints[5 * 3 + 2]
    );
    _vB.set(
      this.smoothedJoints[17 * 3],
      this.smoothedJoints[17 * 3 + 1],
      this.smoothedJoints[17 * 3 + 2]
    );
    _edge1.subVectors(_vA, this.wristPosition);
    _edge2.subVectors(_vB, this.wristPosition);
    _palmNormal.crossVectors(_edge1, _edge2);
    if (_palmNormal.lengthSq() > 0.0001) {
      _palmNormal.normalize();
      _dir.set(0, 0, 1);
      this.palmGroup.quaternion.setFromUnitVectors(_dir, _palmNormal);
    }
    this.palmGroup.position.copy(this.palmPosition);
    this.palmOuterRing.rotation.z += dt * (isTracked ? 1.8 : 0.7);
    this.palmInnerRing.rotation.z -= dt * (isTracked ? 2.6 : 1.1);

    // Align wrist cuff perpendicular to wrist->middleMCP axis
    _vA.set(
      this.smoothedJoints[9 * 3],
      this.smoothedJoints[9 * 3 + 1],
      this.smoothedJoints[9 * 3 + 2]
    );
    _dir.subVectors(_vA, this.wristPosition);
    if (_dir.lengthSq() > 0.0001) {
      _dir.normalize();
      this.wristCuff.quaternion.setFromUnitVectors(_zAxis, _dir);
    }
    this.wristCuff.position.copy(this.wristPosition);

    // 4. Opacity & Emissive Lighting Calibration
    this.jointMat.opacity = this.currentOpacity;
    this.jointMat.emissiveIntensity = isTracked ? 1.75 : 0.65;
    this.boneMat.opacity = this.currentOpacity * 0.76;
    this.boneMat.emissiveIntensity = isTracked ? 1.2 : 0.45;
    (this.palmOuterRing.material as THREE.MeshBasicMaterial).opacity =
      this.currentOpacity * 0.78;
    (this.palmInnerRing.material as THREE.MeshBasicMaterial).opacity =
      this.currentOpacity * 0.65;
    (this.palmDisc.material as THREE.MeshBasicMaterial).opacity =
      this.currentOpacity * 0.28;
    (this.wristCuff.material as THREE.MeshStandardMaterial).opacity =
      this.currentOpacity * 0.78;

    this.pointLight.position.copy(this.palmPosition);
    this.pointLight.intensity = isTracked ? 1.25 : 0.28;

    // 5. Magnetic Energy Arc Filament linking Palm -> Energy Core
    const arcAlpha = isTracked ? clamp01(0.22 + arcIntensity * 0.72) : 0.08;
    this.arcMat.opacity = arcAlpha;
    const segments = 18;
    for (let s = 0; s < segments; s++) {
      const t = s / (segments - 1);
      const bx = THREE.MathUtils.lerp(this.palmPosition.x, orbCenter.x, t);
      const by = THREE.MathUtils.lerp(this.palmPosition.y, orbCenter.y, t);
      const bz = THREE.MathUtils.lerp(this.palmPosition.z, orbCenter.z, t);
      const arcArch = Math.sin(t * Math.PI);
      const ripple =
        Math.sin(t * 10.0 - elapsed * 9.0) * 0.08 * arcArch * (isTracked ? 1.2 : 0.35);
      const rippleY =
        Math.cos(t * 8.0 - elapsed * 7.5) * 0.08 * arcArch * (isTracked ? 1.2 : 0.35);
      const p3 = s * 3;
      this.arcPositions[p3] = bx + ripple;
      this.arcPositions[p3 + 1] = by + rippleY + arcArch * 0.14;
      this.arcPositions[p3 + 2] = bz + ripple * 0.5;
    }
    this.arcLine.geometry.attributes.position.needsUpdate = true;
  }

  public dispose(): void {
    this.jointsMesh.geometry.dispose();
    this.jointMat.dispose();
    this.bonesMesh.geometry.dispose();
    this.boneMat.dispose();
    this.palmOuterRing.geometry.dispose();
    (this.palmOuterRing.material as THREE.Material).dispose();
    this.palmInnerRing.geometry.dispose();
    (this.palmInnerRing.material as THREE.Material).dispose();
    this.palmDisc.geometry.dispose();
    (this.palmDisc.material as THREE.Material).dispose();
    this.wristCuff.geometry.dispose();
    (this.wristCuff.material as THREE.Material).dispose();
    this.arcLine.geometry.dispose();
    this.arcMat.dispose();
  }
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}
