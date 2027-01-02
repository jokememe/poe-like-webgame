import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialGameState } from '../src/game/engine';
import { generateDungeon } from '../src/game/dungeon';
import { ThreeRenderer } from '../src/render/threeRenderer';

vi.mock('three', async () => {
  const actual = await vi.importActual<typeof import('three')>('three');
  class MockWebGLRenderer {
    public shadowMap = { enabled: false, type: actual.PCFSoftShadowMap };
    public toneMapping = actual.NoToneMapping;
    public toneMappingExposure = 1;
    public setClearColor = vi.fn();
    public setPixelRatio = vi.fn();
    public setSize = vi.fn();
    public render = vi.fn();
    public getDrawingBufferSize = vi.fn((target: THREE.Vector2) => target.set(1280, 720));
    public getContext = vi.fn(() => ({
      getExtension: vi.fn(() => null),
      getParameter: vi.fn(() => 0),
    }));
  }
  return {
    ...actual,
    WebGLRenderer: MockWebGLRenderer,
  };
});

function createMock2DContext(): Record<string, unknown> {
  const grad = { addColorStop: vi.fn() };
  return {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    scale: vi.fn(),
    createLinearGradient: vi.fn(() => grad),
    createRadialGradient: vi.fn(() => grad),
  };
}

function createMockCanvas(): HTMLCanvasElement {
  const ctx = createMock2DContext();
  return {
    width: 1280,
    height: 720,
    style: { width: '', height: '' },
    getContext: vi.fn(() => ctx),
  } as unknown as HTMLCanvasElement;
}

describe('ThreeRenderer InstancedMesh Batching & Prop Shadow Culling', () => {
  const origDocument = globalThis.document;
  const origWindow = globalThis.window;

  beforeEach(() => {
    (globalThis as unknown as { document: unknown }).document = {
      createElement: vi.fn(() => createMockCanvas()),
    };
    (globalThis as unknown as { window: unknown }).window = {
      innerWidth: 1280,
      innerHeight: 720,
      devicePixelRatio: 1,
    };
  });

  afterEach(() => {
    (globalThis as unknown as { document: unknown }).document = origDocument;
    (globalThis as unknown as { window: unknown }).window = origWindow;
    vi.restoreAllMocks();
  });

  function createRenderer(): {
    renderer: ThreeRenderer;
    internal: {
      worldGroup: THREE.Group;
      sharedGeos: Set<THREE.BufferGeometry>;
      floorTex: THREE.CanvasTexture;
      wallTex: THREE.CanvasTexture;
      contactShadowTex: THREE.CanvasTexture;
      propInstances: Map<
        string,
        {
          broken: boolean;
          entries: Array<{ mesh: THREE.InstancedMesh; index: number; matrix: THREE.Matrix4 }>;
        }
      >;
      shrineMeshes: Map<string, { group: THREE.Group; crystal: THREE.Mesh; ring: THREE.Mesh }>;
      chestMeshes: Map<string, { group: THREE.Group; lid: THREE.Object3D }>;
      rebuildWorld: (state: ReturnType<typeof createInitialGameState>) => void;
      updateWorldInteractables: (state: ReturnType<typeof createInitialGameState>) => void;
    };
  } {
    const renderer = new ThreeRenderer(createMockCanvas(), createMockCanvas());
    const internal = renderer as unknown as ReturnType<typeof createRenderer>['internal'];
    return { renderer, internal };
  }

  it('batches static dungeon walls and props into InstancedMesh layers with bounded worldGroup child count', () => {
    const { internal } = createRenderer();
    const state = createInitialGameState();

    internal.rebuildWorld(state);

    const baseChildren = internal.worldGroup.children;
    const baseInstanced = baseChildren.filter(
      (child): child is THREE.InstancedMesh => child instanceof THREE.InstancedMesh
    );

    // Must create InstancedMesh batches for walls, structural details, props, contact shadows, and fog
    expect(baseInstanced.length).toBeGreaterThanOrEqual(10);
    expect(baseChildren.length).toBeLessThan(35);

    // Every InstancedMesh must disable frustum culling to prevent camera-edge disappearance
    for (const batch of baseInstanced) {
      expect(batch.frustumCulled).toBe(false);
    }

    // Structural shadow-casting batches exist (wall bodies, pillar/altar/jamb shafts, archway lintels)
    const shadowCasters = baseInstanced.filter((b) => b.castShadow);
    expect(shadowCasters.length).toBeGreaterThanOrEqual(2);
    expect(shadowCasters.length).toBeLessThanOrEqual(3);

    // Wall side and top instanced layers preserve wall count with separate materials
    const wallCount = state.world.obstacles.filter((o) => o.kind === 'wall').length;
    const wallBodyBatch = shadowCasters.find((b) => b.count === wallCount);
    expect(wallBodyBatch).toBeDefined();
    const wallTopBatch = baseInstanced.find((b) => !b.castShadow && b.count === wallCount);
    expect(wallTopBatch).toBeDefined();

    // All non-structural prop InstancedMesh batches must have castShadow = false
    for (const batch of baseInstanced) {
      if (!shadowCasters.includes(batch)) {
        expect(batch.castShadow).toBe(false);
      }
    }

    // Adding 150 extra walls, pillars, altars, barrels, and urns must NOT grow worldGroup child count
    const extraState = createInitialGameState();
    for (let i = 0; i < 60; i++) {
      extraState.world.obstacles.push({
        id: `extra-wall-${i}`,
        kind: 'wall',
        x: 100 + i * 20,
        y: 100,
        w: 40,
        h: 40,
      });
      extraState.world.obstacles.push({
        id: `extra-pillar-${i}`,
        kind: 'pillar',
        x: 100 + i * 20,
        y: 200,
        w: 36,
        h: 36,
      });
      extraState.destructibles.push({
        id: `extra-barrel-${i}`,
        kind: i % 2 === 0 ? 'barrel' : 'urn',
        x: 100 + i * 20,
        y: 300,
        radius: 16,
        broken: false,
      });
    }

    internal.rebuildWorld(extraState);
    expect(internal.worldGroup.children.length).toBeLessThanOrEqual(baseChildren.length + 2);
  });

  it('hides only the broken destructible prop via zero-scale instance matrix and updates interactive shrines/chests', () => {
    const { internal } = createRenderer();
    const state = createInitialGameState();
    internal.rebuildWorld(state);

    expect(state.destructibles.length).toBeGreaterThanOrEqual(2);
    const firstProp = state.destructibles[0];
    const secondProp = state.destructibles[1];

    const firstTracked = internal.propInstances.get(firstProp.id)!;
    const secondTracked = internal.propInstances.get(secondProp.id)!;
    expect(firstTracked).toBeDefined();
    expect(firstTracked.entries.length).toBeGreaterThanOrEqual(3);

    // Track instanceMatrix version before and after breaking firstProp
    const initialVersions = firstTracked.entries.map((e) => e.mesh.instanceMatrix.version);

    // No-op frame should not bump instanceMatrix version
    internal.updateWorldInteractables(state);
    expect(firstTracked.entries.map((e) => e.mesh.instanceMatrix.version)).toEqual(initialVersions);

    // Break only the first prop
    firstProp.broken = true;
    internal.updateWorldInteractables(state);

    const readMat = new THREE.Matrix4();
    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    const readScale = new THREE.Vector3();
    const readPos = new THREE.Vector3();
    const readQuat = new THREE.Quaternion();

    for (let i = 0; i < firstTracked.entries.length; i++) {
      const entry = firstTracked.entries[i];
      entry.mesh.getMatrixAt(entry.index, readMat);
      expect(readMat.equals(zeroMat)).toBe(true);
      expect(entry.mesh.instanceMatrix.version).toBeGreaterThan(initialVersions[i]);
    }

    // Subsequent frame with no state change must NOT bump version again
    const brokenVersions = firstTracked.entries.map((e) => e.mesh.instanceMatrix.version);
    internal.updateWorldInteractables(state);
    expect(firstTracked.entries.map((e) => e.mesh.instanceMatrix.version)).toEqual(brokenVersions);

    // Second prop remains intact with non-zero scale
    for (const entry of secondTracked.entries) {
      entry.mesh.getMatrixAt(entry.index, readMat);
      readMat.decompose(readPos, readQuat, readScale);
      expect(readScale.x).toBeGreaterThan(0);
      expect(readScale.y).toBeGreaterThan(0);
      expect(readScale.z).toBeGreaterThan(0);
    }

    // Shrine hides crystal & ring when used
    if (state.shrines.length > 0) {
      const shrine = state.shrines[0];
      const shrineObj = internal.shrineMeshes.get(shrine.id)!;
      shrine.used = true;
      internal.updateWorldInteractables(state);
      expect(shrineObj.crystal.visible).toBe(false);
      expect(shrineObj.ring.visible).toBe(false);
    }

    // Chest swings lid open when opened
    if (state.chests.length > 0) {
      const chest = state.chests[0];
      const chestObj = internal.chestMeshes.get(chest.id)!;
      chest.opened = true;
      internal.updateWorldInteractables(state);
      expect(chestObj.lid.rotation.x).toBeCloseTo(-1.15, 5);
    }
  });

  it('disposes previous floor InstancedMesh batches and floor-scoped resources on floor transition without disposing sharedGeos or textures', () => {
    const { internal } = createRenderer();
    const state = createInitialGameState();
    internal.rebuildWorld(state);

    const floor1Instanced = internal.worldGroup.children.filter(
      (c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh
    );
    const instancedDisposeSpies = floor1Instanced.map((m) => vi.spyOn(m, 'dispose'));
    const sharedGeoSpies = Array.from(internal.sharedGeos).map((g) => vi.spyOn(g, 'dispose'));
    const floorTexSpy = vi.spyOn(internal.floorTex, 'dispose');
    const wallTexSpy = vi.spyOn(internal.wallTex, 'dispose');
    const shadowTexSpy = vi.spyOn(internal.contactShadowTex, 'dispose');

    // Transition to Floor 2
    const floor2 = generateDungeon(2);
    state.world = floor2.world;
    state.destructibles = floor2.destructibles;
    state.shrines = floor2.shrines;
    state.chests = floor2.chests;
    internal.rebuildWorld(state);

    // Every Floor 1 InstancedMesh must have been disposed
    for (const spy of instancedDisposeSpies) {
      expect(spy).toHaveBeenCalledTimes(1);
    }

    // Shared geometries and procedural textures must NOT be disposed
    for (const spy of sharedGeoSpies) {
      expect(spy).not.toHaveBeenCalled();
    }
    expect(floorTexSpy).not.toHaveBeenCalled();
    expect(wallTexSpy).not.toHaveBeenCalled();
    expect(shadowTexSpy).not.toHaveBeenCalled();
  });
});
