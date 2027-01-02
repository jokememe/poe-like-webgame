import { computeCharacterStats } from './stats';
import type { CharacterStats, EquipmentMap, PassiveNode } from './types';

export const ORIGIN_NODE_ID = 'origin';

/**
 * Connected Passive Skill Tree radiating from the central Origin node
 * into 3 classic ARPG branches:
 * - Top / Left: Might & Vitality (Crimson)
 * - Right: Precision & Swiftness (Emerald)
 * - Bottom: Arcana & Mastery (Sapphire)
 * Cross-branch highway nodes connect branches for hybrid builds.
 */
export const PASSIVE_TREE_NODES: PassiveNode[] = [
  {
    id: ORIGIN_NODE_ID,
    name: 'Exile Origin',
    tier: 'origin',
    branch: 'origin',
    x: 0,
    y: 0,
    description: 'The beginning of your path through the Ashen Crypt.',
    modifiers: [],
    neighbors: ['might_1', 'prec_1', 'arc_1'],
  },

  // === MIGHT & VITALITY BRANCH (Upper-Left) ===
  {
    id: 'might_1',
    name: 'Brute Strength',
    tier: 'small',
    branch: 'might',
    x: -115,
    y: -75,
    description: '+18 Maximum Life, +4 Attack Damage',
    modifiers: [
      { stat: 'maxLife', type: 'flat', value: 18 },
      { stat: 'attackDamage', type: 'flat', value: 4 },
    ],
    neighbors: [ORIGIN_NODE_ID, 'might_2', 'might_3', 'hyb_might_prec'],
  },
  {
    id: 'might_2',
    name: 'Iron Skin',
    tier: 'small',
    branch: 'might',
    x: -230,
    y: -45,
    description: '+28 Armor, +15 Maximum Life',
    modifiers: [
      { stat: 'armor', type: 'flat', value: 28 },
      { stat: 'maxLife', type: 'flat', value: 15 },
    ],
    neighbors: ['might_1', 'might_notable_bastion', 'hyb_might_arc'],
  },
  {
    id: 'might_3',
    name: 'Heavy Cleave',
    tier: 'small',
    branch: 'might',
    x: -185,
    y: -175,
    description: '+12% Attack Damage, +1.2 Life Regen/s',
    modifiers: [
      { stat: 'attackDamage', type: 'percent', value: 0.12 },
      { stat: 'lifeRegen', type: 'flat', value: 1.2 },
    ],
    neighbors: ['might_1', 'might_notable_blood', 'might_4'],
  },
  {
    id: 'might_4',
    name: 'Titan Blood',
    tier: 'small',
    branch: 'might',
    x: -310,
    y: -220,
    description: '+12% Maximum Life',
    modifiers: [{ stat: 'maxLife', type: 'percent', value: 0.12 }],
    neighbors: ['might_3', 'might_notable_blood', 'might_keystone'],
  },
  {
    id: 'might_notable_blood',
    name: 'Bloodforged',
    tier: 'notable',
    branch: 'might',
    x: -295,
    y: -120,
    description: '+42 Maximum Life, +15% Attack Damage, +2.5 Life Regen/s',
    modifiers: [
      { stat: 'maxLife', type: 'flat', value: 42 },
      { stat: 'attackDamage', type: 'percent', value: 0.15 },
      { stat: 'lifeRegen', type: 'flat', value: 2.5 },
    ],
    neighbors: ['might_3', 'might_4', 'might_notable_bastion'],
  },
  {
    id: 'might_notable_bastion',
    name: 'Iron Bastion',
    tier: 'notable',
    branch: 'might',
    x: -345,
    y: -10,
    description: '+65 Armor, +10% Maximum Life',
    modifiers: [
      { stat: 'armor', type: 'flat', value: 65 },
      { stat: 'maxLife', type: 'percent', value: 0.1 },
    ],
    neighbors: ['might_2', 'might_notable_blood'],
  },
  {
    id: 'might_keystone',
    name: 'Resolute Fury',
    tier: 'keystone',
    branch: 'might',
    x: -420,
    y: -255,
    description: 'Keystone: +38% Attack Damage, +55 Armor, -10% Critical Strike Chance',
    modifiers: [
      { stat: 'attackDamage', type: 'percent', value: 0.38 },
      { stat: 'armor', type: 'flat', value: 55 },
      { stat: 'critChance', type: 'flat', value: -0.1 },
    ],
    neighbors: ['might_4'],
  },

  // === PRECISION & SWIFTNESS BRANCH (Upper-Right) ===
  {
    id: 'prec_1',
    name: 'Keen Eye',
    tier: 'small',
    branch: 'precision',
    x: 115,
    y: -75,
    description: '+5% Crit Chance, +5% Movement Speed',
    modifiers: [
      { stat: 'critChance', type: 'flat', value: 0.05 },
      { stat: 'moveSpeed', type: 'percent', value: 0.05 },
    ],
    neighbors: [ORIGIN_NODE_ID, 'prec_2', 'prec_3', 'hyb_might_prec'],
  },
  {
    id: 'prec_2',
    name: 'Quickstep',
    tier: 'small',
    branch: 'precision',
    x: 230,
    y: -45,
    description: '+9% Movement Speed, +3 Attack Damage',
    modifiers: [
      { stat: 'moveSpeed', type: 'percent', value: 0.09 },
      { stat: 'attackDamage', type: 'flat', value: 3 },
    ],
    neighbors: ['prec_1', 'prec_notable_wind', 'hyb_prec_arc'],
  },
  {
    id: 'prec_3',
    name: 'Heartseeker',
    tier: 'small',
    branch: 'precision',
    x: 185,
    y: -175,
    description: '+6% Crit Chance, +18% Crit Multiplier',
    modifiers: [
      { stat: 'critChance', type: 'flat', value: 0.06 },
      { stat: 'critMultiplier', type: 'flat', value: 0.18 },
    ],
    neighbors: ['prec_1', 'prec_notable_lethal', 'prec_4'],
  },
  {
    id: 'prec_4',
    name: 'Assassin Tempo',
    tier: 'small',
    branch: 'precision',
    x: 310,
    y: -220,
    description: '+8% Attack Damage, +8% Spell Damage, +5% Crit Chance',
    modifiers: [
      { stat: 'attackDamage', type: 'percent', value: 0.08 },
      { stat: 'spellDamage', type: 'percent', value: 0.08 },
      { stat: 'critChance', type: 'flat', value: 0.05 },
    ],
    neighbors: ['prec_3', 'prec_notable_lethal', 'prec_keystone'],
  },
  {
    id: 'prec_notable_lethal',
    name: 'Lethal Precision',
    tier: 'notable',
    branch: 'precision',
    x: 295,
    y: -120,
    description: '+10% Crit Chance, +35% Crit Multiplier',
    modifiers: [
      { stat: 'critChance', type: 'flat', value: 0.1 },
      { stat: 'critMultiplier', type: 'flat', value: 0.35 },
    ],
    neighbors: ['prec_3', 'prec_4', 'prec_notable_wind'],
  },
  {
    id: 'prec_notable_wind',
    name: 'Shadowstride',
    tier: 'notable',
    branch: 'precision',
    x: 345,
    y: -10,
    description: '+14% Movement Speed, +20 Maximum Life, +5% Crit Chance',
    modifiers: [
      { stat: 'moveSpeed', type: 'percent', value: 0.14 },
      { stat: 'maxLife', type: 'flat', value: 20 },
      { stat: 'critChance', type: 'flat', value: 0.05 },
    ],
    neighbors: ['prec_2', 'prec_notable_lethal'],
  },
  {
    id: 'prec_keystone',
    name: 'Fleetfoot Phantom',
    tier: 'keystone',
    branch: 'precision',
    x: 420,
    y: -255,
    description: 'Keystone: +22% Movement Speed, +14% Crit Chance, -25 Armor',
    modifiers: [
      { stat: 'moveSpeed', type: 'percent', value: 0.22 },
      { stat: 'critChance', type: 'flat', value: 0.14 },
      { stat: 'armor', type: 'flat', value: -25 },
    ],
    neighbors: ['prec_4'],
  },

  // === ARCANA & MASTERY BRANCH (Bottom) ===
  {
    id: 'arc_1',
    name: 'Spark of Will',
    tier: 'small',
    branch: 'arcana',
    x: 0,
    y: 120,
    description: '+16 Maximum Mana, +5 Spell Damage',
    modifiers: [
      { stat: 'maxMana', type: 'flat', value: 16 },
      { stat: 'spellDamage', type: 'flat', value: 5 },
    ],
    neighbors: [ORIGIN_NODE_ID, 'arc_2', 'arc_3'],
  },
  {
    id: 'arc_2',
    name: 'Deep Reservoir',
    tier: 'small',
    branch: 'arcana',
    x: -110,
    y: 205,
    description: '+24 Maximum Mana, +2.2 Mana Regen/s',
    modifiers: [
      { stat: 'maxMana', type: 'flat', value: 24 },
      { stat: 'manaRegen', type: 'flat', value: 2.2 },
    ],
    neighbors: ['arc_1', 'arc_notable_well', 'hyb_might_arc'],
  },
  {
    id: 'arc_3',
    name: 'Ember Focus',
    tier: 'small',
    branch: 'arcana',
    x: 110,
    y: 205,
    description: '+14% Spell Damage, +4% Crit Chance',
    modifiers: [
      { stat: 'spellDamage', type: 'percent', value: 0.14 },
      { stat: 'critChance', type: 'flat', value: 0.04 },
    ],
    neighbors: ['arc_1', 'arc_notable_pyro', 'hyb_prec_arc'],
  },
  {
    id: 'arc_notable_well',
    name: 'Eldritch Conduit',
    tier: 'notable',
    branch: 'arcana',
    x: -95,
    y: 315,
    description: '+35 Maximum Mana, +4.5 Mana Regen/s, +10% Spell Damage',
    modifiers: [
      { stat: 'maxMana', type: 'flat', value: 35 },
      { stat: 'manaRegen', type: 'flat', value: 4.5 },
      { stat: 'spellDamage', type: 'percent', value: 0.1 },
    ],
    neighbors: ['arc_2', 'arc_4'],
  },
  {
    id: 'arc_notable_pyro',
    name: 'Pyromancer Heart',
    tier: 'notable',
    branch: 'arcana',
    x: 95,
    y: 315,
    description: '+22% Spell Damage, +22% Crit Multiplier',
    modifiers: [
      { stat: 'spellDamage', type: 'percent', value: 0.22 },
      { stat: 'critMultiplier', type: 'flat', value: 0.22 },
    ],
    neighbors: ['arc_3', 'arc_4'],
  },
  {
    id: 'arc_4',
    name: 'Runic Surge',
    tier: 'small',
    branch: 'arcana',
    x: 0,
    y: 365,
    description: '+12% Spell Damage, +15% Maximum Mana',
    modifiers: [
      { stat: 'spellDamage', type: 'percent', value: 0.12 },
      { stat: 'maxMana', type: 'percent', value: 0.15 },
    ],
    neighbors: ['arc_notable_well', 'arc_notable_pyro', 'arc_keystone'],
  },
  {
    id: 'arc_keystone',
    name: 'Arcane Overload',
    tier: 'keystone',
    branch: 'arcana',
    x: 0,
    y: 470,
    description: 'Keystone: +42% Spell Damage, +30% Crit Multiplier, -15% Maximum Life',
    modifiers: [
      { stat: 'spellDamage', type: 'percent', value: 0.42 },
      { stat: 'critMultiplier', type: 'flat', value: 0.3 },
      { stat: 'maxLife', type: 'percent', value: -0.15 },
    ],
    neighbors: ['arc_4'],
  },

  // === CROSS-BRANCH HIGHWAYS ===
  {
    id: 'hyb_might_prec',
    name: 'Duelist Poise',
    tier: 'notable',
    branch: 'precision',
    x: 0,
    y: -155,
    description: '+12% Attack Damage, +6% Movement Speed, +22 Maximum Life',
    modifiers: [
      { stat: 'attackDamage', type: 'percent', value: 0.12 },
      { stat: 'moveSpeed', type: 'percent', value: 0.06 },
      { stat: 'maxLife', type: 'flat', value: 22 },
    ],
    neighbors: ['might_1', 'prec_1'],
  },
  {
    id: 'hyb_might_arc',
    name: 'Templar Resolve',
    tier: 'notable',
    branch: 'might',
    x: -205,
    y: 95,
    description: '+24 Maximum Life, +18 Maximum Mana, +24 Armor',
    modifiers: [
      { stat: 'maxLife', type: 'flat', value: 24 },
      { stat: 'maxMana', type: 'flat', value: 18 },
      { stat: 'armor', type: 'flat', value: 24 },
    ],
    neighbors: ['might_2', 'arc_2'],
  },
  {
    id: 'hyb_prec_arc',
    name: 'Spellblade Edge',
    tier: 'notable',
    branch: 'arcana',
    x: 205,
    y: 95,
    description: '+10% Attack Damage, +10% Spell Damage, +6% Crit Chance',
    modifiers: [
      { stat: 'attackDamage', type: 'percent', value: 0.1 },
      { stat: 'spellDamage', type: 'percent', value: 0.1 },
      { stat: 'critChance', type: 'flat', value: 0.06 },
    ],
    neighbors: ['prec_2', 'arc_3'],
  },
];

const NODE_MAP = new Map<string, PassiveNode>(PASSIVE_TREE_NODES.map((n) => [n.id, n]));

export function getPassiveNode(id: string): PassiveNode | undefined {
  return NODE_MAP.get(id);
}

export function canAllocateNode(
  nodeId: string,
  allocatedIds: readonly string[],
  availablePoints: number
): boolean {
  if (availablePoints <= 0) return false;
  const node = NODE_MAP.get(nodeId);
  if (!node) return false;
  const allocatedSet = new Set(allocatedIds);
  if (allocatedSet.has(nodeId)) return false;

  return node.neighbors.some((neighborId) => allocatedSet.has(neighborId));
}

export function allocatePassiveNode(
  nodeId: string,
  allocatedIds: readonly string[],
  availablePoints: number
): { allocatedIds: string[]; availablePoints: number; changed: boolean } {
  if (!canAllocateNode(nodeId, allocatedIds, availablePoints)) {
    return {
      allocatedIds: [...allocatedIds],
      availablePoints,
      changed: false,
    };
  }
  return {
    allocatedIds: [...allocatedIds, nodeId],
    availablePoints: availablePoints - 1,
    changed: true,
  };
}

/**
 * Checks if all nodes in `allocatedIds` remain connected to ORIGIN_NODE_ID.
 */
export function isSubgraphConnected(allocatedIds: readonly string[]): boolean {
  const allocatedSet = new Set(allocatedIds);
  if (!allocatedSet.has(ORIGIN_NODE_ID)) return false;

  const visited = new Set<string>([ORIGIN_NODE_ID]);
  const queue: string[] = [ORIGIN_NODE_ID];

  while (queue.length > 0) {
    const currentId = queue.shift()!;
    const current = NODE_MAP.get(currentId);
    if (!current) continue;
    for (const neighborId of current.neighbors) {
      if (allocatedSet.has(neighborId) && !visited.has(neighborId)) {
        visited.add(neighborId);
        queue.push(neighborId);
      }
    }
  }

  return visited.size === allocatedSet.size;
}

export function canRefundNode(nodeId: string, allocatedIds: readonly string[]): boolean {
  if (nodeId === ORIGIN_NODE_ID) return false;
  if (!allocatedIds.includes(nodeId)) return false;
  const remaining = allocatedIds.filter((id) => id !== nodeId);
  return isSubgraphConnected(remaining);
}

export function refundPassiveNode(
  nodeId: string,
  allocatedIds: readonly string[],
  availablePoints: number
): { allocatedIds: string[]; availablePoints: number; changed: boolean } {
  if (!canRefundNode(nodeId, allocatedIds)) {
    return {
      allocatedIds: [...allocatedIds],
      availablePoints,
      changed: false,
    };
  }
  return {
    allocatedIds: allocatedIds.filter((id) => id !== nodeId),
    availablePoints: availablePoints + 1,
    changed: true,
  };
}

export function resetPassiveTree(
  allocatedIds: readonly string[],
  availablePoints: number
): { allocatedIds: string[]; availablePoints: number; refundedCount: number; changed: boolean } {
  const uniqueNonOrigin = new Set(allocatedIds);
  uniqueNonOrigin.delete(ORIGIN_NODE_ID);
  const refundedCount = uniqueNonOrigin.size;

  if (refundedCount === 0 && allocatedIds.length === 1 && allocatedIds[0] === ORIGIN_NODE_ID) {
    return {
      allocatedIds: [ORIGIN_NODE_ID],
      availablePoints,
      refundedCount: 0,
      changed: false,
    };
  }

  return {
    allocatedIds: [ORIGIN_NODE_ID],
    availablePoints: availablePoints + refundedCount,
    refundedCount,
    changed: true,
  };
}

export interface PassiveHoverPreview {
  node: PassiveNode;
  mode: 'allocate' | 'refund';
  current: CharacterStats;
  preview: CharacterStats;
}

export function computePassiveHoverPreview(
  level: number,
  equipment: EquipmentMap,
  allocatedIds: readonly string[],
  hoveredNodeId: string | null
): PassiveHoverPreview | null {
  if (!hoveredNodeId) return null;
  const node = NODE_MAP.get(hoveredNodeId);
  if (!node) return null;

  const isAllocated = allocatedIds.includes(hoveredNodeId);
  let mode: 'allocate' | 'refund';
  let simulatedAllocated: string[];

  if (!isAllocated) {
    mode = 'allocate';
    simulatedAllocated = [...allocatedIds, hoveredNodeId];
  } else if (canRefundNode(hoveredNodeId, allocatedIds)) {
    mode = 'refund';
    simulatedAllocated = allocatedIds.filter((id) => id !== hoveredNodeId);
  } else {
    return null;
  }

  const current = computeCharacterStats(level, equipment, allocatedIds, PASSIVE_TREE_NODES);
  const preview = computeCharacterStats(level, equipment, simulatedAllocated, PASSIVE_TREE_NODES);

  return { node, mode, current, preview };
}
