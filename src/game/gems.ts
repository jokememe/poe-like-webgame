import { SKILLS } from './combat';
import type {
  EffectiveSkillStats,
  SkillId,
  SkillLinks,
  SkillTag,
  SupportGemDefinition,
  SupportGemItem,
  SupportGemKind,
} from './types';

export const SOCKETS_PER_SKILL = 3;

export const SKILL_TAGS: Record<SkillId, SkillTag[]> = {
  cleave: ['attack', 'aoe'],
  fireball: ['spell', 'projectile', 'aoe'],
  frostNova: ['spell', 'aoe'],
  flameDash: ['spell', 'aoe', 'movement'],
};

export const SUPPORT_GEMS: Record<SupportGemKind, SupportGemDefinition> = {
  lmp: {
    kind: 'lmp',
    name: 'Lesser Multiple Projectiles',
    shortName: 'LMP',
    color: 'green',
    description: 'Supported projectile skills fire 2 additional projectiles in a fan (3 total). 22% less damage per projectile.',
    manaMultiplier: 1.3,
    damageMultiplier: 0.78,
    extraProjectiles: 2,
    compatibleTags: ['projectile'],
  },
  incAoe: {
    kind: 'incAoe',
    name: 'Increased Area of Effect',
    shortName: 'AoE',
    color: 'blue',
    description: 'Supported skills have +35% larger Area of Effect radius.',
    manaMultiplier: 1.25,
    aoeMultiplier: 1.35,
    compatibleTags: ['aoe'],
  },
  chain: {
    kind: 'chain',
    name: 'Chain Support',
    shortName: 'Chain',
    color: 'green',
    description: 'Supported projectiles chain to up to 2 nearby enemies on impact.',
    manaMultiplier: 1.25,
    damageMultiplier: 0.92,
    chainCount: 2,
    compatibleTags: ['projectile'],
  },
  spellEcho: {
    kind: 'spellEcho',
    name: 'Rapid Mastery',
    shortName: 'Echo',
    color: 'blue',
    description: 'Reduces supported skill cooldown by 25% for rapid-fire casting and strikes.',
    manaMultiplier: 1.2,
    cooldownMultiplier: 0.75,
    compatibleTags: [],
  },
  incCrit: {
    kind: 'incCrit',
    name: 'Increased Critical Strikes',
    shortName: 'Crit',
    color: 'blue',
    description: 'Grants +15% flat Critical Strike Chance and +35% Critical Strike Multiplier.',
    manaMultiplier: 1.15,
    flatCritChance: 0.15,
    flatCritMultiplier: 0.35,
    compatibleTags: [],
  },
  brutality: {
    kind: 'brutality',
    name: 'Concentrated Brutality',
    shortName: 'Brut',
    color: 'red',
    description: 'Supported skills deal +32% more damage, but have 15% smaller Area of Effect.',
    manaMultiplier: 1.25,
    damageMultiplier: 1.32,
    aoeMultiplier: 0.85,
    compatibleTags: [],
  },
};

export const ALL_SUPPORT_GEM_KINDS: SupportGemKind[] = [
  'lmp',
  'incAoe',
  'chain',
  'spellEcho',
  'incCrit',
  'brutality',
];

let nextGemUid = 1;

export function createSupportGem(kind: SupportGemKind): SupportGemItem {
  return {
    id: `gem_${kind}_${nextGemUid++}`,
    kind,
  };
}

export function createStarterSupportGems(): SupportGemItem[] {
  return [
    createSupportGem('lmp'),
    createSupportGem('incAoe'),
    createSupportGem('incCrit'),
  ];
}

export function createEmptySkillLinks(): SkillLinks {
  return {
    cleave: [null, null, null],
    fireball: [null, null, null],
    frostNova: [null, null, null],
    flameDash: [null, null, null],
  };
}

export function rollRandomSupportGem(rng: () => number = Math.random): SupportGemItem {
  const idx = Math.min(
    ALL_SUPPORT_GEM_KINDS.length - 1,
    Math.floor(rng() * ALL_SUPPORT_GEM_KINDS.length)
  );
  return createSupportGem(ALL_SUPPORT_GEM_KINDS[idx]);
}

export function isSupportGemCompatible(skillId: SkillId, gemKind: SupportGemKind): boolean {
  const def = SUPPORT_GEMS[gemKind];
  if (def.compatibleTags.length === 0) return true;
  const skillTags = SKILL_TAGS[skillId];
  return def.compatibleTags.some((tag) => skillTags.includes(tag));
}

export function findGemSocketLocation(
  links: SkillLinks,
  gemId: string
): { skillId: SkillId; socketIndex: number } | null {
  for (const skillId of Object.keys(links) as SkillId[]) {
    const idx = links[skillId].indexOf(gemId);
    if (idx !== -1) {
      return { skillId, socketIndex: idx };
    }
  }
  return null;
}

export function socketSupportGem(
  links: SkillLinks,
  ownedGems: SupportGemItem[],
  skillId: SkillId,
  socketIndex: number,
  gemId: string
): { ok: boolean; reason?: string } {
  if (socketIndex < 0 || socketIndex >= SOCKETS_PER_SKILL) {
    return { ok: false, reason: 'Invalid socket index' };
  }
  const gem = ownedGems.find((g) => g.id === gemId);
  if (!gem) {
    return { ok: false, reason: 'Gem not owned' };
  }
  if (!isSupportGemCompatible(skillId, gem.kind)) {
    return { ok: false, reason: `${SUPPORT_GEMS[gem.kind].name} cannot support ${SKILLS[skillId].name}` };
  }

  // Prevent socketing two copies of the exact same support gem kind into the same skill
  const existingKinds = links[skillId]
    .map((id, idx) => (idx === socketIndex ? null : ownedGems.find((g) => g.id === id)?.kind ?? null))
    .filter((k): k is SupportGemKind => k !== null);
  if (existingKinds.includes(gem.kind)) {
    return { ok: false, reason: `${SUPPORT_GEMS[gem.kind].name} is already linked to ${SKILLS[skillId].name}` };
  }

  // Unsocket from any previous location first
  const prev = findGemSocketLocation(links, gemId);
  if (prev) {
    links[prev.skillId][prev.socketIndex] = null;
  }

  links[skillId][socketIndex] = gemId;
  return { ok: true };
}

export function unsocketSupportGem(
  links: SkillLinks,
  skillId: SkillId,
  socketIndex: number
): boolean {
  if (socketIndex < 0 || socketIndex >= SOCKETS_PER_SKILL) return false;
  if (!links[skillId][socketIndex]) return false;
  links[skillId][socketIndex] = null;
  return true;
}

export interface SocketPreviewResult {
  ok: boolean;
  reason?: string;
  links?: SkillLinks;
  replacedGemId?: string | null;
}

export function previewSocketSupportGem(
  links: SkillLinks,
  ownedGems: SupportGemItem[],
  skillId: SkillId,
  socketIndex: number,
  gemId: string
): SocketPreviewResult {
  const clonedLinks: SkillLinks = {
    cleave: [...links.cleave],
    fireball: [...links.fireball],
    frostNova: [...links.frostNova],
    flameDash: [...links.flameDash],
  };
  const replacedGemId =
    socketIndex >= 0 && socketIndex < SOCKETS_PER_SKILL ? clonedLinks[skillId][socketIndex] : null;
  const res = socketSupportGem(clonedLinks, ownedGems, skillId, socketIndex, gemId);
  if (!res.ok) {
    return { ok: false, reason: res.reason };
  }
  return {
    ok: true,
    links: clonedLinks,
    replacedGemId: replacedGemId && replacedGemId !== gemId ? replacedGemId : null,
  };
}

export function computeEffectiveSkill(
  skillId: SkillId,
  links: SkillLinks,
  ownedGems: SupportGemItem[]
): EffectiveSkillStats {
  const skill = SKILLS[skillId];
  let manaMult = 1;
  let dmgMult = skill.damageMultiplier;
  let aoeMult = 1;
  let cdMult = 1;
  let projectileCount = skillId === 'fireball' ? 1 : 0;
  let chainCount = 0;
  let bonusCritChance = 0;
  let bonusCritMultiplier = 0;
  const linkedGemKinds: SupportGemKind[] = [];

  const socketIds = links[skillId] ?? [];
  for (const gemId of socketIds) {
    if (!gemId) continue;
    const gem = ownedGems.find((g) => g.id === gemId);
    if (!gem) continue;
    if (!isSupportGemCompatible(skillId, gem.kind)) continue;

    const def = SUPPORT_GEMS[gem.kind];
    linkedGemKinds.push(gem.kind);

    manaMult *= def.manaMultiplier;
    if (def.damageMultiplier !== undefined) dmgMult *= def.damageMultiplier;
    if (def.aoeMultiplier !== undefined) aoeMult *= def.aoeMultiplier;
    if (def.cooldownMultiplier !== undefined) cdMult *= def.cooldownMultiplier;
    if (def.extraProjectiles !== undefined && skillId === 'fireball') {
      projectileCount += def.extraProjectiles;
    }
    if (def.chainCount !== undefined) chainCount += def.chainCount;
    if (def.flatCritChance !== undefined) bonusCritChance += def.flatCritChance;
    if (def.flatCritMultiplier !== undefined) bonusCritMultiplier += def.flatCritMultiplier;
  }

  const manaCost = skill.manaCost === 0 ? 0 : Math.max(1, Math.round(skill.manaCost * manaMult));
  const cooldown = Number(Math.max(0.14, skill.cooldown * cdMult).toFixed(2));
  const radius = Math.round(skill.radius * aoeMult);

  return {
    skill,
    manaCost,
    cooldown,
    damageMultiplier: Number(dmgMult.toFixed(3)),
    radius,
    projectileCount,
    chainCount,
    bonusCritChance,
    bonusCritMultiplier,
    linkedGemKinds,
  };
}
