import type { Brazier, Obstacle, Vec2, WorldMap } from './types';

export function createArenaWorld(): WorldMap {
  const width = 2200;
  const height = 1600;
  const wallThickness = 48;

  const obstacles: Obstacle[] = [
    // Four grand inner sanctuary pillars surrounding the center
    { id: 'p_nw', x: 840, y: 560, w: 72, h: 72, kind: 'pillar' },
    { id: 'p_ne', x: 1288, y: 560, w: 72, h: 72, kind: 'pillar' },
    { id: 'p_sw', x: 840, y: 968, w: 72, h: 72, kind: 'pillar' },
    { id: 'p_se', x: 1288, y: 968, w: 72, h: 72, kind: 'pillar' },

    // Ruined crypt walls creating tactical kiting lanes
    { id: 'w_n', x: 990, y: 270, w: 220, h: 48, kind: 'wall' },
    { id: 'w_s', x: 990, y: 1282, w: 220, h: 48, kind: 'wall' },
    { id: 'w_w', x: 370, y: 690, w: 52, h: 220, kind: 'wall' },
    { id: 'w_e', x: 1778, y: 690, w: 52, h: 220, kind: 'wall' },

    // Corner sarcophagi / altars
    { id: 'a_nw', x: 460, y: 340, w: 120, h: 64, kind: 'altar' },
    { id: 'a_ne', x: 1620, y: 340, w: 120, h: 64, kind: 'altar' },
    { id: 'a_sw', x: 460, y: 1196, w: 120, h: 64, kind: 'altar' },
    { id: 'a_se', x: 1620, y: 1196, w: 120, h: 64, kind: 'altar' },
  ];

  const braziers: Brazier[] = [
    { x: 950, y: 680, phase: 0.2 },
    { x: 1250, y: 680, phase: 1.4 },
    { x: 950, y: 920, phase: 2.8 },
    { x: 1250, y: 920, phase: 4.1 },
    { x: 640, y: 480, phase: 0.7 },
    { x: 1560, y: 480, phase: 2.1 },
    { x: 640, y: 1120, phase: 3.5 },
    { x: 1560, y: 1120, phase: 5.0 },
  ];

  return {
    width,
    height,
    tileSize: 64,
    wallThickness,
    obstacles,
    braziers,
  };
}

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

let outX = 0;
let outY = 0;

function pushCircleOutOfRect(
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  radius: number,
  radiusSq: number
): void {
  const nearestX = clamp(outX, rx, rx + rw);
  const nearestY = clamp(outY, ry, ry + rh);
  const dx = outX - nearestX;
  const dy = outY - nearestY;
  const distSq = dx * dx + dy * dy;

  if (distSq < radiusSq) {
    if (distSq > 0.0001) {
      const dist = Math.sqrt(distSq);
      const overlap = radius - dist;
      outX += (dx / dist) * overlap;
      outY += (dy / dist) * overlap;
    } else {
      // Center is inside obstacle: push out along nearest edge
      const leftPen = outX - rx;
      const rightPen = rx + rw - outX;
      const topPen = outY - ry;
      const bottomPen = ry + rh - outY;
      const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);
      if (minPen === leftPen) outX = rx - radius;
      else if (minPen === rightPen) outX = rx + rw + radius;
      else if (minPen === topPen) outY = ry - radius;
      else outY = ry + rh + radius;
    }
  }
}

/**
 * Resolves circle collision against map perimeter walls and all solid obstacles.
 */
export function resolveWorldCollision(
  pos: Vec2,
  radius: number,
  world: WorldMap
): Vec2 {
  outX = clamp(
    pos.x,
    world.wallThickness + radius,
    world.width - world.wallThickness - radius
  );
  outY = clamp(
    pos.y,
    world.wallThickness + radius,
    world.height - world.wallThickness - radius
  );

  const radiusSq = radius * radius;
  const dungeon = world.dungeon;

  if (dungeon) {
    const { cols, rows, grid } = dungeon;
    const tileSize = world.tileSize;
    const minTx = Math.max(0, Math.floor((outX - radius) / tileSize));
    const maxTx = Math.min(cols - 1, Math.floor((outX + radius) / tileSize));
    const minTy = Math.max(0, Math.floor((outY - radius) / tileSize));
    const maxTy = Math.min(rows - 1, Math.floor((outY + radius) / tileSize));

    for (let ty = minTy; ty <= maxTy; ty++) {
      const rowOffset = ty * cols;
      const rectY = ty * tileSize;
      for (let tx = minTx; tx <= maxTx; tx++) {
        if (grid[rowOffset + tx] !== 0) continue;
        pushCircleOutOfRect(tx * tileSize, rectY, tileSize, tileSize, radius, radiusSq);
      }
    }

    const nonWalls = world.nonWallObstacles;
    if (nonWalls) {
      for (let i = 0; i < nonWalls.length; i++) {
        const obs = nonWalls[i];
        pushCircleOutOfRect(obs.x, obs.y, obs.w, obs.h, radius, radiusSq);
      }
    } else {
      for (let i = 0; i < world.obstacles.length; i++) {
        const obs = world.obstacles[i];
        if (obs.kind === 'wall') continue;
        pushCircleOutOfRect(obs.x, obs.y, obs.w, obs.h, radius, radiusSq);
      }
    }
  } else {
    for (let i = 0; i < world.obstacles.length; i++) {
      const obs = world.obstacles[i];
      pushCircleOutOfRect(obs.x, obs.y, obs.w, obs.h, radius, radiusSq);
    }
  }

  const x = clamp(
    outX,
    world.wallThickness + radius,
    world.width - world.wallThickness - radius
  );
  const y = clamp(
    outY,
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

  const dungeon = world.dungeon;
  if (dungeon) {
    const { cols, rows, grid } = dungeon;
    const tileSize = world.tileSize;
    const radiusSq = radius * radius;
    const minTx = Math.max(0, Math.floor((x - radius) / tileSize));
    const maxTx = Math.min(cols - 1, Math.floor((x + radius) / tileSize));
    const minTy = Math.max(0, Math.floor((y - radius) / tileSize));
    const maxTy = Math.min(rows - 1, Math.floor((y + radius) / tileSize));

    for (let ty = minTy; ty <= maxTy; ty++) {
      const rowOffset = ty * cols;
      const rectY = ty * tileSize;
      for (let tx = minTx; tx <= maxTx; tx++) {
        if (grid[rowOffset + tx] !== 0) continue;
        const rectX = tx * tileSize;
        const nearestX = clamp(x, rectX, rectX + tileSize);
        const nearestY = clamp(y, rectY, rectY + tileSize);
        const dx = x - nearestX;
        const dy = y - nearestY;
        if (dx * dx + dy * dy < radiusSq) {
          return true;
        }
      }
    }

    const nonWalls = world.nonWallObstacles;
    if (nonWalls) {
      for (let i = 0; i < nonWalls.length; i++) {
        if (circleIntersectsRect(x, y, radius, nonWalls[i])) return true;
      }
    } else {
      for (let i = 0; i < world.obstacles.length; i++) {
        const obs = world.obstacles[i];
        if (obs.kind !== 'wall' && circleIntersectsRect(x, y, radius, obs)) return true;
      }
    }
    return false;
  }

  return world.obstacles.some((obs) => circleIntersectsRect(x, y, radius, obs));
}
