import { describe, expect, it } from 'vitest';
import { createStarterWeapon, generateLootItem, rollRarity } from '../src/game/loot';

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

describe('Loot Generation & Affix System', () => {
  it('generates expected affix counts per rarity tier', () => {
    const rng = makeSeededRng(42);

    const normal = generateLootItem({ rarity: 'normal', slot: 'weapon', itemLevel: 2, rng });
    expect(normal.rarity).toBe('normal');
    expect(normal.affixes.length).toBe(0);
    expect(normal.implicit).toBeDefined();

    const magic = generateLootItem({ rarity: 'magic', slot: 'armor', itemLevel: 2, rng });
    expect(magic.rarity).toBe('magic');
    expect(magic.affixes.length).toBeGreaterThanOrEqual(1);
    expect(magic.affixes.length).toBeLessThanOrEqual(2);

    const rare = generateLootItem({ rarity: 'rare', slot: 'ring', itemLevel: 3, rng });
    expect(rare.rarity).toBe('rare');
    expect(rare.affixes.length).toBeGreaterThanOrEqual(3);
    expect(rare.affixes.length).toBeLessThanOrEqual(4);
  });

  it('never generates duplicate affix IDs on the same item', () => {
    const rng = makeSeededRng(1337);
    for (let i = 0; i < 40; i++) {
      const item = generateLootItem({ rarity: 'rare', itemLevel: 4, rng });
      const ids = item.affixes.map((a) => a.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('guarantees at least Magic rarity for elite drops', () => {
    const rng = makeSeededRng(99);
    for (let i = 0; i < 50; i++) {
      const rarity = rollRarity(true, 1, rng);
      expect(rarity === 'magic' || rarity === 'rare').toBe(true);
    }
  });

  it('creates a valid starter weapon with attack damage implicit', () => {
    const starter = createStarterWeapon();
    expect(starter.slot).toBe('weapon');
    expect(starter.rarity).toBe('normal');
    expect(starter.implicit?.modifier.stat).toBe('attackDamage');
    expect(starter.implicit?.modifier.value).toBeGreaterThan(0);
  });
});
