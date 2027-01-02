import type { CharacterStats, EffectiveSkillStats, SkillDefinition, SkillId } from './types';

export const SKILLS: Record<SkillId, SkillDefinition> = {
  cleave: {
    id: 'cleave',
    name: 'Cleave',
    hotkey: 'Q / LMB',
    description: 'Unleash a sweeping steel arc that slices all enemies in front of you.',
    manaCost: 0,
    cooldown: 0.42,
    damageType: 'attack',
    damageMultiplier: 1.15,
    range: 92,
    radius: 92,
    color: '#e6c280',
  },
  fireball: {
    id: 'fireball',
    name: 'Fireball',
    hotkey: 'RMB / 2',
    description: 'Hurl a volatile sphere of flame that detonates in a fiery blast on impact.',
    manaCost: 14,
    cooldown: 0.65,
    damageType: 'spell',
    damageMultiplier: 1.45,
    range: 520,
    radius: 78,
    color: '#ff6a2b',
  },
  frostNova: {
    id: 'frostNova',
    name: 'Frost Nova',
    hotkey: 'E',
    description: 'Release an expanding ring of rime that damages and chills nearby foes.',
    manaCost: 22,
    cooldown: 4.2,
    damageType: 'spell',
    damageMultiplier: 1.35,
    range: 165,
    radius: 165,
    color: '#6ad8ff',
  },
  flameDash: {
    id: 'flameDash',
    name: 'Flame Dash',
    hotkey: 'Space / R',
    description: 'Blink swiftly toward the cursor, leaving scorching embers and brief invulnerability.',
    manaCost: 10,
    cooldown: 2.6,
    damageType: 'spell',
    damageMultiplier: 0.85,
    range: 215,
    radius: 56,
    color: '#ff9447',
  },
};

export const SKILL_ORDER: SkillId[] = ['cleave', 'fireball', 'frostNova', 'flameDash'];

export interface DamageRollResult {
  amount: number;
  rawDamage: number;
  mitigatedFraction: number;
  isCrit: boolean;
}

/**
 * Path of Exile-inspired armor mitigation:
 * mitigation = armor / (armor + 5 * rawDamage), capped at 85%.
 */
export function calculateArmorMitigation(rawDamage: number, armor: number): number {
  if (armor <= 0 || rawDamage <= 0) return 0;
  const mitigation = armor / (armor + 5 * rawDamage);
  return Math.min(0.85, Math.max(0, mitigation));
}

export interface SkillDamageOverrides {
  damageMultiplier?: number;
  bonusCritChance?: number;
  bonusCritMultiplier?: number;
}

export interface SkillMetrics {
  minHit: number;
  maxHit: number;
  critChance: number;
  critMultiplier: number;
  avgHit: number;
  dps: number;
  projectileCount: number;
}

/**
 * Pure unmitigated skill damage and DPS preview matching calculateSkillDamage
 * (variance 0.9–1.1, crit chance capped at 95%).
 */
export function computeSkillMetrics(
  stats: CharacterStats,
  eff: EffectiveSkillStats
): SkillMetrics {
  const baseStat =
    eff.skill.damageType === 'attack' ? stats.attackDamage : stats.spellDamage;
  const nonCritAvg = baseStat * eff.damageMultiplier;
  const minHit = Math.max(1, Math.round(nonCritAvg * 0.9));
  const maxHit = Math.max(1, Math.round(nonCritAvg * 1.1));
  const critChance = Math.min(0.95, Math.max(0, stats.critChance + eff.bonusCritChance));
  const critMultiplier = stats.critMultiplier + eff.bonusCritMultiplier;
  const avgHit = nonCritAvg * (1 + critChance * (critMultiplier - 1));
  const dps = avgHit / Math.max(0.01, eff.cooldown);

  return {
    minHit,
    maxHit,
    critChance,
    critMultiplier,
    avgHit,
    dps,
    projectileCount: eff.projectileCount,
  };
}

export function calculateSkillDamage(
  attackerStats: CharacterStats,
  skill: SkillDefinition,
  targetArmor: number,
  rng: () => number = Math.random,
  overrides?: SkillDamageOverrides
): DamageRollResult {
  const baseStat =
    skill.damageType === 'attack'
      ? attackerStats.attackDamage
      : attackerStats.spellDamage;

  // Natural +/- 10% damage variance
  const variance = 0.9 + rng() * 0.2;
  const effCritChance = Math.min(0.95, attackerStats.critChance + (overrides?.bonusCritChance ?? 0));
  const effCritMult = attackerStats.critMultiplier + (overrides?.bonusCritMultiplier ?? 0);
  const effDamageMult = overrides?.damageMultiplier ?? skill.damageMultiplier;

  const isCrit = rng() < effCritChance;
  const critFactor = isCrit ? effCritMult : 1;

  const rawDamage = baseStat * effDamageMult * variance * critFactor;
  const mitigatedFraction = calculateArmorMitigation(rawDamage, targetArmor);
  const amount = Math.max(1, Math.round(rawDamage * (1 - mitigatedFraction)));

  return {
    amount,
    rawDamage,
    mitigatedFraction,
    isCrit,
  };
}

export function calculateEnemyDamage(
  enemyBaseDamage: number,
  playerArmor: number,
  rng: () => number = Math.random
): DamageRollResult {
  const variance = 0.92 + rng() * 0.16;
  const rawDamage = enemyBaseDamage * variance;
  const mitigatedFraction = calculateArmorMitigation(rawDamage, playerArmor);
  const amount = Math.max(1, Math.round(rawDamage * (1 - mitigatedFraction)));

  return {
    amount,
    rawDamage,
    mitigatedFraction,
    isCrit: false,
  };
}
