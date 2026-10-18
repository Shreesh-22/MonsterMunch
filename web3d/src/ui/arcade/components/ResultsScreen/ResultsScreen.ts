import { UIComponent, h, countUp, esc } from '../../core/dom';
import { icon, type IconName } from '../../icons/icons';

export interface ResultsScreenProps {
  /** 'timesUp' → "TIME'S UP!", 'complete' → "CHALLENGE COMPLETE!" */
  variant: 'timesUp' | 'complete';
  points: number;
  correct: number;
  wrong: number;
  items: number;
  /** Override heading copy. */
  title?: string;
  /** Animate numbers counting up (default true). */
  animate?: boolean;
  playAgainLabel?: string;
  leaderboardLabel?: string;
  /** Icon for the secondary button (default trophy). */
  secondaryIcon?: IconName;
  /** Hide Play Again (e.g. results of an unfinished save). */
  hidePlayAgain?: boolean;
  /** Short line under the score, e.g. '0:42 left'. */
  note?: string;
  onPlayAgain?: () => void;
  onLeaderboard?: () => void;
}

/**
 * Arcade-style end screen. Exposes `slot` beneath the stats so a
 * LearningSummary (or anything else) can be mounted inside it.
 */
export class ResultsScreen extends UIComponent<ResultsScreenProps> {
  /** Mount a LearningSummary here: summary.mount(results.slot) */
  readonly slot = h('div', { class: 'mm-results__slot mm-anim-rise', style: 'animation-delay:1.1s' });
  private els!: { note: HTMLElement; title: HTMLElement; pts: HTMLElement; ok: HTMLElement; bad: HTMLElement; all: HTMLElement; again: HTMLButtonElement; lb: HTMLButtonElement };
  private shownKey = '';

  constructor(props: ResultsScreenProps) {
    super({ animate: true, ...props }, 'mm-ui mm-screen');
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
  }

  protected build() {
    const title = h('h1', { class: 'mm-display mm-results__title mm-anim-slam' });
    const pts = h('span', { class: 'mm-results__points' });
    const score = h('div', { class: 'mm-results__score mm-anim-pop', style: 'animation-delay:.35s' },
      pts, h('span', { class: 'mm-results__points-label' }, 'POINTS'));

    const note = h('p', { class: 'mm-chip mm-results__note mm-anim-rise', style: 'animation-delay:.55s' });
    const stat = (mod: string, ic: 'correct' | 'incorrect' | 'items', label: string, i: number) => {
      const v = h('span', { class: 'mm-stat__value' });
      const el = h('div', { class: `mm-stat mm-stat--${mod}`, style: `--i:${i + 5}` },
        h('span', { class: 'mm-stat__icon', html: icon(ic) }), v, h('span', { class: 'mm-stat__label' }, label));
      return { el, v };
    };
    const ok = stat('ok', 'correct', 'Correct', 0), bad = stat('bad', 'incorrect', 'Wrong', 1), all = stat('all', 'items', 'Items', 2);
    const stats = h('div', { class: 'mm-results__stats mm-stagger' }, ok.el, bad.el, all.el);

    const again = h('button', { class: 'mm-btn mm-btn--lg', type: 'button' });
    const lb = h('button', { class: 'mm-btn mm-btn--ghost mm-btn--lg', type: 'button' });
    again.addEventListener('click', () => this.props.onPlayAgain?.());
    lb.addEventListener('click', () => this.props.onLeaderboard?.());
    const actions = h('div', { class: 'mm-results__actions mm-anim-rise', style: 'animation-delay:1.25s' }, again, lb);

    again.dataset.action = 'play-again';
    this.root.append(h('div', { class: 'mm-results' }, title, score, note, stats, this.slot, actions));
    this.els = { note, title, pts, ok: ok.v, bad: bad.v, all: all.v, again, lb };
  }

  protected render() {
    const p = this.props, e = this.els;
    e.title.textContent = p.title ?? (p.variant === 'complete' ? 'CHALLENGE COMPLETE!' : "TIME'S UP!");
    e.title.classList.toggle('is-complete', p.variant === 'complete');
    e.again.innerHTML = `${icon('replay')}<span>${p.playAgainLabel ?? 'Play Again'}</span>`;
    e.lb.innerHTML = `${icon(p.secondaryIcon ?? 'trophy')}<span>${p.leaderboardLabel ?? 'Leaderboard'}</span>`;
    e.again.hidden = !!p.hidePlayAgain;
    e.note.hidden = !p.note; e.note.innerHTML = p.note ? `${icon('timer')}<span>${esc(p.note)}</span>` : '';
    this.root.setAttribute('aria-label', `${e.title.textContent} ${p.points} points`);

    const key = `${p.points}|${p.correct}|${p.wrong}|${p.items}`;
    if (key === this.shownKey) return;
    this.shownKey = key;
    if (p.animate) {
      e.pts.textContent = '0';
      setTimeout(() => countUp(e.pts, p.points, 1100), 450);
      [[e.ok, p.correct], [e.bad, p.wrong], [e.all, p.items]].forEach(([el, n], i) =>
        setTimeout(() => countUp(el as HTMLElement, n as number, 500), 650 + i * 90));
    } else {
      e.pts.textContent = p.points.toLocaleString();
      e.ok.textContent = String(p.correct); e.bad.textContent = String(p.wrong); e.all.textContent = String(p.items);
    }
  }
}
