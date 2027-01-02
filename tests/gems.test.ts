import { describe, expect, it } from 'vitest';
import { SKILLS, computeSkillMetrics } from '../src/game/combat';
import {
  castSkill,
  createInitialGameState,
  previewSkillWithSocketedGem,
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
    const lmpGem = state.player.supportGems.find((g) => g.kind === 'lmp')!;
    expect(lmpGem).toBeDefined();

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

  it('previews empty socket insertion, filled socket replacement, shrine buffs, and incompatibility without mutating state', () => {
    const state = createInitialGameState(54321);
    const lmpGem = state.player.supportGems.find((g) => g.kind === 'lmp')!;
    const critGem = state.player.supportGems.find((g) => g.kind === 'incCrit')!;
    const brutGem = createSupportGem('brutality');
    const echoGem = createSupportGem('spellEcho');
    state.player.supportGems.push(brutGem, echoGem);

    // Socket LMP into Fireball socket 0
    expect(socketGemInSkill(state, 'fireball', 0, lmpGem.id).ok).toBe(true);

    // Activate Frenzy & Brutality shrine buffs to verify preview reflects active buffs
    state.player.activeBuffs.push(
      { id: 'buff_frenzy', kind: 'frenzy', name: 'Frenzy', remaining: 10, duration: 10 },
      { id: 'buff_brutality', kind: 'brutality', name: 'Brutality', remaining: 10, duration: 10 }
    );

    const linksSnapshot = JSON.stringify(state.player.skillLinks);
    const gemsSnapshot = JSON.stringify(state.player.supportGems);

    // 1. Empty socket insertion preview (Brutality into Fireball socket 1)
    const addPreview = previewSkillWithSocketedGem(state, 'fireball', 1, brutGem.id);
    expect(addPreview.ok).toBe(true);
    expect(addPreview.replacedGem).toBeNull();
    expect(addPreview.before).toBeDefined();
    expect(addPreview.after).toBeDefined();

    const beforeMetrics = computeSkillMetrics(state.player.stats, addPreview.before!);
    const afterMetrics = computeSkillMetrics(state.player.stats, addPreview.after!);
    expect(afterMetrics.dps).toBeGreaterThan(beforeMetrics.dps);
    expect(addPreview.after!.manaCost).toBeGreaterThan(addPreview.before!.manaCost);
    expect(addPreview.after!.radius).toBeLessThan(addPreview.before!.radius);
    // Verify Frenzy shrine cooldown reduction is reflected in both before & after
    expect(addPreview.before!.cooldown).toBeCloseTo(Number((SKILLS.fireball.cooldown * 0.78).toFixed(2)), 2);

    // 2. Filled socket replacement preview (Replace LMP in Fireball socket 0 with Crit)
    const replacePreview = previewSkillWithSocketedGem(state, 'fireball', 0, critGem.id);
    expect(replacePreview.ok).toBe(true);
    expect(replacePreview.replacedGem?.id).toBe(lmpGem.id);
    expect(replacePreview.before!.projectileCount).toBe(3);
    expect(replacePreview.after!.projectileCount).toBe(1);
    expect(replacePreview.after!.bonusCritChance).toBeCloseTo(0.15, 4);

    // 3. Incompatible socket preview (LMP onto Cleave)
    const incompatPreview = previewSkillWithSocketedGem(state, 'cleave', 0, lmpGem.id);
    expect(incompatPreview.ok).toBe(false);
    expect(incompatPreview.reason).toContain('cannot support');

    // 4. Duplicate gem kind preview (another LMP onto Fireball socket 1)
    const lmpGem2 = createSupportGem('lmp');
    state.player.supportGems.push(lmpGem2);
    const dupPreview = previewSkillWithSocketedGem(state, 'fireball', 1, lmpGem2.id);
    expect(dupPreview.ok).toBe(false);
    expect(dupPreview.reason).toContain('already linked');
    state.player.supportGems.pop();

    // 5. Verify state was never mutated by previews
    expect(JSON.stringify(state.player.skillLinks)).toBe(linksSnapshot);
    expect(JSON.stringify(state.player.supportGems)).toBe(gemsSnapshot);
  });
});
