import { describe, expect, it } from 'vitest';
import {
  generateDungeon,
  getFogStateAtWorld,
  updateFogOfWar,
} from '../src/game/dungeon';
import { pointHitsObstacle, resolveWorldCollision } from '../src/game/world';

describe('Procedural Multi-Room Dungeon & Fog of War', () => {
  it('generates 6-8 interconnected rooms with a walkable path from Entrance to Boss Chamber', () => {
    const gen = generateDungeon(1, 1337);
    const dungeon = gen.world.dungeon!;
    expect(dungeon).toBeDefined();
    expect(dungeon.rooms.length).toBeGreaterThanOrEqual(6);
    expect(dungeon.rooms.length).toBeLessThanOrEqual(8);

    const entrance = dungeon.rooms[dungeon.entranceRoomId];
    const boss = dungeon.rooms[dungeon.bossRoomId];
    expect(entrance.kind).toBe('entrance');
    expect(boss.kind).toBe('boss');

    // Verify tile-level BFS walkability from Entrance center to Boss center
    const { cols, rows, grid } = dungeon;
    const startTx = Math.floor(gen.spawnPoint.x / gen.world.tileSize);
    const startTy = Math.floor(gen.spawnPoint.y / gen.world.tileSize);
    const goalTx = Math.floor(gen.bossSpawnPoint.x / gen.world.tileSize);
    const goalTy = Math.floor(gen.bossSpawnPoint.y / gen.world.tileSize);

    expect(grid[startTy * cols + startTx]).toBe(1);
    expect(grid[goalTy * cols + goalTx]).toBe(1);

    const visited = new Uint8Array(cols * rows);
    const queue: Array<[number, number]> = [[startTx, startTy]];
    visited[startTy * cols + startTx] = 1;
    let reachedBoss = false;

    while (queue.length > 0) {
      const [cx, cy] = queue.shift()!;
      if (cx === goalTx && cy === goalTy) {
        reachedBoss = true;
        break;
      }
      const dirs: Array<[number, number]> = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      for (const [dx, dy] of dirs) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
        const idx = ny * cols + nx;
        if (!visited[idx] && grid[idx] === 1) {
          visited[idx] = 1;
          queue.push([nx, ny]);
        }
      }
    }

    expect(reachedBoss).toBe(true);
    expect(gen.destructibles.length).toBeGreaterThan(0);
    expect(gen.shrines.length).toBeGreaterThanOrEqual(1);
    expect(gen.chests.length).toBeGreaterThanOrEqual(1);
  });

  it('builds solid wall obstacles that prevent walking into void tiles', () => {
    const gen = generateDungeon(1, 4242);
    expect(gen.world.obstacles.length).toBeGreaterThan(10);

    // Spawn point should be clear of obstacles
    expect(pointHitsObstacle(gen.spawnPoint.x, gen.spawnPoint.y, 17, gen.world)).toBe(false);

    // Pushing from inside a wall obstacle resolves outside
    const wall = gen.world.obstacles.find((o) => o.kind === 'wall')!;
    const resolved = resolveWorldCollision(
      { x: wall.x + wall.w / 2, y: wall.y + wall.h / 2 },
      16,
      gen.world
    );
    expect(resolved.x !== wall.x + wall.w / 2 || resolved.y !== wall.y + wall.h / 2).toBe(true);
  });

  it('populates nonWallObstacles with only non-wall props and matches world.obstacles for collision queries', () => {
    const gen = generateDungeon(1, 4242);
    const { world } = gen;
    const expectedNonWalls = world.obstacles.filter((o) => o.kind !== 'wall');

    expect(world.nonWallObstacles).toBeDefined();
    expect(world.nonWallObstacles!.length).toBe(expectedNonWalls.length);
    expect(world.nonWallObstacles!.every((o) => o.kind !== 'wall')).toBe(true);
    expect(world.obstacles.some((o) => o.kind === 'wall')).toBe(true);

    const linearWorld = { ...world, dungeon: undefined, nonWallObstacles: undefined };
    const dungeon = world.dungeon!;

    // Sample tile centers and edges across the dungeon and verify pointHitsObstacle matches
    for (let ty = 1; ty < dungeon.rows - 1; ty += 2) {
      for (let tx = 1; tx < dungeon.cols - 1; tx += 2) {
        const cx = (tx + 0.5) * world.tileSize;
        const cy = (ty + 0.5) * world.tileSize;
        expect(pointHitsObstacle(cx, cy, 14, world)).toBe(
          pointHitsObstacle(cx, cy, 14, linearWorld)
        );
      }
    }
  });

  it('tracks tile-level Fog of War transitions (unexplored -> visible -> explored)', () => {
    const gen = generateDungeon(1, 9001);
    const { world, spawnPoint, bossSpawnPoint } = gen;

    // Entrance is immediately visible (2), distant Boss Chamber is unexplored (0)
    expect(getFogStateAtWorld(world, spawnPoint.x, spawnPoint.y)).toBe(2);
    expect(getFogStateAtWorld(world, bossSpawnPoint.x, bossSpawnPoint.y)).toBe(0);

    // Move vision to the Boss Chamber
    updateFogOfWar(world, bossSpawnPoint.x, bossSpawnPoint.y, 7);
    expect(getFogStateAtWorld(world, bossSpawnPoint.x, bossSpawnPoint.y)).toBe(2);
    // Entrance demotes from visible (2) to explored (1)
    expect(getFogStateAtWorld(world, spawnPoint.x, spawnPoint.y)).toBe(1);
  });
});
