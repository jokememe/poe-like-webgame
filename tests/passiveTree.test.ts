import { describe, expect, it } from 'vitest';
import { allocatePassive, createInitialGameState, resetPassives } from '../src/game/engine';
import {
  ORIGIN_NODE_ID,
  PASSIVE_TREE_NODES,
  allocatePassiveNode,
  canAllocateNode,
  canRefundNode,
  computePassiveHoverPreview,
  isSubgraphConnected,
  refundPassiveNode,
  resetPassiveTree,
} from '../src/game/passiveTree';
import type { EquipmentMap } from '../src/game/types';
import {
  MAX_PASSIVE_ZOOM,
  MIN_PASSIVE_ZOOM,
  computeCursorAnchoredZoom,
} from '../src/ui/passiveTreePanel';

const EMPTY_EQUIPMENT: EquipmentMap = {
  weapon: null,
  armor: null,
  ring: null,
  amulet: null,
};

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

  it('resets all non-origin passives and refunds exact points', () => {
    const noop = resetPassiveTree([ORIGIN_NODE_ID], 2);
    expect(noop.changed).toBe(false);
    expect(noop.refundedCount).toBe(0);
    expect(noop.availablePoints).toBe(2);
    expect(noop.allocatedIds).toEqual([ORIGIN_NODE_ID]);

    const allocated = [ORIGIN_NODE_ID, 'might_1', 'might_3', 'might_4', 'might_keystone', 'arc_1'];
    const result = resetPassiveTree(allocated, 1);
    expect(result.changed).toBe(true);
    expect(result.refundedCount).toBe(5);
    expect(result.availablePoints).toBe(6);
    expect(result.allocatedIds).toEqual([ORIGIN_NODE_ID]);
    expect(isSubgraphConnected(result.allocatedIds)).toBe(true);
  });

  it('resets passives through engine action and recalculates player stats', () => {
    const state = createInitialGameState();
    const baseMaxLife = state.player.stats.maxLife;
    const baseAttack = state.player.stats.attackDamage;
    state.player.passivePoints = 3;

    expect(allocatePassive(state, 'might_1')).toBe(true);
    expect(allocatePassive(state, 'might_2')).toBe(true);
    expect(allocatePassive(state, 'arc_1')).toBe(true);
    expect(state.player.passivePoints).toBe(0);
    expect(state.player.stats.maxLife).toBeGreaterThan(baseMaxLife);

    expect(resetPassives(state)).toBe(true);
    expect(state.player.allocatedPassives).toEqual([ORIGIN_NODE_ID]);
    expect(state.player.passivePoints).toBe(3);
    expect(state.player.stats.maxLife).toBe(baseMaxLife);
    expect(state.player.stats.attackDamage).toBe(baseAttack);
    expect(state.player.life).toBeLessThanOrEqual(state.player.stats.maxLife);

    // Second reset is a no-op
    expect(resetPassives(state)).toBe(false);
  });

  it('simulates hover stat deltas for Keystones (including clamps) and refundable nodes', () => {
    // Resolute Fury: +38% Attack Damage, +55 Armor, -10% Crit Chance (clamped to 1% from 8%)
    const fury = computePassiveHoverPreview(1, EMPTY_EQUIPMENT, [ORIGIN_NODE_ID], 'might_keystone');
    expect(fury).not.toBeNull();
    expect(fury!.mode).toBe('allocate');
    expect(fury!.preview.attackDamage).toBeGreaterThan(fury!.current.attackDamage);
    expect(fury!.preview.armor).toBe(fury!.current.armor + 55);
    expect(fury!.preview.critChance).toBe(0.01);
    expect(fury!.preview.critChance).toBeLessThan(fury!.current.critChance);

    // Fleetfoot Phantom: +22% Move Speed, +14% Crit Chance, -25 Armor
    const phantom = computePassiveHoverPreview(1, EMPTY_EQUIPMENT, [ORIGIN_NODE_ID], 'prec_keystone');
    expect(phantom).not.toBeNull();
    expect(phantom!.preview.moveSpeed).toBeGreaterThan(phantom!.current.moveSpeed);
    expect(phantom!.preview.critChance).toBeGreaterThan(phantom!.current.critChance);
    expect(phantom!.preview.armor).toBeLessThan(phantom!.current.armor);

    // Arcane Overload: +42% Spell Damage, +30% Crit Mult, -15% Max Life
    const overload = computePassiveHoverPreview(1, EMPTY_EQUIPMENT, [ORIGIN_NODE_ID], 'arc_keystone');
    expect(overload).not.toBeNull();
    expect(overload!.preview.spellDamage).toBeGreaterThan(overload!.current.spellDamage);
    expect(overload!.preview.critMultiplier).toBeGreaterThan(overload!.current.critMultiplier);
    expect(overload!.preview.maxLife).toBeLessThan(overload!.current.maxLife);

    // Refundable allocated leaf node
    const refundPrev = computePassiveHoverPreview(
      1,
      EMPTY_EQUIPMENT,
      [ORIGIN_NODE_ID, 'might_1'],
      'might_1'
    );
    expect(refundPrev).not.toBeNull();
    expect(refundPrev!.mode).toBe('refund');
    expect(refundPrev!.preview.maxLife).toBeLessThan(refundPrev!.current.maxLife);
    expect(refundPrev!.preview.attackDamage).toBeLessThan(refundPrev!.current.attackDamage);

    // Origin / required path node cannot be refunded -> null preview
    expect(
      computePassiveHoverPreview(1, EMPTY_EQUIPMENT, [ORIGIN_NODE_ID, 'might_1', 'might_2'], 'might_1')
    ).toBeNull();
    expect(computePassiveHoverPreview(1, EMPTY_EQUIPMENT, [ORIGIN_NODE_ID], ORIGIN_NODE_ID)).toBeNull();
  });

  it('anchors scroll-wheel zoom to the cursor position without world coordinate drift', () => {
    const vw = 1000;
    const vh = 700;
    const pointerX = 215;
    const pointerY = 140;
    const startPanX = 12;
    const startPanY = -65;
    const startZoom = 0.68;

    const worldBeforeX = (pointerX - (vw / 2 + startPanX)) / startZoom;
    const worldBeforeY = (pointerY - (vh / 2 + startPanY)) / startZoom;

    const zoomedIn = computeCursorAnchoredZoom(
      pointerX,
      pointerY,
      vw,
      vh,
      startPanX,
      startPanY,
      startZoom,
      1.12
    );
    const worldAfterInX = (pointerX - (vw / 2 + zoomedIn.panX)) / zoomedIn.zoom;
    const worldAfterInY = (pointerY - (vh / 2 + zoomedIn.panY)) / zoomedIn.zoom;
    expect(worldAfterInX).toBeCloseTo(worldBeforeX, 6);
    expect(worldAfterInY).toBeCloseTo(worldBeforeY, 6);

    const zoomedOut = computeCursorAnchoredZoom(
      pointerX,
      pointerY,
      vw,
      vh,
      zoomedIn.panX,
      zoomedIn.panY,
      zoomedIn.zoom,
      1 / 1.12
    );
    const worldAfterOutX = (pointerX - (vw / 2 + zoomedOut.panX)) / zoomedOut.zoom;
    const worldAfterOutY = (pointerY - (vh / 2 + zoomedOut.panY)) / zoomedOut.zoom;
    expect(worldAfterOutX).toBeCloseTo(worldBeforeX, 6);
    expect(worldAfterOutY).toBeCloseTo(worldBeforeY, 6);

    // Clamping at max zoom preserves cursor anchor
    const clampedMax = computeCursorAnchoredZoom(
      pointerX,
      pointerY,
      vw,
      vh,
      startPanX,
      startPanY,
      MAX_PASSIVE_ZOOM,
      1.5
    );
    expect(clampedMax.zoom).toBe(MAX_PASSIVE_ZOOM);
    expect(clampedMax.panX).toBeCloseTo(startPanX, 6);
    expect(clampedMax.panY).toBeCloseTo(startPanY, 6);

    // Clamping at min zoom preserves cursor anchor
    const clampedMin = computeCursorAnchoredZoom(
      pointerX,
      pointerY,
      vw,
      vh,
      startPanX,
      startPanY,
      MIN_PASSIVE_ZOOM,
      0.5
    );
    expect(clampedMin.zoom).toBe(MIN_PASSIVE_ZOOM);
    expect(clampedMin.panX).toBeCloseTo(startPanX, 6);
    expect(clampedMin.panY).toBeCloseTo(startPanY, 6);
  });
});
