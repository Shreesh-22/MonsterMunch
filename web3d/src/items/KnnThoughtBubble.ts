import { emitAudio, audioScope } from '../audio/events';
import type { ItemCatalog } from './ItemCatalog';
import type { KNNPrediction, Neighbor } from './KNN';
import { ENCODING_VERSION } from './KNN';
import type { ItemRecord, StudentLabel } from './types';
import { iconSVG } from '../ui/icons';
import { icon as arcadeIcon } from '../ui/arcade/icons/icons';
import { buildStage, TUTORIAL_TIMING, TUTORIAL_TITLES, tutorialStageSeconds, type Reveal, type StageBuild, type TutorialData, type TutorialPhase } from './KnnTutorialStages';

/**
 * Visual "how Munch decides" sequence shown between Thinking and Munch's Eat/Leave reaction.
 *
 * Everything on screen comes from one real {@link KNNPrediction}: the neighbors are `prediction.neighbors`
 * (the engine's actual nearest training examples, closest first), their badges are the student's own labels,
 * the similarity dots are bands of the engine's actual distances, the tally is `prediction.votes` and the
 * result is `prediction.predictedLabel`. Nothing is recomputed, re-ranked or invented here; the answer key is
 * never imported. Fewer than three neighbors render as empty dashed slots.
 *
 * Time is driven by {@link update} with game-time `dt`, so pausing the game freezes the sequence and tests can
 * step it deterministically. CSS only animates the transitions between phases.
 */

/** Similarity bands for {@link ENCODING_VERSION} distances (Euclidean over clue tokens + normalised size).
 * Calibrated once on the 33-item catalogue: across random 10-example training sets the closest neighbor's
 * distance spans ≈1.3–2.2 (median ≈1.9) and the third ≈1.7–2.3. Fixed thresholds (not per-prediction
 * rescaling) keep the meaning of "very similar" the same in every encounter. */
export const SIMILARITY_BANDS = { encodingVersion: ENCODING_VERSION, veryClose: 1.85, close: 2.05 } as const;
export type SimilarityLevel = 3 | 2 | 1;
export function similarityLevel(distance: number): SimilarityLevel {
  if (!Number.isFinite(distance) || distance < 0) throw new Error('Invalid KNN distance.');
  return distance <= SIMILARITY_BANDS.veryClose ? 3 : distance <= SIMILARITY_BANDS.close ? 2 : 1;
}
export const SIMILARITY_WORDS: Record<SimilarityLevel, string> = { 3: 'very similar', 2: 'similar', 1: 'a little similar' };

/** The five teaching stages, in order. Every stage is shown in both modes; Fast only shortens them. */
export const BUBBLE_STAGES = ['observe', 'remember', 'compare', 'vote', 'decide'] as const;
export type BubbleStage = typeof BUBBLE_STAGES[number];
export type BubbleMode = 'learning' | 'fast';
/** Stage durations in seconds, title card included (the card overlays the strip while the stage plays).
 *  Learning = 9 s (tutorial, first-time learners); Fast = 5 s (timed challenge default). The short exit fade
 *  is extra. These are targets for the visual sequence only; Munch's clips keep their own timing. */
export const BUBBLE_DURATIONS: Record<BubbleMode, Record<BubbleStage, number> & { exit: number }> = {
  learning: { observe: 1.5, remember: 2.0, compare: 2.0, vote: 2.0, decide: 1.5, exit: 0.3 },
  fast: { observe: 0.9, remember: 1.1, compare: 1.0, vote: 1.1, decide: 0.9, exit: 0.25 },
};
export function bubbleTotal(mode: BubbleMode, withExit = true): number {
  const d = BUBBLE_DURATIONS[mode]; return BUBBLE_STAGES.reduce((s, k) => s + d[k], 0) + (withExit ? d.exit : 0);
}
/** Fractions of a stage at which each neighbor appears (remember) and casts its vote (vote). */
const NEIGHBOR_AT = [0.04, 0.37, 0.7], VOTE_AT = [0.08, 0.38, 0.68];
const STAGE_WORDS: Record<BubbleStage, string> = { observe: 'Look', remember: 'Remember', compare: 'Compare', vote: 'Vote', decide: 'Decide' };
/** Big title card at the start of each stage (part of the same bubble, not a separate screen). */
export const STAGE_TITLES: Record<BubbleStage, { title: string; sub: string; icon: 'eye' | 'brain' | 'compare' | 'vote' | 'decide' }> = {
  observe: { title: 'LOOK', sub: 'Munch checks the new item!', icon: 'eye' },
  remember: { title: 'REMEMBER', sub: 'Munch remembers your examples!', icon: 'brain' },
  compare: { title: 'COMPARE', sub: 'Munch finds the closest matches!', icon: 'compare' },
  vote: { title: 'VOTE', sub: 'The three examples vote!', icon: 'vote' },
  decide: { title: 'DECIDE', sub: 'Munch makes its choice!', icon: 'decide' },
};
/** How long each title card stays up (game-time seconds). It never pauses the stage underneath. */
export const STAGE_TITLE_SECONDS: Record<BubbleMode, number> = { learning: 1.2, fast: 0.7 };

const labelText = (l: StudentLabel) => (l === 'food' ? 'Food' : 'Not Food');
const labelIcon = (l: StudentLabel) => (l === 'food' ? 'food' : 'cube');
export const itemThumbUrl = (id: string) => `assets/items/thumbs/${encodeURIComponent(id)}.webp`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (className) e.className = className; if (text) e.textContent = text; return e;
}
function thumb(item: ItemRecord | undefined, id: string, size: 'lg' | 'sm'): HTMLElement {
  const wrap = el('span', `mmc-kb-thumb mmc-kb-thumb--${size}`);
  const img = el('img'); img.alt = ''; img.decoding = 'async'; img.draggable = false; img.src = itemThumbUrl(id);
  // a missing thumbnail falls back to the item's initial, never to a different item
  img.addEventListener('error', () => { img.remove(); wrap.append(el('span', 'mmc-kb-thumb__fallback', (item?.displayName ?? id).slice(0, 1).toUpperCase())); }, { once: true });
  wrap.append(img); return wrap;
}
function labelChip(label: StudentLabel, className = ''): HTMLElement {
  const chip = el('span', `mmc-kb-label mmc-kb-label--${label === 'food' ? 'food' : 'nonfood'} ${className}`.trim());
  chip.innerHTML = iconSVG(labelIcon(label), { size: 16 }); chip.append(el('span', 'mmc-kb-label__text', labelText(label)));
  return chip;
}
function dots(level: SimilarityLevel): HTMLElement {
  const d = el('span', 'mmc-kb-sim'); d.dataset.level = String(level);
  d.setAttribute('role', 'img'); d.setAttribute('aria-label', `${SIMILARITY_WORDS[level]} (${level} of 3)`); d.title = SIMILARITY_WORDS[level];
  for (let i = 1; i <= 3; i++) d.append(el('i', i <= level ? 'is-on' : ''));
  return d;
}

export interface BubbleOptions {
  mode?: BubbleMode;
  /** Extra multiplier on top of the mode (tests/diagnostics); 1 = normal. */
  speed?: number;
  reduceMotion?: boolean;
  /** A replay of an already-made, saved decision (nothing new is predicted or recorded). */
  replay?: boolean;
  /** Called when the student switches Learning/Fast inside the bubble. */
  onModeChange?: (mode: BubbleMode) => void;
  /** First tutorial decision only: the slow one-idea-at-a-time presentation (see KnnTutorialStages). */
  tutorial?: TutorialData;
}

export class KnnThoughtBubble {
  readonly root: HTMLElement;
  private readonly soundScope=audioScope();
  private t = 0;            // seconds into the current stage
  private stageIdx = 0;     // index into BUBBLE_STAGES (5 = exit)
  private fired = new Set<string>();
  private finished = false;
  private mode: BubbleMode;
  private elapsedTotal = 0;
  private readonly stageEls: HTMLElement[] = [];
  private readonly modeBtns: Record<BubbleMode, HTMLButtonElement>;
  private readonly links: SVGSVGElement;
  private readonly cloud: HTMLElement;
  private readonly currentThumb: HTMLElement;
  private readonly onModeChange?: (mode: BubbleMode) => void;
  private resolve: (() => void) | null = null;
  readonly done: Promise<void>;
  private readonly speed: number;
  private readonly neighborEls: HTMLElement[] = [];
  private readonly voteEls: HTMLElement[] = [];
  private readonly tallyEls: Record<StudentLabel, HTMLElement>;
  private readonly counts: Record<StudentLabel, number> = { food: 0, 'non-food': 0 };
  private readonly resultEl: HTMLElement;
  private readonly live: HTMLElement;
  private readonly titleEl: HTMLElement;
  private titleLeft = 0;
  /** Ordered list of phases actually shown (tests/diagnostics). */
  readonly shown: string[] = [];
  // ---- tutorial presentation (first practice decision only)
  private readonly tutorial: TutorialData | null;
  private tStage: HTMLElement | null = null;
  private tPane: HTMLElement | null = null;
  private tLinks: SVGSVGElement | null = null;
  private tTitle: HTMLElement | null = null;
  private tPhase: TutorialPhase = 'clear';
  private tBuild: StageBuild | null = null;
  private tRevealed = 0;
  private tVoteCounts: Record<StudentLabel, number> | null = null;

  constructor(host: HTMLElement, private readonly catalog: ItemCatalog, private readonly item: ItemRecord,
    readonly prediction: KNNPrediction, opts: BubbleOptions = {}) {
    if (prediction.itemId !== item.id) throw new Error('Prediction belongs to another item.');
    if (!prediction.neighbors.length) throw new Error('A prediction needs at least one neighbor.');
    this.speed = Math.max(0.25, opts.speed ?? 1); this.mode = opts.mode ?? 'learning'; this.onModeChange = opts.onModeChange;
    this.tutorial = opts.tutorial ?? null;
    this.done = new Promise((r) => { this.resolve = r; });
    host.querySelector('.mmc-kb')?.remove();
    const root = this.root = el('section', 'mmc-kb');
    root.setAttribute('aria-label', opts.replay ? 'Replay: how Munch decided' : 'How Munch decides'); root.dataset.stage = 'observe';
    root.dataset.mode = this.mode; if (opts.replay) root.dataset.replay = 'true';
    root.dataset.k = String(prediction.k); root.dataset.effectiveK = String(prediction.effectiveK);
    if (opts.reduceMotion) root.dataset.reduceMotion = 'true';

    const cloud = this.cloud = el('div', 'mmc-kb__cloud');
    // header: the five stages (current one highlighted) + Learning/Fast switch
    const head = el('div', 'mmc-kb__head');
    const steps = el('ol', 'mmc-kb__stages'); steps.setAttribute('aria-label', 'Thinking steps');
    BUBBLE_STAGES.forEach((st, i) => { const li = el('li', 'mmc-kb__stage'); li.dataset.stage = st; li.append(el('b', '', String(i + 1)), el('span', '', STAGE_WORDS[st])); this.stageEls.push(li); steps.append(li); });
    const modes = el('div', 'mmc-kb__modes'); modes.setAttribute('role', 'group'); modes.setAttribute('aria-label', 'Thinking speed');
    const mk = (m: BubbleMode, label: string) => { const b = el('button', 'mmc-kb__mode', label); b.type = 'button'; b.dataset.mode = m; b.setAttribute('aria-pressed', String(m === this.mode)); b.addEventListener('click', () => this.setMode(m, true)); modes.append(b); return b; };
    this.modeBtns = { learning: mk('learning', 'Learning'), fast: mk('fast', 'Fast') };
    head.append(steps, modes);
    if (opts.replay) { const r = el('span', 'mmc-kb__replay-badge', 'Replay'); r.title = 'Watching a decision Munch already made'; head.append(r); }
    // current item
    const current = el('div', 'mmc-kb__current');
    this.currentThumb = thumb(item, item.id, 'lg');
    current.append(this.currentThumb, el('span', 'mmc-kb__current-name', item.displayName));
    const q = el('span', 'mmc-kb__question'); q.setAttribute('aria-hidden', 'true'); q.textContent = '?'; current.append(q);
    // neighbors, closest first — exactly prediction.neighbors; empty slots up to K when fewer examples exist
    const row = el('ol', 'mmc-kb__neighbors'); row.setAttribute('aria-label', `${prediction.effectiveK} closest examples you taught`);
    for (let i = 0; i < Math.max(prediction.k, prediction.neighbors.length); i++) {
      const n: Neighbor | undefined = prediction.neighbors[i];
      const li = el('li', 'mmc-kb__neighbor');
      if (!n) { li.classList.add('is-empty'); li.append(el('span', 'mmc-kb-thumb mmc-kb-thumb--sm mmc-kb-thumb--empty'), el('span', 'mmc-kb__empty-text', 'No example')); li.setAttribute('aria-label', 'No example available'); }
      else {
        const rec = this.catalog.get(n.itemId); const level = similarityLevel(n.distance);
        li.dataset.itemId = n.itemId; li.dataset.label = n.studentLabel; li.dataset.distance = String(n.distance); li.dataset.similarity = String(level);
        const vote = labelChip(n.studentLabel, 'mmc-kb-vote'); vote.setAttribute('aria-hidden', 'true'); this.voteEls[i] = vote;
        const badge = el('span', 'mmc-kb__badge'); badge.append(labelChip(n.studentLabel), vote);   // the vote token flies out of the badge; the label stays
        li.append(el('span', 'mmc-kb__rank', String(i + 1)), thumb(rec, n.itemId, 'sm'), el('span', 'mmc-kb__neighbor-name', rec?.displayName ?? n.itemId), dots(level), badge);
        li.setAttribute('aria-label', `${rec?.displayName ?? n.itemId}: you taught ${labelText(n.studentLabel)}, ${SIMILARITY_WORDS[level]}`);
        if (prediction.tied && i === 0) li.classList.add('is-tiebreak');
      }
      this.neighborEls[i] = li; row.append(li);
    }
    // ballot box: two tallies, filled by the actual votes as they arrive
    const ballot = el('div', 'mmc-kb__ballot');
    const tally = (l: StudentLabel) => {
      const t = el('div', `mmc-kb__tally mmc-kb__tally--${l === 'food' ? 'food' : 'nonfood'}`); t.dataset.label = l;
      t.innerHTML = iconSVG(labelIcon(l), { size: 22 });
      t.append(el('span', 'mmc-kb__tally-name', labelText(l)), el('b', 'mmc-kb__tally-count', '0'));
      return t;
    };
    this.tallyEls = { food: tally('food'), 'non-food': tally('non-food') };
    const vs = el('span', 'mmc-kb__vs', prediction.tied ? '=' : 'vs'); vs.setAttribute('aria-hidden', 'true');
    ballot.append(this.tallyEls.food, vs, this.tallyEls['non-food']);
    // result stamp
    const result = this.resultEl = el('div', `mmc-kb__result mmc-kb__result--${prediction.predictedLabel === 'food' ? 'food' : 'nonfood'}`);
    result.innerHTML = iconSVG(labelIcon(prediction.predictedLabel), { size: 30 });
    result.append(el('span', 'mmc-kb__result-text', labelText(prediction.predictedLabel)));
    if (prediction.tied) { const tie = el('span', 'mmc-kb__tie', 'Tie → closest'); tie.title = 'The vote tied, so Munch followed the closest example.'; result.append(tie); }
    const skip = el('button', 'mmc-kb__skip'); skip.type = 'button'; skip.innerHTML = iconSVG('play', { size: 14 }); skip.append(el('span', '', 'Skip')); { const k = el('kbd', 'mmc-kbd mmc-kb__skip-key', 'Space'); k.setAttribute('aria-hidden', 'true'); skip.append(k); }
    skip.setAttribute('aria-label', 'Skip to Munch’s decision'); skip.addEventListener('click', () => this.skip());
    const live = this.live = el('p', 'mmc-kb__sr'); live.setAttribute('role', 'status'); live.setAttribute('aria-live', 'polite');
    this.links = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); this.links.setAttribute('class', 'mmc-kb__links'); this.links.setAttribute('aria-hidden', 'true');
    const title = this.titleEl = el('div', 'mmc-kb__title'); title.setAttribute('aria-hidden', 'true'); title.hidden = true;
    cloud.append(head, this.links, current, row, ballot, result, skip, title);
    if (this.tutorial) {
      root.dataset.presentation = 'tutorial';
      const stage = this.tStage = el('div', 'kbt-stage');
      this.tLinks = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); this.tLinks.setAttribute('class', 'kbt-links'); this.tLinks.setAttribute('aria-hidden', 'true');
      this.tPane = el('div', 'kbt-pane'); stage.append(this.tLinks, this.tPane);
      const tt = this.tTitle = el('div', 'kbt-title'); tt.hidden = true; tt.setAttribute('aria-hidden', 'true');
      cloud.append(stage, tt);
    }
    const tail = el('div', 'mmc-kb__tail'); tail.setAttribute('aria-hidden', 'true'); tail.append(el('i'), el('i'), el('i'));
    root.append(cloud, tail, live);
    host.append(root);
    this.live.textContent = `Munch is comparing ${item.displayName} with the examples you taught.`;
    this.enter('observe');
  }

  get finishedAt(): boolean { return this.finished; }
  get elapsed(): number { return this.t; }

  get currentMode(): BubbleMode { return this.mode; }
  get currentStage(): BubbleStage | 'exit' | 'done' { return this.finished ? 'done' : this.stageIdx >= BUBBLE_STAGES.length ? 'exit' : BUBBLE_STAGES[this.stageIdx]; }
  /** Total seconds of visual time played so far (diagnostics). */
  get playedSeconds(): number { return this.elapsedTotal; }

  /** Advance by game-time seconds (pausing the game simply stops calling this). */
  update(dt: number): void {
    if (this.finished) return;
    let left = Math.max(0, dt) * this.speed;
    this.elapsedTotal += left;
    if (this.titleLeft > 0) { this.titleLeft -= left; if (this.titleLeft <= 0) { this.titleEl.hidden = true; this.titleEl.classList.remove('is-in'); } }
    while (left > 0 && !this.finished) {
      const dur = this.duration(this.stageIdx), room = dur - this.t, use = Math.min(room, left);
      this.t += use; left -= use; this.fireDue();
      if (this.t >= dur - 1e-9) { this.t = 0; this.stageIdx++; if (this.stageIdx > BUBBLE_STAGES.length) { this.finish(); break; } this.onStage(); }
    }
    if (dt === 0) this.fireDue();
  }

  /** Learning ↔ Fast. Keeps the current stage and how far through it we are, so nothing repeats or is skipped. */
  setMode(mode: BubbleMode, fromUser = false): void {
    if (mode === this.mode || this.tutorial) return;   // the tutorial presentation has its own fixed pace
    const f = this.t / this.duration(this.stageIdx); this.mode = mode; this.t = f * this.duration(this.stageIdx);
    this.root.dataset.mode = mode; for (const m of ['learning', 'fast'] as const) this.modeBtns[m].setAttribute('aria-pressed', String(m === mode));
    if (fromUser) this.onModeChange?.(mode);
  }

  /** Jump straight to the real decision (all real votes are counted), keep it visible briefly, then finish. */
  skip(): void {
    if (this.finished) return;
    if (this.tutorial) { this.tutorialSkip(); return; }
    this.root.dataset.skipped = 'true'; this.titleEl.hidden = true; this.titleLeft = 0;
    const decide = BUBBLE_STAGES.indexOf('decide');
    if (this.stageIdx < decide) { while (this.stageIdx < decide) { this.t = this.duration(this.stageIdx); this.fireDue(); this.t = 0; this.stageIdx++; this.onStage(); } }
    if (this.stageIdx === decide) this.t = Math.max(this.t, this.duration(decide) - (this.mode === 'learning' ? 1.0 : 0.6));
  }

  private duration(idx: number): number {
    if (this.tutorial) return idx < BUBBLE_STAGES.length ? tutorialStageSeconds(BUBBLE_STAGES[idx]) : TUTORIAL_TIMING.exit;
    const d = BUBBLE_DURATIONS[this.mode]; return idx < BUBBLE_STAGES.length ? d[BUBBLE_STAGES[idx]] : d.exit;
  }
  private onStage(): void {
    if (this.stageIdx >= BUBBLE_STAGES.length) { this.root.dataset.stage = 'out'; this.shown.push('out'); return; }
    const st = BUBBLE_STAGES[this.stageIdx]; this.enter(st);
    if (this.tutorial) return;
    if (st === 'compare') this.drawLinks();
    if (st === 'decide') this.showResult();
  }
  /** Fire the neighbor/vote events whose time within the current stage has come. */
  private fireDue(): void {
    if (this.tutorial) { this.tutorialTick(); return; }
    const st = BUBBLE_STAGES[this.stageIdx]; if (!st) return; const f = this.t / this.duration(this.stageIdx);
    if (st === 'remember') NEIGHBOR_AT.forEach((at, i) => { if (f >= at && !this.fired.has('n' + i)) { this.fired.add('n' + i); this.showNeighbor(i); } });
    if (st === 'vote') VOTE_AT.forEach((at, i) => { if (f >= at && !this.fired.has('v' + i)) { this.fired.add('v' + i); this.castVote(i); } });
  }
  /** Compare: lines from the new item to each real neighbor, thicker for closer (actual distance bands). */
  private drawLinks(): void {
    for (const li of this.neighborEls) li?.classList.add('is-shown', 'is-compared');
    try {
      const box = this.cloud.getBoundingClientRect(), a = this.currentThumb.getBoundingClientRect();
      this.links.setAttribute('viewBox', `0 0 ${Math.max(1, box.width)} ${Math.max(1, box.height)}`);
      const ax = a.left + a.width / 2 - box.left, ay = a.bottom - box.top;
      this.neighborEls.forEach((li, i) => {
        const n = this.prediction.neighbors[i]; if (!n || !li) return;
        const r = li.getBoundingClientRect(); const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', String(ax)); line.setAttribute('y1', String(ay)); line.setAttribute('x2', String(r.left + r.width / 2 - box.left)); line.setAttribute('y2', String(r.top - box.top));
        line.setAttribute('class', `mmc-kb__link mmc-kb__link--${similarityLevel(n.distance)}`); line.style.animationDelay = `${i * 0.12}s`;
        this.links.append(line);
      });
    } catch { /* no layout (tests) */ }
  }

  private enter(stage: string): void {
    this.root.dataset.stage = stage; this.shown.push(stage);
    emitAudio({type:'knn-stage',scope:this.soundScope,stage,skipped:this.root.dataset.skipped==='true'});
    const idx = BUBBLE_STAGES.indexOf(stage as BubbleStage);
    if (idx >= 0 && this.tutorial) this.tutorialEnter(stage as BubbleStage, idx);
    else if (idx >= 0 && this.titleEl && this.root.dataset.skipped !== 'true') this.showTitle(stage as BubbleStage, idx);
    this.stageEls.forEach((li, i) => { li.classList.toggle('is-done', i < idx); li.classList.toggle('is-current', i === idx); if (i === idx) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current'); });
  }
  private showTitle(stage: BubbleStage, idx: number): void {
    const t = STAGE_TITLES[stage]; const e = this.titleEl;
    e.dataset.stage = stage; e.innerHTML = `<span class="mmc-kb__title-icon">${arcadeIcon(t.icon)}</span><span class="mmc-kb__title-text"><b class="mmc-kb__title-num">${idx + 1}</b><span class="mmc-kb__title-word">${t.title}</span><span class="mmc-kb__title-sub">${t.sub}</span></span>`;
    e.hidden = false; e.classList.remove('is-in'); void e.offsetWidth; e.classList.add('is-in');
    this.titleLeft = STAGE_TITLE_SECONDS[this.mode];
    this.live.textContent = `Step ${idx + 1}: ${t.title}. ${t.sub}`;
  }
  /** Title card currently shown (tests/diagnostics). */
  get titleCard(): string | null {
    if (this.tutorial) return this.tTitle && !this.tTitle.hidden ? this.tTitle.dataset.stage ?? null : null;
    return this.titleEl.hidden ? null : this.titleEl.dataset.stage ?? null;
  }
  /** Tutorial presentation diagnostics: current phase of the stage and how many pieces have appeared. */
  get isTutorial(): boolean { return !!this.tutorial; }
  get tutorialPhase(): TutorialPhase | null { return this.tutorial ? this.tPhase : null; }
  get tutorialRevealed(): number { return this.tRevealed; }

  // ---------------------------------------------------------------- tutorial presentation
  private tutorialEnter(stage: BubbleStage, idx: number): void {
    // the previous stage's content fades out; the bubble's content area is then cleared completely
    if (stage === 'decide' && this.tVoteCounts && (this.tVoteCounts.food !== this.prediction.votes.food || this.tVoteCounts['non-food'] !== this.prediction.votes['non-food'])) throw new Error('Displayed votes do not match the KNN votes.');
    this.tPane!.querySelectorAll(':scope > *').forEach((n) => n.classList.add('is-leaving'));
    this.tLinks!.replaceChildren();
    const t = TUTORIAL_TITLES[stage]; const tt = this.tTitle!;
    tt.dataset.stage = stage; tt.dataset.pos = 'center'; tt.hidden = true;
    tt.innerHTML = `<span class="kbt-title__icon">${arcadeIcon(t.icon)}</span><span class="kbt-title__step">STEP ${idx + 1}</span><span class="kbt-title__word">${t.word}</span><span class="kbt-title__line">${t.line}</span>`;
    this.tBuild = buildStage(stage, this.catalog, this.item, this.prediction, this.tutorial!, { draw: (a, b, i) => this.tutorialLink(a, b, i),
      // the same neighbour / vote sound events as the regular presentation (Codex audio system)
      neighbor: (i) => emitAudio({ type: 'knn-neighbor', scope: this.soundScope, index: i, skipped: this.root.dataset.skipped === 'true' }),
      vote: (i) => emitAudio({ type: 'knn-vote', scope: this.soundScope, index: i, skipped: this.root.dataset.skipped === 'true' }) });
    if (stage === 'vote') this.tVoteCounts = this.tBuild.counts ?? null;
    this.tRevealed = 0; this.setPhase('clear');
    if (this.reduceMotion() ) this.tutorialTick();
  }
  private reduceMotion(): boolean { return this.root.dataset.reduceMotion === 'true'; }
  private setPhase(p: TutorialPhase): void { this.tPhase = p; this.root.dataset.tphase = p; }
  private tutorialTick(): void {
    const st = BUBBLE_STAGES[this.stageIdx]; if (!st || !this.tBuild) return;
    const T = TUTORIAL_TIMING, t = this.t, tt = this.tTitle!;
    if (this.tPhase === 'clear' && t >= T.clear - 1e-9) {
      this.tPane!.replaceChildren(...this.tBuild.nodes);   // a clean, empty content area: the stage's pieces are all hidden
      tt.hidden = false; tt.dataset.pos = 'center'; this.setPhase('title');
      const ti = TUTORIAL_TITLES[st]; this.live.textContent = `Step ${this.stageIdx + 1}: ${ti.word}. ${ti.line}`;
    }
    if (this.tPhase === 'title' && t >= T.clear + T.title - 1e-9) { tt.dataset.pos = 'top'; this.setPhase('rise'); }
    if (this.tPhase === 'rise' && t >= T.clear + T.title + T.rise - 1e-9) this.setPhase('content');
    if (this.tPhase === 'content') {
      const c = t - (T.clear + T.title + T.rise); const r: Reveal[] = this.tBuild.reveals;
      while (this.tRevealed < r.length && r[this.tRevealed].at <= c + 1e-9) r[this.tRevealed++].run();
      if (st === 'decide' && this.tRevealed === r.length) this.announceDecision();
    }
  }
  /** Show everything of the current stage at once (Skip / reduced checks). */
  private tutorialFlush(): void {
    const T = TUTORIAL_TIMING; this.t = Math.max(this.t, T.clear + T.title + T.rise + 10);
    this.tutorialTick(); this.t = Math.min(this.t, this.duration(this.stageIdx) - 1e-6);
  }
  private tutorialSkip(): void {
    this.root.dataset.skipped = 'true';
    const decide = BUBBLE_STAGES.indexOf('decide');
    while (this.stageIdx < decide) { this.tutorialFlush(); this.t = 0; this.stageIdx++; this.onStage(); }
    if (this.stageIdx === decide) { this.tutorialFlush(); this.t = Math.max(0, this.duration(decide) - 1.0); }
  }
  private announced = false;
  private announceDecision(): void {
    if (this.announced) return; this.announced = true; const p = this.prediction;
    this.live.textContent = `Votes: Food ${p.votes.food}, Not Food ${p.votes['non-food']}.${p.tied ? ' Tie, so Munch followed the closest example.' : ''} Munch decides: ${p.predictedLabel === 'food' ? 'Food' : 'Not Food'}.`;
  }
  private tutorialLink(from: HTMLElement, to: HTMLElement, i: number): void {
    try {
      const box = this.tStage!.getBoundingClientRect(), a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
      this.tLinks!.setAttribute('viewBox', `0 0 ${Math.max(1, box.width)} ${Math.max(1, box.height)}`);
      const n = this.prediction.neighbors[i]; const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', String(a.left + a.width / 2 - box.left)); line.setAttribute('y1', String(a.bottom - box.top));
      line.setAttribute('x2', String(b.left + b.width / 2 - box.left)); line.setAttribute('y2', String(b.top - box.top));
      line.setAttribute('class', `kbt-link kbt-link--${n ? similarityLevel(n.distance) : 1}`); this.tLinks!.append(line);
    } catch { /* no layout (tests) */ }
  }
  private showNeighbor(i: number): void {
    if(this.prediction.neighbors[i]&&!this.neighborEls[i]?.classList.contains('is-shown'))emitAudio({type:'knn-neighbor',scope:this.soundScope,index:i,skipped:this.root.dataset.skipped==='true'});
    this.neighborEls[i]?.classList.add('is-shown');
  }
  private castVote(i: number): void {
    const n = this.prediction.neighbors[i]; const chip = this.voteEls[i];
    if (!n || !chip) { this.neighborEls[i]?.classList.add('is-shown'); return; }   // empty slot: no vote exists
    const target = this.tallyEls[n.studentLabel];
    try {
      const a = chip.getBoundingClientRect(), b = target.getBoundingClientRect();
      chip.style.setProperty('--dx', `${Math.round(b.left + b.width / 2 - (a.left + a.width / 2))}px`);
      chip.style.setProperty('--dy', `${Math.round(b.top + b.height / 2 - (a.top + a.height / 2))}px`);
    } catch { /* layout unavailable: the chip simply pops in place */ }
    emitAudio({type:'knn-vote',scope:this.soundScope,index:i,skipped:this.root.dataset.skipped==='true'});
    chip.classList.add('is-cast');
    this.counts[n.studentLabel]++;
    target.querySelector('.mmc-kb__tally-count')!.textContent = String(this.counts[n.studentLabel]);
    target.classList.remove('is-bump'); void target.offsetWidth; target.classList.add('is-bump');
  }
  private showResult(): void {
    // make sure every real vote is counted even if the sequence was skipped
    for (let i = 0; i < this.prediction.neighbors.length; i++) if (!this.voteEls[i]?.classList.contains('is-cast')) { this.showNeighbor(i); this.castVote(i); }
    for (const li of this.neighborEls) li?.classList.add('is-shown', 'is-compared');
    if (this.counts.food !== this.prediction.votes.food || this.counts['non-food'] !== this.prediction.votes['non-food']) throw new Error('Displayed votes do not match the KNN votes.');
    this.tallyEls[this.prediction.predictedLabel].classList.add('is-winner');
    this.resultEl.classList.add('is-shown');
    const p = this.prediction;
    const names = p.neighbors.map((n) => `${this.catalog.get(n.itemId)?.displayName ?? n.itemId} (${labelText(n.studentLabel)}, ${SIMILARITY_WORDS[similarityLevel(n.distance)]})`).join('; ');
    this.live.textContent = `Closest examples: ${names}. Votes: Food ${p.votes.food}, Not Food ${p.votes['non-food']}.${p.tied ? ' Tie, so Munch followed the closest example.' : ''} Munch decides: ${labelText(p.predictedLabel)}.`;
  }
  private finish(): void {
    if (this.finished) return;
    emitAudio({type:'knn-end',scope:this.soundScope});
    this.finished = true; this.shown.push('done'); this.root.dataset.stage = 'done';
    this.resolve?.();
  }
  /** Remove from the page (also resolves a pending sequence, e.g. on abort). */
  dispose(): void { this.finish(); this.root.remove(); }
}
