import { UIComponent, h, esc } from '../../core/dom';
import { icon } from '../../icons/icons';
import type { LeaderboardEntry } from '../../core/types';

export interface LeaderboardProps {
  /** Entries from YOUR local leaderboard store. Sorted here by score desc unless `presorted`. */
  entries: LeaderboardEntry[];
  /** Highlights this entry's row. */
  currentPlayerId?: string | null;
  title?: string;          // default "THIS DEVICE'S LEADERBOARD"
  /** Max rows shown; the current player is always appended if outside the cut. */
  limit?: number;
  presorted?: boolean;
  total?:number;hasMore?:boolean;onLoadMore?:()=>void;
  emptyText?: string;
  /** Render as a full-screen overlay (true) or an inline panel (false). */
  asScreen?: boolean;
  closeLabel?: string;
  playAgainLabel?: string;
  onClose?: () => void;
  onPlayAgain?: () => void;
}

/** Game-style local leaderboard. */
export class Leaderboard extends UIComponent<LeaderboardProps> {
  private els!: { title: HTMLElement; list: HTMLElement; foot: HTMLElement; panel: HTMLElement; count:HTMLElement;table:HTMLElement };

  constructor(props: LeaderboardProps) {
    super({ limit: 10, asScreen: true, ...props }, 'mm-ui');
  }

  protected build() {
    const title = h('h2', { class: 'mm-display mm-lb__title' });
    const cols = h('div', { class: 'mm-lb__cols', 'aria-hidden': 'true' },
      h('span', {}, 'Rank'), h('span', {}, 'Player'), h('span', {}, 'Score'), h('span', {}, 'Correct'), h('span', {}, 'Items'));
    const list = h('ol', { class: 'mm-lb__list' });
    const foot = h('div', { class: 'mm-lb__foot' });
    const table=h('div',{class:'mm-lb__table',tabindex:'0',role:'region','aria-label':'Complete ranked leaderboard'},cols,list);
    const count=h('p',{class:'mm-lb__count','aria-live':'polite'});
    const panel = h('section', { class: 'mm-panel mm-lb mm-anim-pop', 'aria-labelledby': 'mm-lb-title' },
      h('div', { class: 'mm-lb__head' }, title), table, count, foot);
    title.id = 'mm-lb-title';
    this.root.append(panel);
    this.els = { title, list, foot, panel, count, table };
  }

  protected render() {
    const p = this.props, e = this.els, scrollTop=e.table.scrollTop;
    this.root.classList.add('mm-ui'); this.root.classList.toggle('mm-screen', !!p.asScreen);   // keep classes added by the host (e.g. mm-results__board)
    e.title.innerHTML = `${icon('trophy')}<span>${esc(p.title ?? "THIS DEVICE'S LEADERBOARD")}</span>`;

    const sorted = p.presorted ? [...p.entries] : [...p.entries].sort((a, b) => b.score - a.score || b.correct - a.correct);
    const ranked = sorted.map((en, i) => ({ en, rank: en.rank ?? i + 1 }));
    let rows = p.presorted ? ranked : ranked.slice(0, p.limit);
    const me = ranked.find((r) => r.en.id === p.currentPlayerId);
    if (me && !rows.includes(me)) rows = [...rows.slice(0, p.limit! - 1), me];

    if (!rows.length) {
      e.list.innerHTML = `<li class="mm-lb__empty">${esc(p.emptyText ?? 'No scores yet. Be the first!')}</li>`;
    } else {
      e.list.innerHTML = rows.map(({ en, rank }, i) => {
        const you = en.id === p.currentPlayerId;
        return `<li class="mm-lb__row${you ? ' is-you' : ''}" data-rank="${rank}" style="--i:${Math.min(i,12)}"${you ? ' aria-current="true"' : ''}>` +
          `<span class="mm-lb__rank">${rank}</span>` +
          `<span class="mm-lb__name" title="${esc(en.pseudonym)}"><span style="overflow:hidden;text-overflow:ellipsis">${esc(en.pseudonym)}</span>${you ? '<span class="mm-lb__you">YOU</span>' : ''}</span>` +
          `<span class="mm-lb__score">${esc(en.score.toLocaleString())}</span>` +
          `<span class="mm-lb__num" aria-label="${en.correct} correct">${esc(en.correct)}</span>` +
          `<span class="mm-lb__num" aria-label="${en.items} items">${esc(en.items)}</span></li>`;
      }).join('');
    }

    e.table.scrollTop=scrollTop;
    e.count.textContent=p.total===undefined?'':`Showing ${rows.length} of ${p.total} ranked players`;
    e.count.hidden=p.total===undefined;
    e.foot.replaceChildren();
    if(p.hasMore&&p.onLoadMore){const more=h('button',{class:'mm-btn mm-btn--ghost mm-btn--sm mm-lb__load',type:'button'},'Load more players');more.addEventListener('click',()=>{more.disabled=true;p.onLoadMore?.();});e.foot.append(more);}
    if (p.onPlayAgain) {
      const b = h('button', { class: 'mm-btn', type: 'button', html: `${icon('replay')}<span>${esc(p.playAgainLabel ?? 'Play Again')}</span>` });
      b.addEventListener('click', () => p.onPlayAgain?.());
      e.foot.append(b);
    }
    if (p.onClose) {
      const b = h('button', { class: 'mm-btn mm-btn--ghost', type: 'button', html: `${icon('close')}<span>${esc(p.closeLabel ?? 'Close')}</span>` });
      b.addEventListener('click', () => p.onClose?.());
      e.foot.append(b);
    }
    e.foot.hidden = !e.foot.childElementCount;
  }
}
