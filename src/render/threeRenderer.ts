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
  torsoGroup?: THREE.Object3D;
  cape?: THREE.Object3D;
  orbRing?: THREE.Object3D;
  shadowDisc?: THREE.Mesh;
  rightArm?: THREE.Object3D;
  leftArm?: THREE.Object3D;
  leftLeg?: THREE.Object3D;
  rightLeg?: THREE.Object3D;
  eliteHalo?: THREE.Object3D;
  eliteCrown?: THREE.Object3D;
  phaseAura?: THREE.Object3D;
  baseColor: number;
  baseShadowY?: number;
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

const MAX_TRANSIENT_DECALS = 64;
const MAX_TRANSIENT_PARTICLES = 90;

interface MutableMeshSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

class MutableMeshPool {
  private slots: MutableMeshSlot[] = [];
  private cursor = 0;
  private prevUsed = 0;

  constructor(
    private readonly parent: THREE.Group,
    private readonly geo: THREE.BufferGeometry,
    private readonly transparent: boolean,
    private readonly depthWrite: boolean,
    private readonly side: THREE.Side = THREE.FrontSide
  ) {}

  public reset(): void {
    this.cursor = 0;
  }

  public acquire(color: number, opacity: number): THREE.Mesh {
    let slot = this.slots[this.cursor];
    if (!slot) {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: this.transparent,
        opacity,
        depthWrite: this.depthWrite,
        side: this.side,
      });
      const mesh = new THREE.Mesh(this.geo, mat);
      this.parent.add(mesh);
      slot = { mesh, mat };
      this.slots.push(slot);
    } else {
      slot.mat.color.setHex(color);
      slot.mat.opacity = opacity;
      slot.mesh.visible = true;
    }
    this.cursor++;
    return slot.mesh;
  }

  public hideUnused(): void {
    for (let i = this.cursor; i < this.prevUsed; i++) {
      this.slots[i].mesh.visible = false;
    }
    this.prevUsed = this.cursor;
  }

  public dispose(): void {
    for (const slot of this.slots) {
      slot.mat.dispose();
      this.parent.remove(slot.mesh);
    }
    this.slots.length = 0;
    this.cursor = 0;
    this.prevUsed = 0;
  }
}

class SharedMaterialMeshPool {
  private meshes: THREE.Mesh[] = [];
  private cursor = 0;
  private prevUsed = 0;

  constructor(
    private readonly parent: THREE.Group,
    private readonly geo: THREE.BufferGeometry
  ) {}

  public reset(): void {
    this.cursor = 0;
  }

  public acquire(material: THREE.MeshBasicMaterial): THREE.Mesh {
    let mesh = this.meshes[this.cursor];
    if (!mesh) {
      mesh = new THREE.Mesh(this.geo, material);
      this.parent.add(mesh);
      this.meshes.push(mesh);
    } else {
      if (mesh.material !== material) {
        mesh.material = material;
      }
      mesh.visible = true;
    }
    this.cursor++;
    return mesh;
  }

  public hideUnused(): void {
    for (let i = this.cursor; i < this.prevUsed; i++) {
      this.meshes[i].visible = false;
    }
    this.prevUsed = this.cursor;
  }

  public dispose(): void {
    for (const mesh of this.meshes) {
      this.parent.remove(mesh);
    }
    this.meshes.length = 0;
    this.cursor = 0;
    this.prevUsed = 0;
  }
}

interface BossRuneSlot {
  group: THREE.Group;
  bar1: THREE.Mesh;
  bar2: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

class BossRunePool {
  private slots: BossRuneSlot[] = [];
  private cursor = 0;
  private prevUsed = 0;

  constructor(
    private readonly parent: THREE.Group,
    private readonly boxGeo: THREE.BufferGeometry
  ) {}

  public reset(): void {
    this.cursor = 0;
  }

  public acquire(color: number, opacity: number): BossRuneSlot {
    let slot = this.slots[this.cursor];
    if (!slot) {
      const group = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
      });
      const bar1 = new THREE.Mesh(this.boxGeo, mat);
      const bar2 = new THREE.Mesh(this.boxGeo, mat);
      group.add(bar1, bar2);
      this.parent.add(group);
      slot = { group, bar1, bar2, mat };
      this.slots.push(slot);
    } else {
      slot.mat.color.setHex(color);
      slot.mat.opacity = opacity;
      slot.group.visible = true;
    }
    this.cursor++;
    return slot;
  }

  public hideUnused(): void {
    for (let i = this.cursor; i < this.prevUsed; i++) {
      this.slots[i].group.visible = false;
    }
    this.prevUsed = this.cursor;
  }

  public dispose(): void {
    for (const slot of this.slots) {
      slot.mat.dispose();
      this.parent.remove(slot.group);
    }
    this.slots.length = 0;
    this.cursor = 0;
    this.prevUsed = 0;
  }
}

interface BossSunderSlot {
  group: THREE.Group;
  lane: THREE.Mesh;
  railL: THREE.Mesh;
  railR: THREE.Mesh;
  charge: THREE.Mesh;
  railMat: THREE.MeshBasicMaterial;
  chargeMat: THREE.MeshBasicMaterial;
}

class BossSunderPool {
  private slots: BossSunderSlot[] = [];
  private cursor = 0;
  private prevUsed = 0;

  constructor(
    private readonly parent: THREE.Group,
    private readonly boxGeo: THREE.BufferGeometry,
    private readonly getLaneMat: () => THREE.MeshBasicMaterial
  ) {}

  public reset(): void {
    this.cursor = 0;
  }

  public acquire(railColor: number, chargeColor: number): BossSunderSlot {
    let slot = this.slots[this.cursor];
    if (!slot) {
      const group = new THREE.Group();
      const lane = new THREE.Mesh(this.boxGeo, this.getLaneMat());
      const railMat = new THREE.MeshBasicMaterial({
        color: railColor,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      });
      const railL = new THREE.Mesh(this.boxGeo, railMat);
      const railR = new THREE.Mesh(this.boxGeo, railMat);
      const chargeMat = new THREE.MeshBasicMaterial({
        color: chargeColor,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
      });
      const charge = new THREE.Mesh(this.boxGeo, chargeMat);
      group.add(lane, railL, railR, charge);
      this.parent.add(group);
      slot = { group, lane, railL, railR, charge, railMat, chargeMat };
      this.slots.push(slot);
    } else {
      slot.railMat.color.setHex(railColor);
      slot.chargeMat.color.setHex(chargeColor);
      slot.group.visible = true;
    }
    this.cursor++;
    return slot;
  }

  public hideUnused(): void {
    for (let i = this.cursor; i < this.prevUsed; i++) {
      this.slots[i].group.visible = false;
    }
    this.prevUsed = this.cursor;
  }

  public dispose(): void {
    for (const slot of this.slots) {
      slot.railMat.dispose();
      slot.chargeMat.dispose();
      this.parent.remove(slot.group);
    }
    this.slots.length = 0;
    this.cursor = 0;
    this.prevUsed = 0;
  }
}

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
  private floorRoughness!: THREE.CanvasTexture;
  private wallTex!: THREE.CanvasTexture;
  private wallBump!: THREE.CanvasTexture;
  private wallRoughness!: THREE.CanvasTexture;
  private contactShadowTex!: THREE.CanvasTexture;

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
  private brazierFlames: Array<{
    mesh: THREE.Mesh;
    innerMesh: THREE.Mesh;
    x: number;
    y: number;
    phase: number;
    color: number;
  }> = [];

  // Entity rigs
  private playerRig!: EntityRig;
  private enemyRigs = new Map<string, EntityRig>();
  private propMeshes = new Map<string, THREE.Object3D>();
  private shrineMeshes = new Map<
    string,
    { group: THREE.Group; crystal: THREE.Mesh; ring: THREE.Mesh; lightColor: number }
  >();
  private chestMeshes = new Map<string, { group: THREE.Group; lid: THREE.Object3D }>();
  private portalGroup: THREE.Group | null = null;

  // Pooled transient VFX container (reuses pooled meshes/materials across frames)
  private transientGroup = new THREE.Group();

  // Shared geometries (never disposed in clearGroup)
  private sharedBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  private sharedSphereGeo = new THREE.SphereGeometry(1, 14, 12);
  private sharedRingGeo = new THREE.RingGeometry(0.91, 1, 44);
  private sharedRingThinGeo = new THREE.RingGeometry(0.95, 1, 44);
  private sharedDiscGeo = new THREE.CircleGeometry(1, 36);
  private sharedCylGeo = new THREE.CylinderGeometry(1, 1, 1, 12);
  private sharedConeGeo = new THREE.ConeGeometry(1, 1, 6);
  private sharedCleaveOuterGeo = new THREE.RingGeometry(0.62, 1.0, 26, 1, -Math.PI * 0.46, Math.PI * 0.92);
  private sharedCleaveInnerGeo = new THREE.RingGeometry(0.42, 0.72, 22, 1, -Math.PI * 0.4, Math.PI * 0.8);
  private sharedGeos = new Set<THREE.BufferGeometry>();

  // Caches for parsed hex colors and immutable constant-opacity VFX materials
  private hexColorCache = new Map<string, number>();
  private cachedVfxMaterials = new Map<number, THREE.MeshBasicMaterial>();

  // Typed transient VFX pools separated by geometry and render state
  private discTransparentPool = new MutableMeshPool(
    this.transientGroup,
    this.sharedDiscGeo,
    true,
    false,
    THREE.FrontSide
  );
  private ringDoubleSidedPool = new MutableMeshPool(
    this.transientGroup,
    this.sharedRingGeo,
    true,
    false,
    THREE.DoubleSide
  );
  private ringThinDoubleSidedPool = new MutableMeshPool(
    this.transientGroup,
    this.sharedRingThinGeo,
    true,
    false,
    THREE.DoubleSide
  );
  private cleaveOuterDoubleSidedPool = new MutableMeshPool(
    this.transientGroup,
    this.sharedCleaveOuterGeo,
    true,
    false,
    THREE.DoubleSide
  );
  private cleaveInnerDoubleSidedPool = new MutableMeshPool(
    this.transientGroup,
    this.sharedCleaveInnerGeo,
    true,
    false,
    THREE.DoubleSide
  );
  private sphereTransparentPool = new MutableMeshPool(
    this.transientGroup,
    this.sharedSphereGeo,
    true,
    false,
    THREE.FrontSide
  );
  private coneTransparentPool = new MutableMeshPool(
    this.transientGroup,
    this.sharedConeGeo,
    true,
    false,
    THREE.FrontSide
  );
  private boxTransparentPool = new MutableMeshPool(
    this.transientGroup,
    this.sharedBoxGeo,
    true,
    false,
    THREE.FrontSide
  );
  private cylTransparentPool = new MutableMeshPool(
    this.transientGroup,
    this.sharedCylGeo,
    true,
    false,
    THREE.FrontSide
  );

  // Shared-material pools for constant-opacity visuals (projectiles & ground beams)
  private sphereOpaquePool = new SharedMaterialMeshPool(this.transientGroup, this.sharedSphereGeo);
  private sphereShellPool = new SharedMaterialMeshPool(this.transientGroup, this.sharedSphereGeo);
  private sphereSharedTransparentPool = new SharedMaterialMeshPool(this.transientGroup, this.sharedSphereGeo);
  private coneSharedTransparentPool = new SharedMaterialMeshPool(this.transientGroup, this.sharedConeGeo);
  private cylSharedTransparentPool = new SharedMaterialMeshPool(this.transientGroup, this.sharedCylGeo);

  // Pooled compound transform groups for boss telegraphs
  private bossRunePool = new BossRunePool(this.transientGroup, this.sharedBoxGeo);
  private bossSunderPool = new BossSunderPool(this.transientGroup, this.sharedBoxGeo, () =>
    this.getCachedBasicMaterial(0xff2e1c, true, 0.24, false)
  );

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
    this.sharedGeos = new Set([
      this.sharedBoxGeo,
      this.sharedSphereGeo,
      this.sharedRingGeo,
      this.sharedRingThinGeo,
      this.sharedDiscGeo,
      this.sharedCylGeo,
      this.sharedConeGeo,
      this.sharedCleaveOuterGeo,
      this.sharedCleaveInnerGeo,
    ]);

    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.webglCanvas,
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      });
      this.renderer.setClearColor(0x06050b, 1);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.08;
    } catch {
      this.webglAvailable = false;
      return;
    }

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x06050b);
    this.scene.fog = new THREE.FogExp2(0x06050b, 0.00062);

    this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 20, 3400);

    // Cool crypt hemisphere fill + crisp moonlight key + dedicated cool rim light for figure-ground separation
    const hemi = new THREE.HemisphereLight(0x5b72ad, 0x1a1322, 0.88);
    this.scene.add(hemi);

    const dirLight = new THREE.DirectionalLight(0xa4bcf0, 0.94);
    dirLight.position.set(320, 620, 260);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 1024;
    dirLight.shadow.mapSize.height = 1024;
    dirLight.shadow.bias = -0.0006;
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

    const rimLight = new THREE.DirectionalLight(0x7096db, 0.56);
    rimLight.position.set(-340, 280, -320);
    this.scene.add(rimLight);
    this.scene.add(rimLight.target);
    this.scene.userData.rimLight = rimLight;

    this.playerLight = new THREE.PointLight(0xffcfa0, 1750, 460, 1.42);
    this.playerLight.position.set(0, 78, 0);
    this.scene.add(this.playerLight);

    // Pool of 6 flickering brazier PointLights
    for (let i = 0; i < 6; i++) {
      const pl = new THREE.PointLight(0xff8a36, 0, 450, 1.42);
      pl.position.set(0, 68, 0);
      this.scene.add(pl);
      this.brazierLights.push(pl);
    }

    // Pool of 6 dynamic skill / telegraph PointLights
    for (let i = 0; i < 6; i++) {
      const pl = new THREE.PointLight(0xff7a2b, 0, 380, 1.38);
      pl.position.set(0, 42, 0);
      this.scene.add(pl);
      this.skillLights.push(pl);
    }

    this.createProceduralTextures();

    this.worldGroup = new THREE.Group();
    this.dynamicGroup = new THREE.Group();
    this.scene.add(this.worldGroup);
    this.scene.add(this.dynamicGroup);
    this.scene.add(this.transientGroup);

    this.playerRig = this.createExileRig();
    this.dynamicGroup.add(this.playerRig.group);

    // Restrained UnrealBloomPass so fire, ice, runes, and glowing blades pop without washing out stone
    try {
      this.composer = new EffectComposer(this.renderer);
      const renderPass = new RenderPass(this.scene, this.camera);
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(this.width, this.height),
        0.4,
        0.34,
        0.78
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
    // Deterministic hash helper for organic stone texture grain
    const hash = (a: number, b: number) => {
      const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
      return s - Math.floor(s);
    };

    // 1. High-contrast Stone Flagstone Floor (Albedo + Bump + Roughness)
    const fSize = 512;
    const fCanvas = document.createElement('canvas');
    fCanvas.width = fSize;
    fCanvas.height = fSize;
    const fctx = fCanvas.getContext('2d')!;
    fctx.fillStyle = '#0d0b12';
    fctx.fillRect(0, 0, fSize, fSize);

    const fbCanvas = document.createElement('canvas');
    fbCanvas.width = fSize;
    fbCanvas.height = fSize;
    const fbctx = fbCanvas.getContext('2d')!;
    fbctx.fillStyle = '#141414';
    fbctx.fillRect(0, 0, fSize, fSize);

    const frCanvas = document.createElement('canvas');
    frCanvas.width = fSize;
    frCanvas.height = fSize;
    const frctx = frCanvas.getContext('2d')!;
    frctx.fillStyle = '#e8e8e8';
    frctx.fillRect(0, 0, fSize, fSize);

    const stoneSize = 128;
    for (let gy = 0; gy < 4; gy++) {
      const rowOffset = (gy % 2) * 64;
      for (let gx = -1; gx < 5; gx++) {
        const sx = gx * stoneSize + rowOffset + 4;
        const sy = gy * stoneSize + 4;
        const sw = stoneSize - 8;
        const sh = stoneSize - 8;
        const h1 = hash(gx + 10, gy + 20);
        const h2 = hash(gx * 3 + 5, gy * 7 + 11);

        const base = 24 + Math.floor(h1 * 18);
        const warmTint = h2 > 0.65 ? 5 : 0;
        const coolTint = h2 < 0.35 ? 8 : 4;

        // Stone slab gradient for directional depth
        const grad = fctx.createLinearGradient(sx, sy, sx + sw, sy + sh);
        grad.addColorStop(0, `rgb(${base + 7 + warmTint}, ${base + 5}, ${base + 11 + coolTint})`);
        grad.addColorStop(0.55, `rgb(${base + warmTint}, ${base - 1}, ${base + 5 + coolTint})`);
        grad.addColorStop(1, `rgb(${base - 6}, ${base - 7}, ${base - 1})`);
        fctx.fillStyle = grad;
        fctx.fillRect(sx, sy, sw, sh);

        // Chiseled top-left highlight & bottom-right bevel shadow
        fctx.fillStyle = 'rgba(170, 178, 210, 0.14)';
        fctx.fillRect(sx + 1, sy + 1, sw - 2, 3);
        fctx.fillRect(sx + 1, sy + 1, 3, sh - 2);
        fctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
        fctx.fillRect(sx + 1, sy + sh - 4, sw - 2, 3);
        fctx.fillRect(sx + sw - 4, sy + 1, 3, sh - 2);

        // Bump height
        const bumpVal = 158 + Math.floor(h1 * 56);
        fbctx.fillStyle = `rgb(${bumpVal}, ${bumpVal}, ${bumpVal})`;
        fbctx.fillRect(sx + 2, sy + 2, sw - 4, sh - 4);
        fbctx.strokeStyle = 'rgb(75, 75, 75)';
        fbctx.lineWidth = 4;
        fbctx.strokeRect(sx + 2, sy + 2, sw - 4, sh - 4);

        // Roughness variation (some damp/polished flagstones catch specular torchlight)
        const roughVal = h2 < 0.3 ? 135 : 190 + Math.floor(h1 * 45);
        frctx.fillStyle = `rgb(${roughVal}, ${roughVal}, ${roughVal})`;
        frctx.fillRect(sx + 2, sy + 2, sw - 4, sh - 4);

        // Subtle stone cracks & pitted grain
        if (h1 > 0.45) {
          const cx = sx + 18 + Math.floor(h2 * (sw - 36));
          const cy = sy + 18 + Math.floor(h1 * (sh - 36));
          fctx.strokeStyle = 'rgba(6, 5, 10, 0.55)';
          fctx.lineWidth = 1.4;
          fctx.beginPath();
          fctx.moveTo(cx, cy);
          fctx.lineTo(cx + (h2 - 0.5) * 44, cy + 16);
          fctx.lineTo(cx + (h1 - 0.5) * 58, cy + 34);
          fctx.stroke();

          fbctx.strokeStyle = 'rgb(40, 40, 40)';
          fbctx.lineWidth = 2;
          fbctx.stroke();
        }

        for (let d = 0; d < 22; d++) {
          const px = sx + Math.floor(hash(gx * 19 + d, gy * 23 + d) * (sw - 4)) + 2;
          const py = sy + Math.floor(hash(gx * 31 + d, gy * 13 + d) * (sh - 4)) + 2;
          fctx.fillStyle = d % 3 === 0 ? 'rgba(180, 185, 210, 0.08)' : 'rgba(0, 0, 0, 0.28)';
          fctx.fillRect(px, py, 2 + (d % 2), 2);
        }
      }
    }

    this.floorTex = new THREE.CanvasTexture(fCanvas);
    this.floorTex.wrapS = THREE.RepeatWrapping;
    this.floorTex.wrapT = THREE.RepeatWrapping;
    this.floorTex.colorSpace = THREE.SRGBColorSpace;
    this.floorTex.anisotropy = 4;

    this.floorBump = new THREE.CanvasTexture(fbCanvas);
    this.floorBump.wrapS = THREE.RepeatWrapping;
    this.floorBump.wrapT = THREE.RepeatWrapping;

    this.floorRoughness = new THREE.CanvasTexture(frCanvas);
    this.floorRoughness.wrapS = THREE.RepeatWrapping;
    this.floorRoughness.wrapT = THREE.RepeatWrapping;

    // 2. Crypt Masonry Brick Wall (Albedo + Bump + Roughness)
    const wSize = 512;
    const wCanvas = document.createElement('canvas');
    wCanvas.width = wSize;
    wCanvas.height = wSize;
    const wctx = wCanvas.getContext('2d')!;
    wctx.fillStyle = '#0c0a12';
    wctx.fillRect(0, 0, wSize, wSize);

    const wbCanvas = document.createElement('canvas');
    wbCanvas.width = wSize;
    wbCanvas.height = wSize;
    const wbctx = wbCanvas.getContext('2d')!;
    wbctx.fillStyle = '#121212';
    wbctx.fillRect(0, 0, wSize, wSize);

    const wrCanvas = document.createElement('canvas');
    wrCanvas.width = wSize;
    wrCanvas.height = wSize;
    const wrctx = wrCanvas.getContext('2d')!;
    wrctx.fillStyle = '#dadada';
    wrctx.fillRect(0, 0, wSize, wSize);

    const brickH = 64;
    const brickW = 128;
    for (let row = 0; row < 8; row++) {
      const offset = (row % 2) * 64;
      for (let col = -1; col < 5; col++) {
        const bx = col * brickW + offset + 3;
        const by = row * brickH + 3;
        const bw = brickW - 6;
        const bh = brickH - 6;
        const hv = hash(col + 17, row + 31);
        const shade = 36 + Math.floor(hv * 22);

        const bGrad = wctx.createLinearGradient(bx, by, bx, by + bh);
        bGrad.addColorStop(0, `rgb(${shade + 10}, ${shade + 6}, ${shade + 15})`);
        bGrad.addColorStop(0.5, `rgb(${shade + 2}, ${shade - 1}, ${shade + 7})`);
        bGrad.addColorStop(1, `rgb(${shade - 10}, ${shade - 11}, ${shade - 5})`);
        wctx.fillStyle = bGrad;
        wctx.fillRect(bx, by, bw, bh);

        // Top stone lip highlight
        wctx.fillStyle = 'rgba(215, 210, 238, 0.14)';
        wctx.fillRect(bx, by, bw, 3);
        wctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
        wctx.fillRect(bx, by + bh - 3, bw, 3);

        const bBump = 165 + Math.floor(hv * 50);
        wbctx.fillStyle = `rgb(${bBump}, ${bBump}, ${bBump})`;
        wbctx.fillRect(bx + 2, by + 2, bw - 4, bh - 4);

        const bRough = 175 + Math.floor(hv * 55);
        wrctx.fillStyle = `rgb(${bRough}, ${bRough}, ${bRough})`;
        wrctx.fillRect(bx + 2, by + 2, bw - 4, bh - 4);
      }
    }

    // Subtle vertical damp grime darkening toward the bottom of walls
    const grime = wctx.createLinearGradient(0, 0, 0, wSize);
    grime.addColorStop(0, 'rgba(0, 0, 0, 0.05)');
    grime.addColorStop(0.65, 'rgba(0, 0, 0, 0.12)');
    grime.addColorStop(1, 'rgba(5, 4, 8, 0.52)');
    wctx.fillStyle = grime;
    wctx.fillRect(0, 0, wSize, wSize);

    this.wallTex = new THREE.CanvasTexture(wCanvas);
    this.wallTex.wrapS = THREE.RepeatWrapping;
    this.wallTex.wrapT = THREE.RepeatWrapping;
    this.wallTex.colorSpace = THREE.SRGBColorSpace;
    this.wallTex.anisotropy = 4;

    this.wallBump = new THREE.CanvasTexture(wbCanvas);
    this.wallBump.wrapS = THREE.RepeatWrapping;
    this.wallBump.wrapT = THREE.RepeatWrapping;

    this.wallRoughness = new THREE.CanvasTexture(wrCanvas);
    this.wallRoughness.wrapS = THREE.RepeatWrapping;
    this.wallRoughness.wrapT = THREE.RepeatWrapping;

    // 3. Soft radial Contact Shadow / Ground AO Disc texture
    const sCanvas = document.createElement('canvas');
    sCanvas.width = 128;
    sCanvas.height = 128;
    const sctx = sCanvas.getContext('2d')!;
    const sGrad = sctx.createRadialGradient(64, 64, 6, 64, 64, 62);
    sGrad.addColorStop(0, 'rgba(0, 0, 0, 0.84)');
    sGrad.addColorStop(0.45, 'rgba(0, 0, 0, 0.52)');
    sGrad.addColorStop(0.78, 'rgba(0, 0, 0, 0.18)');
    sGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    sctx.fillStyle = sGrad;
    sctx.fillRect(0, 0, 128, 128);
    this.contactShadowTex = new THREE.CanvasTexture(sCanvas);
  }

  private createContactShadow(radius: number, opacity = 0.82): THREE.Mesh {
    const mat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      opacity,
      depthWrite: false,
    });
    const disc = new THREE.Mesh(this.sharedDiscGeo, mat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.55;
    disc.scale.setScalar(radius);
    return disc;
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

    // Floor plane covering entire world with PBR roughness & bump contrast
    const floorMat = new THREE.MeshStandardMaterial({
      map: this.floorTex,
      bumpMap: this.floorBump,
      bumpScale: 2.8,
      roughnessMap: this.floorRoughness,
      roughness: 0.9,
      metalness: 0.14,
    });
    const floorRepX = world.width / 320;
    const floorRepY = world.height / 320;
    this.floorTex.repeat.set(floorRepX, floorRepY);
    this.floorBump.repeat.set(floorRepX, floorRepY);
    this.floorRoughness.repeat.set(floorRepX, floorRepY);

    const floorGeo = new THREE.PlaneGeometry(world.width, world.height);
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.set(world.width / 2, 0, world.height / 2);
    floorMesh.receiveShadow = true;
    this.worldGroup.add(floorMesh);

    // Boss chamber glowing crimson & gilded ritual sigil on the floor
    if (dungeon) {
      const bossRoom = dungeon.rooms.find((r) => r.kind === 'boss');
      if (bossRoom) {
        const sigilGroup = new THREE.Group();
        sigilGroup.position.set(bossRoom.cx, 0.75, bossRoom.cy);

        const sigilMat = new THREE.MeshBasicMaterial({
          color: 0xd42828,
          transparent: true,
          opacity: 0.56,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const goldSigilMat = new THREE.MeshBasicMaterial({
          color: 0xd9a24c,
          transparent: true,
          opacity: 0.36,
          side: THREE.DoubleSide,
          depthWrite: false,
        });

        const outerRing = new THREE.Mesh(new THREE.RingGeometry(124, 134, 56), sigilMat);
        outerRing.rotation.x = -Math.PI / 2;
        const midRing = new THREE.Mesh(new THREE.RingGeometry(102, 106, 48), goldSigilMat);
        midRing.rotation.x = -Math.PI / 2;
        const innerRing = new THREE.Mesh(new THREE.RingGeometry(64, 71, 40), sigilMat);
        innerRing.rotation.x = -Math.PI / 2;
        sigilGroup.add(outerRing, midRing, innerRing);

        // 8 radial ritual spokes
        const spokeGeo = new THREE.PlaneGeometry(60, 3.2);
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          const spoke = new THREE.Mesh(spokeGeo, i % 2 === 0 ? sigilMat : goldSigilMat);
          spoke.rotation.x = -Math.PI / 2;
          spoke.rotation.z = a;
          spoke.position.set(Math.cos(a) * 96, 0.05, Math.sin(a) * 96);
          sigilGroup.add(spoke);
        }
        this.worldGroup.add(sigilGroup);
      }
    }

    // Wall, Pillar, and Altar 3D extruded meshes with carved plinths & coping
    const wallMat = new THREE.MeshStandardMaterial({
      map: this.wallTex,
      bumpMap: this.wallBump,
      bumpScale: 3.0,
      roughnessMap: this.wallRoughness,
      roughness: 0.86,
      metalness: 0.14,
    });
    const wallTopMat = new THREE.MeshStandardMaterial({
      color: 0x13101a,
      roughness: 0.92,
      metalness: 0.12,
    });
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x262230,
      roughness: 0.72,
      metalness: 0.28,
    });
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x3b364a,
      bumpMap: this.wallBump,
      bumpScale: 2.2,
      roughness: 0.68,
      metalness: 0.24,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x876a3f,
      roughness: 0.38,
      metalness: 0.74,
    });
    const altarGlowMat = new THREE.MeshStandardMaterial({
      color: 0x9c1e2a,
      emissive: 0xd42838,
      emissiveIntensity: 1.5,
      roughness: 0.35,
    });

    for (const obs of world.obstacles) {
      if (obs.kind === 'wall') {
        const h = 76;
        const cx = obs.x + obs.w / 2;
        const cz = obs.y + obs.h / 2;
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(obs.w, h, obs.h),
          [wallMat, wallMat, wallTopMat, wallTopMat, wallMat, wallMat]
        );
        mesh.position.set(cx, h / 2, cz);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.worldGroup.add(mesh);

        // Beveled wall-base plinth & top coping cap
        const plinth = new THREE.Mesh(
          new THREE.BoxGeometry(obs.w + 4, 9, obs.h + 4),
          plinthMat
        );
        plinth.position.set(cx, 4.5, cz);
        plinth.receiveShadow = true;
        this.worldGroup.add(plinth);

        const coping = new THREE.Mesh(
          new THREE.BoxGeometry(obs.w + 3, 5, obs.h + 3),
          plinthMat
        );
        coping.position.set(cx, h + 1.5, cz);
        this.worldGroup.add(coping);
      } else if (obs.kind === 'pillar') {
        const h = 104;
        const group = new THREE.Group();
        const shaft = new THREE.Mesh(new THREE.BoxGeometry(obs.w * 0.8, h, obs.h * 0.8), pillarMat);
        shaft.position.y = h / 2;
        shaft.castShadow = true;
        shaft.receiveShadow = true;
        group.add(shaft);

        const plinth = new THREE.Mesh(new THREE.BoxGeometry(obs.w * 1.06, 10, obs.h * 1.06), plinthMat);
        plinth.position.y = 5;
        plinth.receiveShadow = true;
        group.add(plinth);

        const baseTrim = new THREE.Mesh(new THREE.BoxGeometry(obs.w * 0.94, 6, obs.h * 0.94), trimMat);
        baseTrim.position.y = 13;
        group.add(baseTrim);

        const capTrim = new THREE.Mesh(new THREE.BoxGeometry(obs.w * 0.96, 6, obs.h * 0.96), trimMat);
        capTrim.position.y = h - 2;
        group.add(capTrim);

        const cap = new THREE.Mesh(new THREE.BoxGeometry(obs.w * 1.08, 9, obs.h * 1.08), plinthMat);
        cap.position.y = h + 5;
        group.add(cap);

        group.add(this.createContactShadow(Math.max(obs.w, obs.h) * 0.82, 0.72));
        group.position.set(obs.x + obs.w / 2, 0, obs.y + obs.h / 2);
        this.worldGroup.add(group);
      } else if (obs.kind === 'altar') {
        const group = new THREE.Group();
        const dais = new THREE.Mesh(new THREE.BoxGeometry(obs.w * 1.12, 8, obs.h * 1.12), plinthMat);
        dais.position.y = 4;
        dais.receiveShadow = true;
        group.add(dais);

        const body = new THREE.Mesh(new THREE.BoxGeometry(obs.w * 0.94, 28, obs.h * 0.94), pillarMat);
        body.position.y = 22;
        body.castShadow = true;
        body.receiveShadow = true;
        group.add(body);

        const collar = new THREE.Mesh(new THREE.BoxGeometry(obs.w * 1.02, 4, obs.h * 1.02), trimMat);
        collar.position.y = 37;
        group.add(collar);

        const slab = new THREE.Mesh(new THREE.BoxGeometry(obs.w * 0.74, 3.5, obs.h * 0.54), altarGlowMat);
        slab.position.y = 40;
        group.add(slab);

        group.add(this.createContactShadow(Math.max(obs.w, obs.h) * 0.85, 0.72));
        group.position.set(obs.x + obs.w / 2, 0, obs.y + obs.h / 2);
        this.worldGroup.add(group);
      }
    }

    // 3D Doorway Archways between rooms with plinths & keystone crest
    if (dungeon) {
      for (const arch of dungeon.archways) {
        const archGroup = new THREE.Group();
        const span = 188;
        const pillarH = 92;
        const leftJamb = new THREE.Mesh(new THREE.BoxGeometry(20, pillarH, 24), pillarMat);
        leftJamb.position.set(-span / 2, pillarH / 2, 0);
        leftJamb.castShadow = true;
        const rightJamb = new THREE.Mesh(new THREE.BoxGeometry(20, pillarH, 24), pillarMat);
        rightJamb.position.set(span / 2, pillarH / 2, 0);
        rightJamb.castShadow = true;

        const leftBase = new THREE.Mesh(new THREE.BoxGeometry(26, 12, 30), plinthMat);
        leftBase.position.set(-span / 2, 6, 0);
        const rightBase = new THREE.Mesh(new THREE.BoxGeometry(26, 12, 30), plinthMat);
        rightBase.position.set(span / 2, 6, 0);

        const lintel = new THREE.Mesh(new THREE.BoxGeometry(span + 32, 16, 28), plinthMat);
        lintel.position.set(0, pillarH + 6, 0);
        lintel.castShadow = true;
        const lintelTrim = new THREE.Mesh(new THREE.BoxGeometry(span + 26, 5, 30), trimMat);
        lintelTrim.position.set(0, pillarH - 2, 0);
        const keystone = new THREE.Mesh(new THREE.BoxGeometry(22, 24, 32), trimMat);
        keystone.position.set(0, pillarH + 8, 0);

        archGroup.add(leftJamb, rightJamb, leftBase, rightBase, lintel, lintelTrim, keystone);
        archGroup.position.set(arch.x, 0, arch.y);
        if (arch.orientation === 'vertical') {
          archGroup.rotation.y = Math.PI / 2;
        }
        this.worldGroup.add(archGroup);
      }
    }

    // 3D Wrought-Iron Braziers with dual-layer glowing flames & contact shadows
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x26222c, roughness: 0.42, metalness: 0.82 });
    const emberBedMat = new THREE.MeshStandardMaterial({
      color: 0xff5a1f,
      emissive: 0xff4210,
      emissiveIntensity: 1.6,
      roughness: 0.6,
    });
    for (const b of world.braziers) {
      const group = new THREE.Group();
      const baseFoot = new THREE.Mesh(new THREE.CylinderGeometry(14, 17, 6, 8), ironMat);
      baseFoot.position.y = 3;
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(7, 11, 30, 8), ironMat);
      stand.position.y = 19;
      stand.castShadow = true;
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(19, 10, 12, 8), ironMat);
      bowl.position.y = 37;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(18.5, 2.2, 6, 12), trimMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 43;
      const embers = new THREE.Mesh(new THREE.CylinderGeometry(15, 13, 3, 8), emberBedMat);
      embers.position.y = 42.5;

      const colorHex = b.color ? parseInt(b.color.replace('#', ''), 16) : 0xff8c38;
      const flameMat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.86,
      });
      const flame = new THREE.Mesh(new THREE.ConeGeometry(11, 26, 7), flameMat);
      flame.position.y = 53;

      const innerFlameMat = new THREE.MeshBasicMaterial({ color: 0xfff0b8 });
      const innerFlame = new THREE.Mesh(new THREE.ConeGeometry(5.5, 16, 6), innerFlameMat);
      innerFlame.position.y = 49;

      group.add(
        baseFoot,
        stand,
        bowl,
        rim,
        embers,
        flame,
        innerFlame,
        this.createContactShadow(26, 0.78)
      );
      group.position.set(b.x, 0, b.y);
      this.worldGroup.add(group);
      this.brazierFlames.push({
        mesh: flame,
        innerMesh: innerFlame,
        x: b.x,
        y: b.y,
        phase: b.phase,
        color: colorHex,
      });
    }

    // Destructible Barrels & Bone Urns with contact shadows
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4426, roughness: 0.82, metalness: 0.08 });
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x3f3c48, roughness: 0.42, metalness: 0.78 });
    const urnMat = new THREE.MeshStandardMaterial({ color: 0x9c9284, roughness: 0.68, metalness: 0.14 });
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
        const lidRim = new THREE.Mesh(new THREE.TorusGeometry(12.2, 1.2, 6, 12), bandMat);
        lidRim.rotation.x = Math.PI / 2;
        lidRim.position.y = 28;
        group.add(body, band1, band2, lidRim, this.createContactShadow(20, 0.75));
      } else {
        const base = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 8, 22, 10), urnMat);
        base.position.y = 11;
        base.castShadow = true;
        const collar = new THREE.Mesh(new THREE.TorusGeometry(8.2, 1.4, 6, 12), trimMat);
        collar.rotation.x = Math.PI / 2;
        collar.position.y = 21.5;
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 8.5, 8, 10), urnMat);
        neck.position.y = 25;
        group.add(base, collar, neck, this.createContactShadow(18, 0.72));
      }
      group.position.set(prop.x, 0, prop.y);
      this.worldGroup.add(group);
      this.propMeshes.set(prop.id, group);
    }

    // Interactive Shrines with orbiting rune ring & contact shadow
    for (const shrine of state.shrines) {
      const group = new THREE.Group();
      const stepBase = new THREE.Mesh(new THREE.CylinderGeometry(24, 29, 8, 8), plinthMat);
      stepBase.position.y = 4;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(19, 23, 14, 8), pillarMat);
      base.position.y = 14;
      base.castShadow = true;
      const trim = new THREE.Mesh(new THREE.CylinderGeometry(21, 21, 4, 8), trimMat);
      trim.position.y = 22;

      const lightColor =
        shrine.kind === 'frenzy' ? 0x52d6ff : shrine.kind === 'brutality' ? 0xff7038 : 0x52e088;
      const crystalMat = new THREE.MeshStandardMaterial({
        color: lightColor,
        emissive: lightColor,
        emissiveIntensity: 1.8,
        roughness: 0.16,
        metalness: 0.2,
      });
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(14, 0), crystalMat);
      crystal.position.y = 50;

      const ringMat = new THREE.MeshBasicMaterial({
        color: lightColor,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(20, 23, 28), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 32;

      group.add(stepBase, base, trim, crystal, ring, this.createContactShadow(34, 0.8));
      group.position.set(shrine.x, 0, shrine.y);
      this.worldGroup.add(group);
      this.shrineMeshes.set(shrine.id, { group, crystal, ring, lightColor });
    }

    // Treasure Chests with iron straps, golden clasp & contact shadow
    for (const chest of state.chests) {
      const group = new THREE.Group();
      const chestMat = new THREE.MeshStandardMaterial({
        color: chest.isRare ? 0x6e4418 : 0x4d3422,
        roughness: 0.65,
        metalness: 0.15,
      });
      const metalMat = new THREE.MeshStandardMaterial({
        color: chest.isRare ? 0xf0be54 : 0x7c808c,
        emissive: chest.isRare ? 0x6e480a : 0x000000,
        emissiveIntensity: chest.isRare ? 0.55 : 0,
        roughness: 0.28,
        metalness: 0.86,
      });
      const box = new THREE.Mesh(new THREE.BoxGeometry(36, 20, 24), chestMat);
      box.position.y = 10;
      box.castShadow = true;
      const strapL = new THREE.Mesh(new THREE.BoxGeometry(4, 21, 25.2), metalMat);
      strapL.position.set(-12, 10, 0);
      const strapR = new THREE.Mesh(new THREE.BoxGeometry(4, 21, 25.2), metalMat);
      strapR.position.set(12, 10, 0);
      const clasp = new THREE.Mesh(new THREE.BoxGeometry(8, 9, 26), metalMat);
      clasp.position.y = 14;

      const lidPivot = new THREE.Group();
      lidPivot.position.set(0, 20, -12);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(38, 10, 26), chestMat);
      lid.position.set(0, 4, 12);
      const lidBand = new THREE.Mesh(new THREE.BoxGeometry(40, 3.5, 27.5), metalMat);
      lidBand.position.set(0, 6, 12);
      lidPivot.add(lid, lidBand);

      group.add(box, strapL, strapR, clasp, lidPivot, this.createContactShadow(28, 0.8));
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

  private clearGroup(group: THREE.Group, disposeTransient = false): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      if (disposeTransient) {
        child.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.geometry && !this.sharedGeos.has(mesh.geometry)) {
            mesh.geometry.dispose();
          }
          if (mesh.material) {
            if (Array.isArray(mesh.material)) {
              for (const m of mesh.material) m.dispose();
            } else {
              mesh.material.dispose();
            }
          }
        });
      }
    }
  }

  private createExileRig(): EntityRig {
    const group = new THREE.Group();
    const armorMat = new THREE.MeshStandardMaterial({
      color: 0x454e63,
      roughness: 0.36,
      metalness: 0.74,
    });
    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: 0x242936,
      roughness: 0.48,
      metalness: 0.68,
    });
    const cloakMat = new THREE.MeshStandardMaterial({
      color: 0x7d1d28,
      roughness: 0.82,
      metalness: 0.08,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xdcb264,
      roughness: 0.28,
      metalness: 0.84,
    });
    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0xe8eff8,
      emissive: 0x5c7698,
      emissiveIntensity: 0.5,
      roughness: 0.2,
      metalness: 0.92,
    });
    const orbMat = new THREE.MeshStandardMaterial({
      color: 0x6cd0ff,
      emissive: 0x3eb4ff,
      emissiveIntensity: 2.1,
      roughness: 0.14,
    });

    // Grounded Contact Shadow + subtle warm Hero locator ring
    const shadowDisc = this.createContactShadow(24, 0.84);
    group.add(shadowDisc);

    const heroRing = new THREE.Mesh(
      new THREE.RingGeometry(16, 18.2, 32),
      new THREE.MeshBasicMaterial({
        color: 0xe8c474,
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    heroRing.rotation.x = -Math.PI / 2;
    heroRing.position.y = 0.8;
    group.add(heroRing);

    // Armored greaves/legs
    const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(7.5, 16, 7.5), darkSteelMat);
    leftLeg.position.set(0, 8, -5.8);
    const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(7.5, 16, 7.5), darkSteelMat);
    rightLeg.position.set(0, 8, 5.8);
    group.add(leftLeg, rightLeg);

    // Upper body group (allows crisp torso twist on Cleave)
    const torsoGroup = new THREE.Group();

    // Sculpted breastplate + gold chest crest + belt
    const torso = new THREE.Mesh(new THREE.BoxGeometry(16, 22, 20), armorMat);
    torso.position.set(0, 26, 0);
    torso.castShadow = true;
    torsoGroup.add(torso);

    const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(18, 12, 16), armorMat);
    chestPlate.position.set(1.2, 29, 0);
    const chestCrest = new THREE.Mesh(new THREE.BoxGeometry(2.5, 9, 6), trimMat);
    chestCrest.position.set(9.5, 29, 0);
    const belt = new THREE.Mesh(new THREE.BoxGeometry(17.5, 4, 21), trimMat);
    belt.position.set(0, 17, 0);
    torsoGroup.add(chestPlate, chestCrest, belt);

    // Billowing crimson cape pivoted at shoulders
    const capePivot = new THREE.Group();
    capePivot.position.set(-8.5, 34, 0);
    const cape = new THREE.Mesh(new THREE.BoxGeometry(3.2, 26, 19), cloakMat);
    cape.position.set(-2.5, -13, 0);
    cape.rotation.z = 0.2;
    cape.castShadow = true;
    const capeTrim = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.5, 19.4), trimMat);
    capeTrim.position.set(-4.8, -25, 0);
    capeTrim.rotation.z = 0.2;
    capePivot.add(cape, capeTrim);
    torsoGroup.add(capePivot);

    // Layered shoulder pauldrons
    const pauldronL = new THREE.Mesh(new THREE.SphereGeometry(7.6, 10, 8), armorMat);
    pauldronL.position.set(0, 35, -12.5);
    const pauldronTrimL = new THREE.Mesh(new THREE.TorusGeometry(6.8, 1.1, 6, 12), trimMat);
    pauldronTrimL.position.set(0, 33, -12.5);
    pauldronTrimL.rotation.x = Math.PI / 2;

    const pauldronR = new THREE.Mesh(new THREE.SphereGeometry(7.6, 10, 8), armorMat);
    pauldronR.position.set(0, 35, 12.5);
    const pauldronTrimR = new THREE.Mesh(new THREE.TorusGeometry(6.8, 1.1, 6, 12), trimMat);
    pauldronTrimR.position.set(0, 33, 12.5);
    pauldronTrimR.rotation.x = Math.PI / 2;
    torsoGroup.add(pauldronL, pauldronTrimL, pauldronR, pauldronTrimR);

    // Hooded dark-iron helm + brow crest + glowing eyes
    const helm = new THREE.Mesh(new THREE.DodecahedronGeometry(9.2, 0), darkSteelMat);
    helm.position.set(1, 44.5, 0);
    helm.castShadow = true;
    const helmCrest = new THREE.Mesh(new THREE.BoxGeometry(11, 3.5, 2.4), trimMat);
    helmCrest.position.set(1, 52, 0);
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(3.5, 2.6, 9.5),
      new THREE.MeshBasicMaterial({ color: 0xffe08a })
    );
    visor.position.set(8.2, 44.5, 0);
    torsoGroup.add(helm, helmCrest, visor);

    // Right arm + Rune-Etched Greatsword (forward = +X)
    const rightArm = new THREE.Group();
    rightArm.position.set(4, 32, 13.5);
    const gauntletR = new THREE.Mesh(new THREE.BoxGeometry(9, 5, 5), armorMat);
    gauntletR.position.set(3, 0, 0);
    const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(2.5, 0), trimMat);
    pommel.position.set(1.5, 0, 0);
    const hilt = new THREE.Mesh(new THREE.BoxGeometry(9, 2.8, 2.8), darkSteelMat);
    hilt.position.set(6.5, 0, 0);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.6, 14), trimMat);
    guard.position.set(11.5, 0, 0);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(32, 2.2, 5.6), bladeMat);
    blade.position.set(28, 0, 0);
    blade.castShadow = true;
    const bladeTip = new THREE.Mesh(new THREE.ConeGeometry(3.1, 8, 4), bladeMat);
    bladeTip.rotation.z = -Math.PI / 2;
    bladeTip.rotation.x = Math.PI / 4;
    bladeTip.position.set(47.5, 0, 0);
    const runeFuller = new THREE.Mesh(
      new THREE.BoxGeometry(22, 2.6, 1.4),
      new THREE.MeshBasicMaterial({ color: 0x9bdcff })
    );
    runeFuller.position.set(25, 0, 0);
    rightArm.add(gauntletR, pommel, hilt, guard, blade, bladeTip, runeFuller);
    torsoGroup.add(rightArm);

    // Left arm + Arcane Focus Orb with orbiting ring
    const leftArm = new THREE.Group();
    leftArm.position.set(4, 30, -13.5);
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(5.2, 1), orbMat);
    orb.position.set(12, 2, -2);
    const orbRing = new THREE.Mesh(
      new THREE.TorusGeometry(8.2, 0.75, 6, 18),
      new THREE.MeshBasicMaterial({ color: 0x9ae4ff, transparent: true, opacity: 0.78 })
    );
    orbRing.position.set(12, 2, -2);
    leftArm.add(orb, orbRing);
    torsoGroup.add(leftArm);

    group.add(torsoGroup);

    return {
      group,
      bodyMat: armorMat,
      torsoGroup,
      cape: capePivot,
      orbRing,
      shadowDisc,
      rightArm,
      leftArm,
      leftLeg,
      rightLeg,
      baseColor: 0x454e63,
      baseShadowY: 0.55,
    };
  }

  private createEnemyRig(enemy: Enemy): EntityRig {
    const group = new THREE.Group();
    let baseColor = 0x5c6a5a;
    let scale = 1;

    if (enemy.kind === 'archer') {
      baseColor = 0x5a4678;
    } else if (enemy.kind === 'brute') {
      baseColor = 0x703432;
      scale = 1.38;
    } else if (enemy.isBoss) {
      baseColor = 0x2a1b24;
      scale = 1.9;
    }

    const bodyMat = new THREE.MeshStandardMaterial({
      color: baseColor,
      roughness: enemy.isBoss ? 0.36 : 0.72,
      metalness: enemy.isBoss ? 0.72 : enemy.kind === 'brute' ? 0.32 : 0.16,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: enemy.isBoss ? 0xe04826 : enemy.isElite ? 0xf0c65a : 0x9c8e82,
      emissive: enemy.isBoss ? 0xc82b18 : enemy.isElite ? 0x6b4c08 : 0x000000,
      emissiveIntensity: enemy.isBoss ? 1.35 : enemy.isElite ? 0.35 : 0,
      roughness: 0.34,
      metalness: 0.72,
    });

    // Grounded Contact Shadow
    const shadowDisc = this.createContactShadow(enemy.isBoss ? 27 : 20, 0.84);
    group.add(shadowDisc);

    // Legs for grounding & stride
    const legMat = new THREE.MeshStandardMaterial({
      color: enemy.isBoss ? 0x1b1218 : 0x2c2832,
      roughness: 0.78,
      metalness: 0.25,
    });
    const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(6.5, 14, 6.5), legMat);
    leftLeg.position.set(0, 7, -5.2);
    const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(6.5, 14, 6.5), legMat);
    rightLeg.position.set(0, 7, 5.2);
    group.add(leftLeg, rightLeg);

    // Torso (wider & armored for Brute/Boss, hunched for Thrall)
    const torsoW = enemy.kind === 'brute' || enemy.isBoss ? 18 : 14;
    const torsoD = enemy.kind === 'brute' || enemy.isBoss ? 22 : 17;
    const torso = new THREE.Mesh(new THREE.BoxGeometry(torsoW, 22, torsoD), bodyMat);
    torso.position.set(enemy.kind === 'thrall' ? 2 : 0, 23, 0);
    if (enemy.kind === 'thrall') torso.rotation.z = -0.18;
    torso.castShadow = true;
    group.add(torso);

    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(8.2, 0), bodyMat);
    head.position.set(enemy.kind === 'thrall' ? 5 : 2, 40, 0);
    head.castShadow = true;
    group.add(head);

    const eyeColor = enemy.isBoss ? 0xff4c24 : enemy.kind === 'archer' ? 0xdc88ff : 0xff6b4a;
    const eyes = new THREE.Mesh(
      new THREE.BoxGeometry(3, 2.5, 9),
      new THREE.MeshBasicMaterial({ color: eyeColor })
    );
    eyes.position.set(enemy.kind === 'thrall' ? 11.5 : 8.5, 41, 0);
    group.add(eyes);

    const rightArm = new THREE.Group();
    rightArm.position.set(4, 29, 12.5);

    if (enemy.kind === 'archer') {
      // Hooded cowl & quiver
      const hood = new THREE.Mesh(new THREE.ConeGeometry(9.5, 12, 6), legMat);
      hood.position.set(0.5, 47, 0);
      hood.rotation.z = 0.25;
      const quiver = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 2.8, 16, 6), accentMat);
      quiver.position.set(-9, 28, -3);
      quiver.rotation.z = 0.35;
      group.add(hood, quiver);

      const bow = new THREE.Mesh(new THREE.TorusGeometry(12, 1.6, 6, 14, Math.PI), accentMat);
      bow.rotation.z = -Math.PI / 2;
      bow.position.set(13, 0, -6);
      const arrow = new THREE.Mesh(
        new THREE.BoxGeometry(20, 1.8, 1.8),
        new THREE.MeshBasicMaterial({ color: 0xd68cff })
      );
      arrow.position.set(15, 0, -6);
      rightArm.add(bow, arrow);
    } else if (enemy.kind === 'brute' || enemy.isBoss) {
      // Spiked shoulder pauldrons
      const pL = new THREE.Mesh(new THREE.SphereGeometry(8.2, 8, 8), accentMat);
      pL.position.set(0, 35, -13.5);
      const pR = new THREE.Mesh(new THREE.SphereGeometry(8.2, 8, 8), accentMat);
      pR.position.set(0, 35, 13.5);
      group.add(pL, pR);

      const weaponLen = enemy.isBoss ? 40 : 28;
      const cleaver = new THREE.Mesh(
        new THREE.BoxGeometry(weaponLen, 3.4, enemy.isBoss ? 8 : 6.8),
        enemy.isBoss
          ? new THREE.MeshStandardMaterial({
              color: 0xff6a28,
              emissive: 0xff3b14,
              emissiveIntensity: 2.0,
              roughness: 0.22,
              metalness: 0.6,
            })
          : accentMat
      );
      cleaver.position.set(weaponLen * 0.55, 0, 0);
      cleaver.castShadow = true;
      rightArm.add(cleaver);

      // Curved Horns on Brute & Boss
      const hornL = new THREE.Mesh(new THREE.ConeGeometry(3.2, 14, 6), accentMat);
      hornL.position.set(2, 49, -7.5);
      hornL.rotation.x = -0.38;
      const hornR = new THREE.Mesh(new THREE.ConeGeometry(3.2, 14, 6), accentMat);
      hornR.position.set(2, 49, 7.5);
      hornR.rotation.x = 0.38;
      group.add(hornL, hornR);

      if (enemy.isBoss) {
        // Malakor: Gothic spiked crown, chest ember core & tattered crimson mantle
        const crownBand = new THREE.Mesh(new THREE.TorusGeometry(7.2, 1.3, 6, 12), accentMat);
        crownBand.rotation.x = Math.PI / 2;
        crownBand.position.set(2, 48.5, 0);
        const crownSpike = new THREE.Mesh(new THREE.ConeGeometry(2.4, 10, 5), accentMat);
        crownSpike.position.set(8, 53, 0);
        const chestCore = new THREE.Mesh(
          new THREE.OctahedronGeometry(4.6, 0),
          new THREE.MeshBasicMaterial({ color: 0xff6828 })
        );
        chestCore.position.set(9.5, 27, 0);
        const mantle = new THREE.Mesh(
          new THREE.BoxGeometry(4.5, 30, 24),
          new THREE.MeshStandardMaterial({ color: 0x7a161c, roughness: 0.82 })
        );
        mantle.position.set(-11, 22, 0);
        mantle.rotation.z = 0.24;
        group.add(crownBand, crownSpike, chestCore, mantle);
      }
    } else {
      // Thrall twin reaching claws
      const clawR = new THREE.Mesh(new THREE.BoxGeometry(15, 3.8, 3.8), bodyMat);
      clawR.position.set(7.5, 0, 0);
      rightArm.add(clawR);

      const leftClaw = new THREE.Mesh(new THREE.BoxGeometry(14, 3.8, 3.8), bodyMat);
      leftClaw.position.set(9, 27, -11);
      group.add(leftClaw);
    }
    group.add(rightArm);

    let eliteHalo: THREE.Object3D | undefined;
    let eliteCrown: THREE.Object3D | undefined;
    if (enemy.isElite) {
      const haloColor = enemy.isBoss ? 0xff4526 : 0xffd24d;
      const haloGroup = new THREE.Group();
      const haloMat = new THREE.MeshBasicMaterial({
        color: haloColor,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      });
      const haloOuter = new THREE.Mesh(new THREE.RingGeometry(19, 22.5, 28), haloMat);
      haloOuter.rotation.x = -Math.PI / 2;
      const haloInner = new THREE.Mesh(
        new THREE.RingGeometry(14.5, 16, 24),
        new THREE.MeshBasicMaterial({
          color: 0xfff0b0,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.48,
          depthWrite: false,
        })
      );
      haloInner.rotation.x = -Math.PI / 2;
      haloGroup.add(haloOuter, haloInner);
      haloGroup.position.y = 1.2;
      group.add(haloGroup);
      eliteHalo = haloGroup;

      // Floating faceted golden crown crest above head
      const crown = new THREE.Mesh(
        new THREE.OctahedronGeometry(4.8, 0),
        new THREE.MeshBasicMaterial({ color: haloColor })
      );
      crown.position.set(0, 58, 0);
      group.add(crown);
      eliteCrown = crown;
    }

    let phaseAura: THREE.Object3D | undefined;
    if (enemy.isBoss) {
      const auraGroup = new THREE.Group();
      const aura = new THREE.Mesh(
        new THREE.RingGeometry(24, 31, 36),
        new THREE.MeshBasicMaterial({
          color: 0xff3218,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        })
      );
      aura.rotation.x = -Math.PI / 2;
      const auraInner = new THREE.Mesh(
        new THREE.RingGeometry(17, 20, 28),
        new THREE.MeshBasicMaterial({
          color: 0xffaa38,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
        })
      );
      auraInner.rotation.x = -Math.PI / 2;
      auraGroup.add(aura, auraInner);
      auraGroup.position.y = 1.8;
      auraGroup.visible = false;
      group.add(auraGroup);
      phaseAura = auraGroup;
    }

    group.scale.setScalar(scale);

    return {
      group,
      bodyMat,
      shadowDisc,
      rightArm,
      leftLeg,
      rightLeg,
      eliteHalo,
      eliteCrown,
      phaseAura,
      baseColor,
      baseShadowY: 0.55 / scale,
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

    const rimLight = this.scene.userData.rimLight as THREE.DirectionalLight | undefined;
    if (rimLight) {
      rimLight.position.set(cx - 320, 260, cz - 300);
      rimLight.target.position.set(cx, 0, cz);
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
      const heightFlicker = 0.92 + Math.cos(state.time * 14 + bf.phase) * 0.22;
      bf.mesh.scale.set(flicker, heightFlicker, flicker);
      bf.innerMesh.scale.set(flicker * 0.95, heightFlicker * 1.05, flicker * 0.95);
    }

    for (let i = 0; i < this.brazierLights.length; i++) {
      const pl = this.brazierLights[i];
      const entry = scoredBraziers[i];
      if (entry && entry.distSq < 950 * 950) {
        const flicker = 1.0 + Math.sin(state.time * 12 + entry.b.phase) * 0.15;
        pl.color.setHex(entry.b.color);
        pl.intensity = 2350 * flicker;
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

    // Shrines crystal bob, orbiting rune ring & dim when used
    for (const shrine of state.shrines) {
      const s = this.shrineMeshes.get(shrine.id);
      if (!s) continue;
      if (shrine.used) {
        s.crystal.visible = false;
        s.ring.visible = false;
      } else {
        s.crystal.visible = true;
        s.ring.visible = true;
        s.crystal.rotation.y = state.time * 1.9;
        s.crystal.position.y = 50 + Math.sin(state.time * 3.2) * 5;
        s.ring.rotation.z = state.time * 1.4;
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

    // Update Player 3D Rig & warm lantern light
    const speed = Math.hypot(player.vx, player.vy);
    const bob = speed > 10 ? Math.abs(Math.sin(player.walkPhase)) * 3.4 : 0;
    this.playerRig.group.visible = !player.dead;
    this.playerRig.group.position.set(player.x, bob, player.y);
    this.playerRig.group.rotation.y = -player.facing;
    this.playerLight.position.set(player.x, 78, player.y);

    // Keep contact shadow pinned to ground plane
    if (this.playerRig.shadowDisc) {
      this.playerRig.shadowDisc.position.y = 0.55 - bob;
    }

    // Walk leg stride & billowing cape sway
    if (this.playerRig.leftLeg && this.playerRig.rightLeg) {
      const swing = speed > 10 ? Math.sin(player.walkPhase) * 0.6 : 0;
      this.playerRig.leftLeg.rotation.z = swing;
      this.playerRig.rightLeg.rotation.z = -swing;
    }
    if (this.playerRig.cape) {
      const sway = speed > 10 ? 0.24 + Math.sin(player.walkPhase * 2) * 0.1 : 0.06 + Math.sin(state.time * 2.2) * 0.04;
      this.playerRig.cape.rotation.z = sway;
    }
    if (this.playerRig.orbRing) {
      this.playerRig.orbRing.rotation.x = state.time * 2.4;
      this.playerRig.orbRing.rotation.y = state.time * 1.8;
    }

    // Expressive weapon windup / cleave follow-through + torso twist
    if (this.playerRig.rightArm && this.playerRig.leftArm) {
      if (player.attackAnimTimer > 0 && player.attackAnimKind === 'cleave') {
        const p = 1 - player.attackAnimTimer / Math.max(0.01, player.attackAnimDuration);
        // Quick windup (0..0.22) -> snappy swing arc (0.22..1.0)
        const swingAngle = p < 0.22 ? -0.35 - (p / 0.22) * 1.25 : -1.6 + ((p - 0.22) / 0.78) * 3.1;
        this.playerRig.rightArm.rotation.y = swingAngle;
        if (this.playerRig.torsoGroup) {
          this.playerRig.torsoGroup.rotation.y = swingAngle * 0.22;
        }
      } else {
        this.playerRig.rightArm.rotation.y = -0.35;
        if (this.playerRig.torsoGroup) {
          this.playerRig.torsoGroup.rotation.y = 0;
        }
      }
      if (player.attackAnimTimer > 0 && player.attackAnimKind === 'cast') {
        const p = 1 - player.attackAnimTimer / Math.max(0.01, player.attackAnimDuration);
        this.playerRig.leftArm.position.x = 4 + Math.sin(p * Math.PI) * 11;
      } else {
        this.playerRig.leftArm.position.x = 4;
      }
    }

    // Hit flash on player
    this.playerRig.bodyMat.emissive.setHex(player.hitFlashTimer > 0 ? 0xd92626 : 0x000000);
    this.playerRig.bodyMat.emissiveIntensity = player.hitFlashTimer > 0 ? 1.1 : 0;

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

      const eSpeed = Math.hypot(enemy.vx, enemy.vy);
      const bob = eSpeed > 8 ? Math.abs(Math.sin(enemy.walkPhase)) * 3.2 : 0;
      rig.group.position.set(enemy.x, bob, enemy.y);
      rig.group.rotation.y = -enemy.facing;

      if (rig.shadowDisc && rig.baseShadowY !== undefined) {
        rig.shadowDisc.position.y = rig.baseShadowY - bob / rig.group.scale.y;
      }
      if (rig.leftLeg && rig.rightLeg) {
        const legSwing = eSpeed > 8 ? Math.sin(enemy.walkPhase) * 0.55 : 0;
        rig.leftLeg.rotation.z = legSwing;
        rig.rightLeg.rotation.z = -legSwing;
      }
      if (rig.rightArm) {
        // Subtle idle weapon menace + swing punch when attacking
        const attackRatio = enemy.attackTimer > 0 && enemy.attackCooldown > 0
          ? Math.max(0, 1 - enemy.attackTimer / enemy.attackCooldown)
          : 0;
        rig.rightArm.rotation.y =
          attackRatio > 0.8 ? -0.9 + ((attackRatio - 0.8) / 0.2) * 1.9 : -0.25 + Math.sin(state.time * 2.5) * 0.08;
      }

      if (rig.eliteHalo) {
        rig.eliteHalo.rotation.y = state.time * 1.5;
      }
      if (rig.eliteCrown) {
        rig.eliteCrown.rotation.y = state.time * 2.4;
        rig.eliteCrown.position.y = 58 + Math.sin(state.time * 3.4) * 3;
      }
      if (rig.phaseAura) {
        rig.phaseAura.visible = enemy.bossPhase === 2;
        if (enemy.bossPhase === 2) {
          const s = 1 + Math.sin(state.time * 7) * 0.14;
          rig.phaseAura.scale.set(s, 1, s);
          rig.phaseAura.rotation.y = -state.time * 2.2;
        }
      }

      if (enemy.hitFlashTimer > 0) {
        rig.bodyMat.emissive.setHex(0xffffff);
        rig.bodyMat.emissiveIntensity = 1.05;
      } else if (enemy.chillTimer > 0) {
        rig.bodyMat.emissive.setHex(0x4ac4ff);
        rig.bodyMat.emissiveIntensity = 0.62;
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

  private parseHexColor(color: string, fallback: number): number {
    let parsed = this.hexColorCache.get(color);
    if (parsed === undefined) {
      parsed = parseInt(color.replace('#', ''), 16);
      this.hexColorCache.set(color, parsed);
    }
    return parsed || fallback;
  }

  private getCachedBasicMaterial(
    color: number,
    transparent: boolean,
    opacity: number,
    depthWrite: boolean,
    side: THREE.Side = THREE.FrontSide
  ): THREE.MeshBasicMaterial {
    const key =
      ((((side * 2 + (transparent ? 1 : 0)) * 2 + (depthWrite ? 1 : 0)) * 1024 +
        Math.round(opacity * 1000)) *
        0x1000000) +
      (color & 0xffffff);
    let mat = this.cachedVfxMaterials.get(key);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({
        color,
        transparent,
        opacity,
        depthWrite,
        side,
      });
      this.cachedVfxMaterials.set(key, mat);
    }
    return mat;
  }

  public dispose(): void {
    this.discTransparentPool.dispose();
    this.ringDoubleSidedPool.dispose();
    this.ringThinDoubleSidedPool.dispose();
    this.cleaveOuterDoubleSidedPool.dispose();
    this.cleaveInnerDoubleSidedPool.dispose();
    this.sphereTransparentPool.dispose();
    this.coneTransparentPool.dispose();
    this.boxTransparentPool.dispose();
    this.cylTransparentPool.dispose();
    this.sphereOpaquePool.dispose();
    this.sphereShellPool.dispose();
    this.sphereSharedTransparentPool.dispose();
    this.coneSharedTransparentPool.dispose();
    this.cylSharedTransparentPool.dispose();
    this.bossRunePool.dispose();
    this.bossSunderPool.dispose();

    for (const mat of this.cachedVfxMaterials.values()) {
      mat.dispose();
    }
    this.cachedVfxMaterials.clear();
    this.hexColorCache.clear();

    for (const geo of this.sharedGeos) {
      geo.dispose();
    }

    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
    if (this.webglAvailable && this.renderer) {
      this.renderer.dispose();
    }
  }

  private updateTransientVfxAndLights(state: GameState): void {
    this.discTransparentPool.reset();
    this.ringDoubleSidedPool.reset();
    this.ringThinDoubleSidedPool.reset();
    this.cleaveOuterDoubleSidedPool.reset();
    this.cleaveInnerDoubleSidedPool.reset();
    this.sphereTransparentPool.reset();
    this.coneTransparentPool.reset();
    this.boxTransparentPool.reset();
    this.cylTransparentPool.reset();
    this.sphereOpaquePool.reset();
    this.sphereShellPool.reset();
    this.sphereSharedTransparentPool.reset();
    this.coneSharedTransparentPool.reset();
    this.cylSharedTransparentPool.reset();
    this.bossRunePool.reset();
    this.bossSunderPool.reset();

    let skillLightIdx = 0;
    const assignSkillLight = (x: number, y: number, z: number, color: number, intensity: number) => {
      if (skillLightIdx >= this.skillLights.length) return;
      const pl = this.skillLights[skillLightIdx++];
      pl.color.setHex(color);
      pl.intensity = intensity;
      pl.position.set(x, y, z);
    };

    // 1. Ground Decals (scorch, frost, blood)
    const maxDecals = Math.min(state.decals.length, MAX_TRANSIENT_DECALS);
    for (let i = 0; i < maxDecals; i++) {
      const d = state.decals[i];
      const baseAlpha = d.kind === 'frost' ? 0.28 : d.kind === 'scorch' ? 0.48 : 0.52;
      const alpha = Math.max(0, 1 - d.elapsed / d.duration) * baseAlpha;
      const color = d.kind === 'frost' ? 0x70e0ff : d.kind === 'scorch' ? 0x160d0c : 0x621018;
      const mesh = this.discTransparentPool.acquire(color, alpha);
      mesh.rotation.set(-Math.PI / 2, 0, 0);
      mesh.position.set(d.x, 0.42, d.y);
      mesh.scale.setScalar(d.radius);
    }

    // 2. Boss Ground Telegraphs (crisp outer ring + expanding inner fill + pulsing warning rune!)
    for (const t of state.bossTelegraphs) {
      const progress = Math.min(1, t.elapsed / Math.max(0.01, t.duration));
      const pulse = 0.78 + Math.sin(state.time * 18) * 0.22;
      const imminent = progress > 0.78;

      if (t.kind === 'slam' || t.kind === 'nova') {
        // High-contrast outer danger border ring
        const outer = this.ringDoubleSidedPool.acquire(imminent ? 0xffd26a : 0xff2e1e, 0.95);
        outer.rotation.set(-Math.PI / 2, 0, 0);
        outer.position.set(t.x, 1.6, t.y);
        outer.scale.setScalar(t.radius);

        // Subtle outer halo rim
        const halo = this.ringThinDoubleSidedPool.acquire(0xff8c38, 0.55 * pulse);
        halo.rotation.set(-Math.PI / 2, 0, 0);
        halo.position.set(t.x, 1.5, t.y);
        halo.scale.setScalar(t.radius * 1.05);

        // Expanding inner danger fill
        const fill = this.discTransparentPool.acquire(
          imminent ? 0xff6e28 : 0xe8281c,
          0.22 + progress * 0.42
        );
        fill.rotation.set(-Math.PI / 2, 0, 0);
        fill.position.set(t.x, 1.1, t.y);
        fill.scale.setScalar(Math.max(4, t.radius * progress));

        // Pulsing rotating warning rune cross inside the telegraph
        const rune = this.bossRunePool.acquire(imminent ? 0xfff0b0 : 0xffa042, 0.65 * pulse);
        rune.group.position.set(t.x, 1.75, t.y);
        rune.group.rotation.set(0, state.time * 1.8, 0);
        rune.bar1.scale.set(t.radius * 1.3, 0.3, 3.2);
        rune.bar2.scale.set(3.2, 0.3, t.radius * 1.3);

        assignSkillLight(t.x, 58, t.y, imminent ? 0xff8c28 : 0xff2818, 3000 * (0.65 + progress * 0.65));
      } else if (t.kind === 'sunder') {
        const sunder = this.bossSunderPool.acquire(
          imminent ? 0xffdf78 : 0xff5a28,
          imminent ? 0xffb238 : 0xff6824
        );
        sunder.group.position.set(t.x, 1.4, t.y);
        sunder.group.rotation.set(0, -t.angle, 0);

        sunder.lane.scale.set(t.length, 0.3, t.width);
        sunder.lane.position.set(t.length / 2, 0, 0);

        // Crisp side warning rails
        sunder.railL.scale.set(t.length, 0.5, 3.2);
        sunder.railL.position.set(t.length / 2, 0.2, -t.width / 2);
        sunder.railR.scale.set(t.length, 0.5, 3.2);
        sunder.railR.position.set(t.length / 2, 0.2, t.width / 2);

        // Advancing molten charge fill
        const chargeLen = Math.max(8, t.length * progress);
        sunder.charge.scale.set(chargeLen, 0.4, t.width * 0.88);
        sunder.charge.position.set(chargeLen / 2, 0.35, 0);

        assignSkillLight(
          t.x + Math.cos(t.angle) * t.length * 0.5,
          48,
          t.y + Math.sin(t.angle) * t.length * 0.5,
          0xff5220,
          2800
        );
      }
    }

    // 3. Projectiles (Incandescent Fireballs + ember trail, Enemy Bolts, Boss Orbs)
    for (const p of state.projectiles) {
      const hex = this.parseHexColor(p.color, 0xff7a2b);
      const angle = Math.atan2(p.vy, p.vx);

      // White-hot incandescent core
      const hotCore = this.sphereOpaquePool.acquire(
        this.getCachedBasicMaterial(p.owner === 'player' ? 0xfff5cc : 0xffffff, false, 1, true)
      );
      hotCore.rotation.set(0, 0, 0);
      hotCore.position.set(p.x, 26, p.y);
      hotCore.scale.setScalar(p.radius * 0.72);

      // Vivid colored shell
      const shell = this.sphereShellPool.acquire(
        this.getCachedBasicMaterial(hex, true, 0.88, true)
      );
      shell.rotation.set(0, 0, 0);
      shell.position.set(p.x, 26, p.y);
      shell.scale.setScalar(p.radius * 1.25);

      // Outer heat halo
      const halo = this.sphereSharedTransparentPool.acquire(
        this.getCachedBasicMaterial(p.owner === 'player' ? 0xffae42 : hex, true, 0.36, false)
      );
      halo.rotation.set(0, 0, 0);
      halo.position.set(p.x, 26, p.y);
      halo.scale.setScalar(p.radius * 2.05);

      // Trailing ember comet tail opposite velocity
      const tailLen = p.radius * 3.8;
      const tail = this.coneSharedTransparentPool.acquire(
        this.getCachedBasicMaterial(hex, true, 0.65, false)
      );
      tail.position.set(
        p.x - Math.cos(angle) * tailLen * 0.55,
        26,
        p.y - Math.sin(angle) * tailLen * 0.55
      );
      tail.rotation.set(0, -angle, Math.PI / 2);
      tail.scale.set(p.radius * 0.95, tailLen, p.radius * 0.95);

      if (p.owner === 'player') {
        assignSkillLight(p.x, 38, p.y, 0xff7824, 2600);
      }
    }

    // 4. Visual Effects (Layered Cleave, Frost Nova ice spikes, Shockwave Explosions, Flame Dash)
    for (const fx of state.effects) {
      const t = Math.min(1, fx.elapsed / Math.max(0.01, fx.duration));
      const inv = 1 - t;
      const hex = this.parseHexColor(fx.color, 0xff9842);

      if (fx.kind === 'cleave') {
        // Layered metallic steel outer arc + crimson/gold inner slash arc
        const outerArc = this.cleaveOuterDoubleSidedPool.acquire(0xfff2cc, inv * 0.92);
        outerArc.rotation.set(-Math.PI / 2, 0, fx.angle);
        outerArc.position.set(fx.x, 23, fx.y);
        outerArc.scale.setScalar(fx.radius * (0.88 + t * 0.16));

        const innerArc = this.cleaveInnerDoubleSidedPool.acquire(0xe84838, inv * 0.72);
        innerArc.rotation.set(-Math.PI / 2, 0, fx.angle);
        innerArc.position.set(fx.x, 21.5, fx.y);
        innerArc.scale.setScalar(fx.radius * (0.82 + t * 0.14));
        assignSkillLight(fx.x, 36, fx.y, 0xffc878, 1600 * inv);
      } else if (fx.kind === 'frostNova') {
        const r = Math.max(8, fx.radius * (0.24 + 0.82 * t));
        // Expanding frost ground ring + icy mist disc
        const ring = this.ringDoubleSidedPool.acquire(0x9cf0ff, inv * 0.95);
        ring.rotation.set(-Math.PI / 2, 0, 0);
        ring.position.set(fx.x, 10, fx.y);
        ring.scale.setScalar(r);

        const mist = this.discTransparentPool.acquire(0x4cc4ff, inv * 0.28);
        mist.rotation.set(-Math.PI / 2, 0, 0);
        mist.position.set(fx.x, 2, fx.y);
        mist.scale.setScalar(r * 0.95);

        // 10 radial crystalline ice spikes erupting outward
        const spikeCount = 10;
        const spikeOpacity = inv * 0.9;
        const spikeH = 26 * (0.5 + Math.sin(t * Math.PI) * 0.75);
        for (let i = 0; i < spikeCount; i++) {
          const a = (i / spikeCount) * Math.PI * 2 + 0.3;
          const spike = this.coneTransparentPool.acquire(0xc2f6ff, spikeOpacity);
          spike.position.set(fx.x + Math.cos(a) * r * 0.82, spikeH * 0.4, fx.y + Math.sin(a) * r * 0.82);
          spike.rotation.set(0, -a, -0.35);
          spike.scale.set(5.5, spikeH, 5.5);
        }
        assignSkillLight(fx.x, 48, fx.y, 0x62deff, 3400 * inv);
      } else if (fx.kind === 'explosion' || fx.kind === 'bossSlam' || fx.kind === 'deathBurst') {
        const r = Math.max(8, fx.radius * (0.28 + 0.78 * t));
        // Incandescent core flash + outer blast dome + expanding ground shockwave ring
        const blast = this.sphereTransparentPool.acquire(hex, inv * 0.68);
        blast.rotation.set(0, 0, 0);
        blast.position.set(fx.x, 16, fx.y);
        blast.scale.set(r, r * 0.48, r);

        if (t < 0.45) {
          const flash = this.sphereTransparentPool.acquire(0xfff2c2, (1 - t / 0.45) * 0.85);
          flash.rotation.set(0, 0, 0);
          flash.position.set(fx.x, 18, fx.y);
          flash.scale.setScalar(r * 0.48);
        }

        const shock = this.ringDoubleSidedPool.acquire(0xffc86b, inv * 0.88);
        shock.rotation.set(-Math.PI / 2, 0, 0);
        shock.position.set(fx.x, 4, fx.y);
        shock.scale.setScalar(r * 1.15);
        assignSkillLight(fx.x, 50, fx.y, hex, 3600 * inv);
      } else if (fx.kind === 'dashTrail' || fx.kind === 'bossSunder') {
        const midX = fx.x + Math.cos(fx.angle) * (fx.radius * 0.5);
        const midZ = fx.y + Math.sin(fx.angle) * (fx.radius * 0.5);
        const w = fx.kind === 'bossSunder' ? 48 : 22;

        const ribbon = this.boxTransparentPool.acquire(hex, inv * 0.72);
        ribbon.position.set(midX, 12, midZ);
        ribbon.rotation.set(0, -fx.angle, 0);
        ribbon.scale.set(Math.max(10, fx.radius), 7, w);

        // Bright molten core streak
        const coreRibbon = this.boxTransparentPool.acquire(0xffe8a0, inv * 0.85);
        coreRibbon.position.set(midX, 14, midZ);
        coreRibbon.rotation.set(0, -fx.angle, 0);
        coreRibbon.scale.set(Math.max(8, fx.radius * 0.92), 3.5, w * 0.36);
        assignSkillLight(midX, 38, midZ, hex, 2500 * inv);
      } else if (fx.kind === 'levelUp' || fx.kind === 'shrinePulse' || fx.kind === 'flask') {
        const beam = this.cylTransparentPool.acquire(hex, inv * 0.48);
        beam.rotation.set(0, 0, 0);
        beam.position.set(fx.x, 70, fx.y);
        beam.scale.set(22 + t * 28, 140, 22 + t * 28);
      }
    }

    // 5. 3D Particles (sparks, shards, embers)
    const maxParticles = Math.min(state.particles.length, MAX_TRANSIENT_PARTICLES);
    for (let i = 0; i < maxParticles; i++) {
      const pt = state.particles[i];
      const inv = Math.max(0, 1 - pt.elapsed / Math.max(0.01, pt.duration));
      const hex = this.parseHexColor(pt.color, 0xffa24d);
      const mesh = this.boxTransparentPool.acquire(hex, inv * 0.9);
      mesh.rotation.set(0, 0, 0);
      mesh.position.set(pt.x, 14 + (1 - inv) * 24, pt.y);
      const s = pt.size * (0.6 + inv * 0.9);
      mesh.scale.set(s, s, s);
    }

    // 6. Ground Loot & Support Gem Vertical Glow Beams
    for (const g of state.groundLoot) {
      const style = RARITY_STYLES[g.item.rarity];
      const beamH = g.item.rarity === 'unique' ? 140 : g.item.rarity === 'rare' ? 110 : 62;
      const beam = this.cylSharedTransparentPool.acquire(
        this.getCachedBasicMaterial(
          style.beamHex,
          true,
          g.item.rarity === 'normal' ? 0.25 : 0.48,
          false
        )
      );
      beam.rotation.set(0, 0, 0);
      beam.position.set(g.x, beamH / 2, g.y);
      beam.scale.set(3.2, beamH, 3.2);
    }

    for (const gg of state.groundGems) {
      const def = SUPPORT_GEMS[gg.gem.kind];
      const hex = def.color === 'green' ? 0x49e082 : def.color === 'red' ? 0xff4d4d : 0x4da6ff;
      const beam = this.cylSharedTransparentPool.acquire(
        this.getCachedBasicMaterial(hex, true, 0.62, false)
      );
      beam.rotation.set(0, 0, 0);
      beam.position.set(gg.x, 60, gg.y);
      beam.scale.set(4, 120, 4);
    }

    // Hide any unused pooled meshes/groups from previous frames
    this.discTransparentPool.hideUnused();
    this.ringDoubleSidedPool.hideUnused();
    this.ringThinDoubleSidedPool.hideUnused();
    this.cleaveOuterDoubleSidedPool.hideUnused();
    this.cleaveInnerDoubleSidedPool.hideUnused();
    this.sphereTransparentPool.hideUnused();
    this.coneTransparentPool.hideUnused();
    this.boxTransparentPool.hideUnused();
    this.cylTransparentPool.hideUnused();
    this.sphereOpaquePool.hideUnused();
    this.sphereShellPool.hideUnused();
    this.sphereSharedTransparentPool.hideUnused();
    this.coneSharedTransparentPool.hideUnused();
    this.cylSharedTransparentPool.hideUnused();
    this.bossRunePool.hideUnused();
    this.bossSunderPool.hideUnused();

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

    // 3. Ground Loot & Support Gem clickable PoE-style nameplates with anti-overlap spacing
    const placedRects: Array<{ x: number; y: number; w: number; h: number }> = [];
    const resolveLabelY = (x: number, desiredY: number, w: number, h: number): number => {
      let y = desiredY;
      for (let attempt = 0; attempt < 8; attempt++) {
        const collides = placedRects.some(
          (r) => x < r.x + r.w + 4 && x + w + 4 > r.x && y < r.y + r.h + 4 && y + h + 4 > r.y
        );
        if (!collides) break;
        y -= h + 5;
      }
      placedRects.push({ x, y, w, h });
      return y;
    };

    ctx.font = '700 12px "Cinzel", Georgia, serif';
    for (const g of state.groundLoot) {
      const pos = this.worldToScreen(g.x, g.y, 26);
      const style = RARITY_STYLES[g.item.rarity];
      const text = g.item.name;
      const padX = 11;
      const h = 24;
      const w = Math.ceil(ctx.measureText(text).width) + padX * 2;
      const x = Math.round(pos.x - w / 2);
      const y = resolveLabelY(x, Math.round(pos.y - h / 2), w, h);

      g.screenBounds = { x, y, w, h };

      const hovered = state.hoveredLootId === g.id;
      ctx.save();
      ctx.shadowColor = hovered ? 'rgba(255, 232, 168, 0.45)' : 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = hovered ? 12 : 7;
      ctx.shadowOffsetY = hovered ? 0 : 2;
      ctx.fillStyle = hovered ? 'rgba(46, 36, 24, 0.98)' : style.bg;
      ctx.fillRect(x, y, w, h);
      ctx.restore();

      ctx.strokeStyle = hovered ? '#ffffff' : style.border;
      ctx.lineWidth = hovered ? 1.8 : 1.3;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

      if (g.item.rarity === 'rare' || g.item.rarity === 'unique') {
        ctx.strokeStyle = hovered ? 'rgba(255,255,255,0.45)' : 'rgba(255, 224, 140, 0.25)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 2.5, y + 2.5, w - 5, h - 5);
      }

      ctx.fillStyle = hovered ? '#ffffff' : style.text;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x + w / 2, y + h / 2 + 0.5);
    }

    // 4. Ground Support Gem clickable labels
    for (const gg of state.groundGems) {
      const pos = this.worldToScreen(gg.x, gg.y, 28);
      const def = SUPPORT_GEMS[gg.gem.kind];
      const text = `◆ ${def.name} Support`;
      const padX = 11;
      const h = 24;
      const w = Math.ceil(ctx.measureText(text).width) + padX * 2;
      const x = Math.round(pos.x - w / 2);
      const y = resolveLabelY(x, Math.round(pos.y - h / 2), w, h);
      gg.screenBounds = { x, y, w, h };

      const border = def.color === 'green' ? '#49e082' : def.color === 'red' ? '#ff6464' : '#58a8ff';
      const hovered = state.hoveredGemId === gg.id;
      ctx.save();
      ctx.shadowColor = hovered ? 'rgba(120, 230, 255, 0.5)' : 'rgba(0, 0, 0, 0.88)';
      ctx.shadowBlur = hovered ? 12 : 7;
      ctx.shadowOffsetY = hovered ? 0 : 2;
      ctx.fillStyle = hovered ? 'rgba(20, 44, 42, 0.98)' : 'rgba(10, 24, 28, 0.95)';
      ctx.fillRect(x, y, w, h);
      ctx.restore();

      ctx.strokeStyle = hovered ? '#ffffff' : border;
      ctx.lineWidth = hovered ? 2 : 1.4;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

      ctx.fillStyle = hovered ? '#ffffff' : border;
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
