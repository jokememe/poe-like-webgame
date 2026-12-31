import { describe, expect, it } from 'vitest';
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
});
