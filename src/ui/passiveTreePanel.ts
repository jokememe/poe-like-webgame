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
  private focusedNodeId: string | null = null;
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
        <canvas id="passive-canvas" tabindex="0" aria-label="Passive Skill Tree — Use Arrow keys to navigate nodes, Enter to allocate, Delete to refund"></canvas>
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

  public getFocusedNodeId(): string | null {
    return this.focusedNodeId;
  }

  public focusNode(nodeId: string): void {
    const exists = PASSIVE_TREE_NODES.some((n) => n.id === nodeId);
    if (!exists) return;
    this.focusedNodeId = nodeId;
    this.showFocusedNodeTooltip();
    this.draw();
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
      if (this.tooltip.isPointerInside()) return;

      const node = this.hitTestNode(e.clientX, e.clientY);
      const prevHovered = this.hoveredNodeId;
      this.hoveredNodeId = node?.id ?? null;
      if (node && this.latestState) {
        this.tooltip.showPassiveNode(
          node,
          this.getNodeStatusLabel(node),
          e.clientX,
          e.clientY,
          this.canvas
        );
      } else if (prevHovered !== null && document.activeElement !== this.canvas) {
        this.tooltip.scheduleHide();
      }
      this.draw();
    });

    this.canvas.addEventListener('focus', () => {
      if (!this.open) return;
      if (!this.focusedNodeId) {
        this.focusedNodeId = PASSIVE_TREE_NODES[0]?.id ?? null;
      }
      this.showFocusedNodeTooltip();
      this.draw();
    });

    this.canvas.addEventListener('blur', () => {
      this.tooltip.hideIfNotHovered();
      this.draw();
    });

    this.canvas.addEventListener('keydown', (e) => {
      if (!this.open) return;
      if (!this.focusedNodeId) {
        this.focusedNodeId = PASSIVE_TREE_NODES[0]?.id ?? null;
      }
      const current = PASSIVE_TREE_NODES.find((n) => n.id === this.focusedNodeId);
      if (!current) return;

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        e.stopPropagation();
        const dirX = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        const dirY = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
        const next = this.findNodeInDirection(current, dirX, dirY);
        if (next) {
          this.focusedNodeId = next.id;
          this.showFocusedNodeTooltip();
          this.draw();
        }
        return;
      }

      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        this.callbacks.onAllocate(current.id);
        this.showFocusedNodeTooltip();
        this.draw();
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        e.stopPropagation();
        this.callbacks.onRefund(current.id);
        this.showFocusedNodeTooltip();
        this.draw();
      }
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

  private getNodeStatusLabel(node: PassiveNode): string {
    if (!this.latestState) return '';
    const alloc = this.latestState.player.allocatedPassives;
    const pts = this.latestState.player.passivePoints;
    if (alloc.includes(node.id)) {
      return canRefundNode(node.id, alloc)
        ? 'Allocated · Right-click / Del to refund'
        : 'Allocated (Origin / Required Path)';
    }
    if (canAllocateNode(node.id, alloc, pts)) {
      return 'Available · Left-click / Enter to allocate (1 Point)';
    }
    if (pts <= 0) {
      return 'No unspent Passive Points';
    }
    return 'Connect an adjacent node first';
  }

  private getNodeScreenPos(node: PassiveNode): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const cx = rect.width / 2 + this.panX;
    const cy = rect.height / 2 + this.panY;
    return {
      x: rect.left + cx + node.x * this.zoom,
      y: rect.top + cy + node.y * this.zoom,
    };
  }

  private showFocusedNodeTooltip(): void {
    if (!this.open || !this.focusedNodeId || !this.latestState) return;
    const node = PASSIVE_TREE_NODES.find((n) => n.id === this.focusedNodeId);
    if (!node) return;
    const pos = this.getNodeScreenPos(node);
    this.tooltip.showPassiveNode(
      node,
      this.getNodeStatusLabel(node),
      pos.x,
      pos.y,
      this.canvas
    );
  }

  private findNodeInDirection(
    current: PassiveNode,
    dirX: number,
    dirY: number
  ): PassiveNode | null {
    let best: PassiveNode | null = null;
    let bestScore = Infinity;

    for (const candidate of PASSIVE_TREE_NODES) {
      if (candidate.id === current.id) continue;
      const dx = candidate.x - current.x;
      const dy = candidate.y - current.y;
      const proj = dx * dirX + dy * dirY;
      if (proj <= 10) continue;
      const perp = Math.abs(dx * -dirY + dy * dirX);
      const isNeighbor = current.neighbors.includes(candidate.id);
      const score = proj + perp * 1.6 - (isNeighbor ? 40 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = candidate;
      }
    }
    return best;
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
      const sx = ((i * 7919) % 1000) / 1000 * w;
      const sy = ((i * 6271 + 313) % 1000) / 1000 * h;
      const r = 0.7 + (i % 3) * 0.45;
      const twinkle = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(now * (1.2 + (i % 5) * 0.35) + i));
      ctx.fillStyle = i % 7 === 0 ? `rgba(242, 206, 134, ${twinkle * 0.75})` : `rgba(196, 208, 240, ${twinkle * 0.55})`;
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

    // Draw nodes with glowing halos by tier (Origin, Small, Notable, Keystone)
    for (const node of PASSIVE_TREE_NODES) {
      const r = this.nodeRadius(node);
      const isAlloc = allocated.has(node.id);
      const isAvail = canAllocateNode(node.id, state.player.allocatedPassives, pts);
      const isHovered = this.hoveredNodeId === node.id;
      const isFocused =
        this.focusedNodeId === node.id &&
        typeof document !== 'undefined' &&
        document.activeElement === this.canvas;
      const isHighlighted = isHovered || isFocused;

      const branchColor =
        node.branch === 'might'
          ? '#c94141'
          : node.branch === 'precision'
            ? '#3eb06b'
            : node.branch === 'arcana'
              ? '#4b86e8'
              : '#d9b25f';

      const haloScale =
        node.tier === 'keystone'
          ? 2.7
          : node.tier === 'origin'
            ? 2.6
            : node.tier === 'notable'
              ? 2.3
              : 1.9;
      const pulse = 0.88 + Math.sin(now * 2.6 + node.x * 0.02) * 0.12;

      if (isAlloc || isAvail || isHighlighted || node.tier === 'keystone' || node.tier === 'origin') {
        const glow = ctx.createRadialGradient(node.x, node.y, r * 0.35, node.x, node.y, r * haloScale);
        if (isAlloc) {
          glow.addColorStop(0, `rgba(255, 212, 92, ${0.52 * pulse})`);
          glow.addColorStop(0.55, 'rgba(218, 156, 46, 0.16)');
        } else if (isAvail) {
          glow.addColorStop(0, `rgba(148, 206, 255, ${0.34 * pulse})`);
          glow.addColorStop(0.6, 'rgba(92, 152, 224, 0.08)');
        } else if (isHighlighted) {
          glow.addColorStop(0, 'rgba(255, 255, 255, 0.25)');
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
      if (node.tier === 'origin' || node.tier === 'notable' || node.tier === 'keystone') {
        ctx.strokeStyle = isAlloc ? 'rgba(255, 222, 128, 0.72)' : 'rgba(116, 102, 134, 0.45)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        if (node.tier === 'keystone') {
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

      // Node core shape (diamond for keystone, octagon-feel or circle for others)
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

      if (isAlloc) {
        const nGrad = ctx.createRadialGradient(node.x - r * 0.25, node.y - r * 0.25, 2, node.x, node.y, r);
        nGrad.addColorStop(0, '#fff0c4');
        nGrad.addColorStop(0.35, branchColor);
        nGrad.addColorStop(1, '#1a121d');
        ctx.fillStyle = nGrad;
      } else {
        ctx.fillStyle = isAvail ? '#2c293c' : '#15121d';
      }
      ctx.fill();

      ctx.lineWidth = node.tier === 'keystone' || node.tier === 'origin' ? 3.2 : node.tier === 'notable' ? 2.6 : 2;
      ctx.strokeStyle = isHighlighted
        ? '#ffffff'
        : isAlloc
          ? '#ffe082'
          : isAvail
            ? '#b8c8e8'
            : '#4a4559';
      ctx.stroke();

      if (isFocused) {
        ctx.save();
        ctx.strokeStyle = '#e9c46a';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(node.x, node.y, r + 9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Inner jewel emblem
      ctx.fillStyle = isAlloc ? '#fff4d2' : isAvail ? 'rgba(200, 212, 238, 0.55)' : 'rgba(116, 108, 138, 0.35)';
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.tier === 'small' ? 3.2 : 5, 0, Math.PI * 2);
      ctx.fill();

      // Label below notable/keystone/origin nodes
      if (node.tier !== 'small' || isHighlighted) {
        ctx.font =
          node.tier === 'keystone' || node.tier === 'origin'
            ? '700 12px Georgia, "Segoe UI", serif'
            : '600 11px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(6, 5, 10, 0.88)';
        ctx.strokeText(node.name, node.x, node.y + r + 16);
        ctx.fillStyle = isAlloc ? '#ffe59c' : isHighlighted ? '#ffffff' : '#c0b8d0';
        ctx.fillText(node.name, node.x, node.y + r + 16);
      }
    }

    ctx.restore();
  }
}
