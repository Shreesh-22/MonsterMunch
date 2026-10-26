import { emitAudio } from '../audio/events';
import type { Application } from '../ui/Application';
import type { ClassificationEvent } from '../ui/contracts';
import type { ItemCatalog } from './ItemCatalog';
import type { ItemAssetLibrary } from './ItemAssetLibrary';
import type { GroundTruth } from './GroundTruth';
import type { ItemSessionStore } from './ItemSessionStore';
import { ItemPreview } from './ItemPreview';
import { DEFAULT_SELECTION, UNIQUE_TRAINING_STRATEGY, TRAINING_ITEM_TIME_LIMIT_SECONDS, selectUniqueTrainingPool, POOL_SELECTION_STRATEGY, TIMED_SELECTION_STRATEGY, TRAINING_TIME_LIMIT_SECONDS, selectSimpleTrainingItems, selectTimedTrainingPool, timedTrainingItem, type SelectionConfig } from './TrainingSelection';
import { FEATURE_KEYS, type ItemFeatures, type ItemId, type TrainingRecord } from './types';

/** Student-friendly labels for the feature cards (middle-school wording). */
export const FEATURE_LABELS: Record<keyof ItemFeatures, { label: string; icon: string }> = {
  smell: { label: 'Smell', icon: '👃' },
  texture: { label: 'Texture', icon: '✋' },
  softness: { label: 'Soft or hard?', icon: '🤏' },
  color: { label: 'Color', icon: '🎨' },
  shape: { label: 'Shape', icon: '🔷' },
};

/** New adventures: a saved shuffle of the 37 eligible training IDs, without replacement.
 * The entire lab receives 15 foreground-active seconds; a timeout ends training from actual answers only.
 * Legacy saves retain their existing whole-lab timing and sequence for faithful recovery.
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
  private elapsed = 0;             // whole-lab active seconds for per-item sessions
  private lastSaved = 0;
  private shownLeft = -1;
  private expired = false;
  /** After a 0-answer attempt: the clock waits at 20 s until the student's first answer. */
  private waitingForFirst = false;
  private shownPerf = 0;
  /** Ignore answers this soon after a new item appears (a double click must not label the next item). */
  static readonly MIN_ANSWER_MS = 250;
  private readonly flush = () => { if (this.sessionId && this.timed) this.store.saveTrainingTime(this.sessionId, this.perItem?this.elapsed:this.active, this.active); };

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
  /** Saved eligible sequence for new sessions; legacy first-pass set for old sessions. */
  get firstPassItems(): ItemId[] | null { return this.sessionId && this.timed ? this.base(this.sessionId) : this.record?.order ?? null; }
  /** Timed training diagnostics (tests): seconds left, or null for untimed sessions. */
  get timeLeft(): number | null { return this.timed ? Math.max(0, this.record!.timeLimitSeconds! - this.active) : null; }
  get timerRunning(): boolean { return this.timed && this.running(); }
  private get perItem(): boolean { return this.record?.timingMode==='per-item'; }
  private get timed(): boolean { return !!this.record && this.record.timeLimitSeconds !== undefined; }
  private running(): boolean {
    return !!this.record && !this.record.completed && !this.expired && !this.waitingForFirst && this.index >= 0 && this.active < (this.record.timeLimitSeconds ?? Infinity)
      && this.ui.state.snapshot.current === 'TRAINING' && !(typeof document !== 'undefined' && document.hidden);
  }
  /** Foreground-active clock; new sessions reset per item, legacy sessions keep their whole-lab clock. */
  private tick(): void {
    const now = performance.now(), dt = Math.min(0.5, Math.max(0, (now - this.lastTick) / 1000)); this.lastTick = now;
    if (!this.timed || !this.sessionId) return;
    if (this.running()) {
      this.active = Math.min(this.record!.timeLimitSeconds!, this.active + dt);
      this.elapsed += dt;
      const used=this.perItem?this.elapsed:this.active;
      if (used - this.lastSaved >= 1) { this.lastSaved = used; this.flush(); }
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
    if (!this.record!.responses.length) {
      if(this.record?.itemSequence){this.stopClock();this.record=this.store.completeTraining(this.sessionId!,'time');this.ui.setTrainingCompletion({exampleCount:0,completed:false});this.ui.notify('Time’s up — no answers were saved. Press Escape and return to the main menu to start a new adventure.', 'warning');return;}
      this.retryEmpty(); return;
    }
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
      const base=selectUniqueTrainingPool(this.truth,available,sessionId);
      if(!base.length){this.ui.notify('No training items are available. Return to the main menu.', 'warning');return;}
      this.baseBySession.set(sessionId,base);
      record=this.store.startTraining(sessionId,[base[0]],UNIQUE_TRAINING_STRATEGY,{timeLimitSeconds:TRAINING_ITEM_TIME_LIMIT_SECONDS,baseCount:base.length,timingMode:'session',itemSequence:base});
    }
    this.record = record;
    if (record.timeLimitSeconds !== undefined) {
      this.active = this.perItem?(record.itemActiveSeconds??0):(record.activeSeconds??0); this.elapsed=record.activeSeconds??0; this.lastSaved = this.elapsed; this.expired = false; this.shownLeft = -1;
      this.waitingForFirst = false;
      void this.assets.preload(this.base(sessionId));
      if (record.completed) {
        if(record.itemSequence&&!record.responses.length){this.show(Math.max(0,record.order.length-1));this.ui.setTrainingTime(0);this.ui.notify('This training attempt ended without answers. Press Escape and return to the main menu to start a new adventure.','warning');return;}
        await this.finish(); return;
      }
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
    if(this.record?.itemSequence)return [...this.record.itemSequence];
    let b = this.baseBySession.get(sessionId);
    if (!b) {   // sessions keep the selection they started with (older timed sessions used simple-v2)
      const available = new Set(this.catalog.ids);
      b = this.record?.selectionStrategy === POOL_SELECTION_STRATEGY ? selectTimedTrainingPool(this.truth, available, sessionId) : selectSimpleTrainingItems(this.truth, available, sessionId);
      this.baseBySession.set(sessionId, b);
    }
    return b;
  }
  private show(index: number, instruction?: string): void {
    if (this.timed && this.record!.order.length <= index) this.record = this.store.appendTrainingItem(this.sessionId!, this.record!.itemSequence?this.base(this.sessionId!)[index]:timedTrainingItem(this.base(this.sessionId!), index, this.sessionId!), index);
    const record = this.record!; this.index = index; this.shownPerf = typeof performance !== 'undefined' ? performance.now() : 0;
    const id = record.order[index]; const item = this.catalog.get(id)!;
    const token = ++this.renderToken;
    this.ui.setTraining({
      item: { id, displayName: item.displayName, features: FEATURE_KEYS.map((k) => ({ key: k, label: FEATURE_LABELS[k].label, icon: FEATURE_LABELS[k].icon, value: item.features[k] })),
        size: `${[item.dimensionsM.width, item.dimensionsM.height, item.dimensionsM.depth].map((x) => Math.max(1, Math.round(x * 100))).join(' × ')} cm` },
      progress: this.progress(),
      instruction: instruction ?? (this.timed ? (this.perItem?'Is this Food or Not Food? You have 15 seconds for this item.':'Quick! Is this Food or Not Food? Teach Munch as many as you can.') : 'Look closely, then decide: is this Food or Not Food?'),
      loading: !this.assets.isLoaded(id),
    });
    this.shownAt = this.ui.research.activeTime(this.sessionId!,'TRAINING');const presentedAt=new Date().toISOString();
    if(this.perItem)this.record=this.store.markTrainingItemShown(this.sessionId!,presentedAt);
    this.shownTimestamp=this.perItem?(this.record!.currentItemShownAt??presentedAt):presentedAt;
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
      this.flush();
      this.record = this.store.recordResponse(sessionId, {
        itemId: e.itemId, order: this.index, studentLabel: e.choice,
        ...(this.truth.label(e.itemId)?{groundTruthLabel:this.truth.label(e.itemId),answerCorrect:e.choice===(this.truth.label(e.itemId)==='food'?'food':'non-food')}:{}), featuresShown: { ...item.features },
        shownAt:this.shownTimestamp, answeredAt:now.toISOString(), responseTimeBasis:'foreground-active',
        responseSeconds: this.perItem?this.active:Math.max(0,this.ui.research.activeTime(sessionId,'TRAINING')-this.shownAt)/1000,
      });
      // echo the student's own choice (never whether it was "right")
      const ack = `${item.displayName}: you taught Munch “${e.choice === 'food' ? 'Food' : 'Not Food'}”.`;
      if (this.timed) {
        if (this.expired) return;                         // time ran out while saving: expire() finishes
        if(this.perItem){
          if(this.record.responses.length>=this.base(sessionId).length){await this.finish('all-items');return;}
          this.active=0;this.shownLeft=-1;this.lastTick=performance.now();
        }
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
