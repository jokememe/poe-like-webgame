import type { GameSettings, ShadowQuality } from '../game/settings';

export type SettingsTab = 'audio' | 'graphics' | 'gameplay';

export interface SettingsModalCallbacks {
  onChange: (patch: Partial<GameSettings>) => void;
  onReset: () => void;
  onClose: () => void;
  onUiClick?: () => void;
}

export class SettingsModal {
  private backdropEl: HTMLElement;
  private tabButtons: Record<SettingsTab, HTMLButtonElement>;
  private tabPanels: Record<SettingsTab, HTMLElement>;

  private masterSlider: HTMLInputElement;
  private masterValueEl: HTMLElement;
  private sfxSlider: HTMLInputElement;
  private sfxValueEl: HTMLElement;
  private uiSlider: HTMLInputElement;
  private uiValueEl: HTMLElement;
  private muteSwitch: HTMLButtonElement;

  private shadowButtons: Record<ShadowQuality, HTMLButtonElement>;
  private bloomSwitch: HTMLButtonElement;

  private shakeSwitch: HTMLButtonElement;
  private combatTextSwitch: HTMLButtonElement;

  private open = false;
  private activeTab: SettingsTab = 'audio';
  private currentSettings: GameSettings;

  constructor(
    root: HTMLElement,
    initialSettings: GameSettings,
    private callbacks: SettingsModalCallbacks
  ) {
    this.currentSettings = { ...initialSettings };

    root.innerHTML = `
      <div id="settings-backdrop" class="modal-backdrop settings-backdrop hidden">
        <section
          class="settings-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-modal-title"
        >
          <div class="settings-header">
            <h2 id="settings-modal-title" class="settings-title">SETTINGS</h2>
            <button
              id="btn-settings-close-x"
              class="settings-close-x"
              type="button"
              aria-label="Close Settings"
            >✕</button>
          </div>

          <div class="settings-tabs" role="tablist" aria-label="Settings Categories">
            <button
              id="settings-tab-audio"
              class="settings-tab-btn is-active"
              type="button"
              role="tab"
              aria-selected="true"
              aria-controls="settings-panel-audio"
              data-tab="audio"
            >Audio</button>
            <button
              id="settings-tab-graphics"
              class="settings-tab-btn"
              type="button"
              role="tab"
              aria-selected="false"
              aria-controls="settings-panel-graphics"
              data-tab="graphics"
            >Graphics</button>
            <button
              id="settings-tab-gameplay"
              class="settings-tab-btn"
              type="button"
              role="tab"
              aria-selected="false"
              aria-controls="settings-panel-gameplay"
              data-tab="gameplay"
            >Gameplay</button>
          </div>

          <div class="settings-body">
            <div
              id="settings-panel-audio"
              class="settings-panel"
              role="tabpanel"
              aria-labelledby="settings-tab-audio"
            >
              <div class="settings-slider-group">
                <div class="settings-slider-header">
                  <label class="settings-label" for="settings-slider-master">Master Volume</label>
                  <span id="settings-val-master" class="settings-value">80%</span>
                </div>
                <input
                  id="settings-slider-master"
                  class="gothic-slider"
                  type="range"
                  min="0"
                  max="100"
                  step="1"
                  value="80"
                />
              </div>

              <div class="settings-slider-group">
                <div class="settings-slider-header">
                  <label class="settings-label" for="settings-slider-sfx">SFX Volume</label>
                  <span id="settings-val-sfx" class="settings-value">75%</span>
                </div>
                <input
                  id="settings-slider-sfx"
                  class="gothic-slider"
                  type="range"
                  min="0"
                  max="100"
                  step="1"
                  value="75"
                />
              </div>

              <div class="settings-slider-group">
                <div class="settings-slider-header">
                  <label class="settings-label" for="settings-slider-ui">UI Volume</label>
                  <span id="settings-val-ui" class="settings-value">65%</span>
                </div>
                <input
                  id="settings-slider-ui"
                  class="gothic-slider"
                  type="range"
                  min="0"
                  max="100"
                  step="1"
                  value="65"
                />
              </div>

              <div class="settings-divider"></div>

              <div class="settings-toggle-row">
                <div class="settings-row-copy">
                  <span class="settings-label">Mute All Audio (M)</span>
                  <span class="settings-sublabel">Silence all ambient, combat, and interface sound</span>
                </div>
                <button
                  id="settings-toggle-mute"
                  class="gothic-switch"
                  type="button"
                  role="switch"
                  aria-checked="false"
                  aria-label="Mute All Audio"
                >
                  <span class="gothic-switch-thumb"></span>
                </button>
              </div>
            </div>

            <div
              id="settings-panel-graphics"
              class="settings-panel hidden"
              role="tabpanel"
              aria-labelledby="settings-tab-graphics"
            >
              <div class="settings-toggle-row">
                <div class="settings-row-copy">
                  <span class="settings-label">Shadow Quality</span>
                  <span class="settings-sublabel">Real-time directional shadows on dungeon walls and entities</span>
                </div>
                <div class="settings-segmented" role="group" aria-label="Shadow Quality">
                  <button
                    id="settings-shadow-off"
                    class="settings-seg-btn"
                    type="button"
                    data-shadow="off"
                    aria-pressed="false"
                  >Off</button>
                  <button
                    id="settings-shadow-low"
                    class="settings-seg-btn"
                    type="button"
                    data-shadow="low"
                    aria-pressed="false"
                  >Low</button>
                  <button
                    id="settings-shadow-high"
                    class="settings-seg-btn"
                    type="button"
                    data-shadow="high"
                    aria-pressed="true"
                  >High</button>
                </div>
              </div>

              <div class="settings-divider"></div>

              <div class="settings-toggle-row">
                <div class="settings-row-copy">
                  <span class="settings-label">Bloom Post-Processing</span>
                  <span class="settings-sublabel">Soft emissive glow on spells, runes, and loot beams</span>
                </div>
                <button
                  id="settings-toggle-bloom"
                  class="gothic-switch"
                  type="button"
                  role="switch"
                  aria-checked="true"
                  aria-label="Bloom Post-Processing"
                >
                  <span class="gothic-switch-thumb"></span>
                </button>
              </div>
            </div>

            <div
              id="settings-panel-gameplay"
              class="settings-panel hidden"
              role="tabpanel"
              aria-labelledby="settings-tab-gameplay"
            >
              <div class="settings-toggle-row">
                <div class="settings-row-copy">
                  <span class="settings-label">Screen Shake</span>
                  <span class="settings-sublabel">Camera impact shake on crits, explosions, and boss slams</span>
                </div>
                <button
                  id="settings-toggle-shake"
                  class="gothic-switch"
                  type="button"
                  role="switch"
                  aria-checked="true"
                  aria-label="Screen Shake"
                >
                  <span class="gothic-switch-thumb"></span>
                </button>
              </div>

              <div class="settings-divider"></div>

              <div class="settings-toggle-row">
                <div class="settings-row-copy">
                  <span class="settings-label">Floating Combat Text</span>
                  <span class="settings-sublabel">Display floating damage numbers, crits, and combat callouts</span>
                </div>
                <button
                  id="settings-toggle-combat-text"
                  class="gothic-switch"
                  type="button"
                  role="switch"
                  aria-checked="true"
                  aria-label="Floating Combat Text"
                >
                  <span class="gothic-switch-thumb"></span>
                </button>
              </div>
            </div>
          </div>

          <div class="settings-footer">
            <button id="btn-settings-reset" class="settings-btn-secondary" type="button">
              Reset to Defaults
            </button>
            <button id="btn-settings-close" class="settings-btn-primary" type="button">
              Close (Esc)
            </button>
          </div>
        </section>
      </div>
    `;

    this.backdropEl = root.querySelector('#settings-backdrop')!;
    this.tabButtons = {
      audio: root.querySelector('#settings-tab-audio')!,
      graphics: root.querySelector('#settings-tab-graphics')!,
      gameplay: root.querySelector('#settings-tab-gameplay')!,
    };
    this.tabPanels = {
      audio: root.querySelector('#settings-panel-audio')!,
      graphics: root.querySelector('#settings-panel-graphics')!,
      gameplay: root.querySelector('#settings-panel-gameplay')!,
    };

    this.masterSlider = root.querySelector('#settings-slider-master')!;
    this.masterValueEl = root.querySelector('#settings-val-master')!;
    this.sfxSlider = root.querySelector('#settings-slider-sfx')!;
    this.sfxValueEl = root.querySelector('#settings-val-sfx')!;
    this.uiSlider = root.querySelector('#settings-slider-ui')!;
    this.uiValueEl = root.querySelector('#settings-val-ui')!;
    this.muteSwitch = root.querySelector('#settings-toggle-mute')!;

    this.shadowButtons = {
      off: root.querySelector('#settings-shadow-off')!,
      low: root.querySelector('#settings-shadow-low')!,
      high: root.querySelector('#settings-shadow-high')!,
    };
    this.bloomSwitch = root.querySelector('#settings-toggle-bloom')!;

    this.shakeSwitch = root.querySelector('#settings-toggle-shake')!;
    this.combatTextSwitch = root.querySelector('#settings-toggle-combat-text')!;

    // Backdrop click closes modal
    this.backdropEl.addEventListener('mousedown', (e) => {
      if (e.target === this.backdropEl) {
        this.callbacks.onClose();
      }
    });

    // Header & footer actions
    root.querySelector('#btn-settings-close-x')!.addEventListener('click', () => {
      this.callbacks.onUiClick?.();
      this.callbacks.onClose();
    });
    root.querySelector('#btn-settings-close')!.addEventListener('click', () => {
      this.callbacks.onUiClick?.();
      this.callbacks.onClose();
    });
    root.querySelector('#btn-settings-reset')!.addEventListener('click', () => {
      this.callbacks.onReset();
      this.callbacks.onUiClick?.();
    });

    // Tab switching
    (['audio', 'graphics', 'gameplay'] as SettingsTab[]).forEach((tab) => {
      this.tabButtons[tab].addEventListener('click', () => {
        this.setActiveTab(tab);
        this.callbacks.onUiClick?.();
      });
    });

    // Audio sliders (live-applied)
    this.masterSlider.addEventListener('input', () => {
      const val = Number(this.masterSlider.value);
      this.updateSliderVisual(this.masterSlider, this.masterValueEl, val);
      this.callbacks.onChange({ masterVolume: val });
    });
    this.sfxSlider.addEventListener('input', () => {
      const val = Number(this.sfxSlider.value);
      this.updateSliderVisual(this.sfxSlider, this.sfxValueEl, val);
      this.callbacks.onChange({ sfxVolume: val });
    });
    this.uiSlider.addEventListener('input', () => {
      const val = Number(this.uiSlider.value);
      this.updateSliderVisual(this.uiSlider, this.uiValueEl, val);
      this.callbacks.onChange({ uiVolume: val });
    });
    this.uiSlider.addEventListener('change', () => {
      this.callbacks.onUiClick?.();
    });

    // Mute switch
    this.muteSwitch.addEventListener('click', () => {
      const nextMuted = !this.currentSettings.muted;
      this.callbacks.onChange({ muted: nextMuted });
      if (!nextMuted) {
        this.callbacks.onUiClick?.();
      }
    });

    // Shadow Quality segmented control
    (['off', 'low', 'high'] as ShadowQuality[]).forEach((quality) => {
      this.shadowButtons[quality].addEventListener('click', () => {
        this.callbacks.onChange({ shadowQuality: quality });
        this.callbacks.onUiClick?.();
      });
    });

    // Bloom switch
    this.bloomSwitch.addEventListener('click', () => {
      this.callbacks.onChange({ bloomEnabled: !this.currentSettings.bloomEnabled });
      this.callbacks.onUiClick?.();
    });

    // Screen Shake switch
    this.shakeSwitch.addEventListener('click', () => {
      this.callbacks.onChange({ screenShakeEnabled: !this.currentSettings.screenShakeEnabled });
      this.callbacks.onUiClick?.();
    });

    // Floating Combat Text switch
    this.combatTextSwitch.addEventListener('click', () => {
      this.callbacks.onChange({
        floatingCombatTextEnabled: !this.currentSettings.floatingCombatTextEnabled,
      });
      this.callbacks.onUiClick?.();
    });

    this.sync(initialSettings);
  }

  public isOpen(): boolean {
    return this.open;
  }

  public setOpen(open: boolean): void {
    this.open = open;
    this.backdropEl.classList.toggle('hidden', !open);
  }

  public setActiveTab(tab: SettingsTab): void {
    this.activeTab = tab;
    (['audio', 'graphics', 'gameplay'] as SettingsTab[]).forEach((t) => {
      const isSelected = t === tab;
      this.tabButtons[t].classList.toggle('is-active', isSelected);
      this.tabButtons[t].setAttribute('aria-selected', String(isSelected));
      this.tabPanels[t].classList.toggle('hidden', !isSelected);
    });
  }

  public getActiveTab(): SettingsTab {
    return this.activeTab;
  }

  public sync(settings: GameSettings): void {
    this.currentSettings = { ...settings };

    this.updateSliderVisual(this.masterSlider, this.masterValueEl, settings.masterVolume);
    this.updateSliderVisual(this.sfxSlider, this.sfxValueEl, settings.sfxVolume);
    this.updateSliderVisual(this.uiSlider, this.uiValueEl, settings.uiVolume);

    this.updateSwitchVisual(this.muteSwitch, settings.muted);

    (['off', 'low', 'high'] as ShadowQuality[]).forEach((q) => {
      const active = settings.shadowQuality === q;
      this.shadowButtons[q].classList.toggle('is-active', active);
      this.shadowButtons[q].setAttribute('aria-pressed', String(active));
    });
    this.updateSwitchVisual(this.bloomSwitch, settings.bloomEnabled);

    this.updateSwitchVisual(this.shakeSwitch, settings.screenShakeEnabled);
    this.updateSwitchVisual(this.combatTextSwitch, settings.floatingCombatTextEnabled);
  }

  private updateSliderVisual(
    input: HTMLInputElement,
    labelEl: HTMLElement,
    value: number
  ): void {
    const pct = Math.max(0, Math.min(100, Math.round(value)));
    input.value = String(pct);
    labelEl.textContent = `${pct}%`;
    input.style.background = `linear-gradient(to right, #c8a464 0%, #c8a464 ${pct}%, #100d15 ${pct}%, #100d15 100%)`;
  }

  private updateSwitchVisual(btn: HTMLButtonElement, checked: boolean): void {
    btn.setAttribute('aria-checked', String(checked));
    btn.classList.toggle('is-on', checked);
  }
}
