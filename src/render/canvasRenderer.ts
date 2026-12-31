import type { Enemy, GameState, GroundLoot, Obstacle } from '../game/types';

export class CanvasRenderer {
  private ctx: CanvasRenderingContext2D;
  private width = 1280;
  private height = 720;

  constructor(private canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;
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

  public render(state: GameState): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // Background abyss outside crypt walls
    ctx.fillStyle = '#070609';
    ctx.fillRect(0, 0, this.width, this.height);

    const shakeX =
      state.shakeIntensity > 0 ? (Math.random() - 0.5) * state.shakeIntensity * 2 : 0;
    const shakeY =
      state.shakeIntensity > 0 ? (Math.random() - 0.5) * state.shakeIntensity * 2 : 0;

    const camOffsetX = Math.round(this.width / 2 - state.camera.x + shakeX);
    const camOffsetY = Math.round(this.height / 2 - state.camera.y + shakeY);

    ctx.save();
    ctx.translate(camOffsetX, camOffsetY);

    this.drawFloor(state);
    this.drawCenterRuneCircle(state);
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

    // Screen-space vignette + crisp loot labels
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
        const shade = 21 + (hash % 7);
        const warmTint = hash % 11 === 0 ? 3 : 0;
        ctx.fillStyle = `rgb(${shade + warmTint}, ${shade - 1}, ${shade + 4})`;
        ctx.fillRect(x, y, ts, ts);

        // Flagstone mortar border
        ctx.strokeStyle = 'rgba(8, 7, 12, 0.72)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x + 0.5, y + 0.5, ts - 1, ts - 1);

        // Occasional subtle stone cracks
        if (hash % 9 === 0) {
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.32)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x + 12, y + 18);
          ctx.lineTo(x + 30, y + 29);
          ctx.lineTo(x + 44, y + 24);
          ctx.stroke();
        }
      }
    }

    // Perimeter dark stone walls
    const wt = world.wallThickness;
    ctx.fillStyle = '#15121b';
    ctx.fillRect(0, 0, world.width, wt);
    ctx.fillRect(0, world.height - wt, world.width, wt);
    ctx.fillRect(0, 0, wt, world.height);
    ctx.fillRect(world.width - wt, 0, wt, world.height);

    ctx.strokeStyle = '#3b3246';
    ctx.lineWidth = 3;
    ctx.strokeRect(wt, wt, world.width - wt * 2, world.height - wt * 2);
  }

  private drawCenterRuneCircle(state: GameState): void {
    const ctx = this.ctx;
    const cx = state.world.width / 2;
    const cy = state.world.height / 2;
    const pulse = 0.2 + Math.sin(state.time * 1.6) * 0.06;

    ctx.save();
    ctx.strokeStyle = `rgba(176, 126, 72, ${pulse})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 130, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 92, 0, Math.PI * 2);
    ctx.stroke();

    // Octagram lines
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 92, cy + Math.sin(a) * 92);
      ctx.lineTo(cx + Math.cos(a) * 130, cy + Math.sin(a) * 130);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawObstacles(state: GameState): void {
    const ctx = this.ctx;
    for (const obs of state.world.obstacles) {
      this.drawObstacle(ctx, obs);
    }
  }

  private drawObstacle(ctx: CanvasRenderingContext2D, obs: Obstacle): void {
    // Drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.fillRect(obs.x + 7, obs.y + 9, obs.w, obs.h);

    // Stone body
    const grad = ctx.createLinearGradient(obs.x, obs.y, obs.x, obs.y + obs.h);
    if (obs.kind === 'altar') {
      grad.addColorStop(0, '#362b3a');
      grad.addColorStop(1, '#1e1722');
    } else {
      grad.addColorStop(0, '#35313e');
      grad.addColorStop(1, '#1b1822');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(obs.x, obs.y, obs.w, obs.h);

    // Top bevel highlight
    ctx.strokeStyle = obs.kind === 'altar' ? '#6a4c5e' : '#554e63';
    ctx.lineWidth = 2;
    ctx.strokeRect(obs.x + 1, obs.y + 1, obs.w - 2, obs.h - 2);

    // Inner stone trim
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(obs.x + 7, obs.y + 7, obs.w - 14, obs.h - 14);
  }

  private drawBraziers(state: GameState): void {
    const ctx = this.ctx;
    for (const b of state.world.braziers) {
      const flicker = Math.sin(state.time * 8 + b.phase) * 0.1 + Math.cos(state.time * 13 + b.phase) * 0.06;
      const glowRadius = 115 + flicker * 45;

      // Warm firelight pool on floor
      const glow = ctx.createRadialGradient(b.x, b.y, 4, b.x, b.y, glowRadius);
      glow.addColorStop(0, 'rgba(255, 130, 42, 0.34)');
      glow.addColorStop(0.5, 'rgba(215, 76, 22, 0.12)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(b.x, b.y, glowRadius, 0, Math.PI * 2);
      ctx.fill();

      // Iron bowl
      ctx.fillStyle = '#252129';
      ctx.strokeStyle = '#5b4c42';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Flame core
      ctx.fillStyle = '#ff6b1a';
      ctx.beginPath();
      ctx.arc(b.x, b.y - 2, 7 + flicker * 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffe082';
      ctx.beginPath();
      ctx.arc(b.x, b.y - 3, 3.5 + flicker * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawMoveMarker(state: GameState): void {
    const target = state.player.moveTarget;
    if (!target) return;
    const ctx = this.ctx;
    const pulse = 7 + Math.sin(state.time * 10) * 2;
    ctx.strokeStyle = 'rgba(220, 190, 120, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(target.x, target.y, pulse, 0, Math.PI * 2);
    ctx.stroke();
  }

  private drawGroundLootBeams(state: GameState): void {
    const ctx = this.ctx;
    for (const loot of state.groundLoot) {
      const color =
        loot.item.rarity === 'rare'
          ? 'rgba(255, 206, 78, 0.42)'
          : loot.item.rarity === 'magic'
            ? 'rgba(104, 166, 255, 0.35)'
            : 'rgba(205, 205, 205, 0.2)';

      // Vertical loot beam
      const grad = ctx.createLinearGradient(loot.x, loot.y, loot.x, loot.y - 54);
      grad.addColorStop(0, color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(loot.x - 5, loot.y - 54, 10, 54);

      // Ground sparkle diamond
      ctx.fillStyle =
        loot.item.rarity === 'rare'
          ? '#ffd866'
          : loot.item.rarity === 'magic'
            ? '#7bb4ff'
            : '#d4d0c8';
      ctx.beginPath();
      ctx.moveTo(loot.x, loot.y - 6);
      ctx.lineTo(loot.x + 6, loot.y);
      ctx.lineTo(loot.x, loot.y + 6);
      ctx.lineTo(loot.x - 6, loot.y);
      ctx.closePath();
      ctx.fill();
    }
  }

  private drawPlayer(state: GameState): void {
    const ctx = this.ctx;
    const { player } = state;

    ctx.save();
    ctx.translate(player.x, player.y);

    // Subtle player light aura
    const aura = ctx.createRadialGradient(0, 0, 6, 0, 0, 95);
    aura.addColorStop(0, 'rgba(255, 212, 148, 0.14)');
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 95, 0, Math.PI * 2);
    ctx.fill();

    // Ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.beginPath();
    ctx.ellipse(0, 12, 16, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(player.facing);

    // Weapon blade silhouette
    ctx.strokeStyle = player.hitFlashTimer > 0 ? '#ffffff' : '#d8c59e';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(10, 10);
    ctx.lineTo(28, 4);
    ctx.stroke();

    // Cloak & armored shoulders
    ctx.fillStyle = player.hitFlashTimer > 0 ? '#ff9c9c' : player.dead ? '#3a2226' : '#5e1a24';
    ctx.beginPath();
    ctx.arc(0, 0, player.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = player.invulnTimer > 0 ? '#ffb559' : '#c8a66b';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Helm / hood
    ctx.fillStyle = player.hitFlashTimer > 0 ? '#ffffff' : '#2d2934';
    ctx.beginPath();
    ctx.arc(3, 0, 8.5, 0, Math.PI * 2);
    ctx.fill();

    // Glowing exile eyes
    ctx.fillStyle = '#ffd98a';
    ctx.fillRect(7, -3.5, 3, 2.2);
    ctx.fillRect(7, 1.3, 3, 2.2);

    ctx.restore();
  }

  private drawEnemies(state: GameState): void {
    for (const enemy of state.enemies) {
      this.drawEnemy(enemy, state.hoveredEnemyId === enemy.id, state.time);
    }
  }

  private drawEnemy(enemy: Enemy, isHovered: boolean, time: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(enemy.x, enemy.y);

    // Elite golden ring aura
    if (enemy.isElite) {
      const pulse = enemy.radius + 7 + Math.sin(time * 5) * 2;
      ctx.strokeStyle = 'rgba(255, 204, 72, 0.72)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, pulse, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (isHovered) {
      ctx.strokeStyle = 'rgba(255, 110, 96, 0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, enemy.radius + 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.beginPath();
    ctx.ellipse(0, enemy.radius * 0.65, enemy.radius * 0.9, enemy.radius * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();

    // Body color by enemy archetype
    let fill = '#4c5c45'; // thrall
    let rim = '#8fa37c';
    if (enemy.kind === 'archer') {
      fill = '#59426b';
      rim = '#b78ce0';
    } else if (enemy.kind === 'brute') {
      fill = '#5c2a2a';
      rim = '#c46a52';
    }

    if (enemy.chillTimer > 0) {
      fill = '#396f8c';
      rim = '#8ce2ff';
    }
    if (enemy.hitFlashTimer > 0) {
      fill = '#ffffff';
      rim = '#ffe3b3';
    }

    ctx.fillStyle = fill;
    ctx.strokeStyle = enemy.isElite ? '#ffd15c' : rim;
    ctx.lineWidth = enemy.isElite ? 3 : 2;
    ctx.beginPath();
    ctx.arc(0, 0, enemy.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Facing eyes
    ctx.rotate(enemy.facing);
    ctx.fillStyle = enemy.isElite ? '#ffdf6b' : enemy.kind === 'archer' ? '#e396ff' : '#ff4d4d';
    ctx.fillRect(enemy.radius * 0.35, -4, 3.5, 2.5);
    ctx.fillRect(enemy.radius * 0.35, 1.5, 3.5, 2.5);

    ctx.restore();

    // Health bar above enemy if damaged or elite
    if (enemy.life < enemy.maxLife || enemy.isElite || isHovered) {
      const barW = enemy.isElite ? 48 : 36;
      const barH = 5;
      const bx = enemy.x - barW / 2;
      const by = enemy.y - enemy.radius - 14;
      const pct = Math.max(0, enemy.life / enemy.maxLife);

      ctx.fillStyle = 'rgba(10, 8, 12, 0.85)';
      ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
      ctx.fillStyle = enemy.isElite ? '#e5a832' : '#c92e3b';
      ctx.fillRect(bx, by, barW * pct, barH);
    }
  }

  private drawProjectiles(state: GameState): void {
    const ctx = this.ctx;
    for (const p of state.projectiles) {
      ctx.save();
      const glow = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, p.radius * 2.6);
      glow.addColorStop(0, '#fff4cc');
      glow.addColorStop(0.4, p.color);
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * 2.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fff5d6';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * 0.65, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawEffectsUnder(state: GameState): void {
    const ctx = this.ctx;
    for (const fx of state.effects) {
      const t = fx.elapsed / fx.duration;
      const alpha = Math.max(0, 1 - t);

      if (fx.kind === 'frostNova') {
        const r = fx.radius * (0.25 + t * 0.75);
        ctx.save();
        ctx.strokeStyle = `rgba(120, 224, 255, ${alpha * 0.9})`;
        ctx.fillStyle = `rgba(80, 190, 240, ${alpha * 0.22})`;
        ctx.lineWidth = 5 * alpha + 1;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (fx.kind === 'levelUp') {
        const r = 24 + t * fx.radius;
        ctx.save();
        ctx.strokeStyle = `rgba(255, 215, 92, ${alpha})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2);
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
        const startA = -Math.PI * 0.48;
        const endA = Math.PI * 0.48;
        ctx.beginPath();
        ctx.arc(0, 0, fx.radius * (0.88 + t * 0.14), startA, endA);
        ctx.strokeStyle = `rgba(255, 224, 155, ${alpha * 0.92})`;
        ctx.lineWidth = 14 * alpha + 2;
        ctx.lineCap = 'round';
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(0, 0, fx.radius * 0.72, startA + 0.1, endA - 0.1);
        ctx.strokeStyle = `rgba(218, 86, 62, ${alpha * 0.45})`;
        ctx.lineWidth = 8 * alpha;
        ctx.stroke();
        ctx.restore();
      } else if (fx.kind === 'explosion') {
        const r = fx.radius * (0.35 + t * 0.65);
        const grad = ctx.createRadialGradient(fx.x, fx.y, 4, fx.x, fx.y, r);
        grad.addColorStop(0, `rgba(255, 244, 180, ${alpha * 0.9})`);
        grad.addColorStop(0.5, `rgba(255, 112, 36, ${alpha * 0.65})`);
        grad.addColorStop(1, 'rgba(180, 30, 12, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (fx.kind === 'dashTrail') {
        ctx.save();
        ctx.translate(fx.x, fx.y);
        ctx.rotate(fx.angle);
        const grad = ctx.createLinearGradient(0, 0, fx.radius, 0);
        grad.addColorStop(0, 'rgba(255, 120, 40, 0)');
        grad.addColorStop(1, `rgba(255, 160, 68, ${alpha * 0.75})`);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 14 * alpha;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(fx.radius, 0);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  private drawParticles(state: GameState): void {
    const ctx = this.ctx;
    for (const p of state.particles) {
      const alpha = Math.max(0, 1 - p.elapsed / p.duration);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * alpha, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawFloatingTexts(state: GameState): void {
    const ctx = this.ctx;
    ctx.textAlign = 'center';
    for (const ft of state.floatingTexts) {
      const t = ft.elapsed / ft.duration;
      const alpha = t > 0.7 ? (1 - t) / 0.3 : 1;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = `700 ${Math.round(14 * ft.scale)}px "Segoe UI", system-ui, sans-serif`;
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }

  private drawVignette(state: GameState): void {
    const ctx = this.ctx;
    const cx = this.width / 2;
    const cy = this.height / 2;
    const outerR = Math.hypot(cx, cy);
    const vig = ctx.createRadialGradient(cx, cy, outerR * 0.42, cx, cy, outerR);
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, 'rgba(5, 3, 8, 0.72)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, this.width, this.height);

    // Low-life crimson edge pulse
    const lifeRatio = state.player.life / Math.max(1, state.player.stats.maxLife);
    if (lifeRatio < 0.3 && !state.player.dead) {
      const pulse = 0.16 + Math.sin(state.time * 6) * 0.08;
      const lowGrad = ctx.createRadialGradient(cx, cy, outerR * 0.5, cx, cy, outerR);
      lowGrad.addColorStop(0, 'rgba(160, 12, 24, 0)');
      lowGrad.addColorStop(1, `rgba(180, 14, 28, ${pulse})`);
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
      const sy = loot.y + camOffsetY - 24;

      if (sx < -140 || sx > this.width + 140 || sy < -60 || sy > this.height + 60) {
        loot.screenBounds = undefined;
        continue;
      }

      const label = loot.item.name;
      const textW = ctx.measureText(label).width;
      const boxW = textW + 18;
      const boxH = 22;
      let boxX = sx - boxW / 2;
      let boxY = sy - boxH / 2;

      // Stack labels vertically if overlapping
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
      const borderColor =
        loot.item.rarity === 'rare'
          ? '#e8be52'
          : loot.item.rarity === 'magic'
            ? '#649df5'
            : '#8e8a80';
      const textColor =
        loot.item.rarity === 'rare'
          ? '#ffe07d'
          : loot.item.rarity === 'magic'
            ? '#8ec0ff'
            : '#e0ddd4';

      ctx.fillStyle = isHovered ? 'rgba(28, 22, 34, 0.96)' : 'rgba(11, 9, 15, 0.88)';
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);

      ctx.strokeStyle = isHovered ? '#fff0c2' : borderColor;
      ctx.lineWidth = isHovered ? 2 : 1.2;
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
