import { describe, expect, it } from 'vitest';
import {
  SKILLS,
  calculateArmorMitigation,
  calculateEnemyDamage,
  calculateSkillDamage,
  computeSkillMetrics,
} from '../src/game/combat';
import { computeEffectiveSkill, createEmptySkillLinks, createSupportGem, socketSupportGem } from '../src/game/gems';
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

  it('computes attack and spell skill metrics matching calculateSkillDamage', () => {
    const stats: CharacterStats = {
      ...BASE_STATS,
      attackDamage: 50,
      spellDamage: 80,
      critChance: 0.2,
      critMultiplier: 1.75,
    };
    const emptyLinks = createEmptySkillLinks();

    const cleaveEff = computeEffectiveSkill('cleave', emptyLinks, []);
    const cleaveMetrics = computeSkillMetrics(stats, cleaveEff);
    const cleaveMinRoll = calculateSkillDamage(stats, SKILLS.cleave, 0, () => 0);
    // Max non-crit variance (0.9 + 1.0 * 0.2 = 1.1) with non-crit roll (0.99 >= 0.2)
    let call = 0;
    const maxNonCritRng = () => {
      call += 1;
      return call === 1 ? 1.0 : 0.99;
    };
    const cleaveMaxRoll = calculateSkillDamage(stats, SKILLS.cleave, 0, maxNonCritRng);

    // Note: calculateSkillDamage with rng=0 also crits since 0 < 0.2; check non-crit min directly
    let callMin = 0;
    const minNonCritRng = () => {
      callMin += 1;
      return callMin === 1 ? 0 : 0.99;
    };
    const cleaveMinNonCrit = calculateSkillDamage(stats, SKILLS.cleave, 0, minNonCritRng);

    expect(cleaveMinRoll.isCrit).toBe(true);
    expect(cleaveMetrics.minHit).toBe(cleaveMinNonCrit.amount);
    expect(cleaveMetrics.maxHit).toBe(cleaveMaxRoll.amount);
    expect(cleaveMetrics.critChance).toBeCloseTo(0.2, 6);
    expect(cleaveMetrics.critMultiplier).toBeCloseTo(1.75, 6);

    const expectedAvg = 50 * SKILLS.cleave.damageMultiplier * (1 + 0.2 * (1.75 - 1));
    expect(cleaveMetrics.avgHit).toBeCloseTo(expectedAvg, 4);
    expect(cleaveMetrics.dps).toBeCloseTo(expectedAvg / SKILLS.cleave.cooldown, 4);

    // Spell skill scales with spellDamage, not attackDamage
    const fbEff = computeEffectiveSkill('fireball', emptyLinks, []);
    const fbMetrics = computeSkillMetrics(stats, fbEff);
    const expectedFbAvg = 80 * SKILLS.fireball.damageMultiplier * (1 + 0.2 * (1.75 - 1));
    expect(fbMetrics.avgHit).toBeCloseTo(expectedFbAvg, 4);
    expect(fbMetrics.dps).toBeCloseTo(expectedFbAvg / SKILLS.fireball.cooldown, 4);
    expect(fbMetrics.projectileCount).toBe(1);
  });

  it('caps effective crit chance at 95% and reports per-projectile DPS for LMP', () => {
    const highCritStats: CharacterStats = {
      ...BASE_STATS,
      spellDamage: 60,
      critChance: 0.9,
      critMultiplier: 2.0,
    };
    const links = createEmptySkillLinks();
    const critGem = createSupportGem('incCrit'); // +15% crit chance, +35% crit mult
    const lmpGem = createSupportGem('lmp'); // 3 projectiles, 0.78x dmg per projectile
    const owned = [critGem, lmpGem];
    socketSupportGem(links, owned, 'fireball', 0, critGem.id);
    socketSupportGem(links, owned, 'fireball', 1, lmpGem.id);

    const eff = computeEffectiveSkill('fireball', links, owned);
    const metrics = computeSkillMetrics(highCritStats, eff);

    expect(metrics.critChance).toBe(0.95);
    expect(metrics.critMultiplier).toBeCloseTo(2.35, 6);
    expect(metrics.projectileCount).toBe(3);

    const expectedPerProjAvg = 60 * eff.damageMultiplier * (1 + 0.95 * (2.35 - 1));
    expect(metrics.avgHit).toBeCloseTo(expectedPerProjAvg, 4);
    expect(metrics.dps).toBeCloseTo(expectedPerProjAvg / eff.cooldown, 4);
  });
});
