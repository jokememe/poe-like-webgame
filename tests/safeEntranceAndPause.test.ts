import { describe, expect, it } from 'vitest';
import {
  createInitialGameState,
  descendToNextFloor,
  updateGameState,
  type InputState,
} from '../src/game/engine';
import { createPanelController } from '../src/ui/panelController';

function idleInput(x = 0, y = 0): InputState {
  return {
    moveX: 0,
    moveY: 0,
    cursorWorld: { x, y },
    mouseLeftHeld: false,
    mouseRightHeld: false,
    shiftHeld: false,
  };
}

function createFakeToggle() {
  let open = false;
  return {
    isOpen: () => open,
    setOpen: (next: boolean) => {
      open = next;
    },
  };
}

function createFakeMinimap() {
  let overlay = false;
  return {
    isOverlayMode: () => overlay,
    setOverlayMode: (next: boolean) => {
      overlay = next;
    },
  };
}

describe('Safe Entrance Room, Auto-Pause Panels, and Topmost Escape', () => {
  it('spawns zero enemies in the entrance room on Floor 1 while keeping adjacent rooms populated and player HP at 100% when idle', () => {
    for (const seed of [101, 202, 1337, 4242, 9001]) {
      const state = createInitialGameState(seed);
      const dungeon = state.world.dungeon!;
      const entranceRoom = dungeon.rooms[dungeon.entranceRoomId];

      const entranceEnemies = state.enemies.filter((e) => e.roomId === entranceRoom.id);
      expect(entranceEnemies.length).toBe(0);

      // Adjacent rooms remain populated
      expect(entranceRoom.neighbors.length).toBeGreaterThan(0);
      for (const neighborId of entranceRoom.neighbors) {
        const neighborEnemies = state.enemies.filter((e) => e.roomId === neighborId);
        expect(neighborEnemies.length).toBeGreaterThan(0);
      }

      // Simulating 6 seconds idle in the entrance hall causes zero damage
      const startLife = state.player.life;
      for (let i = 0; i < 120; i++) {
        updateGameState(state, 0.05, idleInput(state.player.x, state.player.y));
      }
      expect(state.player.life).toBe(startLife);
      expect(state.player.life).toBe(state.player.stats.maxLife);
    }
  });

  it('spawns zero enemies in the entrance room after descending to Floor 2 via descendToNextFloor', () => {
    const state = createInitialGameState(777);
    state.portal = { x: state.player.x, y: state.player.y, active: true, targetFloor: 2 };

    expect(descendToNextFloor(state, 888)).toBe(true);
    expect(state.floor).toBe(2);

    const dungeon = state.world.dungeon!;
    const entranceRoom = dungeon.rooms[dungeon.entranceRoomId];
    const entranceEnemies = state.enemies.filter((e) => e.roomId === entranceRoom.id);
    expect(entranceEnemies.length).toBe(0);

    // Adjacent rooms on Floor 2 are still populated
    for (const neighborId of entranceRoom.neighbors) {
      const neighborEnemies = state.enemies.filter((e) => e.roomId === neighborId);
      expect(neighborEnemies.length).toBeGreaterThan(0);
    }

    // Idle simulation on Floor 2 keeps player HP intact
    const startLife = state.player.life;
    for (let i = 0; i < 120; i++) {
      updateGameState(state, 0.05, idleInput(state.player.x, state.player.y));
    }
    expect(state.player.life).toBe(startLife);
  });

  it('pauses simulation when Inventory or Gems opens, halts enemy movement/damage, and resumes when closed', () => {
    const state = createInitialGameState(1337);
    const inventoryPanel = createFakeToggle();
    const gemPanel = createFakeToggle();
    const passiveTreePanel = createFakeToggle();
    const helpModal = createFakeToggle();
    const minimap = createFakeMinimap();

    const controller = createPanelController({
      getState: () => state,
      inventoryPanel,
      gemPanel,
      passiveTreePanel,
      helpModal,
      minimap,
    });

    // Place an enemy right next to the player to verify pause stops movement & damage
    const enemy = state.enemies[0];
    enemy.x = state.player.x + 28;
    enemy.y = state.player.y;
    enemy.attackTimer = 0;

    // Opening Inventory pauses simulation
    controller.toggleInventory();
    expect(inventoryPanel.isOpen()).toBe(true);
    expect(state.paused).toBe(true);

    const frozenTime = state.time;
    const frozenLife = state.player.life;
    const frozenEnemyX = enemy.x;
    for (let i = 0; i < 40; i++) {
      updateGameState(state, 0.05, idleInput(state.player.x, state.player.y));
    }
    expect(state.time).toBe(frozenTime);
    expect(state.player.life).toBe(frozenLife);
    expect(enemy.x).toBe(frozenEnemyX);

    // Switching to Gems keeps simulation paused and closes Inventory
    controller.toggleGems();
    expect(gemPanel.isOpen()).toBe(true);
    expect(inventoryPanel.isOpen()).toBe(false);
    expect(state.paused).toBe(true);

    // Closing Gems resumes simulation
    controller.toggleGems();
    expect(gemPanel.isOpen()).toBe(false);
    expect(state.paused).toBe(false);

    updateGameState(state, 0.05, idleInput(state.player.x, state.player.y));
    expect(state.time).toBeGreaterThan(frozenTime);
  });

  it('dismisses overlays on Escape in strict descending z-index order (Help -> Passive Tree -> Inventory/Gems -> Minimap)', () => {
    const state = createInitialGameState(1337);
    const inventoryPanel = createFakeToggle();
    const gemPanel = createFakeToggle();
    const passiveTreePanel = createFakeToggle();
    const helpModal = createFakeToggle();
    const minimap = createFakeMinimap();

    const controller = createPanelController({
      getState: () => state,
      inventoryPanel,
      gemPanel,
      passiveTreePanel,
      helpModal,
      minimap,
    });

    // Scenario 1: Inventory open behind Help modal + Minimap overlay
    minimap.setOverlayMode(true);
    controller.toggleInventory();
    controller.toggleHelp();
    expect(helpModal.isOpen()).toBe(true);
    expect(inventoryPanel.isOpen()).toBe(true);
    expect(state.paused).toBe(true);

    // 1st Escape: closes Help (z-index 60), leaves Inventory (z-index 30) open & paused
    controller.handleEscape();
    expect(helpModal.isOpen()).toBe(false);
    expect(inventoryPanel.isOpen()).toBe(true);
    expect(state.paused).toBe(true);

    // 2nd Escape: closes Inventory (z-index 30), unpauses simulation, leaves Minimap overlay
    controller.handleEscape();
    expect(inventoryPanel.isOpen()).toBe(false);
    expect(state.paused).toBe(false);
    expect(minimap.isOverlayMode()).toBe(true);

    // 3rd Escape: closes Minimap overlay (z-index 14)
    controller.handleEscape();
    expect(minimap.isOverlayMode()).toBe(false);

    // Scenario 2: Gems open behind Help modal
    controller.toggleGems();
    controller.toggleHelp();
    expect(helpModal.isOpen()).toBe(true);
    expect(gemPanel.isOpen()).toBe(true);

    controller.handleEscape();
    expect(helpModal.isOpen()).toBe(false);
    expect(gemPanel.isOpen()).toBe(true);
    expect(state.paused).toBe(true);

    controller.handleEscape();
    expect(gemPanel.isOpen()).toBe(false);
    expect(state.paused).toBe(false);

    // Scenario 3: Passive Tree (40) above Inventory (30) if both ever set open
    inventoryPanel.setOpen(true);
    passiveTreePanel.setOpen(true);
    controller.syncPauseState();
    controller.handleEscape();
    expect(passiveTreePanel.isOpen()).toBe(false);
    expect(inventoryPanel.isOpen()).toBe(true);
    controller.handleEscape();
    expect(inventoryPanel.isOpen()).toBe(false);
    expect(state.paused).toBe(false);
  });

  it('closes Help modal automatically when toggling Inventory or Gems so newly opened panels are visible', () => {
    const state = createInitialGameState(1337);
    const inventoryPanel = createFakeToggle();
    const gemPanel = createFakeToggle();
    const passiveTreePanel = createFakeToggle();
    const helpModal = createFakeToggle();
    const minimap = createFakeMinimap();

    const controller = createPanelController({
      getState: () => state,
      inventoryPanel,
      gemPanel,
      passiveTreePanel,
      helpModal,
      minimap,
    });

    // Open Help, then toggle Inventory -> Help closes and Inventory is open
    controller.toggleHelp();
    expect(helpModal.isOpen()).toBe(true);

    controller.toggleInventory();
    expect(helpModal.isOpen()).toBe(false);
    expect(inventoryPanel.isOpen()).toBe(true);
    expect(state.paused).toBe(true);

    // Open Help while Inventory is already open behind it, then press I -> Help closes and Inventory stays visible
    controller.toggleHelp();
    expect(helpModal.isOpen()).toBe(true);
    expect(inventoryPanel.isOpen()).toBe(true);

    controller.toggleInventory();
    expect(helpModal.isOpen()).toBe(false);
    expect(inventoryPanel.isOpen()).toBe(true);
    expect(state.paused).toBe(true);

    // Open Help, then toggle Gems -> Help closes, Inventory closes, Gems opens
    controller.toggleHelp();
    expect(helpModal.isOpen()).toBe(true);

    controller.toggleGems();
    expect(helpModal.isOpen()).toBe(false);
    expect(inventoryPanel.isOpen()).toBe(false);
    expect(gemPanel.isOpen()).toBe(true);
    expect(state.paused).toBe(true);
  });
});
