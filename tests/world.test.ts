import { describe, expect, it } from 'vitest';
import { generateDungeon } from '../src/game/dungeon';
import type { WorldMap } from '../src/game/types';
import { createArenaWorld, pointHitsObstacle, resolveWorldCollision } from '../src/game/world';

describe('World Arena & Collision Resolution', () => {
  it('clamps entities inside arena perimeter walls', () => {
    const world = createArenaWorld();
    const radius = 17;

    const topLeft = resolveWorldCollision({ x: -100, y: -50 }, radius, world);
    expect(topLeft.x).toBe(world.wallThickness + radius);
    expect(topLeft.y).toBe(world.wallThickness + radius);

    const bottomRight = resolveWorldCollision(
      { x: world.width + 200, y: world.height + 200 },
      radius,
      world
    );
    expect(bottomRight.x).toBe(world.width - world.wallThickness - radius);
    expect(bottomRight.y).toBe(world.height - world.wallThickness - radius);
  });

  it('pushes entities out of solid obstacles', () => {
    const world = createArenaWorld();
    const pillar = world.obstacles[0];
    const radius = 16;

    const insideCenter = { x: pillar.x + pillar.w / 2, y: pillar.y + pillar.h / 2 };
    const resolved = resolveWorldCollision(insideCenter, radius, world);

    expect(pointHitsObstacle(resolved.x, resolved.y, radius - 0.5, world)).toBe(false);
  });

  it('matches linear obstacle collision for dungeon walls, pillars, altars, borders, and large radii', () => {
    const gen = generateDungeon(1, 1337);
    const gridWorld = gen.world;
    const linearWorld: WorldMap = {
      ...gridWorld,
      dungeon: undefined,
      nonWallObstacles: undefined,
    };

    // Test against non-wall obstacles (pillars and altars)
    const nonWalls = gridWorld.nonWallObstacles ?? [];
    expect(nonWalls.length).toBeGreaterThan(0);
    for (const obs of nonWalls) {
      const probes = [
        { x: obs.x - 10, y: obs.y + obs.h / 2 },
        { x: obs.x + obs.w / 2, y: obs.y - 10 },
        { x: obs.x + obs.w / 2, y: obs.y + obs.h / 2 },
      ];
      for (const p of probes) {
        expect(pointHitsObstacle(p.x, p.y, 16, gridWorld)).toBe(
          pointHitsObstacle(p.x, p.y, 16, linearWorld)
        );
        const gridRes = resolveWorldCollision(p, 16, gridWorld);
        const linearRes = resolveWorldCollision(p, 16, linearWorld);
        expect(gridRes.x).toBeCloseTo(linearRes.x, 4);
        expect(gridRes.y).toBeCloseTo(linearRes.y, 4);
      }
    }

    // Test entity larger than tileSize (64) near room walls and borders
    const largeRadius = gridWorld.tileSize + 18;
    const largePos = { x: gen.spawnPoint.x, y: gen.spawnPoint.y };
    expect(pointHitsObstacle(largePos.x, largePos.y, largeRadius, gridWorld)).toBe(
      pointHitsObstacle(largePos.x, largePos.y, largeRadius, linearWorld)
    );
    const borderResolved = resolveWorldCollision({ x: -20, y: -20 }, largeRadius, gridWorld);
    expect(borderResolved.x).toBeGreaterThanOrEqual(gridWorld.wallThickness + largeRadius);
    expect(borderResolved.y).toBeGreaterThanOrEqual(gridWorld.wallThickness + largeRadius);
  });

  it('falls back to scanning non-wall obstacles in world.obstacles when custom dungeon omits nonWallObstacles', () => {
    const gen = generateDungeon(1, 2026);
    const pillar = gen.world.obstacles.find((o) => o.kind === 'pillar')!;
    expect(pillar).toBeDefined();

    const customWorld: WorldMap = {
      ...gen.world,
      nonWallObstacles: undefined,
    };

    const probe = { x: pillar.x - 8, y: pillar.y + pillar.h / 2 };
    expect(pointHitsObstacle(probe.x, probe.y, 16, customWorld)).toBe(true);

    const resolved = resolveWorldCollision(probe, 16, customWorld);
    expect(resolved.x).toBeLessThanOrEqual(pillar.x - 16 + 0.01);
    expect(pointHitsObstacle(resolved.x, resolved.y, 15.5, customWorld)).toBe(false);
  });
});
