import { SKILL_ORDER, SKILLS } from '../game/combat';
import { getEffectiveSkill } from '../game/engine';
import { SUPPORT_GEMS } from '../game/gems';
import {
  BUILTIN_PRESET_ORDER,
  KEYBIND_ACTIONS,
  KEYBIND_ACTION_META,
  KEYBIND_PRESETS,
  formatKeyCode,
  type BuiltinPresetId,
  type KeybindAction,
  type KeybindSection,
  type KeybindStore,
} from '../game/keybinds';
import type { GameState, SkillId } from '../game/types';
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
  private lifeFlaskKeyEl!: HTMLElement;
  private manaFlaskKeyEl!: HTMLElement;
  private lifeFlaskFillEl!: HTMLElement;
  private manaFlaskFillEl!: HTMLElement;
  private lifeFlaskChargesEl!: HTMLElement;
  private manaFlaskChargesEl!: HTMLElement;
  private helpBtnEl!: HTMLButtonElement;
  private muteBtnEl!: HTMLButtonElement;
  private muteIconEl!: HTMLElement;
  private muteLabelEl!: HTMLElement;
  private navKeyEls: Partial<Record<KeybindAction, HTMLElement>> = {};
  private keybindRowEls: Partial<Record<KeybindAction, HTMLElement>> = {};
  private keybindBtnEls: Partial<Record<KeybindAction, HTMLButtonElement>> = {};
  private presetSelectEl!: HTMLSelectElement;
  private customPresetOptionEl!: HTMLOptionElement;
  private keybindStatusEl!: HTMLElement;
  private capturingAction: KeybindAction | null = null;
  private skillEls: Record<
    SkillId,
    {
      btn: HTMLButtonElement;
      keyEl: HTMLElement;
      manaEl: HTMLElement;
      pipsEl: HTMLElement;
      cdOverlay: HTMLElement;
      cdText: HTMLElement;
    }
  > = {} as Record<
    SkillId,
    {
      btn: HTMLButtonElement;
      keyEl: HTMLElement;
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
    private tooltip: TooltipController,
    private keybinds: KeybindStore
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
          <kbd data-nav-action="toggleInventory">I</kbd>
        </button>
        <button id="btn-gems" class="hud-nav-btn" type="button">
          ${HUD_SVG_ICONS.gems}
          <span>Gems</span>
          <kbd data-nav-action="toggleGems">K</kbd>
          <span id="gem-count-badge" class="badge gem-badge">3</span>
        </button>
        <button id="btn-passives" class="hud-nav-btn" type="button">
          ${HUD_SVG_ICONS.passives}
          <span>Passives</span>
          <kbd data-nav-action="togglePassives">P</kbd>
          <span id="passive-points-badge" class="badge hidden">1</span>
        </button>
        <button id="btn-minimap" class="hud-nav-btn" type="button">
          ${HUD_SVG_ICONS.map}
          <span>Map</span>
          <kbd data-nav-action="toggleMinimap">Tab</kbd>
        </button>
        <button id="btn-help" class="hud-nav-btn" type="button">
          ${HUD_SVG_ICONS.help}
          <span>Controls</span>
          <kbd data-nav-action="toggleHelp">H</kbd>
        </button>
        <button id="btn-mute" class="hud-nav-btn" type="button" aria-label="Toggle Audio" aria-pressed="false" title="Toggle Audio (M)">
          <span id="mute-icon-wrap" class="mute-icon-wrap">${HUD_SVG_ICONS.audioOn}</span>
          <span id="mute-label">Audio</span>
          <kbd data-nav-action="toggleMute">M</kbd>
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
                  <span id="life-flask-key" class="slot-key">F</span>
                </button>
                <button id="btn-mana-flask" class="flask-btn mana-flask" type="button" title="Mana Flask (G)">
                  <span id="mana-flask-fill" class="flask-level-fill mana-level"></span>
                  <span class="flask-icon">${FLASK_SVG_ICONS.mana}</span>
                  <span id="mana-flask-charges" class="flask-charges">3/3</span>
                  <span id="mana-flask-key" class="slot-key">G</span>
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
        <div class="death-modal">
          <h2>YOU HAVE PERISHED</h2>
          <p id="death-summary">Slain in the Ashen Crypt.</p>
          <button id="btn-restart" class="primary-btn" type="button">Resurrect &amp; Restart</button>
        </div>
      </div>

      <div id="help-modal" class="modal-backdrop hidden">
        <div class="help-modal" role="dialog" aria-modal="true" aria-labelledby="controls-modal-title">
          <div class="keybind-modal-header">
            <div class="keybind-title-group">
              ${HUD_SVG_ICONS.keyboard}
              <h3 id="controls-modal-title">Controls &amp; Keybindings</h3>
            </div>
            <button id="btn-close-help" class="close-btn" type="button" aria-label="Close Controls">✕</button>
          </div>
          <div class="keybind-toolbar">
            <div class="keybind-preset-wrap">
              <label for="keybind-preset-select" class="keybind-preset-label">PRESET</label>
              <select id="keybind-preset-select" class="keybind-preset-select">
                ${BUILTIN_PRESET_ORDER.map(
                  (id) => `<option value="${id}">${KEYBIND_PRESETS[id].name}</option>`
                ).join('')}
                <option value="custom" hidden>Custom</option>
              </select>
            </div>
            <button id="btn-reset-keybinds" class="keybind-reset-btn" type="button">Reset to Defaults</button>
          </div>
          <div class="keybind-columns">
            <div class="keybind-column">
              ${this.renderKeybindSection('combat', 'Combat Skills')}
              ${this.renderKeybindSection('flasks', 'Flasks & Utility')}
            </div>
            <div class="keybind-column">
              ${this.renderKeybindSection('movement', 'Movement')}
              ${this.renderKeybindSection('panels', 'Panels')}
            </div>
          </div>
          <div class="keybind-footer">
            <span class="keybind-footer-hint">Esc cancels capture · Conflicting keys swap automatically</span>
            <span id="keybind-status" class="keybind-status">Ready</span>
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
    this.lifeFlaskKeyEl = root.querySelector('#life-flask-key')!;
    this.manaFlaskKeyEl = root.querySelector('#mana-flask-key')!;
    this.lifeFlaskFillEl = root.querySelector('#life-flask-fill')!;
    this.manaFlaskFillEl = root.querySelector('#mana-flask-fill')!;
    this.lifeFlaskChargesEl = root.querySelector('#life-flask-charges')!;
    this.manaFlaskChargesEl = root.querySelector('#mana-flask-charges')!;
    this.helpBtnEl = root.querySelector('#btn-help')!;
    this.muteBtnEl = root.querySelector('#btn-mute')!;
    this.muteIconEl = root.querySelector('#mute-icon-wrap')!;
    this.muteLabelEl = root.querySelector('#mute-label')!;
    this.deathOverlayEl = root.querySelector('#death-overlay')!;
    this.deathSummaryEl = root.querySelector('#death-summary')!;
    this.helpModalEl = root.querySelector('#help-modal')!;
    this.presetSelectEl = root.querySelector('#keybind-preset-select')!;
    this.customPresetOptionEl = this.presetSelectEl.querySelector('option[value="custom"]')!;
    this.keybindStatusEl = root.querySelector('#keybind-status')!;

    root.querySelectorAll<HTMLElement>('[data-nav-action]').forEach((el) => {
      const action = el.dataset.navAction as KeybindAction | undefined;
      if (action) {
        this.navKeyEls[action] = el;
      }
    });

    root.querySelectorAll<HTMLElement>('.keybind-row[data-action]').forEach((row) => {
      const action = row.dataset.action as KeybindAction | undefined;
      const btn = row.querySelector<HTMLButtonElement>('.keybind-btn');
      if (action && btn) {
        this.keybindRowEls[action] = row;
        this.keybindBtnEls[action] = btn;
        btn.addEventListener('click', () => this.beginCapture(action));
      }
    });

    this.presetSelectEl.addEventListener('change', () => {
      const val = this.presetSelectEl.value;
      if (val !== 'custom' && val in KEYBIND_PRESETS) {
        const presetId = val as BuiltinPresetId;
        this.cancelCapture(false);
        this.keybinds.applyPreset(presetId);
        this.setKeybindStatus(`Preset applied: ${KEYBIND_PRESETS[presetId].name}`);
      }
      this.presetSelectEl.blur();
    });

    root.querySelector('#btn-reset-keybinds')!.addEventListener('click', () => {
      this.cancelCapture(false);
      this.keybinds.resetToDefaults();
      this.setKeybindStatus('Defaults restored');
    });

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
        <span class="slot-key">${this.keybinds.getPrimaryLabel(skillId)}</span>
        <div class="skill-cd-overlay"></div>
        <div class="skill-cd-text"></div>
      `;
      btn.addEventListener('click', () => this.callbacks.onCastSkill(skillId));
      btn.addEventListener('mousemove', (e) => {
        const eff = this.latestState ? getEffectiveSkill(this.latestState, skillId) : undefined;
        this.tooltip.showSkill(def, e.clientX, e.clientY, eff, this.keybinds.formatSkillHotkey(skillId));
      });
      btn.addEventListener('mouseleave', () => this.tooltip.hide());
      skillBar.appendChild(btn);

      this.skillEls[skillId] = {
        btn,
        keyEl: btn.querySelector('.slot-key')!,
        manaEl: btn.querySelector('.skill-mana')!,
        pipsEl: btn.querySelector('.skill-link-pips')!,
        cdOverlay: btn.querySelector('.skill-cd-overlay')!,
        cdText: btn.querySelector('.skill-cd-text')!,
      };
    }

    this.keybinds.subscribe(() => this.syncKeybindLabels());
    this.syncKeybindLabels();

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
    this.helpBtnEl.classList.toggle('is-active', open);
    if (!open) {
      this.cancelCapture(false);
    } else {
      this.syncKeybindLabels();
      if (!this.capturingAction) {
        this.setKeybindStatus('Ready');
      }
    }
  }

  public isHelpOpen(): boolean {
    return this.helpOpen;
  }

  public isCapturingKeybind(): boolean {
    return this.helpOpen && this.capturingAction !== null;
  }

  public handleKeyCapture(code: string): void {
    const action = this.capturingAction;
    if (!action) return;

    if (code === 'Escape') {
      this.cancelCapture(true);
      return;
    }

    const result = this.keybinds.rebind(action, code);
    if (result.rejectedReason === 'reserved') {
      this.setKeybindStatus('Key is reserved — press another key');
      return;
    }

    this.capturingAction = null;
    this.syncKeybindLabels();

    const actionLabel = KEYBIND_ACTION_META[action].label;
    const keyLabel = formatKeyCode(code);
    if (result.swappedWith) {
      const otherLabel = KEYBIND_ACTION_META[result.swappedWith.action].label;
      this.setKeybindStatus(`Swapped ${keyLabel} with ${otherLabel}`);
    } else if (result.changed) {
      this.setKeybindStatus(`Bound ${actionLabel} to ${keyLabel}`);
    } else {
      this.setKeybindStatus(`${actionLabel} kept as ${keyLabel}`);
    }
  }

  private renderKeybindSection(section: KeybindSection, title: string): string {
    const rows = KEYBIND_ACTIONS.filter((item) => item.section === section)
      .map(
        (item) => `
        <div class="keybind-row" data-action="${item.action}">
          <span class="keybind-action-label">${item.label}</span>
          <button class="keybind-btn" type="button" data-action="${item.action}">—</button>
        </div>`
      )
      .join('');

    return `
      <div class="keybind-section">
        <h4 class="keybind-section-title">${title}</h4>
        <div class="keybind-list">${rows}</div>
      </div>`;
  }

  private beginCapture(action: KeybindAction): void {
    if (this.capturingAction === action) return;
    if (this.capturingAction) {
      this.clearCaptureVisuals(this.capturingAction);
    }
    this.capturingAction = action;
    const row = this.keybindRowEls[action];
    const btn = this.keybindBtnEls[action];
    if (row) row.classList.add('is-capturing');
    if (btn) {
      btn.classList.add('is-capturing');
      btn.setAttribute('data-capturing', 'true');
      btn.textContent = 'Press any key...';
      btn.blur();
    }
    this.setKeybindStatus(`Awaiting input for ${KEYBIND_ACTION_META[action].label}`);
  }

  private cancelCapture(showCancelledStatus: boolean): void {
    if (!this.capturingAction) return;
    const prev = this.capturingAction;
    this.capturingAction = null;
    this.clearCaptureVisuals(prev);
    this.syncKeybindLabels();
    if (showCancelledStatus) {
      this.setKeybindStatus('Capture cancelled');
    }
  }

  private clearCaptureVisuals(action: KeybindAction): void {
    const row = this.keybindRowEls[action];
    const btn = this.keybindBtnEls[action];
    if (row) row.classList.remove('is-capturing');
    if (btn) {
      btn.classList.remove('is-capturing');
      btn.removeAttribute('data-capturing');
    }
  }

  private setKeybindStatus(message: string): void {
    this.keybindStatusEl.textContent = message;
  }

  public syncKeybindLabels(): void {
    // Top-right nav badges
    const navActions: KeybindAction[] = [
      'toggleInventory',
      'toggleGems',
      'togglePassives',
      'toggleMinimap',
      'toggleHelp',
      'toggleMute',
    ];
    for (const action of navActions) {
      const kbd = this.navKeyEls[action];
      if (kbd) {
        kbd.textContent = this.keybinds.getPrimaryLabel(action);
      }
    }
    this.muteBtnEl.title = `Toggle Audio (${this.keybinds.getPrimaryLabel('toggleMute')})`;

    // Flasks
    const lifeKey = this.keybinds.getPrimaryLabel('lifeFlask');
    const manaKey = this.keybinds.getPrimaryLabel('manaFlask');
    this.lifeFlaskKeyEl.textContent = lifeKey;
    this.manaFlaskKeyEl.textContent = manaKey;
    this.lifeFlaskBtnEl.title = `Life Flask (${lifeKey})`;
    this.manaFlaskBtnEl.title = `Mana Flask (${manaKey})`;

    // Skill bar
    for (const skillId of SKILL_ORDER) {
      const ui = this.skillEls[skillId];
      if (ui) {
        ui.keyEl.textContent = this.keybinds.getPrimaryLabel(skillId);
      }
    }

    // Controls modal keycaps
    for (const item of KEYBIND_ACTIONS) {
      const row = this.keybindRowEls[item.action];
      const btn = this.keybindBtnEls[item.action];
      if (!btn || !row) continue;

      if (this.capturingAction === item.action) {
        row.classList.add('is-capturing');
        btn.classList.add('is-capturing');
        btn.setAttribute('data-capturing', 'true');
        btn.textContent = 'Press any key...';
      } else {
        row.classList.remove('is-capturing');
        btn.classList.remove('is-capturing');
        btn.removeAttribute('data-capturing');
        btn.textContent = this.keybinds.getPrimaryLabel(item.action);
      }
    }

    // Preset selector
    const presetId = this.keybinds.getPresetId();
    if (presetId === 'custom') {
      const baseName = KEYBIND_PRESETS[this.keybinds.getBasePresetId()].name;
      this.customPresetOptionEl.hidden = false;
      this.customPresetOptionEl.textContent = `Custom (${baseName})`;
      this.presetSelectEl.value = 'custom';
    } else {
      this.customPresetOptionEl.hidden = true;
      this.presetSelectEl.value = presetId;
    }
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
      this.deathSummaryEl.textContent = `Reached Floor ${state.floor} · Level ${player.level} · ${state.kills} Monsters Slain`;
    } else {
      this.deathOverlayEl.classList.add('hidden');
    }
  }
}
