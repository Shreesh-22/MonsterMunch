/** Keyboard input mapped to a movement vector. Gameplay code reads intent, not keys. */
export class Input {
  private keys = new Set<string>();
  enabled = false;
  private events = new AbortController();
  setEnabled(enabled: boolean): void { this.enabled = enabled; this.keys.clear(); }
  destroy(): void { this.events.abort(); this.keys.clear(); }
  accepts(e: KeyboardEvent): boolean { return this.enabled && !(e.target instanceof Element && e.target.closest('input,textarea,select,button,[contenteditable],#ui')); }
  constructor(target: Window = window) {
    target.addEventListener('keydown', (e) => {
      if (!this.accepts(e)) return;
      this.keys.add(e.code);
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    }, { signal: this.events.signal });
    target.addEventListener('keyup', (e) => this.keys.delete(e.code), { signal: this.events.signal });
    target.addEventListener('blur', () => this.keys.clear(), { signal: this.events.signal });
  }
  isDown(code: string): boolean { return this.keys.has(code); }
  /** Screen-relative movement intent: x = right, y = up (away from camera). */
  moveAxis(): { x: number; y: number } {
    let x = 0, y = 0;
    if (this.isDown('KeyW') || this.isDown('ArrowUp')) y += 1;
    if (this.isDown('KeyS') || this.isDown('ArrowDown')) y -= 1;
    if (this.isDown('KeyD') || this.isDown('ArrowRight')) x += 1;
    if (this.isDown('KeyA') || this.isDown('ArrowLeft')) x -= 1;
    const len = Math.hypot(x, y);
    return len > 0 ? { x: x / len, y: y / len } : { x: 0, y: 0 };
  }
  running(): boolean { return this.isDown('ShiftLeft') || this.isDown('ShiftRight'); }
}
