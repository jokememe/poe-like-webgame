import { describe, expect, it } from 'vitest';
import { SKILLS } from '../src/game/combat';
import {
  castSkill,
  createInitialGameState,
  socketGemInSkill,
  unsocketGemFromSkill,
} from '../src/game/engine';
import {
  computeEffectiveSkill,
  createEmptySkillLinks,
  createSupportGem,
  isSupportGemCompatible,
  socketSupportGem,
} from '../src/game/gems';

describe('PoE-Style Skill & Support Gem Linking System', () => {
  it('enforces tag compatibility (LMP/Chain only support projectile skills)', () => {
    expect(isSupportGemCompatible('fireball', 'lmp')).toBe(true);
    expect(isSupportGemCompatible('fireball', 'chain')).toBe(true);
    expect(isSupportGemCompatible('cleave', 'lmp')).toBe(false);
    expect(isSupportGemCompatible('frostNova', 'chain')).toBe(false);

    // Universal & AoE gems work across all 4 skills
    expect(isSupportGemCompatible('cleave', 'incAoe')).toBe(true);
    expect(isSupportGemCompatible('frostNova', 'incAoe')).toBe(true);
    expect(isSupportGemCompatible('flameDash', 'spellEcho')).toBe(true);
    expect(isSupportGemCompatible('cleave', 'brutality')).toBe(true);
  });

  it('computes mana multiplier, LMP projectile fan count, AoE scaling, cooldown reduction, and crit bonuses', () => {
    const links = createEmptySkillLinks();
    const lmp = createSupportGem('lmp');
    const aoe = createSupportGem('incAoe');
    const echo = createSupportGem('spellEcho');
    const crit = createSupportGem('incCrit');
    const brut = createSupportGem('brutality');
    const owned = [lmp, aoe, echo, crit, brut];

    expect(socketSupportGem(links, owned, 'fireball', 0, lmp.id).ok).toBe(true);
    expect(socketSupportGem(links, owned, 'fireball', 1, aoe.id).ok).toBe(true);
    expect(socketSupportGem(links, owned, 'fireball', 2, echo.id).ok).toBe(true);

    const fbEff = computeEffectiveSkill('fireball', links, owned);
    expect(fbEff.projectileCount).toBe(3);
    expect(fbEff.radius).toBe(Math.round(SKILLS.fireball.radius * 1.35));
    expect(fbEff.cooldown).toBeCloseTo(SKILLS.fireball.cooldown * 0.75, 2);
    expect(fbEff.manaCost).toBeGreaterThan(SKILLS.fireball.manaCost);

    // Crit + Brutality on Frost Nova
    expect(socketSupportGem(links, owned, 'frostNova', 0, crit.id).ok).toBe(true);
    expect(socketSupportGem(links, owned, 'frostNova', 1, brut.id).ok).toBe(true);
    const fnEff = computeEffectiveSkill('frostNova', links, owned);
    expect(fnEff.bonusCritChance).toBeCloseTo(0.15, 4);
    expect(fnEff.bonusCritMultiplier).toBeCloseTo(0.35, 4);
    expect(fnEff.damageMultiplier).toBeGreaterThan(SKILLS.frostNova.damageMultiplier);
    expect(fnEff.radius).toBeLessThan(SKILLS.frostNova.radius);
  });

  it('spawns 3 fanned Fireball projectiles when LMP is linked in live gameplay', () => {
    const state = createInitialGameState(12345);
    const lmpGem = state.player.supportGems.find((g) => g.kind === 'lmp');
    expect(lmpGem).toBeDefined();
    if (!lmpGem) throw new Error('Expected LMP support gem to exist');

    // Socket LMP into Fireball socket 0
    const res = socketGemInSkill(state, 'fireball', 0, lmpGem.id);
    expect(res.ok).toBe(true);

    const castOk = castSkill(state, 'fireball', {
      x: state.player.x + 220,
      y: state.player.y,
    });
    expect(castOk).toBe(true);
    expect(state.projectiles.length).toBe(3);

    // Unsocket LMP and verify Fireball returns to 1 projectile
    expect(unsocketGemFromSkill(state, 'fireball', 0)).toBe(true);
    state.projectiles = [];
    state.player.skillCooldowns.fireball = 0;
    state.player.mana = state.player.stats.maxMana;
    expect(castSkill(state, 'fireball', { x: state.player.x + 220, y: state.player.y })).toBe(true);
    expect(state.projectiles.length).toBe(1);
  });
});
