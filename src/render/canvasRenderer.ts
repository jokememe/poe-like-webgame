import {
  motionPreferences,
  type MotionPreferences,
} from '../game/motionPreferences';
import type { GameState, GroundDecal, GroundLoot, Obstacle } from '../game/types';
import { drawEnemySprite, drawExileSprite } from './entitySprites';

interface DustMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
}

const TILE_VARIANT_COUNT = 8;

export class CanvasRenderer {
  private ctx: CanvasRenderingContext2D;
  private width = 1280;
  private height = 720;
  private floorTiles: HTMLCanvasElement[] = [];
  private dustMotes: DustMote[] = [];

  constructor(
    private canvas: HTMLCanvasElement,
    private motionPrefs: MotionPreferences = motionPreferences
  ) {
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;
    this.initFloorTileCache(64);
    this.initDustMotes();
    this.resize();
  }

  public resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public screenToWorld(screenX: number, screenY: number, state: GameState): { x: number; y: number } {
    return {
      x: screenX - this.width / 2 + state.camera.x,
      y: screenY - this.height / 2 + state.camera.y,
    };
  }

  private initFloorTileCache(ts: number): void {
    this.floorTiles = [];
    for (let v = 0; v < TILE_VARIANT_COUNT; v++) {
      const tile = document.createElement('canvas');
      tile.width = ts;
      tile.height = ts;
      const tctx = tile.getContext('2d');
      if (!tctx) continue;

      let seed = (v + 1) * 9301 + 49297;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };

      // Base weathered crypt stone slate
      const base = 21 + (v % 4) * 2;
      const warm = v === 2 || v === 6 ? 3 : 0;
      const grad = tctx.createLinearGradient(0, 0, ts, ts);
      grad.addColorStop(0, `rgb(${base + warm + 4}, ${base + 2}, ${base + 7})`);
      grad.addColorStop(1, `rgb(${base + warm - 3}, ${base - 4}, ${base + 1})`);
      tctx.fillStyle = grad;
      tctx.fillRect(0, 0, ts, ts);

      // Subtle stone grain speckles
      for (let i = 0; i < 34; i++) {
        const sx = rand() * ts;
        const sy = rand() * ts;
        const bright = rand() > 0.5;
        tctx.fillStyle = bright ? 'rgba(130, 122, 148, 0.06)' : 'rgba(4, 3, 8, 0.16)';
        tctx.fillRect(sx, sy, 1 + rand() * 2.5, 1 + rand() * 2.5);
      }

      // Inner stone slab bevel
      tctx.strokeStyle = 'rgba(110, 102, 128, 0.12)';
      tctx.lineWidth = 1;
      tctx.beginPath();
      tctx.moveTo(2, ts - 2);
      tctx.lineTo(2, 2);
      tctx.lineTo(ts - 2, 2);
      tctx.stroke();

      // Deep mortar border
      tctx.strokeStyle = 'rgba(6, 5, 10, 0.85)';
      tctx.lineWidth = 2;
      tctx.strokeRect(0.5, 0.5, ts - 1, ts - 1);

      // Moss / damp grime patches on selected tiles
      if (v === 1 || v === 5) {
        const mx = 10 + rand() * (ts - 24);
        const my = 10 + rand() * (ts - 24);
        const moss = tctx.createRadialGradient(mx, my, 1, mx, my, 14);
        moss.addColorStop(0, 'rgba(38, 56, 36, 0.34)');
        moss.addColorStop(1, 'rgba(20, 30, 20, 0)');
        tctx.fillStyle = moss;
        tctx.beginPath();
        tctx.arc(mx, my, 14, 0, Math.PI * 2);
        tctx.fill();
      }

      // Weathered stone cracks
      if (v === 0 || v === 3 || v === 6) {
        tctx.strokeStyle = 'rgba(5, 4, 8, 0.48)';
        tctx.lineWidth = 1.1;
        tctx.beginPath();
        const cx = 8 + rand() * 14;
        const cy = 10 + rand() * 22;
        tctx.moveTo(cx, cy);
        tctx.lineTo(cx + 14 + rand() * 8, cy + 8 + rand() * 10);
        tctx.lineTo(cx + 28 + rand() * 10, cy + 3 + rand() * 12);
        tctx.stroke();
      }

      // Faint carved runic accent on one rare tile variant
      if (v === 7) {
        tctx.strokeStyle = 'rgba(164, 134, 86, 0.14)';
        tctx.lineWidth = 1.1;
        tctx.beginPath();
        tctx.moveTo(ts * 0.5, 16);
        tctx.lineTo(ts * 0.5, ts - 16);
        tctx.moveTo(ts * 0.5 - 9, 25);
        tctx.lineTo(ts * 0.5 + 9, 34);
        tctx.moveTo(ts * 0.5 + 9, 25);
        tctx.lineTo(ts * 0.5 - 9, 34);
        tctx.stroke();
      }

      this.floorTiles.push(tile);
    }
  }

  private initDustMotes(): void {
    this.dustMotes = [];
    for (let i = 0; i < 48; i++) {
      this.dustMotes.push({
        x: Math.random(),
        y: Math.random(),
        vx: (Math.random() - 0.5) * 0.012,
        vy: -0.004 - Math.random() * 0.01,
        size: 1 + Math.random() * 2.2,
        alpha: 0.12 + Math.random() * 0.22,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  public render(state: GameState): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // Background abyss outside crypt walls
    ctx.fillStyle = '#060509';
    ctx.fillRect(0, 0, this.width, this.height);

    const allowShake = !this.motionPrefs.isReducedMotion() && state.shakeIntensity > 0;
    const shakeX = allowShake ? (Math.random() - 0.5) * state.shakeIntensity * 2 : 0;
    const shakeY = allowShake ? (Math.random() - 0.5) * state.shakeIntensity * 2 : 0;

    const camOffsetX = Math.round(this.width / 2 - state.camera.x + shakeX);
    const camOffsetY = Math.round(this.height / 2 - state.camera.y + shakeY);

    ctx.save();
    ctx.translate(camOffsetX, camOffsetY);

    this.drawFloor(state);
    this.drawCenterRuneCircle(state);
    this.drawGroundDecals(state);
    this.drawObstacles(state);
    this.drawBraziers(state);
    this.drawMoveMarker(state);
    this.drawGroundLootBeams(state);
    this.drawEffectsUnder(state);
    this.drawEnemies(state);
    this.drawPlayer(state);
    this.drawProjectiles(state);
    this.drawEffectsOver(state);
    this.drawParticles(state);
    this.drawFloatingTexts(state);

    ctx.restore();

    // Screen-space atmospheric mist/dust, vignette & crisp loot labels
    this.drawAmbientDust(state);
    this.drawVignette(state);
    this.drawGroundLootLabels(state, camOffsetX, camOffsetY);
  }

  private drawFloor(state: GameState): void {
    const ctx = this.ctx;
    const { world, camera } = state;
    const ts = world.tileSize;

    const minX = Math.max(0, Math.floor((camera.x - this.width / 2 - ts) / ts) * ts);
    const maxX = Math.min(world.width, Math.ceil((camera.x + this.width / 2 + ts) / ts) * ts);
    const minY = Math.max(0, Math.floor((camera.y - this.height / 2 - ts) / ts) * ts);
    const maxY = Math.min(world.height, Math.ceil((camera.y + this.height / 2 + ts) / ts) * ts);

    for (let y = minY; y < maxY; y += ts) {
      for (let x = minX; x < maxX; x += ts) {
        const hash = ((x * 73856093) ^ (y * 19349663)) >>> 0;
        const variant = this.floorTiles[hash % this.floorTiles.length];
        if (variant) {
          ctx.drawImage(variant, x, y, ts, ts);
        } else {
          ctx.fillStyle = '#181520';
          ctx.fillRect(x, y, ts, ts);
        }
      }
    }

    // Perimeter beveled dark stone fortress walls
    const wt = world.wallThickness;
    ctx.fillStyle = '#13101a';
    ctx.fillRect(0, 0, world.width, wt);
    ctx.fillRect(0, world.height - wt, world.width, wt);
    ctx.fillRect(0, 0, wt, world.height);
    ctx.fillRect(world.width - wt, 0, wt, world.height);

    // Wall inner cast shadow onto floor
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.fillRect(wt, wt, world.width - wt * 2, 12);
    ctx.fillRect(wt, wt, 12, world.height - wt * 2);

    // Perimeter stone trim
    ctx.strokeStyle = '#473c54';
    ctx.lineWidth = 3;
    ctx.strokeRect(wt, wt, world.width - wt * 2, world.height - wt * 2);
    ctx.strokeStyle = 'rgba(180, 148, 92, 0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(wt + 4, wt + 4, world.width - (wt + 4) * 2, world.height - (wt + 4) * 2);
  }

  private drawCenterRuneCircle(state: GameState): void {
    const ctx = this.ctx;
    const cx = state.world.width / 2;
    const cy = state.world.height / 2;
    const pulse = 0.22 + Math.sin(state.time * 1.6) * 0.07;

    ctx.save();
    // Subtle recessed ritual circle shadow
    const bg = ctx.createRadialGradient(cx, cy, 20, cx, cy, 145);
    bg.addColorStop(0, 'rgba(176, 122, 64, 0.08)');
    bg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(cx, cy, 145, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(186, 138, 76, ${pulse})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 132, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 94, 0, Math.PI * 2);
    ctx.stroke();

    // Inner dashed rotating ring
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(state.time * 0.12);
    ctx.setLineDash([8, 10]);
    ctx.strokeStyle = `rgba(218, 170, 96, ${pulse * 0.85})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, 113, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Octagram spokes
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 94, cy + Math.sin(a) * 94);
      ctx.lineTo(cx + Math.cos(a) * 132, cy + Math.sin(a) * 132);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawGroundDecals(state: GameState): void {
    const ctx = this.ctx;
    for (const decal of state.decals) {
      this.drawGroundDecal(ctx, decal);
    }
  }

  private drawGroundDecal(ctx: CanvasRenderingContext2D, decal: GroundDecal): void {
    const t = decal.elapsed / decal.duration;
    // Hold full opacity for first 60%, then fade smoothly
    const alpha = t < 0.6 ? 1 : Math.max(0, 1 - (t - 0.6) / 0.4);
    if (alpha <= 0.01) return;

    ctx.save();
    ctx.translate(decal.x, decal.y);
    ctx.rotate(decal.rotation);

    if (decal.kind === 'blood') {
      ctx.fillStyle = `rgba(92, 14, 20, ${alpha * 0.72})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, decal.radius * 0.85, decal.radius * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();

      // Irregular blood droplets seeded deterministically
      for (let i = 0; i < 5; i++) {
        const a = ((decal.seed + i * 137) % 360) * (Math.PI / 180);
        const dist = decal.radius * (0.55 + ((decal.seed + i * 29) % 50) / 100);
        const r = 2 + ((decal.seed + i * 13) % 4);
        ctx.fillStyle = `rgba(116, 18, 26, ${alpha * 0.68})`;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (decal.kind === 'scorch') {
      const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, decal.radius);
      grad.addColorStop(0, `rgba(12, 8, 9, ${alpha * 0.82})`);
      grad.addColorStop(0.55, `rgba(38, 18, 12, ${alpha * 0.55})`);
      grad.addColorStop(0.85, `rgba(120, 42, 14, ${alpha * 0.18})`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, decal.radius, 0, Math.PI * 2);
      ctx.fill();

      // Faint glowing embers in fresh scorch marks
      if (t < 0.35) {
        const emberAlpha = (1 - t / 0.35) * 0.65;
        ctx.fillStyle = `rgba(255, 118, 36, ${emberAlpha})`;
        for (let i = 0; i < 4; i++) {
          const a = ((decal.seed + i * 83) % 360) * (Math.PI / 180);
          const d = decal.radius * 0.32;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * d, Math.sin(a) * d, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (decal.kind === 'frost') {
      const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, decal.radius);
      grad.addColorStop(0, `rgba(148, 224, 255, ${alpha * 0.24})`);
      grad.addColorStop(0.7, `rgba(74, 152, 206, ${alpha * 0.14})`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, decal.radius, 0, Math.PI * 2);
      ctx.fill();

      // Crystalline rime cracks
      ctx.strokeStyle = `rgba(182, 240, 255, ${alpha * 0.34})`;
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 + ((decal.seed % 10) * 0.05);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * decal.radius * 0.78, Math.sin(a) * decal.radius * 0.78);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private drawObstacles(state: GameState): void {
    const ctx = this.ctx;
    for (const obs of state.world.obstacles) {
      this.drawObstacle(ctx, obs, state.time);
    }
  }

  private drawObstacle(ctx: CanvasRenderingContext2D, obs: Obstacle, time: number): void {
    // Directional cast ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.56)';
    ctx.beginPath();
    ctx.moveTo(obs.x + 8, obs.y + obs.h);
    ctx.lineTo(obs.x + obs.w, obs.y + 8);
    ctx.lineTo(obs.x + obs.w + 13, obs.y + 15);
    ctx.lineTo(obs.x + obs.w + 13, obs.y + obs.h + 15);
    ctx.lineTo(obs.x + 13, obs.y + obs.h + 15);
    ctx.closePath();
    ctx.fill();

    // Side extrusion (3D depth feel)
    const sideDepth = 8;
    ctx.fillStyle = obs.kind === 'altar' ? '#17111c' : '#14121b';
    ctx.fillRect(obs.x, obs.y + obs.h - sideDepth, obs.w, sideDepth);

    // Top stone face
    const grad = ctx.createLinearGradient(obs.x, obs.y, obs.x + obs.w, obs.y + obs.h);
    if (obs.kind === 'altar') {
      grad.addColorStop(0, '#3a2b42');
      grad.addColorStop(1, '#1d1524');
    } else if (obs.kind === 'pillar') {
      grad.addColorStop(0, '#443f52');
      grad.addColorStop(1, '#201d29');
    } else {
      grad.addColorStop(0, '#383444');
      grad.addColorStop(1, '#1d1a26');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(obs.x, obs.y, obs.w, obs.h - sideDepth);

    // Top-left stone highlight & bottom-right shadow bevel
    ctx.strokeStyle = obs.kind === 'altar' ? '#7a5870' : '#645c76';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(obs.x + 1, obs.y + obs.h - sideDepth);
    ctx.lineTo(obs.x + 1, obs.y + 1);
    ctx.lineTo(obs.x + obs.w - 1, obs.y + 1);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(6, 5, 10, 0.85)';
    ctx.lineWidth = 2;
    ctx.strokeRect(obs.x, obs.y, obs.w, obs.h);

    if (obs.kind === 'pillar') {
      // Carved stone pillar cap & diagonal bevels
      const pad = 11;
      ctx.fillStyle = '#2d2938';
      ctx.fillRect(obs.x + pad, obs.y + pad, obs.w - pad * 2, obs.h - sideDepth - pad * 2);
      ctx.strokeStyle = 'rgba(182, 152, 102, 0.32)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(obs.x + pad, obs.y + pad, obs.w - pad * 2, obs.h - sideDepth - pad * 2);

      // Subtle weathered crack
      ctx.strokeStyle = 'rgba(8, 6, 12, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(obs.x + 6, obs.y + 20);
      ctx.lineTo(obs.x + 18, obs.y + 28);
      ctx.lineTo(obs.x + 14, obs.y + 39);
      ctx.stroke();
    } else if (obs.kind === 'wall') {
      // Masonry stone blocks & mortar joints
      ctx.strokeStyle = 'rgba(8, 7, 13, 0.65)';
      ctx.lineWidth = 1.2;
      if (obs.w > obs.h) {
        for (let bx = obs.x + 36; bx < obs.x + obs.w - 12; bx += 38) {
          ctx.beginPath();
          ctx.moveTo(bx, obs.y + 2);
          ctx.lineTo(bx, obs.y + obs.h - sideDepth - 2);
          ctx.stroke();
        }
      } else {
        for (let by = obs.y + 36; by < obs.y + obs.h - sideDepth - 12; by += 38) {
          ctx.beginPath();
          ctx.moveTo(obs.x + 2, by);
          ctx.lineTo(obs.x + obs.w - 2, by);
          ctx.stroke();
        }
      }
    } else if (obs.kind === 'altar') {
      // Glowing crimson/amber ritual altar sigil
      const cx = obs.x + obs.w / 2;
      const cy = obs.y + (obs.h - sideDepth) / 2;
      const pulse = 0.48 + Math.sin(time * 2.6 + obs.x) * 0.2;

      const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 38);
      glow.addColorStop(0, `rgba(220, 72, 92, ${pulse * 0.42})`);
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, 38, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(235, 138, 92, ${pulse})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 12);
      ctx.lineTo(cx + 16, cy);
      ctx.lineTo(cx, cy + 12);
      ctx.lineTo(cx - 16, cy);
      ctx.closePath();
      ctx.stroke();

      // Corner ember candles
      ctx.fillStyle = `rgba(255, 198, 108, ${0.7 + pulse * 0.25})`;
      for (const [dx, dy] of [
        [10, 10],
        [obs.w - 10, 10],
        [10, obs.h - sideDepth - 10],
        [obs.w - 10, obs.h - sideDepth - 10],
      ]) {
        ctx.beginPath();
        ctx.arc(obs.x + dx, obs.y + dy, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawBraziers(state: GameState): void {
    const ctx = this.ctx;
    const reduced = this.motionPrefs.isReducedMotion();
    for (const b of state.world.braziers) {
      const flicker = reduced
        ? 0
        : Math.sin(state.time * 8.5 + b.phase) * 0.1 +
          Math.cos(state.time * 14.3 + b.phase) * 0.06;
      const glowRadius = 155 + flicker * 55;

      // Warm layered firelight pool on crypt floor
      const glow = ctx.createRadialGradient(b.x, b.y, 4, b.x, b.y, glowRadius);
      glow.addColorStop(0, 'rgba(255, 146, 52, 0.36)');
      glow.addColorStop(0.38, 'rgba(218, 86, 26, 0.15)');
      glow.addColorStop(0.72, 'rgba(140, 42, 16, 0.05)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(b.x, b.y, glowRadius, 0, Math.PI * 2);
      ctx.fill();

      // Brazier ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.beginPath();
      ctx.ellipse(b.x + 3, b.y + 8, 15, 8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Ornate wrought-iron bowl with 4 iron prongs
      ctx.fillStyle = '#201c24';
      ctx.strokeStyle = '#6c5746';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Glowing hot coals bed
      ctx.fillStyle = '#751c0d';
      ctx.beginPath();
      ctx.arc(b.x, b.y, 8.5, 0, Math.PI * 2);
      ctx.fill();

      // Multi-tongue flame (stabilized in reduced-motion mode)
      const sway = reduced ? 0 : Math.sin(state.time * 11 + b.phase) * 2.2;
      ctx.fillStyle = '#ff6a1a';
      ctx.beginPath();
      ctx.moveTo(b.x - 7, b.y + 1);
      ctx.quadraticCurveTo(b.x - 4, b.y - 10, b.x + sway, b.y - 15 - flicker * 14);
      ctx.quadraticCurveTo(b.x + 5, b.y - 9, b.x + 7, b.y + 1);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffe58f';
      ctx.beginPath();
      ctx.moveTo(b.x - 3.8, b.y);
      ctx.quadraticCurveTo(b.x - 1, b.y - 6, b.x + sway * 0.6, b.y - 9 - flicker * 8);
      ctx.quadraticCurveTo(b.x + 2, b.y - 5, b.x + 3.8, b.y);
      ctx.closePath();
      ctx.fill();

      // Rising ember motes above brazier (static in reduced-motion mode)
      for (let i = 0; i < 2; i++) {
        const cycle = reduced
          ? 0.35 + i * 0.3
          : (state.time * 0.9 + b.phase + i * 0.5) % 1;
        const ex = reduced ? b.x + (i === 0 ? -3 : 3) : b.x + Math.sin(cycle * 6 + b.phase + i) * 7;
        const ey = b.y - 6 - cycle * 30;
        ctx.fillStyle = `rgba(255, 198, 92, ${(1 - cycle) * 0.85})`;
        ctx.beginPath();
        ctx.arc(ex, ey, 1.4 * (1 - cycle * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawMoveMarker(state: GameState): void {
    const target = state.player.moveTarget;
    if (!target) return;
    const ctx = this.ctx;
    const pulse = 7 + Math.sin(state.time * 10) * 2;
    ctx.strokeStyle = 'rgba(232, 196, 118, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(target.x, target.y, pulse, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(target.x, target.y, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 224, 150, 0.8)';
    ctx.fill();
  }

  private drawGroundLootBeams(state: GameState): void {
    const ctx = this.ctx;
    for (const loot of state.groundLoot) {
      const isRare = loot.item.rarity === 'rare';
      const isMagic = loot.item.rarity === 'magic';
      const color = isRare
        ? 'rgba(255, 206, 78, 0.52)'
        : isMagic
          ? 'rgba(104, 166, 255, 0.42)'
          : 'rgba(205, 205, 205, 0.22)';

      const beamH = isRare ? 76 : isMagic ? 58 : 42;
      const beamW = isRare ? 14 : 10;

      // Vertical loot beam
      const grad = ctx.createLinearGradient(loot.x, loot.y, loot.x, loot.y - beamH);
      grad.addColorStop(0, color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(loot.x - beamW / 2, loot.y - beamH, beamW, beamH);

      // Ground halo ring for rare/magic drops
      if (isRare || isMagic) {
        const pulse = 10 + Math.sin(state.time * 4.5 + loot.x) * 2;
        ctx.strokeStyle = isRare ? 'rgba(255, 214, 92, 0.6)' : 'rgba(116, 178, 255, 0.45)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(loot.x, loot.y + 1, pulse, pulse * 0.5, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Ground sparkle diamond
      ctx.fillStyle = isRare ? '#ffe078' : isMagic ? '#84beff' : '#d8d4cc';
      ctx.beginPath();
      ctx.moveTo(loot.x, loot.y - 6.5);
      ctx.lineTo(loot.x + 6.5, loot.y);
      ctx.lineTo(loot.x, loot.y + 6.5);
      ctx.lineTo(loot.x - 6.5, loot.y);
      ctx.closePath();
      ctx.fill();
    }
  }

  private drawPlayer(state: GameState): void {
    drawExileSprite(this.ctx, state.player, state.time);
  }

  private drawEnemies(state: GameState): void {
    for (const enemy of state.enemies) {
      drawEnemySprite(this.ctx, enemy, state.hoveredEnemyId === enemy.id, state.time);
    }
  }

  private drawProjectiles(state: GameState): void {
    const ctx = this.ctx;
    for (const p of state.projectiles) {
      ctx.save();
      const angle = Math.atan2(p.vy, p.vx);
      ctx.translate(p.x, p.y);
      ctx.rotate(angle);

      if (p.owner === 'player') {
        // Blazing Fireball meteor core + fiery tail
        const tailGrad = ctx.createLinearGradient(-26, 0, 8, 0);
        tailGrad.addColorStop(0, 'rgba(255, 82, 20, 0)');
        tailGrad.addColorStop(0.6, 'rgba(255, 118, 36, 0.72)');
        tailGrad.addColorStop(1, 'rgba(255, 240, 175, 0.95)');
        ctx.fillStyle = tailGrad;
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-26, -7);
        ctx.lineTo(-18, 0);
        ctx.lineTo(-26, 7);
        ctx.closePath();
        ctx.fill();

        const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, p.radius * 3.1);
        glow.addColorStop(0, '#fff9dc');
        glow.addColorStop(0.35, '#ff8e2b');
        glow.addColorStop(0.7, 'rgba(218, 52, 16, 0.35)');
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, p.radius * 3.1, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#fffbe8';
        ctx.beginPath();
        ctx.arc(1, 0, p.radius * 0.7, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Bone Archer glowing dark-arcane arrow
        ctx.strokeStyle = '#d4c8b4';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-12, 0);
        ctx.lineTo(7, 0);
        ctx.stroke();

        const glow = ctx.createRadialGradient(6, 0, 1, 6, 0, 12);
        glow.addColorStop(0, '#ffffff');
        glow.addColorStop(0.45, p.color);
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(6, 0, 12, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawEffectsUnder(state: GameState): void {
    const ctx = this.ctx;
    for (const fx of state.effects) {
      const t = fx.elapsed / fx.duration;
      const alpha = Math.max(0, 1 - t);

      if (fx.kind === 'frostNova') {
        const r = fx.radius * (0.2 + Math.pow(t, 0.72) * 0.8);
        ctx.save();
        ctx.translate(fx.x, fx.y);

        // Chilling crystalline ring fill
        const grad = ctx.createRadialGradient(0, 0, r * 0.35, 0, 0, r);
        grad.addColorStop(0, 'rgba(72, 180, 235, 0)');
        grad.addColorStop(0.75, `rgba(116, 224, 255, ${alpha * 0.3})`);
        grad.addColorStop(1, `rgba(218, 248, 255, ${alpha * 0.75})`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();

        // Outer crystalline ring
        ctx.strokeStyle = `rgba(182, 242, 255, ${alpha * 0.95})`;
        ctx.lineWidth = 4.5 * alpha + 1.2;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();

        // 12 jagged ice shards radiating outward
        ctx.fillStyle = `rgba(216, 248, 255, ${alpha * 0.9})`;
        for (let i = 0; i < 12; i++) {
          const a = (i * Math.PI * 2) / 12 + t * 0.25;
          const inner = r * 0.76;
          const tip = r * 1.08;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a - 0.06) * inner, Math.sin(a - 0.06) * inner);
          ctx.lineTo(Math.cos(a) * tip, Math.sin(a) * tip);
          ctx.lineTo(Math.cos(a + 0.06) * inner, Math.sin(a + 0.06) * inner);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      } else if (fx.kind === 'levelUp') {
        const r = 24 + t * fx.radius;
        ctx.save();
        ctx.strokeStyle = `rgba(255, 215, 92, ${alpha})`;
        ctx.lineWidth = 4.5 * alpha + 1;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = `rgba(255, 245, 190, ${alpha * 0.65})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, r * 0.72, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (fx.kind === 'flask') {
        ctx.save();
        ctx.strokeStyle = fx.color;
        ctx.globalAlpha = alpha * 0.85;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, 18 + t * fx.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  private drawEffectsOver(state: GameState): void {
    const ctx = this.ctx;
    for (const fx of state.effects) {
      const t = fx.elapsed / fx.duration;
      const alpha = Math.max(0, 1 - t);

      if (fx.kind === 'cleave') {
        ctx.save();
        ctx.translate(fx.x, fx.y);
        ctx.rotate(fx.angle);
        const sweepStart = -Math.PI * 0.48;
        const sweepEnd = Math.PI * 0.48;
        const outerR = fx.radius * (0.86 + t * 0.16);
        const innerR = fx.radius * (0.58 + t * 0.16);

        // Filled tapered crescent steel slash
        const grad = ctx.createRadialGradient(0, 0, innerR * 0.8, 0, 0, outerR);
        grad.addColorStop(0, 'rgba(180, 62, 48, 0)');
        grad.addColorStop(0.55, `rgba(225, 134, 72, ${alpha * 0.42})`);
        grad.addColorStop(0.85, `rgba(255, 224, 152, ${alpha * 0.82})`);
        grad.addColorStop(1, `rgba(255, 250, 232, ${alpha})`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, outerR, sweepStart, sweepEnd);
        ctx.arc(0, 0, innerR, sweepEnd, sweepStart, true);
        ctx.closePath();
        ctx.fill();

        // Crisp razor steel edge highlight
        ctx.beginPath();
        ctx.arc(0, 0, outerR, sweepStart + 0.04, sweepEnd - 0.04);
        ctx.strokeStyle = `rgba(255, 250, 232, ${alpha * 0.96})`;
        ctx.lineWidth = 4.2 * alpha + 1;
        ctx.lineCap = 'round';
        ctx.stroke();

        ctx.restore();
      } else if (fx.kind === 'explosion') {
        const r = fx.radius * (0.28 + Math.pow(t, 0.7) * 0.72);
        const grad = ctx.createRadialGradient(fx.x, fx.y, 4, fx.x, fx.y, r);
        grad.addColorStop(0, `rgba(255, 250, 210, ${alpha * 0.95})`);
        grad.addColorStop(0.4, `rgba(255, 128, 36, ${alpha * 0.72})`);
        grad.addColorStop(0.78, `rgba(186, 36, 14, ${alpha * 0.35})`);
        grad.addColorStop(1, 'rgba(60, 12, 8, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2);
        ctx.fill();

        // Fiery shockwave ring
        ctx.strokeStyle = `rgba(255, 198, 96, ${alpha * 0.85})`;
        ctx.lineWidth = 3.5 * alpha + 1;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, r * 1.04, 0, Math.PI * 2);
        ctx.stroke();
      } else if (fx.kind === 'dashTrail') {
        ctx.save();
        ctx.translate(fx.x, fx.y);
        ctx.rotate(fx.angle);

        // Fiery trail ribbon
        const grad = ctx.createLinearGradient(0, 0, fx.radius, 0);
        grad.addColorStop(0, 'rgba(255, 92, 24, 0)');
        grad.addColorStop(0.5, `rgba(255, 134, 46, ${alpha * 0.55})`);
        grad.addColorStop(1, `rgba(255, 216, 120, ${alpha * 0.85})`);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 14 * alpha;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(fx.radius, 0);
        ctx.stroke();

        // Fiery afterimage silhouettes along the dash path
        const ghosts = 4;
        for (let g = 0; g < ghosts; g++) {
          const frac = (g + 0.5) / ghosts;
          const gx = fx.radius * frac;
          const gAlpha = alpha * (0.25 + frac * 0.45);
          ctx.fillStyle = `rgba(255, 146, 56, ${gAlpha})`;
          ctx.beginPath();
          ctx.ellipse(gx, 0, 12, 14, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = `rgba(255, 232, 166, ${gAlpha * 0.8})`;
          ctx.beginPath();
          ctx.arc(gx + 3, 0, 6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (fx.kind === 'deathBurst') {
        const r = fx.radius * (0.35 + t * 0.75);
        ctx.save();
        ctx.translate(fx.x, fx.y);
        ctx.strokeStyle = fx.color;
        ctx.globalAlpha = alpha * 0.85;
        ctx.lineWidth = 3 * alpha + 0.8;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();

        // Shatter rays
        for (let i = 0; i < 6; i++) {
          const a = fx.angle + (i * Math.PI) / 3;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55);
          ctx.lineTo(Math.cos(a) * r * 1.15, Math.sin(a) * r * 1.15);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }

  private drawParticles(state: GameState): void {
    const ctx = this.ctx;
    for (const p of state.particles) {
      const t = p.elapsed / p.duration;
      const alpha = Math.max(0, 1 - t);
      ctx.save();
      ctx.globalAlpha = p.shape === 'smoke' ? alpha * 0.42 : alpha;
      ctx.fillStyle = p.color;

      if (p.shape === 'spark') {
        const angle = Math.atan2(p.vy, p.vx);
        const len = Math.max(3, Math.min(14, Math.hypot(p.vx, p.vy) * 0.065));
        ctx.translate(p.x, p.y);
        ctx.rotate(angle);
        ctx.fillRect(-len * 0.5, -p.size * 0.35, len, Math.max(1.2, p.size * 0.7));
      } else if (p.shape === 'shard') {
        const angle = Math.atan2(p.vy, p.vx);
        const s = p.size * (0.6 + alpha * 0.7);
        ctx.translate(p.x, p.y);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(s * 1.5, 0);
        ctx.lineTo(-s, -s * 0.7);
        ctx.lineTo(-s * 0.5, 0);
        ctx.lineTo(-s, s * 0.7);
        ctx.closePath();
        ctx.fill();
      } else if (p.shape === 'smoke') {
        const s = p.size * (0.7 + t * 0.9);
        ctx.beginPath();
        ctx.arc(p.x, p.y, s, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.6, p.size * alpha), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawFloatingTexts(state: GameState): void {
    const ctx = this.ctx;
    ctx.textAlign = 'center';
    for (const ft of state.floatingTexts) {
      const t = ft.elapsed / ft.duration;
      const alpha = t > 0.7 ? (1 - t) / 0.3 : 1;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = `700 ${Math.round(14 * ft.scale)}px Georgia, "Segoe UI", serif`;
      ctx.lineWidth = 3.8;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }

  private drawAmbientDust(state: GameState): void {
    const ctx = this.ctx;
    ctx.save();
    for (const m of this.dustMotes) {
      const px = (((m.x + state.time * m.vx) % 1) + 1) % 1;
      const py = (((m.y + state.time * m.vy) % 1) + 1) % 1;
      const shimmer = 0.65 + Math.sin(state.time * 1.8 + m.phase) * 0.35;
      ctx.fillStyle = `rgba(224, 198, 152, ${m.alpha * shimmer})`;
      ctx.beginPath();
      ctx.arc(px * this.width, py * this.height, m.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawVignette(state: GameState): void {
    const ctx = this.ctx;
    const cx = this.width / 2;
    const cy = this.height / 2;
    const outerR = Math.hypot(cx, cy);
    const vig = ctx.createRadialGradient(cx, cy, outerR * 0.38, cx, cy, outerR);
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(0.72, 'rgba(6, 4, 10, 0.34)');
    vig.addColorStop(1, 'rgba(4, 2, 7, 0.82)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, this.width, this.height);

    // Low-life crimson edge pulse (static low-life border tint in reduced-motion mode)
    const lifeRatio = state.player.life / Math.max(1, state.player.stats.maxLife);
    if (lifeRatio < 0.3 && !state.player.dead) {
      const alpha = this.motionPrefs.isReducedMotion()
        ? 0.22
        : 0.18 + Math.sin(state.time * 6) * 0.08;
      const lowGrad = ctx.createRadialGradient(cx, cy, outerR * 0.48, cx, cy, outerR);
      lowGrad.addColorStop(0, 'rgba(160, 12, 24, 0)');
      lowGrad.addColorStop(1, `rgba(190, 14, 28, ${alpha})`);
      ctx.fillStyle = lowGrad;
      ctx.fillRect(0, 0, this.width, this.height);
    }
  }

  private drawGroundLootLabels(state: GameState, camOffsetX: number, camOffsetY: number): void {
    const ctx = this.ctx;
    ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const placedRects: Array<{ x: number; y: number; w: number; h: number }> = [];

    for (const loot of state.groundLoot) {
      const sx = loot.x + camOffsetX;
      const sy = loot.y + camOffsetY - 26;

      if (sx < -140 || sx > this.width + 140 || sy < -60 || sy > this.height + 60) {
        loot.screenBounds = undefined;
        continue;
      }

      const label = loot.item.name;
      const textW = ctx.measureText(label).width;
      const boxW = textW + 22;
      const boxH = 23;
      let boxX = sx - boxW / 2;
      let boxY = sy - boxH / 2;

      for (let guard = 0; guard < 8; guard++) {
        const overlaps = placedRects.some(
          (r) =>
            boxX < r.x + r.w + 4 &&
            boxX + boxW + 4 > r.x &&
            boxY < r.y + r.h + 2 &&
            boxY + boxH + 2 > r.y
        );
        if (!overlaps) break;
        boxY -= boxH + 3;
      }

      const rect = { x: boxX, y: boxY, w: boxW, h: boxH };
      placedRects.push(rect);
      loot.screenBounds = rect;

      const isHovered = state.hoveredLootId === loot.id;
      const isRare = loot.item.rarity === 'rare';
      const isMagic = loot.item.rarity === 'magic';
      const borderColor = isRare ? '#e8be52' : isMagic ? '#649df5' : '#8e8a80';
      const textColor = isRare ? '#ffe280' : isMagic ? '#8ec0ff' : '#e0ddd4';

      ctx.fillStyle = isHovered
        ? 'rgba(32, 24, 38, 0.96)'
        : isRare
          ? 'rgba(26, 18, 9, 0.92)'
          : 'rgba(11, 9, 15, 0.9)';
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);

      ctx.strokeStyle = isHovered ? '#fff2c8' : borderColor;
      ctx.lineWidth = isHovered ? 2 : isRare ? 1.6 : 1.2;
      ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);

      ctx.fillStyle = textColor;
      ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2 + 0.5);
    }
  }
}

export function findLootAtScreenPos(
  state: GameState,
  screenX: number,
  screenY: number
): GroundLoot | null {
  for (let i = state.groundLoot.length - 1; i >= 0; i--) {
    const loot = state.groundLoot[i];
    const b = loot.screenBounds;
    if (b && screenX >= b.x && screenX <= b.x + b.w && screenY >= b.y && screenY <= b.y + b.h) {
      return loot;
    }
  }
  return null;
}
