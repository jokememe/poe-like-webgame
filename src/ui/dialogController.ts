export interface DialogControllerOptions {
  container: HTMLElement;
  role: 'dialog' | 'alertdialog';
  labelledBy: string;
  describedBy?: string;
  modal: boolean;
  dismissOnEscape: boolean;
  initialFocusSelector?: string;
  fallbackReturnFocusSelector?: string;
  onRequestClose?: () => void;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

const DEFAULT_FALLBACK_SELECTOR = '#btn-inventory';

const activeDialogs: DialogController[] = [];
const managedInertElements = new Set<HTMLElement>();
let keydownBound = false;

function isElementVisibleAndFocusable(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  if (el.hasAttribute('disabled')) return false;
  if (el.closest('.hidden, [hidden], [inert]')) return false;
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
  }
  return true;
}

export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  return candidates.filter((el) => isElementVisibleAndFocusable(el));
}

function setElementInert(el: HTMLElement, inert: boolean): void {
  if (inert) {
    el.inert = true;
    el.setAttribute('inert', '');
  } else {
    el.inert = false;
    el.removeAttribute('inert');
  }
}

function syncInertState(): void {
  const desiredInert = new Set<HTMLElement>();

  // Find the topmost open blocking modal
  let topModal: DialogController | null = null;
  for (let i = activeDialogs.length - 1; i >= 0; i--) {
    if (activeDialogs[i].isModal()) {
      topModal = activeDialogs[i];
      break;
    }
  }

  if (topModal) {
    const appRoot = document.getElementById('app');
    let current: HTMLElement | null = topModal.getContainer();

    while (current && current.parentElement) {
      const parent: HTMLElement = current.parentElement;
      for (const child of Array.from(parent.children)) {
        if (!(child instanceof HTMLElement)) continue;
        if (child === current) continue;
        if (child.id === 'tooltip-root') continue;
        desiredInert.add(child);
      }
      if (parent === appRoot || parent === document.body) {
        break;
      }
      current = parent;
    }
  }

  for (const el of Array.from(managedInertElements)) {
    if (!desiredInert.has(el)) {
      setElementInert(el, false);
      managedInertElements.delete(el);
    }
  }

  for (const el of desiredInert) {
    if (!managedInertElements.has(el)) {
      setElementInert(el, true);
      managedInertElements.add(el);
    }
  }
}

function handleDocumentKeyDown(e: KeyboardEvent): void {
  const top = DialogController.getTopDialog();
  if (!top) return;

  if (e.key === 'Escape' || e.code === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    if (top.canDismissOnEscape()) {
      top.requestClose();
    }
    return;
  }

  if (e.key === 'Tab' || e.code === 'Tab') {
    top.handleTabKey(e);
  }
}

function syncKeydownListener(): void {
  if (activeDialogs.length > 0 && !keydownBound) {
    document.addEventListener('keydown', handleDocumentKeyDown, true);
    keydownBound = true;
  } else if (activeDialogs.length === 0 && keydownBound) {
    document.removeEventListener('keydown', handleDocumentKeyDown, true);
    keydownBound = false;
  }
}

export class DialogController {
  private openState = false;
  private returnFocusEl: HTMLElement | null = null;

  constructor(private readonly options: DialogControllerOptions) {
    const { container, role, labelledBy, describedBy, modal } = options;
    container.setAttribute('role', role);
    container.setAttribute('aria-labelledby', labelledBy);
    if (describedBy) {
      container.setAttribute('aria-describedby', describedBy);
    }
    if (modal) {
      container.setAttribute('aria-modal', 'true');
    } else {
      container.removeAttribute('aria-modal');
    }
  }

  public static hasOpenDialog(): boolean {
    return activeDialogs.length > 0;
  }

  public static getTopDialog(): DialogController | null {
    return activeDialogs.length > 0 ? activeDialogs[activeDialogs.length - 1] : null;
  }

  public getContainer(): HTMLElement {
    return this.options.container;
  }

  public isModal(): boolean {
    return this.options.modal;
  }

  public isOpen(): boolean {
    return this.openState;
  }

  public canDismissOnEscape(): boolean {
    return this.options.dismissOnEscape;
  }

  public requestClose(): void {
    this.options.onRequestClose?.();
  }

  public open(triggerEl?: HTMLElement | null): void {
    if (this.openState) return;
    this.openState = true;

    const candidate = triggerEl ?? (document.activeElement as HTMLElement | null);
    if (
      candidate &&
      candidate !== document.body &&
      candidate !== document.documentElement &&
      !this.options.container.contains(candidate)
    ) {
      this.returnFocusEl = candidate;
    } else {
      this.returnFocusEl = null;
    }

    const existingIdx = activeDialogs.indexOf(this);
    if (existingIdx !== -1) {
      activeDialogs.splice(existingIdx, 1);
    }
    activeDialogs.push(this);

    syncKeydownListener();
    syncInertState();
    this.focusInitialElement();
  }

  public close(restoreFocus = true): void {
    if (!this.openState) return;
    this.openState = false;

    const idx = activeDialogs.indexOf(this);
    if (idx !== -1) {
      activeDialogs.splice(idx, 1);
    }

    syncInertState();
    syncKeydownListener();

    const trigger = this.returnFocusEl;
    this.returnFocusEl = null;

    if (!restoreFocus || activeDialogs.length > 0) {
      return;
    }

    if (trigger && isElementVisibleAndFocusable(trigger)) {
      trigger.focus();
      return;
    }

    const fallbackSelector =
      this.options.fallbackReturnFocusSelector ?? DEFAULT_FALLBACK_SELECTOR;
    const fallbackEl = document.querySelector<HTMLElement>(fallbackSelector);
    if (fallbackEl && isElementVisibleAndFocusable(fallbackEl)) {
      fallbackEl.focus();
    }
  }

  public handleTabKey(e: KeyboardEvent): void {
    const container = this.options.container;
    const focusables = getFocusableElements(container);

    if (focusables.length === 0) {
      e.preventDefault();
      e.stopPropagation();
      this.focusFallbackHeadingOrContainer();
      return;
    }

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement as HTMLElement | null;

    if (!active || !container.contains(active)) {
      e.preventDefault();
      e.stopPropagation();
      (e.shiftKey ? last : first).focus();
      return;
    }

    if (e.shiftKey) {
      if (active === first || active === container) {
        e.preventDefault();
        e.stopPropagation();
        last.focus();
      } else {
        e.stopPropagation();
      }
    } else {
      if (active === last) {
        e.preventDefault();
        e.stopPropagation();
        first.focus();
      } else {
        e.stopPropagation();
      }
    }
  }

  private focusInitialElement(): void {
    const container = this.options.container;

    if (this.options.initialFocusSelector) {
      const target = container.querySelector<HTMLElement>(this.options.initialFocusSelector);
      if (target && isElementVisibleAndFocusable(target)) {
        target.focus();
        return;
      }
    }

    const focusables = getFocusableElements(container);
    if (focusables.length > 0) {
      focusables[0].focus();
      return;
    }

    this.focusFallbackHeadingOrContainer();
  }

  private focusFallbackHeadingOrContainer(): void {
    const heading = document.getElementById(this.options.labelledBy);
    if (heading && this.options.container.contains(heading)) {
      if (!heading.hasAttribute('tabindex')) {
        heading.setAttribute('tabindex', '-1');
      }
      heading.focus();
      return;
    }

    if (!this.options.container.hasAttribute('tabindex')) {
      this.options.container.setAttribute('tabindex', '-1');
    }
    this.options.container.focus();
  }
}
