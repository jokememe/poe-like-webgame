import { SKILL_ORDER, SKILLS } from '../game/combat';
import { getEffectiveSkill } from '../game/engine';
import { SUPPORT_GEMS } from '../game/gems';
import { formatRunDuration, type RunSaveSummary } from '../game/save';
import type { EquipmentSlot, GameState, Item, SkillId } from '../game/types';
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
  onRequestRestart: () => void;
  onConfirmRestart: () => void;
  onCancelRestart: () => void;
  onContinueSavedRun: () => void;
  onStartNewRunFromPrompt: () => void;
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
  private manaGlobeWrapEl!: HTMLElement;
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
  private deathFloorEl!: HTMLElement;
  private deathLevelEl!: HTMLElement;
  private deathKillsEl!: HTMLElement;
  private deathDurationEl!: HTMLElement;
  private deathMaxLifeEl!: HTMLElement;
  private deathArmorEl!: HTMLElement;
  private deathAttackDmgEl!: HTMLElement;
  private deathSpellDmgEl!: HTMLElement;
  private deathCritChanceEl!: HTMLElement;
  private deathGearEl!: HTMLElement;
  private deathSkillsEl!: HTMLElement;
  private deathPassivesEl!: HTMLElement;
  private deathRenderedForRun = false;
  private restartConfirmModalEl!: HTMLElement;
  private restartConfirmOpen = false;
  private resumeModalEl!: HTMLElement;
  private resumeFloorEl!: HTMLElement;
  private resumeLevelEl!: HTMLElement;
  private resumeKillsEl!: HTMLElement;
  private resumeDurationEl!: HTMLElement;
  private resumeOpen = false;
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
        <button id="btn-hud-restart" class="hud-nav-btn hud-nav-btn-restart" type="button" title="Restart Run">
          ${HUD_SVG_ICONS.restart}
          <span>Restart</span>
        </button>
      </div>

      <div class="hud-bottom">
        <div class="hud-dock">
          <div id="life-globe-wrap" class="globe-wrap life-globe-wrap" title="Life: 120 / 120" aria-label="Life: 120 / 120">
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

            <div class="xp-bar-wrap">
              <div id="xp-bar-fill" class="xp-bar-fill"></div>
              <div class="xp-bar-notches" aria-hidden="true"></div>
              <div id="xp-bar-text" class="xp-bar-text">XP 0 / 75</div>
            </div>
          </div>

          <div id="mana-globe-wrap" class="globe-wrap mana-globe-wrap" title="Mana: 70 / 70" aria-label="Mana: 70 / 70">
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
      </div>

      <div id="death-overlay" class="modal-backdrop hidden">
        <div class="death-modal" role="dialog" aria-modal="true" aria-labelledby="death-modal-title">
          <div class="death-modal-inner">
            <div class="death-modal-header">
              <h2 id="death-modal-title">YOU HAVE PERISHED</h2>
              <p id="death-summary" class="death-cause">Slain in the Ashen Crypt.</p>
            </div>
            <div class="death-columns">
              <div class="death-col death-col-left">
                <div class="death-section-title">
                  ${HUD_SVG_ICONS.skull}
                  <h3>Run Vitals</h3>
                </div>
                <div class="death-vitals-list">
                  <div class="death-stat-row">
                    <span class="death-stat-label">Floor Reached</span>
                    <strong id="death-floor" class="death-stat-val">Floor 1</strong>
                  </div>
                  <div class="death-stat-row">
                    <span class="death-stat-label">Character Level</span>
                    <strong id="death-level" class="death-stat-val">Level 1</strong>
                  </div>
                  <div class="death-stat-row">
                    <span class="death-stat-label">Monsters Slain</span>
                    <strong id="death-kills" class="death-stat-val">0</strong>
                  </div>
                  <div class="death-stat-row">
                    <span class="death-stat-label">Run Duration</span>
                    <strong id="death-duration" class="death-stat-val death-stat-gold">00:00</strong>
                  </div>
                </div>
              </div>
              <div class="death-col death-col-right">
                <div class="death-section-title">
                  ${HUD_SVG_ICONS.swords}
                  <h3>Build Summary</h3>
                </div>
                <div class="death-build-grid">
                  <div class="death-stat-cell">
                    <span class="death-stat-label">Max Life</span>
                    <strong id="death-max-life" class="death-stat-val">120</strong>
                  </div>
                  <div class="death-stat-cell">
                    <span class="death-stat-label">Armor</span>
                    <strong id="death-armor" class="death-stat-val">0</strong>
                  </div>
                  <div class="death-stat-cell">
                    <span class="death-stat-label">Attack Dmg</span>
                    <strong id="death-attack-dmg" class="death-stat-val">18</strong>
                  </div>
                  <div class="death-stat-cell">
                    <span class="death-stat-label">Spell Dmg</span>
                    <strong id="death-spell-dmg" class="death-stat-val">18</strong>
                  </div>
                  <div class="death-stat-cell death-stat-cell-wide">
                    <span class="death-stat-label">Crit Chance</span>
                    <strong id="death-crit-chance" class="death-stat-val death-stat-gold">10%</strong>
                  </div>
                </div>
                <div class="death-build-meta">
                  <div class="death-meta-line">
                    <span class="death-stat-label">Equipped Gear</span>
                    <span id="death-gear" class="death-meta-val">1 slot filled</span>
                  </div>
                  <div class="death-meta-line">
                    <span class="death-stat-label">Linked Skills</span>
                    <span id="death-skills" class="death-meta-val">None</span>
                  </div>
                  <div class="death-meta-line">
                    <span class="death-stat-label">Passives</span>
                    <span id="death-passives" class="death-meta-val">1 allocated</span>
                  </div>
                </div>
              </div>
            </div>
            <div class="death-modal-footer">
              <button id="btn-restart" class="primary-btn death-restart-btn" type="button">Resurrect &amp; Restart</button>
            </div>
          </div>
        </div>
      </div>

      <div id="restart-confirm-modal" class="modal-backdrop hidden">
        <div class="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="restart-confirm-title">
          <div class="confirm-modal-inner">
            <h3 id="restart-confirm-title">Restart Run?</h3>
            <p class="confirm-modal-body">
              Current floor progress, equipped gear, support gems, and passive allocations will be cleared. You will begin a fresh run on Floor 1.
            </p>
            <div class="modal-actions">
              <button id="btn-restart-cancel" class="secondary-btn" type="button">Cancel</button>
              <button id="btn-restart-confirm" class="primary-btn" type="button">Start New Run</button>
            </div>
          </div>
        </div>
      </div>

      <div id="resume-modal" class="modal-backdrop hidden">
        <div class="resume-modal" role="dialog" aria-modal="true" aria-labelledby="resume-modal-title">
          <div class="resume-modal-inner">
            <h3 id="resume-modal-title">SAVED RUN FOUND</h3>
            <p class="resume-modal-subtitle">
              Your previous descent into the Ashen Crypt was preserved. Continue where you left off or begin anew.
            </p>
            <div class="resume-stats-grid">
              <div class="death-stat-row">
                <span class="death-stat-label">Floor Reached</span>
                <strong id="resume-floor" class="death-stat-val">Floor 1</strong>
              </div>
              <div class="death-stat-row">
                <span class="death-stat-label">Character Level</span>
                <strong id="resume-level" class="death-stat-val">Level 1</strong>
              </div>
              <div class="death-stat-row">
                <span class="death-stat-label">Monsters Slain</span>
                <strong id="resume-kills" class="death-stat-val">0</strong>
              </div>
              <div class="death-stat-row">
                <span class="death-stat-label">Elapsed Time</span>
                <strong id="resume-duration" class="death-stat-val death-stat-gold">00:00</strong>
              </div>
            </div>
            <div class="modal-actions">
              <button id="btn-resume-new" class="secondary-btn" type="button">Start New Run</button>
              <button id="btn-resume-continue" class="gold-btn" type="button">Continue Run</button>
            </div>
          </div>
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
    this.bossHpTextEl = root.querySelector('#hud-boss-hp-text')!;
    this.targetBarEl = root.querySelector('#hud-target-bar')!;
    this.targetNameEl = root.querySelector('#hud-target-name')!;
    this.targetModsEl = root.querySelector('#hud-target-mods')!;
    this.targetFillEl = root.querySelector('#hud-target-fill')!;
    this.lifeGlobeWrapEl = root.querySelector('#life-globe-wrap')!;
    this.lifeFillEl = root.querySelector('#life-globe-fill')!;
    this.lifeTextEl = root.querySelector('#life-globe-text')!;
    this.manaGlobeWrapEl = root.querySelector('#mana-globe-wrap')!;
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
    this.deathOverlayEl = root.querySelector('#death-overlay')!;
    this.deathSummaryEl = root.querySelector('#death-summary')!;
    this.deathFloorEl = root.querySelector('#death-floor')!;
    this.deathLevelEl = root.querySelector('#death-level')!;
    this.deathKillsEl = root.querySelector('#death-kills')!;
    this.deathDurationEl = root.querySelector('#death-duration')!;
    this.deathMaxLifeEl = root.querySelector('#death-max-life')!;
    this.deathArmorEl = root.querySelector('#death-armor')!;
    this.deathAttackDmgEl = root.querySelector('#death-attack-dmg')!;
    this.deathSpellDmgEl = root.querySelector('#death-spell-dmg')!;
    this.deathCritChanceEl = root.querySelector('#death-crit-chance')!;
    this.deathGearEl = root.querySelector('#death-gear')!;
    this.deathSkillsEl = root.querySelector('#death-skills')!;
    this.deathPassivesEl = root.querySelector('#death-passives')!;
    this.restartConfirmModalEl = root.querySelector('#restart-confirm-modal')!;
    this.resumeModalEl = root.querySelector('#resume-modal')!;
    this.resumeFloorEl = root.querySelector('#resume-floor')!;
    this.resumeLevelEl = root.querySelector('#resume-level')!;
    this.resumeKillsEl = root.querySelector('#resume-kills')!;
    this.resumeDurationEl = root.querySelector('#resume-duration')!;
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
    root.querySelector('#btn-hud-restart')!.addEventListener('click', () =>
      this.callbacks.onRequestRestart()
    );
    root.querySelector('#btn-restart-cancel')!.addEventListener('click', () =>
      this.callbacks.onCancelRestart()
    );
    root.querySelector('#btn-restart-confirm')!.addEventListener('click', () =>
      this.callbacks.onConfirmRestart()
    );
    this.restartConfirmModalEl.addEventListener('click', (e) => {
      if (e.target === this.restartConfirmModalEl) {
        this.callbacks.onCancelRestart();
      }
    });
    root.querySelector('#btn-resume-continue')!.addEventListener('click', () =>
      this.callbacks.onContinueSavedRun()
    );
    root.querySelector('#btn-resume-new')!.addEventListener('click', () =>
      this.callbacks.onStartNewRunFromPrompt()
    );
    root.querySelector('#btn-close-help')!.addEventListener('click', () =>
      this.callbacks.onToggleHelp()
    );
    root.querySelector('#btn-restart')!.addEventListener('click', () => this.callbacks.onRestart());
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

  public setRestartConfirmOpen(open: boolean): void {
    this.restartConfirmOpen = open;
    this.restartConfirmModalEl.classList.toggle('hidden', !open);
  }

  public isRestartConfirmOpen(): boolean {
    return this.restartConfirmOpen;
  }

  public showResumePrompt(summary: RunSaveSummary): void {
    this.resumeFloorEl.textContent = `Floor ${summary.floor}`;
    this.resumeLevelEl.textContent = `Level ${summary.level}`;
    this.resumeKillsEl.textContent = `${summary.kills}`;
    this.resumeDurationEl.textContent = formatRunDuration(summary.time);
    this.resumeOpen = true;
    this.resumeModalEl.classList.remove('hidden');
  }

  public hideResumePrompt(): void {
    this.resumeOpen = false;
    this.resumeModalEl.classList.add('hidden');
  }

  public isResumeOpen(): boolean {
    return this.resumeOpen;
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
    this.lifeGlobeWrapEl.title = lifeTooltip;
    this.lifeGlobeWrapEl.setAttribute('aria-label', lifeTooltip);
    this.lifeGlobeWrapEl.classList.toggle('is-low-life', lifePct > 0 && lifePct <= 35);

    this.manaFillEl.style.height = `${manaPct}%`;
    this.manaFillEl.classList.toggle('is-empty', manaPct <= 0.5);
    this.manaFillEl.classList.toggle('is-full', manaPct >= 98.5);
    this.manaTextEl.textContent = `${manaCur} / ${player.stats.maxMana}`;
    const manaTooltip = `Mana: ${manaCur} / ${player.stats.maxMana} (${Math.round(manaPct)}%)`;
    this.manaGlobeWrapEl.title = manaTooltip;
    this.manaGlobeWrapEl.setAttribute('aria-label', manaTooltip);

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

    // Death screen
    if (player.dead) {
      this.deathOverlayEl.classList.remove('hidden');
      if (!this.deathRenderedForRun) {
        this.renderDeathSummary(state);
        this.deathRenderedForRun = true;
      }
    } else {
      this.deathOverlayEl.classList.add('hidden');
      this.deathRenderedForRun = false;
    }
  }

  private renderDeathSummary(state: GameState): void {
    const { player, deathInfo } = state;

    if (deathInfo) {
      this.deathSummaryEl.innerHTML = `Slain by <span class="death-killer">${this.escapeHtml(deathInfo.killerName)}</span> — <span class="death-attack">${this.escapeHtml(deathInfo.attackName)} (${deathInfo.damage} damage)</span>`;
    } else {
      this.deathSummaryEl.textContent = `Slain on Floor ${state.floor} in the Ashen Crypt.`;
    }

    this.deathFloorEl.textContent = `Floor ${state.floor}`;
    this.deathLevelEl.textContent = `Level ${player.level}`;
    this.deathKillsEl.textContent = `${state.kills}`;
    this.deathDurationEl.textContent = formatRunDuration(deathInfo?.time ?? state.time);

    this.deathMaxLifeEl.textContent = `${Math.round(player.stats.maxLife)}`;
    this.deathArmorEl.textContent = `${Math.round(player.stats.armor)}`;
    this.deathAttackDmgEl.textContent = `${Math.round(player.stats.attackDamage)}`;
    this.deathSpellDmgEl.textContent = `${Math.round(player.stats.spellDamage)}`;
    this.deathCritChanceEl.textContent = `${Math.round(player.stats.critChance * 100)}%`;

    // Equipped Gear summary
    const slots: EquipmentSlot[] = ['weapon', 'armor', 'ring', 'amulet'];
    const equippedItems: Item[] = [];
    for (const slot of slots) {
      const item = player.equipment[slot];
      if (item) equippedItems.push(item);
    }
    const rarityRank: Record<Item['rarity'], number> = {
      unique: 4,
      rare: 3,
      magic: 2,
      normal: 1,
    };
    equippedItems.sort((a, b) => rarityRank[b.rarity] - rarityRank[a.rarity]);
    const topItem = equippedItems[0];
    if (topItem) {
      const slotLabel = equippedItems.length === 1 ? '1 slot filled' : `${equippedItems.length} slots filled`;
      const rarityClass =
        topItem.rarity === 'unique'
          ? 'death-rarity-unique'
          : topItem.rarity === 'rare'
            ? 'death-rarity-rare'
            : topItem.rarity === 'magic'
              ? 'death-rarity-magic'
              : 'death-rarity-normal';
      this.deathGearEl.innerHTML = `${slotLabel}, <span class="${rarityClass}">${this.escapeHtml(topItem.name)}</span>`;
    } else {
      this.deathGearEl.textContent = 'No gear equipped';
    }

    // Linked Skills summary
    const linkedSummaries: string[] = [];
    for (const skillId of SKILL_ORDER) {
      const eff = getEffectiveSkill(state, skillId);
      if (eff.linkedGemKinds.length > 0) {
        const gemTags = eff.linkedGemKinds.map((k) => SUPPORT_GEMS[k].shortName).join(' + ');
        linkedSummaries.push(`${SKILLS[skillId].name} + ${gemTags}`);
      }
    }
    this.deathSkillsEl.textContent =
      linkedSummaries.length > 0 ? linkedSummaries.join(' · ') : 'No linked support gems';

    // Passives summary
    this.deathPassivesEl.textContent = `${player.allocatedPassives.length} allocated`;
  }

  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}
