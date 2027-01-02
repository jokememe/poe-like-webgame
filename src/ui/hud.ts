import { SKILL_ORDER, SKILLS } from '../game/combat';
import { getEffectiveSkill } from '../game/engine';
import { SUPPORT_GEMS } from '../game/gems';
import type { GameState, SkillId } from '../game/types';
import {
  setAccessibleName,
  setElementTitle,
  setToggleState,
  updateMeter,
} from './a11y';
import {
  FLASK_SVG_ICONS,
  HUD_SVG_ICONS,
  SKILL_SVG_ICONS,
  createGlobeBezelSvg,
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
  private bossMeterEl!: HTMLElement;
  private bossHpTextEl!: HTMLElement;
  private bossTrailPct = 100;
  private lastBossId: string | null = null;
  private targetBarEl!: HTMLElement;
  private targetNameEl!: HTMLElement;
  private targetModsEl!: HTMLElement;
  private targetFillEl!: HTMLElement;
  private targetMeterEl!: HTMLElement;
  private lifeGlobeWrapEl!: HTMLElement;
  private lifeFillEl!: HTMLElement;
  private lifeTextEl!: HTMLElement;
  private manaGlobeWrapEl!: HTMLElement;
  private manaFillEl!: HTMLElement;
  private manaTextEl!: HTMLElement;
  private xpBarEl!: HTMLElement;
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
      <aside class="hud-top-left" aria-label="Run status">
        <div class="hud-crest">
          <div class="hud-game-title">ASHEN PATH</div>
          <div class="hud-meta-row">
            <span>Floor <strong id="hud-floor">1</strong></span>
            <span>Slain <strong id="hud-kills">0</strong></span>
            <span>Lv <strong id="hud-level">1</strong></span>
          </div>
        </div>
        <div id="hud-buffs" class="hud-buffs"></div>
      </aside>

      <div class="hud-top-center" role="region" aria-label="Combat alerts and target health">
        <div id="hud-boss-bar" class="boss-bar hidden">
          <div class="boss-bar-header">
            <span class="boss-title-wrap">
              <span class="boss-sigil">❖</span>
              <span id="hud-boss-name" class="boss-name">Malakor, the Ashen Warden</span>
            </span>
            <span id="hud-boss-phase" class="boss-phase">PHASE I</span>
          </div>
          <div id="hud-boss-meter" class="boss-hp-track">
            <div id="hud-boss-trail" class="boss-hp-trail"></div>
            <div id="hud-boss-fill" class="boss-hp-fill"></div>
            <div class="boss-phase-notch" title="Phase II Threshold (50% HP)"></div>
            <div id="hud-boss-hp-text" class="boss-hp-text">520 / 520</div>
          </div>
        </div>

        <div id="hud-target-bar" class="target-bar hidden">
          <div id="hud-target-name" class="target-name">Enemy</div>
          <div id="hud-target-mods" class="target-mods"></div>
          <div id="hud-target-meter" class="target-hp-track">
            <div id="hud-target-fill" class="target-hp-fill"></div>
          </div>
        </div>
        <div id="hud-wave-banner" class="wave-banner hidden">FLOOR 1</div>
      </div>

      <nav class="hud-top-right" aria-label="Game panels and controls">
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
        <button id="btn-mute" class="hud-nav-btn" type="button" aria-pressed="false" title="Toggle Audio (M)">
          <span id="mute-icon-wrap" class="mute-icon-wrap">${HUD_SVG_ICONS.audioOn}</span>
          <span id="mute-label">Audio</span>
          <kbd>M</kbd>
        </button>
      </nav>

      <aside class="hud-bottom" aria-label="Action bar and vitals">
        <div class="hud-dock">
          <div id="life-globe-wrap" class="globe-wrap life-globe-wrap" title="Life: 120 / 120">
            <div class="globe-socket">
              <div class="globe-frame">
                <div class="globe life-globe">
                  <div id="life-globe-fill" class="globe-fill life-fill is-full">
                    <div class="globe-liquid-swirl"></div>
                    <div class="globe-meniscus"></div>
                  </div>
                  <div class="globe-inner-shadow"></div>
                  <div id="life-globe-text" class="globe-text">120 / 120</div>
                </div>
                ${createGlobeBezelSvg('life')}
              </div>
            </div>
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

            <div id="xp-bar" class="xp-bar-wrap">
              <div id="xp-bar-fill" class="xp-bar-fill"></div>
              <div class="xp-bar-notches" aria-hidden="true"></div>
              <div id="xp-bar-text" class="xp-bar-text">XP 0 / 75</div>
            </div>
          </div>

          <div id="mana-globe-wrap" class="globe-wrap mana-globe-wrap" title="Mana: 70 / 70">
            <div class="globe-socket">
              <div class="globe-frame">
                <div class="globe mana-globe">
                  <div id="mana-globe-fill" class="globe-fill mana-fill is-full">
                    <div class="globe-liquid-swirl"></div>
                    <div class="globe-meniscus"></div>
                  </div>
                  <div class="globe-inner-shadow"></div>
                  <div id="mana-globe-text" class="globe-text">70 / 70</div>
                </div>
                ${createGlobeBezelSvg('mana')}
              </div>
            </div>
          </div>
        </div>
      </aside>

      <div id="death-overlay" class="modal-backdrop hidden" role="region" aria-label="Character death summary">
        <div class="death-modal">
          <h2>YOU HAVE PERISHED</h2>
          <p id="death-summary">Slain in the Ashen Crypt.</p>
          <button id="btn-restart" class="primary-btn" type="button">Resurrect &amp; Restart</button>
        </div>
      </div>

      <div id="help-modal" class="modal-backdrop hidden" role="region" aria-label="Controls and dungeon guide">
        <div class="help-modal">
          <div class="panel-header">
            <h2>Controls &amp; Dungeon Guide</h2>
            <button id="btn-close-help" class="close-btn" type="button">✕</button>
          </div>
          <div class="controls-grid">
            <div class="ctrl-row"><kbd>WASD / Arrows</kbd><span>Move Exile smoothly (isometric aligned)</span></div>
            <div class="ctrl-row"><kbd>LMB / Hold</kbd><span>Move, loot, interact, or Cleave enemy</span></div>
            <div class="ctrl-row"><kbd>Q / 1</kbd><span>Cleave — Melee arc, shatters barrels &amp; urns</span></div>
            <div class="ctrl-row"><kbd>RMB / 2</kbd><span>Fireball — Explosive projectile (link LMP/Chain)</span></div>
            <div class="ctrl-row"><kbd>E / 3</kbd><span>Frost Nova — Chilling AoE ring / Interact</span></div>
            <div class="ctrl-row"><kbd>Space / R / 4</kbd><span>Flame Dash — Blink + invulnerability frames</span></div>
            <div class="ctrl-row"><kbd>F / G</kbd><span>Drink Life / Mana Flask (refills on kills)</span></div>
            <div class="ctrl-row"><kbd>Z</kbd><span>Quick-loot nearest ground item or Support Gem</span></div>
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
    this.bossMeterEl = root.querySelector('#hud-boss-meter')!;
    this.bossHpTextEl = root.querySelector('#hud-boss-hp-text')!;
    this.targetBarEl = root.querySelector('#hud-target-bar')!;
    this.targetNameEl = root.querySelector('#hud-target-name')!;
    this.targetModsEl = root.querySelector('#hud-target-mods')!;
    this.targetFillEl = root.querySelector('#hud-target-fill')!;
    this.targetMeterEl = root.querySelector('#hud-target-meter')!;
    this.lifeGlobeWrapEl = root.querySelector('#life-globe-wrap')!;
    this.lifeFillEl = root.querySelector('#life-globe-fill')!;
    this.lifeTextEl = root.querySelector('#life-globe-text')!;
    this.manaGlobeWrapEl = root.querySelector('#mana-globe-wrap')!;
    this.manaFillEl = root.querySelector('#mana-globe-fill')!;
    this.manaTextEl = root.querySelector('#mana-globe-text')!;
    this.xpBarEl = root.querySelector('#xp-bar')!;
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
    this.deathOverlayEl = root.querySelector('#death-overlay')!;
    this.deathSummaryEl = root.querySelector('#death-summary')!;
    this.helpModalEl = root.querySelector('#help-modal')!;

    setToggleState(this.muteBtnEl, false);
    setAccessibleName(this.lifeFlaskBtnEl, 'Drink Life Flask, 3/3 F');
    setAccessibleName(this.manaFlaskBtnEl, 'Drink Mana Flask, 3/3 G');
    updateMeter(this.lifeGlobeWrapEl, {
      role: 'meter',
      label: 'Life',
      min: 0,
      max: 120,
      value: 120,
      valueText: '120 / 120 (100%)',
    });
    updateMeter(this.manaGlobeWrapEl, {
      role: 'meter',
      label: 'Mana',
      min: 0,
      max: 70,
      value: 70,
      valueText: '70 / 70 (100%)',
    });
    updateMeter(this.xpBarEl, {
      role: 'progressbar',
      label: 'Experience',
      min: 0,
      max: 75,
      value: 0,
      valueText: 'Level 1: 0 / 75 (0%)',
    });
    updateMeter(this.bossMeterEl, {
      role: 'meter',
      label: 'Boss Health',
      min: 0,
      max: 520,
      value: 520,
      valueText: '520 / 520 (100%)',
    });
    updateMeter(this.targetMeterEl, {
      role: 'meter',
      label: 'Target Health',
      min: 0,
      max: 100,
      value: 100,
      valueText: '100 / 100 (100%)',
    });

    const skillBar = root.querySelector('#skill-bar')!;
    for (const skillId of SKILL_ORDER) {
      const def = SKILLS[skillId];
      const hotkey = def.hotkey.split(' ')[0];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `skill-slot skill-${skillId}`;
      btn.innerHTML = `
        <span class="skill-icon">${SKILL_SVG_ICONS[skillId]}</span>
        <span class="skill-mana">${def.manaCost > 0 ? def.manaCost : ''}</span>
        <span class="skill-link-pips"></span>
        <span class="slot-key">${hotkey}</span>
        <div class="skill-cd-overlay"></div>
        <div class="skill-cd-text"></div>
      `;
      setAccessibleName(
        btn,
        def.manaCost > 0
          ? `Cast ${def.name}, ${def.manaCost} ${hotkey}`
          : `Cast ${def.name}, ${hotkey}`
      );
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
    const closeHelpBtn = root.querySelector('#btn-close-help')!;
    setAccessibleName(closeHelpBtn, 'Close Controls and Dungeon Guide');
    closeHelpBtn.addEventListener('click', () => this.callbacks.onToggleHelp());
    root.querySelector('#btn-restart')!.addEventListener('click', () => this.callbacks.onRestart());
  }

  public setMuted(muted: boolean): void {
    setToggleState(this.muteBtnEl, muted);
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

    // Life & Mana globes + subtle atmospheric low-life rim pulse
    const lifePct = Math.max(0, Math.min(100, (player.life / Math.max(1, player.stats.maxLife)) * 100));
    const manaPct = Math.max(0, Math.min(100, (player.mana / Math.max(1, player.stats.maxMana)) * 100));
    const lifeCur = Math.ceil(player.life);
    const manaCur = Math.floor(player.mana);
    this.lifeFillEl.style.height = `${lifePct}%`;
    this.lifeFillEl.classList.toggle('is-empty', lifePct <= 0.5);
    this.lifeFillEl.classList.toggle('is-full', lifePct >= 98.5);
    this.lifeTextEl.textContent = `${lifeCur} / ${player.stats.maxLife}`;
    const lifeTooltip = `Life: ${lifeCur} / ${player.stats.maxLife} (${Math.round(lifePct)}%)`;
    setElementTitle(this.lifeGlobeWrapEl, lifeTooltip);
    updateMeter(this.lifeGlobeWrapEl, {
      role: 'meter',
      label: 'Life',
      min: 0,
      max: player.stats.maxLife,
      value: lifeCur,
      valueText: `${lifeCur} / ${player.stats.maxLife} (${Math.round(lifePct)}%)`,
    });
    this.lifeGlobeWrapEl.classList.toggle('is-low-life', lifePct > 0 && lifePct <= 35);

    this.manaFillEl.style.height = `${manaPct}%`;
    this.manaFillEl.classList.toggle('is-empty', manaPct <= 0.5);
    this.manaFillEl.classList.toggle('is-full', manaPct >= 98.5);
    this.manaTextEl.textContent = `${manaCur} / ${player.stats.maxMana}`;
    const manaTooltip = `Mana: ${manaCur} / ${player.stats.maxMana} (${Math.round(manaPct)}%)`;
    setElementTitle(this.manaGlobeWrapEl, manaTooltip);
    updateMeter(this.manaGlobeWrapEl, {
      role: 'meter',
      label: 'Mana',
      min: 0,
      max: player.stats.maxMana,
      value: manaCur,
      valueText: `${manaCur} / ${player.stats.maxMana} (${Math.round(manaPct)}%)`,
    });

    // XP Bar
    const xpPct = Math.max(0, Math.min(100, (player.xp / Math.max(1, player.xpToNext)) * 100));
    this.xpFillEl.style.width = `${xpPct}%`;
    this.xpTextEl.textContent = `Level ${player.level} · XP ${player.xp} / ${player.xpToNext} (${Math.floor(xpPct)}%)`;
    updateMeter(this.xpBarEl, {
      role: 'progressbar',
      label: 'Experience',
      min: 0,
      max: player.xpToNext,
      value: player.xp,
      valueText: `Level ${player.level}: ${player.xp} / ${player.xpToNext} (${Math.floor(xpPct)}%)`,
    });

    // Flasks with visual fill level & empty state
    this.lifeFlaskChargesEl.textContent = `${player.lifeFlask.charges}/${player.lifeFlask.maxCharges}`;
    this.manaFlaskChargesEl.textContent = `${player.manaFlask.charges}/${player.manaFlask.maxCharges}`;
    setAccessibleName(
      this.lifeFlaskBtnEl,
      `Drink Life Flask, ${player.lifeFlask.charges}/${player.lifeFlask.maxCharges} F`
    );
    setAccessibleName(
      this.manaFlaskBtnEl,
      `Drink Mana Flask, ${player.manaFlask.charges}/${player.manaFlask.maxCharges} G`
    );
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

      const def = SKILLS[skillId];
      const hotkey = def.hotkey.split(' ')[0];
      const manaPrefix = eff.manaCost > 0 ? `${eff.manaCost} ` : '';
      if (cd > 0) {
        const frac = Math.min(1, cd / Math.max(0.05, eff.cooldown));
        const deg = Math.round(frac * 360);
        const cdLabel = cd >= 1 ? `${cd.toFixed(1)}s` : `${cd.toFixed(1)}`;
        ui.cdOverlay.style.opacity = '1';
        ui.cdOverlay.style.background = `conic-gradient(rgba(6, 5, 11, 0.84) ${deg}deg, rgba(6, 5, 11, 0.12) ${deg}deg)`;
        ui.cdText.textContent = cdLabel;
        setAccessibleName(ui.btn, `Cast ${def.name}, ${manaPrefix}${hotkey} ${cdLabel}, on cooldown`);
      } else {
        ui.cdOverlay.style.opacity = '0';
        ui.cdOverlay.style.background = 'none';
        ui.cdText.textContent = '';
        setAccessibleName(ui.btn, `Cast ${def.name}, ${manaPrefix}${hotkey}`);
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
      const bossCur = Math.max(0, Math.ceil(activeBoss.life));
      this.bossTrailEl.style.width = `${this.bossTrailPct}%`;
      this.bossFillEl.style.width = `${pct}%`;
      this.bossHpTextEl.textContent = `${bossCur} / ${activeBoss.maxLife}`;
      updateMeter(this.bossMeterEl, {
        role: 'meter',
        label: `${activeBoss.name} Health`,
        min: 0,
        max: activeBoss.maxLife,
        value: bossCur,
        valueText: `${bossCur} / ${activeBoss.maxLife} (${Math.round(pct)}%)`,
      });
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
      const targetCur = Math.max(0, Math.ceil(hoveredEnemy.life));
      const pct = Math.max(0, (hoveredEnemy.life / Math.max(1, hoveredEnemy.maxLife)) * 100);
      this.targetFillEl.style.width = `${pct}%`;
      updateMeter(this.targetMeterEl, {
        role: 'meter',
        label: `${hoveredEnemy.name} Health`,
        min: 0,
        max: hoveredEnemy.maxLife,
        value: targetCur,
        valueText: `${targetCur} / ${hoveredEnemy.maxLife} (${Math.round(pct)}%)`,
      });
    } else {
      this.targetBarEl.classList.add('hidden');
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
