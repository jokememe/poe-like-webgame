import { describe, expect, it, vi } from 'vitest';
import { SoundEngine } from '../src/audio/sfx';
import * as worldModule from '../src/game/world';
import {
  MAX_GROUND_DECALS,
  SKILL_BUFFER_WINDOW,
  addGroundDecal,
  castSkill,
  createInitialGameState,
  damageEnemy,
  drainSoundEvents,
  triggerHitstop,
  updateGameState,
  type InputState,
} from '../src/game/engine';

function idleInput(cursorX = 1200, cursorY = 800): InputState {
  return {
    moveX: 0,
    moveY: 0,
    cursorWorld: { x: cursorX, y: cursorY },
    mouseLeftHeld: false,
    mouseRightHeld: false,
    shiftHeld: false,
  };
}

describe('Combat Game Feel, Decals & Audio Polish', () => {
  it('applies directional knockback impulse and decays smoothly while respecting world bounds', () => {
    const state = createInitialGameState();
    const enemy = state.enemies[0];
    enemy.x = state.player.x + 120;
    enemy.y = state.player.y;
    enemy.life = 500;
    enemy.maxLife = 500;

    const startX = enemy.x;
    damageEnemy(state, enemy, 20, false, 1, 0, 1.2);

    expect(enemy.knockbackVx).toBeGreaterThan(100);
    expect(enemy.x).toBeGreaterThan(startX);

    // Advance simulation frames so knockback pushes enemy further and decays
    const beforeStepX = enemy.x;
    updateGameState(state, 0.04, idleInput());
    expect(enemy.x).toBeGreaterThan(beforeStepX);
    expect(enemy.knockbackVx).toBeLessThan(240 * 1.2);
  });

  it('skips collision resolution for stationary unaggroed enemies while still resolving knocked-back unaggroed enemies', () => {
    const state = createInitialGameState(1337);
    const dungeon = state.world.dungeon!;
    const bossRoom = dungeon.rooms[dungeon.bossRoomId];

    // Keep only far-away unaggroed enemies at full HP with zero velocity/knockback
    state.enemies = state.enemies.filter(
      (e) => Math.hypot(e.x - state.player.x, e.y - state.player.y) > 700
    );
    expect(state.enemies.length).toBeGreaterThan(0);
    for (const e of state.enemies) {
      e.vx = 0;
      e.vy = 0;
      e.knockbackVx = 0;
      e.knockbackVy = 0;
      e.life = e.maxLife;
      if (e.isBoss) e.bossAwakened = false;
    }

    const spy = vi.spyOn(worldModule, 'resolveWorldCollision');
    try {
      updateGameState(state, 1 / 60, idleInput(state.player.x, state.player.y));
      // Only player movement calls resolveWorldCollision; none of the stationary unaggroed enemies do
      expect(spy).toHaveBeenCalledTimes(1);

      // Now give one unaggroed enemy knockback toward the boss room's left wall
      spy.mockClear();
      const kbEnemy = state.enemies[0];
      const leftWallX = bossRoom.tx * state.world.tileSize;
      kbEnemy.x = leftWallX + kbEnemy.radius + 8;
      kbEnemy.y = bossRoom.cy;
      kbEnemy.knockbackVx = -600;
      kbEnemy.knockbackVy = 0;

      updateGameState(state, 0.04, idleInput(state.player.x, state.player.y));

      // Player + the single knocked-back unaggroed enemy should resolve collision
      expect(spy).toHaveBeenCalledTimes(2);
      // Knockback should decay and wall collision should clamp enemy out of the solid wall tile
      expect(Math.abs(kbEnemy.knockbackVx)).toBeLessThan(600);
      expect(kbEnemy.x).toBeGreaterThanOrEqual(leftWallX + kbEnemy.radius - 0.01);
    } finally {
      spy.mockRestore();
    }
  });

  it('triggers bounded hitstop on crits and pauses simulation briefly before resuming', () => {
    const state = createInitialGameState();
    const enemy = state.enemies[0];
    enemy.life = 500;
    enemy.maxLife = 500;

    damageEnemy(state, enemy, 45, true, 1, 0);
    expect(state.hitstopTimer).toBeGreaterThan(0);
    expect(state.hitstopTimer).toBeLessThanOrEqual(0.045);

    const frozenTime = state.time;
    updateGameState(state, 0.016, idleInput());
    expect(state.time).toBe(frozenTime);

    // After hitstop elapses, simulation resumes normally
    triggerHitstop(state, 0.01);
    updateGameState(state, 0.05, idleInput());
    updateGameState(state, 0.02, idleInput());
    expect(state.time).toBeGreaterThan(frozenTime);
  });

  it('buffers skill inputs pressed just before cooldown ends and fires automatically', () => {
    const state = createInitialGameState();
    const target = { x: state.player.x + 100, y: state.player.y };

    // Cast cleave once -> now on cooldown
    expect(castSkill(state, 'cleave', target)).toBe(true);
    expect(state.player.skillCooldowns.cleave).toBeGreaterThan(0);

    // Set remaining cooldown to 50ms (within 120ms buffer window)
    state.player.skillCooldowns.cleave = 0.05;
    expect(castSkill(state, 'cleave', target)).toBe(false);
    expect(state.player.bufferedSkill).not.toBeNull();
    expect(state.player.bufferedSkill?.skillId).toBe('cleave');
    expect(state.player.bufferedSkill?.timer).toBeCloseTo(SKILL_BUFFER_WINDOW, 4);

    // Step forward 60ms -> cooldown reaches 0 and buffered Cleave fires automatically
    updateGameState(state, 0.03, idleInput(target.x, target.y));
    updateGameState(state, 0.03, idleInput(target.x, target.y));

    expect(state.player.bufferedSkill).toBeNull();
    expect(state.player.skillCooldowns.cleave).toBeGreaterThan(0.3);
  });

  it('manages ground decal creation, expiration, and maximum cap', () => {
    const state = createInitialGameState();
    expect(state.decals.length).toBe(0);

    // Frost Nova spawns a frost rime decal
    castSkill(state, 'frostNova', { x: state.player.x + 50, y: state.player.y });
    expect(state.decals.some((d) => d.kind === 'frost')).toBe(true);

    // Add a short-lived decal and confirm it expires cleanly
    // Clear any hitstop triggered if Frost Nova happened to crit a nearby entrance enemy
    state.hitstopTimer = 0;
    addGroundDecal(state, 'scorch', 1100, 800, 30, 0.08);
    const beforeCount = state.decals.length;
    updateGameState(state, 0.05, idleInput());
    updateGameState(state, 0.05, idleInput());
    expect(state.decals.length).toBe(beforeCount - 1);

    // Enforce MAX_GROUND_DECALS cap
    for (let i = 0; i < MAX_GROUND_DECALS + 15; i++) {
      addGroundDecal(state, 'blood', 1100 + i, 800, 12, 10);
    }
    expect(state.decals.length).toBe(MAX_GROUND_DECALS);
  });

  it('emits sound events from gameplay and safely no-ops SoundEngine in non-audio environments', () => {
    const state = createInitialGameState();
    castSkill(state, 'cleave', { x: state.player.x + 80, y: state.player.y });
    castSkill(state, 'flameDash', { x: state.player.x + 160, y: state.player.y });

    const events = drainSoundEvents(state);
    expect(events.some((e) => e.kind === 'cleave')).toBe(true);
    expect(events.some((e) => e.kind === 'flameDash')).toBe(true);
    expect(drainSoundEvents(state).length).toBe(0);

    const sfx = new SoundEngine();
    expect(sfx.isMuted()).toBe(false);
    expect(() => sfx.unlock()).not.toThrow();
    expect(() => sfx.playAll(events)).not.toThrow();
    expect(() => sfx.play({ kind: 'lootDrop', rarity: 'rare' })).not.toThrow();

    expect(sfx.toggleMute()).toBe(true);
    expect(sfx.isMuted()).toBe(true);
    expect(() => sfx.play({ kind: 'levelUp' })).not.toThrow();
    sfx.setMuted(false);
    expect(sfx.isMuted()).toBe(false);
  });
});
