/** Tiny framework-agnostic helpers shared by every Monster Munch UI component. */

export type Attrs = Record<string, string | number | boolean | undefined | null>;

/** Create an element: h('button', { class: 'mm-btn', type: 'button' }, 'Food') */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: (Node | string | null | undefined | false)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'html') el.innerHTML = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c) el.append(c);
  return el;
}

/** Escape user-provided strings (player pseudonyms, item names) before using innerHTML. */
export function esc(s: string | number): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export const prefersReducedMotion = () =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Format milliseconds as M:SS. */
export function formatTime(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Count a number up inside an element. Resolves when finished. Respects reduced motion. */
export function countUp(el: HTMLElement, to: number, durationMs = 900, format = (n: number) => n.toLocaleString()): Promise<void> {
  return new Promise((resolve) => {
    if (prefersReducedMotion() || durationMs <= 0) { el.textContent = format(to); return resolve(); }
    const start = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = format(Math.round(to * eased));
      if (p < 1) requestAnimationFrame(step); else resolve();
    };
    requestAnimationFrame(step);
  });
}

/** Re-trigger a CSS animation class. */
export function pulse(el: Element, cls: string) {
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
}

/**
 * Base class: every component owns one root element, renders from props,
 * and can be updated with partial props any number of times.
 */
export abstract class UIComponent<P extends object> {
  readonly root: HTMLElement;
  protected props: P;
  private mounted = false;

  constructor(initial: P, rootClass: string) {
    this.props = initial;
    this.root = h('div', { class: rootClass });
  }

  /** Attach to a container (e.g. #ui-root layered above the Three.js canvas). */
  mount(container: HTMLElement): this {
    if (!this.mounted) { this.build(); this.mounted = true; }
    container.append(this.root);
    this.render();
    return this;
  }

  /** Merge new data and re-render. Safe to call every frame for HUD-type components. */
  update(patch: Partial<P>): this {
    this.props = { ...this.props, ...patch };
    if (this.mounted) this.render();
    return this;
  }

  show() { this.root.hidden = false; this.root.classList.remove('mm-is-leaving'); return this; }
  hide() { this.root.hidden = true; return this; }

  /** Fade out with the shared exit animation, then hide. */
  leave(): Promise<void> {
    return new Promise((res) => {
      if (prefersReducedMotion()) { this.hide(); return res(); }
      this.root.classList.add('mm-is-leaving');
      setTimeout(() => { this.hide(); this.root.classList.remove('mm-is-leaving'); res(); }, 220);
    });
  }

  destroy() { this.teardown(); this.root.remove(); this.mounted = false; }

  /** Create the static DOM once. */
  protected abstract build(): void;
  /** Sync DOM with this.props. */
  protected abstract render(): void;
  /** Remove listeners that live outside this.root (window keydown etc.). */
  protected teardown(): void {}
}
