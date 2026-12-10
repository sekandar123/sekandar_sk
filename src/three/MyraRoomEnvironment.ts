import * as THREE from 'three';
import type { SceneTelemetryData } from '../types/assistant';
import {
  createBlueFloralBedTexture,
  createBlueLeafCurtainTexture,
  createContactShadowTexture,
  createFramedQuoteTexture,
  createLaptopScreenTexture,
  createMugWrapTexture,
  createMyraNeonSignTexture,
  createOakWoodTexture,
  createShaggyRugTexture,
  createTileFloorTexture,
  createYouTubePlaqueTexture,
} from './proceduralTextures';

export class MyraRoomEnvironment {
  public readonly root = new THREE.Group();
  public readonly chairGroup = new THREE.Group();
  public readonly laptopAnchor = new THREE.Vector3(0.56, 0.735, 0.14);

  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];
  private textures: THREE.Texture[] = [];

  private neonBoardMat!: THREE.MeshStandardMaterial;
  private micGlowMat!: THREE.MeshStandardMaterial;
  private shelfGlowMat!: THREE.MeshBasicMaterial;
  private shelfLight!: THREE.PointLight;
  private updateLaptopScreen!: (
    cpuPercent: number | null,
    ramPercent: number | null,
    batteryPercent: number | null,
    bridgeConnected: boolean
  ) => void;

  constructor(highDetail: boolean, anisotropy: number) {
    this.buildRoom(highDetail, anisotropy);
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.materials.push(mat);
    return mat;
  }

  private trackTex<T extends THREE.Texture>(tex: T): T {
    this.textures.push(tex);
    return tex;
  }

  private buildRoom(highDetail: boolean, anisotropy: number): void {
    const tileTex = this.trackTex(createTileFloorTexture(anisotropy));
    const rugTex = this.trackTex(createShaggyRugTexture(anisotropy));
    const oakTex = this.trackTex(createOakWoodTexture(anisotropy));
    const floralTex = this.trackTex(createBlueFloralBedTexture(anisotropy));
    const curtainTex = this.trackTex(createBlueLeafCurtainTexture(anisotropy));
    const quoteTex = this.trackTex(createFramedQuoteTexture(anisotropy));
    const youtubeTex = this.trackTex(createYouTubePlaqueTexture(anisotropy));
    const neonTex = this.trackTex(createMyraNeonSignTexture(anisotropy));
    const mugTex = this.trackTex(createMugWrapTexture(anisotropy));
    const shadowTex = this.trackTex(createContactShadowTexture());

    const laptopScreenCtrl = createLaptopScreenTexture(anisotropy);
    this.trackTex(laptopScreenCtrl.texture);
    this.updateLaptopScreen = laptopScreenCtrl.update;

    const wallMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#e6dde2',
        roughness: 0.88,
        metalness: 0.02,
      })
    );
    const wallTrimMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#d4cdd4',
        roughness: 0.68,
        metalness: 0.04,
      })
    );
    const ceilingMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#dfd6dc',
        roughness: 0.92,
      })
    );
    const tileMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: tileTex,
        roughness: 0.24,
        metalness: 0.08,
      })
    );
    const rugMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: rugTex,
        roughness: 0.96,
        metalness: 0.0,
      })
    );
    const oakMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: oakTex,
        roughness: 0.44,
        metalness: 0.04,
      })
    );
    const darkMetalMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#1b1d24',
        roughness: 0.34,
        metalness: 0.72,
      })
    );
    const chromeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#d8dee8',
        roughness: 0.22,
        metalness: 0.88,
      })
    );
    const chairFabricMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#171920',
        roughness: 0.78,
        metalness: 0.05,
      })
    );
    const chairMeshMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#14171f',
        roughness: 0.68,
        metalness: 0.14,
      })
    );

    const W = 4.6;
    const D = 4.4;
    const H = 3.05;
    const zBack = -1.86;
    const zFront = zBack + D; // +2.54
    const xLeft = -W / 2; // -2.30
    const xRight = W / 2; // +2.30

    // 1. Floor, Walls, Ceiling & Baseboard Molding (Complete 360-degree room shell)
    const floor = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(W, D)),
      tileMat
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, (zBack + zFront) * 0.5);
    floor.receiveShadow = highDetail;
    this.root.add(floor);

    const ceiling = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(W, D)),
      ceilingMat
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, H, (zBack + zFront) * 0.5);
    this.root.add(ceiling);

    const backWall = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(W, H)),
      wallMat
    );
    backWall.position.set(0, H * 0.5, zBack);
    backWall.receiveShadow = highDetail;
    this.root.add(backWall);

    const frontWall = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(W, H)),
      wallMat
    );
    frontWall.rotation.y = Math.PI;
    frontWall.position.set(0, H * 0.5, zFront);
    this.root.add(frontWall);

    const leftWall = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(D, H)),
      wallMat
    );
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(xLeft, H * 0.5, (zBack + zFront) * 0.5);
    leftWall.receiveShadow = highDetail;
    this.root.add(leftWall);

    const rightWall = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(D, H)),
      wallMat
    );
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.set(xRight, H * 0.5, (zBack + zFront) * 0.5);
    rightWall.receiveShadow = highDetail;
    this.root.add(rightWall);

    // Subtle recessed window & blue-leaf sheer curtains on the left wall
    const windowGlowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#f8fbff',
      })
    );
    const windowPane = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(1.72, 1.95)),
      windowGlowMat
    );
    windowPane.rotation.y = Math.PI / 2;
    windowPane.position.set(xLeft + 0.015, 1.62, -0.45);
    this.root.add(windowPane);

    const windowFrame = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.04, 2.02, 1.78)),
      wallTrimMat
    );
    windowFrame.position.set(xLeft + 0.005, 1.62, -0.45);
    this.root.add(windowFrame);

    const curtainRod = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 2.15, 12)),
      darkMetalMat
    );
    curtainRod.rotation.x = Math.PI / 2;
    curtainRod.position.set(xLeft + 0.09, 2.66, -0.5);
    this.root.add(curtainRod);

    const curtainMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: curtainTex,
        roughness: 0.85,
        side: THREE.DoubleSide,
      })
    );
    for (const cz of [-1.22, 0.14]) {
      const panelGroup = new THREE.Group();
      panelGroup.position.set(xLeft + 0.09, 1.38, cz);
      for (let f = 0; f < 4; f++) {
        const pleat = new THREE.Mesh(
          this.trackGeo(new THREE.CylinderGeometry(0.055, 0.065, 2.52, 12, 1, true)),
          curtainMat
        );
        pleat.scale.set(0.55, 1, 1.25);
        pleat.position.z = (f - 1.5) * 0.13;
        pleat.castShadow = highDetail;
        panelGroup.add(pleat);
      }
      this.root.add(panelGroup);
    }

    // 2. Plush Grey Shaggy Rug under MYRA & Chair
    const rug = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.78, 0.012, 1.62)),
      rugMat
    );
    rug.position.set(0.04, 0.006, 0.24);
    rug.receiveShadow = highDetail;
    this.root.add(rug);

    // Subtle soft contact shadow under chair
    const chairShadow = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.95, 0.95)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
        })
      )
    );
    chairShadow.rotation.x = -Math.PI / 2;
    chairShadow.position.set(0, 0.014, -0.02);
    this.root.add(chairShadow);

    // 3. Ergonomic Black Mesh Swivel Rolling Chair centered at (0, 0, -0.02)
    this.buildErgonomicChair(
      highDetail,
      darkMetalMat,
      chromeMat,
      chairFabricMat,
      chairMeshMat
    );

    // 4. Right-Side Warm Oak Desk, Pedestal Drawers, Laptop, RGB Mic, Mug, Plants
    this.buildDeskStation(
      highDetail,
      oakMat,
      darkMetalMat,
      chromeMat,
      laptopScreenCtrl.texture,
      mugTex
    );

    // 5. Glowing "MYRA / Your Personal AI Assistant" Neon Sign on Back-Right Wall
    this.buildNeonSign(zBack, darkMetalMat, neonTex);

    // 6. Back-Left Illuminated Bookshelves, IAS Quote Frame, Eiffel Tower, YouTube Plaque
    this.buildBookshelfWall(
      highDetail,
      zBack,
      oakMat,
      wallTrimMat,
      quoteTex,
      youtubeTex,
      chromeMat
    );

    // 7. Left-Side Bed with Blue Floral Spread & Cute Plush Teddy Bear with Red Bow
    this.buildBedAndTeddy(highDetail, oakMat, floralTex);

    // 8. Front-Side Warm Cozy Studio Accent (seen when orbiting camera 180° behind MYRA)
    this.buildRearCameraWallDetails(zFront, xRight, oakMat, wallTrimMat);
  }

  private buildErgonomicChair(
    highDetail: boolean,
    metalMat: THREE.Material,
    chromeMat: THREE.Material,
    cushionMat: THREE.Material,
    meshMat: THREE.Material
  ): void {
    this.chairGroup.position.set(0, 0.012, -0.02);
    this.chairGroup.rotation.y = 0.12;
    this.root.add(this.chairGroup);

    // 5-Spoke Rolling Base + Casters flush on rug top
    const hub = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.036, 0.044, 0.055, 16)),
      metalMat
    );
    hub.position.y = 0.075;
    this.chairGroup.add(hub);

    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2 + 0.3;
      const spokeGroup = new THREE.Group();
      spokeGroup.rotation.y = ang;

      const spoke = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.036, 0.026, 0.27)),
        metalMat
      );
      spoke.position.set(0, 0.068, 0.135);
      spoke.rotation.x = 0.08;
      spoke.castShadow = highDetail;
      spokeGroup.add(spoke);

      const casterStem = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.03, 10)),
        chromeMat
      );
      casterStem.position.set(0, 0.042, 0.255);
      spokeGroup.add(casterStem);

      const wheel = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.026, 14)),
        metalMat
      );
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(0, 0.024, 0.255);
      wheel.castShadow = highDetail;
      spokeGroup.add(wheel);

      this.chairGroup.add(spokeGroup);
    }

    // Gas-Lift Hydraulic Piston
    const liftOuter = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.028, 0.032, 0.18, 16)),
      metalMat
    );
    liftOuter.position.y = 0.175;
    this.chairGroup.add(liftOuter);

    const liftInner = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.18, 16)),
      chromeMat
    );
    liftInner.position.y = 0.31;
    this.chairGroup.add(liftInner);

    // Tilted Seat Mechanism Plate
    const mechPlate = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.18, 0.035, 0.2)),
      metalMat
    );
    mechPlate.position.set(0, 0.39, -0.01);
    this.chairGroup.add(mechPlate);

    // Contoured Black Cushion Seat (Top surface rests at world y ≈ 0.46)
    const seatGeo = this.trackGeo(new THREE.BoxGeometry(0.47, 0.068, 0.45));
    const seat = new THREE.Mesh(seatGeo, cushionMat);
    seat.position.set(0, 0.422, 0.015);
    seat.castShadow = highDetail;
    seat.receiveShadow = highDetail;
    this.chairGroup.add(seat);

    // Seat Waterfall Front Bolster
    const frontLip = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.034, 0.034, 0.468, 14)),
      cushionMat
    );
    frontLip.rotation.z = Math.PI / 2;
    frontLip.position.set(0, 0.422, 0.238);
    this.chairGroup.add(frontLip);

    // Ergonomic Curved Mesh Backrest & Spine Bar
    const spineBar = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.06, 0.34, 0.028)),
      metalMat
    );
    spineBar.position.set(0, 0.56, -0.225);
    spineBar.rotation.x = -0.14;
    this.chairGroup.add(spineBar);

    const backFrame = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.42, 0.56, 0.03)),
      meshMat
    );
    backFrame.position.set(0, 0.79, -0.235);
    backFrame.rotation.x = -0.09;
    backFrame.castShadow = highDetail;
    this.chairGroup.add(backFrame);

    // Top Rounded Backrest Arch + Lumbar Trim
    const topArch = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.42, 12)),
      metalMat
    );
    topArch.rotation.z = Math.PI / 2;
    topArch.position.set(0, 1.07, -0.26);
    this.chairGroup.add(topArch);

    // Left & Right Ergonomic T-Armrests
    for (const side of [-1, 1]) {
      const armPost = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.036, 0.21, 0.04)),
        metalMat
      );
      armPost.position.set(side * 0.265, 0.52, -0.02);
      armPost.rotation.z = side * -0.06;
      this.chairGroup.add(armPost);

      const armPad = new THREE.Mesh(
        this.trackGeo(new THREE.CapsuleGeometry(0.026, 0.22, 6, 12)),
        cushionMat
      );
      armPad.rotation.x = Math.PI / 2;
      armPad.scale.set(1.25, 1, 0.65);
      armPad.position.set(side * 0.272, 0.635, 0.02);
      armPad.castShadow = highDetail;
      this.chairGroup.add(armPad);
    }
  }

  private buildDeskStation(
    highDetail: boolean,
    oakMat: THREE.Material,
    darkMetalMat: THREE.Material,
    chromeMat: THREE.Material,
    laptopScreenTex: THREE.Texture,
    mugTex: THREE.Texture
  ): void {
    const deskGroup = new THREE.Group();
    deskGroup.position.set(0.84, 0, 0.06);
    deskGroup.rotation.y = -0.18;
    this.root.add(deskGroup);

    const deskTopY = 0.72;
    const deskTopThick = 0.036;

    // Warm Oak Desktop
    const deskTop = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.06, deskTopThick, 1.66)),
      oakMat
    );
    deskTop.position.set(0, deskTopY - deskTopThick * 0.5, 0);
    deskTop.castShadow = highDetail;
    deskTop.receiveShadow = highDetail;
    deskGroup.add(deskTop);

    // 2-Drawer Pedestal Cabinet on Front-Right Side
    const cabinet = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.5, 0.684, 0.52)),
      oakMat
    );
    cabinet.position.set(0.24, 0.342, 0.52);
    cabinet.castShadow = highDetail;
    cabinet.receiveShadow = highDetail;
    deskGroup.add(cabinet);

    // Drawer fronts + brushed aluminum handles facing left-front (+Z & -X visibility)
    for (const dy of [0.18, 0.49]) {
      const front = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.46, 0.27, 0.02)),
        oakMat
      );
      front.position.set(0.24, dy, 0.785);
      deskGroup.add(front);

      const handle = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.11, 0.015, 0.024)),
        chromeMat
      );
      handle.position.set(0.24, dy + 0.04, 0.802);
      deskGroup.add(handle);
    }

    // Back-Left Support Legs (under desk far corners)
    for (const legZ of [-0.74, -0.22]) {
      const leg = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.055, 0.684, 0.055)),
        oakMat
      );
      leg.position.set(-0.46, 0.342, legZ);
      leg.castShadow = highDetail;
      deskGroup.add(leg);
    }
    const backModesty = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.96, 0.48, 0.028)),
      oakMat
    );
    backModesty.position.set(0, 0.44, -0.78);
    deskGroup.add(backModesty);

    // Laptop positioned directly in front of MYRA's right working side
    const laptopGroup = new THREE.Group();
    laptopGroup.position.set(-0.24, deskTopY, 0.06);
    laptopGroup.rotation.y = -0.82;
    deskGroup.add(laptopGroup);

    const chassisMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#252934',
        roughness: 0.3,
        metalness: 0.72,
      })
    );
    const laptopBase = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.34, 0.012, 0.23)),
      chassisMat
    );
    laptopBase.position.y = 0.006;
    laptopBase.castShadow = highDetail;
    laptopGroup.add(laptopBase);

    const keyWell = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.29, 0.115)),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#11141c',
          roughness: 0.7,
        })
      )
    );
    keyWell.rotation.x = -Math.PI / 2;
    keyWell.position.set(0, 0.0125, -0.032);
    laptopGroup.add(keyWell);

    // Subtle trackpad outline
    const trackpad = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.1, 0.062)),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#2d3340',
          roughness: 0.42,
          metalness: 0.4,
        })
      )
    );
    trackpad.rotation.x = -Math.PI / 2;
    trackpad.position.set(0, 0.0126, 0.068);
    laptopGroup.add(trackpad);

    // Hinged Display Lid with Glowing MYRA Screen
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.012, -0.112);
    lidPivot.rotation.x = -0.34;
    laptopGroup.add(lidPivot);

    const lidShell = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.34, 0.22, 0.008)),
      chassisMat
    );
    lidShell.position.set(0, 0.11, 0);
    lidShell.castShadow = highDetail;
    lidPivot.add(lidShell);

    const screenMesh = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.316, 0.198)),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          map: laptopScreenTex,
          emissiveMap: laptopScreenTex,
          emissive: '#ffffff',
          emissiveIntensity: 0.85,
          roughness: 0.18,
          metalness: 0.05,
        })
      )
    );
    screenMesh.position.set(0, 0.11, 0.0046);
    lidPivot.add(screenMesh);

    // Compute world position of laptop keyboard center for accurate typing IK
    deskGroup.updateMatrixWorld(true);
    const localKeyWorld = new THREE.Vector3(0, 0.016, -0.02);
    laptopGroup.localToWorld(localKeyWorld);
    this.laptopAnchor.copy(localKeyWorld);

    // Glowing Blue/Magenta RGB Condenser Microphone on Desk Stand
    const micGroup = new THREE.Group();
    micGroup.position.set(-0.34, deskTopY, -0.34);
    deskGroup.add(micGroup);

    const micStandBase = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.052, 0.058, 0.014, 24)),
      darkMetalMat
    );
    micStandBase.position.y = 0.007;
    micGroup.add(micStandBase);

    const micStem = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.009, 0.011, 0.09, 12)),
      darkMetalMat
    );
    micStem.position.y = 0.055;
    micGroup.add(micStem);

    const micBody = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.068, 20)),
      darkMetalMat
    );
    micBody.position.y = 0.118;
    micGroup.add(micBody);

    this.micGlowMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#6366f1',
        emissive: '#6d28d9',
        emissiveIntensity: 1.85,
        roughness: 0.25,
      })
    );
    const micCapsule = new THREE.Mesh(
      this.trackGeo(new THREE.CapsuleGeometry(0.026, 0.058, 8, 18)),
      this.micGlowMat
    );
    micCapsule.position.y = 0.184;
    micGroup.add(micCapsule);

    // Pink "MYRA" Crown Coffee Mug on Front Desk
    const mugGroup = new THREE.Group();
    mugGroup.position.set(-0.18, deskTopY, 0.42);
    mugGroup.rotation.y = 0.35;
    deskGroup.add(mugGroup);

    const mugBody = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.043, 0.041, 0.098, 24)),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          map: mugTex,
          roughness: 0.22,
          metalness: 0.04,
        })
      )
    );
    mugBody.position.y = 0.049;
    mugBody.castShadow = highDetail;
    mugGroup.add(mugBody);

    const mugHandle = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.026, 0.006, 8, 18, Math.PI)),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#f9c8df',
          roughness: 0.24,
        })
      )
    );
    mugHandle.rotation.z = -Math.PI / 2;
    mugHandle.position.set(0.042, 0.05, 0);
    mugGroup.add(mugHandle);

    // Cute Stylized Desk Chibi Figurine in Pink Dress
    const chibiGroup = new THREE.Group();
    chibiGroup.position.set(0.06, deskTopY, 0.4);
    chibiGroup.rotation.y = -0.35;
    deskGroup.add(chibiGroup);

    const skinWarm = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#ecc1a0', roughness: 0.45 })
    );
    const pinkDress = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#f472b6', roughness: 0.6 })
    );
    const chibiHairMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#2b1a12', roughness: 0.4 })
    );
    const chibiBase = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.032, 0.035, 0.008, 16)),
      chromeMat
    );
    chibiBase.position.y = 0.004;
    chibiGroup.add(chibiBase);
    const chibiDress = new THREE.Mesh(
      this.trackGeo(new THREE.ConeGeometry(0.028, 0.065, 16)),
      pinkDress
    );
    chibiDress.position.y = 0.04;
    chibiGroup.add(chibiDress);
    const chibiHead = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.036, 16, 14)),
      skinWarm
    );
    chibiHead.position.y = 0.1;
    chibiGroup.add(chibiHead);
    const chibiHair = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.0385, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.62)),
      chibiHairMat
    );
    chibiHair.position.set(0, 0.104, -0.004);
    chibiGroup.add(chibiHair);

    // Potted Leafy Desk Plants on Far Edge (+X, -Z)
    this.buildPottedPlant(deskGroup, 0.12, deskTopY, -0.26, 0.92, '#34a853');
    this.buildPottedPlant(deskGroup, 0.16, deskTopY, 0.2, 0.72, '#a855f7');
  }

  private buildNeonSign(
    zBack: number,
    frameMat: THREE.Material,
    neonTex: THREE.Texture
  ): void {
    const signGroup = new THREE.Group();
    signGroup.position.set(0.84, 1.62, zBack + 0.03);
    this.root.add(signGroup);

    const frame = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.22, 0.9, 0.045)),
      frameMat
    );
    signGroup.add(frame);

    this.neonBoardMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: neonTex,
        emissiveMap: neonTex,
        emissive: '#ffffff',
        emissiveIntensity: 1.05,
        roughness: 0.38,
      })
    );
    const face = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(1.16, 0.84)),
      this.neonBoardMat
    );
    face.position.z = 0.025;
    signGroup.add(face);
  }

  private buildBookshelfWall(
    highDetail: boolean,
    zBack: number,
    oakMat: THREE.Material,
    whiteFrameMat: THREE.Material,
    quoteTex: THREE.Texture,
    youtubeTex: THREE.Texture,
    silverMat: THREE.Material
  ): void {
    const shelfGroup = new THREE.Group();
    shelfGroup.position.set(-0.92, 0, zBack);
    this.root.add(shelfGroup);

    // Concealed Warm-Amber Backlight Glow Strip & Wall Wash
    this.shelfGlowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#ffd996',
      })
    );

    this.shelfLight = new THREE.PointLight('#ffd28a', 0.72, 3.0, 1.6);
    this.shelfLight.position.set(0, 1.56, 0.25);
    shelfGroup.add(this.shelfLight);

    // Floating Oak Shelves (Lower Desk Shelf, Mid Shelf, Top Shelf)
    const shelfSpecs = [
      { y: 1.06, w: 1.52, d: 0.24 },
      { y: 1.56, w: 1.48, d: 0.24 },
      { y: 2.1, w: 1.48, d: 0.24 },
    ];
    for (const s of shelfSpecs) {
      const board = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(s.w, 0.036, s.d)),
        oakMat
      );
      board.position.set(0, s.y, s.d * 0.5 + 0.01);
      board.castShadow = highDetail;
      board.receiveShadow = highDetail;
      shelfGroup.add(board);

      const led = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(s.w - 0.06, 0.012, 0.014)),
        this.shelfGlowMat
      );
      led.position.set(0, s.y - 0.022, 0.022);
      shelfGroup.add(led);
    }

    // Left vertical illuminated backing trim beside curtain
    const vertLed = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.022, 1.45, 0.02)),
      this.shelfGlowMat
    );
    vertLed.position.set(-0.74, 1.55, 0.02);
    shelfGroup.add(vertLed);

    // Framed "Dream Big / Study Hard / Achieve IAS" Poster on Mid Shelf
    const quoteFrame = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.42, 0.46, 0.025)),
      this.trackMat(
        new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.45 })
      )
    );
    quoteFrame.position.set(-0.46, 1.81, 0.06);
    quoteFrame.rotation.x = -0.06;
    shelfGroup.add(quoteFrame);

    const quoteArt = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.36, 0.4)),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          map: quoteTex,
          roughness: 0.6,
        })
      )
    );
    quoteArt.position.set(-0.46, 1.81, 0.075);
    quoteArt.rotation.x = -0.06;
    shelfGroup.add(quoteArt);

    // Miniature Bronze Eiffel Tower on Mid Shelf
    const eiffelMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#8c6b32',
        roughness: 0.36,
        metalness: 0.72,
      })
    );
    const eiffelGroup = new THREE.Group();
    eiffelGroup.position.set(-0.08, 1.578, 0.14);
    shelfGroup.add(eiffelGroup);

    const towerLower = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.036, 0.078, 0.18, 4)),
      eiffelMat
    );
    towerLower.position.y = 0.09;
    towerLower.rotation.y = Math.PI / 4;
    eiffelGroup.add(towerLower);

    const towerUpper = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.008, 0.036, 0.2, 4)),
      eiffelMat
    );
    towerUpper.position.y = 0.27;
    towerUpper.rotation.y = Math.PI / 4;
    eiffelGroup.add(towerUpper);

    // Potted Leafy Green Plant next to Eiffel Tower
    this.buildPottedPlant(shelfGroup, 0.22, 1.578, 0.13, 0.78, '#389e44');
    // Extra small plant on right edge of top shelf near neon sign
    this.buildPottedPlant(shelfGroup, 0.96, 2.118, 0.12, 0.7, '#2d8a39');

    // Silver YouTube Creator Award Plaque resting on Lower Shelf
    const plaqueGroup = new THREE.Group();
    plaqueGroup.position.set(-0.4, 1.31, 0.08);
    plaqueGroup.rotation.x = -0.08;
    shelfGroup.add(plaqueGroup);

    const plaqueSlab = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.32, 0.42, 0.022)),
      silverMat
    );
    plaqueGroup.add(plaqueSlab);

    const plaqueFront = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.3, 0.4)),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          map: youtubeTex,
          roughness: 0.28,
          metalness: 0.52,
        })
      )
    );
    plaqueFront.position.z = 0.012;
    plaqueGroup.add(plaqueFront);

    // Instanced Color Books sitting neatly on Upper & Lower Shelves
    const bookColors = [
      '#1e293b',
      '#dc2626',
      '#2563eb',
      '#f59e0b',
      '#16a34a',
      '#e2e8f0',
      '#7c3aed',
      '#ea580c',
      '#0f766e',
      '#be123c',
    ];
    const bookGeo = this.trackGeo(new THREE.BoxGeometry(0.034, 0.25, 0.17));
    const bookMat = this.trackMat(
      new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.05 })
    );
    const bookCount = 18;
    const booksInstanced = new THREE.InstancedMesh(bookGeo, bookMat, bookCount);
    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();

    for (let i = 0; i < bookCount; i++) {
      const upper = i < 11;
      const localIdx = upper ? i : i - 11;
      dummy.position.set(
        upper ? -0.45 + localIdx * 0.044 : 0.08 + localIdx * 0.045,
        upper ? 2.24 : 1.2,
        0.13
      );
      dummy.scale.set(1, 0.88 + (i % 4) * 0.07, 1);
      dummy.rotation.z = i === 10 || i === 17 ? -0.18 : 0;
      dummy.updateMatrix();
      booksInstanced.setMatrixAt(i, dummy.matrix);
      tmpColor.set(bookColors[i % bookColors.length]);
      booksInstanced.setColorAt(i, tmpColor);
    }
    booksInstanced.instanceMatrix.needsUpdate = true;
    if (booksInstanced.instanceColor) {
      booksInstanced.instanceColor.needsUpdate = true;
    }
    shelfGroup.add(booksInstanced);

    // Subtle white baseboard trim behind shelves
    const baseBoard = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(4.58, 0.1, 0.025)),
      whiteFrameMat
    );
    baseBoard.position.set(0.92, 0.05, 0.015);
    shelfGroup.add(baseBoard);
  }

  private buildBedAndTeddy(
    highDetail: boolean,
    oakMat: THREE.Material,
    floralTex: THREE.Texture
  ): void {
    const bedGroup = new THREE.Group();
    bedGroup.position.set(-1.54, 0, -0.78);
    this.root.add(bedGroup);

    const frame = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.36, 0.28, 1.88)),
      oakMat
    );
    frame.position.y = 0.14;
    frame.castShadow = highDetail;
    frame.receiveShadow = highDetail;
    bedGroup.add(frame);

    const mattressMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: floralTex,
        roughness: 0.88,
        metalness: 0.0,
      })
    );
    const quilt = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.38, 0.21, 1.84)),
      mattressMat
    );
    quilt.position.y = 0.36;
    quilt.castShadow = highDetail;
    quilt.receiveShadow = highDetail;
    bedGroup.add(quilt);

    const pillow = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.62, 0.11, 0.38)),
      this.trackMat(
        new THREE.MeshStandardMaterial({ color: '#e6effa', roughness: 0.9 })
      )
    );
    pillow.position.set(-0.22, 0.5, -0.68);
    pillow.rotation.x = 0.14;
    bedGroup.add(pillow);

    // Cute Multi-Part Plush Teddy Bear with Red Bow Tie seated on Bed
    const teddyGroup = new THREE.Group();
    teddyGroup.position.set(0.16, 0.465, 0.34);
    teddyGroup.rotation.y = 0.56;
    bedGroup.add(teddyGroup);

    const furMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#d7b38c', roughness: 0.94 })
    );
    const muzzleMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#edd6ba', roughness: 0.9 })
    );
    const eyeNoseMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#171311', roughness: 0.22 })
    );
    const bowMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.42 })
    );

    const belly = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.14, 16, 14)),
      furMat
    );
    belly.scale.set(1.02, 1.15, 0.92);
    belly.position.y = 0.15;
    belly.castShadow = highDetail;
    teddyGroup.add(belly);

    const bearHead = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.118, 18, 16)),
      furMat
    );
    bearHead.position.y = 0.34;
    bearHead.castShadow = highDetail;
    teddyGroup.add(bearHead);

    const snout = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.048, 14, 12)),
      muzzleMat
    );
    snout.scale.set(1.1, 0.85, 0.95);
    snout.position.set(0, 0.315, 0.1);
    teddyGroup.add(snout);

    const bearNose = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.016, 10, 10)),
      eyeNoseMat
    );
    bearNose.scale.set(1.2, 0.85, 0.8);
    bearNose.position.set(0, 0.33, 0.145);
    teddyGroup.add(bearNose);

    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.04, 12, 12)),
        furMat
      );
      ear.scale.set(1, 1, 0.52);
      ear.position.set(side * 0.095, 0.435, 0.01);
      teddyGroup.add(ear);

      const bEye = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.012, 10, 10)),
        eyeNoseMat
      );
      bEye.position.set(side * 0.042, 0.365, 0.104);
      teddyGroup.add(bEye);

      const arm = new THREE.Mesh(
        this.trackGeo(new THREE.CapsuleGeometry(0.036, 0.11, 6, 10)),
        furMat
      );
      arm.position.set(side * 0.145, 0.21, 0.05);
      arm.rotation.z = side * -0.42;
      arm.rotation.x = -0.35;
      teddyGroup.add(arm);

      const leg = new THREE.Mesh(
        this.trackGeo(new THREE.CapsuleGeometry(0.044, 0.12, 6, 10)),
        furMat
      );
      leg.position.set(side * 0.095, 0.055, 0.13);
      leg.rotation.x = Math.PI * 0.45;
      leg.rotation.z = side * -0.18;
      teddyGroup.add(leg);

      const bowWing = new THREE.Mesh(
        this.trackGeo(new THREE.ConeGeometry(0.026, 0.048, 8)),
        bowMat
      );
      bowWing.rotation.z = side * Math.PI * 0.5;
      bowWing.position.set(side * 0.024, 0.242, 0.112);
      teddyGroup.add(bowWing);
    }

    const bowCenter = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.014, 10, 10)),
      bowMat
    );
    bowCenter.position.set(0, 0.242, 0.116);
    teddyGroup.add(bowCenter);

    // Tall Leafy Bedside Plant in White Ceramic Pot
    this.buildPottedPlant(bedGroup, 0.62, 0.38, -0.44, 1.35, '#2f963d');
  }

  private buildPottedPlant(
    parent: THREE.Group,
    x: number,
    y: number,
    z: number,
    scale: number,
    leafHex: string
  ): void {
    const plant = new THREE.Group();
    plant.position.set(x, y, z);
    plant.scale.setScalar(scale);
    parent.add(plant);

    const potMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 })
    );
    const soilMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#3a271a', roughness: 0.95 })
    );
    const leafMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: leafHex,
        roughness: 0.56,
        side: THREE.DoubleSide,
      })
    );

    const pot = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.056, 0.042, 0.095, 16)),
      potMat
    );
    pot.position.y = 0.048;
    plant.add(pot);

    const soil = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.052, 0.052, 0.01, 14)),
      soilMat
    );
    soil.position.y = 0.092;
    plant.add(soil);

    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const tier = i % 2;
      const leaf = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.032, 8, 8)),
        leafMat
      );
      leaf.scale.set(0.75, 1.65, 0.32);
      leaf.position.set(
        Math.cos(a) * (0.034 + tier * 0.012),
        0.135 + tier * 0.045,
        Math.sin(a) * (0.034 + tier * 0.012)
      );
      leaf.rotation.y = -a + Math.PI / 2;
      leaf.rotation.x = 0.42 + tier * 0.2;
      plant.add(leaf);
    }
  }

  private buildRearCameraWallDetails(
    zFront: number,
    xRight: number,
    oakMat: THREE.Material,
    trimMat: THREE.Material
  ): void {
    // Stylized minimal cozy bookshelf & wall mirror frame behind camera so 360° orbit looks lived-in
    const backSideTable = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.15, 0.76, 0.32)),
      oakMat
    );
    backSideTable.position.set(-0.95, 0.38, zFront - 0.22);
    this.root.add(backSideTable);

    const mirrorFrame = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.78, 1.24, 0.03)),
      oakMat
    );
    mirrorFrame.position.set(0.85, 1.48, zFront - 0.025);
    this.root.add(mirrorFrame);

    const mirrorGlass = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.7, 1.16)),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#cbd5e1',
          roughness: 0.14,
          metalness: 0.82,
        })
      )
    );
    mirrorGlass.rotation.y = Math.PI;
    mirrorGlass.position.set(0.85, 1.48, zFront - 0.044);
    this.root.add(mirrorGlass);

    // Subtle right-wall floating accent shelf
    const rightShelf = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.24, 0.032, 0.9)),
      oakMat
    );
    rightShelf.position.set(xRight - 0.13, 1.72, 0.72);
    this.root.add(rightShelf);

    const baseTrim = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.025, 0.1, 4.35)),
      trimMat
    );
    baseTrim.position.set(xRight - 0.015, 0.05, 0.32);
    this.root.add(baseTrim);
  }

  public update(
    dt: number,
    elapsed: number,
    telemetry: SceneTelemetryData,
    isWorking: boolean
  ): void {
    this.updateLaptopScreen(
      telemetry.cpuPercent,
      telemetry.ramPercent,
      telemetry.batteryPercent,
      telemetry.bridgeConnected
    );

    // Subtle breathing shimmer on neon sign & mic RGB glow
    this.neonBoardMat.emissiveIntensity =
      1.04 + Math.sin(elapsed * 2.1) * 0.05;
    this.micGlowMat.emissiveIntensity =
      (isWorking ? 2.1 : 1.55) + Math.sin(elapsed * 3.0) * 0.22;
    this.shelfLight.intensity = THREE.MathUtils.damp(
      this.shelfLight.intensity,
      0.72 + Math.sin(elapsed * 0.7) * 0.06,
      4,
      dt
    );
  }

  public dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
    this.geometries = [];
    this.materials = [];
    this.textures = [];
  }
}
