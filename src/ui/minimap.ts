import { getFogStateAtWorld } from '../game/dungeon';
import type { GameState } from '../game/types';
import type { KeybindingStore } from '../input/keyboardRouter';

/**
 * Path of Exile-style dual-mode Minimap:
 * - Compact corner minimap (default, top-right under nav buttons)
 * - Expanded translucent centered overlay map toggled via configurable shortcut (O by default)
 */
export class MinimapView {
  private container: HTMLDivElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private headerEl: HTMLDivElement;
  private hintEl: HTMLElement;
  private overlayMode = false;

  constructor(
    root: HTMLElement,
    private keybindings: KeybindingStore
  ) {
    this.container = document.createElement('div');
    this.container.className = 'minimap-container mode-corner';
    this.container.innerHTML = `
      <div class="minimap-header">
        <span id="minimap-title">THE ASHEN CRYPT · FL 1</span>
        <span class="minimap-hint">O</span>
      </div>
      <canvas id="minimap-canvas"></canvas>
    `;
    root.appendChild(this.container);

    this.headerEl = this.container.querySelector('#minimap-title')!;
    this.hintEl = this.container.querySelector('.minimap-hint')!;
    this.canvas = this.container.querySelector('#minimap-canvas')!;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize minimap 2D context');
    this.ctx = ctx;

    this.syncKeyHint();
    this.keybindings.subscribe(() => this.syncKeyHint());
  }

  private syncKeyHint(): void {
    const hint = this.keybindings.getPrimaryHint('toggleMinimap');
    this.hintEl.textContent = hint.toUpperCase();
  }

  public isOverlayMode(): boolean {
    return this.overlayMode;
  }

  public toggleOverlay(): boolean {
    this.overlayMode = !this.overlayMode;
    this.container.classList.toggle('mode-overlay', this.overlayMode);
    this.container.classList.toggle('mode-corner', !this.overlayMode);
    return this.overlayMode;
  }

  public setOverlayMode(expanded: boolean): void {
    this.overlayMode = expanded;
    this.container.classList.toggle('mode-overlay', this.overlayMode);
    this.container.classList.toggle('mode-corner', !this.overlayMode);
  }

  public render(state: GameState): void {
    const dungeon = state.world.dungeon;
    if (!dungeon) return;

    const targetW = this.overlayMode ? 560 : 204;
    const targetH = this.overlayMode ? 440 : 162;

    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    const collapseHint = this.keybindings.getPrimaryHint('toggleMinimap');
    const collapseLabel =
      collapseHint === 'Off' ? 'ESC TO COLLAPSE' : `${collapseHint.toUpperCase()} TO COLLAPSE`;

    this.headerEl.textContent = this.overlayMode
      ? `ASHEN CRYPT — FLOOR ${state.floor} (${collapseLabel})`
      : `CRYPT · FLOOR ${state.floor}`;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, targetW, targetH);

    // Subtle translucent backdrop
    ctx.fillStyle = this.overlayMode ? 'rgba(9, 8, 15, 0.42)' : 'rgba(10, 9, 16, 0.78)';
    ctx.fillRect(0, 0, targetW, targetH);

    const { cols, rows, grid, fog } = dungeon;
    const tileSize = state.world.tileSize;

    // Fit full dungeon cleanly in overlay mode; centered zoomed window in corner mode
    let scale = 1;
    let offsetX = 0;
    let offsetY = 0;

    if (this.overlayMode) {
      scale = Math.min((targetW - 28) / cols, (targetH - 28) / rows);
      offsetX = (targetW - cols * scale) / 2;
      offsetY = (targetH - rows * scale) / 2;
    } else {
      scale = 5.4;
      const ptx = state.player.x / tileSize;
      const pty = state.player.y / tileSize;
      offsetX = targetW / 2 - ptx * scale;
      offsetY = targetH / 2 - pty * scale;
    }

    const toMapX = (wx: number) => offsetX + (wx / tileSize) * scale;
    const toMapY = (wy: number) => offsetY + (wy / tileSize) * scale;

    // 1. Draw explored floor & wall outlines (classic PoE blueprint line look!)
    for (let ty = 0; ty < rows; ty++) {
      for (let tx = 0; tx < cols; tx++) {
        const idx = ty * cols + tx;
        const f = fog[idx];
        if (f === 0) continue;

        const px = offsetX + tx * scale;
        const py = offsetY + ty * scale;
        if (px + scale < 0 || px > targetW || py + scale < 0 || py > targetH) continue;

        if (grid[idx] === 1) {
          ctx.fillStyle =
            f === 2
              ? this.overlayMode
                ? 'rgba(130, 148, 186, 0.32)'
                : 'rgba(120, 138, 174, 0.38)'
              : 'rgba(84, 92, 118, 0.2)';
          ctx.fillRect(px, py, scale + 0.4, scale + 0.4);

          // Crisp blueprint wall borders where floor touches solid wall
          ctx.fillStyle = f === 2 ? 'rgba(218, 198, 152, 0.78)' : 'rgba(155, 144, 122, 0.48)';
          const bw = Math.max(1, scale * 0.2);
          if (ty > 0 && grid[(ty - 1) * cols + tx] === 0) ctx.fillRect(px, py, scale, bw);
          if (ty < rows - 1 && grid[(ty + 1) * cols + tx] === 0) ctx.fillRect(px, py + scale - bw, scale, bw);
          if (tx > 0 && grid[ty * cols + (tx - 1)] === 0) ctx.fillRect(px, py, bw, scale);
          if (tx < cols - 1 && grid[ty * cols + (tx + 1)] === 0) ctx.fillRect(px + scale - bw, py, bw, scale);
        }
      }
    }

    // 2. Boss Chamber Skull Marker (always hinted gently once floor starts or explored)
    const bossRoom = dungeon.rooms.find((r) => r.kind === 'boss');
    if (bossRoom) {
      const bx = toMapX(bossRoom.cx);
      const by = toMapY(bossRoom.cy);
      ctx.save();
      ctx.fillStyle = state.bossSlain ? '#8d62c8' : '#ff4738';
      ctx.beginPath();
      ctx.arc(bx, by, this.overlayMode ? 7 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffd699';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      if (this.overlayMode) {
        ctx.font = '700 10px "Cinzel", Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = state.bossSlain ? '#d4a8ff' : '#ff8c7a';
        ctx.fillText(state.bossSlain ? 'PORTAL' : 'BOSS', bx, by - 11);
      }
      ctx.restore();
    }

    // 3. Shrines & Chests (if explored)
    for (const shrine of state.shrines) {
      if (shrine.used) continue;
      if (getFogStateAtWorld(state.world, shrine.x, shrine.y) < 1) continue;
      const sx = toMapX(shrine.x);
      const sy = toMapY(shrine.y);
      ctx.fillStyle = '#5cd8ff';
      ctx.beginPath();
      ctx.moveTo(sx, sy - 4.5);
      ctx.lineTo(sx + 4.5, sy);
      ctx.lineTo(sx, sy + 4.5);
      ctx.lineTo(sx - 4.5, sy);
      ctx.closePath();
      ctx.fill();
    }

    for (const chest of state.chests) {
      if (chest.opened) continue;
      if (getFogStateAtWorld(state.world, chest.x, chest.y) < 1) continue;
      const cx = toMapX(chest.x);
      const cy = toMapY(chest.y);
      ctx.fillStyle = chest.isRare ? '#ffd75e' : '#c9985a';
      ctx.fillRect(cx - 3.2, cy - 3.2, 6.4, 6.4);
    }

    // 4. Descent Portal
    if (state.portal && state.portal.active) {
      const px = toMapX(state.portal.x);
      const py = toMapY(state.portal.y);
      ctx.strokeStyle = '#c580ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, 6, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 5. Visible Enemies & Elites
    for (const enemy of state.enemies) {
      if (getFogStateAtWorld(state.world, enemy.x, enemy.y) < 2 && !enemy.bossAwakened) continue;
      const ex = toMapX(enemy.x);
      const ey = toMapY(enemy.y);
      ctx.fillStyle = enemy.isBoss ? '#ff3824' : enemy.isElite ? '#ffd64d' : '#e05252';
      ctx.beginPath();
      ctx.arc(ex, ey, enemy.isBoss ? 5.5 : enemy.isElite ? 3.8 : 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // 6. Player directional arrow
    const plx = toMapX(state.player.x);
    const ply = toMapY(state.player.y);
    ctx.save();
    ctx.translate(plx, ply);
    ctx.rotate(state.player.facing);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#18141c';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(6.5, 0);
    ctx.lineTo(-4.5, -4.5);
    ctx.lineTo(-2.2, 0);
    ctx.lineTo(-4.5, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
