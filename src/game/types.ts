export interface Vec2 {
  x: number;
  y: number;
}

export type StatKey =
  | 'maxLife'
  | 'maxMana'
  | 'lifeRegen'
  | 'manaRegen'
  | 'attackDamage'
  | 'spellDamage'
  | 'critChance'
  | 'critMultiplier'
  | 'moveSpeed'
  | 'armor';

export type ModifierType = 'flat' | 'percent';

export interface StatModifier {
  stat: StatKey;
  type: ModifierType;
  value: number;
}

export interface CharacterStats {
  maxLife: number;
  maxMana: number;
  lifeRegen: number;
  manaRegen: number;
  attackDamage: number;
  spellDamage: number;
  critChance: number; // 0 to 0.95 (e.g. 0.12 = 12%)
  critMultiplier: number; // e.g. 1.6 = 160%
  moveSpeed: number; // pixels per second
  armor: number;
}

export type ItemRarity = 'normal' | 'magic' | 'rare';

export type EquipmentSlot = 'weapon' | 'armor' | 'ring' | 'amulet';

export interface ItemAffix {
  id: string;
  label: string;
  modifier: StatModifier;
}

export interface Item {
  id: string;
  name: string;
  baseType: string;
  slot: EquipmentSlot;
  rarity: ItemRarity;
  itemLevel: number;
  implicit?: ItemAffix;
  affixes: ItemAffix[];
}

export type EquipmentMap = Record<EquipmentSlot, Item | null>;

export type PassiveNodeTier = 'origin' | 'small' | 'notable' | 'keystone';

export type PassiveBranch = 'origin' | 'might' | 'precision' | 'arcana';

export interface PassiveNode {
  id: string;
  name: string;
  tier: PassiveNodeTier;
  branch: PassiveBranch;
  x: number;
  y: number;
  description: string;
  modifiers: StatModifier[];
  neighbors: string[];
}

export type SkillId = 'cleave' | 'fireball' | 'frostNova' | 'flameDash';

export interface SkillDefinition {
  id: SkillId;
  name: string;
  hotkey: string;
  description: string;
  manaCost: number;
  cooldown: number;
  damageType: 'attack' | 'spell';
  damageMultiplier: number;
  range: number;
  radius: number;
  color: string;
}

export type EnemyKind = 'thrall' | 'archer' | 'brute';

export type EliteModifier = 'hasted' | 'armored' | 'deadly' | 'vampiric';

export interface Enemy {
  id: string;
  kind: EnemyKind;
  name: string;
  isElite: boolean;
  eliteModifiers: EliteModifier[];
  x: number;
  y: number;
  vx: number;
  vy: number;
  knockbackVx: number;
  knockbackVy: number;
  walkPhase: number;
  radius: number;
  life: number;
  maxLife: number;
  damage: number;
  armor: number;
  moveSpeed: number;
  attackRange: number;
  attackCooldown: number;
  attackTimer: number;
  xpValue: number;
  hitFlashTimer: number;
  chillTimer: number;
  facing: number;
}

export interface Projectile {
  id: string;
  owner: 'player' | 'enemy';
  skillId?: SkillId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  lifeTime: number;
  maxLifeTime: number;
  damage: number;
  isCrit: boolean;
  explosionRadius: number;
  color: string;
  trailColor: string;
}

export interface VisualEffect {
  id: string;
  kind:
    | 'cleave'
    | 'explosion'
    | 'frostNova'
    | 'dashTrail'
    | 'levelUp'
    | 'flask'
    | 'deathBurst';
  x: number;
  y: number;
  angle: number;
  radius: number;
  elapsed: number;
  duration: number;
  color: string;
}

export type GroundDecalKind = 'blood' | 'scorch' | 'frost';

export interface GroundDecal {
  id: string;
  kind: GroundDecalKind;
  x: number;
  y: number;
  radius: number;
  rotation: number;
  seed: number;
  elapsed: number;
  duration: number;
}

export type SoundEvent =
  | { kind: 'cleave' }
  | { kind: 'fireballCast' }
  | { kind: 'fireballExplode'; isCrit: boolean }
  | { kind: 'frostNova' }
  | { kind: 'flameDash' }
  | { kind: 'enemyHit' }
  | { kind: 'enemyCrit' }
  | { kind: 'enemyKill'; isElite: boolean }
  | { kind: 'lootDrop'; rarity: ItemRarity }
  | { kind: 'levelUp' }
  | { kind: 'flask' }
  | { kind: 'uiClick' };

export interface BufferedSkill {
  skillId: SkillId;
  targetWorld: Vec2;
  timer: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  elapsed: number;
  duration: number;
  color: string;
  shape?: 'circle' | 'spark' | 'shard' | 'smoke';
  drag?: number;
}

export interface FloatingText {
  id: string;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  elapsed: number;
  duration: number;
}

export interface GroundLoot {
  id: string;
  item: Item;
  x: number;
  y: number;
  dropTime: number;
  // Updated each frame by renderer for crisp click hit-testing
  screenBounds?: { x: number; y: number; w: number; h: number };
}

export interface FlaskState {
  charges: number;
  maxCharges: number;
  restoreAmount: number;
  cooldown: number;
  cooldownTimer: number;
}

export interface Obstacle {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'pillar' | 'wall' | 'altar';
}

export interface Brazier {
  x: number;
  y: number;
  phase: number;
}

export interface WorldMap {
  width: number;
  height: number;
  tileSize: number;
  wallThickness: number;
  obstacles: Obstacle[];
  braziers: Brazier[];
}

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  walkPhase: number;
  attackAnimTimer: number;
  attackAnimDuration: number;
  attackAnimKind: 'cleave' | 'cast' | 'dash' | null;
  radius: number;
  facing: number;
  life: number;
  mana: number;
  level: number;
  xp: number;
  xpToNext: number;
  passivePoints: number;
  allocatedPassives: string[];
  equipment: EquipmentMap;
  inventory: Item[];
  stats: CharacterStats;
  skillCooldowns: Record<SkillId, number>;
  bufferedSkill: BufferedSkill | null;
  lifeFlask: FlaskState;
  manaFlask: FlaskState;
  hitFlashTimer: number;
  invulnTimer: number;
  moveTarget: Vec2 | null;
  pendingLootId: string | null;
  dead: boolean;
}

export interface GameState {
  time: number;
  paused: boolean;
  hitstopTimer: number;
  wave: number;
  waveState: 'active' | 'intermission';
  waveTimer: number;
  enemiesToSpawn: number;
  spawnTimer: number;
  kills: number;
  waveBannerText: string;
  waveBannerTimer: number;
  camera: Vec2;
  shakeIntensity: number;
  player: PlayerState;
  enemies: Enemy[];
  projectiles: Projectile[];
  effects: VisualEffect[];
  decals: GroundDecal[];
  particles: Particle[];
  floatingTexts: FloatingText[];
  groundLoot: GroundLoot[];
  soundEvents: SoundEvent[];
  hoveredEnemyId: string | null;
  hoveredLootId: string | null;
  world: WorldMap;
}
