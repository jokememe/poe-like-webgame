import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInitialGameState, allocatePassive, refundPassive } from '../src/game/engine';
import {
  ORIGIN_NODE_ID,
  PASSIVE_TREE_NODES,
  allocatePassiveNode,
  canAllocateNode,
  canRefundNode,
  isSubgraphConnected,
  refundPassiveNode,
} from '../src/game/passiveTree';
import {
  MIN_PASSIVE_ZOOM,
  PAN_STEP_PX,
  PASSIVE_TREE_CONTROL_LABELS,
  PassiveTreePanel,
  computePanOffset,
  findNearestNodeInDirection,
  formatPassiveNodeAriaLabel,
  getPassiveNodeHitRadiusPx,
  type PanDirection,
} from '../src/ui/passiveTreePanel';
import type { TooltipController } from '../src/ui/tooltip';

describe('Passive Skill Tree Graph & Allocation Rules', () => {
  it('ensures every node in the tree is symmetric and reachable from Origin', () => {
    const byId = new Map(PASSIVE_TREE_NODES.map((n) => [n.id, n]));
    for (const node of PASSIVE_TREE_NODES) {
      for (const nbId of node.neighbors) {
        const nb = byId.get(nbId);
        expect(nb, `Missing neighbor ${nbId} on ${node.id}`).toBeDefined();
        expect(
          nb!.neighbors.includes(node.id),
          `Edge ${node.id} -> ${nbId} must be bidirectional`
        ).toBe(true);
      }
    }

    const allIds = PASSIVE_TREE_NODES.map((n) => n.id);
    expect(isSubgraphConnected(allIds)).toBe(true);
  });

  it('only allows allocating nodes adjacent to an already-allocated node when points are available', () => {
    const start = [ORIGIN_NODE_ID];

    // Adjacent to origin
    expect(canAllocateNode('might_1', start, 1)).toBe(true);
    expect(canAllocateNode('prec_1', start, 1)).toBe(true);
    expect(canAllocateNode('arc_1', start, 1)).toBe(true);

    // Not adjacent to origin
    expect(canAllocateNode('might_2', start, 1)).toBe(false);
    expect(canAllocateNode('arc_keystone', start, 1)).toBe(false);

    // Insufficient points
    expect(canAllocateNode('might_1', start, 0)).toBe(false);

    // Allocate might_1 then might_2
    const step1 = allocatePassiveNode('might_1', start, 2);
    expect(step1.changed).toBe(true);
    expect(step1.availablePoints).toBe(1);
    expect(step1.allocatedIds).toContain('might_1');

    const step2 = allocatePassiveNode('might_2', step1.allocatedIds, step1.availablePoints);
    expect(step2.changed).toBe(true);
    expect(step2.availablePoints).toBe(0);
    expect(step2.allocatedIds).toContain('might_2');
  });

  it('prevents refunding Origin or any node that would disconnect the allocated subgraph', () => {
    const allocated = [ORIGIN_NODE_ID, 'might_1', 'might_2'];

    expect(canRefundNode(ORIGIN_NODE_ID, allocated)).toBe(false);
    // Removing might_1 would orphan might_2
    expect(canRefundNode('might_1', allocated)).toBe(false);
    // Removing leaf might_2 is valid
    expect(canRefundNode('might_2', allocated)).toBe(true);

    const refunded = refundPassiveNode('might_2', allocated, 0);
    expect(refunded.changed).toBe(true);
    expect(refunded.availablePoints).toBe(1);
    expect(refunded.allocatedIds).toEqual([ORIGIN_NODE_ID, 'might_1']);
  });
});

describe('Passive Skill Tree Accessibility & Spatial Navigation', () => {
  it('enforces at least 24px CSS hit target diameter at minimum zoom 0.45 without node overlap', () => {
    expect(PASSIVE_TREE_NODES.length).toBeGreaterThan(0);

    for (const node of PASSIVE_TREE_NODES) {
      const hitRadiusPx = getPassiveNodeHitRadiusPx(node, MIN_PASSIVE_ZOOM);
      expect(hitRadiusPx, `${node.id} hit radius at min zoom`).toBeGreaterThanOrEqual(12);
      expect(hitRadiusPx * 2, `${node.id} hit diameter at min zoom`).toBeGreaterThanOrEqual(24);
    }

    // Verify no two node hit targets overlap at minimum zoom 0.45
    for (let i = 0; i < PASSIVE_TREE_NODES.length; i++) {
      for (let j = i + 1; j < PASSIVE_TREE_NODES.length; j++) {
        const a = PASSIVE_TREE_NODES[i];
        const b = PASSIVE_TREE_NODES[j];
        const centerDistPx = Math.hypot(a.x - b.x, a.y - b.y) * MIN_PASSIVE_ZOOM;
        const minSeparationPx =
          getPassiveNodeHitRadiusPx(a, MIN_PASSIVE_ZOOM) +
          getPassiveNodeHitRadiusPx(b, MIN_PASSIVE_ZOOM);
        expect(
          centerDistPx,
          `Nodes ${a.id} and ${b.id} must not overlap at min zoom`
        ).toBeGreaterThan(minSeparationPx);
      }
    }
  });

  it('reaches all 26 passive nodes via spatial Arrow-key traversal from Origin', () => {
    const directions: PanDirection[] = ['up', 'down', 'left', 'right'];
    const visited = new Set<string>([ORIGIN_NODE_ID]);
    const queue: string[] = [ORIGIN_NODE_ID];

    while (queue.length > 0) {
      const currentId = queue.shift()!;
      for (const dir of directions) {
        const next = findNearestNodeInDirection(currentId, dir);
        if (next && !visited.has(next.id)) {
          visited.add(next.id);
          queue.push(next.id);
        }
      }
    }

    expect(visited.size).toBe(PASSIVE_TREE_NODES.length);
    for (const node of PASSIVE_TREE_NODES) {
      expect(visited.has(node.id), `Expected ${node.id} to be reachable via Arrow keys`).toBe(true);
    }

    // Sanity check intuitive directions from Origin
    expect(findNearestNodeInDirection(ORIGIN_NODE_ID, 'down')?.id).toBe('arc_1');
    expect(findNearestNodeInDirection(ORIGIN_NODE_ID, 'left')?.id).toBe('might_1');
    expect(findNearestNodeInDirection(ORIGIN_NODE_ID, 'right')?.id).toBe('prec_1');
    expect(findNearestNodeInDirection(ORIGIN_NODE_ID, 'up')?.id).toBe('hyb_might_prec');
  });

  it('formats accessible node labels with name, tier, branch, stats, and status', () => {
    const might1 = PASSIVE_TREE_NODES.find((n) => n.id === 'might_1')!;
    const origin = PASSIVE_TREE_NODES.find((n) => n.id === ORIGIN_NODE_ID)!;

    const availableLabel = formatPassiveNodeAriaLabel(might1, [ORIGIN_NODE_ID], 1);
    expect(availableLabel).toContain('Brute Strength');
    expect(availableLabel).toContain('Small');
    expect(availableLabel).toContain('Might');
    expect(availableLabel).toContain('+18 Maximum Life');
    expect(availableLabel).toContain('Available');

    const allocatedLabel = formatPassiveNodeAriaLabel(might1, [ORIGIN_NODE_ID, 'might_1'], 0);
    expect(allocatedLabel).toContain('Allocated');
    expect(allocatedLabel).toContain('Backspace or Delete');

    const originLabel = formatPassiveNodeAriaLabel(origin, [ORIGIN_NODE_ID], 0);
    expect(originLabel).toContain('Exile Origin');
    expect(originLabel).toContain('required path');

    const noPointsLabel = formatPassiveNodeAriaLabel(might1, [ORIGIN_NODE_ID], 0);
    expect(noPointsLabel).toContain('No unspent passive points');
  });

  it('shifts viewport pan offsets in all four directions without dragging', () => {
    expect(computePanOffset(0, -65, 'up')).toEqual({ panX: 0, panY: -65 + PAN_STEP_PX });
    expect(computePanOffset(0, -65, 'down')).toEqual({ panX: 0, panY: -65 - PAN_STEP_PX });
    expect(computePanOffset(0, -65, 'left')).toEqual({ panX: PAN_STEP_PX, panY: -65 });
    expect(computePanOffset(0, -65, 'right')).toEqual({ panX: -PAN_STEP_PX, panY: -65 });
  });

  it('provides descriptive accessible labels for all header and pan buttons', () => {
    for (const label of Object.values(PASSIVE_TREE_CONTROL_LABELS)) {
      expect(label.trim().length).toBeGreaterThan(8);
    }
  });
});

// Minimal DOM harness for exercising PassiveTreePanel keyboard/ARIA behavior in Node Vitest
class MockElement {
  public tagName: string;
  public id = '';
  public className = '';
  public type = '';
  public tabIndex = 0;
  public textContent = '';
  public dataset: Record<string, string> = {};
  public style: Record<string, string> = {};
  public children: MockElement[] = [];
  public parentElement: MockElement | null = null;
  public isConnected = true;
  public width = 800;
  public height = 600;
  private attrs = new Map<string, string>();
  private listeners = new Map<string, Array<(e: unknown) => void>>();

  public classList = {
    toggle: (cls: string, force?: boolean) => {
      const parts = new Set(this.className.split(/\s+/).filter(Boolean));
      const next = force !== undefined ? force : !parts.has(cls);
      if (next) parts.add(cls);
      else parts.delete(cls);
      this.className = Array.from(parts).join(' ');
    },
    contains: (cls: string) => this.className.split(/\s+/).includes(cls),
  };

  constructor(tagName: string) {
    this.tagName = tagName.toUpperCase();
  }

  public set innerHTML(html: string) {
    this.children = [];
    // Parse static tags with id/class/role/aria-* attributes needed by PassiveTreePanel
    const tagRe = /<(div|h3|span|strong|button|canvas)([^>]*)>([^<]*)/g;
    let m: RegExpExecArray | null;
    while ((m = tagRe.exec(html)) !== null) {
      const el = new MockElement(m[1]);
      const attrStr = m[2];
      el.textContent = m[3].trim();
      const attrRe = /([a-zA-Z0-9_-]+)="([^"]*)"/g;
      let a: RegExpExecArray | null;
      while ((a = attrRe.exec(attrStr)) !== null) {
        const [, k, v] = a;
        if (k === 'id') el.id = v;
        else if (k === 'class') el.className = v;
        else if (k === 'type') el.type = v;
        else el.setAttribute(k, v);
      }
      this.appendChild(el);
    }
  }

  public appendChild(child: MockElement): MockElement {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  public setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
    if (name === 'id') this.id = value;
  }

  public getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }

  public addEventListener(type: string, cb: (e: unknown) => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(cb);
    this.listeners.set(type, list);
  }

  public dispatch(type: string, event: Record<string, unknown> = {}): void {
    const payload = {
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
      target: this,
      ...event,
    };
    for (const cb of this.listeners.get(type) ?? []) {
      cb(payload);
    }
  }

  public focus(): void {
    const prev = (globalThis.document as unknown as { activeElement: MockElement | null }).activeElement;
    if (prev && prev !== this) {
      prev.dispatch('blur');
    }
    (globalThis.document as unknown as { activeElement: MockElement | null }).activeElement = this;
    this.dispatch('focus');
  }

  public contains(other: unknown): boolean {
    if (other === this) return true;
    return this.children.some((c) => c.contains(other));
  }

  public closest(selector: string): MockElement | null {
    const cls = selector.startsWith('.') ? selector.slice(1) : '';
    let cur: MockElement | null = this;
    while (cur) {
      if (cls && cur.classList.contains(cls)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  public getBoundingClientRect() {
    return { left: 40, top: 80, width: 960, height: 540, right: 1000, bottom: 620 };
  }

  public getContext(): CanvasRenderingContext2D {
    const grad = { addColorStop: vi.fn() };
    return {
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      createRadialGradient: vi.fn(() => grad),
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      rotate: vi.fn(),
      setLineDash: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      closePath: vi.fn(),
      strokeText: vi.fn(),
      fillText: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
  }

  public querySelector(selector: string): MockElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  public querySelectorAll(selector: string): MockElement[] {
    const results: MockElement[] = [];
    const visit = (node: MockElement) => {
      for (const child of node.children) {
        if (matches(child, selector)) results.push(child);
        visit(child);
      }
    };
    visit(this);
    return results;
  }
}

function matches(el: MockElement, selector: string): boolean {
  if (selector.startsWith('#')) return el.id === selector.slice(1);
  if (selector.startsWith('.')) return el.classList.contains(selector.slice(1));
  if (selector === 'button:not([disabled])') return el.tagName === 'BUTTON';
  return false;
}

describe('PassiveTreePanel DOM Overlay, Keyboard & Pan Controls', () => {
  const origDocument = globalThis.document;
  const origWindow = globalThis.window;
  const origHTMLElement = globalThis.HTMLElement;

  afterEach(() => {
    globalThis.document = origDocument;
    globalThis.window = origWindow;
    globalThis.HTMLElement = origHTMLElement;
  });

  function setupPanel() {
    const body = new MockElement('body');
    const triggerBtn = new MockElement('button');
    triggerBtn.id = 'btn-passives';
    body.appendChild(triggerBtn);
    const root = new MockElement('div');
    body.appendChild(root);

    const mockDoc = {
      body,
      activeElement: triggerBtn as MockElement | null,
      createElement: (tag: string) => new MockElement(tag),
      getElementById: (id: string) => (id === 'btn-passives' ? triggerBtn : root.querySelector(`#${id}`)),
    };
    const mockWin = {
      devicePixelRatio: 1,
      addEventListener: vi.fn(),
    };

    globalThis.document = mockDoc as unknown as Document;
    globalThis.window = mockWin as unknown as Window & typeof globalThis;
    globalThis.HTMLElement = MockElement as unknown as typeof HTMLElement;

    const state = createInitialGameState();
    state.player.passivePoints = 2;

    const tooltip = {
      showPassiveNode: vi.fn(),
      hide: vi.fn(),
    } as unknown as TooltipController;

    const panel = new PassiveTreePanel(
      root as unknown as HTMLElement,
      {
        onAllocate: (nodeId) => {
          allocatePassive(state, nodeId);
          panel.update(state);
        },
        onRefund: (nodeId) => {
          refundPassive(state, nodeId);
          panel.update(state);
        },
        onClose: () => {
          panel.setOpen(false);
        },
      },
      tooltip
    );

    return { panel, root, state, tooltip, triggerBtn, mockDoc };
  }

  it('mounts 26 accessible node buttons, dialog ARIA attributes, and labeled header/pan controls', () => {
    const { panel, root, state } = setupPanel();
    panel.setOpen(true, state);

    const modal = root.querySelector('.passive-modal')!;
    expect(modal.getAttribute('role')).toBe('dialog');
    expect(modal.getAttribute('aria-modal')).toBe('true');
    expect(modal.getAttribute('aria-labelledby')).toBe('passive-tree-title');

    const canvas = modal.querySelector('#passive-canvas')!;
    expect(canvas.getAttribute('aria-hidden')).toBe('true');

    const nodeButtons = modal.querySelectorAll('.passive-node-btn');
    expect(nodeButtons.length).toBe(PASSIVE_TREE_NODES.length);

    const tabbableNodes = nodeButtons.filter((b) => b.tabIndex === 0);
    expect(tabbableNodes.length).toBe(1);
    expect(tabbableNodes[0].dataset.nodeId).toBe(ORIGIN_NODE_ID);

    expect(modal.querySelector('#pt-zoom-in')!.getAttribute('aria-label')).toBe(
      PASSIVE_TREE_CONTROL_LABELS.zoomIn
    );
    expect(modal.querySelector('#pt-zoom-out')!.getAttribute('aria-label')).toBe(
      PASSIVE_TREE_CONTROL_LABELS.zoomOut
    );
    expect(modal.querySelector('#pt-close')!.getAttribute('aria-label')).toBe(
      PASSIVE_TREE_CONTROL_LABELS.close
    );
    expect(modal.querySelector('#pt-pan-up')!.getAttribute('aria-label')).toBe(
      PASSIVE_TREE_CONTROL_LABELS.panUp
    );
    expect(modal.querySelector('#pt-pan-down')!.getAttribute('aria-label')).toBe(
      PASSIVE_TREE_CONTROL_LABELS.panDown
    );
    expect(modal.querySelector('#pt-pan-left')!.getAttribute('aria-label')).toBe(
      PASSIVE_TREE_CONTROL_LABELS.panLeft
    );
    expect(modal.querySelector('#pt-pan-right')!.getAttribute('aria-label')).toBe(
      PASSIVE_TREE_CONTROL_LABELS.panRight
    );
  });

  it('supports keyboard Arrow/Home navigation, Enter/Space allocate, Backspace/Delete refund, live status, and focus restoration', () => {
    const { panel, root, state, tooltip, triggerBtn, mockDoc } = setupPanel();
    panel.setOpen(true, state);

    const modal = root.querySelector('.passive-modal')!;
    const liveStatus = modal.querySelector('#pt-live-status')!;
    const findNodeBtn = (id: string) =>
      modal.querySelectorAll('.passive-node-btn').find((b) => b.dataset.nodeId === id)!;

    // Initial focus on Origin shows tooltip
    expect(mockDoc.activeElement?.dataset.nodeId).toBe(ORIGIN_NODE_ID);
    expect(tooltip.showPassiveNode).toHaveBeenCalled();

    // ArrowRight moves focus to prec_1 and updates roving tabindex
    findNodeBtn(ORIGIN_NODE_ID).dispatch('keydown', { key: 'ArrowRight' });
    expect(mockDoc.activeElement?.dataset.nodeId).toBe('prec_1');
    expect(findNodeBtn('prec_1').tabIndex).toBe(0);
    expect(findNodeBtn(ORIGIN_NODE_ID).tabIndex).toBe(-1);

    // Enter allocates prec_1 and announces result in live region
    findNodeBtn('prec_1').dispatch('keydown', { key: 'Enter' });
    expect(state.player.allocatedPassives).toContain('prec_1');
    expect(state.player.passivePoints).toBe(1);
    expect(findNodeBtn('prec_1').getAttribute('aria-pressed')).toBe('true');
    expect(liveStatus.textContent).toContain('Allocated Keen Eye');

    // Per-frame update(state) preserves focus and DOM node identity
    const btnBefore = findNodeBtn('prec_1');
    panel.update(state);
    expect(findNodeBtn('prec_1')).toBe(btnBefore);
    expect(mockDoc.activeElement).toBe(btnBefore);

    // Backspace refunds prec_1 and announces result
    findNodeBtn('prec_1').dispatch('keydown', { key: 'Backspace' });
    expect(state.player.allocatedPassives).not.toContain('prec_1');
    expect(state.player.passivePoints).toBe(2);
    expect(findNodeBtn('prec_1').getAttribute('aria-pressed')).toBe('false');
    expect(liveStatus.textContent).toContain('Refunded Keen Eye');

    // Home returns focus to Origin
    findNodeBtn('prec_1').dispatch('keydown', { key: 'Home' });
    expect(mockDoc.activeElement?.dataset.nodeId).toBe(ORIGIN_NODE_ID);

    // Pan buttons shift pan offsets without dragging
    const beforePan = panel.getViewport();
    modal.querySelector('#pt-pan-left')!.dispatch('click');
    modal.querySelector('#pt-pan-up')!.dispatch('click');
    const afterPan = panel.getViewport();
    expect(afterPan.panX).toBe(beforePan.panX + PAN_STEP_PX);
    expect(afterPan.panY).toBe(beforePan.panY + PAN_STEP_PX);

    // Closing modal restores focus to trigger button
    panel.setOpen(false);
    expect(mockDoc.activeElement).toBe(triggerBtn);
  });
});
