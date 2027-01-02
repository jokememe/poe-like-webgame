import type { GameState } from '../game/types';

export interface StatefulPanelLike {
  isOpen(): boolean;
  setOpen(open: boolean, state?: GameState): void;
}

export interface SimpleOverlayLike {
  isOpen(): boolean;
  setOpen(open: boolean): void;
}

export interface MinimapOverlayLike {
  isOverlayMode(): boolean;
  setOverlayMode(overlay: boolean): void;
}

export interface PanelControllerDeps {
  getState: () => GameState;
  inventoryPanel: StatefulPanelLike;
  gemPanel: StatefulPanelLike;
  passiveTreePanel: StatefulPanelLike;
  helpModal: SimpleOverlayLike;
  minimap: MinimapOverlayLike;
  onPauseChange?: (paused: boolean) => void;
}

export interface PanelController {
  syncPauseState: () => void;
  toggleInventory: () => void;
  toggleGems: () => void;
  togglePassiveTree: () => void;
  toggleHelp: () => void;
  handleEscape: () => void;
  closeAll: () => void;
}

/**
 * Coordinates overlay visibility, `state.paused`, and topmost-first Escape dismissal
 * in strict descending z-index order:
 *   Help modal (60) > Passive Tree (40) > Inventory / Gems (30) > Minimap overlay (14)
 */
export function createPanelController(deps: PanelControllerDeps): PanelController {
  const { getState, inventoryPanel, gemPanel, passiveTreePanel, helpModal, minimap, onPauseChange } =
    deps;

  function syncPauseState(): void {
    const paused =
      passiveTreePanel.isOpen() ||
      inventoryPanel.isOpen() ||
      gemPanel.isOpen() ||
      helpModal.isOpen();
    getState().paused = paused;
    onPauseChange?.(paused);
  }

  function toggleInventory(): void {
    const next = helpModal.isOpen() ? true : !inventoryPanel.isOpen();
    if (next) {
      helpModal.setOpen(false);
      passiveTreePanel.setOpen(false);
      gemPanel.setOpen(false);
    }
    inventoryPanel.setOpen(next, getState());
    syncPauseState();
  }

  function toggleGems(): void {
    const next = helpModal.isOpen() ? true : !gemPanel.isOpen();
    if (next) {
      helpModal.setOpen(false);
      passiveTreePanel.setOpen(false);
      inventoryPanel.setOpen(false);
    }
    gemPanel.setOpen(next, getState());
    syncPauseState();
  }

  function togglePassiveTree(): void {
    const next = helpModal.isOpen() ? true : !passiveTreePanel.isOpen();
    if (next) {
      inventoryPanel.setOpen(false);
      gemPanel.setOpen(false);
      helpModal.setOpen(false);
    }
    passiveTreePanel.setOpen(next, getState());
    syncPauseState();
  }

  function toggleHelp(): void {
    const next = !helpModal.isOpen();
    if (next) {
      passiveTreePanel.setOpen(false);
    }
    helpModal.setOpen(next);
    syncPauseState();
  }

  function handleEscape(): void {
    if (helpModal.isOpen()) helpModal.setOpen(false);
    else if (passiveTreePanel.isOpen()) passiveTreePanel.setOpen(false);
    else if (inventoryPanel.isOpen()) inventoryPanel.setOpen(false);
    else if (gemPanel.isOpen()) gemPanel.setOpen(false);
    else if (minimap.isOverlayMode()) minimap.setOverlayMode(false);
    syncPauseState();
  }

  function closeAll(): void {
    inventoryPanel.setOpen(false);
    gemPanel.setOpen(false);
    passiveTreePanel.setOpen(false);
    helpModal.setOpen(false);
    minimap.setOverlayMode(false);
    syncPauseState();
  }

  return {
    syncPauseState,
    toggleInventory,
    toggleGems,
    togglePassiveTree,
    toggleHelp,
    handleEscape,
    closeAll,
  };
}
