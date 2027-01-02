import { SKILL_ORDER, SKILLS } from '../game/combat';
import { getEffectiveSkill } from '../game/engine';
import { SUPPORT_GEMS } from '../game/gems';
import type { GameState, SkillId } from '../game/types';
import {
  ACTION_DEFINITIONS,
  isModifierOnlyCode,
  isReservedBindingCode,
  type KeybindingStore,
  type ShortcutActionId,
} from '../input/keyboardRouter';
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
  onRemapCaptureChange?: (capturing: boolean) => void;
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
  private navKbdEls: Partial<Record<ShortcutActionId, HTMLElement>> = {};
  private lifeFlaskKeyEl!: HTMLElement;
  private manaFlaskKeyEl!: HTMLElement;
  private deathOverlayEl!: HTMLElement;
  private deathSummaryEl!: HTMLElement;
  private helpModalEl!: HTMLElement;
  private controlsGridEl!: HTMLElement;
  private singleKeyToggleEl!: HTMLInputElement;
  private requireModToggleEl!: HTMLInputElement;
  private shortcutStatusEl!: HTMLElement;
  private capturingActionId: ShortcutActionId | null = null;
  private helpOpen = false;
  private latestState: GameState | null = null;

  constructor(
    root: HTMLElement,
    private callbacks: HudCallbacks,
    private tooltip: TooltipController,
    private keybindings: KeybindingStore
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
          <kbd data-shortcut-kbd="toggleInventory">I</kbd>
        </button>
        <button id="btn-gems" class="hud-nav-btn" type="button">
          ${HUD_SVG_ICONS.gems}
          <span>Gems</span>
          <kbd data-shortcut-kbd="toggleGems">K</kbd>
          <span id="gem-count-badge" class="badge gem-badge">3</span>
        </button>
        <button id="btn-passives" class="hud-nav-btn" type="button">
          ${HUD_SVG_ICONS.passives}
          <span>Passives</span>
          <kbd data-shortcut-kbd="togglePassiveTree">P</kbd>
          <span id="passive-points-badge" class="badge hidden">1</span>
        </button>
        <button id="btn-minimap" class="hud-nav-btn" type="button">
          ${HUD_SVG_ICONS.map}
          <span>Map</span>
          <kbd data-shortcut-kbd="toggleMinimap">O</kbd>
        </button>
        <button id="btn-help" class="hud-nav-btn" type="button">
          ${HUD_SVG_ICONS.help}
          <span>Controls</span>
          <kbd data-shortcut-kbd="toggleHelp">H</kbd>
        </button>
        <button id="btn-mute" class="hud-nav-btn" type="button" aria-label="Toggle Audio" aria-pressed="false" title="Toggle Audio (M)">
          <span id="mute-icon-wrap" class="mute-icon-wrap">${HUD_SVG_ICONS.audioOn}</span>
          <span id="mute-label">Audio</span>
          <kbd data-shortcut-kbd="toggleMute">M</kbd>
        </button>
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
        <div class="help-modal" role="dialog" aria-modal="true" aria-labelledby="help-modal-title">
          <div class="panel-header">
            <h3 id="help-modal-title">Controls &amp; Shortcut Settings</h3>
            <button id="btn-close-help" class="close-btn" type="button" aria-label="Close Controls">✕</button>
          </div>
          <div class="shortcut-settings">
            <div class="shortcut-toggles">
              <label class="shortcut-toggle-label">
                <input id="toggle-single-key-shortcuts" type="checkbox" checked />
                <span>Enable single-character shortcuts</span>
              </label>
              <label class="shortcut-toggle-label">
                <input id="toggle-require-modifier" type="checkbox" />
                <span>Require Alt modifier for character shortcuts</span>
              </label>
            </div>
            <div class="shortcut-actions-bar">
              <div id="shortcut-status" class="shortcut-status" role="status" aria-live="polite">
                Click Remap on any action to assign a custom key or modifier combo.
              </div>
              <button id="btn-reset-shortcuts" class="shortcut-reset-btn" type="button">Reset to Defaults</button>
            </div>
          </div>
          <div id="controls-grid" class="controls-grid"></div>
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
    this.lifeFlaskKeyEl = root.querySelector('#life-flask-key')!;
    this.manaFlaskKeyEl = root.querySelector('#mana-flask-key')!;
    this.muteBtnEl = root.querySelector('#btn-mute')!;
    this.muteIconEl = root.querySelector('#mute-icon-wrap')!;
    this.muteLabelEl = root.querySelector('#mute-label')!;
    this.deathOverlayEl = root.querySelector('#death-overlay')!;
    this.deathSummaryEl = root.querySelector('#death-summary')!;
    this.helpModalEl = root.querySelector('#help-modal')!;
    this.controlsGridEl = root.querySelector('#controls-grid')!;
    this.singleKeyToggleEl = root.querySelector('#toggle-single-key-shortcuts')!;
    this.requireModToggleEl = root.querySelector('#toggle-require-modifier')!;
    this.shortcutStatusEl = root.querySelector('#shortcut-status')!;

    for (const kbd of Array.from(root.querySelectorAll<HTMLElement>('[data-shortcut-kbd]'))) {
      const actionId = kbd.dataset.shortcutKbd as ShortcutActionId | undefined;
      if (actionId) {
        this.navKbdEls[actionId] = kbd;
      }
    }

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
        <span class="slot-key">${this.keybindings.getSkillSlotHint(skillId)}</span>
        <div class="skill-cd-overlay"></div>
        <div class="skill-cd-text"></div>
      `;
      btn.addEventListener('click', () => this.callbacks.onCastSkill(skillId));
      btn.addEventListener('mousemove', (e) => {
        const eff = this.latestState ? getEffectiveSkill(this.latestState, skillId) : undefined;
        this.tooltip.showSkill(
          def,
          e.clientX,
          e.clientY,
          eff,
          this.keybindings.getSkillTooltipHotkey(skillId)
        );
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

    this.singleKeyToggleEl.addEventListener('change', () => {
      this.cancelRemapCapture();
      this.keybindings.setSingleKeyShortcutsEnabled(this.singleKeyToggleEl.checked);
      this.setShortcutStatus(
        this.singleKeyToggleEl.checked
          ? 'Single-character shortcuts enabled.'
          : 'Single-character shortcuts turned off. Tab, Enter, Space, Escape, and modifier combos remain active.',
        false
      );
    });

    this.requireModToggleEl.addEventListener('change', () => {
      this.cancelRemapCapture();
      this.keybindings.setRequireModifier(this.requireModToggleEl.checked);
      this.setShortcutStatus(
        this.requireModToggleEl.checked
          ? 'Alt modifier is now required for character shortcuts.'
          : 'Alt modifier requirement turned off.',
        false
      );
    });

    root.querySelector('#btn-reset-shortcuts')!.addEventListener('click', () => {
      this.cancelRemapCapture();
      this.keybindings.resetDefaults();
      this.setShortcutStatus('Shortcuts restored to defaults.', false);
    });

    this.controlsGridEl.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      const remapBtn = target?.closest<HTMLButtonElement>('[data-remap-action]');
      if (!remapBtn) return;
      const actionId = remapBtn.dataset.remapAction as ShortcutActionId | undefined;
      if (!actionId) return;
      if (this.capturingActionId === actionId) {
        this.cancelRemapCapture();
        this.setShortcutStatus('Remapping canceled.', false);
        return;
      }
      this.startRemapCapture(actionId);
    });

    this.syncShortcutUI();
    this.keybindings.subscribe(() => this.syncShortcutUI());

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
    if (!open) {
      this.cancelRemapCapture();
    }
    this.helpModalEl.classList.toggle('hidden', !open);
    if (!open && document.activeElement instanceof HTMLElement && this.helpModalEl.contains(document.activeElement)) {
      document.activeElement.blur();
    }
  }

  public isHelpOpen(): boolean {
    return this.helpOpen;
  }

  private setShortcutStatus(message: string, isError: boolean): void {
    this.shortcutStatusEl.textContent = message;
    this.shortcutStatusEl.classList.toggle('is-error', isError);
  }

  private startRemapCapture(actionId: ShortcutActionId): void {
    this.cancelRemapCapture();
    this.capturingActionId = actionId;
    this.callbacks.onRemapCaptureChange?.(true);
    const def = ACTION_DEFINITIONS.find((d) => d.id === actionId);
    this.setShortcutStatus(
      `Press a key or modifier combo (e.g. Alt+O, Ctrl+1) for ${def?.label ?? actionId}. Press Escape to cancel.`,
      false
    );
    this.renderControlsGrid();
    window.addEventListener('keydown', this.handleRemapKeyDown, true);
  }

  private cancelRemapCapture(): void {
    if (this.capturingActionId === null) return;
    this.capturingActionId = null;
    window.removeEventListener('keydown', this.handleRemapKeyDown, true);
    this.callbacks.onRemapCaptureChange?.(false);
    this.renderControlsGrid();
  }

  private handleRemapKeyDown = (e: KeyboardEvent): void => {
    const actionId = this.capturingActionId;
    if (!actionId) return;

    if (isModifierOnlyCode(e.code)) {
      return;
    }

    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.cancelRemapCapture();
      this.setShortcutStatus('Remapping canceled.', false);
      return;
    }

    if (isReservedBindingCode(e.code)) {
      // Do not call preventDefault() on Tab so keyboard focus is never trapped
      this.cancelRemapCapture();
      this.setShortcutStatus(
        'Tab, Shift+Tab, and Escape are reserved for navigation and cannot be bound.',
        true
      );
      return;
    }

    e.preventDefault();
    e.stopPropagation();

    const result = this.keybindings.remapAction(actionId, {
      code: e.code,
      ctrl: e.ctrlKey,
      alt: e.altKey,
      shift: e.shiftKey,
      meta: e.metaKey,
    });
    const def = ACTION_DEFINITIONS.find((d) => d.id === actionId);
    this.cancelRemapCapture();
    if (result.ok) {
      this.setShortcutStatus(`Bound ${def?.label ?? actionId} to ${result.formatted}.`, false);
    } else {
      this.setShortcutStatus(result.error, true);
    }
  };

  private syncShortcutUI(): void {
    const navActions: ShortcutActionId[] = [
      'toggleInventory',
      'toggleGems',
      'togglePassiveTree',
      'toggleMinimap',
      'toggleHelp',
      'toggleMute',
    ];
    for (const actionId of navActions) {
      const kbd = this.navKbdEls[actionId];
      if (kbd) {
        kbd.textContent = this.keybindings.getPrimaryHint(actionId);
      }
    }

    const muteHint = this.keybindings.getPrimaryHint('toggleMute');
    this.muteBtnEl.title = `Toggle Audio (${muteHint})`;

    const lifeFlaskHint = this.keybindings.getPrimaryHint('useLifeFlask');
    const manaFlaskHint = this.keybindings.getPrimaryHint('useManaFlask');
    this.lifeFlaskKeyEl.textContent = lifeFlaskHint;
    this.manaFlaskKeyEl.textContent = manaFlaskHint;
    this.lifeFlaskBtnEl.title = `Life Flask (${lifeFlaskHint})`;
    this.manaFlaskBtnEl.title = `Mana Flask (${manaFlaskHint})`;

    for (const skillId of SKILL_ORDER) {
      const ui = this.skillEls[skillId];
      if (ui) {
        ui.keyEl.textContent = this.keybindings.getSkillSlotHint(skillId);
      }
    }

    this.singleKeyToggleEl.checked = this.keybindings.isSingleKeyShortcutsEnabled();
    this.requireModToggleEl.checked = this.keybindings.isRequireModifierEnabled();
    this.requireModToggleEl.disabled = !this.keybindings.isSingleKeyShortcutsEnabled();

    this.renderControlsGrid();
  }

  private renderControlsGrid(): void {
    const moveHint =
      this.keybindings.isSingleKeyShortcutsEnabled() &&
      !this.keybindings.isRequireModifierEnabled()
        ? 'WASD / Arrows'
        : 'Arrows';

    const staticRows = `
      <div class="ctrl-row"><kbd>${moveHint}</kbd><span class="ctrl-desc">Move Exile smoothly (isometric aligned)</span></div>
      <div class="ctrl-row"><kbd>LMB / Hold</kbd><span class="ctrl-desc">Move, loot, interact, or Cleave enemy</span></div>
      <div class="ctrl-row"><kbd>Esc</kbd><span class="ctrl-desc">Close active panel or overlay</span></div>
    `;

    const actionRows = ACTION_DEFINITIONS.map((def) => {
      const isCapturing = this.capturingActionId === def.id;
      const hint = this.keybindings.getDisplayHint(def.id);
      return `
        <div class="ctrl-row ctrl-row-remappable">
          <kbd>${hint}</kbd>
          <span class="ctrl-desc"><strong>${def.label}</strong> — ${def.description}</span>
          <button
            type="button"
            class="remap-btn${isCapturing ? ' is-capturing' : ''}"
            data-remap-action="${def.id}"
            aria-label="Remap ${def.label}"
          >${isCapturing ? 'Press key...' : 'Remap'}</button>
        </div>
      `;
    }).join('');

    this.controlsGridEl.innerHTML = staticRows + actionRows;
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

    // Death screen
    if (player.dead) {
      this.deathOverlayEl.classList.remove('hidden');
      this.deathSummaryEl.textContent = `Reached Floor ${state.floor} · Level ${player.level} · ${state.kills} Monsters Slain`;
    } else {
      this.deathOverlayEl.classList.add('hidden');
    }
  }
}
