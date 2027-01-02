import { SUPPORT_GEMS } from '../game/gems';
import type {
  EffectiveSkillStats,
  Item,
  PassiveNode,
  SkillDefinition,
  StatKey,
  SupportGemDefinition,
} from '../game/types';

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

function summarizeItemStats(item: Item): Partial<Record<StatKey, number>> {
  const map: Partial<Record<StatKey, number>> = {};
  const all = item.implicit ? [item.implicit, ...item.affixes] : item.affixes;
  for (const a of all) {
    const k = a.modifier.stat;
    // Scale percent modifiers for clear display deltas
    const val = a.modifier.type === 'percent' ? a.modifier.value * 100 : a.modifier.value;
    map[k] = (map[k] ?? 0) + val;
  }
  return map;
}

function formatDelta(stat: StatKey, delta: number): string {
  const sign = delta > 0 ? '+' : '';
  if (stat === 'critChance' || stat === 'critMultiplier') {
    return `${sign}${Math.round(delta * 100)}%`;
  }
  if (stat === 'lifeRegen' || stat === 'manaRegen') {
    return `${sign}${delta.toFixed(1)}/s`;
  }
  return `${sign}${Math.round(delta)}`;
}

export class TooltipController {
  private el: HTMLDivElement;
  private activeKey: string | null = null;
  private cachedWidth = 0;
  private cachedHeight = 0;
  private visible = false;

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
    equippedCompare?: Item | null
  ): void {
    const compareId =
      equippedCompare && equippedCompare.id !== item.id ? equippedCompare.id : '';
    const key = `item:${item.id}|${hintText ?? ''}|${compareId}`;
    if (this.visible && this.activeKey === key) {
      this.position(clientX, clientY);
      return;
    }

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
      const hoveredStats = summarizeItemStats(item);
      const eqStats = summarizeItemStats(equippedCompare);
      const keys = Array.from(
        new Set([...Object.keys(hoveredStats), ...Object.keys(eqStats)])
      ) as StatKey[];
      const rows = keys
        .map((k) => {
          const diff = (hoveredStats[k] ?? 0) - (eqStats[k] ?? 0);
          if (Math.abs(diff) < 0.001) return '';
          const cls = diff > 0 ? 'tt-delta-pos' : 'tt-delta-neg';
          const arrow = diff > 0 ? '▲' : '▼';
          return `<div class="tt-compare-row"><span>${STAT_LABELS[k]}</span><span class="${cls}">${arrow} ${formatDelta(k, diff)}</span></div>`;
        })
        .filter(Boolean)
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
    this.showAndMeasure(key);
    this.position(clientX, clientY);
  }

  public showSupportGem(
    gem: SupportGemDefinition,
    clientX: number,
    clientY: number,
    hintText?: string
  ): void {
    const key = `gem:${gem.kind}|${hintText ?? ''}`;
    if (this.visible && this.activeKey === key) {
      this.position(clientX, clientY);
      return;
    }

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
    this.showAndMeasure(key);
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
    const projCount = eff ? eff.projectileCount : 1;
    const chainCount = eff ? eff.chainCount : 0;
    const linkedKinds = eff ? eff.linkedGemKinds.join(',') : '';
    const key = `skill:${skill.id}|${mana}|${cd}|${dmgPct}|${projCount}|${chainCount}|${linkedKinds}`;
    if (this.visible && this.activeKey === key) {
      this.position(clientX, clientY);
      return;
    }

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
    this.showAndMeasure(key);
    this.position(clientX, clientY);
  }

  public showPassiveNode(
    node: PassiveNode,
    statusLabel: string,
    clientX: number,
    clientY: number
  ): void {
    const key = `passive:${node.id}|${statusLabel}`;
    if (this.visible && this.activeKey === key) {
      this.position(clientX, clientY);
      return;
    }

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
    this.showAndMeasure(key);
    this.position(clientX, clientY);
  }

  public hide(): void {
    if (!this.visible) return;
    this.el.classList.add('hidden');
    this.activeKey = null;
    this.visible = false;
  }

  private showAndMeasure(key: string): void {
    this.el.classList.remove('hidden');
    const rect = this.el.getBoundingClientRect();
    this.cachedWidth = rect.width;
    this.cachedHeight = rect.height;
    this.activeKey = key;
    this.visible = true;
  }

  private position(clientX: number, clientY: number): void {
    const pad = 16;
    let x = clientX + pad;
    let y = clientY + pad;

    if (x + this.cachedWidth > window.innerWidth - 12) {
      x = clientX - this.cachedWidth - pad;
    }
    if (y + this.cachedHeight > window.innerHeight - 12) {
      y = clientY - this.cachedHeight - pad;
    }

    const clampedX = Math.max(8, x);
    const clampedY = Math.max(8, y);
    this.el.style.transform = `translate3d(${clampedX}px, ${clampedY}px, 0)`;
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
