/**
 * Compact on-screen keyboard guide (replaces the old one-line key hint).
 *
 * Keycaps for MOVE (W A S D + arrows), RUN (Shift), SPACE (its label follows the current action), REPLAY (R, only
 * when a replay is possible), ZOOM (Q / E) and MAP (M). It does not listen to the keyboard itself: Application's
 * existing key handlers call press()/release(), so there is no second set of global listeners and gameplay input is
 * untouched. On touch-only devices it shows an honest note instead of pretending there is a keyboard.
 */
export type SpaceState = 'ready' | 'locked' | 'none';
const KEYS: Record<string, string> = {
  KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', ArrowUp: 'up', ArrowLeft: 'left', ArrowDown: 'down', ArrowRight: 'right',
  ShiftLeft: 'shift', ShiftRight: 'shift', Space: 'space', KeyR: 'r', KeyQ: 'q', KeyE: 'e', KeyM: 'm',
};
const cap = (id: string, text: string, extra = '') => `<kbd class="mmc-kg__key${extra}" data-key="${id}" aria-hidden="true">${text}</kbd>`;

export class KeyboardGuide {
  readonly root: HTMLElement;
  private held = new Set<string>();
  private spaceLabel: HTMLElement; private spaceGroup: HTMLElement; private replayGroup: HTMLElement;
  /** Current Space action label (tests/diagnostics). */
  space = { label: 'INSPECT', state: 'none' as SpaceState };

  constructor(host: HTMLElement) {
    const r = this.root = document.createElement('div'); r.className = 'mmc-kg'; r.setAttribute('role', 'group'); r.setAttribute('aria-label', 'Keyboard controls');
    r.innerHTML =
      `<div class="mmc-kg__group mmc-kg__group--move" aria-label="Move: W A S D or the arrow keys"><div class="mmc-kg__pad">${cap('w', 'W', ' mmc-kg__key--w')}${cap('a', 'A')}${cap('s', 'S')}${cap('d', 'D')}</div><span class="mmc-kg__or" aria-hidden="true">or</span><div class="mmc-kg__pad">${cap('up', '↑', ' mmc-kg__key--w')}${cap('left', '←')}${cap('down', '↓')}${cap('right', '→')}</div><span class="mmc-kg__label">Move</span></div>` +
      `<div class="mmc-kg__group" aria-label="Hold Shift to run">${cap('shift', 'Shift', ' mmc-kg__key--wide')}<span class="mmc-kg__label">Run</span></div>` +
      `<div class="mmc-kg__group mmc-kg__group--space" aria-live="polite">${cap('space', 'Space', ' mmc-kg__key--space')}<span class="mmc-kg__label mmc-kg__space-label">Inspect</span></div>` +
      `<div class="mmc-kg__group mmc-kg__group--replay" aria-label="R: replay Munch's thinking">${cap('r', 'R')}<span class="mmc-kg__label">Replay</span></div>` +
      `<div class="mmc-kg__group" aria-label="Q and E: zoom">${cap('q', 'Q')}${cap('e', 'E')}<span class="mmc-kg__label">Zoom</span></div>` +
      `<div class="mmc-kg__group" aria-label="M: city map">${cap('m', 'M')}<span class="mmc-kg__label">Map</span></div>` +
      `<p class="mmc-kg__touch">This game needs a keyboard to move Munch. Tap the on-screen buttons for everything else.</p>`;
    this.spaceGroup = r.querySelector('.mmc-kg__group--space')!; this.spaceLabel = r.querySelector('.mmc-kg__space-label')!;
    this.replayGroup = r.querySelector('.mmc-kg__group--replay')!;
    host.append(r);
    this.setSpace('Inspect', 'none'); this.setReplay(false);
  }

  /** Called from the game's key handler (keydown). */
  press(code: string): void { const id = KEYS[code]; if (!id) return; this.held.add(code); this.paint(id, true); }
  /** Called from the game's key handler (keyup). */
  release(code: string): void { const id = KEYS[code]; if (!id) return; this.held.delete(code); if (![...this.held].some((c) => KEYS[c] === id)) this.paint(id, false); }
  releaseAll(): void { this.held.clear(); this.root.querySelectorAll('.is-pressed').forEach((k) => k.classList.remove('is-pressed')); }
  private paint(id: string, on: boolean): void { this.root.querySelector(`[data-key="${id}"]`)?.classList.toggle('is-pressed', on); }

  /** What Space does right now ('none' = nothing to do; 'locked' = coming, not yet available). */
  setSpace(label: string, state: SpaceState): void {
    this.space = { label: label.toUpperCase(), state };
    this.spaceLabel.textContent = label; this.spaceGroup.dataset.state = state;
    this.spaceGroup.setAttribute('aria-label', state === 'none' ? `Space: ${label} (walk up to an item first)` : state === 'locked' ? `Space: ${label} (not yet available)` : `Space: ${label}`);
  }
  setReplay(available: boolean): void { this.replayGroup.hidden = !available; }
  setVisible(visible: boolean): void { this.root.hidden = !visible; if (!visible) this.releaseAll(); }
}

/** Short keycap label for a prompt action bound to Space. */
export function spaceLabelFor(action: { id: string; label: string; disabled?: boolean } | undefined): { label: string; state: SpaceState } {
  if (!action) return { label: 'Inspect', state: 'none' };
  if (action.disabled) return { label: action.label.replace(/…$/, '').replace(/^Continue in/, 'Wait'), state: 'locked' };
  const map: Record<string, string> = { inspect: 'Inspect', 'see-clues': 'See clues', 'skip-visual': 'Skip', 'continue': /start/i.test(action.label) ? 'Start' : 'Continue' };
  return { label: map[action.id] ?? action.label, state: 'ready' };
}
