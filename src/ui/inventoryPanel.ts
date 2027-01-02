import { MAX_INVENTORY_SIZE } from '../game/engine';
import type { EquipmentSlot, GameState, Item } from '../game/types';
import { SLOT_SVG_ICONS } from './icons';
import type { TooltipController } from './tooltip';

export interface InventoryCallbacks {
  onEquipItem: (itemId: string) => void;
  onUnequipSlot: (slot: EquipmentSlot) => void;
  onDropItem: (itemId: string) => void;
  onClose: () => void;
}

const SLOTS: Array<{ slot: EquipmentSlot; label: string }> = [
  { slot: 'weapon', label: 'Weapon' },
  { slot: 'armor', label: 'Armor' },
  { slot: 'ring', label: 'Ring' },
  { slot: 'amulet', label: 'Amulet' },
];

type PendingFocusTarget =
  | { kind: 'equip'; slot: EquipmentSlot }
  | { kind: 'inv'; index: number };

export class InventoryPanel {
  private panelEl: HTMLDivElement;
  private equipGridEl: HTMLElement;
  private invGridEl: HTMLElement;
  private statsGridEl: HTMLElement;
  private invCountEl: HTMLElement;
  private actionLabelEl: HTMLElement;
  private equipActionBtn: HTMLButtonElement;
  private dropActionBtn: HTMLButtonElement;
  private closeBtnEl: HTMLButtonElement;
  private open = false;
  private lastSignature = '';
  private selectedItemId: string | null = null;
  private selectedSlotIndex = 0;
  private latestState: GameState | null = null;
  private pendingFocusRestore: PendingFocusTarget | null = null;

  constructor(
    root: HTMLElement,
    private callbacks: InventoryCallbacks,
    private tooltip: TooltipController
  ) {
    this.panelEl = document.createElement('div');
    this.panelEl.className = 'side-panel inventory-panel hidden';
    this.panelEl.innerHTML = `
      <div class="panel-header">
        <h3>Character &amp; Inventory</h3>
        <button id="btn-close-inv" class="close-btn" type="button" aria-label="Close Inventory">✕</button>
      </div>

      <div class="panel-section">
        <div class="section-title">Equipped Gear <span class="section-hint">(Click / Enter to Unequip)</span></div>
        <div id="equip-grid" class="equip-grid"></div>
      </div>

      <div class="panel-section">
        <div class="section-title">Character Stats</div>
        <div id="stats-grid" class="stats-grid"></div>
      </div>

      <div class="panel-section">
        <div class="section-title">Backpack <span id="inv-count" class="section-hint">0 / ${MAX_INVENTORY_SIZE}</span></div>
        <div id="inv-grid" class="inv-grid"></div>
        <div id="inv-action-bar" class="inv-action-bar" aria-label="Selected item actions">
          <span id="inv-action-label" class="inv-action-label">Focus a backpack item</span>
          <div class="inv-action-buttons">
            <button id="btn-inv-equip" class="inv-action-btn inv-action-equip" type="button" disabled>Equip</button>
            <button id="btn-inv-drop" class="inv-action-btn inv-action-drop" type="button" disabled>Drop</button>
          </div>
        </div>
        <div class="inv-footer-hint">Click / Enter to Equip · Right-click / Del to Drop</div>
      </div>
    `;
    root.appendChild(this.panelEl);

    this.equipGridEl = this.panelEl.querySelector('#equip-grid')!;
    this.invGridEl = this.panelEl.querySelector('#inv-grid')!;
    this.statsGridEl = this.panelEl.querySelector('#stats-grid')!;
    this.invCountEl = this.panelEl.querySelector('#inv-count')!;
    this.actionLabelEl = this.panelEl.querySelector('#inv-action-label')!;
    this.equipActionBtn = this.panelEl.querySelector('#btn-inv-equip') as HTMLButtonElement;
    this.dropActionBtn = this.panelEl.querySelector('#btn-inv-drop') as HTMLButtonElement;
    this.closeBtnEl = this.panelEl.querySelector('#btn-close-inv') as HTMLButtonElement;

    this.closeBtnEl.addEventListener('click', () => {
      this.callbacks.onClose();
    });

    this.equipActionBtn.addEventListener('click', () => {
      if (!this.selectedItemId) return;
      this.pendingFocusRestore = { kind: 'inv', index: this.selectedSlotIndex };
      this.tooltip.hide();
      this.callbacks.onEquipItem(this.selectedItemId);
    });

    this.dropActionBtn.addEventListener('click', () => {
      if (!this.selectedItemId) return;
      this.pendingFocusRestore = { kind: 'inv', index: this.selectedSlotIndex };
      this.tooltip.hide();
      this.callbacks.onDropItem(this.selectedItemId);
    });

    // Prevent clicks inside panel from leaking to canvas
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
      this.tooltip.hide();
      this.pendingFocusRestore = null;
    } else if (state) {
      this.lastSignature = '';
      this.render(state);
    }
  }

  private updateActionBar(state: GameState): void {
    const items = state.player.inventory;
    let selected = this.selectedItemId
      ? items.find((i) => i.id === this.selectedItemId) ?? null
      : null;

    if (!selected && items.length > 0) {
      const clampedIdx = Math.max(0, Math.min(this.selectedSlotIndex, items.length - 1));
      selected = items[clampedIdx] ?? null;
      this.selectedItemId = selected?.id ?? null;
      this.selectedSlotIndex = clampedIdx;
    } else if (!selected) {
      this.selectedItemId = null;
      this.selectedSlotIndex = 0;
    }

    if (selected) {
      this.actionLabelEl.textContent = selected.name;
      this.actionLabelEl.className = `inv-action-label has-item rarity-text-${selected.rarity}`;
      this.equipActionBtn.disabled = false;
      this.dropActionBtn.disabled = false;
    } else {
      this.actionLabelEl.textContent = 'Backpack empty';
      this.actionLabelEl.className = 'inv-action-label';
      this.equipActionBtn.disabled = true;
      this.dropActionBtn.disabled = true;
    }
  }

  private syncSelectedCellHighlight(): void {
    const cells = this.invGridEl.querySelectorAll<HTMLButtonElement>('.inv-cell');
    for (const cell of cells) {
      const isSelected = Boolean(this.selectedItemId && cell.dataset.itemId === this.selectedItemId);
      cell.classList.toggle('is-selected', isSelected);
    }
  }

  public render(state: GameState): void {
    if (!this.open) return;
    this.latestState = state;

    const { player } = state;
    const sig = JSON.stringify({
      lvl: player.level,
      stats: player.stats,
      eq: Object.values(player.equipment).map((i) => i?.id ?? null),
      inv: player.inventory.map((i) => i.id),
    });
    if (sig === this.lastSignature) return;
    this.lastSignature = sig;

    // Capture focus target before rebuilding grid DOM so keyboard focus is never lost
    let focusTarget: PendingFocusTarget | null = this.pendingFocusRestore;
    this.pendingFocusRestore = null;

    if (!focusTarget && typeof document !== 'undefined') {
      const active = document.activeElement as HTMLElement | null;
      if (active && this.panelEl.contains(active)) {
        const equipSlot = active.dataset.equipSlot as EquipmentSlot | undefined;
        const invIndex = active.dataset.invIndex;
        if (equipSlot) {
          focusTarget = { kind: 'equip', slot: equipSlot };
        } else if (invIndex !== undefined) {
          focusTarget = { kind: 'inv', index: Number(invIndex) };
        }
      }
    }

    // Render Equipment Slots
    this.equipGridEl.innerHTML = '';
    for (const def of SLOTS) {
      const item = player.equipment[def.slot];
      const slotEl = document.createElement('button');
      slotEl.type = 'button';
      slotEl.dataset.equipSlot = def.slot;
      slotEl.className = `equip-slot ${item ? `rarity-border-${item.rarity} rarity-glow-${item.rarity}` : 'empty'}`;
      slotEl.setAttribute('aria-label', `${def.label}: ${item ? item.name : 'Empty'}`);
      slotEl.innerHTML = `
        <span class="equip-slot-label">${SLOT_SVG_ICONS[def.slot]}<span>${def.label}</span></span>
        <span class="equip-item-name ${item ? `rarity-text-${item.rarity}` : ''}">
          ${item ? item.name : 'Empty'}
        </span>
      `;
      if (item) {
        const equipHint = 'Click / Enter to unequip';
        slotEl.addEventListener('click', () => {
          this.pendingFocusRestore = { kind: 'equip', slot: def.slot };
          this.tooltip.hide();
          this.callbacks.onUnequipSlot(def.slot);
        });
        slotEl.addEventListener('mousemove', (e) =>
          this.tooltip.showItem(item, e.clientX, e.clientY, equipHint, null, slotEl)
        );
        slotEl.addEventListener('mouseleave', () => this.tooltip.scheduleHide());
        slotEl.addEventListener('focus', () =>
          this.tooltip.showItemForElement(item, slotEl, equipHint)
        );
        slotEl.addEventListener('blur', () => this.tooltip.hideIfNotHovered());
      }
      this.equipGridEl.appendChild(slotEl);
    }

    // Render Live Stats
    const s = player.stats;
    const statRows: Array<[string, string]> = [
      ['Max Life', `${s.maxLife} (+${s.lifeRegen}/s)`],
      ['Max Mana', `${s.maxMana} (+${s.manaRegen}/s)`],
      ['Attack Dmg', `${s.attackDamage}`],
      ['Spell Dmg', `${s.spellDamage}`],
      ['Crit Chance', `${(s.critChance * 100).toFixed(1)}%`],
      ['Crit Mult', `${Math.round(s.critMultiplier * 100)}%`],
      ['Armor', `${s.armor}`],
      ['Move Speed', `${s.moveSpeed}`],
    ];
    this.statsGridEl.innerHTML = statRows
      .map(
        ([k, v]) =>
          `<div class="stat-row"><span class="stat-key">${k}</span><span class="stat-val">${v}</span></div>`
      )
      .join('');

    // Render Inventory Grid
    this.invCountEl.textContent = `${player.inventory.length} / ${MAX_INVENTORY_SIZE}`;
    this.invGridEl.innerHTML = '';

    const backpackHint = 'Click / Enter to equip · Right-click / Del to drop';

    for (let i = 0; i < MAX_INVENTORY_SIZE; i++) {
      const item: Item | undefined = player.inventory[i];
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.dataset.invIndex = `${i}`;
      cell.className = `inv-cell ${item ? `rarity-border-${item.rarity} rarity-glow-${item.rarity}` : 'empty'}`;

      if (item) {
        cell.dataset.itemId = item.id;
        cell.setAttribute('aria-label', `${item.name}, ${item.rarity} ${item.slot}`);
        const iconSvg = SLOT_SVG_ICONS[item.slot];
        cell.innerHTML = `
          <span class="inv-icon">${iconSvg}</span>
          <span class="inv-mini-name rarity-text-${item.rarity}">${item.name}</span>
        `;
        cell.addEventListener('click', () => {
          this.pendingFocusRestore = { kind: 'inv', index: i };
          this.tooltip.hide();
          this.callbacks.onEquipItem(item.id);
        });
        cell.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          this.tooltip.hide();
          this.callbacks.onDropItem(item.id);
        });
        cell.addEventListener('keydown', (e) => {
          if (e.key === 'Delete' || e.key === 'Backspace') {
            e.preventDefault();
            e.stopPropagation();
            this.pendingFocusRestore = { kind: 'inv', index: i };
            this.tooltip.hide();
            this.callbacks.onDropItem(item.id);
          }
        });
        cell.addEventListener('mousemove', (e) =>
          this.tooltip.showItem(
            item,
            e.clientX,
            e.clientY,
            backpackHint,
            player.equipment[item.slot],
            cell
          )
        );
        cell.addEventListener('mouseleave', () => this.tooltip.scheduleHide());
        cell.addEventListener('focus', () => {
          this.selectedItemId = item.id;
          this.selectedSlotIndex = i;
          this.syncSelectedCellHighlight();
          if (this.latestState) {
            this.updateActionBar(this.latestState);
          }
          this.tooltip.showItemForElement(
            item,
            cell,
            backpackHint,
            player.equipment[item.slot]
          );
        });
        cell.addEventListener('blur', () => this.tooltip.hideIfNotHovered());
      } else {
        cell.tabIndex = -1;
        cell.setAttribute('aria-label', `Empty backpack slot ${i + 1}`);
      }

      this.invGridEl.appendChild(cell);
    }

    this.updateActionBar(state);
    this.syncSelectedCellHighlight();

    // Restore keyboard focus to the same slot or nearest remaining button after re-render
    if (focusTarget) {
      if (focusTarget.kind === 'equip') {
        const slotEl = this.equipGridEl.querySelector<HTMLButtonElement>(
          `[data-equip-slot="${focusTarget.slot}"]`
        );
        slotEl?.focus();
      } else {
        const targetIndex =
          player.inventory.length > 0
            ? Math.max(0, Math.min(focusTarget.index, player.inventory.length - 1))
            : 0;
        const cellEl = this.invGridEl.querySelector<HTMLButtonElement>(
          `[data-inv-index="${targetIndex}"]`
        );
        if (cellEl) {
          cellEl.focus();
        } else {
          this.closeBtnEl.focus();
        }
      }
    }
  }
}
