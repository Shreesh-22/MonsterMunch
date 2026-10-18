import type { ItemCatalog } from './ItemCatalog';
import type { EncoderState, KNNPrediction } from './KNN';
import type { ItemRecord, StudentLabel } from './types';
import { compareClues, type ClueGroup } from './ClueSimilarity';
import { icon as arcadeIcon, type IconName } from '../ui/arcade/icons/icons';

/**
 * The slow, "one idea at a time" presentation used ONLY for the first tutorial (practice) decision and its replays.
 *
 * Each stage: the bubble's content is cleared → a big centred "STEP n / WORD / one line" title is held → the title
 * moves up into a compact header → the stage's REAL content appears piece by piece → a short observation pause.
 * Everything comes from the real prediction, the student's real training examples and the model's real encoder:
 * the item's actual clues, the examples with the labels the student chose, the actual three nearest neighbours,
 * their actual per-clue similarity, the actual votes and the actual decision. Timing is in game seconds.
 */
export interface TutorialData {
  /** The student's own training examples (from the saved model), in the order they were taught. */
  examples: readonly { itemId: string; studentLabel: StudentLabel; order: number }[];
  /** The model's encoder, used only to explain the real distance clue by clue. */
  encoder: EncoderState;
}
export type TutorialStage = 'observe' | 'remember' | 'compare' | 'vote' | 'decide';
export type TutorialPhase = 'clear' | 'title' | 'rise' | 'content';

/** Seconds per stage: clear + title hold + rise + content (reveals and observation). Total ≈ 19.5 s (+0.3 s exit). */
export const TUTORIAL_TIMING = {
  clear: 0.25, title: 1.7, rise: 0.45,
  content: { observe: 1.6, remember: 1.7, compare: 1.7, vote: 1.5, decide: 1.0 } as Record<TutorialStage, number>,
  exit: 0.3,
} as const;
export const tutorialStageSeconds = (s: TutorialStage) => TUTORIAL_TIMING.clear + TUTORIAL_TIMING.title + TUTORIAL_TIMING.rise + TUTORIAL_TIMING.content[s];
export const tutorialTotal = (withExit = true) => (['observe', 'remember', 'compare', 'vote', 'decide'] as TutorialStage[]).reduce((a, s) => a + tutorialStageSeconds(s), 0) + (withExit ? TUTORIAL_TIMING.exit : 0);

export const TUTORIAL_TITLES: Record<TutorialStage, { word: string; line: string; icon: IconName }> = {
  observe: { word: 'LOOK', line: 'Munch looks at the new item!', icon: 'eye' },
  remember: { word: 'REMEMBER', line: 'Munch remembers what you taught him!', icon: 'brain' },
  compare: { word: 'COMPARE', line: 'Munch finds the closest matches!', icon: 'compare' },
  vote: { word: 'VOTE', line: 'Each close match gets one vote!', icon: 'vote' },
  decide: { word: 'DECIDE', line: 'Munch makes his prediction!', icon: 'decide' },
};

const CLUES: { key: ClueGroup; icon: IconName; name: string }[] = [
  { key: 'smell', icon: 'smell', name: 'Smell' }, { key: 'texture', icon: 'texture', name: 'Texture' }, { key: 'softness', icon: 'firmness', name: 'Soft or hard' },
  { key: 'color', icon: 'color', name: 'Color' }, { key: 'shape', icon: 'shape', name: 'Shape' }, { key: 'size', icon: 'size', name: 'Size' },
];
const SIMILAR_WORD: Record<ClueGroup, string> = { smell: 'smell', texture: 'texture', softness: 'softness', color: 'color', shape: 'shape', size: 'size' };
const labelText = (l: StudentLabel) => (l === 'food' ? 'Food' : 'Not Food');
const cls = (l: StudentLabel) => (l === 'food' ? 'food' : 'nonfood');
const thumbUrl = (id: string) => `assets/items/thumbs/${encodeURIComponent(id)}.webp`;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (className) e.className = className; if (text) e.textContent = text; return e;
}
function thumb(catalog: ItemCatalog, id: string, size: 'lg' | 'md' | 'sm'): HTMLElement {
  const w = el('span', `kbt-thumb kbt-thumb--${size}`); const img = el('img'); img.alt = ''; img.decoding = 'async'; img.draggable = false; img.src = thumbUrl(id);
  img.addEventListener('error', () => { img.remove(); w.append(el('span', 'kbt-thumb__fallback', (catalog.get(id)?.displayName ?? id).slice(0, 1).toUpperCase())); }, { once: true });
  w.append(img); return w;
}
function chip(l: StudentLabel): HTMLElement { const c = el('span', `kbt-chip kbt-chip--${cls(l)}`); c.innerHTML = arcadeIcon(l === 'food' ? 'food' : 'notFood'); c.append(el('span', '', labelText(l))); return c; }
const cm = (r: ItemRecord) => ['width', 'height', 'depth'].map((k) => Math.max(1, Math.round((r.dimensionsM as Record<string, number>)[k] * 100))).join(' × ') + ' cm';

/** One scheduled reveal inside a stage's content time. */
export interface Reveal { at: number; run: () => void }
export interface StageBuild { nodes: HTMLElement[]; reveals: Reveal[]; /** Votes counted on screen (VOTE stage), for the consistency check. */ counts?: Record<StudentLabel, number> }

const show = (e: HTMLElement) => () => e.classList.add('is-in');

/** Build one stage's DOM (all pieces hidden) and its reveal schedule. Nothing is invented. */
export function buildStage(stage: TutorialStage, catalog: ItemCatalog, item: ItemRecord, p: KNNPrediction, data: TutorialData, linkHost: { draw(from: HTMLElement, to: HTMLElement, level: number): void; neighbor?(i: number): void; vote?(i: number): void }): StageBuild {
  const reveals: Reveal[] = []; const nodes: HTMLElement[] = [];
  if (stage === 'observe') {
    const head = el('div', 'kbt-look__item kbt-r'); head.append(thumb(catalog, item.id, 'lg'), el('span', 'kbt-look__name', item.displayName));
    const list = el('ul', 'kbt-look__clues'); list.setAttribute('aria-label', `The clues Munch uses for ${item.displayName}`);
    CLUES.forEach((c, i) => {
      const li = el('li', 'kbt-clue kbt-r'); li.dataset.clue = c.key;
      li.innerHTML = `<span class="kbt-clue__icon">${arcadeIcon(c.icon)}</span>`;
      li.append(el('span', 'kbt-clue__name', c.name), el('span', 'kbt-clue__value', c.key === 'size' ? cm(item) : item.features[c.key as keyof ItemRecord['features']]));
      list.append(li); reveals.push({ at: 0.35 + 0.18 * i, run: show(li) });
    });
    nodes.push(head, list); reveals.unshift({ at: 0, run: show(head) });
  } else if (stage === 'remember') {
    const cap = el('p', 'kbt-cap kbt-r', 'The examples YOU taught Munch:');
    const grid = el('ol', 'kbt-examples'); grid.setAttribute('aria-label', 'Your training examples and the labels you chose');
    const ex = [...data.examples].sort((a, b) => a.order - b.order);
    const step = Math.min(0.11, 1.0 / Math.max(1, ex.length));
    ex.forEach((e, i) => {
      const li = el('li', `kbt-ex kbt-ex--${cls(e.studentLabel)} kbt-r`); li.dataset.itemId = e.itemId; li.dataset.label = e.studentLabel;
      li.append(thumb(catalog, e.itemId, 'sm'), chip(e.studentLabel)); li.title = catalog.get(e.itemId)?.displayName ?? e.itemId;
      grid.append(li); reveals.push({ at: 0.15 + step * i, run: show(li) });
    });
    const note = el('p', 'kbt-note kbt-r', 'Munch only knows the labels you chose.');
    nodes.push(cap, grid, note); reveals.unshift({ at: 0, run: show(cap) });
    reveals.push({ at: 0.15 + step * ex.length + 0.15, run: () => { note.classList.add('is-in'); grid.classList.add('is-linked'); } });
  } else if (stage === 'compare') {
    const cur = el('div', 'kbt-cmp__item kbt-r'); cur.append(thumb(catalog, item.id, 'md'), el('span', 'kbt-cmp__name', item.displayName));
    const row = el('ol', 'kbt-cmp__neighbors'); row.setAttribute('aria-label', `The ${p.neighbors.length} closest examples`);
    p.neighbors.forEach((n, i) => {
      const rec = catalog.get(n.itemId); const c = compareClues(data.encoder, p.vector, n.vector, item.features, rec?.features);
      const li = el('li', `kbt-nb kbt-nb--${cls(n.studentLabel)} kbt-r`); li.dataset.itemId = n.itemId; li.dataset.distance = String(n.distance);
      li.dataset.similar = c.top.map((t) => t.group).join(' ');
      const tag = c.top[0] ? `Similar ${SIMILAR_WORD[c.top[0].group]}` : 'Closest overall';
      li.append(el('span', 'kbt-nb__rank', String(i + 1)), thumb(catalog, n.itemId, 'sm'), el('span', 'kbt-nb__name', rec?.displayName ?? n.itemId), chip(n.studentLabel), el('span', `kbt-nb__tag${c.top[0] ? '' : ' is-overall'}`, tag));
      row.append(li);
      reveals.push({ at: 0.25 + 0.4 * i, run: () => { li.classList.add('is-in'); linkHost.draw(cur, li, i); linkHost.neighbor?.(i); } });
    });
    nodes.push(cur, row); reveals.unshift({ at: 0, run: show(cur) });
  } else if (stage === 'vote') {
    const row = el('ol', 'kbt-vote__neighbors');
    const ballot = el('div', 'kbt-ballot kbt-r');
    const tally = (l: StudentLabel) => { const t = el('div', `kbt-tally kbt-tally--${cls(l)}`); t.dataset.label = l; t.innerHTML = arcadeIcon(l === 'food' ? 'food' : 'notFood'); t.append(el('span', 'kbt-tally__name', labelText(l)), el('b', 'kbt-tally__count', '0')); return t; };
    const tf = tally('food'), tn = tally('non-food'); ballot.append(tf, el('span', 'kbt-vs', 'vs'), tn);
    const counts: Record<StudentLabel, number> = { food: 0, 'non-food': 0 };
    const lis = p.neighbors.map((n, i) => {
      const li = el('li', `kbt-nb kbt-nb--${cls(n.studentLabel)} kbt-r`); li.dataset.itemId = n.itemId; li.dataset.label = n.studentLabel;
      li.append(el('span', 'kbt-nb__rank', String(i + 1)), thumb(catalog, n.itemId, 'sm'), chip(n.studentLabel)); row.append(li); return li;
    });
    nodes.push(row, ballot);
    reveals.push({ at: 0, run: () => { lis.forEach((l) => l.classList.add('is-in')); ballot.classList.add('is-in'); } });
    p.neighbors.forEach((n, i) => reveals.push({ at: 0.2 + 0.4 * i, run: () => {
      lis.forEach((l) => l.classList.remove('is-voting')); lis[i].classList.add('is-voting', 'has-voted'); linkHost.vote?.(i);
      counts[n.studentLabel]++; const t = n.studentLabel === 'food' ? tf : tn;
      t.querySelector('.kbt-tally__count')!.textContent = String(counts[n.studentLabel]); t.classList.remove('is-bump'); void t.offsetWidth; t.classList.add('is-bump');
    } }));
    reveals.push({ at: 0.2 + 0.4 * p.neighbors.length, run: () => lis.forEach((l) => l.classList.remove('is-voting')) });
    return { nodes, reveals, counts };
  } else {
    const ballot = el('div', 'kbt-ballot kbt-ballot--final kbt-r');
    const tally = (l: StudentLabel) => { const t = el('div', `kbt-tally kbt-tally--${cls(l)}`); t.dataset.label = l; t.innerHTML = arcadeIcon(l === 'food' ? 'food' : 'notFood'); t.append(el('span', 'kbt-tally__name', labelText(l)), el('b', 'kbt-tally__count', String(p.votes[l]))); return t; };
    const tf = tally('food'), tn = tally('non-food'); ballot.append(tf, el('span', 'kbt-vs', p.tied ? '=' : 'vs'), tn);
    const result = el('div', `kbt-result kbt-result--${cls(p.predictedLabel)} kbt-r`);
    result.append(el('span', 'kbt-result__lead', 'Munch says:'), el('b', 'kbt-result__label', `${labelText(p.predictedLabel).toUpperCase()}!`));
    if (p.tied) result.append(el('span', 'kbt-result__tie', 'A tie, so Munch followed the closest example.'));
    nodes.push(ballot, result);
    reveals.push({ at: 0, run: show(ballot) }, { at: 0.25, run: () => (p.predictedLabel === 'food' ? tf : tn).classList.add('is-winner') }, { at: 0.45, run: show(result) });
  }
  return { nodes, reveals };
}
