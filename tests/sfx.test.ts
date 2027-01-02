import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SoundEngine } from '../src/audio/sfx';
import type { SoundEvent } from '../src/game/types';

interface ParamCall {
  op: 'set' | 'linear' | 'exp';
  value: number;
  time: number;
}

class FakeAudioParam {
  public value = 0;
  public calls: ParamCall[] = [];

  public setValueAtTime(value: number, time: number): this {
    this.value = value;
    this.calls.push({ op: 'set', value, time });
    return this;
  }

  public linearRampToValueAtTime(value: number, time: number): this {
    this.calls.push({ op: 'linear', value, time });
    return this;
  }

  public exponentialRampToValueAtTime(value: number, time: number): this {
    this.calls.push({ op: 'exp', value, time });
    return this;
  }
}

class FakeAudioNode {
  public readonly kind: string;
  public connectedTo: FakeAudioNode[] = [];

  constructor(kind: string) {
    this.kind = kind;
  }

  public connect(target: FakeAudioNode): FakeAudioNode {
    this.connectedTo.push(target);
    return target;
  }
}

class FakeBufferSourceNode extends FakeAudioNode {
  public buffer: FakeAudioBuffer | null = null;
  public startTime: number | null = null;
  public stopTime: number | null = null;

  constructor() {
    super('bufferSource');
  }

  public start(when = 0): void {
    this.startTime = when;
  }

  public stop(when = 0): void {
    this.stopTime = when;
  }
}

class FakeOscillatorNode extends FakeAudioNode {
  public type: OscillatorType = 'sine';
  public frequency = new FakeAudioParam();
  public startTime: number | null = null;
  public stopTime: number | null = null;

  constructor() {
    super('oscillator');
  }

  public start(when = 0): void {
    this.startTime = when;
  }

  public stop(when = 0): void {
    this.stopTime = when;
  }
}

class FakeBiquadFilterNode extends FakeAudioNode {
  public type: BiquadFilterType = 'lowpass';
  public frequency = new FakeAudioParam();
  public Q = new FakeAudioParam();

  constructor() {
    super('biquadFilter');
  }
}

class FakeGainNode extends FakeAudioNode {
  public gain = new FakeAudioParam();

  constructor() {
    super('gain');
  }
}

class FakeAudioBuffer {
  public readonly numberOfChannels: number;
  public readonly length: number;
  public readonly sampleRate: number;
  private readonly channels: Float32Array[];

  constructor(channels: number, length: number, sampleRate: number) {
    this.numberOfChannels = channels;
    this.length = length;
    this.sampleRate = sampleRate;
    this.channels = Array.from({ length: channels }, () => new Float32Array(length));
  }

  public getChannelData(channel: number): Float32Array {
    return this.channels[channel];
  }
}

class FakeAudioContext {
  public static instances: FakeAudioContext[] = [];
  public state: AudioContextState = 'running';
  public currentTime = 10;
  public sampleRate = 48000;
  public destination = new FakeAudioNode('destination');
  public resumeCalls = 0;

  public buffers: FakeAudioBuffer[] = [];
  public bufferSources: FakeBufferSourceNode[] = [];
  public oscillators: FakeOscillatorNode[] = [];
  public filters: FakeBiquadFilterNode[] = [];
  public gains: FakeGainNode[] = [];
  public throwOnCreateOscillator = false;

  constructor() {
    FakeAudioContext.instances.push(this);
  }

  public resume(): Promise<void> {
    this.resumeCalls += 1;
    this.state = 'running';
    return Promise.resolve();
  }

  public createBuffer(channels: number, length: number, sampleRate: number): FakeAudioBuffer {
    const buf = new FakeAudioBuffer(channels, length, sampleRate);
    this.buffers.push(buf);
    return buf;
  }

  public createBufferSource(): FakeBufferSourceNode {
    const node = new FakeBufferSourceNode();
    this.bufferSources.push(node);
    return node;
  }

  public createOscillator(): FakeOscillatorNode {
    if (this.throwOnCreateOscillator) {
      throw new Error('Synthetic Web Audio failure');
    }
    const node = new FakeOscillatorNode();
    this.oscillators.push(node);
    return node;
  }

  public createBiquadFilter(): FakeBiquadFilterNode {
    const node = new FakeBiquadFilterNode();
    this.filters.push(node);
    return node;
  }

  public createGain(): FakeGainNode {
    const node = new FakeGainNode();
    this.gains.push(node);
    return node;
  }
}

describe('SoundEngine Web Audio synthesis', () => {
  const originalWindow = (globalThis as { window?: unknown }).window;

  beforeEach(() => {
    FakeAudioContext.instances = [];
    (globalThis as { window?: unknown }).window = {
      AudioContext: FakeAudioContext,
    };
  });

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
  });

  it('wires noise burst with attack ramp and tone layer for cleave', () => {
    const sfx = new SoundEngine();
    sfx.play({ kind: 'cleave' });

    const ctx = FakeAudioContext.instances[0];
    expect(ctx).toBeDefined();
    expect(ctx.bufferSources).toHaveLength(1);
    expect(ctx.filters).toHaveLength(1);
    expect(ctx.oscillators).toHaveLength(1);
    expect(ctx.gains).toHaveLength(2);

    // Noise layer: src -> bandpass filter -> gain -> destination
    const src = ctx.bufferSources[0];
    const filter = ctx.filters[0];
    const noiseGain = ctx.gains[0];
    expect(src.buffer).toBe(ctx.buffers[0]);
    expect(src.connectedTo).toEqual([filter]);
    expect(filter.connectedTo).toEqual([noiseGain]);
    expect(noiseGain.connectedTo).toEqual([ctx.destination]);
    expect(filter.type).toBe('bandpass');
    expect(filter.Q.value).toBe(2.6);
    expect(filter.frequency.calls).toEqual([
      { op: 'set', value: 1400, time: 10 },
      { op: 'exp', value: 340, time: 10.14 },
    ]);
    expect(noiseGain.gain.calls).toEqual([
      { op: 'set', value: 0.001, time: 10 },
      { op: 'linear', value: 0.18, time: 10.02 },
      { op: 'exp', value: 0.001, time: 10.16 },
    ]);
    expect(src.startTime).toBe(10);
    expect(src.stopTime).toBeCloseTo(10.17, 6);

    // Tone layer: osc -> gain -> destination
    const osc = ctx.oscillators[0];
    const oscGain = ctx.gains[1];
    expect(osc.type).toBe('triangle');
    expect(osc.connectedTo).toEqual([oscGain]);
    expect(oscGain.connectedTo).toEqual([ctx.destination]);
    expect(osc.frequency.calls).toEqual([
      { op: 'set', value: 760, time: 10 },
      { op: 'exp', value: 280, time: 10.11 },
    ]);
    expect(oscGain.gain.calls).toEqual([
      { op: 'set', value: 0.07, time: 10 },
      { op: 'exp', value: 0.001, time: 10.12 },
    ]);
    expect(osc.startTime).toBe(10);
    expect(osc.stopTime).toBeCloseTo(10.13, 6);
  });

  it('schedules multi-stage noise frequency ramps for fireballCast and static filter for propBreak', () => {
    const sfx = new SoundEngine();
    sfx.play({ kind: 'fireballCast' });
    sfx.play({ kind: 'propBreak' });

    const ctx = FakeAudioContext.instances[0];
    // Cached noise buffer created only once across multiple noise bursts
    expect(ctx.buffers).toHaveLength(1);
    expect(ctx.bufferSources).toHaveLength(2);

    // fireballCast
    const castFilter = ctx.filters[0];
    expect(castFilter.type).toBe('bandpass');
    expect(castFilter.Q.value).toBe(1.8);
    expect(castFilter.frequency.calls).toEqual([
      { op: 'set', value: 320, time: 10 },
      { op: 'exp', value: 980, time: 10.11 },
      { op: 'exp', value: 280, time: 10.22 },
    ]);
    expect(ctx.gains[0].gain.calls).toEqual([
      { op: 'set', value: 0.001, time: 10 },
      { op: 'linear', value: 0.15, time: 10.03 },
      { op: 'exp', value: 0.001, time: 10.23 },
    ]);
    expect(ctx.bufferSources[0].stopTime).toBeCloseTo(10.24, 6);

    // propBreak
    const propFilter = ctx.filters[1];
    expect(propFilter.type).toBe('bandpass');
    expect(propFilter.Q.value).toBe(1.4);
    expect(propFilter.frequency.calls).toEqual([{ op: 'set', value: 620, time: 10 }]);
    expect(ctx.gains[1].gain.calls).toEqual([
      { op: 'set', value: 0.14, time: 10 },
      { op: 'exp', value: 0.001, time: 10.14 },
    ]);
    expect(ctx.bufferSources[1].stopTime).toBeCloseTo(10.15, 6);
  });

  it('wires lowpass-filtered linear frequency ramp for bossTelegraph and multi-stage ramp for flask', () => {
    const sfx = new SoundEngine();
    sfx.play({ kind: 'bossTelegraph' });
    sfx.play({ kind: 'flask' });

    const ctx = FakeAudioContext.instances[0];
    expect(ctx.oscillators).toHaveLength(2);
    expect(ctx.filters).toHaveLength(1);

    // bossTelegraph: osc -> lowpass filter -> gain -> destination
    const bossOsc = ctx.oscillators[0];
    const bossFilter = ctx.filters[0];
    const bossGain = ctx.gains[0];
    expect(bossOsc.type).toBe('sawtooth');
    expect(bossOsc.frequency.calls).toEqual([
      { op: 'set', value: 95, time: 10 },
      { op: 'linear', value: 145, time: 10.35 },
    ]);
    expect(bossFilter.type).toBe('lowpass');
    expect(bossFilter.frequency.calls).toEqual([{ op: 'set', value: 360, time: 10 }]);
    expect(bossOsc.connectedTo).toEqual([bossFilter]);
    expect(bossFilter.connectedTo).toEqual([bossGain]);
    expect(bossGain.connectedTo).toEqual([ctx.destination]);
    expect(bossGain.gain.calls).toEqual([
      { op: 'set', value: 0.001, time: 10 },
      { op: 'linear', value: 0.12, time: 10.06 },
      { op: 'exp', value: 0.001, time: 10.38 },
    ]);
    expect(bossOsc.stopTime).toBeCloseTo(10.4, 6);

    // flask: multi-stage exponential ramp
    const flaskOsc = ctx.oscillators[1];
    const flaskGain = ctx.gains[1];
    expect(flaskOsc.type).toBe('sine');
    expect(flaskOsc.frequency.calls).toEqual([
      { op: 'set', value: 340, time: 10 },
      { op: 'exp', value: 680, time: 10.09 },
      { op: 'exp', value: 520, time: 10.16 },
    ]);
    expect(flaskGain.gain.calls).toEqual([
      { op: 'set', value: 0.001, time: 10 },
      { op: 'linear', value: 0.1, time: 10.02 },
      { op: 'exp', value: 0.001, time: 10.18 },
    ]);
    expect(flaskOsc.stopTime).toBeCloseTo(10.19, 6);
  });

  it('wires filtered and unfiltered voices for flameDash, enemyCrit, and fireballExplode', () => {
    const sfx = new SoundEngine();
    sfx.play({ kind: 'flameDash' });
    sfx.play({ kind: 'enemyCrit' });
    sfx.play({ kind: 'fireballExplode', isCrit: true });

    const ctx = FakeAudioContext.instances[0];
    // flameDash: 1 noise + 1 lowpass sawtooth
    const dashFilter = ctx.filters[1];
    expect(dashFilter.type).toBe('lowpass');
    expect(dashFilter.frequency.value).toBe(700);
    expect(ctx.oscillators[0].type).toBe('sawtooth');
    expect(ctx.oscillators[0].connectedTo).toEqual([dashFilter]);

    // enemyCrit: lowpass sawtooth + unfiltered sine ping
    const critFilter = ctx.filters[2];
    expect(critFilter.type).toBe('lowpass');
    expect(critFilter.frequency.value).toBe(600);
    expect(ctx.oscillators[1].connectedTo).toEqual([critFilter]);
    expect(ctx.oscillators[2].type).toBe('sine');
    expect(ctx.oscillators[2].connectedTo).toEqual([ctx.gains[3]]);

    // fireballExplode (isCrit: true): sub-bass sine (135->32) + lowpass noise (1600->140)
    const boomOsc = ctx.oscillators[3];
    expect(boomOsc.frequency.calls[0]).toEqual({ op: 'set', value: 135, time: 10 });
    expect(boomOsc.stopTime).toBeCloseTo(10.35, 6);
    const boomNoiseFilter = ctx.filters[3];
    expect(boomNoiseFilter.type).toBe('lowpass');
    expect(boomNoiseFilter.frequency.calls[0]).toEqual({ op: 'set', value: 1600, time: 10 });
    expect(ctx.bufferSources[1].stopTime).toBeCloseTo(10.36, 6);
  });

  it('staggers arpeggio notes with per-note frequency ramps for frostNova and chords for loot/gems/levelUp', () => {
    const sfx = new SoundEngine();
    sfx.play({ kind: 'frostNova' });

    const ctx = FakeAudioContext.instances[0];
    expect(ctx.oscillators).toHaveLength(4);
    expect(ctx.bufferSources).toHaveLength(1);
    expect(ctx.filters).toHaveLength(1);
    expect(ctx.filters[0].type).toBe('highpass');
    expect(ctx.filters[0].frequency.calls).toEqual([{ op: 'set', value: 2800, time: 10 }]);

    const expectedNotes = [1180, 1568, 2093, 2637];
    expectedNotes.forEach((freq, idx) => {
      const osc = ctx.oscillators[idx];
      const t0 = 10 + idx * 0.022;
      expect(osc.type).toBe('sine');
      expect(osc.startTime).toBeCloseTo(t0, 6);
      expect(osc.stopTime).toBeCloseTo(t0 + 0.35, 6);
      expect(osc.frequency.calls[0].value).toBe(freq);
      expect(osc.frequency.calls[1].op).toBe('exp');
      expect(osc.frequency.calls[1].value).toBeCloseTo(freq * 0.88, 6);
      expect(osc.frequency.calls[1].time).toBeCloseTo(t0 + 0.32, 6);
    });

    // Unique loot drop: 5 staggered triangle notes
    const sfxLoot = new SoundEngine();
    sfxLoot.play({ kind: 'lootDrop', rarity: 'unique' });
    const lootCtx = FakeAudioContext.instances[1];
    expect(lootCtx.oscillators).toHaveLength(5);
    expect(lootCtx.oscillators[0].type).toBe('triangle');
    expect(lootCtx.oscillators[4].startTime).toBeCloseTo(10 + 4 * 0.045, 6);
    expect(lootCtx.oscillators[4].stopTime).toBeCloseTo(10 + 4 * 0.045 + 0.62, 6);

    // Level up: 4 staggered triangle notes
    const sfxLvl = new SoundEngine();
    sfxLvl.play({ kind: 'levelUp' });
    const lvlCtx = FakeAudioContext.instances[2];
    expect(lvlCtx.oscillators).toHaveLength(4);
    expect(lvlCtx.oscillators[3].startTime).toBeCloseTo(10 + 3 * 0.065, 6);
    expect(lvlCtx.oscillators[3].stopTime).toBeCloseTo(10 + 3 * 0.065 + 0.75, 6);
  });

  it('plays all 20 SoundEvent variants cleanly and guards against mute and synthesis errors', () => {
    const sfx = new SoundEngine();
    const allEvents: SoundEvent[] = [
      { kind: 'cleave' },
      { kind: 'fireballCast' },
      { kind: 'fireballExplode', isCrit: false },
      { kind: 'fireballExplode', isCrit: true },
      { kind: 'frostNova' },
      { kind: 'flameDash' },
      { kind: 'enemyHit' },
      { kind: 'enemyCrit' },
      { kind: 'enemyKill', isElite: false },
      { kind: 'enemyKill', isElite: true },
      { kind: 'lootDrop', rarity: 'normal' },
      { kind: 'lootDrop', rarity: 'magic' },
      { kind: 'lootDrop', rarity: 'rare' },
      { kind: 'lootDrop', rarity: 'unique' },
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

    expect(() => sfx.playAll(allEvents)).not.toThrow();
    const ctx = FakeAudioContext.instances[0];
    expect(ctx.oscillators.length).toBeGreaterThan(30);
    expect(ctx.bufferSources).toHaveLength(7);

    // Suspended context resumes on unlock()
    ctx.state = 'suspended';
    sfx.unlock();
    expect(ctx.resumeCalls).toBe(1);

    // Muted engine creates no new nodes
    const oscBeforeMute = ctx.oscillators.length;
    sfx.setMuted(true);
    sfx.play({ kind: 'uiClick' });
    expect(ctx.oscillators.length).toBe(oscBeforeMute);

    // Synthesis errors are caught safely
    sfx.setMuted(false);
    ctx.throwOnCreateOscillator = true;
    expect(() => sfx.play({ kind: 'uiClick' })).not.toThrow();
  });
});
