import { UIComponent, h, esc, pulse } from '../../core/dom';
import { icon, type IconName } from '../../icons/icons';
import type { ClueKey, ClueValues, Label } from '../../core/types';

export interface TrainingLabProps {
  /** Name of the item being labeled, e.g. "Wrapped Candy". */
  itemName: string;
  /** Feature clue values for this item (from your feature extractor / item data). */
  clues: ClueValues;
  /** Number of items already labeled. */
  progress: number;
  /** Items required to finish training (default 10). Ignored when `timeLeft` is set (timed training has no item target). */
  total?: number;
  /** Timed training (Oct 2026): whole seconds left. When set, a countdown is shown and the counter reads "Examples trained: N". */
  timeLeft?: number | null;
  /** Disable the buttons while the next item loads. */
  locked?: boolean;
  /** Copy overrides (localisation). */
  title?: string;
  question?: string;
  /** Short line shown after a label is chosen, e.g. "Munch learned: Food!" (empty to hide). */
  feedback?: string;
  /** Enable F / N keyboard shortcuts (default true). */
  keyboard?: boolean;
  /** Fired when the player labels the item. Your trainer adds the example. */
  onLabel?: (label: Label) => void;
}

export const CLUE_META: { key: ClueKey; label: string; icon: IconName }[] = [
  { key: 'smell', label: 'Smell', icon: 'smell' },
  { key: 'texture', label: 'Texture', icon: 'texture' },
  { key: 'firmness', label: 'Soft or Hard', icon: 'firmness' },
  { key: 'color', label: 'Color', icon: 'color' },
  { key: 'shape', label: 'Shape', icon: 'shape' },
];

/**
 * Full-screen training interface. The large preview exposes `previewSlot`:
 * append your Three.js renderer.domElement (or a dedicated preview canvas) into it.
 */
export class TrainingLab extends UIComponent<TrainingLabProps> {
  /** Mount point for the interactive 3D object preview. */
  readonly previewSlot = h('div', { class: 'mm-train__slot' });

  private els!: {
    title: HTMLElement; count: HTMLElement; segs: HTMLElement; timer: HTMLElement; timerValue: HTMLElement; q: HTMLElement; tag: HTMLElement;
    clues: Map<ClueKey, HTMLElement>; food: HTMLButtonElement; notFood: HTMLButtonElement; feedback: HTMLElement; list: HTMLElement;
  };
  private lastItem = '';
  private lastCount = 0;
  private onKey = (e: KeyboardEvent) => {
    if (this.props.keyboard === false || this.root.hidden || this.props.locked) return;
    if ((e.target as HTMLElement)?.closest?.('input,textarea')) return;
    if (e.key === 'f' || e.key === 'F' || e.key === 'ArrowLeft') this.choose('food');
    if (e.key === 'n' || e.key === 'N' || e.key === 'ArrowRight') this.choose('notFood');
  };

  constructor(props: TrainingLabProps) {
    super({ keyboard: true, ...props, total: props.total ?? 10 }, 'mm-ui mm-train');
    this.root.setAttribute('role', 'region');
    this.root.setAttribute('aria-label', 'Training lab');
  }

  protected build() {
    const tag = h('div', { class: 'mm-train__item-tag', 'aria-live': 'polite' });
    const preview = h('div', { class: 'mm-train__preview' }, this.previewSlot, tag, h('div', { class: 'mm-train__hint' }, 'Drag to spin'));

    const food = h('button', { class: 'mm-btn mm-btn--food mm-btn--xl', type: 'button', html: `${icon('food')}<span>Food</span><span class="mm-train__key" aria-hidden="true">F</span>` });
    const notFood = h('button', { class: 'mm-btn mm-btn--notfood mm-btn--xl', type: 'button', html: `${icon('notFood')}<span>Not Food</span><span class="mm-train__key" aria-hidden="true">N</span>` });
    food.addEventListener('click', () => this.choose('food'));
    notFood.addEventListener('click', () => this.choose('notFood'));

    const stage = h('div', { class: 'mm-train__stage' }, preview, h('div', { class: 'mm-train__actions' }, food, notFood));

    const title = h('h1', { class: 'mm-display mm-train__title' });
    const count = h('span', { class: 'mm-progress__count' });
    const segs = h('div', { class: 'mm-progress__segs', 'aria-hidden': 'true' });
    const progress = h('div', { class: 'mm-progress', role: 'status' }, count, segs);
    const timerValue = h('b', { class: 'mm-train__timer-value' });
    const timer = h('div', { class: 'mm-train__timer', role: 'timer', 'aria-live': 'off', hidden: '' }, h('span', { class: 'mm-train__timer-label' }, 'Time left'), timerValue);

    const q = h('h2', { class: 'mm-display mm-train__q' });
    const list = h('ul', { class: 'mm-clues', 'aria-label': 'Clues' });
    const clues = new Map<ClueKey, HTMLElement>();
    CLUE_META.forEach((c, i) => {
      const value = h('span', { class: 'mm-clue__value' });
      list.append(h('li', { class: `mm-clue mm-clue--${c.key}`, style: `--i:${i}` },
        h('span', { class: 'mm-clue__icon', html: icon(c.icon) }),
        h('span', { class: 'mm-clue__label' }, c.label),
        value));
      clues.set(c.key, value);
    });
    const feedback = h('div', { class: 'mm-train__feedback', 'aria-live': 'polite' });
    const card = h('div', { class: 'mm-panel mm-train__question' }, q, list);

    const side = h('div', { class: 'mm-train__side' }, h('div', { class: 'mm-train__header' }, title, timer, progress), card, feedback);
    this.root.append(stage, side);
    this.els = { title, count, segs, timer, timerValue, q, tag, clues, food, notFood, feedback, list };
    window.addEventListener('keydown', this.onKey);
  }

  protected render() {
    const p = this.props, e = this.els;
    e.title.textContent = p.title ?? 'Train Munch';
    e.q.textContent = p.question ?? 'Is this food?';
    e.tag.textContent = p.itemName;
    const timed = p.timeLeft !== undefined && p.timeLeft !== null;
    e.timer.hidden = !timed; e.segs.hidden = timed;
    if (timed) {
      const left = Math.max(0, Math.ceil(p.timeLeft!));
      e.timerValue.textContent = `${left}s`;
      e.timer.classList.toggle('is-warn', left <= 10 && left > 5); e.timer.classList.toggle('is-danger', left <= 5);
      e.timer.setAttribute('aria-label', `${left} seconds left`);
      e.count.innerHTML = `<small>Examples trained:</small> ${esc(p.progress)}`;
      e.count.parentElement!.setAttribute('aria-label', `Examples trained: ${p.progress}`);
      if (p.progress > this.lastCount) pulse(e.count.parentElement!, 'mm-anim-bump');   // a saved answer visibly bumps the counter
    }
    const total = p.total ?? 10; const done = Math.min(p.progress, total);
    if (!timed) {
      e.count.innerHTML = `${esc(done)} <small>/ ${esc(total)}</small>`;
      e.count.parentElement!.setAttribute('aria-label', `Training progress ${done} of ${total}`);
    }
    if (e.segs.childElementCount !== total) {
      e.segs.replaceChildren(...Array.from({ length: total }, () => h('span', { class: 'mm-progress__seg' })));
    }
    [...e.segs.children].forEach((s, i) => {
      s.classList.toggle('is-done', i < done);
      s.classList.toggle('is-current', i === done && done < total);
    });
    for (const { key } of CLUE_META) e.clues.get(key)!.textContent = p.clues[key] ?? '—';
    if (p.itemName !== this.lastItem) {
      [...e.list.children].forEach((li) => pulse(li, 'is-new'));
      this.lastItem = p.itemName;
    }
    this.lastCount = p.progress;
    e.food.disabled = e.notFood.disabled = !!p.locked;
    e.feedback.textContent = p.feedback ?? '';
  }

  private choose(label: Label) {
    if (this.props.locked) return;
    pulse(label === 'food' ? this.els.food : this.els.notFood, 'mm-anim-bump');
    this.props.onLabel?.(label);
  }

  protected teardown() { window.removeEventListener('keydown', this.onKey); }
}
