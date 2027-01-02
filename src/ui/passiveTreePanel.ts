import {
  ORIGIN_NODE_ID,
  PASSIVE_TREE_NODES,
  canAllocateNode,
  canRefundNode,
  getPassiveNode,
} from '../game/passiveTree';
import type { GameState, PassiveNode } from '../game/types';
import type { TooltipController } from './tooltip';

export type PanDirection = 'up' | 'down' | 'left' | 'right';

export const MIN_PASSIVE_ZOOM = 0.45;
export const MAX_PASSIVE_ZOOM = 1.8;
export const MIN_NODE_HIT_RADIUS_PX = 12;
export const PAN_STEP_PX = 90;

export const PASSIVE_TREE_CONTROL_LABELS = {
  panUp: 'Pan skill tree up',
  panDown: 'Pan skill tree down',
  panLeft: 'Pan skill tree left',
  panRight: 'Pan skill tree right',
  zoomIn: 'Zoom in passive skill tree',
  zoomOut: 'Zoom out passive skill tree',
  reset: 'Center passive skill tree view',
  close: 'Close passive skill tree',
} as const;

export function getPassiveNodeRadius(node: PassiveNode): number {
  if (node.tier === 'origin') return 26;
  if (node.tier === 'keystone') return 24;
  if (node.tier === 'notable') return 20;
  return 14;
}

export function getPassiveNodeHitRadiusPx(node: PassiveNode, zoom: number): number {
  return Math.max(MIN_NODE_HIT_RADIUS_PX, (getPassiveNodeRadius(node) + 6) * zoom);
}

export function getPassiveNodeHitRadiusWorld(node: PassiveNode, zoom: number): number {
  return getPassiveNodeHitRadiusPx(node, zoom) / zoom;
}

export function computePanOffset(
  panX: number,
  panY: number,
  direction: PanDirection,
  step = PAN_STEP_PX
): { panX: number; panY: number } {
  switch (direction) {
    case 'up':
      return { panX, panY: panY + step };
    case 'down':
      return { panX, panY: panY - step };
    case 'left':
      return { panX: panX + step, panY };
    case 'right':
      return { panX: panX - step, panY };
  }
}

export function findNearestNodeInDirection(
  fromNodeId: string,
  direction: PanDirection,
  nodes: readonly PassiveNode[] = PASSIVE_TREE_NODES
): PassiveNode | null {
  const origin = nodes.find((n) => n.id === fromNodeId);
  if (!origin) return null;

  const dirX = direction === 'left' ? -1 : direction === 'right' ? 1 : 0;
  const dirY = direction === 'up' ? -1 : direction === 'down' ? 1 : 0;

  let bestInCone: PassiveNode | null = null;
  let bestInConeScore = Infinity;
  let bestFallback: PassiveNode | null = null;
  let bestFallbackScore = Infinity;

  for (const candidate of nodes) {
    if (candidate.id === fromNodeId) continue;
    const dx = candidate.x - origin.x;
    const dy = candidate.y - origin.y;
    const proj = dx * dirX + dy * dirY;
    if (proj <= 1) continue;

    const perp = Math.abs(dx * -dirY + dy * dirX);
    const dist = Math.hypot(dx, dy);
    const cosAngle = proj / dist;
    const score = proj + perp * 2.2;

    if (cosAngle >= 0.45) {
      if (score < bestInConeScore) {
        bestInConeScore = score;
        bestInCone = candidate;
      }
    }
    if (score < bestFallbackScore) {
      bestFallbackScore = score;
      bestFallback = candidate;
    }
  }

  return bestInCone ?? bestFallback;
}

export interface PassiveNodeStatusInfo {
  isAllocated: boolean;
  canAllocate: boolean;
  canRefund: boolean;
  tooltipStatus: string;
  accessibleStatus: string;
}

export function getPassiveNodeStatus(
  node: PassiveNode,
  allocatedIds: readonly string[],
  passivePoints: number
): PassiveNodeStatusInfo {
  const isAllocated = allocatedIds.includes(node.id);
  const canRefund = isAllocated && canRefundNode(node.id, allocatedIds);
  const canAllocate = !isAllocated && canAllocateNode(node.id, allocatedIds, passivePoints);

  if (isAllocated) {
    return {
      isAllocated: true,
      canAllocate: false,
      canRefund,
      tooltipStatus: canRefund
        ? 'Allocated · Right-click or Backspace/Delete to refund'
        : 'Allocated (Origin / Required Path)',
      accessibleStatus: canRefund
        ? 'Allocated. Press Backspace or Delete to refund.'
        : 'Allocated, required path.',
    };
  }

  if (canAllocate) {
    return {
      isAllocated: false,
      canAllocate: true,
      canRefund: false,
      tooltipStatus: 'Available · Click or Enter/Space to allocate (1 Point)',
      accessibleStatus: 'Available. Press Enter or Space to allocate for 1 point.',
    };
  }

  if (passivePoints <= 0) {
    return {
      isAllocated: false,
      canAllocate: false,
      canRefund: false,
      tooltipStatus: 'No unspent Passive Points',
      accessibleStatus: 'Locked. No unspent passive points.',
    };
  }

  return {
    isAllocated: false,
    canAllocate: false,
    canRefund: false,
    tooltipStatus: 'Connect an adjacent node first',
    accessibleStatus: 'Locked. Connect an adjacent node first.',
  };
}

export function formatPassiveNodeAriaLabel(
  node: PassiveNode,
  allocatedIds: readonly string[],
  passivePoints: number
): string {
  const tierLabel = node.tier.charAt(0).toUpperCase() + node.tier.slice(1);
  const branchLabel = node.branch.charAt(0).toUpperCase() + node.branch.slice(1);
  const status = getPassiveNodeStatus(node, allocatedIds, passivePoints);
  return `${node.name}, ${tierLabel} ${branchLabel} node. ${node.description}. ${status.accessibleStatus}`;
}

export interface PassiveTreeCallbacks {
  onAllocate: (nodeId: string) => void;
  onRefund: (nodeId: string) => void;
  onClose: () => void;
}

export class PassiveTreePanel {
  private modalEl: HTMLDivElement;
  private canvasWrap: HTMLElement;
  private canvas: HTMLCanvasElement;
  private nodeOverlayEl: HTMLElement;
  private liveStatusEl: HTMLElement;
  private ctx: CanvasRenderingContext2D;
  private pointsEl: HTMLElement;
  private nodeButtons = new Map<string, HTMLButtonElement>();
  private open = false;

  // Pan & Zoom state
  private panX = 0;
  private panY = -65;
  private zoom = 0.68;
  private dragging = false;
  private dragOriginX = 0;
  private dragOriginY = 0;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragMoved = false;
  private suppressNextClick = false;
  private hoveredNodeId: string | null = null;
  private focusedNodeId: string | null = null;
  private activeNodeId: string = ORIGIN_NODE_ID;
  private previouslyFocusedEl: HTMLElement | null = null;
  private latestState: GameState | null = null;

  // Dirty-check cache for DOM overlay synchronization
  private lastSyncPanX = Number.NaN;
  private lastSyncPanY = Number.NaN;
  private lastSyncZoom = Number.NaN;
  private lastSyncWidth = Number.NaN;
  private lastSyncHeight = Number.NaN;
  private lastSyncAllocatedKey = '';
  private lastSyncPoints = Number.NaN;
  private lastSyncActiveNodeId = '';

  constructor(
    root: HTMLElement,
    private callbacks: PassiveTreeCallbacks,
    private tooltip: TooltipController
  ) {
    this.modalEl = document.createElement('div');
    this.modalEl.className = 'passive-modal hidden';
    this.modalEl.setAttribute('role', 'dialog');
    this.modalEl.setAttribute('aria-modal', 'true');
    this.modalEl.setAttribute('aria-labelledby', 'passive-tree-title');
    this.modalEl.innerHTML = `
      <div class="passive-header">
        <div>
          <h3 id="passive-tree-title">Passive Skill Tree</h3>
          <span class="passive-sub">Drag or Pan buttons · Scroll or +/− Zoom · Arrows/Home Navigate · Click/Enter/Space Allocate · Right-click/Backspace/Delete Refund</span>
        </div>
        <div class="passive-controls">
          <div class="passive-points-pill">Unspent Points: <strong id="pt-points">0</strong></div>
          <div class="passive-pan-group" role="group" aria-label="Pan skill tree">
            <button id="pt-pan-left" class="mini-btn" type="button" aria-label="${PASSIVE_TREE_CONTROL_LABELS.panLeft}" title="Pan Left">←</button>
            <button id="pt-pan-up" class="mini-btn" type="button" aria-label="${PASSIVE_TREE_CONTROL_LABELS.panUp}" title="Pan Up">↑</button>
            <button id="pt-pan-down" class="mini-btn" type="button" aria-label="${PASSIVE_TREE_CONTROL_LABELS.panDown}" title="Pan Down">↓</button>
            <button id="pt-pan-right" class="mini-btn" type="button" aria-label="${PASSIVE_TREE_CONTROL_LABELS.panRight}" title="Pan Right">→</button>
          </div>
          <button id="pt-zoom-in" class="mini-btn" type="button" aria-label="${PASSIVE_TREE_CONTROL_LABELS.zoomIn}" title="Zoom In">+</button>
          <button id="pt-zoom-out" class="mini-btn" type="button" aria-label="${PASSIVE_TREE_CONTROL_LABELS.zoomOut}" title="Zoom Out">−</button>
          <button id="pt-reset" class="mini-btn" type="button" aria-label="${PASSIVE_TREE_CONTROL_LABELS.reset}" title="Reset View">Center</button>
          <button id="pt-close" class="close-btn" type="button" aria-label="${PASSIVE_TREE_CONTROL_LABELS.close}" title="Close (Esc)">✕</button>
        </div>
      </div>
      <div class="passive-canvas-wrap">
        <canvas id="passive-canvas" aria-hidden="true"></canvas>
        <div id="passive-node-overlay" class="passive-node-overlay" role="group" aria-label="Passive skill nodes"></div>
      </div>
      <div id="pt-live-status" class="sr-only" role="status" aria-live="polite" aria-atomic="true"></div>
      <div class="passive-legend">
        <span><i class="dot dot-might"></i> Might &amp; Vitality</span>
        <span><i class="dot dot-precision"></i> Precision &amp; Swiftness</span>
        <span><i class="dot dot-arcana"></i> Arcana &amp; Mastery</span>
        <span><i class="dot dot-keystone"></i> Keystone (Major Trade-off)</span>
      </div>
    `;
    root.appendChild(this.modalEl);

    this.pointsEl = this.modalEl.querySelector('#pt-points')!;
    this.canvasWrap = this.modalEl.querySelector('.passive-canvas-wrap')!;
    this.canvas = this.modalEl.querySelector('#passive-canvas')!;
    this.nodeOverlayEl = this.modalEl.querySelector('#passive-node-overlay')!;
    this.liveStatusEl = this.modalEl.querySelector('#pt-live-status')!;
    const context = this.canvas.getContext('2d');
    if (!context) throw new Error('Unable to init passive tree canvas');
    this.ctx = context;

    this.createNodeOverlayButtons();

    this.modalEl.addEventListener('mousedown', (e) => e.stopPropagation());
    this.modalEl.addEventListener('keydown', (e) => this.handleModalKeydown(e));

    this.modalEl.querySelector('#pt-close')!.addEventListener('click', () => this.callbacks.onClose());
    this.modalEl.querySelector('#pt-pan-left')!.addEventListener('click', () => this.panByDirection('left'));
    this.modalEl.querySelector('#pt-pan-up')!.addEventListener('click', () => this.panByDirection('up'));
    this.modalEl.querySelector('#pt-pan-down')!.addEventListener('click', () => this.panByDirection('down'));
    this.modalEl.querySelector('#pt-pan-right')!.addEventListener('click', () => this.panByDirection('right'));
    this.modalEl.querySelector('#pt-zoom-in')!.addEventListener('click', () => {
      this.zoom = Math.min(MAX_PASSIVE_ZOOM, this.zoom * 1.18);
      this.syncNodeOverlay();
      this.draw();
    });
    this.modalEl.querySelector('#pt-zoom-out')!.addEventListener('click', () => {
      this.zoom = Math.max(MIN_PASSIVE_ZOOM, this.zoom / 1.18);
      this.syncNodeOverlay();
      this.draw();
    });
    this.modalEl.querySelector('#pt-reset')!.addEventListener('click', () => {
      this.panX = 0;
      this.panY = -65;
      this.zoom = 0.68;
      this.syncNodeOverlay();
      this.draw();
    });

    this.bindCanvasEvents();
  }

  public isOpen(): boolean {
    return this.open;
  }

  public getViewport(): { panX: number; panY: number; zoom: number } {
    return { panX: this.panX, panY: this.panY, zoom: this.zoom };
  }

  public setOpen(open: boolean, state?: GameState): void {
    const wasOpen = this.open;
    this.open = open;
    this.modalEl.classList.toggle('hidden', !open);
    if (!open) {
      this.hoveredNodeId = null;
      this.focusedNodeId = null;
      this.dragging = false;
      this.tooltip.hide();
      if (wasOpen) {
        this.restoreFocus();
      }
      return;
    }

    if (!wasOpen) {
      const activeEl = document.activeElement;
      if (activeEl instanceof HTMLElement && !this.modalEl.contains(activeEl)) {
        this.previouslyFocusedEl = activeEl;
      }
    }

    if (state) this.latestState = state;
    if (this.latestState) {
      this.pointsEl.textContent = `${this.latestState.player.passivePoints}`;
    }
    this.resizeCanvas();
    this.syncNodeOverlay(true);
    this.draw();

    const activeBtn = this.nodeButtons.get(this.activeNodeId) ?? this.nodeButtons.get(ORIGIN_NODE_ID);
    activeBtn?.focus({ preventScroll: true });
  }

  public update(state: GameState): void {
    this.latestState = state;
    if (!this.open) return;
    const ptsText = `${state.player.passivePoints}`;
    if (this.pointsEl.textContent !== ptsText) {
      this.pointsEl.textContent = ptsText;
    }
    this.syncNodeOverlay();
    this.draw();
  }

  private restoreFocus(): void {
    const target =
      this.previouslyFocusedEl &&
      this.previouslyFocusedEl !== document.body &&
      this.previouslyFocusedEl.isConnected
        ? this.previouslyFocusedEl
        : (document.getElementById('btn-passives') as HTMLElement | null);
    this.previouslyFocusedEl = null;
    target?.focus();
  }

  private createNodeOverlayButtons(): void {
    for (const node of PASSIVE_TREE_NODES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'passive-node-btn';
      btn.dataset.nodeId = node.id;
      btn.dataset.tier = node.tier;
      btn.tabIndex = node.id === this.activeNodeId ? 0 : -1;
      btn.setAttribute('aria-pressed', node.id === ORIGIN_NODE_ID ? 'true' : 'false');
      btn.setAttribute('aria-label', formatPassiveNodeAriaLabel(node, [ORIGIN_NODE_ID], 0));

      btn.addEventListener('click', (e) => {
        if (this.suppressNextClick) {
          this.suppressNextClick = false;
          e.preventDefault();
          return;
        }
        this.allocateNodeWithFeedback(node.id);
      });

      btn.addEventListener('keydown', (e) => this.handleNodeKeydown(e, node));

      btn.addEventListener('focus', () => {
        this.focusedNodeId = node.id;
        this.setActiveNodeId(node.id);
        this.ensureNodeInView(node);
        this.showTooltipForNodeAtScreenCenter(node);
        this.draw();
      });

      btn.addEventListener('blur', () => {
        if (this.focusedNodeId === node.id) {
          this.focusedNodeId = null;
          if (!this.hoveredNodeId) {
            this.tooltip.hide();
          }
          this.draw();
        }
      });

      btn.addEventListener('mouseenter', (e) => {
        if (this.dragging) return;
        this.hoveredNodeId = node.id;
        this.showTooltipForNode(node, e.clientX, e.clientY);
        this.draw();
      });

      btn.addEventListener('mouseleave', () => {
        if (this.hoveredNodeId === node.id) {
          this.hoveredNodeId = null;
          if (this.focusedNodeId) {
            const focusedNode = getPassiveNode(this.focusedNodeId);
            if (focusedNode) this.showTooltipForNodeAtScreenCenter(focusedNode);
          } else {
            this.tooltip.hide();
          }
          this.draw();
        }
      });

      this.nodeOverlayEl.appendChild(btn);
      this.nodeButtons.set(node.id, btn);
    }
  }

  private setActiveNodeId(nodeId: string): void {
    if (this.activeNodeId === nodeId) return;
    const prevBtn = this.nodeButtons.get(this.activeNodeId);
    if (prevBtn) prevBtn.tabIndex = -1;
    this.activeNodeId = nodeId;
    const nextBtn = this.nodeButtons.get(nodeId);
    if (nextBtn) nextBtn.tabIndex = 0;
    this.lastSyncActiveNodeId = nodeId;
  }

  private focusNode(nodeId: string): void {
    this.setActiveNodeId(nodeId);
    const btn = this.nodeButtons.get(nodeId);
    btn?.focus({ preventScroll: true });
  }

  private handleModalKeydown(e: KeyboardEvent): void {
    if (!this.open || e.key !== 'Tab') return;
    const focusables = Array.from(
      this.modalEl.querySelectorAll<HTMLElement>('button:not([disabled])')
    ).filter((el) => el.tabIndex >= 0);
    if (focusables.length === 0) return;

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;

    if (e.shiftKey && active === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }

  private handleNodeKeydown(e: KeyboardEvent, node: PassiveNode): void {
    let dir: PanDirection | null = null;
    if (e.key === 'ArrowUp') dir = 'up';
    else if (e.key === 'ArrowDown') dir = 'down';
    else if (e.key === 'ArrowLeft') dir = 'left';
    else if (e.key === 'ArrowRight') dir = 'right';

    if (dir) {
      e.preventDefault();
      const next = findNearestNodeInDirection(node.id, dir);
      if (next) {
        this.focusNode(next.id);
      }
      return;
    }

    if (e.key === 'Home') {
      e.preventDefault();
      this.focusNode(ORIGIN_NODE_ID);
      return;
    }

    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this.allocateNodeWithFeedback(node.id);
      return;
    }

    if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      this.refundNodeWithFeedback(node.id);
    }
  }

  private panByDirection(direction: PanDirection): void {
    const next = computePanOffset(this.panX, this.panY, direction);
    this.panX = next.panX;
    this.panY = next.panY;
    this.syncNodeOverlay();
    this.draw();
  }

  private ensureNodeInView(node: PassiveNode): void {
    const rect = this.canvasWrap.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    if (w <= 0 || h <= 0) return;

    const screenX = w / 2 + this.panX + node.x * this.zoom;
    const screenY = h / 2 + this.panY + node.y * this.zoom;
    const margin = Math.min(72, Math.floor(Math.min(w, h) * 0.2));

    let moved = false;
    if (screenX < margin) {
      this.panX += margin - screenX;
      moved = true;
    } else if (screenX > w - margin) {
      this.panX -= screenX - (w - margin);
      moved = true;
    }

    if (screenY < margin) {
      this.panY += margin - screenY;
      moved = true;
    } else if (screenY > h - margin) {
      this.panY -= screenY - (h - margin);
      moved = true;
    }

    if (moved) {
      this.syncNodeOverlay();
    }
  }

  private announce(message: string): void {
    if (this.liveStatusEl.textContent === message) {
      this.liveStatusEl.textContent = '';
    }
    this.liveStatusEl.textContent = message;
  }

  private allocateNodeWithFeedback(nodeId: string): void {
    const node = getPassiveNode(nodeId);
    if (!node) return;
    const prevState = this.latestState;
    const wasAllocated = prevState ? prevState.player.allocatedPassives.includes(nodeId) : false;
    const hadPoints = prevState ? prevState.player.passivePoints > 0 : false;

    this.callbacks.onAllocate(nodeId);

    const nextState = this.latestState;
    if (nextState) {
      const isNowAllocated = nextState.player.allocatedPassives.includes(nodeId);
      const pts = nextState.player.passivePoints;
      if (!wasAllocated && isNowAllocated) {
        this.announce(`Allocated ${node.name}. ${pts} unspent passive ${pts === 1 ? 'point' : 'points'} remaining.`);
      } else if (wasAllocated) {
        this.announce(`${node.name} is already allocated.`);
      } else if (!hadPoints) {
        this.announce(`Cannot allocate ${node.name}. No unspent passive points.`);
      } else {
        this.announce(`Cannot allocate ${node.name}. Connect an adjacent node first.`);
      }
      this.syncNodeOverlay();
      if (this.focusedNodeId === nodeId) {
        this.showTooltipForNodeAtScreenCenter(node);
      }
    }
    this.draw();
  }

  private refundNodeWithFeedback(nodeId: string): void {
    const node = getPassiveNode(nodeId);
    if (!node) return;
    const prevState = this.latestState;
    const wasAllocated = prevState ? prevState.player.allocatedPassives.includes(nodeId) : false;

    this.callbacks.onRefund(nodeId);

    const nextState = this.latestState;
    if (nextState) {
      const isNowAllocated = nextState.player.allocatedPassives.includes(nodeId);
      const pts = nextState.player.passivePoints;
      if (wasAllocated && !isNowAllocated) {
        this.announce(`Refunded ${node.name}. ${pts} unspent passive ${pts === 1 ? 'point' : 'points'} remaining.`);
      } else if (!wasAllocated) {
        this.announce(`${node.name} is not allocated.`);
      } else {
        this.announce(`Cannot refund ${node.name}. Required by connected nodes.`);
      }
      this.syncNodeOverlay();
      if (this.focusedNodeId === nodeId) {
        this.showTooltipForNodeAtScreenCenter(node);
      }
    }
    this.draw();
  }

  private showTooltipForNode(node: PassiveNode, clientX: number, clientY: number): void {
    if (!this.latestState) return;
    const status = getPassiveNodeStatus(
      node,
      this.latestState.player.allocatedPassives,
      this.latestState.player.passivePoints
    );
    this.tooltip.showPassiveNode(node, status.tooltipStatus, clientX, clientY);
  }

  private showTooltipForNodeAtScreenCenter(node: PassiveNode): void {
    if (!this.latestState) return;
    const rect = this.canvasWrap.getBoundingClientRect();
    const clientX = rect.left + rect.width / 2 + this.panX + node.x * this.zoom;
    const clientY = rect.top + rect.height / 2 + this.panY + node.y * this.zoom;
    this.showTooltipForNode(node, clientX, clientY);
  }

  private syncNodeOverlay(force = false): void {
    const rect = this.canvasWrap.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;

    const alloc = this.latestState ? this.latestState.player.allocatedPassives : [ORIGIN_NODE_ID];
    const pts = this.latestState ? this.latestState.player.passivePoints : 0;
    const allocatedKey = alloc.join(',');

    const geometryDirty =
      force ||
      this.panX !== this.lastSyncPanX ||
      this.panY !== this.lastSyncPanY ||
      this.zoom !== this.lastSyncZoom ||
      w !== this.lastSyncWidth ||
      h !== this.lastSyncHeight;

    const stateDirty =
      force ||
      allocatedKey !== this.lastSyncAllocatedKey ||
      pts !== this.lastSyncPoints ||
      this.activeNodeId !== this.lastSyncActiveNodeId;

    if (!geometryDirty && !stateDirty) return;

    const cx = w / 2 + this.panX;
    const cy = h / 2 + this.panY;
    const allocatedSet = stateDirty ? new Set(alloc) : null;

    for (const node of PASSIVE_TREE_NODES) {
      const btn = this.nodeButtons.get(node.id);
      if (!btn) continue;

      if (geometryDirty) {
        const left = cx + node.x * this.zoom;
        const top = cy + node.y * this.zoom;
        const diameter = Math.max(MIN_NODE_HIT_RADIUS_PX * 2, Math.round(getPassiveNodeHitRadiusPx(node, this.zoom) * 2));
        btn.style.left = `${left}px`;
        btn.style.top = `${top}px`;
        btn.style.width = `${diameter}px`;
        btn.style.height = `${diameter}px`;
      }

      if (stateDirty && allocatedSet) {
        btn.tabIndex = node.id === this.activeNodeId ? 0 : -1;
        btn.setAttribute('aria-pressed', allocatedSet.has(node.id) ? 'true' : 'false');
        btn.setAttribute('aria-label', formatPassiveNodeAriaLabel(node, alloc, pts));
      }
    }

    this.lastSyncPanX = this.panX;
    this.lastSyncPanY = this.panY;
    this.lastSyncZoom = this.zoom;
    this.lastSyncWidth = w;
    this.lastSyncHeight = h;
    this.lastSyncAllocatedKey = allocatedKey;
    this.lastSyncPoints = pts;
    this.lastSyncActiveNodeId = this.activeNodeId;
  }

  private resizeCanvas(): void {
    const rect = this.canvasWrap.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(300, Math.floor(rect.width * dpr));
    this.canvas.height = Math.max(240, Math.floor(rect.height * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private bindCanvasEvents(): void {
    this.canvasWrap.addEventListener('mousedown', (e) => {
      if (e.button === 0) {
        this.dragging = true;
        this.dragMoved = false;
        this.suppressNextClick = false;
        this.dragOriginX = e.clientX;
        this.dragOriginY = e.clientY;
        this.dragStartX = e.clientX;
        this.dragStartY = e.clientY;
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.open) return;
      if (this.dragging) {
        const dx = e.clientX - this.dragStartX;
        const dy = e.clientY - this.dragStartY;
        if (Math.hypot(e.clientX - this.dragOriginX, e.clientY - this.dragOriginY) > 4) {
          this.dragMoved = true;
        }
        this.panX += dx;
        this.panY += dy;
        this.dragStartX = e.clientX;
        this.dragStartY = e.clientY;
        this.syncNodeOverlay();
        this.draw();
        return;
      }
      const node = this.hitTestNode(e.clientX, e.clientY);
      this.hoveredNodeId = node?.id ?? null;
      if (node && this.latestState) {
        this.showTooltipForNode(node, e.clientX, e.clientY);
      } else if (!this.focusedNodeId) {
        this.tooltip.hide();
      }
      this.draw();
    });

    window.addEventListener('mouseup', (e) => {
      if (!this.open) return;
      if (this.dragging && e.button === 0) {
        this.dragging = false;
        if (this.dragMoved) {
          this.suppressNextClick = true;
          setTimeout(() => {
            this.suppressNextClick = false;
          }, 0);
          return;
        }
        const target = e.target as HTMLElement | null;
        if (target?.closest?.('.passive-node-btn')) {
          return;
        }
        const node = this.hitTestNode(e.clientX, e.clientY);
        if (node) {
          this.allocateNodeWithFeedback(node.id);
        }
      }
    });

    this.canvasWrap.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!this.open) return;
      const targetBtn = (e.target as HTMLElement | null)?.closest?.('.passive-node-btn') as HTMLElement | null;
      const nodeId = targetBtn?.dataset.nodeId ?? this.hitTestNode(e.clientX, e.clientY)?.id;
      if (nodeId) {
        this.refundNodeWithFeedback(nodeId);
      }
    });

    this.canvasWrap.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
        this.zoom = Math.max(MIN_PASSIVE_ZOOM, Math.min(MAX_PASSIVE_ZOOM, this.zoom * factor));
        this.syncNodeOverlay();
        this.draw();
      },
      { passive: false }
    );

    window.addEventListener('resize', () => {
      if (this.open) {
        this.resizeCanvas();
        this.syncNodeOverlay(true);
        this.draw();
      }
    });
  }

  private hitTestNode(clientX: number, clientY: number): PassiveNode | null {
    const rect = this.canvas.getBoundingClientRect();
    const cx = rect.width / 2 + this.panX;
    const cy = rect.height / 2 + this.panY;
    const mx = (clientX - rect.left - cx) / this.zoom;
    const my = (clientY - rect.top - cy) / this.zoom;

    for (const node of PASSIVE_TREE_NODES) {
      const r = getPassiveNodeHitRadiusWorld(node, this.zoom);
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
      const r = getPassiveNodeRadius(node);
      const isAlloc = allocated.has(node.id);
      const isAvail = canAllocateNode(node.id, state.player.allocatedPassives, pts);
      const isHovered = this.hoveredNodeId === node.id;
      const isFocused = this.focusedNodeId === node.id;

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

      if (isAlloc || isAvail || isHovered || isFocused || node.tier === 'keystone' || node.tier === 'origin') {
        const glow = ctx.createRadialGradient(node.x, node.y, r * 0.35, node.x, node.y, r * haloScale);
        if (isFocused) {
          glow.addColorStop(0, 'rgba(255, 232, 148, 0.65)');
          glow.addColorStop(0.55, 'rgba(255, 210, 96, 0.24)');
        } else if (isAlloc) {
          glow.addColorStop(0, `rgba(255, 212, 92, ${0.52 * pulse})`);
          glow.addColorStop(0.55, 'rgba(218, 156, 46, 0.16)');
        } else if (isAvail) {
          glow.addColorStop(0, `rgba(148, 206, 255, ${0.34 * pulse})`);
          glow.addColorStop(0.6, 'rgba(92, 152, 224, 0.08)');
        } else if (isHovered) {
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
        ctx.strokeStyle = isFocused
          ? '#ffe082'
          : isAlloc
            ? 'rgba(255, 222, 128, 0.72)'
            : 'rgba(116, 102, 134, 0.45)';
        ctx.lineWidth = isFocused ? 2.4 : 1.4;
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

      // Two-color focus ring on canvas for keyboard focus visibility (C40/C45)
      if (isFocused) {
        const focusOffset = r + 8;
        ctx.beginPath();
        if (node.tier === 'keystone') {
          ctx.moveTo(node.x, node.y - focusOffset);
          ctx.lineTo(node.x + focusOffset, node.y);
          ctx.lineTo(node.x, node.y + focusOffset);
          ctx.lineTo(node.x - focusOffset, node.y);
          ctx.closePath();
        } else {
          ctx.arc(node.x, node.y, focusOffset, 0, Math.PI * 2);
        }
        ctx.strokeStyle = '#09070e';
        ctx.lineWidth = 6;
        ctx.stroke();
        ctx.strokeStyle = '#ffe082';
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      // Node core shape (diamond for keystone, circle for others)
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
      ctx.strokeStyle =
        isHovered || isFocused
          ? '#ffffff'
          : isAlloc
            ? '#ffe082'
            : isAvail
              ? '#b8c8e8'
              : '#4a4559';
      ctx.stroke();

      // Inner jewel emblem
      ctx.fillStyle = isAlloc ? '#fff4d2' : isAvail ? 'rgba(200, 212, 238, 0.55)' : 'rgba(116, 108, 138, 0.35)';
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.tier === 'small' ? 3.2 : 5, 0, Math.PI * 2);
      ctx.fill();

      // Label below notable/keystone/origin nodes (and hovered/focused small nodes)
      if (node.tier !== 'small' || isHovered || isFocused) {
        ctx.font =
          node.tier === 'keystone' || node.tier === 'origin'
            ? '700 12px Georgia, "Segoe UI", serif'
            : '600 11px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(6, 5, 10, 0.88)';
        ctx.strokeText(node.name, node.x, node.y + r + 16);
        ctx.fillStyle = isFocused ? '#ffffff' : isAlloc ? '#ffe59c' : isHovered ? '#ffffff' : '#c0b8d0';
        ctx.fillText(node.name, node.x, node.y + r + 16);
      }
    }

    ctx.restore();
  }
}
