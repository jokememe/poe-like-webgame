import { describe, expect, it } from 'vitest';
import {
  calculateArmorMitigation,
  calculateEnemyDamage,
  calculateSkillDamage,
  SKILLS,
} from '../src/game/combat';
import { BASE_STATS } from '../src/game/stats';
import type { CharacterStats } from '../src/game/types';

describe('Combat & Damage Calculation', () => {
  it('computes armor mitigation monotonically and caps at 85%', () => {
    expect(calculateArmorMitigation(20, 0)).toBe(0);
    const low = calculateArmorMitigation(20, 50);
    const mid = calculateArmorMitigation(20, 200);
    const extreme = calculateArmorMitigation(20, 100000);

    expect(low).toBeGreaterThan(0);
    expect(mid).toBeGreaterThan(low);
    expect(extreme).toBe(0.85);
  });

  it('scales attack skills with attackDamage and spell skills with spellDamage', () => {
    const fixedRng = () => 0.5; // variance = 1.0, crit roll = 0.5 (no crit)
    const highAttackStats: CharacterStats = {
      ...BASE_STATS,
      attackDamage: 60,
      spellDamage: 15,
      critChance: 0.05,
    };

    const cleaveHit = calculateSkillDamage(highAttackStats, SKILLS.cleave, 0, fixedRng);
    const fireballHit = calculateSkillDamage(highAttackStats, SKILLS.fireball, 0, fixedRng);

    expect(cleaveHit.isCrit).toBe(false);
    expect(cleaveHit.amount).toBeGreaterThan(fireballHit.amount);
  });

  it('applies critical strike multiplier when crit roll succeeds', () => {
    const stats: CharacterStats = {
      ...BASE_STATS,
      spellDamage: 40,
      critChance: 0.5,
      critMultiplier: 2.0,
    };

    let call = 0;
    const critRng = () => {
      call += 1;
      return call === 1 ? 0.5 : 0.1; // variance = 1.0, crit roll = 0.1 < 0.5
    };
    let call2 = 0;
    const nonCritRng = () => {
      call2 += 1;
      return call2 === 1 ? 0.5 : 0.9; // variance = 1.0, crit roll = 0.9 >= 0.5
    };

    const crit = calculateSkillDamage(stats, SKILLS.fireball, 0, critRng);
    const normal = calculateSkillDamage(stats, SKILLS.fireball, 0, nonCritRng);

    expect(crit.isCrit).toBe(true);
    expect(normal.isCrit).toBe(false);
    expect(crit.amount).toBe(Math.round(normal.amount * 2));
  });

  it('mitigates enemy damage with player armor and floors damage at 1', () => {
    const fixedRng = () => 0.5;
    const unarmored = calculateEnemyDamage(25, 0, fixedRng);
    const armored = calculateEnemyDamage(25, 150, fixedRng);

    expect(armored.amount).toBeLessThan(unarmored.amount);
    expect(calculateEnemyDamage(1, 5000, fixedRng).amount).toBe(1);
  });
});
