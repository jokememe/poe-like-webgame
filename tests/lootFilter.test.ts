import { describe, expect, it } from 'vitest';
import {
  createInitialGameState,
  pickupNearestLoot,
  updateGameState,
} from '../src/game/engine';
import { generateLootItem } from '../src/game/loot';
import {
  LOOT_FILTER_STORAGE_KEY,
  isGroundGemMutedPeek,
  isGroundGemVisible,
  isGroundLootMutedPeek,
  isGroundLootVisible,
  loadLootFilterPreset,
  matchesLootFilterPreset,
  saveLootFilterPreset,
} from '../src/game/lootFilter';
import { findGemAtScreenPos, findLootAtScreenPos } from '../src/render/threeRenderer';

describe('Loot Filter Presets, Label Toggle, Alt Peek & Combat Priority', () => {
  it('filters item rarities accurately for all four presets', () => {
    expect(matchesLootFilterPreset('normal', 'all')).toBe(true);
    expect(matchesLootFilterPreset('magic', 'all')).toBe(true);
    expect(matchesLootFilterPreset('rare', 'all')).toBe(true);
    expect(matchesLootFilterPreset('unique', 'all')).toBe(true);

    expect(matchesLootFilterPreset('normal', 'magic')).toBe(false);
    expect(matchesLootFilterPreset('magic', 'magic')).toBe(true);
    expect(matchesLootFilterPreset('rare', 'magic')).toBe(true);
    expect(matchesLootFilterPreset('unique', 'magic')).toBe(true);

    expect(matchesLootFilterPreset('normal', 'rare')).toBe(false);
    expect(matchesLootFilterPreset('magic', 'rare')).toBe(false);
    expect(matchesLootFilterPreset('rare', 'rare')).toBe(true);
    expect(matchesLootFilterPreset('unique', 'rare')).toBe(true);

    expect(matchesLootFilterPreset('normal', 'unique')).toBe(false);
    expect(matchesLootFilterPreset('magic', 'unique')).toBe(false);
    expect(matchesLootFilterPreset('rare', 'unique')).toBe(false);
    expect(matchesLootFilterPreset('unique', 'unique')).toBe(true);
  });

  it('keeps Support Gems visible across all rarity presets and respects Z toggle & Alt peek', () => {
    const state = createInitialGameState(101);

    for (const preset of ['all', 'magic', 'rare', 'unique'] as const) {
      state.lootFilterPreset = preset;
      state.lootLabelsVisible = true;
      state.lootAltPeek = false;
      expect(isGroundGemVisible(state)).toBe(true);
      expect(isGroundGemMutedPeek(state)).toBe(false);
    }

    // Z hides labels
    state.lootLabelsVisible = false;
    expect(isGroundGemVisible(state)).toBe(false);

    // Alt reveals hidden Support Gems with muted peek styling
    state.lootAltPeek = true;
    expect(isGroundGemVisible(state)).toBe(true);
    expect(isGroundGemMutedPeek(state)).toBe(true);
  });

  it('handles Z toggle and Alt peek with muted styling for filtered ground loot', () => {
    const state = createInitialGameState(202);
    const normalItem = generateLootItem({ rarity: 'normal', slot: 'weapon', itemLevel: 2 });
    const rareItem = generateLootItem({ rarity: 'rare', slot: 'armor', itemLevel: 2 });

    state.lootFilterPreset = 'rare';
    state.lootLabelsVisible = true;
    state.lootAltPeek = false;

    expect(isGroundLootVisible(normalItem, state)).toBe(false);
    expect(isGroundLootVisible(rareItem, state)).toBe(true);
    expect(isGroundLootMutedPeek(normalItem, state)).toBe(false);

    // Alt peek reveals filtered normal item with muted styling, rare stays unmuted
    state.lootAltPeek = true;
    expect(isGroundLootVisible(normalItem, state)).toBe(true);
    expect(isGroundLootMutedPeek(normalItem, state)).toBe(true);
    expect(isGroundLootVisible(rareItem, state)).toBe(true);
    expect(isGroundLootMutedPeek(rareItem, state)).toBe(false);

    // Z hides all when Alt is not held
    state.lootAltPeek = false;
    state.lootLabelsVisible = false;
    expect(isGroundLootVisible(rareItem, state)).toBe(false);
    expect(isGroundLootVisible(normalItem, state)).toBe(false);

    // Alt reveals all when Z labels are hidden (both muted)
    state.lootAltPeek = true;
    expect(isGroundLootVisible(rareItem, state)).toBe(true);
    expect(isGroundLootMutedPeek(rareItem, state)).toBe(true);
  });

  it('persists and restores loot filter preset safely via storage', () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
    };

    expect(loadLootFilterPreset(storage)).toBe('all');

    saveLootFilterPreset('rare', storage);
    expect(map.get(LOOT_FILTER_STORAGE_KEY)).toBe('rare');
    expect(loadLootFilterPreset(storage)).toBe('rare');

    map.set(LOOT_FILTER_STORAGE_KEY, 'invalid-preset');
    expect(loadLootFilterPreset(storage)).toBe('all');
  });

  it('ignores hidden ground loot and gems in hit testing', () => {
    const state = createInitialGameState(303);
    const normalItem = generateLootItem({ rarity: 'normal', slot: 'weapon', itemLevel: 1 });
    const rareItem = generateLootItem({ rarity: 'rare', slot: 'ring', itemLevel: 1 });

    state.groundLoot.push(
      {
        id: 'loot_normal',
        x: state.player.x + 20,
        y: state.player.y,
        item: normalItem,
        dropTime: 0,
        screenBounds: { x: 100, y: 100, w: 120, h: 24 },
      },
      {
        id: 'loot_rare',
        x: state.player.x + 30,
        y: state.player.y,
        item: rareItem,
        dropTime: 0,
        screenBounds: { x: 300, y: 100, w: 120, h: 24 },
      }
    );
    state.groundGems.push({
      id: 'gem_1',
      x: state.player.x + 40,
      y: state.player.y,
      gem: { id: 'g1', kind: 'lmp' },
      dropTime: 0,
      screenBounds: { x: 500, y: 100, w: 140, h: 24 },
    });

    state.lootFilterPreset = 'rare';
    state.lootLabelsVisible = true;
    state.lootAltPeek = false;

    expect(findLootAtScreenPos(state, 150, 110)).toBeNull();
    expect(findLootAtScreenPos(state, 350, 110)?.id).toBe('loot_rare');
    expect(findGemAtScreenPos(state, 550, 110)?.id).toBe('gem_1');

    // Z hides both loot and gems from hit testing
    state.lootLabelsVisible = false;
    expect(findLootAtScreenPos(state, 350, 110)).toBeNull();
    expect(findGemAtScreenPos(state, 550, 110)).toBeNull();

    // Alt peek makes filtered/hidden plates clickable again
    state.lootAltPeek = true;
    expect(findLootAtScreenPos(state, 150, 110)?.id).toBe('loot_normal');
    expect(findGemAtScreenPos(state, 550, 110)?.id).toBe('gem_1');
  });

  it('quick-loot (pickupNearestLoot) only picks up visible ground items and Support Gems', () => {
    const state = createInitialGameState(404);
    const normalItem = generateLootItem({ rarity: 'normal', slot: 'weapon', itemLevel: 1 });
    const rareItem = generateLootItem({ rarity: 'rare', slot: 'amulet', itemLevel: 1 });

    // Place normal closer than rare
    state.groundLoot.push(
      {
        id: 'loot_normal',
        x: state.player.x + 15,
        y: state.player.y,
        item: normalItem,
        dropTime: 0,
      },
      {
        id: 'loot_rare',
        x: state.player.x + 60,
        y: state.player.y,
        item: rareItem,
        dropTime: 0,
      }
    );

    state.lootFilterPreset = 'rare';
    state.lootLabelsVisible = true;
    state.lootAltPeek = false;

    expect(pickupNearestLoot(state)).toBe(true);
    expect(state.groundLoot.map((g) => g.id)).toEqual(['loot_normal']);

    // With only filtered normal item left, quick-loot skips it unless Alt peek is held
    expect(pickupNearestLoot(state)).toBe(false);
    expect(state.groundLoot.length).toBe(1);

    state.lootAltPeek = true;
    expect(pickupNearestLoot(state)).toBe(true);
    expect(state.groundLoot.length).toBe(0);
  });

  it('allows hold-to-move over loot plates unless the player explicitly clicked a visible plate', () => {
    const state = createInitialGameState(505);
    state.enemies = []; // Keep room clear for clean movement check
    state.hoveredLootId = 'loot_visible';

    const startX = state.player.x;
    const target = { x: startX + 200, y: state.player.y };

    // Holding LMB while cursor passes over a visible loot plate continues moving
    updateGameState(state, 0.1, {
      moveX: 0,
      moveY: 0,
      cursorWorld: target,
      mouseLeftHeld: true,
      mouseRightHeld: false,
      shiftHeld: false,
      lootClickHeld: false,
    });
    expect(state.player.x).toBeGreaterThan(startX);

    // When LMB explicitly started on a loot plate, hold-to-move does not hijack it
    const afterMoveX = state.player.x;
    state.player.moveTarget = null;
    updateGameState(state, 0.1, {
      moveX: 0,
      moveY: 0,
      cursorWorld: { x: afterMoveX + 200, y: state.player.y },
      mouseLeftHeld: true,
      mouseRightHeld: false,
      shiftHeld: false,
      lootClickHeld: true,
    });
    expect(state.player.x).toBeCloseTo(afterMoveX, 3);
  });
});
