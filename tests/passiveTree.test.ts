import { describe, expect, it } from 'vitest';
import {
  ORIGIN_NODE_ID,
  PASSIVE_TREE_NODES,
  allocatePassiveNode,
  canAllocateNode,
  canRefundNode,
  isSubgraphConnected,
  refundPassiveNode,
} from '../src/game/passiveTree';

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
