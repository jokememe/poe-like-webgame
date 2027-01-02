export const MOTION_PREF_STORAGE_KEY = 'ashen-path:reduced-motion';
export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export type MotionListener = (reduced: boolean) => void;

export interface MotionPreferencesOptions {
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  matchMedia?: ((query: string) => MediaQueryList) | null;
  rootElement?: HTMLElement | null;
}

export class MotionPreferences {
  private osReducedMotion = false;
  private userOverride: boolean | null = null;
  private listeners = new Set<MotionListener>();
  private mediaQueryList: MediaQueryList | null = null;
  private storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  private rootElement: HTMLElement | null;
  private readonly handleMediaChange = (event: MediaQueryListEvent): void => {
    const nextOs = Boolean(event.matches);
    if (this.osReducedMotion === nextOs) return;
    const prevEffective = this.isReducedMotion();
    this.osReducedMotion = nextOs;
    const nextEffective = this.isReducedMotion();
    this.syncDomAttribute();
    if (prevEffective !== nextEffective) {
      this.notify();
    }
  };

  constructor(options: MotionPreferencesOptions = {}) {
    this.storage =
      options.storage !== undefined
        ? options.storage
        : typeof window !== 'undefined'
          ? this.resolveSafeLocalStorage()
          : null;

    this.rootElement =
      options.rootElement !== undefined
        ? options.rootElement
        : typeof document !== 'undefined'
          ? document.documentElement
          : null;

    const matchMediaFn =
      options.matchMedia !== undefined
        ? options.matchMedia
        : typeof window !== 'undefined' && typeof window.matchMedia === 'function'
          ? window.matchMedia.bind(window)
          : null;

    if (matchMediaFn) {
      try {
        const mql = matchMediaFn(REDUCED_MOTION_QUERY);
        this.mediaQueryList = mql;
        this.osReducedMotion = Boolean(mql.matches);
        if (typeof mql.addEventListener === 'function') {
          mql.addEventListener('change', this.handleMediaChange);
        } else if (typeof mql.addListener === 'function') {
          mql.addListener(this.handleMediaChange);
        }
      } catch {
        this.mediaQueryList = null;
        this.osReducedMotion = false;
      }
    }

    this.userOverride = this.readStoredOverride();
    this.syncDomAttribute();
  }

  private resolveSafeLocalStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  }

  private readStoredOverride(): boolean | null {
    if (!this.storage) return null;
    try {
      const raw = this.storage.getItem(MOTION_PREF_STORAGE_KEY);
      if (raw === 'true') return true;
      if (raw === 'false') return false;
      return null;
    } catch {
      return null;
    }
  }

  private writeStoredOverride(value: boolean | null): void {
    if (!this.storage) return;
    try {
      if (value === null) {
        this.storage.removeItem(MOTION_PREF_STORAGE_KEY);
      } else {
        this.storage.setItem(MOTION_PREF_STORAGE_KEY, value ? 'true' : 'false');
      }
    } catch {
      // Ignore storage errors in private browsing or restricted sandboxes
    }
  }

  public isReducedMotion(): boolean {
    return this.userOverride !== null ? this.userOverride : this.osReducedMotion;
  }

  public isOsReducedMotion(): boolean {
    return this.osReducedMotion;
  }

  public hasUserOverride(): boolean {
    return this.userOverride !== null;
  }

  public setReducedMotion(reduced: boolean): boolean {
    const prevEffective = this.isReducedMotion();
    this.userOverride = reduced;
    this.writeStoredOverride(reduced);
    this.syncDomAttribute();
    const nextEffective = this.isReducedMotion();
    if (prevEffective !== nextEffective) {
      this.notify();
    }
    return nextEffective;
  }

  public toggle(): boolean {
    return this.setReducedMotion(!this.isReducedMotion());
  }

  public clearOverride(): boolean {
    const prevEffective = this.isReducedMotion();
    this.userOverride = null;
    this.writeStoredOverride(null);
    this.syncDomAttribute();
    const nextEffective = this.isReducedMotion();
    if (prevEffective !== nextEffective) {
      this.notify();
    }
    return nextEffective;
  }

  public subscribe(listener: MotionListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public syncDomAttribute(): void {
    if (!this.rootElement) return;
    this.rootElement.setAttribute(
      'data-reduced-motion',
      this.isReducedMotion() ? 'true' : 'false'
    );
  }

  public dispose(): void {
    if (this.mediaQueryList) {
      try {
        if (typeof this.mediaQueryList.removeEventListener === 'function') {
          this.mediaQueryList.removeEventListener('change', this.handleMediaChange);
        } else if (typeof this.mediaQueryList.removeListener === 'function') {
          this.mediaQueryList.removeListener(this.handleMediaChange);
        }
      } catch {
        // Ignore cleanup errors
      }
      this.mediaQueryList = null;
    }
    this.listeners.clear();
  }

  private notify(): void {
    const reduced = this.isReducedMotion();
    for (const listener of this.listeners) {
      listener(reduced);
    }
  }
}

export const motionPreferences = new MotionPreferences();
