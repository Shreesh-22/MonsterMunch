import { emitAudio } from '../audio/events';
import type { ItemCatalog } from './ItemCatalog';
import type { ItemRecord, StudentLabel } from './types';
import { FEATURE_KEYS } from './types';
import { categoryTokens, type EncoderState, type KNNPrediction } from './KNN';
import { compareClues, CLUE_GROUPS, type ClueGroup } from './ClueSimilarity';
import type { PredictionRecord } from './PredictionResults';
import { predictionResults } from './PredictionResults';
import { itemThumbUrl } from './KnnThoughtBubble';
import { icon, type IconName } from '../ui/arcade/icons/icons';

const label = (value: string) => value === 'food' ? 'Food' : 'Not Food';
const cls = (value: string) => value === 'food' ? 'food' : 'nonfood';
function text(tag: string, value: string, className = ''): HTMLElement { const el = document.createElement(tag); el.textContent = value; el.className = className; return el; }
/** Same icons and colours as the Training Lab clue rows, so the clues the student read there are recognisable here. */
const CLUE_ICON: Record<string, { icon: IconName; name: string }> = {
  smell: { icon: 'smell', name: 'Smell' }, texture: { icon: 'texture', name: 'Texture' }, softness: { icon: 'firmness', name: 'Soft or Hard' },
  color: { icon: 'color', name: 'Color' }, shape: { icon: 'shape', name: 'Shape' },
};
function thumb(id: string, name: string, size: 'lg' | 'sm'): HTMLElement {
  const wrap = text('span', '', `mmc-ps-thumb mmc-ps-thumb--${size}`);
  const img = document.createElement('img'); img.alt = ''; img.decoding = 'async'; img.draggable = false; img.src = itemThumbUrl(id);
  img.addEventListener('error', () => { img.remove(); wrap.append(text('span', name.slice(0, 1).toUpperCase(), 'mmc-ps-thumb__fallback')); }, { once: true });
  wrap.append(img); return wrap;
}
function chip(l: StudentLabel): HTMLElement {
  const c = text('span', '', `mmc-ps-chip mmc-ps-chip--${cls(l)}`); c.innerHTML = icon(l === 'food' ? 'food' : 'notFood'); c.append(text('span', label(l))); return c;
}
const cm = (r?: ItemRecord) => r ? `${Object.values(r.dimensionsM).map(x => Math.max(1, Math.round(x * 100))).join('×')} cm` : '—';

/**
 * After a decision: a visual-first summary readable in ~3 seconds (item, MUNCH SAYS, the three real nearest
 * examples with the student's own labels, the real vote, one sentence, right/wrong), plus "See why", which expands
 * the full detail: names, labels, real distances, votes, the actual label, and which clue words each example
 * really shares with the item (shared words are exactly what brings two examples closer in Munch's encoding).
 * Nothing is recomputed: everything comes from the saved prediction record.
 */
export interface PredictionViewOptions {
  /** The model's encoder: lets "See the clues" break the real distance down by clue. Without it that view is not offered. */
  encoder?: EncoderState;
  /** The panel's buttons only REQUEST a change; the encounter system decides (so buttons, Space and the countdown agree). */
  onSeeClues?: () => void;
  onBack?: () => void;
  onContinue?: () => void;
  /** View to open in (default 'decision'). */
  view?: 'decision' | 'clues';
}
/** Lets the encounter system switch views and drive the clue view's Continue countdown. */
export interface PredictionPanelControl {
  show(view: 'decision' | 'clues'): void;
  /** Seconds before Continue unlocks (> 0: "Continue in N", disabled; 0: "Continue →"). */
  setLock(secondsLeft: number): void;
  readonly hasClues: boolean;
}
export function renderPrediction(host: HTMLElement, catalog: ItemCatalog, item: ItemRecord, prediction: KNNPrediction, outcome?: PredictionRecord, onReplay?: () => void, opts: PredictionViewOptions = {}): PredictionPanelControl {
  host.replaceChildren(); host.hidden = false; host.classList.add('mmc-ps'); host.classList.remove('is-expanded', 'is-clues'); host.dataset.view = 'decision';
  host.tabIndex = -1;
  const summary = text('div', '', 'mmc-ps__summary');
  const p = prediction, said = label(p.predictedLabel);
  const top = text('div', '', 'mmc-ps__top');
  top.append(thumb(item.id, item.displayName, 'lg'), text('span', item.displayName, 'mmc-ps__name'));
  const says = text('h3', '', `mmc-ps__says mmc-ps__says--${cls(p.predictedLabel)}`);
  says.append(text('span', 'MUNCH SAYS:', 'mmc-ps__says-lead'), text('span', `${said.toUpperCase()}!`, 'mmc-ps__says-label'));
  summary.append(top, says);
  if (outcome) {
    const truth = outcome.groundTruthLabel === 'food' ? 'food' : 'non-food';
    const res = text('p', outcome.correct ? 'Munch got it right!' : `Munch guessed ${said}, but this is ${label(truth)}.`, `mmc-ps__result ${outcome.correct ? 'is-right' : 'is-wrong'}`);
    res.insertAdjacentHTML('afterbegin', icon(outcome.correct ? 'correct' : 'incorrect'));
    res.setAttribute('role', 'status'); summary.append(res);
  }
  // the real nearest examples, closest first, with the student's own labels
  const row = text('ol', '', 'mmc-ps__neighbors'); row.setAttribute('aria-label', `The ${p.neighbors.length} closest examples you taught`);
  for (const n of p.neighbors) {
    const name = catalog.get(n.itemId)?.displayName ?? n.itemId;
    const li = text('li', '', `mmc-ps__neighbor mmc-ps__neighbor--${cls(n.studentLabel)}`); li.dataset.itemId = n.itemId; li.dataset.label = n.studentLabel;
    li.append(thumb(n.itemId, name, 'sm'), chip(n.studentLabel)); li.setAttribute('aria-label', `${name}: you taught ${label(n.studentLabel)}`); li.title = name;
    row.append(li);
  }
  summary.append(row);
  const f = p.votes.food, nf = p.votes['non-food'];
  const vote = text('p', '', 'mmc-ps__vote'); vote.setAttribute('aria-label', `Votes: Food ${f}, Not Food ${nf}`);
  vote.append(text('b', String(f), 'mmc-ps__vote-n mmc-ps__vote-n--food'), text('span', 'vs', 'mmc-ps__vote-vs'), text('b', String(nf), 'mmc-ps__vote-n mmc-ps__vote-n--nonfood'));
  summary.append(vote, text('p', p.tied ? `It’s a tie, so Munch followed the closest example: ${said.toUpperCase()}!` : `Most examples say ${said.toUpperCase()}!`, 'mmc-ps__why'));

  // ---- See why: the detailed explanation (same data as before, nothing recalculated)
  const details = text('div', '', 'mmc-ps__details'); details.id = `mmc-ps-details-${Math.random().toString(36).slice(2, 8)}`; details.hidden = true;
  details.append(text('span', p.neighbors.some(n => n.itemId === item.id) ? 'An example you taught Munch before' : 'New item — not used in training', 'mmc-eyebrow'));
  details.append(text('p', p.explanation, 'mmc-ps__explanation'));
  details.append(text('h4', `${p.effectiveK} nearest training examples`));
  const list = document.createElement('ol'); list.className = 'mmc-ps__list';
  for (const n of p.neighbors) list.append(text('li', `${catalog.get(n.itemId)?.displayName ?? n.itemId} — you labeled ${label(n.studentLabel)} · distance ${n.distance.toFixed(3)}`));
  details.append(list, text('p', `Votes: Food ${f} · Not Food ${nf}. Smaller distances mean more similar clues. Size is normalized using your training examples.`));
  if (outcome) details.append(text('p', `This item is really ${label(outcome.groundTruthLabel === 'food' ? 'food' : 'non-food')}.${outcome.animationCompleted ? '' : ' The reaction was interrupted.'}`, 'mmc-knn-outcome'));
  // which clue words each example really shares with this item (only the encoder's own tokens)
  details.append(text('h4', 'Clues they share'));
  const table = document.createElement('table'); table.className = 'mmc-ps__clues';
  const head = document.createElement('tr'); head.append(text('th', 'Clue'));
  for (const n of p.neighbors) head.append(text('th', catalog.get(n.itemId)?.displayName ?? n.itemId));
  table.append(head);
  for (const key of FEATURE_KEYS) {
    const tr = document.createElement('tr'); tr.dataset.clue = key;
    const th = text('th', '', `mmc-ps__clue mmc-ps__clue--${key}`); th.innerHTML = `<span class="mmc-ps__clue-icon">${icon(CLUE_ICON[key].icon)}</span>`; th.append(text('span', CLUE_ICON[key].name));
    th.title = item.features[key]; tr.append(th);
    const mine = categoryTokens(item.features[key]);
    for (const n of p.neighbors) {
      const theirs = categoryTokens(catalog.get(n.itemId)?.features[key] ?? '');
      const shared = mine.filter(t => theirs.includes(t));
      tr.append(text('td', shared.length ? shared.join(', ') : '—', shared.length ? 'is-shared' : ''));
    }
    table.append(tr);
  }
  const sizeRow = document.createElement('tr'); sizeRow.dataset.clue = 'size';
  const sth = text('th', '', 'mmc-ps__clue mmc-ps__clue--size'); sth.innerHTML = `<span class="mmc-ps__clue-icon">${icon('size')}</span>`; sth.append(text('span', 'Size'));
  sizeRow.append(sth); for (const n of p.neighbors) sizeRow.append(text('td', cm(catalog.get(n.itemId))));
  table.append(sizeRow);
  details.append(table, text('p', `${item.displayName}: ${FEATURE_KEYS.map(k => item.features[k]).join(' · ')} · ${cm(item)}. Shared clue words and a similar size make an example closer.`, 'mmc-ps__note'));

  const actions = text('div', '', 'mmc-ps__actions');
  const clues = opts.encoder ? clueView(catalog, item, p, opts.encoder) : null;
  if (clues) {
    const next = document.createElement('button'); next.type = 'button'; next.className = 'mmc-btn mmc-btn--primary mmc-btn--sm mmc-ps__next';
    next.innerHTML = '<span>See the clues</span><kbd class="mmc-kbd">Space</kbd>'; next.setAttribute('aria-controls', clues.root.id);
    next.addEventListener('click', () => opts.onSeeClues?.());
    actions.append(next);
  }
  if (onReplay) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'mmc-btn mmc-btn--secondary mmc-btn--sm mmc-knn-replay';
    b.innerHTML = icon('replay'); b.append(text('span', 'Replay')); b.title = 'Watch the same decision again (R). Nothing is recalculated or re-scored.';
    b.setAttribute('aria-label', 'Replay Munch’s thinking'); b.addEventListener('click', onReplay); actions.append(b);
  }
  const why = document.createElement('button'); why.type = 'button'; why.className = 'mmc-btn mmc-btn--ghost mmc-btn--sm mmc-ps__see-why';
  why.textContent = 'See why'; why.setAttribute('aria-expanded', 'false'); why.setAttribute('aria-controls', details.id);
  why.addEventListener('click', () => { details.hidden = !details.hidden; why.setAttribute('aria-expanded', String(!details.hidden)); why.textContent = details.hidden ? 'See why' : 'Hide details'; host.classList.toggle('is-expanded', !details.hidden); });
  actions.append(why);
  summary.append(actions, details);
  host.append(summary);
  if (clues) {
    clues.back.addEventListener('click', () => opts.onBack?.());
    clues.cont.addEventListener('click', () => { if (!clues.cont.disabled) { emitAudio({ type: 'clue-continue' }); opts.onContinue?.(); } });
    host.append(clues.root);
  }
  const control: PredictionPanelControl = {
    hasClues: !!clues,
    show(view) {
      const had = host.contains(document.activeElement);
      if (view === 'clues' && host.dataset.view !== 'clues') emitAudio({ type: 'clue-open' });
      host.dataset.view = view; host.classList.toggle('is-clues', view === 'clues');
      summary.hidden = view !== 'decision'; if (clues) clues.root.hidden = view !== 'clues';
      // keep keyboard focus inside the panel (on the panel itself, so Space keeps meaning "the next step"), never steal it
      if (had) host.focus({ preventScroll: true });
    },
    setLock(left) {
      if (!clues) return; const c = clues.cont; const n = Math.max(0, Math.ceil(left - 1e-6));
      c.disabled = n > 0; c.setAttribute('aria-disabled', String(n > 0)); c.dataset.lock = String(n);
      c.innerHTML = n > 0 ? `<span>Continue in ${n}…</span>` : '<span>Continue</span> <span aria-hidden="true">→</span><kbd class="mmc-kbd">Space</kbd>';
    },
  };
  control.show(opts.view ?? 'decision');
  return control;
}

const GROUP_INFO: Record<ClueGroup, { icon: IconName; name: string; similar: string }> = {
  smell: { icon: 'smell', name: 'Smell', similar: 'Similar smell' }, texture: { icon: 'texture', name: 'Texture', similar: 'Similar texture' },
  softness: { icon: 'firmness', name: 'Soft or Hard', similar: 'Similar softness' }, color: { icon: 'color', name: 'Color', similar: 'Similar color' },
  shape: { icon: 'shape', name: 'Shape', similar: 'Similar shape' }, size: { icon: 'size', name: 'Size', similar: 'Similar size' },
};
/** View 2, "Why these examples?": for each real neighbour, the clues whose encoded values really are close
 *  (see ClueSimilarity) plus six small bars, one per clue group. No claim without the numbers behind it. */
function clueView(catalog: ItemCatalog, item: ItemRecord, p: KNNPrediction, encoder: EncoderState): { root: HTMLElement; back: HTMLButtonElement; cont: HTMLButtonElement } | null {
  let rows;
  try { rows = p.neighbors.map((n) => ({ n, c: compareClues(encoder, p.vector, n.vector, item.features, catalog.get(n.itemId)?.features) })); }
  catch { return null; }   // vectors from another encoding: don't guess
  const root = text('section', '', 'mmc-ps__cluesview'); root.id = `mmc-ps-clues-${Math.random().toString(36).slice(2, 8)}`; root.hidden = true;
  root.setAttribute('aria-label', 'Why these examples?');
  root.append(text('h3', 'WHY THESE EXAMPLES?', 'mmc-ps__cv-title'));
  const cur = text('p', '', 'mmc-ps__cv-current'); cur.append(text('span', 'Current item:', 'mmc-ps__cv-lead'), text('b', item.displayName)); root.append(cur);
  const list = text('ol', '', 'mmc-ps__cv-list');
  rows.forEach(({ n, c }, i) => {
    const rec = catalog.get(n.itemId); const name = rec?.displayName ?? n.itemId;
    const li = text('li', '', `mmc-ps__cv-ex mmc-ps__cv-ex--${cls(n.studentLabel)}`); li.dataset.itemId = n.itemId;
    li.dataset.similar = c.top.map((t) => t.group).join(' ');
    const head = text('div', '', 'mmc-ps__cv-head'); head.append(text('span', String(i + 1), 'mmc-ps__cv-rank'), thumb(n.itemId, name, 'sm'));
    li.append(head, text('span', name, 'mmc-ps__cv-name'), chip(n.studentLabel));
    const sim = text('ul', '', 'mmc-ps__cv-similar'); sim.setAttribute('aria-label', `What ${name} has in common with ${item.displayName}`);
    if (c.top.length) for (const t of c.top) {
      const g = GROUP_INFO[t.group]; const s = text('li', '', `mmc-ps__cv-tag mmc-ps__cv-tag--${t.group}`); s.dataset.group = t.group;
      s.innerHTML = `<span class="mmc-ps__cv-tag-icon">${icon(g.icon)}</span>`; s.append(text('span', g.similar));
      if (t.sharedWords.length) s.title = `Both: ${t.sharedWords.join(', ')}`;
      sim.append(s);
    }
    else sim.append(text('li', 'Closest overall match', 'mmc-ps__cv-tag mmc-ps__cv-tag--overall'));
    // the most important difference (a clue with nothing, or almost nothing, in common), shown only when it is real
    const diff = [...c.scores].sort((a, b) => a.similarity - b.similarity)[0];
    if (diff && diff.similarity <= 0.25) { const g = GROUP_INFO[diff.group]; const d = text('li', '', `mmc-ps__cv-tag mmc-ps__cv-tag--diff`); d.dataset.group = diff.group; d.dataset.diff = 'true'; d.innerHTML = `<span class="mmc-ps__cv-tag-icon">${icon(g.icon)}</span>`; d.append(text('span', g.similar.replace('Similar', 'Different'))); sim.append(d); }
    li.append(sim);
    // six tiny bars: how close each clue is in Munch's encoding (1 − that clue's share of the squared distance)
    const bars = text('div', '', 'mmc-ps__cv-bars'); bars.setAttribute('role', 'img');
    bars.setAttribute('aria-label', c.scores.map((x) => `${GROUP_INFO[x.group].name} ${Math.round(x.similarity * 100)}% alike`).join(', '));
    for (const x of c.scores) {
      const b = text('span', '', `mmc-ps__cv-bar${x.similar ? ' is-similar' : ''}`); b.dataset.group = x.group; b.dataset.similarity = x.similarity.toFixed(3);
      b.title = `${GROUP_INFO[x.group].name}: ${Math.round(x.similarity * 100)}% alike`;
      b.innerHTML = `<span class="mmc-ps__cv-bar-icon">${icon(GROUP_INFO[x.group].icon)}</span><span class="mmc-ps__cv-bar-track"><span class="mmc-ps__cv-bar-fill" style="--v:${x.similarity.toFixed(3)}"></span></span>`;
      bars.append(b);
    }
    li.append(bars); list.append(li);
  });
  root.append(list);
  const anySimilar = rows.some((r) => r.c.top.length);
  root.append(text('p', anySimilar ? 'THESE WERE THE CLOSEST MATCHES!' : 'These were the closest overall matches.', 'mmc-ps__cv-foot'));
  root.append(text('p', 'Fuller bars = more alike. Munch compares all six clues equally; your examples never change during the challenge.', 'mmc-ps__cv-note'));
  const actions = text('div', '', 'mmc-ps__actions');
  const back = document.createElement('button'); back.type = 'button'; back.className = 'mmc-btn mmc-btn--secondary mmc-btn--sm mmc-ps__cv-back'; back.innerHTML = '<span aria-hidden="true">←</span> Back';
  const cont = document.createElement('button'); cont.type = 'button'; cont.className = 'mmc-btn mmc-btn--primary mmc-btn--sm mmc-ps__cv-continue'; cont.innerHTML = 'Continue <span aria-hidden="true">→</span>'; cont.setAttribute('aria-live', 'polite');
  actions.append(back, cont); root.append(actions);
  return { root, back, cont };
}
void CLUE_GROUPS;

export function renderLearningResults(host: HTMLElement, catalog: ItemCatalog, records: readonly PredictionRecord[], trainingCount: number): void {
  const r = predictionResults(records, trainingCount); host.replaceChildren();
  host.append(text('h3', 'What Munch learned'), text('p', `You provided ${r.trainingExamples} training examples. Munch encountered and predicted ${r.total} items: ${r.correct} correct, ${r.incorrect} incorrect. Accuracy: ${r.accuracy.toFixed(1)}%.`));
  host.append(text('p', 'K-Nearest Neighbors remembers the labels you teach. For each new item, Munch compares its clues and size with your examples, finds the closest three (or fewer if needed), and lets their labels vote. Different labels can change Munch’s decisions. The answers from this game never retrain Munch.'));
  host.append(text('h4', 'Items Munch confused'));
  if (!r.confused.length) host.append(text('p', r.total ? 'No mistaken predictions this round.' : 'No predictions yet — accuracy is shown as 0%.'));
  else { const list = document.createElement('ul'); for (const p of r.confused) list.append(text('li', `${catalog.get(p.itemId)?.displayName ?? p.itemId}: predicted ${label(p.predictedLabel)}, actually ${label(p.groundTruthLabel === 'food' ? 'food' : 'non-food')}.`)); host.append(list); }
}
