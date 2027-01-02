import { SKILL_ORDER, SKILLS } from '../game/combat';
import { getEffectiveSkill } from '../game/engine';
import { SUPPORT_GEMS } from '../game/gems';
import { getLootFilterPresetLabel, LOOT_FILTER_PRESETS } from '../game/lootFilter';
import type { GameState, LootFilterPreset, SkillId } from '../game/types';
import {
  FLASK_SVG_ICONS,
  GLOBE_FILIGREE_SVG,
  HUD_SVG_ICONS,
  SKILL_SVG_ICONS,
} from './icons';
import type { TooltipController } from './tooltip';

export interface HudCallbacks {
  onCastSkill: (skillId: SkillId) => void;
  onUseFlask: (kind: 'life' | 'mana') => void;
  onToggleInventory: () => void;
  onToggleGems: () => void;
  onTogglePassiveTree: () => void;
  onToggleMinimap: () => void;
  onToggleHelp: () => void;
  onToggleMute: () => void;
  onSelectLootFilter: (preset: LootFilterPreset) => void;
  onRestart: () => void;
}

export class HudView {
  private floorEl!: HTMLElement;
  private killsEl!: HTMLElement;
  private levelEl!: HTMLElement;
  private buffsEl!: HTMLElement;
  private waveBannerEl!: HTMLElement;
  private bossBarEl!: HTMLElement;
  private bossNameEl!: HTMLElement;
  private bossPhaseEl!: HTMLElement;
  private bossTrailEl!: HTMLElement;
  private bossFillEl!: HTMLElement;
  private bossHpTextEl!: HTMLElement;
  private bossTrailPct = 100;
  private lastBossId: string | null = null;
  private targetBarEl!: HTMLElement;
  private targetNameEl!: HTMLElement;
  private targetModsEl!: HTMLElement;
  private targetFillEl!: HTMLElement;
  private lifeGlobeWrapEl!: HTMLElement;
  private lifeFillEl!: HTMLElement;
  private lifeTextEl!: HTMLElement;
  private manaFillEl!: HTMLElement;
  private manaTextEl!: HTMLElement;
  private xpFillEl!: HTMLElement;
  private xpTextEl!: HTMLElement;
  private passiveBadgeEl!: HTMLElement;
  private gemBadgeEl!: HTMLElement;
  private lifeFlaskBtnEl!: HTMLButtonElement;
  private manaFlaskBtnEl!: HTMLButtonElement;
  private lifeFlaskFillEl!: HTMLElement;
  private manaFlaskFillEl!: HTMLElement;
  private lifeFlaskChargesEl!: HTMLElement;
  private manaFlaskChargesEl!: HTMLElement;
  private muteBtnEl!: HTMLButtonElement;
  private muteIconEl!: HTMLElement;
  private muteLabelEl!: HTMLElement;
  private topRightEl!: HTMLElement;
  private lootFilterWrapEl!: HTMLElement;
  private lootFilterBtnEl!: HTMLButtonElement;
  private lootFilterMenuEl!: HTMLElement;
  private lootStatusPillEl!: HTMLElement;
  private lootFilterOptionEls: Partial<Record<LootFilterPreset, HTMLButtonElement>> = {};
  private lootFilterOpen = false;
  private lastLootFilterKey = '';
  private skillEls: Record<
    SkillId,
    {
      btn: HTMLButtonElement;
      manaEl: HTMLElement;
      pipsEl: HTMLElement;
      cdOverlay: HTMLElement;
      cdText: HTMLElement;
    }
  > = {} as Record<
    SkillId,
    {
      btn: HTMLButtonElement;
      manaEl: HTMLElement;
      pipsEl: HTMLElement;
      cdOverlay: HTMLElement;
      cdText: HTMLElement;
    }
  >;
  private deathOverlayEl!: HTMLElement;
  private deathSummaryEl!: HTMLElement;
  private helpModalEl!: HTMLElement;
  private helpOpen = false;
  private latestState: GameState | null = null;

  constructor(
    root: HTMLElement,
    private callbacks: HudCallbacks,
    private tooltip: TooltipController
  ) {
    root.innerHTML = `
      <div class="hud-top-left">
        <div class="hud-crest">
          <div class="hud-game-title">ASHEN PATH</div>
          <div class="hud-meta-row">
            <span>Floor <strong id="hud-floor">1</strong></span>
            <span>Slain <strong id="hud-kills">0</strong></span>
            <span>Lv <strong id="hud-level">1</strong></span>
          </div>
        </div>
        <div id="hud-buffs" class="hud-buffs"></div>
      </div>

      <div class="hud-top-center">
        <div id="hud-boss-bar" class="boss-bar hidden">
          <div class="boss-bar-header">
            <span class="boss-title-wrap">
              <span class="boss-sigil">❖</span>
              <span id="hud-boss-name" class="boss-name">Malakor, the Ashen Warden</span>
            </span>
            <span id="hud-boss-phase" class="boss-phase">PHASE I</span>
          </div>
          <div class="boss-hp-track">
            <div id="hud-boss-trail" class="boss-hp-trail"></div>
            <div id="hud-boss-fill" class="boss-hp-fill"></div>
            <div class="boss-phase-notch" title="Phase II Threshold (50% HP)"></div>
            <div id="hud-boss-hp-text" class="boss-hp-text">520 / 520</div>
          </div>
        </div>

        <div id="hud-target-bar" class="target-bar hidden">
          <div id="hud-target-name" class="target-name">Enemy</div>
          <div id="hud-target-mods" class="target-mods"></div>
          <div class="target-hp-track">
            <div id="hud-target-fill" class="target-hp-fill"></div>
          </div>
        </div>
        <div id="hud-wave-banner" class="wave-banner hidden">FLOOR 1</div>
      </div>

      <div class="hud-top-right">
        <div class="hud-top-right-row">
          <button id="btn-inventory" class="hud-nav-btn" type="button">
            ${HUD_SVG_ICONS.inventory}
            <span>Inventory</span>
            <kbd>I</kbd>
          </button>
          <button id="btn-gems" class="hud-nav-btn" type="button">
            ${HUD_SVG_ICONS.gems}
            <span>Gems</span>
            <kbd>K</kbd>
            <span id="gem-count-badge" class="badge gem-badge">3</span>
          </button>
          <button id="btn-passives" class="hud-nav-btn" type="button">
            ${HUD_SVG_ICONS.passives}
            <span>Passives</span>
            <kbd>P</kbd>
            <span id="passive-points-badge" class="badge hidden">1</span>
          </button>
          <button id="btn-minimap" class="hud-nav-btn" type="button">
            ${HUD_SVG_ICONS.map}
            <span>Map</span>
            <kbd>Tab</kbd>
          </button>
          <button id="btn-help" class="hud-nav-btn" type="button">
            ${HUD_SVG_ICONS.help}
            <span>Controls</span>
            <kbd>H</kbd>
          </button>
          <button id="btn-mute" class="hud-nav-btn" type="button" aria-label="Toggle Audio" aria-pressed="false" title="Toggle Audio (M)">
            <span id="mute-icon-wrap" class="mute-icon-wrap">${HUD_SVG_ICONS.audioOn}</span>
            <span id="mute-label">Audio</span>
            <kbd>M</kbd>
          </button>
          <div id="loot-filter-wrap" class="loot-filter-wrap">
            <button id="btn-loot-filter" class="hud-nav-btn loot-filter-btn" type="button" aria-haspopup="menu" aria-expanded="false" title="Loot Filter Preset (Support Gems always shown)">
              ${HUD_SVG_ICONS.filter}
              <span>Loot Filter</span>
              ${HUD_SVG_ICONS.chevronDown}
            </button>
            <div id="loot-filter-menu" class="loot-filter-menu hidden" role="menu" aria-label="Loot Filter Presets">
              ${LOOT_FILTER_PRESETS.map(
                (preset) => `
                  <button
                    class="loot-filter-option"
                    type="button"
                    role="menuitemradio"
                    aria-checked="false"
                    data-preset="${preset.id}"
                  >
                    <span>${preset.label}</span>
                    <span class="loot-filter-check" aria-hidden="true">✓</span>
                  </button>
                `
              ).join('')}
            </div>
          </div>
        </div>
        <div id="loot-status-pill" class="loot-status-pill" aria-live="polite">
          Filter: <strong class="loot-status-preset">All</strong> · Z Toggle Labels · Hold Alt to Peek
        </div>
      </div>

      <div class="hud-bottom">
        <div class="hud-dock">
          <div id="life-globe-wrap" class="globe-wrap life-globe-wrap">
            <div class="globe-frame">
              <div class="globe life-globe">
                <div id="life-globe-fill" class="globe-fill life-fill">
                  <div class="globe-wave wave-back"></div>
                  <div class="globe-wave wave-front"></div>
                  <div class="globe-bubbles">
                    <span class="bubble b1"></span>
                    <span class="bubble b2"></span>
                    <span class="bubble b3"></span>
                  </div>
                </div>
                <div class="globe-inner-shadow"></div>
                <div class="globe-gloss"></div>
                <div id="life-globe-text" class="globe-text">120 / 120</div>
              </div>
              ${GLOBE_FILIGREE_SVG}
            </div>
            <div class="globe-label">LIFE</div>
          </div>

          <div class="hud-center-console">
            <div class="action-row">
              <div class="flask-group">
                <button id="btn-life-flask" class="flask-btn life-flask" type="button" title="Life Flask (F)">
                  <span id="life-flask-fill" class="flask-level-fill life-level"></span>
                  <span class="flask-icon">${FLASK_SVG_ICONS.life}</span>
                  <span id="life-flask-charges" class="flask-charges">3/3</span>
                  <span class="slot-key">F</span>
                </button>
                <button id="btn-mana-flask" class="flask-btn mana-flask" type="button" title="Mana Flask (G)">
                  <span id="mana-flask-fill" class="flask-level-fill mana-level"></span>
                  <span class="flask-icon">${FLASK_SVG_ICONS.mana}</span>
                  <span id="mana-flask-charges" class="flask-charges">3/3</span>
                  <span class="slot-key">G</span>
                </button>
              </div>

              <div class="skill-bar" id="skill-bar"></div>
            </div>

            <div class="xp-bar-wrap">
              <div id="xp-bar-fill" class="xp-bar-fill"></div>
              <div class="xp-bar-notches" aria-hidden="true"></div>
              <div id="xp-bar-text" class="xp-bar-text">XP 0 / 75</div>
            </div>
          </div>

          <div class="globe-wrap mana-globe-wrap">
            <div class="globe-frame">
              <div class="globe mana-globe">
                <div id="mana-globe-fill" class="globe-fill mana-fill">
                  <div class="globe-wave wave-back"></div>
                  <div class="globe-wave wave-front"></div>
                  <div class="globe-bubbles">
                    <span class="bubble b1"></span>
                    <span class="bubble b2"></span>
                    <span class="bubble b3"></span>
                  </div>
                </div>
                <div class="globe-inner-shadow"></div>
                <div class="globe-gloss"></div>
                <div id="mana-globe-text" class="globe-text">70 / 70</div>
              </div>
              ${GLOBE_FILIGREE_SVG}
            </div>
            <div class="globe-label">MANA</div>
          </div>
        </div>
      </div>

      <div id="death-overlay" class="modal-backdrop hidden">
        <div class="death-modal">
          <h2>YOU HAVE PERISHED</h2>
          <p id="death-summary">Slain in the Ashen Crypt.</p>
          <button id="btn-restart" class="primary-btn" type="button">Resurrect &amp; Restart</button>
        </div>
      </div>

      <div id="help-modal" class="modal-backdrop hidden">
        <div class="help-modal">
          <div class="panel-header">
            <h3>Controls &amp; Dungeon Guide</h3>
            <button id="btn-close-help" class="close-btn" type="button">✕</button>
          </div>
          <div class="controls-grid">
            <div class="ctrl-row"><kbd>WASD / Arrows</kbd><span>Move Exile smoothly (isometric aligned)</span></div>
            <div class="ctrl-row"><kbd>LMB / Hold</kbd><span>Target enemy (combat priority), move, loot, or interact</span></div>
            <div class="ctrl-row"><kbd>Q / 1</kbd><span>Cleave — Melee arc, shatters barrels &amp; urns</span></div>
            <div class="ctrl-row"><kbd>RMB / 2</kbd><span>Fireball — Explosive projectile (link LMP/Chain)</span></div>
            <div class="ctrl-row"><kbd>E / 3</kbd><span>Frost Nova — Chilling AoE ring / Interact</span></div>
            <div class="ctrl-row"><kbd>Space / R / 4</kbd><span>Flame Dash — Blink + invulnerability frames</span></div>
            <div class="ctrl-row"><kbd>F / G</kbd><span>Drink Life / Mana Flask (refills on kills)</span></div>
            <div class="ctrl-row"><kbd>Z</kbd><span>Toggle ground loot labels on / off</span></div>
            <div class="ctrl-row"><kbd>Alt (Hold)</kbd><span>Peek at all hidden &amp; filtered ground loot</span></div>
            <div class="ctrl-row"><kbd>X</kbd><span>Quick-loot nearest visible ground item or Support Gem</span></div>
            <div class="ctrl-row"><kbd>Loot Filter</kbd><span>Top-right preset (All, Magic+, Rare+, Unique+; Gems always shown)</span></div>
            <div class="ctrl-row"><kbd>Tab</kbd><span>Toggle translucent Overlay Minimap</span></div>
            <div class="ctrl-row"><kbd>K</kbd><span>Skill &amp; Support Gems Linking Panel</span></div>
            <div class="ctrl-row"><kbd>I</kbd><span>Inventory &amp; Equipment (hover to compare)</span></div>
            <div class="ctrl-row"><kbd>P / T</kbd><span>Passive Skill Tree (Pan &amp; Zoom)</span></div>
            <div class="ctrl-row"><kbd>M</kbd><span>Toggle Audio Mute</span></div>
            <div class="ctrl-row"><kbd>Esc</kbd><span>Close active panel or overlay</span></div>
          </div>
        </div>
      </div>
    `;

    this.floorEl = root.querySelector('#hud-floor')!;
    this.killsEl = root.querySelector('#hud-kills')!;
    this.levelEl = root.querySelector('#hud-level')!;
    this.buffsEl = root.querySelector('#hud-buffs')!;
    this.waveBannerEl = root.querySelector('#hud-wave-banner')!;
    this.bossBarEl = root.querySelector('#hud-boss-bar')!;
    this.bossNameEl = root.querySelector('#hud-boss-name')!;
    this.bossPhaseEl = root.querySelector('#hud-boss-phase')!;
    this.bossTrailEl = root.querySelector('#hud-boss-trail')!;
    this.bossFillEl = root.querySelector('#hud-boss-fill')!;
    this.bossHpTextEl = root.querySelector('#hud-boss-hp-text')!;
    this.targetBarEl = root.querySelector('#hud-target-bar')!;
    this.targetNameEl = root.querySelector('#hud-target-name')!;
    this.targetModsEl = root.querySelector('#hud-target-mods')!;
    this.targetFillEl = root.querySelector('#hud-target-fill')!;
    this.lifeGlobeWrapEl = root.querySelector('#life-globe-wrap')!;
    this.lifeFillEl = root.querySelector('#life-globe-fill')!;
    this.lifeTextEl = root.querySelector('#life-globe-text')!;
    this.manaFillEl = root.querySelector('#mana-globe-fill')!;
    this.manaTextEl = root.querySelector('#mana-globe-text')!;
    this.xpFillEl = root.querySelector('#xp-bar-fill')!;
    this.xpTextEl = root.querySelector('#xp-bar-text')!;
    this.passiveBadgeEl = root.querySelector('#passive-points-badge')!;
    this.gemBadgeEl = root.querySelector('#gem-count-badge')!;
    this.lifeFlaskBtnEl = root.querySelector('#btn-life-flask')!;
    this.manaFlaskBtnEl = root.querySelector('#btn-mana-flask')!;
    this.lifeFlaskFillEl = root.querySelector('#life-flask-fill')!;
    this.manaFlaskFillEl = root.querySelector('#mana-flask-fill')!;
    this.lifeFlaskChargesEl = root.querySelector('#life-flask-charges')!;
    this.manaFlaskChargesEl = root.querySelector('#mana-flask-charges')!;
    this.muteBtnEl = root.querySelector('#btn-mute')!;
    this.muteIconEl = root.querySelector('#mute-icon-wrap')!;
    this.muteLabelEl = root.querySelector('#mute-label')!;
    this.topRightEl = root.querySelector('.hud-top-right')!;
    this.lootFilterWrapEl = root.querySelector('#loot-filter-wrap')!;
    this.lootFilterBtnEl = root.querySelector('#btn-loot-filter')!;
    this.lootFilterMenuEl = root.querySelector('#loot-filter-menu')!;
    this.lootStatusPillEl = root.querySelector('#loot-status-pill')!;
    this.deathOverlayEl = root.querySelector('#death-overlay')!;
    this.deathSummaryEl = root.querySelector('#death-summary')!;
    this.helpModalEl = root.querySelector('#help-modal')!;

    const skillBar = root.querySelector('#skill-bar')!;
    for (const skillId of SKILL_ORDER) {
      const def = SKILLS[skillId];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `skill-slot skill-${skillId}`;
      btn.innerHTML = `
        <span class="skill-icon">${SKILL_SVG_ICONS[skillId]}</span>
        <span class="skill-mana">${def.manaCost > 0 ? def.manaCost : ''}</span>
        <span class="skill-link-pips"></span>
        <span class="slot-key">${def.hotkey.split(' ')[0]}</span>
        <div class="skill-cd-overlay"></div>
        <div class="skill-cd-text"></div>
      `;
      btn.addEventListener('click', () => this.callbacks.onCastSkill(skillId));
      btn.addEventListener('mousemove', (e) => {
        const eff = this.latestState ? getEffectiveSkill(this.latestState, skillId) : undefined;
        this.tooltip.showSkill(def, e.clientX, e.clientY, eff);
      });
      btn.addEventListener('mouseleave', () => this.tooltip.hide());
      skillBar.appendChild(btn);

      this.skillEls[skillId] = {
        btn,
        manaEl: btn.querySelector('.skill-mana')!,
        pipsEl: btn.querySelector('.skill-link-pips')!,
        cdOverlay: btn.querySelector('.skill-cd-overlay')!,
        cdText: btn.querySelector('.skill-cd-text')!,
      };
    }

    root.querySelector('#btn-life-flask')!.addEventListener('click', () =>
      this.callbacks.onUseFlask('life')
    );
    root.querySelector('#btn-mana-flask')!.addEventListener('click', () =>
      this.callbacks.onUseFlask('mana')
    );
    root.querySelector('#btn-inventory')!.addEventListener('click', () =>
      this.callbacks.onToggleInventory()
    );
    root.querySelector('#btn-gems')!.addEventListener('click', () =>
      this.callbacks.onToggleGems()
    );
    root.querySelector('#btn-passives')!.addEventListener('click', () =>
      this.callbacks.onTogglePassiveTree()
    );
    root.querySelector('#btn-minimap')!.addEventListener('click', () =>
      this.callbacks.onToggleMinimap()
    );
    root.querySelector('#btn-help')!.addEventListener('click', () => this.callbacks.onToggleHelp());
    root.querySelector('#btn-mute')!.addEventListener('click', () => this.callbacks.onToggleMute());
    root.querySelector('#btn-close-help')!.addEventListener('click', () =>
      this.callbacks.onToggleHelp()
    );
    root.querySelector('#btn-restart')!.addEventListener('click', () => this.callbacks.onRestart());

    this.lootFilterBtnEl.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setLootFilterOpen(!this.lootFilterOpen);
    });

    for (const preset of LOOT_FILTER_PRESETS) {
      const btn = this.lootFilterMenuEl.querySelector<HTMLButtonElement>(
        `[data-preset="${preset.id}"]`
      );
      if (btn) {
        this.lootFilterOptionEls[preset.id] = btn;
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.callbacks.onSelectLootFilter(preset.id);
          this.setLootFilterOpen(false);
        });
      }
    }

    document.addEventListener('mousedown', (e) => {
      if (this.lootFilterOpen && !this.lootFilterWrapEl.contains(e.target as Node)) {
        this.setLootFilterOpen(false);
      }
    });
  }

  public setLootFilterOpen(open: boolean): void {
    this.lootFilterOpen = open;
    this.lootFilterMenuEl.classList.toggle('hidden', !open);
    this.lootFilterBtnEl.classList.toggle('is-open', open);
    this.topRightEl.classList.toggle('is-filter-menu-open', open);
    this.lootFilterBtnEl.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  public isLootFilterOpen(): boolean {
    return this.lootFilterOpen;
  }

  public setMuted(muted: boolean): void {
    this.muteBtnEl.setAttribute('aria-pressed', muted ? 'true' : 'false');
    this.muteBtnEl.classList.toggle('is-muted', muted);
    this.muteIconEl.innerHTML = muted ? HUD_SVG_ICONS.audioOff : HUD_SVG_ICONS.audioOn;
    this.muteLabelEl.textContent = muted ? 'Muted' : 'Audio';
  }

  public setHelpOpen(open: boolean): void {
    this.helpOpen = open;
    this.helpModalEl.classList.toggle('hidden', !open);
  }

  public isHelpOpen(): boolean {
    return this.helpOpen;
  }

  public update(state: GameState): void {
    this.latestState = state;
    const { player } = state;

    this.floorEl.textContent = `${state.floor}`;
    this.killsEl.textContent = `${state.kills}`;
    this.levelEl.textContent = `${player.level}`;

    // Active Shrine Buff pills
    if (player.activeBuffs.length > 0) {
      this.buffsEl.innerHTML = player.activeBuffs
        .map(
          (b) =>
            `<div class="buff-pill buff-${b.kind}"><span>${b.kind.toUpperCase()}</span><strong>${Math.ceil(b.remaining)}s</strong></div>`
        )
        .join('');
    } else if (this.buffsEl.innerHTML !== '') {
      this.buffsEl.innerHTML = '';
    }

    // Life & Mana globes + Low-HP danger pulse
    const lifePct = Math.max(0, Math.min(100, (player.life / Math.max(1, player.stats.maxLife)) * 100));
    const manaPct = Math.max(0, Math.min(100, (player.mana / Math.max(1, player.stats.maxMana)) * 100));
    this.lifeFillEl.style.height = `${lifePct}%`;
    this.lifeTextEl.textContent = `${Math.ceil(player.life)} / ${player.stats.maxLife}`;
    this.lifeGlobeWrapEl.classList.toggle('is-low-life', lifePct > 0 && lifePct <= 35);
    this.manaFillEl.style.height = `${manaPct}%`;
    this.manaTextEl.textContent = `${Math.floor(player.mana)} / ${player.stats.maxMana}`;

    // XP Bar
    const xpPct = Math.max(0, Math.min(100, (player.xp / Math.max(1, player.xpToNext)) * 100));
    this.xpFillEl.style.width = `${xpPct}%`;
    this.xpTextEl.textContent = `Level ${player.level} · XP ${player.xp} / ${player.xpToNext} (${Math.floor(xpPct)}%)`;

    // Flasks with visual fill level & empty state
    this.lifeFlaskChargesEl.textContent = `${player.lifeFlask.charges}/${player.lifeFlask.maxCharges}`;
    this.manaFlaskChargesEl.textContent = `${player.manaFlask.charges}/${player.manaFlask.maxCharges}`;
    const lifeFlaskPct = (player.lifeFlask.charges / Math.max(1, player.lifeFlask.maxCharges)) * 100;
    const manaFlaskPct = (player.manaFlask.charges / Math.max(1, player.manaFlask.maxCharges)) * 100;
    this.lifeFlaskFillEl.style.height = `${lifeFlaskPct}%`;
    this.manaFlaskFillEl.style.height = `${manaFlaskPct}%`;
    this.lifeFlaskBtnEl.classList.toggle('is-empty', player.lifeFlask.charges <= 0);
    this.manaFlaskBtnEl.classList.toggle('is-empty', player.manaFlask.charges <= 0);

    // Passive & Gem badges
    if (player.passivePoints > 0) {
      this.passiveBadgeEl.textContent = `${player.passivePoints}`;
      this.passiveBadgeEl.classList.remove('hidden');
    } else {
      this.passiveBadgeEl.classList.add('hidden');
    }
    this.gemBadgeEl.textContent = `${player.supportGems.length}`;

    // Skill cooldowns (radial conic sweep + crisp readout), effective mana cost, and linked Support Gem pips
    for (const skillId of SKILL_ORDER) {
      const eff = getEffectiveSkill(state, skillId);
      const ui = this.skillEls[skillId];
      const cd = player.skillCooldowns[skillId];
      const noMana = player.mana < eff.manaCost;
      ui.btn.classList.toggle('insufficient-mana', noMana);
      ui.btn.classList.toggle('on-cooldown', cd > 0);
      ui.manaEl.textContent = eff.manaCost > 0 ? `${eff.manaCost}` : '';

      // Render linked gem pips
      const pipHtml = eff.linkedGemKinds
        .map((k) => `<span class="gem-pip gem-pip-${SUPPORT_GEMS[k].color}"></span>`)
        .join('');
      if (ui.pipsEl.innerHTML !== pipHtml) {
        ui.pipsEl.innerHTML = pipHtml;
      }

      if (cd > 0) {
        const frac = Math.min(1, cd / Math.max(0.05, eff.cooldown));
        const deg = Math.round(frac * 360);
        ui.cdOverlay.style.opacity = '1';
        ui.cdOverlay.style.background = `conic-gradient(rgba(6, 5, 11, 0.84) ${deg}deg, rgba(6, 5, 11, 0.12) ${deg}deg)`;
        ui.cdText.textContent = cd >= 1 ? `${cd.toFixed(1)}s` : `${cd.toFixed(1)}`;
      } else {
        ui.cdOverlay.style.opacity = '0';
        ui.cdOverlay.style.background = 'none';
        ui.cdText.textContent = '';
      }
    }

    // Boss Health Bar with smooth trailing damage bar
    const activeBoss = state.enemies.find((e) => e.isBoss && e.bossAwakened);
    if (activeBoss) {
      this.bossBarEl.classList.remove('hidden');
      this.bossNameEl.textContent = activeBoss.name;
      const isP2 = activeBoss.bossPhase === 2;
      this.bossPhaseEl.textContent = isP2 ? 'PHASE II — ASHEN FURY' : 'PHASE I';
      this.bossPhaseEl.classList.toggle('phase-two', isP2);
      const pct = Math.max(0, (activeBoss.life / Math.max(1, activeBoss.maxLife)) * 100);
      if (this.lastBossId !== activeBoss.id) {
        this.lastBossId = activeBoss.id;
        this.bossTrailPct = pct;
      } else if (pct > this.bossTrailPct) {
        this.bossTrailPct = pct;
      } else {
        this.bossTrailPct += (pct - this.bossTrailPct) * 0.08;
        if (Math.abs(this.bossTrailPct - pct) < 0.15) this.bossTrailPct = pct;
      }
      this.bossTrailEl.style.width = `${this.bossTrailPct}%`;
      this.bossFillEl.style.width = `${pct}%`;
      this.bossHpTextEl.textContent = `${Math.max(0, Math.ceil(activeBoss.life))} / ${activeBoss.maxLife}`;
    } else {
      this.bossBarEl.classList.add('hidden');
      this.lastBossId = null;
      this.bossTrailPct = 100;
    }

    // Wave / Floor / Boss banner
    if (state.waveBannerTimer > 0) {
      this.waveBannerEl.textContent = state.waveBannerText;
      this.waveBannerEl.classList.remove('hidden');
    } else {
      this.waveBannerEl.classList.add('hidden');
    }

    // Target enemy nameplate (for non-boss hovered enemies)
    const hoveredEnemy = state.hoveredEnemyId
      ? state.enemies.find((e) => e.id === state.hoveredEnemyId && !e.isBoss)
      : null;

    if (hoveredEnemy && !activeBoss) {
      this.targetBarEl.classList.remove('hidden');
      this.targetNameEl.textContent = hoveredEnemy.name;
      this.targetNameEl.className = hoveredEnemy.isElite
        ? 'target-name rarity-rare-text'
        : 'target-name';
      this.targetModsEl.textContent = hoveredEnemy.isElite
        ? `RARE · ${hoveredEnemy.eliteModifiers.map((m) => m.toUpperCase()).join(' · ')}`
        : hoveredEnemy.kind.toUpperCase();
      const pct = Math.max(0, (hoveredEnemy.life / hoveredEnemy.maxLife) * 100);
      this.targetFillEl.style.width = `${pct}%`;
    } else {
      this.targetBarEl.classList.add('hidden');
    }

    // Loot filter dropdown & status pill sync (only mutate DOM when state changes)
    const lootKey = `${state.lootFilterPreset}|${state.lootLabelsVisible ? 1 : 0}|${state.lootAltPeek ? 1 : 0}`;
    if (lootKey !== this.lastLootFilterKey) {
      this.lastLootFilterKey = lootKey;
      const presetLabel = getLootFilterPresetLabel(state.lootFilterPreset);
      for (const preset of LOOT_FILTER_PRESETS) {
        const opt = this.lootFilterOptionEls[preset.id];
        if (!opt) continue;
        const active = preset.id === state.lootFilterPreset;
        opt.classList.toggle('is-active', active);
        opt.setAttribute('aria-checked', active ? 'true' : 'false');
      }

      const labelsHidden = !state.lootLabelsVisible && !state.lootAltPeek;
      this.lootStatusPillEl.classList.toggle('is-hidden-labels', labelsHidden);
      this.lootStatusPillEl.classList.toggle('is-peeking', state.lootAltPeek);

      if (state.lootAltPeek) {
        this.lootStatusPillEl.innerHTML = `<strong class="loot-status-peek">Peeking All Loot (Alt)</strong> · Filter: <strong class="loot-status-preset">${presetLabel}</strong>`;
      } else if (labelsHidden) {
        this.lootStatusPillEl.innerHTML = `<strong class="loot-status-alert">Labels Hidden (Z)</strong> · Filter: <strong class="loot-status-preset">${presetLabel}</strong> · Hold Alt to Peek`;
      } else {
        this.lootStatusPillEl.innerHTML = `Filter: <strong class="loot-status-preset">${presetLabel}</strong> · Z Toggle Labels · Hold Alt to Peek`;
      }
    }

    // Death screen
    if (player.dead) {
      this.deathOverlayEl.classList.remove('hidden');
      this.deathSummaryEl.textContent = `Reached Floor ${state.floor} · Level ${player.level} · ${state.kills} Monsters Slain`;
    } else {
      this.deathOverlayEl.classList.add('hidden');
    }
  }
}
