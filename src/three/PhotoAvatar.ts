import * as THREE from 'three';
import type { LipSyncFrame } from '../types/assistant';

export const MYRA_PHOTO_AVATAR_URL = '/assets/aistudio/model_a7e9daab.jpeg';

const PHOTO_WIDTH = 1280;
const PHOTO_HEIGHT = 1280;
const PHOTO_ASPECT = PHOTO_WIDTH / PHOTO_HEIGHT;
const AVATAR_HEIGHT = 1.44;
const AVATAR_WIDTH = AVATAR_HEIGHT * PHOTO_ASPECT;

function createBackAuraTexture(size = 512): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const grad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.48,
      size * 0.06,
      size * 0.5,
      size * 0.48,
      size * 0.5
    );
    grad.addColorStop(0, 'rgba(125, 211, 252, 0.52)');
    grad.addColorStop(0.42, 'rgba(168, 85, 247, 0.24)');
    grad.addColorStop(0.76, 'rgba(56, 189, 248, 0.06)');
    grad.addColorStop(1, 'rgba(5, 7, 17, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;

  uniform float uBreath;
  uniform float uSway;
  uniform float uHeadNod;
  uniform float uHeadTilt;
  uniform float uHeadTurn;
  uniform float uCurveDepth;

  void main() {
    vUv = uv;
    vec3 pos = position;

    float h = clamp(uv.y, 0.0, 1.0);
    float bodyWeight = smoothstep(0.02, 0.36, h);
    float chestBreath = smoothstep(0.04, 0.38, h) * (1.0 - smoothstep(0.42, 0.62, h));
    float headWeight = smoothstep(0.36, 0.56, h);

    // Gentle 2.5D spherical relief centered on her face so camera angles & head turns feel dimensional
    vec2 faceDelta = (uv - vec2(0.53, 0.58)) / vec2(0.34, 0.36);
    float faceRelief = max(0.0, 1.0 - dot(faceDelta, faceDelta));
    float nx = (uv.x - 0.5) * 2.0;
    float torsoCurve = (1.0 - min(1.0, nx * nx)) * 0.022 * smoothstep(0.0, 0.25, h);
    pos.z += faceRelief * uCurveDepth + torsoCurve;

    // Natural chest breathing & gentle upper-body poise
    pos.y += uBreath * chestBreath * 0.0085;
    pos.z += uBreath * chestBreath * 0.009;
    pos.x += uSway * bodyWeight * (0.011 * h);

    // Subtle articulated head nod, tilt & conversational turn around neck pivot (0.53, 0.38)
    vec2 neckDelta = vec2(uv.x - 0.53, h - 0.38);
    pos.x += (-neckDelta.y * uHeadTilt) * headWeight * 0.16;
    pos.y += (neckDelta.x * uHeadTilt) * headWeight * 0.12 - abs(uHeadNod) * headWeight * 0.004;
    pos.z += (neckDelta.y * uHeadNod) * headWeight * 0.18 + (neckDelta.x * uHeadTurn) * headWeight * 0.14;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  varying vec2 vUv;

  uniform sampler2D uMap;
  uniform float uAspect;
  uniform float uJawOpen;
  uniform float uMouthWide;
  uniform float uMouthRound;
  uniform float uLipClose;
  uniform float uBlink;
  uniform float uSmileBoost;
  uniform float uBrowLift;
  uniform vec2 uEyeLook;
  uniform float uEnergy;
  uniform float uListen;
  uniform float uThinking;
  uniform vec3 uAccentPrimary;
  uniform vec3 uAccentSecondary;

  vec2 toLocal(vec2 uv, vec2 center, float angle) {
    vec2 d = (uv - center) * vec2(uAspect, 1.0);
    float c = cos(angle);
    float s = sin(angle);
    return vec2(d.x * c + d.y * s, -d.x * s + d.y * c);
  }

  vec2 toUvOffset(vec2 localDelta, float angle) {
    float c = cos(angle);
    float s = sin(angle);
    vec2 iso = vec2(
      localDelta.x * c - localDelta.y * s,
      localDelta.x * s + localDelta.y * c
    );
    return iso / vec2(uAspect, 1.0);
  }

  void main() {
    vec2 uv = vUv;

    // --- 1. NATURAL EYEBROW EXPRESSION & THINKING/EMPHASIS LIFT ---
    vec2 browLeft = vec2(0.456, 0.692);
    vec2 browRight = vec2(0.616, 0.674);
    float browMaskL = exp(-pow((uv.x - browLeft.x) / 0.052, 2.0) - pow((uv.y - browLeft.y) / 0.018, 2.0));
    float browMaskR = exp(-pow((uv.x - browRight.x) / 0.050, 2.0) - pow((uv.y - browRight.y) / 0.018, 2.0));
    float browLiftShift = (browMaskL + browMaskR) * uBrowLift * 0.0026;
    uv.y -= browLiftShift;

    // --- 2. REAL-TIME LIP-SYNC ON OPEN-SMILE REFERENCE (1280x1280) ---
    // Calibrated teeth-to-lower-lip crease center: (650, 635) -> uv(0.5078, 0.5039)
    // Corners at (572, 600) & (730, 626) give half-width 0.0625, angle -0.163 rad, parabolic smile arc +0.0162*nx^2
    vec2 mouthCenter = vec2(0.5078, 0.5039);
    float mouthAngle = -0.163;
    vec2 mp = toLocal(uv, mouthCenter, mouthAngle);

    float mw = 0.0625;
    float nx = mp.x / mw;
    float absNx = abs(nx);

    float smileCurve = 0.0162 * min(1.35, nx * nx);
    float envelopeWidth = mix(1.18, 1.85, clamp(uMouthRound, 0.0, 1.0));
    float horizEnv = exp(-envelopeWidth * nx * nx) * smoothstep(1.26, 0.28, absNx);

    float closeWeight = clamp(uLipClose, 0.0, 1.0);
    float openAmt = clamp(uJawOpen * 0.0235 + uMouthRound * 0.005, 0.0, 0.0285) * (1.0 - closeWeight * 0.88);
    float upperLift = (uJawOpen * 0.0022 + uSmileBoost * 0.0007) * horizEnv * (1.0 - closeWeight);

    // Bilabial closure pulls upper & lower lips together at closeMeetY over the teeth
    float closeEnv = exp(-1.35 * nx * nx) * smoothstep(1.22, 0.22, absNx);
    float closeMeetY = smileCurve + 0.0058 * closeWeight * closeEnv;
    float upperEdge = smileCurve + upperLift;
    float lowerEdge = smileCurve - openAmt * horizEnv;

    float cornerStretch =
      (uMouthWide * 0.0044 - uMouthRound * 0.0062) *
      smoothstep(0.16, 0.94, absNx) *
      smoothstep(1.52, 0.66, absNx);
    float cornerLift =
      (uSmileBoost * 0.0020 + uMouthWide * 0.0012) *
      smoothstep(0.32, 0.94, absNx) *
      smoothstep(1.44, 0.70, absNx);

    vec2 localShift = vec2(0.0);
    localShift.x = -sign(mp.x) * cornerStretch * smoothstep(0.030, 0.003, abs(mp.y - smileCurve));

    if (closeWeight > 0.02) {
      float closePullTop = 0.0108 * closeWeight * closeEnv;
      float closePullBot = 0.0098 * closeWeight * closeEnv;
      if (mp.y >= closeMeetY) {
        float upFadeClose = smoothstep(0.036, 0.0, mp.y - closeMeetY);
        localShift.y += closePullTop * upFadeClose;
      } else {
        float downFadeClose = smoothstep(0.044, 0.0, closeMeetY - mp.y);
        localShift.y -= closePullBot * downFadeClose;
      }
    }

    if (mp.y >= upperEdge) {
      float upFade = smoothstep(0.026, 0.0, mp.y - upperEdge);
      localShift.y -= (upperLift + cornerLift) * upFade;
    }

    if (mp.y < lowerEdge) {
      float downDist = lowerEdge - mp.y;
      float chinFade = smoothstep(0.088, 0.0, downDist);
      localShift.y += openAmt * horizEnv * chinFade - cornerLift * smoothstep(0.032, 0.0, downDist);
    }

    float feather = 0.0017;
    float mouthVerticalMask =
      smoothstep(lowerEdge - feather, lowerEdge + feather * 0.7, mp.y) *
      smoothstep(upperEdge + feather, upperEdge - feather * 0.7, mp.y);
    float mouthSpanMask = smoothstep(1.05, 0.54, absNx);
    float cavityAlpha =
      mouthVerticalMask *
      mouthSpanMask *
      smoothstep(0.0018, 0.0062, openAmt) *
      (1.0 - smoothstep(0.25, 0.72, closeWeight));

    float lipSeamShadow =
      exp(-pow((mp.y - closeMeetY) / 0.0018, 2.0)) *
      smoothstep(1.02, 0.35, absNx) *
      smoothstep(0.28, 0.85, closeWeight);

    vec2 sampleUv = uv + toUvOffset(localShift, mouthAngle);

    // --- 3. NATURAL EYE MOVEMENTS (IRIS GAZE) & REALISTIC BLINKING ---
    // Measured Left Eye: center (0.4617, 0.6570), iris (0.4633, 0.6578)
    // Measured Right Eye: center (0.6117, 0.6398), iris (0.6164, 0.6398)
    float eyeAngle = -0.128;
    vec2 leftEyeCenter = vec2(0.4617, 0.6570);
    vec2 rightEyeCenter = vec2(0.6117, 0.6398);
    vec2 leftIrisCenter = vec2(0.4633, 0.6578);
    vec2 rightIrisCenter = vec2(0.6164, 0.6398);

    float eyeBlinkOverlay = 0.0;
    vec2 eyeLidSampleUv = sampleUv;
    float lashShadow = 0.0;
    vec2 gazeShift = vec2(0.0);

    for (int i = 0; i < 2; i++) {
      vec2 ec = (i == 0) ? leftEyeCenter : rightEyeCenter;
      vec2 ic = (i == 0) ? leftIrisCenter : rightIrisCenter;
      float rx = (i == 0) ? 0.0365 : 0.0320;
      float ry = 0.0132;

      vec2 ep = toLocal(sampleUv, ec, eyeAngle);
      float ex = ep.x / rx;
      float ey = ep.y / ry;
      float eDist = ex * ex + ey * ey;

      // Subtle sclera-preserving iris gaze movement inside eye opening
      if (eDist < 0.96) {
        vec2 ip = toLocal(sampleUv, ic, eyeAngle);
        float irisDist = length(ip);
        float irisMask = smoothstep(0.0205, 0.0115, irisDist);
        float apertureMask = smoothstep(0.96, 0.42, eDist);
        gazeShift -= toUvOffset(uEyeLook * irisMask * apertureMask, eyeAngle);
      }

      // Natural upper eyelid sweep during blink
      if (uBlink > 0.01 && eDist < 1.32) {
        float lidY = mix(1.06, -0.94, uBlink);
        float inClosedLid =
          smoothstep(1.26, 0.68, eDist) *
          smoothstep(lidY - 0.28, lidY + 0.14, ey);

        if (inClosedLid > eyeBlinkOverlay) {
          eyeBlinkOverlay = inClosedLid;
          eyeLidSampleUv = sampleUv + toUvOffset(vec2(0.0, 0.0128), eyeAngle);
          lashShadow =
            smoothstep(1.12, 0.64, eDist) *
            exp(-pow((ey - lidY) * 2.6, 2.0)) *
            smoothstep(0.04, 0.32, uBlink);
        }
      }
    }

    vec4 texColor = texture2D(uMap, clamp(sampleUv + gazeShift, 0.0, 1.0));
    vec3 rgb = texColor.rgb;

    // Apply natural shaded eyelid skin + delicate upper eyelash fringe when blinking
    if (eyeBlinkOverlay > 0.01) {
      vec3 lidSkin = texture2D(uMap, clamp(eyeLidSampleUv, 0.0, 1.0)).rgb;
      lidSkin *= 0.93;
      rgb = mix(rgb, lidSkin, eyeBlinkOverlay);
      rgb = mix(rgb, vec3(0.035, 0.022, 0.018), lashShadow * 0.74);
    }

    // Subtle ambient occlusion crease when lips press shut on M/B/P sounds
    if (lipSeamShadow > 0.01) {
      rgb = mix(rgb, rgb * vec3(0.56, 0.44, 0.44), lipSeamShadow * 0.55);
    }

    // Apply natural dark oral interior + subtle warm tongue depth when mouth opens
    if (cavityAlpha > 0.005) {
      float cornerDark = mix(0.45, 1.0, smoothstep(0.98, 0.2, absNx));
      vec3 oralInterior = vec3(0.042, 0.008, 0.011) * cornerDark;
      float tongueZone =
        smoothstep(0.55, 0.0, absNx) *
        smoothstep(upperEdge - 0.006, lowerEdge, mp.y) *
        smoothstep(0.011, 0.024, openAmt);
      vec3 tongueCol = vec3(0.28, 0.095, 0.115) * cornerDark;
      vec3 mouthColor = mix(oralInterior, tongueCol, tongueZone * 0.65);
      rgb = mix(rgb, mouthColor, cavityAlpha * 0.95);
    }

    // --- 4. SEAMLESS STUDIO PORTRAIT VIGNETTE INTO MYRA STAGE ---
    // Generous oval feathering so hair, face, and cream embroidered tunic remain razor-sharp
    vec2 vigPos = (vUv - vec2(0.52, 0.45)) / vec2(0.48, 0.52);
    float radialDist = length(vigPos);
    float edgeFade = smoothstep(1.04, 0.76, radialDist);
    float bottomFade = smoothstep(0.0, 0.12, vUv.y);
    float topFade = smoothstep(1.0, 0.90, vUv.y);
    float leftFade = smoothstep(0.0, 0.14, vUv.x);
    float rightFade = smoothstep(1.0, 0.87, vUv.x);
    float portalAlpha = edgeFade * bottomFade * topFade * leftFade * rightFade;

    if (portalAlpha < 0.005) {
      discard;
    }

    // Subtle rim halo along outer feathered contour reactive to speaking/listening/thinking
    float rimMask = smoothstep(0.68, 0.96, radialDist) * portalAlpha;
    vec3 rimTint = mix(uAccentPrimary, uAccentSecondary, smoothstep(0.25, 0.78, vUv.x));
    float activityGlow = 0.08 + uEnergy * 0.16 + uListen * 0.1 + uThinking * 0.12;
    rgb += rimTint * rimMask * activityGlow;

    gl_FragColor = vec4(rgb, portalAlpha);
    #include <colorspace_fragment>
  }
`;

export class PhotoAvatar {
  public readonly root: THREE.Group;

  private readonly rigGroup: THREE.Group;
  private readonly portraitMesh: THREE.Mesh;
  private readonly auraMesh: THREE.Mesh;

  private readonly photoGeo: THREE.PlaneGeometry;
  private readonly auraGeo: THREE.PlaneGeometry;

  private readonly photoMat: THREE.ShaderMaterial;
  private readonly auraMat: THREE.MeshBasicMaterial;

  private readonly photoTex: THREE.Texture;
  private readonly auraTex: THREE.CanvasTexture;

  private smoothJaw = 0;
  private smoothWide = 0;
  private smoothRound = 0;
  private smoothLipClose = 0;
  private smoothEnergy = 0;
  private smoothListen = 0;
  private smoothThinking = 0;
  private smoothSmile = 0.18;
  private smoothBrowLift = 0.08;
  private smoothEyeLookX = 0;
  private smoothEyeLookY = 0;
  private smoothNod = 0;
  private smoothTilt = 0;
  private smoothTurn = 0;

  private blinkTimer = 2.2;
  private blinkProgress = -1;
  private doubleBlinkQueued = false;
  private saccadeTimer = 1.6;
  private saccadeOffsetX = 0;
  private saccadeOffsetY = 0;

  constructor(anisotropy: number) {
    this.root = new THREE.Group();
    this.root.name = 'MYRA_Reference_Portrait_Avatar';

    this.rigGroup = new THREE.Group();
    // Centered at y = 1.24 (spans y = 0.52..1.96) so face & eyes align naturally with studio cameras
    this.rigGroup.position.set(0, 1.24, 0);
    this.root.add(this.rigGroup);

    const loader = new THREE.TextureLoader();
    this.photoTex = loader.load(MYRA_PHOTO_AVATAR_URL);
    this.photoTex.colorSpace = THREE.SRGBColorSpace;
    this.photoTex.anisotropy = Math.min(8, Math.max(1, anisotropy));
    this.photoTex.minFilter = THREE.LinearMipmapLinearFilter;
    this.photoTex.magFilter = THREE.LinearFilter;

    this.auraTex = createBackAuraTexture();

    // Soft mood-reactive cosmic portrait halo behind her head/shoulders
    this.auraGeo = new THREE.PlaneGeometry(AVATAR_WIDTH * 1.48, AVATAR_HEIGHT * 1.38);
    this.auraMat = new THREE.MeshBasicMaterial({
      map: this.auraTex,
      color: '#38bdf8',
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.auraMesh = new THREE.Mesh(this.auraGeo, this.auraMat);
    this.auraMesh.position.set(0.02, 0.04, -0.1);
    this.rigGroup.add(this.auraMesh);

    // High-subdivision 2.5D portrait surface for smooth breathing, head turns & nods
    this.photoGeo = new THREE.PlaneGeometry(AVATAR_WIDTH, AVATAR_HEIGHT, 64, 64);
    this.photoMat = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms: {
        uMap: { value: this.photoTex },
        uAspect: { value: PHOTO_ASPECT },
        uJawOpen: { value: 0 },
        uMouthWide: { value: 0 },
        uMouthRound: { value: 0 },
        uLipClose: { value: 0 },
        uBlink: { value: 0 },
        uSmileBoost: { value: 0.18 },
        uBrowLift: { value: 0.08 },
        uEyeLook: { value: new THREE.Vector2(0, 0) },
        uEnergy: { value: 0 },
        uListen: { value: 0 },
        uThinking: { value: 0 },
        uBreath: { value: 0 },
        uSway: { value: 0 },
        uHeadNod: { value: 0 },
        uHeadTilt: { value: 0 },
        uHeadTurn: { value: 0 },
        uCurveDepth: { value: 0.075 },
        uAccentPrimary: { value: new THREE.Color('#38bdf8') },
        uAccentSecondary: { value: new THREE.Color('#a855f7') },
      },
      transparent: true,
      depthWrite: true,
      side: THREE.DoubleSide,
    });

    this.portraitMesh = new THREE.Mesh(this.photoGeo, this.photoMat);
    this.portraitMesh.position.set(0, 0, 0.005);
    this.rigGroup.add(this.portraitMesh);
  }

  public setAccentColors(primary: THREE.Color, secondary: THREE.Color): void {
    (this.photoMat.uniforms.uAccentPrimary.value as THREE.Color).copy(primary);
    (this.photoMat.uniforms.uAccentSecondary.value as THREE.Color).copy(secondary);
    this.auraMat.color.copy(primary);
  }

  public update(
    dt: number,
    elapsed: number,
    lipSync: LipSyncFrame,
    lookTarget: THREE.Vector3
  ): void {
    const clampedDt = Math.min(dt, 0.05);

    // 1. Real-time ElevenLabs / Live Audio / Phoneme Lip-Sync Envelopes
    const rawJaw = lipSync.isSpeaking ? Math.min(1, lipSync.jawOpen * 1.15) : 0;
    const rawWide = lipSync.isSpeaking ? Math.min(1, lipSync.mouthWide) : 0;
    const rawRound = lipSync.isSpeaking ? Math.min(1, lipSync.mouthRound) : 0;
    const rawLipClose = lipSync.isSpeaking
      ? Math.min(1, lipSync.lipClose ?? 0)
      : 0;

    this.smoothJaw = THREE.MathUtils.damp(
      this.smoothJaw,
      rawJaw,
      rawJaw > this.smoothJaw ? 42 : 28,
      clampedDt
    );
    this.smoothWide = THREE.MathUtils.damp(
      this.smoothWide,
      rawWide,
      28,
      clampedDt
    );
    this.smoothRound = THREE.MathUtils.damp(
      this.smoothRound,
      rawRound,
      28,
      clampedDt
    );
    this.smoothLipClose = THREE.MathUtils.damp(
      this.smoothLipClose,
      rawLipClose,
      rawLipClose > this.smoothLipClose ? 36 : 22,
      clampedDt
    );

    const targetEnergy = lipSync.isSpeaking
      ? Math.min(1, Math.max(0.22, lipSync.outputEnergy * 1.15 + this.smoothJaw * 0.25))
      : 0;
    const targetListen = lipSync.isUserSpeaking
      ? Math.min(1, Math.max(0.35, lipSync.inputEnergy * 1.65))
      : lipSync.state === 'listening'
        ? 0.2
        : 0;
    const targetThinking = lipSync.isThinking && !lipSync.isSpeaking ? 1 : 0;

    this.smoothEnergy = THREE.MathUtils.damp(
      this.smoothEnergy,
      targetEnergy,
      12,
      clampedDt
    );
    this.smoothListen = THREE.MathUtils.damp(
      this.smoothListen,
      targetListen,
      8,
      clampedDt
    );
    this.smoothThinking = THREE.MathUtils.damp(
      this.smoothThinking,
      targetThinking,
      5,
      clampedDt
    );

    // 2. Realistic Single & Occasional Double Eye Blinking
    let blinkVal = 0;
    if (this.blinkProgress >= 0) {
      this.blinkProgress += clampedDt / 0.165;
      if (this.blinkProgress >= 1) {
        if (this.doubleBlinkQueued) {
          this.doubleBlinkQueued = false;
          this.blinkProgress = 0.04;
        } else {
          this.blinkProgress = -1;
          this.blinkTimer = 2.6 + (Math.sin(elapsed * 7.3) * 0.5 + 0.5) * 2.4;
        }
      } else {
        blinkVal = Math.sin(this.blinkProgress * Math.PI);
      }
    } else {
      this.blinkTimer -= clampedDt;
      if (this.blinkTimer <= 0) {
        this.blinkProgress = 0;
        this.doubleBlinkQueued = Math.sin(elapsed * 13.7) > 0.55;
      }
    }

    // 3. Natural Eye Movements (User Camera Tracking + Micro-Saccades + Thinking Glance)
    this.saccadeTimer -= clampedDt;
    if (this.saccadeTimer <= 0) {
      this.saccadeTimer = 1.4 + Math.abs(Math.sin(elapsed * 4.1)) * 2.2;
      this.saccadeOffsetX = Math.sin(elapsed * 19.3) * 0.00085;
      this.saccadeOffsetY = Math.cos(elapsed * 11.7) * 0.00055;
    }

    const camLookX = THREE.MathUtils.clamp(
      (lookTarget.x / Math.max(1.2, lookTarget.z)) * 0.0022,
      -0.002,
      0.002
    );
    const camLookY = THREE.MathUtils.clamp(
      ((lookTarget.y - 1.42) / Math.max(1.2, lookTarget.z)) * 0.0016,
      -0.0014,
      0.0014
    );

    // Thoughtful upward-sideways gaze during Thinking state; warm direct gaze during Listening/Speaking
    const thinkEyeX = this.smoothThinking * (0.0018 + Math.sin(elapsed * 1.1) * 0.0005);
    const thinkEyeY = this.smoothThinking * 0.0012;
    const focusTighten = lipSync.isSpeaking || lipSync.isUserSpeaking ? 0.35 : 1.0;

    const targetEyeX = THREE.MathUtils.clamp(
      camLookX + thinkEyeX + this.saccadeOffsetX * focusTighten,
      -0.0028,
      0.0028
    );
    const targetEyeY = THREE.MathUtils.clamp(
      camLookY + thinkEyeY + this.saccadeOffsetY * focusTighten,
      -0.0019,
      0.0019
    );

    this.smoothEyeLookX = THREE.MathUtils.damp(
      this.smoothEyeLookX,
      targetEyeX,
      10,
      clampedDt
    );
    this.smoothEyeLookY = THREE.MathUtils.damp(
      this.smoothEyeLookY,
      targetEyeY,
      10,
      clampedDt
    );

    // 4. Listening, Thinking & Speaking Head Movements and Facial Expressions
    const breath = Math.sin(elapsed * 1.65);
    const idleSway = Math.sin(elapsed * 0.68) * 0.35;
    const speakSway = this.smoothEnergy * Math.sin(elapsed * 2.8) * 0.72;

    const targetNod =
      this.smoothListen * (0.025 + Math.sin(elapsed * 4.1) * 0.085) +
      this.smoothEnergy * Math.sin(elapsed * 4.9) * 0.068 +
      this.smoothThinking * (-0.028 + Math.sin(elapsed * 0.9) * 0.015) +
      Math.sin(elapsed * 0.92) * 0.015;

    const targetTilt =
      this.smoothThinking * (0.058 + Math.sin(elapsed * 0.8) * 0.014) +
      this.smoothListen * (0.022 + Math.sin(elapsed * 1.4) * 0.014) +
      this.smoothEnergy * Math.sin(elapsed * 2.1) * 0.048 +
      Math.sin(elapsed * 0.58) * 0.022;

    const targetTurn =
      this.smoothThinking * 0.045 +
      this.smoothEnergy * Math.sin(elapsed * 1.7) * 0.04 +
      Math.sin(elapsed * 0.52) * 0.02;

    this.smoothNod = THREE.MathUtils.damp(this.smoothNod, targetNod, 6, clampedDt);
    this.smoothTilt = THREE.MathUtils.damp(this.smoothTilt, targetTilt, 5.5, clampedDt);
    this.smoothTurn = THREE.MathUtils.damp(this.smoothTurn, targetTurn, 5.5, clampedDt);

    const isPositiveEmotion =
      lipSync.emotion === 'happy' ||
      lipSync.emotion === 'excited' ||
      lipSync.emotion === 'playful' ||
      lipSync.emotion === 'amused' ||
      lipSync.emotion === 'affectionate';

    const targetSmile =
      this.smoothThinking > 0.4
        ? 0.06
        : isPositiveEmotion
          ? 0.45
          : lipSync.isUserSpeaking
            ? 0.28
            : 0.18;

    const targetBrowLift =
      this.smoothThinking * 0.38 +
      this.smoothListen * 0.26 +
      this.smoothEnergy * (0.28 + this.smoothJaw * 0.34) +
      (isPositiveEmotion ? 0.18 : 0.06);

    this.smoothSmile = THREE.MathUtils.damp(this.smoothSmile, targetSmile, 6, clampedDt);
    this.smoothBrowLift = THREE.MathUtils.damp(
      this.smoothBrowLift,
      targetBrowLift,
      7,
      clampedDt
    );

    this.photoMat.uniforms.uJawOpen.value = this.smoothJaw;
    this.photoMat.uniforms.uMouthWide.value = this.smoothWide;
    this.photoMat.uniforms.uMouthRound.value = this.smoothRound;
    this.photoMat.uniforms.uLipClose.value = this.smoothLipClose;
    this.photoMat.uniforms.uBlink.value = blinkVal;
    this.photoMat.uniforms.uSmileBoost.value = this.smoothSmile;
    this.photoMat.uniforms.uBrowLift.value = this.smoothBrowLift;
    (this.photoMat.uniforms.uEyeLook.value as THREE.Vector2).set(
      this.smoothEyeLookX,
      this.smoothEyeLookY
    );
    this.photoMat.uniforms.uEnergy.value = this.smoothEnergy;
    this.photoMat.uniforms.uListen.value = this.smoothListen;
    this.photoMat.uniforms.uThinking.value = this.smoothThinking;
    this.photoMat.uniforms.uBreath.value = breath;
    this.photoMat.uniforms.uSway.value = idleSway + speakSway;
    this.photoMat.uniforms.uHeadNod.value = this.smoothNod;
    this.photoMat.uniforms.uHeadTilt.value = this.smoothTilt;
    this.photoMat.uniforms.uHeadTurn.value = this.smoothTurn;

    // Gentle 3D camera engagement + subtle thinking pitch
    const targetYaw = THREE.MathUtils.clamp(
      Math.atan2(lookTarget.x, Math.max(1.0, lookTarget.z)) * 0.22 +
        this.smoothThinking * 0.04,
      -0.14,
      0.14
    );
    const targetPitch = THREE.MathUtils.clamp(
      this.smoothThinking * -0.025 + this.smoothListen * 0.015,
      -0.06,
      0.06
    );
    this.rigGroup.rotation.y = THREE.MathUtils.damp(
      this.rigGroup.rotation.y,
      targetYaw,
      5,
      clampedDt
    );
    this.rigGroup.rotation.x = THREE.MathUtils.damp(
      this.rigGroup.rotation.x,
      targetPitch,
      5,
      clampedDt
    );

    this.auraMat.opacity =
      0.26 +
      this.smoothEnergy * 0.34 +
      this.smoothListen * 0.22 +
      this.smoothThinking * (0.2 + Math.sin(elapsed * 3.4) * 0.08);
    this.auraMesh.scale.setScalar(
      1 +
        this.smoothEnergy * 0.06 +
        this.smoothThinking * 0.03 +
        Math.sin(elapsed * 1.4) * 0.018
    );
  }

  public dispose(): void {
    this.photoGeo.dispose();
    this.auraGeo.dispose();
    this.photoMat.dispose();
    this.auraMat.dispose();
    this.photoTex.dispose();
    this.auraTex.dispose();
  }
}
