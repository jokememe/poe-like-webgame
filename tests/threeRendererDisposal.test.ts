import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createInitialGameState } from '../src/game/engine';
import type { GameState } from '../src/game/types';
import { ThreeRenderer, disposeObject3DResources } from '../src/render/threeRenderer';

interface RendererTestHarness {
  builtWorldRef: GameState['world'] | null;
  worldGroup: THREE.Group;
  dynamicGroup: THREE.Group;
  brazierFlames: unknown[];
  propMeshes: Map<string, THREE.Object3D>;
  shrineMeshes: Map<string, unknown>;
  chestMeshes: Map<string, unknown>;
  portalGroup: THREE.Group | null;
  fogMesh: THREE.InstancedMesh | null;
  fogCols: number;
  fogRows: number;
  floorTex: THREE.Texture;
  floorBump: THREE.Texture;
  floorRoughness: THREE.Texture;
  wallTex: THREE.Texture;
  wallBump: THREE.Texture;
  wallRoughness: THREE.Texture;
  contactShadowTex: THREE.Texture;
  sharedDiscGeo: THREE.CircleGeometry;
  sharedGeos: Set<THREE.BufferGeometry>;
  playerLight: THREE.PointLight;
  playerRig: {
    group: THREE.Group;
    bodyMat: THREE.MeshStandardMaterial;
  };
  enemyRigs: Map<string, { group: THREE.Group; bodyMat: THREE.MeshStandardMaterial }>;
  rebuildWorld: (state: GameState) => void;
  updateEntities: (state: GameState) => void;
}

function createRendererHarness(): RendererTestHarness {
  const harness = Object.create(ThreeRenderer.prototype) as RendererTestHarness;
  const sharedDiscGeo = new THREE.CircleGeometry(1, 36);

  harness.builtWorldRef = null;
  harness.worldGroup = new THREE.Group();
  harness.dynamicGroup = new THREE.Group();
  harness.brazierFlames = [];
  harness.propMeshes = new Map();
  harness.shrineMeshes = new Map();
  harness.chestMeshes = new Map();
  harness.portalGroup = null;
  harness.fogMesh = null;
  harness.fogCols = 0;
  harness.fogRows = 0;
  harness.floorTex = new THREE.Texture();
  harness.floorBump = new THREE.Texture();
  harness.floorRoughness = new THREE.Texture();
  harness.wallTex = new THREE.Texture();
  harness.wallBump = new THREE.Texture();
  harness.wallRoughness = new THREE.Texture();
  harness.contactShadowTex = new THREE.Texture();
  harness.sharedDiscGeo = sharedDiscGeo;
  harness.sharedGeos = new Set<THREE.BufferGeometry>([sharedDiscGeo]);
  harness.playerLight = new THREE.PointLight(0xffcfa0, 1750, 460, 1.42);
  harness.playerRig = {
    group: new THREE.Group(),
    bodyMat: new THREE.MeshStandardMaterial({ color: 0x454e63 }),
  };
  harness.dynamicGroup.add(harness.playerRig.group);
  harness.enemyRigs = new Map();

  return harness;
}

function collectOwnedResources(
  root: THREE.Object3D,
  sharedGeos: ReadonlySet<THREE.BufferGeometry>
): {
  geometries: Set<THREE.BufferGeometry>;
  materials: Set<THREE.Material>;
  instancedMeshes: Set<THREE.InstancedMesh>;
} {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const instancedMeshes = new Set<THREE.InstancedMesh>();

  root.traverse((obj) => {
    if (obj instanceof THREE.InstancedMesh) {
      instancedMeshes.add(obj);
    }
    const renderable = obj as THREE.Object3D & {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };
    if (renderable.geometry && !sharedGeos.has(renderable.geometry)) {
      geometries.add(renderable.geometry);
    }
    if (renderable.material) {
      if (Array.isArray(renderable.material)) {
        for (const mat of renderable.material) {
          materials.add(mat);
        }
      } else {
        materials.add(renderable.material);
      }
    }
  });

  return { geometries, materials, instancedMeshes };
}

describe('ThreeRenderer GPU resource disposal', () => {
  it('disposes owned geometries, single materials, material arrays, and InstancedMesh once while skipping shared assets and textures', () => {
    const root = new THREE.Group();

    const sharedGeo = new THREE.CircleGeometry(1, 16);
    const sharedMat = new THREE.MeshStandardMaterial({ color: 0x333333 });
    const sharedTex = new THREE.Texture();

    const ownedGeo = new THREE.BoxGeometry(10, 10, 10);
    const reusedGeo = new THREE.PlaneGeometry(8, 8);
    const ownedSingleMat = new THREE.MeshBasicMaterial({ map: sharedTex, transparent: true });
    const arrayMatA = new THREE.MeshStandardMaterial({ map: sharedTex });
    const arrayMatB = new THREE.MeshStandardMaterial({ color: 0x111111 });

    // Mesh with owned geometry + material array (with duplicate entries + shared material)
    const wallMesh = new THREE.Mesh(ownedGeo, [
      arrayMatA,
      arrayMatA,
      arrayMatB,
      arrayMatB,
      sharedMat,
      arrayMatA,
    ]);

    // Contact shadow mesh pairing shared geometry + owned material referencing shared texture
    const shadowMesh = new THREE.Mesh(sharedGeo, ownedSingleMat);

    // Two meshes reusing the same local geometry and material
    const spokeA = new THREE.Mesh(reusedGeo, ownedSingleMat);
    const spokeB = new THREE.Mesh(reusedGeo, ownedSingleMat);

    // InstancedMesh with its own geometry and material
    const instGeo = new THREE.PlaneGeometry(4, 4);
    const instMat = new THREE.MeshBasicMaterial({ color: 0x050409 });
    const instMesh = new THREE.InstancedMesh(instGeo, instMat, 12);

    root.add(wallMesh, shadowMesh, spokeA, spokeB, instMesh);

    const ownedGeoSpy = vi.spyOn(ownedGeo, 'dispose');
    const reusedGeoSpy = vi.spyOn(reusedGeo, 'dispose');
    const instGeoSpy = vi.spyOn(instGeo, 'dispose');
    const ownedSingleMatSpy = vi.spyOn(ownedSingleMat, 'dispose');
    const arrayMatASpy = vi.spyOn(arrayMatA, 'dispose');
    const arrayMatBSpy = vi.spyOn(arrayMatB, 'dispose');
    const instMatSpy = vi.spyOn(instMat, 'dispose');
    const instMeshSpy = vi.spyOn(instMesh, 'dispose');

    const sharedGeoSpy = vi.spyOn(sharedGeo, 'dispose');
    const sharedMatSpy = vi.spyOn(sharedMat, 'dispose');
    const sharedTexSpy = vi.spyOn(sharedTex, 'dispose');

    disposeObject3DResources(root, new Set([sharedGeo]), new Set([sharedMat]));

    expect(ownedGeoSpy).toHaveBeenCalledTimes(1);
    expect(reusedGeoSpy).toHaveBeenCalledTimes(1);
    expect(instGeoSpy).toHaveBeenCalledTimes(1);
    expect(ownedSingleMatSpy).toHaveBeenCalledTimes(1);
    expect(arrayMatASpy).toHaveBeenCalledTimes(1);
    expect(arrayMatBSpy).toHaveBeenCalledTimes(1);
    expect(instMatSpy).toHaveBeenCalledTimes(1);
    expect(instMeshSpy).toHaveBeenCalledTimes(1);

    expect(sharedGeoSpy).not.toHaveBeenCalled();
    expect(sharedMatSpy).not.toHaveBeenCalled();
    expect(sharedTexSpy).not.toHaveBeenCalled();
  });

  it('disposes previous floor worldGroup geometries, materials, and fogMesh on rebuildWorld without disposing shared assets', () => {
    const harness = createRendererHarness();
    const state = createInitialGameState();

    harness.rebuildWorld(state);
    expect(harness.worldGroup.children.length).toBeGreaterThan(0);
    expect(harness.fogMesh).toBeInstanceOf(THREE.InstancedMesh);

    const firstFloor = collectOwnedResources(harness.worldGroup, harness.sharedGeos);
    expect(firstFloor.geometries.size).toBeGreaterThan(0);
    expect(firstFloor.materials.size).toBeGreaterThan(0);
    expect(firstFloor.instancedMeshes.size).toBe(1);

    const geoSpies = Array.from(firstFloor.geometries, (g) => vi.spyOn(g, 'dispose'));
    const matSpies = Array.from(firstFloor.materials, (m) => vi.spyOn(m, 'dispose'));
    const instSpies = Array.from(firstFloor.instancedMeshes, (im) => vi.spyOn(im, 'dispose'));

    const sharedDiscSpy = vi.spyOn(harness.sharedDiscGeo, 'dispose');
    const textureSpies = [
      vi.spyOn(harness.floorTex, 'dispose'),
      vi.spyOn(harness.floorBump, 'dispose'),
      vi.spyOn(harness.floorRoughness, 'dispose'),
      vi.spyOn(harness.wallTex, 'dispose'),
      vi.spyOn(harness.wallBump, 'dispose'),
      vi.spyOn(harness.wallRoughness, 'dispose'),
      vi.spyOn(harness.contactShadowTex, 'dispose'),
    ];

    // Rebuild for a new floor
    const nextFloorState = createInitialGameState();
    harness.rebuildWorld(nextFloorState);

    for (const spy of geoSpies) {
      expect(spy).toHaveBeenCalledTimes(1);
    }
    for (const spy of matSpies) {
      expect(spy).toHaveBeenCalledTimes(1);
    }
    for (const spy of instSpies) {
      expect(spy).toHaveBeenCalledTimes(1);
    }

    expect(sharedDiscSpy).not.toHaveBeenCalled();
    for (const spy of textureSpies) {
      expect(spy).not.toHaveBeenCalled();
    }
  });

  it('disposes dead enemy rig geometries and materials in updateEntities while preserving shared assets and surviving rigs', () => {
    const harness = createRendererHarness();
    const state = createInitialGameState();
    expect(state.enemies.length).toBeGreaterThanOrEqual(2);

    // Sync initial enemies so rigs are created and added to dynamicGroup
    harness.updateEntities(state);

    const [removedEnemy, survivingEnemy] = state.enemies;
    const removedRig = harness.enemyRigs.get(removedEnemy.id);
    const survivingRig = harness.enemyRigs.get(survivingEnemy.id);
    expect(removedRig).toBeDefined();
    expect(survivingRig).toBeDefined();

    const removedResources = collectOwnedResources(removedRig!.group, harness.sharedGeos);
    const survivingResources = collectOwnedResources(survivingRig!.group, harness.sharedGeos);
    expect(removedResources.geometries.size).toBeGreaterThan(0);
    expect(removedResources.materials.size).toBeGreaterThan(0);

    const removedGeoSpies = Array.from(removedResources.geometries, (g) => vi.spyOn(g, 'dispose'));
    const removedMatSpies = Array.from(removedResources.materials, (m) => vi.spyOn(m, 'dispose'));
    const survivingGeoSpies = Array.from(survivingResources.geometries, (g) => vi.spyOn(g, 'dispose'));
    const survivingMatSpies = Array.from(survivingResources.materials, (m) => vi.spyOn(m, 'dispose'));

    const sharedDiscSpy = vi.spyOn(harness.sharedDiscGeo, 'dispose');
    const contactShadowTexSpy = vi.spyOn(harness.contactShadowTex, 'dispose');

    // Remove the dead enemy and re-sync entities
    state.enemies = state.enemies.filter((e) => e.id !== removedEnemy.id);
    harness.updateEntities(state);

    expect(harness.enemyRigs.has(removedEnemy.id)).toBe(false);
    expect(harness.dynamicGroup.children).not.toContain(removedRig!.group);

    for (const spy of removedGeoSpies) {
      expect(spy).toHaveBeenCalledTimes(1);
    }
    for (const spy of removedMatSpies) {
      expect(spy).toHaveBeenCalledTimes(1);
    }

    expect(sharedDiscSpy).not.toHaveBeenCalled();
    expect(contactShadowTexSpy).not.toHaveBeenCalled();

    for (const spy of survivingGeoSpies) {
      expect(spy).not.toHaveBeenCalled();
    }
    for (const spy of survivingMatSpies) {
      expect(spy).not.toHaveBeenCalled();
    }
  });
});
