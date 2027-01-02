import type { SkillId } from './types';

export type KeybindAction =
  | 'cleave'
  | 'fireball'
  | 'frostNova'
  | 'flameDash'
  | 'lifeFlask'
  | 'manaFlask'
  | 'quickLoot'
  | 'moveUp'
  | 'moveDown'
  | 'moveLeft'
  | 'moveRight'
  | 'toggleInventory'
  | 'toggleGems'
  | 'togglePassives'
  | 'toggleMinimap'
  | 'toggleHelp'
  | 'toggleMute';

export type KeybindSection = 'combat' | 'flasks' | 'movement' | 'panels';

export type BuiltinPresetId = 'ashen-default' | 'poe-classic' | 'diablo-iv' | 'last-epoch';
export type PresetId = BuiltinPresetId | 'custom';

export interface KeyBinding {
  primary: string;
  secondary?: string;
}

export type KeybindMap = Record<KeybindAction, KeyBinding>;

export interface KeybindActionMeta {
  action: KeybindAction;
  label: string;
  section: KeybindSection;
  mouseHint?: string;
}

export interface KeybindPresetDefinition {
  id: BuiltinPresetId;
  name: string;
  bindings: KeybindMap;
}

export interface RebindResult {
  changed: boolean;
  rejectedReason?: 'reserved' | 'invalid';
  action: KeybindAction;
  code: string;
  swappedWith?: {
    action: KeybindAction;
    previousCode: string;
  };
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const KEYBIND_STORAGE_KEY = 'ashen-path.keybinds.v1';
export const KEYBIND_SCHEMA_VERSION = 1;

export const KEYBIND_ACTIONS: readonly KeybindActionMeta[] = [
  { action: 'cleave', label: 'Cleave', section: 'combat', mouseHint: 'LMB' },
  { action: 'fireball', label: 'Fireball', section: 'combat', mouseHint: 'RMB' },
  { action: 'frostNova', label: 'Frost Nova', section: 'combat' },
  { action: 'flameDash', label: 'Flame Dash', section: 'combat' },
  { action: 'lifeFlask', label: 'Life Flask', section: 'flasks' },
  { action: 'manaFlask', label: 'Mana Flask', section: 'flasks' },
  { action: 'quickLoot', label: 'Quick-loot', section: 'flasks' },
  { action: 'moveUp', label: 'Move Up', section: 'movement' },
  { action: 'moveDown', label: 'Move Down', section: 'movement' },
  { action: 'moveLeft', label: 'Move Left', section: 'movement' },
  { action: 'moveRight', label: 'Move Right', section: 'movement' },
  { action: 'toggleInventory', label: 'Inventory', section: 'panels' },
  { action: 'toggleGems', label: 'Gems', section: 'panels' },
  { action: 'togglePassives', label: 'Passives', section: 'panels' },
  { action: 'toggleMinimap', label: 'Map', section: 'panels' },
  { action: 'toggleHelp', label: 'Controls', section: 'panels' },
  { action: 'toggleMute', label: 'Audio', section: 'panels' },
] as const;

export const KEYBIND_ACTION_META: Record<KeybindAction, KeybindActionMeta> = KEYBIND_ACTIONS.reduce(
  (acc, item) => {
    acc[item.action] = item;
    return acc;
  },
  {} as Record<KeybindAction, KeybindActionMeta>
);

export const ALL_KEYBIND_ACTIONS: readonly KeybindAction[] = KEYBIND_ACTIONS.map((a) => a.action);

export const KEYBIND_PRESETS: Record<BuiltinPresetId, KeybindPresetDefinition> = {
  'ashen-default': {
    id: 'ashen-default',
    name: 'Ashen Default',
    bindings: {
      cleave: { primary: 'KeyQ', secondary: 'Digit1' },
      fireball: { primary: 'Digit2' },
      frostNova: { primary: 'KeyE', secondary: 'Digit3' },
      flameDash: { primary: 'Space', secondary: 'KeyR' },
      lifeFlask: { primary: 'KeyF', secondary: 'Digit5' },
      manaFlask: { primary: 'KeyG', secondary: 'Digit6' },
      quickLoot: { primary: 'KeyZ' },
      moveUp: { primary: 'KeyW', secondary: 'ArrowUp' },
      moveDown: { primary: 'KeyS', secondary: 'ArrowDown' },
      moveLeft: { primary: 'KeyA', secondary: 'ArrowLeft' },
      moveRight: { primary: 'KeyD', secondary: 'ArrowRight' },
      toggleInventory: { primary: 'KeyI' },
      toggleGems: { primary: 'KeyK' },
      togglePassives: { primary: 'KeyP', secondary: 'KeyT' },
      toggleMinimap: { primary: 'Tab' },
      toggleHelp: { primary: 'KeyH' },
      toggleMute: { primary: 'KeyM' },
    },
  },
  'poe-classic': {
    id: 'poe-classic',
    name: 'Path of Exile Classic',
    bindings: {
      cleave: { primary: 'KeyQ' },
      fireball: { primary: 'KeyW' },
      frostNova: { primary: 'KeyE' },
      flameDash: { primary: 'KeyR', secondary: 'Space' },
      lifeFlask: { primary: 'Digit1' },
      manaFlask: { primary: 'Digit2' },
      quickLoot: { primary: 'KeyZ' },
      moveUp: { primary: 'ArrowUp' },
      moveDown: { primary: 'ArrowDown' },
      moveLeft: { primary: 'ArrowLeft' },
      moveRight: { primary: 'ArrowRight' },
      toggleInventory: { primary: 'KeyI' },
      toggleGems: { primary: 'KeyK' },
      togglePassives: { primary: 'KeyP' },
      toggleMinimap: { primary: 'Tab' },
      toggleHelp: { primary: 'KeyH' },
      toggleMute: { primary: 'KeyM' },
    },
  },
  'diablo-iv': {
    id: 'diablo-iv',
    name: 'Diablo IV',
    bindings: {
      cleave: { primary: 'Digit1' },
      fireball: { primary: 'Digit2' },
      frostNova: { primary: 'Digit3' },
      flameDash: { primary: 'Space', secondary: 'Digit4' },
      lifeFlask: { primary: 'KeyQ' },
      manaFlask: { primary: 'KeyE' },
      quickLoot: { primary: 'KeyF' },
      moveUp: { primary: 'KeyW', secondary: 'ArrowUp' },
      moveDown: { primary: 'KeyS', secondary: 'ArrowDown' },
      moveLeft: { primary: 'KeyA', secondary: 'ArrowLeft' },
      moveRight: { primary: 'KeyD', secondary: 'ArrowRight' },
      toggleInventory: { primary: 'KeyI' },
      toggleGems: { primary: 'KeyK' },
      togglePassives: { primary: 'KeyP' },
      toggleMinimap: { primary: 'Tab' },
      toggleHelp: { primary: 'KeyH' },
      toggleMute: { primary: 'KeyM' },
    },
  },
  'last-epoch': {
    id: 'last-epoch',
    name: 'Last Epoch',
    bindings: {
      cleave: { primary: 'KeyQ' },
      fireball: { primary: 'KeyW' },
      frostNova: { primary: 'KeyE' },
      flameDash: { primary: 'Space', secondary: 'KeyR' },
      lifeFlask: { primary: 'Digit1' },
      manaFlask: { primary: 'Digit2' },
      quickLoot: { primary: 'KeyZ' },
      moveUp: { primary: 'ArrowUp' },
      moveDown: { primary: 'ArrowDown' },
      moveLeft: { primary: 'ArrowLeft' },
      moveRight: { primary: 'ArrowRight' },
      toggleInventory: { primary: 'KeyI' },
      toggleGems: { primary: 'KeyS' },
      togglePassives: { primary: 'KeyP' },
      toggleMinimap: { primary: 'Tab' },
      toggleHelp: { primary: 'KeyH' },
      toggleMute: { primary: 'KeyM' },
    },
  },
};

export const BUILTIN_PRESET_ORDER: readonly BuiltinPresetId[] = [
  'ashen-default',
  'poe-classic',
  'diablo-iv',
  'last-epoch',
] as const;

const RESERVED_KEY_CODES = new Set<string>([
  'Escape',
  'MetaLeft',
  'MetaRight',
  'OSLeft',
  'OSRight',
  'Unidentified',
]);

const SPECIAL_KEY_LABELS: Record<string, string> = {
  Space: 'Space',
  Tab: 'Tab',
  Enter: 'Enter',
  NumpadEnter: 'NumEnter',
  Backspace: 'Bksp',
  CapsLock: 'Caps',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  ShiftLeft: 'LShift',
  ShiftRight: 'RShift',
  ControlLeft: 'LCtrl',
  ControlRight: 'RCtrl',
  AltLeft: 'LAlt',
  AltRight: 'RAlt',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Insert: 'Ins',
  Delete: 'Del',
  Home: 'Home',
  End: 'End',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
};

export function isReservedKeyCode(code: string): boolean {
  return !code || RESERVED_KEY_CODES.has(code);
}

export function formatKeyCode(code: string): string {
  if (!code) return '—';
  if (SPECIAL_KEY_LABELS[code]) return SPECIAL_KEY_LABELS[code];
  if (code.startsWith('Key') && code.length === 4) {
    return code.slice(3).toUpperCase();
  }
  if (code.startsWith('Digit') && code.length === 6) {
    return code.slice(5);
  }
  if (code.startsWith('Numpad') && code.length > 6) {
    return `Num${code.slice(6)}`;
  }
  return code;
}

function cloneBindings(source: KeybindMap): KeybindMap {
  const copy = {} as KeybindMap;
  for (const action of ALL_KEYBIND_ACTIONS) {
    const b = source[action];
    copy[action] = b.secondary ? { primary: b.primary, secondary: b.secondary } : { primary: b.primary };
  }
  return copy;
}

function isBuiltinPresetId(value: unknown): value is BuiltinPresetId {
  return typeof value === 'string' && value in KEYBIND_PRESETS;
}

function isPresetId(value: unknown): value is PresetId {
  return value === 'custom' || isBuiltinPresetId(value);
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore storage access errors (e.g. private browsing restrictions)
  }
  return null;
}

interface PersistedKeybindPayload {
  version: number;
  presetId: PresetId;
  basePresetId?: BuiltinPresetId;
  bindings: KeybindMap;
}

export type KeybindListener = () => void;

export class KeybindStore {
  private bindings: KeybindMap;
  private presetId: PresetId;
  private basePresetId: BuiltinPresetId;
  private storage: StorageLike | null;
  private listeners = new Set<KeybindListener>();

  constructor(storage?: StorageLike | null) {
    this.storage = storage === undefined ? getDefaultStorage() : storage;
    this.presetId = 'ashen-default';
    this.basePresetId = 'ashen-default';
    this.bindings = cloneBindings(KEYBIND_PRESETS['ashen-default'].bindings);
    this.loadFromStorage();
  }

  public getBinding(action: KeybindAction): KeyBinding {
    const b = this.bindings[action];
    return b.secondary ? { primary: b.primary, secondary: b.secondary } : { primary: b.primary };
  }

  public getAllBindings(): KeybindMap {
    return cloneBindings(this.bindings);
  }

  public getPrimaryLabel(action: KeybindAction): string {
    return formatKeyCode(this.bindings[action].primary);
  }

  public formatSkillHotkey(skillId: SkillId): string {
    const binding = this.bindings[skillId];
    const parts = [formatKeyCode(binding.primary)];
    if (binding.secondary) {
      parts.push(formatKeyCode(binding.secondary));
    }
    const mouseHint = KEYBIND_ACTION_META[skillId].mouseHint;
    if (mouseHint) {
      parts.push(mouseHint);
    }
    return parts.join(' / ');
  }

  public getPresetId(): PresetId {
    return this.presetId;
  }

  public getBasePresetId(): BuiltinPresetId {
    return this.basePresetId;
  }

  public getActionForCode(code: string): KeybindAction | null {
    for (const action of ALL_KEYBIND_ACTIONS) {
      const b = this.bindings[action];
      if (b.primary === code || b.secondary === code) {
        return action;
      }
    }
    return null;
  }

  public isActionPressed(action: KeybindAction, pressedKeys: ReadonlySet<string>): boolean {
    const b = this.bindings[action];
    if (pressedKeys.has(b.primary)) return true;
    if (b.secondary && pressedKeys.has(b.secondary)) return true;
    return false;
  }

  public rebind(action: KeybindAction, newCode: string): RebindResult {
    if (!newCode || typeof newCode !== 'string') {
      return { changed: false, rejectedReason: 'invalid', action, code: newCode };
    }
    if (isReservedKeyCode(newCode)) {
      return { changed: false, rejectedReason: 'reserved', action, code: newCode };
    }

    const current = this.bindings[action];
    if (current.primary === newCode) {
      return { changed: false, action, code: newCode };
    }

    const previousPrimary = current.primary;
    let swappedWith: RebindResult['swappedWith'];

    if (current.secondary === newCode) {
      current.primary = newCode;
      current.secondary = previousPrimary;
    } else {
      for (const otherAction of ALL_KEYBIND_ACTIONS) {
        if (otherAction === action) continue;
        const other = this.bindings[otherAction];
        if (other.primary === newCode) {
          other.primary = previousPrimary;
          if (other.secondary === previousPrimary) {
            delete other.secondary;
          }
          swappedWith = { action: otherAction, previousCode: previousPrimary };
          break;
        }
        if (other.secondary === newCode) {
          if (other.primary === previousPrimary) {
            delete other.secondary;
          } else {
            other.secondary = previousPrimary;
          }
          swappedWith = { action: otherAction, previousCode: previousPrimary };
          break;
        }
      }
      current.primary = newCode;
    }

    this.presetId = 'custom';
    this.saveToStorage();
    this.notify();

    return {
      changed: true,
      action,
      code: newCode,
      swappedWith,
    };
  }

  public applyPreset(presetId: BuiltinPresetId): void {
    const preset = KEYBIND_PRESETS[presetId];
    if (!preset) return;
    this.presetId = presetId;
    this.basePresetId = presetId;
    this.bindings = cloneBindings(preset.bindings);
    this.saveToStorage();
    this.notify();
  }

  public resetToDefaults(): void {
    this.applyPreset('ashen-default');
  }

  public subscribe(listener: KeybindListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private loadFromStorage(): void {
    if (!this.storage) return;
    try {
      const raw = this.storage.getItem(KEYBIND_STORAGE_KEY);
      if (!raw) return;

      const parsed = JSON.parse(raw) as Partial<PersistedKeybindPayload>;
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        parsed.version !== KEYBIND_SCHEMA_VERSION ||
        !isPresetId(parsed.presetId) ||
        !parsed.bindings ||
        typeof parsed.bindings !== 'object'
      ) {
        return;
      }

      const validated = {} as KeybindMap;
      for (const action of ALL_KEYBIND_ACTIONS) {
        const entry = (parsed.bindings as Record<string, unknown>)[action];
        if (!entry || typeof entry !== 'object') {
          return;
        }
        const primary = (entry as { primary?: unknown }).primary;
        const secondary = (entry as { secondary?: unknown }).secondary;
        if (typeof primary !== 'string' || primary.length === 0 || isReservedKeyCode(primary)) {
          return;
        }
        if (secondary !== undefined) {
          if (typeof secondary !== 'string' || secondary.length === 0 || isReservedKeyCode(secondary)) {
            return;
          }
          validated[action] = { primary, secondary };
        } else {
          validated[action] = { primary };
        }
      }

      this.bindings = validated;
      this.presetId = parsed.presetId;
      this.basePresetId = isBuiltinPresetId(parsed.basePresetId)
        ? parsed.basePresetId
        : isBuiltinPresetId(parsed.presetId)
          ? parsed.presetId
          : 'ashen-default';
    } catch {
      // Fall back to Ashen Default if stored data is corrupt or inaccessible
      this.presetId = 'ashen-default';
      this.basePresetId = 'ashen-default';
      this.bindings = cloneBindings(KEYBIND_PRESETS['ashen-default'].bindings);
    }
  }

  private saveToStorage(): void {
    if (!this.storage) return;
    try {
      const payload: PersistedKeybindPayload = {
        version: KEYBIND_SCHEMA_VERSION,
        presetId: this.presetId,
        basePresetId: this.basePresetId,
        bindings: this.bindings,
      };
      this.storage.setItem(KEYBIND_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota or security errors
    }
  }
}
