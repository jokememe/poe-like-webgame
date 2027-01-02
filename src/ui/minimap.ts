import { getFogStateAtWorld } from '../game/dungeon';
import { SUPPORT_GEMS } from '../game/gems';
import type { GameState, GemColor } from '../game/types';

export type MinimapLootPinKind = 'rare' | 'unique' | 'gem';

export interface MinimapLootPin {
  id: string;
  kind: MinimapLootPinKind;
  x: number;
  y: number;
  color: string;
  gemColor?: GemColor;
}

export interface MinimapViewport {
  width: number;
  height: number;
  scale: number;
  offsetX: number;
  offsetY: number;
}

export const LOOT_PIN_COLORS = {
  rare: '#ffd24d',
  unique: '#ff6e24',
  gem: {
    green: '#49e082',
    blue: '#4da6ff',
    red: '#ff4d4d',
  } as Record<GemColor, string>,
} as const;

const PIN_DRAW_PRIORITY: Record<MinimapLootPinKind, number> = {
  rare: 0,
  gem: 1,
  unique: 2,
};

export function computeMinimapViewport(
  state: GameState,
  overlayMode: boolean
): MinimapViewport {
  const width = overlayMode ? 560 : 204;
  const height = overlayMode ? 440 : 162;
  const dungeon = state.world.dungeon;
  const tileSize = state.world.tileSize;

  if (overlayMode) {
    const cols = dungeon?.cols ?? 1;
    const rows = dungeon?.rows ?? 1;
    const scale = Math.min((width - 28) / cols, (height - 28) / rows);
    return {
      width,
      height,
      scale,
      offsetX: (width - cols * scale) / 2,
      offsetY: (height - rows * scale) / 2,
    };
  }

  const scale = 5.4;
  const ptx = state.player.x / tileSize;
  const pty = state.player.y / tileSize;
  return {
    width,
    height,
    scale,
    offsetX: width / 2 - ptx * scale,
    offsetY: height / 2 - pty * scale,
  };
}

export function projectWorldToMinimap(
  wx: number,
  wy: number,
  tileSize: number,
  viewport: MinimapViewport
): { x: number; y: number } {
  return {
    x: viewport.offsetX + (wx / tileSize) * viewport.scale,
    y: viewport.offsetY + (wy / tileSize) * viewport.scale,
  };
}

export function isPinInViewport(
  mx: number,
  my: number,
  viewport: MinimapViewport,
  margin = 10
): boolean {
  return (
    mx >= -margin &&
    mx <= viewport.width + margin &&
    my >= -margin &&
    my <= viewport.height + margin
  );
}

/**
 * Pure helper classifying high-value ground drops visible on the minimap.
 * Includes Rare items, Unique items, and all Support Gems on explored or visible tiles (fog >= 1).
 * Ignores Normal/Magic items and any drops on unexplored tiles (fog === 0).
 */
export function getVisibleLootPins(state: GameState): MinimapLootPin[] {
  const pins: MinimapLootPin[] = [];

  for (const drop of state.groundLoot) {
    const rarity = drop.item.rarity;
    if (rarity !== 'rare' && rarity !== 'unique') continue;
    if (getFogStateAtWorld(state.world, drop.x, drop.y) < 1) continue;

    pins.push({
      id: drop.id,
      kind: rarity,
      x: drop.x,
      y: drop.y,
      color: rarity === 'unique' ? LOOT_PIN_COLORS.unique : LOOT_PIN_COLORS.rare,
    });
  }

  for (const drop of state.groundGems) {
    if (getFogStateAtWorld(state.world, drop.x, drop.y) < 1) continue;
    const def = SUPPORT_GEMS[drop.gem.kind];
    const gemColor: GemColor = def?.color ?? 'blue';

    pins.push({
      id: drop.id,
      kind: 'gem',
      x: drop.x,
      y: drop.y,
      color: LOOT_PIN_COLORS.gem[gemColor],
      gemColor,
    });
  }

  pins.sort((a, b) => PIN_DRAW_PRIORITY[a.kind] - PIN_DRAW_PRIORITY[b.kind]);
  return pins;
}

function drawDiamondPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number
): void {
  ctx.beginPath();
  ctx.moveTo(cx, cy - radius);
  ctx.lineTo(cx + radius, cy);
  ctx.lineTo(cx, cy + radius);
  ctx.lineTo(cx - radius, cy);
  ctx.closePath();
}

function drawOctagonPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number
): void {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4 + Math.PI / 8;
    const px = cx + Math.cos(angle) * radius;
    const py = cy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawFivePointStarPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number
): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawLootPin(
  ctx: CanvasRenderingContext2D,
  pin: MinimapLootPin,
  mx: number,
  my: number,
  overlayMode: boolean
): void {
  ctx.save();
  ctx.lineJoin = 'round';

  if (pin.kind === 'rare') {
    const r = overlayMode ? 6.4 : 4.2;
    drawDiamondPath(ctx, mx, my, r);
    ctx.fillStyle = pin.color;
    ctx.fill();
    ctx.strokeStyle = '#120e16';
    ctx.lineWidth = overlayMode ? 1.4 : 1.1;
    ctx.stroke();
  } else if (pin.kind === 'gem') {
    const r = overlayMode ? 6.4 : 4.2;
    drawOctagonPath(ctx, mx, my, r);
    ctx.fillStyle = pin.color;
    ctx.fill();
    ctx.strokeStyle = '#120e16';
    ctx.lineWidth = overlayMode ? 1.4 : 1.1;
    ctx.stroke();

    // Subtle inner facet highlight
    drawOctagonPath(ctx, mx, my, r * 0.45);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.fill();
  } else {
    // Unique: glowing amber-orange 5-point star
    const outerR = overlayMode ? 8.5 : 5.6;
    const innerR = outerR * 0.45;
    if (overlayMode) {
      ctx.shadowColor = 'rgba(255, 110, 36, 0.72)';
      ctx.shadowBlur = 7;
    }
    drawFivePointStarPath(ctx, mx, my, outerR, innerR);
    ctx.fillStyle = pin.color;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#180d08';
    ctx.lineWidth = overlayMode ? 1.35 : 1.05;
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Path of Exile-style dual-mode Minimap:
 * - Compact corner minimap (default, top-right under nav buttons)
 * - Expanded translucent centered overlay map toggled via `Tab`
 */
export class MinimapView {
  private container: HTMLDivElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private headerEl: HTMLDivElement;
  private overlayMode = false;

  constructor(root: HTMLElement) {
    this.container = document.createElement('div');
    this.container.className = 'minimap-container mode-corner';
    this.container.innerHTML = `
      <div class="minimap-header">
        <span id="minimap-title">THE ASHEN CRYPT · FL 1</span>
        <span class="minimap-hint">TAB</span>
      </div>
      <canvas id="minimap-canvas"></canvas>
      <div class="minimap-legend" aria-label="Minimap loot and landmark legend">
        <span class="minimap-legend-item">
          <svg class="minimap-legend-icon" viewBox="-12 -12 24 24" aria-hidden="true">
            <polygon fill="#ff6e24" stroke="#180d08" stroke-width="1.4" points="0,-10 2.8,-3.4 9.6,-3.4 4.1,1.3 6.2,8.4 0,4.4 -6.2,8.4 -4.1,1.3 -9.6,-3.4 -2.8,-3.4"></polygon>
          </svg>
          <span>Unique</span>
        </span>
        <span class="minimap-legend-item">
          <svg class="minimap-legend-icon" viewBox="0 0 16 16" aria-hidden="true">
            <polygon fill="#ffd24d" stroke="#120e16" stroke-width="1.4" points="8,1.5 14.5,8 8,14.5 1.5,8"></polygon>
          </svg>
          <span>Rare</span>
        </span>
        <span class="minimap-legend-item">
          <svg class="minimap-legend-icon" viewBox="-10 -10 20 20" aria-hidden="true">
            <polygon fill="#49e082" stroke="#120e16" stroke-width="1.4" points="-3.6,-7.8 3.6,-7.8 7.8,-3.6 7.8,3.6 3.6,7.8 -3.6,7.8 -7.8,3.6 -7.8,-3.6"></polygon>
            <polygon fill="rgba(255,255,255,0.45)" points="-1.6,-3.5 1.6,-3.5 3.5,-1.6 3.5,1.6 1.6,3.5 -1.6,3.5 -3.5,1.6 -3.5,-1.6"></polygon>
          </svg>
          <span>Gem</span>
        </span>
        <span class="minimap-legend-item minimap-legend-extra">
          <svg class="minimap-legend-icon" viewBox="0 0 16 16" aria-hidden="true">
            <polygon fill="#5cd8ff" stroke="#120e16" stroke-width="1.1" points="8,2 14,8 8,14 2,8"></polygon>
          </svg>
          <span>Shrine</span>
        </span>
        <span class="minimap-legend-item minimap-legend-extra">
          <svg class="minimap-legend-icon" viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="8" cy="8" r="5" fill="#ff4738" stroke="#ffd699" stroke-width="1.2"></circle>
          </svg>
          <span>Boss</span>
        </span>
      </div>
    `;
    root.appendChild(this.container);

    this.headerEl = this.container.querySelector('#minimap-title')!;
    this.canvas = this.container.querySelector('#minimap-canvas')!;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize minimap 2D context');
    this.ctx = ctx;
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

    const viewport = computeMinimapViewport(state, this.overlayMode);
    const { width: targetW, height: targetH, scale, offsetX, offsetY } = viewport;

    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    this.headerEl.textContent = this.overlayMode
      ? `ASHEN CRYPT — FLOOR ${state.floor} (TAB TO COLLAPSE)`
      : `CRYPT · FLOOR ${state.floor}`;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, targetW, targetH);

    // Subtle translucent backdrop
    ctx.fillStyle = this.overlayMode ? 'rgba(9, 8, 15, 0.42)' : 'rgba(10, 9, 16, 0.78)';
    ctx.fillRect(0, 0, targetW, targetH);

    const { cols, rows, grid, fog } = dungeon;
    const tileSize = state.world.tileSize;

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

    // 6. High-value Loot Pins (Rare items, Support Gems, Unique items)
    const lootPins = getVisibleLootPins(state);
    const pinMargin = this.overlayMode ? 11 : 7;
    for (const pin of lootPins) {
      const pos = projectWorldToMinimap(pin.x, pin.y, tileSize, viewport);
      if (!isPinInViewport(pos.x, pos.y, viewport, pinMargin)) continue;
      drawLootPin(ctx, pin, pos.x, pos.y, this.overlayMode);
    }

    // 7. Player directional arrow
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
