import * as THREE from 'three';
import type { ParticleGestureState } from '../types/assistant';

export const CORE_PARTICLE_COUNT = 4600;
export const VOLUMETRIC_WISP_COUNT = 520;

const _tmpColor = new THREE.Color();

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export class EnergyCoreSystem {
  public readonly group: THREE.Group;
  public readonly coreCenter = new THREE.Vector3(0, -0.44, 0);
  public readonly coreLight: THREE.PointLight;

  // Inner Plasma Nucleus & Corona
  private readonly plasmaSphere: THREE.Mesh;
  private readonly plasmaMat: THREE.ShaderMaterial;
  private readonly coronaSphere: THREE.Mesh;
  private readonly coronaMat: THREE.ShaderMaterial;

  // Geodesic Containment Cage & Gyroscope Rings
  private readonly cageMesh: THREE.LineSegments;
  private readonly cageMat: THREE.LineBasicMaterial;
  private readonly gyroRings: THREE.Mesh[];
  private readonly gyroMats: THREE.MeshStandardMaterial[];

  // Explosion Shockwave Ring + Volumetric Wavefront
  private readonly shockwaveRing: THREE.Mesh;
  private readonly shockwaveRingMat: THREE.MeshBasicMaterial;
  private readonly shockwaveDome: THREE.Mesh;
  private readonly shockwaveDomeMat: THREE.ShaderMaterial;
  private shockwaveProgress = 1.0;

  // Particle Simulation Buffers (Zero GC)
  public readonly positions = new Float32Array(CORE_PARTICLE_COUNT * 3);
  public readonly velocities = new Float32Array(CORE_PARTICLE_COUNT * 3);
  private readonly homeCoords = new Float32Array(CORE_PARTICLE_COUNT * 3);
  private readonly baseColors = new Float32Array(CORE_PARTICLE_COUNT * 3);
  private readonly sizes = new Float32Array(CORE_PARTICLE_COUNT);
  private readonly energies = new Float32Array(CORE_PARTICLE_COUNT);
  public readonly phases = new Float32Array(CORE_PARTICLE_COUNT);

  private readonly trailPositions = new Float32Array(CORE_PARTICLE_COUNT * 2 * 3);
  private readonly trailColors = new Float32Array(CORE_PARTICLE_COUNT * 2 * 3);

  private readonly wispPositions = new Float32Array(VOLUMETRIC_WISP_COUNT * 3);
  private readonly wispColors = new Float32Array(VOLUMETRIC_WISP_COUNT * 3);
  private readonly wispPhases = new Float32Array(VOLUMETRIC_WISP_COUNT);

  private readonly pointGeo: THREE.BufferGeometry;
  private readonly pointMat: THREE.ShaderMaterial;
  private readonly pointsMesh: THREE.Points;
  private readonly posAttr: THREE.BufferAttribute;
  private readonly energyAttr: THREE.BufferAttribute;

  private readonly trailGeo: THREE.BufferGeometry;
  private readonly trailMat: THREE.LineBasicMaterial;
  private readonly trailMesh: THREE.LineSegments;
  private readonly trailPosAttr: THREE.BufferAttribute;
  private readonly trailColAttr: THREE.BufferAttribute;

  private readonly wispGeo: THREE.BufferGeometry;
  private readonly wispMat: THREE.ShaderMaterial;
  private readonly wispMesh: THREE.Points;
  private readonly wispPosAttr: THREE.BufferAttribute;

  private coreBrightness = 1.0;

  constructor(pixelRatio: number) {
    this.group = new THREE.Group();

    const baseSphereRadius = 1.72;

    // 1. Inner Incandescent Plasma Nucleus
    this.plasmaMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 1.0 },
        uCompression: { value: 0.0 },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        varying vec3 vLocalPos;
        uniform float uTime;
        uniform float uIntensity;

        void main() {
          vLocalPos = position;
          // Traveling plasma surface ripple
          float wave = sin(position.x * 8.0 + uTime * 3.4) *
                       cos(position.y * 8.0 - uTime * 2.8) *
                       sin(position.z * 8.0 + uTime * 2.2);
          vec3 displaced = position + normal * (wave * 0.028 * clamp(uIntensity, 0.7, 2.2));
          vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
          vWorldPos = worldPosition.xyz;
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * viewMatrix * worldPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        varying vec3 vLocalPos;
        uniform float uTime;
        uniform float uIntensity;
        uniform float uCompression;

        void main() {
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(normalize(vNormal), viewDir), 0.0), 2.1);

          // Procedural interference energy waves across core surface
          float waveA = sin(vLocalPos.x * 11.0 + uTime * 3.8) * cos(vLocalPos.y * 11.0 - uTime * 2.9);
          float waveB = sin((vLocalPos.z + vLocalPos.y) * 14.0 - uTime * 5.2);
          float filaments = smoothstep(-0.15, 0.85, waveA * 0.55 + waveB * 0.45);

          vec3 colCyan = vec3(0.13, 0.83, 0.93);
          vec3 colBlue = vec3(0.23, 0.51, 0.96);
          vec3 colViolet = vec3(0.66, 0.33, 0.97);
          vec3 colWhite = vec3(0.97, 0.99, 1.0);

          vec3 baseCol = mix(colBlue, colViolet, 0.45 + 0.45 * sin(uTime * 0.9 + vLocalPos.y * 4.0));
          baseCol = mix(baseCol, colCyan, filaments * 0.82);
          baseCol = mix(baseCol, colWhite, pow(fresnel, 1.4) * 0.72 + uCompression * 0.25);

          float alpha = (0.28 + fresnel * 0.62 + filaments * 0.22) * clamp(uIntensity, 0.6, 1.9);
          gl_FragColor = vec4(baseCol * uIntensity, clamp(alpha, 0.0, 0.92));
        }
      `,
    });
    this.plasmaSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 32, 32),
      this.plasmaMat
    );
    this.plasmaSphere.position.copy(this.coreCenter);
    this.group.add(this.plasmaSphere);

    // 2. Volumetric Corona Halo (BackSide radial falloff)
    this.coronaMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 1.0 },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        varying float vFaceFade;

        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldPos = worldPos.xyz;
          vNormal = normalize(normalMatrix * normal);
          vec4 clipPos = projectionMatrix * viewMatrix * worldPos;
          vec2 ndc = clipPos.xy / max(0.001, clipPos.w);
          float faceDist = length(vec2(ndc.x * 1.35, (ndc.y - 0.26) * 1.15));
          vFaceFade = mix(0.24, 1.0, smoothstep(0.14, 0.56, faceDist));
          gl_Position = clipPos;
        }
      `,
      fragmentShader: `
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        varying float vFaceFade;
        uniform float uTime;
        uniform float uIntensity;

        void main() {
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float rim = max(0.0, dot(normalize(vNormal), -viewDir));
          float glow = pow(rim, 3.2);
          float pulse = 0.88 + 0.12 * sin(uTime * 2.6);
          vec3 col = mix(vec3(0.23, 0.51, 0.96), vec3(0.13, 0.83, 0.93), rim);
          col = mix(col, vec3(0.66, 0.33, 0.97), 0.35 * (1.0 - rim));
          gl_FragColor = vec4(col * uIntensity, glow * 0.52 * pulse * vFaceFade);
        }
      `,
    });
    this.coronaSphere = new THREE.Mesh(
      new THREE.SphereGeometry(1.02, 28, 28),
      this.coronaMat
    );
    this.coronaSphere.position.copy(this.coreCenter);
    this.group.add(this.coronaSphere);

    // 3. Geodesic Containment Wireframe Lattice
    const icoGeo = new THREE.IcosahedronGeometry(0.66, 1);
    const wireGeo = new THREE.WireframeGeometry(icoGeo);
    icoGeo.dispose();
    this.cageMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.cageMesh = new THREE.LineSegments(wireGeo, this.cageMat);
    this.cageMesh.position.copy(this.coreCenter);
    this.group.add(this.cageMesh);

    // 4. Three Nested Orbital Gyroscope Rings (PBR metallic + emissive contrast)
    const ringConfigs = [
      { radius: 0.78, tube: 0.012, color: 0x22d3ee, roughness: 0.16, tiltX: 0.95, tiltZ: 0.35 },
      { radius: 0.92, tube: 0.01, color: 0x3b82f6, roughness: 0.42, tiltX: -0.78, tiltZ: 1.05 },
      { radius: 1.08, tube: 0.009, color: 0xa855f7, roughness: 0.22, tiltX: 0.42, tiltZ: -0.88 },
    ];
    this.gyroRings = [];
    this.gyroMats = [];
    for (const cfg of ringConfigs) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        emissive: cfg.color,
        emissiveIntensity: 1.05,
        metalness: 0.55,
        roughness: cfg.roughness,
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(
        new THREE.TorusGeometry(cfg.radius, cfg.tube, 10, 56),
        mat
      );
      mesh.position.copy(this.coreCenter);
      mesh.rotation.set(cfg.tiltX, 0, cfg.tiltZ);
      this.gyroRings.push(mesh);
      this.gyroMats.push(mat);
      this.group.add(mesh);
    }

    // 5. Explosion Shockwave Ring + Volumetric Shockwave Dome
    this.shockwaveRingMat = new THREE.MeshBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shockwaveRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.0, 0.032, 16, 72),
      this.shockwaveRingMat
    );
    this.shockwaveRing.position.copy(this.coreCenter);
    this.shockwaveRing.visible = false;
    this.group.add(this.shockwaveRing);

    this.shockwaveDomeMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uProgress: { value: 1.0 },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        uniform float uProgress;
        void main() {
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float rim = pow(1.0 - abs(dot(normalize(vNormal), viewDir)), 2.4);
          float fade = (1.0 - uProgress) * (1.0 - uProgress);
          vec3 col = mix(vec3(0.85, 0.96, 1.0), vec3(0.66, 0.33, 0.97), uProgress);
          gl_FragColor = vec4(col, rim * fade * 0.85);
        }
      `,
    });
    this.shockwaveDome = new THREE.Mesh(
      new THREE.SphereGeometry(1.0, 32, 32),
      this.shockwaveDomeMat
    );
    this.shockwaveDome.position.copy(this.coreCenter);
    this.shockwaveDome.visible = false;
    this.group.add(this.shockwaveDome);

    // 6. Responsive Core Point Light
    this.coreLight = new THREE.PointLight(0x38bdf8, 2.4, 14, 1.6);
    this.coreLight.position.copy(this.coreCenter);
    this.group.add(this.coreLight);

    // 7. Seed 4,600 Fibonacci Energy Particles + Velocity Trails
    const paletteCyan = new THREE.Color('#22d3ee');
    const paletteBlue = new THREE.Color('#3b82f6');
    const paletteViolet = new THREE.Color('#8b5cf6');
    const paletteWhite = new THREE.Color('#f8fafc');

    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < CORE_PARTICLE_COUNT; i++) {
      const t = (i + 0.5) / CORE_PARTICLE_COUNT;
      const yUnit = 1 - 2 * t;
      const rSlice = Math.sqrt(Math.max(0, 1 - yUnit * yUnit));
      const theta = goldenAngle * i;

      let radiusScale = 1.0;
      if (i % 6 === 0) {
        radiusScale = 0.44 + ((i * 19) % 100) * 0.0038;
      } else if (i % 10 === 0) {
        radiusScale = 1.15 + ((i * 13) % 100) * 0.0036;
      } else {
        radiusScale = 0.92 + ((i * 29) % 100) * 0.0016;
      }

      const hx = Math.cos(theta) * rSlice * baseSphereRadius * radiusScale;
      const hy = yUnit * baseSphereRadius * radiusScale;
      const hz = Math.sin(theta) * rSlice * baseSphereRadius * radiusScale;

      const idx3 = i * 3;
      this.homeCoords[idx3] = hx;
      this.homeCoords[idx3 + 1] = hy;
      this.homeCoords[idx3 + 2] = hz;

      this.positions[idx3] = this.coreCenter.x + hx;
      this.positions[idx3 + 1] = this.coreCenter.y + hy;
      this.positions[idx3 + 2] = this.coreCenter.z + hz;

      const roll = (i * 37) % 100;
      if (roll < 36) _tmpColor.copy(paletteCyan);
      else if (roll < 64) _tmpColor.copy(paletteBlue);
      else if (roll < 88) _tmpColor.copy(paletteViolet);
      else _tmpColor.copy(paletteWhite);

      this.baseColors[idx3] = _tmpColor.r;
      this.baseColors[idx3 + 1] = _tmpColor.g;
      this.baseColors[idx3 + 2] = _tmpColor.b;

      this.sizes[i] = roll >= 88 ? 3.1 : 1.7 + (i % 5) * 0.38;
      this.energies[i] = 0.2;
      this.phases[i] = ((i * 0.6180339887) % 1) * Math.PI * 2;

      const tIdx6 = i * 6;
      this.trailPositions[tIdx6] = this.positions[idx3];
      this.trailPositions[tIdx6 + 1] = this.positions[idx3 + 1];
      this.trailPositions[tIdx6 + 2] = this.positions[idx3 + 2];
      this.trailPositions[tIdx6 + 3] = this.positions[idx3];
      this.trailPositions[tIdx6 + 4] = this.positions[idx3 + 1];
      this.trailPositions[tIdx6 + 5] = this.positions[idx3 + 2];

      this.trailColors[tIdx6] = _tmpColor.r * 0.06;
      this.trailColors[tIdx6 + 1] = _tmpColor.g * 0.06;
      this.trailColors[tIdx6 + 2] = _tmpColor.b * 0.06;
      this.trailColors[tIdx6 + 3] = _tmpColor.r * 0.65;
      this.trailColors[tIdx6 + 4] = _tmpColor.g * 0.65;
      this.trailColors[tIdx6 + 5] = _tmpColor.b * 0.65;
    }

    this.pointGeo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.energyAttr = new THREE.BufferAttribute(this.energies, 1);
    this.energyAttr.setUsage(THREE.DynamicDrawUsage);
    this.pointGeo.setAttribute('position', this.posAttr);
    this.pointGeo.setAttribute('aColor', new THREE.BufferAttribute(this.baseColors, 3));
    this.pointGeo.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    this.pointGeo.setAttribute('aEnergy', this.energyAttr);

    this.pointMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uPixelRatio: { value: pixelRatio },
        uTime: { value: 0 },
        uBrightness: { value: 1.0 },
      },
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aEnergy;
        uniform float uPixelRatio;
        varying vec3 vColor;
        varying float vEnergy;
        varying float vFaceFade;

        void main() {
          vColor = aColor;
          vEnergy = aEnergy;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          vec4 clipPos = projectionMatrix * mvPosition;
          vec2 ndc = clipPos.xy / max(0.001, clipPos.w);
          // Keep MYRA's upper-center face sharp and readable
          float faceDist = length(vec2(ndc.x * 1.35, (ndc.y - 0.28) * 1.15));
          vFaceFade = mix(0.24, 1.0, smoothstep(0.14, 0.56, faceDist));

          float depthScale = 6.4 / max(1.3, -mvPosition.z);
          gl_PointSize = clamp(aSize * uPixelRatio * (1.0 + aEnergy * 0.85) * depthScale, 1.6, 42.0);
          gl_Position = clipPos;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vEnergy;
        varying float vFaceFade;
        uniform float uBrightness;

        void main() {
          vec2 uv = gl_PointCoord - vec2(0.5);
          float d = length(uv);
          if (d > 0.5) discard;

          float core = exp(-d * 12.0);
          float halo = exp(-d * 4.6) * 0.65;
          vec3 col = mix(vColor, vec3(1.0), core * 0.72 + vEnergy * 0.22);
          float alpha = (core + halo) * vFaceFade * (0.72 + vEnergy * 0.28) * clamp(uBrightness, 0.75, 1.65);
          gl_FragColor = vec4(col * clamp(uBrightness, 0.8, 1.55), clamp(alpha, 0.0, 1.0));
        }
      `,
    });

    this.pointsMesh = new THREE.Points(this.pointGeo, this.pointMat);
    this.pointsMesh.frustumCulled = false;
    this.group.add(this.pointsMesh);

    this.trailGeo = new THREE.BufferGeometry();
    this.trailPosAttr = new THREE.BufferAttribute(this.trailPositions, 3);
    this.trailPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.trailColAttr = new THREE.BufferAttribute(this.trailColors, 3);
    this.trailColAttr.setUsage(THREE.DynamicDrawUsage);
    this.trailGeo.setAttribute('position', this.trailPosAttr);
    this.trailGeo.setAttribute('color', this.trailColAttr);

    this.trailMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.trailMesh = new THREE.LineSegments(this.trailGeo, this.trailMat);
    this.trailMesh.frustumCulled = false;
    this.group.add(this.trailMesh);

    // 8. Volumetric Ambient Depth Wisps (520 soft holographic plasma dust motes)
    for (let w = 0; w < VOLUMETRIC_WISP_COUNT; w++) {
      const ang = w * goldenAngle;
      const rad = 1.9 + ((w * 29) % 100) * 0.032;
      const h = (((w * 43) % 100) / 50 - 1) * 2.3;
      const w3 = w * 3;
      this.wispPositions[w3] = Math.cos(ang) * rad;
      this.wispPositions[w3 + 1] = this.coreCenter.y + h;
      this.wispPositions[w3 + 2] = Math.sin(ang) * rad - 0.6;
      this.wispPhases[w] = (w * 0.37) % (Math.PI * 2);

      const cRoll = w % 3;
      _tmpColor.copy(cRoll === 0 ? paletteCyan : cRoll === 1 ? paletteBlue : paletteViolet);
      this.wispColors[w3] = _tmpColor.r;
      this.wispColors[w3 + 1] = _tmpColor.g;
      this.wispColors[w3 + 2] = _tmpColor.b;
    }

    this.wispGeo = new THREE.BufferGeometry();
    this.wispPosAttr = new THREE.BufferAttribute(this.wispPositions, 3);
    this.wispPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.wispGeo.setAttribute('position', this.wispPosAttr);
    this.wispGeo.setAttribute('aColor', new THREE.BufferAttribute(this.wispColors, 3));

    this.wispMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uPixelRatio: { value: pixelRatio } },
      vertexShader: `
        attribute vec3 aColor;
        uniform float uPixelRatio;
        varying vec3 vColor;
        varying float vFaceFade;
        void main() {
          vColor = aColor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vec4 clip = projectionMatrix * mv;
          vec2 ndc = clip.xy / max(0.001, clip.w);
          float faceDist = length(vec2(ndc.x * 1.35, (ndc.y - 0.28) * 1.15));
          vFaceFade = mix(0.18, 1.0, smoothstep(0.18, 0.62, faceDist));
          gl_PointSize = clamp(14.0 * uPixelRatio * (4.5 / max(2.0, -mv.z)), 6.0, 48.0);
          gl_Position = clip;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vFaceFade;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float soft = pow(1.0 - d * 2.0, 2.2);
          gl_FragColor = vec4(vColor, soft * 0.14 * vFaceFade);
        }
      `,
    });
    this.wispMesh = new THREE.Points(this.wispGeo, this.wispMat);
    this.wispMesh.frustumCulled = false;
    this.group.add(this.wispMesh);
  }

  public triggerExplosionShockwave(): void {
    this.shockwaveProgress = 0.0;
    this.shockwaveRing.visible = true;
    this.shockwaveDome.visible = true;
    this.shockwaveRing.rotation.set(Math.PI * 0.44, 0.15, 0);

    for (let i = 0; i < CORE_PARTICLE_COUNT; i++) {
      const idx3 = i * 3;
      const dx = this.positions[idx3] - this.coreCenter.x;
      const dy = this.positions[idx3 + 1] - this.coreCenter.y;
      const dz = this.positions[idx3 + 2] - this.coreCenter.z;
      const len = Math.max(0.12, Math.hypot(dx, dy, dz));
      const speed = 6.8 + ((i * 17) % 100) * 0.06;
      this.velocities[idx3] += (dx / len) * speed + (-dz / len) * 1.85;
      this.velocities[idx3 + 1] += (dy / len) * speed + Math.sin(this.phases[i]) * 1.5;
      this.velocities[idx3 + 2] += (dz / len) * speed + (dx / len) * 1.85;
      this.energies[i] = 1.0;
    }
  }

  public resetReconstruct(): void {
    this.shockwaveProgress = 1.0;
    this.shockwaveRing.visible = false;
    this.shockwaveDome.visible = false;
    for (let i = 0; i < CORE_PARTICLE_COUNT; i++) {
      const idx3 = i * 3;
      this.velocities[idx3] *= 0.25;
      this.velocities[idx3 + 1] *= 0.25;
      this.velocities[idx3 + 2] *= 0.25;
      this.energies[i] = 0.72;
    }
  }

  public setPixelRatio(pixelRatio: number): void {
    this.pointMat.uniforms.uPixelRatio.value = pixelRatio;
    this.wispMat.uniforms.uPixelRatio.value = pixelRatio;
  }

  public step(params: {
    dt: number;
    elapsed: number;
    currentState: ParticleGestureState;
    formationScale: number;
    sphereYaw: number;
    spherePitch: number;
    dualHandsActive: boolean;
    hand0: { active: boolean; x: number; y: number; z: number; vx: number; vy: number; isFist: boolean };
    hand1: { active: boolean; x: number; y: number; z: number; vx: number; vy: number; isFist: boolean };
    magActive: boolean;
    magX: number;
    magY: number;
    magZ: number;
    magVx: number;
    magVy: number;
    magIsFist: boolean;
    magRadiusSq: number;
  }): void {
    const {
      dt,
      elapsed,
      currentState,
      formationScale,
      sphereYaw,
      spherePitch,
      dualHandsActive,
      hand0,
      hand1,
      magActive,
      magX,
      magY,
      magZ,
      magVx,
      magVy,
      magIsFist,
      magRadiusSq,
    } = params;

    // 1. Dynamic Energy Core Shaders, Rings & Responsive Point Light
    const targetBrightness =
      currentState === 'explosion'
        ? 1.75
        : currentState === 'expand'
          ? 1.48
          : currentState === 'compress' || currentState === 'reconstruct_sphere'
            ? 1.38
            : currentState === 'orbit_float'
              ? 1.24
              : 1.0;
    this.coreBrightness = damp(this.coreBrightness, targetBrightness, 7, dt);

    const compressionFactor = clamp(1.15 - formationScale * 0.7, 0, 1);
    this.plasmaMat.uniforms.uTime.value = elapsed;
    this.plasmaMat.uniforms.uIntensity.value = this.coreBrightness;
    this.plasmaMat.uniforms.uCompression.value = compressionFactor;

    const coreScale = clamp(0.68 + formationScale * 0.36, 0.62, 1.85);
    this.plasmaSphere.scale.setScalar(damp(this.plasmaSphere.scale.x, coreScale, 8, dt));
    this.coronaSphere.scale.setScalar(
      damp(this.coronaSphere.scale.x, coreScale * 1.18, 7, dt)
    );
    this.coronaMat.uniforms.uTime.value = elapsed;
    this.coronaMat.uniforms.uIntensity.value = this.coreBrightness;

    // Geodesic containment lattice & gyroscope rings respond dynamically to state
    const spinBoost =
      currentState === 'explosion'
        ? 2.8
        : currentState === 'orbit_float' || currentState === 'expand'
          ? 1.8
          : currentState === 'reconstruct_sphere'
            ? 2.2
            : 1.0;
    this.cageMesh.rotation.y += dt * 0.55 * spinBoost;
    this.cageMesh.rotation.x += dt * 0.32 * spinBoost;
    this.cageMesh.scale.setScalar(
      damp(this.cageMesh.scale.x, clamp(0.76 + formationScale * 0.34, 0.68, 1.9), 8, dt)
    );
    this.cageMat.opacity = clamp(0.24 + (this.coreBrightness - 1) * 0.35, 0.2, 0.65);

    this.gyroRings[0].rotation.y += dt * 1.1 * spinBoost;
    this.gyroRings[0].rotation.z += dt * 0.4 * spinBoost;
    this.gyroRings[1].rotation.x -= dt * 0.9 * spinBoost;
    this.gyroRings[1].rotation.y -= dt * 0.6 * spinBoost;
    this.gyroRings[2].rotation.z -= dt * 1.25 * spinBoost;
    this.gyroRings[2].rotation.x += dt * 0.45 * spinBoost;

    const ringScale = clamp(0.78 + formationScale * 0.28, 0.72, 1.75);
    for (let r = 0; r < this.gyroRings.length; r++) {
      this.gyroRings[r].scale.setScalar(damp(this.gyroRings[r].scale.x, ringScale, 7, dt));
      this.gyroMats[r].emissiveIntensity = 0.8 + (this.coreBrightness - 0.8) * 1.2;
    }

    this.coreLight.intensity = 2.0 + (this.coreBrightness - 0.9) * 3.4;

    // 2. Shockwave Propagation
    if (this.shockwaveProgress < 1.0) {
      this.shockwaveProgress = Math.min(1.0, this.shockwaveProgress + dt * 1.15);
      const easeOut = 1 - Math.pow(1 - this.shockwaveProgress, 3);
      const radius = 0.6 + easeOut * 6.4;
      this.shockwaveRing.scale.setScalar(radius);
      this.shockwaveRingMat.opacity = (1 - this.shockwaveProgress) * 0.92;
      this.shockwaveDome.scale.setScalar(radius * 0.82);
      this.shockwaveDomeMat.uniforms.uProgress.value = this.shockwaveProgress;
      if (this.shockwaveProgress >= 1.0) {
        this.shockwaveRing.visible = false;
        this.shockwaveDome.visible = false;
      }
    }

    // 3. Particle Physics Integration
    this.pointMat.uniforms.uTime.value = elapsed;
    this.pointMat.uniforms.uBrightness.value = this.coreBrightness;

    const cosY = Math.cos(sphereYaw);
    const sinY = Math.sin(sphereYaw);
    const cosX = Math.cos(spherePitch);
    const sinX = Math.sin(spherePitch);

    const springK =
      currentState === 'reconstruct_sphere'
        ? 25.0
        : currentState === 'explosion'
          ? 0.42
          : currentState === 'orbit_float'
            ? 4.4
            : currentState === 'magnetic_field'
              ? 5.2
              : 8.6;

    const dampingFactor =
      currentState === 'explosion'
        ? Math.exp(-1.45 * dt)
        : currentState === 'reconstruct_sphere'
          ? Math.exp(-7.2 * dt)
          : Math.exp(-4.2 * dt);

    const cx = this.coreCenter.x;
    const cy = this.coreCenter.y;
    const cz = this.coreCenter.z;

    for (let i = 0; i < CORE_PARTICLE_COUNT; i++) {
      const idx3 = i * 3;
      const px = this.positions[idx3];
      const py = this.positions[idx3 + 1];
      const pz = this.positions[idx3 + 2];
      const phase = this.phases[i];

      // Dynamic traveling energy wave along radial shell
      const wavePulse =
        currentState === 'reconstruct_sphere'
          ? 1.0
          : 1.0 +
            Math.sin(elapsed * 1.65 + phase) * 0.032 +
            Math.sin(elapsed * 4.2 - phase * 2.0) * (currentState === 'orbit_float' ? 0.035 : 0.014);

      const hx0 = this.homeCoords[idx3] * formationScale * wavePulse;
      const hy0 = this.homeCoords[idx3 + 1] * formationScale * wavePulse;
      const hz0 = this.homeCoords[idx3 + 2] * formationScale * wavePulse;

      const hy1 = hy0 * cosX - hz0 * sinX;
      const hz1 = hy0 * sinX + hz0 * cosX;
      const hx2 = hx0 * cosY + hz1 * sinY;
      const hz2 = -hx0 * sinY + hz1 * cosY;

      let ax = (cx + hx2 - px) * springK;
      let ay = (cy + hy1 - py) * springK;
      let az = (cz + hz2 - pz) * springK;

      if (currentState === 'orbit_float' || currentState === 'idle') {
        const rx = px - cx;
        const rz = pz - cz;
        const swirlAmp = currentState === 'orbit_float' ? 2.1 : 0.78;
        ax += -rz * swirlAmp + Math.sin(elapsed * 1.7 + phase) * 0.55;
        ay +=
          Math.cos(elapsed * 1.35 + phase * 1.5) *
          (currentState === 'orbit_float' ? 0.98 : 0.36);
        az += rx * swirlAmp;
      }

      if (dualHandsActive) {
        const hands = [hand0, hand1];
        for (let h = 0; h < 2; h++) {
          const hand = hands[h];
          if (!hand.active) continue;
          const dx = px - hand.x;
          const dy = py - hand.y;
          const dz = pz - hand.z;
          const dSq = dx * dx + dy * dy + dz * dz;
          if (dSq < 2.25 && dSq > 0.004) {
            const dist = Math.sqrt(dSq);
            const strength = (1 - dist / 1.5) * (hand.isFist ? -8.8 : 5.6);
            ax += (dx / dist) * strength + hand.vx * 0.45;
            ay += (dy / dist) * strength + hand.vy * 0.45;
            az += (dz / dist) * strength;
          }
        }
      }

      if (magActive) {
        const dx = magX - px;
        const dy = magY - py;
        const dz = magZ - pz;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < magRadiusSq && dSq > 0.002) {
          const dist = Math.sqrt(dSq);
          const maxR = Math.sqrt(magRadiusSq);
          const falloff = 1 - dist / maxR;
          const pullStrength = (magIsFist ? 26.0 : 16.0) * falloff * falloff;
          ax +=
            (dx / dist) * pullStrength +
            (-dy / dist) * falloff * 5.6 +
            magVx * falloff * 1.35;
          ay +=
            (dy / dist) * pullStrength +
            (dx / dist) * falloff * 5.6 +
            magVy * falloff * 1.35;
          az += (dz / dist) * pullStrength;
        }
      }

      let vx = (this.velocities[idx3] + ax * dt) * dampingFactor;
      let vy = (this.velocities[idx3 + 1] + ay * dt) * dampingFactor;
      let vz = (this.velocities[idx3 + 2] + az * dt) * dampingFactor;

      const speedSq = vx * vx + vy * vy + vz * vz;
      if (speedSq > 240) {
        const inv = 15.5 / Math.sqrt(speedSq);
        vx *= inv;
        vy *= inv;
        vz *= inv;
      }

      this.velocities[idx3] = vx;
      this.velocities[idx3 + 1] = vy;
      this.velocities[idx3 + 2] = vz;

      const nx = px + vx * dt;
      const ny = py + vy * dt;
      const nz = pz + vz * dt;

      this.positions[idx3] = nx;
      this.positions[idx3 + 1] = ny;
      this.positions[idx3 + 2] = nz;

      const speed = Math.sqrt(speedSq);
      const targetEnergy = clamp(
        speed * 0.17 + (currentState === 'explosion' ? 0.42 : 0.14) + compressionFactor * 0.25,
        0.1,
        1.0
      );
      this.energies[i] = damp(this.energies[i], targetEnergy, 10, dt);

      const tIdx6 = i * 6;
      const trailLen = clamp(0.036 + speed * 0.024, 0.016, 0.36);
      this.trailPositions[tIdx6] = nx - vx * trailLen;
      this.trailPositions[tIdx6 + 1] = ny - vy * trailLen;
      this.trailPositions[tIdx6 + 2] = nz - vz * trailLen;
      this.trailPositions[tIdx6 + 3] = nx;
      this.trailPositions[tIdx6 + 4] = ny;
      this.trailPositions[tIdx6 + 5] = nz;

      const r = this.baseColors[idx3];
      const g = this.baseColors[idx3 + 1];
      const b = this.baseColors[idx3 + 2];
      const headGlow = (0.3 + this.energies[i] * 0.7) * clamp(this.coreBrightness, 0.85, 1.4);
      this.trailColors[tIdx6] = r * 0.04;
      this.trailColors[tIdx6 + 1] = g * 0.04;
      this.trailColors[tIdx6 + 2] = b * 0.04;
      this.trailColors[tIdx6 + 3] = r * headGlow;
      this.trailColors[tIdx6 + 4] = g * headGlow;
      this.trailColors[tIdx6 + 5] = b * headGlow;
    }

    // Gentle drift on volumetric background wisps
    for (let w = 0; w < VOLUMETRIC_WISP_COUNT; w++) {
      const w3 = w * 3;
      this.wispPositions[w3 + 1] += Math.sin(elapsed * 0.8 + this.wispPhases[w]) * dt * 0.06;
    }

    this.posAttr.needsUpdate = true;
    this.energyAttr.needsUpdate = true;
    this.trailPosAttr.needsUpdate = true;
    this.trailColAttr.needsUpdate = true;
    this.wispPosAttr.needsUpdate = true;
  }

  public dispose(): void {
    this.plasmaSphere.geometry.dispose();
    this.plasmaMat.dispose();
    this.coronaSphere.geometry.dispose();
    this.coronaMat.dispose();
    this.cageMesh.geometry.dispose();
    this.cageMat.dispose();
    for (let i = 0; i < this.gyroRings.length; i++) {
      this.gyroRings[i].geometry.dispose();
      this.gyroMats[i].dispose();
    }
    this.shockwaveRing.geometry.dispose();
    this.shockwaveRingMat.dispose();
    this.shockwaveDome.geometry.dispose();
    this.shockwaveDomeMat.dispose();
    this.pointGeo.dispose();
    this.pointMat.dispose();
    this.trailGeo.dispose();
    this.trailMat.dispose();
    this.wispGeo.dispose();
    this.wispMat.dispose();
  }
}
