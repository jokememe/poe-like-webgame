import { describe, expect, it } from 'vitest';
import {
  allocatePassive,
  createInitialGameState,
  resetAllPassives,
} from '../src/game/engine';
import {
  ORIGIN_NODE_ID,
  PASSIVE_TREE_NODES,
  allocatePassiveNode,
  canAllocateNode,
  canRefundNode,
  canResetPassiveTree,
  findMatchingPassiveNodeIds,
  getPassiveNode,
  isSubgraphConnected,
  matchesPassiveNodeQuery,
  refundPassiveNode,
  resetPassiveTree,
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

  it('resetPassiveTree handles empty, origin-only, single-branch, and multi-branch allocations', () => {
    // Empty allocation edge case
    expect(canResetPassiveTree([])).toBe(false);
    const emptyReset = resetPassiveTree([], 2);
    expect(emptyReset.changed).toBe(false);
    expect(emptyReset.allocatedIds).toEqual([ORIGIN_NODE_ID]);
    expect(emptyReset.availablePoints).toBe(2);

    // Origin-only allocation
    expect(canResetPassiveTree([ORIGIN_NODE_ID])).toBe(false);
    const originOnly = resetPassiveTree([ORIGIN_NODE_ID], 3);
    expect(originOnly.changed).toBe(false);
    expect(originOnly.allocatedIds).toEqual([ORIGIN_NODE_ID]);
    expect(originOnly.availablePoints).toBe(3);

    // Single-branch allocation
    const singleBranch = [ORIGIN_NODE_ID, 'might_1', 'might_2', 'might_notable_bastion'];
    expect(canResetPassiveTree(singleBranch)).toBe(true);
    const singleReset = resetPassiveTree(singleBranch, 1);
    expect(singleReset.changed).toBe(true);
    expect(singleReset.allocatedIds).toEqual([ORIGIN_NODE_ID]);
    expect(singleReset.availablePoints).toBe(4);

    // Multi-branch allocation including cross-branch highway
    const multiBranch = [
      ORIGIN_NODE_ID,
      'might_1',
      'prec_1',
      'prec_3',
      'arc_1',
      'hyb_might_prec',
    ];
    expect(canResetPassiveTree(multiBranch)).toBe(true);
    const multiReset = resetPassiveTree(multiBranch, 0);
    expect(multiReset.changed).toBe(true);
    expect(multiReset.allocatedIds).toEqual([ORIGIN_NODE_ID]);
    expect(multiReset.availablePoints).toBe(5);
  });

  it('matches passive nodes case-insensitively by name, description, branch, tier, and modifier stat', () => {
    // Empty / whitespace queries match nothing
    expect(findMatchingPassiveNodeIds('').size).toBe(0);
    expect(findMatchingPassiveNodeIds('   ').size).toBe(0);

    // Name match
    const keenEye = getPassiveNode('prec_1')!;
    expect(matchesPassiveNodeQuery(keenEye, 'KEEN')).toBe(true);
    expect(matchesPassiveNodeQuery(keenEye, 'iron skin')).toBe(false);

    // Description match
    const ironSkin = getPassiveNode('might_2')!;
    expect(matchesPassiveNodeQuery(ironSkin, 'armor')).toBe(true);

    // Branch match
    const arcanaMatches = findMatchingPassiveNodeIds('arcana');
    expect(arcanaMatches.has('arc_1')).toBe(true);
    expect(arcanaMatches.has('hyb_prec_arc')).toBe(true);
    expect(arcanaMatches.has('might_1')).toBe(false);

    // Tier match
    const keystoneMatches = findMatchingPassiveNodeIds('KEYSTONE');
    expect(keystoneMatches).toEqual(
      new Set(['might_keystone', 'prec_keystone', 'arc_keystone'])
    );

    // Modifier stat match (camelCase stat matched case-insensitively)
    const regenMatches = findMatchingPassiveNodeIds('liferegen');
    expect(regenMatches).toEqual(new Set(['might_3', 'might_notable_blood']));

    // Crit keyword highlights all nodes granting Critical Strike Chance or Multiplier
    const critMatches = findMatchingPassiveNodeIds('crit');
    for (const id of [
      'prec_1',
      'prec_3',
      'prec_4',
      'prec_notable_lethal',
      'prec_notable_wind',
      'prec_keystone',
      'arc_3',
      'arc_notable_pyro',
      'arc_keystone',
      'hyb_prec_arc',
    ]) {
      expect(critMatches.has(id), `Expected ${id} to match "crit"`).toBe(true);
    }
    expect(critMatches.has('might_1')).toBe(false);
    expect(critMatches.has(ORIGIN_NODE_ID)).toBe(false);
  });

  it('resetAllPassives refunds all non-origin passives, recalculates stats, and clamps life/mana', () => {
    const state = createInitialGameState();
    const baseMaxLife = state.player.stats.maxLife;
    const baseMaxMana = state.player.stats.maxMana;
    state.player.passivePoints = 5;

    expect(allocatePassive(state, 'might_1')).toBe(true);
    expect(allocatePassive(state, 'might_2')).toBe(true);
    expect(allocatePassive(state, 'arc_1')).toBe(true);
    expect(state.player.passivePoints).toBe(2);
    expect(state.player.stats.maxLife).toBeGreaterThan(baseMaxLife);
    expect(state.player.stats.maxMana).toBeGreaterThan(baseMaxMana);

    // Fill life and mana to boosted max before resetting
    state.player.life = state.player.stats.maxLife;
    state.player.mana = state.player.stats.maxMana;

    expect(resetAllPassives(state)).toBe(true);
    expect(state.player.allocatedPassives).toEqual([ORIGIN_NODE_ID]);
    expect(state.player.passivePoints).toBe(5);
    expect(state.player.stats.maxLife).toBe(baseMaxLife);
    expect(state.player.stats.maxMana).toBe(baseMaxMana);
    expect(state.player.life).toBeLessThanOrEqual(state.player.stats.maxLife);
    expect(state.player.mana).toBeLessThanOrEqual(state.player.stats.maxMana);

    // Second reset is a no-op
    expect(resetAllPassives(state)).toBe(false);
    expect(state.player.passivePoints).toBe(5);
  });
});
