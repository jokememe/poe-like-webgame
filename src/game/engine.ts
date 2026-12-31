import {
  SKILLS,
  calculateEnemyDamage,
  calculateSkillDamage,
} from './combat';
import { createStarterWeapon, generateLootItem } from './loot';
import {
  ORIGIN_NODE_ID,
  PASSIVE_TREE_NODES,
  allocatePassiveNode,
  refundPassiveNode,
} from './passiveTree';
import { computeCharacterStats, xpRequiredForLevel } from './stats';
import type {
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
  Vec2,
} from './types';
import { createArenaWorld, pointHitsObstacle, resolveWorldCollision } from './world';

export const MAX_INVENTORY_SIZE = 20;
export const MAX_GROUND_DECALS = 64;
export const SKILL_BUFFER_WINDOW = 0.12; // 120ms skill input buffer

let nextEntityUid = 1;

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

export function createInitialGameState(): GameState {
  const world = createArenaWorld();
  const startX = world.width / 2;
  const startY = world.height / 2;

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

  const state: GameState = {
    time: 0,
    paused: false,
    hitstopTimer: 0,
    wave: 1,
    waveState: 'active',
    waveTimer: 0,
    enemiesToSpawn: 6,
    spawnTimer: 0.4,
    kills: 0,
    waveBannerText: 'WAVE 1 — THE ASHEN CRYPT',
    waveBannerTimer: 3.2,
    camera: { x: startX, y: startY },
    shakeIntensity: 0,
    player: {
      x: startX,
      y: startY,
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
      passivePoints: 1, // Start with 1 point so players can immediately explore the tree
      allocatedPassives,
      equipment,
      inventory: [starterRing],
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
    projectiles: [],
    effects: [],
    decals: [],
    particles: [],
    floatingTexts: [],
    groundLoot: [],
    soundEvents: [],
    hoveredEnemyId: null,
    hoveredLootId: null,
    world,
  };

  // Spawn an initial skirmish nearby so action begins promptly
  spawnWaveEnemy(state, 'thrall', false, startX + 260, startY - 90);
  spawnWaveEnemy(state, 'thrall', false, startX - 250, startY + 110);
  spawnWaveEnemy(state, 'archer', false, startX + 310, startY + 150);
  state.enemiesToSpawn = Math.max(0, state.enemiesToSpawn - 3);

  return state;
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

  // Preserve current life/mana ratio cleanly or add newly gained max capacity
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
    picked.item.rarity === 'rare'
      ? '#ffd76a'
      : picked.item.rarity === 'magic'
        ? '#7fb5ff'
        : '#d8d5cc';
  addFloatingText(state, picked.x, picked.y - 14, `+ ${picked.item.name}`, color, 0.95);
  return true;
}

export function pickupNearestLoot(state: GameState): boolean {
  const { player, groundLoot } = state;
  let bestId: string | null = null;
  let bestDist = 155;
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

  const skill = SKILLS[skillId];
  if (player.skillCooldowns[skillId] > 0) {
    // Buffer the skill input so pressing right before cooldown ends feels ultra-responsive
    if (player.mana >= skill.manaCost) {
      player.bufferedSkill = {
        skillId,
        targetWorld: { x: targetWorld.x, y: targetWorld.y },
        timer: SKILL_BUFFER_WINDOW,
      };
    }
    return false;
  }

  if (player.mana < skill.manaCost) {
    addFloatingText(state, player.x, player.y - 30, 'Not Enough Mana', '#66a8ff', 0.9);
    return false;
  }

  if (player.bufferedSkill?.skillId === skillId) {
    player.bufferedSkill = null;
  }

  const angle = Math.atan2(targetWorld.y - player.y, targetWorld.x - player.x);
  player.facing = angle;
  player.mana -= skill.manaCost;
  player.skillCooldowns[skillId] = skill.cooldown;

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
      radius: skill.radius,
      elapsed: 0,
      duration: 0.24,
      color: skill.color,
    });

    const halfArc = Math.PI * 0.48; // ~172° sweep
    let hitAny = false;
    for (const enemy of [...state.enemies]) {
      const dx = enemy.x - player.x;
      const dy = enemy.y - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= skill.radius + enemy.radius) {
        const enemyAngle = Math.atan2(dy, dx);
        const diff = Math.abs(normalizeAngle(enemyAngle - angle));
        if (diff <= halfArc || dist < player.radius + enemy.radius + 14) {
          const roll = calculateSkillDamage(player.stats, skill, enemy.armor);
          damageEnemy(state, enemy, roll.amount, roll.isCrit, dx, dy, 1.15);
          hitAny = true;
        }
      }
    }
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
    const roll = calculateSkillDamage(player.stats, skill, 0);
    state.projectiles.push({
      id: uid('proj'),
      owner: 'player',
      skillId: 'fireball',
      x: player.x + Math.cos(angle) * (player.radius + 10),
      y: player.y + Math.sin(angle) * (player.radius + 10),
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: 9,
      lifeTime: 0,
      maxLifeTime: skill.range / speed,
      damage: roll.rawDamage,
      isCrit: roll.isCrit,
      explosionRadius: skill.radius,
      color: '#ff7a2b',
      trailColor: '#ffb74d',
    });
    spawnDirectionalParticles(
      state,
      player.x + Math.cos(angle) * 22,
      player.y + Math.sin(angle) * 22,
      angle,
      0.8,
      8,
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
      radius: skill.radius,
      elapsed: 0,
      duration: 0.46,
      color: skill.color,
    });
    addGroundDecal(state, 'frost', player.x, player.y, skill.radius * 0.72, 10);
    state.shakeIntensity = Math.max(state.shakeIntensity, 6.5);
    spawnParticles(state, player.x, player.y, 26, '#9cecff', 240, 'shard');
    spawnParticles(state, player.x, player.y, 10, '#d8f6ff', 140, 'circle');

    for (const enemy of [...state.enemies]) {
      const dx = enemy.x - player.x;
      const dy = enemy.y - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= skill.radius + enemy.radius) {
        const roll = calculateSkillDamage(player.stats, skill, enemy.armor);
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
    player.invulnTimer = Math.max(player.invulnTimer, 0.28);
    player.moveTarget = null;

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

    // Scorch enemies near landing point
    for (const enemy of [...state.enemies]) {
      const dx = enemy.x - player.x;
      const dy = enemy.y - player.y;
      if (Math.hypot(dx, dy) <= skill.radius + enemy.radius) {
        const roll = calculateSkillDamage(player.stats, skill, enemy.armor);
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

  // Brief tactile hitstop freeze-frame on heavy crits / elite kills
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
  updateWavesAndSpawning(state, dt);
  updateEnemies(state, dt);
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

  // Drain skill input buffer if cooldown just finished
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
  } else if (input.mouseLeftHeld && !input.shiftHeld && !state.hoveredLootId) {
    // Hold-to-move smoothly toward cursor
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

  // Pending loot auto-pickup when arriving close
  if (player.pendingLootId) {
    const loot = state.groundLoot.find((g) => g.id === player.pendingLootId);
    if (!loot) {
      player.pendingLootId = null;
    } else if (Math.hypot(loot.x - player.x, loot.y - player.y) <= 78) {
      pickupGroundLoot(state, loot.id);
      player.pendingLootId = null;
      player.moveTarget = null;
    }
  }

  player.vx = dirX * player.stats.moveSpeed;
  player.vy = dirY * player.stats.moveSpeed;

  const moveMag = Math.hypot(player.vx, player.vy);
  if (moveMag > 10) {
    player.walkPhase += dt * (moveMag / 24);
  }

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

  // Always face cursor for crisp ARPG aiming
  player.facing = Math.atan2(input.cursorWorld.y - player.y, input.cursorWorld.x - player.x);

  // Hold right-click to continuously cast Fireball when off cooldown
  if (input.mouseRightHeld && player.skillCooldowns.fireball <= 0 && player.mana >= SKILLS.fireball.manaCost) {
    castSkill(state, 'fireball', input.cursorWorld);
  }
  // Hold Shift + LMB to spam Cleave in place
  if (input.mouseLeftHeld && input.shiftHeld && player.skillCooldowns.cleave <= 0) {
    castSkill(state, 'cleave', input.cursorWorld);
  }
}

function updateWavesAndSpawning(state: GameState, dt: number): void {
  if (state.waveState === 'active') {
    if (state.enemiesToSpawn > 0) {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) {
        const isLastOfWave = state.enemiesToSpawn === 1;
        const spawnElite = isLastOfWave || (state.wave >= 3 && Math.random() < 0.14);
        const kind = pickEnemyKindForWave(state.wave, spawnElite);
        spawnWaveEnemy(state, kind, spawnElite);
        state.enemiesToSpawn -= 1;
        state.spawnTimer = Math.max(0.55, 1.85 - state.wave * 0.11);
      }
    } else if (state.enemies.length === 0) {
      // Wave cleared!
      state.waveState = 'intermission';
      state.waveTimer = 4.0;
      state.waveBannerText = `WAVE ${state.wave} CLEARED`;
      state.waveBannerTimer = 2.8;
      // Grant a small bonus heal & flask charge on wave clear
      state.player.lifeFlask.charges = Math.min(
        state.player.lifeFlask.maxCharges,
        state.player.lifeFlask.charges + 1
      );
      state.player.manaFlask.charges = Math.min(
        state.player.manaFlask.maxCharges,
        state.player.manaFlask.charges + 1
      );
    }
  } else {
    state.waveTimer -= dt;
    if (state.waveTimer <= 0) {
      state.wave += 1;
      state.waveState = 'active';
      state.enemiesToSpawn = 5 + state.wave * 2;
      state.spawnTimer = 0.5;
      state.waveBannerText = `WAVE ${state.wave} — HORDE AWAKENS`;
      state.waveBannerTimer = 3.0;
    }
  }
}

function pickEnemyKindForWave(wave: number, isElite: boolean): EnemyKind {
  const r = Math.random();
  if (isElite && wave >= 2) {
    return r < 0.55 ? 'brute' : r < 0.8 ? 'archer' : 'thrall';
  }
  if (wave === 1) {
    return r < 0.72 ? 'thrall' : 'archer';
  }
  if (r < 0.48) return 'thrall';
  if (r < 0.78) return 'archer';
  return 'brute';
}

function spawnWaveEnemy(
  state: GameState,
  kind: EnemyKind,
  isElite: boolean,
  explicitX?: number,
  explicitY?: number
): void {
  const { player, world, wave } = state;
  let spawnX = explicitX ?? player.x;
  let spawnY = explicitY ?? player.y;

  if (explicitX === undefined || explicitY === undefined) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 420 + Math.random() * 260;
      const candidateX = player.x + Math.cos(angle) * dist;
      const candidateY = player.y + Math.sin(angle) * dist;
      const clamped = resolveWorldCollision({ x: candidateX, y: candidateY }, 26, world);
      if (
        !pointHitsObstacle(clamped.x, clamped.y, 24, world) &&
        Math.hypot(clamped.x - player.x, clamped.y - player.y) > 260
      ) {
        spawnX = clamped.x;
        spawnY = clamped.y;
        break;
      }
    }
  }

  const waveScale = 1 + (wave - 1) * 0.22;

  let baseName = 'Risen Thrall';
  let radius = 16;
  let maxLife = 44 * waveScale;
  let damage = 11 * waveScale;
  let armor = 8 * waveScale;
  let moveSpeed = 116 + Math.min(45, wave * 4);
  let attackRange = 36;
  let attackCooldown = 1.15;
  let xpValue = 22 + wave * 4;

  if (kind === 'archer') {
    baseName = 'Bone Archer';
    radius = 15;
    maxLife = 32 * waveScale;
    damage = 13 * waveScale;
    armor = 5 * waveScale;
    moveSpeed = 104 + Math.min(35, wave * 3);
    attackRange = 300;
    attackCooldown = 1.85;
    xpValue = 28 + wave * 5;
  } else if (kind === 'brute') {
    baseName = 'Crypt Brute';
    radius = 23;
    maxLife = 92 * waveScale;
    damage = 19 * waveScale;
    armor = 26 * waveScale;
    moveSpeed = 84 + Math.min(28, wave * 3);
    attackRange = 46;
    attackCooldown = 1.65;
    xpValue = 45 + wave * 8;
  }

  const eliteModifiers: EliteModifier[] = [];
  if (isElite) {
    maxLife *= 2.15;
    damage *= 1.32;
    armor *= 1.35;
    radius += 4;
    xpValue = Math.round(xpValue * 2.5);

    const modCount = wave >= 3 ? 2 : 1;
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
    enemy.facing = Math.atan2(dy, dx);

    const speedMult = enemy.chillTimer > 0 ? 0.55 : 1;
    let moveDirX = 0;
    let moveDirY = 0;

    if (enemy.kind === 'archer') {
      if (dist > enemy.attackRange * 0.92) {
        moveDirX = dx / dist;
        moveDirY = dy / dist;
      } else if (dist < 145) {
        // Kite away slightly when player gets too close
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

    const totalVx = enemy.vx + enemy.knockbackVx;
    const totalVy = enemy.vy + enemy.knockbackVy;

    // Exponentially decay knockback impulse
    const kbDecay = Math.exp(-14 * dt);
    enemy.knockbackVx *= kbDecay;
    enemy.knockbackVy *= kbDecay;
    if (Math.abs(enemy.knockbackVx) < 4) enemy.knockbackVx = 0;
    if (Math.abs(enemy.knockbackVy) < 4) enemy.knockbackVy = 0;

    const walkSpeed = Math.hypot(enemy.vx, enemy.vy);
    if (walkSpeed > 8) {
      enemy.walkPhase += dt * (walkSpeed / (enemy.kind === 'brute' ? 28 : 20));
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

    // Attack logic
    if (dist <= enemy.attackRange + player.radius && enemy.attackTimer <= 0) {
      enemy.attackTimer = enemy.attackCooldown;
      if (enemy.kind === 'archer') {
        const projSpeed = 310;
        state.projectiles.push({
          id: uid('eproj'),
          owner: 'enemy',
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
        damagePlayer(state, enemy.damage, enemy);
      }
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
      let hitEnemy = false;
      for (const enemy of [...enemies]) {
        if (Math.hypot(enemy.x - p.x, enemy.y - p.y) <= enemy.radius + p.radius) {
          hitEnemy = true;
          break;
        }
      }
      if (hitEnemy || hitObstacle || p.lifeTime >= p.maxLifeTime) {
        detonatePlayerProjectile(state, p);
        remove = true;
      }
    } else {
      if (Math.hypot(player.x - p.x, player.y - p.y) <= player.radius + p.radius) {
        damagePlayer(state, p.damage);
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
  spawnParticles(state, p.x, p.y, 22, '#ff9842', 220, 'spark');
  spawnParticles(state, p.x, p.y, 10, '#3a2d2b', 80, 'smoke');
  state.shakeIntensity = Math.max(state.shakeIntensity, p.isCrit ? 8.5 : 5.5);

  const fireballSkill = SKILLS.fireball;
  for (const enemy of [...state.enemies]) {
    const dx = enemy.x - p.x;
    const dy = enemy.y - p.y;
    if (Math.hypot(dx, dy) <= p.explosionRadius + enemy.radius) {
      const roll = calculateSkillDamage(state.player.stats, fireballSkill, enemy.armor);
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

  // Punchy directional knockback impulse + small immediate nudge
  const dist = Math.hypot(dirX, dirY) || 1;
  const nx = dirX / dist;
  const ny = dirY / dist;
  const weightResist = enemy.kind === 'brute' ? 0.45 : enemy.isElite ? 0.7 : 1.0;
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

  // Directional impact sparks / blood spray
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

  // Death shatter / dissolve burst & persistent blood splatter
  state.effects.push({
    id: uid('fx'),
    kind: 'deathBurst',
    x: enemy.x,
    y: enemy.y,
    angle: enemy.facing,
    radius: enemy.radius * 1.9,
    elapsed: 0,
    duration: 0.36,
    color: enemy.isElite ? '#ffd15c' : enemy.kind === 'archer' ? '#b88ae6' : '#a8262e',
  });
  addGroundDecal(state, 'blood', enemy.x, enemy.y, enemy.radius * 1.25, 18);
  spawnParticles(
    state,
    enemy.x,
    enemy.y,
    enemy.isElite ? 26 : 14,
    enemy.isElite ? '#ffcb47' : '#a8242c',
    185,
    'shard'
  );
  spawnParticles(state, enemy.x, enemy.y, 7, '#2a222b', 70, 'smoke');

  if (enemy.isElite) {
    state.shakeIntensity = Math.max(state.shakeIntensity, 8.5);
    triggerHitstop(state, 0.042);
  }

  // Refill flask charges every 2 kills (or on elite kill)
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

  // Grant XP & check level up
  grantXp(state, enemy.xpValue, enemy.x, enemy.y);

  // Loot drop: guaranteed on first kill & elites, 45% on normal monsters
  const shouldDrop = state.kills === 1 || enemy.isElite || Math.random() < 0.45;
  if (shouldDrop) {
    const item = generateLootItem({
      isElite: enemy.isElite,
      wave: state.wave,
      itemLevel: Math.max(1, state.wave),
    });
    dropItemAt(state, item, enemy.x, enemy.y);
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
    // Full restore on level up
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

function damagePlayer(state: GameState, rawEnemyDamage: number, attacker?: Enemy): void {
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
