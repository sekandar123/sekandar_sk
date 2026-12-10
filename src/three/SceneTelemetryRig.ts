import * as THREE from 'three';
import type { CameraPreset, SceneTelemetryData } from '../types/assistant';
import {
  createStarGlowTexture,
  createSunCoronaTexture,
  createSunPhotosphereTexture,
} from './proceduralTextures';

interface ShootingStarEntry {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  phaseOffset: number;
  cycleSec: number;
  startX: number;
  startY: number;
  startZ: number;
  vx: number;
  vy: number;
}

export class CosmicSpaceBackdrop {
  readonly root = new THREE.Group();

  private starGeo: THREE.BufferGeometry;
  private starMat: THREE.PointsMaterial;
  private starPoints: THREE.Points;
  private starGlowTex: THREE.CanvasTexture;

  private twinkleGeo: THREE.OctahedronGeometry;
  private twinkleMat: THREE.MeshBasicMaterial;
  private twinkleMesh: THREE.InstancedMesh;
  private twinkleBase: Array<{
    x: number;
    y: number;
    z: number;
    scale: number;
    speed: number;
    phase: number;
  }> = [];

  private shootingStars: ShootingStarEntry[] = [];

  private sunGroup = new THREE.Group();
  private sunTex: THREE.CanvasTexture;
  private sunCoronaTex: THREE.CanvasTexture;
  private sunGeo: THREE.SphereGeometry;
  private sunMat: THREE.MeshBasicMaterial;
  private sunMesh: THREE.Mesh;
  private chromoGeo: THREE.SphereGeometry;
  private chromoMat: THREE.MeshBasicMaterial;
  private chromoMesh: THREE.Mesh;
  private coronaMat: THREE.SpriteMaterial;
  private coronaSprite: THREE.Sprite;
  private flareRingGeo: THREE.TorusGeometry;
  private flareRingMat: THREE.MeshBasicMaterial;
  private flareRing: THREE.Mesh;
  private sunLight: THREE.DirectionalLight;

  private readonly dummy = new THREE.Object3D();

  constructor(highDetail: boolean, anisotropy: number) {
    this.starGlowTex = createStarGlowTexture();

    // 1. Deep cosmic starfield dome (fog: false so distant stars shine crisp)
    const starCount = highDetail ? 980 : 480;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    const palette = [
      new THREE.Color('#ffffff'),
      new THREE.Color('#dbeafe'),
      new THREE.Color('#fef3c7'),
      new THREE.Color('#bae6fd'),
      new THREE.Color('#fde68a'),
      new THREE.Color('#e9d5ff'),
    ];

    let seed = 9173;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < starCount; i++) {
      const radius = 20 + rand() * 44;
      const theta = rand() * Math.PI * 2;
      const phi = rand() * Math.PI * 0.56;
      const x = Math.sin(phi) * Math.cos(theta) * radius;
      const y = Math.cos(phi) * radius * 0.72 - 1.5;
      const z = Math.sin(phi) * Math.sin(theta) * radius - 6;

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      const c = palette[Math.floor(rand() * palette.length)];
      const brightness = 0.65 + rand() * 0.35;
      colors[i * 3] = c.r * brightness;
      colors[i * 3 + 1] = c.g * brightness;
      colors[i * 3 + 2] = c.b * brightness;
    }

    this.starGeo = new THREE.BufferGeometry();
    this.starGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(positions, 3)
    );
    this.starGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    this.starMat = new THREE.PointsMaterial({
      map: this.starGlowTex,
      vertexColors: true,
      size: 0.44,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.starPoints = new THREE.Points(this.starGeo, this.starMat);
    this.root.add(this.starPoints);

    // 2. Instanced twinkling hero stars visible right behind MYRA
    const twinkleCount = highDetail ? 96 : 48;
    this.twinkleGeo = new THREE.OctahedronGeometry(0.06, 0);
    this.twinkleMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.92,
      fog: false,
    });
    this.twinkleMesh = new THREE.InstancedMesh(
      this.twinkleGeo,
      this.twinkleMat,
      twinkleCount
    );
    this.twinkleMesh.frustumCulled = false;

    for (let i = 0; i < twinkleCount; i++) {
      const z = -(10 + rand() * 26);
      const x = (rand() - 0.5) * 34;
      const y = 0.2 + rand() * 14.5;
      const scale = 0.45 + rand() * 1.1;
      const speed = 1.4 + rand() * 2.8;
      const phase = rand() * Math.PI * 2;
      this.twinkleBase.push({ x, y, z, scale, speed, phase });

      this.dummy.position.set(x, y, z);
      this.dummy.scale.setScalar(scale);
      this.dummy.updateMatrix();
      this.twinkleMesh.setMatrixAt(i, this.dummy.matrix);
      this.twinkleMesh.setColorAt(
        i,
        palette[Math.floor(rand() * palette.length)]
      );
    }
    this.twinkleMesh.instanceMatrix.needsUpdate = true;
    if (this.twinkleMesh.instanceColor) {
      this.twinkleMesh.instanceColor.needsUpdate = true;
    }
    this.root.add(this.twinkleMesh);

    // 3. Subtle periodic shooting stars across high cosmic background
    const streakConfigs = [
      {
        phaseOffset: 1.5,
        cycleSec: 11,
        startX: -10,
        startY: 6.5,
        startZ: -21,
        vx: 7.5,
        vy: -2.4,
        rot: -0.31,
      },
      {
        phaseOffset: 6.8,
        cycleSec: 14,
        startX: 9,
        startY: 7.2,
        startZ: -25,
        vx: -6.8,
        vy: -2.1,
        rot: 0.29,
      },
    ];
    for (const cfg of streakConfigs) {
      const geo = new THREE.PlaneGeometry(0.95, 0.036);
      const mat = new THREE.MeshBasicMaterial({
        map: this.starGlowTex,
        color: '#e0f2fe',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.z = cfg.rot;
      mesh.position.set(cfg.startX, cfg.startY, cfg.startZ);
      this.root.add(mesh);
      this.shootingStars.push({
        mesh,
        phaseOffset: cfg.phaseOffset,
        cycleSec: cfg.cycleSec,
        startX: cfg.startX,
        startY: cfg.startY,
        startZ: cfg.startZ,
        vx: cfg.vx,
        vy: cfg.vy,
      });
    }

    // 4. Radiant 3D Sun in the upper background sky (fog: false)
    this.sunTex = createSunPhotosphereTexture(anisotropy);
    this.sunCoronaTex = createSunCoronaTexture();

    this.sunGeo = new THREE.SphereGeometry(1.55, 36, 28);
    this.sunMat = new THREE.MeshBasicMaterial({
      map: this.sunTex,
      fog: false,
    });
    this.sunMesh = new THREE.Mesh(this.sunGeo, this.sunMat);
    this.sunGroup.add(this.sunMesh);

    this.chromoGeo = new THREE.SphereGeometry(1.76, 32, 24);
    this.chromoMat = new THREE.MeshBasicMaterial({
      color: '#ff9e2c',
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.chromoMesh = new THREE.Mesh(this.chromoGeo, this.chromoMat);
    this.sunGroup.add(this.chromoMesh);

    this.coronaMat = new THREE.SpriteMaterial({
      map: this.sunCoronaTex,
      color: '#ffd98a',
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.coronaSprite = new THREE.Sprite(this.coronaMat);
    this.coronaSprite.scale.set(10.8, 10.8, 1);
    this.sunGroup.add(this.coronaSprite);

    this.flareRingGeo = new THREE.TorusGeometry(2.05, 0.032, 12, 64);
    this.flareRingMat = new THREE.MeshBasicMaterial({
      color: '#ffb703',
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.flareRing = new THREE.Mesh(this.flareRingGeo, this.flareRingMat);
    this.flareRing.rotation.x = Math.PI * 0.36;
    this.flareRing.rotation.y = 0.42;
    this.sunGroup.add(this.flareRing);

    this.sunGroup.position.set(4.5, 3.6, -24);
    this.root.add(this.sunGroup);

    // Subtle golden solar rim accent light on MYRA's silhouette
    this.sunLight = new THREE.DirectionalLight('#ffd08a', 0.62);
    this.sunLight.position.set(4.5, 3.6, -10);
    this.root.add(this.sunLight);
  }

  update(dt: number, elapsed: number, cameraAspect: number): void {
    this.starPoints.rotation.y = elapsed * 0.008;

    // Responsive Sun placement so it always shines cleanly in upper-right sky
    const isNarrow = cameraAspect < 0.85;
    const targetSunX = isNarrow ? 2.15 : 4.55;
    const targetSunY = isNarrow ? 4.35 : 3.55;
    const targetSunScale = isNarrow ? 0.78 : 1.0;

    this.sunGroup.position.x = THREE.MathUtils.damp(
      this.sunGroup.position.x,
      targetSunX,
      3.5,
      dt
    );
    this.sunGroup.position.y = THREE.MathUtils.damp(
      this.sunGroup.position.y,
      targetSunY,
      3.5,
      dt
    );
    this.sunGroup.scale.setScalar(
      THREE.MathUtils.damp(this.sunGroup.scale.x, targetSunScale, 3.5, dt)
    );
    this.sunLight.position.set(
      this.sunGroup.position.x,
      this.sunGroup.position.y,
      -10
    );

    this.sunMesh.rotation.y = elapsed * 0.055;
    this.sunTex.offset.x = (elapsed * 0.011) % 1;
    const solarPulse = 1 + Math.sin(elapsed * 1.6) * 0.045;
    this.chromoMesh.scale.setScalar(solarPulse);
    this.coronaSprite.scale.setScalar(10.6 + Math.sin(elapsed * 1.1) * 0.55);
    this.coronaMat.rotation = elapsed * 0.04;
    this.flareRing.rotation.z = elapsed * 0.14;
    this.flareRingMat.opacity = 0.2 + Math.sin(elapsed * 1.9) * 0.06;

    // Zero-GC twinkle update
    for (let i = 0; i < this.twinkleBase.length; i++) {
      const star = this.twinkleBase[i];
      const pulse =
        0.58 + 0.52 * Math.sin(elapsed * star.speed + star.phase);
      this.dummy.position.set(star.x, star.y, star.z);
      this.dummy.scale.setScalar(star.scale * Math.max(0.25, pulse));
      this.dummy.rotation.y = elapsed * 0.4 + star.phase;
      this.dummy.updateMatrix();
      this.twinkleMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.twinkleMesh.instanceMatrix.needsUpdate = true;

    // Shooting star glides
    for (const s of this.shootingStars) {
      const localT = (elapsed + s.phaseOffset) % s.cycleSec;
      const activeDur = 1.65;
      if (localT < activeDur) {
        const p = localT / activeDur;
        s.mesh.position.set(
          s.startX + s.vx * localT,
          s.startY + s.vy * localT,
          s.startZ
        );
        s.mesh.material.opacity = Math.sin(p * Math.PI) * 0.92;
      } else {
        s.mesh.material.opacity = 0;
      }
    }
  }

  dispose(): void {
    this.starGeo.dispose();
    this.starMat.dispose();
    this.starGlowTex.dispose();
    this.twinkleGeo.dispose();
    this.twinkleMat.dispose();
    for (const s of this.shootingStars) {
      s.mesh.geometry.dispose();
      s.mesh.material.dispose();
    }
    this.sunGeo.dispose();
    this.sunMat.dispose();
    this.sunTex.dispose();
    this.chromoGeo.dispose();
    this.chromoMat.dispose();
    this.coronaMat.dispose();
    this.sunCoronaTex.dispose();
    this.flareRingGeo.dispose();
    this.flareRingMat.dispose();
  }
}

export class HolographicTelemetryPanel {
  readonly root = new THREE.Group();

  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private texture: THREE.CanvasTexture;

  private screenGeo: THREE.PlaneGeometry;
  private screenMat: THREE.MeshBasicMaterial;
  private backingGeo: THREE.PlaneGeometry;
  private backingMat: THREE.MeshBasicMaterial;
  private barGeo: THREE.BoxGeometry;
  private railGeo: THREE.CylinderGeometry;
  private frameMat: THREE.MeshStandardMaterial;
  private accentMat: THREE.MeshBasicMaterial;

  private ringGeo: THREE.TorusGeometry;
  private cpuRingMat: THREE.MeshBasicMaterial;
  private ramRingMat: THREE.MeshBasicMaterial;
  private batRingMat: THREE.MeshBasicMaterial;
  private cpuRing: THREE.Mesh;
  private ramRing: THREE.Mesh;
  private batRing: THREE.Mesh;

  private lastDrawKey = '';
  private lastPulseBucket = -1;

  constructor(anisotropy: number) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 640;
    this.ctx = this.canvas.getContext('2d');

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = Math.max(1, anisotropy);

    this.backingGeo = new THREE.PlaneGeometry(0.42, 0.525);
    this.backingMat = new THREE.MeshBasicMaterial({
      color: '#060c1d',
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const backingMesh = new THREE.Mesh(this.backingGeo, this.backingMat);
    backingMesh.position.z = -0.004;
    this.root.add(backingMesh);

    this.screenGeo = new THREE.PlaneGeometry(0.41, 0.515);
    this.screenMat = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const screenMesh = new THREE.Mesh(this.screenGeo, this.screenMat);
    this.root.add(screenMesh);

    this.frameMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      metalness: 0.85,
      roughness: 0.25,
    });
    this.accentMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.85,
      fog: false,
    });

    this.barGeo = new THREE.BoxGeometry(0.44, 0.018, 0.022);
    const topBar = new THREE.Mesh(this.barGeo, this.frameMat);
    topBar.position.y = 0.268;
    const bottomBar = new THREE.Mesh(this.barGeo, this.frameMat);
    bottomBar.position.y = -0.268;
    this.root.add(topBar, bottomBar);

    this.railGeo = new THREE.CylinderGeometry(0.004, 0.004, 0.52, 10);
    const leftRail = new THREE.Mesh(this.railGeo, this.accentMat);
    leftRail.position.x = -0.214;
    const rightRail = new THREE.Mesh(this.railGeo, this.accentMat);
    rightRail.position.x = 0.214;
    this.root.add(leftRail, rightRail);

    // 3 spinning 3D micro-gauge rings docked along left edge of telemetry panel
    this.ringGeo = new THREE.TorusGeometry(0.028, 0.0045, 10, 28);
    this.cpuRingMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.92,
      fog: false,
    });
    this.ramRingMat = new THREE.MeshBasicMaterial({
      color: '#a855f7',
      transparent: true,
      opacity: 0.92,
      fog: false,
    });
    this.batRingMat = new THREE.MeshBasicMaterial({
      color: '#34d399',
      transparent: true,
      opacity: 0.92,
      fog: false,
    });

    this.cpuRing = new THREE.Mesh(this.ringGeo, this.cpuRingMat);
    this.cpuRing.position.set(-0.255, 0.092, 0.012);
    this.ramRing = new THREE.Mesh(this.ringGeo, this.ramRingMat);
    this.ramRing.position.set(-0.255, -0.045, 0.012);
    this.batRing = new THREE.Mesh(this.ringGeo, this.batRingMat);
    this.batRing.position.set(-0.255, -0.182, 0.012);
    this.root.add(this.cpuRing, this.ramRing, this.batRing);

    this.root.position.set(-0.56, 1.15, 0.14);
    this.root.rotation.y = 0.28;
  }

  private drawRoundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  private renderTelemetryCanvas(
    telemetry: SceneTelemetryData,
    pulseOn: boolean
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const W = this.canvas.width;
    const H = this.canvas.height;
    ctx.clearRect(0, 0, W, H);

    // Subtle sci-fi grid & outer border
    this.drawRoundedRect(ctx, 8, 8, W - 16, H - 16, 22);
    ctx.fillStyle = 'rgba(7, 13, 28, 0.9)';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.stroke();

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.06)';
    ctx.lineWidth = 1;
    for (let y = 84; y < H - 20; y += 28) {
      ctx.beginPath();
      ctx.moveTo(20, y);
      ctx.lineTo(W - 20, y);
      ctx.stroke();
    }

    // Header
    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 20px Inter, system-ui, sans-serif';
    ctx.fillText('LAPTOP SYSTEM', 28, 48);

    const badgeColor = telemetry.bridgeConnected ? '#34d399' : '#fbbf24';
    const badgeLabel = telemetry.bridgeConnected ? 'AGENT LIVE' : 'BROWSER API';
    ctx.fillStyle = pulseOn ? badgeColor : 'rgba(148, 163, 184, 0.55)';
    ctx.beginPath();
    ctx.arc(W - 148, 41, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = badgeColor;
    ctx.font = '700 16px Inter, system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(badgeLabel, W - 28, 47);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 16px Inter, system-ui, sans-serif';
    const hostLine = telemetry.hostname
      ? telemetry.hostname.slice(0, 30)
      : 'Connect Agent (.mjs) for full OS stats';
    ctx.fillText(hostLine, 28, 76);

    const drawMetricCard = (
      topY: number,
      title: string,
      valueText: string,
      detailText: string,
      percent: number | null,
      accentHex: string,
      glowBg: string
    ) => {
      this.drawRoundedRect(ctx, 24, topY, W - 48, 152, 16);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = glowBg;
      ctx.stroke();

      // Metric title
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '700 18px Inter, system-ui, sans-serif';
      ctx.fillText(title, 42, topY + 38);

      // Value
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 40px Inter, system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(valueText, W - 42, topY + 52);
      ctx.textAlign = 'left';

      // Sub-detail
      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 17px Inter, system-ui, sans-serif';
      ctx.fillText(detailText.slice(0, 32), 42, topY + 76);

      // Progress bar track
      const barX = 42;
      const barY = topY + 104;
      const barW = W - 84;
      const barH = 18;
      this.drawRoundedRect(ctx, barX, barY, barW, barH, 9);
      ctx.fillStyle = 'rgba(30, 41, 59, 0.95)';
      ctx.fill();

      const clamped =
        percent !== null ? Math.max(4, Math.min(100, percent)) : 0;
      if (clamped > 0) {
        this.drawRoundedRect(ctx, barX, barY, (barW * clamped) / 100, barH, 9);
        ctx.fillStyle = accentHex;
        ctx.fill();
      }
    };

    // 1. CPU
    drawMetricCard(
      102,
      'CPU LOAD',
      telemetry.cpuLabel,
      telemetry.cpuDetail,
      telemetry.cpuPercent,
      '#38bdf8',
      'rgba(56, 189, 248, 0.42)'
    );

    // 2. RAM
    drawMetricCard(
      274,
      'RAM MEMORY',
      telemetry.ramLabel,
      telemetry.ramDetail,
      telemetry.ramPercent,
      '#a855f7',
      'rgba(168, 85, 247, 0.42)'
    );

    // 3. Battery
    const batPct = telemetry.batteryPercent;
    const batColor =
      batPct === null
        ? '#64748b'
        : batPct >= 50
          ? '#34d399'
          : batPct >= 20
            ? '#fbbf24'
            : '#fb7185';
    const batGlow =
      batPct === null
        ? 'rgba(100, 116, 139, 0.35)'
        : batPct >= 50
          ? 'rgba(52, 211, 153, 0.45)'
          : batPct >= 20
            ? 'rgba(251, 191, 36, 0.45)'
            : 'rgba(251, 113, 133, 0.5)';
    const batValue =
      batPct !== null
        ? `${telemetry.isCharging ? '⚡ ' : ''}${batPct}%`
        : 'AC / N/A';
    const batDetail =
      batPct !== null
        ? telemetry.isCharging
          ? 'Charging · Power Connected'
          : 'Discharging · On Battery'
        : 'Desktop AC or Battery API hidden';

    drawMetricCard(
      446,
      'BATTERY CHARGE',
      batValue,
      batDetail,
      batPct,
      batColor,
      batGlow
    );

    this.batRingMat.color.set(batColor);
    this.texture.needsUpdate = true;
  }

  update(
    dt: number,
    elapsed: number,
    telemetry: SceneTelemetryData,
    cameraAspect: number,
    preset: CameraPreset,
    drawerOpen: boolean
  ): void {
    const pulseBucket = Math.floor(elapsed * 2) % 2;
    const key = [
      telemetry.cpuLabel,
      telemetry.cpuPercent,
      telemetry.cpuDetail,
      telemetry.ramLabel,
      telemetry.ramPercent,
      telemetry.ramDetail,
      telemetry.batteryPercent,
      telemetry.isCharging,
      telemetry.bridgeConnected,
      telemetry.hostname,
    ].join('|');

    if (key !== this.lastDrawKey || pulseBucket !== this.lastPulseBucket) {
      this.lastDrawKey = key;
      this.lastPulseBucket = pulseBucket;
      this.renderTelemetryCanvas(telemetry, pulseBucket === 0);
    }

    // Spin 3D orbital rings proportionally to live load
    const cpuSpeed = 0.7 + ((telemetry.cpuPercent ?? 18) / 100) * 3.4;
    const ramSpeed = 0.6 + ((telemetry.ramPercent ?? 25) / 100) * 2.8;
    const batSpeed = telemetry.isCharging ? 2.4 : 0.75;

    this.cpuRing.rotation.x = elapsed * cpuSpeed;
    this.cpuRing.rotation.y = elapsed * (cpuSpeed * 0.65);

    this.ramRing.rotation.y = elapsed * ramSpeed;
    this.ramRing.rotation.z = elapsed * (ramSpeed * 0.5);

    this.batRing.rotation.x = -elapsed * batSpeed;
    this.batRing.rotation.z = elapsed * (batSpeed * 0.75);

    // Responsive 3D positioning around MYRA across desktop, mobile & camera presets
    const isNarrow = cameraAspect < 0.85;
    let targetX = isNarrow ? -0.23 : -0.56;
    let targetY = isNarrow ? 0.79 : 1.15;
    let targetZ = isNarrow ? 0.28 : 0.14;
    let targetScale = isNarrow ? 0.62 : 1.0;
    let targetRotY = isNarrow ? 0.22 : 0.3;

    if (preset === 'closeup') {
      targetX = isNarrow ? -0.21 : -0.34;
      targetY = isNarrow ? 1.32 : 1.37;
      targetZ = 0.12;
      targetScale = isNarrow ? 0.42 : 0.54;
      targetRotY = 0.24;
    } else if (preset === 'fullbody') {
      targetX = isNarrow ? -0.29 : -0.72;
      targetY = isNarrow ? 0.84 : 1.08;
      targetZ = 0.14;
      targetScale = isNarrow ? 0.72 : 1.08;
    }

    if (drawerOpen && !isNarrow) {
      targetX += 0.12;
      targetScale *= 0.86;
    }

    const bob = Math.sin(elapsed * 1.45) * 0.012;
    this.root.position.x = THREE.MathUtils.damp(
      this.root.position.x,
      targetX,
      6,
      dt
    );
    this.root.position.y = THREE.MathUtils.damp(
      this.root.position.y,
      targetY + bob,
      6,
      dt
    );
    this.root.position.z = THREE.MathUtils.damp(
      this.root.position.z,
      targetZ,
      6,
      dt
    );
    this.root.rotation.y = THREE.MathUtils.damp(
      this.root.rotation.y,
      targetRotY,
      6,
      dt
    );
    const nextScale = THREE.MathUtils.damp(this.root.scale.x, targetScale, 6, dt);
    this.root.scale.setScalar(nextScale);
  }

  dispose(): void {
    this.screenGeo.dispose();
    this.screenMat.dispose();
    this.texture.dispose();
    this.backingGeo.dispose();
    this.backingMat.dispose();
    this.barGeo.dispose();
    this.railGeo.dispose();
    this.frameMat.dispose();
    this.accentMat.dispose();
    this.ringGeo.dispose();
    this.cpuRingMat.dispose();
    this.ramRingMat.dispose();
    this.batRingMat.dispose();
  }
}
