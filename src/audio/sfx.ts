import type { ItemRarity, SoundEvent } from '../game/types';

type AudioContextCtor = typeof AudioContext;

type RampMode = 'exponential' | 'linear';
type FreqRampStage = readonly [value: number, at: number, mode?: RampMode];
type FreqSpec = readonly [start: number, ...ramps: FreqRampStage[]];

interface FilterSpec {
  readonly type: BiquadFilterType;
  /** Numeric cutoff sets `frequency.value`; tuple schedules `setValueAtTime` + optional ramps. */
  readonly freq: number | FreqSpec;
  readonly q?: number;
}

interface GainEnvelope {
  readonly peak: number;
  readonly attack?: number;
  readonly decay: number;
}

interface NoiseVoice {
  readonly kind: 'noise';
  readonly filter?: FilterSpec;
  readonly gain: GainEnvelope;
  readonly stop: number;
}

interface ToneVoice {
  readonly kind: 'tone';
  readonly wave: OscillatorType;
  readonly freq: FreqSpec;
  readonly filter?: FilterSpec;
  readonly gain: GainEnvelope;
  readonly stop: number;
}

interface ArpeggioVoice {
  readonly kind: 'arpeggio';
  readonly wave: OscillatorType;
  readonly notes: readonly number[];
  readonly step: number;
  readonly freqRamp?: readonly [multiplier: number, at: number, mode?: RampMode];
  readonly gain: GainEnvelope;
  readonly stop: number;
}

type VoiceDescriptor = NoiseVoice | ToneVoice | ArpeggioVoice;

type SoundEventOf<K extends SoundEvent['kind']> = Extract<SoundEvent, { kind: K }>;
type SfxRecipe<E extends SoundEvent> =
  | readonly VoiceDescriptor[]
  | ((event: E) => readonly VoiceDescriptor[]);
type SfxRecipeMap = {
  readonly [K in SoundEvent['kind']]: SfxRecipe<SoundEventOf<K>>;
};

const SHRINE_ACTIVATE_RECIPE: readonly VoiceDescriptor[] = [
  {
    kind: 'arpeggio',
    wave: 'triangle',
    notes: [392, 587.33, 783.99],
    step: 0.06,
    gain: { peak: 0.1, attack: 0.025, decay: 0.55 },
    stop: 0.58,
  },
];

// PoE-inspired metallic chime; Rare/Unique drops play a rich ascending harmonic chord
const LOOT_DROP_RECIPES: Readonly<Record<ItemRarity, readonly VoiceDescriptor[]>> = {
  unique: [{ kind: 'arpeggio', wave: 'triangle', notes: [523.25, 659.25, 783.99, 1046.5, 1567.98], step: 0.045, gain: { peak: 0.14, attack: 0.01, decay: 0.6 }, stop: 0.62 }],
  rare: [{ kind: 'arpeggio', wave: 'triangle', notes: [880, 1108.7, 1318.5, 1760], step: 0.045, gain: { peak: 0.11, attack: 0.01, decay: 0.45 }, stop: 0.47 }],
  magic: [{ kind: 'arpeggio', wave: 'sine', notes: [740, 1108.7], step: 0.045, gain: { peak: 0.08, attack: 0.01, decay: 0.24 }, stop: 0.26 }],
  normal: [{ kind: 'arpeggio', wave: 'sine', notes: [587.3], step: 0.045, gain: { peak: 0.055, attack: 0.01, decay: 0.24 }, stop: 0.26 }],
};

const SFX_RECIPES: SfxRecipeMap = {
  cleave: [
    // Sweeping filtered noise whoosh + metallic blade ring accent
    { kind: 'noise', filter: { type: 'bandpass', freq: [1400, [340, 0.14]], q: 2.6 }, gain: { peak: 0.18, attack: 0.02, decay: 0.16 }, stop: 0.17 },
    { kind: 'tone', wave: 'triangle', freq: [760, [280, 0.11]], gain: { peak: 0.07, decay: 0.12 }, stop: 0.13 },
  ],
  fireballCast: [
    { kind: 'noise', filter: { type: 'bandpass', freq: [320, [980, 0.11], [280, 0.22]], q: 1.8 }, gain: { peak: 0.15, attack: 0.03, decay: 0.23 }, stop: 0.24 },
  ],
  fireballExplode: ({ isCrit }) => [
    // Deep sub-bass boom + fiery blast roar
    { kind: 'tone', wave: 'sine', freq: [isCrit ? 135 : 110, [32, 0.32]], gain: { peak: isCrit ? 0.28 : 0.22, decay: 0.34 }, stop: 0.35 },
    { kind: 'noise', filter: { type: 'lowpass', freq: [isCrit ? 1600 : 1200, [140, 0.34]] }, gain: { peak: isCrit ? 0.22 : 0.16, decay: 0.35 }, stop: 0.36 },
  ],
  frostNova: [
    // Crystalline ice harmonics + crisp shatter burst
    { kind: 'arpeggio', wave: 'sine', notes: [1180, 1568, 2093, 2637], step: 0.022, freqRamp: [0.88, 0.32], gain: { peak: 0.065, attack: 0.015, decay: 0.34 }, stop: 0.35 },
    { kind: 'noise', filter: { type: 'highpass', freq: [2800] }, gain: { peak: 0.11, decay: 0.18 }, stop: 0.19 },
  ],
  flameDash: [
    { kind: 'noise', filter: { type: 'bandpass', freq: [260, [1600, 0.14]], q: 1.6 }, gain: { peak: 0.16, decay: 0.2 }, stop: 0.21 },
    { kind: 'tone', wave: 'sawtooth', freq: [150, [420, 0.15]], filter: { type: 'lowpass', freq: 700 }, gain: { peak: 0.055, decay: 0.16 }, stop: 0.17 },
  ],
  enemyHit: [
    { kind: 'tone', wave: 'triangle', freq: [170, [58, 0.08]], gain: { peak: 0.12, decay: 0.09 }, stop: 0.1 },
  ],
  enemyCrit: [
    // Heavy impact thud + metallic crit chime ping
    { kind: 'tone', wave: 'sawtooth', freq: [220, [48, 0.13]], filter: { type: 'lowpass', freq: 600 }, gain: { peak: 0.18, decay: 0.14 }, stop: 0.15 },
    { kind: 'tone', wave: 'sine', freq: [1320, [880, 0.11]], gain: { peak: 0.08, decay: 0.12 }, stop: 0.13 },
  ],
  enemyKill: ({ isElite }) => [
    { kind: 'tone', wave: 'sine', freq: [isElite ? 190 : 140, [36, isElite ? 0.34 : 0.18]], gain: { peak: isElite ? 0.22 : 0.13, decay: isElite ? 0.36 : 0.19 }, stop: isElite ? 0.37 : 0.2 },
  ],
  lootDrop: ({ rarity }) => LOOT_DROP_RECIPES[rarity],
  gemDrop: [
    { kind: 'arpeggio', wave: 'sine', notes: [1046.5, 1318.5, 1567.98], step: 0.04, gain: { peak: 0.09, attack: 0.012, decay: 0.3 }, stop: 0.32 },
  ],
  gemSocket: [
    { kind: 'arpeggio', wave: 'sine', notes: [659.25, 987.77], step: 0.04, gain: { peak: 0.09, attack: 0.012, decay: 0.3 }, stop: 0.32 },
  ],
  propBreak: [
    { kind: 'noise', filter: { type: 'bandpass', freq: [620], q: 1.4 }, gain: { peak: 0.14, decay: 0.14 }, stop: 0.15 },
  ],
  shrineActivate: SHRINE_ACTIVATE_RECIPE,
  chestOpen: [
    { kind: 'tone', wave: 'triangle', freq: [220, [440, 0.16]], gain: { peak: 0.11, decay: 0.22 }, stop: 0.24 },
  ],
  bossTelegraph: [
    { kind: 'tone', wave: 'sawtooth', freq: [95, [145, 0.35, 'linear']], filter: { type: 'lowpass', freq: [360] }, gain: { peak: 0.12, attack: 0.06, decay: 0.38 }, stop: 0.4 },
  ],
  bossSlam: [
    { kind: 'tone', wave: 'sine', freq: [115, [26, 0.48]], gain: { peak: 0.32, decay: 0.5 }, stop: 0.52 },
  ],
  portalDescend: SHRINE_ACTIVATE_RECIPE,
  levelUp: [
    // Resonant dark-fantasy minor-to-fifth fanfare chord (D4 - A4 - D5 - F#5)
    { kind: 'arpeggio', wave: 'triangle', notes: [293.66, 440, 587.33, 739.99], step: 0.065, gain: { peak: 0.11, attack: 0.03, decay: 0.72 }, stop: 0.75 },
  ],
  flask: [
    // Crisp liquid sip / ascending shimmer
    { kind: 'tone', wave: 'sine', freq: [340, [680, 0.09], [520, 0.16]], gain: { peak: 0.1, attack: 0.02, decay: 0.18 }, stop: 0.19 },
  ],
  uiClick: [
    { kind: 'tone', wave: 'triangle', freq: [520, [240, 0.045]], gain: { peak: 0.06, decay: 0.05 }, stop: 0.055 },
  ],
};

function resolveRecipe<K extends SoundEvent['kind']>(
  event: SoundEventOf<K>,
): readonly VoiceDescriptor[] {
  const entry = SFX_RECIPES[event.kind] as SfxRecipe<SoundEventOf<K>>;
  return typeof entry === 'function' ? entry(event) : entry;
}

function applyFreq(param: AudioParam, spec: FreqSpec, t0: number): void {
  const [start, ...ramps] = spec;
  param.setValueAtTime(start, t0);
  for (const [value, at, mode] of ramps) {
    if (mode === 'linear') {
      param.linearRampToValueAtTime(value, t0 + at);
    } else {
      param.exponentialRampToValueAtTime(value, t0 + at);
    }
  }
}

function createFilter(ctx: AudioContext, spec: FilterSpec, t0: number): BiquadFilterNode {
  const filter = ctx.createBiquadFilter();
  filter.type = spec.type;
  if (typeof spec.freq === 'number') {
    filter.frequency.value = spec.freq;
  } else {
    applyFreq(filter.frequency, spec.freq, t0);
  }
  if (spec.q !== undefined) {
    filter.Q.value = spec.q;
  }
  return filter;
}

function createGainEnvelope(ctx: AudioContext, env: GainEnvelope, t0: number): GainNode {
  const gain = ctx.createGain();
  if (env.attack !== undefined) {
    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.linearRampToValueAtTime(env.peak, t0 + env.attack);
  } else {
    gain.gain.setValueAtTime(env.peak, t0);
  }
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + env.decay);
  return gain;
}

function resolveAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

/**
 * Lightweight, zero-asset dark-fantasy Web Audio synthesizer.
 * Gracefully unlocks on first user gesture and safely no-ops when muted
 * or when AudioContext is unavailable (Node/Vitest/headless environments).
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  public unlock(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {
        // Ignore autoplay rejection until next user gesture
      });
    }
  }

  public play(event: SoundEvent): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    try {
      this.playRecipe(ctx, event);
    } catch {
      // Never allow audio synthesis errors to disrupt gameplay
    }
  }

  public playAll(events: SoundEvent[]): void {
    for (const ev of events) {
      this.play(ev);
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = resolveAudioContextCtor();
    if (!Ctor) return null;
    try {
      this.ctx = new Ctor();
      return this.ctx;
    } catch {
      return null;
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 0.6);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private playRecipe(ctx: AudioContext, event: SoundEvent): void {
    const now = ctx.currentTime;
    for (const voice of resolveRecipe(event)) {
      switch (voice.kind) {
        case 'noise': {
          const src = ctx.createBufferSource();
          src.buffer = this.getNoiseBuffer(ctx);
          const filter = voice.filter ? createFilter(ctx, voice.filter, now) : null;
          const gain = createGainEnvelope(ctx, voice.gain, now);
          if (filter) {
            src.connect(filter).connect(gain).connect(ctx.destination);
          } else {
            src.connect(gain).connect(ctx.destination);
          }
          src.start(now);
          src.stop(now + voice.stop);
          break;
        }
        case 'tone': {
          const osc = ctx.createOscillator();
          osc.type = voice.wave;
          applyFreq(osc.frequency, voice.freq, now);
          const filter = voice.filter ? createFilter(ctx, voice.filter, now) : null;
          const gain = createGainEnvelope(ctx, voice.gain, now);
          if (filter) {
            osc.connect(filter).connect(gain).connect(ctx.destination);
          } else {
            osc.connect(gain).connect(ctx.destination);
          }
          osc.start(now);
          osc.stop(now + voice.stop);
          break;
        }
        case 'arpeggio': {
          voice.notes.forEach((freq, idx) => {
            const t0 = now + idx * voice.step;
            const osc = ctx.createOscillator();
            osc.type = voice.wave;
            osc.frequency.setValueAtTime(freq, t0);
            if (voice.freqRamp) {
              const [multiplier, at, mode] = voice.freqRamp;
              if (mode === 'linear') {
                osc.frequency.linearRampToValueAtTime(freq * multiplier, t0 + at);
              } else {
                osc.frequency.exponentialRampToValueAtTime(freq * multiplier, t0 + at);
              }
            }
            const gain = createGainEnvelope(ctx, voice.gain, t0);
            osc.connect(gain).connect(ctx.destination);
            osc.start(t0);
            osc.stop(t0 + voice.stop);
          });
          break;
        }
      }
    }
  }
}
