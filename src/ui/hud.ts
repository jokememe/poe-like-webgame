import { SKILL_ORDER, SKILLS } from '../game/combat';
import { getEffectiveSkill } from '../game/engine';
import { SUPPORT_GEMS } from '../game/gems';
import type { GameState, SkillId } from '../game/types';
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
  private bossFillEl!: HTMLElement;
  private bossHpTextEl!: HTMLElement;
  private targetBarEl!: HTMLElement;
  private targetNameEl!: HTMLElement;
  private targetModsEl!: HTMLElement;
  private targetFillEl!: HTMLElement;
  private lifeFillEl!: HTMLElement;
  private lifeTextEl!: HTMLElement;
  private manaFillEl!: HTMLElement;
  private manaTextEl!: HTMLElement;
  private xpFillEl!: HTMLElement;
  private xpTextEl!: HTMLElement;
  private passiveBadgeEl!: HTMLElement;
  private gemBadgeEl!: HTMLElement;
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
            <span id="hud-boss-name" class="boss-name">Malakor, the Ashen Warden</span>
            <span id="hud-boss-phase" class="boss-phase">PHASE I</span>
          </div>
          <div class="boss-hp-track">
            <div id="hud-boss-fill" class="boss-hp-fill"></div>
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
      </div>

      <div class="hud-bottom">
        <div class="globe-wrap life-globe-wrap">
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
                <span class="flask-icon">${FLASK_SVG_ICONS.life}</span>
                <span id="life-flask-charges" class="flask-charges">3/3</span>
                <span class="slot-key">F</span>
              </button>
              <button id="btn-mana-flask" class="flask-btn mana-flask" type="button" title="Mana Flask (G)">
                <span class="flask-icon">${FLASK_SVG_ICONS.mana}</span>
                <span id="mana-flask-charges" class="flask-charges">3/3</span>
                <span class="slot-key">G</span>
              </button>
            </div>

            <div class="skill-bar" id="skill-bar"></div>
          </div>

          <div class="xp-bar-wrap">
            <div id="xp-bar-fill" class="xp-bar-fill"></div>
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
          <ul class="controls-list">
            <li><strong>WASD / Arrows</strong> — Move Exile smoothly (isometric camera-aligned)</li>
            <li><strong>Left Click / Hold</strong> — Move, pick up Loot/Gems, activate Shrines/Chests/Portal, or Cleave Enemy</li>
            <li><strong>Q / 1 / Shift+LMB</strong> — Cleave (Melee Arc, shatters barrels &amp; urns)</li>
            <li><strong>RMB / 2</strong> — Fireball (Explosive Projectile — link LMP for 3-shot fan or Chain!)</li>
            <li><strong>E / 3</strong> — Frost Nova (Chilling AoE Ring — link Increased AoE to enlarge!)</li>
            <li><strong>Space / R / 4</strong> — Flame Dash (Blink + Embers + Invulnerability to dodge Boss telegraphs)</li>
            <li><strong>F / G</strong> — Drink Life / Mana Flask (Charges refill on kills &amp; Shrines)</li>
            <li><strong>Z</strong> — Quick-loot nearest ground item or Support Gem</li>
            <li><strong>Tab</strong> — Toggle Path of Exile translucent Overlay Minimap (Fog of War)</li>
            <li><strong>K</strong> — Open Skill &amp; Support Gems Linking Panel (3 sockets per skill)</li>
            <li><strong>I</strong> — Toggle Inventory &amp; Equipment (hover gear for equipped stat comparison)</li>
            <li><strong>P / T</strong> — Toggle Passive Skill Tree (Pan &amp; Zoom)</li>
            <li><strong>M</strong> — Toggle Audio Mute</li>
          </ul>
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
    this.bossFillEl = root.querySelector('#hud-boss-fill')!;
    this.bossHpTextEl = root.querySelector('#hud-boss-hp-text')!;
    this.targetBarEl = root.querySelector('#hud-target-bar')!;
    this.targetNameEl = root.querySelector('#hud-target-name')!;
    this.targetModsEl = root.querySelector('#hud-target-mods')!;
    this.targetFillEl = root.querySelector('#hud-target-fill')!;
    this.lifeFillEl = root.querySelector('#life-globe-fill')!;
    this.lifeTextEl = root.querySelector('#life-globe-text')!;
    this.manaFillEl = root.querySelector('#mana-globe-fill')!;
    this.manaTextEl = root.querySelector('#mana-globe-text')!;
    this.xpFillEl = root.querySelector('#xp-bar-fill')!;
    this.xpTextEl = root.querySelector('#xp-bar-text')!;
    this.passiveBadgeEl = root.querySelector('#passive-points-badge')!;
    this.gemBadgeEl = root.querySelector('#gem-count-badge')!;
    this.lifeFlaskChargesEl = root.querySelector('#life-flask-charges')!;
    this.manaFlaskChargesEl = root.querySelector('#mana-flask-charges')!;
    this.muteBtnEl = root.querySelector('#btn-mute')!;
    this.muteIconEl = root.querySelector('#mute-icon-wrap')!;
    this.muteLabelEl = root.querySelector('#mute-label')!;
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

    // Life & Mana globes
    const lifePct = Math.max(0, Math.min(100, (player.life / Math.max(1, player.stats.maxLife)) * 100));
    const manaPct = Math.max(0, Math.min(100, (player.mana / Math.max(1, player.stats.maxMana)) * 100));
    this.lifeFillEl.style.height = `${lifePct}%`;
    this.lifeTextEl.textContent = `${Math.ceil(player.life)} / ${player.stats.maxLife}`;
    this.manaFillEl.style.height = `${manaPct}%`;
    this.manaTextEl.textContent = `${Math.floor(player.mana)} / ${player.stats.maxMana}`;

    // XP Bar
    const xpPct = Math.max(0, Math.min(100, (player.xp / Math.max(1, player.xpToNext)) * 100));
    this.xpFillEl.style.width = `${xpPct}%`;
    this.xpTextEl.textContent = `Level ${player.level} · XP ${player.xp} / ${player.xpToNext} (${Math.floor(xpPct)}%)`;

    // Flasks
    this.lifeFlaskChargesEl.textContent = `${player.lifeFlask.charges}/${player.lifeFlask.maxCharges}`;
    this.manaFlaskChargesEl.textContent = `${player.manaFlask.charges}/${player.manaFlask.maxCharges}`;

    // Passive & Gem badges
    if (player.passivePoints > 0) {
      this.passiveBadgeEl.textContent = `${player.passivePoints}`;
      this.passiveBadgeEl.classList.remove('hidden');
    } else {
      this.passiveBadgeEl.classList.add('hidden');
    }
    this.gemBadgeEl.textContent = `${player.supportGems.length}`;

    // Skill cooldowns, effective mana cost, and linked Support Gem pips
    for (const skillId of SKILL_ORDER) {
      const eff = getEffectiveSkill(state, skillId);
      const ui = this.skillEls[skillId];
      const cd = player.skillCooldowns[skillId];
      const noMana = player.mana < eff.manaCost;
      ui.btn.classList.toggle('insufficient-mana', noMana);
      ui.manaEl.textContent = eff.manaCost > 0 ? `${eff.manaCost}` : '';

      // Render linked gem pips
      const pipHtml = eff.linkedGemKinds
        .map((k) => `<span class="gem-pip gem-pip-${SUPPORT_GEMS[k].color}"></span>`)
        .join('');
      if (ui.pipsEl.innerHTML !== pipHtml) {
        ui.pipsEl.innerHTML = pipHtml;
      }

      if (cd > 0) {
        const pct = Math.min(100, (cd / Math.max(0.05, eff.cooldown)) * 100);
        ui.cdOverlay.style.height = `${pct}%`;
        ui.cdText.textContent = `${cd.toFixed(1)}`;
      } else {
        ui.cdOverlay.style.height = '0%';
        ui.cdText.textContent = '';
      }
    }

    // Boss Health Bar
    const activeBoss = state.enemies.find((e) => e.isBoss && e.bossAwakened);
    if (activeBoss) {
      this.bossBarEl.classList.remove('hidden');
      this.bossNameEl.textContent = activeBoss.name;
      const isP2 = activeBoss.bossPhase === 2;
      this.bossPhaseEl.textContent = isP2 ? 'PHASE II — ASHEN FURY' : 'PHASE I';
      this.bossPhaseEl.classList.toggle('phase-two', isP2);
      const pct = Math.max(0, (activeBoss.life / Math.max(1, activeBoss.maxLife)) * 100);
      this.bossFillEl.style.width = `${pct}%`;
      this.bossHpTextEl.textContent = `${Math.max(0, Math.ceil(activeBoss.life))} / ${activeBoss.maxLife}`;
    } else {
      this.bossBarEl.classList.add('hidden');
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
      this.deathSummaryEl.textContent = `Reached Floor ${state.floor} · Level ${player.level} · ${state.kills} Monsters Slain`;
    } else {
      this.deathOverlayEl.classList.add('hidden');
    }
  }
}
