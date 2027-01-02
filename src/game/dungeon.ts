import type {
  Brazier,
  DestructibleProp,
  DoorwayArch,
  DungeonChest,
  DungeonMetadata,
  DungeonRoom,
  DungeonRoomKind,
  DungeonShrine,
  Obstacle,
  ShrineKind,
  WorldMap,
} from './types';

export interface GeneratedDungeon {
  world: WorldMap;
  destructibles: DestructibleProp[];
  shrines: DungeonShrine[];
  chests: DungeonChest[];
  spawnPoint: { x: number; y: number };
  bossSpawnPoint: { x: number; y: number };
}

const TILE_SIZE = 64;
const GRID_COLS = 46;
const GRID_ROWS = 38;

const ROOM_NAMES: Record<DungeonRoomKind, string[]> = {
  entrance: ['Entrance Sanctum'],
  hall: ['Guard Hall', 'Ossuary Nave', 'Crypt Barracks', 'Weeping Cloister', 'Ashen Gallery'],
  shrine: ['Sanctuary Alcove', 'Reliquary Chapel'],
  treasure: ['Sunken Vault', 'Gilded Crypt'],
  boss: ["Warden's Sanctum"],
};

const SHRINE_CATALOG: Array<{ kind: ShrineKind; name: string }> = [
  { kind: 'frenzy', name: 'Shrine of Frenzy' },
  { kind: 'brutality', name: 'Shrine of Brutality' },
  { kind: 'replenishment', name: 'Shrine of Replenishment' },
];

let nextDungeonEntityId = 1;
function duid(prefix: string): string {
  return `${prefix}_${nextDungeonEntityId++}`;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface RoomCandidate {
  tx: number;
  ty: number;
  tw: number;
  th: number;
}

/**
 * Generates a connected 6–8 room procedural dark-fantasy crypt with corridors,
 * merged wall collision obstacles, doorway archways, braziers, destructible props,
 * interactive shrines, treasure chests, and a distant Boss Chamber.
 */
export function generateDungeon(
  floor = 1,
  seed: number = Math.floor(Math.random() * 0xffffffff)
): GeneratedDungeon {
  const rng = mulberry32(seed ^ (floor * 2654435761));
  const cols = GRID_COLS;
  const rows = GRID_ROWS;
  const grid = new Uint8Array(cols * rows); // 0 = wall, 1 = floor
  const fog = new Uint8Array(cols * rows); // 0 = unexplored, 1 = explored, 2 = visible

  const setFloor = (x: number, y: number) => {
    if (x >= 1 && x < cols - 1 && y >= 1 && y < rows - 1) {
      grid[y * cols + x] = 1;
    }
  };

  // Place 7 rooms cleanly across a structured macro-layout with organic jitter
  // so connectivity is guaranteed, rooms never overlap awkwardly, and the Boss Chamber is grand.
  const candidates: RoomCandidate[] = [];

  // Entrance Sanctum (bottom-left quadrant)
  candidates.push({
    tx: 3,
    ty: 25 + Math.floor(rng() * 3),
    tw: 8,
    th: 8,
  });

  // Boss Chamber (top-right quadrant — grand hall)
  candidates.push({
    tx: 33,
    ty: 3 + Math.floor(rng() * 3),
    tw: 10,
    th: 10,
  });

  // 5–6 intermediate rooms across remaining quadrants
  const slots: Array<{
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    tw: number;
    th: number;
  }> = [
    { minX: 4, maxX: 8, minY: 13, maxY: 16, tw: 7, th: 7 }, // West Wing
    { minX: 5, maxX: 9, minY: 3, maxY: 5, tw: 7, th: 6 }, // NW Alcove
    { minX: 16, maxX: 20, minY: 23, maxY: 26, tw: 8, th: 7 }, // South Hall
    { minX: 17, maxX: 21, minY: 12, maxY: 15, tw: 8, th: 7 }, // Central Nave
    { minX: 18, maxX: 22, minY: 3, maxY: 5, tw: 7, th: 6 }, // North Vault
    { minX: 31, maxX: 35, minY: 19, maxY: 23, tw: 7, th: 7 }, // SE Crypt
  ];

  for (const s of slots) {
    const tx = s.minX + Math.floor(rng() * Math.max(1, s.maxX - s.minX + 1));
    const ty = s.minY + Math.floor(rng() * Math.max(1, s.maxY - s.minY + 1));
    const overlaps = candidates.some(
      (c) =>
        tx < c.tx + c.tw + 2 && tx + s.tw + 2 > c.tx && ty < c.ty + c.th + 2 && ty + s.th + 2 > c.ty
    );
    if (!overlaps) {
      candidates.push({ tx, ty, tw: s.tw, th: s.th });
    }
  }

  // Carve rooms into tile grid
  const rooms: DungeonRoom[] = candidates.map((c, idx) => {
    for (let y = c.ty; y < c.ty + c.th; y++) {
      for (let x = c.tx; x < c.tx + c.tw; x++) {
        setFloor(x, y);
      }
    }
    return {
      id: idx,
      kind: idx === 0 ? 'entrance' : idx === 1 ? 'boss' : 'hall',
      name: '',
      tx: c.tx,
      ty: c.ty,
      tw: c.tw,
      th: c.th,
      cx: (c.tx + c.tw / 2) * TILE_SIZE,
      cy: (c.ty + c.th / 2) * TILE_SIZE,
      depth: 0,
      neighbors: [],
    };
  });

  // Connect rooms via Prim's Minimum Spanning Tree + 2 extra loop edges for ARPG flow
  const connected = new Set<number>([0]);
  const edges: Array<[number, number]> = [];
  const hasEdge = (a: number, b: number) =>
    edges.some(([u, v]) => (u === a && v === b) || (u === b && v === a));

  while (connected.size < rooms.length) {
    let bestU = -1;
    let bestV = -1;
    let bestDist = Infinity;
    for (const u of connected) {
      for (let v = 0; v < rooms.length; v++) {
        if (connected.has(v)) continue;
        const d = Math.hypot(rooms[u].cx - rooms[v].cx, rooms[u].cy - rooms[v].cy);
        if (d < bestDist) {
          bestDist = d;
          bestU = u;
          bestV = v;
        }
      }
    }
    if (bestU !== -1 && bestV !== -1) {
      connected.add(bestV);
      edges.push([bestU, bestV]);
    } else {
      break;
    }
  }

  // Add 1–2 extra shortcut loops between nearby non-boss rooms
  for (let u = 0; u < rooms.length; u++) {
    if (u === 1) continue; // Keep Boss Chamber with a dramatic single/limited approach
    for (let v = u + 1; v < rooms.length; v++) {
      if (v === 1 || hasEdge(u, v)) continue;
      const d = Math.hypot(rooms[u].cx - rooms[v].cx, rooms[u].cy - rooms[v].cy);
      if (d < 920 && rng() < 0.45) {
        edges.push([u, v]);
      }
    }
  }

  const archways: DoorwayArch[] = [];

  // Carve 3-tile-wide corridors between connected rooms
  for (const [u, v] of edges) {
    rooms[u].neighbors.push(v);
    rooms[v].neighbors.push(u);

    const ax = Math.floor(rooms[u].tx + rooms[u].tw / 2);
    const ay = Math.floor(rooms[u].ty + rooms[u].th / 2);
    const bx = Math.floor(rooms[v].tx + rooms[v].tw / 2);
    const by = Math.floor(rooms[v].ty + rooms[v].th / 2);

    const horizFirst = rng() < 0.5;
    if (horizFirst) {
      carveCorridorH(ax, bx, ay, setFloor);
      carveCorridorV(ay, by, bx, setFloor);
      placeArchwayNearRoom(rooms[u], bx > ax ? 'right' : 'left', ay, archways);
      placeArchwayNearRoom(rooms[v], by > ay ? 'top' : 'bottom', bx, archways);
    } else {
      carveCorridorV(ay, by, ax, setFloor);
      carveCorridorH(ax, bx, by, setFloor);
      placeArchwayNearRoom(rooms[u], by > ay ? 'bottom' : 'top', ax, archways);
      placeArchwayNearRoom(rooms[v], bx > ax ? 'left' : 'right', by, archways);
    }
  }

  // BFS depth from Entrance Sanctum (room 0)
  const visited = new Set<number>([0]);
  const queue: number[] = [0];
  rooms[0].depth = 0;
  while (queue.length > 0) {
    const curr = queue.shift();
    if (curr === undefined) break;
    for (const next of rooms[curr].neighbors) {
      if (!visited.has(next)) {
        visited.add(next);
        rooms[next].depth = rooms[curr].depth + 1;
        queue.push(next);
      }
    }
  }

  // Assign room kinds (1 Shrine Alcove, 1 Treasure Vault, rest Guard Halls)
  const middleRooms = rooms.filter((r) => r.id !== 0 && r.id !== 1);
  if (middleRooms.length >= 2) {
    middleRooms[0].kind = 'shrine';
    middleRooms[middleRooms.length - 1].kind = 'treasure';
  } else if (middleRooms.length === 1) {
    middleRooms[0].kind = 'shrine';
  }

  let hallNameIdx = 0;
  for (const r of rooms) {
    const pool = ROOM_NAMES[r.kind];
    r.name = pool[hallNameIdx++ % pool.length];
  }

  // Build merged solid wall obstacles from the 0-cells of the tile grid
  const obstacles: Obstacle[] = buildMergedWallObstacles(grid, cols, rows);

  // Add decorative pillars / altars inside larger rooms
  const braziers: Brazier[] = [];
  const destructibles: DestructibleProp[] = [];
  const shrines: DungeonShrine[] = [];
  const chests: DungeonChest[] = [];

  for (const room of rooms) {
    const left = room.tx * TILE_SIZE;
    const top = room.ty * TILE_SIZE;
    const right = (room.tx + room.tw) * TILE_SIZE;
    const bottom = (room.ty + room.th) * TILE_SIZE;

    // Corner braziers inside each room
    const inset = TILE_SIZE * 1.15;
    const brazierColor = room.kind === 'boss' ? '#ff3824' : '#ff8c38';
    braziers.push(
      { x: left + inset, y: top + inset, phase: rng() * 6, color: brazierColor },
      { x: right - inset, y: bottom - inset, phase: rng() * 6, color: brazierColor }
    );
    if (room.kind === 'boss' || room.kind === 'entrance') {
      braziers.push(
        { x: right - inset, y: top + inset, phase: rng() * 6, color: brazierColor },
        { x: left + inset, y: bottom - inset, phase: rng() * 6, color: brazierColor }
      );
    }

    // Boss chamber pillars
    if (room.kind === 'boss') {
      const pOff = TILE_SIZE * 2.1;
      const pSize = 52;
      obstacles.push(
        {
          id: duid('pillar'),
          x: room.cx - pOff - pSize / 2,
          y: room.cy - pOff - pSize / 2,
          w: pSize,
          h: pSize,
          kind: 'pillar',
        },
        {
          id: duid('pillar'),
          x: room.cx + pOff - pSize / 2,
          y: room.cy - pOff - pSize / 2,
          w: pSize,
          h: pSize,
          kind: 'pillar',
        },
        {
          id: duid('pillar'),
          x: room.cx - pOff - pSize / 2,
          y: room.cy + pOff - pSize / 2,
          w: pSize,
          h: pSize,
          kind: 'pillar',
        },
        {
          id: duid('pillar'),
          x: room.cx + pOff - pSize / 2,
          y: room.cy + pOff - pSize / 2,
          w: pSize,
          h: pSize,
          kind: 'pillar',
        }
      );
    } else if (room.kind === 'hall' && room.tw >= 8 && rng() < 0.65) {
      obstacles.push({
        id: duid('altar'),
        x: room.cx - 46,
        y: room.cy - 26,
        w: 92,
        h: 52,
        kind: 'altar',
      });
    }

    // Shrines
    if (room.kind === 'shrine' || (room.kind === 'hall' && shrines.length < 2 && rng() < 0.35)) {
      const spec = SHRINE_CATALOG[shrines.length % SHRINE_CATALOG.length];
      shrines.push({
        id: duid('shrine'),
        kind: spec.kind,
        name: spec.name,
        x: room.cx,
        y: room.cy,
        used: false,
      });
    }

    // Treasure Chests
    if (room.kind === 'treasure' || (room.kind === 'hall' && chests.length < 3 && rng() < 0.4)) {
      chests.push({
        id: duid('chest'),
        name: room.kind === 'treasure' ? 'Gilded Reliquary Chest' : 'Ironbound Crypt Chest',
        x: room.cx + (room.kind === 'hall' ? TILE_SIZE * 1.4 : 0),
        y: room.cy,
        opened: false,
        isRare: room.kind === 'treasure',
      });
    }

    // Destructible wooden barrels & bone urns along room edges
    if (room.kind !== 'boss') {
      const propCount = room.kind === 'entrance' ? 3 : 2 + Math.floor(rng() * 3);
      for (let i = 0; i < propCount; i++) {
        const px = left + TILE_SIZE * 1.2 + rng() * (room.tw * TILE_SIZE - TILE_SIZE * 2.4);
        const py = top + TILE_SIZE * 1.2 + rng() * (room.th * TILE_SIZE - TILE_SIZE * 2.4);
        if (Math.hypot(px - room.cx, py - room.cy) < 76) continue;
        destructibles.push({
          id: duid('prop'),
          kind: rng() < 0.55 ? 'barrel' : 'urn',
          x: px,
          y: py,
          radius: 16,
          broken: false,
        });
      }
    }
  }

  // Guarantee at least 1 shrine and 1 chest per floor
  if (shrines.length === 0 && rooms.length > 2) {
    const r = rooms[2];
    shrines.push({
      id: duid('shrine'),
      kind: 'frenzy',
      name: 'Shrine of Frenzy',
      x: r.cx,
      y: r.cy,
      used: false,
    });
  }
  if (chests.length === 0 && rooms.length > 2) {
    const r = rooms[rooms.length - 1];
    chests.push({
      id: duid('chest'),
      name: 'Gilded Reliquary Chest',
      x: r.cx,
      y: r.cy,
      opened: false,
      isRare: true,
    });
  }

  const dungeon: DungeonMetadata = {
    floor,
    cols,
    rows,
    grid,
    fog,
    rooms,
    archways,
    entranceRoomId: 0,
    bossRoomId: 1,
  };

  const world: WorldMap = {
    width: cols * TILE_SIZE,
    height: rows * TILE_SIZE,
    tileSize: TILE_SIZE,
    wallThickness: TILE_SIZE,
    obstacles,
    braziers,
    dungeon,
  };

  const entranceRoom = rooms[0];
  const bossRoom = rooms[1];
  updateFogOfWar(world, entranceRoom.cx, entranceRoom.cy, 7);

  return {
    world,
    destructibles,
    shrines,
    chests,
    spawnPoint: { x: entranceRoom.cx, y: entranceRoom.cy },
    bossSpawnPoint: { x: bossRoom.cx, y: bossRoom.cy },
  };
}

function carveCorridorH(
  x1: number,
  x2: number,
  y: number,
  setFloor: (x: number, y: number) => void
): void {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  for (let x = minX; x <= maxX; x++) {
    setFloor(x, y - 1);
    setFloor(x, y);
    setFloor(x, y + 1);
  }
}

function carveCorridorV(
  y1: number,
  y2: number,
  x: number,
  setFloor: (x: number, y: number) => void
): void {
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);
  for (let y = minY; y <= maxY; y++) {
    setFloor(x - 1, y);
    setFloor(x, y);
    setFloor(x + 1, y);
  }
}

function placeArchwayNearRoom(
  room: DungeonRoom,
  side: 'left' | 'right' | 'top' | 'bottom',
  coord: number,
  archways: DoorwayArch[]
): void {
  let x = room.cx;
  let y = room.cy;
  let orientation: 'horizontal' | 'vertical' = 'horizontal';
  if (side === 'left') {
    x = room.tx * TILE_SIZE;
    y = (coord + 0.5) * TILE_SIZE;
    orientation = 'vertical';
  } else if (side === 'right') {
    x = (room.tx + room.tw) * TILE_SIZE;
    y = (coord + 0.5) * TILE_SIZE;
    orientation = 'vertical';
  } else if (side === 'top') {
    x = (coord + 0.5) * TILE_SIZE;
    y = room.ty * TILE_SIZE;
    orientation = 'horizontal';
  } else {
    x = (coord + 0.5) * TILE_SIZE;
    y = (room.ty + room.th) * TILE_SIZE;
    orientation = 'horizontal';
  }
  // Avoid duplicate archways right on top of each other
  if (!archways.some((a) => Math.hypot(a.x - x, a.y - y) < TILE_SIZE * 1.5)) {
    archways.push({ x, y, orientation });
  }
}

/**
 * Merges contiguous solid wall tiles horizontally into wall Obstacle rects
 * so collision detection is fast and 3D extruded walls stay clean.
 */
function buildMergedWallObstacles(grid: Uint8Array, cols: number, rows: number): Obstacle[] {
  const obstacles: Obstacle[] = [];
  for (let y = 1; y < rows - 1; y++) {
    let runStart = -1;
    for (let x = 1; x <= cols - 1; x++) {
      const isSolid = x < cols - 1 && grid[y * cols + x] === 0;
      if (isSolid && runStart === -1) {
        runStart = x;
      } else if (!isSolid && runStart !== -1) {
        obstacles.push({
          id: `wall_${y}_${runStart}`,
          x: runStart * TILE_SIZE,
          y: y * TILE_SIZE,
          w: (x - runStart) * TILE_SIZE,
          h: TILE_SIZE,
          kind: 'wall',
        });
        runStart = -1;
      }
    }
  }
  return obstacles;
}

/**
 * Updates tile-level Fog of War visibility around (worldX, worldY).
 * Previously visible tiles (2) demote to explored (1), and tiles within
 * visionRadiusTiles with clear line-of-sight become visible (2).
 */
export function updateFogOfWar(
  world: WorldMap,
  worldX: number,
  worldY: number,
  visionRadiusTiles = 7
): void {
  const dungeon = world.dungeon;
  if (!dungeon) return;

  const { cols, rows, grid, fog } = dungeon;
  const ptx = Math.floor(worldX / world.tileSize);
  const pty = Math.floor(worldY / world.tileSize);

  // Demote currently visible tiles to explored
  for (let i = 0; i < fog.length; i++) {
    if (fog[i] === 2) fog[i] = 1;
  }

  const rSq = visionRadiusTiles * visionRadiusTiles;
  const minX = Math.max(0, ptx - visionRadiusTiles);
  const maxX = Math.min(cols - 1, ptx + visionRadiusTiles);
  const minY = Math.max(0, pty - visionRadiusTiles);
  const maxY = Math.min(rows - 1, pty + visionRadiusTiles);

  for (let ty = minY; ty <= maxY; ty++) {
    for (let tx = minX; tx <= maxX; tx++) {
      const dx = tx - ptx;
      const dy = ty - pty;
      if (dx * dx + dy * dy > rSq) continue;

      if (hasTileLineOfSight(grid, cols, rows, ptx, pty, tx, ty)) {
        fog[ty * cols + tx] = 2;
      }
    }
  }
}

function hasTileLineOfSight(
  grid: Uint8Array,
  cols: number,
  rows: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  if (steps <= 1) return true;

  for (let i = 1; i < steps; i++) {
    const sx = Math.round(x0 + (dx * i) / steps);
    const sy = Math.round(y0 + (dy * i) / steps);
    if (sx < 0 || sx >= cols || sy < 0 || sy >= rows) return false;
    if (grid[sy * cols + sx] === 0) {
      return false;
    }
  }
  return true;
}

export function getFogStateAtWorld(world: WorldMap, worldX: number, worldY: number): 0 | 1 | 2 {
  const dungeon = world.dungeon;
  if (!dungeon) return 2;
  const tx = Math.floor(worldX / world.tileSize);
  const ty = Math.floor(worldY / world.tileSize);
  if (tx < 0 || tx >= dungeon.cols || ty < 0 || ty >= dungeon.rows) return 0;
  return dungeon.fog[ty * dungeon.cols + tx] as 0 | 1 | 2;
}
