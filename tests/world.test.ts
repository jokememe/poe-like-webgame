import { describe, expect, it } from 'vitest';
import type { WorldMap } from '../src/game/types';
import { pointHitsObstacle, resolveWorldCollision } from '../src/game/world';

function createTestWorld(): WorldMap {
  return {
    width: 1200,
    height: 900,
    tileSize: 64,
    wallThickness: 48,
    obstacles: [
      { id: 'pillar_1', x: 520, y: 380, w: 72, h: 72, kind: 'pillar' },
    ],
    braziers: [],
  };
}

describe('World Arena & Collision Resolution', () => {
  it('clamps entities inside arena perimeter walls', () => {
    const world = createTestWorld();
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
    const world = createTestWorld();
    const pillar = world.obstacles[0];
    const radius = 16;

    const insideCenter = { x: pillar.x + pillar.w / 2, y: pillar.y + pillar.h / 2 };
    const resolved = resolveWorldCollision(insideCenter, radius, world);

    expect(pointHitsObstacle(resolved.x, resolved.y, radius - 0.5, world)).toBe(false);
  });
});
