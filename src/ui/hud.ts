import { SKILL_ORDER, SKILLS } from '../game/combat';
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
  onTogglePassiveTree: () => void;
  onToggleHelp: () => void;
  onToggleMute: () => void;
  onRestart: () => void;
}

export class HudView {
  private waveEl!: HTMLElement;
  private killsEl!: HTMLElement;
  private levelEl!: HTMLElement;
  private waveBannerEl!: HTMLElement;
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
  private lifeFlaskChargesEl!: HTMLElement;
  private manaFlaskChargesEl!: HTMLElement;
  private muteBtnEl!: HTMLButtonElement;
  private muteIconEl!: HTMLElement;
  private muteLabelEl!: HTMLElement;
  private skillEls: Record<
    SkillId,
    { btn: HTMLButtonElement; cdOverlay: HTMLElement; cdText: HTMLElement }
  > = {} as Record<SkillId, { btn: HTMLButtonElement; cdOverlay: HTMLElement; cdText: HTMLElement }>;
  private deathOverlayEl!: HTMLElement;
  private deathSummaryEl!: HTMLElement;
  private helpModalEl!: HTMLElement;
  private helpOpen = false;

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
            <span>Wave <strong id="hud-wave">1</strong></span>
            <span>Slain <strong id="hud-kills">0</strong></span>
            <span>Lv <strong id="hud-level">1</strong></span>
          </div>
        </div>
      </div>

      <div class="hud-top-center">
        <div id="hud-target-bar" class="target-bar hidden">
          <div id="hud-target-name" class="target-name">Enemy</div>
          <div id="hud-target-mods" class="target-mods"></div>
          <div class="target-hp-track">
            <div id="hud-target-fill" class="target-hp-fill"></div>
          </div>
        </div>
        <div id="hud-wave-banner" class="wave-banner hidden">WAVE 1</div>
      </div>

      <div class="hud-top-right">
        <button id="btn-inventory" class="hud-nav-btn" type="button">
          ${HUD_SVG_ICONS.inventory}
          <span>Inventory</span>
          <kbd>I</kbd>
        </button>
        <button id="btn-passives" class="hud-nav-btn" type="button">
          ${HUD_SVG_ICONS.passives}
          <span>Passives</span>
          <kbd>P</kbd>
          <span id="passive-points-badge" class="badge hidden">1</span>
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
            <h3>Controls &amp; Guide</h3>
            <button id="btn-close-help" class="close-btn" type="button">✕</button>
          </div>
          <ul class="controls-list">
            <li><strong>WASD / Arrows</strong> — Move Exile smoothly</li>
            <li><strong>Left Click / Hold</strong> — Move toward cursor, click Loot to pick up, or click Enemy to Cleave</li>
            <li><strong>Q / 1 / Shift+LMB</strong> — Cleave (Melee Arc, 0 Mana)</li>
            <li><strong>RMB / 2</strong> — Fireball (Explosive Spell Projectile)</li>
            <li><strong>E / 3</strong> — Frost Nova (Chilling AoE Ring)</li>
            <li><strong>Space / R / 4</strong> — Flame Dash (Blink + Embers + Brief Invulnerability)</li>
            <li><strong>F / G</strong> — Drink Life / Mana Flask (Charges refill on kills)</li>
            <li><strong>Z</strong> — Quick-loot nearest ground item</li>
            <li><strong>I</strong> — Toggle Inventory &amp; Equipment</li>
            <li><strong>P / T</strong> — Toggle Passive Skill Tree (Pan &amp; Zoom)</li>
            <li><strong>M</strong> — Toggle Audio Mute</li>
          </ul>
        </div>
      </div>
    `;

    this.waveEl = root.querySelector('#hud-wave')!;
    this.killsEl = root.querySelector('#hud-kills')!;
    this.levelEl = root.querySelector('#hud-level')!;
    this.waveBannerEl = root.querySelector('#hud-wave-banner')!;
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
        <span class="slot-key">${def.hotkey.split(' ')[0]}</span>
        <div class="skill-cd-overlay"></div>
        <div class="skill-cd-text"></div>
      `;
      btn.addEventListener('click', () => this.callbacks.onCastSkill(skillId));
      btn.addEventListener('mousemove', (e) => this.tooltip.showSkill(def, e.clientX, e.clientY));
      btn.addEventListener('mouseleave', () => this.tooltip.hide());
      skillBar.appendChild(btn);

      this.skillEls[skillId] = {
        btn,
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
    root.querySelector('#btn-passives')!.addEventListener('click', () =>
      this.callbacks.onTogglePassiveTree()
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
    const { player } = state;

    this.waveEl.textContent = `${state.wave}`;
    this.killsEl.textContent = `${state.kills}`;
    this.levelEl.textContent = `${player.level}`;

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

    // Passive points badge
    if (player.passivePoints > 0) {
      this.passiveBadgeEl.textContent = `${player.passivePoints}`;
      this.passiveBadgeEl.classList.remove('hidden');
    } else {
      this.passiveBadgeEl.classList.add('hidden');
    }

    // Skill cooldowns & mana states
    for (const skillId of SKILL_ORDER) {
      const def = SKILLS[skillId];
      const ui = this.skillEls[skillId];
      const cd = player.skillCooldowns[skillId];
      const noMana = player.mana < def.manaCost;
      ui.btn.classList.toggle('insufficient-mana', noMana);

      if (cd > 0) {
        const pct = Math.min(100, (cd / def.cooldown) * 100);
        ui.cdOverlay.style.height = `${pct}%`;
        ui.cdText.textContent = `${cd.toFixed(1)}`;
      } else {
        ui.cdOverlay.style.height = '0%';
        ui.cdText.textContent = '';
      }
    }

    // Wave banner
    if (state.waveBannerTimer > 0) {
      this.waveBannerEl.textContent = state.waveBannerText;
      this.waveBannerEl.classList.remove('hidden');
    } else {
      this.waveBannerEl.classList.add('hidden');
    }

    // Target enemy nameplate
    const hoveredEnemy = state.hoveredEnemyId
      ? state.enemies.find((e) => e.id === state.hoveredEnemyId)
      : null;

    if (hoveredEnemy) {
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
      this.deathSummaryEl.textContent = `Reached Wave ${state.wave} · Level ${player.level} · ${state.kills} Monsters Slain`;
    } else {
      this.deathOverlayEl.classList.add('hidden');
    }
  }
}
