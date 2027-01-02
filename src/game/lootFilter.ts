import type { GameState, Item, ItemRarity, LootFilterPreset } from './types';

export interface LootFilterPresetOption {
  id: LootFilterPreset;
  label: string;
}

export const LOOT_FILTER_PRESETS: readonly LootFilterPresetOption[] = [
  { id: 'all', label: 'All' },
  { id: 'magic', label: 'Magic+' },
  { id: 'rare', label: 'Rare+' },
  { id: 'unique', label: 'Unique+' },
] as const;

export const LOOT_FILTER_STORAGE_KEY = 'ashen-path-loot-filter-preset';

const RARITY_RANK: Record<ItemRarity, number> = {
  normal: 0,
  magic: 1,
  rare: 2,
  unique: 3,
};

const PRESET_MIN_RANK: Record<LootFilterPreset, number> = {
  all: 0,
  magic: 1,
  rare: 2,
  unique: 3,
};

export type LootVisibilityState = Pick<
  GameState,
  'lootFilterPreset' | 'lootLabelsVisible' | 'lootAltPeek'
>;

export function getLootFilterPresetLabel(preset: LootFilterPreset): string {
  return LOOT_FILTER_PRESETS.find((opt) => opt.id === preset)?.label ?? 'All';
}

export function isValidLootFilterPreset(value: unknown): value is LootFilterPreset {
  return value === 'all' || value === 'magic' || value === 'rare' || value === 'unique';
}

export function matchesLootFilterPreset(
  rarity: ItemRarity,
  preset: LootFilterPreset
): boolean {
  return RARITY_RANK[rarity] >= PRESET_MIN_RANK[preset];
}

export function isGroundLootVisible(
  item: Pick<Item, 'rarity'>,
  state: LootVisibilityState
): boolean {
  if (state.lootAltPeek) return true;
  if (!state.lootLabelsVisible) return false;
  return matchesLootFilterPreset(item.rarity, state.lootFilterPreset);
}

export function isGroundLootMutedPeek(
  item: Pick<Item, 'rarity'>,
  state: LootVisibilityState
): boolean {
  if (!state.lootAltPeek) return false;
  return !state.lootLabelsVisible || !matchesLootFilterPreset(item.rarity, state.lootFilterPreset);
}

export function isGroundGemVisible(
  state: Pick<GameState, 'lootLabelsVisible' | 'lootAltPeek'>
): boolean {
  if (state.lootAltPeek) return true;
  return state.lootLabelsVisible;
}

export function isGroundGemMutedPeek(
  state: Pick<GameState, 'lootLabelsVisible' | 'lootAltPeek'>
): boolean {
  return state.lootAltPeek && !state.lootLabelsVisible;
}

export function loadLootFilterPreset(
  storage?: Pick<Storage, 'getItem'> | null
): LootFilterPreset {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    const saved = store?.getItem(LOOT_FILTER_STORAGE_KEY);
    if (isValidLootFilterPreset(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
  return 'all';
}

export function saveLootFilterPreset(
  preset: LootFilterPreset,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    store?.setItem(LOOT_FILTER_STORAGE_KEY, preset);
  } catch {
    // Ignore storage access errors in restricted environments
  }
}
