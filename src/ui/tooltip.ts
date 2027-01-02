import { SUPPORT_GEMS } from '../game/gems';
import { PASSIVE_TREE_NODES } from '../game/passiveTree';
import { computeCharacterStats } from '../game/stats';
import type {
  EffectiveSkillStats,
  EquipmentMap,
  Item,
  PassiveNode,
  PlayerState,
  SkillDefinition,
  StatKey,
  SupportGemDefinition,
} from '../game/types';

export type TooltipPlayerContext = Pick<
  PlayerState,
  'level' | 'equipment' | 'allocatedPassives'
>;

const STAT_LABELS: Record<StatKey, string> = {
  maxLife: 'Max Life',
  maxMana: 'Max Mana',
  lifeRegen: 'Life Regen',
  manaRegen: 'Mana Regen',
  attackDamage: 'Attack Dmg',
  spellDamage: 'Spell Dmg',
  critChance: 'Crit Chance',
  critMultiplier: 'Crit Mult',
  moveSpeed: 'Move Speed',
  armor: 'Armor',
};

const STAT_ORDER: StatKey[] = [
  'maxLife',
  'maxMana',
  'lifeRegen',
  'manaRegen',
  'attackDamage',
  'spellDamage',
  'critChance',
  'critMultiplier',
  'moveSpeed',
  'armor',
];

function isDisplayDeltaZero(stat: StatKey, delta: number): boolean {
  if (stat === 'critChance') {
    return (Number((delta * 100).toFixed(1)) || 0) === 0;
  }
  if (stat === 'critMultiplier') {
    return (Math.round(delta * 100) || 0) === 0;
  }
  if (stat === 'lifeRegen' || stat === 'manaRegen') {
    return (Number(delta.toFixed(1)) || 0) === 0;
  }
  return (Math.round(delta) || 0) === 0;
}

export function computeComparisonDeltas(
  hoveredItem: Item,
  player: TooltipPlayerContext
): Partial<Record<StatKey, number>> {
  const currentStats = computeCharacterStats(
    player.level,
    player.equipment,
    player.allocatedPassives,
    PASSIVE_TREE_NODES
  );
  const nextEquipment: EquipmentMap = {
    ...player.equipment,
    [hoveredItem.slot]: hoveredItem,
  };
  const nextStats = computeCharacterStats(
    player.level,
    nextEquipment,
    player.allocatedPassives,
    PASSIVE_TREE_NODES
  );

  const deltas: Partial<Record<StatKey, number>> = {};
  for (const key of STAT_ORDER) {
    const diff = nextStats[key] - currentStats[key];
    if (!isDisplayDeltaZero(key, diff)) {
      deltas[key] = diff;
    }
  }
  return deltas;
}

export function formatDelta(stat: StatKey, delta: number): string {
  if (stat === 'critChance') {
    const pct = Number((delta * 100).toFixed(1)) || 0;
    const sign = pct > 0 ? '+' : '';
    return `${sign}${pct.toFixed(1)}%`;
  }
  if (stat === 'critMultiplier') {
    const pct = Math.round(delta * 100) || 0;
    const sign = pct > 0 ? '+' : '';
    return `${sign}${pct}%`;
  }
  if (stat === 'lifeRegen' || stat === 'manaRegen') {
    const val = Number(delta.toFixed(1)) || 0;
    const sign = val > 0 ? '+' : '';
    return `${sign}${val.toFixed(1)}/s`;
  }
  const val = Math.round(delta) || 0;
  const sign = val > 0 ? '+' : '';
  return `${sign}${val}`;
}

export class TooltipController {
  private el: HTMLDivElement;

  constructor(root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'arpg-tooltip hidden';
    root.appendChild(this.el);
  }

  public showItem(
    item: Item,
    clientX: number,
    clientY: number,
    hintText?: string,
    equippedCompare?: Item | null,
    player?: TooltipPlayerContext
  ): void {
    const rarityClass = `rarity-${item.rarity}`;
    const rarityLabel = item.rarity.toUpperCase();
    const slotLabel = item.slot.charAt(0).toUpperCase() + item.slot.slice(1);
    const implicitHtml = item.implicit
      ? `<div class="tt-section-label">Implicit</div><div class="tt-implicit">${escapeHtml(item.implicit.label)}</div>`
      : '';
    const affixesHtml = item.affixes
      .map((a) => `<div class="tt-affix">${escapeHtml(a.label)}</div>`)
      .join('');

    let compareHtml = '';
    if (equippedCompare && equippedCompare.id !== item.id) {
      const effectivePlayer: TooltipPlayerContext = player
        ? {
            level: player.level,
            equipment: {
              ...player.equipment,
              [item.slot]: equippedCompare,
            },
            allocatedPassives: player.allocatedPassives,
          }
        : {
            level: 1,
            equipment: {
              weapon: null,
              armor: null,
              ring: null,
              amulet: null,
              [item.slot]: equippedCompare,
            },
            allocatedPassives: [],
          };

      const deltas = computeComparisonDeltas(item, effectivePlayer);
      const rows = (Object.entries(deltas) as Array<[StatKey, number]>)
        .map(([k, diff]) => {
          const cls = diff > 0 ? 'tt-delta-pos' : 'tt-delta-neg';
          const arrow = diff > 0 ? '▲' : '▼';
          return `<div class="tt-compare-row"><span>${STAT_LABELS[k]}</span><span class="${cls}">${arrow} ${formatDelta(k, diff)}</span></div>`;
        })
        .join('');

      if (rows) {
        compareHtml = `
          <div class="tt-divider"></div>
          <div class="tt-section-label">Vs Equipped (${escapeHtml(equippedCompare.name)})</div>
          <div class="tt-compare-list">${rows}</div>
        `;
      }
    }

    this.el.className = `arpg-tooltip tooltip-${item.rarity}`;
    this.el.innerHTML = `
      <div class="tt-header ${rarityClass}">
        <div class="tt-ornament-row"><span class="tt-gem"></span><span class="tt-rarity-tag">${rarityLabel}</span><span class="tt-gem"></span></div>
        <div class="tt-title">${escapeHtml(item.name)}</div>
        <div class="tt-subtitle">${escapeHtml(item.baseType)} · ${slotLabel} · iLvl ${item.itemLevel}</div>
      </div>
      <div class="tt-body">
        ${implicitHtml}
        ${item.implicit && item.affixes.length > 0 ? '<div class="tt-divider"></div>' : ''}
        ${item.affixes.length > 0 ? `<div class="tt-section-label">Explicit Modifiers</div>${affixesHtml}` : ''}
        ${compareHtml}
        ${hintText ? `<div class="tt-hint">${escapeHtml(hintText)}</div>` : ''}
      </div>
    `;
    this.position(clientX, clientY);
  }

  public showSupportGem(
    gem: SupportGemDefinition,
    clientX: number,
    clientY: number,
    hintText?: string
  ): void {
    const colorClass = gem.color === 'green' ? 'gem-tt-green' : gem.color === 'red' ? 'gem-tt-red' : 'gem-tt-blue';
    const tags = gem.compatibleTags.length > 0 ? gem.compatibleTags.join(', ').toUpperCase() : 'ALL SKILLS';
    this.el.className = `arpg-tooltip tooltip-gem ${colorClass}`;
    this.el.innerHTML = `
      <div class="tt-header rarity-magic">
        <div class="tt-title">${escapeHtml(gem.name)}</div>
        <div class="tt-subtitle">Support Gem · Supports: ${escapeHtml(tags)}</div>
      </div>
      <div class="tt-body">
        <div class="tt-desc">${escapeHtml(gem.description)}</div>
        <div class="tt-divider"></div>
        <div class="tt-affix">Mana Cost Multiplier: ${Math.round(gem.manaMultiplier * 100)}%</div>
        ${hintText ? `<div class="tt-hint">${escapeHtml(hintText)}</div>` : ''}
      </div>
    `;
    this.position(clientX, clientY);
  }

  public showSkill(
    skill: SkillDefinition,
    clientX: number,
    clientY: number,
    eff?: EffectiveSkillStats
  ): void {
    const mana = eff ? eff.manaCost : skill.manaCost;
    const cd = eff ? eff.cooldown : skill.cooldown;
    const dmgPct = Math.round((eff ? eff.damageMultiplier : skill.damageMultiplier) * 100);
    const linkedHtml =
      eff && eff.linkedGemKinds.length > 0
        ? `<div class="tt-divider"></div><div class="tt-section-label">Linked Supports</div>${eff.linkedGemKinds
            .map((k) => `<div class="tt-implicit">◆ ${escapeHtml(SUPPORT_GEMS[k].name)}</div>`)
            .join('')}`
        : '';

    this.el.className = 'arpg-tooltip tooltip-magic';
    this.el.innerHTML = `
      <div class="tt-header rarity-magic">
        <div class="tt-title">${escapeHtml(skill.name)} <span class="tt-key">[${escapeHtml(skill.hotkey)}]</span></div>
        <div class="tt-subtitle">${skill.damageType === 'attack' ? 'Attack Skill' : 'Spell Skill'} · Mana: ${mana} · CD: ${cd}s</div>
      </div>
      <div class="tt-body">
        <div class="tt-desc">${escapeHtml(skill.description)}</div>
        <div class="tt-divider"></div>
        <div class="tt-affix">Deals ${dmgPct}% of ${skill.damageType === 'attack' ? 'Attack' : 'Spell'} Damage</div>
        ${eff && eff.projectileCount > 1 ? `<div class="tt-affix">Fires ${eff.projectileCount} Projectiles in a Fan</div>` : ''}
        ${eff && eff.chainCount > 0 ? `<div class="tt-affix">Chains to +${eff.chainCount} Nearby Targets</div>` : ''}
        ${linkedHtml}
      </div>
    `;
    this.position(clientX, clientY);
  }

  public showPassiveNode(
    node: PassiveNode,
    statusLabel: string,
    clientX: number,
    clientY: number
  ): void {
    const tierClass =
      node.tier === 'keystone'
        ? 'rarity-rare'
        : node.tier === 'notable'
          ? 'rarity-magic'
          : 'rarity-normal';
    const tierLabel = node.tier.charAt(0).toUpperCase() + node.tier.slice(1);
    this.el.className = `arpg-tooltip tooltip-${node.tier === 'keystone' ? 'rare' : node.tier === 'notable' ? 'magic' : 'normal'}`;
    this.el.innerHTML = `
      <div class="tt-header ${tierClass}">
        <div class="tt-title">${escapeHtml(node.name)}</div>
        <div class="tt-subtitle">${tierLabel} Passive · ${node.branch.toUpperCase()}</div>
      </div>
      <div class="tt-body">
        <div class="tt-affix">${escapeHtml(node.description)}</div>
        <div class="tt-divider"></div>
        <div class="tt-hint">${escapeHtml(statusLabel)}</div>
      </div>
    `;
    this.position(clientX, clientY);
  }

  public hide(): void {
    this.el.classList.add('hidden');
  }

  private position(clientX: number, clientY: number): void {
    this.el.classList.remove('hidden');
    const pad = 16;
    const rect = this.el.getBoundingClientRect();
    let x = clientX + pad;
    let y = clientY + pad;

    if (x + rect.width > window.innerWidth - 12) {
      x = clientX - rect.width - pad;
    }
    if (y + rect.height > window.innerHeight - 12) {
      y = clientY - rect.height - pad;
    }

    this.el.style.left = `${Math.max(8, x)}px`;
    this.el.style.top = `${Math.max(8, y)}px`;
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
