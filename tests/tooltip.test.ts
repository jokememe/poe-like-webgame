import { describe, expect, it } from 'vitest';
import { ORIGIN_NODE_ID, PASSIVE_TREE_NODES } from '../src/game/passiveTree';
import { computeCharacterStats } from '../src/game/stats';
import type { EquipmentMap, Item } from '../src/game/types';
import {
  computeComparisonDeltas,
  formatDelta,
  type TooltipPlayerContext,
} from '../src/ui/tooltip';

const EMPTY_EQUIPMENT: EquipmentMap = {
  weapon: null,
  armor: null,
  ring: null,
  amulet: null,
};

function makeItem(overrides: Partial<Item> & Pick<Item, 'id' | 'slot'>): Item {
  return {
    name: overrides.name ?? overrides.id,
    baseType: overrides.baseType ?? 'Test Base',
    rarity: overrides.rarity ?? 'magic',
    itemLevel: overrides.itemLevel ?? 1,
    affixes: overrides.affixes ?? [],
    ...overrides,
  };
}

describe('Tooltip Comparison Deltas', () => {
  it('accurately compares flat vs percent attackDamage using computeCharacterStats', () => {
    const flatSword = makeItem({
      id: 'flat_sword',
      slot: 'weapon',
      affixes: [
        {
          id: 'flat_atk',
          label: '+10 to Attack Damage',
          modifier: { stat: 'attackDamage', type: 'flat', value: 10 },
        },
      ],
    });
    const pctSword = makeItem({
      id: 'pct_sword',
      slot: 'weapon',
      affixes: [
        {
          id: 'pct_atk',
          label: '+15% Attack Damage',
          modifier: { stat: 'attackDamage', type: 'percent', value: 0.15 },
        },
      ],
    });

    const player: TooltipPlayerContext = {
      level: 1,
      equipment: { ...EMPTY_EQUIPMENT, weapon: flatSword },
      allocatedPassives: [ORIGIN_NODE_ID],
    };

    // Equipped flatSword: (16 + 10) * 1.0 = 26
    // Hovered pctSword:   (16 + 0) * 1.15 = 18.4 -> 18
    // Real delta is 18 - 26 = -8 (whereas old summarizeItemStats reported +5)
    const deltas = computeComparisonDeltas(pctSword, player);
    expect(deltas.attackDamage).toBe(-8);
    expect(formatDelta('attackDamage', deltas.attackDamage!)).toBe('-8');

    // Matches exact computeCharacterStats difference
    const before = computeCharacterStats(1, player.equipment, player.allocatedPassives, PASSIVE_TREE_NODES);
    const after = computeCharacterStats(
      1,
      { ...player.equipment, weapon: pctSword },
      player.allocatedPassives,
      PASSIVE_TREE_NODES
    );
    expect(deltas.attackDamage).toBe(after.attackDamage - before.attackDamage);
  });

  it('accounts for player level, other equipped slots, and allocated passives', () => {
    const flatRing = makeItem({
      id: 'flat_ring',
      slot: 'ring',
      affixes: [
        {
          id: 'flat_atk_ring',
          label: '+20 to Attack Damage',
          modifier: { stat: 'attackDamage', type: 'flat', value: 20 },
        },
      ],
    });
    const oldWeapon = makeItem({
      id: 'old_weapon',
      slot: 'weapon',
      affixes: [
        {
          id: 'flat_atk_1',
          label: '+5 to Attack Damage',
          modifier: { stat: 'attackDamage', type: 'flat', value: 5 },
        },
      ],
    });
    const pctWeapon = makeItem({
      id: 'pct_weapon',
      slot: 'weapon',
      affixes: [
        {
          id: 'pct_atk_1',
          label: '+20% Attack Damage',
          modifier: { stat: 'attackDamage', type: 'percent', value: 0.2 },
        },
      ],
    });

    const player: TooltipPlayerContext = {
      level: 5,
      equipment: { ...EMPTY_EQUIPMENT, weapon: oldWeapon, ring: flatRing },
      allocatedPassives: [ORIGIN_NODE_ID, 'might_1', 'might_3'],
    };

    const before = computeCharacterStats(
      player.level,
      player.equipment,
      player.allocatedPassives,
      PASSIVE_TREE_NODES
    );
    const after = computeCharacterStats(
      player.level,
      { ...player.equipment, weapon: pctWeapon },
      player.allocatedPassives,
      PASSIVE_TREE_NODES
    );

    const deltas = computeComparisonDeltas(pctWeapon, player);
    expect(deltas.attackDamage).toBe(after.attackDamage - before.attackDamage);
    expect(deltas.attackDamage).toBeGreaterThan(0);
  });

  it('computes real moveSpeed deltas for percent moveSpeed affixes and formats as integer', () => {
    const plainArmor = makeItem({ id: 'plain_armor', slot: 'armor' });
    const hasteArmor = makeItem({
      id: 'haste_armor',
      slot: 'armor',
      affixes: [
        {
          id: 'ms_pct',
          label: '+10% Movement Speed',
          modifier: { stat: 'moveSpeed', type: 'percent', value: 0.1 },
        },
      ],
    });

    const player: TooltipPlayerContext = {
      level: 1,
      equipment: { ...EMPTY_EQUIPMENT, armor: plainArmor },
      allocatedPassives: [ORIGIN_NODE_ID],
    };

    // Base moveSpeed = 235; +10% => 258.5 -> 259; delta = +24
    const deltas = computeComparisonDeltas(hasteArmor, player);
    expect(deltas.moveSpeed).toBe(24);
    expect(formatDelta('moveSpeed', deltas.moveSpeed!)).toBe('+24');
  });

  it('computes flat and percent critChance and critMultiplier deltas without double-scaling', () => {
    const plainAmulet = makeItem({ id: 'plain_amulet', slot: 'amulet' });
    const critAmulet = makeItem({
      id: 'crit_amulet',
      slot: 'amulet',
      affixes: [
        {
          id: 'flat_cc',
          label: '+4% Critical Strike Chance',
          modifier: { stat: 'critChance', type: 'flat', value: 0.04 },
        },
        {
          id: 'pct_cc',
          label: '+20% Increased Crit Chance',
          modifier: { stat: 'critChance', type: 'percent', value: 0.2 },
        },
        {
          id: 'flat_cm',
          label: '+25% Critical Strike Multiplier',
          modifier: { stat: 'critMultiplier', type: 'flat', value: 0.25 },
        },
        {
          id: 'pct_cm',
          label: '+10% Critical Strike Multiplier',
          modifier: { stat: 'critMultiplier', type: 'percent', value: 0.1 },
        },
      ],
    });

    const player: TooltipPlayerContext = {
      level: 1,
      equipment: { ...EMPTY_EQUIPMENT, amulet: plainAmulet },
      allocatedPassives: [ORIGIN_NODE_ID],
    };

    // Base critChance = 0.08 -> (0.08 + 0.04) * 1.2 = 0.144 -> delta = +0.064 -> "+6.4%"
    // Base critMultiplier = 1.55 -> (1.55 + 0.25) * 1.1 = 1.98 -> delta = +0.43 -> "+43%"
    const deltas = computeComparisonDeltas(critAmulet, player);
    expect(deltas.critChance).toBeCloseTo(0.064, 4);
    expect(formatDelta('critChance', deltas.critChance!)).toBe('+6.4%');
    expect(deltas.critMultiplier).toBeCloseTo(0.43, 4);
    expect(formatDelta('critMultiplier', deltas.critMultiplier!)).toBe('+43%');
  });

  it('omits rows when stat clamps or display rounding produce a zero delta', () => {
    const hugeSpeedRing = makeItem({
      id: 'huge_speed_ring',
      slot: 'ring',
      affixes: [
        {
          id: 'ms_cap',
          label: '+100% Movement Speed',
          modifier: { stat: 'moveSpeed', type: 'percent', value: 1.0 },
        },
        {
          id: 'cc_cap',
          label: '+85% Critical Strike Chance',
          modifier: { stat: 'critChance', type: 'flat', value: 0.85 },
        },
      ],
    });
    const baseArmor = makeItem({ id: 'base_armor', slot: 'armor' });
    const extraCappedArmor = makeItem({
      id: 'extra_capped_armor',
      slot: 'armor',
      affixes: [
        {
          id: 'ms_extra',
          label: '+10% Movement Speed',
          modifier: { stat: 'moveSpeed', type: 'percent', value: 0.1 },
        },
        {
          id: 'cc_extra',
          label: '+10% Critical Strike Chance',
          modifier: { stat: 'critChance', type: 'flat', value: 0.1 },
        },
        {
          id: 'armor_flat',
          label: '+15 to Armor',
          modifier: { stat: 'armor', type: 'flat', value: 15 },
        },
      ],
    });

    const player: TooltipPlayerContext = {
      level: 1,
      equipment: { ...EMPTY_EQUIPMENT, ring: hugeSpeedRing, armor: baseArmor },
      allocatedPassives: [ORIGIN_NODE_ID],
    };

    // Both moveSpeed (460 cap) and critChance (0.90 cap) are already maxed out
    const deltas = computeComparisonDeltas(extraCappedArmor, player);
    expect(deltas.moveSpeed).toBeUndefined();
    expect(deltas.critChance).toBeUndefined();
    expect(deltas.armor).toBe(15);
  });

  it('formats regen deltas with /s and avoids negative zero', () => {
    expect(formatDelta('lifeRegen', 1.2)).toBe('+1.2/s');
    expect(formatDelta('manaRegen', -0.5)).toBe('-0.5/s');
    expect(formatDelta('critChance', -0.0001)).toBe('0.0%');
    expect(formatDelta('critMultiplier', -0.001)).toBe('0%');
    expect(formatDelta('attackDamage', -0.1)).toBe('0');
  });
});
