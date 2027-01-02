import { afterEach, describe, expect, it } from 'vitest';
import { MAX_ACTIVE_VOICES, SOUND_COOLDOWNS, SoundEngine } from '../src/audio/sfx';
import type { SoundEvent } from '../src/game/types';

class MockAudioParam {
  public value = 0;
  public setValueAtTime(value: number): this {
    this.value = value;
    return this;
  }
  public linearRampToValueAtTime(value: number): this {
    this.value = value;
    return this;
  }
  public exponentialRampToValueAtTime(value: number): this {
    this.value = value;
    return this;
  }
}

class MockAudioNode {
  public connectedTo: MockAudioNode[] = [];
  public disconnectCalls = 0;
  public throwOnDisconnect = false;

  public connect(target: MockAudioNode): MockAudioNode {
    this.connectedTo.push(target);
    return target;
  }

  public disconnect(): void {
    this.disconnectCalls += 1;
    if (this.throwOnDisconnect) {
      throw new Error('disconnect failed');
    }
  }
}

class MockSourceNode extends MockAudioNode {
  public onended: (() => void) | null = null;
  public startedAt: number | null = null;
  public stoppedAt: number | null = null;

  public start(when = 0): void {
    this.startedAt = when;
  }

  public stop(when = 0): void {
    this.stoppedAt = when;
  }

  public triggerEnded(): void {
    this.onended?.();
  }
}

class MockOscillatorNode extends MockSourceNode {
  public type: OscillatorType = 'sine';
  public frequency = new MockAudioParam();
}

class MockBufferSourceNode extends MockSourceNode {
  public buffer: AudioBuffer | null = null;
}

class MockGainNode extends MockAudioNode {
  public gain = new MockAudioParam();
}

class MockBiquadFilterNode extends MockAudioNode {
  public type: BiquadFilterType = 'lowpass';
  public frequency = new MockAudioParam();
  public Q = new MockAudioParam();
}

class MockDynamicsCompressorNode extends MockAudioNode {
  public threshold = new MockAudioParam();
  public knee = new MockAudioParam();
  public ratio = new MockAudioParam();
  public attack = new MockAudioParam();
  public release = new MockAudioParam();
}

interface MockAudioContextOptions {
  initialState?: AudioContextState;
  withCompressor?: boolean;
}

class MockAudioContext {
  public state: AudioContextState;
  public currentTime = 1.0;
  public sampleRate = 44100;
  public destination = new MockAudioNode();
  public resumeCalls = 0;

  public compressors: MockDynamicsCompressorNode[] = [];
  public oscillators: MockOscillatorNode[] = [];
  public bufferSources: MockBufferSourceNode[] = [];
  public gains: MockGainNode[] = [];
  public filters: MockBiquadFilterNode[] = [];

  public createDynamicsCompressor?: () => MockDynamicsCompressorNode;

  constructor(options: MockAudioContextOptions = {}) {
    this.state = options.initialState ?? 'running';
    if (options.withCompressor !== false) {
      this.createDynamicsCompressor = () => {
        const node = new MockDynamicsCompressorNode();
        this.compressors.push(node);
        return node;
      };
    }
  }

  public resume(): Promise<void> {
    this.resumeCalls += 1;
    return Promise.resolve();
  }

  public createBuffer(_channels: number, length: number, sampleRate: number): AudioBuffer {
    const data = new Float32Array(length);
    return {
      sampleRate,
      length,
      duration: length / sampleRate,
      numberOfChannels: 1,
      getChannelData: () => data,
      copyFromChannel: () => {},
      copyToChannel: () => {},
    } as unknown as AudioBuffer;
  }

  public createOscillator(): MockOscillatorNode {
    const osc = new MockOscillatorNode();
    this.oscillators.push(osc);
    return osc;
  }

  public createBufferSource(): MockBufferSourceNode {
    const src = new MockBufferSourceNode();
    this.bufferSources.push(src);
    return src;
  }

  public createGain(): MockGainNode {
    const gain = new MockGainNode();
    this.gains.push(gain);
    return gain;
  }

  public createBiquadFilter(): MockBiquadFilterNode {
    const filter = new MockBiquadFilterNode();
    this.filters.push(filter);
    return filter;
  }

  public get allSources(): MockSourceNode[] {
    return [...this.oscillators, ...this.bufferSources];
  }

  public get allVoiceNodes(): MockAudioNode[] {
    return [...this.oscillators, ...this.bufferSources, ...this.gains, ...this.filters];
  }
}

const originalWindow = (globalThis as { window?: unknown }).window;

function installMockAudioContext(options: MockAudioContextOptions = {}): {
  getContext: () => MockAudioContext;
} {
  let instance: MockAudioContext | null = null;
  class ConfiguredMockAudioContext extends MockAudioContext {
    constructor() {
      super(options);
      instance = this;
    }
  }
  (globalThis as { window?: unknown }).window = {
    AudioContext: ConfiguredMockAudioContext,
  };
  return {
    getContext: () => {
      if (!instance) {
        throw new Error('MockAudioContext was not instantiated');
      }
      return instance;
    },
  };
}

afterEach(() => {
  if (originalWindow === undefined) {
    delete (globalThis as { window?: unknown }).window;
  } else {
    (globalThis as { window?: unknown }).window = originalWindow;
  }
});

describe('SoundEngine throttling, voice cap, compressor, and cleanup', () => {
  it('skips synthesis when AudioContext is suspended and resumes cleanly once running', () => {
    const { getContext } = installMockAudioContext({ initialState: 'suspended' });
    const sfx = new SoundEngine();

    sfx.play({ kind: 'enemyHit' });
    const ctx = getContext();

    expect(ctx.resumeCalls).toBe(1);
    expect(ctx.allSources.length).toBe(0);
    expect(sfx.getActiveVoiceCount()).toBe(0);

    // Transition to running at the same timestamp; skipped suspended event must not have set a cooldown
    ctx.state = 'running';
    sfx.play({ kind: 'enemyHit' });

    expect(ctx.oscillators.length).toBe(1);
    expect(sfx.getActiveVoiceCount()).toBe(1);
  });

  it('routes all voices through a single master compressor and falls back to destination if unavailable', () => {
    const { getContext } = installMockAudioContext({ withCompressor: true });
    const sfx = new SoundEngine();

    sfx.play({ kind: 'cleave' });
    sfx.play({ kind: 'frostNova' });
    const ctx = getContext();

    expect(ctx.compressors.length).toBe(1);
    const compressor = ctx.compressors[0];
    expect(compressor.connectedTo).toEqual([ctx.destination]);

    // Every terminal gain node connects to the compressor, never directly to destination
    for (const gain of ctx.gains) {
      expect(gain.connectedTo).toEqual([compressor]);
      expect(gain.connectedTo).not.toContain(ctx.destination);
    }

    // Now test environment without createDynamicsCompressor
    const fallback = installMockAudioContext({ withCompressor: false });
    const fallbackSfx = new SoundEngine();
    expect(() => fallbackSfx.play({ kind: 'enemyHit' })).not.toThrow();

    const fallbackCtx = fallback.getContext();
    expect(fallbackCtx.compressors.length).toBe(0);
    expect(fallbackCtx.gains.length).toBe(1);
    expect(fallbackCtx.gains[0].connectedTo).toEqual([fallbackCtx.destination]);
  });

  it('throttles repeated events within per-kind cooldowns and keys lootDrop cooldowns by rarity', () => {
    const { getContext } = installMockAudioContext();
    const sfx = new SoundEngine();

    sfx.play({ kind: 'enemyHit' });
    const ctx = getContext();
    expect(ctx.oscillators.length).toBe(1);

    // Inside cooldown window -> skipped
    ctx.currentTime += SOUND_COOLDOWNS.enemyHit * 0.5;
    sfx.play({ kind: 'enemyHit' });
    expect(ctx.oscillators.length).toBe(1);

    // Past cooldown window -> plays again
    ctx.currentTime += SOUND_COOLDOWNS.enemyHit;
    sfx.play({ kind: 'enemyHit' });
    expect(ctx.oscillators.length).toBe(2);

    // lootDrop keyed by rarity: normal does not block rare or unique in the same frame
    const beforeLoot = ctx.oscillators.length;
    sfx.play({ kind: 'lootDrop', rarity: 'normal' }); // 1 osc
    sfx.play({ kind: 'lootDrop', rarity: 'normal' }); // throttled
    sfx.play({ kind: 'lootDrop', rarity: 'rare' }); // 4 oscs
    sfx.play({ kind: 'lootDrop', rarity: 'unique' }); // 5 oscs
    expect(ctx.oscillators.length - beforeLoot).toBe(1 + 4 + 5);
  });

  it('enforces the global voice cap for non-critical combat events while preserving critical sounds', () => {
    const { getContext } = installMockAudioContext();
    const sfx = new SoundEngine();

    // Prime context
    sfx.play({ kind: 'enemyHit' });
    const ctx = getContext();

    // Fill active voices to MAX_ACTIVE_VOICES using non-critical combat events across cooldown steps
    for (let i = 0; i < MAX_ACTIVE_VOICES + 10; i++) {
      ctx.currentTime += 0.2;
      sfx.play({ kind: 'enemyCrit' }); // 2 voices each
    }

    expect(sfx.getActiveVoiceCount()).toBe(MAX_ACTIVE_VOICES);
    const sourcesAtCap = ctx.allSources.length;

    // Additional non-critical combat event is dropped
    ctx.currentTime += 0.2;
    sfx.play({ kind: 'enemyHit' });
    sfx.play({ kind: 'propBreak' });
    expect(ctx.allSources.length).toBe(sourcesAtCap);
    expect(sfx.getActiveVoiceCount()).toBe(MAX_ACTIVE_VOICES);

    // Critical events (levelUp, unique lootDrop, bossSlam) still play even at cap
    ctx.currentTime += 0.3;
    sfx.play({ kind: 'levelUp' }); // 4 oscs
    sfx.play({ kind: 'lootDrop', rarity: 'unique' }); // 5 oscs
    sfx.play({ kind: 'bossSlam' }); // 1 osc
    expect(ctx.allSources.length).toBe(sourcesAtCap + 4 + 5 + 1);

    // Ending all voices frees capacity so non-critical combat events resume
    for (const src of ctx.allSources) {
      src.triggerEnded();
    }
    expect(sfx.getActiveVoiceCount()).toBe(0);

    ctx.currentTime += 0.2;
    sfx.play({ kind: 'enemyHit' });
    expect(sfx.getActiveVoiceCount()).toBe(1);
  });

  it('disconnects all chain nodes on onended, clamps voice count on double-fire, and tolerates disconnect errors', () => {
    const { getContext } = installMockAudioContext();
    const sfx = new SoundEngine();

    sfx.play({ kind: 'cleave' }); // BufferSource -> Filter -> Gain, Oscillator -> Gain
    const ctx = getContext();
    expect(sfx.getActiveVoiceCount()).toBe(2);

    // Make one node throw on disconnect to verify error resilience
    ctx.filters[0].throwOnDisconnect = true;

    for (const src of ctx.allSources) {
      expect(typeof src.onended).toBe('function');
      src.triggerEnded();
      // Double-fire onended must be idempotent and never go negative
      src.triggerEnded();
    }

    expect(sfx.getActiveVoiceCount()).toBe(0);
    for (const node of ctx.allVoiceNodes) {
      expect(node.disconnectCalls).toBe(1);
    }
  });

  it('bounds allocation and cleans up all nodes across a multi-event AoE burst in playAll', () => {
    const { getContext } = installMockAudioContext();
    const sfx = new SoundEngine();

    const burst: SoundEvent[] = [
      { kind: 'frostNova' }, // 5 voices
      ...Array.from({ length: 15 }, (): SoundEvent => ({ kind: 'enemyHit' })), // throttled to 1 voice
      ...Array.from({ length: 8 }, (): SoundEvent => ({ kind: 'enemyCrit' })), // throttled to 2 voices
      ...Array.from({ length: 10 }, (): SoundEvent => ({ kind: 'enemyKill', isElite: false })), // throttled to 1 voice
      ...Array.from({ length: 6 }, (): SoundEvent => ({ kind: 'fireballExplode', isCrit: true })), // throttled to 2 voices
      ...Array.from({ length: 5 }, (): SoundEvent => ({ kind: 'lootDrop', rarity: 'normal' })), // throttled to 1 voice
      { kind: 'lootDrop', rarity: 'unique' }, // 5 voices (not blocked by normal drop)
      { kind: 'levelUp' }, // 4 voices (critical)
    ];

    sfx.playAll(burst);
    const ctx = getContext();

    // Unthrottled burst would create > 70 voices; throttled burst creates 5+1+2+1+2+1+5+4 = 21 voices
    expect(ctx.allSources.length).toBe(21);
    expect(sfx.getActiveVoiceCount()).toBe(21);
    expect(ctx.compressors.length).toBe(1);

    // Every voice gain connects to master compressor
    const compressor = ctx.compressors[0];
    for (const gain of ctx.gains) {
      expect(gain.connectedTo).toEqual([compressor]);
    }

    // Complete all voices and verify full disconnect cleanup
    for (const src of ctx.allSources) {
      src.triggerEnded();
    }
    expect(sfx.getActiveVoiceCount()).toBe(0);
    for (const node of ctx.allVoiceNodes) {
      expect(node.disconnectCalls).toBe(1);
    }
  });

  it('routes every SoundEvent kind through the compressor and attaches onended cleanup to all sources', () => {
    const { getContext } = installMockAudioContext();
    const sfx = new SoundEngine();

    const allEvents: SoundEvent[] = [
      { kind: 'cleave' },
      { kind: 'fireballCast' },
      { kind: 'fireballExplode', isCrit: false },
      { kind: 'frostNova' },
      { kind: 'flameDash' },
      { kind: 'enemyHit' },
      { kind: 'enemyCrit' },
      { kind: 'enemyKill', isElite: true },
      { kind: 'lootDrop', rarity: 'magic' },
      { kind: 'gemDrop' },
      { kind: 'gemSocket' },
      { kind: 'propBreak' },
      { kind: 'shrineActivate' },
      { kind: 'chestOpen' },
      { kind: 'bossTelegraph' },
      { kind: 'bossSlam' },
      { kind: 'portalDescend' },
      { kind: 'levelUp' },
      { kind: 'flask' },
      { kind: 'uiClick' },
    ];

    for (const event of allEvents) {
      sfx.play(event);
      const ctx = getContext();
      for (const src of ctx.allSources) {
        src.triggerEnded();
      }
      ctx.currentTime += 1.0;
    }

    const ctx = getContext();
    expect(ctx.compressors.length).toBe(1);
    expect(ctx.allSources.length).toBeGreaterThanOrEqual(allEvents.length);
    expect(sfx.getActiveVoiceCount()).toBe(0);
    for (const gain of ctx.gains) {
      expect(gain.connectedTo).toEqual([ctx.compressors[0]]);
    }
    for (const node of ctx.allVoiceNodes) {
      expect(node.disconnectCalls).toBe(1);
    }
  });
});
