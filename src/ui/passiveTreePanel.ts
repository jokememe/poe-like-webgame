import {
  PASSIVE_TREE_NODES,
  canAllocateNode,
  canRefundNode,
} from '../game/passiveTree';
import type { GameState, PassiveNode } from '../game/types';
import type { TooltipController } from './tooltip';

export interface PassiveTreeCallbacks {
  onAllocate: (nodeId: string) => void;
  onRefund: (nodeId: string) => void;
  onClose: () => void;
}

export class PassiveTreePanel {
  private modalEl: HTMLDivElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private pointsEl: HTMLElement;
  private open = false;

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
          <button id="pt-zoom-in" class="mini-btn" type="button">+</button>
          <button id="pt-zoom-out" class="mini-btn" type="button">−</button>
          <button id="pt-reset" class="mini-btn" type="button">Center</button>
          <button id="pt-close" class="close-btn" type="button">✕</button>
        </div>
      </div>
      <div class="passive-canvas-wrap">
        <canvas id="passive-canvas"></canvas>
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
    this.canvas = this.modalEl.querySelector('#passive-canvas')!;
    const context = this.canvas.getContext('2d');
    if (!context) throw new Error('Unable to init passive tree canvas');
    this.ctx = context;

    this.modalEl.addEventListener('mousedown', (e) => e.stopPropagation());
    this.modalEl.querySelector('#pt-close')!.addEventListener('click', () => this.callbacks.onClose());
    this.modalEl.querySelector('#pt-zoom-in')!.addEventListener('click', () => {
      this.zoom = Math.min(1.8, this.zoom * 1.18);
      this.draw();
    });
    this.modalEl.querySelector('#pt-zoom-out')!.addEventListener('click', () => {
      this.zoom = Math.max(0.45, this.zoom / 1.18);
      this.draw();
    });
    this.modalEl.querySelector('#pt-reset')!.addEventListener('click', () => {
      this.panX = 0;
      this.panY = -65;
      this.zoom = 0.68;
      this.draw();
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
      this.tooltip.hide();
      return;
    }
    if (state) this.latestState = state;
    this.resizeCanvas();
    this.draw();
  }

  public update(state: GameState): void {
    this.latestState = state;
    if (!this.open) return;
    this.pointsEl.textContent = `${state.player.passivePoints}`;
    this.draw();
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
      this.hoveredNodeId = node?.id ?? null;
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
        this.callbacks.onRefund(node.id);
        this.draw();
      }
    });

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
        this.zoom = Math.max(0.45, Math.min(1.8, this.zoom * factor));
        this.draw();
      },
      { passive: false }
    );

    window.addEventListener('resize', () => {
      if (this.open) {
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

    ctx.clearRect(0, 0, w, h);

    // Starry obsidian parchment backdrop
    const bg = ctx.createRadialGradient(w / 2, h / 2, 40, w / 2, h / 2, Math.max(w, h) * 0.7);
    bg.addColorStop(0, '#181421');
    bg.addColorStop(1, '#09070d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const allocated = new Set(state.player.allocatedPassives);
    const pts = state.player.passivePoints;

    ctx.save();
    ctx.translate(w / 2 + this.panX, h / 2 + this.panY);
    ctx.scale(this.zoom, this.zoom);

    // Draw subtle constellation rings
    ctx.strokeStyle = 'rgba(180, 150, 95, 0.08)';
    ctx.lineWidth = 1.5;
    for (const r of [140, 270, 400]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Draw edges (deduplicated)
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

        ctx.beginPath();
        ctx.moveTo(node.x, node.y);
        ctx.lineTo(nb.x, nb.y);
        if (bothAlloc) {
          ctx.strokeStyle = '#f2c157';
          ctx.lineWidth = 4.5;
        } else if (oneAlloc && pts > 0) {
          ctx.strokeStyle = 'rgba(182, 165, 128, 0.65)';
          ctx.lineWidth = 2.6;
        } else {
          ctx.strokeStyle = 'rgba(92, 86, 110, 0.45)';
          ctx.lineWidth = 2;
        }
        ctx.stroke();
      }
    }

    // Draw nodes
    for (const node of PASSIVE_TREE_NODES) {
      const r = this.nodeRadius(node);
      const isAlloc = allocated.has(node.id);
      const isAvail = canAllocateNode(node.id, state.player.allocatedPassives, pts);
      const isHovered = this.hoveredNodeId === node.id;

      // Branch accent colors
      const branchColor =
        node.branch === 'might'
          ? '#c94141'
          : node.branch === 'precision'
            ? '#3eb06b'
            : node.branch === 'arcana'
              ? '#4b86e8'
              : '#d9b25f';

      if (isAlloc || isAvail || isHovered) {
        const glow = ctx.createRadialGradient(node.x, node.y, r * 0.4, node.x, node.y, r * 2.1);
        glow.addColorStop(
          0,
          isAlloc ? 'rgba(255, 206, 86, 0.45)' : isAvail ? 'rgba(155, 210, 255, 0.28)' : 'rgba(255,255,255,0.2)'
        );
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(node.x, node.y, r * 2.1, 0, Math.PI * 2);
        ctx.fill();
      }

      // Node shape (diamond for keystone, circle for others)
      ctx.beginPath();
      if (node.tier === 'keystone') {
        ctx.moveTo(node.x, node.y - r);
        ctx.lineTo(node.x + r, node.y);
        ctx.lineTo(node.x, node.y + r);
        ctx.lineTo(node.x - r, node.y);
        ctx.closePath();
      } else {
        ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
      }

      ctx.fillStyle = isAlloc ? branchColor : isAvail ? '#2c2938' : '#17141f';
      ctx.fill();

      ctx.lineWidth = node.tier === 'keystone' || node.tier === 'notable' ? 3 : 2;
      ctx.strokeStyle = isHovered
        ? '#ffffff'
        : isAlloc
          ? '#ffe082'
          : isAvail
            ? '#b8c4e0'
            : '#4a4559';
      ctx.stroke();

      // Label below notable/keystone/origin nodes
      if (node.tier !== 'small' || isHovered) {
        ctx.font =
          node.tier === 'keystone'
            ? '700 12px "Segoe UI", system-ui, sans-serif'
            : '600 11px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = isAlloc ? '#ffe59c' : isHovered ? '#ffffff' : '#b7b2c7';
        ctx.fillText(node.name, node.x, node.y + r + 15);
      }
    }

    ctx.restore();
  }
}
