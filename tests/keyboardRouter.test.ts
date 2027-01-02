import { describe, expect, it, vi } from 'vitest';
import {
  KeybindingStore,
  KeyboardRouter,
  STORAGE_KEY,
  isInteractiveFocusContext,
  type ShortcutActionId,
  type StorageLike,
} from '../src/input/keyboardRouter';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & {
  data: Record<string, string>;
} {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    getItem: (key: string) => (key in data ? data[key] : null),
    setItem: (key: string, value: string) => {
      data[key] = value;
    },
  };
}

function createFakeElement(opts: {
  tagName: string;
  id?: string;
  selectors?: string[];
  hidden?: boolean;
}): Element {
  const selectors = opts.selectors ?? [];
  return {
    tagName: opts.tagName.toUpperCase(),
    id: opts.id ?? '',
    closest: (selector: string) => {
      if (selector === '.hidden') {
        return opts.hidden ? ({} as Element) : null;
      }
      for (const s of selectors) {
        if (selector.includes(s)) return {} as Element;
      }
      return null;
    },
    matches: (selector: string) => selectors.some((s) => selector.includes(s)),
  } as unknown as Element;
}

function createKeyEvent(
  code: string,
  opts: Partial<{
    altKey: boolean;
    ctrlKey: boolean;
    shiftKey: boolean;
    metaKey: boolean;
    repeat: boolean;
  }> = {}
) {
  let defaultPrevented = false;
  const event = {
    code,
    altKey: Boolean(opts.altKey),
    ctrlKey: Boolean(opts.ctrlKey),
    shiftKey: Boolean(opts.shiftKey),
    metaKey: Boolean(opts.metaKey),
    repeat: Boolean(opts.repeat),
    preventDefault: () => {
      defaultPrevented = true;
    },
    get defaultPrevented() {
      return defaultPrevented;
    },
  };
  return event as unknown as KeyboardEvent;
}

function createRouterHarness(initialActiveElement: Element | null = null, storage?: StorageLike) {
  const store = new KeybindingStore(storage ?? createMemoryStorage());
  const actions: ShortcutActionId[] = [];
  const onEscape = vi.fn();
  const onBlur = vi.fn();
  const winListeners = new Map<string, Set<EventListener>>();
  const docListeners = new Map<string, Set<EventListener>>();

  const fakeWin = {
    addEventListener: (type: string, fn: EventListener) => {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: EventListener) => {
      winListeners.get(type)?.delete(fn);
    },
  };

  const fakeDoc = {
    activeElement: initialActiveElement,
    visibilityState: 'visible' as DocumentVisibilityState,
    addEventListener: (type: string, fn: EventListener) => {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: EventListener) => {
      docListeners.get(type)?.delete(fn);
    },
  };

  const router = new KeyboardRouter(
    store,
    {
      onAction: (action) => actions.push(action),
      onEscape,
      onBlur,
    },
    fakeWin as unknown as Window,
    fakeDoc
  );
  router.attach();

  return {
    store,
    router,
    actions,
    onEscape,
    onBlur,
    fakeDoc,
    dispatchBlur: () => {
      for (const fn of winListeners.get('blur') ?? []) {
        fn({} as Event);
      }
    },
  };
}

describe('KeybindingStore', () => {
  it('defaults minimap toggle to O instead of Tab', () => {
    const store = new KeybindingStore(createMemoryStorage());
    expect(store.getPrimaryHint('toggleMinimap')).toBe('O');
    expect(store.matchAction(createKeyEvent('Tab'))).toBeNull();
    expect(store.matchAction(createKeyEvent('KeyO'))).toBe('toggleMinimap');
  });

  it('rejects Tab, Shift+Tab, Escape, and bare modifier keys during remapping', () => {
    const store = new KeybindingStore(createMemoryStorage());
    expect(store.remapAction('toggleMinimap', { code: 'Tab' }).ok).toBe(false);
    expect(store.remapAction('toggleMinimap', { code: 'Tab', shift: true }).ok).toBe(false);
    expect(store.remapAction('toggleMinimap', { code: 'Escape' }).ok).toBe(false);
    expect(store.remapAction('toggleMinimap', { code: 'AltLeft', alt: true }).ok).toBe(false);
    expect(store.getPrimaryHint('toggleMinimap')).toBe('O');
  });

  it('persists remapped modifier bindings and validates stored localStorage entries on load', () => {
    const storage = createMemoryStorage();
    const store1 = new KeybindingStore(storage);
    const res = store1.remapAction('toggleMinimap', { code: 'KeyO', alt: true });
    expect(res.ok).toBe(true);
    expect(store1.getPrimaryHint('toggleMinimap')).toBe('Alt+O');

    // Inject unknown action and forbidden Tab binding into persisted storage
    const parsed = JSON.parse(storage.data[STORAGE_KEY]);
    parsed.bindings.unknownAction = [{ code: 'KeyX' }];
    parsed.bindings.toggleInventory = [{ code: 'Tab' }];
    storage.data[STORAGE_KEY] = JSON.stringify(parsed);

    const store2 = new KeybindingStore(storage);
    expect(store2.getPrimaryHint('toggleMinimap')).toBe('Alt+O');
    // Forbidden Tab entry should fall back to default I
    expect(store2.getPrimaryHint('toggleInventory')).toBe('I');
    expect((store2.getSettings().bindings as Record<string, unknown>).unknownAction).toBeUndefined();
  });

  it('disables single-character shortcuts while preserving Space and modifier-remapped shortcuts', () => {
    const store = new KeybindingStore(createMemoryStorage());
    store.remapAction('toggleMinimap', { code: 'KeyO', alt: true });
    store.setSingleKeyShortcutsEnabled(false);

    // Unmodified letters and digits stop matching
    expect(store.matchAction(createKeyEvent('KeyI'))).toBeNull();
    expect(store.matchAction(createKeyEvent('KeyQ'))).toBeNull();
    expect(store.matchAction(createKeyEvent('Digit1'))).toBeNull();
    expect(store.matchAction(createKeyEvent('KeyM'))).toBeNull();

    // Space (non-character) and Alt+O (modifier-remapped) still match
    expect(store.matchAction(createKeyEvent('Space'))).toBe('castFlameDash');
    expect(store.matchAction(createKeyEvent('KeyO', { altKey: true }))).toBe('toggleMinimap');
    expect(store.getPrimaryHint('toggleInventory')).toBe('Off');
    expect(store.getPrimaryHint('toggleMinimap')).toBe('Alt+O');
  });

  it('requires Alt modifier for unmodified character shortcuts when requireModifier is enabled', () => {
    const store = new KeybindingStore(createMemoryStorage());
    store.setRequireModifier(true);

    expect(store.matchAction(createKeyEvent('KeyO'))).toBeNull();
    expect(store.matchAction(createKeyEvent('KeyO', { altKey: true }))).toBe('toggleMinimap');
    expect(store.getPrimaryHint('toggleMinimap')).toBe('Alt+O');
    expect(store.getSkillTooltipHotkey('cleave')).toBe('Alt+Q / Alt+1 / LMB');
  });
});

describe('KeyboardRouter & Focus Context', () => {
  it('never calls preventDefault on Tab and does not trigger minimap', () => {
    const bodyEl = createFakeElement({ tagName: 'BODY' });
    const { router, actions } = createRouterHarness(bodyEl);

    const tabEvt = createKeyEvent('Tab');
    router.handleKeyDown(tabEvt);
    expect(tabEvt.defaultPrevented).toBe(false);
    expect(actions).toEqual([]);
  });

  it('yields Space, Arrow keys, and shortcuts when focus is on an interactive HUD button', () => {
    const muteBtn = createFakeElement({
      tagName: 'BUTTON',
      id: 'btn-mute',
      selectors: ['button'],
    });
    expect(isInteractiveFocusContext(muteBtn)).toBe(true);

    const { router, actions } = createRouterHarness(muteBtn);

    const spaceEvt = createKeyEvent('Space');
    router.handleKeyDown(spaceEvt);
    expect(spaceEvt.defaultPrevented).toBe(false);
    expect(actions).toEqual([]);

    const arrowEvt = createKeyEvent('ArrowDown');
    router.handleKeyDown(arrowEvt);
    expect(arrowEvt.defaultPrevented).toBe(false);
    expect(router.getPressedKeys().size).toBe(0);

    const qEvt = createKeyEvent('KeyQ');
    router.handleKeyDown(qEvt);
    expect(actions).toEqual([]);
  });

  it('still allows Escape dismissal when focus is inside an open modal and single-key shortcuts are off', () => {
    const modalBtn = createFakeElement({
      tagName: 'BUTTON',
      selectors: ['button', '.modal-backdrop:not(.hidden)'],
    });
    const { store, router, onEscape } = createRouterHarness(modalBtn);
    store.setSingleKeyShortcutsEnabled(false);

    router.handleKeyDown(createKeyEvent('Escape'));
    expect(onEscape).toHaveBeenCalledTimes(1);
  });

  it('ignores browser shortcuts like Ctrl+R, Ctrl+L, and Alt+Left', () => {
    const canvasEl = createFakeElement({ tagName: 'CANVAS', id: 'game-canvas' });
    expect(isInteractiveFocusContext(canvasEl)).toBe(false);

    const { router, actions } = createRouterHarness(canvasEl);

    const ctrlR = createKeyEvent('KeyR', { ctrlKey: true });
    const ctrlL = createKeyEvent('KeyL', { ctrlKey: true });
    const altLeft = createKeyEvent('ArrowLeft', { altKey: true });
    const metaK = createKeyEvent('KeyK', { metaKey: true });

    router.handleKeyDown(ctrlR);
    router.handleKeyDown(ctrlL);
    router.handleKeyDown(altLeft);
    router.handleKeyDown(metaK);

    expect(ctrlR.defaultPrevented).toBe(false);
    expect(ctrlL.defaultPrevented).toBe(false);
    expect(altLeft.defaultPrevented).toBe(false);
    expect(metaK.defaultPrevented).toBe(false);
    expect(actions).toEqual([]);
    expect(router.getPressedKeys().size).toBe(0);
  });

  it('clears pressedKeys on window blur and when capture mode begins', () => {
    const bodyEl = createFakeElement({ tagName: 'BODY' });
    const { router, dispatchBlur, onBlur } = createRouterHarness(bodyEl);

    router.handleKeyDown(createKeyEvent('KeyW'));
    router.handleKeyDown(createKeyEvent('ArrowUp'));
    expect(router.getPressedKeys().has('KeyW')).toBe(true);
    expect(router.getPressedKeys().has('ArrowUp')).toBe(true);

    dispatchBlur();
    expect(router.getPressedKeys().size).toBe(0);
    expect(onBlur).toHaveBeenCalledTimes(1);

    router.handleKeyDown(createKeyEvent('KeyD'));
    expect(router.getPressedKeys().has('KeyD')).toBe(true);
    router.setCapturingRemap(true);
    expect(router.getPressedKeys().size).toBe(0);
  });
});
