import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SoundEngine } from '../src/audio/sfx';
import type { ItemRarity, SoundEvent } from '../src/game/types';

type ParamCall =
  | { method: 'set'; value: number; time: number }
  | { method: 'linear'; value: number; time: number }
  | { method: 'exp'; value: number; time: number };

class MockAudioParam {
  public value = 0;
  public calls: ParamCall[] = [];

  public setValueAtTime(value: number, time: number): void {
    this.calls.push({ method: 'set', value, time });
  }

  public linearRampToValueAtTime(value: number, time: number): void {
    this.calls.push({ method: 'linear', value, time });
  }

  public exponentialRampToValueAtTime(value: number, time: number): void {
    this.calls.push({ method: 'exp', value, time });
  }
}

class MockAudioNode {
  public readonly kind: string;
  public connections: MockAudioNode[] = [];

  constructor(kind: string) {
    this.kind = kind;
  }

  public connect(target: MockAudioNode): MockAudioNode {
    this.connections.push(target);
    return target;
  }
}

class MockBufferSourceNode extends MockAudioNode {
  public buffer: MockAudioBuffer | null = null;
  public startedAt: number | null = null;
  public stoppedAt: number | null = null;

  constructor() {
    super('bufferSource');
  }

  public start(when: number): void {
    this.startedAt = when;
  }

  public stop(when: number): void {
    this.stoppedAt = when;
  }
}

class MockOscillatorNode extends MockAudioNode {
  public type: OscillatorType = 'sine';
  public frequency = new MockAudioParam();
  public startedAt: number | null = null;
  public stoppedAt: number | null = null;

  constructor() {
    super('oscillator');
  }

  public start(when: number): void {
    this.startedAt = when;
  }

  public stop(when: number): void {
    this.stoppedAt = when;
  }
}

class MockBiquadFilterNode extends MockAudioNode {
  public type: BiquadFilterType = 'lowpass';
  public frequency = new MockAudioParam();
  public Q = new MockAudioParam();

  constructor() {
    super('biquadFilter');
  }
}

class MockGainNode extends MockAudioNode {
  public gain = new MockAudioParam();

  constructor() {
    super('gain');
  }
}

class MockAudioBuffer {
  public readonly sampleRate: number;
  public readonly length: number;
  private readonly channelData: Float32Array;

  constructor(length: number, sampleRate: number) {
    this.length = length;
    this.sampleRate = sampleRate;
    this.channelData = new Float32Array(length);
  }

  public getChannelData(): Float32Array {
    return this.channelData;
  }
}

class MockAudioContext {
  public static instances: MockAudioContext[] = [];
  public currentTime = 10;
  public sampleRate = 48000;
  public state: AudioContextState = 'running';
  public destination = new MockAudioNode('destination');
  public bufferSources: MockBufferSourceNode[] = [];
  public oscillators: MockOscillatorNode[] = [];
  public filters: MockBiquadFilterNode[] = [];
  public gains: MockGainNode[] = [];
  public buffersCreated = 0;
  public resumeCalls = 0;

  constructor() {
    MockAudioContext.instances.push(this);
  }

  public resume(): Promise<void> {
    this.resumeCalls++;
    this.state = 'running';
    return Promise.resolve();
  }

  public createBuffer(_channels: number, length: number, sampleRate: number): MockAudioBuffer {
    this.buffersCreated++;
    return new MockAudioBuffer(length, sampleRate);
  }

  public createBufferSource(): MockBufferSourceNode {
    const node = new MockBufferSourceNode();
    this.bufferSources.push(node);
    return node;
  }

  public createOscillator(): MockOscillatorNode {
    const node = new MockOscillatorNode();
    this.oscillators.push(node);
    return node;
  }

  public createBiquadFilter(): MockBiquadFilterNode {
    const node = new MockBiquadFilterNode();
    this.filters.push(node);
    return node;
  }

  public createGain(): MockGainNode {
    const node = new MockGainNode();
    this.gains.push(node);
    return node;
  }
}

function getChain(start: MockAudioNode): string[] {
  const kinds: string[] = [start.kind];
  let curr: MockAudioNode | undefined = start;
  while (curr && curr.connections.length > 0) {
    curr = curr.connections[0];
    kinds.push(curr.kind);
  }
  return kinds;
}

function playSingle(event: SoundEvent): MockAudioContext {
  MockAudioContext.instances = [];
  const engine = new SoundEngine();
  engine.play(event);
  expect(MockAudioContext.instances.length).toBe(1);
  return MockAudioContext.instances[0];
}

describe('SoundEngine declarative SFX recipes', () => {
  const originalWindow = (globalThis as { window?: unknown }).window;

  beforeEach(() => {
    MockAudioContext.instances = [];
    (globalThis as { window?: unknown }).window = {
      AudioContext: MockAudioContext,
    };
  });

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
  });

  it('plays cleave with filtered noise whoosh and triangle blade ring', () => {
    const ctx = playSingle({ kind: 'cleave' });
    const now = ctx.currentTime;

    expect(ctx.bufferSources).toHaveLength(1);
    expect(ctx.oscillators).toHaveLength(1);
    expect(ctx.filters).toHaveLength(1);
    expect(ctx.gains).toHaveLength(2);

    const [src] = ctx.bufferSources;
    const [filter] = ctx.filters;
    const [noiseGain, oscGain] = ctx.gains;
    const [osc] = ctx.oscillators;

    expect(getChain(src)).toEqual(['bufferSource', 'biquadFilter', 'gain', 'destination']);
    expect(filter.type).toBe('bandpass');
    expect(filter.Q.value).toBe(2.6);
    expect(filter.frequency.calls).toEqual([
      { method: 'set', value: 1400, time: now },
      { method: 'exp', value: 340, time: now + 0.14 },
    ]);
    expect(noiseGain.gain.calls).toEqual([
      { method: 'set', value: 0.001, time: now },
      { method: 'linear', value: 0.18, time: now + 0.02 },
      { method: 'exp', value: 0.001, time: now + 0.16 },
    ]);
    expect(src.startedAt).toBe(now);
    expect(src.stoppedAt).toBeCloseTo(now + 0.17, 6);

    expect(getChain(osc)).toEqual(['oscillator', 'gain', 'destination']);
    expect(osc.type).toBe('triangle');
    expect(osc.frequency.calls).toEqual([
      { method: 'set', value: 760, time: now },
      { method: 'exp', value: 280, time: now + 0.11 },
    ]);
    expect(oscGain.gain.calls).toEqual([
      { method: 'set', value: 0.07, time: now },
      { method: 'exp', value: 0.001, time: now + 0.12 },
    ]);
    expect(osc.startedAt).toBe(now);
    expect(osc.stoppedAt).toBeCloseTo(now + 0.13, 6);
  });

  it('supports multi-stage frequency ramps for fireballCast and flask', () => {
    const castCtx = playSingle({ kind: 'fireballCast' });
    const now = castCtx.currentTime;
    expect(castCtx.bufferSources).toHaveLength(1);
    expect(castCtx.filters).toHaveLength(1);
    expect(castCtx.filters[0].type).toBe('bandpass');
    expect(castCtx.filters[0].Q.value).toBe(1.8);
    expect(castCtx.filters[0].frequency.calls).toEqual([
      { method: 'set', value: 320, time: now },
      { method: 'exp', value: 980, time: now + 0.11 },
      { method: 'exp', value: 280, time: now + 0.22 },
    ]);
    expect(castCtx.gains[0].gain.calls).toEqual([
      { method: 'set', value: 0.001, time: now },
      { method: 'linear', value: 0.15, time: now + 0.03 },
      { method: 'exp', value: 0.001, time: now + 0.23 },
    ]);
    expect(castCtx.bufferSources[0].stoppedAt).toBeCloseTo(now + 0.24, 6);

    const flaskCtx = playSingle({ kind: 'flask' });
    expect(flaskCtx.oscillators).toHaveLength(1);
    expect(flaskCtx.oscillators[0].type).toBe('sine');
    expect(flaskCtx.oscillators[0].frequency.calls).toEqual([
      { method: 'set', value: 340, time: now },
      { method: 'exp', value: 680, time: now + 0.09 },
      { method: 'exp', value: 520, time: now + 0.16 },
    ]);
    expect(flaskCtx.gains[0].gain.calls).toEqual([
      { method: 'set', value: 0.001, time: now },
      { method: 'linear', value: 0.1, time: now + 0.02 },
      { method: 'exp', value: 0.001, time: now + 0.18 },
    ]);
    expect(flaskCtx.oscillators[0].stoppedAt).toBeCloseTo(now + 0.19, 6);
  });

  it('supports linear frequency ramp and lowpass filter for bossTelegraph', () => {
    const ctx = playSingle({ kind: 'bossTelegraph' });
    const now = ctx.currentTime;
    const [osc] = ctx.oscillators;
    const [filter] = ctx.filters;
    const [gain] = ctx.gains;

    expect(getChain(osc)).toEqual(['oscillator', 'biquadFilter', 'gain', 'destination']);
    expect(osc.type).toBe('sawtooth');
    expect(osc.frequency.calls).toEqual([
      { method: 'set', value: 95, time: now },
      { method: 'linear', value: 145, time: now + 0.35 },
    ]);
    expect(filter.type).toBe('lowpass');
    expect(filter.frequency.calls).toEqual([{ method: 'set', value: 360, time: now }]);
    expect(gain.gain.calls).toEqual([
      { method: 'set', value: 0.001, time: now },
      { method: 'linear', value: 0.12, time: now + 0.06 },
      { method: 'exp', value: 0.001, time: now + 0.38 },
    ]);
    expect(osc.stoppedAt).toBeCloseTo(now + 0.4, 6);
  });

  it('supports per-note arpeggio frequency multipliers and highpass noise for frostNova', () => {
    const ctx = playSingle({ kind: 'frostNova' });
    const now = ctx.currentTime;
    const expectedFreqs = [1180, 1568, 2093, 2637];

    expect(ctx.oscillators).toHaveLength(4);
    expectedFreqs.forEach((f, idx) => {
      const t0 = now + idx * 0.022;
      const osc = ctx.oscillators[idx];
      const gain = ctx.gains[idx];
      expect(osc.type).toBe('sine');
      expect(osc.frequency.calls).toEqual([
        { method: 'set', value: f, time: t0 },
        { method: 'exp', value: f * 0.88, time: t0 + 0.32 },
      ]);
      expect(gain.gain.calls).toEqual([
        { method: 'set', value: 0.001, time: t0 },
        { method: 'linear', value: 0.065, time: t0 + 0.015 },
        { method: 'exp', value: 0.001, time: t0 + 0.34 },
      ]);
      expect(osc.startedAt).toBeCloseTo(t0, 6);
      expect(osc.stoppedAt).toBeCloseTo(t0 + 0.35, 6);
    });

    expect(ctx.bufferSources).toHaveLength(1);
    expect(ctx.filters).toHaveLength(1);
    expect(ctx.filters[0].type).toBe('highpass');
    expect(ctx.filters[0].frequency.calls).toEqual([{ method: 'set', value: 2800, time: now }]);
    expect(ctx.gains[4].gain.calls).toEqual([
      { method: 'set', value: 0.11, time: now },
      { method: 'exp', value: 0.001, time: now + 0.18 },
    ]);
    expect(ctx.bufferSources[0].stoppedAt).toBeCloseTo(now + 0.19, 6);
  });

  it('handles dynamic fireballExplode variants for normal vs crit', () => {
    for (const isCrit of [false, true]) {
      const ctx = playSingle({ kind: 'fireballExplode', isCrit });
      const now = ctx.currentTime;

      expect(ctx.oscillators).toHaveLength(1);
      expect(ctx.bufferSources).toHaveLength(1);
      expect(ctx.oscillators[0].frequency.calls).toEqual([
        { method: 'set', value: isCrit ? 135 : 110, time: now },
        { method: 'exp', value: 32, time: now + 0.32 },
      ]);
      expect(ctx.gains[0].gain.calls).toEqual([
        { method: 'set', value: isCrit ? 0.28 : 0.22, time: now },
        { method: 'exp', value: 0.001, time: now + 0.34 },
      ]);
      expect(ctx.oscillators[0].stoppedAt).toBeCloseTo(now + 0.35, 6);

      expect(ctx.filters[0].type).toBe('lowpass');
      expect(ctx.filters[0].frequency.calls).toEqual([
        { method: 'set', value: isCrit ? 1600 : 1200, time: now },
        { method: 'exp', value: 140, time: now + 0.34 },
      ]);
      expect(ctx.gains[1].gain.calls).toEqual([
        { method: 'set', value: isCrit ? 0.22 : 0.16, time: now },
        { method: 'exp', value: 0.001, time: now + 0.35 },
      ]);
      expect(ctx.bufferSources[0].stoppedAt).toBeCloseTo(now + 0.36, 6);
    }
  });

  it('handles dynamic enemyKill variants for normal vs elite', () => {
    for (const isElite of [false, true]) {
      const ctx = playSingle({ kind: 'enemyKill', isElite });
      const now = ctx.currentTime;
      const [osc] = ctx.oscillators;
      const [gain] = ctx.gains;

      expect(osc.type).toBe('sine');
      expect(osc.frequency.calls).toEqual([
        { method: 'set', value: isElite ? 190 : 140, time: now },
        { method: 'exp', value: 36, time: now + (isElite ? 0.34 : 0.18) },
      ]);
      expect(gain.gain.calls).toEqual([
        { method: 'set', value: isElite ? 0.22 : 0.13, time: now },
        { method: 'exp', value: 0.001, time: now + (isElite ? 0.36 : 0.19) },
      ]);
      expect(osc.stoppedAt).toBeCloseTo(now + (isElite ? 0.37 : 0.2), 6);
    }
  });

  it('handles all ItemRarity lootDrop variants accurately', () => {
    const expected: Record<
      ItemRarity,
      { notes: number[]; wave: OscillatorType; peak: number; decay: number; stop: number }
    > = {
      normal: { notes: [587.3], wave: 'sine', peak: 0.055, decay: 0.24, stop: 0.26 },
      magic: { notes: [740, 1108.7], wave: 'sine', peak: 0.08, decay: 0.24, stop: 0.26 },
      rare: { notes: [880, 1108.7, 1318.5, 1760], wave: 'triangle', peak: 0.11, decay: 0.45, stop: 0.47 },
      unique: {
        notes: [523.25, 659.25, 783.99, 1046.5, 1567.98],
        wave: 'triangle',
        peak: 0.14,
        decay: 0.6,
        stop: 0.62,
      },
    };

    for (const [rarity, spec] of Object.entries(expected) as [ItemRarity, (typeof expected)[ItemRarity]][]) {
      const ctx = playSingle({ kind: 'lootDrop', rarity });
      const now = ctx.currentTime;
      expect(ctx.oscillators).toHaveLength(spec.notes.length);

      spec.notes.forEach((freq, i) => {
        const t0 = now + i * 0.045;
        const osc = ctx.oscillators[i];
        const gain = ctx.gains[i];
        expect(osc.type).toBe(spec.wave);
        expect(osc.frequency.calls).toEqual([{ method: 'set', value: freq, time: t0 }]);
        expect(gain.gain.calls).toEqual([
          { method: 'set', value: 0.001, time: t0 },
          { method: 'linear', value: spec.peak, time: t0 + 0.01 },
          { method: 'exp', value: 0.001, time: t0 + spec.decay },
        ]);
        expect(osc.startedAt).toBeCloseTo(t0, 6);
        expect(osc.stoppedAt).toBeCloseTo(t0 + spec.stop, 6);
      });
    }
  });

  it('uses identical recipe for shrineActivate and portalDescend, and distinct recipes for gemDrop vs gemSocket', () => {
    const shrineCtx = playSingle({ kind: 'shrineActivate' });
    const portalCtx = playSingle({ kind: 'portalDescend' });

    expect(shrineCtx.oscillators.map((o) => o.frequency.calls)).toEqual(
      portalCtx.oscillators.map((o) => o.frequency.calls),
    );
    expect(shrineCtx.gains.map((g) => g.gain.calls)).toEqual(
      portalCtx.gains.map((g) => g.gain.calls),
    );
    expect(shrineCtx.oscillators.map((o) => o.stoppedAt)).toEqual(
      portalCtx.oscillators.map((o) => o.stoppedAt),
    );

    const gemDropCtx = playSingle({ kind: 'gemDrop' });
    const gemSocketCtx = playSingle({ kind: 'gemSocket' });
    expect(gemDropCtx.oscillators).toHaveLength(3);
    expect(gemSocketCtx.oscillators).toHaveLength(2);
    expect(gemDropCtx.oscillators.map((o) => o.frequency.calls[0].value)).toEqual([
      1046.5, 1318.5, 1567.98,
    ]);
    expect(gemSocketCtx.oscillators.map((o) => o.frequency.calls[0].value)).toEqual([
      659.25, 987.77,
    ]);
  });

  it('verifies remaining static recipes and static filter cutoff values', () => {
    const flameDashCtx = playSingle({ kind: 'flameDash' });
    const now = flameDashCtx.currentTime;
    expect(getChain(flameDashCtx.bufferSources[0])).toEqual([
      'bufferSource',
      'biquadFilter',
      'gain',
      'destination',
    ]);
    expect(flameDashCtx.filters[0].type).toBe('bandpass');
    expect(flameDashCtx.filters[0].Q.value).toBe(1.6);
    expect(flameDashCtx.filters[0].frequency.calls).toEqual([
      { method: 'set', value: 260, time: now },
      { method: 'exp', value: 1600, time: now + 0.14 },
    ]);
    expect(flameDashCtx.gains[0].gain.calls).toEqual([
      { method: 'set', value: 0.16, time: now },
      { method: 'exp', value: 0.001, time: now + 0.2 },
    ]);
    expect(flameDashCtx.bufferSources[0].stoppedAt).toBeCloseTo(now + 0.21, 6);

    expect(flameDashCtx.filters[1].type).toBe('lowpass');
    expect(flameDashCtx.filters[1].frequency.value).toBe(700);
    expect(getChain(flameDashCtx.oscillators[0])).toEqual([
      'oscillator',
      'biquadFilter',
      'gain',
      'destination',
    ]);
    expect(flameDashCtx.oscillators[0].type).toBe('sawtooth');
    expect(flameDashCtx.oscillators[0].frequency.calls).toEqual([
      { method: 'set', value: 150, time: now },
      { method: 'exp', value: 420, time: now + 0.15 },
    ]);
    expect(flameDashCtx.gains[1].gain.calls).toEqual([
      { method: 'set', value: 0.055, time: now },
      { method: 'exp', value: 0.001, time: now + 0.16 },
    ]);
    expect(flameDashCtx.oscillators[0].stoppedAt).toBeCloseTo(now + 0.17, 6);

    const enemyHitCtx = playSingle({ kind: 'enemyHit' });
    expect(enemyHitCtx.oscillators[0].type).toBe('triangle');
    expect(enemyHitCtx.oscillators[0].frequency.calls).toEqual([
      { method: 'set', value: 170, time: now },
      { method: 'exp', value: 58, time: now + 0.08 },
    ]);
    expect(enemyHitCtx.gains[0].gain.calls).toEqual([
      { method: 'set', value: 0.12, time: now },
      { method: 'exp', value: 0.001, time: now + 0.09 },
    ]);
    expect(enemyHitCtx.oscillators[0].stoppedAt).toBeCloseTo(now + 0.1, 6);

    const enemyCritCtx = playSingle({ kind: 'enemyCrit' });
    expect(enemyCritCtx.oscillators).toHaveLength(2);
    expect(enemyCritCtx.filters).toHaveLength(1);
    expect(enemyCritCtx.filters[0].frequency.value).toBe(600);
    expect(getChain(enemyCritCtx.oscillators[0])).toEqual([
      'oscillator',
      'biquadFilter',
      'gain',
      'destination',
    ]);
    expect(enemyCritCtx.oscillators[0].frequency.calls).toEqual([
      { method: 'set', value: 220, time: now },
      { method: 'exp', value: 48, time: now + 0.13 },
    ]);
    expect(enemyCritCtx.oscillators[0].stoppedAt).toBeCloseTo(now + 0.15, 6);
    expect(getChain(enemyCritCtx.oscillators[1])).toEqual(['oscillator', 'gain', 'destination']);
    expect(enemyCritCtx.oscillators[1].frequency.calls).toEqual([
      { method: 'set', value: 1320, time: now },
      { method: 'exp', value: 880, time: now + 0.11 },
    ]);
    expect(enemyCritCtx.oscillators[1].stoppedAt).toBeCloseTo(now + 0.13, 6);

    const propBreakCtx = playSingle({ kind: 'propBreak' });
    expect(propBreakCtx.filters[0].type).toBe('bandpass');
    expect(propBreakCtx.filters[0].Q.value).toBe(1.4);
    expect(propBreakCtx.filters[0].frequency.calls).toEqual([
      { method: 'set', value: 620, time: now },
    ]);
    expect(propBreakCtx.gains[0].gain.calls).toEqual([
      { method: 'set', value: 0.14, time: now },
      { method: 'exp', value: 0.001, time: now + 0.14 },
    ]);
    expect(propBreakCtx.bufferSources[0].stoppedAt).toBeCloseTo(now + 0.15, 6);

    const chestOpenCtx = playSingle({ kind: 'chestOpen' });
    expect(chestOpenCtx.oscillators[0].type).toBe('triangle');
    expect(chestOpenCtx.oscillators[0].frequency.calls).toEqual([
      { method: 'set', value: 220, time: now },
      { method: 'exp', value: 440, time: now + 0.16 },
    ]);
    expect(chestOpenCtx.gains[0].gain.calls).toEqual([
      { method: 'set', value: 0.11, time: now },
      { method: 'exp', value: 0.001, time: now + 0.22 },
    ]);
    expect(chestOpenCtx.oscillators[0].stoppedAt).toBeCloseTo(now + 0.24, 6);

    const bossSlamCtx = playSingle({ kind: 'bossSlam' });
    expect(bossSlamCtx.oscillators[0].type).toBe('sine');
    expect(bossSlamCtx.oscillators[0].frequency.calls).toEqual([
      { method: 'set', value: 115, time: now },
      { method: 'exp', value: 26, time: now + 0.48 },
    ]);
    expect(bossSlamCtx.gains[0].gain.calls).toEqual([
      { method: 'set', value: 0.32, time: now },
      { method: 'exp', value: 0.001, time: now + 0.5 },
    ]);
    expect(bossSlamCtx.oscillators[0].stoppedAt).toBeCloseTo(now + 0.52, 6);

    const levelUpCtx = playSingle({ kind: 'levelUp' });
    expect(levelUpCtx.oscillators).toHaveLength(4);
    [293.66, 440, 587.33, 739.99].forEach((freq, idx) => {
      const t0 = now + idx * 0.065;
      expect(levelUpCtx.oscillators[idx].type).toBe('triangle');
      expect(levelUpCtx.oscillators[idx].frequency.calls).toEqual([
        { method: 'set', value: freq, time: t0 },
      ]);
      expect(levelUpCtx.gains[idx].gain.calls).toEqual([
        { method: 'set', value: 0.001, time: t0 },
        { method: 'linear', value: 0.11, time: t0 + 0.03 },
        { method: 'exp', value: 0.001, time: t0 + 0.72 },
      ]);
      expect(levelUpCtx.oscillators[idx].stoppedAt).toBeCloseTo(t0 + 0.75, 6);
    });

    const uiClickCtx = playSingle({ kind: 'uiClick' });
    expect(uiClickCtx.oscillators[0].type).toBe('triangle');
    expect(uiClickCtx.oscillators[0].frequency.calls).toEqual([
      { method: 'set', value: 520, time: now },
      { method: 'exp', value: 240, time: now + 0.045 },
    ]);
    expect(uiClickCtx.gains[0].gain.calls).toEqual([
      { method: 'set', value: 0.06, time: now },
      { method: 'exp', value: 0.001, time: now + 0.05 },
    ]);
    expect(uiClickCtx.oscillators[0].stoppedAt).toBeCloseTo(now + 0.055, 6);
  });

  it('reuses cached noise buffer across noise effects and respects mute state', () => {
    const engine = new SoundEngine();
    engine.playAll([{ kind: 'cleave' }, { kind: 'propBreak' }, { kind: 'fireballCast' }]);

    expect(MockAudioContext.instances).toHaveLength(1);
    const ctx = MockAudioContext.instances[0];
    expect(ctx.buffersCreated).toBe(1);
    expect(ctx.bufferSources).toHaveLength(3);
    expect(ctx.bufferSources[0].buffer).toBe(ctx.bufferSources[1].buffer);
    expect(ctx.bufferSources[1].buffer).toBe(ctx.bufferSources[2].buffer);

    engine.setMuted(true);
    engine.play({ kind: 'bossSlam' });
    expect(ctx.oscillators).toHaveLength(1); // Only cleave's oscillator, bossSlam was muted
  });
});
