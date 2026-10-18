import { UIComponent, h, esc } from '../../core/dom';
import { icon } from '../../icons/icons';
import type { KnnNeighbor, Label } from '../../core/types';

export interface TrickyItem {
  name: string;          // "Wrapped Candy"
  predicted: Label;      // what Munch guessed
  actual: Label;         // correct answer
  /** Optional nearest neighbours your KNN used for this prediction. */
  neighbors?: KnnNeighbor[];
}

export interface LearningSummaryProps {
  correct: number;
  total: number;
  /** The most instructive miss, or null when Munch got everything right. */
  tricky?: TrickyItem | null;
  /** K used by your KNN (shown in Learn More). */
  k?: number;
  /** Override Learn More body copy (plain strings, one per paragraph). */
  learnMore?: string[];
  showLearnMore?: boolean;   // default true
  defaultExpanded?: boolean;
  onToggleLearnMore?: (expanded: boolean) => void;
}

const LABEL_TEXT: Record<Label, string> = { food: 'Food', notFood: 'Not Food' };

/** Compact post-game recap of how Munch's KNN performed. */
export class LearningSummary extends UIComponent<LearningSummaryProps> {
  private expanded = false;
  private els!: { ring: HTMLElement; ringLabel: HTMLElement; head: HTMLElement; tricky: HTMLElement; more: HTMLElement; toggle: HTMLButtonElement; panel: HTMLElement };

  constructor(props: LearningSummaryProps) {
    super({ showLearnMore: true, ...props }, 'mm-ui mm-panel mm-learn');
    this.expanded = !!props.defaultExpanded;
  }

  protected build() {
    const ringLabel = h('span', { class: 'mm-ring__label' });
    const ring = h('div', { class: 'mm-ring', 'aria-hidden': 'true' }, ringLabel);
    const head = h('h3', { class: 'mm-display mm-learn__headline' });
    const tricky = h('div', { class: 'mm-learn__tricky' });
    const toggle = h('button', { class: 'mm-learn__toggle', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'mm-learn-panel' });
    const panel = h('div', { class: 'mm-learn__panel', id: 'mm-learn-panel' });
    toggle.addEventListener('click', () => {
      this.expanded = !this.expanded; this.render(); this.props.onToggleLearnMore?.(this.expanded);
    });
    const more = h('div', { class: 'mm-learn__more' }, toggle, panel);
    this.root.append(h('div', { class: 'mm-learn__top' }, ring, head), tricky, more);
    this.els = { ring, ringLabel, head, tricky, more, toggle, panel };
  }

  protected render() {
    const p = this.props, e = this.els;
    const ratio = p.total ? p.correct / p.total : 0;
    e.ring.style.setProperty('--p', ratio.toFixed(3));
    e.ringLabel.textContent = `${Math.round(ratio * 100)}%`;
    e.head.innerHTML = `MUNCH GOT <em>${esc(p.correct)} OUT OF ${esc(p.total)}</em> RIGHT!`;

    const t = p.tricky;
    e.tricky.hidden = !t;
    if (t) {
      e.tricky.innerHTML =
        `<span class="mm-learn__tricky-icon">${icon('brain')}</span><div>` +
        `<div class="mm-learn__tricky-kicker">Tricky item</div>` +
        `<div class="mm-learn__tricky-name">${esc(t.name)}</div>` +
        `<div class="mm-learn__tricky-why">Munch thought it was <b class="${t.predicted === 'food' ? 'is-food' : 'is-notfood'}">${LABEL_TEXT[t.predicted]}</b>. It is really <b class="${t.actual === 'food' ? 'is-food' : 'is-notfood'}">${LABEL_TEXT[t.actual]}</b>.</div></div>`;
    }

    e.more.hidden = !p.showLearnMore;
    e.toggle.setAttribute('aria-expanded', String(this.expanded));
    e.toggle.innerHTML = `<span>${this.expanded ? 'Show Less' : 'Learn More'}</span>${icon('chevron')}`;
    e.panel.hidden = !this.expanded;
    if (this.expanded) e.panel.innerHTML = this.panelHtml();
  }

  private panelHtml() {
    const p = this.props, t = p.tricky;
    const paras = p.learnMore ?? [
      `Munch uses <b>K-Nearest Neighbors</b>. It finds the ${p.k ? `<b>${esc(p.k)}</b> ` : ''}training items whose clues are most similar, then picks the label most of them share.`,
      t ? `<b>${esc(t.name)}</b> had clues closest to items you marked <b>${LABEL_TEXT[t.predicted]}</b>, so Munch guessed that. More varied training examples help Munch tell them apart.` : 'Every item Munch checked matched the label most of its closest examples had.',
      'Munch only learns in the Training Lab. During the challenge it never changes its mind about your examples.',
    ];
    const nb = t?.neighbors?.length
      ? `<ul class="mm-neighbors" aria-label="Closest training items">${t.neighbors.map((n) =>
        `<li class="mm-neighbor"><span class="mm-neighbor__tag mm-neighbor__tag--${n.class}">${LABEL_TEXT[n.class]}</span>${esc(n.label)}<span class="mm-neighbor__d">${n.distance.toFixed(2)}</span></li>`).join('')}</ul>` : '';
    // Custom learnMore strings are escaped; defaults contain trusted markup.
    return (p.learnMore ? paras.map((s) => `<p>${esc(s)}</p>`) : paras.map((s) => `<p>${s}</p>`)).join('') + nb;
  }
}
