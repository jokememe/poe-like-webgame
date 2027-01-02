import {
  ORIGIN_NODE_ID,
  PASSIVE_TREE_NODES,
  canAllocateNode,
  canRefundNode,
  computePassiveHoverPreview,
  type PassiveHoverPreview,
} from '../game/passiveTree';
import type { CharacterStats, GameState, PassiveBranch, PassiveNode } from '../game/types';
import type { TooltipController } from './tooltip';

export interface PassiveTreeCallbacks {
  onAllocate: (nodeId: string) => void;
  onRefund: (nodeId: string) => void;
  onResetTree: () => void;
  onClose: () => void;
}

export const MIN_PASSIVE_ZOOM = 0.45;
export const MAX_PASSIVE_ZOOM = 1.8;

const BRANCH_PALETTE: Record<PassiveBranch, { hex: string; rgb: [number, number, number] }> = {
  might: { hex: '#c94141', rgb: [201, 65, 65] },
  precision: { hex: '#3eb06b', rgb: [62, 176, 107] },
  arcana: { hex: '#4b86e8', rgb: [75, 134, 232] },
  origin: { hex: '#d9b25f', rgb: [217, 178, 95] },
};

function rgba(rgb: [number, number, number], alpha: number): string {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

export function computeCursorAnchoredZoom(
  pointerX: number,
  pointerY: number,
  viewportWidth: number,
  viewportHeight: number,
  panX: number,
  panY: number,
  currentZoom: number,
  factor: number,
  minZoom = MIN_PASSIVE_ZOOM,
  maxZoom = MAX_PASSIVE_ZOOM
): { zoom: number; panX: number; panY: number } {
  const nextZoom = Math.max(minZoom, Math.min(maxZoom, currentZoom * factor));
  const worldX = (pointerX - (viewportWidth / 2 + panX)) / currentZoom;
  const worldY = (pointerY - (viewportHeight / 2 + panY)) / currentZoom;
  const nextPanX = pointerX - viewportWidth / 2 - worldX * nextZoom;
  const nextPanY = pointerY - viewportHeight / 2 - worldY * nextZoom;
  return { zoom: nextZoom, panX: nextPanX, panY: nextPanY };
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export class PassiveTreePanel {
  private modalEl: HTMLDivElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private pointsEl: HTMLElement;
  private resetTreeBtn: HTMLButtonElement;
  private statsToggleBtn: HTMLButtonElement;
  private sidebarEl: HTMLElement;
  private sidebarPreviewEl: HTMLElement;
  private sidebarStatsEl: HTMLElement;
  private open = false;
  private confirmingReset = false;
  private sidebarCollapsed = false;
  private lastUiSignature = '';

  // Pan & Zoom state
  private panX = 0;
  private panY = -65;
  private zoom = 0.68;
  private dragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragMoved = false;
  private hoveredNodeId: string | null = null;
  private latestState: GameState | null = null;

  constructor(
    root: HTMLElement,
    private callbacks: PassiveTreeCallbacks,
    private tooltip: TooltipController
  ) {
    this.modalEl = document.createElement('div');
    this.modalEl.className = 'passive-modal hidden';
    this.modalEl.innerHTML = `
      <div class="passive-header">
        <div>
          <h3>Passive Skill Tree</h3>
          <span class="passive-sub">Drag to Pan · Scroll to Zoom · Left-click Allocate · Right-click Refund</span>
        </div>
        <div class="passive-controls">
          <div class="passive-points-pill">Unspent Points: <strong id="pt-points">0</strong></div>
          <button id="pt-reset-tree" class="mini-btn reset-tree-btn" type="button" disabled>Reset Tree</button>
          <button id="pt-toggle-stats" class="mini-btn stats-toggle-btn" type="button" aria-expanded="true">Stats</button>
          <button id="pt-zoom-in" class="mini-btn" type="button">+</button>
          <button id="pt-zoom-out" class="mini-btn" type="button">−</button>
          <button id="pt-reset" class="mini-btn" type="button">Center</button>
          <button id="pt-close" class="close-btn" type="button">✕</button>
        </div>
      </div>
      <div class="passive-body">
        <div class="passive-canvas-wrap">
          <canvas id="passive-canvas"></canvas>
        </div>
        <aside id="pt-stats-sidebar" class="passive-stats-sidebar" aria-label="Character Stats">
          <div class="passive-sidebar-header">
            <span class="passive-sidebar-title">Character Stats</span>
            <button id="pt-sidebar-close" class="mini-btn passive-sidebar-close" type="button" aria-label="Collapse Stats">✕</button>
          </div>
          <div id="pt-stats-preview-banner" class="passive-preview-banner">Hover a node to preview stats</div>
          <div id="pt-stats-list" class="passive-stats-list"></div>
        </aside>
      </div>
      <div class="passive-legend">
        <span><i class="dot dot-might"></i> Might &amp; Vitality</span>
        <span><i class="dot dot-precision"></i> Precision &amp; Swiftness</span>
        <span><i class="dot dot-arcana"></i> Arcana &amp; Mastery</span>
        <span><i class="dot dot-keystone"></i> Keystone (Major Trade-off)</span>
      </div>
    `;
    root.appendChild(this.modalEl);

    this.pointsEl = this.modalEl.querySelector('#pt-points')!;
    this.resetTreeBtn = this.modalEl.querySelector('#pt-reset-tree')!;
    this.statsToggleBtn = this.modalEl.querySelector('#pt-toggle-stats')!;
    this.sidebarEl = this.modalEl.querySelector('#pt-stats-sidebar')!;
    this.sidebarPreviewEl = this.modalEl.querySelector('#pt-stats-preview-banner')!;
    this.sidebarStatsEl = this.modalEl.querySelector('#pt-stats-list')!;
    this.canvas = this.modalEl.querySelector('#passive-canvas')!;
    const context = this.canvas.getContext('2d');
    if (!context) throw new Error('Unable to init passive tree canvas');
    this.ctx = context;

    this.modalEl.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      if (this.confirmingReset && e.target !== this.resetTreeBtn) {
        this.cancelResetConfirm();
      }
    });

    this.modalEl.querySelector('#pt-close')!.addEventListener('click', () => this.callbacks.onClose());
    this.modalEl.querySelector('#pt-zoom-in')!.addEventListener('click', () => {
      this.zoom = Math.min(MAX_PASSIVE_ZOOM, this.zoom * 1.18);
      this.draw();
    });
    this.modalEl.querySelector('#pt-zoom-out')!.addEventListener('click', () => {
      this.zoom = Math.max(MIN_PASSIVE_ZOOM, this.zoom / 1.18);
      this.draw();
    });
    this.modalEl.querySelector('#pt-reset')!.addEventListener('click', () => {
      this.panX = 0;
      this.panY = -65;
      this.zoom = 0.68;
      this.draw();
    });

    this.resetTreeBtn.addEventListener('click', () => {
      if (this.resetTreeBtn.disabled) return;
      if (!this.confirmingReset) {
        this.confirmingReset = true;
        this.syncHeaderControls();
      } else {
        this.confirmingReset = false;
        this.callbacks.onResetTree();
        this.syncHeaderControls();
      }
    });

    this.statsToggleBtn.addEventListener('click', () => {
      this.setSidebarCollapsed(!this.sidebarCollapsed);
    });
    this.modalEl.querySelector('#pt-sidebar-close')!.addEventListener('click', () => {
      this.setSidebarCollapsed(true);
    });

    this.bindCanvasEvents();
  }

  public isOpen(): boolean {
    return this.open;
  }

  public setOpen(open: boolean, state?: GameState): void {
    this.open = open;
    this.modalEl.classList.toggle('hidden', !open);
    if (!open) {
      this.hoveredNodeId = null;
      this.cancelResetConfirm();
      this.tooltip.hide();
      return;
    }
    if (state) this.latestState = state;
    this.sidebarCollapsed = window.innerWidth < 1100;
    this.applySidebarVisibility();
    this.lastUiSignature = '';
    this.updateSidebarAndControls();
    this.resizeCanvas();
    this.draw();
  }

  public update(state: GameState): void {
    this.latestState = state;
    if (!this.open) return;
    this.pointsEl.textContent = `${state.player.passivePoints}`;
    this.updateSidebarAndControls();
    this.draw();
  }

  private setSidebarCollapsed(collapsed: boolean): void {
    this.sidebarCollapsed = collapsed;
    this.applySidebarVisibility();
    if (this.open) {
      this.resizeCanvas();
      this.draw();
    }
  }

  private applySidebarVisibility(): void {
    this.sidebarEl.classList.toggle('collapsed', this.sidebarCollapsed);
    this.statsToggleBtn.setAttribute('aria-expanded', String(!this.sidebarCollapsed));
    this.statsToggleBtn.classList.toggle('active', !this.sidebarCollapsed);
  }

  private cancelResetConfirm(): void {
    if (!this.confirmingReset) return;
    this.confirmingReset = false;
    this.syncHeaderControls();
  }

  private hasResettableNodes(): boolean {
    const alloc = this.latestState?.player.allocatedPassives;
    if (!alloc) return false;
    return alloc.some((id) => id !== ORIGIN_NODE_ID);
  }

  private syncHeaderControls(): void {
    const canReset = this.hasResettableNodes();
    if (!canReset) {
      this.confirmingReset = false;
    }
    this.resetTreeBtn.disabled = !canReset;
    this.resetTreeBtn.textContent = this.confirmingReset ? 'Confirm Reset' : 'Reset Tree';
    this.resetTreeBtn.classList.toggle('confirming', this.confirmingReset);
  }

  private updateSidebarAndControls(): void {
    const state = this.latestState;
    if (!state) return;
    const { player } = state;

    const sig = JSON.stringify({
      lvl: player.level,
      pts: player.passivePoints,
      alloc: player.allocatedPassives,
      stats: player.stats,
      hover: this.hoveredNodeId,
      confirm: this.confirmingReset,
    });
    if (sig === this.lastUiSignature) return;
    this.lastUiSignature = sig;

    this.pointsEl.textContent = `${player.passivePoints}`;
    this.syncHeaderControls();

    const preview = computePassiveHoverPreview(
      player.level,
      player.equipment,
      player.allocatedPassives,
      this.hoveredNodeId
    );
    this.renderStatsSidebar(player.stats, preview);
  }

  private renderStatsSidebar(stats: CharacterStats, preview: PassiveHoverPreview | null): void {
    if (preview) {
      const sign = preview.mode === 'allocate' ? '+' : '−';
      const actionText = preview.mode === 'allocate' ? 'Preview' : 'Refund Preview';
      this.sidebarPreviewEl.className = `passive-preview-banner active mode-${preview.mode}`;
      this.sidebarPreviewEl.innerHTML = `<span class="preview-action">${actionText}:</span> <strong>${sign} ${escapeHtml(preview.node.name)}</strong>`;
    } else {
      this.sidebarPreviewEl.className = 'passive-preview-banner';
      this.sidebarPreviewEl.textContent = 'Hover a node to preview stat changes';
    }

    const curr = preview ? preview.current : stats;
    const next = preview ? preview.preview : null;

    const formatIntDelta = (cur: number, nxt: number | null): string => {
      if (nxt === null) return '';
      const diff = nxt - cur;
      if (diff === 0) return '';
      const cls = diff > 0 ? 'stat-delta-pos' : 'stat-delta-neg';
      const prefix = diff > 0 ? '+' : '';
      return `<span class="stat-arrow">→</span><span class="stat-after ${cls}">${nxt}</span><span class="stat-delta ${cls}">(${prefix}${diff})</span>`;
    };

    const formatRegenSub = (cur: number, nxt: number | null): string => {
      if (nxt === null || Math.abs(nxt - cur) < 0.05) {
        return `<div class="pt-stat-sub">(+${cur}/s regen)</div>`;
      }
      const diff = Number((nxt - cur).toFixed(1));
      const cls = diff > 0 ? 'stat-delta-pos' : 'stat-delta-neg';
      const prefix = diff > 0 ? '+' : '';
      return `<div class="pt-stat-sub">(+${cur} <span class="stat-arrow">→</span> <span class="${cls}">+${nxt}/s</span> <span class="stat-delta ${cls}">${prefix}${diff}/s</span>)</div>`;
    };

    const formatCritChanceDelta = (cur: number, nxt: number | null): string => {
      if (nxt === null) return '';
      const diffPct = Number(((nxt - cur) * 100).toFixed(1));
      if (Math.abs(diffPct) < 0.05) return '';
      const cls = diffPct > 0 ? 'stat-delta-pos' : 'stat-delta-neg';
      const prefix = diffPct > 0 ? '+' : '';
      return `<span class="stat-arrow">→</span><span class="stat-after ${cls}">${(nxt * 100).toFixed(1)}%</span><span class="stat-delta ${cls}">(${prefix}${diffPct.toFixed(1)}%)</span>`;
    };

    const formatCritMultDelta = (cur: number, nxt: number | null): string => {
      if (nxt === null) return '';
      const diffPct = Math.round((nxt - cur) * 100);
      if (diffPct === 0) return '';
      const cls = diffPct > 0 ? 'stat-delta-pos' : 'stat-delta-neg';
      const prefix = diffPct > 0 ? '+' : '';
      return `<span class="stat-arrow">→</span><span class="stat-after ${cls}">${Math.round(nxt * 100)}%</span><span class="stat-delta ${cls}">(${prefix}${diffPct}%)</span>`;
    };

    const rowStateClass = (delta: number): string =>
      delta > 0 ? ' pt-stat-row-pos' : delta < 0 ? ' pt-stat-row-neg' : '';

    const lifeDelta = next ? next.maxLife - curr.maxLife || next.lifeRegen - curr.lifeRegen : 0;
    const manaDelta = next ? next.maxMana - curr.maxMana || next.manaRegen - curr.manaRegen : 0;
    const atkDelta = next ? next.attackDamage - curr.attackDamage : 0;
    const spellDelta = next ? next.spellDamage - curr.spellDamage : 0;
    const critChanceDelta = next ? Number(((next.critChance - curr.critChance) * 100).toFixed(1)) : 0;
    const critMultDelta = next ? Math.round((next.critMultiplier - curr.critMultiplier) * 100) : 0;
    const armorDelta = next ? next.armor - curr.armor : 0;
    const speedDelta = next ? next.moveSpeed - curr.moveSpeed : 0;

    this.sidebarStatsEl.innerHTML = `
      <div class="pt-stat-row${rowStateClass(lifeDelta)}" data-stat="maxLife">
        <div class="pt-stat-top">
          <span class="stat-key">Max Life</span>
          <span class="pt-stat-values"><span class="stat-val">${curr.maxLife}</span>${formatIntDelta(curr.maxLife, next?.maxLife ?? null)}</span>
        </div>
        ${formatRegenSub(curr.lifeRegen, next?.lifeRegen ?? null)}
      </div>
      <div class="pt-stat-row${rowStateClass(manaDelta)}" data-stat="maxMana">
        <div class="pt-stat-top">
          <span class="stat-key">Max Mana</span>
          <span class="pt-stat-values"><span class="stat-val">${curr.maxMana}</span>${formatIntDelta(curr.maxMana, next?.maxMana ?? null)}</span>
        </div>
        ${formatRegenSub(curr.manaRegen, next?.manaRegen ?? null)}
      </div>
      <div class="pt-stat-row${rowStateClass(atkDelta)}" data-stat="attackDamage">
        <div class="pt-stat-top">
          <span class="stat-key">Attack Dmg</span>
          <span class="pt-stat-values"><span class="stat-val">${curr.attackDamage}</span>${formatIntDelta(curr.attackDamage, next?.attackDamage ?? null)}</span>
        </div>
      </div>
      <div class="pt-stat-row${rowStateClass(spellDelta)}" data-stat="spellDamage">
        <div class="pt-stat-top">
          <span class="stat-key">Spell Dmg</span>
          <span class="pt-stat-values"><span class="stat-val">${curr.spellDamage}</span>${formatIntDelta(curr.spellDamage, next?.spellDamage ?? null)}</span>
        </div>
      </div>
      <div class="pt-stat-row${rowStateClass(critChanceDelta)}" data-stat="critChance">
        <div class="pt-stat-top">
          <span class="stat-key">Crit Chance</span>
          <span class="pt-stat-values"><span class="stat-val">${(curr.critChance * 100).toFixed(1)}%</span>${formatCritChanceDelta(curr.critChance, next?.critChance ?? null)}</span>
        </div>
      </div>
      <div class="pt-stat-row${rowStateClass(critMultDelta)}" data-stat="critMultiplier">
        <div class="pt-stat-top">
          <span class="stat-key">Crit Mult</span>
          <span class="pt-stat-values"><span class="stat-val">${Math.round(curr.critMultiplier * 100)}%</span>${formatCritMultDelta(curr.critMultiplier, next?.critMultiplier ?? null)}</span>
        </div>
      </div>
      <div class="pt-stat-row${rowStateClass(armorDelta)}" data-stat="armor">
        <div class="pt-stat-top">
          <span class="stat-key">Armor</span>
          <span class="pt-stat-values"><span class="stat-val">${curr.armor}</span>${formatIntDelta(curr.armor, next?.armor ?? null)}</span>
        </div>
      </div>
      <div class="pt-stat-row${rowStateClass(speedDelta)}" data-stat="moveSpeed">
        <div class="pt-stat-top">
          <span class="stat-key">Move Speed</span>
          <span class="pt-stat-values"><span class="stat-val">${curr.moveSpeed}</span>${formatIntDelta(curr.moveSpeed, next?.moveSpeed ?? null)}</span>
        </div>
      </div>
    `;
  }

  private resizeCanvas(): void {
    const wrap = this.canvas.parentElement!;
    const rect = wrap.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(300, Math.floor(rect.width * dpr));
    this.canvas.height = Math.max(240, Math.floor(rect.height * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private bindCanvasEvents(): void {
    this.canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) {
        this.dragging = true;
        this.dragMoved = false;
        this.dragStartX = e.clientX;
        this.dragStartY = e.clientY;
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.open) return;
      if (this.dragging) {
        const dx = e.clientX - this.dragStartX;
        const dy = e.clientY - this.dragStartY;
        if (Math.hypot(dx, dy) > 4) this.dragMoved = true;
        this.panX += dx;
        this.panY += dy;
        this.dragStartX = e.clientX;
        this.dragStartY = e.clientY;
        this.draw();
        return;
      }
      const node = this.hitTestNode(e.clientX, e.clientY);
      const nextHovered = node?.id ?? null;
      if (nextHovered !== this.hoveredNodeId) {
        this.hoveredNodeId = nextHovered;
        this.updateSidebarAndControls();
      }
      if (node && this.latestState) {
        const alloc = this.latestState.player.allocatedPassives;
        const pts = this.latestState.player.passivePoints;
        let status = 'Connect an adjacent node first';
        if (alloc.includes(node.id)) {
          status = canRefundNode(node.id, alloc)
            ? 'Allocated · Right-click to refund'
            : 'Allocated (Origin / Required Path)';
        } else if (canAllocateNode(node.id, alloc, pts)) {
          status = 'Available · Left-click to allocate (1 Point)';
        } else if (pts <= 0) {
          status = 'No unspent Passive Points';
        }
        this.tooltip.showPassiveNode(node, status, e.clientX, e.clientY);
      } else {
        this.tooltip.hide();
      }
      this.draw();
    });

    window.addEventListener('mouseup', (e) => {
      if (!this.open) return;
      if (this.dragging && e.button === 0) {
        this.dragging = false;
        if (!this.dragMoved) {
          const node = this.hitTestNode(e.clientX, e.clientY);
          if (node) {
            this.cancelResetConfirm();
            this.callbacks.onAllocate(node.id);
            this.draw();
          }
        }
      }
    });

    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!this.open) return;
      const node = this.hitTestNode(e.clientX, e.clientY);
      if (node) {
        this.cancelResetConfirm();
        this.callbacks.onRefund(node.id);
        this.draw();
      }
    });

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const rect = this.canvas.getBoundingClientRect();
        const pointerX = e.clientX - rect.left;
        const pointerY = e.clientY - rect.top;
        const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
        const next = computeCursorAnchoredZoom(
          pointerX,
          pointerY,
          rect.width,
          rect.height,
          this.panX,
          this.panY,
          this.zoom,
          factor
        );
        this.zoom = next.zoom;
        this.panX = next.panX;
        this.panY = next.panY;
        this.draw();
      },
      { passive: false }
    );

    window.addEventListener('resize', () => {
      if (this.open) {
        if (window.innerWidth >= 1100 && this.sidebarCollapsed) {
          this.sidebarCollapsed = false;
          this.applySidebarVisibility();
        }
        this.resizeCanvas();
        this.draw();
      }
    });
  }

  private nodeRadius(node: PassiveNode): number {
    if (node.tier === 'origin') return 26;
    if (node.tier === 'keystone') return 24;
    if (node.tier === 'notable') return 20;
    return 14;
  }

  private hitTestNode(clientX: number, clientY: number): PassiveNode | null {
    const rect = this.canvas.getBoundingClientRect();
    if (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    ) {
      return null;
    }
    const cx = rect.width / 2 + this.panX;
    const cy = rect.height / 2 + this.panY;
    const mx = (clientX - rect.left - cx) / this.zoom;
    const my = (clientY - rect.top - cy) / this.zoom;

    for (const node of PASSIVE_TREE_NODES) {
      const r = this.nodeRadius(node) + 6;
      if (Math.hypot(mx - node.x, my - node.y) <= r) {
        return node;
      }
    }
    return null;
  }

  private draw(): void {
    const state = this.latestState;
    if (!state) return;

    const rect = this.canvas.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    const ctx = this.ctx;
    const now = performance.now() / 1000;

    ctx.clearRect(0, 0, w, h);

    // Ornate dark obsidian stone & cosmic starfield backdrop
    const bg = ctx.createRadialGradient(w / 2, h / 2, 30, w / 2, h / 2, Math.max(w, h) * 0.72);
    bg.addColorStop(0, '#1e182b');
    bg.addColorStop(0.55, '#110d19');
    bg.addColorStop(1, '#07050b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle twinkling deterministic starfield
    for (let i = 0; i < 90; i++) {
      const sx = (((i * 7919) % 1000) / 1000) * w;
      const sy = (((i * 6271 + 313) % 1000) / 1000) * h;
      const r = 0.7 + (i % 3) * 0.45;
      const twinkle = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(now * (1.2 + (i % 5) * 0.35) + i));
      ctx.fillStyle =
        i % 7 === 0
          ? `rgba(242, 206, 134, ${twinkle * 0.75})`
          : `rgba(196, 208, 240, ${twinkle * 0.55})`;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const allocated = new Set(state.player.allocatedPassives);
    const pts = state.player.passivePoints;

    ctx.save();
    ctx.translate(w / 2 + this.panX, h / 2 + this.panY);
    ctx.scale(this.zoom, this.zoom);

    // Ornate astrolabe constellation rings & radial compass lines
    for (const [idx, r] of [140, 270, 400, 520].entries()) {
      ctx.save();
      ctx.rotate(now * (idx % 2 === 0 ? 0.02 : -0.015));
      ctx.strokeStyle = idx === 0 ? 'rgba(204, 168, 98, 0.14)' : 'rgba(166, 138, 92, 0.08)';
      ctx.lineWidth = idx === 0 ? 1.8 : 1.2;
      if (idx === 1 || idx === 3) ctx.setLineDash([8, 12]);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
    ctx.strokeStyle = 'rgba(164, 134, 86, 0.05)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 60, Math.sin(a) * 60);
      ctx.lineTo(Math.cos(a) * 520, Math.sin(a) * 520);
      ctx.stroke();
    }

    // Draw edges (deduplicated) + animated energy pulse along allocated connections
    const drawnEdges = new Set<string>();
    const nodeMap = new Map(PASSIVE_TREE_NODES.map((n) => [n.id, n]));

    for (const node of PASSIVE_TREE_NODES) {
      for (const nbId of node.neighbors) {
        const edgeKey = [node.id, nbId].sort().join('--');
        if (drawnEdges.has(edgeKey)) continue;
        drawnEdges.add(edgeKey);
        const nb = nodeMap.get(nbId);
        if (!nb) continue;

        const bothAlloc = allocated.has(node.id) && allocated.has(nb.id);
        const oneAlloc = allocated.has(node.id) || allocated.has(nb.id);

        if (bothAlloc) {
          // Outer golden glow
          ctx.beginPath();
          ctx.moveTo(node.x, node.y);
          ctx.lineTo(nb.x, nb.y);
          ctx.strokeStyle = 'rgba(255, 200, 74, 0.28)';
          ctx.lineWidth = 9;
          ctx.lineCap = 'round';
          ctx.stroke();

          // Core gilded conduit
          ctx.beginPath();
          ctx.moveTo(node.x, node.y);
          ctx.lineTo(nb.x, nb.y);
          ctx.strokeStyle = '#f2c157';
          ctx.lineWidth = 3.6;
          ctx.stroke();

          // Animated energy pulse orb flowing along allocated connection
          const pulseT = (now * 0.55 + (Math.abs(node.x + nb.y) % 100) * 0.01) % 1;
          const px = node.x + (nb.x - node.x) * pulseT;
          const py = node.y + (nb.y - node.y) * pulseT;
          const pGlow = ctx.createRadialGradient(px, py, 0.5, px, py, 10);
          pGlow.addColorStop(0, 'rgba(255, 250, 220, 0.95)');
          pGlow.addColorStop(0.45, 'rgba(255, 206, 86, 0.65)');
          pGlow.addColorStop(1, 'rgba(255, 180, 40, 0)');
          ctx.fillStyle = pGlow;
          ctx.beginPath();
          ctx.arc(px, py, 10, 0, Math.PI * 2);
          ctx.fill();
        } else if (oneAlloc && pts > 0) {
          ctx.beginPath();
          ctx.moveTo(node.x, node.y);
          ctx.lineTo(nb.x, nb.y);
          ctx.strokeStyle = 'rgba(182, 165, 128, 0.58)';
          ctx.lineWidth = 2.6;
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(node.x, node.y);
          ctx.lineTo(nb.x, nb.y);
          ctx.strokeStyle = 'rgba(84, 78, 106, 0.42)';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
    }

    // Draw nodes with branch-tinted fills/strokes/emblems and glowing halos by tier
    for (const node of PASSIVE_TREE_NODES) {
      const r = this.nodeRadius(node);
      const isAlloc = allocated.has(node.id);
      const isAvail = canAllocateNode(node.id, state.player.allocatedPassives, pts);
      const isHovered = this.hoveredNodeId === node.id;
      const isKeystone = node.tier === 'keystone';

      const palette = BRANCH_PALETTE[node.branch] ?? BRANCH_PALETTE.origin;
      const branchColor = palette.hex;
      const branchRgb = palette.rgb;

      const haloScale =
        isKeystone
          ? 2.7
          : node.tier === 'origin'
            ? 2.6
            : node.tier === 'notable'
              ? 2.3
              : 1.9;
      const pulse = 0.88 + Math.sin(now * 2.6 + node.x * 0.02) * 0.12;

      if (isAlloc || isAvail || isHovered || isKeystone || node.tier === 'origin') {
        const glow = ctx.createRadialGradient(node.x, node.y, r * 0.35, node.x, node.y, r * haloScale);
        if (isAlloc) {
          glow.addColorStop(0, `rgba(255, 212, 92, ${0.52 * pulse})`);
          glow.addColorStop(0.55, 'rgba(218, 156, 46, 0.16)');
        } else if (isAvail) {
          glow.addColorStop(0, rgba(branchRgb, 0.42 * pulse));
          glow.addColorStop(0.6, rgba(branchRgb, 0.1));
        } else if (isHovered) {
          glow.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
          glow.addColorStop(0.6, rgba(branchRgb, 0.14));
        } else if (isKeystone) {
          glow.addColorStop(0, 'rgba(232, 188, 92, 0.22)');
          glow.addColorStop(0.6, rgba(branchRgb, 0.08));
        } else {
          glow.addColorStop(0, 'rgba(182, 152, 96, 0.16)');
        }
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(node.x, node.y, r * haloScale, 0, Math.PI * 2);
        ctx.fill();
      }

      // Outer ornate socket ring for Origin / Notable / Keystone
      if (node.tier === 'origin' || node.tier === 'notable' || isKeystone) {
        if (isAlloc) {
          ctx.strokeStyle = 'rgba(255, 222, 128, 0.78)';
        } else if (isKeystone) {
          ctx.strokeStyle = isAvail ? 'rgba(255, 218, 114, 0.78)' : 'rgba(222, 178, 86, 0.56)';
        } else {
          ctx.strokeStyle = isAvail ? rgba(branchRgb, 0.68) : rgba(branchRgb, 0.36);
        }
        ctx.lineWidth = isKeystone ? 1.7 : 1.4;
        ctx.beginPath();
        if (isKeystone) {
          const ro = r + 5;
          ctx.moveTo(node.x, node.y - ro);
          ctx.lineTo(node.x + ro, node.y);
          ctx.lineTo(node.x, node.y + ro);
          ctx.lineTo(node.x - ro, node.y);
          ctx.closePath();
        } else {
          ctx.arc(node.x, node.y, r + 4.5, 0, Math.PI * 2);
        }
        ctx.stroke();
      }

      // Node core shape (diamond for keystone, circle for others)
      ctx.beginPath();
      if (isKeystone) {
        ctx.moveTo(node.x, node.y - r);
        ctx.lineTo(node.x + r, node.y);
        ctx.lineTo(node.x, node.y + r);
        ctx.lineTo(node.x - r, node.y);
        ctx.closePath();
      } else {
        ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
      }

      if (isAlloc) {
        const nGrad = ctx.createRadialGradient(
          node.x - r * 0.25,
          node.y - r * 0.25,
          2,
          node.x,
          node.y,
          r
        );
        nGrad.addColorStop(0, '#fff0c4');
        nGrad.addColorStop(0.35, branchColor);
        nGrad.addColorStop(1, '#1a121d');
        ctx.fillStyle = nGrad;
      } else if (isAvail) {
        const aGrad = ctx.createRadialGradient(
          node.x - r * 0.2,
          node.y - r * 0.2,
          1.5,
          node.x,
          node.y,
          r
        );
        aGrad.addColorStop(0, rgba(branchRgb, 0.56));
        aGrad.addColorStop(0.55, rgba(branchRgb, 0.28));
        aGrad.addColorStop(1, '#171222');
        ctx.fillStyle = aGrad;
      } else {
        const lGrad = ctx.createRadialGradient(
          node.x - r * 0.15,
          node.y - r * 0.15,
          1,
          node.x,
          node.y,
          r
        );
        lGrad.addColorStop(0, rgba(branchRgb, 0.34));
        lGrad.addColorStop(0.6, rgba(branchRgb, 0.15));
        lGrad.addColorStop(1, '#100d18');
        ctx.fillStyle = lGrad;
      }
      ctx.fill();

      ctx.lineWidth = isKeystone || node.tier === 'origin' ? 3.2 : node.tier === 'notable' ? 2.6 : 2;
      if (isHovered) {
        ctx.strokeStyle = '#ffffff';
      } else if (isAlloc) {
        ctx.strokeStyle = '#ffe082';
      } else if (isKeystone) {
        ctx.strokeStyle = isAvail ? '#ffd974' : '#d6a94e';
      } else if (isAvail) {
        ctx.strokeStyle = rgba(branchRgb, 0.94);
      } else {
        ctx.strokeStyle = rgba(branchRgb, 0.6);
      }
      ctx.stroke();

      // Inner jewel emblem
      if (isAlloc) {
        ctx.fillStyle = '#fff4d2';
      } else if (isAvail) {
        ctx.fillStyle = rgba(branchRgb, 0.92);
      } else {
        ctx.fillStyle = rgba(branchRgb, 0.58);
      }
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.tier === 'small' ? 3.2 : 5, 0, Math.PI * 2);
      ctx.fill();

      // Label below notable/keystone/origin nodes
      if (node.tier !== 'small' || isHovered) {
        ctx.font =
          isKeystone || node.tier === 'origin'
            ? '700 12px Georgia, "Segoe UI", serif'
            : '600 11px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(6, 5, 10, 0.88)';
        ctx.strokeText(node.name, node.x, node.y + r + 16);
        ctx.fillStyle = isAlloc
          ? '#ffe59c'
          : isHovered
            ? '#ffffff'
            : isKeystone
              ? '#e8cf91'
              : '#c0b8d0';
        ctx.fillText(node.name, node.x, node.y + r + 16);
      }
    }

    ctx.restore();
  }
}
