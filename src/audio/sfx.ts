import type { ItemRarity, SoundEvent } from '../game/types';

type AudioContextCtor = typeof AudioContext;
type ParamRamp = readonly [to: number, at: number, mode?: 'exp' | 'linear'];

interface GainEnvelope {
  gain: number;
  attack?: number;
  decay: number;
  stop: number;
}

interface NoiseBurstOptions extends GainEnvelope {
  startTime?: number;
  filterType: BiquadFilterType;
  freqStart: number;
  freqRamps?: readonly ParamRamp[];
  q?: number;
}

interface ToneOptions extends GainEnvelope {
  startTime?: number;
  type: OscillatorType;
  freqStart: number;
  freqRamps?: readonly ParamRamp[];
  lowpassFreq?: number;
}

interface ArpeggioOptions extends GainEnvelope {
  startTime?: number;
  type: OscillatorType;
  notes: readonly number[];
  stagger: number;
  freqRampFactor?: readonly [ratio: number, at: number, mode?: 'exp' | 'linear'];
}

function applyParamRamps(param: AudioParam, start: number, ramps: readonly ParamRamp[] | undefined, t0: number): void {
  param.setValueAtTime(start, t0);
  if (!ramps) return;
  for (const [to, at, mode] of ramps) {
    if (mode === 'linear') param.linearRampToValueAtTime(to, t0 + at);
    else param.exponentialRampToValueAtTime(to, t0 + at);
  }
}

function applyGainEnvelope(param: AudioParam, opts: GainEnvelope, t0: number): void {
  if (opts.attack !== undefined) {
    param.setValueAtTime(0.001, t0);
    param.linearRampToValueAtTime(opts.gain, t0 + opts.attack);
  } else {
    param.setValueAtTime(opts.gain, t0);
  }
  param.exponentialRampToValueAtTime(0.001, t0 + opts.decay);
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
      switch (event.kind) {
        case 'cleave':
          this.playCleave(ctx);
          break;
        case 'fireballCast':
          this.playFireballCast(ctx);
          break;
        case 'fireballExplode':
          this.playFireballExplode(ctx, event.isCrit);
          break;
        case 'frostNova':
          this.playFrostNova(ctx);
          break;
        case 'flameDash':
          this.playFlameDash(ctx);
          break;
        case 'enemyHit':
          this.playEnemyHit(ctx);
          break;
        case 'enemyCrit':
          this.playEnemyCrit(ctx);
          break;
        case 'enemyKill':
          this.playEnemyKill(ctx, event.isElite);
          break;
        case 'lootDrop':
          this.playLootDrop(ctx, event.rarity);
          break;
        case 'gemDrop':
          this.playGemChime(ctx, true);
          break;
        case 'gemSocket':
          this.playGemChime(ctx, false);
          break;
        case 'propBreak':
          this.playPropBreak(ctx);
          break;
        case 'shrineActivate':
          this.playShrineActivate(ctx);
          break;
        case 'chestOpen':
          this.playChestOpen(ctx);
          break;
        case 'bossTelegraph':
          this.playBossTelegraph(ctx);
          break;
        case 'bossSlam':
          this.playBossSlam(ctx);
          break;
        case 'portalDescend':
          this.playShrineActivate(ctx);
          break;
        case 'levelUp':
          this.playLevelUp(ctx);
          break;
        case 'flask':
          this.playFlask(ctx);
          break;
        case 'uiClick':
          this.playUiClick(ctx);
          break;
      }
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

  private playNoiseBurst(ctx: AudioContext, opts: NoiseBurstOptions): void {
    const t0 = opts.startTime ?? ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType;
    applyParamRamps(filter.frequency, opts.freqStart, opts.freqRamps, t0);
    if (opts.q !== undefined) {
      filter.Q.value = opts.q;
    }

    const gain = ctx.createGain();
    applyGainEnvelope(gain.gain, opts, t0);

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(t0);
    src.stop(t0 + opts.stop);
  }

  private playTone(ctx: AudioContext, opts: ToneOptions): void {
    const t0 = opts.startTime ?? ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = opts.type;
    applyParamRamps(osc.frequency, opts.freqStart, opts.freqRamps, t0);

    const gain = ctx.createGain();
    applyGainEnvelope(gain.gain, opts, t0);

    if (opts.lowpassFreq !== undefined) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(opts.lowpassFreq, t0);
      osc.connect(filter).connect(gain).connect(ctx.destination);
    } else {
      osc.connect(gain).connect(ctx.destination);
    }

    osc.start(t0);
    osc.stop(t0 + opts.stop);
  }

  private playArpeggio(ctx: AudioContext, opts: ArpeggioOptions): void {
    const baseTime = opts.startTime ?? ctx.currentTime;
    opts.notes.forEach((freq, idx) => {
      const freqRamps: ParamRamp[] | undefined = opts.freqRampFactor
        ? [[freq * opts.freqRampFactor[0], opts.freqRampFactor[1], opts.freqRampFactor[2]]]
        : undefined;
      this.playTone(ctx, {
        startTime: baseTime + idx * opts.stagger, type: opts.type, freqStart: freq, freqRamps,
        gain: opts.gain, attack: opts.attack, decay: opts.decay, stop: opts.stop,
      });
    });
  }

  private playCleave(ctx: AudioContext): void {
    const now = ctx.currentTime;
    // Sweeping filtered noise whoosh + metallic blade ring accent
    this.playNoiseBurst(ctx, {
      startTime: now, filterType: 'bandpass', freqStart: 1400, freqRamps: [[340, 0.14]], q: 2.6,
      gain: 0.18, attack: 0.02, decay: 0.16, stop: 0.17,
    });
    this.playTone(ctx, {
      startTime: now, type: 'triangle', freqStart: 760, freqRamps: [[280, 0.11]],
      gain: 0.07, decay: 0.12, stop: 0.13,
    });
  }

  private playFireballCast(ctx: AudioContext): void {
    this.playNoiseBurst(ctx, {
      filterType: 'bandpass', freqStart: 320, freqRamps: [[980, 0.11], [280, 0.22]], q: 1.8,
      gain: 0.15, attack: 0.03, decay: 0.23, stop: 0.24,
    });
  }

  private playFireballExplode(ctx: AudioContext, isCrit: boolean): void {
    const now = ctx.currentTime;
    // Deep sub-bass boom + fiery blast roar
    this.playTone(ctx, {
      startTime: now, type: 'sine', freqStart: isCrit ? 135 : 110, freqRamps: [[32, 0.32]],
      gain: isCrit ? 0.28 : 0.22, decay: 0.34, stop: 0.35,
    });
    this.playNoiseBurst(ctx, {
      startTime: now, filterType: 'lowpass', freqStart: isCrit ? 1600 : 1200, freqRamps: [[140, 0.34]],
      gain: isCrit ? 0.22 : 0.16, decay: 0.35, stop: 0.36,
    });
  }

  private playFrostNova(ctx: AudioContext): void {
    const now = ctx.currentTime;
    // Crystalline ice harmonics + crisp shatter burst
    this.playArpeggio(ctx, {
      startTime: now, type: 'sine', notes: [1180, 1568, 2093, 2637], stagger: 0.022,
      freqRampFactor: [0.88, 0.32], gain: 0.065, attack: 0.015, decay: 0.34, stop: 0.35,
    });
    this.playNoiseBurst(ctx, {
      startTime: now, filterType: 'highpass', freqStart: 2800,
      gain: 0.11, decay: 0.18, stop: 0.19,
    });
  }

  private playFlameDash(ctx: AudioContext): void {
    const now = ctx.currentTime;
    this.playNoiseBurst(ctx, {
      startTime: now, filterType: 'bandpass', freqStart: 260, freqRamps: [[1600, 0.14]], q: 1.6,
      gain: 0.16, decay: 0.2, stop: 0.21,
    });
    this.playTone(ctx, {
      startTime: now, type: 'sawtooth', freqStart: 150, freqRamps: [[420, 0.15]], lowpassFreq: 700,
      gain: 0.055, decay: 0.16, stop: 0.17,
    });
  }

  private playEnemyHit(ctx: AudioContext): void {
    this.playTone(ctx, {
      type: 'triangle', freqStart: 170, freqRamps: [[58, 0.08]],
      gain: 0.12, decay: 0.09, stop: 0.1,
    });
  }

  private playEnemyCrit(ctx: AudioContext): void {
    const now = ctx.currentTime;
    // Heavy impact thud + metallic crit chime ping
    this.playTone(ctx, {
      startTime: now, type: 'sawtooth', freqStart: 220, freqRamps: [[48, 0.13]], lowpassFreq: 600,
      gain: 0.18, decay: 0.14, stop: 0.15,
    });
    this.playTone(ctx, {
      startTime: now, type: 'sine', freqStart: 1320, freqRamps: [[880, 0.11]],
      gain: 0.08, decay: 0.12, stop: 0.13,
    });
  }

  private playEnemyKill(ctx: AudioContext, isElite: boolean): void {
    this.playTone(ctx, {
      type: 'sine', freqStart: isElite ? 190 : 140, freqRamps: [[36, isElite ? 0.34 : 0.18]],
      gain: isElite ? 0.22 : 0.13, decay: isElite ? 0.36 : 0.19, stop: isElite ? 0.37 : 0.2,
    });
  }

  private playLootDrop(ctx: AudioContext, rarity: ItemRarity): void {
    // PoE-inspired metallic chime; Rare/Unique drops play a rich ascending harmonic chord
    const notes =
      rarity === 'unique' ? [523.25, 659.25, 783.99, 1046.5, 1567.98]
      : rarity === 'rare' ? [880, 1108.7, 1318.5, 1760]
      : rarity === 'magic' ? [740, 1108.7]
      : [587.3];
    const peak = rarity === 'unique' ? 0.14 : rarity === 'rare' ? 0.11 : rarity === 'magic' ? 0.08 : 0.055;
    const dur = rarity === 'unique' ? 0.6 : rarity === 'rare' ? 0.45 : 0.24;

    this.playArpeggio(ctx, {
      type: rarity === 'rare' || rarity === 'unique' ? 'triangle' : 'sine', notes, stagger: 0.045,
      gain: peak, attack: 0.01, decay: dur, stop: dur + 0.02,
    });
  }

  private playGemChime(ctx: AudioContext, isDrop: boolean): void {
    this.playArpeggio(ctx, {
      type: 'sine', notes: isDrop ? [1046.5, 1318.5, 1567.98] : [659.25, 987.77], stagger: 0.04,
      gain: 0.09, attack: 0.012, decay: 0.3, stop: 0.32,
    });
  }

  private playPropBreak(ctx: AudioContext): void {
    this.playNoiseBurst(ctx, {
      filterType: 'bandpass', freqStart: 620, q: 1.4,
      gain: 0.14, decay: 0.14, stop: 0.15,
    });
  }

  private playShrineActivate(ctx: AudioContext): void {
    this.playArpeggio(ctx, {
      type: 'triangle', notes: [392, 587.33, 783.99], stagger: 0.06,
      gain: 0.1, attack: 0.025, decay: 0.55, stop: 0.58,
    });
  }

  private playChestOpen(ctx: AudioContext): void {
    this.playTone(ctx, {
      type: 'triangle', freqStart: 220, freqRamps: [[440, 0.16]],
      gain: 0.11, decay: 0.22, stop: 0.24,
    });
  }

  private playBossTelegraph(ctx: AudioContext): void {
    this.playTone(ctx, {
      type: 'sawtooth', freqStart: 95, freqRamps: [[145, 0.35, 'linear']], lowpassFreq: 360,
      gain: 0.12, attack: 0.06, decay: 0.38, stop: 0.4,
    });
  }

  private playBossSlam(ctx: AudioContext): void {
    this.playTone(ctx, {
      type: 'sine', freqStart: 115, freqRamps: [[26, 0.48]],
      gain: 0.32, decay: 0.5, stop: 0.52,
    });
  }

  private playLevelUp(ctx: AudioContext): void {
    // Resonant dark-fantasy minor-to-fifth fanfare chord (D4 - A4 - D5 - F#5)
    this.playArpeggio(ctx, {
      type: 'triangle', notes: [293.66, 440, 587.33, 739.99], stagger: 0.065,
      gain: 0.11, attack: 0.03, decay: 0.72, stop: 0.75,
    });
  }

  private playFlask(ctx: AudioContext): void {
    // Crisp liquid sip / ascending shimmer
    this.playTone(ctx, {
      type: 'sine', freqStart: 340, freqRamps: [[680, 0.09], [520, 0.16]],
      gain: 0.1, attack: 0.02, decay: 0.18, stop: 0.19,
    });
  }

  private playUiClick(ctx: AudioContext): void {
    this.playTone(ctx, {
      type: 'triangle', freqStart: 520, freqRamps: [[240, 0.045]],
      gain: 0.06, decay: 0.05, stop: 0.055,
    });
  }
}
