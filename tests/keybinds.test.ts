import { describe, expect, it, vi } from 'vitest';
import {
  ALL_KEYBIND_ACTIONS,
  BUILTIN_PRESET_ORDER,
  KEYBIND_PRESETS,
  KEYBIND_STORAGE_KEY,
  KeybindStore,
  formatKeyCode,
  isReservedKeyCode,
  type StorageLike,
} from '../src/game/keybinds';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & {
  dump: () => Record<string, string>;
} {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    getItem(key: string) {
      return data.has(key) ? data.get(key)! : null;
    },
    setItem(key: string, value: string) {
      data.set(key, value);
    },
    dump() {
      return Object.fromEntries(data.entries());
    },
  };
}

describe('KeybindStore', () => {
  it('initializes with Ashen Default bindings when storage is empty', () => {
    const store = new KeybindStore(createMemoryStorage());
    expect(store.getPresetId()).toBe('ashen-default');
    expect(store.getPrimaryLabel('cleave')).toBe('Q');
    expect(store.getPrimaryLabel('lifeFlask')).toBe('F');
    expect(store.getPrimaryLabel('manaFlask')).toBe('G');
    expect(store.getPrimaryLabel('toggleMinimap')).toBe('Tab');
    expect(store.getActionForCode('KeyQ')).toBe('cleave');
    expect(store.getActionForCode('Digit1')).toBe('cleave');
    expect(store.getActionForCode('KeyT')).toBe('togglePassives');
  });

  it('defines four conflict-free built-in presets covering all actions', () => {
    expect(BUILTIN_PRESET_ORDER).toEqual([
      'ashen-default',
      'poe-classic',
      'diablo-iv',
      'last-epoch',
    ]);

    for (const presetId of BUILTIN_PRESET_ORDER) {
      const preset = KEYBIND_PRESETS[presetId];
      const seenCodes = new Set<string>();
      for (const action of ALL_KEYBIND_ACTIONS) {
        const binding = preset.bindings[action];
        expect(binding.primary).toBeTruthy();
        expect(isReservedKeyCode(binding.primary)).toBe(false);
        expect(seenCodes.has(binding.primary)).toBe(false);
        seenCodes.add(binding.primary);
        if (binding.secondary) {
          expect(isReservedKeyCode(binding.secondary)).toBe(false);
          expect(seenCodes.has(binding.secondary)).toBe(false);
          seenCodes.add(binding.secondary);
        }
      }
    }
  });

  it('formats KeyboardEvent.code values into crisp keycap labels', () => {
    expect(formatKeyCode('KeyQ')).toBe('Q');
    expect(formatKeyCode('Digit1')).toBe('1');
    expect(formatKeyCode('Space')).toBe('Space');
    expect(formatKeyCode('Tab')).toBe('Tab');
    expect(formatKeyCode('ArrowUp')).toBe('↑');
    expect(formatKeyCode('Numpad4')).toBe('Num4');
    expect(formatKeyCode('Backquote')).toBe('`');
  });

  it('applies presets and notifies subscribers', () => {
    const storage = createMemoryStorage();
    const store = new KeybindStore(storage);
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.applyPreset('poe-classic');
    expect(store.getPresetId()).toBe('poe-classic');
    expect(store.getPrimaryLabel('lifeFlask')).toBe('1');
    expect(store.getPrimaryLabel('manaFlask')).toBe('2');
    expect(store.getPrimaryLabel('cleave')).toBe('Q');
    expect(store.getPrimaryLabel('fireball')).toBe('W');
    expect(store.getPrimaryLabel('frostNova')).toBe('E');
    expect(store.getPrimaryLabel('flameDash')).toBe('R');
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    store.applyPreset('diablo-iv');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getPrimaryLabel('lifeFlask')).toBe('Q');
  });

  it('automatically swaps keys on conflict so no action becomes unbound', () => {
    const store = new KeybindStore(createMemoryStorage());
    // Default: cleave = KeyQ (secondary Digit1), lifeFlask = KeyF (secondary Digit5)
    const result = store.rebind('lifeFlask', 'KeyQ');
    expect(result.changed).toBe(true);
    expect(result.swappedWith).toEqual({ action: 'cleave', previousCode: 'KeyF' });
    expect(store.getBinding('lifeFlask').primary).toBe('KeyQ');
    expect(store.getBinding('cleave').primary).toBe('KeyF');
    expect(store.getPresetId()).toBe('custom');
    expect(store.getActionForCode('KeyQ')).toBe('lifeFlask');
    expect(store.getActionForCode('KeyF')).toBe('cleave');
  });

  it('rejects Escape and other reserved keys without modifying bindings', () => {
    const store = new KeybindStore(createMemoryStorage());
    const result = store.rebind('lifeFlask', 'Escape');
    expect(result.changed).toBe(false);
    expect(result.rejectedReason).toBe('reserved');
    expect(store.getBinding('lifeFlask').primary).toBe('KeyF');
  });

  it('persists custom bindings to localStorage and hydrates them on reload', () => {
    const storage = createMemoryStorage();
    const store1 = new KeybindStore(storage);
    store1.applyPreset('poe-classic');
    store1.rebind('quickLoot', 'KeyV');

    const raw = storage.getItem(KEYBIND_STORAGE_KEY);
    expect(raw).toBeTruthy();

    const store2 = new KeybindStore(storage);
    expect(store2.getPresetId()).toBe('custom');
    expect(store2.getBasePresetId()).toBe('poe-classic');
    expect(store2.getBinding('quickLoot').primary).toBe('KeyV');
    expect(store2.getBinding('lifeFlask').primary).toBe('Digit1');
    expect(store2.getBinding('fireball').primary).toBe('KeyW');
  });

  it('falls back to Ashen Default when stored data is invalid or corrupt', () => {
    const corruptStore = new KeybindStore(
      createMemoryStorage({ [KEYBIND_STORAGE_KEY]: '{not valid json' })
    );
    expect(corruptStore.getPresetId()).toBe('ashen-default');
    expect(corruptStore.getBinding('cleave').primary).toBe('KeyQ');

    const incompleteStore = new KeybindStore(
      createMemoryStorage({
        [KEYBIND_STORAGE_KEY]: JSON.stringify({
          version: 1,
          presetId: 'custom',
          bindings: { cleave: { primary: 'KeyQ' } },
        }),
      })
    );
    expect(incompleteStore.getPresetId()).toBe('ashen-default');
    expect(incompleteStore.getBinding('lifeFlask').primary).toBe('KeyF');

    const reservedStore = new KeybindStore(
      createMemoryStorage({
        [KEYBIND_STORAGE_KEY]: JSON.stringify({
          version: 1,
          presetId: 'custom',
          bindings: {
            ...KEYBIND_PRESETS['ashen-default'].bindings,
            lifeFlask: { primary: 'Escape' },
          },
        }),
      })
    );
    expect(reservedStore.getPresetId()).toBe('ashen-default');
    expect(reservedStore.getBinding('lifeFlask').primary).toBe('KeyF');
  });

  it('resets to Ashen Default and supports isActionPressed for movement', () => {
    const store = new KeybindStore(createMemoryStorage());
    store.applyPreset('poe-classic');
    expect(store.isActionPressed('moveUp', new Set(['KeyW']))).toBe(false);
    expect(store.isActionPressed('moveUp', new Set(['ArrowUp']))).toBe(true);

    store.resetToDefaults();
    expect(store.getPresetId()).toBe('ashen-default');
    expect(store.isActionPressed('moveUp', new Set(['KeyW']))).toBe(true);
    expect(store.isActionPressed('moveUp', new Set(['ArrowUp']))).toBe(true);
  });

  it('formats skill tooltips with live primary key and mouse hints', () => {
    const store = new KeybindStore(createMemoryStorage());
    expect(store.formatSkillHotkey('cleave')).toBe('Q / 1 / LMB');
    expect(store.formatSkillHotkey('fireball')).toBe('2 / RMB');

    store.applyPreset('poe-classic');
    expect(store.formatSkillHotkey('cleave')).toBe('Q / LMB');
    expect(store.formatSkillHotkey('fireball')).toBe('W / RMB');
    expect(store.formatSkillHotkey('flameDash')).toBe('R / Space');
  });
});
