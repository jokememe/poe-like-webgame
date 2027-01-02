import {
  SKILLS,
  calculateEnemyDamage,
  calculateSkillDamage,
} from './combat';
import { generateDungeon, updateFogOfWar } from './dungeon';
import {
  computeEffectiveSkill,
  createEmptySkillLinks,
  createStarterSupportGems,
  rollRandomSupportGem,
  socketSupportGem,
  SUPPORT_GEMS,
  unsocketSupportGem,
} from './gems';
import {
  createStarterWeapon,
  generateBossLootItem,
  generateLootItem,
} from './loot';
import {
  ORIGIN_NODE_ID,
  PASSIVE_TREE_NODES,
  allocatePassiveNode,
  refundPassiveNode,
} from './passiveTree';
import { computeCharacterStats, xpRequiredForLevel } from './stats';
import { clearSavedRun } from './save';
import type {
  BossTelegraph,
  DeathAttackKind,
  DestructibleProp,
  DungeonChest,
  DungeonShrine,
  EffectiveSkillStats,
  EliteModifier,
  Enemy,
  EnemyKind,
  EquipmentMap,
  EquipmentSlot,
  GameState,
  GroundDecalKind,
  Item,
  Particle,
  SkillId,
  SoundEvent,
  SupportGemItem,
  Vec2,
} from './types';
import { pointHitsObstacle, resolveWorldCollision } from './world';

export const MAX_INVENTORY_SIZE = 20;
export const MAX_GROUND_DECALS = 64;
export const SKILL_BUFFER_WINDOW = 0.12; // 120ms skill input buffer

let nextEntityUid = 1;

export function advanceEntityUid(minNext: number): void {
  if (Number.isFinite(minNext) && minNext > nextEntityUid) {
    nextEntityUid = Math.floor(minNext);
  }
}

function uid(prefix: string): string {
  return `${prefix}_${nextEntityUid++}`;
}

export function drainSoundEvents(state: GameState): SoundEvent[] {
  if (state.soundEvents.length === 0) return [];
  const events = state.soundEvents.slice();
  state.soundEvents.length = 0;
  return events;
}

export function addGroundDecal(
  state: GameState,
  kind: GroundDecalKind,
  x: number,
  y: number,
  radius: number,
  duration = kind === 'frost' ? 9 : 14
): void {
  state.decals.push({
    id: uid('decal'),
    kind,
    x,
    y,
    radius,
    rotation: Math.random() * Math.PI * 2,
    seed: Math.floor(Math.random() * 10000),
    elapsed: 0,
    duration,
  });
  if (state.decals.length > MAX_GROUND_DECALS) {
    state.decals.splice(0, state.decals.length - MAX_GROUND_DECALS);
  }
}

export function triggerHitstop(state: GameState, duration: number): void {
  state.hitstopTimer = Math.min(0.045, Math.max(state.hitstopTimer, duration));
}

export interface InputState {
  moveX: number;
  moveY: number;
  cursorWorld: Vec2;
  mouseLeftHeld: boolean;
  mouseRightHeld: boolean;
  shiftHeld: boolean;
}

const ELITE_PREFIXES = ['Grim', 'Ashen', 'Cursed', 'Dread', 'Blighted', 'Vile', 'Blood'];
const ELITE_TITLES = ['Reaver', 'Harbinger', 'Warden', 'Stalker', 'Executioner', 'Herald'];
const ALL_ELITE_MODS: EliteModifier[] = ['hasted', 'armored', 'deadly', 'vampiric'];

export function createInitialGameState(seed?: number): GameState {
  const generated = generateDungeon(1, seed);
  const { world, destructibles, shrines, chests, spawnPoint } = generated;

  const starterWeapon = createStarterWeapon();
  const starterRing = generateLootItem({
    slot: 'ring',
    rarity: 'magic',
    itemLevel: 1,
    wave: 1,
  });

  const equipment: EquipmentMap = {
    weapon: starterWeapon,
    armor: null,
    ring: null,
    amulet: null,
  };

  const allocatedPassives = [ORIGIN_NODE_ID];
  const stats = computeCharacterStats(1, equipment, allocatedPassives, PASSIVE_TREE_NODES);
  const supportGems = createStarterSupportGems();
  const skillLinks = createEmptySkillLinks();

  const state: GameState = {
    time: 0,
    paused: false,
    hitstopTimer: 0,
    floor: 1,
    wave: 1,
    waveState: 'active',
    waveTimer: 0,
    enemiesToSpawn: 0,
    spawnTimer: 0,
    kills: 0,
    bossSlain: false,
    waveBannerText: 'FLOOR 1 — THE ASHEN CRYPT',
    waveBannerTimer: 3.4,
    camera: { x: spawnPoint.x, y: spawnPoint.y },
    shakeIntensity: 0,
    player: {
      x: spawnPoint.x,
      y: spawnPoint.y,
      vx: 0,
      vy: 0,
      walkPhase: 0,
      attackAnimTimer: 0,
      attackAnimDuration: 0.24,
      attackAnimKind: null,
      radius: 17,
      facing: 0,
      life: stats.maxLife,
      mana: stats.maxMana,
      level: 1,
      xp: 0,
      xpToNext: xpRequiredForLevel(1),
      passivePoints: 1,
      allocatedPassives,
      equipment,
      inventory: [starterRing],
      supportGems,
      skillLinks,
      activeBuffs: [],
      stats,
      skillCooldowns: {
        cleave: 0,
        fireball: 0,
        frostNova: 0,
        flameDash: 0,
      },
      bufferedSkill: null,
      lifeFlask: {
        charges: 3,
        maxCharges: 3,
        restoreAmount: 55,
        cooldown: 0.7,
        cooldownTimer: 0,
      },
      manaFlask: {
        charges: 3,
        maxCharges: 3,
        restoreAmount: 42,
        cooldown: 0.7,
        cooldownTimer: 0,
      },
      hitFlashTimer: 0,
      invulnTimer: 0,
      moveTarget: null,
      pendingLootId: null,
      dead: false,
    },
    enemies: [],
    bossTelegraphs: [],
    destructibles,
    shrines,
    chests,
    portal: null,
    projectiles: [],
    effects: [],
    decals: [],
    particles: [],
    floatingTexts: [],
    groundLoot: [],
    groundGems: [],
    soundEvents: [],
    hoveredEnemyId: null,
    hoveredLootId: null,
    hoveredGemId: null,
    deathInfo: null,
    world,
  };

  populateDungeonEnemies(state);
  updateFogOfWar(state.world, state.player.x, state.player.y, 7);

  return state;
}

export function descendToNextFloor(state: GameState, seed?: number): boolean {
  if (!state.portal || !state.portal.active) return false;

  const nextFloor = state.floor + 1;
  const generated = generateDungeon(nextFloor, seed);

  state.floor = nextFloor;
  state.wave = nextFloor;
  state.bossSlain = false;
  state.world = generated.world;
  state.destructibles = generated.destructibles;
  state.shrines = generated.shrines;
  state.chests = generated.chests;
  state.portal = null;
  state.enemies = [];
  state.bossTelegraphs = [];
  state.projectiles = [];
  state.effects = [];
  state.decals = [];
  state.particles = [];
  state.groundLoot = [];
  state.groundGems = [];
  state.hoveredEnemyId = null;
  state.hoveredLootId = null;
  state.hoveredGemId = null;
  state.deathInfo = null;

  state.player.x = generated.spawnPoint.x;
  state.player.y = generated.spawnPoint.y;
  state.player.moveTarget = null;
  state.player.pendingLootId = null;
  state.camera.x = generated.spawnPoint.x;
  state.camera.y = generated.spawnPoint.y;

  // Refill flasks on descent
  state.player.lifeFlask.charges = state.player.lifeFlask.maxCharges;
  state.player.manaFlask.charges = state.player.manaFlask.maxCharges;

  state.waveBannerText = `FLOOR ${nextFloor} — DEEPER CATACOMBS`;
  state.waveBannerTimer = 3.5;
  state.soundEvents.push({ kind: 'portalDescend' });

  populateDungeonEnemies(state);
  updateFogOfWar(state.world, state.player.x, state.player.y, 7);
  return true;
}

function populateDungeonEnemies(state: GameState): void {
  const dungeon = state.world.dungeon;
  if (!dungeon) return;

  for (const room of dungeon.rooms) {
    if (room.kind === 'entrance') {
      // Small welcoming vanguard near the far corner of the entrance hall
      spawnRoomEnemy(state, 'thrall', false, room.cx + 150, room.cy - 95, room.id);
      spawnRoomEnemy(state, 'thrall', false, room.cx + 130, room.cy + 115, room.id);
      spawnRoomEnemy(state, 'archer', false, room.cx - 165, room.cy - 110, room.id);
      continue;
    }

    if (room.kind === 'boss') {
      spawnBoss(state, room.cx, room.cy, room.id);
      continue;
    }

    const packSize = 3 + Math.min(3, room.depth) + (room.kind === 'treasure' ? 1 : 0);
    const hasElite = room.depth >= 2 || room.kind === 'treasure' || room.kind === 'shrine';

    for (let i = 0; i < packSize; i++) {
      const isElite = hasElite && i === 0;
      const kind = pickEnemyKindForDepth(state.floor, room.depth, isElite);
      const angle = (i / packSize) * Math.PI * 2 + 0.3;
      const dist = 65 + (i % 3) * 42;
      const pos = resolveWorldCollision(
        { x: room.cx + Math.cos(angle) * dist, y: room.cy + Math.sin(angle) * dist },
        24,
        state.world
      );
      spawnRoomEnemy(state, kind, isElite, pos.x, pos.y, room.id);
    }
  }
}

function pickEnemyKindForDepth(floor: number, depth: number, isElite: boolean): EnemyKind {
  const r = Math.random();
  if (isElite) {
    return r < 0.55 ? 'brute' : r < 0.8 ? 'archer' : 'thrall';
  }
  if (depth <= 1 && floor === 1) {
    return r < 0.68 ? 'thrall' : 'archer';
  }
  if (r < 0.45) return 'thrall';
  if (r < 0.76) return 'archer';
  return 'brute';
}

export function spawnBoss(
  state: GameState,
  x: number,
  y: number,
  roomId?: number
): Enemy {
  const floorScale = 1 + (state.floor - 1) * 0.45;
  const maxLife = Math.round(520 * floorScale);
  const boss: Enemy = {
    id: uid('boss'),
    kind: 'boss',
    name: 'Malakor, the Ashen Warden',
    bossTitle: 'Dread Lord of the Crypt',
    isElite: true,
    isBoss: true,
    bossPhase: 1,
    bossAwakened: false,
    bossAttackTimer: 1.4,
    bossPatternIndex: 0,
    roomId,
    eliteModifiers: ['deadly', 'armored'],
    x,
    y,
    vx: 0,
    vy: 0,
    knockbackVx: 0,
    knockbackVy: 0,
    walkPhase: 0,
    radius: 34,
    life: maxLife,
    maxLife,
    damage: Math.round(28 * floorScale),
    armor: Math.round(45 * floorScale),
    moveSpeed: 96 + Math.min(28, state.floor * 4),
    attackRange: 64,
    attackCooldown: 1.5,
    attackTimer: 1.0,
    xpValue: Math.round(240 * floorScale),
    hitFlashTimer: 0,
    chillTimer: 0,
    facing: Math.PI,
  };
  state.enemies.push(boss);
  return boss;
}

export function getEffectiveSkill(state: GameState, skillId: SkillId): EffectiveSkillStats {
  const base = computeEffectiveSkill(skillId, state.player.skillLinks, state.player.supportGems);
  const hasFrenzy = state.player.activeBuffs.some((b) => b.kind === 'frenzy');
  const hasBrutality = state.player.activeBuffs.some((b) => b.kind === 'brutality');

  return {
    ...base,
    cooldown: hasFrenzy ? Number(Math.max(0.12, base.cooldown * 0.78).toFixed(2)) : base.cooldown,
    damageMultiplier: hasBrutality
      ? Number((base.damageMultiplier * 1.32).toFixed(3))
      : base.damageMultiplier,
  };
}

export function socketGemInSkill(
  state: GameState,
  skillId: SkillId,
  socketIndex: number,
  gemId: string
): { ok: boolean; reason?: string } {
  const res = socketSupportGem(
    state.player.skillLinks,
    state.player.supportGems,
    skillId,
    socketIndex,
    gemId
  );
  if (res.ok) {
    state.soundEvents.push({ kind: 'gemSocket' });
  }
  return res;
}

export function unsocketGemFromSkill(
  state: GameState,
  skillId: SkillId,
  socketIndex: number
): boolean {
  const ok = unsocketSupportGem(state.player.skillLinks, skillId, socketIndex);
  if (ok) {
    state.soundEvents.push({ kind: 'uiClick' });
  }
  return ok;
}

export function recalculatePlayerStats(state: GameState): void {
  const { player } = state;
  const prevMaxLife = player.stats.maxLife;
  const prevMaxMana = player.stats.maxMana;

  player.stats = computeCharacterStats(
    player.level,
    player.equipment,
    player.allocatedPassives,
    PASSIVE_TREE_NODES
  );

  if (player.stats.maxLife > prevMaxLife) {
    player.life += player.stats.maxLife - prevMaxLife;
  }
  if (player.stats.maxMana > prevMaxMana) {
    player.mana += player.stats.maxMana - prevMaxMana;
  }

  player.life = Math.min(player.life, player.stats.maxLife);
  player.mana = Math.min(player.mana, player.stats.maxMana);
}

export function allocatePassive(state: GameState, nodeId: string): boolean {
  const { player } = state;
  const result = allocatePassiveNode(nodeId, player.allocatedPassives, player.passivePoints);
  if (!result.changed) return false;
  player.allocatedPassives = result.allocatedIds;
  player.passivePoints = result.availablePoints;
  recalculatePlayerStats(state);
  return true;
}

export function refundPassive(state: GameState, nodeId: string): boolean {
  const { player } = state;
  const result = refundPassiveNode(nodeId, player.allocatedPassives, player.passivePoints);
  if (!result.changed) return false;
  player.allocatedPassives = result.allocatedIds;
  player.passivePoints = result.availablePoints;
  recalculatePlayerStats(state);
  return true;
}

export function equipItemFromInventory(state: GameState, itemId: string): boolean {
  const { player } = state;
  const idx = player.inventory.findIndex((item) => item.id === itemId);
  if (idx === -1) return false;

  const item = player.inventory[idx];
  const currentlyEquipped = player.equipment[item.slot];
  player.equipment[item.slot] = item;

  if (currentlyEquipped) {
    player.inventory[idx] = currentlyEquipped;
  } else {
    player.inventory.splice(idx, 1);
  }

  recalculatePlayerStats(state);
  return true;
}

export function unequipSlot(state: GameState, slot: EquipmentSlot): boolean {
  const { player } = state;
  const item = player.equipment[slot];
  if (!item) return false;
  if (player.inventory.length >= MAX_INVENTORY_SIZE) {
    addFloatingText(state, player.x, player.y - 28, 'Inventory Full', '#ff7b7b', 0.95);
    return false;
  }
  player.equipment[slot] = null;
  player.inventory.push(item);
  recalculatePlayerStats(state);
  return true;
}

export function dropInventoryItem(state: GameState, itemId: string): boolean {
  const { player } = state;
  const idx = player.inventory.findIndex((i) => i.id === itemId);
  if (idx === -1) return false;
  const [item] = player.inventory.splice(idx, 1);
  const angle = Math.random() * Math.PI * 2;
  const pos = resolveWorldCollision(
    {
      x: player.x + Math.cos(angle) * 34,
      y: player.y + Math.sin(angle) * 34,
    },
    12,
    state.world
  );
  state.groundLoot.push({
    id: uid('loot'),
    item,
    x: pos.x,
    y: pos.y,
    dropTime: state.time,
  });
  return true;
}

export function pickupGroundLoot(state: GameState, lootId: string): boolean {
  const idx = state.groundLoot.findIndex((g) => g.id === lootId);
  if (idx === -1) return false;
  if (state.player.inventory.length >= MAX_INVENTORY_SIZE) {
    addFloatingText(state, state.player.x, state.player.y - 30, 'Inventory Full!', '#ff7070', 1);
    return false;
  }
  const [picked] = state.groundLoot.splice(idx, 1);
  state.player.inventory.push(picked.item);
  const color =
    picked.item.rarity === 'unique'
      ? '#ff8b3d'
      : picked.item.rarity === 'rare'
        ? '#ffd76a'
        : picked.item.rarity === 'magic'
          ? '#7fb5ff'
          : '#d8d5cc';
  addFloatingText(state, picked.x, picked.y - 14, `+ ${picked.item.name}`, color, 0.95);
  return true;
}

export function pickupGroundGem(state: GameState, groundGemId: string): boolean {
  const idx = state.groundGems.findIndex((g) => g.id === groundGemId);
  if (idx === -1) return false;
  const [picked] = state.groundGems.splice(idx, 1);
  state.player.supportGems.push(picked.gem);
  const def = SUPPORT_GEMS[picked.gem.kind];
  const color = def.color === 'green' ? '#62e088' : def.color === 'red' ? '#ff6d6d' : '#6cb4ff';
  addFloatingText(state, picked.x, picked.y - 16, `+ ${def.name} Gem`, color, 1.05);
  state.soundEvents.push({ kind: 'gemSocket' });
  return true;
}

export function pickupNearestLoot(state: GameState): boolean {
  const { player, groundLoot, groundGems } = state;
  let bestGemId: string | null = null;
  let bestGemDist = 165;
  for (const g of groundGems) {
    const d = Math.hypot(g.x - player.x, g.y - player.y);
    if (d < bestGemDist) {
      bestGemDist = d;
      bestGemId = g.id;
    }
  }
  if (bestGemId) {
    return pickupGroundGem(state, bestGemId);
  }

  let bestId: string | null = null;
  let bestDist = 165;
  for (const g of groundLoot) {
    const d = Math.hypot(g.x - player.x, g.y - player.y);
    if (d < bestDist) {
      bestDist = d;
      bestId = g.id;
    }
  }
  if (bestId) {
    return pickupGroundLoot(state, bestId);
  }
  return false;
}

export function interactNearbyWorldObject(state: GameState): boolean {
  const { player } = state;

  // 1. Descent Portal
  if (state.portal && state.portal.active) {
    if (Math.hypot(state.portal.x - player.x, state.portal.y - player.y) <= 82) {
      return descendToNextFloor(state);
    }
  }

  // 2. Interactive Shrines
  for (const shrine of state.shrines) {
    if (!shrine.used && Math.hypot(shrine.x - player.x, shrine.y - player.y) <= 84) {
      return activateShrine(state, shrine);
    }
  }

  // 3. Treasure Chests
  for (const chest of state.chests) {
    if (!chest.opened && Math.hypot(chest.x - player.x, chest.y - player.y) <= 84) {
      return openChest(state, chest);
    }
  }

  return false;
}

export function activateShrine(state: GameState, shrine: DungeonShrine): boolean {
  if (shrine.used) return false;
  shrine.used = true;
  state.soundEvents.push({ kind: 'shrineActivate' });

  const { player } = state;
  if (shrine.kind === 'replenishment') {
    player.life = player.stats.maxLife;
    player.mana = player.stats.maxMana;
    player.lifeFlask.charges = player.lifeFlask.maxCharges;
    player.manaFlask.charges = player.manaFlask.maxCharges;
    addFloatingText(state, shrine.x, shrine.y - 34, 'Shrine of Replenishment — Full Restore!', '#62e088', 1.15);
  } else {
    const duration = 22;
    const existing = player.activeBuffs.find((b) => b.kind === shrine.kind);
    if (existing) {
      existing.remaining = duration;
      existing.duration = duration;
    } else {
      player.activeBuffs.push({
        id: uid('buff'),
        kind: shrine.kind,
        name: shrine.kind === 'frenzy' ? 'Frenzy (+25% Speed & Haste)' : 'Brutality (+32% Damage)',
        remaining: duration,
        duration,
      });
    }
    addFloatingText(
      state,
      shrine.x,
      shrine.y - 34,
      shrine.kind === 'frenzy' ? 'SHRINE OF FRENZY!' : 'SHRINE OF BRUTALITY!',
      shrine.kind === 'frenzy' ? '#6ad8ff' : '#ff9842',
      1.2
    );
  }

  state.effects.push({
    id: uid('fx'),
    kind: 'shrinePulse',
    x: shrine.x,
    y: shrine.y,
    angle: 0,
    radius: 110,
    elapsed: 0,
    duration: 0.7,
    color: shrine.kind === 'frenzy' ? '#6ad8ff' : shrine.kind === 'brutality' ? '#ff7b3b' : '#62e088',
  });
  spawnParticles(state, shrine.x, shrine.y, 24, '#ffd76a', 175, 'spark');
  return true;
}

export function openChest(state: GameState, chest: DungeonChest): boolean {
  if (chest.opened) return false;
  chest.opened = true;
  state.soundEvents.push({ kind: 'chestOpen' });
  addFloatingText(state, chest.x, chest.y - 28, `${chest.name} Opened!`, '#ffd76a', 1.1);
  spawnParticles(state, chest.x, chest.y, 20, '#ffd65c', 165, 'spark');

  const count = chest.isRare ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const item = generateLootItem({
      isElite: true,
      rarity: chest.isRare && i === 0 ? 'rare' : undefined,
      wave: state.floor + 1,
      itemLevel: state.floor + 1,
    });
    const angle = (i * 2.2) + Math.random();
    dropItemAt(state, item, chest.x + Math.cos(angle) * 32, chest.y + Math.sin(angle) * 32);
  }

  // Chests have a high chance (guaranteed on rare vaults) to drop a Support Gem
  if (chest.isRare || Math.random() < 0.55) {
    dropGemAt(state, rollRandomSupportGem(), chest.x + 28, chest.y - 22);
  }

  return true;
}

export function shatterDestructiblesInRadius(
  state: GameState,
  cx: number,
  cy: number,
  radius: number
): number {
  let brokenCount = 0;
  for (const prop of state.destructibles) {
    if (prop.broken) continue;
    if (Math.hypot(prop.x - cx, prop.y - cy) <= radius + prop.radius) {
      shatterProp(state, prop);
      brokenCount += 1;
    }
  }
  return brokenCount;
}

function shatterProp(state: GameState, prop: DestructibleProp): void {
  prop.broken = true;
  state.soundEvents.push({ kind: 'propBreak' });
  state.effects.push({
    id: uid('fx'),
    kind: 'propBreak',
    x: prop.x,
    y: prop.y,
    angle: 0,
    radius: 34,
    elapsed: 0,
    duration: 0.3,
    color: prop.kind === 'barrel' ? '#a67648' : '#b8b0a2',
  });
  spawnParticles(
    state,
    prop.x,
    prop.y,
    12,
    prop.kind === 'barrel' ? '#9e6b3e' : '#c9c1b4',
    150,
    'shard'
  );

  const roll = Math.random();
  if (roll < 0.35) {
    const heal = 18;
    state.player.life = Math.min(state.player.stats.maxLife, state.player.life + heal);
    addFloatingText(state, prop.x, prop.y - 16, `+${heal} Life`, '#62e088', 0.9);
  } else if (roll < 0.6) {
    const mana = 16;
    state.player.mana = Math.min(state.player.stats.maxMana, state.player.mana + mana);
    addFloatingText(state, prop.x, prop.y - 16, `+${mana} Mana`, '#62b3ff', 0.9);
  } else if (roll < 0.78) {
    const item = generateLootItem({ wave: state.floor, itemLevel: state.floor });
    dropItemAt(state, item, prop.x, prop.y);
  }
}

export function useFlask(state: GameState, kind: 'life' | 'mana'): boolean {
  const { player } = state;
  if (player.dead) return false;

  const flask = kind === 'life' ? player.lifeFlask : player.manaFlask;
  if (flask.charges <= 0 || flask.cooldownTimer > 0) return false;

  if (kind === 'life') {
    if (player.life >= player.stats.maxLife) return false;
    const heal = Math.round(flask.restoreAmount + player.stats.maxLife * 0.22);
    player.life = Math.min(player.stats.maxLife, player.life + heal);
    addFloatingText(state, player.x, player.y - 28, `+${heal} Life`, '#62e088', 1.05);
    state.effects.push({
      id: uid('fx'),
      kind: 'flask',
      x: player.x,
      y: player.y,
      angle: 0,
      radius: 36,
      elapsed: 0,
      duration: 0.4,
      color: '#dc3b4b',
    });
  } else {
    if (player.mana >= player.stats.maxMana) return false;
    const gain = Math.round(flask.restoreAmount + player.stats.maxMana * 0.28);
    player.mana = Math.min(player.stats.maxMana, player.mana + gain);
    addFloatingText(state, player.x, player.y - 28, `+${gain} Mana`, '#62b3ff', 1.05);
    state.effects.push({
      id: uid('fx'),
      kind: 'flask',
      x: player.x,
      y: player.y,
      angle: 0,
      radius: 36,
      elapsed: 0,
      duration: 0.4,
      color: '#3a78e6',
    });
  }

  flask.charges -= 1;
  flask.cooldownTimer = flask.cooldown;
  state.soundEvents.push({ kind: 'flask' });
  return true;
}

export function castSkill(state: GameState, skillId: SkillId, targetWorld: Vec2): boolean {
  const { player } = state;
  if (player.dead) return false;

  const eff = getEffectiveSkill(state, skillId);
  const { skill } = eff;

  if (player.skillCooldowns[skillId] > 0) {
    if (player.mana >= eff.manaCost) {
      player.bufferedSkill = {
        skillId,
        targetWorld: { x: targetWorld.x, y: targetWorld.y },
        timer: SKILL_BUFFER_WINDOW,
      };
    }
    return false;
  }

  if (player.mana < eff.manaCost) {
    addFloatingText(state, player.x, player.y - 30, 'Not Enough Mana', '#66a8ff', 0.9);
    return false;
  }

  if (player.bufferedSkill?.skillId === skillId) {
    player.bufferedSkill = null;
  }

  const angle = Math.atan2(targetWorld.y - player.y, targetWorld.x - player.x);
  player.facing = angle;
  player.mana -= eff.manaCost;
  player.skillCooldowns[skillId] = eff.cooldown;

  const dmgOverrides = {
    damageMultiplier: eff.damageMultiplier,
    bonusCritChance: eff.bonusCritChance,
    bonusCritMultiplier: eff.bonusCritMultiplier,
  };

  if (skillId === 'cleave') {
    player.attackAnimKind = 'cleave';
    player.attackAnimDuration = 0.24;
    player.attackAnimTimer = 0.24;
    state.soundEvents.push({ kind: 'cleave' });

    state.effects.push({
      id: uid('fx'),
      kind: 'cleave',
      x: player.x,
      y: player.y,
      angle,
      radius: eff.radius,
      elapsed: 0,
      duration: 0.24,
      color: skill.color,
    });

    const halfArc = Math.PI * 0.48;
    let hitAny = false;
    for (const enemy of [...state.enemies]) {
      const dx = enemy.x - player.x;
      const dy = enemy.y - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= eff.radius + enemy.radius) {
        const enemyAngle = Math.atan2(dy, dx);
        const diff = Math.abs(normalizeAngle(enemyAngle - angle));
        if (diff <= halfArc || dist < player.radius + enemy.radius + 14) {
          const roll = calculateSkillDamage(player.stats, skill, enemy.armor, Math.random, dmgOverrides);
          damageEnemy(state, enemy, roll.amount, roll.isCrit, dx, dy, 1.15);
          hitAny = true;
        }
      }
    }
    shatterDestructiblesInRadius(
      state,
      player.x + Math.cos(angle) * (eff.radius * 0.55),
      player.y + Math.sin(angle) * (eff.radius * 0.55),
      eff.radius * 0.72
    );

    if (hitAny) {
      state.shakeIntensity = Math.max(state.shakeIntensity, 5.2);
    }
    spawnDirectionalParticles(
      state,
      player.x + Math.cos(angle) * 44,
      player.y + Math.sin(angle) * 44,
      angle,
      Math.PI * 0.75,
      10,
      '#f7dfa4',
      150,
      'spark'
    );
    return true;
  }

  if (skillId === 'fireball') {
    player.attackAnimKind = 'cast';
    player.attackAnimDuration = 0.22;
    player.attackAnimTimer = 0.22;
    state.soundEvents.push({ kind: 'fireballCast' });

    const speed = 560;
    const count = Math.max(1, eff.projectileCount);
    const fanSpread = count > 1 ? 0.28 : 0; // ~16 degrees between LMP projectiles

    for (let i = 0; i < count; i++) {
      const offsetIndex = i - (count - 1) / 2;
      const projAngle = angle + offsetIndex * fanSpread;
      const roll = calculateSkillDamage(player.stats, skill, 0, Math.random, dmgOverrides);

      state.projectiles.push({
        id: uid('proj'),
        owner: 'player',
        skillId: 'fireball',
        x: player.x + Math.cos(projAngle) * (player.radius + 10),
        y: player.y + Math.sin(projAngle) * (player.radius + 10),
        vx: Math.cos(projAngle) * speed,
        vy: Math.sin(projAngle) * speed,
        radius: 9,
        lifeTime: 0,
        maxLifeTime: skill.range / speed,
        damage: roll.rawDamage,
        damageMultiplier: eff.damageMultiplier,
        bonusCritChance: eff.bonusCritChance,
        bonusCritMultiplier: eff.bonusCritMultiplier,
        isCrit: roll.isCrit,
        explosionRadius: eff.radius,
        chainsRemaining: eff.chainCount,
        hitEnemyIds: [],
        color: '#ff7a2b',
        trailColor: '#ffb74d',
      });
    }

    spawnDirectionalParticles(
      state,
      player.x + Math.cos(angle) * 22,
      player.y + Math.sin(angle) * 22,
      angle,
      0.9,
      8 + count * 2,
      '#ffa24d',
      130,
      'spark'
    );
    return true;
  }

  if (skillId === 'frostNova') {
    player.attackAnimKind = 'cast';
    player.attackAnimDuration = 0.28;
    player.attackAnimTimer = 0.28;
    state.soundEvents.push({ kind: 'frostNova' });

    state.effects.push({
      id: uid('fx'),
      kind: 'frostNova',
      x: player.x,
      y: player.y,
      angle: 0,
      radius: eff.radius,
      elapsed: 0,
      duration: 0.46,
      color: skill.color,
    });
    addGroundDecal(state, 'frost', player.x, player.y, eff.radius * 0.72, 10);
    state.shakeIntensity = Math.max(state.shakeIntensity, 6.5);
    spawnParticles(state, player.x, player.y, 26, '#9cecff', 240, 'shard');
    spawnParticles(state, player.x, player.y, 10, '#d8f6ff', 140, 'circle');

    shatterDestructiblesInRadius(state, player.x, player.y, eff.radius);

    for (const enemy of [...state.enemies]) {
      const dx = enemy.x - player.x;
      const dy = enemy.y - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= eff.radius + enemy.radius) {
        const roll = calculateSkillDamage(player.stats, skill, enemy.armor, Math.random, dmgOverrides);
        enemy.chillTimer = Math.max(enemy.chillTimer, 2.8);
        damageEnemy(state, enemy, roll.amount, roll.isCrit, dx, dy, 0.9);
      }
    }
    return true;
  }

  if (skillId === 'flameDash') {
    player.attackAnimKind = 'dash';
    player.attackAnimDuration = 0.24;
    player.attackAnimTimer = 0.24;
    state.soundEvents.push({ kind: 'flameDash' });

    const startX = player.x;
    const startY = player.y;
    const distToCursor = Math.hypot(targetWorld.x - startX, targetWorld.y - startY);
    const dashDist = Math.min(skill.range, Math.max(90, distToCursor));
    const steps = 12;
    let currX = startX;
    let currY = startY;

    addGroundDecal(state, 'scorch', startX, startY, 26, 11);
    spawnParticles(state, startX, startY, 10, '#ff8e3c', 135, 'spark');

    for (let i = 1; i <= steps; i++) {
      const nextX = startX + Math.cos(angle) * ((dashDist * i) / steps);
      const nextY = startY + Math.sin(angle) * ((dashDist * i) / steps);
      const resolved = resolveWorldCollision({ x: nextX, y: nextY }, player.radius, state.world);
      currX = resolved.x;
      currY = resolved.y;
      if (i % 3 === 0) {
        spawnParticles(state, currX, currY, 4, '#ff7d38', 95, 'spark');
      }
    }

    player.x = currX;
    player.y = currY;
    player.invulnTimer = Math.max(player.invulnTimer, 0.3);
    player.moveTarget = null;
    updateFogOfWar(state.world, player.x, player.y, 7);

    addGroundDecal(state, 'scorch', currX, currY, 34, 12);

    state.effects.push({
      id: uid('fx'),
      kind: 'dashTrail',
      x: startX,
      y: startY,
      angle,
      radius: Math.hypot(currX - startX, currY - startY),
      elapsed: 0,
      duration: 0.38,
      color: skill.color,
    });

    shatterDestructiblesInRadius(state, player.x, player.y, eff.radius);

    for (const enemy of [...state.enemies]) {
      const dx = enemy.x - player.x;
      const dy = enemy.y - player.y;
      if (Math.hypot(dx, dy) <= eff.radius + enemy.radius) {
        const roll = calculateSkillDamage(player.stats, skill, enemy.armor, Math.random, dmgOverrides);
        damageEnemy(state, enemy, roll.amount, roll.isCrit, dx, dy, 1.0);
      }
    }

    state.shakeIntensity = Math.max(state.shakeIntensity, 4.5);
    spawnParticles(state, player.x, player.y, 16, '#ff9842', 175, 'spark');
    spawnParticles(state, player.x, player.y, 6, '#3a2d2b', 65, 'smoke');
    return true;
  }

  return false;
}

export function updateGameState(state: GameState, rawDt: number, input: InputState): void {
  const dt = Math.min(0.05, Math.max(0, rawDt));
  if (state.paused) return;

  if (state.hitstopTimer > 0) {
    state.hitstopTimer = Math.max(0, state.hitstopTimer - dt);
    if (state.shakeIntensity > 0) {
      state.shakeIntensity = Math.max(0, state.shakeIntensity - dt * 10);
    }
    return;
  }

  state.time += dt;

  if (state.waveBannerTimer > 0) {
    state.waveBannerTimer = Math.max(0, state.waveBannerTimer - dt);
  }
  if (state.shakeIntensity > 0) {
    state.shakeIntensity = Math.max(0, state.shakeIntensity - dt * 26);
  }

  updateVisuals(state, dt);

  if (state.player.dead) {
    return;
  }

  updatePlayer(state, dt, input);
  updateEnemies(state, dt);
  updateBossTelegraphs(state, dt);
  updateProjectiles(state, dt);

  // Smooth camera follow
  const camLerp = 1 - Math.exp(-9 * dt);
  state.camera.x += (state.player.x - state.camera.x) * camLerp;
  state.camera.y += (state.player.y - state.camera.y) * camLerp;
}

function updatePlayer(state: GameState, dt: number, input: InputState): void {
  const { player } = state;

  // Cooldowns & timers
  for (const key of Object.keys(player.skillCooldowns) as SkillId[]) {
    if (player.skillCooldowns[key] > 0) {
      player.skillCooldowns[key] = Math.max(0, player.skillCooldowns[key] - dt);
    }
  }
  if (player.lifeFlask.cooldownTimer > 0) {
    player.lifeFlask.cooldownTimer = Math.max(0, player.lifeFlask.cooldownTimer - dt);
  }
  if (player.manaFlask.cooldownTimer > 0) {
    player.manaFlask.cooldownTimer = Math.max(0, player.manaFlask.cooldownTimer - dt);
  }
  if (player.hitFlashTimer > 0) player.hitFlashTimer = Math.max(0, player.hitFlashTimer - dt);
  if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - dt);
  if (player.attackAnimTimer > 0) {
    player.attackAnimTimer = Math.max(0, player.attackAnimTimer - dt);
    if (player.attackAnimTimer === 0) {
      player.attackAnimKind = null;
    }
  }

  // Active Shrine buffs
  for (let i = player.activeBuffs.length - 1; i >= 0; i--) {
    player.activeBuffs[i].remaining -= dt;
    if (player.activeBuffs[i].remaining <= 0) {
      player.activeBuffs.splice(i, 1);
    }
  }

  // Drain skill input buffer
  if (player.bufferedSkill) {
    player.bufferedSkill.timer -= dt;
    const buffered = player.bufferedSkill;
    if (buffered.timer <= 0) {
      player.bufferedSkill = null;
    } else if (player.skillCooldowns[buffered.skillId] <= 0) {
      player.bufferedSkill = null;
      castSkill(state, buffered.skillId, buffered.targetWorld);
    }
  }

  // Passive Life & Mana Regeneration
  if (player.life < player.stats.maxLife) {
    player.life = Math.min(player.stats.maxLife, player.life + player.stats.lifeRegen * dt);
  }
  if (player.mana < player.stats.maxMana) {
    player.mana = Math.min(player.stats.maxMana, player.mana + player.stats.manaRegen * dt);
  }

  // Movement: WASD/Arrows or click/hold-to-move
  let dirX = input.moveX;
  let dirY = input.moveY;
  const usingKeyboard = Math.abs(dirX) > 0.01 || Math.abs(dirY) > 0.01;

  if (usingKeyboard) {
    player.moveTarget = null;
    player.pendingLootId = null;
    const len = Math.hypot(dirX, dirY);
    dirX /= len;
    dirY /= len;
  } else if (input.mouseLeftHeld && !input.shiftHeld && !state.hoveredLootId && !state.hoveredGemId) {
    const dx = input.cursorWorld.x - player.x;
    const dy = input.cursorWorld.y - player.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 14) {
      dirX = dx / dist;
      dirY = dy / dist;
      player.moveTarget = { x: input.cursorWorld.x, y: input.cursorWorld.y };
    }
  } else if (player.moveTarget) {
    const dx = player.moveTarget.x - player.x;
    const dy = player.moveTarget.y - player.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 12) {
      dirX = dx / dist;
      dirY = dy / dist;
    } else {
      player.moveTarget = null;
    }
  }

  // Pending loot / gem auto-pickup when arriving close
  if (player.pendingLootId) {
    const loot = state.groundLoot.find((g) => g.id === player.pendingLootId);
    const gem = state.groundGems.find((g) => g.id === player.pendingLootId);
    if (!loot && !gem) {
      player.pendingLootId = null;
    } else if (loot && Math.hypot(loot.x - player.x, loot.y - player.y) <= 80) {
      pickupGroundLoot(state, loot.id);
      player.pendingLootId = null;
      player.moveTarget = null;
    } else if (gem && Math.hypot(gem.x - player.x, gem.y - player.y) <= 80) {
      pickupGroundGem(state, gem.id);
      player.pendingLootId = null;
      player.moveTarget = null;
    }
  }

  const frenzySpeedMult = player.activeBuffs.some((b) => b.kind === 'frenzy') ? 1.25 : 1;
  player.vx = dirX * player.stats.moveSpeed * frenzySpeedMult;
  player.vy = dirY * player.stats.moveSpeed * frenzySpeedMult;

  const moveMag = Math.hypot(player.vx, player.vy);
  if (moveMag > 10) {
    player.walkPhase += dt * (moveMag / 24);
  }

  const prevTileX = Math.floor(player.x / state.world.tileSize);
  const prevTileY = Math.floor(player.y / state.world.tileSize);

  const nextPos = resolveWorldCollision(
    {
      x: player.x + player.vx * dt,
      y: player.y + player.vy * dt,
    },
    player.radius,
    state.world
  );
  player.x = nextPos.x;
  player.y = nextPos.y;

  const currTileX = Math.floor(player.x / state.world.tileSize);
  const currTileY = Math.floor(player.y / state.world.tileSize);
  if (currTileX !== prevTileX || currTileY !== prevTileY) {
    updateFogOfWar(state.world, player.x, player.y, 7);
  }

  // Auto-activate shrines / open chests when walking directly onto them
  for (const shrine of state.shrines) {
    if (!shrine.used && Math.hypot(shrine.x - player.x, shrine.y - player.y) <= 44) {
      activateShrine(state, shrine);
    }
  }
  for (const chest of state.chests) {
    if (!chest.opened && Math.hypot(chest.x - player.x, chest.y - player.y) <= 44) {
      openChest(state, chest);
    }
  }

  player.facing = Math.atan2(input.cursorWorld.y - player.y, input.cursorWorld.x - player.x);

  const fbEff = getEffectiveSkill(state, 'fireball');
  if (input.mouseRightHeld && player.skillCooldowns.fireball <= 0 && player.mana >= fbEff.manaCost) {
    castSkill(state, 'fireball', input.cursorWorld);
  }
  if (input.mouseLeftHeld && input.shiftHeld && player.skillCooldowns.cleave <= 0) {
    castSkill(state, 'cleave', input.cursorWorld);
  }
}

function spawnRoomEnemy(
  state: GameState,
  kind: EnemyKind,
  isElite: boolean,
  spawnX: number,
  spawnY: number,
  roomId?: number
): void {
  const floorScale = 1 + (state.floor - 1) * 0.32;

  let baseName = 'Risen Thrall';
  let radius = 16;
  let maxLife = 44 * floorScale;
  let damage = 11 * floorScale;
  let armor = 8 * floorScale;
  let moveSpeed = 116 + Math.min(45, state.floor * 5);
  let attackRange = 36;
  let attackCooldown = 1.15;
  let xpValue = 22 + state.floor * 5;

  if (kind === 'archer') {
    baseName = 'Bone Archer';
    radius = 15;
    maxLife = 32 * floorScale;
    damage = 13 * floorScale;
    armor = 5 * floorScale;
    moveSpeed = 104 + Math.min(35, state.floor * 4);
    attackRange = 300;
    attackCooldown = 1.85;
    xpValue = 28 + state.floor * 6;
  } else if (kind === 'brute') {
    baseName = 'Crypt Brute';
    radius = 23;
    maxLife = 92 * floorScale;
    damage = 19 * floorScale;
    armor = 26 * floorScale;
    moveSpeed = 84 + Math.min(28, state.floor * 4);
    attackRange = 46;
    attackCooldown = 1.65;
    xpValue = 45 + state.floor * 9;
  }

  const eliteModifiers: EliteModifier[] = [];
  if (isElite) {
    maxLife *= 2.15;
    damage *= 1.32;
    armor *= 1.35;
    radius += 4;
    xpValue = Math.round(xpValue * 2.5);

    const modCount = state.floor >= 2 ? 2 : 1;
    const pool = [...ALL_ELITE_MODS];
    for (let i = 0; i < modCount && pool.length > 0; i++) {
      const idx = Math.floor(Math.random() * pool.length);
      const [mod] = pool.splice(idx, 1);
      eliteModifiers.push(mod);
      if (mod === 'hasted') {
        moveSpeed *= 1.28;
        attackCooldown *= 0.82;
      } else if (mod === 'armored') {
        armor += 45;
      } else if (mod === 'deadly') {
        damage *= 1.35;
      }
    }
    const prefix = ELITE_PREFIXES[Math.floor(Math.random() * ELITE_PREFIXES.length)];
    const title = ELITE_TITLES[Math.floor(Math.random() * ELITE_TITLES.length)];
    baseName = `${prefix} ${title}`;
  }

  state.enemies.push({
    id: uid('enemy'),
    kind,
    name: baseName,
    isElite,
    roomId,
    eliteModifiers,
    x: spawnX,
    y: spawnY,
    vx: 0,
    vy: 0,
    knockbackVx: 0,
    knockbackVy: 0,
    walkPhase: Math.random() * Math.PI * 2,
    radius,
    life: Math.round(maxLife),
    maxLife: Math.round(maxLife),
    damage: Math.round(damage),
    armor: Math.round(armor),
    moveSpeed,
    attackRange,
    attackCooldown,
    attackTimer: 0.4 + Math.random() * 0.5,
    xpValue,
    hitFlashTimer: 0,
    chillTimer: 0,
    facing: 0,
  });
}

function updateEnemies(state: GameState, dt: number): void {
  const { player, enemies } = state;

  for (let i = 0; i < enemies.length; i++) {
    const enemy = enemies[i];
    if (enemy.hitFlashTimer > 0) enemy.hitFlashTimer = Math.max(0, enemy.hitFlashTimer - dt);
    if (enemy.chillTimer > 0) enemy.chillTimer = Math.max(0, enemy.chillTimer - dt);
    if (enemy.attackTimer > 0) enemy.attackTimer = Math.max(0, enemy.attackTimer - dt);

    const dx = player.x - enemy.x;
    const dy = player.y - enemy.y;
    const dist = Math.hypot(dx, dy) || 1;

    // Only aggro monsters when player is within reasonable room proximity (unless already damaged)
    const aggroRange = enemy.isBoss ? 560 : 460;
    const isAggroed = enemy.isBoss
      ? Boolean(enemy.bossAwakened) || dist <= aggroRange || enemy.life < enemy.maxLife
      : dist <= aggroRange || enemy.life < enemy.maxLife;

    if (enemy.isBoss && isAggroed && !enemy.bossAwakened) {
      enemy.bossAwakened = true;
      state.waveBannerText = 'MALAKOR, THE ASHEN WARDEN AWAKENS';
      state.waveBannerTimer = 3.2;
      state.soundEvents.push({ kind: 'bossTelegraph' });
    }

    if (!isAggroed) {
      // Still decay knockback if any
      applyEnemyKnockbackAndCollision(state, enemy, dt);
      continue;
    }

    enemy.facing = Math.atan2(dy, dx);

    // Boss special phase & telegraph AI
    if (enemy.isBoss) {
      updateBossBehavior(state, enemy, dt, dx, dy, dist);
    }

    const speedMult = (enemy.chillTimer > 0 ? 0.55 : 1) * (enemy.bossPhase === 2 ? 1.18 : 1);
    let moveDirX = 0;
    let moveDirY = 0;

    if (enemy.kind === 'archer') {
      if (dist > enemy.attackRange * 0.92) {
        moveDirX = dx / dist;
        moveDirY = dy / dist;
      } else if (dist < 145) {
        moveDirX = -dx / dist;
        moveDirY = -dy / dist;
      }
    } else if (dist > enemy.attackRange - 4) {
      moveDirX = dx / dist;
      moveDirY = dy / dist;
    }

    // Soft separation from neighboring enemies
    let sepX = 0;
    let sepY = 0;
    for (let j = 0; j < enemies.length; j++) {
      if (i === j) continue;
      const other = enemies[j];
      const ox = enemy.x - other.x;
      const oy = enemy.y - other.y;
      const od = Math.hypot(ox, oy);
      const minDist = enemy.radius + other.radius + 4;
      if (od > 0.01 && od < minDist) {
        const push = (minDist - od) / minDist;
        sepX += (ox / od) * push;
        sepY += (oy / od) * push;
      }
    }

    enemy.vx = (moveDirX + sepX * 0.8) * enemy.moveSpeed * speedMult;
    enemy.vy = (moveDirY + sepY * 0.8) * enemy.moveSpeed * speedMult;

    applyEnemyKnockbackAndCollision(state, enemy, dt);

    // Standard melee/ranged attack logic
    if (dist <= enemy.attackRange + player.radius && enemy.attackTimer <= 0) {
      enemy.attackTimer = enemy.attackCooldown;
      if (enemy.kind === 'archer') {
        const projSpeed = 310;
        state.projectiles.push({
          id: uid('eproj'),
          owner: 'enemy',
          sourceName: enemy.name,
          attackName: enemy.isElite ? 'Empowered Bolt' : 'Dark Arrow',
          attackKind: 'projectile',
          x: enemy.x + (dx / dist) * (enemy.radius + 6),
          y: enemy.y + (dy / dist) * (enemy.radius + 6),
          vx: (dx / dist) * projSpeed,
          vy: (dy / dist) * projSpeed,
          radius: 6,
          lifeTime: 0,
          maxLifeTime: 1.7,
          damage: enemy.damage,
          isCrit: false,
          explosionRadius: 0,
          color: enemy.isElite ? '#ffbe42' : '#c06bff',
          trailColor: '#7b3fa8',
        });
      } else {
        damagePlayer(state, enemy.damage, enemy, {
          killerName: enemy.name,
          attackName:
            enemy.kind === 'brute'
              ? 'Crushing Blow'
              : enemy.isBoss
                ? 'Warden Strike'
                : 'Melee Strike',
          attackKind: 'melee',
        });
      }
    }
  }
}

function applyEnemyKnockbackAndCollision(state: GameState, enemy: Enemy, dt: number): void {
  const totalVx = enemy.vx + enemy.knockbackVx;
  const totalVy = enemy.vy + enemy.knockbackVy;

  const kbDecay = Math.exp(-14 * dt);
  enemy.knockbackVx *= kbDecay;
  enemy.knockbackVy *= kbDecay;
  if (Math.abs(enemy.knockbackVx) < 4) enemy.knockbackVx = 0;
  if (Math.abs(enemy.knockbackVy) < 4) enemy.knockbackVy = 0;

  const walkSpeed = Math.hypot(enemy.vx, enemy.vy);
  if (walkSpeed > 8) {
    enemy.walkPhase += dt * (walkSpeed / (enemy.kind === 'brute' || enemy.isBoss ? 28 : 20));
  }

  const resolved = resolveWorldCollision(
    {
      x: enemy.x + totalVx * dt,
      y: enemy.y + totalVy * dt,
    },
    enemy.radius,
    state.world
  );
  enemy.x = resolved.x;
  enemy.y = resolved.y;
}

function updateBossBehavior(
  state: GameState,
  boss: Enemy,
  dt: number,
  dx: number,
  dy: number,
  dist: number
): void {
  // Phase 2 transition at < 50% HP
  if (boss.bossPhase !== 2 && boss.life < boss.maxLife * 0.5) {
    boss.bossPhase = 2;
    state.waveBannerText = 'MALAKOR ENTERS PHASE II — ASHEN FURY';
    state.waveBannerTimer = 3.2;
    state.shakeIntensity = Math.max(state.shakeIntensity, 10);
    state.soundEvents.push({ kind: 'bossTelegraph' });
    spawnParticles(state, boss.x, boss.y, 34, '#ff4d2e', 240, 'spark');
  }

  boss.bossAttackTimer = (boss.bossAttackTimer ?? 1.5) - dt;
  if (boss.bossAttackTimer > 0) return;

  const phase2 = boss.bossPhase === 2;
  const pattern = (boss.bossPatternIndex ?? 0) % (phase2 ? 3 : 2);
  boss.bossPatternIndex = (boss.bossPatternIndex ?? 0) + 1;
  boss.bossAttackTimer = phase2 ? 2.4 : 3.2;

  const angleToPlayer = Math.atan2(dy, dx);
  state.soundEvents.push({ kind: 'bossTelegraph' });

  if (pattern === 0) {
    // 1. Crimson Slam (Circle AoE telegraph centered on player's position)
    const slamX = dist < 320 ? state.player.x : boss.x + Math.cos(angleToPlayer) * 180;
    const slamY = dist < 320 ? state.player.y : boss.y + Math.sin(angleToPlayer) * 180;
    state.bossTelegraphs.push({
      id: uid('tel'),
      bossId: boss.id,
      bossName: boss.name,
      kind: 'slam',
      x: slamX,
      y: slamY,
      angle: 0,
      radius: 132,
      length: 0,
      width: 0,
      elapsed: 0,
      duration: phase2 ? 0.92 : 1.1,
      damage: Math.round(boss.damage * 1.65),
      detonated: false,
    });
  } else if (pattern === 1) {
    // 2. Sunder Wave (Directional line/cone telegraph)
    state.bossTelegraphs.push({
      id: uid('tel'),
      bossId: boss.id,
      bossName: boss.name,
      kind: 'sunder',
      x: boss.x,
      y: boss.y,
      angle: angleToPlayer,
      radius: 0,
      length: 340,
      width: 78,
      elapsed: 0,
      duration: phase2 ? 0.85 : 1.0,
      damage: Math.round(boss.damage * 1.45),
      detonated: false,
    });
  } else {
    // 3. Phase 2 — Ashen Nova / Barrage (radial fire orb volley)
    state.bossTelegraphs.push({
      id: uid('tel'),
      bossId: boss.id,
      bossName: boss.name,
      kind: 'nova',
      x: boss.x,
      y: boss.y,
      angle: angleToPlayer,
      radius: 155,
      length: 0,
      width: 0,
      elapsed: 0,
      duration: 0.9,
      damage: Math.round(boss.damage * 1.15),
      detonated: false,
    });
  }
}

export function updateBossTelegraphs(state: GameState, dt: number): void {
  for (let i = state.bossTelegraphs.length - 1; i >= 0; i--) {
    const t = state.bossTelegraphs[i];
    t.elapsed += dt;

    if (!t.detonated && t.elapsed >= t.duration) {
      t.detonated = true;
      detonateBossTelegraph(state, t);
      state.bossTelegraphs.splice(i, 1);
    }
  }
}

function detonateBossTelegraph(state: GameState, t: BossTelegraph): void {
  const { player } = state;
  state.soundEvents.push({ kind: 'bossSlam' });
  state.shakeIntensity = Math.max(state.shakeIntensity, 9.5);

  if (t.kind === 'slam') {
    state.effects.push({
      id: uid('fx'),
      kind: 'bossSlam',
      x: t.x,
      y: t.y,
      angle: 0,
      radius: t.radius,
      elapsed: 0,
      duration: 0.5,
      color: '#ff3b28',
    });
    addGroundDecal(state, 'scorch', t.x, t.y, t.radius * 0.78, 16);
    spawnParticles(state, t.x, t.y, 28, '#ff5938', 240, 'spark');

    if (Math.hypot(player.x - t.x, player.y - t.y) <= t.radius + player.radius) {
      const boss = state.enemies.find((e) => e.id === t.bossId);
      damagePlayer(state, t.damage, boss, {
        killerName: t.bossName ?? boss?.name ?? 'Malakor, the Ashen Warden',
        attackName: 'Ashen Slam',
        attackKind: 'bossSlam',
      });
    }
  } else if (t.kind === 'sunder') {
    state.effects.push({
      id: uid('fx'),
      kind: 'bossSunder',
      x: t.x,
      y: t.y,
      angle: t.angle,
      radius: t.length,
      elapsed: 0,
      duration: 0.45,
      color: '#ff6a28',
    });
    for (let step = 1; step <= 5; step++) {
      const sx = t.x + Math.cos(t.angle) * ((t.length * step) / 5);
      const sy = t.y + Math.sin(t.angle) * ((t.length * step) / 5);
      addGroundDecal(state, 'scorch', sx, sy, 32, 12);
      spawnParticles(state, sx, sy, 8, '#ff7d38', 160, 'spark');
    }

    // Oriented box hit check along sunder line
    const relX = player.x - t.x;
    const relY = player.y - t.y;
    const cosA = Math.cos(t.angle);
    const sinA = Math.sin(t.angle);
    const along = relX * cosA + relY * sinA;
    const perp = Math.abs(-relX * sinA + relY * cosA);
    if (along >= 0 && along <= t.length + player.radius && perp <= t.width * 0.5 + player.radius) {
      const boss = state.enemies.find((e) => e.id === t.bossId);
      damagePlayer(state, t.damage, boss, {
        killerName: t.bossName ?? boss?.name ?? 'Malakor, the Ashen Warden',
        attackName: 'Sunder Wave',
        attackKind: 'bossSunder',
      });
    }
  } else if (t.kind === 'nova') {
    state.effects.push({
      id: uid('fx'),
      kind: 'bossSlam',
      x: t.x,
      y: t.y,
      angle: 0,
      radius: t.radius,
      elapsed: 0,
      duration: 0.45,
      color: '#ff4824',
    });
    spawnParticles(state, t.x, t.y, 26, '#ff8e3c', 220, 'spark');

    // Launch radial fire orb barrage (12 orbs)
    const orbCount = 12;
    const orbSpeed = 300;
    const bossName =
      t.bossName ??
      state.enemies.find((e) => e.id === t.bossId)?.name ??
      'Malakor, the Ashen Warden';
    for (let k = 0; k < orbCount; k++) {
      const a = t.angle + (k / orbCount) * Math.PI * 2;
      state.projectiles.push({
        id: uid('bproj'),
        owner: 'enemy',
        sourceName: bossName,
        attackName: 'Ashen Nova',
        attackKind: 'bossNova',
        x: t.x + Math.cos(a) * 32,
        y: t.y + Math.sin(a) * 32,
        vx: Math.cos(a) * orbSpeed,
        vy: Math.sin(a) * orbSpeed,
        radius: 8,
        lifeTime: 0,
        maxLifeTime: 1.85,
        damage: t.damage,
        isCrit: false,
        explosionRadius: 0,
        color: '#ff5226',
        trailColor: '#ff9d42',
      });
    }
  }
}

function updateProjectiles(state: GameState, dt: number): void {
  const { player, enemies, projectiles, world } = state;

  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.lifeTime += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;

    if (Math.random() < 0.65) {
      state.particles.push({
        x: p.x + (Math.random() - 0.5) * 4,
        y: p.y + (Math.random() - 0.5) * 4,
        vx: -p.vx * 0.08 + (Math.random() - 0.5) * 28,
        vy: -p.vy * 0.08 + (Math.random() - 0.5) * 28,
        size: p.owner === 'player' ? 3.5 : 2.5,
        elapsed: 0,
        duration: 0.25,
        color: p.trailColor,
      });
    }

    let remove = false;
    const hitObstacle = pointHitsObstacle(p.x, p.y, p.radius, world);

    if (p.owner === 'player') {
      let hitEnemy: Enemy | null = null;
      for (const enemy of [...enemies]) {
        if (p.hitEnemyIds?.includes(enemy.id)) continue;
        if (Math.hypot(enemy.x - p.x, enemy.y - p.y) <= enemy.radius + p.radius) {
          hitEnemy = enemy;
          break;
        }
      }

      if (hitEnemy) {
        detonatePlayerProjectile(state, p);
        p.hitEnemyIds = p.hitEnemyIds ?? [];
        p.hitEnemyIds.push(hitEnemy.id);

        if ((p.chainsRemaining ?? 0) > 0) {
          // Chain to nearest unhit enemy within 260px
          const nextTarget = findNearestChainTarget(state, p.x, p.y, p.hitEnemyIds, 260);
          if (nextTarget) {
            p.chainsRemaining = (p.chainsRemaining ?? 1) - 1;
            const speed = Math.hypot(p.vx, p.vy) || 560;
            const a = Math.atan2(nextTarget.y - p.y, nextTarget.x - p.x);
            p.vx = Math.cos(a) * speed;
            p.vy = Math.sin(a) * speed;
            p.lifeTime = 0;
          } else {
            remove = true;
          }
        } else {
          remove = true;
        }
      } else if (hitObstacle || p.lifeTime >= p.maxLifeTime) {
        detonatePlayerProjectile(state, p);
        remove = true;
      }
    } else {
      if (Math.hypot(player.x - p.x, player.y - p.y) <= player.radius + p.radius) {
        damagePlayer(state, p.damage, undefined, {
          killerName: p.sourceName ?? 'Dungeon Foe',
          attackName: p.attackName ?? 'Ranged Bolt',
          attackKind: p.attackKind ?? 'projectile',
        });
        remove = true;
      } else if (hitObstacle || p.lifeTime >= p.maxLifeTime) {
        remove = true;
      }
    }

    if (remove) {
      projectiles.splice(i, 1);
    }
  }
}

function findNearestChainTarget(
  state: GameState,
  x: number,
  y: number,
  excludeIds: string[],
  maxRange: number
): Enemy | null {
  let best: Enemy | null = null;
  let bestDist = maxRange;
  for (const enemy of state.enemies) {
    if (excludeIds.includes(enemy.id)) continue;
    const d = Math.hypot(enemy.x - x, enemy.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = enemy;
    }
  }
  return best;
}

function detonatePlayerProjectile(state: GameState, p: GameState['projectiles'][number]): void {
  state.soundEvents.push({ kind: 'fireballExplode', isCrit: p.isCrit });
  state.effects.push({
    id: uid('fx'),
    kind: 'explosion',
    x: p.x,
    y: p.y,
    angle: 0,
    radius: p.explosionRadius,
    elapsed: 0,
    duration: 0.4,
    color: '#ff6a2b',
  });
  addGroundDecal(state, 'scorch', p.x, p.y, p.explosionRadius * 0.65, 14);
  spawnParticles(state, p.x, p.y, 20, '#ff9842', 220, 'spark');
  spawnParticles(state, p.x, p.y, 8, '#3a2d2b', 80, 'smoke');
  state.shakeIntensity = Math.max(state.shakeIntensity, p.isCrit ? 8.5 : 5.5);

  shatterDestructiblesInRadius(state, p.x, p.y, p.explosionRadius);

  const fireballSkill = SKILLS.fireball;
  const overrides = {
    damageMultiplier: p.damageMultiplier ?? fireballSkill.damageMultiplier,
    bonusCritChance: p.bonusCritChance ?? 0,
    bonusCritMultiplier: p.bonusCritMultiplier ?? 0,
  };

  for (const enemy of [...state.enemies]) {
    const dx = enemy.x - p.x;
    const dy = enemy.y - p.y;
    if (Math.hypot(dx, dy) <= p.explosionRadius + enemy.radius) {
      const roll = calculateSkillDamage(
        state.player.stats,
        fireballSkill,
        enemy.armor,
        Math.random,
        overrides
      );
      damageEnemy(state, enemy, roll.amount, roll.isCrit || p.isCrit, dx, dy, 1.35);
    }
  }
}

export function damageEnemy(
  state: GameState,
  enemy: Enemy,
  amount: number,
  isCrit: boolean,
  dirX: number,
  dirY: number,
  knockbackScale = 1
): void {
  enemy.life -= amount;
  enemy.hitFlashTimer = 0.14;

  const dist = Math.hypot(dirX, dirY) || 1;
  const nx = dirX / dist;
  const ny = dirY / dist;
  const weightResist = enemy.isBoss ? 0.15 : enemy.kind === 'brute' ? 0.45 : enemy.isElite ? 0.7 : 1.0;
  const critBoost = isCrit ? 1.35 : 1.0;
  const impulse = 240 * weightResist * critBoost * knockbackScale;
  enemy.knockbackVx += nx * impulse;
  enemy.knockbackVy += ny * impulse;

  const immediateNudge = 6 * weightResist * knockbackScale;
  const knocked = resolveWorldCollision(
    {
      x: enemy.x + nx * immediateNudge,
      y: enemy.y + ny * immediateNudge,
    },
    enemy.radius,
    state.world
  );
  enemy.x = knocked.x;
  enemy.y = knocked.y;

  addFloatingText(
    state,
    enemy.x + (Math.random() - 0.5) * 14,
    enemy.y - enemy.radius - 6,
    isCrit ? `${amount}!` : `${amount}`,
    isCrit ? '#ffd64d' : '#f2ede2',
    isCrit ? 1.34 : 1.0
  );

  const hitAngle = Math.atan2(ny, nx);
  spawnDirectionalParticles(
    state,
    enemy.x,
    enemy.y,
    hitAngle,
    1.1,
    isCrit ? 12 : 6,
    isCrit ? '#ffd95e' : '#b82a30',
    isCrit ? 185 : 135,
    isCrit ? 'spark' : 'circle'
  );
  if (Math.random() < (isCrit ? 0.85 : 0.4)) {
    addGroundDecal(state, 'blood', enemy.x + nx * 8, enemy.y + ny * 8, isCrit ? 18 : 13, 15);
  }

  state.soundEvents.push({ kind: isCrit ? 'enemyCrit' : 'enemyHit' });

  if (isCrit) {
    state.shakeIntensity = Math.max(state.shakeIntensity, 7.2);
    triggerHitstop(state, 0.032);
  }

  if (enemy.life <= 0) {
    killEnemy(state, enemy);
  }
}

function killEnemy(state: GameState, enemy: Enemy): void {
  const idx = state.enemies.findIndex((e) => e.id === enemy.id);
  if (idx === -1) return;
  state.enemies.splice(idx, 1);

  if (state.hoveredEnemyId === enemy.id) {
    state.hoveredEnemyId = null;
  }

  state.kills += 1;
  state.soundEvents.push({ kind: 'enemyKill', isElite: enemy.isElite });

  state.effects.push({
    id: uid('fx'),
    kind: 'deathBurst',
    x: enemy.x,
    y: enemy.y,
    angle: enemy.facing,
    radius: enemy.radius * (enemy.isBoss ? 2.6 : 1.9),
    elapsed: 0,
    duration: enemy.isBoss ? 0.65 : 0.36,
    color: enemy.isBoss ? '#ff6a28' : enemy.isElite ? '#ffd15c' : enemy.kind === 'archer' ? '#b88ae6' : '#a8262e',
  });
  addGroundDecal(state, 'blood', enemy.x, enemy.y, enemy.radius * 1.25, 18);
  spawnParticles(
    state,
    enemy.x,
    enemy.y,
    enemy.isBoss ? 48 : enemy.isElite ? 26 : 14,
    enemy.isBoss ? '#ff8e3c' : enemy.isElite ? '#ffcb47' : '#a8242c',
    enemy.isBoss ? 250 : 185,
    'shard'
  );
  spawnParticles(state, enemy.x, enemy.y, 7, '#2a222b', 70, 'smoke');

  if (enemy.isElite || enemy.isBoss) {
    state.shakeIntensity = Math.max(state.shakeIntensity, enemy.isBoss ? 12 : 8.5);
    triggerHitstop(state, 0.042);
  }

  if (state.kills % 2 === 0 || enemy.isElite) {
    state.player.lifeFlask.charges = Math.min(
      state.player.lifeFlask.maxCharges,
      state.player.lifeFlask.charges + 1
    );
    state.player.manaFlask.charges = Math.min(
      state.player.manaFlask.maxCharges,
      state.player.manaFlask.charges + 1
    );
  }

  grantXp(state, enemy.xpValue, enemy.x, enemy.y);

  if (enemy.isBoss) {
    state.bossSlain = true;
    state.bossTelegraphs = state.bossTelegraphs.filter((t) => t.bossId !== enemy.id);
    state.waveBannerText = 'MALAKOR VANQUISHED — DESCENT PORTAL OPENED';
    state.waveBannerTimer = 4.2;

    // Guaranteed 2 Rare/Unique Boss items + 1 Support Gem
    dropItemAt(state, generateBossLootItem(state.floor), enemy.x - 36, enemy.y + 18);
    dropItemAt(state, generateBossLootItem(state.floor), enemy.x + 36, enemy.y + 18);
    dropGemAt(state, rollRandomSupportGem(), enemy.x, enemy.y - 34);

    // Open Descent Portal in Boss Chamber
    const bossRoom = state.world.dungeon?.rooms.find((r) => r.kind === 'boss');
    state.portal = {
      x: bossRoom ? bossRoom.cx : enemy.x,
      y: bossRoom ? bossRoom.cy - 80 : enemy.y - 60,
      active: true,
      targetFloor: state.floor + 1,
    };
    return;
  }

  // Standard & Elite Loot drops
  const shouldDrop = state.kills === 1 || enemy.isElite || Math.random() < 0.42;
  if (shouldDrop) {
    const item = generateLootItem({
      isElite: enemy.isElite,
      wave: state.floor,
      itemLevel: Math.max(1, state.floor),
    });
    dropItemAt(state, item, enemy.x, enemy.y);
  }

  // Elites have a strong chance to drop a Support Gem
  if (enemy.isElite && Math.random() < 0.55) {
    dropGemAt(state, rollRandomSupportGem(), enemy.x + 24, enemy.y - 20);
  }
}

function dropItemAt(state: GameState, item: Item, x: number, y: number): void {
  const pos = resolveWorldCollision({ x, y }, 14, state.world);
  state.groundLoot.push({
    id: uid('loot'),
    item,
    x: pos.x,
    y: pos.y,
    dropTime: state.time,
  });
  state.soundEvents.push({ kind: 'lootDrop', rarity: item.rarity });
}

function dropGemAt(state: GameState, gem: SupportGemItem, x: number, y: number): void {
  const pos = resolveWorldCollision({ x, y }, 14, state.world);
  state.groundGems.push({
    id: uid('ggem'),
    gem,
    x: pos.x,
    y: pos.y,
    dropTime: state.time,
  });
  state.soundEvents.push({ kind: 'gemDrop' });
}

function grantXp(state: GameState, amount: number, x: number, y: number): void {
  const { player } = state;
  player.xp += amount;
  addFloatingText(state, x, y - 24, `+${amount} XP`, '#c8a6ff', 0.84);

  while (player.xp >= player.xpToNext) {
    player.xp -= player.xpToNext;
    player.level += 1;
    player.passivePoints += 1;
    player.xpToNext = xpRequiredForLevel(player.level);
    recalculatePlayerStats(state);
    player.life = player.stats.maxLife;
    player.mana = player.stats.maxMana;

    state.soundEvents.push({ kind: 'levelUp' });
    state.effects.push({
      id: uid('fx'),
      kind: 'levelUp',
      x: player.x,
      y: player.y,
      angle: 0,
      radius: 120,
      elapsed: 0,
      duration: 0.9,
      color: '#ffd65c',
    });
    addFloatingText(state, player.x, player.y - 44, `LEVEL ${player.level}! (+1 Passive Point)`, '#ffe073', 1.25);
    spawnParticles(state, player.x, player.y, 26, '#ffd65c', 200, 'spark');
  }
}

interface DamageSource {
  killerName: string;
  attackName: string;
  attackKind: DeathAttackKind;
}

function damagePlayer(
  state: GameState,
  rawEnemyDamage: number,
  attacker?: Enemy,
  source?: DamageSource
): void {
  const { player } = state;
  if (player.dead || player.invulnTimer > 0) return;

  const roll = calculateEnemyDamage(rawEnemyDamage, player.stats.armor);
  player.life = Math.max(0, player.life - roll.amount);
  player.hitFlashTimer = 0.2;
  state.shakeIntensity = Math.max(state.shakeIntensity, 5.5);

  addFloatingText(
    state,
    player.x + (Math.random() - 0.5) * 14,
    player.y - player.radius - 10,
    `-${roll.amount}`,
    '#ff4d5a',
    1.08
  );
  spawnParticles(state, player.x, player.y, 8, '#d9303e', 120);

  if (attacker && attacker.eliteModifiers.includes('vampiric')) {
    attacker.life = Math.min(attacker.maxLife, attacker.life + Math.round(roll.amount * 0.6));
  }

  if (player.life <= 0) {
    player.dead = true;
    player.moveTarget = null;
    state.deathInfo = {
      killerName: source?.killerName ?? attacker?.name ?? 'Unknown Foe',
      attackName: source?.attackName ?? 'Fatal Blow',
      attackKind: source?.attackKind ?? 'unknown',
      damage: roll.amount,
      time: state.time,
    };
    clearSavedRun();
    spawnParticles(state, player.x, player.y, 28, '#c91e2e', 185);
  }
}

function updateVisuals(state: GameState, dt: number): void {
  for (let i = state.effects.length - 1; i >= 0; i--) {
    state.effects[i].elapsed += dt;
    if (state.effects[i].elapsed >= state.effects[i].duration) {
      state.effects.splice(i, 1);
    }
  }

  for (let i = state.decals.length - 1; i >= 0; i--) {
    state.decals[i].elapsed += dt;
    if (state.decals[i].elapsed >= state.decals[i].duration) {
      state.decals.splice(i, 1);
    }
  }

  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.elapsed += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const drag = p.drag ?? 4.5;
    p.vx *= 1 - Math.min(1, dt * drag);
    p.vy *= 1 - Math.min(1, dt * drag);
    if (p.elapsed >= p.duration) {
      state.particles.splice(i, 1);
    }
  }

  for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
    const ft = state.floatingTexts[i];
    ft.elapsed += dt;
    ft.y += ft.vy * dt;
    if (ft.elapsed >= ft.duration) {
      state.floatingTexts.splice(i, 1);
    }
  }
}

function spawnParticles(
  state: GameState,
  x: number,
  y: number,
  count: number,
  color: string,
  speed: number,
  shape: Particle['shape'] = 'circle'
): void {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const mag = speed * (0.35 + Math.random() * 0.75);
    state.particles.push({
      x,
      y,
      vx: Math.cos(angle) * mag,
      vy: Math.sin(angle) * mag,
      size: shape === 'smoke' ? 6 + Math.random() * 6 : 2.2 + Math.random() * 3.4,
      elapsed: 0,
      duration: shape === 'smoke' ? 0.45 + Math.random() * 0.35 : 0.24 + Math.random() * 0.28,
      color,
      shape,
      drag: shape === 'smoke' ? 2.2 : 4.6,
    });
  }
}

function spawnDirectionalParticles(
  state: GameState,
  x: number,
  y: number,
  baseAngle: number,
  spread: number,
  count: number,
  color: string,
  speed: number,
  shape: Particle['shape'] = 'spark'
): void {
  for (let i = 0; i < count; i++) {
    const angle = baseAngle + (Math.random() - 0.5) * spread;
    const mag = speed * (0.45 + Math.random() * 0.75);
    state.particles.push({
      x,
      y,
      vx: Math.cos(angle) * mag,
      vy: Math.sin(angle) * mag,
      size: 2.4 + Math.random() * 3.2,
      elapsed: 0,
      duration: 0.2 + Math.random() * 0.24,
      color,
      shape,
      drag: 5.2,
    });
  }
}

function addFloatingText(
  state: GameState,
  x: number,
  y: number,
  text: string,
  color: string,
  scale = 1
): void {
  state.floatingTexts.push({
    id: uid('ft'),
    x,
    y,
    vy: -42,
    text,
    color,
    scale,
    elapsed: 0,
    duration: 0.95,
  });
}

function normalizeAngle(a: number): number {
  let res = a;
  while (res > Math.PI) res -= Math.PI * 2;
  while (res < -Math.PI) res += Math.PI * 2;
  return res;
}
