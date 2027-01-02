import './style.css';
import { SoundEngine } from './audio/sfx';
import {
  activateShrine,
  allocatePassive,
  castSkill,
  createInitialGameState,
  descendToNextFloor,
  drainSoundEvents,
  dropInventoryItem,
  equipItemFromInventory,
  interactNearbyWorldObject,
  openChest,
  pickupGroundGem,
  pickupGroundLoot,
  pickupNearestLoot,
  refundPassive,
  socketGemInSkill,
  unequipSlot,
  unsocketGemFromSkill,
  updateGameState,
  useFlask,
  type InputState,
} from './game/engine';
import { SUPPORT_GEMS } from './game/gems';
import { clearSavedRun, loadSavedRun, saveRunState } from './game/save';
import type { GameState, SkillId } from './game/types';
import {
  ThreeRenderer,
  findGemAtScreenPos,
  findLootAtScreenPos,
} from './render/threeRenderer';
import { GemPanel } from './ui/gemPanel';
import { HudView } from './ui/hud';
import { InventoryPanel } from './ui/inventoryPanel';
import { MinimapView } from './ui/minimap';
import { PassiveTreePanel } from './ui/passiveTreePanel';
import { TooltipController } from './ui/tooltip';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const overlayCanvas = document.getElementById('overlay-canvas') as HTMLCanvasElement;
const minimapRoot = document.getElementById('minimap-root') as HTMLElement;
const hudRoot = document.getElementById('hud-root') as HTMLElement;
const invRoot = document.getElementById('inventory-root') as HTMLElement;
const gemRoot = document.getElementById('gem-panel-root') as HTMLElement;
const ptRoot = document.getElementById('passive-tree-root') as HTMLElement;
const tooltipRoot = document.getElementById('tooltip-root') as HTMLElement;

const loadedRun = loadSavedRun();
let state: GameState = loadedRun ? loadedRun.state : createInitialGameState();
const renderer = new ThreeRenderer(canvas, overlayCanvas);
const minimap = new MinimapView(minimapRoot);
const tooltip = new TooltipController(tooltipRoot);
const sound = new SoundEngine();

const AUTOSAVE_INTERVAL_SECONDS = 10;
let autosaveTimer = 0;
let lastSavedFloor = state.floor;
let lastSavedLevel = state.player.level;
let lastSavedBossSlain = state.bossSlain;

// Expose read/test hook for verification tooling
(window as unknown as { __ASHEN_STATE__?: () => GameState }).__ASHEN_STATE__ = () => state;

const unlockAudioOnce = () => {
  sound.unlock();
};
window.addEventListener('pointerdown', unlockAudioOnce, { passive: true });
window.addEventListener('keydown', unlockAudioOnce, { passive: true });

const pressedKeys = new Set<string>();
let mouseScreenX = window.innerWidth / 2;
let mouseScreenY = window.innerHeight / 2;
let mouseLeftHeld = false;
let mouseRightHeld = false;

function syncPauseState(): void {
  state.paused =
    passiveTreePanel.isOpen() ||
    hud.isHelpOpen() ||
    hud.isRestartConfirmOpen() ||
    hud.isResumeOpen();
}

function resetSaveTrackers(): void {
  autosaveTimer = 0;
  lastSavedFloor = state.floor;
  lastSavedLevel = state.player.level;
  lastSavedBossSlain = state.bossSlain;
}

function persistActiveRun(): void {
  if (state.player.dead || hud.isResumeOpen()) return;
  saveRunState(state);
  resetSaveTrackers();
}

function startFreshRun(): void {
  clearSavedRun();
  state = createInitialGameState();
  inventoryPanel.setOpen(false);
  gemPanel.setOpen(false);
  passiveTreePanel.setOpen(false);
  hud.setHelpOpen(false);
  hud.setRestartConfirmOpen(false);
  hud.hideResumePrompt();
  minimap.setOverlayMode(false);
  resetSaveTrackers();
  syncPauseState();
}

const hud = new HudView(
  hudRoot,
  {
    onCastSkill: (skillId: SkillId) => {
      if (state.paused || state.player.dead) return;
      const worldPos = renderer.screenToWorld(mouseScreenX, mouseScreenY, state);
      castSkill(state, skillId, worldPos);
    },
    onUseFlask: (kind) => {
      if (state.paused || state.player.dead) return;
      useFlask(state, kind);
    },
    onToggleInventory: () => {
      const next = !inventoryPanel.isOpen();
      if (next) {
        passiveTreePanel.setOpen(false);
        gemPanel.setOpen(false);
      }
      inventoryPanel.setOpen(next, state);
      syncPauseState();
    },
    onToggleGems: () => {
      const next = !gemPanel.isOpen();
      if (next) {
        passiveTreePanel.setOpen(false);
        inventoryPanel.setOpen(false);
      }
      gemPanel.setOpen(next, state);
      syncPauseState();
    },
    onTogglePassiveTree: () => {
      const next = !passiveTreePanel.isOpen();
      if (next) {
        inventoryPanel.setOpen(false);
        gemPanel.setOpen(false);
        hud.setHelpOpen(false);
      }
      passiveTreePanel.setOpen(next, state);
      syncPauseState();
    },
    onToggleMinimap: () => {
      minimap.toggleOverlay();
      sound.play({ kind: 'uiClick' });
    },
    onToggleHelp: () => {
      const next = !hud.isHelpOpen();
      if (next) {
        passiveTreePanel.setOpen(false);
      }
      hud.setHelpOpen(next);
      syncPauseState();
    },
    onToggleMute: () => {
      const muted = sound.toggleMute();
      hud.setMuted(muted);
      if (!muted) {
        sound.unlock();
        sound.play({ kind: 'uiClick' });
      }
    },
    onRequestRestart: () => {
      if (state.player.dead || hud.isResumeOpen()) return;
      inventoryPanel.setOpen(false);
      gemPanel.setOpen(false);
      passiveTreePanel.setOpen(false);
      hud.setHelpOpen(false);
      hud.setRestartConfirmOpen(true);
      sound.play({ kind: 'uiClick' });
      syncPauseState();
    },
    onConfirmRestart: () => {
      sound.play({ kind: 'uiClick' });
      startFreshRun();
    },
    onCancelRestart: () => {
      hud.setRestartConfirmOpen(false);
      sound.play({ kind: 'uiClick' });
      syncPauseState();
    },
    onContinueSavedRun: () => {
      hud.hideResumePrompt();
      sound.play({ kind: 'uiClick' });
      resetSaveTrackers();
      syncPauseState();
    },
    onStartNewRunFromPrompt: () => {
      sound.play({ kind: 'uiClick' });
      startFreshRun();
    },
    onRestart: () => {
      sound.play({ kind: 'uiClick' });
      startFreshRun();
    },
  },
  tooltip
);

const inventoryPanel = new InventoryPanel(
  invRoot,
  {
    onEquipItem: (itemId) => {
      if (equipItemFromInventory(state, itemId)) {
        sound.play({ kind: 'uiClick' });
        persistActiveRun();
      }
      inventoryPanel.render(state);
    },
    onUnequipSlot: (slot) => {
      if (unequipSlot(state, slot)) {
        sound.play({ kind: 'uiClick' });
        persistActiveRun();
      }
      inventoryPanel.render(state);
    },
    onDropItem: (itemId) => {
      if (dropInventoryItem(state, itemId)) {
        sound.play({ kind: 'uiClick' });
        persistActiveRun();
      }
      inventoryPanel.render(state);
    },
    onClose: () => {
      inventoryPanel.setOpen(false);
      syncPauseState();
    },
  },
  tooltip
);

const gemPanel = new GemPanel(
  gemRoot,
  {
    onSocketGem: (skillId, socketIndex, gemId) => {
      if (socketGemInSkill(state, skillId, socketIndex, gemId).ok) {
        persistActiveRun();
      }
      gemPanel.forceRender(state);
    },
    onUnsocketGem: (skillId, socketIndex) => {
      if (unsocketGemFromSkill(state, skillId, socketIndex)) {
        persistActiveRun();
      }
      gemPanel.forceRender(state);
    },
    onClose: () => {
      gemPanel.setOpen(false);
      syncPauseState();
    },
  },
  tooltip
);

const passiveTreePanel = new PassiveTreePanel(
  ptRoot,
  {
    onAllocate: (nodeId) => {
      if (allocatePassive(state, nodeId)) {
        sound.play({ kind: 'uiClick' });
        persistActiveRun();
      }
      passiveTreePanel.update(state);
    },
    onRefund: (nodeId) => {
      if (refundPassive(state, nodeId)) {
        sound.play({ kind: 'uiClick' });
        persistActiveRun();
      }
      passiveTreePanel.update(state);
    },
    onClose: () => {
      passiveTreePanel.setOpen(false);
      syncPauseState();
    },
  },
  tooltip
);

// === INPUT HANDLING ===
window.addEventListener('resize', () => renderer.resize());

window.addEventListener('keydown', (e) => {
  const code = e.code;
  if (
    ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(code)
  ) {
    e.preventDefault();
  }

  pressedKeys.add(code);

  if (e.repeat) return;

  if (code === 'KeyM') {
    const muted = sound.toggleMute();
    hud.setMuted(muted);
    if (!muted) {
      sound.unlock();
      sound.play({ kind: 'uiClick' });
    }
    return;
  }

  if (hud.isResumeOpen()) {
    return;
  }

  if (code === 'Escape') {
    if (hud.isRestartConfirmOpen()) hud.setRestartConfirmOpen(false);
    else if (passiveTreePanel.isOpen()) passiveTreePanel.setOpen(false);
    else if (inventoryPanel.isOpen()) inventoryPanel.setOpen(false);
    else if (gemPanel.isOpen()) gemPanel.setOpen(false);
    else if (hud.isHelpOpen()) hud.setHelpOpen(false);
    else if (minimap.isOverlayMode()) minimap.setOverlayMode(false);
    syncPauseState();
    return;
  }

  if (hud.isRestartConfirmOpen()) {
    return;
  }

  if (code === 'Tab') {
    minimap.toggleOverlay();
    sound.play({ kind: 'uiClick' });
    return;
  }

  if (code === 'KeyI') {
    const next = !inventoryPanel.isOpen();
    if (next) {
      passiveTreePanel.setOpen(false);
      gemPanel.setOpen(false);
    }
    inventoryPanel.setOpen(next, state);
    syncPauseState();
    return;
  }

  if (code === 'KeyK') {
    const next = !gemPanel.isOpen();
    if (next) {
      passiveTreePanel.setOpen(false);
      inventoryPanel.setOpen(false);
    }
    gemPanel.setOpen(next, state);
    syncPauseState();
    return;
  }

  if (code === 'KeyP' || code === 'KeyT') {
    const next = !passiveTreePanel.isOpen();
    if (next) {
      inventoryPanel.setOpen(false);
      gemPanel.setOpen(false);
      hud.setHelpOpen(false);
    }
    passiveTreePanel.setOpen(next, state);
    syncPauseState();
    return;
  }

  if (code === 'KeyH') {
    const next = !hud.isHelpOpen();
    if (next) passiveTreePanel.setOpen(false);
    hud.setHelpOpen(next);
    syncPauseState();
    return;
  }

  if (state.paused || state.player.dead) return;

  const cursorWorld = renderer.screenToWorld(mouseScreenX, mouseScreenY, state);
  if (code === 'KeyQ' || code === 'Digit1') castSkill(state, 'cleave', cursorWorld);
  else if (code === 'Digit2') castSkill(state, 'fireball', cursorWorld);
  else if (code === 'KeyE' || code === 'Digit3') {
    const prevFloor = state.floor;
    if (interactNearbyWorldObject(state)) {
      if (state.floor !== prevFloor) {
        persistActiveRun();
      }
    } else {
      castSkill(state, 'frostNova', cursorWorld);
    }
  } else if (code === 'Space' || code === 'KeyR' || code === 'Digit4') {
    castSkill(state, 'flameDash', cursorWorld);
  } else if (code === 'KeyF' || code === 'Digit5') useFlask(state, 'life');
  else if (code === 'KeyG' || code === 'Digit6') useFlask(state, 'mana');
  else if (code === 'KeyZ') pickupNearestLoot(state);
});

window.addEventListener('keyup', (e) => {
  pressedKeys.delete(e.code);
});

canvas.addEventListener('mousemove', (e) => {
  mouseScreenX = e.clientX;
  mouseScreenY = e.clientY;
  updateHoverTargets();
});

canvas.addEventListener('mousedown', (e) => {
  mouseScreenX = e.clientX;
  mouseScreenY = e.clientY;
  if (state.paused || state.player.dead) return;

  const cursorWorld = renderer.screenToWorld(mouseScreenX, mouseScreenY, state);

  if (e.button === 0) {
    mouseLeftHeld = true;

    // 1. Check ground Support Gem click
    const clickedGem = findGemAtScreenPos(state, mouseScreenX, mouseScreenY);
    if (clickedGem) {
      const dist = Math.hypot(clickedGem.x - state.player.x, clickedGem.y - state.player.y);
      if (dist <= 95) {
        pickupGroundGem(state, clickedGem.id);
      } else {
        state.player.moveTarget = { x: clickedGem.x, y: clickedGem.y };
        state.player.pendingLootId = clickedGem.id;
      }
      return;
    }

    // 2. Check ground loot click
    const clickedLoot = findLootAtScreenPos(state, mouseScreenX, mouseScreenY);
    if (clickedLoot) {
      const dist = Math.hypot(clickedLoot.x - state.player.x, clickedLoot.y - state.player.y);
      if (dist <= 95) {
        pickupGroundLoot(state, clickedLoot.id);
      } else {
        state.player.moveTarget = { x: clickedLoot.x, y: clickedLoot.y };
        state.player.pendingLootId = clickedLoot.id;
      }
      return;
    }

    // 3. Check clickable Portal / Shrines / Chests
    if (state.portal && state.portal.active) {
      if (Math.hypot(state.portal.x - cursorWorld.x, state.portal.y - cursorWorld.y) <= 52) {
        const dist = Math.hypot(state.portal.x - state.player.x, state.portal.y - state.player.y);
        if (dist <= 95) {
          if (descendToNextFloor(state)) {
            persistActiveRun();
          }
        } else {
          state.player.moveTarget = { x: state.portal.x, y: state.portal.y };
        }
        return;
      }
    }

    for (const shrine of state.shrines) {
      if (!shrine.used && Math.hypot(shrine.x - cursorWorld.x, shrine.y - cursorWorld.y) <= 44) {
        const dist = Math.hypot(shrine.x - state.player.x, shrine.y - state.player.y);
        if (dist <= 92) activateShrine(state, shrine);
        else state.player.moveTarget = { x: shrine.x, y: shrine.y };
        return;
      }
    }

    for (const chest of state.chests) {
      if (!chest.opened && Math.hypot(chest.x - cursorWorld.x, chest.y - cursorWorld.y) <= 44) {
        const dist = Math.hypot(chest.x - state.player.x, chest.y - state.player.y);
        if (dist <= 92) openChest(state, chest);
        else state.player.moveTarget = { x: chest.x, y: chest.y };
        return;
      }
    }

    // 4. Shift+LMB or clicking directly on a nearby enemy triggers Cleave
    if (e.shiftKey) {
      castSkill(state, 'cleave', cursorWorld);
      return;
    }
    const clickedEnemy = findEnemyAtWorldPos(cursorWorld.x, cursorWorld.y);
    if (clickedEnemy) {
      const dist = Math.hypot(clickedEnemy.x - state.player.x, clickedEnemy.y - state.player.y);
      if (dist <= 115) {
        castSkill(state, 'cleave', cursorWorld);
      } else {
        state.player.moveTarget = { x: clickedEnemy.x, y: clickedEnemy.y };
      }
      return;
    }

    // 5. Otherwise click-to-move
    state.player.pendingLootId = null;
    state.player.moveTarget = cursorWorld;
  } else if (e.button === 2) {
    mouseRightHeld = true;
    castSkill(state, 'fireball', cursorWorld);
  }
});

window.addEventListener('mouseup', (e) => {
  if (e.button === 0) mouseLeftHeld = false;
  if (e.button === 2) mouseRightHeld = false;
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

function findEnemyAtWorldPos(wx: number, wy: number) {
  for (const enemy of state.enemies) {
    if (Math.hypot(enemy.x - wx, enemy.y - wy) <= enemy.radius + 18) {
      return enemy;
    }
  }
  return null;
}

function updateHoverTargets(): void {
  if (state.paused) return;

  const gem = findGemAtScreenPos(state, mouseScreenX, mouseScreenY);
  state.hoveredGemId = gem?.id ?? null;
  if (gem) {
    tooltip.showSupportGem(
      SUPPORT_GEMS[gem.gem.kind],
      mouseScreenX,
      mouseScreenY,
      'Click to pick up Support Gem'
    );
    state.hoveredLootId = null;
    state.hoveredEnemyId = null;
    return;
  }

  const loot = findLootAtScreenPos(state, mouseScreenX, mouseScreenY);
  state.hoveredLootId = loot?.id ?? null;

  if (loot) {
    tooltip.showItem(
      loot.item,
      mouseScreenX,
      mouseScreenY,
      'Click to pick up',
      state.player.equipment[loot.item.slot]
    );
    state.hoveredEnemyId = null;
    return;
  }

  if (!inventoryPanel.isOpen() && !passiveTreePanel.isOpen() && !gemPanel.isOpen()) {
    tooltip.hide();
  }

  const worldPos = renderer.screenToWorld(mouseScreenX, mouseScreenY, state);
  const enemy = findEnemyAtWorldPos(worldPos.x, worldPos.y);
  state.hoveredEnemyId = enemy?.id ?? null;
}

function buildInputState(): InputState {
  let screenX = 0;
  let screenY = 0;
  if (pressedKeys.has('KeyA') || pressedKeys.has('ArrowLeft')) screenX -= 1;
  if (pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight')) screenX += 1;
  if (pressedKeys.has('KeyW') || pressedKeys.has('ArrowUp')) screenY -= 1;
  if (pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown')) screenY += 1;

  // Project WASD/Arrow keys into the 45° isometric camera ground plane
  const invSqrt2 = 0.70710678;
  const moveX = (screenX + screenY) * invSqrt2;
  const moveY = (-screenX + screenY) * invSqrt2;

  return {
    moveX,
    moveY,
    cursorWorld: renderer.screenToWorld(mouseScreenX, mouseScreenY, state),
    mouseLeftHeld,
    mouseRightHeld,
    shiftHeld: pressedKeys.has('ShiftLeft') || pressedKeys.has('ShiftRight'),
  };
}

// === AUTOSAVE ON PAGEHIDE / VISIBILITY CHANGE ===
window.addEventListener('pagehide', () => {
  persistActiveRun();
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    persistActiveRun();
  }
});

// === MAIN LOOP ===
if (loadedRun) {
  hud.showResumePrompt(loadedRun.summary);
  syncPauseState();
}

let lastFrameTime = performance.now();

function frame(now: number): void {
  const dt = (now - lastFrameTime) / 1000;
  lastFrameTime = now;

  updateGameState(state, dt, buildInputState());

  if (!state.paused && !state.player.dead && !hud.isResumeOpen()) {
    const milestoneReached =
      state.floor !== lastSavedFloor ||
      state.player.level !== lastSavedLevel ||
      (state.bossSlain && !lastSavedBossSlain);
    autosaveTimer += Math.min(0.05, Math.max(0, dt));
    if (milestoneReached || autosaveTimer >= AUTOSAVE_INTERVAL_SECONDS) {
      persistActiveRun();
    }
  }

  sound.playAll(drainSoundEvents(state));
  renderer.render(state);
  minimap.render(state);
  hud.update(state);
  inventoryPanel.render(state);
  gemPanel.render(state);
  if (passiveTreePanel.isOpen()) {
    passiveTreePanel.update(state);
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
