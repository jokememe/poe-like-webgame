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

export const TOOLTIP_ID = 'arpg-tooltip';

export type TooltipTarget =
  | { x: number; y: number; trigger?: HTMLElement | null }
  | { anchor: HTMLElement };

export class TooltipController {
  private el: HTMLDivElement;
  private activeTrigger: HTMLElement | null = null;
  private hideTimer: number | null = null;
  private pointerInsideTooltip = false;

  constructor(root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.id = TOOLTIP_ID;
    this.el.setAttribute('role', 'tooltip');
    this.el.className = 'arpg-tooltip hidden';

    this.el.addEventListener('mouseenter', () => {
      this.pointerInsideTooltip = true;
      this.clearHideTimer();
    });
    this.el.addEventListener('mouseleave', () => {
      this.pointerInsideTooltip = false;
      if (!this.isFocusedTriggerActive()) {
        this.scheduleHide();
      }
    });

    root.appendChild(this.el);
  }

  public isVisible(): boolean {
    return !this.el.classList.contains('hidden');
  }

  public isPointerInside(): boolean {
    return this.pointerInsideTooltip;
  }

  public isFocusedTriggerActive(): boolean {
    return (
      this.activeTrigger !== null &&
      typeof document !== 'undefined' &&
      document.activeElement === this.activeTrigger
    );
  }

  public showItem(
    item: Item,
    clientX: number,
    clientY: number,
    hintText?: string,
    equippedCompare?: Item | null,
    trigger?: HTMLElement | null
  ): void {
    this.renderItemContent(item, hintText, equippedCompare);
    this.present({ x: clientX, y: clientY, trigger });
  }

  public showItemForElement(
    item: Item,
    anchor: HTMLElement,
    hintText?: string,
    equippedCompare?: Item | null
  ): void {
    this.renderItemContent(item, hintText, equippedCompare);
    this.present({ anchor });
  }

  private renderItemContent(
    item: Item,
    hintText?: string,
    equippedCompare?: Item | null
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
  }

  public showSupportGem(
    gem: SupportGemDefinition,
    clientX: number,
    clientY: number,
    hintText?: string,
    trigger?: HTMLElement | null
  ): void {
    this.renderSupportGemContent(gem, hintText);
    this.present({ x: clientX, y: clientY, trigger });
  }

  public showSupportGemForElement(
    gem: SupportGemDefinition,
    anchor: HTMLElement,
    hintText?: string
  ): void {
    this.renderSupportGemContent(gem, hintText);
    this.present({ anchor });
  }

  private renderSupportGemContent(
    gem: SupportGemDefinition,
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
  }

  public showSkill(
    skill: SkillDefinition,
    clientX: number,
    clientY: number,
    eff?: EffectiveSkillStats,
    trigger?: HTMLElement | null
  ): void {
    this.renderSkillContent(skill, eff);
    this.present({ x: clientX, y: clientY, trigger });
  }

  public showSkillForElement(
    skill: SkillDefinition,
    anchor: HTMLElement,
    eff?: EffectiveSkillStats
  ): void {
    this.renderSkillContent(skill, eff);
    this.present({ anchor });
  }

  private renderSkillContent(
    skill: SkillDefinition,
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
  }

  public showPassiveNode(
    node: PassiveNode,
    statusLabel: string,
    clientX: number,
    clientY: number,
    trigger?: HTMLElement | null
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
    this.present({ x: clientX, y: clientY, trigger });
  }

  public scheduleHide(delayMs = 150): void {
    this.clearHideTimer();
    this.hideTimer = window.setTimeout(() => {
      this.hideTimer = null;
      if (!this.pointerInsideTooltip) {
        this.hide();
      }
    }, delayMs);
  }

  public hide(): void {
    this.clearHideTimer();
    this.pointerInsideTooltip = false;
    this.el.classList.add('hidden');
    this.setActiveTrigger(null);
  }

  public hideIfNotHovered(): void {
    if (!this.pointerInsideTooltip) {
      this.hide();
    }
  }

  private clearHideTimer(): void {
    if (this.hideTimer !== null) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
  }

  private setActiveTrigger(trigger: HTMLElement | null): void {
    if (this.activeTrigger && this.activeTrigger !== trigger) {
      removeDescribedById(this.activeTrigger, TOOLTIP_ID);
    }
    this.activeTrigger = trigger;
    if (this.activeTrigger) {
      addDescribedById(this.activeTrigger, TOOLTIP_ID);
    }
  }

  private present(target: TooltipTarget): void {
    this.clearHideTimer();
    this.el.classList.remove('hidden');

    if ('anchor' in target) {
      this.setActiveTrigger(target.anchor);
      this.positionAnchor(target.anchor);
    } else {
      this.setActiveTrigger(target.trigger ?? null);
      this.position(target.x, target.y);
    }
  }

  private position(clientX: number, clientY: number): void {
    const pad = 12;
    const margin = 8;
    const rect = this.el.getBoundingClientRect();
    let x = clientX + pad;
    let y = clientY + pad;

    if (x + rect.width > window.innerWidth - margin) {
      x = clientX - rect.width - pad;
    }
    if (y + rect.height > window.innerHeight - margin) {
      y = clientY - rect.height - pad;
    }

    const clampedX = Math.max(margin, Math.min(x, Math.max(margin, window.innerWidth - rect.width - margin)));
    const clampedY = Math.max(margin, Math.min(y, Math.max(margin, window.innerHeight - rect.height - margin)));

    this.el.style.left = `${clampedX}px`;
    this.el.style.top = `${clampedY}px`;
  }

  private positionAnchor(anchor: HTMLElement): void {
    const gap = 10;
    const margin = 8;
    const anchorRect = anchor.getBoundingClientRect();
    const ttRect = this.el.getBoundingClientRect();

    let x: number;
    let y: number;

    const nearBottom = anchorRect.bottom > window.innerHeight - 160;
    const inRightHalf = anchorRect.left + anchorRect.width / 2 > window.innerWidth * 0.5;

    if (nearBottom) {
      // Docked bottom controls (e.g., HUD skill bar): place above centered
      x = anchorRect.left + anchorRect.width / 2 - ttRect.width / 2;
      y = anchorRect.top - ttRect.height - gap;
      if (y < margin) {
        y = anchorRect.bottom + gap;
      }
    } else if (inRightHalf) {
      // Right-docked side panels (Inventory, Gems): prefer placing to the left of the slot
      x = anchorRect.left - ttRect.width - gap;
      if (x < margin) {
        x = anchorRect.right + gap;
      }
      y = anchorRect.top;
    } else {
      x = anchorRect.right + gap;
      if (x + ttRect.width > window.innerWidth - margin) {
        x = anchorRect.left - ttRect.width - gap;
      }
      y = anchorRect.top;
    }

    const clampedX = Math.max(margin, Math.min(x, Math.max(margin, window.innerWidth - ttRect.width - margin)));
    const clampedY = Math.max(margin, Math.min(y, Math.max(margin, window.innerHeight - ttRect.height - margin)));

    this.el.style.left = `${clampedX}px`;
    this.el.style.top = `${clampedY}px`;
  }
}

function addDescribedById(el: HTMLElement, id: string): void {
  const existing = (el.getAttribute('aria-describedby') ?? '')
    .split(/\s+/)
    .filter(Boolean);
  if (!existing.includes(id)) {
    existing.push(id);
    el.setAttribute('aria-describedby', existing.join(' '));
  }
}

function removeDescribedById(el: HTMLElement, id: string): void {
  const existing = (el.getAttribute('aria-describedby') ?? '')
    .split(/\s+/)
    .filter((token) => token && token !== id);
  if (existing.length > 0) {
    el.setAttribute('aria-describedby', existing.join(' '));
  } else {
    el.removeAttribute('aria-describedby');
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
