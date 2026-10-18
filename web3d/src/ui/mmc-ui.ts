/**
 * Monster Munch City — UI runtime (framework-free).
 *
 * Wires up the HTML components in mmc-ui.css: icons, segmented controls,
 * toggles, sliders, tabs, the settings modal, tutorial pager, choice groups,
 * rings, stars, progress bars, item-image fallbacks and toasts.
 *
 * Holds ONLY placeholder UI state. No game logic: the game listens for the
 * CustomEvents below (or passes callbacks) and decides what happens.
 *
 *   mmc:change          a control changed            detail { name, value }
 *   mmc:choose          a choice / classify picked   detail { group, value }
 *   mmc:settings-change settings draft changed       detail { key, value, state, dirty }
 *   mmc:settings-apply  Apply Changes pressed        detail { state }
 *   mmc:settings-close  modal closed                 detail { state }
 *   mmc:action          any [data-action] button     detail { action }
 */
import { ICONS, ICON_NAMES, iconSVG, SPRIG_SVG, type IconName } from './icons';

export { ICONS, ICON_NAMES, iconSVG, type IconName };

/* ------------------------------------------------------------------ types */
export type Quality = 'low' | 'medium' | 'high';
export interface SettingsState {
  quality: Quality;
  fps: '30' | '60' | 'max';
  showFps: boolean;
  fullscreen: boolean;
  sound: boolean;
  masterVolume: number;
  music: number;
  ambience: number;
  effects: number;
  hints: boolean;
  minimapSize: 'small' | 'default' | 'large';
  textSpeed: 'slow' | 'normal' | 'fast';
  reduceMotion: boolean;
  textSize: '100' | '125' | '150';
  [key: string]: string | number | boolean;
}

export const DEFAULT_SETTINGS: SettingsState = {
  quality: 'high', fps: '60', showFps: true, fullscreen: false,
  sound: true, masterVolume: 80, music: 35, ambience: 20, effects: 55,
  hints: true, minimapSize: 'default', textSpeed: 'normal',
  reduceMotion: false, textSize: '100',
};

export interface SettingsOptions {
  defaults?: Partial<SettingsState>;
  initial?: Partial<SettingsState>;
  onChange?: (state: SettingsState, key: string, value: unknown) => void;
  onApply?: (state: SettingsState) => void;
  onClose?: (state: SettingsState) => void;
  /** Element that receives data-mmc-reduce-motion on apply. Default: document.documentElement. null = none. */
  reduceMotionTarget?: HTMLElement | null;
}

export interface SettingsController {
  el: HTMLElement;
  get(): SettingsState;
  set(patch: Partial<SettingsState>, opts?: { apply?: boolean }): void;
  reset(): void;
  apply(): void;
  open(): void;
  close(): void;
  isDirty(): boolean;
  destroy(): void;
}

type Root = Document | HTMLElement;

/* ---------------------------------------------------------------- helpers */
const $$ = <T extends Element = HTMLElement>(root: ParentNode, sel: string): T[] =>
  Array.from(root.querySelectorAll<T>(sel));

const emit = (el: Element, name: string, detail: unknown) =>
  el.dispatchEvent(new CustomEvent(name, { detail, bubbles: true }));

const bound = new WeakSet<Element>();
const once = (el: Element) => (bound.has(el) ? false : (bound.add(el), true));

/* ------------------------------------------------------------------ icons */
/** Replace every <i data-mmc-icon="name"> (or any element) with an inline SVG. */
export function renderIcons(root: Root = document): void {
  $$(root, '[data-mmc-icon]').forEach((el) => {
    const name = el.getAttribute('data-mmc-icon') || '';
    if (el.querySelector('svg')) return;
    const size = Number(el.getAttribute('data-size')) || undefined;
    el.innerHTML = iconSVG(name, { size, label: el.getAttribute('data-label') || undefined });
  });
  $$(root, '[data-mmc-sprig]').forEach((el) => { if (!el.innerHTML.trim()) el.innerHTML = SPRIG_SVG; });
}

/* ------------------------------------------------------------ item images */
const PLACEHOLDER_INNER = (label: string) => `<i data-mmc-icon="image">${iconSVG('image')}</i><span>${label}</span>`;

/** Wires an .mmc-item container: shows the placeholder when the <img> has no src or fails. */
export function bindItem(fig: HTMLElement): void {
  const img = fig.querySelector<HTMLImageElement>('img');
  let ph = fig.querySelector<HTMLElement>('.mmc-item__placeholder');
  if (!ph) {
    ph = document.createElement('span');
    ph.className = 'mmc-item__placeholder';
    fig.appendChild(ph);
  }
  if (!ph.innerHTML.trim()) ph.innerHTML = PLACEHOLDER_INNER(fig.getAttribute('data-label') || 'Item Image');
  const update = () => {
    const empty = !img || !img.getAttribute('src') || (img.complete && img.naturalWidth === 0);
    fig.classList.toggle('is-empty', empty);
  };
  if (img && once(img)) {
    img.addEventListener('error', () => fig.classList.add('is-empty'));
    img.addEventListener('load', update);
  }
  update();
}

/** Swap in a real asset later: setItemImage(el, '/assets/items/apple.png', 'Apple'). */
export function setItemImage(fig: HTMLElement, src: string | null, alt = ''): void {
  let img = fig.querySelector<HTMLImageElement>('img');
  if (!img) {
    img = document.createElement('img');
    img.className = 'mmc-item__img';
    fig.prepend(img);
  }
  img.alt = alt;
  if (src) img.src = src; else img.removeAttribute('src');
  bindItem(fig);
}

/* ------------------------------------------------- progress, ring, stars */
export function setProgress(el: HTMLElement, value: number, max = 100): void {
  const fill = el.classList.contains('mmc-progress__fill') ? el : el.querySelector<HTMLElement>('.mmc-progress__fill');
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  if (fill) fill.style.setProperty('--value', pct + '%');
  const track = el.querySelector<HTMLElement>('[role="progressbar"]') || (el.getAttribute('role') === 'progressbar' ? el : null);
  if (track) { track.setAttribute('aria-valuenow', String(value)); track.setAttribute('aria-valuemax', String(max)); }
}

export function setRing(el: HTMLElement, percent: number): void {
  el.setAttribute('data-value', String(percent));
  renderRing(el);
}

function renderRing(el: HTMLElement): void {
  const v = Math.max(0, Math.min(100, Number(el.getAttribute('data-value')) || 0));
  const caption = el.getAttribute('data-caption');
  const small = el.classList.contains('mmc-ring--sm');
  const sw = small ? 5 : 11;
  const r = 50 - sw / 2 - 1;
  const c = 2 * Math.PI * r;
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', `${caption || 'Progress'}: ${Math.round(v)}%`);
  el.innerHTML =
    `<svg viewBox="0 0 100 100" aria-hidden="true">` +
    `<circle class="mmc-ring__track" cx="50" cy="50" r="${r}" stroke-width="${sw}"/>` +
    `<circle class="mmc-ring__bar" cx="50" cy="50" r="${r}" stroke-width="${sw}" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${(c * (1 - v / 100)).toFixed(2)}"/>` +
    `</svg><div class="mmc-ring__label"><span class="mmc-ring__value">${Math.round(v)}%</span>` +
    (caption && !small ? `<span class="mmc-ring__caption">${caption}</span>` : '') + `</div>`;
}

export function setStars(el: HTMLElement, value: number, max = Number(el.getAttribute('data-max')) || 3): void {
  el.setAttribute('data-value', String(value));
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', `${value} of ${max} stars`);
  el.innerHTML = Array.from({ length: max }, (_, i) =>
    `<span class="mmc-star${i < value ? ' is-on' : ''}">${iconSVG('star')}</span>`).join('');
}

/* -------------------------------------------------------------- controls */
function bindSegmented(group: HTMLElement): void {
  if (!once(group)) return;
  const opts = () => $$<HTMLButtonElement>(group, '.mmc-seg__opt:not(:disabled)');
  const select = (btn: HTMLButtonElement, focus = false) => {
    $$<HTMLButtonElement>(group, '.mmc-seg__opt').forEach((b) => {
      const on = b === btn;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    });
    if (focus) btn.focus();
    const value = btn.getAttribute('data-value');
    group.setAttribute('data-value', value || '');
    emit(group, 'mmc:change', { name: group.getAttribute('data-setting') || group.getAttribute('data-name'), value });
  };
  const current = opts().find((b) => b.getAttribute('aria-checked') === 'true') || opts()[0];
  $$<HTMLButtonElement>(group, '.mmc-seg__opt').forEach((b) => {
    b.setAttribute('role', 'radio');
    b.tabIndex = b === current ? 0 : -1;
    if (!b.hasAttribute('aria-checked')) b.setAttribute('aria-checked', String(b === current));
    b.addEventListener('click', () => select(b));
  });
  group.setAttribute('role', 'radiogroup');
  group.addEventListener('keydown', (e) => {
    const list = opts();
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    select(list[(i + dir + list.length) % list.length], true);
  });
}

function bindToggle(btn: HTMLButtonElement): void {
  if (!once(btn)) return;
  btn.setAttribute('role', 'switch');
  if (!btn.hasAttribute('aria-checked')) btn.setAttribute('aria-checked', 'false');
  if (!btn.querySelector('.mmc-toggle__knob')) btn.innerHTML = '<span class="mmc-toggle__knob"></span>';
  const knob = btn.querySelector<HTMLElement>('.mmc-toggle__knob')!;
  const paint = () => { knob.innerHTML = iconSVG(btn.getAttribute('aria-checked') === 'true' ? 'check' : 'close'); };
  paint();
  btn.addEventListener('click', () => {
    const on = btn.getAttribute('aria-checked') !== 'true';
    btn.setAttribute('aria-checked', String(on));
    paint();
    emit(btn, 'mmc:change', { name: btn.getAttribute('data-setting') || btn.getAttribute('data-name'), value: on });
  });
  (btn as HTMLButtonElement & { _mmcPaint?: () => void })._mmcPaint = paint;
}

function paintRange(input: HTMLInputElement): void {
  const min = Number(input.min || 0), max = Number(input.max || 100);
  const pct = ((Number(input.value) - min) / (max - min)) * 100;
  input.style.setProperty('--val', pct + '%');
  const out = input.closest('.mmc-slider')?.querySelector('.mmc-slider__value');
  if (out) out.textContent = `${input.value}${input.getAttribute('data-unit') ?? '%'}`;
}

function bindRange(input: HTMLInputElement): void {
  if (!once(input)) return;
  paintRange(input);
  input.addEventListener('input', () => {
    paintRange(input);
    emit(input, 'mmc:change', { name: input.getAttribute('data-setting') || input.name, value: Number(input.value) });
  });
}

function bindTabs(list: HTMLElement): void {
  if (!once(list)) return;
  const tabs = $$<HTMLButtonElement>(list, '[role="tab"]');
  const show = (tab: HTMLButtonElement, focus = false) => {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      const pane = document.getElementById(t.getAttribute('aria-controls') || '') ||
        (list.closest('[data-mmc="settings"], .mmc-ui') || document).querySelector<HTMLElement>(`#${t.getAttribute('aria-controls')}`);
      if (pane) pane.hidden = !on;
    });
    if (focus) tab.focus();
  };
  tabs.forEach((t) => t.addEventListener('click', () => show(t)));
  list.addEventListener('keydown', (e) => {
    const i = tabs.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    const dir = ['ArrowDown', 'ArrowRight'].includes(e.key) ? 1 : ['ArrowUp', 'ArrowLeft'].includes(e.key) ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    show(tabs[(i + dir + tabs.length) % tabs.length], true);
  });
  show(tabs.find((t) => t.getAttribute('aria-selected') === 'true') || tabs[0]);
}

function bindChoices(group: HTMLElement): void {
  if (!once(group)) return;
  const items = () => $$<HTMLButtonElement>(group, '[data-value]');
  items().forEach((b) => {
    if (!b.hasAttribute('aria-pressed')) b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => {
      items().forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      emit(group, 'mmc:choose', { group: group.getAttribute('data-name'), value: b.getAttribute('data-value') });
    });
  });
}

function bindTutorial(root: HTMLElement): void {
  if (!once(root)) return;
  const panes = $$(root, '[data-tutorial-pane]');
  const steps = $$<HTMLButtonElement>(root, '.mmc-step');
  const dotsEl = root.querySelector<HTMLElement>('.mmc-dots');
  const prev = root.querySelector<HTMLButtonElement>('[data-action="prev"]');
  const next = root.querySelector<HTMLButtonElement>('[data-action="next"]');
  const n = Math.max(panes.length, steps.length);
  let i = 0;
  if (dotsEl && !dotsEl.children.length) {
    dotsEl.innerHTML = Array.from({ length: n }, (_, k) =>
      `<button type="button" class="mmc-dots__dot" aria-label="Go to step ${k + 1}"></button>`).join('');
  }
  const dots = dotsEl ? $$<HTMLButtonElement>(dotsEl, '.mmc-dots__dot') : [];
  const go = (k: number) => {
    i = Math.max(0, Math.min(n - 1, k));
    panes.forEach((p, j) => { p.hidden = j !== i; });
    steps.forEach((s, j) => {
      if (j === i) s.setAttribute('aria-current', 'step'); else s.removeAttribute('aria-current');
      s.classList.toggle('is-done', j < i);
    });
    dots.forEach((d, j) => d.setAttribute('aria-current', String(j === i)));
    if (prev) prev.disabled = i === 0;
    if (next) next.disabled = i === n - 1;
    emit(root, 'mmc:change', { name: 'tutorialStep', value: i });
  };
  steps.forEach((s, j) => s.addEventListener('click', () => go(j)));
  dots.forEach((d, j) => d.addEventListener('click', () => go(j)));
  prev?.addEventListener('click', () => go(i - 1));
  next?.addEventListener('click', () => go(i + 1));
  go(Number(root.getAttribute('data-step')) || 0);
}

/* ------------------------------------------------------------- settings */
export function createSettings(el: HTMLElement, opts: SettingsOptions = {}): SettingsController {
  const defaults = { ...DEFAULT_SETTINGS, ...opts.defaults } as SettingsState;
  let applied = { ...defaults, ...opts.initial } as SettingsState;
  let draft: SettingsState = { ...applied };
  const rmTarget = opts.reduceMotionTarget === undefined ? document.documentElement : opts.reduceMotionTarget;

  const applyBtn = el.querySelector<HTMLButtonElement>('[data-action="apply"]');
  const status = el.querySelector<HTMLElement>('.mmc-settings__status');
  const isDirty = () => Object.keys(draft).some((k) => draft[k] !== applied[k]);

  const writeControls = (state: SettingsState) => {
    $$(el, '[data-setting]').forEach((c) => {
      const key = c.getAttribute('data-setting')!;
      const v = state[key];
      if (v === undefined) return;
      if (c.classList.contains('mmc-seg')) {
        $$<HTMLButtonElement>(c, '.mmc-seg__opt').forEach((b) => {
          const on = b.getAttribute('data-value') === String(v);
          b.setAttribute('aria-checked', String(on));
          b.tabIndex = on ? 0 : -1;
        });
      } else if (c.classList.contains('mmc-toggle')) {
        c.setAttribute('aria-checked', String(Boolean(v)));
        (c as HTMLElement & { _mmcPaint?: () => void })._mmcPaint?.();
      } else if (c instanceof HTMLInputElement) {
        c.value = String(v);
        paintRange(c);
      }
    });
  };

  const paintStatus = () => {
    const dirty = isDirty();
    if (applyBtn) applyBtn.disabled = !dirty;
    if (status) {
      status.setAttribute('data-state', dirty ? 'dirty' : 'saved');
      const txt = status.querySelector('span:last-child');
      if (txt) txt.textContent = dirty ? 'Unsaved changes' : 'All changes saved';
    }
  };

  const syncSideEffects = (state: SettingsState) => {
    if (rmTarget) rmTarget.setAttribute('data-mmc-reduce-motion', String(state.reduceMotion));
  };

  const onChange = (e: Event) => {
    const { name, value } = (e as CustomEvent).detail || {};
    if (!name || !(name in draft)) return;
    e.stopPropagation();
    draft = { ...draft, [name]: value };
    paintStatus();
    opts.onChange?.(draft, name, value);
    emit(el, 'mmc:settings-change', { key: name, value, state: { ...draft }, dirty: isDirty() });
  };

  const api: SettingsController = {
    el,
    get: () => ({ ...draft }),
    isDirty,
    set(patch, o = {}) {
      draft = { ...draft, ...patch } as SettingsState;
      if (o.apply) { applied = { ...draft }; syncSideEffects(applied); }
      writeControls(draft);
      paintStatus();
    },
    reset() {
      draft = { ...defaults };
      writeControls(draft);
      paintStatus();
      emit(el, 'mmc:settings-change', { key: '*', value: null, state: { ...draft }, dirty: isDirty() });
    },
    apply() {
      applied = { ...draft };
      syncSideEffects(applied);
      paintStatus();
      opts.onApply?.({ ...applied });
      emit(el, 'mmc:settings-apply', { state: { ...applied } });
    },
    open() {
      draft = { ...applied };
      writeControls(draft);
      paintStatus();
      const host = el.closest<HTMLElement>('.mmc-scrim') || el;
      host.hidden = false;
      el.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    },
    close() {
      draft = { ...applied };
      writeControls(draft);
      paintStatus();
      const host = el.closest<HTMLElement>('.mmc-scrim');
      if (host && !el.hasAttribute('data-static')) host.hidden = true;
      opts.onClose?.({ ...applied });
      emit(el, 'mmc:settings-close', { state: { ...applied } });
    },
    destroy() {
      el.removeEventListener('mmc:change', onChange);
      el.removeEventListener('click', onClick);
      el.removeEventListener('keydown', onKey);
    },
  };

  const onClick = (e: Event) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
    if (!btn || !el.contains(btn)) return;
    const a = btn.getAttribute('data-action');
    if (a === 'apply') api.apply();
    else if (a === 'reset') api.reset();
    else if (a === 'close') api.close();
  };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); api.close(); } };

  el.addEventListener('mmc:change', onChange);
  el.addEventListener('click', onClick);
  el.addEventListener('keydown', onKey);
  (el as HTMLElement & { mmcSettings?: SettingsController }).mmcSettings = api;
  initUI(el);
  writeControls(draft);
  paintStatus();
  (el as HTMLElement & { mmcSettings?: SettingsController }).mmcSettings = api;
  return api;
}

/* ---------------------------------------------------------------- toasts */
export interface ToastOptions {
  tone?: 'info' | 'success' | 'warning' | 'danger';
  icon?: IconName;
  /** ms before auto-dismiss; 0 keeps it until closed. Default 3200. */
  duration?: number;
  container?: HTMLElement;
}

export function toast(message: string, o: ToastOptions = {}): HTMLElement {
  const tone = o.tone || 'info';
  const icon = o.icon || ({ info: 'info', success: 'check', warning: 'warning', danger: 'close' } as const)[tone];
  let stack = o.container || document.querySelector<HTMLElement>('.mmc-toast-stack');
  if (!stack) {
    stack = document.createElement('div');
    stack.className = 'mmc-toast-stack mmc-ui';
    stack.setAttribute('aria-live', 'polite');
    document.body.appendChild(stack);
  }
  const t = document.createElement('div');
  t.className = `mmc-toast mmc-toast--${tone}`;
  t.setAttribute('role', tone === 'danger' ? 'alert' : 'status');
  t.innerHTML = `<span class="mmc-toast__icon">${iconSVG(icon)}</span><span class="mmc-toast__text"></span>` +
    `<button type="button" class="mmc-icon-btn" aria-label="Dismiss">${iconSVG('close')}</button>`;
  t.querySelector('.mmc-toast__text')!.textContent = message;
  const remove = () => { t.classList.add('is-leaving'); setTimeout(() => t.remove(), 240); };
  t.querySelector('button')!.addEventListener('click', remove);
  stack.appendChild(t);
  const d = o.duration ?? 3200;
  if (d > 0) setTimeout(remove, d);
  return t;
}

/* ------------------------------------------------------------------ init */
/** Bind every component inside `root`. Safe to call repeatedly (idempotent). */
export function initUI(root: Root = document): void {
  renderIcons(root);
  $$(root, '.mmc-item').forEach(bindItem);
  $$(root, '.mmc-seg').forEach(bindSegmented);
  $$<HTMLButtonElement>(root, '.mmc-toggle').forEach(bindToggle);
  $$<HTMLInputElement>(root, 'input.mmc-range').forEach(bindRange);
  $$(root, '[role="tablist"]').forEach(bindTabs);
  $$(root, '[data-mmc="choices"]').forEach(bindChoices);
  $$(root, '[data-mmc="tutorial"]').forEach(bindTutorial);
  $$(root, '[data-mmc="ring"]').forEach((el) => { if (!el.querySelector('svg')) renderRing(el); });
  $$(root, '[data-mmc="stars"]').forEach((el) => { if (!el.children.length) setStars(el, Number(el.getAttribute('data-value')) || 0); });
  $$(root, '.mmc-progress[data-value]').forEach((el) => setProgress(el, Number(el.getAttribute('data-value')), Number(el.getAttribute('data-max')) || 100));
  $$(root, '[data-mmc="settings"]').forEach((el) => {
    if (!(el as HTMLElement & { mmcSettings?: unknown }).mmcSettings) createSettings(el, { reduceMotionTarget: el.closest<HTMLElement>('.mmc-ui') });
  });
  $$(root, '[data-action]').forEach((btn) => {
    if (!once(btn)) return;
    btn.addEventListener('click', () => {
      const action = btn.getAttribute('data-action');
      if (action === 'dismiss') {
        const box = btn.closest<HTMLElement>('[data-dismissible]');
        if (box) { box.classList.add('is-leaving'); box.style.transition = 'opacity .2s, transform .2s'; box.style.opacity = '0'; box.style.transform = 'translateY(-8px)'; setTimeout(() => { box.hidden = true; }, 220); }
      }
      emit(btn, 'mmc:action', { action });
    });
  });
}

/** Version of the UI kit. */
export const VERSION = '1.0.0';
