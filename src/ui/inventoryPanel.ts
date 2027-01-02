import { MAX_INVENTORY_SIZE } from '../game/engine';
import type { EquipmentSlot, GameState, Item } from '../game/types';
import { DialogController } from './dialogController';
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

export class InventoryPanel {
  private panelEl: HTMLDivElement;
  private equipGridEl: HTMLElement;
  private invGridEl: HTMLElement;
  private statsGridEl: HTMLElement;
  private invCountEl: HTMLElement;
  private open = false;
  private lastSignature = '';
  private dialog: DialogController;

  constructor(
    root: HTMLElement,
    private callbacks: InventoryCallbacks,
    private tooltip: TooltipController
  ) {
    this.panelEl = document.createElement('div');
    this.panelEl.id = 'inventory-panel';
    this.panelEl.className = 'side-panel inventory-panel hidden';
    this.panelEl.innerHTML = `
      <div class="panel-header">
        <h3 id="inventory-dialog-title">Character &amp; Inventory</h3>
        <button id="btn-close-inv" class="close-btn" type="button" aria-label="Close Inventory">✕</button>
      </div>

      <div class="panel-section">
        <div class="section-title">Equipped Gear <span class="section-hint">(Click to Unequip)</span></div>
        <div id="equip-grid" class="equip-grid"></div>
      </div>

      <div class="panel-section">
        <div class="section-title">Character Stats</div>
        <div id="stats-grid" class="stats-grid"></div>
      </div>

      <div class="panel-section">
        <div class="section-title">Backpack <span id="inv-count" class="section-hint">0 / ${MAX_INVENTORY_SIZE}</span></div>
        <div id="inv-grid" class="inv-grid"></div>
        <div class="inv-footer-hint">Left-click item to Equip · Right-click to Drop</div>
      </div>
    `;
    root.appendChild(this.panelEl);

    this.equipGridEl = this.panelEl.querySelector('#equip-grid')!;
    this.invGridEl = this.panelEl.querySelector('#inv-grid')!;
    this.statsGridEl = this.panelEl.querySelector('#stats-grid')!;
    this.invCountEl = this.panelEl.querySelector('#inv-count')!;

    this.panelEl.querySelector('#btn-close-inv')!.addEventListener('click', () => {
      this.callbacks.onClose();
    });

    // Prevent clicks inside panel from leaking to canvas
    this.panelEl.addEventListener('mousedown', (e) => e.stopPropagation());
    this.panelEl.addEventListener('contextmenu', (e) => e.preventDefault());

    this.dialog = new DialogController({
      container: this.panelEl,
      role: 'dialog',
      labelledBy: 'inventory-dialog-title',
      modal: false,
      dismissOnEscape: true,
      onRequestClose: () => this.callbacks.onClose(),
    });
  }

  public isOpen(): boolean {
    return this.open;
  }

  public setOpen(open: boolean, state?: GameState, restoreFocus = true): void {
    if (this.open === open) {
      if (open && state) {
        this.lastSignature = '';
        this.render(state);
      }
      return;
    }
    this.open = open;
    this.panelEl.classList.toggle('hidden', !open);
    if (!open) {
      this.tooltip.hide();
      this.dialog.close(restoreFocus);
    } else {
      if (state) {
        this.lastSignature = '';
        this.render(state);
      }
      this.dialog.open();
    }
  }

  public render(state: GameState): void {
    if (!this.open) return;

    const { player } = state;
    const sig = JSON.stringify({
      lvl: player.level,
      stats: player.stats,
      eq: Object.values(player.equipment).map((i) => i?.id ?? null),
      inv: player.inventory.map((i) => i.id),
    });
    if (sig === this.lastSignature) return;
    this.lastSignature = sig;

    // Render Equipment Slots
    this.equipGridEl.innerHTML = '';
    for (const def of SLOTS) {
      const item = player.equipment[def.slot];
      const slotEl = document.createElement('button');
      slotEl.type = 'button';
      slotEl.className = `equip-slot ${item ? `rarity-border-${item.rarity} rarity-glow-${item.rarity}` : 'empty'}`;
      slotEl.innerHTML = `
        <span class="equip-slot-label">${SLOT_SVG_ICONS[def.slot]}<span>${def.label}</span></span>
        <span class="equip-item-name ${item ? `rarity-text-${item.rarity}` : ''}">
          ${item ? item.name : 'Empty'}
        </span>
      `;
      if (item) {
        slotEl.addEventListener('click', () => {
          this.tooltip.hide();
          this.callbacks.onUnequipSlot(def.slot);
        });
        slotEl.addEventListener('mousemove', (e) =>
          this.tooltip.showItem(item, e.clientX, e.clientY, 'Click to unequip')
        );
        slotEl.addEventListener('mouseleave', () => this.tooltip.hide());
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

    for (let i = 0; i < MAX_INVENTORY_SIZE; i++) {
      const item: Item | undefined = player.inventory[i];
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = `inv-cell ${item ? `rarity-border-${item.rarity} rarity-glow-${item.rarity}` : 'empty'}`;

      if (item) {
        const iconSvg = SLOT_SVG_ICONS[item.slot];
        cell.innerHTML = `
          <span class="inv-icon">${iconSvg}</span>
          <span class="inv-mini-name rarity-text-${item.rarity}">${item.name}</span>
        `;
        cell.addEventListener('click', () => {
          this.tooltip.hide();
          this.callbacks.onEquipItem(item.id);
        });
        cell.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          this.tooltip.hide();
          this.callbacks.onDropItem(item.id);
        });
        cell.addEventListener('mousemove', (e) =>
          this.tooltip.showItem(
            item,
            e.clientX,
            e.clientY,
            'Left-click to equip · Right-click to drop',
            player.equipment[item.slot]
          )
        );
        cell.addEventListener('mouseleave', () => this.tooltip.hide());
      }

      this.invGridEl.appendChild(cell);
    }
  }
}
