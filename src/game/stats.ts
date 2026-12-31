import type {
  CharacterStats,
  EquipmentMap,
  PassiveNode,
  StatKey,
  StatModifier,
} from './types';

export const BASE_STATS: CharacterStats = {
  maxLife: 120,
  maxMana: 70,
  lifeRegen: 3.5,
  manaRegen: 7.5,
  attackDamage: 16,
  spellDamage: 18,
  critChance: 0.08,
  critMultiplier: 1.55,
  moveSpeed: 235,
  armor: 25,
};

export function xpRequiredForLevel(level: number): number {
  return Math.round(75 * Math.pow(level, 1.45));
}

export function getLevelBaseStats(level: number): CharacterStats {
  const extraLevels = Math.max(0, level - 1);
  return {
    maxLife: BASE_STATS.maxLife + extraLevels * 16,
    maxMana: BASE_STATS.maxMana + extraLevels * 8,
    lifeRegen: BASE_STATS.lifeRegen + extraLevels * 0.4,
    manaRegen: BASE_STATS.manaRegen + extraLevels * 0.5,
    attackDamage: BASE_STATS.attackDamage + extraLevels * 2.5,
    spellDamage: BASE_STATS.spellDamage + extraLevels * 2.5,
    critChance: BASE_STATS.critChance,
    critMultiplier: BASE_STATS.critMultiplier,
    moveSpeed: BASE_STATS.moveSpeed,
    armor: BASE_STATS.armor + extraLevels * 4,
  };
}

export function collectEquipmentModifiers(equipment: EquipmentMap): StatModifier[] {
  const mods: StatModifier[] = [];
  for (const item of Object.values(equipment)) {
    if (!item) continue;
    if (item.implicit) {
      mods.push(item.implicit.modifier);
    }
    for (const affix of item.affixes) {
      mods.push(affix.modifier);
    }
  }
  return mods;
}

export function collectPassiveModifiers(
  allocatedIds: readonly string[],
  allNodes: readonly PassiveNode[]
): StatModifier[] {
  const allocatedSet = new Set(allocatedIds);
  const mods: StatModifier[] = [];
  for (const node of allNodes) {
    if (allocatedSet.has(node.id)) {
      mods.push(...node.modifiers);
    }
  }
  return mods;
}

export function computeCharacterStats(
  level: number,
  equipment: EquipmentMap,
  allocatedPassives: readonly string[],
  passiveNodes: readonly PassiveNode[]
): CharacterStats {
  const base = getLevelBaseStats(level);
  const modifiers: StatModifier[] = [
    ...collectEquipmentModifiers(equipment),
    ...collectPassiveModifiers(allocatedPassives, passiveNodes),
  ];

  const flatTotals: Record<StatKey, number> = {
    maxLife: 0,
    maxMana: 0,
    lifeRegen: 0,
    manaRegen: 0,
    attackDamage: 0,
    spellDamage: 0,
    critChance: 0,
    critMultiplier: 0,
    moveSpeed: 0,
    armor: 0,
  };

  const percentTotals: Record<StatKey, number> = {
    maxLife: 0,
    maxMana: 0,
    lifeRegen: 0,
    manaRegen: 0,
    attackDamage: 0,
    spellDamage: 0,
    critChance: 0,
    critMultiplier: 0,
    moveSpeed: 0,
    armor: 0,
  };

  for (const mod of modifiers) {
    if (mod.type === 'flat') {
      flatTotals[mod.stat] += mod.value;
    } else {
      percentTotals[mod.stat] += mod.value;
    }
  }

  const applyStat = (key: StatKey): number => {
    const raw = (base[key] + flatTotals[key]) * Math.max(0.15, 1 + percentTotals[key]);
    return raw;
  };

  // Crit chance & crit multiplier are additive percentages in flat form (e.g. +0.05 = +5%)
  const critChanceRaw =
    (base.critChance + flatTotals.critChance) * Math.max(0.1, 1 + percentTotals.critChance);
  const critMultRaw =
    (base.critMultiplier + flatTotals.critMultiplier) *
    Math.max(0.5, 1 + percentTotals.critMultiplier);

  return {
    maxLife: Math.max(30, Math.round(applyStat('maxLife'))),
    maxMana: Math.max(20, Math.round(applyStat('maxMana'))),
    lifeRegen: Math.max(0.5, Number(applyStat('lifeRegen').toFixed(1))),
    manaRegen: Math.max(1.5, Number(applyStat('manaRegen').toFixed(1))),
    attackDamage: Math.max(5, Math.round(applyStat('attackDamage'))),
    spellDamage: Math.max(5, Math.round(applyStat('spellDamage'))),
    critChance: Math.min(0.9, Math.max(0.01, Number(critChanceRaw.toFixed(4)))),
    critMultiplier: Math.max(1.1, Number(critMultRaw.toFixed(2))),
    moveSpeed: Math.min(460, Math.max(130, Math.round(applyStat('moveSpeed')))),
    armor: Math.max(0, Math.round(applyStat('armor'))),
  };
}

export function formatModifierText(mod: StatModifier): string {
  const sign = mod.value >= 0 ? '+' : '';
  switch (mod.stat) {
    case 'maxLife':
      return mod.type === 'percent'
        ? `${sign}${Math.round(mod.value * 100)}% Maximum Life`
        : `${sign}${Math.round(mod.value)} to Maximum Life`;
    case 'maxMana':
      return mod.type === 'percent'
        ? `${sign}${Math.round(mod.value * 100)}% Maximum Mana`
        : `${sign}${Math.round(mod.value)} to Maximum Mana`;
    case 'lifeRegen':
      return mod.type === 'percent'
        ? `${sign}${Math.round(mod.value * 100)}% Life Regeneration`
        : `${sign}${mod.value.toFixed(1)} Life Regenerated / sec`;
    case 'manaRegen':
      return mod.type === 'percent'
        ? `${sign}${Math.round(mod.value * 100)}% Mana Regeneration`
        : `${sign}${mod.value.toFixed(1)} Mana Regenerated / sec`;
    case 'attackDamage':
      return mod.type === 'percent'
        ? `${sign}${Math.round(mod.value * 100)}% Attack Damage`
        : `${sign}${Math.round(mod.value)} to Attack Damage`;
    case 'spellDamage':
      return mod.type === 'percent'
        ? `${sign}${Math.round(mod.value * 100)}% Spell Damage`
        : `${sign}${Math.round(mod.value)} to Spell Damage`;
    case 'critChance':
      return mod.type === 'percent'
        ? `${sign}${Math.round(mod.value * 100)}% Increased Crit Chance`
        : `${sign}${Math.round(mod.value * 100)}% Critical Strike Chance`;
    case 'critMultiplier':
      return `${sign}${Math.round(mod.value * 100)}% Critical Strike Multiplier`;
    case 'moveSpeed':
      return mod.type === 'percent'
        ? `${sign}${Math.round(mod.value * 100)}% Movement Speed`
        : `${sign}${Math.round(mod.value)} Movement Speed`;
    case 'armor':
      return mod.type === 'percent'
        ? `${sign}${Math.round(mod.value * 100)}% Armor`
        : `${sign}${Math.round(mod.value)} to Armor`;
  }
}
