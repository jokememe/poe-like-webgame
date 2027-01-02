import { describe, expect, it } from 'vitest';
import { createInitialGameState } from '../src/game/engine';
import { getFogStateAtWorld, updateFogOfWar } from '../src/game/dungeon';
import { createSupportGem } from '../src/game/gems';
import type { Item, ItemRarity } from '../src/game/types';
import {
  LOOT_PIN_COLORS,
  computeMinimapViewport,
  getVisibleLootPins,
  isPinInViewport,
  projectWorldToMinimap,
} from '../src/ui/minimap';

function makeTestItem(id: string, rarity: ItemRarity): Item {
  return {
    id,
    name: `${rarity} Blade`,
    baseType: 'Iron Sword',
    slot: 'weapon',
    rarity,
    itemLevel: 1,
    affixes: [],
  };
}

describe('Minimap loot pins and projection', () => {
  it('filters groundLoot to rare and unique only, ignoring normal and magic items', () => {
    const state = createInitialGameState();
    state.groundLoot = [];
    state.groundGems = [];

    const { x, y } = state.player;
    expect(getFogStateAtWorld(state.world, x, y)).toBe(2);

    state.groundLoot.push(
      { id: 'drop-normal', item: makeTestItem('i1', 'normal'), x, y, dropTime: 0 },
      { id: 'drop-magic', item: makeTestItem('i2', 'magic'), x: x + 10, y, dropTime: 0 },
      { id: 'drop-rare', item: makeTestItem('i3', 'rare'), x: x + 20, y, dropTime: 0 },
      { id: 'drop-unique', item: makeTestItem('i4', 'unique'), x: x + 30, y, dropTime: 0 }
    );

    const pins = getVisibleLootPins(state);
    expect(pins.map((p) => p.id)).toEqual(['drop-rare', 'drop-unique']);
    expect(pins[0]).toMatchObject({ kind: 'rare', color: LOOT_PIN_COLORS.rare });
    expect(pins[1]).toMatchObject({ kind: 'unique', color: LOOT_PIN_COLORS.unique });
  });

  it('includes all support gems with matching gem colors and draws unique pins on top', () => {
    const state = createInitialGameState();
    state.groundLoot = [];
    state.groundGems = [];

    const { x, y } = state.player;
    state.groundLoot.push(
      { id: 'drop-unique', item: makeTestItem('u1', 'unique'), x, y, dropTime: 0 },
      { id: 'drop-rare', item: makeTestItem('r1', 'rare'), x: x + 12, y, dropTime: 0 }
    );
    state.groundGems.push(
      { id: 'gem-green', gem: createSupportGem('chain'), x: x + 16, y, dropTime: 0 },
      { id: 'gem-blue', gem: createSupportGem('incAoe'), x: x + 24, y, dropTime: 0 },
      { id: 'gem-red', gem: createSupportGem('brutality'), x: x + 32, y, dropTime: 0 }
    );

    const pins = getVisibleLootPins(state);
    expect(pins).toHaveLength(5);
    // Ordering: rare -> gems -> unique
    expect(pins[0].kind).toBe('rare');
    expect(pins.slice(1, 4).map((p) => p.kind)).toEqual(['gem', 'gem', 'gem']);
    expect(pins[4].kind).toBe('unique');

    const byId = new Map(pins.map((p) => [p.id, p]));
    expect(byId.get('gem-green')).toMatchObject({ color: LOOT_PIN_COLORS.gem.green, gemColor: 'green' });
    expect(byId.get('gem-blue')).toMatchObject({ color: LOOT_PIN_COLORS.gem.blue, gemColor: 'blue' });
    expect(byId.get('gem-red')).toMatchObject({ color: LOOT_PIN_COLORS.gem.red, gemColor: 'red' });
  });

  it('respects fog of war: hides drops on unexplored tiles (0), shows drops on explored (1) and visible (2) tiles', () => {
    const state = createInitialGameState();
    state.groundLoot = [];
    state.groundGems = [];

    const dungeon = state.world.dungeon!;
    const bossRoom = dungeon.rooms[dungeon.bossRoomId];
    const entrancePos = { x: state.player.x, y: state.player.y };

    // Confirm boss room starts unexplored (0) and entrance is visible (2)
    expect(getFogStateAtWorld(state.world, bossRoom.cx, bossRoom.cy)).toBe(0);
    expect(getFogStateAtWorld(state.world, entrancePos.x, entrancePos.y)).toBe(2);

    state.groundLoot.push(
      { id: 'unexplored-unique', item: makeTestItem('u-boss', 'unique'), x: bossRoom.cx, y: bossRoom.cy, dropTime: 0 },
      { id: 'entrance-rare', item: makeTestItem('r-ent', 'rare'), x: entrancePos.x, y: entrancePos.y, dropTime: 0 }
    );
    state.groundGems.push({
      id: 'unexplored-gem',
      gem: createSupportGem('lmp'),
      x: bossRoom.cx + 8,
      y: bossRoom.cy,
      dropTime: 0,
    });

    // Unexplored drops must be hidden
    let pins = getVisibleLootPins(state);
    expect(pins.map((p) => p.id)).toEqual(['entrance-rare']);

    // Move vision to boss room: boss room becomes visible (2), entrance demotes to explored (1)
    updateFogOfWar(state.world, bossRoom.cx, bossRoom.cy, 7);
    expect(getFogStateAtWorld(state.world, bossRoom.cx, bossRoom.cy)).toBe(2);
    expect(getFogStateAtWorld(state.world, entrancePos.x, entrancePos.y)).toBe(1);

    // Both explored (1) and visible (2) drops should now appear
    pins = getVisibleLootPins(state);
    expect(pins.map((p) => p.id)).toEqual(['entrance-rare', 'unexplored-gem', 'unexplored-unique']);

    // Picking up drops removes them on the next render
    state.groundLoot = state.groundLoot.filter((g) => g.id !== 'unexplored-unique');
    state.groundGems = [];
    pins = getVisibleLootPins(state);
    expect(pins.map((p) => p.id)).toEqual(['entrance-rare']);
  });

  it('projects world coordinates accurately in corner (204x162) and Tab overlay (560x440) modes', () => {
    const state = createInitialGameState();
    const tileSize = state.world.tileSize;
    const dungeon = state.world.dungeon!;

    // Corner mode centers on player
    const cornerVp = computeMinimapViewport(state, false);
    expect(cornerVp.width).toBe(204);
    expect(cornerVp.height).toBe(162);
    expect(cornerVp.scale).toBe(5.4);

    const playerCorner = projectWorldToMinimap(state.player.x, state.player.y, tileSize, cornerVp);
    expect(playerCorner.x).toBeCloseTo(102, 5);
    expect(playerCorner.y).toBeCloseTo(81, 5);
    expect(isPinInViewport(playerCorner.x, playerCorner.y, cornerVp, 7)).toBe(true);

    // Nearby drop 2 tiles east should project 2 * 5.4 = 10.8px right of center
    const nearbyCorner = projectWorldToMinimap(
      state.player.x + tileSize * 2,
      state.player.y - tileSize,
      tileSize,
      cornerVp
    );
    expect(nearbyCorner.x).toBeCloseTo(102 + 10.8, 5);
    expect(nearbyCorner.y).toBeCloseTo(81 - 5.4, 5);
    expect(isPinInViewport(nearbyCorner.x, nearbyCorner.y, cornerVp, 7)).toBe(true);

    // Far off-canvas drop should fail corner viewport bounds check
    const farCorner = projectWorldToMinimap(
      state.player.x + tileSize * 50,
      state.player.y + tileSize * 50,
      tileSize,
      cornerVp
    );
    expect(isPinInViewport(farCorner.x, farCorner.y, cornerVp, 7)).toBe(false);

    // Overlay mode fits the entire dungeon inside 560x440 with 14px padding
    const overlayVp = computeMinimapViewport(state, true);
    expect(overlayVp.width).toBe(560);
    expect(overlayVp.height).toBe(440);
    expect(overlayVp.scale).toBeCloseTo(
      Math.min((560 - 28) / dungeon.cols, (440 - 28) / dungeon.rows),
      5
    );

    const bossRoom = dungeon.rooms[dungeon.bossRoomId];
    const bossOverlay = projectWorldToMinimap(bossRoom.cx, bossRoom.cy, tileSize, overlayVp);
    expect(isPinInViewport(bossOverlay.x, bossOverlay.y, overlayVp, 0)).toBe(true);
  });
});
