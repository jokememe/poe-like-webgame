import { computeSkillMetrics, SKILL_ORDER, SKILLS } from '../game/combat';
import { getEffectiveSkill, previewSkillWithSocketedGem } from '../game/engine';
import {
  findGemSocketLocation,
  isSupportGemCompatible,
  SOCKETS_PER_SKILL,
  SUPPORT_GEMS,
} from '../game/gems';
import type { GameState, SkillId, SupportGemItem } from '../game/types';
import { SKILL_SVG_ICONS } from './icons';
import type { TooltipController } from './tooltip';

export interface GemPanelCallbacks {
  onSocketGem: (skillId: SkillId, socketIndex: number, gemId: string) => void;
  onUnsocketGem: (skillId: SkillId, socketIndex: number) => void;
  onClose: () => void;
}

export class GemPanel {
  private panelEl: HTMLDivElement;
  private skillsListEl: HTMLElement;
  private stashGridEl: HTMLElement;
  private statusEl: HTMLElement;
  private open = false;
  private selectedGemId: string | null = null;
  private lastSignature = '';

  constructor(
    root: HTMLElement,
    private callbacks: GemPanelCallbacks,
    private tooltip: TooltipController
  ) {
    this.panelEl = document.createElement('div');
    this.panelEl.className = 'side-panel gem-panel hidden';
    this.panelEl.innerHTML = `
      <div class="panel-header">
        <h3>Skill &amp; Support Gems</h3>
        <button id="btn-close-gems" class="close-btn" type="button">✕</button>
      </div>
      <div id="gem-panel-status" class="gem-status-hint">
        Select a Support Gem below, then click any compatible Skill Socket to link it. Click a linked socket to unsocket.
      </div>
      <div class="panel-section">
        <div class="section-title">Active Skill Links <span class="section-hint">(3 Support Sockets each)</span></div>
        <div id="gem-skills-list" class="gem-skills-list"></div>
      </div>
      <div class="panel-section">
        <div class="section-title">Support Gem Stash <span class="section-hint">(Dropped by Elites, Chests &amp; Boss)</span></div>
        <div id="gem-stash-grid" class="gem-stash-grid"></div>
      </div>
    `;
    root.appendChild(this.panelEl);

    this.skillsListEl = this.panelEl.querySelector('#gem-skills-list')!;
    this.stashGridEl = this.panelEl.querySelector('#gem-stash-grid')!;
    this.statusEl = this.panelEl.querySelector('#gem-panel-status')!;

    this.panelEl.querySelector('#btn-close-gems')!.addEventListener('click', () => {
      this.callbacks.onClose();
    });
    this.panelEl.addEventListener('mousedown', (e) => e.stopPropagation());
    this.panelEl.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  public isOpen(): boolean {
    return this.open;
  }

  public setOpen(open: boolean, state?: GameState): void {
    this.open = open;
    this.panelEl.classList.toggle('hidden', !open);
    if (!open) {
      this.selectedGemId = null;
      this.tooltip.hide();
    } else if (state) {
      this.lastSignature = '';
      this.render(state);
    }
  }

  public forceRender(state: GameState): void {
    this.lastSignature = '';
    this.render(state);
  }

  public render(state: GameState): void {
    if (!this.open) return;

    const { player } = state;
    const sig = JSON.stringify({
      links: player.skillLinks,
      gems: player.supportGems.map((g) => g.id),
      sel: this.selectedGemId,
      buffs: player.activeBuffs.map((b) => b.kind),
      stats: {
        atk: player.stats.attackDamage,
        spl: player.stats.spellDamage,
        cc: player.stats.critChance,
        cm: player.stats.critMultiplier,
      },
    });
    if (sig === this.lastSignature) return;
    this.lastSignature = sig;

    const selectedGem: SupportGemItem | null =
      player.supportGems.find((g) => g.id === this.selectedGemId) ?? null;

    if (selectedGem) {
      const def = SUPPORT_GEMS[selectedGem.kind];
      this.statusEl.textContent = `Selected: ${def.name} — Click a highlighted socket on a compatible skill to link.`;
      this.statusEl.classList.add('has-selection');
    } else {
      this.statusEl.textContent =
        'Click a Support Gem below to select it, then click a Skill Socket to link. Click a filled socket to unsocket.';
      this.statusEl.classList.remove('has-selection');
    }

    // 1. Render Active Skills + their 3 Support Sockets
    this.skillsListEl.innerHTML = '';
    for (const skillId of SKILL_ORDER) {
      const eff = getEffectiveSkill(state, skillId);
      const metrics = computeSkillMetrics(player.stats, eff);
      const def = SKILLS[skillId];
      const compatible = selectedGem ? isSupportGemCompatible(skillId, selectedGem.kind) : false;

      const card = document.createElement('div');
      card.className = `gem-skill-card ${selectedGem && compatible ? 'is-compatible' : ''}`;

      const statsBits: string[] = [
        `<span class="gem-skill-dps">${Math.round(metrics.dps)} DPS</span>`,
        `Avg ${Math.round(metrics.avgHit)}`,
        `Mana ${eff.manaCost}`,
        `CD ${eff.cooldown}s`,
      ];
      if (skillId === 'fireball' && eff.projectileCount > 1) {
        statsBits.push(`${eff.projectileCount} Proj`);
      }
      if (eff.chainCount > 0) {
        statsBits.push(`Chain +${eff.chainCount}`);
      }

      card.innerHTML = `
        <div class="gem-skill-head">
          <div class="gem-skill-title-wrap">
            <span class="gem-skill-icon">${SKILL_SVG_ICONS[skillId]}</span>
            <div class="gem-skill-text">
              <div class="gem-skill-name-row">
                <span class="gem-skill-name">${def.name}</span>
                ${selectedGem && compatible ? '<span class="gem-compat-badge">Compatible</span>' : ''}
              </div>
              <div class="gem-skill-stats">${statsBits.join(' · ')}</div>
            </div>
          </div>
          <div class="gem-sockets-row"></div>
        </div>
      `;

      const socketsRow = card.querySelector('.gem-sockets-row')!;
      const linkedIds = player.skillLinks[skillId];

      for (let idx = 0; idx < SOCKETS_PER_SKILL; idx++) {
        const gemId = linkedIds[idx];
        const linkedGem = gemId ? player.supportGems.find((g) => g.id === gemId) ?? null : null;
        const gemDef = linkedGem ? SUPPORT_GEMS[linkedGem.kind] : null;

        const socketBtn = document.createElement('button');
        socketBtn.type = 'button';
        socketBtn.className = `gem-socket ${gemDef ? `filled gem-color-${gemDef.color}` : 'empty'} ${selectedGem && compatible ? 'can-accept' : ''}`;
        socketBtn.innerHTML = gemDef
          ? `<span class="gem-socket-abbr">${gemDef.shortName}</span>`
          : `<span class="gem-socket-plus">+</span>`;

        socketBtn.addEventListener('click', () => {
          this.tooltip.hide();
          if (selectedGem) {
            if (isSupportGemCompatible(skillId, selectedGem.kind)) {
              this.callbacks.onSocketGem(skillId, idx, selectedGem.id);
              this.selectedGemId = null;
              this.forceRender(state);
            }
          } else if (linkedGem) {
            this.callbacks.onUnsocketGem(skillId, idx);
            this.forceRender(state);
          }
        });

        socketBtn.addEventListener('mousemove', (e) => {
          if (selectedGem) {
            if (linkedGem && linkedGem.id === selectedGem.id && gemDef) {
              this.tooltip.showSupportGem(
                gemDef,
                e.clientX,
                e.clientY,
                'Already linked in this socket'
              );
              return;
            }
            const selectedDef = SUPPORT_GEMS[selectedGem.kind];
            const preview = previewSkillWithSocketedGem(state, skillId, idx, selectedGem.id);
            if (preview.ok && preview.before && preview.after) {
              this.tooltip.showSkillSocketPreview(
                {
                  skill: def,
                  gem: selectedDef,
                  replacedGem: preview.replacedGem ? SUPPORT_GEMS[preview.replacedGem.kind] : null,
                  before: preview.before,
                  after: preview.after,
                  stats: state.player.stats,
                },
                e.clientX,
                e.clientY
              );
            } else {
              this.tooltip.showSocketIncompatibility(
                selectedDef,
                def,
                preview.reason ?? `${selectedDef.name} cannot support ${def.name}`,
                e.clientX,
                e.clientY
              );
            }
          } else if (gemDef) {
            this.tooltip.showSupportGem(gemDef, e.clientX, e.clientY, 'Click to unsocket');
          }
        });
        socketBtn.addEventListener('mouseleave', () => this.tooltip.hide());

        socketsRow.appendChild(socketBtn);
        if (idx < SOCKETS_PER_SKILL - 1) {
          const linkBar = document.createElement('span');
          linkBar.className = `gem-link-bar ${linkedIds[idx] && linkedIds[idx + 1] ? 'active' : ''}`;
          socketsRow.appendChild(linkBar);
        }
      }

      this.skillsListEl.appendChild(card);
    }

    // 2. Render Owned Support Gems Stash
    this.stashGridEl.innerHTML = '';
    for (const gem of player.supportGems) {
      const def = SUPPORT_GEMS[gem.kind];
      const loc = findGemSocketLocation(player.skillLinks, gem.id);
      const isSelected = this.selectedGemId === gem.id;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `gem-stash-item gem-color-${def.color} ${isSelected ? 'selected' : ''} ${loc ? 'socketed' : ''}`;
      btn.innerHTML = `
        <span class="gem-orb gem-orb-${def.color}"></span>
        <span class="gem-stash-info">
          <span class="gem-stash-name">${def.name}</span>
          <span class="gem-stash-meta">${loc ? `Linked: ${SKILLS[loc.skillId].name}` : `Mana ×${def.manaMultiplier.toFixed(2)}`}</span>
        </span>
      `;

      btn.addEventListener('click', () => {
        this.selectedGemId = this.selectedGemId === gem.id ? null : gem.id;
        this.forceRender(state);
      });
      btn.addEventListener('mousemove', (e) =>
        this.tooltip.showSupportGem(
          def,
          e.clientX,
          e.clientY,
          loc ? `Linked to ${SKILLS[loc.skillId].name} · Click to move` : 'Click to select and socket'
        )
      );
      btn.addEventListener('mouseleave', () => this.tooltip.hide());

      this.stashGridEl.appendChild(btn);
    }
  }
}
