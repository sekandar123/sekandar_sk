import * as THREE from 'three';
import type { ThreeDModelPreset } from '../types/assistant';
import {
  createEarthCloudsTexture,
  createEarthSurfaceTexture,
  createMoonSurfaceTexture,
  createSaturnAtmosphereTexture,
  createSaturnRingsTexture,
  createSunCoronaTexture,
  createSunPhotosphereTexture,
} from './proceduralTextures';

export const GALLERY_PARTICLE_COUNT = 2600;

export interface ExplodablePart {
  obj: THREE.Object3D;
  basePos: THREE.Vector3;
  explodeOffset: THREE.Vector3;
}

export interface BuiltGalleryObject {
  group: THREE.Group;
  explodableParts: ExplodablePart[];
  particleHomeCoords: Float32Array;
  particleColors: Float32Array;
  particleSizes: Float32Array;
  bloomStrength: number;
  defaultDistance: number;
  disposables: Array<{ dispose: () => void }>;
  updateAnimation: (elapsed: number, dt: number, boost: number) => void;
}

function makeRng(seedStart: number): () => number {
  let seed = seedStart % 2147483647;
  if (seed <= 0) seed += 2147483646;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function registerPart(
  parts: ExplodablePart[],
  obj: THREE.Object3D,
  offsetX: number,
  offsetY: number,
  offsetZ: number
): void {
  parts.push({
    obj,
    basePos: obj.position.clone(),
    explodeOffset: new THREE.Vector3(offsetX, offsetY, offsetZ),
  });
}

function setParticle(
  coords: Float32Array,
  colors: Float32Array,
  sizes: Float32Array,
  i: number,
  x: number,
  y: number,
  z: number,
  c: THREE.Color,
  size: number
): void {
  const i3 = i * 3;
  coords[i3] = x;
  coords[i3 + 1] = y;
  coords[i3 + 2] = z;
  colors[i3] = c.r;
  colors[i3 + 1] = c.g;
  colors[i3 + 2] = c.b;
  sizes[i] = size;
}

export function buildGalleryObject(
  preset: ThreeDModelPreset,
  maxAnisotropy: number,
  accentHex: number
): BuiltGalleryObject {
  const group = new THREE.Group();
  const explodableParts: ExplodablePart[] = [];
  const disposables: Array<{ dispose: () => void }> = [];

  const particleHomeCoords = new Float32Array(GALLERY_PARTICLE_COUNT * 3);
  const particleColors = new Float32Array(GALLERY_PARTICLE_COUNT * 3);
  const particleSizes = new Float32Array(GALLERY_PARTICLE_COUNT);

  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  let bloomStrength = 0.68;
  let defaultDistance = 5.4;
  let updateAnimation: (elapsed: number, dt: number, boost: number) => void = () => {};

  const rng = makeRng(
    preset.split('').reduce((acc, ch) => acc * 37 + ch.charCodeAt(0), 17)
  );
  const cTmp = new THREE.Color();

  switch (preset) {
    // 1. SUN — Animated solar plasma & flare particles
    case 'sun': {
      bloomStrength = 0.85;
      defaultDistance = 5.3;

      const photoTex = track(createSunPhotosphereTexture(maxAnisotropy));
      const coronaTex = track(createSunCoronaTexture());

      const solarUniforms = {
        uTime: { value: 0 },
        uBoost: { value: 0 },
      };

      const sunGeo = track(new THREE.SphereGeometry(1.32, 48, 36));
      const sunMat = track(
        new THREE.MeshStandardMaterial({
          map: photoTex,
          emissiveMap: photoTex,
          emissive: new THREE.Color(0xff7a18),
          emissiveIntensity: 1.5,
          roughness: 0.45,
          metalness: 0.0,
        })
      );
      const sunMesh = new THREE.Mesh(sunGeo, sunMat);
      group.add(sunMesh);
      registerPart(explodableParts, sunMesh, 0, 0, 0);

      // Animated plasma shell shader overlay
      const plasmaGeo = track(new THREE.SphereGeometry(1.36, 40, 32));
      const plasmaMat = track(
        new THREE.ShaderMaterial({
          uniforms: solarUniforms,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          vertexShader: `
            varying vec3 vNormal;
            varying vec3 vViewPos;
            varying vec3 vPos;
            void main() {
              vPos = position;
              vNormal = normalize(normalMatrix * normal);
              vec4 mv = modelViewMatrix * vec4(position, 1.0);
              vViewPos = -mv.xyz;
              gl_Position = projectionMatrix * mv;
            }
          `,
          fragmentShader: `
            uniform float uTime;
            uniform float uBoost;
            varying vec3 vNormal;
            varying vec3 vViewPos;
            varying vec3 vPos;
            void main() {
              float fresnel = pow(1.0 - max(0.0, dot(normalize(vNormal), normalize(vViewPos))), 2.2);
              float wave = sin(vPos.x * 5.0 + uTime * 2.4) * cos(vPos.y * 5.0 - uTime * 1.9) * sin(vPos.z * 5.0 + uTime * 1.5);
              vec3 col = mix(vec3(1.0, 0.42, 0.05), vec3(1.0, 0.92, 0.55), clamp(0.5 + wave * 0.5 + fresnel * 0.4, 0.0, 1.0));
              float alpha = clamp((fresnel * 0.85 + max(0.0, wave) * 0.22) * (0.65 + uBoost * 0.4), 0.0, 0.92);
              gl_FragColor = vec4(col, alpha);
            }
          `,
        })
      );
      const plasmaShell = new THREE.Mesh(plasmaGeo, plasmaMat);
      group.add(plasmaShell);
      registerPart(explodableParts, plasmaShell, 0, 0.65, 0);

      // Corona sprite glow
      const coronaMat = track(
        new THREE.SpriteMaterial({
          map: coronaTex,
          color: 0xffb347,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const coronaSprite = new THREE.Sprite(coronaMat);
      coronaSprite.scale.set(5.2, 5.2, 1);
      group.add(coronaSprite);

      // Solar flare prominence loops
      const loopGeo = track(new THREE.TorusGeometry(0.42, 0.025, 10, 32, Math.PI));
      const loopMat = track(
        new THREE.MeshBasicMaterial({
          color: 0xffae34,
          transparent: true,
          opacity: 0.8,
          blending: THREE.AdditiveBlending,
        })
      );
      const flares: THREE.Mesh[] = [];
      for (let i = 0; i < 4; i++) {
        const m = new THREE.Mesh(loopGeo, loopMat);
        const ang = (i * Math.PI) / 2 + 0.35;
        m.position.set(Math.cos(ang) * 1.24, (i % 2 === 0 ? 1 : -1) * 0.25, Math.sin(ang) * 1.24);
        m.rotation.y = -ang;
        m.rotation.z = -Math.PI / 2;
        group.add(m);
        flares.push(m);
        registerPart(explodableParts, m, Math.cos(ang) * 0.9, 0.35, Math.sin(ang) * 0.9);
      }

      // Erupting fire & solar wind particles
      for (let i = 0; i < GALLERY_PARTICLE_COUNT; i++) {
        const u = rng() * 2 - 1;
        const theta = rng() * Math.PI * 2;
        const s = Math.sqrt(1 - u * u);
        const r = i < GALLERY_PARTICLE_COUNT * 0.5 ? 1.4 + rng() * 0.35 : 1.7 + rng() * 1.25;
        const t = rng();
        cTmp.setHex(t > 0.65 ? 0xfef08a : t > 0.25 ? 0xf97316 : 0xef4444);
        setParticle(
          particleHomeCoords,
          particleColors,
          particleSizes,
          i,
          s * Math.cos(theta) * r,
          u * r,
          s * Math.sin(theta) * r,
          cTmp,
          0.9 + rng() * 1.4
        );
      }

      updateAnimation = (elapsed, dt, boost) => {
        const rate = 1 + boost * 1.8;
        solarUniforms.uTime.value = elapsed;
        solarUniforms.uBoost.value = boost;
        sunMesh.rotation.y += dt * 0.28 * rate;
        plasmaShell.rotation.y -= dt * 0.18 * rate;
        const pulse = 5.1 + Math.sin(elapsed * 2.4) * 0.25 + boost * 0.5;
        coronaSprite.scale.set(pulse, pulse, 1);
        flares.forEach((f, idx) => {
          const s = 1 + Math.sin(elapsed * 3.1 + idx) * 0.14 + boost * 0.25;
          f.scale.set(s, s, s);
        });
      };
      break;
    }

    // 2. EARTH — Oceans, continents, rotating clouds, atmosphere glow & Moon
    case 'earth': {
      bloomStrength = 0.48;
      defaultDistance = 5.2;

      const earthTex = track(createEarthSurfaceTexture(maxAnisotropy));
      const cloudTex = track(createEarthCloudsTexture(maxAnisotropy));
      const moonTex = track(createMoonSurfaceTexture(maxAnisotropy));

      const earthGeo = track(new THREE.SphereGeometry(1.22, 48, 36));
      const earthMat = track(
        new THREE.MeshStandardMaterial({
          map: earthTex,
          roughness: 0.52,
          metalness: 0.12,
        })
      );
      const earthMesh = new THREE.Mesh(earthGeo, earthMat);
      earthMesh.rotation.z = 0.41; // 23.5 deg axial tilt
      earthMesh.castShadow = true;
      earthMesh.receiveShadow = true;
      group.add(earthMesh);
      registerPart(explodableParts, earthMesh, 0, 0, 0);

      // Cloud layer sphere
      const cloudGeo = track(new THREE.SphereGeometry(1.255, 44, 32));
      const cloudMat = track(
        new THREE.MeshStandardMaterial({
          map: cloudTex,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
          roughness: 0.9,
        })
      );
      const cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
      cloudMesh.rotation.z = 0.41;
      group.add(cloudMesh);
      registerPart(explodableParts, cloudMesh, 0, 0.55, 0);

      // Rayleigh atmosphere Fresnel halo
      const atmoGeo = track(new THREE.SphereGeometry(1.33, 40, 30));
      const atmoMat = track(
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          side: THREE.BackSide,
          blending: THREE.AdditiveBlending,
          vertexShader: `
            varying vec3 vNormal;
            varying vec3 vViewPos;
            void main() {
              vNormal = normalize(normalMatrix * normal);
              vec4 mv = modelViewMatrix * vec4(position, 1.0);
              vViewPos = -mv.xyz;
              gl_Position = projectionMatrix * mv;
            }
          `,
          fragmentShader: `
            varying vec3 vNormal;
            varying vec3 vViewPos;
            void main() {
              float rim = pow(clamp(0.65 - dot(normalize(vNormal), normalize(vViewPos)), 0.0, 1.0), 2.4);
              gl_FragColor = vec4(0.22, 0.74, 0.98, rim * 0.85);
            }
          `,
        })
      );
      const atmoMesh = new THREE.Mesh(atmoGeo, atmoMat);
      group.add(atmoMesh);
      registerPart(explodableParts, atmoMesh, 0, -0.55, 0);

      // Orbiting Moon
      const moonOrbit = new THREE.Group();
      const moonMesh = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.28, 28, 22)),
        track(new THREE.MeshStandardMaterial({ map: moonTex, roughness: 0.9 }))
      );
      moonMesh.position.set(2.15, 0.18, 0);
      moonOrbit.add(moonMesh);
      group.add(moonOrbit);
      registerPart(explodableParts, moonOrbit, 0.9, 0.25, 0);

      // Orbital starlight & satellite dust particles
      for (let i = 0; i < GALLERY_PARTICLE_COUNT; i++) {
        if (i < GALLERY_PARTICLE_COUNT * 0.55) {
          const u = rng() * 2 - 1;
          const th = rng() * Math.PI * 2;
          const s = Math.sqrt(1 - u * u);
          const r = 1.42 + rng() * 0.28;
          cTmp.setHex(i % 2 === 0 ? 0x38bdf8 : 0xbae6fd);
          setParticle(
            particleHomeCoords,
            particleColors,
            particleSizes,
            i,
            s * Math.cos(th) * r,
            u * r,
            s * Math.sin(th) * r,
            cTmp,
            0.85 + rng() * 0.9
          );
        } else {
          const th = rng() * Math.PI * 2;
          const r = 1.75 + rng() * 1.1;
          cTmp.setHex(i % 3 === 0 ? 0x67e8f9 : 0xe0f2fe);
          setParticle(
            particleHomeCoords,
            particleColors,
            particleSizes,
            i,
            Math.cos(th) * r,
            (rng() - 0.5) * 0.45,
            Math.sin(th) * r,
            cTmp,
            0.75 + rng() * 0.85
          );
        }
      }

      updateAnimation = (_elapsed, dt, boost) => {
        const rate = 1 + boost * 1.8;
        earthMesh.rotation.y += dt * 0.25 * rate;
        cloudMesh.rotation.y += dt * 0.34 * rate;
        moonOrbit.rotation.y += dt * 0.52 * rate;
        moonMesh.rotation.y += dt * 0.3;
      };
      break;
    }

    // 3. MOON — Detailed lunar surface & orbiting dust particles
    case 'moon': {
      bloomStrength = 0.4;
      defaultDistance = 5.0;

      const moonTex = track(createMoonSurfaceTexture(maxAnisotropy));
      const moonGeo = track(new THREE.SphereGeometry(1.28, 48, 36));
      const moonMat = track(
        new THREE.MeshStandardMaterial({
          map: moonTex,
          bumpMap: moonTex,
          bumpScale: 0.045,
          roughness: 0.9,
          metalness: 0.04,
        })
      );
      const moonMesh = new THREE.Mesh(moonGeo, moonMat);
      moonMesh.castShadow = true;
      moonMesh.receiveShadow = true;
      group.add(moonMesh);
      registerPart(explodableParts, moonMesh, 0, 0, 0);

      // Subtle silver rim ring & floating dust halo
      const ringGeo = track(new THREE.TorusGeometry(1.88, 0.014, 10, 72));
      const ringMat = track(
        new THREE.MeshBasicMaterial({
          color: 0x94a3b8,
          transparent: true,
          opacity: 0.38,
        })
      );
      const dustRing = new THREE.Mesh(ringGeo, ringMat);
      dustRing.rotation.x = Math.PI * 0.42;
      dustRing.rotation.y = 0.3;
      group.add(dustRing);
      registerPart(explodableParts, dustRing, 0.65, 0.45, 0);

      for (let i = 0; i < GALLERY_PARTICLE_COUNT; i++) {
        if (i < GALLERY_PARTICLE_COUNT * 0.6) {
          const th = rng() * Math.PI * 2;
          const r = 1.52 + rng() * 0.85;
          const y = (rng() - 0.5) * 0.55;
          cTmp.setHex(i % 2 === 0 ? 0xe2e8f0 : 0x94a3b8);
          setParticle(
            particleHomeCoords,
            particleColors,
            particleSizes,
            i,
            Math.cos(th) * r,
            y,
            Math.sin(th) * r,
            cTmp,
            0.85 + rng() * 1.1
          );
        } else {
          const u = rng() * 2 - 1;
          const th = rng() * Math.PI * 2;
          const s = Math.sqrt(1 - u * u);
          const r = 1.36 + rng() * 0.42;
          cTmp.setHex(0xcbd5e1);
          setParticle(
            particleHomeCoords,
            particleColors,
            particleSizes,
            i,
            s * Math.cos(th) * r,
            u * r,
            s * Math.sin(th) * r,
            cTmp,
            0.75 + rng() * 0.8
          );
        }
      }

      updateAnimation = (_elapsed, dt, boost) => {
        const rate = 1 + boost * 1.8;
        moonMesh.rotation.y += dt * 0.22 * rate;
        dustRing.rotation.z += dt * 0.35 * rate;
      };
      break;
    }

    // 4. GALAXY — 4-arm spiral galaxy with luminous core & thousands of stars
    case 'galaxy': {
      bloomStrength = 0.88;
      defaultDistance = 6.2;

      // Glowing galactic bulge core
      const bulgeGeo = track(new THREE.SphereGeometry(0.44, 32, 24));
      const bulgeMat = track(
        new THREE.MeshBasicMaterial({
          color: 0xfff5d6,
        })
      );
      const bulge = new THREE.Mesh(bulgeGeo, bulgeMat);
      bulge.scale.set(1.25, 0.72, 1.25);
      group.add(bulge);
      registerPart(explodableParts, bulge, 0, 0, 0);

      // Soft galactic halo disk
      const haloGeo = track(new THREE.RingGeometry(0.38, 2.75, 64));
      const haloMat = track(
        new THREE.MeshBasicMaterial({
          color: 0x7c3aed,
          transparent: true,
          opacity: 0.14,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.rotation.x = Math.PI / 2;
      group.add(halo);
      registerPart(explodableParts, halo, 0, -0.5, 0);

      const coreCol = new THREE.Color(0xfef08a);
      const midCol = new THREE.Color(0x38bdf8);
      const outerCol = new THREE.Color(0xa855f7);
      const arms = 4;

      for (let i = 0; i < GALLERY_PARTICLE_COUNT; i++) {
        const radius = Math.pow(rng(), 0.72) * 3.15;
        const spin = radius * 1.65;
        const branchAngle = ((i % arms) / arms) * Math.PI * 2;
        const scatter = (rng() - 0.5) * (0.28 + radius * 0.12);
        const angle = branchAngle + spin + scatter;

        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        const y = (rng() - 0.5) * (0.55 * Math.exp(-radius * 0.55) + 0.12);

        const norm = Math.min(1, radius / 3.15);
        if (norm < 0.35) {
          cTmp.copy(coreCol).lerp(midCol, norm / 0.35);
        } else {
          cTmp.copy(midCol).lerp(outerCol, (norm - 0.35) / 0.65);
        }
        setParticle(
          particleHomeCoords,
          particleColors,
          particleSizes,
          i,
          x,
          y,
          z,
          cTmp,
          0.95 + (1 - norm) * 1.5
        );
      }

      group.rotation.x = 0.42;

      updateAnimation = (elapsed, dt, boost) => {
        const rate = 1 + boost * 1.9;
        bulge.rotation.y += dt * 0.4 * rate;
        halo.rotation.z -= dt * 0.25 * rate;
        const pulse = 1 + Math.sin(elapsed * 2.5) * 0.06;
        bulge.scale.set(1.25 * pulse, 0.72 * pulse, 1.25 * pulse);
      };
      break;
    }

    // 5. SATURN — Gas giant + animated radial rings with Cassini division
    case 'saturn': {
      bloomStrength = 0.52;
      defaultDistance = 6.1;

      const bodyTex = track(createSaturnAtmosphereTexture(maxAnisotropy));
      const ringsTex = track(createSaturnRingsTexture(maxAnisotropy));

      const planet = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.96, 44, 34)),
        track(
          new THREE.MeshStandardMaterial({
            map: bodyTex,
            roughness: 0.72,
            metalness: 0.04,
          })
        )
      );
      planet.scale.set(1.04, 0.92, 1.04); // Saturn oblateness
      planet.castShadow = true;
      planet.receiveShadow = true;
      group.add(planet);
      registerPart(explodableParts, planet, 0, 0, 0);

      // Planar UV ring disc
      const ringGeo = track(new THREE.PlaneGeometry(4.2, 4.2));
      const ringMat = track(
        new THREE.MeshStandardMaterial({
          map: ringsTex,
          transparent: true,
          alphaTest: 0.02,
          side: THREE.DoubleSide,
          roughness: 0.68,
        })
      );
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.rotation.x = -Math.PI / 2;
      group.add(ringMesh);
      registerPart(explodableParts, ringMesh, 0, 0.6, 0);

      group.rotation.z = 0.32;
      group.rotation.x = 0.22;

      // Ice & rock ring particles
      for (let i = 0; i < GALLERY_PARTICLE_COUNT; i++) {
        const th = rng() * Math.PI * 2;
        const r = 1.25 + rng() * 1.15;
        const y = (rng() - 0.5) * 0.06;
        cTmp.setHex(i % 3 === 0 ? 0xfef3c7 : i % 3 === 1 ? 0xfbbf24 : 0xbae6fd);
        setParticle(
          particleHomeCoords,
          particleColors,
          particleSizes,
          i,
          Math.cos(th) * r,
          y,
          Math.sin(th) * r,
          cTmp,
          0.75 + rng() * 1.05
        );
      }

      updateAnimation = (_elapsed, dt, boost) => {
        const rate = 1 + boost * 1.8;
        planet.rotation.y += dt * 0.35 * rate;
        ringMesh.rotation.z += dt * 0.14 * rate;
      };
      break;
    }

    // 6. SOLAR SYSTEM — Central glowing Sun + orbiting planets + asteroid belt
    case 'solar_system': {
      bloomStrength = 0.72;
      defaultDistance = 6.8;

      const sunTex = track(createSunPhotosphereTexture(maxAnisotropy));
      const earthTex = track(createEarthSurfaceTexture(maxAnisotropy));
      const moonTex = track(createMoonSurfaceTexture(maxAnisotropy));
      const saturnTex = track(createSaturnAtmosphereTexture(maxAnisotropy));

      const sun = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.56, 36, 28)),
        track(
          new THREE.MeshStandardMaterial({
            map: sunTex,
            emissiveMap: sunTex,
            emissive: new THREE.Color(0xff922b),
            emissiveIntensity: 1.75,
            roughness: 0.4,
          })
        )
      );
      group.add(sun);
      registerPart(explodableParts, sun, 0, 0.55, 0);

      const planetSpecs: Array<{
        r: number;
        orbit: number;
        speed: number;
        color: number;
        tex?: THREE.Texture;
        hasRing?: boolean;
      }> = [
        { r: 0.08, orbit: 0.92, speed: 1.85, color: 0xa8a29e }, // Mercury
        { r: 0.12, orbit: 1.25, speed: 1.35, color: 0xfdba74 }, // Venus
        { r: 0.14, orbit: 1.68, speed: 1.0, color: 0xffffff, tex: earthTex }, // Earth
        { r: 0.11, orbit: 2.08, speed: 0.78, color: 0xf87171, tex: moonTex }, // Mars
        { r: 0.27, orbit: 2.62, speed: 0.46, color: 0xfbbf24, tex: saturnTex }, // Jupiter
        { r: 0.22, orbit: 3.18, speed: 0.34, color: 0xfde68a, hasRing: true }, // Saturn
        { r: 0.16, orbit: 3.62, speed: 0.24, color: 0x67e8f9 }, // Uranus
      ];

      const orbitRingMat = track(
        new THREE.MeshBasicMaterial({
          color: 0x475569,
          transparent: true,
          opacity: 0.34,
          side: THREE.DoubleSide,
        })
      );

      const pivots: Array<{ pivot: THREE.Group; mesh: THREE.Mesh; speed: number; angleOffset: number }> = [];

      planetSpecs.forEach((spec, idx) => {
        const trackGeo = track(new THREE.RingGeometry(spec.orbit - 0.01, spec.orbit + 0.01, 72));
        const trackMesh = new THREE.Mesh(trackGeo, orbitRingMat);
        trackMesh.rotation.x = Math.PI / 2;
        group.add(trackMesh);
        registerPart(explodableParts, trackMesh, 0, -0.3 - idx * 0.05, 0);

        const pivot = new THREE.Group();
        const pGeo = track(new THREE.SphereGeometry(spec.r, 24, 18));
        const pMat = track(
          new THREE.MeshStandardMaterial({
            color: spec.color,
            map: spec.tex ?? null,
            roughness: 0.55,
          })
        );
        const mesh = new THREE.Mesh(pGeo, pMat);
        mesh.position.set(spec.orbit, 0, 0);
        mesh.castShadow = true;
        pivot.add(mesh);

        if (spec.hasRing) {
          const rMesh = new THREE.Mesh(
            track(new THREE.RingGeometry(spec.r * 1.35, spec.r * 2.1, 40)),
            track(
              new THREE.MeshBasicMaterial({
                color: 0xfef3c7,
                transparent: true,
                opacity: 0.72,
                side: THREE.DoubleSide,
              })
            )
          );
          rMesh.rotation.x = Math.PI / 2.4;
          mesh.add(rMesh);
        }

        group.add(pivot);
        registerPart(
          explodableParts,
          pivot,
          Math.cos(idx) * 0.8,
          (idx % 2 === 0 ? 1 : -1) * 0.45,
          Math.sin(idx) * 0.8
        );
        pivots.push({ pivot, mesh, speed: spec.speed, angleOffset: idx * 1.1 });
      });

      // Asteroid belt particles
      for (let i = 0; i < GALLERY_PARTICLE_COUNT; i++) {
        const th = rng() * Math.PI * 2;
        const r = i < GALLERY_PARTICLE_COUNT * 0.65 ? 2.24 + rng() * 0.24 : 0.7 + rng() * 3.1;
        const y = (rng() - 0.5) * 0.16;
        cTmp.setHex(r < 1.1 ? 0xfbbf24 : i % 2 === 0 ? 0x94a3b8 : 0x38bdf8);
        setParticle(
          particleHomeCoords,
          particleColors,
          particleSizes,
          i,
          Math.cos(th) * r,
          y,
          Math.sin(th) * r,
          cTmp,
          0.75 + rng() * 0.95
        );
      }

      group.rotation.x = 0.28;

      updateAnimation = (elapsed, dt, boost) => {
        const rate = 1 + boost * 1.8;
        sun.rotation.y += dt * 0.4 * rate;
        pivots.forEach((item) => {
          item.pivot.rotation.y = elapsed * item.speed * 0.65 * rate + item.angleOffset;
          item.mesh.rotation.y += dt * 0.9;
        });
      };
      break;
    }

    // 7. ENERGY CORE — Glowing plasma sphere + geodesic containment + gyro rings
    case 'energy_core': {
      bloomStrength = 0.82;
      defaultDistance = 5.4;

      const coreMat = track(
        new THREE.MeshStandardMaterial({
          color: accentHex,
          emissive: accentHex,
          emissiveIntensity: 1.4,
          roughness: 0.15,
          metalness: 0.2,
        })
      );
      const core = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.62, 2)), coreMat);
      group.add(core);
      registerPart(explodableParts, core, 0, 0, 0);

      const cage = new THREE.Mesh(
        track(new THREE.IcosahedronGeometry(0.95, 1)),
        track(
          new THREE.MeshBasicMaterial({
            color: 0x67e8f9,
            wireframe: true,
            transparent: true,
            opacity: 0.55,
          })
        )
      );
      group.add(cage);
      registerPart(explodableParts, cage, 0, 0.7, 0);

      const ringMat = track(
        new THREE.MeshStandardMaterial({
          color: 0x94a3b8,
          metalness: 0.88,
          roughness: 0.22,
        })
      );
      const ring1 = new THREE.Mesh(track(new THREE.TorusGeometry(1.24, 0.048, 16, 72)), ringMat);
      const ring2 = new THREE.Mesh(track(new THREE.TorusGeometry(1.52, 0.056, 16, 72)), ringMat);
      const ring3 = new THREE.Mesh(
        track(new THREE.TorusGeometry(1.8, 0.032, 14, 72)),
        track(new THREE.MeshBasicMaterial({ color: 0xa78bfa, transparent: true, opacity: 0.78 }))
      );
      group.add(ring1, ring2, ring3);
      registerPart(explodableParts, ring1, 0.7, 0, 0);
      registerPart(explodableParts, ring2, -0.7, 0, 0);
      registerPart(explodableParts, ring3, 0, -0.7, 0);

      for (let i = 0; i < GALLERY_PARTICLE_COUNT; i++) {
        const u = rng() * 2 - 1;
        const th = rng() * Math.PI * 2;
        const s = Math.sqrt(1 - u * u);
        const r = 1.05 + rng() * 1.15;
        const pick = rng();
        cTmp.setHex(pick > 0.65 ? 0xf8fafc : pick > 0.3 ? 0x22d3ee : 0x8b5cf6);
        setParticle(
          particleHomeCoords,
          particleColors,
          particleSizes,
          i,
          s * Math.cos(th) * r,
          u * r,
          s * Math.sin(th) * r,
          cTmp,
          0.95 + rng() * 1.25
        );
      }

      updateAnimation = (elapsed, dt, boost) => {
        const rate = 1 + boost * 2.1;
        core.rotation.y += dt * 1.1 * rate;
        core.rotation.x += dt * 0.55 * rate;
        cage.rotation.y -= dt * 0.6 * rate;
        ring1.rotation.x = elapsed * 0.9 * rate;
        ring1.rotation.y = elapsed * 0.45 * rate;
        ring2.rotation.y = -elapsed * 0.72 * rate;
        ring2.rotation.z = elapsed * 0.38 * rate;
        ring3.rotation.x = -elapsed * 0.55 * rate;
        coreMat.emissiveIntensity = 1.25 + Math.sin(elapsed * 3.2) * 0.25 + boost * 0.5;
      };
      break;
    }

    // 8. BLACK HOLE — Event horizon, Einstein photon ring, swirled accretion disk & jets
    case 'black_hole': {
      bloomStrength = 0.92;
      defaultDistance = 6.0;

      const diskUniforms = { uTime: { value: 0 }, uBoost: { value: 0 } };

      // Pure light-absorbing event horizon
      const horizon = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.84, 40, 32)),
        track(new THREE.MeshBasicMaterial({ color: 0x010206 }))
      );
      group.add(horizon);
      registerPart(explodableParts, horizon, 0, 0, 0);

      // Lensed Einstein photon ring
      const photonRing = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.92, 0.045, 20, 84)),
        track(
          new THREE.MeshBasicMaterial({
            color: 0xfef08a,
            transparent: true,
            opacity: 0.95,
          })
        )
      );
      group.add(photonRing);
      registerPart(explodableParts, photonRing, 0, 0.55, 0);

      // Relativistic accretion disk shader
      const diskMesh = new THREE.Mesh(
        track(new THREE.RingGeometry(1.02, 2.95, 96, 8)),
        track(
          new THREE.ShaderMaterial({
            uniforms: diskUniforms,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            vertexShader: `
              varying vec3 vPos;
              void main() {
                vPos = position;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
              }
            `,
            fragmentShader: `
              uniform float uTime;
              uniform float uBoost;
              varying vec3 vPos;
              void main() {
                float r = length(vPos.xy);
                float a = atan(vPos.y, vPos.x);
                float swirl = sin(a * 3.0 - r * 7.5 + uTime * (2.6 + uBoost * 2.0)) * 0.5 + 0.5;
                float swirl2 = cos(a * 5.0 - r * 11.0 + uTime * 3.8) * 0.5 + 0.5;
                float heat = clamp(1.0 - (r - 1.02) / 1.93, 0.0, 1.0);
                vec3 hot = vec3(1.0, 0.95, 0.72);
                vec3 mid = vec3(1.0, 0.45, 0.08);
                vec3 cool = vec3(0.55, 0.14, 0.72);
                vec3 col = mix(cool, mid, clamp(heat * 1.4, 0.0, 1.0));
                col = mix(col, hot, pow(heat, 2.4));
                float fade = smoothstep(1.02, 1.24, r) * smoothstep(2.95, 1.65, r);
                float alpha = fade * (0.45 + 0.45 * swirl + 0.2 * swirl2);
                gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
              }
            `,
          })
        )
      );
      diskMesh.rotation.x = Math.PI / 2 - 0.18;
      group.add(diskMesh);
      registerPart(explodableParts, diskMesh, 0, -0.5, 0);

      // Accretion disk + polar jet particles
      for (let i = 0; i < GALLERY_PARTICLE_COUNT; i++) {
        if (i < GALLERY_PARTICLE_COUNT * 0.8) {
          const r = 1.08 + rng() * 1.95;
          const th = rng() * Math.PI * 2;
          const t = (r - 1.08) / 1.95;
          cTmp.setHex(t < 0.3 ? 0xfef08a : t < 0.7 ? 0xf97316 : 0xa855f7);
          setParticle(
            particleHomeCoords,
            particleColors,
            particleSizes,
            i,
            Math.cos(th) * r,
            (rng() - 0.5) * 0.12 + Math.sin(th) * r * 0.18,
            Math.sin(th) * r,
            cTmp,
            0.9 + (1 - t) * 1.2
          );
        } else {
          // Polar relativistic jets
          const dir = i % 2 === 0 ? 1 : -1;
          const h = 0.9 + rng() * 1.6;
          const spread = 0.08 + (h - 0.9) * 0.16;
          const th = rng() * Math.PI * 2;
          cTmp.setHex(0x67e8f9);
          setParticle(
            particleHomeCoords,
            particleColors,
            particleSizes,
            i,
            Math.cos(th) * spread,
            dir * h,
            Math.sin(th) * spread,
            cTmp,
            0.9 + rng() * 0.8
          );
        }
      }

      updateAnimation = (elapsed, _dt, boost) => {
        diskUniforms.uTime.value = elapsed;
        diskUniforms.uBoost.value = boost;
        const pulse = 1 + Math.sin(elapsed * 3.0) * 0.03;
        photonRing.scale.set(pulse, pulse, pulse);
      };
      break;
    }

    // 9. DNA — Animated 3D double-helix strands + color-coded base-pair rungs
    case 'dna': {
      bloomStrength = 0.62;
      defaultDistance = 5.6;

      const ptsA: THREE.Vector3[] = [];
      const ptsB: THREE.Vector3[] = [];
      const steps = 64;
      const heightSpan = 3.5;
      const radius = 0.68;

      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const y = (t - 0.5) * heightSpan;
        const angle = t * Math.PI * 3.6;
        ptsA.push(new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius));
        ptsB.push(new THREE.Vector3(-Math.cos(angle) * radius, y, -Math.sin(angle) * radius));
      }

      const curveA = new THREE.CatmullRomCurve3(ptsA);
      const curveB = new THREE.CatmullRomCurve3(ptsB);

      const strandA = new THREE.Mesh(
        track(new THREE.TubeGeometry(curveA, 96, 0.075, 14, false)),
        track(
          new THREE.MeshStandardMaterial({
            color: 0x2dd4bf,
            emissive: 0x0d9488,
            emissiveIntensity: 0.48,
            roughness: 0.25,
            metalness: 0.35,
          })
        )
      );
      const strandB = new THREE.Mesh(
        track(new THREE.TubeGeometry(curveB, 96, 0.075, 14, false)),
        track(
          new THREE.MeshStandardMaterial({
            color: 0xa78bfa,
            emissive: 0x6d28d9,
            emissiveIntensity: 0.48,
            roughness: 0.25,
            metalness: 0.35,
          })
        )
      );
      group.add(strandA, strandB);
      registerPart(explodableParts, strandA, 0.65, 0, 0);
      registerPart(explodableParts, strandB, -0.65, 0, 0);

      // Base-pair nucleotide rungs
      const rungPalette = [0x38bdf8, 0xf472b6, 0xfbbf24, 0x34d399];
      const halfLen = radius - 0.04;
      const rungGeo = track(new THREE.CylinderGeometry(0.036, 0.036, halfLen, 10));
      rungGeo.rotateZ(Math.PI / 2);

      const rungsGroup = new THREE.Group();
      const numRungs = 16;
      for (let i = 0; i < numRungs; i++) {
        const t = (i + 0.5) / numRungs;
        const y = (t - 0.5) * heightSpan;
        const ang = t * Math.PI * 3.6;

        const pair = new THREE.Group();
        pair.position.set(0, y, 0);
        pair.rotation.y = -ang;

        const leftMat = track(
          new THREE.MeshStandardMaterial({
            color: rungPalette[i % 4],
            emissive: rungPalette[i % 4],
            emissiveIntensity: 0.3,
            roughness: 0.3,
          })
        );
        const rightMat = track(
          new THREE.MeshStandardMaterial({
            color: rungPalette[(i + 2) % 4],
            emissive: rungPalette[(i + 2) % 4],
            emissiveIntensity: 0.3,
            roughness: 0.3,
          })
        );

        const leftHalf = new THREE.Mesh(rungGeo, leftMat);
        leftHalf.position.x = -halfLen * 0.5;
        const rightHalf = new THREE.Mesh(rungGeo, rightMat);
        rightHalf.position.x = halfLen * 0.5;
        pair.add(leftHalf, rightHalf);
        rungsGroup.add(pair);
        registerPart(
          explodableParts,
          pair,
          Math.cos(ang) * 0.5,
          (t - 0.5) * 0.5,
          Math.sin(ang) * 0.5
        );
      }
      group.add(rungsGroup);
      group.rotation.z = 0.22;

      // Double-helix molecular particles
      for (let i = 0; i < GALLERY_PARTICLE_COUNT; i++) {
        const t = rng();
        const y = (t - 0.5) * heightSpan;
        const ang = t * Math.PI * 3.6 + (i % 2 === 0 ? 0 : Math.PI);
        const r = radius + (rng() - 0.5) * 0.35;
        cTmp.setHex(i % 3 === 0 ? 0x2dd4bf : i % 3 === 1 ? 0xc084fc : 0x67e8f9);
        setParticle(
          particleHomeCoords,
          particleColors,
          particleSizes,
          i,
          Math.cos(ang) * r + (rng() - 0.5) * 0.14,
          y,
          Math.sin(ang) * r + (rng() - 0.5) * 0.14,
          cTmp,
          0.85 + rng() * 1.15
        );
      }

      updateAnimation = (_elapsed, dt, boost) => {
        const rate = 1 + boost * 1.8;
        group.rotation.y += dt * 0.45 * rate;
      };
      break;
    }

    // 10. ATOM — Nucleus cluster + quantum orbital rings & fast electrons
    case 'atom': {
      bloomStrength = 0.72;
      defaultDistance = 5.4;

      const nucleusGroup = new THREE.Group();
      const nucleonGeo = track(new THREE.SphereGeometry(0.14, 18, 14));
      const protonMat = track(
        new THREE.MeshStandardMaterial({
          color: 0x3b82f6,
          emissive: 0x2563eb,
          emissiveIntensity: 0.7,
          roughness: 0.25,
        })
      );
      const neutronMat = track(
        new THREE.MeshStandardMaterial({
          color: 0xa855f7,
          emissive: 0x7e22ce,
          emissiveIntensity: 0.65,
          roughness: 0.25,
        })
      );

      for (let i = 0; i < 14; i++) {
        const phi = Math.acos(1 - (2 * (i + 0.5)) / 14);
        const theta = Math.PI * (1 + Math.sqrt(5)) * i;
        const r = 0.22 * Math.cbrt((i + 1) / 14);
        const nuc = new THREE.Mesh(nucleonGeo, i % 2 === 0 ? protonMat : neutronMat);
        nuc.position.set(
          Math.sin(phi) * Math.cos(theta) * r,
          Math.cos(phi) * r,
          Math.sin(phi) * Math.sin(theta) * r
        );
        nucleusGroup.add(nuc);
      }
      group.add(nucleusGroup);
      registerPart(explodableParts, nucleusGroup, 0, 0, 0);

      // 3 inclined electron shells
      const orbitTilts: Array<[number, number, number]> = [
        [0.45, 0.25, 0],
        [-0.45, 0.25, Math.PI / 3],
        [0.08, -0.5, (Math.PI * 2) / 3],
      ];
      const electronGeo = track(new THREE.SphereGeometry(0.095, 16, 14));
      const electronMat = track(
        new THREE.MeshStandardMaterial({
          color: 0x67e8f9,
          emissive: 0x22d3ee,
          emissiveIntensity: 1.8,
        })
      );

      const electrons: Array<{ mesh: THREE.Mesh; radius: number; phase: number; tilt: THREE.Euler }> = [];

      orbitTilts.forEach(([rx, ry, rz], idx) => {
        const shellGroup = new THREE.Group();
        shellGroup.rotation.set(rx, ry, rz);

        const radius = 1.68 + idx * 0.14;
        const ring = new THREE.Mesh(
          track(new THREE.TorusGeometry(radius, 0.02, 12, 96)),
          track(
            new THREE.MeshBasicMaterial({
              color: idx === 0 ? 0x38bdf8 : idx === 1 ? 0x60a5fa : 0xa78bfa,
              transparent: true,
              opacity: 0.72,
            })
          )
        );
        shellGroup.add(ring);

        const eMesh = new THREE.Mesh(electronGeo, electronMat);
        shellGroup.add(eMesh);
        group.add(shellGroup);

        registerPart(explodableParts, shellGroup, (idx - 1) * 0.7, 0.35, 0);
        electrons.push({
          mesh: eMesh,
          radius,
          phase: idx * 2.1,
          tilt: shellGroup.rotation,
        });
      });

      // Quantum probability cloud & electron orbital trail particles
      for (let i = 0; i < GALLERY_PARTICLE_COUNT; i++) {
        if (i < GALLERY_PARTICLE_COUNT * 0.72) {
          const shellIdx = i % 3;
          const th = rng() * Math.PI * 2;
          const radius = 1.68 + shellIdx * 0.14 + (rng() - 0.5) * 0.1;
          const v = new THREE.Vector3(Math.cos(th) * radius, Math.sin(th) * radius, (rng() - 0.5) * 0.08);
          v.applyEuler(electrons[shellIdx].tilt);
          cTmp.setHex(shellIdx === 0 ? 0x38bdf8 : shellIdx === 1 ? 0x818cf8 : 0x67e8f9);
          setParticle(particleHomeCoords, particleColors, particleSizes, i, v.x, v.y, v.z, cTmp, 0.85 + rng() * 0.9);
        } else {
          const u = rng() * 2 - 1;
          const th = rng() * Math.PI * 2;
          const s = Math.sqrt(1 - u * u);
          const r = 0.45 + rng() * 1.1;
          cTmp.setHex(0xe0f2fe);
          setParticle(
            particleHomeCoords,
            particleColors,
            particleSizes,
            i,
            s * Math.cos(th) * r,
            u * r,
            s * Math.sin(th) * r,
            cTmp,
            0.75 + rng() * 0.75
          );
        }
      }

      updateAnimation = (elapsed, dt, boost) => {
        const rate = 1 + boost * 2.0;
        nucleusGroup.rotation.y += dt * 0.8 * rate;
        nucleusGroup.rotation.x += dt * 0.5 * rate;
        electrons.forEach((e, idx) => {
          const ang = elapsed * (2.6 + idx * 0.55) * rate + e.phase;
          e.mesh.position.set(Math.cos(ang) * e.radius, Math.sin(ang) * e.radius, 0);
        });
      };
      break;
    }

    // 11. HEART — Volumetric pulsing 3D parametric heart + radiant particles
    case 'heart': {
      bloomStrength = 0.78;
      defaultDistance = 5.3;

      const shape = new THREE.Shape();
      shape.moveTo(0, -1.0);
      shape.bezierCurveTo(0.2, -0.82, 1.35, -0.08, 1.35, 0.65);
      shape.bezierCurveTo(1.35, 1.24, 0.65, 1.48, 0, 0.95);
      shape.bezierCurveTo(-0.65, 1.48, -1.35, 1.24, -1.35, 0.65);
      shape.bezierCurveTo(-1.35, -0.08, -0.2, -0.82, 0, -1.0);

      const heartGeo = track(
        new THREE.ExtrudeGeometry(shape, {
          depth: 0.48,
          bevelEnabled: true,
          bevelThickness: 0.34,
          bevelSize: 0.28,
          bevelSegments: 14,
          curveSegments: 36,
        })
      );
      heartGeo.center();

      const heartMat = track(
        new THREE.MeshPhysicalMaterial({
          color: 0xf43f5e,
          emissive: 0xe11d48,
          emissiveIntensity: 0.58,
          roughness: 0.14,
          metalness: 0.12,
          clearcoat: 1.0,
          clearcoatRoughness: 0.1,
        })
      );
      const heartMesh = new THREE.Mesh(heartGeo, heartMat);
      heartMesh.castShadow = true;
      group.add(heartMesh);
      registerPart(explodableParts, heartMesh, 0, 0, 0);

      // Halo wireframe pulse shell
      const cage = new THREE.Mesh(
        track(new THREE.OctahedronGeometry(1.75, 2)),
        track(
          new THREE.MeshBasicMaterial({
            color: 0xfb7185,
            wireframe: true,
            transparent: true,
            opacity: 0.18,
          })
        )
      );
      group.add(cage);
      registerPart(explodableParts, cage, 0, 0.65, 0);

      // True 3D parametric heart-shell particle silhouette
      for (let i = 0; i < GALLERY_PARTICLE_COUNT; i++) {
        const t = rng() * Math.PI * 2;
        const zSlice = (rng() - 0.5) * 0.95;
        const scale = 0.085 + rng() * 0.02;
        const hx = 16 * Math.pow(Math.sin(t), 3) * scale;
        const hy =
          (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) *
          scale;
        const hz = zSlice * Math.max(0.25, 1 - Math.abs(hx) * 0.35);
        cTmp.setHex(i % 3 === 0 ? 0xfecdd3 : i % 3 === 1 ? 0xfb7185 : 0xf43f5e);
        setParticle(particleHomeCoords, particleColors, particleSizes, i, hx, hy, hz, cTmp, 0.95 + rng() * 1.15);
      }

      updateAnimation = (elapsed, dt, boost) => {
        const rate = 1 + boost * 1.6;
        // Realistic double heartbeat pulse
        const beat =
          1 +
          Math.pow(Math.max(0, Math.sin(elapsed * 2.8 * rate)), 6) * 0.11 +
          Math.pow(Math.max(0, Math.sin(elapsed * 2.8 * rate + 0.55)), 8) * 0.06;
        heartMesh.scale.set(beat, beat, beat);
        heartMesh.rotation.y += dt * 0.42 * rate;
        cage.rotation.y -= dt * 0.25 * rate;
      };
      break;
    }

    // 12. CRYSTAL — Translucent multi-spire quartz crystal cluster
    case 'crystal': {
      bloomStrength = 0.65;
      defaultDistance = 5.2;

      const crystalMat = track(
        new THREE.MeshPhysicalMaterial({
          color: 0x67e8f9,
          emissive: 0x0891b2,
          emissiveIntensity: 0.48,
          roughness: 0.08,
          metalness: 0.15,
          clearcoat: 1.0,
          transparent: true,
          opacity: 0.88,
        })
      );
      const violetCrystalMat = track(
        new THREE.MeshPhysicalMaterial({
          color: 0xa78bfa,
          emissive: 0x6d28d9,
          emissiveIntensity: 0.42,
          roughness: 0.1,
          metalness: 0.15,
          clearcoat: 1.0,
          transparent: true,
          opacity: 0.85,
        })
      );

      const makeCrystalSpire = (radius: number, bodyH: number, tipH: number, mat: THREE.Material) => {
        const g = new THREE.Group();
        const body = new THREE.Mesh(track(new THREE.CylinderGeometry(radius, radius * 1.12, bodyH, 6)), mat);
        const top = new THREE.Mesh(track(new THREE.ConeGeometry(radius, tipH, 6)), mat);
        top.position.y = bodyH * 0.5 + tipH * 0.5;
        const bot = new THREE.Mesh(track(new THREE.ConeGeometry(radius * 1.12, tipH * 0.6, 6)), mat);
        bot.rotation.x = Math.PI;
        bot.position.y = -(bodyH * 0.5 + tipH * 0.3);
        g.add(body, top, bot);
        return g;
      };

      const mainSpire = makeCrystalSpire(0.52, 1.75, 0.82, crystalMat);
      group.add(mainSpire);
      registerPart(explodableParts, mainSpire, 0, 0.5, 0);

      const spireSpecs: Array<[number, number, number, number, number, number]> = [
        [0.52, -0.35, 0.25, -0.45, 0.2, 0.72],
        [-0.56, -0.3, 0.18, 0.48, -0.22, 0.68],
        [0.12, -0.42, -0.58, 0.15, 0.45, 0.6],
        [-0.18, -0.38, 0.56, -0.18, -0.46, 0.56],
        [0.64, -0.55, -0.32, -0.6, -0.3, 0.46],
      ];

      spireSpecs.forEach(([px, py, pz, rz, rx, sc], idx) => {
        const spire = makeCrystalSpire(
          0.34 * sc,
          1.35 * sc,
          0.65 * sc,
          idx % 2 === 0 ? violetCrystalMat : crystalMat
        );
        spire.position.set(px, py, pz);
        spire.rotation.set(rx, idx * 0.7, rz);
        group.add(spire);
        registerPart(explodableParts, spire, px * 1.35, py * 0.6, pz * 1.35);
      });

      // Prismatic dust aura around crystal spires
      for (let i = 0; i < GALLERY_PARTICLE_COUNT; i++) {
        const th = rng() * Math.PI * 2;
        const r = 0.65 + rng() * 1.45;
        const y = (rng() - 0.5) * 2.8;
        cTmp.setHex(i % 3 === 0 ? 0xf8fafc : i % 3 === 1 ? 0x67e8f9 : 0xc084fc);
        setParticle(
          particleHomeCoords,
          particleColors,
          particleSizes,
          i,
          Math.cos(th) * r,
          y,
          Math.sin(th) * r,
          cTmp,
          0.85 + rng() * 1.15
        );
      }

      updateAnimation = (elapsed, dt, boost) => {
        const rate = 1 + boost * 1.8;
        group.rotation.y += dt * 0.35 * rate;
        crystalMat.emissiveIntensity = 0.42 + Math.sin(elapsed * 2.4) * 0.14 + boost * 0.3;
      };
      break;
    }

    // 13. FLOWER — Sculpted animated 3D lotus bloom + glowing pollen particles
    case 'flower': {
      bloomStrength = 0.62;
      defaultDistance = 5.3;

      const coreMat = track(
        new THREE.MeshStandardMaterial({
          color: 0xfde047,
          emissive: 0xf59e0b,
          emissiveIntensity: 0.75,
          roughness: 0.32,
        })
      );
      const receptacle = new THREE.Mesh(track(new THREE.SphereGeometry(0.42, 24, 18)), coreMat);
      receptacle.scale.set(1.1, 0.72, 1.1);
      group.add(receptacle);
      registerPart(explodableParts, receptacle, 0, 0.35, 0);

      // Emerald stem + leaves
      const stem = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.065, 0.09, 1.45, 16)),
        track(new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.55 }))
      );
      stem.position.y = -0.92;
      group.add(stem);
      registerPart(explodableParts, stem, 0, -0.75, 0);

      const petalGeo = track(new THREE.SphereGeometry(0.48, 18, 14));
      petalGeo.scale(0.62, 1.55, 0.22);
      petalGeo.translate(0, 0.62, 0);

      const innerPetalMat = track(
        new THREE.MeshPhysicalMaterial({
          color: 0xf9a8d4,
          emissive: 0xec4899,
          emissiveIntensity: 0.28,
          roughness: 0.24,
          clearcoat: 0.7,
        })
      );
      const outerPetalMat = track(
        new THREE.MeshPhysicalMaterial({
          color: 0xf472b6,
          emissive: 0xdb2777,
          emissiveIntensity: 0.22,
          roughness: 0.28,
          clearcoat: 0.6,
        })
      );

      const innerPetals: THREE.Mesh[] = [];
      const outerPetals: THREE.Mesh[] = [];

      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI * 2) / 8;
        const pivot = new THREE.Group();
        pivot.rotation.y = ang;
        const petal = new THREE.Mesh(petalGeo, innerPetalMat);
        petal.rotation.x = 0.52;
        pivot.add(petal);
        group.add(pivot);
        innerPetals.push(petal);
        registerPart(explodableParts, pivot, Math.sin(ang) * 0.6, 0.4, Math.cos(ang) * 0.6);
      }

      for (let i = 0; i < 12; i++) {
        const ang = (i * Math.PI * 2) / 12 + 0.25;
        const pivot = new THREE.Group();
        pivot.rotation.y = ang;
        const petal = new THREE.Mesh(petalGeo, outerPetalMat);
        petal.scale.set(1.18, 1.18, 1.0);
        petal.rotation.x = 1.02;
        pivot.add(petal);
        group.add(pivot);
        outerPetals.push(petal);
        registerPart(explodableParts, pivot, Math.sin(ang) * 0.9, 0.15, Math.cos(ang) * 0.9);
      }

      // Rising bioluminescent pollen particles
      for (let i = 0; i < GALLERY_PARTICLE_COUNT; i++) {
        const t = rng();
        const th = rng() * Math.PI * 2;
        const r = i < GALLERY_PARTICLE_COUNT * 0.6 ? 0.3 + rng() * 1.4 : 1.2 + rng() * 1.1;
        const y = -0.3 + t * 2.2;
        cTmp.setHex(i % 3 === 0 ? 0xfde047 : i % 3 === 1 ? 0xf472b6 : 0xfbcfe8);
        setParticle(
          particleHomeCoords,
          particleColors,
          particleSizes,
          i,
          Math.cos(th) * r,
          y,
          Math.sin(th) * r,
          cTmp,
          0.9 + rng() * 1.15
        );
      }

      updateAnimation = (elapsed, dt, boost) => {
        const rate = 1 + boost * 1.7;
        group.rotation.y += dt * 0.32 * rate;
        const breathe = Math.sin(elapsed * 1.55) * 0.12 + boost * 0.16;
        innerPetals.forEach((p) => {
          p.rotation.x = 0.52 + breathe;
        });
        outerPetals.forEach((p) => {
          p.rotation.x = 1.02 + breathe * 1.15;
        });
      };
      break;
    }

    // 14. NEBULA — Multi-colored volumetric cosmic cloud & embedded protostars
    case 'nebula': {
      bloomStrength = 0.9;
      defaultDistance = 6.1;

      const lobes: Array<[number, number, number, number, number]> = [
        [0, 0, 0, 0.72, 0xf472b6],
        [-0.78, 0.32, 0.25, 0.58, 0x38bdf8],
        [0.82, -0.25, -0.2, 0.62, 0xa855f7],
        [0.12, 0.55, -0.5, 0.48, 0x22d3ee],
      ];

      const lobeMeshes: THREE.Mesh[] = [];
      lobes.forEach(([x, y, z, r, col], idx) => {
        const mesh = new THREE.Mesh(
          track(new THREE.SphereGeometry(r, 24, 18)),
          track(
            new THREE.MeshBasicMaterial({
              color: col,
              transparent: true,
              opacity: 0.22,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            })
          )
        );
        mesh.position.set(x, y, z);
        group.add(mesh);
        lobeMeshes.push(mesh);
        registerPart(explodableParts, mesh, x * 1.4, y * 1.4 + (idx % 2 === 0 ? 0.3 : -0.3), z * 1.4);
      });

      // Luminous cosmic filaments & protostars
      const palette = [0xc084fc, 0x38bdf8, 0xf472b6, 0x2dd4bf, 0xfef08a];
      for (let i = 0; i < GALLERY_PARTICLE_COUNT; i++) {
        const cluster = i % 4;
        const cx = lobes[cluster][0];
        const cy = lobes[cluster][1];
        const cz = lobes[cluster][2];
        const spread = 0.85 + rng() * 1.35;
        const th = rng() * Math.PI * 2;
        const phi = Math.acos(2 * rng() - 1);
        const x = cx + Math.sin(phi) * Math.cos(th) * spread * 1.25;
        const y = cy + Math.cos(phi) * spread * 0.82;
        const z = cz + Math.sin(phi) * Math.sin(th) * spread;
        cTmp.setHex(palette[i % palette.length]);
        setParticle(particleHomeCoords, particleColors, particleSizes, i, x, y, z, cTmp, 0.95 + rng() * 1.55);
      }

      updateAnimation = (elapsed, dt, boost) => {
        const rate = 1 + boost * 1.8;
        group.rotation.y += dt * 0.2 * rate;
        lobeMeshes.forEach((m, idx) => {
          const s = 1 + Math.sin(elapsed * 1.8 + idx * 1.3) * 0.1 + boost * 0.2;
          m.scale.set(s, s, s);
        });
      };
      break;
    }
  }

  return {
    group,
    explodableParts,
    particleHomeCoords,
    particleColors,
    particleSizes,
    bloomStrength,
    defaultDistance,
    disposables,
    updateAnimation,
  };
}
