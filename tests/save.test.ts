import { describe, expect, it } from 'vitest';
import {
  allocatePassive,
  createInitialGameState,
  descendToNextFloor,
  equipItemFromInventory,
  socketGemInSkill,
  updateBossTelegraphs,
  updateGameState,
  type InputState,
} from '../src/game/engine';
import { createSupportGem } from '../src/game/gems';
import { generateLootItem } from '../src/game/loot';
import {
  SAVE_SCHEMA_VERSION,
  SAVE_STORAGE_KEY,
  clearSavedRun,
  decodeBase64ToUint8Array,
  encodeUint8ArrayToBase64,
  formatRunDuration,
  hydrateRunSnapshot,
  loadSavedRun,
  saveRunState,
  serializeRunSnapshot,
  type StorageLike,
} from '../src/game/save';

function createMemoryStorage(): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
  };
}

function createIdleInput(): InputState {
  return {
    moveX: 0,
    moveY: 0,
    cursorWorld: { x: 0, y: 0 },
    mouseLeftHeld: false,
    mouseRightHeld: false,
    shiftHeld: false,
  };
}

describe('Versioned autosave & hydration', () => {
  it('encodes and decodes Uint8Array grid/fog cleanly via base64', () => {
    const sample = new Uint8Array(256);
    for (let i = 0; i < sample.length; i++) sample[i] = i % 3;
    const encoded = encodeUint8ArrayToBase64(sample);
    const decoded = decodeBase64ToUint8Array(encoded);
    expect(decoded).not.toBeNull();
    expect(decoded!.length).toBe(sample.length);
    expect(Array.from(decoded!)).toEqual(Array.from(sample));
  });

  it('round-trips full dungeon state while omitting transient visuals and recomputing stats', () => {
    const storage = createMemoryStorage();
    const state = createInitialGameState(12345);

    // Progress player state
    state.time = 462.7;
    state.kills = 48;
    state.player.level = 4;
    state.player.xp = 35;
    state.player.passivePoints = 2;
    state.player.life = Math.max(10, state.player.stats.maxLife - 25);
    state.player.mana = Math.max(5, state.player.stats.maxMana - 12);
    state.player.lifeFlask.charges = 2;
    state.player.manaFlask.charges = 1;

    // Equip starter ring, allocate a passive, socket a support gem
    const starterRingId = state.player.inventory[0].id;
    expect(equipItemFromInventory(state, starterRingId)).toBe(true);
    expect(allocatePassive(state, 'might_1')).toBe(true);
    const lmpGem = state.player.supportGems.find((g) => g.kind === 'lmp')!;
    expect(socketGemInSkill(state, 'fireball', 0, lmpGem.id).ok).toBe(true);

    // Mark a chest opened and a shrine used if present
    if (state.chests.length > 0) state.chests[0].opened = true;
    if (state.shrines.length > 0) state.shrines[0].used = true;

    // Add transient visual/audio data that must be omitted from the save
    state.particles.push({
      x: 10,
      y: 20,
      vx: 1,
      vy: 1,
      size: 3,
      elapsed: 0,
      duration: 1,
      color: '#fff',
    });
    state.effects.push({
      id: 'fx_999',
      kind: 'explosion',
      x: 10,
      y: 20,
      angle: 0,
      radius: 30,
      elapsed: 0,
      duration: 0.5,
      color: '#ff0',
    });
    state.decals.push({
      id: 'decal_999',
      kind: 'blood',
      x: 10,
      y: 20,
      radius: 10,
      rotation: 0,
      seed: 1,
      elapsed: 0,
      duration: 10,
    });
    state.floatingTexts.push({
      id: 'ft_999',
      x: 10,
      y: 20,
      vy: -20,
      text: '-15',
      color: '#f00',
      scale: 1,
      elapsed: 0,
      duration: 0.5,
    });
    state.soundEvents.push({ kind: 'cleave' });

    const saved = saveRunState(state, storage);
    expect(saved).toBe(true);

    const raw = storage.getItem(SAVE_STORAGE_KEY);
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!);
    expect(parsed.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(typeof parsed.savedAt).toBe('number');
    expect(parsed.state.particles).toBeUndefined();
    expect(parsed.state.effects).toBeUndefined();
    expect(parsed.state.decals).toBeUndefined();
    expect(parsed.state.floatingTexts).toBeUndefined();
    expect(parsed.state.soundEvents).toBeUndefined();

    const loaded = loadSavedRun(storage);
    expect(loaded).not.toBeNull();
    expect(loaded!.summary).toEqual({
      floor: state.floor,
      level: state.player.level,
      kills: state.kills,
      time: state.time,
    });

    const restored = loaded!.state;
    expect(restored.floor).toBe(state.floor);
    expect(restored.kills).toBe(48);
    expect(restored.player.x).toBe(state.player.x);
    expect(restored.player.y).toBe(state.player.y);
    expect(restored.player.life).toBe(state.player.life);
    expect(restored.player.mana).toBe(state.player.mana);
    expect(restored.player.lifeFlask.charges).toBe(2);
    expect(restored.player.manaFlask.charges).toBe(1);
    expect(restored.player.equipment.ring?.id).toBe(starterRingId);
    expect(restored.player.allocatedPassives).toEqual(state.player.allocatedPassives);
    expect(restored.player.skillLinks.fireball[0]).toBe(lmpGem.id);
    expect(restored.enemies.length).toBe(state.enemies.length);
    expect(restored.world.dungeon).toBeDefined();
    expect(restored.world.dungeon!.grid).toBeInstanceOf(Uint8Array);
    expect(restored.world.dungeon!.fog).toBeInstanceOf(Uint8Array);
    expect(Array.from(restored.world.dungeon!.grid)).toEqual(
      Array.from(state.world.dungeon!.grid)
    );
    expect(Array.from(restored.world.dungeon!.fog)).toEqual(Array.from(state.world.dungeon!.fog));

    // Transient arrays are reset to empty
    expect(restored.particles).toEqual([]);
    expect(restored.effects).toEqual([]);
    expect(restored.decals).toEqual([]);
    expect(restored.floatingTexts).toEqual([]);
    expect(restored.soundEvents).toEqual([]);

    // Stats are recomputed accurately
    expect(restored.player.stats.maxLife).toBeGreaterThan(120);
    expect(restored.player.stats.attackDamage).toBeGreaterThan(0);

    // Chest/shrine states preserved
    if (state.chests.length > 0) expect(restored.chests[0].opened).toBe(true);
    if (state.shrines.length > 0) expect(restored.shrines[0].used).toBe(true);
  });

  it('advances entity/item/gem ID counters past hydrated IDs to avoid duplicates', () => {
    const state = createInitialGameState(555);
    // Assign very high IDs to simulate a long previous session
    state.player.equipment.weapon!.id = 'item_90000';
    state.player.supportGems[0].id = 'gem_lmp_80000';
    if (state.enemies.length > 0) state.enemies[0].id = 'enemy_70000';

    const snapshot = serializeRunSnapshot(state);
    const loaded = hydrateRunSnapshot(snapshot);
    expect(loaded).not.toBeNull();

    const newItem = generateLootItem({ wave: 1, itemLevel: 1 });
    const newGem = createSupportGem('chain');
    const itemNum = Number.parseInt(newItem.id.match(/(\d+)$/)?.[1] ?? '0', 10);
    const gemNum = Number.parseInt(newGem.id.match(/(\d+)$/)?.[1] ?? '0', 10);
    expect(itemNum).toBeGreaterThan(90000);
    expect(gemNum).toBeGreaterThan(80000);
  });

  it('discards corrupted JSON, schema version mismatches, truncated grids, and dead snapshots safely', () => {
    const storage = createMemoryStorage();

    // 1. Corrupted JSON
    storage.setItem(SAVE_STORAGE_KEY, '{not-valid-json');
    expect(loadSavedRun(storage)).toBeNull();
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBeNull();

    // 2. Outdated schemaVersion
    const state = createInitialGameState(42);
    const snapshot = serializeRunSnapshot(state);
    storage.setItem(SAVE_STORAGE_KEY, JSON.stringify({ ...snapshot, schemaVersion: 999 }));
    expect(loadSavedRun(storage)).toBeNull();
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBeNull();

    // 3. Truncated dungeon grid
    const badGridSnapshot = serializeRunSnapshot(state);
    badGridSnapshot.state.world.dungeon!.gridBase64 = encodeUint8ArrayToBase64(new Uint8Array([1, 0]));
    storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(badGridSnapshot));
    expect(loadSavedRun(storage)).toBeNull();
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBeNull();

    // 4. Dead player snapshot is rejected and saveRunState refuses to save dead runs
    state.player.dead = true;
    state.player.life = 0;
    expect(saveRunState(state, storage)).toBe(false);
    const deadSnapshot = serializeRunSnapshot(state);
    storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(deadSnapshot));
    expect(loadSavedRun(storage)).toBeNull();
  });

  it('handles storage quota/security errors gracefully without throwing', () => {
    const throwingStorage: StorageLike = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };
    const state = createInitialGameState(7);
    expect(() => saveRunState(state, throwingStorage)).not.toThrow();
    expect(saveRunState(state, throwingStorage)).toBe(false);
    expect(() => loadSavedRun(throwingStorage)).not.toThrow();
    expect(loadSavedRun(throwingStorage)).toBeNull();
    expect(() => clearSavedRun(throwingStorage)).not.toThrow();
  });

  it('formats run durations cleanly', () => {
    expect(formatRunDuration(0)).toBe('00:00');
    expect(formatRunDuration(42)).toBe('00:42');
    expect(formatRunDuration(462.9)).toBe('07:42');
    expect(formatRunDuration(3661)).toBe('1:01:01');
  });
});

describe('Structured death cause tracking and save clearing', () => {
  it('records melee killer name, attack type, and final damage on death', () => {
    const state = createInitialGameState(101);
    state.time = 125;
    state.player.life = 1;
    state.player.invulnTimer = 0;

    const thrall = state.enemies.find((e) => e.kind === 'thrall')!;
    thrall.x = state.player.x + 12;
    thrall.y = state.player.y;
    thrall.attackTimer = 0;
    thrall.damage = 50;

    updateGameState(state, 0.016, createIdleInput());

    expect(state.player.dead).toBe(true);
    expect(state.deathInfo).not.toBeNull();
    expect(state.deathInfo!.killerName).toBe(thrall.name);
    expect(state.deathInfo!.attackName).toBe('Melee Strike');
    expect(state.deathInfo!.attackKind).toBe('melee');
    expect(state.deathInfo!.damage).toBeGreaterThan(0);
    expect(state.deathInfo!.time).toBeCloseTo(125.016, 2);
  });

  it('records enemy projectile killer name and attack type on death', () => {
    const state = createInitialGameState(102);
    state.time = 90;
    state.player.life = 1;
    state.player.invulnTimer = 0;
    state.enemies = [];

    state.projectiles.push({
      id: 'eproj_test_1',
      owner: 'enemy',
      sourceName: 'Crypt Archer',
      attackName: 'Dark Arrow',
      attackKind: 'projectile',
      x: state.player.x,
      y: state.player.y,
      vx: 0,
      vy: 0,
      radius: 8,
      lifeTime: 0,
      maxLifeTime: 1,
      damage: 45,
      isCrit: false,
      explosionRadius: 0,
      color: '#c06bff',
      trailColor: '#7b3fa8',
    });

    updateGameState(state, 0.016, createIdleInput());

    expect(state.player.dead).toBe(true);
    expect(state.deathInfo?.killerName).toBe('Crypt Archer');
    expect(state.deathInfo?.attackName).toBe('Dark Arrow');
    expect(state.deathInfo?.attackKind).toBe('projectile');
    expect(state.deathInfo?.damage).toBeGreaterThan(0);
  });

  it('records boss slam and sunder telegraph kills accurately', () => {
    const state = createInitialGameState(103);
    state.player.life = 1;
    state.player.invulnTimer = 0;
    const boss = state.enemies.find((e) => e.isBoss)!;

    state.bossTelegraphs.push({
      id: 'tel_test_slam',
      bossId: boss.id,
      bossName: boss.name,
      kind: 'slam',
      x: state.player.x,
      y: state.player.y,
      angle: 0,
      radius: 132,
      length: 0,
      width: 0,
      elapsed: 1.0,
      duration: 1.0,
      damage: 80,
      detonated: false,
    });

    updateBossTelegraphs(state, 0.02);

    expect(state.player.dead).toBe(true);
    expect(state.deathInfo?.killerName).toBe(boss.name);
    expect(state.deathInfo?.attackName).toBe('Ashen Slam');
    expect(state.deathInfo?.attackKind).toBe('bossSlam');
    expect(state.deathInfo?.damage).toBeGreaterThan(0);

    // Also test Sunder Wave on a fresh state
    const state2 = createInitialGameState(104);
    state2.player.life = 1;
    state2.player.invulnTimer = 0;
    const boss2 = state2.enemies.find((e) => e.isBoss)!;
    state2.bossTelegraphs.push({
      id: 'tel_test_sunder',
      bossId: boss2.id,
      bossName: boss2.name,
      kind: 'sunder',
      x: state2.player.x - 40,
      y: state2.player.y,
      angle: 0,
      radius: 0,
      length: 300,
      width: 80,
      elapsed: 0.99,
      duration: 1.0,
      damage: 70,
      detonated: false,
    });

    updateBossTelegraphs(state2, 0.02);

    expect(state2.player.dead).toBe(true);
    expect(state2.deathInfo?.killerName).toBe(boss2.name);
    expect(state2.deathInfo?.attackName).toBe('Sunder Wave');
    expect(state2.deathInfo?.attackKind).toBe('bossSunder');
  });

  it('clears floor descent state cleanly when descending to next floor', () => {
    const state = createInitialGameState(200);
    state.portal = { x: state.player.x, y: state.player.y, active: true, targetFloor: 2 };
    expect(descendToNextFloor(state, 201)).toBe(true);
    expect(state.floor).toBe(2);
    expect(state.deathInfo).toBeNull();
  });
});
