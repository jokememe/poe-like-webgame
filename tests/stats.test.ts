import { describe, expect, it } from 'vitest';
import { ORIGIN_NODE_ID, PASSIVE_TREE_NODES } from '../src/game/passiveTree';
import { BASE_STATS, computeCharacterStats, xpRequiredForLevel } from '../src/game/stats';
import type { EquipmentMap, Item } from '../src/game/types';

const EMPTY_EQUIPMENT: EquipmentMap = {
  weapon: null,
  armor: null,
  ring: null,
  amulet: null,
};

describe('Character Stats Aggregation', () => {
  it('returns base stats at level 1 with no gear and only Origin allocated', () => {
    const stats = computeCharacterStats(1, EMPTY_EQUIPMENT, [ORIGIN_NODE_ID], PASSIVE_TREE_NODES);
    expect(stats.maxLife).toBe(BASE_STATS.maxLife);
    expect(stats.maxMana).toBe(BASE_STATS.maxMana);
    expect(stats.attackDamage).toBe(BASE_STATS.attackDamage);
    expect(stats.spellDamage).toBe(BASE_STATS.spellDamage);
    expect(stats.armor).toBe(BASE_STATS.armor);
  });

  it('scales base stats with character level and increases XP curve monotonically', () => {
    const lv1 = computeCharacterStats(1, EMPTY_EQUIPMENT, [ORIGIN_NODE_ID], PASSIVE_TREE_NODES);
    const lv5 = computeCharacterStats(5, EMPTY_EQUIPMENT, [ORIGIN_NODE_ID], PASSIVE_TREE_NODES);

    expect(lv5.maxLife).toBeGreaterThan(lv1.maxLife);
    expect(lv5.maxMana).toBeGreaterThan(lv1.maxMana);
    expect(lv5.attackDamage).toBeGreaterThan(lv1.attackDamage);
    expect(lv5.armor).toBeGreaterThan(lv1.armor);

    expect(xpRequiredForLevel(2)).toBeGreaterThan(xpRequiredForLevel(1));
    expect(xpRequiredForLevel(5)).toBeGreaterThan(xpRequiredForLevel(4));
  });

  it('aggregates flat and percentage modifiers from equipped items and passive nodes', () => {
    const sword: Item = {
      id: 'test_sword',
      name: 'Doom Edge',
      baseType: 'Iron Greatsword',
      slot: 'weapon',
      rarity: 'rare',
      itemLevel: 3,
      implicit: {
        id: 'imp_atk',
        label: '+10 to Attack Damage',
        modifier: { stat: 'attackDamage', type: 'flat', value: 10 },
      },
      affixes: [
        {
          id: 'aff_pct_atk',
          label: '+20% Attack Damage',
          modifier: { stat: 'attackDamage', type: 'percent', value: 0.2 },
        },
        {
          id: 'aff_crit',
          label: '+5% Critical Strike Chance',
          modifier: { stat: 'critChance', type: 'flat', value: 0.05 },
        },
      ],
    };

    const gear: EquipmentMap = { ...EMPTY_EQUIPMENT, weapon: sword };
    const allocated = [ORIGIN_NODE_ID, 'might_1', 'might_3']; // +4 flat atk, +12% atk, +18 flat life

    const stats = computeCharacterStats(1, gear, allocated, PASSIVE_TREE_NODES);
    // Attack Damage: (16 base + 10 implicit + 4 might_1) * (1 + 0.20 + 0.12) = 30 * 1.32 = 39.6 -> 40
    expect(stats.attackDamage).toBe(40);
    expect(stats.maxLife).toBe(BASE_STATS.maxLife + 18);
    expect(stats.critChance).toBeCloseTo(BASE_STATS.critChance + 0.05, 4);
  });

  it('applies keystone trade-offs and safely clamps negative stats', () => {
    const allocated = [ORIGIN_NODE_ID, 'might_1', 'might_3', 'might_4', 'might_keystone'];
    const stats = computeCharacterStats(1, EMPTY_EQUIPMENT, allocated, PASSIVE_TREE_NODES);

    // Resolute Fury gives -10% crit chance, clamped to >= 1% (0.01)
    expect(stats.critChance).toBeGreaterThanOrEqual(0.01);
    expect(stats.armor).toBeGreaterThan(BASE_STATS.armor + 50);
    expect(stats.attackDamage).toBeGreaterThan(BASE_STATS.attackDamage);
  });
});
