import { computeSkillMetrics } from '../game/combat';
import { SUPPORT_GEMS } from '../game/gems';
import type {
  CharacterStats,
  EffectiveSkillStats,
  Item,
  PassiveNode,
  SkillDefinition,
  StatKey,
  SupportGemDefinition,
} from '../game/types';

export interface SkillSocketPreviewTooltipData {
  skill: SkillDefinition;
  gem: SupportGemDefinition;
  replacedGem?: SupportGemDefinition | null;
  before: EffectiveSkillStats;
  after: EffectiveSkillStats;
  stats: CharacterStats;
}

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
    eff?: EffectiveSkillStats,
    stats?: CharacterStats
  ): void {
    const resolvedEff: EffectiveSkillStats = eff ?? {
      skill,
      manaCost: skill.manaCost,
      cooldown: skill.cooldown,
      damageMultiplier: skill.damageMultiplier,
      radius: skill.radius,
      projectileCount: skill.id === 'fireball' ? 1 : 0,
      chainCount: 0,
      bonusCritChance: 0,
      bonusCritMultiplier: 0,
      linkedGemKinds: [],
    };
    const mana = resolvedEff.manaCost;
    const cd = resolvedEff.cooldown;
    const dmgPct = Math.round(resolvedEff.damageMultiplier * 100);
    const linkedHtml =
      resolvedEff.linkedGemKinds.length > 0
        ? `<div class="tt-divider"></div><div class="tt-section-label">Linked Supports</div>${resolvedEff.linkedGemKinds
            .map((k) => `<div class="tt-implicit">◆ ${escapeHtml(SUPPORT_GEMS[k].name)}</div>`)
            .join('')}`
        : '';

    let metricsHtml = '';
    if (stats) {
      const m = computeSkillMetrics(stats, resolvedEff);
      const isMultiProj = m.projectileCount > 1;
      const dpsLabel = isMultiProj ? 'DPS (per Proj)' : 'Crit-Adjusted DPS';
      const hitLabel = isMultiProj ? 'Hit (per Proj)' : 'Hit Range';
      metricsHtml = `
        <div class="tt-divider"></div>
        <div class="tt-compare-list tt-skill-metrics">
          <div class="tt-compare-row">
            <span>${dpsLabel}</span>
            <span class="tt-metric-dps">${Math.round(m.dps)}</span>
          </div>
          <div class="tt-compare-row">
            <span>${hitLabel}</span>
            <span class="tt-metric-val">${m.minHit}–${m.maxHit} <span class="tt-metric-sub">(Avg ${Math.round(m.avgHit)})</span></span>
          </div>
          <div class="tt-compare-row">
            <span>Effective Crit</span>
            <span class="tt-metric-val">${Math.round(m.critChance * 100)}% / ${Math.round(m.critMultiplier * 100)}%</span>
          </div>
        </div>
        <div class="tt-unmitigated-note">Unmitigated · Deals ${dmgPct}% of ${skill.damageType === 'attack' ? 'Attack' : 'Spell'} Damage</div>
      `;
    } else {
      metricsHtml = `
        <div class="tt-divider"></div>
        <div class="tt-affix">Deals ${dmgPct}% of ${skill.damageType === 'attack' ? 'Attack' : 'Spell'} Damage</div>
      `;
    }

    this.el.className = 'arpg-tooltip tooltip-magic';
    this.el.innerHTML = `
      <div class="tt-header rarity-magic">
        <div class="tt-title">${escapeHtml(skill.name)} <span class="tt-key">[${escapeHtml(skill.hotkey)}]</span></div>
        <div class="tt-subtitle">${skill.damageType === 'attack' ? 'Attack Skill' : 'Spell Skill'} · Mana: ${mana} · CD: ${cd}s</div>
      </div>
      <div class="tt-body">
        <div class="tt-desc">${escapeHtml(skill.description)}</div>
        ${metricsHtml}
        ${resolvedEff.projectileCount > 1 ? `<div class="tt-affix">Fires ${resolvedEff.projectileCount} Projectiles in a Fan</div>` : ''}
        ${resolvedEff.chainCount > 0 ? `<div class="tt-affix">Chains to +${resolvedEff.chainCount} Nearby Targets</div>` : ''}
        ${linkedHtml}
      </div>
    `;
    this.position(clientX, clientY);
  }

  public showSkillSocketPreview(
    preview: SkillSocketPreviewTooltipData,
    clientX: number,
    clientY: number
  ): void {
    const { skill, gem, replacedGem, before, after, stats } = preview;
    const beforeM = computeSkillMetrics(stats, before);
    const afterM = computeSkillMetrics(stats, after);
    const isMultiProj = before.projectileCount > 1 || after.projectileCount > 1;

    const beforeDps = Math.round(beforeM.dps);
    const afterDps = Math.round(afterM.dps);
    const dpsDiff = afterDps - beforeDps;
    const dpsPct =
      beforeM.dps > 0 ? Math.round(((afterM.dps - beforeM.dps) / beforeM.dps) * 100) : 0;

    const beforeAvg = Math.round(beforeM.avgHit);
    const afterAvg = Math.round(afterM.avgHit);
    const avgDiff = afterAvg - beforeAvg;

    const rows: string[] = [];

    // 1. Crit-Adjusted DPS
    const dpsLabel = isMultiProj ? 'DPS (per Proj)' : 'Crit-Adjusted DPS';
    rows.push(
      formatPreviewRow(
        dpsLabel,
        `${beforeDps} → ${afterDps}`,
        dpsDiff,
        dpsDiff === 0
          ? '0'
          : `${dpsDiff > 0 ? '+' : ''}${dpsDiff} (${dpsPct >= 0 ? '+' : ''}${dpsPct}%)`,
        true
      )
    );

    // 2. Avg Hit
    const avgLabel = isMultiProj ? 'Avg Hit (per Proj)' : 'Avg Hit';
    rows.push(
      formatPreviewRow(
        avgLabel,
        `${beforeAvg} → ${afterAvg}`,
        avgDiff,
        avgDiff === 0 ? '0' : `${avgDiff > 0 ? '+' : ''}${avgDiff}`,
        true
      )
    );

    // 3. Hit Range
    rows.push(
      `<div class="tt-compare-row"><span>Hit Range</span><span class="tt-compare-vals"><span class="tt-metric-val">${beforeM.minHit}–${beforeM.maxHit} → ${afterM.minHit}–${afterM.maxHit}</span></span></div>`
    );

    // 4. Mana Cost (higher mana cost is a negative tradeoff)
    const manaDiff = after.manaCost - before.manaCost;
    rows.push(
      formatPreviewRow(
        'Mana Cost',
        `${before.manaCost} → ${after.manaCost}`,
        manaDiff,
        manaDiff === 0 ? '0' : `${manaDiff > 0 ? '+' : ''}${manaDiff}`,
        false
      )
    );

    // 5. Cooldown (lower cooldown is better)
    const cdDiff = Number((after.cooldown - before.cooldown).toFixed(2));
    if (Math.abs(cdDiff) >= 0.005) {
      rows.push(
        formatPreviewRow(
          'Cooldown',
          `${before.cooldown}s → ${after.cooldown}s`,
          cdDiff,
          `${cdDiff > 0 ? '+' : ''}${cdDiff}s`,
          false
        )
      );
    }

    // 6. AoE Radius
    const aoeDiff = after.radius - before.radius;
    if (aoeDiff !== 0) {
      rows.push(
        formatPreviewRow(
          'AoE Radius',
          `${before.radius} → ${after.radius}`,
          aoeDiff,
          `${aoeDiff > 0 ? '+' : ''}${aoeDiff}`,
          true
        )
      );
    }

    // 7. Projectiles
    const projDiff = after.projectileCount - before.projectileCount;
    if (projDiff !== 0) {
      rows.push(
        formatPreviewRow(
          'Projectiles',
          `${before.projectileCount} → ${after.projectileCount}`,
          projDiff,
          `${projDiff > 0 ? '+' : ''}${projDiff}`,
          true
        )
      );
    }

    // 8. Chains
    const chainDiff = after.chainCount - before.chainCount;
    if (chainDiff !== 0) {
      rows.push(
        formatPreviewRow(
          'Chains',
          `${before.chainCount} → ${after.chainCount}`,
          chainDiff,
          `${chainDiff > 0 ? '+' : ''}${chainDiff}`,
          true
        )
      );
    }

    // 9. Crit Chance
    const beforeCrit = Math.round(beforeM.critChance * 100);
    const afterCrit = Math.round(afterM.critChance * 100);
    const critDiff = afterCrit - beforeCrit;
    if (critDiff !== 0) {
      rows.push(
        formatPreviewRow(
          'Crit Chance',
          `${beforeCrit}% → ${afterCrit}%`,
          critDiff,
          `${critDiff > 0 ? '+' : ''}${critDiff}%`,
          true
        )
      );
    }

    // 10. Crit Multiplier
    const beforeMult = Math.round(beforeM.critMultiplier * 100);
    const afterMult = Math.round(afterM.critMultiplier * 100);
    const multDiff = afterMult - beforeMult;
    if (multDiff !== 0) {
      rows.push(
        formatPreviewRow(
          'Crit Mult',
          `${beforeMult}% → ${afterMult}%`,
          multDiff,
          `${multDiff > 0 ? '+' : ''}${multDiff}%`,
          true
        )
      );
    }

    const headerTitle = replacedGem
      ? `Replace: ${replacedGem.shortName} → ${gem.name}`
      : `Preview: ${gem.name} → ${skill.name}`;
    const headerSub = replacedGem
      ? `${skill.name} · Click socket to replace · Unmitigated`
      : 'Click socket to link · Unmitigated';

    this.el.className = 'arpg-tooltip tooltip-magic';
    this.el.innerHTML = `
      <div class="tt-header rarity-magic">
        <div class="tt-title">${escapeHtml(headerTitle)}</div>
        <div class="tt-subtitle">${escapeHtml(headerSub)}</div>
      </div>
      <div class="tt-body">
        <div class="tt-compare-list">${rows.join('')}</div>
      </div>
    `;
    this.position(clientX, clientY);
  }

  public showSocketIncompatibility(
    gem: SupportGemDefinition,
    skill: SkillDefinition,
    reason: string,
    clientX: number,
    clientY: number
  ): void {
    const reqTags =
      gem.compatibleTags.length > 0
        ? `Requires: ${gem.compatibleTags.join(', ').toUpperCase()}`
        : 'Cannot link here';

    this.el.className = 'arpg-tooltip tooltip-incompatible';
    this.el.innerHTML = `
      <div class="tt-header rarity-normal">
        <div class="tt-title">${escapeHtml(gem.name)} ✕ ${escapeHtml(skill.name)}</div>
        <div class="tt-subtitle">Incompatible Socket · ${escapeHtml(reqTags)}</div>
      </div>
      <div class="tt-body">
        <div class="tt-delta-neg">${escapeHtml(reason)}</div>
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

function formatPreviewRow(
  label: string,
  transition: string,
  rawDiff: number,
  deltaText: string,
  higherIsBetter: boolean
): string {
  if (Math.abs(rawDiff) < 0.001) {
    return `<div class="tt-compare-row"><span>${escapeHtml(label)}</span><span class="tt-compare-vals"><span class="tt-metric-val">${escapeHtml(transition)}</span> <span class="tt-delta-neutral">—</span></span></div>`;
  }
  const isPositive = higherIsBetter ? rawDiff > 0 : rawDiff < 0;
  const cls = isPositive ? 'tt-delta-pos' : 'tt-delta-neg';
  const arrow = isPositive ? '▲' : '▼';
  return `<div class="tt-compare-row"><span>${escapeHtml(label)}</span><span class="tt-compare-vals"><span class="tt-metric-val">${escapeHtml(transition)}</span> <span class="${cls}">${arrow} ${escapeHtml(deltaText)}</span></span></div>`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
