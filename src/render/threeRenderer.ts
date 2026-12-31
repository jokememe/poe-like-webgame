import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { getFogStateAtWorld } from '../game/dungeon';
import { SUPPORT_GEMS } from '../game/gems';
import type {
  Enemy,
  GameState,
  GroundGem,
  GroundLoot,
  ItemRarity,
  Vec2,
  WorldMap,
} from '../game/types';

interface EntityRig {
  group: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
  rightArm?: THREE.Object3D;
  leftArm?: THREE.Object3D;
  leftLeg?: THREE.Object3D;
  rightLeg?: THREE.Object3D;
  eliteHalo?: THREE.Object3D;
  phaseAura?: THREE.Object3D;
  baseColor: number;
}

const RARITY_STYLES: Record<
  ItemRarity,
  { border: string; bg: string; text: string; beamHex: number }
> = {
  normal: {
    border: '#7d7a72',
    bg: 'rgba(18, 17, 22, 0.88)',
    text: '#d8d4c8',
    beamHex: 0xc2bcb0,
  },
  magic: {
    border: '#4e8be6',
    bg: 'rgba(13, 22, 42, 0.92)',
    text: '#88bcff',
    beamHex: 0x4e8be6,
  },
  rare: {
    border: '#e8bf4d',
    bg: 'rgba(34, 24, 10, 0.94)',
    text: '#ffe078',
    beamHex: 0xffd24d,
  },
  unique: {
    border: '#e87830',
    bg: 'rgba(42, 18, 8, 0.96)',
    text: '#ff9c54',
    beamHex: 0xff6e24,
  },
};

export class ThreeRenderer {
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private usePostProcessing = false;
  private webglAvailable = true;

  private overlayCanvas: HTMLCanvasElement;
  private overlayCtx: CanvasRenderingContext2D;

  private width = 1280;
  private height = 720;
  private dpr = 1;

  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private rayIntersect = new THREE.Vector3();
  private ndcVec = new THREE.Vector2();
  private projVec = new THREE.Vector3();

  // Procedural textures
  private floorTex!: THREE.CanvasTexture;
  private floorBump!: THREE.CanvasTexture;
  private wallTex!: THREE.CanvasTexture;
  private wallBump!: THREE.CanvasTexture;

  // Scene groups
  private worldGroup!: THREE.Group;
  private dynamicGroup!: THREE.Group;
  private builtWorldRef: WorldMap | null = null;

  // Fog of War instanced shroud
  private fogMesh: THREE.InstancedMesh | null = null;
  private fogCols = 0;
  private fogRows = 0;
  private fogDummy = new THREE.Object3D();

  // Dynamic light pools
  private playerLight!: THREE.PointLight;
  private brazierLights: THREE.PointLight[] = [];
  private skillLights: THREE.PointLight[] = [];
  private brazierFlames: Array<{ mesh: THREE.Mesh; x: number; y: number; phase: number; color: number }> = [];

  // Entity rigs
  private playerRig!: EntityRig;
  private enemyRigs = new Map<string, EntityRig>();
  private propMeshes = new Map<string, THREE.Object3D>();
  private shrineMeshes = new Map<string, { group: THREE.Group; crystal: THREE.Mesh; lightColor: number }>();
  private chestMeshes = new Map<string, { group: THREE.Group; lid: THREE.Object3D }>();
  private portalGroup: THREE.Group | null = null;

  // Pooled transient VFX container (rebuilt cheaply per frame for crisp sync)
  private transientGroup!: THREE.Group;

  // Shared geometries & materials
  private sharedBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  private sharedSphereGeo = new THREE.SphereGeometry(1, 12, 10);
  private sharedRingGeo = new THREE.RingGeometry(0.92, 1, 40);
  private sharedDiscGeo = new THREE.CircleGeometry(1, 36);
  private sharedCylGeo = new THREE.CylinderGeometry(1, 1, 1, 12);

  constructor(
    private webglCanvas: HTMLCanvasElement,
    overlayCanvas: HTMLCanvasElement
  ) {
    this.overlayCanvas = overlayCanvas;
    const octx = overlayCanvas.getContext('2d');
    if (!octx) {
      throw new Error('Could not acquire 2D overlay context');
    }
    this.overlayCtx = octx;

    this.initThree();
    this.resize();
  }

  private initThree(): void {
    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.webglCanvas,
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      });
      this.renderer.setClearColor(0x07060b, 1);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.15;
    } catch {
      this.webglAvailable = false;
      return;
    }

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x07060b);
    this.scene.fog = new THREE.FogExp2(0x08060d, 0.00072);

    this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 20, 3400);

    // Base ambient + cool moonlight directional light + soft player torchlight
    const hemi = new THREE.HemisphereLight(0x6e7eb0, 0x261c2e, 1.05);
    this.scene.add(hemi);

    const dirLight = new THREE.DirectionalLight(0xb2c4f2, 0.85);
    dirLight.position.set(320, 620, 260);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 1024;
    dirLight.shadow.mapSize.height = 1024;
    dirLight.shadow.camera.near = 100;
    dirLight.shadow.camera.far = 1800;
    const d = 700;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    this.scene.add(dirLight);
    this.scene.add(dirLight.target);
    this.scene.userData.dirLight = dirLight;

    this.playerLight = new THREE.PointLight(0xffd6a6, 1650, 440, 1.45);
    this.playerLight.position.set(0, 75, 0);
    this.scene.add(this.playerLight);

    // Pool of 6 flickering brazier PointLights
    for (let i = 0; i < 6; i++) {
      const pl = new THREE.PointLight(0xff8a36, 0, 420, 1.45);
      pl.position.set(0, 68, 0);
      this.scene.add(pl);
      this.brazierLights.push(pl);
    }

    // Pool of 6 dynamic skill / telegraph PointLights
    for (let i = 0; i < 6; i++) {
      const pl = new THREE.PointLight(0xff7a2b, 0, 360, 1.4);
      pl.position.set(0, 42, 0);
      this.scene.add(pl);
      this.skillLights.push(pl);
    }

    this.createProceduralTextures();

    this.worldGroup = new THREE.Group();
    this.dynamicGroup = new THREE.Group();
    this.transientGroup = new THREE.Group();
    this.scene.add(this.worldGroup);
    this.scene.add(this.dynamicGroup);
    this.scene.add(this.transientGroup);

    this.playerRig = this.createExileRig();
    this.dynamicGroup.add(this.playerRig.group);

    // Post-processing with UnrealBloomPass (gracefully falls back if unsupported)
    try {
      this.composer = new EffectComposer(this.renderer);
      const renderPass = new RenderPass(this.scene, this.camera);
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(this.width, this.height),
        0.52,
        0.42,
        0.65
      );
      this.composer.addPass(renderPass);
      this.composer.addPass(this.bloomPass);
      this.usePostProcessing = true;
    } catch {
      this.usePostProcessing = false;
      this.composer = null;
    }
  }

  private createProceduralTextures(): void {
    // 1. Stone Flagstone Floor texture + bump map
    const fCanvas = document.createElement('canvas');
    fCanvas.width = 256;
    fCanvas.height = 256;
    const fctx = fCanvas.getContext('2d')!;
    fctx.fillStyle = '#1b1822';
    fctx.fillRect(0, 0, 256, 256);

    const fbCanvas = document.createElement('canvas');
    fbCanvas.width = 256;
    fbCanvas.height = 256;
    const fbctx = fbCanvas.getContext('2d')!;
    fbctx.fillStyle = '#202020';
    fbctx.fillRect(0, 0, 256, 256);

    const stoneSize = 64;
    for (let gy = 0; gy < 4; gy++) {
      for (let gx = 0; gx < 4; gx++) {
        const sx = gx * stoneSize + 3;
        const sy = gy * stoneSize + 3;
        const sw = stoneSize - 6;
        const sh = stoneSize - 6;
        const shade = 28 + ((gx * 7 + gy * 13) % 14);
        fctx.fillStyle = `rgb(${shade + 4}, ${shade + 1}, ${shade + 10})`;
        fctx.fillRect(sx, sy, sw, sh);

        // Bevel highlight & shadow
        fctx.strokeStyle = 'rgba(130, 124, 150, 0.16)';
        fctx.lineWidth = 1.5;
        fctx.strokeRect(sx + 1, sy + 1, sw - 2, sh - 2);

        fbctx.fillStyle = `rgb(${155 + ((gx * 11 + gy * 5) % 45)}, ${155 + ((gx * 11 + gy * 5) % 45)}, ${155 + ((gx * 11 + gy * 5) % 45)})`;
        fbctx.fillRect(sx, sy, sw, sh);

        // Cracks & grain
        fctx.fillStyle = 'rgba(0,0,0,0.22)';
        for (let d = 0; d < 12; d++) {
          const px = sx + ((gx * 37 + d * 19) % sw);
          const py = sy + ((gy * 43 + d * 23) % sh);
          fctx.fillRect(px, py, 2, 2);
        }
      }
    }

    this.floorTex = new THREE.CanvasTexture(fCanvas);
    this.floorTex.wrapS = THREE.RepeatWrapping;
    this.floorTex.wrapT = THREE.RepeatWrapping;
    this.floorTex.colorSpace = THREE.SRGBColorSpace;

    this.floorBump = new THREE.CanvasTexture(fbCanvas);
    this.floorBump.wrapS = THREE.RepeatWrapping;
    this.floorBump.wrapT = THREE.RepeatWrapping;

    // 2. Crypt Masonry Brick Wall texture + bump map
    const wCanvas = document.createElement('canvas');
    wCanvas.width = 256;
    wCanvas.height = 256;
    const wctx = wCanvas.getContext('2d')!;
    wctx.fillStyle = '#14111a';
    wctx.fillRect(0, 0, 256, 256);

    const wbCanvas = document.createElement('canvas');
    wbCanvas.width = 256;
    wbCanvas.height = 256;
    const wbctx = wbCanvas.getContext('2d')!;
    wbctx.fillStyle = '#181818';
    wbctx.fillRect(0, 0, 256, 256);

    const brickH = 32;
    const brickW = 64;
    for (let row = 0; row < 8; row++) {
      const offset = (row % 2) * 32;
      for (let col = -1; col < 5; col++) {
        const bx = col * brickW + offset + 2;
        const by = row * brickH + 2;
        const shade = 38 + ((row * 9 + col * 15 + 100) % 18);
        wctx.fillStyle = `rgb(${shade + 4}, ${shade}, ${shade + 9})`;
        wctx.fillRect(bx, by, brickW - 4, brickH - 4);
        wctx.fillStyle = 'rgba(200, 190, 220, 0.08)';
        wctx.fillRect(bx, by, brickW - 4, 3);

        wbctx.fillStyle = `rgb(${165 + ((row * 7 + col * 13 + 100) % 40)}, ${165 + ((row * 7 + col * 13 + 100) % 40)}, ${165 + ((row * 7 + col * 13 + 100) % 40)})`;
        wbctx.fillRect(bx, by, brickW - 4, brickH - 4);
      }
    }

    this.wallTex = new THREE.CanvasTexture(wCanvas);
    this.wallTex.wrapS = THREE.RepeatWrapping;
    this.wallTex.wrapT = THREE.RepeatWrapping;
    this.wallTex.colorSpace = THREE.SRGBColorSpace;

    this.wallBump = new THREE.CanvasTexture(wbCanvas);
    this.wallBump.wrapS = THREE.RepeatWrapping;
    this.wallBump.wrapT = THREE.RepeatWrapping;
  }

  public resize(): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;

    this.overlayCanvas.width = Math.floor(this.width * this.dpr);
    this.overlayCanvas.height = Math.floor(this.height * this.dpr);
    this.overlayCanvas.style.width = `${this.width}px`;
    this.overlayCanvas.style.height = `${this.height}px`;

    if (!this.webglAvailable) return;

    this.camera.aspect = this.width / Math.max(1, this.height);
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.width, this.height, false);
    if (this.composer) {
      this.composer.setSize(this.width, this.height);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(this.width, this.height);
    }
  }

  public screenToWorld(screenX: number, screenY: number, state: GameState): Vec2 {
    if (!this.webglAvailable) {
      return {
        x: state.camera.x + (screenX - this.width / 2),
        y: state.camera.y + (screenY - this.height / 2),
      };
    }

    this.ndcVec.set(
      (screenX / Math.max(1, this.width)) * 2 - 1,
      -(screenY / Math.max(1, this.height)) * 2 + 1
    );
    this.raycaster.setFromCamera(this.ndcVec, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.groundPlane, this.rayIntersect);
    if (hit) {
      return { x: hit.x, y: hit.z };
    }
    return { x: state.player.x, y: state.player.y };
  }

  public worldToScreen(wx: number, wy: number, heightOffset = 0): Vec2 {
    if (!this.webglAvailable) {
      return { x: this.width / 2, y: this.height / 2 };
    }
    this.projVec.set(wx, heightOffset, wy);
    this.projVec.project(this.camera);
    return {
      x: (this.projVec.x * 0.5 + 0.5) * this.width,
      y: (-this.projVec.y * 0.5 + 0.5) * this.height,
    };
  }

  private rebuildWorld(state: GameState): void {
    this.builtWorldRef = state.world;
    this.clearGroup(this.worldGroup);
    this.brazierFlames = [];
    this.propMeshes.clear();
    this.shrineMeshes.clear();
    this.chestMeshes.clear();
    this.portalGroup = null;
    this.fogMesh = null;

    const { world } = state;
    const dungeon = world.dungeon;

    // Floor plane covering entire world
    const floorMat = new THREE.MeshStandardMaterial({
      map: this.floorTex,
      bumpMap: this.floorBump,
      bumpScale: 2.2,
      roughness: 0.86,
      metalness: 0.08,
    });
    this.floorTex.repeat.set(world.width / 256, world.height / 256);
    this.floorBump.repeat.set(world.width / 256, world.height / 256);

    const floorGeo = new THREE.PlaneGeometry(world.width, world.height);
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.set(world.width / 2, 0, world.height / 2);
    floorMesh.receiveShadow = true;
    this.worldGroup.add(floorMesh);

    // Boss chamber glowing crimson ritual sigil on the floor
    if (dungeon) {
      const bossRoom = dungeon.rooms.find((r) => r.kind === 'boss');
      if (bossRoom) {
        const sigilMat = new THREE.MeshBasicMaterial({
          color: 0xc82424,
          transparent: true,
          opacity: 0.45,
          side: THREE.DoubleSide,
        });
        const outerRing = new THREE.Mesh(new THREE.RingGeometry(118, 128, 48), sigilMat);
        outerRing.rotation.x = -Math.PI / 2;
        outerRing.position.set(bossRoom.cx, 0.8, bossRoom.cy);
        this.worldGroup.add(outerRing);

        const innerRing = new THREE.Mesh(new THREE.RingGeometry(64, 70, 36), sigilMat);
        innerRing.rotation.x = -Math.PI / 2;
        innerRing.position.set(bossRoom.cx, 0.8, bossRoom.cy);
        this.worldGroup.add(innerRing);
      }
    }

    // Wall, Pillar, and Altar 3D extruded meshes
    const wallMat = new THREE.MeshStandardMaterial({
      map: this.wallTex,
      bumpMap: this.wallBump,
      bumpScale: 2.5,
      roughness: 0.82,
      metalness: 0.12,
    });
    const wallTopMat = new THREE.MeshStandardMaterial({
      color: 0x16121d,
      roughness: 0.9,
      metalness: 0.1,
    });
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x3b3547,
      bumpMap: this.wallBump,
      bumpScale: 1.8,
      roughness: 0.72,
      metalness: 0.18,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x6f5837,
      roughness: 0.45,
      metalness: 0.65,
    });
    const altarGlowMat = new THREE.MeshStandardMaterial({
      color: 0x8f1d28,
      emissive: 0xb82432,
      emissiveIntensity: 1.2,
      roughness: 0.4,
    });

    for (const obs of world.obstacles) {
      if (obs.kind === 'wall') {
        const h = 76;
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(obs.w, h, obs.h),
          [wallMat, wallMat, wallTopMat, wallTopMat, wallMat, wallMat]
        );
        mesh.position.set(obs.x + obs.w / 2, h / 2, obs.y + obs.h / 2);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.worldGroup.add(mesh);
      } else if (obs.kind === 'pillar') {
        const h = 104;
        const group = new THREE.Group();
        const shaft = new THREE.Mesh(new THREE.BoxGeometry(obs.w * 0.84, h, obs.h * 0.84), pillarMat);
        shaft.position.y = h / 2;
        shaft.castShadow = true;
        shaft.receiveShadow = true;
        group.add(shaft);

        const base = new THREE.Mesh(new THREE.BoxGeometry(obs.w, 12, obs.h), trimMat);
        base.position.y = 6;
        group.add(base);

        const cap = new THREE.Mesh(new THREE.BoxGeometry(obs.w * 1.04, 12, obs.h * 1.04), trimMat);
        cap.position.y = h + 4;
        group.add(cap);

        group.position.set(obs.x + obs.w / 2, 0, obs.y + obs.h / 2);
        this.worldGroup.add(group);
      } else if (obs.kind === 'altar') {
        const group = new THREE.Group();
        const body = new THREE.Mesh(new THREE.BoxGeometry(obs.w, 34, obs.h), pillarMat);
        body.position.y = 17;
        body.castShadow = true;
        body.receiveShadow = true;
        group.add(body);

        const slab = new THREE.Mesh(new THREE.BoxGeometry(obs.w * 0.72, 4, obs.h * 0.56), altarGlowMat);
        slab.position.y = 36;
        group.add(slab);

        group.position.set(obs.x + obs.w / 2, 0, obs.y + obs.h / 2);
        this.worldGroup.add(group);
      }
    }

    // 3D Doorway Archways between rooms
    if (dungeon) {
      for (const arch of dungeon.archways) {
        const archGroup = new THREE.Group();
        const span = 188;
        const pillarH = 92;
        const leftJamb = new THREE.Mesh(new THREE.BoxGeometry(18, pillarH, 22), pillarMat);
        leftJamb.position.set(-span / 2, pillarH / 2, 0);
        leftJamb.castShadow = true;
        const rightJamb = new THREE.Mesh(new THREE.BoxGeometry(18, pillarH, 22), pillarMat);
        rightJamb.position.set(span / 2, pillarH / 2, 0);
        rightJamb.castShadow = true;
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(span + 28, 18, 26), trimMat);
        lintel.position.set(0, pillarH + 6, 0);
        lintel.castShadow = true;
        archGroup.add(leftJamb, rightJamb, lintel);
        archGroup.position.set(arch.x, 0, arch.y);
        if (arch.orientation === 'vertical') {
          archGroup.rotation.y = Math.PI / 2;
        }
        this.worldGroup.add(archGroup);
      }
    }

    // 3D Wrought-Iron Braziers with glowing flames
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2a252e, roughness: 0.5, metalness: 0.75 });
    for (const b of world.braziers) {
      const group = new THREE.Group();
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(8, 14, 34, 8), ironMat);
      stand.position.y = 17;
      stand.castShadow = true;
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(18, 10, 12, 8), ironMat);
      bowl.position.y = 36;
      const colorHex = b.color ? parseInt(b.color.replace('#', ''), 16) : 0xff8c38;
      const flameMat = new THREE.MeshBasicMaterial({ color: colorHex });
      const flame = new THREE.Mesh(new THREE.ConeGeometry(10, 24, 7), flameMat);
      flame.position.y = 50;
      group.add(stand, bowl, flame);
      group.position.set(b.x, 0, b.y);
      this.worldGroup.add(group);
      this.brazierFlames.push({ mesh: flame, x: b.x, y: b.y, phase: b.phase, color: colorHex });
    }

    // Destructible Barrels & Bone Urns
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4426, roughness: 0.85 });
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x3b3842, roughness: 0.5, metalness: 0.7 });
    const urnMat = new THREE.MeshStandardMaterial({ color: 0x8c8478, roughness: 0.75 });
    for (const prop of state.destructibles) {
      const group = new THREE.Group();
      if (prop.kind === 'barrel') {
        const body = new THREE.Mesh(new THREE.CylinderGeometry(13, 12, 28, 10), woodMat);
        body.position.y = 14;
        body.castShadow = true;
        const band1 = new THREE.Mesh(new THREE.CylinderGeometry(13.6, 13.6, 3, 10), bandMat);
        band1.position.y = 8;
        const band2 = new THREE.Mesh(new THREE.CylinderGeometry(13.6, 13.6, 3, 10), bandMat);
        band2.position.y = 20;
        group.add(body, band1, band2);
      } else {
        const base = new THREE.Mesh(new THREE.CylinderGeometry(11, 8, 22, 10), urnMat);
        base.position.y = 11;
        base.castShadow = true;
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(7, 9, 8, 10), urnMat);
        neck.position.y = 25;
        group.add(base, neck);
      }
      group.position.set(prop.x, 0, prop.y);
      this.worldGroup.add(group);
      this.propMeshes.set(prop.id, group);
    }

    // Interactive Shrines
    for (const shrine of state.shrines) {
      const group = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(20, 26, 18, 8), pillarMat);
      base.position.y = 9;
      base.castShadow = true;
      const trim = new THREE.Mesh(new THREE.CylinderGeometry(22, 22, 4, 8), trimMat);
      trim.position.y = 19;

      const lightColor =
        shrine.kind === 'frenzy' ? 0x52d6ff : shrine.kind === 'brutality' ? 0xff7038 : 0x52e088;
      const crystalMat = new THREE.MeshStandardMaterial({
        color: lightColor,
        emissive: lightColor,
        emissiveIntensity: 1.5,
        roughness: 0.2,
      });
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(14, 0), crystalMat);
      crystal.position.y = 48;
      group.add(base, trim, crystal);
      group.position.set(shrine.x, 0, shrine.y);
      this.worldGroup.add(group);
      this.shrineMeshes.set(shrine.id, { group, crystal, lightColor });
    }

    // Treasure Chests
    for (const chest of state.chests) {
      const group = new THREE.Group();
      const chestMat = new THREE.MeshStandardMaterial({
        color: chest.isRare ? 0x6b451c : 0x4c3524,
        roughness: 0.7,
      });
      const metalMat = new THREE.MeshStandardMaterial({
        color: chest.isRare ? 0xd9ad4e : 0x6c6e78,
        roughness: 0.35,
        metalness: 0.8,
      });
      const box = new THREE.Mesh(new THREE.BoxGeometry(36, 20, 24), chestMat);
      box.position.y = 10;
      box.castShadow = true;
      const clasp = new THREE.Mesh(new THREE.BoxGeometry(8, 8, 25), metalMat);
      clasp.position.y = 14;

      const lidPivot = new THREE.Group();
      lidPivot.position.set(0, 20, -12);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(38, 10, 26), chestMat);
      lid.position.set(0, 4, 12);
      const lidBand = new THREE.Mesh(new THREE.BoxGeometry(40, 3, 27), metalMat);
      lidBand.position.set(0, 6, 12);
      lidPivot.add(lid, lidBand);

      group.add(box, clasp, lidPivot);
      group.position.set(chest.x, 0, chest.y);
      this.worldGroup.add(group);
      this.chestMeshes.set(chest.id, { group, lid: lidPivot });
    }

    // Fog of War shroud InstancedMesh (1 quad per tile)
    if (dungeon) {
      this.fogCols = dungeon.cols;
      this.fogRows = dungeon.rows;
      const totalTiles = this.fogCols * this.fogRows;
      const fogGeo = new THREE.PlaneGeometry(world.tileSize + 2, world.tileSize + 2);
      fogGeo.rotateX(-Math.PI / 2);
      const fogMat = new THREE.MeshBasicMaterial({
        color: 0x050409,
        transparent: true,
        opacity: 0.94,
        depthWrite: false,
      });
      this.fogMesh = new THREE.InstancedMesh(fogGeo, fogMat, totalTiles);
      this.fogMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.worldGroup.add(this.fogMesh);
    }
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
    }
  }

  private createExileRig(): EntityRig {
    const group = new THREE.Group();
    const armorMat = new THREE.MeshStandardMaterial({
      color: 0x3b4152,
      roughness: 0.45,
      metalness: 0.65,
    });
    const cloakMat = new THREE.MeshStandardMaterial({
      color: 0x6b1c26,
      roughness: 0.85,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xc9a15a,
      roughness: 0.35,
      metalness: 0.75,
    });
    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0xdce4f0,
      emissive: 0x4a5b70,
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.9,
    });
    const orbMat = new THREE.MeshStandardMaterial({
      color: 0x58c4ff,
      emissive: 0x38a8ff,
      emissiveIntensity: 1.8,
      roughness: 0.15,
    });

    // Legs
    const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(8, 16, 8), armorMat);
    leftLeg.position.set(0, 8, -6);
    const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(8, 16, 8), armorMat);
    rightLeg.position.set(0, 8, 6);
    group.add(leftLeg, rightLeg);

    // Armored torso + pauldrons
    const torso = new THREE.Mesh(new THREE.BoxGeometry(16, 22, 20), armorMat);
    torso.position.set(0, 26, 0);
    torso.castShadow = true;
    group.add(torso);

    const cloak = new THREE.Mesh(new THREE.BoxGeometry(6, 24, 18), cloakMat);
    cloak.position.set(-10, 23, 0);
    cloak.rotation.z = 0.18;
    group.add(cloak);

    const pauldronL = new THREE.Mesh(new THREE.SphereGeometry(7, 8, 8), trimMat);
    pauldronL.position.set(0, 35, -12);
    const pauldronR = new THREE.Mesh(new THREE.SphereGeometry(7, 8, 8), trimMat);
    pauldronR.position.set(0, 35, 12);
    group.add(pauldronL, pauldronR);

    // Hooded helm + glowing eyes
    const helm = new THREE.Mesh(new THREE.DodecahedronGeometry(9, 0), armorMat);
    helm.position.set(1, 44, 0);
    helm.castShadow = true;
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(4, 3, 10),
      new THREE.MeshBasicMaterial({ color: 0xffd275 })
    );
    visor.position.set(8, 44, 0);
    group.add(helm, visor);

    // Right arm + Greatsword (forward = +X)
    const rightArm = new THREE.Group();
    rightArm.position.set(4, 32, 13);
    const hilt = new THREE.Mesh(new THREE.BoxGeometry(10, 3, 3), trimMat);
    hilt.position.set(6, 0, 0);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 12), trimMat);
    guard.position.set(11, 0, 0);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(34, 2.2, 5.5), bladeMat);
    blade.position.set(28, 0, 0);
    blade.castShadow = true;
    rightArm.add(hilt, guard, blade);
    group.add(rightArm);

    // Left arm + Arcane Focus Orb
    const leftArm = new THREE.Group();
    leftArm.position.set(4, 30, -13);
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(5.5, 1), orbMat);
    orb.position.set(12, 2, -2);
    leftArm.add(orb);
    group.add(leftArm);

    return {
      group,
      bodyMat: armorMat,
      rightArm,
      leftArm,
      leftLeg,
      rightLeg,
      baseColor: 0x3b4152,
    };
  }

  private createEnemyRig(enemy: Enemy): EntityRig {
    const group = new THREE.Group();
    let baseColor = 0x5c6858;
    let scale = 1;

    if (enemy.kind === 'archer') {
      baseColor = 0x5b4475;
    } else if (enemy.kind === 'brute') {
      baseColor = 0x6b3230;
      scale = 1.38;
    } else if (enemy.isBoss) {
      baseColor = 0x2a1a22;
      scale = 1.85;
    }

    const bodyMat = new THREE.MeshStandardMaterial({
      color: baseColor,
      roughness: enemy.isBoss ? 0.4 : 0.78,
      metalness: enemy.isBoss ? 0.65 : 0.15,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: enemy.isBoss ? 0xd94426 : enemy.isElite ? 0xe8be54 : 0x8b7e74,
      emissive: enemy.isBoss ? 0xc22818 : 0x000000,
      emissiveIntensity: enemy.isBoss ? 1.1 : 0,
      roughness: 0.4,
      metalness: 0.6,
    });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(15, 22, 18), bodyMat);
    torso.position.y = 22;
    torso.castShadow = true;
    group.add(torso);

    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(8, 0), bodyMat);
    head.position.set(2, 39, 0);
    head.castShadow = true;
    group.add(head);

    const eyeColor = enemy.isBoss ? 0xff4224 : enemy.kind === 'archer' ? 0xd47eff : 0xff6242;
    const eyes = new THREE.Mesh(
      new THREE.BoxGeometry(3, 2.5, 9),
      new THREE.MeshBasicMaterial({ color: eyeColor })
    );
    eyes.position.set(8, 40, 0);
    group.add(eyes);

    const rightArm = new THREE.Group();
    rightArm.position.set(4, 28, 12);

    if (enemy.kind === 'archer') {
      const bow = new THREE.Mesh(new THREE.TorusGeometry(11, 1.5, 6, 12, Math.PI), accentMat);
      bow.rotation.z = -Math.PI / 2;
      bow.position.set(12, 0, -6);
      const arrow = new THREE.Mesh(
        new THREE.BoxGeometry(18, 1.8, 1.8),
        new THREE.MeshBasicMaterial({ color: 0xc878ff })
      );
      arrow.position.set(14, 0, -6);
      rightArm.add(bow, arrow);
    } else if (enemy.kind === 'brute' || enemy.isBoss) {
      const weaponLen = enemy.isBoss ? 36 : 26;
      const cleaver = new THREE.Mesh(
        new THREE.BoxGeometry(weaponLen, 3, enemy.isBoss ? 7 : 6),
        enemy.isBoss
          ? new THREE.MeshStandardMaterial({
              color: 0xff5a26,
              emissive: 0xff3b18,
              emissiveIntensity: 1.6,
              roughness: 0.25,
            })
          : accentMat
      );
      cleaver.position.set(weaponLen * 0.55, 0, 0);
      cleaver.castShadow = true;
      rightArm.add(cleaver);

      // Horns on Brute & Boss
      const hornL = new THREE.Mesh(new THREE.ConeGeometry(3, 12, 6), accentMat);
      hornL.position.set(2, 48, -7);
      hornL.rotation.x = -0.35;
      const hornR = new THREE.Mesh(new THREE.ConeGeometry(3, 12, 6), accentMat);
      hornR.position.set(2, 48, 7);
      hornR.rotation.x = 0.35;
      group.add(hornL, hornR);

      if (enemy.isBoss) {
        // Boss crimson cape & horned crown
        const mantle = new THREE.Mesh(
          new THREE.BoxGeometry(5, 28, 22),
          new THREE.MeshStandardMaterial({ color: 0x6e141a, roughness: 0.85 })
        );
        mantle.position.set(-10, 22, 0);
        mantle.rotation.z = 0.22;
        group.add(mantle);
      }
    } else {
      // Thrall reaching claws
      const claw = new THREE.Mesh(new THREE.BoxGeometry(14, 4, 4), bodyMat);
      claw.position.set(7, 0, 0);
      rightArm.add(claw);
    }
    group.add(rightArm);

    let eliteHalo: THREE.Object3D | undefined;
    if (enemy.isElite) {
      const haloColor = enemy.isBoss ? 0xff4526 : 0xffd24d;
      const haloMat = new THREE.MeshBasicMaterial({
        color: haloColor,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
      });
      const halo = new THREE.Mesh(new THREE.RingGeometry(18, 22, 24), haloMat);
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 1.5;
      group.add(halo);
      eliteHalo = halo;

      // Floating golden crown crest above head
      const crown = new THREE.Mesh(
        new THREE.OctahedronGeometry(4.5, 0),
        new THREE.MeshBasicMaterial({ color: haloColor })
      );
      crown.position.set(0, 56, 0);
      group.add(crown);
    }

    let phaseAura: THREE.Object3D | undefined;
    if (enemy.isBoss) {
      const aura = new THREE.Mesh(
        new THREE.RingGeometry(24, 30, 32),
        new THREE.MeshBasicMaterial({
          color: 0xff2e14,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.8,
        })
      );
      aura.rotation.x = -Math.PI / 2;
      aura.position.y = 2;
      aura.visible = false;
      group.add(aura);
      phaseAura = aura;
    }

    group.scale.setScalar(scale);

    return {
      group,
      bodyMat,
      rightArm,
      eliteHalo,
      phaseAura,
      baseColor,
    };
  }

  public render(state: GameState): void {
    if (this.webglAvailable) {
      if (this.builtWorldRef !== state.world) {
        this.rebuildWorld(state);
      }
      this.updateCamera(state);
      this.updateFogShroud(state);
      this.updateWorldInteractables(state);
      this.updateEntities(state);
      this.updateTransientVfxAndLights(state);

      if (this.usePostProcessing && this.composer) {
        try {
          this.composer.render();
        } catch {
          this.usePostProcessing = false;
          this.renderer.render(this.scene, this.camera);
        }
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    }

    this.render2DOverlay(state);
  }

  private updateCamera(state: GameState): void {
    const shakeX = state.shakeIntensity > 0 ? (Math.random() - 0.5) * state.shakeIntensity * 2.2 : 0;
    const shakeZ = state.shakeIntensity > 0 ? (Math.random() - 0.5) * state.shakeIntensity * 2.2 : 0;

    const cx = state.camera.x + shakeX;
    const cz = state.camera.y + shakeZ;

    // Classic ~45° isometric offset
    this.camera.position.set(cx + 390, 500, cz + 390);
    this.camera.lookAt(cx, 0, cz);

    const dirLight = this.scene.userData.dirLight as THREE.DirectionalLight | undefined;
    if (dirLight) {
      dirLight.position.set(cx + 280, 580, cz + 220);
      dirLight.target.position.set(cx, 0, cz);
    }
  }

  private updateFogShroud(state: GameState): void {
    const dungeon = state.world.dungeon;
    if (!dungeon || !this.fogMesh) return;

    const tileSize = state.world.tileSize;
    const { cols, rows, fog } = dungeon;
    let idx = 0;

    for (let ty = 0; ty < rows; ty++) {
      for (let tx = 0; tx < cols; tx++) {
        const f = fog[idx];
        if (f === 2) {
          // Currently visible -> hide shroud tile
          this.fogDummy.position.set(0, -500, 0);
          this.fogDummy.scale.set(0.001, 0.001, 0.001);
        } else if (f === 1) {
          // Explored but outside current vision -> subtle dim veil on floor
          this.fogDummy.position.set((tx + 0.5) * tileSize, 82, (ty + 0.5) * tileSize);
          this.fogDummy.scale.set(0.88, 1, 0.88);
        } else {
          // Unexplored -> solid dark canopy above walls
          this.fogDummy.position.set((tx + 0.5) * tileSize, 86, (ty + 0.5) * tileSize);
          this.fogDummy.scale.set(1.04, 1, 1.04);
        }
        this.fogDummy.updateMatrix();
        this.fogMesh.setMatrixAt(idx, this.fogDummy.matrix);
        idx++;
      }
    }
    this.fogMesh.instanceMatrix.needsUpdate = true;
  }

  private updateWorldInteractables(state: GameState): void {
    // Flicker brazier flames & assign nearest 6 brazier PointLights
    const scoredBraziers = this.brazierFlames
      .map((b) => ({
        b,
        distSq: (b.x - state.camera.x) ** 2 + (b.y - state.camera.y) ** 2,
      }))
      .sort((a, b) => a.distSq - b.distSq);

    for (let i = 0; i < this.brazierFlames.length; i++) {
      const bf = this.brazierFlames[i];
      const flicker = 0.88 + Math.sin(state.time * 11 + bf.phase) * 0.14;
      bf.mesh.scale.set(flicker, 0.9 + Math.cos(state.time * 14 + bf.phase) * 0.2, flicker);
    }

    for (let i = 0; i < this.brazierLights.length; i++) {
      const pl = this.brazierLights[i];
      const entry = scoredBraziers[i];
      if (entry && entry.distSq < 950 * 950) {
        const flicker = 1.0 + Math.sin(state.time * 12 + entry.b.phase) * 0.16;
        pl.color.setHex(entry.b.color);
        pl.intensity = 2200 * flicker;
        pl.position.set(entry.b.x, 66, entry.b.y);
      } else {
        pl.intensity = 0;
      }
    }

    // Destructibles visibility
    for (const prop of state.destructibles) {
      const mesh = this.propMeshes.get(prop.id);
      if (mesh) mesh.visible = !prop.broken;
    }

    // Shrines crystal bob & dim when used
    for (const shrine of state.shrines) {
      const s = this.shrineMeshes.get(shrine.id);
      if (!s) continue;
      if (shrine.used) {
        s.crystal.visible = false;
      } else {
        s.crystal.visible = true;
        s.crystal.rotation.y = state.time * 1.8;
        s.crystal.position.y = 48 + Math.sin(state.time * 3.2) * 5;
      }
    }

    // Chests lid open animation
    for (const chest of state.chests) {
      const c = this.chestMeshes.get(chest.id);
      if (!c) continue;
      c.lid.rotation.x = chest.opened ? -1.15 : 0;
    }

    // Descent Portal
    if (state.portal && state.portal.active) {
      if (!this.portalGroup) {
        const g = new THREE.Group();
        const ringMat = new THREE.MeshBasicMaterial({ color: 0xb66eff });
        const torus = new THREE.Mesh(new THREE.TorusGeometry(32, 4.5, 10, 28), ringMat);
        torus.position.y = 42;
        const innerMat = new THREE.MeshBasicMaterial({
          color: 0x6224cc,
          transparent: true,
          opacity: 0.65,
          side: THREE.DoubleSide,
        });
        const disc = new THREE.Mesh(new THREE.CircleGeometry(29, 24), innerMat);
        disc.position.y = 42;
        g.add(torus, disc);
        this.worldGroup.add(g);
        this.portalGroup = g;
      }
      this.portalGroup.visible = true;
      this.portalGroup.position.set(state.portal.x, 0, state.portal.y);
      this.portalGroup.rotation.y = state.time * 1.6;
    } else if (this.portalGroup) {
      this.portalGroup.visible = false;
    }
  }

  private updateEntities(state: GameState): void {
    const { player } = state;

    // Update Player 3D Rig & subtle player lantern light
    this.playerRig.group.visible = !player.dead;
    this.playerRig.group.position.set(player.x, Math.abs(Math.sin(player.walkPhase)) * 3.5, player.y);
    this.playerRig.group.rotation.y = -player.facing;
    this.playerLight.position.set(player.x, 78, player.y);

    // Walk leg stride
    if (this.playerRig.leftLeg && this.playerRig.rightLeg) {
      const swing = Math.hypot(player.vx, player.vy) > 10 ? Math.sin(player.walkPhase) * 0.55 : 0;
      this.playerRig.leftLeg.rotation.z = swing;
      this.playerRig.rightLeg.rotation.z = -swing;
    }

    // Weapon swing / spell cast arm animation
    if (this.playerRig.rightArm && this.playerRig.leftArm) {
      if (player.attackAnimTimer > 0 && player.attackAnimKind === 'cleave') {
        const p = 1 - player.attackAnimTimer / Math.max(0.01, player.attackAnimDuration);
        this.playerRig.rightArm.rotation.y = -1.35 + p * 2.7;
      } else {
        this.playerRig.rightArm.rotation.y = -0.35;
      }
      if (player.attackAnimTimer > 0 && player.attackAnimKind === 'cast') {
        this.playerRig.leftArm.position.x = 12;
      } else {
        this.playerRig.leftArm.position.x = 4;
      }
    }

    // Hit flash on player
    this.playerRig.bodyMat.emissive.setHex(player.hitFlashTimer > 0 ? 0xcc2424 : 0x000000);
    this.playerRig.bodyMat.emissiveIntensity = player.hitFlashTimer > 0 ? 0.9 : 0;

    // Sync Enemies
    const activeIds = new Set<string>();
    for (const enemy of state.enemies) {
      activeIds.add(enemy.id);
      let rig = this.enemyRigs.get(enemy.id);
      if (!rig) {
        rig = this.createEnemyRig(enemy);
        this.dynamicGroup.add(rig.group);
        this.enemyRigs.set(enemy.id, rig);
      }

      const fogVal = getFogStateAtWorld(state.world, enemy.x, enemy.y);
      rig.group.visible = fogVal >= 1 || Boolean(enemy.bossAwakened);

      const bob = Math.abs(Math.sin(enemy.walkPhase)) * 3;
      rig.group.position.set(enemy.x, bob, enemy.y);
      rig.group.rotation.y = -enemy.facing;

      if (rig.eliteHalo) {
        rig.eliteHalo.rotation.z = state.time * 1.4;
      }
      if (rig.phaseAura) {
        rig.phaseAura.visible = enemy.bossPhase === 2;
        if (enemy.bossPhase === 2) {
          const s = 1 + Math.sin(state.time * 7) * 0.14;
          rig.phaseAura.scale.set(s, s, 1);
        }
      }

      if (enemy.hitFlashTimer > 0) {
        rig.bodyMat.emissive.setHex(0xffffff);
        rig.bodyMat.emissiveIntensity = 0.85;
      } else if (enemy.chillTimer > 0) {
        rig.bodyMat.emissive.setHex(0x3ba8ff);
        rig.bodyMat.emissiveIntensity = 0.55;
      } else {
        rig.bodyMat.emissive.setHex(0x000000);
        rig.bodyMat.emissiveIntensity = 0;
      }
    }

    for (const [id, rig] of this.enemyRigs.entries()) {
      if (!activeIds.has(id)) {
        this.dynamicGroup.remove(rig.group);
        this.enemyRigs.delete(id);
      }
    }
  }

  private updateTransientVfxAndLights(state: GameState): void {
    this.clearGroup(this.transientGroup);

    let skillLightIdx = 0;
    const assignSkillLight = (x: number, y: number, z: number, color: number, intensity: number) => {
      if (skillLightIdx >= this.skillLights.length) return;
      const pl = this.skillLights[skillLightIdx++];
      pl.color.setHex(color);
      pl.intensity = intensity;
      pl.position.set(x, y, z);
    };

    // 1. Ground Decals (scorch, frost, blood)
    for (const d of state.decals) {
      const baseAlpha = d.kind === 'frost' ? 0.22 : d.kind === 'scorch' ? 0.42 : 0.48;
      const alpha = Math.max(0, 1 - d.elapsed / d.duration) * baseAlpha;
      const color = d.kind === 'frost' ? 0x6ad8ff : d.kind === 'scorch' ? 0x1a1110 : 0x5c1016;
      const mesh = new THREE.Mesh(
        this.sharedDiscGeo,
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: alpha, depthWrite: false })
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(d.x, 0.45, d.y);
      mesh.scale.setScalar(d.radius);
      this.transientGroup.add(mesh);
    }

    // 2. Boss Ground Telegraphs (glowing 3D warning indicators + charge-up fill!)
    for (const t of state.bossTelegraphs) {
      const progress = Math.min(1, t.elapsed / Math.max(0.01, t.duration));
      if (t.kind === 'slam' || t.kind === 'nova') {
        const outer = new THREE.Mesh(
          this.sharedRingGeo,
          new THREE.MeshBasicMaterial({
            color: 0xff3020,
            transparent: true,
            opacity: 0.9,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        outer.rotation.x = -Math.PI / 2;
        outer.position.set(t.x, 1.4, t.y);
        outer.scale.setScalar(t.radius);
        this.transientGroup.add(outer);

        const fill = new THREE.Mesh(
          this.sharedDiscGeo,
          new THREE.MeshBasicMaterial({
            color: 0xff4828,
            transparent: true,
            opacity: 0.22 + progress * 0.36,
            depthWrite: false,
          })
        );
        fill.rotation.x = -Math.PI / 2;
        fill.position.set(t.x, 1.1, t.y);
        fill.scale.setScalar(Math.max(4, t.radius * progress));
        this.transientGroup.add(fill);

        assignSkillLight(t.x, 55, t.y, 0xff2818, 2800 * (0.6 + progress * 0.6));
      } else if (t.kind === 'sunder') {
        const group = new THREE.Group();
        group.position.set(t.x, 1.3, t.y);
        group.rotation.y = -t.angle;

        const outline = new THREE.Mesh(
          new THREE.PlaneGeometry(t.length, t.width),
          new THREE.MeshBasicMaterial({
            color: 0xff381c,
            transparent: true,
            opacity: 0.26,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        outline.rotation.x = -Math.PI / 2;
        outline.position.x = t.length / 2;
        group.add(outline);

        const charge = new THREE.Mesh(
          new THREE.PlaneGeometry(Math.max(6, t.length * progress), t.width * 0.9),
          new THREE.MeshBasicMaterial({
            color: 0xff7a28,
            transparent: true,
            opacity: 0.58,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        charge.rotation.x = -Math.PI / 2;
        charge.position.set((t.length * progress) / 2, 0.3, 0);
        group.add(charge);

        this.transientGroup.add(group);
        assignSkillLight(
          t.x + Math.cos(t.angle) * t.length * 0.5,
          48,
          t.y + Math.sin(t.angle) * t.length * 0.5,
          0xff5220,
          2600
        );
      }
    }

    // 3. Projectiles (Fireballs, Enemy Bolts, Boss Orbs) + Dynamic Lights!
    for (const p of state.projectiles) {
      const hex = parseInt(p.color.replace('#', ''), 16) || 0xff7a2b;
      const core = new THREE.Mesh(
        this.sharedSphereGeo,
        new THREE.MeshBasicMaterial({ color: hex })
      );
      core.position.set(p.x, 26, p.y);
      core.scale.setScalar(p.radius * 1.15);
      this.transientGroup.add(core);

      const halo = new THREE.Mesh(
        this.sharedSphereGeo,
        new THREE.MeshBasicMaterial({ color: 0xffe29c, transparent: true, opacity: 0.5 })
      );
      halo.position.set(p.x, 26, p.y);
      halo.scale.setScalar(p.radius * 1.85);
      this.transientGroup.add(halo);

      if (p.owner === 'player') {
        assignSkillLight(p.x, 38, p.y, 0xff7824, 2400);
      }
    }

    // 4. Visual Effects (Cleave arc, Frost Nova ring, Explosion sphere, Flame Dash trail, Boss Slam)
    for (const fx of state.effects) {
      const t = Math.min(1, fx.elapsed / Math.max(0.01, fx.duration));
      const inv = 1 - t;
      const hex = parseInt(fx.color.replace('#', ''), 16) || 0xff9842;

      if (fx.kind === 'cleave') {
        const arcGeo = new THREE.RingGeometry(fx.radius * 0.55, fx.radius, 20, 1, -Math.PI * 0.45, Math.PI * 0.9);
        const mesh = new THREE.Mesh(
          arcGeo,
          new THREE.MeshBasicMaterial({
            color: 0xffe2a2,
            transparent: true,
            opacity: inv * 0.85,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        mesh.rotation.x = -Math.PI / 2;
        mesh.rotation.z = fx.angle;
        mesh.position.set(fx.x, 22, fx.y);
        this.transientGroup.add(mesh);
      } else if (fx.kind === 'frostNova') {
        const r = Math.max(6, fx.radius * (0.25 + 0.8 * t));
        const ring = new THREE.Mesh(
          this.sharedRingGeo,
          new THREE.MeshBasicMaterial({
            color: 0x7ce4ff,
            transparent: true,
            opacity: inv * 0.9,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(fx.x, 10, fx.y);
        ring.scale.setScalar(r);
        this.transientGroup.add(ring);
        assignSkillLight(fx.x, 46, fx.y, 0x52d6ff, 3000 * inv);
      } else if (fx.kind === 'explosion' || fx.kind === 'bossSlam' || fx.kind === 'deathBurst') {
        const r = Math.max(6, fx.radius * (0.3 + 0.75 * t));
        const blast = new THREE.Mesh(
          this.sharedSphereGeo,
          new THREE.MeshBasicMaterial({
            color: hex,
            transparent: true,
            opacity: inv * 0.65,
            depthWrite: false,
          })
        );
        blast.position.set(fx.x, 16, fx.y);
        blast.scale.set(r, r * 0.45, r);
        this.transientGroup.add(blast);
        assignSkillLight(fx.x, 48, fx.y, hex, 3200 * inv);
      } else if (fx.kind === 'dashTrail' || fx.kind === 'bossSunder') {
        const ribbon = new THREE.Mesh(
          this.sharedBoxGeo,
          new THREE.MeshBasicMaterial({
            color: hex,
            transparent: true,
            opacity: inv * 0.72,
            depthWrite: false,
          })
        );
        ribbon.position.set(
          fx.x + Math.cos(fx.angle) * (fx.radius * 0.5),
          14,
          fx.y + Math.sin(fx.angle) * (fx.radius * 0.5)
        );
        ribbon.rotation.y = -fx.angle;
        ribbon.scale.set(Math.max(10, fx.radius), 8, fx.kind === 'bossSunder' ? 48 : 22);
        this.transientGroup.add(ribbon);
        assignSkillLight(ribbon.position.x, 38, ribbon.position.z, hex, 2200 * inv);
      } else if (fx.kind === 'levelUp' || fx.kind === 'shrinePulse' || fx.kind === 'flask') {
        const beam = new THREE.Mesh(
          this.sharedCylGeo,
          new THREE.MeshBasicMaterial({
            color: hex,
            transparent: true,
            opacity: inv * 0.45,
            depthWrite: false,
          })
        );
        beam.position.set(fx.x, 70, fx.y);
        beam.scale.set(22 + t * 28, 140, 22 + t * 28);
        this.transientGroup.add(beam);
      }
    }

    // 5. 3D Particles (sparks, shards, embers)
    const maxParticles = Math.min(state.particles.length, 90);
    for (let i = 0; i < maxParticles; i++) {
      const pt = state.particles[i];
      const inv = Math.max(0, 1 - pt.elapsed / Math.max(0.01, pt.duration));
      const hex = parseInt(pt.color.replace('#', ''), 16) || 0xffa24d;
      const mesh = new THREE.Mesh(
        this.sharedBoxGeo,
        new THREE.MeshBasicMaterial({
          color: hex,
          transparent: true,
          opacity: inv * 0.9,
          depthWrite: false,
        })
      );
      mesh.position.set(pt.x, 14 + (1 - inv) * 24, pt.y);
      const s = pt.size * (0.6 + inv * 0.9);
      mesh.scale.set(s, s, s);
      this.transientGroup.add(mesh);
    }

    // 6. Ground Loot & Support Gem Vertical Glow Beams
    for (const g of state.groundLoot) {
      const style = RARITY_STYLES[g.item.rarity];
      const beamH = g.item.rarity === 'unique' ? 140 : g.item.rarity === 'rare' ? 110 : 62;
      const beam = new THREE.Mesh(
        this.sharedCylGeo,
        new THREE.MeshBasicMaterial({
          color: style.beamHex,
          transparent: true,
          opacity: g.item.rarity === 'normal' ? 0.25 : 0.48,
          depthWrite: false,
        })
      );
      beam.position.set(g.x, beamH / 2, g.y);
      beam.scale.set(3.2, beamH, 3.2);
      this.transientGroup.add(beam);
    }

    for (const gg of state.groundGems) {
      const def = SUPPORT_GEMS[gg.gem.kind];
      const hex = def.color === 'green' ? 0x49e082 : def.color === 'red' ? 0xff4d4d : 0x4da6ff;
      const beam = new THREE.Mesh(
        this.sharedCylGeo,
        new THREE.MeshBasicMaterial({
          color: hex,
          transparent: true,
          opacity: 0.62,
          depthWrite: false,
        })
      );
      beam.position.set(gg.x, 60, gg.y);
      beam.scale.set(4, 120, 4);
      this.transientGroup.add(beam);
    }

    // Turn off any unused skill lights
    for (let i = skillLightIdx; i < this.skillLights.length; i++) {
      this.skillLights[i].intensity = 0;
    }
  }

  private render2DOverlay(state: GameState): void {
    const ctx = this.overlayCtx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    // 1. Enemy overhead health bars (non-boss damaged or elite/hovered enemies)
    for (const enemy of state.enemies) {
      if (enemy.isBoss) continue;
      if (enemy.life >= enemy.maxLife && !enemy.isElite && state.hoveredEnemyId !== enemy.id) {
        continue;
      }
      if (getFogStateAtWorld(state.world, enemy.x, enemy.y) === 0) continue;

      const pos = this.worldToScreen(enemy.x, enemy.y, enemy.kind === 'brute' ? 76 : 58);
      if (pos.x < -60 || pos.x > this.width + 60 || pos.y < -40 || pos.y > this.height + 40) continue;

      const barW = enemy.isElite ? 62 : 44;
      const barH = enemy.isElite ? 6 : 5;
      const bx = Math.round(pos.x - barW / 2);
      const by = Math.round(pos.y);

      ctx.fillStyle = 'rgba(10, 8, 14, 0.86)';
      ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
      ctx.fillStyle = enemy.isElite ? '#e8b848' : '#cc2c38';
      ctx.fillRect(bx, by, Math.max(0, barW * (enemy.life / Math.max(1, enemy.maxLife))), barH);
    }

    // 2. Interactive Shrine / Chest / Portal world labels when nearby
    for (const shrine of state.shrines) {
      if (shrine.used) continue;
      if (getFogStateAtWorld(state.world, shrine.x, shrine.y) < 1) continue;
      const pos = this.worldToScreen(shrine.x, shrine.y, 70);
      this.drawWorldPill(ctx, pos.x, pos.y, shrine.name, '#6ad8ff', 'rgba(12, 22, 34, 0.88)');
    }

    for (const chest of state.chests) {
      if (chest.opened) continue;
      if (getFogStateAtWorld(state.world, chest.x, chest.y) < 1) continue;
      const pos = this.worldToScreen(chest.x, chest.y, 44);
      this.drawWorldPill(
        ctx,
        pos.x,
        pos.y,
        chest.name,
        chest.isRare ? '#ffd76a' : '#d8d2c2',
        'rgba(28, 20, 12, 0.88)'
      );
    }

    if (state.portal && state.portal.active) {
      const pos = this.worldToScreen(state.portal.x, state.portal.y, 88);
      this.drawWorldPill(
        ctx,
        pos.x,
        pos.y,
        `Descent Portal — Floor ${state.portal.targetFloor} (Click / E)`,
        '#d7a3ff',
        'rgba(24, 12, 42, 0.94)'
      );
    }

    // 3. Ground Loot clickable PoE-style labels
    ctx.font = '600 12px "Cinzel", Georgia, serif';
    for (const g of state.groundLoot) {
      const pos = this.worldToScreen(g.x, g.y, 26);
      const style = RARITY_STYLES[g.item.rarity];
      const text = g.item.name;
      const padX = 9;
      const h = 22;
      const w = Math.ceil(ctx.measureText(text).width) + padX * 2;
      const x = Math.round(pos.x - w / 2);
      const y = Math.round(pos.y - h / 2);

      g.screenBounds = { x, y, w, h };

      const hovered = state.hoveredLootId === g.id;
      ctx.fillStyle = hovered ? 'rgba(42, 34, 24, 0.96)' : style.bg;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = hovered ? '#ffffff' : style.border;
      ctx.lineWidth = hovered ? 1.8 : 1.2;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

      ctx.fillStyle = style.text;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x + w / 2, y + h / 2 + 0.5);
    }

    // 4. Ground Support Gem clickable labels
    for (const gg of state.groundGems) {
      const pos = this.worldToScreen(gg.x, gg.y, 28);
      const def = SUPPORT_GEMS[gg.gem.kind];
      const text = `◆ ${def.name} Support`;
      const padX = 10;
      const h = 23;
      const w = Math.ceil(ctx.measureText(text).width) + padX * 2;
      const x = Math.round(pos.x - w / 2);
      const y = Math.round(pos.y - h / 2);
      gg.screenBounds = { x, y, w, h };

      const border = def.color === 'green' ? '#49e082' : def.color === 'red' ? '#ff6464' : '#58a8ff';
      const hovered = state.hoveredGemId === gg.id;
      ctx.fillStyle = hovered ? 'rgba(20, 42, 38, 0.98)' : 'rgba(10, 26, 28, 0.94)';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = hovered ? '#ffffff' : border;
      ctx.lineWidth = hovered ? 2 : 1.4;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

      ctx.fillStyle = border;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x + w / 2, y + h / 2 + 0.5);
    }

    // 5. Floating combat text
    for (const ft of state.floatingTexts) {
      const progress = ft.elapsed / Math.max(0.01, ft.duration);
      const alpha = Math.max(0, 1 - Math.pow(progress, 1.8));
      const pos = this.worldToScreen(ft.x, ft.y, 46 + progress * 34);

      ctx.save();
      ctx.globalAlpha = alpha;
      const fontSize = Math.round(14 * ft.scale);
      ctx.font = `700 ${fontSize}px "Cinzel", Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
      ctx.strokeText(ft.text, pos.x, pos.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, pos.x, pos.y);
      ctx.restore();
    }
  }

  private drawWorldPill(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    text: string,
    color: string,
    bg: string
  ): void {
    ctx.font = '600 11px "Cinzel", Georgia, serif';
    const w = Math.ceil(ctx.measureText(text).width) + 16;
    const h = 20;
    const x = Math.round(cx - w / 2);
    const y = Math.round(cy - h / 2);
    ctx.fillStyle = bg;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, cx, cy + 0.5);
  }
}

export function findLootAtScreenPos(
  state: GameState,
  screenX: number,
  screenY: number
): GroundLoot | null {
  for (let i = state.groundLoot.length - 1; i >= 0; i--) {
    const g = state.groundLoot[i];
    const b = g.screenBounds;
    if (b && screenX >= b.x && screenX <= b.x + b.w && screenY >= b.y && screenY <= b.y + b.h) {
      return g;
    }
  }
  return null;
}

export function findGemAtScreenPos(
  state: GameState,
  screenX: number,
  screenY: number
): GroundGem | null {
  for (let i = state.groundGems.length - 1; i >= 0; i--) {
    const g = state.groundGems[i];
    const b = g.screenBounds;
    if (b && screenX >= b.x && screenX <= b.x + b.w && screenY >= b.y && screenY <= b.y + b.h) {
      return g;
    }
  }
  return null;
}
