import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialGameState, updateGameState, type InputState } from '../src/game/engine';

let shouldThrowWebGL = false;
const mockRenderCalls = vi.fn();
const mockSetSizeCalls = vi.fn();

vi.mock('three', async () => {
  const actual = await vi.importActual<typeof import('three')>('three');

  class MockWebGLRenderer {
    public shadowMap = { enabled: false, type: actual.PCFSoftShadowMap };
    public toneMapping = actual.ACESFilmicToneMapping;
    public toneMappingExposure = 1;
    public domElement: HTMLCanvasElement;

    constructor(params?: { canvas?: HTMLCanvasElement }) {
      if (shouldThrowWebGL) {
        throw new Error('WebGL context unavailable');
      }
      this.domElement = params?.canvas ?? ({} as HTMLCanvasElement);
    }

    setClearColor = vi.fn();
    setPixelRatio = vi.fn();
    setSize = (...args: unknown[]) => {
      mockSetSizeCalls(...args);
    };
    render = (...args: unknown[]) => {
      mockRenderCalls(...args);
    };
    getDrawingBufferSize = (target: import('three').Vector2) => target.set(1280, 720);
    getPixelRatio = () => 1;
    getContext = () => ({
      getContextAttributes: () => ({}),
    });
  }

  return {
    ...actual,
    WebGLRenderer: MockWebGLRenderer,
  };
});

vi.mock('three/examples/jsm/postprocessing/EffectComposer.js', () => ({
  EffectComposer: class MockEffectComposer {
    constructor() {
      throw new Error('Skip post-processing in unit tests');
    }
  },
}));

import {
  ThreeRenderer,
  findGemAtScreenPos,
  findLootAtScreenPos,
  type WebGLStatus,
} from '../src/render/threeRenderer';

function createMock2DContext() {
  return {
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    fillText: vi.fn(),
    strokeText: vi.fn(),
    measureText: vi.fn((text: string) => ({ width: text.length * 7 })),
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    shadowColor: '',
    shadowBlur: 0,
    shadowOffsetY: 0,
  };
}

type Listener = (event: { preventDefault: () => void }) => void;

function createMockCanvas(ctx2d?: ReturnType<typeof createMock2DContext>) {
  const listeners = new Map<string, Listener[]>();
  return {
    width: 1280,
    height: 720,
    style: { width: '1280px', height: '720px' },
    getContext: vi.fn((kind: string) => (kind === '2d' ? ctx2d ?? createMock2DContext() : null)),
    addEventListener: vi.fn((type: string, cb: Listener) => {
      const list = listeners.get(type) ?? [];
      list.push(cb);
      listeners.set(type, list);
    }),
    dispatch(type: string, event: { preventDefault: () => void } = { preventDefault: vi.fn() }) {
      const list = listeners.get(type) ?? [];
      for (const cb of list) {
        cb(event);
      }
      return event;
    },
  };
}

function idleInput(): InputState {
  return {
    moveX: 0,
    moveY: 0,
    cursorWorld: { x: 0, y: 0 },
    mouseLeftHeld: false,
    mouseRightHeld: false,
    shiftHeld: false,
  };
}

describe('WebGL Error Overlay & Context-Loss Recovery', () => {
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;

  beforeEach(() => {
    shouldThrowWebGL = false;
    mockRenderCalls.mockClear();
    mockSetSizeCalls.mockClear();

    vi.stubGlobal('window', {
      innerWidth: 1280,
      innerHeight: 720,
      devicePixelRatio: 1,
    });

    vi.stubGlobal('document', {
      createElement: vi.fn(() => createMockCanvas()),
    });
  });

  afterEach(() => {
    if (originalWindow === undefined) {
      vi.unstubAllGlobals();
    } else {
      vi.stubGlobal('window', originalWindow);
      vi.stubGlobal('document', originalDocument);
    }
  });

  it('suppresses 2D overlay rendering and clears loot/gem bounds when WebGL fails to initialize', () => {
    shouldThrowWebGL = true;
    const statuses: WebGLStatus[] = [];
    const webglCanvas = createMockCanvas();
    const overlayCtx = createMock2DContext();
    const overlayCanvas = createMockCanvas(overlayCtx);

    const renderer = new ThreeRenderer(
      webglCanvas as unknown as HTMLCanvasElement,
      overlayCanvas as unknown as HTMLCanvasElement,
      (status) => statuses.push(status)
    );

    expect(renderer.isWebGLAvailable()).toBe(false);
    expect(renderer.getWebGLStatus()).toBe('unavailable');
    expect(statuses).toEqual(['unavailable']);

    const state = createInitialGameState();
    state.groundLoot.push({
      id: 'loot-1',
      x: state.player.x + 20,
      y: state.player.y + 20,
      dropTime: 0,
      item: {
        id: 'item-1',
        name: 'Ashen Blade',
        baseType: 'Short Sword',
        slot: 'weapon',
        rarity: 'rare',
        itemLevel: 1,
        affixes: [],
      },
      screenBounds: { x: 600, y: 340, w: 90, h: 24 },
    });
    state.groundGems.push({
      id: 'gem-1',
      x: state.player.x + 30,
      y: state.player.y + 10,
      dropTime: 0,
      gem: {
        id: 'sg-1',
        kind: 'lmp',
      },
      screenBounds: { x: 600, y: 310, w: 120, h: 24 },
    });

    renderer.render(state);

    expect(mockRenderCalls).not.toHaveBeenCalled();
    expect(overlayCtx.clearRect).toHaveBeenCalled();
    expect(overlayCtx.fillRect).not.toHaveBeenCalled();
    expect(overlayCtx.fillText).not.toHaveBeenCalled();
    expect(state.groundLoot[0].screenBounds).toBeUndefined();
    expect(state.groundGems[0].screenBounds).toBeUndefined();
    expect(findLootAtScreenPos(state, 640, 350)).toBeNull();
    expect(findGemAtScreenPos(state, 640, 320)).toBeNull();
  });

  it('calls preventDefault on webglcontextlost, pauses simulation, suppresses 2D overlay, and recovers on webglcontextrestored', () => {
    const statuses: WebGLStatus[] = [];
    const webglCanvas = createMockCanvas();
    const overlayCtx = createMock2DContext();
    const overlayCanvas = createMockCanvas(overlayCtx);

    const state = createInitialGameState();
    state.groundLoot.push({
      id: 'loot-2',
      x: state.player.x + 20,
      y: state.player.y,
      dropTime: 0,
      item: {
        id: 'item-2',
        name: 'Crypt Ring',
        baseType: 'Iron Ring',
        slot: 'ring',
        rarity: 'magic',
        itemLevel: 1,
        affixes: [],
      },
    });

    const renderer = new ThreeRenderer(
      webglCanvas as unknown as HTMLCanvasElement,
      overlayCanvas as unknown as HTMLCanvasElement,
      (status) => {
        statuses.push(status);
        state.paused = status !== 'ready';
      }
    );

    expect(renderer.isWebGLAvailable()).toBe(true);
    expect(renderer.getWebGLStatus()).toBe('ready');

    // Healthy render draws 3D scene and 2D loot nameplate
    renderer.render(state);
    expect(mockRenderCalls).toHaveBeenCalledTimes(1);
    expect(overlayCtx.fillText).toHaveBeenCalled();
    expect(state.groundLoot[0].screenBounds).toBeDefined();

    // Simulate runtime GPU context loss
    overlayCtx.clearRect.mockClear();
    overlayCtx.fillRect.mockClear();
    overlayCtx.fillText.mockClear();
    mockRenderCalls.mockClear();

    const lostEvent = { preventDefault: vi.fn() };
    webglCanvas.dispatch('webglcontextlost', lostEvent);

    expect(lostEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(renderer.isWebGLAvailable()).toBe(false);
    expect(renderer.getWebGLStatus()).toBe('context_lost');
    expect(statuses).toEqual(['context_lost']);
    expect(overlayCtx.clearRect).toHaveBeenCalledTimes(1);
    expect(state.paused).toBe(true);

    // Simulation must remain frozen while paused during context loss
    const pausedTime = state.time;
    const playerLife = state.player.life;
    updateGameState(state, 0.25, idleInput());
    expect(state.time).toBe(pausedTime);
    expect(state.player.life).toBe(playerLife);

    // Rendering while context is lost must not draw 3D or 2D labels and must clear screenBounds
    renderer.render(state);
    expect(mockRenderCalls).not.toHaveBeenCalled();
    expect(overlayCtx.fillRect).not.toHaveBeenCalled();
    expect(overlayCtx.fillText).not.toHaveBeenCalled();
    expect(state.groundLoot[0].screenBounds).toBeUndefined();

    // Simulate GPU context restoration
    mockSetSizeCalls.mockClear();
    webglCanvas.dispatch('webglcontextrestored');

    expect(renderer.isWebGLAvailable()).toBe(true);
    expect(renderer.getWebGLStatus()).toBe('ready');
    expect(statuses).toEqual(['context_lost', 'ready']);
    expect(state.paused).toBe(false);
    expect(mockSetSizeCalls).toHaveBeenCalled();

    // Rendering resumes 3D scene and 2D overlay cleanly
    renderer.render(state);
    expect(mockRenderCalls).toHaveBeenCalledTimes(1);
    expect(overlayCtx.fillText).toHaveBeenCalled();
    expect(state.groundLoot[0].screenBounds).toBeDefined();

    // Simulation resumes after recovery
    updateGameState(state, 0.05, idleInput());
    expect(state.time).toBeGreaterThan(pausedTime);
  });
});
