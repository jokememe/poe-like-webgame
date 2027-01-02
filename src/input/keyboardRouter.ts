import type { SkillId } from '../game/types';

export type ShortcutActionId =
  | 'castCleave'
  | 'castFireball'
  | 'castFrostNova'
  | 'castFlameDash'
  | 'useLifeFlask'
  | 'useManaFlask'
  | 'pickupLoot'
  | 'toggleMinimap'
  | 'toggleGems'
  | 'toggleInventory'
  | 'togglePassiveTree'
  | 'toggleHelp'
  | 'toggleMute';

export interface KeyBinding {
  code: string;
  alt?: boolean;
  ctrl?: boolean;
  shift?: boolean;
  meta?: boolean;
}

export interface ShortcutSettings {
  singleKeyShortcutsEnabled: boolean;
  requireModifier: boolean;
  bindings: Record<ShortcutActionId, KeyBinding[]>;
}

export interface ActionDefinition {
  id: ShortcutActionId;
  label: string;
  description: string;
  category: 'combat' | 'interface';
  defaultBindings: KeyBinding[];
  mouseHint?: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const STORAGE_KEY = 'ashen-path:keyboard-shortcuts:v1';

export const ACTION_DEFINITIONS: readonly ActionDefinition[] = [
  {
    id: 'castCleave',
    label: 'Cleave',
    description: 'Melee arc, shatters barrels & urns',
    category: 'combat',
    defaultBindings: [{ code: 'KeyQ' }, { code: 'Digit1' }],
    mouseHint: 'LMB',
  },
  {
    id: 'castFireball',
    label: 'Fireball',
    description: 'Explosive projectile (link LMP/Chain)',
    category: 'combat',
    defaultBindings: [{ code: 'Digit2' }],
    mouseHint: 'RMB',
  },
  {
    id: 'castFrostNova',
    label: 'Frost Nova / Interact',
    description: 'Chilling AoE ring / Interact with objects',
    category: 'combat',
    defaultBindings: [{ code: 'KeyE' }, { code: 'Digit3' }],
  },
  {
    id: 'castFlameDash',
    label: 'Flame Dash',
    description: 'Blink + invulnerability frames',
    category: 'combat',
    defaultBindings: [{ code: 'Space' }, { code: 'KeyR' }, { code: 'Digit4' }],
  },
  {
    id: 'useLifeFlask',
    label: 'Life Flask',
    description: 'Drink Life Flask (refills on kills)',
    category: 'combat',
    defaultBindings: [{ code: 'KeyF' }, { code: 'Digit5' }],
  },
  {
    id: 'useManaFlask',
    label: 'Mana Flask',
    description: 'Drink Mana Flask (refills on kills)',
    category: 'combat',
    defaultBindings: [{ code: 'KeyG' }, { code: 'Digit6' }],
  },
  {
    id: 'pickupLoot',
    label: 'Quick-Loot',
    description: 'Pick up nearest ground item or Support Gem',
    category: 'combat',
    defaultBindings: [{ code: 'KeyZ' }],
  },
  {
    id: 'toggleMinimap',
    label: 'Overlay Minimap',
    description: 'Toggle translucent Overlay Minimap',
    category: 'interface',
    defaultBindings: [{ code: 'KeyO' }],
  },
  {
    id: 'toggleGems',
    label: 'Skill & Support Gems',
    description: 'Open Skill & Support Gems Linking Panel',
    category: 'interface',
    defaultBindings: [{ code: 'KeyK' }],
  },
  {
    id: 'toggleInventory',
    label: 'Inventory & Gear',
    description: 'Open Inventory & Equipment (hover to compare)',
    category: 'interface',
    defaultBindings: [{ code: 'KeyI' }],
  },
  {
    id: 'togglePassiveTree',
    label: 'Passive Skill Tree',
    description: 'Open Passive Skill Tree (Pan & Zoom)',
    category: 'interface',
    defaultBindings: [{ code: 'KeyP' }, { code: 'KeyT' }],
  },
  {
    id: 'toggleHelp',
    label: 'Controls & Guide',
    description: 'Open Controls & Shortcut Settings',
    category: 'interface',
    defaultBindings: [{ code: 'KeyH' }],
  },
  {
    id: 'toggleMute',
    label: 'Audio Mute',
    description: 'Toggle Audio Mute',
    category: 'interface',
    defaultBindings: [{ code: 'KeyM' }],
  },
] as const;

const ACTION_DEF_MAP: Record<ShortcutActionId, ActionDefinition> = ACTION_DEFINITIONS.reduce(
  (acc, def) => {
    acc[def.id] = def;
    return acc;
  },
  {} as Record<ShortcutActionId, ActionDefinition>
);

export const SKILL_TO_ACTION: Record<SkillId, ShortcutActionId> = {
  cleave: 'castCleave',
  fireball: 'castFireball',
  frostNova: 'castFrostNova',
  flameDash: 'castFlameDash',
};

const KNOWN_ACTION_IDS = new Set<string>(ACTION_DEFINITIONS.map((d) => d.id));

const MODIFIER_ONLY_CODES = new Set<string>([
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
]);

const RESERVED_CODES = new Set<string>(['Tab', 'Escape']);

const PUNCTUATION_CODES = new Set<string>([
  'Minus',
  'Equal',
  'BracketLeft',
  'BracketRight',
  'Backslash',
  'Semicolon',
  'Quote',
  'Backquote',
  'Comma',
  'Period',
  'Slash',
  'IntlBackslash',
]);

const MOVEMENT_ARROW_CODES = new Set<string>([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

const MOVEMENT_WASD_CODES = new Set<string>(['KeyW', 'KeyA', 'KeyS', 'KeyD']);

export function isModifierOnlyCode(code: string): boolean {
  return MODIFIER_ONLY_CODES.has(code);
}

export function isReservedBindingCode(code: string): boolean {
  return RESERVED_CODES.has(code);
}

export function isCharacterKeyCode(code: string): boolean {
  if (/^Key[A-Z]$/.test(code)) return true;
  if (/^Digit[0-9]$/.test(code)) return true;
  if (/^Numpad[0-9]$/.test(code)) return true;
  return PUNCTUATION_CODES.has(code);
}

export function hasNonShiftModifier(binding: Pick<KeyBinding, 'alt' | 'ctrl' | 'meta'>): boolean {
  return Boolean(binding.alt || binding.ctrl || binding.meta);
}

export function normalizeBinding(raw: KeyBinding): KeyBinding {
  const normalized: KeyBinding = { code: raw.code };
  if (raw.ctrl) normalized.ctrl = true;
  if (raw.alt) normalized.alt = true;
  if (raw.shift) normalized.shift = true;
  if (raw.meta) normalized.meta = true;
  return normalized;
}

export function isValidKeyBinding(value: unknown): value is KeyBinding {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.code !== 'string' || candidate.code.trim().length === 0) return false;
  if (isReservedBindingCode(candidate.code) || isModifierOnlyCode(candidate.code)) return false;
  for (const mod of ['alt', 'ctrl', 'shift', 'meta'] as const) {
    if (candidate[mod] !== undefined && typeof candidate[mod] !== 'boolean') return false;
  }
  return true;
}

export function formatCodeLabel(code: string): string {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^Numpad[0-9]$/.test(code)) return `Num${code.slice(6)}`;
  switch (code) {
    case 'Space':
      return 'Space';
    case 'ArrowUp':
      return 'Up';
    case 'ArrowDown':
      return 'Down';
    case 'ArrowLeft':
      return 'Left';
    case 'ArrowRight':
      return 'Right';
    case 'Minus':
      return '-';
    case 'Equal':
      return '=';
    case 'BracketLeft':
      return '[';
    case 'BracketRight':
      return ']';
    case 'Backslash':
      return '\\';
    case 'Semicolon':
      return ';';
    case 'Quote':
      return "'";
    case 'Backquote':
      return '`';
    case 'Comma':
      return ',';
    case 'Period':
      return '.';
    case 'Slash':
      return '/';
    default:
      return code;
  }
}

export function formatBinding(binding: KeyBinding): string {
  const parts: string[] = [];
  if (binding.ctrl) parts.push('Ctrl');
  if (binding.alt) parts.push('Alt');
  if (binding.shift) parts.push('Shift');
  if (binding.meta) parts.push('Meta');
  parts.push(formatCodeLabel(binding.code));
  return parts.join('+');
}

export function createDefaultSettings(): ShortcutSettings {
  const bindings = {} as Record<ShortcutActionId, KeyBinding[]>;
  for (const def of ACTION_DEFINITIONS) {
    bindings[def.id] = def.defaultBindings.map((b) => normalizeBinding(b));
  }
  return {
    singleKeyShortcutsEnabled: true,
    requireModifier: false,
    bindings,
  };
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export class KeybindingStore {
  private settings: ShortcutSettings;
  private listeners = new Set<() => void>();
  private storage: StorageLike | null;

  constructor(storage?: StorageLike | null) {
    this.storage = storage === undefined ? getDefaultStorage() : storage;
    this.settings = this.load();
  }

  public getSettings(): ShortcutSettings {
    return this.settings;
  }

  public isSingleKeyShortcutsEnabled(): boolean {
    return this.settings.singleKeyShortcutsEnabled;
  }

  public isRequireModifierEnabled(): boolean {
    return this.settings.requireModifier;
  }

  public setSingleKeyShortcutsEnabled(enabled: boolean): void {
    if (this.settings.singleKeyShortcutsEnabled === enabled) return;
    this.settings.singleKeyShortcutsEnabled = enabled;
    this.save();
    this.notify();
  }

  public setRequireModifier(enabled: boolean): void {
    if (this.settings.requireModifier === enabled) return;
    this.settings.requireModifier = enabled;
    this.save();
    this.notify();
  }

  public remapAction(
    actionId: ShortcutActionId,
    binding: KeyBinding
  ): { ok: true; formatted: string } | { ok: false; error: string } {
    if (!KNOWN_ACTION_IDS.has(actionId)) {
      return { ok: false, error: 'Unknown shortcut action.' };
    }
    if (isReservedBindingCode(binding.code)) {
      return {
        ok: false,
        error: `${binding.code} is reserved for navigation and cannot be bound.`,
      };
    }
    if (isModifierOnlyCode(binding.code)) {
      return {
        ok: false,
        error: 'Press a non-modifier key along with any optional modifiers.',
      };
    }
    if (!isValidKeyBinding(binding)) {
      return { ok: false, error: 'Invalid key binding.' };
    }

    const normalized = normalizeBinding(binding);
    this.settings.bindings[actionId] = [normalized];
    this.save();
    this.notify();
    return { ok: true, formatted: formatBinding(normalized) };
  }

  public resetDefaults(): void {
    this.settings = createDefaultSettings();
    this.save();
    this.notify();
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getConfiguredBindings(actionId: ShortcutActionId): KeyBinding[] {
    return this.settings.bindings[actionId] ?? [];
  }

  public getEffectiveBindings(actionId: ShortcutActionId): KeyBinding[] {
    const configured = this.getConfiguredBindings(actionId);
    const effective: KeyBinding[] = [];

    for (const binding of configured) {
      const isUnmodifiedChar =
        isCharacterKeyCode(binding.code) && !hasNonShiftModifier(binding);

      if (isUnmodifiedChar) {
        if (!this.settings.singleKeyShortcutsEnabled) {
          continue;
        }
        if (this.settings.requireModifier) {
          effective.push(normalizeBinding({ ...binding, alt: true }));
          continue;
        }
      }

      effective.push(binding);
    }

    return effective;
  }

  public getPrimaryHint(actionId: ShortcutActionId): string {
    const effective = this.getEffectiveBindings(actionId);
    if (effective.length === 0) return 'Off';
    return formatBinding(effective[0]);
  }

  public getDisplayHint(actionId: ShortcutActionId): string {
    const def = ACTION_DEF_MAP[actionId];
    const effective = this.getEffectiveBindings(actionId);
    const keyLabels = effective.map((b) => formatBinding(b));
    if (def.mouseHint) {
      return keyLabels.length > 0 ? `${keyLabels.join(' / ')} / ${def.mouseHint}` : def.mouseHint;
    }
    return keyLabels.length > 0 ? keyLabels.join(' / ') : 'Off';
  }

  public getSkillSlotHint(skillId: SkillId): string {
    const actionId = SKILL_TO_ACTION[skillId];
    const effective = this.getEffectiveBindings(actionId);
    if (effective.length > 0) {
      return formatBinding(effective[0]);
    }
    return ACTION_DEF_MAP[actionId].mouseHint ?? 'Off';
  }

  public getSkillTooltipHotkey(skillId: SkillId): string {
    return this.getDisplayHint(SKILL_TO_ACTION[skillId]);
  }

  public matchAction(event: Pick<KeyboardEvent, 'code' | 'altKey' | 'ctrlKey' | 'shiftKey' | 'metaKey'>): ShortcutActionId | null {
    for (const def of ACTION_DEFINITIONS) {
      const bindings = this.getEffectiveBindings(def.id);
      for (const binding of bindings) {
        if (
          event.code === binding.code &&
          Boolean(event.ctrlKey) === Boolean(binding.ctrl) &&
          Boolean(event.altKey) === Boolean(binding.alt) &&
          Boolean(event.metaKey) === Boolean(binding.meta) &&
          Boolean(event.shiftKey) === Boolean(binding.shift)
        ) {
          return def.id;
        }
      }
    }
    return null;
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private save(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore storage quota or privacy-mode errors
    }
  }

  private load(): ShortcutSettings {
    const defaults = createDefaultSettings();
    if (!this.storage) return defaults;

    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw) as Partial<ShortcutSettings> | null;
      if (!parsed || typeof parsed !== 'object') return defaults;

      if (typeof parsed.singleKeyShortcutsEnabled === 'boolean') {
        defaults.singleKeyShortcutsEnabled = parsed.singleKeyShortcutsEnabled;
      }
      if (typeof parsed.requireModifier === 'boolean') {
        defaults.requireModifier = parsed.requireModifier;
      }

      if (parsed.bindings && typeof parsed.bindings === 'object') {
        for (const [key, value] of Object.entries(parsed.bindings)) {
          if (!KNOWN_ACTION_IDS.has(key)) continue;
          if (!Array.isArray(value)) continue;
          const validBindings = value
            .filter((entry) => isValidKeyBinding(entry))
            .map((entry) => normalizeBinding(entry));
          if (validBindings.length > 0) {
            defaults.bindings[key as ShortcutActionId] = validBindings;
          }
        }
      }
    } catch {
      return createDefaultSettings();
    }

    return defaults;
  }
}

const INTERACTIVE_SELECTOR = [
  'button',
  'a[href]',
  'input',
  'select',
  'textarea',
  'summary',
  '[contenteditable="true"]',
  '[role="button"]',
  '[role="checkbox"]',
  '[role="switch"]',
  '[role="textbox"]',
  '[role="combobox"]',
  '[role="menuitem"]',
  '[role="tab"]',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

const OPEN_PANEL_OR_MODAL_SELECTOR =
  '.modal-backdrop:not(.hidden), .side-panel:not(.hidden), .passive-modal:not(.hidden)';

export function isInteractiveFocusContext(activeElement: Element | null): boolean {
  if (!activeElement) return false;
  const tagName = activeElement.tagName?.toUpperCase();
  if (tagName === 'BODY' || tagName === 'HTML') return false;
  if (activeElement.id === 'game-canvas') return false;

  if (typeof activeElement.closest === 'function') {
    // Hidden elements cannot be active interactive controls
    if (activeElement.closest('.hidden')) return false;
    if (activeElement.closest(OPEN_PANEL_OR_MODAL_SELECTOR)) return true;
    if (activeElement.closest(INTERACTIVE_SELECTOR)) return true;
  }

  if (typeof activeElement.matches === 'function' && activeElement.matches(INTERACTIVE_SELECTOR)) {
    return true;
  }

  return false;
}

export interface KeyboardRouterHandlers {
  onAction: (action: ShortcutActionId) => void;
  onEscape: () => void;
  onBlur?: () => void;
}

export interface KeyboardRouterTarget {
  addEventListener: Window['addEventListener'];
  removeEventListener: Window['removeEventListener'];
}

export class KeyboardRouter {
  private pressedKeys = new Set<string>();
  private capturingRemap = false;
  private attached = false;

  constructor(
    private store: KeybindingStore,
    private handlers: KeyboardRouterHandlers,
    private win: KeyboardRouterTarget = window,
    private doc: Pick<Document, 'activeElement' | 'visibilityState' | 'addEventListener' | 'removeEventListener'> = document
  ) {}

  public attach(): void {
    if (this.attached) return;
    this.attached = true;
    this.win.addEventListener('keydown', this.handleKeyDown);
    this.win.addEventListener('keyup', this.handleKeyUp);
    this.win.addEventListener('blur', this.handleBlur);
    this.doc.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  public detach(): void {
    if (!this.attached) return;
    this.attached = false;
    this.win.removeEventListener('keydown', this.handleKeyDown);
    this.win.removeEventListener('keyup', this.handleKeyUp);
    this.win.removeEventListener('blur', this.handleBlur);
    this.doc.removeEventListener('visibilitychange', this.handleVisibilityChange);
  }

  public setCapturingRemap(capturing: boolean): void {
    this.capturingRemap = capturing;
    if (capturing) {
      this.clearPressedKeys();
    }
  }

  public clearPressedKeys(): void {
    this.pressedKeys.clear();
  }

  public getPressedKeys(): ReadonlySet<string> {
    return this.pressedKeys;
  }

  public handleKeyDown = (e: KeyboardEvent): void => {
    if (this.capturingRemap) return;

    const code = e.code;

    // Never intercept Tab or Shift+Tab so native sequential focus navigation always works
    if (code === 'Tab') {
      return;
    }

    // Preserve Escape dismissal even when single-character shortcuts are off or focus is in a modal
    if (code === 'Escape' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      if (!e.repeat) {
        this.clearPressedKeys();
        this.handlers.onEscape();
      }
      return;
    }

    // Allow default browser behavior whenever focus is on an interactive control or inside an open panel/modal
    if (isInteractiveFocusContext(this.doc.activeElement)) {
      return;
    }

    const hasSystemModifier = e.ctrlKey || e.altKey || e.metaKey;

    // Movement keys (only in gameplay focus context and without system modifiers)
    if (!hasSystemModifier) {
      if (MOVEMENT_ARROW_CODES.has(code)) {
        e.preventDefault();
        this.pressedKeys.add(code);
        return;
      }
      if (code === 'ShiftLeft' || code === 'ShiftRight') {
        this.pressedKeys.add(code);
        return;
      }
      if (
        MOVEMENT_WASD_CODES.has(code) &&
        this.store.isSingleKeyShortcutsEnabled() &&
        !this.store.isRequireModifierEnabled()
      ) {
        this.pressedKeys.add(code);
      }
    }

    const matchedAction = this.store.matchAction(e);
    if (!matchedAction) {
      return;
    }

    // Prevent browser default for Space or explicitly bound modifier shortcuts in canvas context
    if (code === 'Space' || hasSystemModifier) {
      e.preventDefault();
    }

    if (e.repeat) return;

    this.handlers.onAction(matchedAction);
  };

  public handleKeyUp = (e: KeyboardEvent): void => {
    this.pressedKeys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.clearPressedKeys();
    this.handlers.onBlur?.();
  };

  private handleVisibilityChange = (): void => {
    if (this.doc.visibilityState === 'hidden') {
      this.clearPressedKeys();
      this.handlers.onBlur?.();
    }
  };
}
