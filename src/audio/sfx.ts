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

/**
 * Minimum interval (in seconds, on AudioContext.currentTime) between repeated
 * playback of the same sound key. `lootDrop` is keyed by rarity so common drops
 * never block rare or unique drop chimes in the same frame.
 */
export const SOUND_COOLDOWNS: Record<SoundEvent['kind'], number> = {
  cleave: 0.06,
  fireballCast: 0.06,
  fireballExplode: 0.05,
  frostNova: 0.08,
  flameDash: 0.08,
  enemyHit: 0.045,
  enemyCrit: 0.05,
  enemyKill: 0.05,
  lootDrop: 0.06,
  gemDrop: 0.06,
  gemSocket: 0.06,
  propBreak: 0.05,
  shrineActivate: 0.12,
  chestOpen: 0.08,
  bossTelegraph: 0.12,
  bossSlam: 0.12,
  portalDescend: 0.12,
  levelUp: 0.25,
  flask: 0.08,
  uiClick: 0.035,
};

/**
 * Maximum number of concurrent active voices before excess non-critical
 * combat sounds are dropped.
 */
export const MAX_ACTIVE_VOICES = 20;

function getCooldownKey(event: SoundEvent): string {
  if (event.kind === 'lootDrop') {
    return `lootDrop:${event.rarity}`;
  }
  return event.kind;
}

function isCriticalEvent(event: SoundEvent): boolean {
  switch (event.kind) {
    case 'levelUp':
    case 'gemDrop':
    case 'gemSocket':
    case 'shrineActivate':
    case 'chestOpen':
    case 'bossTelegraph':
    case 'bossSlam':
    case 'portalDescend':
    case 'flask':
    case 'uiClick':
      return true;
    case 'lootDrop':
      return event.rarity === 'rare' || event.rarity === 'unique';
    default:
      return false;
  }
}

/**
 * Lightweight, zero-asset dark-fantasy Web Audio synthesizer.
 * Gracefully unlocks on first user gesture and safely no-ops when muted
 * or when AudioContext is unavailable (Node/Vitest/headless environments).
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterOut: AudioNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private lastPlayedAt = new Map<string, number>();
  private activeVoices = 0;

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

  public getActiveVoiceCount(): number {
    return this.activeVoices;
  }

  public unlock(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume()?.catch?.(() => {
        // Ignore autoplay rejection until next user gesture
      });
    }
  }

  public play(event: SoundEvent): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume()?.catch?.(() => {});
    }
    if (ctx.state !== 'running') {
      return;
    }

    const now = ctx.currentTime;
    const key = getCooldownKey(event);
    const cooldown = SOUND_COOLDOWNS[event.kind];
    const lastPlayed = this.lastPlayedAt.get(key);
    if (lastPlayed !== undefined && now >= lastPlayed && now - lastPlayed < cooldown) {
      return;
    }

    const critical = isCriticalEvent(event);
    if (!critical && this.activeVoices >= MAX_ACTIVE_VOICES) {
      return;
    }

    this.lastPlayedAt.set(key, now);

    try {
      switch (event.kind) {
        case 'cleave':
          this.playCleave(ctx, critical);
          break;
        case 'fireballCast':
          this.playFireballCast(ctx, critical);
          break;
        case 'fireballExplode':
          this.playFireballExplode(ctx, event.isCrit, critical);
          break;
        case 'frostNova':
          this.playFrostNova(ctx, critical);
          break;
        case 'flameDash':
          this.playFlameDash(ctx, critical);
          break;
        case 'enemyHit':
          this.playEnemyHit(ctx, critical);
          break;
        case 'enemyCrit':
          this.playEnemyCrit(ctx, critical);
          break;
        case 'enemyKill':
          this.playEnemyKill(ctx, event.isElite, critical);
          break;
        case 'lootDrop':
          this.playLootDrop(ctx, event.rarity, critical);
          break;
        case 'gemDrop':
          this.playGemChime(ctx, true, critical);
          break;
        case 'gemSocket':
          this.playGemChime(ctx, false, critical);
          break;
        case 'propBreak':
          this.playPropBreak(ctx, critical);
          break;
        case 'shrineActivate':
          this.playShrineActivate(ctx, critical);
          break;
        case 'chestOpen':
          this.playChestOpen(ctx, critical);
          break;
        case 'bossTelegraph':
          this.playBossTelegraph(ctx, critical);
          break;
        case 'bossSlam':
          this.playBossSlam(ctx, critical);
          break;
        case 'portalDescend':
          this.playShrineActivate(ctx, critical);
          break;
        case 'levelUp':
          this.playLevelUp(ctx, critical);
          break;
        case 'flask':
          this.playFlask(ctx, critical);
          break;
        case 'uiClick':
          this.playUiClick(ctx, critical);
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
      this.ctx = ctx;
      this.masterOut = this.createMasterOutput(ctx);
      return this.ctx;
    } catch {
      return null;
    }
  }

  private createMasterOutput(ctx: AudioContext): AudioNode {
    if (typeof ctx.createDynamicsCompressor === 'function') {
      try {
        const compressor = ctx.createDynamicsCompressor();
        if (compressor.threshold) compressor.threshold.value = -16;
        if (compressor.knee) compressor.knee.value = 18;
        if (compressor.ratio) compressor.ratio.value = 6;
        if (compressor.attack) compressor.attack.value = 0.003;
        if (compressor.release) compressor.release.value = 0.15;
        compressor.connect(ctx.destination);
        return compressor;
      } catch {
        // Fall back to direct destination if compressor setup fails
      }
    }
    return ctx.destination;
  }

  private connectAndSchedule(
    ctx: AudioContext,
    source: OscillatorNode | AudioBufferSourceNode,
    chainNodes: AudioNode[],
    startTime: number,
    stopTime: number,
    critical: boolean
  ): boolean {
    if (!critical && this.activeVoices >= MAX_ACTIVE_VOICES) {
      return false;
    }

    const destination = this.masterOut ?? ctx.destination;
    const allNodes: AudioNode[] = [source, ...chainNodes];
    let current: AudioNode = source;
    for (const node of chainNodes) {
      current.connect(node);
      current = node;
    }
    current.connect(destination);

    this.activeVoices += 1;
    let cleanedUp = false;
    const cleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      for (const node of allNodes) {
        try {
          node.disconnect();
        } catch {
          // Ignore disconnect errors on closed or already-disconnected nodes
        }
      }
    };

    source.onended = cleanup;

    try {
      source.start(startTime);
      source.stop(stopTime);
      return true;
    } catch (err) {
      cleanup();
      throw err;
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

  private playCleave(ctx: AudioContext, critical: boolean): void {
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

    this.connectAndSchedule(ctx, src, [filter, gain], now, now + 0.17, critical);

    // Metallic blade ring accent
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.11);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.07, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    this.connectAndSchedule(ctx, osc, [oscGain], now, now + 0.13, critical);
  }

  private playFireballCast(ctx: AudioContext, critical: boolean): void {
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

    this.connectAndSchedule(ctx, src, [filter, gain], now, now + 0.24, critical);
  }

  private playFireballExplode(ctx: AudioContext, isCrit: boolean, critical: boolean): void {
    const now = ctx.currentTime;
    // Deep sub-bass boom
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isCrit ? 135 : 110, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.32);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(isCrit ? 0.28 : 0.22, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

    this.connectAndSchedule(ctx, osc, [oscGain], now, now + 0.35, critical);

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

    this.connectAndSchedule(ctx, src, [filter, gain], now, now + 0.36, critical);
  }

  private playFrostNova(ctx: AudioContext, critical: boolean): void {
    const now = ctx.currentTime;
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

      this.connectAndSchedule(ctx, osc, [gain], t0, t0 + 0.35, critical);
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

    this.connectAndSchedule(ctx, src, [hp, nGain], now, now + 0.19, critical);
  }

  private playFlameDash(ctx: AudioContext, critical: boolean): void {
    const now = ctx.currentTime;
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

    this.connectAndSchedule(ctx, src, [filter, gain], now, now + 0.21, critical);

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

    this.connectAndSchedule(ctx, osc, [oFilter, oGain], now, now + 0.17, critical);
  }

  private playEnemyHit(ctx: AudioContext, critical: boolean): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(170, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.08);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    this.connectAndSchedule(ctx, osc, [gain], now, now + 0.1, critical);
  }

  private playEnemyCrit(ctx: AudioContext, critical: boolean): void {
    const now = ctx.currentTime;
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

    this.connectAndSchedule(ctx, low, [lpf, lowGain], now, now + 0.15, critical);

    // Metallic crit chime ping
    const ping = ctx.createOscillator();
    ping.type = 'sine';
    ping.frequency.setValueAtTime(1320, now);
    ping.frequency.exponentialRampToValueAtTime(880, now + 0.11);

    const pingGain = ctx.createGain();
    pingGain.gain.setValueAtTime(0.08, now);
    pingGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    this.connectAndSchedule(ctx, ping, [pingGain], now, now + 0.13, critical);
  }

  private playEnemyKill(ctx: AudioContext, isElite: boolean, critical: boolean): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isElite ? 190 : 140, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + (isElite ? 0.34 : 0.18));

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(isElite ? 0.22 : 0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isElite ? 0.36 : 0.19));

    this.connectAndSchedule(ctx, osc, [gain], now, now + (isElite ? 0.37 : 0.2), critical);
  }

  private playLootDrop(ctx: AudioContext, rarity: ItemRarity, critical: boolean): void {
    const now = ctx.currentTime;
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

      this.connectAndSchedule(ctx, osc, [gain], t0, t0 + dur + 0.02, critical);
    });
  }

  private playGemChime(ctx: AudioContext, isDrop: boolean, critical: boolean): void {
    const now = ctx.currentTime;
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

      this.connectAndSchedule(ctx, osc, [gain], t0, t0 + 0.32, critical);
    });
  }

  private playPropBreak(ctx: AudioContext, critical: boolean): void {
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
    this.connectAndSchedule(ctx, src, [filter, gain], now, now + 0.15, critical);
  }

  private playShrineActivate(ctx: AudioContext, critical: boolean): void {
    const now = ctx.currentTime;
    [392, 587.33, 783.99].forEach((freq, i) => {
      const t0 = now + i * 0.06;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.1, t0 + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.55);
      this.connectAndSchedule(ctx, osc, [gain], t0, t0 + 0.58, critical);
    });
  }

  private playChestOpen(ctx: AudioContext, critical: boolean): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.16);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    this.connectAndSchedule(ctx, osc, [gain], now, now + 0.24, critical);
  }

  private playBossTelegraph(ctx: AudioContext, critical: boolean): void {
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
    this.connectAndSchedule(ctx, osc, [filter, gain], now, now + 0.4, critical);
  }

  private playBossSlam(ctx: AudioContext, critical: boolean): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(26, now + 0.48);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    this.connectAndSchedule(ctx, osc, [gain], now, now + 0.52, critical);
  }

  private playLevelUp(ctx: AudioContext, critical: boolean): void {
    const now = ctx.currentTime;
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

      this.connectAndSchedule(ctx, osc, [gain], t0, t0 + 0.75, critical);
    });
  }

  private playFlask(ctx: AudioContext, critical: boolean): void {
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

    this.connectAndSchedule(ctx, osc, [gain], now, now + 0.19, critical);
  }

  private playUiClick(ctx: AudioContext, critical: boolean): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.045);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    this.connectAndSchedule(ctx, osc, [gain], now, now + 0.055, critical);
  }
}
