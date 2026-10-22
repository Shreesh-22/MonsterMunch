import { emitAudio } from '../audio/events';
import type { Application } from '../ui/Application';
import type { ClassificationEvent } from '../ui/contracts';
import type { ItemCatalog } from './ItemCatalog';
import type { ItemAssetLibrary } from './ItemAssetLibrary';
import type { GroundTruth } from './GroundTruth';
import type { ItemSessionStore } from './ItemSessionStore';
import { ItemPreview } from './ItemPreview';
import { DEFAULT_SELECTION, POOL_SELECTION_STRATEGY, TIMED_SELECTION_STRATEGY, TRAINING_TIME_LIMIT_SECONDS, selectSimpleTrainingItems, selectTimedTrainingPool, timedTrainingItem, type SelectionConfig } from './TrainingSelection';
import { FEATURE_KEYS, type ItemFeatures, type ItemId, type TrainingRecord } from './types';

/** Student-friendly labels for the feature cards (middle-school wording). */
export const FEATURE_LABELS: Record<keyof ItemFeatures, { label: string; icon: string }> = {
  smell: { label: 'Smell', icon: '👃' },
  texture: { label: 'Texture', icon: '✋' },
  softness: { label: 'Soft or hard?', icon: '🤏' },
  color: { label: 'Color', icon: '🎨' },
  shape: { label: 'Shape', icon: '🔷' },
};

/**
 * Drives the existing Training Lab screen with the real 3D items:
 * picks a balanced set per session, shows each model + name + features (never the answer),
 * records exactly what the student chose, resumes mid-way after a reload, and reports completion through the
 * existing Application contracts (setTraining / setTrainingCompletion / showTrainingCompletion).
 *
 * Timed Training Lab (Oct 2026): new sessions get 20 seconds of active time to label as many items as they can.
 * The countdown starts when the first item is on screen, runs only while the Training Lab is the active screen and
 * the tab is visible (pause / hidden tab stop it), is saved about once a second (a refresh resumes with the time
 * left, never a fresh 20 s), and at 0 locks the buttons and builds the model from every answer given. After the
 * first pass through the session's balanced set the same items repeat (see timedTrainingItem). Older untimed
 * sessions (no timeLimitSeconds) keep the original 10-item flow.
 */
export class TrainingController {
  readonly preview: ItemPreview;
  private sessionId: string | null = null;
  private record: TrainingRecord | null = null;
  private index = -1;
  private shownAt = 0;
  private shownTimestamp='';
  private busy = false;
  private starting: Promise<void> | null = null;
  private renderToken = 0;
  // ---- timed training
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastTick = 0;
  private active = 0;               // active seconds used (persisted in training.activeSeconds)
  private lastSaved = 0;
  private shownLeft = -1;
  private expired = false;
  /** After a 0-answer attempt: the clock waits at 20 s until the student's first answer. */
  private waitingForFirst = false;
  private shownPerf = 0;
  /** Ignore answers this soon after a new item appears (a double click must not label the next item). */
  static readonly MIN_ANSWER_MS = 250;
  private readonly flush = () => { if (this.sessionId && this.timed) this.store.saveTrainingTime(this.sessionId, this.active); };

  constructor(
    private readonly ui: Application,
    private readonly catalog: ItemCatalog,
    private readonly assets: ItemAssetLibrary,
    private readonly truth: GroundTruth,
    private readonly store: ItemSessionStore,
    private readonly config: SelectionConfig = DEFAULT_SELECTION,
  ) {
    this.preview = new ItemPreview(ui.trainingStage);
    ui.addClassificationListener((e) => void this.classify(e));
    ui.state.subscribe((s) => {
      const inTraining = s.screen === 'TRAINING';
      this.preview.setActive(inTraining && s.current === 'TRAINING');
      this.preview.setReduceMotion(ui.preferences.reduceMotion);
      if (inTraining && ui.session && !ui.session.trainingComplete && ui.session.id !== this.sessionId && !this.starting) {
        this.starting = this.start(ui.session.id).finally(() => { this.starting = null; });
      }
      if (s.screen === 'MAIN_MENU') { this.flush(); this.stopClock(); this.sessionId = null; this.record = null; this.index = -1; this.expired = false; this.waitingForFirst = false; this.preview.setModel(null); }
    });
  }

  /** Current item id on screen (tests/diagnostics). */
  get currentItemId(): ItemId | null { return this.record && this.index >= 0 ? this.record.order[this.index] ?? null : null; }
  get trainingRecord(): TrainingRecord | null { return this.record; }
  /** The session's balanced first-pass set (timed sessions repeat it after the first pass). */
  get firstPassItems(): ItemId[] | null { return this.sessionId && this.timed ? this.base(this.sessionId) : this.record?.order ?? null; }
  /** Timed training diagnostics (tests): seconds left, or null for untimed sessions. */
  get timeLeft(): number | null { return this.timed ? Math.max(0, this.record!.timeLimitSeconds! - this.active) : null; }
  get timerRunning(): boolean { return this.timed && this.running(); }
  private get timed(): boolean { return !!this.record && this.record.timeLimitSeconds !== undefined; }
  private running(): boolean {
    return !!this.record && !this.record.completed && !this.expired && !this.waitingForFirst && this.index >= 0 && this.active < (this.record.timeLimitSeconds ?? Infinity)
      && this.ui.state.snapshot.current === 'TRAINING' && !(typeof document !== 'undefined' && document.hidden);
  }
  /** One clock for the whole session: never restarts per item, pauses with the game / hidden tab, never negative. */
  private tick(): void {
    const now = performance.now(), dt = Math.min(0.5, Math.max(0, (now - this.lastTick) / 1000)); this.lastTick = now;
    if (!this.timed || !this.sessionId) return;
    if (this.running()) {
      this.active = Math.min(this.record!.timeLimitSeconds!, this.active + dt);
      if (this.active - this.lastSaved >= 1) { this.lastSaved = this.active; this.flush(); }
    }
    const left = Math.ceil(Math.max(0, this.record!.timeLimitSeconds! - this.active) - 1e-9);
    if (left !== this.shownLeft) { this.shownLeft = left; this.ui.setTrainingTime(left); }
    if (left <= 0 && !this.expired && !this.record!.completed) void this.expire();
  }
  private startClock(): void {
    if (this.timer || typeof setInterval !== 'function') return;
    this.lastTick = performance.now(); this.timer = setInterval(() => this.tick(), 100);
    if (typeof window !== 'undefined') { window.addEventListener('pagehide', this.flush); document.addEventListener('visibilitychange', this.flush); }
  }
  private stopClock(): void {
    if (this.timer) clearInterval(this.timer); this.timer = null;
    if (typeof window !== 'undefined') { window.removeEventListener('pagehide', this.flush); document.removeEventListener('visibilitychange', this.flush); }
  }
  private async expire(): Promise<void> {
    this.expired = true; this.flush(); this.ui.setTrainingTime(0);
    // wait for an answer that is being saved right now, so it is counted
    for (let i = 0; i < 50 && this.busy; i++) await new Promise((r) => setTimeout(r, 20));
    if (!this.record!.responses.length) { this.retryEmpty(); return; }
    await this.finish('time');
  }
  /** 0 answers when time ran out: no model is built; a fresh 20 s attempt starts with the student's first answer. */
  private retryEmpty(): void {
    const sessionId = this.sessionId!, base = this.record!.order.slice(0, this.record!.baseCount ?? this.record!.order.length);
    this.record = this.store.restartEmptyTraining(sessionId, timedTrainingItem(base.length ? base : this.record!.order, 0, sessionId));
    this.active = 0; this.lastSaved = 0; this.expired = false; this.waitingForFirst = true; this.shownLeft = -1;
    this.ui.notify('Time’s up — Munch needs at least one example! Press Food or Not Food to start a new 20-second round.', 'warning');
    this.show(0, 'Time’s up! Munch needs at least one example. Your 20 seconds start with your first answer.');
  }

  private async start(sessionId: string): Promise<void> {
    this.sessionId = sessionId;
    let record = this.store.get(sessionId).training;
    const available = new Set(this.catalog.ids);
    if (!record || record.order.some((id) => !available.has(id))) {
      // new sessions: the timed lab. The first pass is the usual balanced set; it is stored as the first `baseCount`
      // plan entries as items are shown, so the plan always equals what was actually presented.
      // Oct 2026: the whole training pool (37 items) in a balanced food / non-food order, so students see as many
      // DIFFERENT items as they can in 20 s; catalogs without the expansion fall back to the 10-item simple-v2 set
      const pool = selectTimedTrainingPool(this.truth, available, sessionId);
      const strategy = pool.length ? POOL_SELECTION_STRATEGY : TIMED_SELECTION_STRATEGY;
      const base = pool.length ? pool : selectSimpleTrainingItems(this.truth, available, sessionId);
      this.baseBySession.set(sessionId, base);
      record = this.store.startTraining(sessionId, [base[0]], strategy, { timeLimitSeconds: TRAINING_TIME_LIMIT_SECONDS, baseCount: base.length });
    }
    this.record = record;
    if (record.timeLimitSeconds !== undefined) {
      this.active = record.activeSeconds ?? 0; this.lastSaved = this.active; this.expired = false; this.shownLeft = -1;
      this.waitingForFirst = false;
      void this.assets.preload(this.base(sessionId));
      if (record.completed) { await this.finish(); return; }
      if (this.active >= record.timeLimitSeconds) { this.index = record.responses.length; await this.expire(); return; }   // refreshed after time ran out
      this.startClock();
      this.show(record.responses.length);
      return;
    }
    void this.assets.preload(record.order);  // background; the current item loads first anyway
    if (record.completed || record.responses.length >= record.order.length) { await this.finish(); return; }
    this.show(record.responses.length);
  }

  private readonly baseBySession = new Map<string, ItemId[]>();
  /** The session's first-pass set (recomputed deterministically after a reload). */
  private base(sessionId: string): ItemId[] {
    let b = this.baseBySession.get(sessionId);
    if (!b) {   // sessions keep the selection they started with (older timed sessions used simple-v2)
      const available = new Set(this.catalog.ids);
      b = this.record?.selectionStrategy === POOL_SELECTION_STRATEGY ? selectTimedTrainingPool(this.truth, available, sessionId) : selectSimpleTrainingItems(this.truth, available, sessionId);
      this.baseBySession.set(sessionId, b);
    }
    return b;
  }
  private show(index: number, instruction?: string): void {
    if (this.timed && this.record!.order.length <= index) this.record = this.store.appendTrainingItem(this.sessionId!, timedTrainingItem(this.base(this.sessionId!), index, this.sessionId!), index);
    const record = this.record!; this.index = index; this.shownPerf = typeof performance !== 'undefined' ? performance.now() : 0;
    const id = record.order[index]; const item = this.catalog.get(id)!;
    const token = ++this.renderToken;
    this.ui.setTraining({
      item: { id, displayName: item.displayName, features: FEATURE_KEYS.map((k) => ({ key: k, label: FEATURE_LABELS[k].label, icon: FEATURE_LABELS[k].icon, value: item.features[k] })),
        size: `${[item.dimensionsM.width, item.dimensionsM.height, item.dimensionsM.depth].map((x) => Math.max(1, Math.round(x * 100))).join(' × ')} cm` },
      progress: this.progress(),
      instruction: instruction ?? (this.timed ? 'Quick! Is this Food or Not Food? Teach Munch as many as you can.' : 'Look closely, then decide: is this Food or Not Food?'),
      loading: !this.assets.isLoaded(id),
    });
    this.shownAt = this.ui.research.activeTime(this.sessionId!,'TRAINING');this.shownTimestamp=new Date().toISOString();
    this.ui.research.record(this.sessionId!,'training_item_presented',{itemId:id,at:this.shownTimestamp,metadata:{order:index},dedupeKey:'presentation:'+index+':'+this.shownTimestamp});
    void this.assets.createInstance(id).then((model) => {
      if (token !== this.renderToken) return;
      this.ui.setTrainingLoading(false, model ? undefined : 'The 3D model could not load — use the name and clues instead.');
      this.preview.setModel(model);
      emitAudio({type:'training-item'});
    });
  }

  private progress() {
    const r = this.record!.responses;
    const timeLeft = this.timed ? Math.max(0, Math.ceil(this.record!.timeLimitSeconds! - this.active - 1e-9)) : null;
    return { completed: r.length, total: this.record!.order.length, food: r.filter((x) => x.studentLabel === 'food').length, nonFood: r.filter((x) => x.studentLabel === 'non-food').length, timeLeft };
  }

  private async classify(e: ClassificationEvent): Promise<void> {
    const record = this.record, sessionId = this.sessionId;
    if (!record || !sessionId || this.busy || e.itemId !== this.currentItemId || this.ui.state.snapshot.current !== 'TRAINING') return;
    if (this.timed && (this.expired || record.completed)) return;   // no answers after time is up
    if (this.timed && typeof performance !== 'undefined' && performance.now() - this.shownPerf < TrainingController.MIN_ANSWER_MS) return;   // double-click guard
    this.busy = true;
    if (this.waitingForFirst) { this.waitingForFirst = false; this.lastTick = performance.now(); }   // retry round: the clock starts with this answer
    try {
      const item = this.catalog.get(e.itemId)!;
      const now = new Date();
      this.record = this.store.recordResponse(sessionId, {
        itemId: e.itemId, order: this.index, studentLabel: e.choice,
        ...(this.truth.label(e.itemId)?{groundTruthLabel:this.truth.label(e.itemId),answerCorrect:e.choice===(this.truth.label(e.itemId)==='food'?'food':'non-food')}:{}), featuresShown: { ...item.features },
        shownAt:this.shownTimestamp, answeredAt:now.toISOString(), responseTimeBasis:'foreground-active',
        responseSeconds: Math.max(0,this.ui.research.activeTime(sessionId,'TRAINING')-this.shownAt)/1000,
      });
      // echo the student's own choice (never whether it was "right")
      const ack = `${item.displayName}: you taught Munch “${e.choice === 'food' ? 'Food' : 'Not Food'}”.`;
      if (this.timed) {
        if (this.expired) return;                         // time ran out while saving: expire() finishes
        this.show(this.record.responses.length);          // next item at once (no delay in the timed lab)
        this.ui.acknowledgeTrainingChoice(ack, false); this.ui.setTrainingTime(Math.max(0, Math.ceil(this.record.timeLimitSeconds! - this.active - 1e-9)));
        return;
      }
      this.ui.acknowledgeTrainingChoice(ack);
      await new Promise((r) => setTimeout(r, 650));
      if (this.record.responses.length >= this.record.order.length) await this.finish();
      else this.show(this.record.responses.length);
    } catch (err) {
      console.error(err); this.ui.notify('Your answer could not be saved. Please try again.', 'warning');
    } finally { this.busy = false; }
  }

  private async finish(reason?: 'time' | 'all-items'): Promise<void> {
    if (!this.sessionId || !this.record) return;
    if (!this.record.responses.length) { this.ui.notify('Teach Munch at least one example before continuing.', 'warning'); return; }
    this.stopClock(); this.flush();
    this.store.trainModel(this.sessionId, this.catalog);   // one example per item (latest label); every answer stays recorded
    this.record = this.store.completeTraining(this.sessionId, reason ?? (this.timed ? 'time' : 'all-items'));
    this.index = -1; this.preview.setModel(null);
    this.ui.setTrainingCompletion({ exampleCount: this.record.responses.length, completed: true });
    try { await this.ui.showTrainingCompletion(); }
    catch (err) { console.error(err); this.ui.notify('Training finished, but progress could not be saved. Please try again.', 'warning'); }
  }

  dispose(): void { this.stopClock(); this.preview.dispose(); }
}
