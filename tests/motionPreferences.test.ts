import { describe, expect, it, vi } from 'vitest';
import {
  MOTION_PREF_STORAGE_KEY,
  MotionPreferences,
  REDUCED_MOTION_QUERY,
} from '../src/game/motionPreferences';
import { BOSS_TELEGRAPH_PULSE_RAD_PER_SEC } from '../src/render/threeRenderer';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    snapshot: () => Object.fromEntries(map.entries()),
  };
}

function createFakeRootElement() {
  const attrs = new Map<string, string>();
  return {
    setAttribute: (name: string, value: string) => {
      attrs.set(name, value);
    },
    getAttribute: (name: string) => attrs.get(name) ?? null,
  } as unknown as HTMLElement & { getAttribute: (name: string) => string | null };
}

function createMockMatchMedia(initialMatches: boolean, legacyOnly = false) {
  let matches = initialMatches;
  const listeners = new Set<(e: MediaQueryListEvent) => void>();

  const mql = {
    get matches() {
      return matches;
    },
    media: REDUCED_MOTION_QUERY,
    ...(legacyOnly
      ? {
          addListener: (cb: (e: MediaQueryListEvent) => void) => listeners.add(cb),
          removeListener: (cb: (e: MediaQueryListEvent) => void) => listeners.delete(cb),
        }
      : {
          addEventListener: (_type: string, cb: (e: MediaQueryListEvent) => void) =>
            listeners.add(cb),
          removeEventListener: (_type: string, cb: (e: MediaQueryListEvent) => void) =>
            listeners.delete(cb),
        }),
  } as unknown as MediaQueryList;

  return {
    matchMedia: (_query: string) => mql,
    emitChange: (nextMatches: boolean) => {
      matches = nextMatches;
      const evt = { matches: nextMatches, media: REDUCED_MOTION_QUERY } as MediaQueryListEvent;
      for (const cb of listeners) cb(evt);
    },
    listenerCount: () => listeners.size,
  };
}

describe('MotionPreferences Store', () => {
  it('activates reduced motion automatically when OS prefers-reduced-motion: reduce is set', () => {
    const storage = createMemoryStorage();
    const root = createFakeRootElement();
    const mm = createMockMatchMedia(true);

    const prefs = new MotionPreferences({ storage, matchMedia: mm.matchMedia, rootElement: root });
    expect(prefs.isReducedMotion()).toBe(true);
    expect(prefs.isOsReducedMotion()).toBe(true);
    expect(prefs.hasUserOverride()).toBe(false);
    expect(root.getAttribute('data-reduced-motion')).toBe('true');

    prefs.dispose();
    expect(mm.listenerCount()).toBe(0);
  });

  it('persists manual toggle override in localStorage and restores it across reloads', () => {
    const storage = createMemoryStorage();
    const root1 = createFakeRootElement();
    const mm = createMockMatchMedia(false);

    const prefs1 = new MotionPreferences({ storage, matchMedia: mm.matchMedia, rootElement: root1 });
    expect(prefs1.isReducedMotion()).toBe(false);
    expect(root1.getAttribute('data-reduced-motion')).toBe('false');

    const listener = vi.fn();
    prefs1.subscribe(listener);

    expect(prefs1.toggle()).toBe(true);
    expect(prefs1.hasUserOverride()).toBe(true);
    expect(root1.getAttribute('data-reduced-motion')).toBe('true');
    expect(storage.getItem(MOTION_PREF_STORAGE_KEY)).toBe('true');
    expect(listener).toHaveBeenCalledWith(true);

    // Simulate reload with a fresh store instance reading the same storage
    const root2 = createFakeRootElement();
    const prefs2 = new MotionPreferences({ storage, matchMedia: mm.matchMedia, rootElement: root2 });
    expect(prefs2.isReducedMotion()).toBe(true);
    expect(prefs2.hasUserOverride()).toBe(true);
    expect(root2.getAttribute('data-reduced-motion')).toBe('true');

    prefs1.dispose();
    prefs2.dispose();
  });

  it('updates live when OS preference changes and no manual override is saved', () => {
    const storage = createMemoryStorage();
    const root = createFakeRootElement();
    const mm = createMockMatchMedia(false);

    const prefs = new MotionPreferences({ storage, matchMedia: mm.matchMedia, rootElement: root });
    const listener = vi.fn();
    prefs.subscribe(listener);

    mm.emitChange(true);
    expect(prefs.isReducedMotion()).toBe(true);
    expect(root.getAttribute('data-reduced-motion')).toBe('true');
    expect(listener).toHaveBeenCalledWith(true);

    // Once user sets an explicit override, OS changes do not overwrite it
    prefs.setReducedMotion(false);
    expect(prefs.isReducedMotion()).toBe(false);
    listener.mockClear();

    mm.emitChange(false);
    mm.emitChange(true);
    expect(prefs.isReducedMotion()).toBe(false);
    expect(listener).not.toHaveBeenCalled();

    // Clearing override returns to current OS preference (true)
    expect(prefs.clearOverride()).toBe(true);
    expect(prefs.hasUserOverride()).toBe(false);
    expect(storage.getItem(MOTION_PREF_STORAGE_KEY)).toBeNull();
    expect(root.getAttribute('data-reduced-motion')).toBe('true');

    prefs.dispose();
  });

  it('supports legacy MediaQueryList.addListener fallback and safely handles throwing localStorage', () => {
    const throwingStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };
    const root = createFakeRootElement();
    const mm = createMockMatchMedia(false, true);

    const prefs = new MotionPreferences({
      storage: throwingStorage,
      matchMedia: mm.matchMedia,
      rootElement: root,
    });
    expect(prefs.isReducedMotion()).toBe(false);
    expect(mm.listenerCount()).toBe(1);

    mm.emitChange(true);
    expect(prefs.isReducedMotion()).toBe(true);
    expect(() => prefs.toggle()).not.toThrow();
    expect(prefs.isReducedMotion()).toBe(false);

    prefs.dispose();
    expect(mm.listenerCount()).toBe(0);
  });

  it('clamps boss telegraph pulse frequency strictly below 1.5 Hz', () => {
    const hz = BOSS_TELEGRAPH_PULSE_RAD_PER_SEC / (2 * Math.PI);
    expect(hz).toBeGreaterThan(0);
    expect(hz).toBeLessThan(1.5);
  });
});
