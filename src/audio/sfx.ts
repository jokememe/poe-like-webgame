import type { ItemRarity, SoundEvent } from '../game/types';

type AudioContextCtor = typeof AudioContext;

function resolveAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function clampGain(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(0, Math.min(1, value));
}

export interface AudioVolumes {
  master: number;
  sfx: number;
  ui: number;
}

/**
 * Lightweight, zero-asset dark-fantasy Web Audio synthesizer.
 * Routes synthesized audio through Master, SFX, and UI GainNodes.
 * Gracefully unlocks on first user gesture and safely no-ops when muted
 * or when AudioContext is unavailable (Node/Vitest/headless environments).
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private uiGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private masterVolume = 0.8;
  private sfxVolume = 0.75;
  private uiVolume = 0.65;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncGainNodes();
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    this.syncGainNodes();
    return this.muted;
  }

  public setMasterVolume(volume: number): void {
    this.masterVolume = clampGain(volume);
    this.syncGainNodes();
  }

  public setSfxVolume(volume: number): void {
    this.sfxVolume = clampGain(volume);
    this.syncGainNodes();
  }

  public setUiVolume(volume: number): void {
    this.uiVolume = clampGain(volume);
    this.syncGainNodes();
  }

  public getVolumes(): AudioVolumes {
    return {
      master: this.masterVolume,
      sfx: this.sfxVolume,
      ui: this.uiVolume,
    };
  }

  public applyAudioSettings(settings: {
    masterVolume: number;
    sfxVolume: number;
    uiVolume: number;
    muted: boolean;
  }): void {
    this.masterVolume = clampGain(settings.masterVolume / 100);
    this.sfxVolume = clampGain(settings.sfxVolume / 100);
    this.uiVolume = clampGain(settings.uiVolume / 100);
    this.muted = settings.muted;
    this.syncGainNodes();
  }

  private syncGainNodes(): void {
    if (this.masterGain) {
      this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
    }
    if (this.sfxGain) {
      this.sfxGain.gain.value = this.sfxVolume;
    }
    if (this.uiGain) {
      this.uiGain.gain.value = this.uiVolume;
    }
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
      const ctx = new Ctor();
      const masterGain = ctx.createGain();
      const sfxGain = ctx.createGain();
      const uiGain = ctx.createGain();
      sfxGain.connect(masterGain);
      uiGain.connect(masterGain);
      masterGain.connect(ctx.destination);
      this.ctx = ctx;
      this.masterGain = masterGain;
      this.sfxGain = sfxGain;
      this.uiGain = uiGain;
      this.syncGainNodes();
      return this.ctx;
    } catch {
      return null;
    }
  }

  private getBus(kind: 'sfx' | 'ui', ctx: AudioContext): AudioNode {
    if (kind === 'ui') {
      return this.uiGain ?? this.masterGain ?? ctx.destination;
    }
    return this.sfxGain ?? this.masterGain ?? ctx.destination;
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

  private playCleave(ctx: AudioContext): void {
    const now = ctx.currentTime;
    // Sweeping filtered noise whoosh
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.14);
    filter.Q.value = 2.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    const out = this.getBus('sfx', ctx);
    src.connect(filter).connect(gain).connect(out);
    src.start(now);
    src.stop(now + 0.17);

    // Metallic blade ring accent
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.11);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.07, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(oscGain).connect(out);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  private playFireballCast(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(320, now);
    filter.frequency.exponentialRampToValueAtTime(980, now + 0.11);
    filter.frequency.exponentialRampToValueAtTime(280, now + 0.22);
    filter.Q.value = 1.8;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.15, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.23);

    src.connect(filter).connect(gain).connect(this.getBus('sfx', ctx));
    src.start(now);
    src.stop(now + 0.24);
  }

  private playFireballExplode(ctx: AudioContext, isCrit: boolean): void {
    const now = ctx.currentTime;
    const out = this.getBus('sfx', ctx);
    // Deep sub-bass boom
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isCrit ? 135 : 110, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.32);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(isCrit ? 0.28 : 0.22, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

    osc.connect(oscGain).connect(out);
    osc.start(now);
    osc.stop(now + 0.35);

    // Fiery blast roar
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(isCrit ? 1600 : 1200, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + 0.34);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(isCrit ? 0.22 : 0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

    src.connect(filter).connect(gain).connect(out);
    src.start(now);
    src.stop(now + 0.36);
  }

  private playFrostNova(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const out = this.getBus('sfx', ctx);
    // Crystalline ice harmonics
    const freqs = [1180, 1568, 2093, 2637];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const t0 = now + idx * 0.022;
      osc.frequency.setValueAtTime(f, t0);
      osc.frequency.exponentialRampToValueAtTime(f * 0.88, t0 + 0.32);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.065, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.34);

      osc.connect(gain).connect(out);
      osc.start(t0);
      osc.stop(t0 + 0.35);
    });

    // Crisp shatter burst
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2800, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.11, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    src.connect(hp).connect(nGain).connect(out);
    src.start(now);
    src.stop(now + 0.19);
  }

  private playFlameDash(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const out = this.getBus('sfx', ctx);
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(260, now);
    filter.frequency.exponentialRampToValueAtTime(1600, now + 0.14);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    src.connect(filter).connect(gain).connect(out);
    src.start(now);
    src.stop(now + 0.21);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.15);

    const oFilter = ctx.createBiquadFilter();
    oFilter.type = 'lowpass';
    oFilter.frequency.value = 700;

    const oGain = ctx.createGain();
    oGain.gain.setValueAtTime(0.055, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(oFilter).connect(oGain).connect(out);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  private playEnemyHit(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(170, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.08);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    osc.connect(gain).connect(this.getBus('sfx', ctx));
    osc.start(now);
    osc.stop(now + 0.1);
  }

  private playEnemyCrit(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const out = this.getBus('sfx', ctx);
    // Heavy impact thud
    const low = ctx.createOscillator();
    low.type = 'sawtooth';
    low.frequency.setValueAtTime(220, now);
    low.frequency.exponentialRampToValueAtTime(48, now + 0.13);

    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 600;

    const lowGain = ctx.createGain();
    lowGain.gain.setValueAtTime(0.18, now);
    lowGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    low.connect(lpf).connect(lowGain).connect(out);
    low.start(now);
    low.stop(now + 0.15);

    // Metallic crit chime ping
    const ping = ctx.createOscillator();
    ping.type = 'sine';
    ping.frequency.setValueAtTime(1320, now);
    ping.frequency.exponentialRampToValueAtTime(880, now + 0.11);

    const pingGain = ctx.createGain();
    pingGain.gain.setValueAtTime(0.08, now);
    pingGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    ping.connect(pingGain).connect(out);
    ping.start(now);
    ping.stop(now + 0.13);
  }

  private playEnemyKill(ctx: AudioContext, isElite: boolean): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isElite ? 190 : 140, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + (isElite ? 0.34 : 0.18));

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(isElite ? 0.22 : 0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isElite ? 0.36 : 0.19));

    osc.connect(gain).connect(this.getBus('sfx', ctx));
    osc.start(now);
    osc.stop(now + (isElite ? 0.37 : 0.2));
  }

  private playLootDrop(ctx: AudioContext, rarity: ItemRarity): void {
    const now = ctx.currentTime;
    const out = this.getBus('sfx', ctx);
    // PoE-inspired metallic chime; Rare/Unique drops play a rich ascending harmonic chord
    const notes =
      rarity === 'unique'
        ? [523.25, 659.25, 783.99, 1046.5, 1567.98]
        : rarity === 'rare'
          ? [880, 1108.7, 1318.5, 1760]
          : rarity === 'magic'
            ? [740, 1108.7]
            : [587.3];

    notes.forEach((freq, i) => {
      const t0 = now + i * 0.045;
      const osc = ctx.createOscillator();
      osc.type = rarity === 'rare' || rarity === 'unique' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t0);

      const gain = ctx.createGain();
      const peak = rarity === 'unique' ? 0.14 : rarity === 'rare' ? 0.11 : rarity === 'magic' ? 0.08 : 0.055;
      const dur = rarity === 'unique' ? 0.6 : rarity === 'rare' ? 0.45 : 0.24;
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(peak, t0 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

      osc.connect(gain).connect(out);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    });
  }

  private playGemChime(ctx: AudioContext, isDrop: boolean): void {
    const now = ctx.currentTime;
    const out = this.getBus(isDrop ? 'sfx' : 'ui', ctx);
    const notes = isDrop ? [1046.5, 1318.5, 1567.98] : [659.25, 987.77];
    notes.forEach((freq, i) => {
      const t0 = now + i * 0.04;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.09, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.3);

      osc.connect(gain).connect(out);
      osc.start(t0);
      osc.stop(t0 + 0.32);
    });
  }

  private playPropBreak(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(620, now);
    filter.Q.value = 1.4;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    src.connect(filter).connect(gain).connect(this.getBus('sfx', ctx));
    src.start(now);
    src.stop(now + 0.15);
  }

  private playShrineActivate(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const out = this.getBus('sfx', ctx);
    [392, 587.33, 783.99].forEach((freq, i) => {
      const t0 = now + i * 0.06;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.1, t0 + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.55);
      osc.connect(gain).connect(out);
      osc.start(t0);
      osc.stop(t0 + 0.58);
    });
  }

  private playChestOpen(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.16);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain).connect(this.getBus('sfx', ctx));
    osc.start(now);
    osc.stop(now + 0.24);
  }

  private playBossTelegraph(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(95, now);
    osc.frequency.linearRampToValueAtTime(145, now + 0.35);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(360, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(filter).connect(gain).connect(this.getBus('sfx', ctx));
    osc.start(now);
    osc.stop(now + 0.4);
  }

  private playBossSlam(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(26, now + 0.48);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    osc.connect(gain).connect(this.getBus('sfx', ctx));
    osc.start(now);
    osc.stop(now + 0.52);
  }

  private playLevelUp(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const out = this.getBus('sfx', ctx);
    // Resonant dark-fantasy minor-to-fifth fanfare chord (D4 - A4 - D5 - F#5)
    const notes = [293.66, 440, 587.33, 739.99];
    notes.forEach((freq, idx) => {
      const t0 = now + idx * 0.065;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t0);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.11, t0 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.72);

      osc.connect(gain).connect(out);
      osc.start(t0);
      osc.stop(t0 + 0.75);
    });
  }

  private playFlask(ctx: AudioContext): void {
    const now = ctx.currentTime;
    // Crisp liquid sip / ascending shimmer
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.16);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.1, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain).connect(this.getBus('sfx', ctx));
    osc.start(now);
    osc.stop(now + 0.19);
  }

  private playUiClick(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.045);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(gain).connect(this.getBus('ui', ctx));
    osc.start(now);
    osc.stop(now + 0.055);
  }
}
