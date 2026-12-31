import './style.css';
import { SoundEngine } from './audio/sfx';
import {
  allocatePassive,
  castSkill,
  createInitialGameState,
  drainSoundEvents,
  dropInventoryItem,
  equipItemFromInventory,
  pickupGroundLoot,
  pickupNearestLoot,
  refundPassive,
  unequipSlot,
  updateGameState,
  useFlask,
  type InputState,
} from './game/engine';
import type { GameState, SkillId } from './game/types';
import { CanvasRenderer, findLootAtScreenPos } from './render/canvasRenderer';
import { HudView } from './ui/hud';
import { InventoryPanel } from './ui/inventoryPanel';
import { PassiveTreePanel } from './ui/passiveTreePanel';
import { TooltipController } from './ui/tooltip';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const hudRoot = document.getElementById('hud-root') as HTMLElement;
const invRoot = document.getElementById('inventory-root') as HTMLElement;
const ptRoot = document.getElementById('passive-tree-root') as HTMLElement;
const tooltipRoot = document.getElementById('tooltip-root') as HTMLElement;

let state: GameState = createInitialGameState();
const renderer = new CanvasRenderer(canvas);
const tooltip = new TooltipController(tooltipRoot);
const sound = new SoundEngine();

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
  state.paused = passiveTreePanel.isOpen() || hud.isHelpOpen();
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
      if (next && passiveTreePanel.isOpen()) {
        passiveTreePanel.setOpen(false);
      }
      inventoryPanel.setOpen(next, state);
      syncPauseState();
    },
    onTogglePassiveTree: () => {
      const next = !passiveTreePanel.isOpen();
      if (next) {
        inventoryPanel.setOpen(false);
        hud.setHelpOpen(false);
      }
      passiveTreePanel.setOpen(next, state);
      syncPauseState();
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
    onRestart: () => {
      state = createInitialGameState();
      inventoryPanel.setOpen(false);
      passiveTreePanel.setOpen(false);
      hud.setHelpOpen(false);
      syncPauseState();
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
      }
      inventoryPanel.render(state);
    },
    onUnequipSlot: (slot) => {
      if (unequipSlot(state, slot)) {
        sound.play({ kind: 'uiClick' });
      }
      inventoryPanel.render(state);
    },
    onDropItem: (itemId) => {
      if (dropInventoryItem(state, itemId)) {
        sound.play({ kind: 'uiClick' });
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

const passiveTreePanel = new PassiveTreePanel(
  ptRoot,
  {
    onAllocate: (nodeId) => {
      if (allocatePassive(state, nodeId)) {
        sound.play({ kind: 'uiClick' });
      }
      passiveTreePanel.update(state);
    },
    onRefund: (nodeId) => {
      if (refundPassive(state, nodeId)) {
        sound.play({ kind: 'uiClick' });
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
    ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)
  ) {
    e.preventDefault();
  }

  pressedKeys.add(code);

  if (e.repeat) return;

  if (code === 'KeyI') {
    const next = !inventoryPanel.isOpen();
    if (next && passiveTreePanel.isOpen()) passiveTreePanel.setOpen(false);
    inventoryPanel.setOpen(next, state);
    syncPauseState();
    return;
  }

  if (code === 'KeyP' || code === 'KeyT') {
    const next = !passiveTreePanel.isOpen();
    if (next) {
      inventoryPanel.setOpen(false);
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

  if (code === 'KeyM') {
    const muted = sound.toggleMute();
    hud.setMuted(muted);
    if (!muted) {
      sound.unlock();
      sound.play({ kind: 'uiClick' });
    }
    return;
  }

  if (code === 'Escape') {
    if (passiveTreePanel.isOpen()) passiveTreePanel.setOpen(false);
    else if (inventoryPanel.isOpen()) inventoryPanel.setOpen(false);
    else if (hud.isHelpOpen()) hud.setHelpOpen(false);
    syncPauseState();
    return;
  }

  if (state.paused || state.player.dead) return;

  const cursorWorld = renderer.screenToWorld(mouseScreenX, mouseScreenY, state);
  if (code === 'KeyQ' || code === 'Digit1') castSkill(state, 'cleave', cursorWorld);
  else if (code === 'Digit2') castSkill(state, 'fireball', cursorWorld);
  else if (code === 'KeyE' || code === 'Digit3') castSkill(state, 'frostNova', cursorWorld);
  else if (code === 'Space' || code === 'KeyR' || code === 'Digit4') {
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

    // 1. Check ground loot click first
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

    // 2. Shift+LMB or clicking directly on a nearby enemy triggers Cleave
    if (e.shiftKey) {
      castSkill(state, 'cleave', cursorWorld);
      return;
    }
    const clickedEnemy = findEnemyAtWorldPos(cursorWorld.x, cursorWorld.y);
    if (clickedEnemy) {
      const dist = Math.hypot(clickedEnemy.x - state.player.x, clickedEnemy.y - state.player.y);
      if (dist <= 110) {
        castSkill(state, 'cleave', cursorWorld);
      } else {
        state.player.moveTarget = { x: clickedEnemy.x, y: clickedEnemy.y };
      }
      return;
    }

    // 3. Otherwise click-to-move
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
    if (Math.hypot(enemy.x - wx, enemy.y - wy) <= enemy.radius + 14) {
      return enemy;
    }
  }
  return null;
}

function updateHoverTargets(): void {
  if (state.paused) return;

  const loot = findLootAtScreenPos(state, mouseScreenX, mouseScreenY);
  state.hoveredLootId = loot?.id ?? null;

  if (loot) {
    tooltip.showItem(loot.item, mouseScreenX, mouseScreenY, 'Click to pick up');
    state.hoveredEnemyId = null;
    return;
  }

  if (!inventoryPanel.isOpen() && !passiveTreePanel.isOpen()) {
    tooltip.hide();
  }

  const worldPos = renderer.screenToWorld(mouseScreenX, mouseScreenY, state);
  const enemy = findEnemyAtWorldPos(worldPos.x, worldPos.y);
  state.hoveredEnemyId = enemy?.id ?? null;
}

function buildInputState(): InputState {
  let moveX = 0;
  let moveY = 0;
  if (pressedKeys.has('KeyA') || pressedKeys.has('ArrowLeft')) moveX -= 1;
  if (pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight')) moveX += 1;
  if (pressedKeys.has('KeyW') || pressedKeys.has('ArrowUp')) moveY -= 1;
  if (pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown')) moveY += 1;

  return {
    moveX,
    moveY,
    cursorWorld: renderer.screenToWorld(mouseScreenX, mouseScreenY, state),
    mouseLeftHeld,
    mouseRightHeld,
    shiftHeld: pressedKeys.has('ShiftLeft') || pressedKeys.has('ShiftRight'),
  };
}

// === MAIN LOOP ===
let lastFrameTime = performance.now();

function frame(now: number): void {
  const dt = (now - lastFrameTime) / 1000;
  lastFrameTime = now;

  updateGameState(state, dt, buildInputState());
  sound.playAll(drainSoundEvents(state));
  renderer.render(state);
  hud.update(state);
  inventoryPanel.render(state);
  if (passiveTreePanel.isOpen()) {
    passiveTreePanel.update(state);
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
