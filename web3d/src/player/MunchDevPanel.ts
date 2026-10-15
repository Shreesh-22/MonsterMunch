import * as THREE from 'three';
import { MUNCH_DEFAULT_SCALE, MUNCH_SCALE_PRESETS, type MunchCharacter } from './MunchCharacter';
import { MUNCH_CLIPS, type MunchClip } from './MunchAnimator';

/**
 * Developer-only animation preview panel. Never part of the player HUD:
 *  - only exists in `npm run dev` builds or when the URL contains `?devAnim=1`;
 *  - hidden until toggled with the backquote key (`) — Ctrl+Shift+A also works;
 *  - only plays animations: no scores, training data, sessions or saves are touched.
 * Respects pause: animation time only advances while gameplay is running (the game loop drives the mixer).
 */
export function devAnimationPanelEnabled(): boolean {
  return import.meta.env.DEV || new URLSearchParams(location.search).has('devAnim');
}

export class MunchDevPanel {
  readonly element = document.createElement('section');
  private status: HTMLElement;
  private size: HTMLElement;
  private loop: HTMLInputElement;
  private prop: HTMLInputElement;
  private events = new AbortController();
  private testProp: THREE.Mesh | null = null;
  private raf = 0;

  constructor(private munch: MunchCharacter, private scene: THREE.Scene) {
    const el = this.element;
    el.id = 'mmc-dev-anim'; el.hidden = true; el.setAttribute('aria-label', 'Developer animation panel');
    el.style.cssText = 'position:fixed;right:12px;top:84px;z-index:30;max-height:calc(100vh - 100px);overflow:auto;width:250px;padding:10px 12px;border-radius:12px;background:rgba(20,24,32,.88);color:#e8f4f6;font:12px/1.35 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.35)';
    const clipButtons = MUNCH_CLIPS.map((c) => `<button data-clip="${c}">${c === 'Jump' ? 'Jump (optional)' : c}</button>`).join('');
    el.innerHTML = `<header style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><b>Munch animations · DEV</b><button data-act="close" aria-label="Close">×</button></header>
      <div data-status style="margin-bottom:8px;padding:6px;border-radius:8px;background:rgba(255,255,255,.07)"></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px">${clipButtons}</div>
      <label style="display:flex;gap:6px;margin:6px 0"><input type="checkbox" data-loop> Loop selected clip</label>
      <label style="display:flex;gap:6px;margin:0 0 6px"><input type="checkbox" data-prop checked> Test prop in Eating</label>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px"><button data-act="stop">Stop</button><button data-act="idle">Return to Idle</button></div>
      <p style="margin:8px 0 4px;opacity:.75">CHARACTER SIZE · <b data-size></b></p>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:4px">${MUNCH_SCALE_PRESETS.map((s) => `<button data-scale="${s}">${s}×</button>`).join('')}</div>
      <div style="display:grid;grid-template-columns:1fr;gap:4px;margin-top:4px"><button data-act="reset-size">Reset size (${MUNCH_DEFAULT_SCALE}×)</button></div>
      <p style="margin:8px 0 4px;opacity:.75">Decision outcomes (animation only)</p>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px"><button data-seq="correct-eat">Correct Eat</button><button data-seq="incorrect-eat">Incorrect Eat</button><button data-seq="correct-reject">Correct Reject</button><button data-seq="incorrect-reject">Incorrect Reject</button></div>
      <p style="margin:8px 0 0;opacity:.6">Toggle: \` key · Moving cancels a preview</p>`;
    el.querySelectorAll('button').forEach((b) => (b.style.cssText = 'padding:5px 6px;border:0;border-radius:7px;background:#2c7f88;color:#fff;cursor:pointer;font:inherit'));
    this.status = el.querySelector('[data-status]')!;
    this.size = el.querySelector('[data-size]')!;
    this.loop = el.querySelector('[data-loop]')!;
    this.prop = el.querySelector('[data-prop]')!;
    const signal = this.events.signal;
    el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button'); if (!b) return;
      b.blur(); // hand keyboard focus straight back to the game (movement keys)
      if (b.dataset.scale) munch.setScale(Number(b.dataset.scale)); // in-memory only: never saved, resets on reload
      else if (b.dataset.act === 'reset-size') munch.setScale(MUNCH_DEFAULT_SCALE);
      else if (b.dataset.clip) this.playClip(b.dataset.clip as MunchClip);
      else if (b.dataset.seq) void munch.playOutcome(b.dataset.seq as Parameters<MunchCharacter['playOutcome']>[0], { item: this.prop.checked ? this.makeProp() : undefined, think: 2 });
      else if (b.dataset.act === 'stop') munch.animator.stopAll();
      else if (b.dataset.act === 'idle') munch.playIdle();
      else if (b.dataset.act === 'close') this.toggle(false);
    }, { signal });
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable]')) return;
      if (e.code === 'Backquote' || (e.code === 'KeyA' && e.ctrlKey && e.shiftKey)) { e.preventDefault(); this.toggle(); }
    }, { signal });
    document.body.append(el);
    const tick = () => { this.render(); this.raf = requestAnimationFrame(tick); };
    this.raf = requestAnimationFrame(tick);
  }

  toggle(show = this.element.hidden): void { this.element.hidden = !show; }

  private playClip(clip: MunchClip): void {
    const a = this.munch.animator;
    const loop = this.loop.checked || (clip !== 'Happy' && a.isLoopingByDefault(clip));
    if (clip === 'Eating') void this.munch.playEating({ item: this.prop.checked ? this.makeProp() : undefined });
    else void a.playClip(clip, { loop });
  }

  /** Temporary test apple, removed after it is "eaten" (or released if Eating is interrupted). */
  private makeProp(): THREE.Object3D {
    this.clearProp();
    const apple = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), new THREE.MeshStandardMaterial({ color: 0xd8342c, roughness: 0.45 }));
    apple.name = 'DevTestProp'; apple.visible = false;
    this.scene.add(apple); this.testProp = apple;
    return apple;
  }
  private clearProp(): void {
    const p = this.testProp; if (!p) return;
    p.removeFromParent(); p.geometry.dispose(); (p.material as THREE.Material).dispose(); this.testProp = null;
  }

  private last = '';
  private render(): void {
    if (this.element.hidden) return;
    const a = this.munch.animator, clip = a.clip;
    const text = clip ? `Playing: <b>${clip}</b><br>Duration: ${a.duration(clip).toFixed(2)} s · ${a.looping ? 'looping' : 'one-shot'}${a.busy ? ' · preview' : ' · movement-driven'}${a.missing.length ? `<br>Missing: ${a.missing.join(', ')}` : ''}${this.munch.hand?.item ? '<br>Holding test prop' : ''}` : 'Stopped';
    if (text !== this.last) { this.status.innerHTML = text; this.last = text; }
    const size = `${this.munch.scale}× (${this.munch.height.toFixed(2)} m)`;
    if (this.size.textContent !== size) { this.size.textContent = size; this.element.querySelectorAll<HTMLButtonElement>('[data-scale]').forEach((b) => (b.style.outline = Number(b.dataset.scale) === this.munch.scale ? '2px solid #ffd650' : '')); }
    if (this.testProp && !this.testProp.parent?.isObject3D) this.testProp = null;
  }

  dispose(): void { cancelAnimationFrame(this.raf); this.events.abort(); this.clearProp(); this.element.remove(); }
}
