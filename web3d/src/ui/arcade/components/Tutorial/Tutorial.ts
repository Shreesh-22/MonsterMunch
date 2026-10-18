import { UIComponent, h, esc } from '../../core/dom';
import { icon, type IconName } from '../../icons/icons';

export type TutorialStepId = 'move' | 'arrows' | 'space' | 'think' | 'ready';

export interface TutorialStep {
  id: TutorialStepId | string;
  title: string;
  sub?: string;
  icon: IconName;
  /** Keycaps to render, e.g. ['W','A','S','D'] or ['SPACE']. */
  keys?: string[];
  /** Where the card floats; keep clear of the HUD and minimap. */
  position?: 'top' | 'center' | 'bottom';
  /** Auto-advance after ms (e.g. the final "YOU'RE READY!"). */
  autoAdvanceMs?: number;
}

export const DEFAULT_TUTORIAL_STEPS: TutorialStep[] = [
  { id: 'move', title: 'MOVE', sub: 'Walk Munch around the city', icon: 'move', keys: ['W', 'A', 'S', 'D'], position: 'bottom' },
  { id: 'arrows', title: 'FOLLOW THE ARROWS', sub: 'They lead to the next item', icon: 'arrow', position: 'bottom' },
  { id: 'space', title: 'PRESS SPACE', sub: 'Ask Munch about the item', icon: 'space', keys: ['SPACE'], position: 'bottom' },
  { id: 'think', title: 'WATCH MUNCH THINK', sub: 'Munch compares it to what it learned', icon: 'brain', position: 'top' },
  { id: 'ready', title: "YOU'RE READY!", sub: 'Beat the clock', icon: 'correct', position: 'center', autoAdvanceMs: 1800 },
];

export interface TutorialProps {
  steps?: TutorialStep[];
  /** Id of the visible step, or null to hide the card (e.g. between steps). */
  activeStep: string | null;
  showSkip?: boolean;
  skipLabel?: string;
  /** Show step dots. */
  showProgress?: boolean;
  onSkip?: () => void;
  /** Fired when an auto-advancing step elapses, or after complete(). */
  onAdvance?: (fromStep: string, nextStep: string | null) => void;
}

/**
 * Contextual, non-blocking tutorial overlays. Your game decides when a step is
 * satisfied (player moved, reached arrow, pressed space…) and calls `complete(id)`.
 */
export class Tutorial extends UIComponent<TutorialProps> {
  private card = h('div', { class: 'mm-tut__card', role: 'status', 'aria-live': 'polite' });
  private skip = h('button', { class: 'mm-btn mm-btn--ghost mm-btn--sm mm-tut__skip', type: 'button' });
  private timer?: number;
  private renderedStep: string | null = null;

  constructor(props: TutorialProps) {
    super({ steps: DEFAULT_TUTORIAL_STEPS, showSkip: true, showProgress: true, ...props }, 'mm-ui mm-tut');
  }

  protected build() {
    this.skip.addEventListener('click', () => this.props.onSkip?.());
    this.root.append(this.card, this.skip);
  }

  private get steps() { return this.props.steps!; }

  protected render() {
    const p = this.props;
    this.skip.hidden = !p.showSkip || p.activeStep === null;
    this.skip.innerHTML = `<span>${esc(p.skipLabel ?? 'Skip Tutorial')}</span>${icon('skip')}`;
    const step = this.steps.find((s) => s.id === p.activeStep);
    if (!step) { this.card.hidden = true; this.renderedStep = null; return; }
    if (this.renderedStep === step.id) return;
    this.renderedStep = step.id;
    this.card.hidden = false;
    this.card.classList.remove('is-success');
    this.card.dataset.step = step.id;
    this.card.dataset.pos = step.position ?? 'bottom';
    const idx = this.steps.indexOf(step);
    const keys = step.keys?.length
      ? `<div class="mm-tut__keys">${step.keys.map((k) => `<kbd class="mm-key${k.length > 2 ? ' mm-key--wide' : ''}">${esc(k)}</kbd>`).join('')}</div>` : '';
    const thinking = step.id === 'think' ? '<span class="mm-tut__thinking" aria-hidden="true"><span></span><span></span><span></span></span>' : '';
    const dots = p.showProgress
      ? `<div class="mm-tut__dots" aria-label="Step ${idx + 1} of ${this.steps.length}">${this.steps.map((_, i) => `<span class="mm-tut__dot${i <= idx ? ' is-on' : ''}"></span>`).join('')}</div>` : '';
    this.card.innerHTML =
      `<div class="mm-tut__icon">${icon(step.icon)}</div>` +
      `<div class="mm-tut__text"><div class="mm-display mm-tut__title">${esc(step.title)}${thinking}</div>` +
      (step.sub ? `<div class="mm-tut__sub">${esc(step.sub)}</div>` : '') + `</div>${keys}${dots}`;
    // restart pop-in animation
    this.card.style.animation = 'none'; void this.card.offsetWidth; this.card.style.animation = '';
    clearTimeout(this.timer);
    if (step.autoAdvanceMs) this.timer = window.setTimeout(() => this.complete(step.id, false), step.autoAdvanceMs);
  }

  /** Visually highlight a keycap while the player holds it. */
  pressKey(key: string, down: boolean) {
    this.card.querySelectorAll('.mm-key').forEach((k) => {
      if (k.textContent?.toUpperCase() === key.toUpperCase()) k.classList.toggle('is-pressed', down);
    });
  }

  /** Mark a step done: brief success flash, then emits onAdvance with the next step id. */
  complete(stepId: string, flash = true) {
    if (this.props.activeStep !== stepId) return;
    const idx = this.steps.findIndex((s) => s.id === stepId);
    const next = this.steps[idx + 1]?.id ?? null;
    const go = () => { this.props.onAdvance?.(stepId, next); };
    if (flash) { this.card.classList.add('is-success'); setTimeout(go, 450); } else go();
  }

  protected teardown() { clearTimeout(this.timer); }
}
