// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import axe from 'axe-core';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialGameState } from '../src/game/engine';
import type { GameState } from '../src/game/types';
import { GemPanel } from '../src/ui/gemPanel';
import { HudView } from '../src/ui/hud';
import { InventoryPanel } from '../src/ui/inventoryPanel';
import { MinimapView } from '../src/ui/minimap';
import { PassiveTreePanel } from '../src/ui/passiveTreePanel';
import { TooltipController } from '../src/ui/tooltip';

const INDEX_HTML_PATH = path.resolve(process.cwd(), 'index.html');
const INDEX_HTML = fs.readFileSync(INDEX_HTML_PATH, 'utf-8');

function createMockCanvas2DContext(): CanvasRenderingContext2D {
  const noop = () => {};
  const gradient = { addColorStop: noop };
  return new Proxy(
    {
      clearRect: noop,
      fillRect: noop,
      strokeRect: noop,
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      arc: noop,
      fill: noop,
      stroke: noop,
      save: noop,
      restore: noop,
      translate: noop,
      rotate: noop,
      scale: noop,
      setTransform: noop,
      setLineDash: noop,
      fillText: noop,
      strokeText: noop,
      createRadialGradient: () => gradient,
      createLinearGradient: () => gradient,
      measureText: () => ({ width: 0 }),
    } as unknown as CanvasRenderingContext2D,
    {
      get(target, prop) {
        if (prop in target) {
          return target[prop as keyof CanvasRenderingContext2D];
        }
        return noop;
      },
    }
  );
}

interface MountedApp {
  state: GameState;
  hud: HudView;
  minimap: MinimapView;
  inventoryPanel: InventoryPanel;
  gemPanel: GemPanel;
  passiveTreePanel: PassiveTreePanel;
}

function mountApp(): MountedApp {
  const parsed = new DOMParser().parseFromString(INDEX_HTML, 'text/html');
  document.documentElement.lang = parsed.documentElement.lang || 'en';
  document.head.innerHTML = parsed.head.innerHTML;
  document.body.innerHTML = parsed.body.innerHTML;

  // Ensure CSS `.hidden` hides elements in jsdom so axe-core ignores closed panels/modals
  const style = document.createElement('style');
  style.textContent = '.hidden { display: none !important; }';
  document.head.appendChild(style);

  const state = createInitialGameState();
  const tooltip = new TooltipController(document.getElementById('tooltip-root')!);
  const minimap = new MinimapView(document.getElementById('minimap-root')!);
  const hud = new HudView(
    document.getElementById('hud-root')!,
    {
      onCastSkill: () => {},
      onUseFlask: () => {},
      onToggleInventory: () => {},
      onToggleGems: () => {},
      onTogglePassiveTree: () => {},
      onToggleMinimap: () => {},
      onToggleHelp: () => {},
      onToggleMute: () => {},
      onRestart: () => {},
    },
    tooltip
  );
  const inventoryPanel = new InventoryPanel(
    document.getElementById('inventory-root')!,
    {
      onEquipItem: () => {},
      onUnequipSlot: () => {},
      onDropItem: () => {},
      onClose: () => {},
    },
    tooltip
  );
  const gemPanel = new GemPanel(
    document.getElementById('gem-panel-root')!,
    {
      onSocketGem: () => {},
      onUnsocketGem: () => {},
      onClose: () => {},
    },
    tooltip
  );
  const passiveTreePanel = new PassiveTreePanel(
    document.getElementById('passive-tree-root')!,
    {
      onAllocate: () => {},
      onRefund: () => {},
      onClose: () => {},
    },
    tooltip
  );

  minimap.render(state);
  hud.update(state);

  return { state, hud, minimap, inventoryPanel, gemPanel, passiveTreePanel };
}

async function runAxeScan() {
  return axe.run(document.documentElement, {
    rules: {
      // jsdom does not perform full CSS layout/paint for color contrast computation
      'color-contrast': { enabled: false },
    },
  });
}

describe('Accessibility semantic shell and axe-core regression suite', () => {
  beforeAll(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => createMockCanvas2DContext()
    );
  });

  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  it('reports zero axe-core violations across all six audited UI states', async () => {
    const { state, hud, minimap, inventoryPanel, gemPanel, passiveTreePanel } = mountApp();

    const states: Array<{ name: string; enter: () => void; leave?: () => void }> = [
      {
        name: 'default_hud',
        enter: () => {
          hud.update(state);
        },
      },
      {
        name: 'minimap_overlay',
        enter: () => {
          minimap.setOverlayMode(true);
          minimap.render(state);
        },
        leave: () => {
          minimap.setOverlayMode(false);
          minimap.render(state);
        },
      },
      {
        name: 'inventory_panel',
        enter: () => {
          inventoryPanel.setOpen(true, state);
        },
        leave: () => {
          inventoryPanel.setOpen(false);
        },
      },
      {
        name: 'passive_tree_panel',
        enter: () => {
          passiveTreePanel.setOpen(true, state);
          passiveTreePanel.update(state);
        },
        leave: () => {
          passiveTreePanel.setOpen(false);
        },
      },
      {
        name: 'gem_panel',
        enter: () => {
          gemPanel.setOpen(true, state);
        },
        leave: () => {
          gemPanel.setOpen(false);
        },
      },
      {
        name: 'help_modal',
        enter: () => {
          hud.setHelpOpen(true);
        },
        leave: () => {
          hud.setHelpOpen(false);
        },
      },
    ];

    for (const uiState of states) {
      uiState.enter();
      const results = await runAxeScan();
      const summary = results.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.map((n) => n.html),
      }));
      expect(summary, `Expected 0 axe-core violations in state "${uiState.name}"`).toEqual([]);
      uiState.leave?.();
    }
  });

  it('exposes matching accessible name and aria-pressed toggle state on #btn-mute', async () => {
    const { hud } = mountApp();
    const muteBtn = document.getElementById('btn-mute') as HTMLButtonElement;

    expect(muteBtn.hasAttribute('aria-label')).toBe(false);
    expect(muteBtn.getAttribute('aria-pressed')).toBe('false');
    expect(muteBtn.textContent).toContain('Audio');

    hud.setMuted(true);
    expect(muteBtn.hasAttribute('aria-label')).toBe(false);
    expect(muteBtn.getAttribute('aria-pressed')).toBe('true');
    expect(muteBtn.textContent).toContain('Muted');

    const results = await runAxeScan();
    expect(results.violations).toEqual([]);
  });

  it('labels all 20 backpack buttons (filled and empty), icon buttons, flasks, skills, and gem controls', () => {
    const { state, inventoryPanel, gemPanel, passiveTreePanel, hud } = mountApp();

    // Inventory panel
    inventoryPanel.setOpen(true, state);
    const invClose = document.getElementById('btn-close-inv')!;
    expect(invClose.getAttribute('aria-label')).toBeTruthy();

    const cells = document.querySelectorAll<HTMLButtonElement>('#inv-grid .inv-cell');
    expect(cells.length).toBe(20);
    cells.forEach((cell, idx) => {
      const label = cell.getAttribute('aria-label');
      expect(label, `Backpack cell ${idx + 1} should have aria-label`).toBeTruthy();
      expect(label).toContain(`Backpack slot ${idx + 1}`);
    });
    inventoryPanel.setOpen(false);

    // Gem panel
    gemPanel.setOpen(true, state);
    expect(document.getElementById('btn-close-gems')!.getAttribute('aria-label')).toBeTruthy();
    const sockets = document.querySelectorAll<HTMLButtonElement>('#gem-skills-list .gem-socket');
    expect(sockets.length).toBe(12);
    sockets.forEach((socket) => {
      expect(socket.getAttribute('aria-label')).toBeTruthy();
    });
    const stashItems = document.querySelectorAll<HTMLButtonElement>('#gem-stash-grid .gem-stash-item');
    expect(stashItems.length).toBeGreaterThan(0);
    stashItems.forEach((item) => {
      expect(item.getAttribute('aria-pressed')).toBe('false');
    });
    stashItems[0].click();
    const updatedFirst = document.querySelector<HTMLButtonElement>('#gem-stash-grid .gem-stash-item')!;
    expect(updatedFirst.getAttribute('aria-pressed')).toBe('true');
    gemPanel.setOpen(false);

    // Passive tree panel
    passiveTreePanel.setOpen(true, state);
    expect(document.getElementById('pt-close')!.getAttribute('aria-label')).toBeTruthy();
    expect(document.getElementById('pt-zoom-in')!.getAttribute('aria-label')).toBeTruthy();
    expect(document.getElementById('pt-zoom-out')!.getAttribute('aria-label')).toBeTruthy();
    expect(document.getElementById('passive-canvas')!.getAttribute('role')).toBe('img');
    expect(document.getElementById('passive-canvas')!.getAttribute('aria-label')).toBeTruthy();
    passiveTreePanel.setOpen(false);

    // Help close, flasks, skills, and canvases
    hud.setHelpOpen(true);
    expect(document.getElementById('btn-close-help')!.getAttribute('aria-label')).toBeTruthy();
    hud.setHelpOpen(false);

    expect(document.getElementById('btn-life-flask')!.getAttribute('aria-label')).toContain('Life Flask');
    expect(document.getElementById('btn-mana-flask')!.getAttribute('aria-label')).toContain('Mana Flask');
    const skillBtns = document.querySelectorAll<HTMLButtonElement>('#skill-bar .skill-slot');
    expect(skillBtns.length).toBe(4);
    skillBtns.forEach((btn) => {
      expect(btn.getAttribute('aria-label')).toBeTruthy();
    });

    expect(document.getElementById('game-canvas')!.getAttribute('role')).toBe('img');
    expect(document.getElementById('game-canvas')!.getAttribute('aria-label')).toBeTruthy();
    expect(document.getElementById('overlay-canvas')!.getAttribute('aria-hidden')).toBe('true');
    expect(document.getElementById('minimap-canvas')!.getAttribute('role')).toBe('img');
    expect(document.getElementById('minimap-canvas')!.getAttribute('aria-label')).toBeTruthy();
  });

  it('exposes ARIA meter/progressbar semantics without adding visible labels inside globes and caches unchanged updates', () => {
    const { state, hud } = mountApp();

    const lifeGlobe = document.getElementById('life-globe-wrap')!;
    const manaGlobe = document.getElementById('mana-globe-wrap')!;
    const lifeText = document.getElementById('life-globe-text')!;
    const manaText = document.getElementById('mana-globe-text')!;
    const xpBar = document.getElementById('xp-bar')!;
    const bossMeter = document.getElementById('hud-boss-meter')!;
    const targetMeter = document.getElementById('hud-target-meter')!;

    expect(lifeGlobe.getAttribute('role')).toBe('meter');
    expect(lifeGlobe.getAttribute('aria-label')).toBe('Life');
    expect(lifeGlobe.getAttribute('aria-valuemin')).toBe('0');
    expect(lifeGlobe.getAttribute('aria-valuemax')).toBe(`${state.player.stats.maxLife}`);
    expect(lifeGlobe.getAttribute('aria-valuenow')).toBe(`${Math.ceil(state.player.life)}`);
    expect(lifeText.textContent).not.toMatch(/\b(HP|MP|LIFE|MANA)\b/i);

    expect(manaGlobe.getAttribute('role')).toBe('meter');
    expect(manaGlobe.getAttribute('aria-label')).toBe('Mana');
    expect(manaGlobe.getAttribute('aria-valuemin')).toBe('0');
    expect(manaGlobe.getAttribute('aria-valuemax')).toBe(`${state.player.stats.maxMana}`);
    expect(manaGlobe.getAttribute('aria-valuenow')).toBe(`${Math.floor(state.player.mana)}`);
    expect(manaText.textContent).not.toMatch(/\b(HP|MP|LIFE|MANA)\b/i);

    expect(xpBar.getAttribute('role')).toBe('progressbar');
    expect(bossMeter.getAttribute('role')).toBe('meter');
    expect(targetMeter.getAttribute('role')).toBe('meter');

    // Frame-rate guardrail: unchanged hud.update() should not rewrite ARIA attributes
    const setAttrSpy = vi.spyOn(lifeGlobe, 'setAttribute');
    hud.update(state);
    expect(setAttrSpy).not.toHaveBeenCalled();
  });

  it('fails the axe-core check when an unnamed button is injected', async () => {
    mountApp();
    const badBtn = document.createElement('button');
    badBtn.type = 'button';
    document.querySelector('.hud-top-right')!.appendChild(badBtn);

    const results = await runAxeScan();
    const ruleIds = results.violations.map((v) => v.id);
    expect(ruleIds).toContain('button-name');
  });
});
