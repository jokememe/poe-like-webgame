export type ShadowQuality = 'off' | 'low' | 'high';

export interface GameSettings {
  masterVolume: number;
  sfxVolume: number;
  uiVolume: number;
  muted: boolean;
  shadowQuality: ShadowQuality;
  bloomEnabled: boolean;
  screenShakeEnabled: boolean;
  floatingCombatTextEnabled: boolean;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const SETTINGS_STORAGE_KEY = 'ashen-path-settings-v1';

export const DEFAULT_SETTINGS: Readonly<GameSettings> = Object.freeze({
  masterVolume: 80,
  sfxVolume: 75,
  uiVolume: 65,
  muted: false,
  shadowQuality: 'high',
  bloomEnabled: true,
  screenShakeEnabled: true,
  floatingCombatTextEnabled: true,
});

function clampVolume(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.round(Math.max(0, Math.min(100, value)));
}

function parseShadowQuality(value: unknown, fallback: ShadowQuality): ShadowQuality {
  if (value === 'off' || value === 'low' || value === 'high') {
    return value;
  }
  return fallback;
}

function parseBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

export function sanitizeSettings(raw: unknown): GameSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  return {
    masterVolume: clampVolume(obj.masterVolume, DEFAULT_SETTINGS.masterVolume),
    sfxVolume: clampVolume(obj.sfxVolume, DEFAULT_SETTINGS.sfxVolume),
    uiVolume: clampVolume(obj.uiVolume, DEFAULT_SETTINGS.uiVolume),
    muted: parseBoolean(obj.muted, DEFAULT_SETTINGS.muted),
    shadowQuality: parseShadowQuality(obj.shadowQuality, DEFAULT_SETTINGS.shadowQuality),
    bloomEnabled: parseBoolean(obj.bloomEnabled, DEFAULT_SETTINGS.bloomEnabled),
    screenShakeEnabled: parseBoolean(obj.screenShakeEnabled, DEFAULT_SETTINGS.screenShakeEnabled),
    floatingCombatTextEnabled: parseBoolean(
      obj.floatingCombatTextEnabled,
      DEFAULT_SETTINGS.floatingCombatTextEnabled
    ),
  };
}

function resolveDefaultStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadSettings(storage?: StorageLike | null): GameSettings {
  const target = storage === undefined ? resolveDefaultStorage() : storage;
  if (!target) return { ...DEFAULT_SETTINGS };
  try {
    const raw = target.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed: unknown = JSON.parse(raw);
    return sanitizeSettings(parsed);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings, storage?: StorageLike | null): boolean {
  const target = storage === undefined ? resolveDefaultStorage() : storage;
  if (!target) return false;
  try {
    target.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(sanitizeSettings(settings)));
    return true;
  } catch {
    return false;
  }
}

export type SettingsListener = (settings: GameSettings) => void;

export class SettingsStore {
  private current: GameSettings;
  private listeners = new Set<SettingsListener>();
  private storage: StorageLike | null;

  constructor(storage?: StorageLike | null) {
    this.storage = storage === undefined ? resolveDefaultStorage() : storage;
    this.current = loadSettings(this.storage);
  }

  public get(): GameSettings {
    return { ...this.current };
  }

  public update(patch: Partial<GameSettings>): GameSettings {
    const next = sanitizeSettings({ ...this.current, ...patch });
    this.current = next;
    saveSettings(next, this.storage);
    this.notify();
    return this.get();
  }

  public reset(): GameSettings {
    this.current = { ...DEFAULT_SETTINGS };
    saveSettings(this.current, this.storage);
    this.notify();
    return this.get();
  }

  public subscribe(listener: SettingsListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    const snapshot = this.get();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}
