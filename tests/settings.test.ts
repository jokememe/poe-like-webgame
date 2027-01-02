import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SoundEngine } from '../src/audio/sfx';
import { createInitialGameState } from '../src/game/engine';
import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  SettingsStore,
  loadSettings,
  sanitizeSettings,
  type StorageLike,
} from '../src/game/settings';
import { ThreeRenderer } from '../src/render/threeRenderer';

function createMemoryStorage(): StorageLike & { data: Record<string, string> } {
  const data: Record<string, string> = {};
  return {
    data,
    getItem(key: string) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key: string, value: string) {
      data[key] = value;
    },
  };
}

class MockGainNode {
  public gain = {
    value: 1,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  };
  public connections: unknown[] = [];
  public connect(dest: unknown): unknown {
    this.connections.push(dest);
    return dest;
  }
}

class MockAudioNode {
  public frequency = {
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  };
  public Q = { value: 1 };
  public type = 'sine';
  public buffer: unknown = null;
  public connections: unknown[] = [];
  public connect(dest: unknown): unknown {
    this.connections.push(dest);
    return dest;
  }
  public start = vi.fn();
  public stop = vi.fn();
}

class MockAudioContext {
  public static instances: MockAudioContext[] = [];
  public state: AudioContextState = 'running';
  public currentTime = 0;
  public sampleRate = 44100;
  public destination = { kind: 'destination' };
  public createdGains: MockGainNode[] = [];
  public createdOscillators: MockAudioNode[] = [];
  public createdBufferSources: MockAudioNode[] = [];

  constructor() {
    MockAudioContext.instances.push(this);
  }

  public resume = vi.fn().mockResolvedValue(undefined);

  public createGain(): MockGainNode {
    const g = new MockGainNode();
    this.createdGains.push(g);
    return g;
  }

  public createOscillator(): MockAudioNode {
    const osc = new MockAudioNode();
    this.createdOscillators.push(osc);
    return osc;
  }

  public createBiquadFilter(): MockAudioNode {
    return new MockAudioNode();
  }

  public createBufferSource(): MockAudioNode {
    const src = new MockAudioNode();
    this.createdBufferSources.push(src);
    return src;
  }

  public createBuffer(_channels: number, length: number, sampleRate: number) {
    const arr = new Float32Array(length);
    return {
      sampleRate,
      getChannelData: () => arr,
    };
  }
}

afterEach(() => {
  MockAudioContext.instances = [];
  vi.unstubAllGlobals();
});

describe('GameSettings persistence and validation', () => {
  it('returns safe defaults when storage is unavailable or empty', () => {
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
    const storage = createMemoryStorage();
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
  });

  it('falls back to safe defaults on corrupted JSON or throwing storage', () => {
    const corrupted = createMemoryStorage();
    corrupted.data[SETTINGS_STORAGE_KEY] = '{not valid json';
    expect(loadSettings(corrupted)).toEqual(DEFAULT_SETTINGS);

    const throwingStorage: StorageLike = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    const store = new SettingsStore(throwingStorage);
    expect(store.get()).toEqual(DEFAULT_SETTINGS);
    expect(() => store.update({ masterVolume: 50 })).not.toThrow();
    expect(store.get().masterVolume).toBe(50);
  });

  it('sanitizes out-of-range and invalid field types', () => {
    const sanitized = sanitizeSettings({
      masterVolume: 180,
      sfxVolume: -15,
      uiVolume: Number.NaN,
      muted: 'yes',
      shadowQuality: 'ultra',
      bloomEnabled: false,
      screenShakeEnabled: false,
      floatingCombatTextEnabled: 123,
    });

    expect(sanitized).toEqual({
      masterVolume: 100,
      sfxVolume: 0,
      uiVolume: DEFAULT_SETTINGS.uiVolume,
      muted: DEFAULT_SETTINGS.muted,
      shadowQuality: DEFAULT_SETTINGS.shadowQuality,
      bloomEnabled: false,
      screenShakeEnabled: false,
      floatingCombatTextEnabled: DEFAULT_SETTINGS.floatingCombatTextEnabled,
    });
  });

  it('persists updates across reloads and resets cleanly to defaults', () => {
    const storage = createMemoryStorage();
    const storeA = new SettingsStore(storage);
    const updates: number[] = [];
    storeA.subscribe((s) => updates.push(s.sfxVolume));

    storeA.update({
      masterVolume: 60,
      sfxVolume: 35,
      uiVolume: 90,
      muted: true,
      shadowQuality: 'off',
      bloomEnabled: false,
      screenShakeEnabled: false,
      floatingCombatTextEnabled: false,
    });

    expect(updates).toEqual([35]);

    // Simulate reload with a fresh SettingsStore reading the same storage
    const storeB = new SettingsStore(storage);
    expect(storeB.get()).toEqual({
      masterVolume: 60,
      sfxVolume: 35,
      uiVolume: 90,
      muted: true,
      shadowQuality: 'off',
      bloomEnabled: false,
      screenShakeEnabled: false,
      floatingCombatTextEnabled: false,
    });

    storeB.reset();
    expect(storeB.get()).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
  });
});

describe('SoundEngine GainNode bus routing', () => {
  it('routes SFX and UI sounds through sub-bus GainNodes into masterGain -> destination', () => {
    vi.stubGlobal('window', { AudioContext: MockAudioContext });

    const sfx = new SoundEngine();
    sfx.applyAudioSettings({
      masterVolume: 50,
      sfxVolume: 40,
      uiVolume: 90,
      muted: false,
    });

    sfx.play({ kind: 'cleave' });
    expect(MockAudioContext.instances).toHaveLength(1);
    const ctx = MockAudioContext.instances[0];

    // First 3 created GainNodes are masterGain, sfxGain, uiGain
    const [masterGain, sfxGain, uiGain] = ctx.createdGains;
    expect(sfxGain.connections).toContain(masterGain);
    expect(uiGain.connections).toContain(masterGain);
    expect(masterGain.connections).toContain(ctx.destination);

    expect(masterGain.gain.value).toBeCloseTo(0.5);
    expect(sfxGain.gain.value).toBeCloseTo(0.4);
    expect(uiGain.gain.value).toBeCloseTo(0.9);

    // Cleave sound nodes must route to sfxGain, never directly to ctx.destination
    const cleaveSoundGains = ctx.createdGains.slice(3);
    expect(cleaveSoundGains.length).toBeGreaterThan(0);
    for (const node of cleaveSoundGains) {
      expect(node.connections).toContain(sfxGain);
      expect(node.connections).not.toContain(ctx.destination);
    }

    // UI click must route to uiGain
    const gainCountBeforeUi = ctx.createdGains.length;
    sfx.play({ kind: 'uiClick' });
    const uiClickGains = ctx.createdGains.slice(gainCountBeforeUi);
    expect(uiClickGains.length).toBeGreaterThan(0);
    for (const node of uiClickGains) {
      expect(node.connections).toContain(uiGain);
      expect(node.connections).not.toContain(ctx.destination);
    }

    // Live gain updates & mute sync
    sfx.setMasterVolume(0.7);
    sfx.setSfxVolume(0.25);
    sfx.setUiVolume(0.8);
    expect(masterGain.gain.value).toBeCloseTo(0.7);
    expect(sfxGain.gain.value).toBeCloseTo(0.25);
    expect(uiGain.gain.value).toBeCloseTo(0.8);

    sfx.setMuted(true);
    expect(masterGain.gain.value).toBe(0);
    sfx.setMuted(false);
    expect(masterGain.gain.value).toBeCloseTo(0.7);
  });
});

describe('ThreeRenderer runtime graphics and overlay setters', () => {
  function createRendererHarness() {
    const instance = Object.create(ThreeRenderer.prototype) as ThreeRenderer & Record<string, unknown>;
    const scene = new THREE.Scene();
    const dirLight = new THREE.DirectionalLight(0xa4bcf0, 0.94);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 1024;
    dirLight.shadow.mapSize.height = 1024;
    const disposeSpy = vi.fn();
    (dirLight.shadow as unknown as { map: { dispose: () => void } | null }).map = {
      dispose: disposeSpy,
    };
    scene.add(dirLight);
    scene.userData.dirLight = dirLight;

    const testMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial()
    );
    scene.add(testMesh);

    const rendererRender = vi.fn();
    const composerRender = vi.fn();
    const mockRenderer = {
      shadowMap: {
        enabled: true,
        type: THREE.PCFSoftShadowMap,
        needsUpdate: false,
      },
      render: rendererRender,
    };
    const mockComposer = {
      render: composerRender,
    };
    const mockCamera = new THREE.PerspectiveCamera(38, 16 / 9, 20, 3400);
    const mockOverlayCtx = {
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      fillText: vi.fn(),
      strokeText: vi.fn(),
      measureText: vi.fn(() => ({ width: 40 })),
      font: '',
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      textAlign: 'center',
      textBaseline: 'middle',
      globalAlpha: 1,
      shadowColor: '',
      shadowBlur: 0,
      shadowOffsetY: 0,
    };

    Object.assign(instance, {
      webglAvailable: true,
      shadowQuality: 'high',
      bloomEnabled: true,
      screenShakeEnabled: true,
      floatingCombatTextEnabled: true,
      usePostProcessing: true,
      renderer: mockRenderer,
      composer: mockComposer,
      scene,
      camera: mockCamera,
      overlayCtx: mockOverlayCtx,
      width: 1280,
      height: 720,
      dpr: 1,
      projVec: new THREE.Vector3(),
      builtWorldRef: null,
    });

    return {
      instance,
      dirLight,
      disposeSpy,
      mockRenderer,
      rendererRender,
      composerRender,
      mockCamera,
      mockOverlayCtx,
    };
  }

  it('toggles Shadow Quality between High, Low, and Off while disposing old shadow maps', () => {
    const { instance, dirLight, disposeSpy, mockRenderer } = createRendererHarness();

    // High -> Low disposes 1024 shadow map and sets 512x512 PCFShadowMap
    instance.setShadowQuality('low');
    expect(disposeSpy).toHaveBeenCalledTimes(1);
    expect(dirLight.shadow.map).toBeNull();
    expect(dirLight.shadow.mapSize.width).toBe(512);
    expect(dirLight.shadow.mapSize.height).toBe(512);
    expect(mockRenderer.shadowMap.enabled).toBe(true);
    expect(mockRenderer.shadowMap.type).toBe(THREE.PCFShadowMap);
    expect(dirLight.castShadow).toBe(true);

    // Simulate Three.js allocating a new 512 shadow map before switching to Off
    const disposeLowSpy = vi.fn();
    (dirLight.shadow as unknown as { map: { dispose: () => void } | null }).map = {
      dispose: disposeLowSpy,
    };

    instance.setShadowQuality('off');
    expect(disposeLowSpy).toHaveBeenCalledTimes(1);
    expect(dirLight.shadow.map).toBeNull();
    expect(mockRenderer.shadowMap.enabled).toBe(false);
    expect(dirLight.castShadow).toBe(false);

    // Off -> High re-enables 1024x1024 PCFSoftShadowMap
    instance.setShadowQuality('high');
    expect(mockRenderer.shadowMap.enabled).toBe(true);
    expect(mockRenderer.shadowMap.type).toBe(THREE.PCFSoftShadowMap);
    expect(dirLight.castShadow).toBe(true);
    expect(dirLight.shadow.mapSize.width).toBe(1024);
    expect(dirLight.shadow.mapSize.height).toBe(1024);
  });

  it('bypasses EffectComposer when Bloom Post-Processing is disabled', () => {
    const { instance, rendererRender, composerRender } = createRendererHarness();
    const state = createInitialGameState();
    (instance as unknown as { builtWorldRef: unknown }).builtWorldRef = state.world;
    (instance as unknown as Record<string, unknown>).updateCamera = vi.fn();
    (instance as unknown as Record<string, unknown>).updateFogShroud = vi.fn();
    (instance as unknown as Record<string, unknown>).updateWorldInteractables = vi.fn();
    (instance as unknown as Record<string, unknown>).updateEntities = vi.fn();
    (instance as unknown as Record<string, unknown>).updateTransientVfxAndLights = vi.fn();
    (instance as unknown as Record<string, unknown>).render2DOverlay = vi.fn();

    instance.setBloomEnabled(true);
    instance.render(state);
    expect(composerRender).toHaveBeenCalledTimes(1);
    expect(rendererRender).toHaveBeenCalledTimes(0);

    instance.setBloomEnabled(false);
    instance.render(state);
    expect(composerRender).toHaveBeenCalledTimes(1);
    expect(rendererRender).toHaveBeenCalledTimes(1);
  });

  it('keeps camera offsets at zero when Screen Shake is disabled even with positive shakeIntensity', () => {
    const { instance, mockCamera } = createRendererHarness();
    const state = createInitialGameState();
    state.camera.x = 500;
    state.camera.y = 400;
    state.shakeIntensity = 25;

    instance.setScreenShakeEnabled(false);
    (instance as unknown as { updateCamera: (s: typeof state) => void }).updateCamera(state);

    expect(mockCamera.position.x).toBe(500 + 390);
    expect(mockCamera.position.y).toBe(500);
    expect(mockCamera.position.z).toBe(400 + 390);
  });

  it('skips drawing floating combat text when Floating Combat Text is disabled', () => {
    const { instance, mockOverlayCtx } = createRendererHarness();
    const state = createInitialGameState();
    state.enemies = [];
    state.shrines = [];
    state.chests = [];
    state.groundLoot = [];
    state.groundGems = [];
    state.portal = null;
    state.floatingTexts = [
      {
        id: 'ft-1',
        x: state.player.x,
        y: state.player.y,
        vy: -20,
        text: '142!',
        color: '#ffd55e',
        scale: 1.2,
        elapsed: 0.1,
        duration: 0.8,
      },
    ];

    instance.setFloatingCombatTextEnabled(false);
    (instance as unknown as { render2DOverlay: (s: typeof state) => void }).render2DOverlay(state);
    expect(mockOverlayCtx.fillText).not.toHaveBeenCalled();

    instance.setFloatingCombatTextEnabled(true);
    (instance as unknown as { render2DOverlay: (s: typeof state) => void }).render2DOverlay(state);
    expect(mockOverlayCtx.fillText).toHaveBeenCalledWith('142!', expect.any(Number), expect.any(Number));
  });
});
