/**
 * TutorialAnimation — a short visual demonstration for one tutorial step.
 *
 * Plays, in order of preference, whatever LOCAL asset is configured for the slot in
 * `public/assets/tutorial/manifest.json`:
 *   1. video  (`webm` and/or `mp4`, muted, looping, inline)
 *   2. animated image (`webp` or `gif`)
 *   3. a static `poster` image
 *   4. the built-in temporary illustration (a real still of Munch rendered from his game model, plus simple
 *      CSS-animated props: keycaps, guide arrows, item thumbnails, Food/Not Food buttons, vote chips)
 * Reduced motion (the game's setting or the OS preference) never autoplays: a video shows its poster with a
 * Play button, an animated image is replaced by its poster, and the illustration is shown without motion.
 * Every slot always has a text description (aria-label + visible caption for screen readers).
 * No remote URLs: sources must be relative paths under `assets/tutorial/`.
 */
export type TutorialSlotId = 'walk' | 'find' | 'teach' | 'think';

export interface TutorialAnimationSource {
  /** e.g. "walk.webm" (relative to assets/tutorial/). */
  webm?: string; mp4?: string; webp?: string; gif?: string;
  /** Static fallback image (also the video poster). */
  poster?: string;
}
export interface TutorialSlot { id: TutorialSlotId; description: string; source: TutorialAnimationSource }

const BASE = 'assets/tutorial/';
/** Accessible descriptions; also what each final animation should show. */
export const TUTORIAL_SLOTS: Record<TutorialSlotId, TutorialSlot> = {
  walk: { id: 'walk', description: 'Munch walking around the city while the W, A, S and D keys light up.', source: {} },
  find: { id: 'find', description: 'Glowing arrows lead Munch to an item; the Space key lights up when he is close.', source: {} },
  teach: { id: 'teach', description: 'An item with its clues, and a student choosing Food or Not Food to teach Munch.', source: {} },
  think: { id: 'think', description: 'Munch compares a new item with three examples he was taught; they vote and he decides.', source: {} },
};
const ILLUSTRATION_STILL: Record<TutorialSlotId, string> = { walk: 'munch-walk.webp', find: 'munch-find.webp', teach: 'munch-teach.webp', think: 'munch-think.webp' };
const safe = (f: string | undefined) => (f && /^[\w./-]+$/.test(f) && !f.includes('..') && !/^[a-z]+:/i.test(f) ? BASE + f : null);

let manifest: Promise<Partial<Record<TutorialSlotId, TutorialAnimationSource>>> | null = null;
/** Optional local manifest; missing or invalid → built-in illustrations only. */
export function loadTutorialManifest(): Promise<Partial<Record<TutorialSlotId, TutorialAnimationSource>>> {
  manifest ??= fetch(BASE + 'manifest.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})).then((j) => (j && typeof j === 'object' ? ((j as { slots?: object }).slots ?? {}) : {})).catch(() => ({}));
  return manifest;
}

const reducedMotion = () => document.documentElement.getAttribute('data-mmc-reduce-motion') === 'true' || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);

export class TutorialAnimation {
  readonly root: HTMLElement;
  private slot: TutorialSlotId | null = null;
  private extra: Partial<Record<TutorialSlotId, TutorialAnimationSource>> = {};
  /** What is currently shown (tests/diagnostics): 'video' | 'image' | 'poster' | 'illustration'. */
  kind = '';

  constructor(host: HTMLElement) {
    this.root = document.createElement('figure'); this.root.className = 'mmc-tanim'; this.root.setAttribute('role', 'img');
    host.replaceChildren(this.root);
    void loadTutorialManifest().then((m) => { this.extra = m; if (this.slot) { const s = this.slot; this.slot = null; this.show(s); } });
  }

  show(id: TutorialSlotId): void {
    if (id === this.slot) return; this.slot = id;
    const slot = TUTORIAL_SLOTS[id]; const src: TutorialAnimationSource = { ...slot.source, ...(this.extra[id] ?? {}) };
    const still = reducedMotion();
    this.root.replaceChildren(); this.root.dataset.slot = id; this.root.dataset.motion = still ? 'reduced' : 'full';
    this.root.setAttribute('aria-label', slot.description);
    const caption = document.createElement('figcaption'); caption.className = 'mmc-tanim__sr'; caption.textContent = slot.description;
    const webm = safe(src.webm), mp4 = safe(src.mp4), anim = safe(src.webp) ?? safe(src.gif), poster = safe(src.poster);
    if (webm || mp4) {
      const v = document.createElement('video'); v.className = 'mmc-tanim__media'; v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'metadata';
      v.setAttribute('aria-hidden', 'true'); if (poster) v.poster = poster;
      for (const [s, type] of [[webm, 'video/webm'], [mp4, 'video/mp4']] as const) if (s) { const e = document.createElement('source'); e.src = s; e.type = type; v.append(e); }
      v.addEventListener('error', () => this.illustrate(id), { once: true });
      v.querySelector('source:last-of-type')?.addEventListener('error', () => this.illustrate(id), { once: true });
      this.root.append(v); this.kind = 'video';
      if (!still) { v.autoplay = true; void v.play().catch(() => {}); }
      else { const b = document.createElement('button'); b.type = 'button'; b.className = 'mmc-tanim__play'; b.textContent = 'Play'; b.addEventListener('click', () => { void v.play(); b.remove(); }); this.root.append(b); }
    } else if (anim && !still) {
      const img = document.createElement('img'); img.className = 'mmc-tanim__media'; img.alt = ''; img.src = anim;
      img.addEventListener('error', () => this.illustrate(id), { once: true }); this.root.append(img); this.kind = 'image';
    } else if (poster) {
      const img = document.createElement('img'); img.className = 'mmc-tanim__media'; img.alt = ''; img.src = poster;
      img.addEventListener('error', () => this.illustrate(id), { once: true }); this.root.append(img); this.kind = 'poster';
    } else this.illustrate(id);
    this.root.append(caption);
  }

  /** Temporary built-in illustration (clearly not a recorded animation). */
  private illustrate(id: TutorialSlotId): void {
    const caption = this.root.querySelector('.mmc-tanim__sr');
    this.root.querySelectorAll('.mmc-tanim__media, .mmc-tanim__play, .mmc-tanim__scene').forEach((e) => e.remove());
    const scene = document.createElement('div'); scene.className = `mmc-tanim__scene mmc-tanim__scene--${id}`; scene.setAttribute('aria-hidden', 'true');
    const munch = `<img class="mmc-tanim__munch" src="${BASE}${ILLUSTRATION_STILL[id]}" alt="" draggable="false">`;
    const thumb = (item: string, cls = '') => `<span class="mmc-tanim__item ${cls}"><img src="assets/items/thumbs/${item}.webp" alt="" draggable="false"></span>`;
    const chip = (food: boolean, cls = '') => `<span class="mmc-tanim__chip mmc-tanim__chip--${food ? 'food' : 'nonfood'} ${cls}">${food ? 'Food' : 'Not Food'}</span>`;
    scene.innerHTML = {
      walk: `<span class="mmc-tanim__ground"></span><span class="mmc-tanim__walker">${munch}</span><span class="mmc-tanim__keys"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span>`,
      find: `<span class="mmc-tanim__ground"></span>${munch}<span class="mmc-tanim__arrows"><i></i><i></i><i></i></span>${thumb('apple', 'mmc-tanim__item--target')}<span class="mmc-tanim__keys"><kbd class="is-wide">SPACE</kbd></span>`,
      teach: `${thumb('banana', 'mmc-tanim__item--big')}<span class="mmc-tanim__clues"><i></i><i></i><i></i></span><span class="mmc-tanim__choice">${chip(true, 'is-pick')}${chip(false)}</span>${munch}`,
      think: `${munch}<span class="mmc-tanim__new">${thumb('strawberry')}<b>?</b></span><span class="mmc-tanim__votes">${thumb('apple')}${thumb('banana')}${thumb('butter_candle')}</span><span class="mmc-tanim__tally">${chip(true)}${chip(true)}${chip(false)}</span>`,
    }[id];
    this.root.insertBefore(scene, caption ?? null); this.kind = 'illustration';
  }
}
