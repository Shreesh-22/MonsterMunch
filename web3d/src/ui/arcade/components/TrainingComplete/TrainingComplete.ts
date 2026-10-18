import { UIComponent, h, prefersReducedMotion } from '../../core/dom';
import { icon } from '../../icons/icons';

export interface TrainingCompleteProps {
  title?: string;        // default "TRAINING COMPLETE!"
  subtitle?: string;     // default "Munch is ready!"
  buttonLabel?: string;  // default "LET'S PLAY!"
  /** Optional element (e.g. a canvas showing Munch celebrating) placed above the title. */
  mascot?: HTMLElement;
  confetti?: boolean;    // default true
  /** Small factual line under the subtitle, e.g. 'Munch learned from your 10 examples.' */
  detail?: string;
  /** Disable the play button (e.g. training not finished). */
  disabled?: boolean;
  onPlay?: () => void;
}

const CONFETTI_COLORS = ['var(--mm-sun-500)', 'var(--mm-teal-500)', 'var(--mm-grape-500)', 'var(--mm-pink-400)', 'var(--mm-lime-400)', 'var(--mm-cyan-400)'];

/** Celebratory transition between training and the challenge. */
export class TrainingComplete extends UIComponent<TrainingCompleteProps> {
  private els!: { detail: HTMLElement; title: HTMLElement; sub: HTMLElement; btn: HTMLButtonElement; art: HTMLElement; confetti: HTMLElement };

  constructor(props: TrainingCompleteProps = {}) {
    super({ confetti: true, ...props }, 'mm-ui mm-screen');
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
  }

  protected build() {
    const art = h('div', { class: 'mm-complete__badge', html: icon('correct') });
    const title = h('h1', { class: 'mm-display mm-complete__title mm-anim-slam', style: 'animation-delay:.25s' });
    const sub = h('p', { class: 'mm-complete__sub mm-anim-rise', style: 'animation-delay:.6s' });
    const detail = h('p', { class: 'mm-complete__detail mm-anim-rise', style: 'animation-delay:.7s' });
    const btn = h('button', { class: 'mm-btn mm-btn--xl mm-btn--shine mm-anim-pop', type: 'button', style: 'animation-delay:.85s' });
    btn.addEventListener('click', () => this.props.onPlay?.());
    const confetti = h('div', { class: 'mm-confetti', 'aria-hidden': 'true' });
    const wrap = h('div', { class: 'mm-complete', style: 'position:relative' }, h('div', { class: 'mm-complete__burst' }), art, title, sub, detail, btn);
    this.root.append(wrap, confetti);
    btn.dataset.action = 'begin-main-game';
    this.els = { detail, title, sub, btn, art, confetti };
  }

  protected render() {
    const p = this.props, e = this.els;
    e.title.textContent = p.title ?? 'TRAINING COMPLETE!';
    e.sub.textContent = p.subtitle ?? 'Munch is ready!';
    e.btn.innerHTML = `<span>${p.buttonLabel ?? "LET'S PLAY!"}</span>${icon('play')}`;
    e.btn.disabled = !!p.disabled;
    e.detail.textContent = p.detail ?? ''; e.detail.hidden = !p.detail;
    if (p.mascot && !e.art.contains(p.mascot)) { e.art.replaceChildren(p.mascot); e.art.style.background = 'none'; e.art.style.border = '0'; e.art.style.boxShadow = 'none'; e.art.style.width = e.art.style.height = 'auto'; }
    if (p.confetti && !prefersReducedMotion() && !e.confetti.childElementCount) this.burst();
    queueMicrotask(() => { if (this.root.offsetParent) e.btn.focus({ preventScroll: true }); });
  }

  /** Fire a fresh confetti burst (call again when re-showing). */
  burst(count = 70) {
    const c = this.els.confetti;
    c.replaceChildren();
    for (let i = 0; i < count; i++) {
      const piece = h('i', {
        style: `left:${Math.random() * 100}%;background:${CONFETTI_COLORS[i % CONFETTI_COLORS.length]};` +
          `--dx:${(Math.random() - .5) * 30}vw;--rot:${(Math.random() * 720 + 180) | 0}deg;` +
          `--dur:${(2 + Math.random() * 1.6).toFixed(2)}s;--delay:${(Math.random() * .5).toFixed(2)}s;` +
          `width:${6 + Math.random() * 8}px;height:${10 + Math.random() * 10}px`,
      });
      c.append(piece);
    }
    setTimeout(() => c.replaceChildren(), 4500);
  }
}
