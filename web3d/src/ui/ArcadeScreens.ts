import { icon } from './arcade/icons/icons';
import { GameHUD, Leaderboard, LearningSummary, ResultsScreen, TrainingComplete, TrainingLab, type ClueValues, type Label, type LeaderboardEntry } from './arcade';
import type { ChallengeHudView } from '../items/ChallengeController';
import type { GlobalBoardView, LeaderboardRow, ResultsData, TrainingCompletion, TrainingView } from './contracts';

/**
 * Warm Arcade presentation for the Training Lab, Training Complete, gameplay HUD, Results (with Learning Summary
 * and this device's leaderboard) and the menu leaderboard. Presentation only: every number, label, clue, score,
 * rank and timer value comes from the game's existing systems through Application; every button calls back into
 * Application's existing actions. Nothing here computes scores, predictions or rankings.
 */
export interface ArcadeHost {
  action(name: string): void;
  classify(choice: 'food' | 'non-food'): void;
}

const FEATURE_TO_CLUE: Record<string, keyof ClueValues> = { smell: 'smell', texture: 'texture', softness: 'firmness', color: 'color', shape: 'shape' };
const toLabel = (l: 'food' | 'non-food'): Label => (l === 'food' ? 'food' : 'notFood');

export class ArcadeScreens {
  readonly lab: TrainingLab;
  readonly complete: TrainingComplete;
  readonly hud: GameHUD;
  readonly results: ResultsScreen;
  readonly summary: LearningSummary;
  readonly resultsBoard: Leaderboard;
  readonly menuBoard: Leaderboard;
  private feedbackTimer = 0;
  private hudView: ChallengeHudView | null = null;
  private completeShown = false;

  constructor(private readonly layers: Record<string, HTMLElement>, private readonly host: ArcadeHost) {
    // ---- Training Lab (the game's real 3D preview is moved into the package's preview slot)
    const train = layers.TRAINING;
    this.lab = new TrainingLab({ itemName: '', clues: { smell: '', texture: '', firmness: '', color: '', shape: '' }, progress: 0, total: 10, locked: true, keyboard: false,
      onLabel: (label) => host.classify(label === 'food' ? 'food' : 'non-food') });
    const stage = train.querySelector<HTMLElement>('[data-item-stage]')!;
    const loading = train.querySelector<HTMLElement>('.mmc-item-loading')!;
    const corner = document.createElement('div'); corner.className = 'mm-train__corner';
    for (const b of train.querySelectorAll<HTMLButtonElement>('[data-action="settings"],[data-action="back-menu"],[data-action="dev-skip-city"]')) { b.classList.add('mmc-btn--sm'); corner.append(b); }
    train.replaceChildren();
    this.lab.mount(train);
    this.lab.previewSlot.append(stage, loading);
    this.lab.root.querySelector('.mm-train__header')!.append(corner);
    const [food, notFood] = this.lab.root.querySelectorAll<HTMLButtonElement>('.mm-train__actions .mm-btn');
    food.dataset.classify = 'food'; notFood.dataset.classify = 'non-food';
    food.setAttribute('aria-keyshortcuts', '1 F'); notFood.setAttribute('aria-keyshortcuts', '2 N');
    for (const [b, k] of [[food, '1'], [notFood, '2']] as const) { const key = b.querySelector('.mm-train__key'); if (key) key.textContent = k; }
    train.classList.add('mmc-app-screen--arcade');
    // "LOOK AT THE CLUES!" card: one teaching sentence, the five clue rows, and Size — the other real KNN input
    const q = this.lab.root.querySelector('.mm-train__q')!;
    const why = document.createElement('p'); why.className = 'mm-train__why'; why.textContent = 'Munch uses clues like these to compare objects.'; q.after(why);
    const size = document.createElement('p'); size.className = 'mm-train__size'; size.dataset.knnFeature = 'size';
    size.innerHTML = `<span class="mm-train__size-icon">${icon('size')}</span><span class="mm-train__size-label">Size</span><span class="mm-train__size-value">—</span>`;
    size.title = 'Munch also compares how big each object is (width × height × depth).';
    this.lab.root.querySelector('.mm-clues')!.after(size);
    const ask = document.createElement('p'); ask.className = 'mm-train__ask'; ask.textContent = 'Is it food?';
    this.lab.root.querySelector('.mm-train__actions')!.before(ask);
    this.lab.root.querySelectorAll<HTMLElement>('.mm-clue').forEach((li) => { li.dataset.knnFeature = li.className.match(/mm-clue--(\w+)/)?.[1] ?? ''; });

    // ---- Training Complete
    const done = layers.TRAINING_COMPLETE; done.replaceChildren(); done.classList.add('mmc-app-screen--arcade');
    this.complete = new TrainingComplete({ title: 'TRAINING COMPLETE!', subtitle: 'Munch is ready!', buttonLabel: "LET'S PLAY!", disabled: true, onPlay: () => host.action('begin-main-game') });
    this.complete.mount(done);
    const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'mm-btn mm-btn--ghost mm-btn--sm mm-complete__retry'; retry.dataset.action = 'return-training';
    retry.textContent = 'Return to Training Lab'; retry.hidden = true; retry.addEventListener('click', () => host.action('return-training'));
    this.complete.root.querySelector('.mm-complete')!.append(retry);

    // ---- Gameplay HUD (minimap stays top-left; score/tally top-right, timer top-centre, controls bottom-right)
    this.hud = new GameHUD({ timeRemainingMs: 300_000, totalTimeMs: 300_000, score: 0, correct: 0, wrong: 0, minimapCorner: 'top-left',
      onHelp: () => host.action('how-to-play'), onPause: () => host.action('pause'), onResume: () => host.action('resume'), onSettings: () => host.action('settings') });
    this.hud.mount(layers.HUD); this.hud.root.hidden = true;
    this.hud.root.querySelector('.mm-timer')!.id = 'mmc-timer';
    this.hud.root.querySelector('.mm-score')!.id = 'mmc-score';
    // same data-action names as the old HUD buttons (keyboard users / tests find them the same way); the callbacks above do the work
    this.hud.root.querySelectorAll<HTMLButtonElement>('.mm-hud__controls .mm-icon-btn').forEach((b, i) => { b.dataset.action = ['how-to-play', 'pause', 'settings'][i]; });

    // ---- Results + Learning Summary + this device's leaderboard (inline)
    const res = layers.RESULTS; res.replaceChildren(); res.classList.add('mmc-app-screen--arcade');
    this.results = new ResultsScreen({ variant: 'timesUp', points: 0, correct: 0, wrong: 0, items: 0, leaderboardLabel: 'Main Menu', secondaryIcon: 'close',
      onPlayAgain: () => host.action('play-again'), onLeaderboard: () => host.action('back-menu') });
    this.results.mount(res);
    this.summary = new LearningSummary({ correct: 0, total: 0, tricky: null, k: 3 });
    this.summary.mount(this.results.slot);
    this.resultsBoard = new Leaderboard({ entries: [], asScreen: false, presorted: true, title: "THIS DEVICE'S LEADERBOARD", emptyText: 'No results on this device yet.' });
    this.resultsBoard.mount(this.results.slot);
    this.resultsBoard.root.classList.add('mm-results__board');
    const deviceNote = document.createElement('p'); deviceNote.className = 'mm-lb__note'; deviceNote.textContent = DEVICE_NOTE;
    this.resultsBoard.root.querySelector('.mm-lb__head')!.after(deviceNote);
    addViewMore(this.resultsBoard);
    // phase 3 order: POINTS → Correct/Wrong/Items → (learning summary) → TIME'S UP! (a divider) → leaderboard → buttons
    const resultsTitle = this.results.root.querySelector<HTMLElement>('.mm-results__title')!;
    resultsTitle.classList.add('mm-results__divider'); this.resultsBoard.root.before(resultsTitle);

    // ---- Main-menu leaderboard
    const lb = layers.LEADERBOARD; lb.replaceChildren(); lb.classList.add('mmc-app-screen--arcade');
    this.menuBoard = new Leaderboard({ entries: [], asScreen: true, presorted: true, title: "THIS DEVICE'S LEADERBOARD", emptyText: 'No results on this device yet. Finish a challenge to be the first!',
      closeLabel: 'Back', onClose: () => host.action('back-menu') });
    this.menuBoard.mount(lb);
    const menuNote = deviceNote.cloneNode(true); this.menuBoard.root.querySelector('.mm-lb__head')!.after(menuNote);
    addViewMore(this.menuBoard);
  }

  // ------------------------------------------------------------------ Training Lab
  setTraining(data: TrainingView): void {
    const clues: ClueValues = { smell: '—', texture: '—', firmness: '—', color: '—', shape: '—' };
    for (const f of data.item?.features ?? []) { const k = FEATURE_TO_CLUE[f.key]; if (k) clues[k] = f.value; }
    const p = data.progress;
    this.lab.update({ itemName: data.item?.displayName ?? '', question: 'LOOK AT THE CLUES!', clues, progress: p?.completed ?? 0, total: p?.total ?? 10, timeLeft: p?.timeLeft ?? null, locked: !data.item || p?.timeLeft === 0, feedback: '' });
    this.lab.root.querySelector('.mm-train__item-tag')?.classList.add('mmc-item-name');
    const sz = this.lab.root.querySelector<HTMLElement>('.mm-train__size-value'); if (sz) sz.textContent = data.item?.size ?? '—';
  }
  /** Timed training: update only the countdown (and lock the buttons at 0). */
  setTrainingTime(timeLeft: number | null): void { this.lab.update({ timeLeft, ...(timeLeft === 0 ? { locked: true } : {}) }); }
  acknowledgeChoice(message: string, lock = true): void {
    this.lab.update({ ...(lock ? { locked: true } : {}), feedback: message });
    clearTimeout(this.feedbackTimer); this.feedbackTimer = window.setTimeout(() => this.lab.update({ feedback: '' }), 1600);
  }

  // ------------------------------------------------------------------ Training Complete
  setCompletion(data: TrainingCompletion): void {
    this.complete.update({ disabled: !data.completed, detail: `Munch learned from your ${data.exampleCount} examples.`, subtitle: data.completed ? 'Munch is ready!' : 'Training is not complete yet.' });
    const retry = this.complete.root.querySelector<HTMLElement>('.mm-complete__retry'); if (retry) retry.hidden = data.completed;
  }
  /** Called when the Training Complete screen becomes visible: fresh confetti each time. */
  onCompleteShown(visible: boolean): void {
    if (visible && !this.completeShown) this.complete.burst();
    this.completeShown = visible;
  }

  // ------------------------------------------------------------------ HUD
  setHud(view: ChallengeHudView | null, inMainGame: boolean): void {
    this.hudView = view;
    // controls (Help / Pause / Settings) are always available in the main game; the timer/score pills need a challenge
    this.hud.root.hidden = !inMainGame; this.hud.root.classList.toggle('is-idle', !view);
    if (!view) return;
    this.hud.update({ timeRemainingMs: view.secondsLeft * 1000, score: view.score, correct: view.correct, wrong: view.incorrect, timerNote: view.note ?? (view.running ? '' : 'Paused') });
    const t = this.hud.root.querySelector<HTMLElement>('.mm-timer')!; t.dataset.level = view.level;
  }
  refreshHud(inMainGame: boolean): void { this.setHud(this.hudView, inMainGame); }
  showPoints(points: number, correct: boolean): void {
    this.hud.showVerdict(correct ? 'correct' : 'incorrect', { points, label: correct ? 'Correct!' : 'Wrong!', durationMs: 1400 });
  }

  // ------------------------------------------------------------------ Results & leaderboards
  setResults(data: ResultsData | null): void {
    this.results.root.hidden = !data;
    if (!data) return;
    const items = data.completedEncounters ?? data.correctPredictions + data.incorrectPredictions;
    this.results.update({ variant: data.endReason === 'time' ? 'timesUp' : 'complete', points: data.score, correct: data.correctPredictions, wrong: data.incorrectPredictions, items,
      note: data.remainingTime ? `${data.remainingTime} left` : undefined, hidePlayAgain: !data.completed });
    this.results.root.dataset.reason = data.endReason ?? '';
    const l = data.learning;
    this.summary.update({ correct: data.correctPredictions, total: items, k: l?.k ?? 3,
      tricky: l?.tricky ? { name: l.tricky.name, predicted: toLabel(l.tricky.predicted), actual: toLabel(l.tricky.actual), neighbors: l.tricky.neighbors.map((n) => ({ label: n.name, class: toLabel(n.label), distance: n.distance })) } : null });
    this.summary.root.hidden = items === 0;
    this.lastResultsLocal = data.leaderboard ?? [];
    this.showBoard(this.resultsBoard, data.global ?? null, this.lastResultsLocal);
    let warn = this.results.root.querySelector<HTMLElement>('.mm-results__warning');
    if (!warn) { warn = document.createElement('p'); warn.className = 'mm-results__warning'; warn.setAttribute('role', 'alert'); this.results.slot.append(warn); }
    warn.hidden = !data.storageWarning; warn.textContent = data.storageWarning ?? '';
  }
  setMenuLeaderboard(rows: readonly LeaderboardRow[]): void { this.lastMenuLocal = rows; this.showBoard(this.menuBoard, null, rows); }
  private lastMenuLocal: readonly LeaderboardRow[] = [];
  private lastResultsLocal: readonly LeaderboardRow[] = [];
  /** Global leaderboard for the Results screen or the main menu. Falls back to this device's board (clearly
   *  labelled) when the global one is not set up or can't be reached; a queued result is never shown as global. */
  setGlobalBoard(target: 'results' | 'menu', view: GlobalBoardView): void {
    this.showBoard(target === 'results' ? this.resultsBoard : this.menuBoard, view, target === 'results' ? this.lastResultsLocal : this.lastMenuLocal);
  }
  private showBoard(board: Leaderboard, view: GlobalBoardView | null, local: readonly LeaderboardRow[]): void {
    const note = board.root.querySelector<HTMLElement>('.mm-lb__note')!;
    const isResults = board === this.resultsBoard;
    const global = !!view && (view.status === 'ready' || view.status === 'loading');
    board.root.dataset.source = global ? 'global' : 'device'; board.root.dataset.status = view?.status ?? 'disabled';
    if (global) {
      const rows = view!.status === 'ready' ? view!.rows : [];
      board.update({ title: 'GLOBAL LEADERBOARD', entries: rows.map((r) => ({ id: `g${r.rank}`, rank: r.rank, pseudonym: r.displayName, score: r.score, correct: r.correct, items: r.items })),
        currentPlayerId: rows.find((r) => r.you) ? `g${rows.find((r) => r.you)!.rank}` : null,
        emptyText: view!.status === 'loading' ? 'Loading the global leaderboard…' : isResults ? 'No global scores yet.' : 'No global scores yet. Finish a challenge to be the first!' });
    } else {
      board.update({ title: "THIS DEVICE'S LEADERBOARD", entries: toEntries(local), currentPlayerId: currentId(local),
        emptyText: isResults ? 'No results on this device yet.' : 'No results on this device yet. Finish a challenge to be the first!' });
    }
    const m = view?.mine;
    const mineLine = !m ? '' : m.state === 'pending' ? `Your ${m.score} points are saved on this device and will be added to the global leaderboard when you're online.`
      : m.state === 'rejected' ? 'This result could not be added to the global leaderboard. It is saved on this device.'
      : m.state === 'no-name' ? 'The global leaderboard needs a first and last name. This result is saved on this device.' : '';
    note.textContent = !view || view.status === 'disabled' ? `${DEVICE_NOTE} · the global leaderboard is not connected`
      : view.status === 'error' ? "Couldn't reach the global leaderboard, so this device's results are shown. Your score is safe."
      : view.status === 'loading' ? 'Players everywhere · names show as first name + last initial'
      : mineLine || 'Players everywhere · names show as first name + last initial';
    note.dataset.mine = m?.state ?? '';
    refreshViewMore(board);
  }
}

const DEVICE_NOTE = 'Results from this device only · players appear under the name they entered';
/** Top three first; "View more" reveals the rest (the player's own row always stays visible). */
function addViewMore(board: Leaderboard): void {
  const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'mm-btn mm-btn--ghost mm-btn--sm mm-lb__more';
  btn.setAttribute('aria-expanded', 'false');
  btn.addEventListener('click', () => { const panel = board.root.querySelector('.mm-lb')!; const collapsed = panel.classList.toggle('is-collapsed'); btn.setAttribute('aria-expanded', String(!collapsed)); btn.textContent = collapsed ? 'View more' : 'Show top 3'; });
  board.root.querySelector('.mm-lb__list')!.after(btn); board.root.querySelector('.mm-lb')!.classList.add('is-collapsed');
  refreshViewMore(board);
}
function refreshViewMore(board: Leaderboard): void {
  const panel = board.root.querySelector('.mm-lb'); const btn = board.root.querySelector<HTMLButtonElement>('.mm-lb__more'); if (!panel || !btn) return;
  const hiddenRows = [...panel.querySelectorAll('.mm-lb__row')].filter((r, i) => i >= 3 && !r.classList.contains('is-you')).length;
  btn.hidden = hiddenRows === 0; if (hiddenRows === 0) { panel.classList.add('is-collapsed'); btn.setAttribute('aria-expanded', 'false'); }
  if (panel.classList.contains('is-collapsed')) btn.textContent = `View more (${hiddenRows})`;
}

function toEntries(rows: readonly LeaderboardRow[]): LeaderboardEntry[] {
  return rows.map((r) => ({ id: `${r.rank}:${r.pseudonym}`, rank: r.rank, pseudonym: r.pseudonym, score: r.score, correct: r.correct, items: r.completed }));
}
const currentId = (rows: readonly LeaderboardRow[]) => { const me = rows.find((r) => r.you); return me ? `${me.rank}:${me.pseudonym}` : null; };
