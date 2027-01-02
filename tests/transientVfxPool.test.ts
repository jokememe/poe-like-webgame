import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { createInitialGameState } from '../src/game/engine';
import type { GameState } from '../src/game/types';
import { ThreeRenderer } from '../src/render/threeRenderer';

interface TestableRenderer {
  transientGroup: THREE.Group;
  skillLights: THREE.PointLight[];
  hexColorCache: Map<string, number>;
  cachedVfxMaterials: Map<number, THREE.MeshBasicMaterial>;
  updateTransientVfxAndLights: (state: GameState) => void;
  dispose: () => void;
}

function createHeadlessRenderer(): TestableRenderer {
  const mockCanvas = {
    getContext: () => ({}),
    style: {},
  } as unknown as HTMLCanvasElement;
  const renderer = new ThreeRenderer(mockCanvas, mockCanvas) as unknown as TestableRenderer;
  if (renderer.skillLights.length === 0) {
    renderer.skillLights = Array.from(
      { length: 6 },
      () => new THREE.PointLight(0xff7a2b, 0, 380, 1.38)
    );
  }
  return renderer;
}

function createDenseCombatState(): GameState {
  const state = createInitialGameState(4242);
  state.time = 10.0;

  const decalKinds = ['blood', 'scorch', 'frost'] as const;
  state.decals = Array.from({ length: 70 }, (_, i) => ({
    id: `d-${i}`,
    kind: decalKinds[i % 3],
    x: 200 + (i % 10) * 32,
    y: 200 + Math.floor(i / 10) * 32,
    radius: 24,
    rotation: 0,
    seed: i,
    elapsed: 0.5,
    duration: 5,
  }));

  state.bossTelegraphs = [
    {
      id: 't-slam',
      bossId: 'boss-1',
      kind: 'slam',
      x: 400,
      y: 400,
      angle: 0,
      radius: 130,
      length: 0,
      width: 0,
      elapsed: 0.5,
      duration: 1.2,
      damage: 50,
      detonated: false,
    },
    {
      id: 't-nova',
      bossId: 'boss-1',
      kind: 'nova',
      x: 520,
      y: 420,
      angle: 0,
      radius: 160,
      length: 0,
      width: 0,
      elapsed: 1.0,
      duration: 1.2,
      damage: 50,
      detonated: false,
    },
    {
      id: 't-sunder',
      bossId: 'boss-1',
      kind: 'sunder',
      x: 380,
      y: 380,
      angle: 0.7,
      radius: 0,
      length: 320,
      width: 54,
      elapsed: 0.6,
      duration: 1.1,
      damage: 45,
      detonated: false,
    },
  ];

  const projColors = ['#ff7a2b', '#ff5220', '#9f52ff'];
  state.projectiles = Array.from({ length: 6 }, (_, i) => ({
    id: `p-${i}`,
    owner: i % 2 === 0 ? 'player' : 'enemy',
    skillId: 'fireball',
    x: 300 + i * 25,
    y: 320 + i * 15,
    vx: 300,
    vy: 120 * (i - 2),
    radius: 10,
    lifeTime: 0.2,
    maxLifeTime: 1.4,
    damage: 30,
    isCrit: false,
    explosionRadius: 72,
    color: projColors[i % projColors.length],
    trailColor: '#ffaa44',
  }));

  state.effects = [
    { id: 'e-1', kind: 'cleave', x: 350, y: 350, angle: 0.5, radius: 110, elapsed: 0.08, duration: 0.28, color: '#fff2cc' },
    { id: 'e-2', kind: 'frostNova', x: 410, y: 360, angle: 0, radius: 150, elapsed: 0.12, duration: 0.45, color: '#78e0ff' },
    { id: 'e-3', kind: 'explosion', x: 460, y: 390, angle: 0, radius: 95, elapsed: 0.06, duration: 0.35, color: '#ff7426' },
    { id: 'e-4', kind: 'bossSlam', x: 500, y: 420, angle: 0, radius: 140, elapsed: 0.2, duration: 0.42, color: '#ff4220' },
    { id: 'e-5', kind: 'dashTrail', x: 320, y: 310, angle: 1.1, radius: 180, elapsed: 0.1, duration: 0.35, color: '#ff9030' },
    { id: 'e-6', kind: 'bossSunder', x: 390, y: 340, angle: 0.4, radius: 260, elapsed: 0.12, duration: 0.4, color: '#ff5220' },
    { id: 'e-7', kind: 'levelUp', x: 360, y: 360, angle: 0, radius: 80, elapsed: 0.2, duration: 0.9, color: '#ffe078' },
    { id: 'e-8', kind: 'deathBurst', x: 430, y: 410, angle: 0, radius: 60, elapsed: 0.05, duration: 0.3, color: '#cc2838' },
  ];

  const partColors = ['#ff8833', '#70e0ff', '#ff3838'];
  state.particles = Array.from({ length: 105 }, (_, i) => ({
    x: 300 + (i % 15) * 18,
    y: 300 + Math.floor(i / 15) * 18,
    vx: 20,
    vy: -20,
    size: 4,
    elapsed: 0.1,
    duration: 0.6,
    color: partColors[i % partColors.length],
  }));

  const rarities = ['normal', 'magic', 'rare', 'unique'] as const;
  state.groundLoot = rarities.map((rarity, idx) => ({
    id: `loot-${idx}`,
    item: {
      id: `item-${idx}`,
      name: 'Relic',
      baseType: 'Sword',
      slot: 'weapon',
      rarity,
      itemLevel: 5,
      affixes: [],
    },
    x: 280 + idx * 40,
    y: 440,
    dropTime: 9,
  }));

  const gemKinds = ['lmp', 'incAoe', 'brutality'] as const;
  state.groundGems = gemKinds.map((kind, idx) => ({
    id: `gem-${idx}`,
    gem: { id: `g-${idx}`, kind },
    x: 480 + idx * 30,
    y: 460,
    dropTime: 9,
  }));

  return state;
}

describe('ThreeRenderer transient VFX pooling and color caching', () => {
  const originalWindow = (globalThis as unknown as { window?: unknown }).window;

  beforeEach(() => {
    (globalThis as unknown as { window?: unknown }).window = {
      devicePixelRatio: 1,
      innerWidth: 1280,
      innerHeight: 720,
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalWindow === undefined) {
      delete (globalThis as unknown as { window?: unknown }).window;
    } else {
      (globalThis as unknown as { window?: unknown }).window = originalWindow;
    }
  });

  it('reuses exact mesh, group, and material references across consecutive frames with zero disposals', () => {
    const renderer = createHeadlessRenderer();
    const state = createDenseCombatState();

    // Warm-up frame
    renderer.updateTransientVfxAndLights(state);

    const frame1Objects: THREE.Object3D[] = [];
    const frame1Materials = new Set<THREE.Material>();
    renderer.transientGroup.traverse((obj) => {
      if (obj !== renderer.transientGroup) {
        frame1Objects.push(obj);
        const mat = (obj as THREE.Mesh).material;
        if (mat && !Array.isArray(mat)) {
          frame1Materials.add(mat);
        }
      }
    });

    expect(frame1Objects.length).toBeGreaterThan(150);

    const disposeSpy = vi.spyOn(THREE.Material.prototype, 'dispose');

    // Run 5 consecutive steady-state combat frames
    for (let f = 0; f < 5; f++) {
      state.time += 1 / 60;
      renderer.updateTransientVfxAndLights(state);
    }

    expect(disposeSpy).not.toHaveBeenCalled();

    const frame6Objects: THREE.Object3D[] = [];
    const frame6Materials = new Set<THREE.Material>();
    renderer.transientGroup.traverse((obj) => {
      if (obj !== renderer.transientGroup) {
        frame6Objects.push(obj);
        const mat = (obj as THREE.Mesh).material;
        if (mat && !Array.isArray(mat)) {
          frame6Materials.add(mat);
        }
      }
    });

    // Exact object count and exact object identity preserved (zero new Mesh/Group/Material allocations)
    expect(frame6Objects.length).toBe(frame1Objects.length);
    for (let i = 0; i < frame1Objects.length; i++) {
      expect(frame6Objects[i]).toBe(frame1Objects[i]);
    }
    expect(frame6Materials.size).toBe(frame1Materials.size);
    for (const mat of frame6Materials) {
      expect(frame1Materials.has(mat)).toBe(true);
    }

    renderer.dispose();
  });

  it('hides all previously active pooled meshes and groups when VFX counts drop to zero', () => {
    const renderer = createHeadlessRenderer();
    const state = createDenseCombatState();

    renderer.updateTransientVfxAndLights(state);

    const activeBefore = renderer.transientGroup.children.filter((c) => c.visible).length;
    expect(activeBefore).toBeGreaterThan(150);

    // Clear all transient VFX (simulating floor transition / expiration)
    state.decals = [];
    state.bossTelegraphs = [];
    state.projectiles = [];
    state.effects = [];
    state.particles = [];
    state.groundLoot = [];
    state.groundGems = [];

    renderer.updateTransientVfxAndLights(state);

    for (const child of renderer.transientGroup.children) {
      expect(child.visible).toBe(false);
    }

    // All skill lights should be turned off
    for (const light of renderer.skillLights) {
      expect(light.intensity).toBe(0);
    }

    renderer.dispose();
  });

  it('parses each unique hex color string once and reuses cached numeric values on subsequent frames', () => {
    const renderer = createHeadlessRenderer();
    const state = createDenseCombatState();

    const parseIntSpy = vi.spyOn(globalThis, 'parseInt');

    // Frame 1 populates cache
    renderer.updateTransientVfxAndLights(state);
    const firstFrameCalls = parseIntSpy.mock.calls.length;
    expect(firstFrameCalls).toBe(renderer.hexColorCache.size);
    expect(renderer.hexColorCache.get('#ff7a2b')).toBe(0xff7a2b);
    expect(renderer.hexColorCache.get('#78e0ff')).toBe(0x78e0ff);

    // Subsequent frames with the same colors must not call parseInt again
    parseIntSpy.mockClear();
    for (let i = 0; i < 5; i++) {
      state.time += 1 / 60;
      renderer.updateTransientVfxAndLights(state);
    }
    expect(parseIntSpy).not.toHaveBeenCalled();

    renderer.dispose();
  });

  it('reuses immutable cached materials for constant-opacity projectiles and ground beams and resets transforms cleanly', () => {
    const renderer = createHeadlessRenderer();
    const state = createInitialGameState(999);
    state.time = 5;

    // Two identical rare loot beams should share the exact same MeshBasicMaterial instance
    state.groundLoot = [
      {
        id: 'l-1',
        item: { id: 'i-1', name: 'A', baseType: 'Sword', slot: 'weapon', rarity: 'rare', itemLevel: 3, affixes: [] },
        x: 100,
        y: 100,
        dropTime: 4,
      },
      {
        id: 'l-2',
        item: { id: 'i-2', name: 'B', baseType: 'Armor', slot: 'armor', rarity: 'rare', itemLevel: 3, affixes: [] },
        x: 150,
        y: 120,
        dropTime: 4,
      },
    ];

    // Frame 1: rotated dashTrail ribbon using boxTransparentPool
    state.effects = [
      { id: 'dash', kind: 'dashTrail', x: 200, y: 200, angle: 1.25, radius: 160, elapsed: 0.05, duration: 0.3, color: '#ff9030' },
    ];
    renderer.updateTransientVfxAndLights(state);

    const visibleMeshes = renderer.transientGroup.children.filter(
      (c): c is THREE.Mesh => c.visible && c instanceof THREE.Mesh
    );
    const lootBeams = visibleMeshes.filter((m) => m.scale.x === 3.2 && m.scale.y === 110);
    expect(lootBeams).toHaveLength(2);
    expect(lootBeams[0].material).toBe(lootBeams[1].material);

    // Frame 2: dashTrail expires and a particle takes the first slot of boxTransparentPool
    state.effects = [];
    state.particles = [
      { x: 220, y: 220, vx: 0, vy: 0, size: 5, elapsed: 0.05, duration: 0.5, color: '#ff8833' },
    ];
    renderer.updateTransientVfxAndLights(state);

    const particleMeshes = renderer.transientGroup.children.filter(
      (c): c is THREE.Mesh => c.visible && c instanceof THREE.Mesh && c.position.x === 220
    );
    expect(particleMeshes).toHaveLength(1);
    // Must not inherit stale Y rotation from the previous dashTrail ribbon
    expect(particleMeshes[0].rotation.x).toBe(0);
    expect(particleMeshes[0].rotation.y).toBe(0);
    expect(particleMeshes[0].rotation.z).toBe(0);

    renderer.dispose();
  });

  it('respects MAX_GROUND_DECALS (64) and particle (90) caps and disposes pooled materials on teardown', () => {
    const renderer = createHeadlessRenderer();
    const state = createInitialGameState(777);

    // 80 decals (should cap at 64) and 120 particles (should cap at 90)
    state.decals = Array.from({ length: 80 }, (_, i) => ({
      id: `d-${i}`,
      kind: 'blood' as const,
      x: i * 10,
      y: 100,
      radius: 20,
      rotation: 0,
      seed: i,
      elapsed: 0.1,
      duration: 5,
    }));
    state.particles = Array.from({ length: 120 }, (_, i) => ({
      x: i * 5,
      y: 200,
      vx: 0,
      vy: 0,
      size: 4,
      elapsed: 0.1,
      duration: 0.5,
      color: '#ff8833',
    }));

    renderer.updateTransientVfxAndLights(state);
    expect(renderer.transientGroup.children.filter((c) => c.visible)).toHaveLength(64 + 90);

    const disposeSpy = vi.spyOn(THREE.Material.prototype, 'dispose');
    renderer.dispose();
    expect(disposeSpy).toHaveBeenCalled();
    expect(renderer.transientGroup.children).toHaveLength(0);
    expect(renderer.cachedVfxMaterials.size).toBe(0);
    expect(renderer.hexColorCache.size).toBe(0);
  });
});
