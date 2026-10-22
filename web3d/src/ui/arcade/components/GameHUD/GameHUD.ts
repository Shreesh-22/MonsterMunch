import { UIComponent, h, esc, formatTime, pulse } from '../../core/dom';
import { icon } from '../../icons/icons';

export type MinimapCorner = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';

export interface GameHUDProps {
  /** Remaining time in ms — read from YOUR timer engine every frame or tick. */
  timeRemainingMs: number;
  /** Full challenge duration in ms (default 300 000 = the game's 5:00 challenge). */
  totalTimeMs?: number;
  score: number;
  correct: number;
  wrong: number;
  /** Where the existing minimap lives. The HUD keeps that corner empty. */
  minimapCorner?: MinimapCorner;
  /** Thresholds for timer colour states (ms). */
  lowTimeMs?: number;
  criticalTimeMs?: number;
  paused?: boolean;
  /** Small note under the time, e.g. 'Paused' while the challenge clock is stopped (Warm Arcade integration). */
  timerNote?: string;
  onHelp?: () => void;
  onPause?: () => void;
  onResume?: () => void;
  onSettings?: () => void;
}

/** Compact, colourful gameplay HUD layered over the Three.js canvas. */
export class GameHUD extends UIComponent<GameHUDProps> {
  private els!: {
    time: HTMLElement; timer: HTMLElement; fill: HTMLElement; note: HTMLElement; score: HTMLElement; scoreWrap: HTMLElement; delta: HTMLElement;
    ok: HTMLElement; bad: HTMLElement; okWrap: HTMLElement; badWrap: HTMLElement; pause: HTMLButtonElement; overlay: HTMLElement;
  };
  private prev = { score: 0, correct: 0, wrong: 0 };
  private verdictEl?: HTMLElement;

  constructor(props: GameHUDProps) {
    super({ totalTimeMs: 300_000, minimapCorner: 'top-right', lowTimeMs: 30_000, criticalTimeMs: 10_000, ...props }, 'mm-ui mm-hud');
    this.prev = { score: props.score, correct: props.correct, wrong: props.wrong };
  }

  protected build() {
    const time = h('span', { class: 'mm-pill__value', 'aria-hidden': 'true' });
    const fill = h('div', { class: 'mm-timer__fill' });
    const note = h('span', { class: 'mm-timer__note', 'aria-hidden': 'true' });
    const timer = h('div', { class: 'mm-pill mm-timer', role: 'timer' },
      h('span', { class: 'mm-pill__icon', html: icon('timer') }), time, note, h('div', { class: 'mm-timer__bar' }, fill));

    const score = h('span', { class: 'mm-pill__value' });
    const delta = h('span', { class: 'mm-score__delta', 'aria-hidden': 'true' });
    const scoreWrap = h('div', { class: 'mm-pill mm-score', 'aria-live': 'polite' },
      h('span', { class: 'mm-pill__icon', html: icon('points') }),
      h('div', { class: 'mm-pill__stack' }, h('span', { class: 'mm-pill__label' }, 'Points'), score), delta);

    const ok = h('span', { class: 'mm-pill__value' });
    const bad = h('span', { class: 'mm-pill__value' });
    const okWrap = h('div', { class: 'mm-tally__item mm-tally__item--ok', title: 'Correct', html: icon('correct') }, ok);
    const badWrap = h('div', { class: 'mm-tally__item mm-tally__item--bad', title: 'Wrong', html: icon('incorrect') }, bad);
    const tally = h('div', { class: 'mm-pill mm-tally', role: 'status' }, okWrap, badWrap);

    const btn = (name: 'help' | 'pause' | 'settings', label: string, fn: () => void) => {
      const b = h('button', { class: 'mm-icon-btn', type: 'button', 'aria-label': label, title: label, html: icon(name) });
      b.addEventListener('click', fn);
      return b;
    };
    const pause = btn('pause', 'Pause', () => (this.props.paused ? this.props.onResume?.() : this.props.onPause?.()));
    const controls = h('div', { class: 'mm-hud__controls' },
      btn('help', 'Help', () => this.props.onHelp?.()), pause, btn('settings', 'Settings', () => this.props.onSettings?.()));

    const resume = h('button', { class: 'mm-btn mm-btn--teal mm-btn--lg', type: 'button', html: `${icon('play')}<span>Resume</span>` });
    resume.addEventListener('click', () => this.props.onResume?.());
    const overlay = h('div', { class: 'mm-hud-pause', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Paused' },
      h('div', { class: 'mm-panel mm-anim-pop' }, h('h2', { class: 'mm-display' }, 'Paused'), resume));

    this.root.append(h('div', { class: 'mm-hud__left' }, scoreWrap, tally), h('div', { class: 'mm-hud__center' }, timer), controls, overlay);
    this.els = { time, timer, fill, note, score, scoreWrap, delta, ok, bad, okWrap, badWrap, pause, overlay };
  }

  protected render() {
    const p = this.props, e = this.els;
    this.root.dataset.minimap = p.minimapCorner!;
    const t = Math.max(0, p.timeRemainingMs);
    const txt = formatTime(t);
    const note = p.timerNote ?? '';
    if (e.time.textContent !== txt || e.note.textContent !== note) { e.time.textContent = txt; e.note.textContent = note; e.timer.setAttribute('aria-label', `${txt} remaining${note ? `, ${note.toLowerCase()}` : ''}`); }
    e.timer.classList.toggle('is-paused', !!note);
    e.fill.style.transform = `scaleX(${Math.min(1, t / p.totalTimeMs!)})`;
    e.timer.classList.toggle('is-low', t <= p.lowTimeMs! && t > p.criticalTimeMs!);
    e.timer.classList.toggle('is-critical', t <= p.criticalTimeMs! && t > 0);

    if (p.score !== this.prev.score) {
      const d = p.score - this.prev.score;
      e.delta.textContent = d > 0 ? `+${d}` : `${d}`;
      pulse(e.delta, 'is-on'); pulse(e.scoreWrap, 'is-bump');
    }
    if (p.correct !== this.prev.correct) pulse(e.okWrap, 'is-bump');
    if (p.wrong !== this.prev.wrong) pulse(e.badWrap, 'is-bump');
    e.score.textContent = p.score.toLocaleString();
    e.ok.textContent = String(p.correct);
    e.bad.textContent = String(p.wrong);
    this.prev = { score: p.score, correct: p.correct, wrong: p.wrong };

    e.overlay.hidden = !p.paused;
    e.pause.innerHTML = icon(p.paused ? 'play' : 'pause');
    e.pause.setAttribute('aria-label', p.paused ? 'Resume' : 'Pause');
  }

  /**
   * Big centre "CORRECT!" / "WRONG" badge after Munch's KNN prediction is judged.
   * Call from your scoring callback; does not change any state.
   */
  showVerdict(result: 'correct' | 'incorrect', opts: { points?: number; label?: string; durationMs?: number } = {}) {
    this.verdictEl?.remove();
    const label = opts.label ?? (result === 'correct' ? 'Correct!' : 'Wrong');
    const pts = opts.points ? `<span class="mm-verdict__pts">${opts.points > 0 ? '+' : ''}${esc(opts.points)}</span>` : '';
    const el = h('div', { class: `mm-verdict mm-verdict--${result}`, role: 'status', html: `${icon(result)}<span>${esc(label)}</span>${pts}` });
    this.root.append(el);
    this.verdictEl = el;
    setTimeout(() => el.remove(), opts.durationMs ?? 1300);
  }
}
