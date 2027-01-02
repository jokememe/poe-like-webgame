/**
 * Shared accessibility helpers for semantic landmarks, accessible names,
 * toggle controls, canvas image alternatives, and cached ARIA meters.
 *
 * Uses WeakMap caches so 60 FPS UI update loops only touch the DOM when
 * values actually change.
 */

export type LandmarkRole = 'main' | 'navigation' | 'complementary' | 'region';

export interface MeterOptions {
  label: string;
  value: number;
  min?: number;
  max: number;
  valueText?: string;
  role?: 'meter' | 'progressbar';
}

interface CachedMeterState {
  role: 'meter' | 'progressbar';
  label: string;
  min: number;
  max: number;
  value: number;
  valueText: string;
}

const nameCache = new WeakMap<Element, string>();
const titleCache = new WeakMap<HTMLElement, string>();
const toggleCache = new WeakMap<Element, boolean>();
const meterCache = new WeakMap<Element, CachedMeterState>();

/**
 * Sets `aria-label` on an element only when the value changes.
 */
export function setAccessibleName(el: Element, label: string): void {
  if (nameCache.get(el) === label && el.getAttribute('aria-label') === label) {
    return;
  }
  el.setAttribute('aria-label', label);
  nameCache.set(el, label);
}

/**
 * Sets `title` on an HTMLElement only when the value changes.
 */
export function setElementTitle(el: HTMLElement, title: string): void {
  if (titleCache.get(el) === title && el.title === title) {
    return;
  }
  el.title = title;
  titleCache.set(el, title);
}

/**
 * Syncs `aria-pressed` on a toggle button only when the boolean state changes.
 */
export function setToggleState(el: Element, pressed: boolean): void {
  const attr = pressed ? 'true' : 'false';
  if (toggleCache.get(el) === pressed && el.getAttribute('aria-pressed') === attr) {
    return;
  }
  el.setAttribute('aria-pressed', attr);
  toggleCache.set(el, pressed);
}

/**
 * Configures a `<canvas>` element as an accessible image with a text alternative.
 */
export function setImageCanvasA11y(canvas: HTMLCanvasElement, label: string): void {
  if (canvas.getAttribute('role') !== 'img') {
    canvas.setAttribute('role', 'img');
  }
  setAccessibleName(canvas, label);
}

/**
 * Labels a landmark element and optionally assigns an explicit ARIA landmark role.
 */
export function setLandmark(el: Element, label: string, role?: LandmarkRole): void {
  if (role && el.getAttribute('role') !== role) {
    el.setAttribute('role', role);
  }
  setAccessibleName(el, label);
}

/**
 * Updates ARIA meter or progressbar attributes, caching previous values so
 * repeated 60 FPS calls with unchanged numbers perform zero DOM writes.
 */
export function updateMeter(el: Element, options: MeterOptions): void {
  const role = options.role ?? 'meter';
  const min = options.min ?? 0;
  const max = options.max;
  const value = options.value;
  const valueText = options.valueText ?? `${value} / ${max}`;
  const label = options.label;

  const prev = meterCache.get(el);
  if (
    prev &&
    prev.role === role &&
    prev.label === label &&
    prev.min === min &&
    prev.max === max &&
    prev.value === value &&
    prev.valueText === valueText
  ) {
    return;
  }

  if (!prev || prev.role !== role) {
    el.setAttribute('role', role);
  }
  if (!prev || prev.label !== label) {
    el.setAttribute('aria-label', label);
  }
  if (!prev || prev.min !== min) {
    el.setAttribute('aria-valuemin', `${min}`);
  }
  if (!prev || prev.max !== max) {
    el.setAttribute('aria-valuemax', `${max}`);
  }
  if (!prev || prev.value !== value) {
    el.setAttribute('aria-valuenow', `${value}`);
  }
  if (!prev || prev.valueText !== valueText) {
    el.setAttribute('aria-valuetext', valueText);
  }

  meterCache.set(el, { role, label, min, max, value, valueText });
}
