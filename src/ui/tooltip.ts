import type { Item, PassiveNode, SkillDefinition } from '../game/types';

export class TooltipController {
  private el: HTMLDivElement;

  constructor(root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'arpg-tooltip hidden';
    root.appendChild(this.el);
  }

  public showItem(item: Item, clientX: number, clientY: number, hintText?: string): void {
    const rarityClass = `rarity-${item.rarity}`;
    const rarityLabel = item.rarity.toUpperCase();
    const slotLabel = item.slot.charAt(0).toUpperCase() + item.slot.slice(1);
    const implicitHtml = item.implicit
      ? `<div class="tt-section-label">Implicit</div><div class="tt-implicit">${escapeHtml(item.implicit.label)}</div>`
      : '';
    const affixesHtml = item.affixes
      .map((a) => `<div class="tt-affix">${escapeHtml(a.label)}</div>`)
      .join('');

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
        ${hintText ? `<div class="tt-hint">${escapeHtml(hintText)}</div>` : ''}
      </div>
    `;
    this.position(clientX, clientY);
  }

  public showSkill(skill: SkillDefinition, clientX: number, clientY: number): void {
    this.el.className = 'arpg-tooltip tooltip-magic';
    this.el.innerHTML = `
      <div class="tt-header rarity-magic">
        <div class="tt-title">${escapeHtml(skill.name)} <span class="tt-key">[${escapeHtml(skill.hotkey)}]</span></div>
        <div class="tt-subtitle">${skill.damageType === 'attack' ? 'Attack Skill' : 'Spell Skill'} · Mana: ${skill.manaCost} · CD: ${skill.cooldown}s</div>
      </div>
      <div class="tt-body">
        <div class="tt-desc">${escapeHtml(skill.description)}</div>
        <div class="tt-divider"></div>
        <div class="tt-affix">Deals ${Math.round(skill.damageMultiplier * 100)}% of ${skill.damageType === 'attack' ? 'Attack' : 'Spell'} Damage</div>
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
