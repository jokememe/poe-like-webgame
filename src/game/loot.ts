import { formatModifierText } from './stats';
import type {
  EquipmentSlot,
  Item,
  ItemAffix,
  ItemRarity,
  ModifierType,
  StatKey,
} from './types';

interface AffixTemplate {
  id: string;
  stat: StatKey;
  type: ModifierType;
  min: number;
  max: number;
  slots: EquipmentSlot[];
  prefix?: string;
  suffix?: string;
}

const AFFIX_POOL: AffixTemplate[] = [
  {
    id: 'flat_life',
    stat: 'maxLife',
    type: 'flat',
    min: 14,
    max: 36,
    slots: ['armor', 'ring', 'amulet'],
    prefix: 'Sanguine',
  },
  {
    id: 'flat_mana',
    stat: 'maxMana',
    type: 'flat',
    min: 10,
    max: 28,
    slots: ['armor', 'ring', 'amulet'],
    prefix: 'Azure',
  },
  {
    id: 'flat_attack',
    stat: 'attackDamage',
    type: 'flat',
    min: 4,
    max: 12,
    slots: ['weapon', 'ring', 'amulet'],
    prefix: 'Cruel',
  },
  {
    id: 'flat_spell',
    stat: 'spellDamage',
    type: 'flat',
    min: 4,
    max: 13,
    slots: ['weapon', 'ring', 'amulet'],
    prefix: 'Runic',
  },
  {
    id: 'pct_attack',
    stat: 'attackDamage',
    type: 'percent',
    min: 0.08,
    max: 0.22,
    slots: ['weapon', 'amulet'],
    prefix: 'Tyrannical',
  },
  {
    id: 'pct_spell',
    stat: 'spellDamage',
    type: 'percent',
    min: 0.08,
    max: 0.22,
    slots: ['weapon', 'amulet'],
    prefix: 'Glyphic',
  },
  {
    id: 'crit_chance',
    stat: 'critChance',
    type: 'flat',
    min: 0.03,
    max: 0.09,
    slots: ['weapon', 'ring', 'amulet'],
    suffix: 'of Precision',
  },
  {
    id: 'crit_mult',
    stat: 'critMultiplier',
    type: 'flat',
    min: 0.12,
    max: 0.32,
    slots: ['weapon', 'amulet'],
    suffix: 'of Destruction',
  },
  {
    id: 'move_speed',
    stat: 'moveSpeed',
    type: 'percent',
    min: 0.05,
    max: 0.14,
    slots: ['armor', 'ring', 'amulet'],
    suffix: 'of the Zephyr',
  },
  {
    id: 'flat_armor',
    stat: 'armor',
    type: 'flat',
    min: 14,
    max: 42,
    slots: ['armor', 'ring'],
    prefix: 'Reinforced',
  },
  {
    id: 'life_regen',
    stat: 'lifeRegen',
    type: 'flat',
    min: 1.2,
    max: 3.8,
    slots: ['armor', 'ring', 'amulet'],
    suffix: 'of the Troll',
  },
  {
    id: 'mana_regen',
    stat: 'manaRegen',
    type: 'flat',
    min: 1.5,
    max: 4.5,
    slots: ['weapon', 'ring', 'amulet'],
    suffix: 'of Clarity',
  },
];

interface BaseItemSpec {
  baseType: string;
  slot: EquipmentSlot;
  implicitStat: StatKey;
  implicitType: ModifierType;
  implicitMin: number;
  implicitMax: number;
}

const BASE_ITEMS: Record<EquipmentSlot, BaseItemSpec[]> = {
  weapon: [
    {
      baseType: 'Iron Greatsword',
      slot: 'weapon',
      implicitStat: 'attackDamage',
      implicitType: 'flat',
      implicitMin: 6,
      implicitMax: 11,
    },
    {
      baseType: 'Bone Wand',
      slot: 'weapon',
      implicitStat: 'spellDamage',
      implicitType: 'flat',
      implicitMin: 7,
      implicitMax: 12,
    },
    {
      baseType: 'Obsidian Dagger',
      slot: 'weapon',
      implicitStat: 'critChance',
      implicitType: 'flat',
      implicitMin: 0.04,
      implicitMax: 0.07,
    },
  ],
  armor: [
    {
      baseType: 'Crypt Plate',
      slot: 'armor',
      implicitStat: 'armor',
      implicitType: 'flat',
      implicitMin: 20,
      implicitMax: 34,
    },
    {
      baseType: 'Shroud Vestments',
      slot: 'armor',
      implicitStat: 'maxLife',
      implicitType: 'flat',
      implicitMin: 18,
      implicitMax: 32,
    },
  ],
  ring: [
    {
      baseType: 'Coral Ring',
      slot: 'ring',
      implicitStat: 'maxLife',
      implicitType: 'flat',
      implicitMin: 10,
      implicitMax: 20,
    },
    {
      baseType: 'Sapphire Ring',
      slot: 'ring',
      implicitStat: 'maxMana',
      implicitType: 'flat',
      implicitMin: 10,
      implicitMax: 20,
    },
    {
      baseType: 'Diamond Ring',
      slot: 'ring',
      implicitStat: 'critChance',
      implicitType: 'flat',
      implicitMin: 0.02,
      implicitMax: 0.05,
    },
  ],
  amulet: [
    {
      baseType: 'Onyx Amulet',
      slot: 'amulet',
      implicitStat: 'attackDamage',
      implicitType: 'flat',
      implicitMin: 4,
      implicitMax: 8,
    },
    {
      baseType: 'Lapis Amulet',
      slot: 'amulet',
      implicitStat: 'spellDamage',
      implicitType: 'flat',
      implicitMin: 4,
      implicitMax: 8,
    },
  ],
};

const RARE_FIRST_WORDS = [
  'Blight',
  'Doom',
  'Grim',
  'Viper',
  'Soul',
  'Ember',
  'Dread',
  'Rift',
  'Blood',
  'Storm',
  'Gloom',
  'Cinder',
];

const RARE_SECOND_WORDS = [
  'Bane',
  'Edge',
  'Ward',
  'Coil',
  'Heart',
  'Spire',
  'Fang',
  'Shroud',
  'Mark',
  'Vow',
  'Grasp',
  'Song',
];

const ALL_SLOTS: EquipmentSlot[] = ['weapon', 'armor', 'ring', 'amulet'];

let nextLootUid = 1;

export function advanceLootUid(minNext: number): void {
  if (Number.isFinite(minNext) && minNext > nextLootUid) {
    nextLootUid = Math.floor(minNext);
  }
}

function pickOne<T>(arr: readonly T[], rng: () => number): T {
  return arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];
}

function rollScaledValue(
  min: number,
  max: number,
  itemLevel: number,
  isDecimal: boolean,
  rng: () => number
): number {
  const levelScale = 1 + Math.max(0, itemLevel - 1) * 0.1;
  const raw = (min + rng() * (max - min)) * levelScale;
  if (isDecimal) {
    return Number(raw.toFixed(3));
  }
  return Math.max(1, Math.round(raw));
}

export function rollRarity(
  isElite: boolean,
  wave: number,
  rng: () => number = Math.random
): ItemRarity {
  const roll = rng();
  const rareBonus = Math.min(0.18, (wave - 1) * 0.025);
  if (isElite) {
    return roll < 0.55 + rareBonus ? 'rare' : 'magic';
  }
  if (roll < 0.16 + rareBonus) return 'rare';
  if (roll < 0.58 + rareBonus * 0.5) return 'magic';
  return 'normal';
}

export interface LootOptions {
  itemLevel?: number;
  slot?: EquipmentSlot;
  rarity?: ItemRarity;
  isElite?: boolean;
  wave?: number;
  rng?: () => number;
}

export function generateLootItem(options: LootOptions = {}): Item {
  const rng = options.rng ?? Math.random;
  const wave = options.wave ?? 1;
  const itemLevel = options.itemLevel ?? Math.max(1, wave);
  const slot = options.slot ?? pickOne(ALL_SLOTS, rng);
  const rarity = options.rarity ?? rollRarity(Boolean(options.isElite), wave, rng);
  const baseSpec = pickOne(BASE_ITEMS[slot], rng);

  const isImplicitDecimal =
    baseSpec.implicitType === 'percent' ||
    baseSpec.implicitStat === 'critChance' ||
    baseSpec.implicitStat === 'critMultiplier' ||
    baseSpec.implicitStat === 'lifeRegen' ||
    baseSpec.implicitStat === 'manaRegen';

  const implicitVal = rollScaledValue(
    baseSpec.implicitMin,
    baseSpec.implicitMax,
    itemLevel,
    isImplicitDecimal,
    rng
  );

  const implicitModifier = {
    stat: baseSpec.implicitStat,
    type: baseSpec.implicitType,
    value: implicitVal,
  };
  const implicit: ItemAffix = {
    id: `implicit_${baseSpec.implicitStat}`,
    label: formatModifierText(implicitModifier),
    modifier: implicitModifier,
  };

  let affixCount = 0;
  if (rarity === 'magic') {
    affixCount = rng() < 0.5 ? 1 : 2;
  } else if (rarity === 'rare') {
    affixCount = 3 + (rng() < 0.45 ? 1 : 0);
  }

  const eligiblePool = AFFIX_POOL.filter((a) => a.slots.includes(slot));
  const chosenTemplates: AffixTemplate[] = [];
  const usedIds = new Set<string>();

  for (let i = 0; i < affixCount && eligiblePool.length > usedIds.size; i++) {
    const remaining = eligiblePool.filter((t) => !usedIds.has(t.id));
    if (remaining.length === 0) break;
    const picked = pickOne(remaining, rng);
    usedIds.add(picked.id);
    chosenTemplates.push(picked);
  }

  const affixes: ItemAffix[] = chosenTemplates.map((tpl) => {
    const isDec =
      tpl.type === 'percent' ||
      tpl.stat === 'critChance' ||
      tpl.stat === 'critMultiplier' ||
      tpl.stat === 'lifeRegen' ||
      tpl.stat === 'manaRegen';
    const val = rollScaledValue(tpl.min, tpl.max, itemLevel, isDec, rng);
    const modifier = { stat: tpl.stat, type: tpl.type, value: val };
    return {
      id: tpl.id,
      label: formatModifierText(modifier),
      modifier,
    };
  });

  let name = baseSpec.baseType;
  if (rarity === 'magic') {
    const prefix = chosenTemplates.find((t) => t.prefix)?.prefix;
    const suffix = chosenTemplates.find((t) => t.suffix)?.suffix;
    name = [prefix, baseSpec.baseType, suffix].filter(Boolean).join(' ');
  } else if (rarity === 'rare') {
    name = `${pickOne(RARE_FIRST_WORDS, rng)} ${pickOne(RARE_SECOND_WORDS, rng)}`;
  }

  return {
    id: `item_${nextLootUid++}`,
    name,
    baseType: baseSpec.baseType,
    slot,
    rarity,
    itemLevel,
    implicit,
    affixes,
  };
}

export function createStarterWeapon(): Item {
  const modifier = { stat: 'attackDamage' as const, type: 'flat' as const, value: 6 };
  return {
    id: `item_starter_${nextLootUid++}`,
    name: 'Rusted Longsword',
    baseType: 'Iron Greatsword',
    slot: 'weapon',
    rarity: 'normal',
    itemLevel: 1,
    implicit: {
      id: 'implicit_attackDamage',
      label: formatModifierText(modifier),
      modifier,
    },
    affixes: [],
  };
}

const UNIQUE_BOSS_NAMES: Record<EquipmentSlot, string[]> = {
  weapon: ["Malakor's Ashen Greatsword", 'Cinderbrand, Bane of Crypts', 'Soulreaver Edge'],
  armor: ['Shroud of the Ashen Warden', 'Obsidian Dreadplate'],
  ring: ['Signet of Eternal Embers', 'Malakor\'s Blood Coil'],
  amulet: ['Heart of the Undying Crypt', 'Ashen Eye Talisman'],
};

export function generateBossLootItem(
  floor: number,
  rng: () => number = Math.random
): Item {
  const slot = pickOne(ALL_SLOTS, rng);
  const isUnique = rng() < 0.65;
  const item = generateLootItem({
    slot,
    rarity: 'rare',
    itemLevel: floor + 2,
    wave: floor + 2,
    rng,
  });

  if (isUnique) {
    item.rarity = 'unique';
    item.name = pickOne(UNIQUE_BOSS_NAMES[slot], rng);
    // Boost affix rolls for Unique-tier feel
    item.affixes = item.affixes.map((affix) => {
      const boostedVal =
        affix.modifier.type === 'percent' ||
        affix.modifier.stat === 'critChance' ||
        affix.modifier.stat === 'critMultiplier' ||
        affix.modifier.stat === 'lifeRegen' ||
        affix.modifier.stat === 'manaRegen'
          ? Number((affix.modifier.value * 1.25).toFixed(3))
          : Math.round(affix.modifier.value * 1.25);
      const modifier = { ...affix.modifier, value: boostedVal };
      return {
        ...affix,
        modifier,
        label: formatModifierText(modifier),
      };
    });
  }

  return item;
}
