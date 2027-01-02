import { describe, expect, it } from 'vitest';
import {
  createInitialGameState,
  damageEnemy,
  descendToNextFloor,
  type InputState,
  updateGameState,
} from '../src/game/engine';

function idleInput(x: number, y: number): InputState {
  return {
    moveX: 0,
    moveY: 0,
    cursorWorld: { x, y },
    mouseLeftHeld: false,
    mouseRightHeld: false,
    shiftHeld: false,
  };
}

describe('Telegraphed Dungeon Boss Fight & Floor Descent', () => {
  it('awakens Boss on approach, creates telegraphs that detonate, and transitions to Phase 2 below 50% HP', () => {
    const state = createInitialGameState(777);
    const boss = state.enemies.find((e) => e.isBoss);
    expect(boss).toBeDefined();
    if (!boss) throw new Error('Expected boss enemy to exist');
    expect(boss.bossPhase).toBe(1);
    expect(boss.bossAwakened).toBe(false);

    // Move player into Boss Chamber within aggro range
    state.player.x = boss.x - 160;
    state.player.y = boss.y;

    // Step simulation until Boss awakens and emits first telegraph (Crimson Slam)
    boss.bossAttackTimer = 0.05;
    updateGameState(state, 0.04, idleInput(boss.x, boss.y));
    updateGameState(state, 0.04, idleInput(boss.x, boss.y));

    expect(boss.bossAwakened).toBe(true);
    expect(state.bossTelegraphs.length).toBeGreaterThanOrEqual(1);
    const slam = state.bossTelegraphs[0];
    expect(slam.kind).toBe('slam');

    // Step until telegraph detonates and hits player standing in zone
    const lifeBefore = state.player.life;
    for (let i = 0; i < 30 && state.bossTelegraphs.length > 0; i++) {
      updateGameState(state, 0.05, idleInput(boss.x, boss.y));
    }
    expect(state.bossTelegraphs.length).toBe(0);
    expect(state.player.life).toBeLessThan(lifeBefore);

    // Drop boss below 50% HP -> transitions to Phase 2 and unlocks Ashen Nova (pattern 2)
    boss.life = Math.floor(boss.maxLife * 0.4);
    boss.bossPatternIndex = 2;
    boss.bossAttackTimer = 0.02;
    updateGameState(state, 0.04, idleInput(boss.x, boss.y));

    expect(boss.bossPhase).toBe(2);
    expect(state.bossTelegraphs.some((t) => t.kind === 'nova')).toBe(true);

    // Detonate Ashen Nova -> spawns 12 radial fire orbs
    for (let i = 0; i < 25 && state.bossTelegraphs.length > 0; i++) {
      updateGameState(state, 0.05, idleInput(boss.x, boss.y));
    }
    const enemyOrbs = state.projectiles.filter((p) => p.owner === 'enemy');
    expect(enemyOrbs.length).toBeGreaterThanOrEqual(10);
  });

  it('drops guaranteed Boss loot + Support Gem and spawns Descent Portal to Floor 2 on Boss kill', () => {
    const state = createInitialGameState(888);
    const boss = state.enemies.find((e) => e.isBoss);
    if (!boss) throw new Error('Expected boss enemy to exist');
    expect(state.portal).toBeNull();

    damageEnemy(state, boss, boss.maxLife + 500, true, 1, 0);

    expect(state.bossSlain).toBe(true);
    expect(state.groundLoot.length).toBeGreaterThanOrEqual(2);
    expect(state.groundGems.length).toBeGreaterThanOrEqual(1);
    expect(state.portal).not.toBeNull();
    expect(state.portal?.active).toBe(true);
    expect(state.portal?.targetFloor).toBe(2);

    // Descend to Floor 2
    expect(descendToNextFloor(state, 999)).toBe(true);
    expect(state.floor).toBe(2);
    expect(state.bossSlain).toBe(false);
    expect(state.portal).toBeNull();
    expect(state.enemies.some((e) => e.isBoss)).toBe(true);
  });
});
