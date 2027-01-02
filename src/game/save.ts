import { advanceDungeonEntityId } from './dungeon';
import { advanceEntityUid } from './engine';
import { advanceGemUid } from './gems';
import { advanceLootUid } from './loot';
import { ORIGIN_NODE_ID, PASSIVE_TREE_NODES } from './passiveTree';
import { computeCharacterStats } from './stats';
import type {
  ActiveBuff,
  BossTelegraph,
  DestructibleProp,
  DungeonChest,
  DungeonMetadata,
  DungeonPortal,
  DungeonShrine,
  Enemy,
  EquipmentMap,
  EquipmentSlot,
  FlaskState,
  GameState,
  GroundGem,
  GroundLoot,
  Item,
  PlayerState,
  Projectile,
  SkillId,
  SkillLinks,
  SupportGemItem,
  Vec2,
  WorldMap,
} from './types';

export const SAVE_STORAGE_KEY = 'ashen_path_autosave_v1';
export const SAVE_SCHEMA_VERSION = 1;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface RunSaveSummary {
  floor: number;
  level: number;
  kills: number;
  time: number;
}

export interface SerializedDungeonMetadata extends Omit<DungeonMetadata, 'grid' | 'fog'> {
  gridBase64: string;
  fogBase64: string;
}

export interface SerializedWorldMap extends Omit<WorldMap, 'dungeon'> {
  dungeon?: SerializedDungeonMetadata;
}

export interface SerializedPlayerState
  extends Omit<
    PlayerState,
    | 'vx'
    | 'vy'
    | 'attackAnimTimer'
    | 'attackAnimDuration'
    | 'attackAnimKind'
    | 'stats'
    | 'bufferedSkill'
    | 'moveTarget'
    | 'pendingLootId'
  > {}

export interface SerializedGameState {
  time: number;
  floor: number;
  wave: number;
  waveState: 'active' | 'intermission';
  waveTimer: number;
  enemiesToSpawn: number;
  spawnTimer: number;
  kills: number;
  bossSlain: boolean;
  waveBannerText: string;
  waveBannerTimer: number;
  camera: Vec2;
  player: SerializedPlayerState;
  enemies: Enemy[];
  bossTelegraphs: BossTelegraph[];
  destructibles: DestructibleProp[];
  shrines: DungeonShrine[];
  chests: DungeonChest[];
  portal: DungeonPortal | null;
  projectiles: Projectile[];
  groundLoot: Array<Omit<GroundLoot, 'screenBounds'>>;
  groundGems: Array<Omit<GroundGem, 'screenBounds'>>;
  world: SerializedWorldMap;
}

export interface RunSaveSnapshot {
  schemaVersion: number;
  savedAt: number;
  summary: RunSaveSummary;
  state: SerializedGameState;
}

export interface LoadedRunSnapshot {
  schemaVersion: number;
  savedAt: number;
  summary: RunSaveSummary;
  state: GameState;
}

const EQUIPMENT_SLOTS: EquipmentSlot[] = ['weapon', 'armor', 'ring', 'amulet'];
const SKILL_IDS: SkillId[] = ['cleave', 'fireball', 'frostNova', 'flameDash'];

export function encodeUint8ArrayToBase64(bytes: Uint8Array): string {
  if (typeof btoa === 'function') {
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const slice = bytes.subarray(i, i + chunkSize);
      binary += String.fromCharCode(...slice);
    }
    return btoa(binary);
  }
  const bufCtor = (globalThis as { Buffer?: { from(input: Uint8Array): { toString(enc: string): string } } }).Buffer;
  if (bufCtor) {
    return bufCtor.from(bytes).toString('base64');
  }
  throw new Error('Base64 encoding unavailable in this environment');
}

export function decodeBase64ToUint8Array(encoded: string): Uint8Array | null {
  if (typeof encoded !== 'string') return null;
  try {
    if (typeof atob === 'function') {
      const binary = atob(encoded);
      const out = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        out[i] = binary.charCodeAt(i);
      }
      return out;
    }
    const bufCtor = (globalThis as { Buffer?: { from(input: string, enc: string): Uint8Array } }).Buffer;
    if (bufCtor) {
      const buf = bufCtor.from(encoded, 'base64');
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    }
  } catch {
    return null;
  }
  return null;
}

export function formatRunDuration(seconds: number): string {
  const clamped = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isValidFlask(value: unknown): value is FlaskState {
  if (!isRecord(value)) return false;
  return (
    isFiniteNumber(value.charges) &&
    isFiniteNumber(value.maxCharges) &&
    value.maxCharges > 0 &&
    isFiniteNumber(value.restoreAmount) &&
    isFiniteNumber(value.cooldown) &&
    isFiniteNumber(value.cooldownTimer)
  );
}

function isValidItem(value: unknown): value is Item {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.baseType === 'string' &&
    typeof value.slot === 'string' &&
    EQUIPMENT_SLOTS.includes(value.slot as EquipmentSlot) &&
    typeof value.rarity === 'string' &&
    isFiniteNumber(value.itemLevel) &&
    Array.isArray(value.affixes)
  );
}

function extractNumericSuffix(id: string | undefined): number {
  if (typeof id !== 'string') return 0;
  const match = /(\d+)$/.exec(id);
  if (!match) return 0;
  const n = Number.parseInt(match[1], 10);
  return Number.isFinite(n) ? n : 0;
}

function syncIdCountersFromState(state: GameState): void {
  let maxEntity = 0;
  let maxDungeon = 0;
  let maxGem = 0;
  let maxLoot = 0;

  const trackEntity = (id: string | undefined) => {
    const n = extractNumericSuffix(id);
    if (n > maxEntity) maxEntity = n;
  };
  const trackDungeon = (id: string | undefined) => {
    const n = extractNumericSuffix(id);
    if (n > maxDungeon) maxDungeon = n;
  };
  const trackGem = (id: string | undefined) => {
    const n = extractNumericSuffix(id);
    if (n > maxGem) maxGem = n;
  };
  const trackLoot = (id: string | undefined) => {
    const n = extractNumericSuffix(id);
    if (n > maxLoot) maxLoot = n;
  };

  for (const enemy of state.enemies) trackEntity(enemy.id);
  for (const tel of state.bossTelegraphs) trackEntity(tel.id);
  for (const proj of state.projectiles) trackEntity(proj.id);
  for (const buff of state.player.activeBuffs) trackEntity(buff.id);
  for (const gl of state.groundLoot) {
    trackEntity(gl.id);
    trackLoot(gl.item.id);
  }
  for (const gg of state.groundGems) {
    trackEntity(gg.id);
    trackGem(gg.gem.id);
  }

  for (const slot of EQUIPMENT_SLOTS) {
    const equipped = state.player.equipment[slot];
    if (equipped) trackLoot(equipped.id);
  }
  for (const item of state.player.inventory) trackLoot(item.id);
  for (const gem of state.player.supportGems) trackGem(gem.id);

  for (const prop of state.destructibles) trackDungeon(prop.id);
  for (const shrine of state.shrines) trackDungeon(shrine.id);
  for (const chest of state.chests) trackDungeon(chest.id);
  for (const obs of state.world.obstacles) trackDungeon(obs.id);

  advanceEntityUid(maxEntity + 1);
  advanceDungeonEntityId(maxDungeon + 1);
  advanceGemUid(maxGem + 1);
  advanceLootUid(maxLoot + 1);
}

export function serializeRunSnapshot(state: GameState, now: number = Date.now()): RunSaveSnapshot {
  const { player, world } = state;

  const serializedDungeon: SerializedDungeonMetadata | undefined = world.dungeon
    ? {
        floor: world.dungeon.floor,
        cols: world.dungeon.cols,
        rows: world.dungeon.rows,
        gridBase64: encodeUint8ArrayToBase64(world.dungeon.grid),
        fogBase64: encodeUint8ArrayToBase64(world.dungeon.fog),
        rooms: world.dungeon.rooms.map((r) => ({ ...r, neighbors: [...r.neighbors] })),
        archways: world.dungeon.archways.map((a) => ({ ...a })),
        entranceRoomId: world.dungeon.entranceRoomId,
        bossRoomId: world.dungeon.bossRoomId,
      }
    : undefined;

  const serializedWorld: SerializedWorldMap = {
    width: world.width,
    height: world.height,
    tileSize: world.tileSize,
    wallThickness: world.wallThickness,
    obstacles: world.obstacles.map((o) => ({ ...o })),
    braziers: world.braziers.map((b) => ({ ...b })),
    ...(serializedDungeon ? { dungeon: serializedDungeon } : {}),
  };

  const serializedPlayer: SerializedPlayerState = {
    x: player.x,
    y: player.y,
    walkPhase: player.walkPhase,
    radius: player.radius,
    facing: player.facing,
    life: player.life,
    mana: player.mana,
    level: player.level,
    xp: player.xp,
    xpToNext: player.xpToNext,
    passivePoints: player.passivePoints,
    allocatedPassives: [...player.allocatedPassives],
    equipment: {
      weapon: player.equipment.weapon ? structuredClone(player.equipment.weapon) : null,
      armor: player.equipment.armor ? structuredClone(player.equipment.armor) : null,
      ring: player.equipment.ring ? structuredClone(player.equipment.ring) : null,
      amulet: player.equipment.amulet ? structuredClone(player.equipment.amulet) : null,
    },
    inventory: player.inventory.map((item) => structuredClone(item)),
    supportGems: player.supportGems.map((gem) => ({ ...gem })),
    skillLinks: {
      cleave: [...player.skillLinks.cleave],
      fireball: [...player.skillLinks.fireball],
      frostNova: [...player.skillLinks.frostNova],
      flameDash: [...player.skillLinks.flameDash],
    },
    activeBuffs: player.activeBuffs.map((b) => ({ ...b })),
    skillCooldowns: { ...player.skillCooldowns },
    lifeFlask: { ...player.lifeFlask },
    manaFlask: { ...player.manaFlask },
    hitFlashTimer: player.hitFlashTimer,
    invulnTimer: player.invulnTimer,
    dead: player.dead,
  };

  const serializedState: SerializedGameState = {
    time: state.time,
    floor: state.floor,
    wave: state.wave,
    waveState: state.waveState,
    waveTimer: state.waveTimer,
    enemiesToSpawn: state.enemiesToSpawn,
    spawnTimer: state.spawnTimer,
    kills: state.kills,
    bossSlain: state.bossSlain,
    waveBannerText: state.waveBannerText,
    waveBannerTimer: state.waveBannerTimer,
    camera: { x: state.camera.x, y: state.camera.y },
    player: serializedPlayer,
    enemies: state.enemies.map((e) => ({ ...e, eliteModifiers: [...e.eliteModifiers] })),
    bossTelegraphs: state.bossTelegraphs.map((t) => ({ ...t })),
    destructibles: state.destructibles.map((d) => ({ ...d })),
    shrines: state.shrines.map((s) => ({ ...s })),
    chests: state.chests.map((c) => ({ ...c })),
    portal: state.portal ? { ...state.portal } : null,
    projectiles: state.projectiles.map((p) => ({
      ...p,
      hitEnemyIds: p.hitEnemyIds ? [...p.hitEnemyIds] : undefined,
    })),
    groundLoot: state.groundLoot.map(({ id, item, x, y, dropTime }) => ({
      id,
      item: structuredClone(item),
      x,
      y,
      dropTime,
    })),
    groundGems: state.groundGems.map(({ id, gem, x, y, dropTime }) => ({
      id,
      gem: { ...gem },
      x,
      y,
      dropTime,
    })),
    world: serializedWorld,
  };

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    savedAt: now,
    summary: {
      floor: state.floor,
      level: player.level,
      kills: state.kills,
      time: state.time,
    },
    state: serializedState,
  };
}

export function hydrateRunSnapshot(raw: unknown): LoadedRunSnapshot | null {
  if (!isRecord(raw)) return null;
  if (raw.schemaVersion !== SAVE_SCHEMA_VERSION) return null;
  if (!isFiniteNumber(raw.savedAt)) return null;
  if (!isRecord(raw.state)) return null;

  const s = raw.state;
  if (
    !isFiniteNumber(s.time) ||
    s.time < 0 ||
    !isFiniteNumber(s.floor) ||
    s.floor < 1 ||
    !isFiniteNumber(s.wave) ||
    !isFiniteNumber(s.kills) ||
    s.kills < 0 ||
    typeof s.bossSlain !== 'boolean' ||
    !isRecord(s.camera) ||
    !isFiniteNumber(s.camera.x) ||
    !isFiniteNumber(s.camera.y) ||
    !isRecord(s.player) ||
    !isRecord(s.world)
  ) {
    return null;
  }

  const p = s.player;
  if (
    p.dead === true ||
    !isFiniteNumber(p.x) ||
    !isFiniteNumber(p.y) ||
    !isFiniteNumber(p.radius) ||
    !isFiniteNumber(p.facing) ||
    !isFiniteNumber(p.life) ||
    p.life <= 0 ||
    !isFiniteNumber(p.mana) ||
    p.mana < 0 ||
    !isFiniteNumber(p.level) ||
    p.level < 1 ||
    !isFiniteNumber(p.xp) ||
    p.xp < 0 ||
    !isFiniteNumber(p.xpToNext) ||
    p.xpToNext <= 0 ||
    !isFiniteNumber(p.passivePoints) ||
    p.passivePoints < 0 ||
    !Array.isArray(p.allocatedPassives) ||
    !p.allocatedPassives.every((id) => typeof id === 'string') ||
    !isRecord(p.equipment) ||
    !Array.isArray(p.inventory) ||
    !Array.isArray(p.supportGems) ||
    !isRecord(p.skillLinks) ||
    !Array.isArray(p.activeBuffs) ||
    !isRecord(p.skillCooldowns) ||
    !isValidFlask(p.lifeFlask) ||
    !isValidFlask(p.manaFlask)
  ) {
    return null;
  }

  // Validate equipment slots & inventory items
  const equipment: EquipmentMap = {
    weapon: null,
    armor: null,
    ring: null,
    amulet: null,
  };
  for (const slot of EQUIPMENT_SLOTS) {
    const item = p.equipment[slot];
    if (item !== null && item !== undefined) {
      if (!isValidItem(item)) return null;
      equipment[slot] = structuredClone(item);
    }
  }

  const inventory: Item[] = [];
  for (const item of p.inventory) {
    if (!isValidItem(item)) return null;
    inventory.push(structuredClone(item));
  }

  const supportGems: SupportGemItem[] = [];
  for (const gem of p.supportGems) {
    if (!isRecord(gem) || typeof gem.id !== 'string' || typeof gem.kind !== 'string') {
      return null;
    }
    supportGems.push({ id: gem.id, kind: gem.kind as SupportGemItem['kind'] });
  }

  const skillLinks: SkillLinks = {
    cleave: [null, null, null],
    fireball: [null, null, null],
    frostNova: [null, null, null],
    flameDash: [null, null, null],
  };
  for (const skillId of SKILL_IDS) {
    const links = p.skillLinks[skillId];
    if (!Array.isArray(links)) return null;
    skillLinks[skillId] = links.map((entry) => (typeof entry === 'string' ? entry : null));
  }

  const skillCooldowns: Record<SkillId, number> = {
    cleave: 0,
    fireball: 0,
    frostNova: 0,
    flameDash: 0,
  };
  for (const skillId of SKILL_IDS) {
    const cd = p.skillCooldowns[skillId];
    if (!isFiniteNumber(cd)) return null;
    skillCooldowns[skillId] = Math.max(0, cd);
  }

  // Validate world & dungeon
  const w = s.world;
  if (
    !isFiniteNumber(w.width) ||
    !isFiniteNumber(w.height) ||
    !isFiniteNumber(w.tileSize) ||
    !isFiniteNumber(w.wallThickness) ||
    !Array.isArray(w.obstacles) ||
    !Array.isArray(w.braziers)
  ) {
    return null;
  }

  let hydratedDungeon: DungeonMetadata | undefined;
  if (w.dungeon !== undefined) {
    if (!isRecord(w.dungeon)) return null;
    const d = w.dungeon;
    if (
      !isFiniteNumber(d.floor) ||
      !isFiniteNumber(d.cols) ||
      !isFiniteNumber(d.rows) ||
      d.cols <= 0 ||
      d.rows <= 0 ||
      typeof d.gridBase64 !== 'string' ||
      typeof d.fogBase64 !== 'string' ||
      !Array.isArray(d.rooms) ||
      !Array.isArray(d.archways) ||
      !isFiniteNumber(d.entranceRoomId) ||
      !isFiniteNumber(d.bossRoomId)
    ) {
      return null;
    }

    const expectedLen = d.cols * d.rows;
    const grid = decodeBase64ToUint8Array(d.gridBase64);
    const fog = decodeBase64ToUint8Array(d.fogBase64);
    if (!grid || !fog || grid.length !== expectedLen || fog.length !== expectedLen) {
      return null;
    }

    hydratedDungeon = {
      floor: d.floor,
      cols: d.cols,
      rows: d.rows,
      grid,
      fog,
      rooms: structuredClone(d.rooms),
      archways: structuredClone(d.archways),
      entranceRoomId: d.entranceRoomId,
      bossRoomId: d.bossRoomId,
    };
  }

  if (
    !Array.isArray(s.enemies) ||
    !Array.isArray(s.bossTelegraphs) ||
    !Array.isArray(s.destructibles) ||
    !Array.isArray(s.shrines) ||
    !Array.isArray(s.chests) ||
    !Array.isArray(s.projectiles) ||
    !Array.isArray(s.groundLoot) ||
    !Array.isArray(s.groundGems)
  ) {
    return null;
  }

  const allocatedPassives =
    p.allocatedPassives.length > 0 ? [...p.allocatedPassives] : [ORIGIN_NODE_ID];
  const stats = computeCharacterStats(p.level, equipment, allocatedPassives, PASSIVE_TREE_NODES);

  const hydratedState: GameState = {
    time: s.time,
    paused: false,
    hitstopTimer: 0,
    floor: s.floor,
    wave: s.wave,
    waveState: s.waveState === 'intermission' ? 'intermission' : 'active',
    waveTimer: isFiniteNumber(s.waveTimer) ? s.waveTimer : 0,
    enemiesToSpawn: isFiniteNumber(s.enemiesToSpawn) ? s.enemiesToSpawn : 0,
    spawnTimer: isFiniteNumber(s.spawnTimer) ? s.spawnTimer : 0,
    kills: s.kills,
    bossSlain: s.bossSlain,
    waveBannerText: typeof s.waveBannerText === 'string' ? s.waveBannerText : '',
    waveBannerTimer: isFiniteNumber(s.waveBannerTimer) ? s.waveBannerTimer : 0,
    camera: { x: s.camera.x, y: s.camera.y },
    shakeIntensity: 0,
    player: {
      x: p.x,
      y: p.y,
      vx: 0,
      vy: 0,
      walkPhase: isFiniteNumber(p.walkPhase) ? p.walkPhase : 0,
      attackAnimTimer: 0,
      attackAnimDuration: 0.24,
      attackAnimKind: null,
      radius: p.radius,
      facing: p.facing,
      life: Math.max(1, Math.min(stats.maxLife, p.life)),
      mana: Math.max(0, Math.min(stats.maxMana, p.mana)),
      level: p.level,
      xp: p.xp,
      xpToNext: p.xpToNext,
      passivePoints: p.passivePoints,
      allocatedPassives,
      equipment,
      inventory,
      supportGems,
      skillLinks,
      activeBuffs: structuredClone(p.activeBuffs) as ActiveBuff[],
      stats,
      skillCooldowns,
      bufferedSkill: null,
      lifeFlask: { ...p.lifeFlask },
      manaFlask: { ...p.manaFlask },
      hitFlashTimer: isFiniteNumber(p.hitFlashTimer) ? Math.max(0, p.hitFlashTimer) : 0,
      invulnTimer: isFiniteNumber(p.invulnTimer) ? Math.max(0, p.invulnTimer) : 0,
      moveTarget: null,
      pendingLootId: null,
      dead: false,
    },
    enemies: structuredClone(s.enemies) as Enemy[],
    bossTelegraphs: structuredClone(s.bossTelegraphs) as BossTelegraph[],
    destructibles: structuredClone(s.destructibles) as DestructibleProp[],
    shrines: structuredClone(s.shrines) as DungeonShrine[],
    chests: structuredClone(s.chests) as DungeonChest[],
    portal: isRecord(s.portal) ? (structuredClone(s.portal) as unknown as DungeonPortal) : null,
    projectiles: structuredClone(s.projectiles) as Projectile[],
    effects: [],
    decals: [],
    particles: [],
    floatingTexts: [],
    groundLoot: structuredClone(s.groundLoot) as GroundLoot[],
    groundGems: structuredClone(s.groundGems) as GroundGem[],
    soundEvents: [],
    hoveredEnemyId: null,
    hoveredLootId: null,
    hoveredGemId: null,
    deathInfo: null,
    world: {
      width: w.width,
      height: w.height,
      tileSize: w.tileSize,
      wallThickness: w.wallThickness,
      obstacles: structuredClone(w.obstacles),
      braziers: structuredClone(w.braziers),
      ...(hydratedDungeon ? { dungeon: hydratedDungeon } : {}),
    },
  };

  syncIdCountersFromState(hydratedState);

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    savedAt: raw.savedAt,
    summary: {
      floor: hydratedState.floor,
      level: hydratedState.player.level,
      kills: hydratedState.kills,
      time: hydratedState.time,
    },
    state: hydratedState,
  };
}

export function saveRunState(
  state: GameState,
  storage: StorageLike | null = getDefaultStorage()
): boolean {
  if (!storage || state.player.dead) return false;
  try {
    const snapshot = serializeRunSnapshot(state);
    storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

export function loadSavedRun(
  storage: StorageLike | null = getDefaultStorage()
): LoadedRunSnapshot | null {
  if (!storage) return null;
  let rawText: string | null = null;
  try {
    rawText = storage.getItem(SAVE_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!rawText) return null;

  try {
    const parsed: unknown = JSON.parse(rawText);
    const hydrated = hydrateRunSnapshot(parsed);
    if (!hydrated) {
      clearSavedRun(storage);
      return null;
    }
    return hydrated;
  } catch {
    clearSavedRun(storage);
    return null;
  }
}

export function clearSavedRun(storage: StorageLike | null = getDefaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(SAVE_STORAGE_KEY);
  } catch {
    // Ignore storage errors (private mode / disabled storage)
  }
}
