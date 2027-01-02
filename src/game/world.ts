import type { Vec2, WorldMap } from './types';

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function circleIntersectsRect(
  cx: number,
  cy: number,
  radius: number,
  rect: { x: number; y: number; w: number; h: number }
): boolean {
  const nearestX = clamp(cx, rect.x, rect.x + rect.w);
  const nearestY = clamp(cy, rect.y, rect.y + rect.h);
  const dx = cx - nearestX;
  const dy = cy - nearestY;
  return dx * dx + dy * dy < radius * radius;
}

/**
 * Resolves circle collision against map perimeter walls and all solid obstacles.
 */
export function resolveWorldCollision(
  pos: Vec2,
  radius: number,
  world: WorldMap
): Vec2 {
  let x = clamp(
    pos.x,
    world.wallThickness + radius,
    world.width - world.wallThickness - radius
  );
  let y = clamp(
    pos.y,
    world.wallThickness + radius,
    world.height - world.wallThickness - radius
  );

  for (const obs of world.obstacles) {
    const nearestX = clamp(x, obs.x, obs.x + obs.w);
    const nearestY = clamp(y, obs.y, obs.y + obs.h);
    const dx = x - nearestX;
    const dy = y - nearestY;
    const distSq = dx * dx + dy * dy;

    if (distSq < radius * radius) {
      if (distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        const overlap = radius - dist;
        x += (dx / dist) * overlap;
        y += (dy / dist) * overlap;
      } else {
        // Center is inside obstacle: push out along nearest edge
        const leftPen = x - obs.x;
        const rightPen = obs.x + obs.w - x;
        const topPen = y - obs.y;
        const bottomPen = obs.y + obs.h - y;
        const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);
        if (minPen === leftPen) x = obs.x - radius;
        else if (minPen === rightPen) x = obs.x + obs.w + radius;
        else if (minPen === topPen) y = obs.y - radius;
        else y = obs.y + obs.h + radius;
      }
    }
  }

  x = clamp(
    x,
    world.wallThickness + radius,
    world.width - world.wallThickness - radius
  );
  y = clamp(
    y,
    world.wallThickness + radius,
    world.height - world.wallThickness - radius
  );

  return { x, y };
}

export function pointHitsObstacle(x: number, y: number, radius: number, world: WorldMap): boolean {
  if (
    x - radius < world.wallThickness ||
    x + radius > world.width - world.wallThickness ||
    y - radius < world.wallThickness ||
    y + radius > world.height - world.wallThickness
  ) {
    return true;
  }
  return world.obstacles.some((obs) => circleIntersectsRect(x, y, radius, obs));
}
