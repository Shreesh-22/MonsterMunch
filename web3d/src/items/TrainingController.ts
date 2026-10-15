import type { Application } from '../ui/Application';
import type { ClassificationEvent } from '../ui/contracts';
import type { ItemCatalog } from './ItemCatalog';
import type { ItemAssetLibrary } from './ItemAssetLibrary';
import type { GroundTruth } from './GroundTruth';
import type { ItemSessionStore } from './ItemSessionStore';
import { ItemPreview } from './ItemPreview';
import { DEFAULT_SELECTION, SELECTION_STRATEGY, selectTrainingItems, type SelectionConfig } from './TrainingSelection';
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
 * picks a balanced, non-repeating set per session, shows each model + name + features (never the answer),
 * records exactly what the student chose, resumes mid-way after a reload, and reports completion through the
 * existing Application contracts (setTraining / setTrainingCompletion / showTrainingCompletion).
 */
export class TrainingController {
  readonly preview: ItemPreview;
  private sessionId: string | null = null;
  private record: TrainingRecord | null = null;
  private index = -1;
  private shownAt = 0;
  private busy = false;
  private starting: Promise<void> | null = null;
  private renderToken = 0;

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
      if (s.screen === 'MAIN_MENU') { this.sessionId = null; this.record = null; this.index = -1; this.preview.setModel(null); }
    });
  }

  /** Current item id on screen (tests/diagnostics). */
  get currentItemId(): ItemId | null { return this.record && this.index >= 0 ? this.record.order[this.index] ?? null : null; }
  get trainingRecord(): TrainingRecord | null { return this.record; }

  private async start(sessionId: string): Promise<void> {
    this.sessionId = sessionId;
    let record = this.store.get(sessionId).training;
    const available = new Set(this.catalog.ids);
    if (!record || record.order.some((id) => !available.has(id))) {
      record = this.store.startTraining(sessionId, selectTrainingItems(this.truth, available, sessionId, this.config), SELECTION_STRATEGY);
    }
    this.record = record;
    void this.assets.preload(record.order);  // background; the current item loads first anyway
    if (record.completed || record.responses.length >= record.order.length) { await this.finish(); return; }
    this.show(record.responses.length);
  }

  private show(index: number): void {
    const record = this.record!; this.index = index;
    const id = record.order[index]; const item = this.catalog.get(id)!;
    const token = ++this.renderToken;
    this.ui.setTraining({
      item: { id, displayName: item.displayName, features: FEATURE_KEYS.map((k) => ({ key: k, label: FEATURE_LABELS[k].label, icon: FEATURE_LABELS[k].icon, value: item.features[k] })) },
      progress: this.progress(),
      instruction: 'Look closely, then decide: is this Food or Not Food?',
      loading: !this.assets.isLoaded(id),
    });
    this.shownAt = performance.now();
    void this.assets.createInstance(id).then((model) => {
      if (token !== this.renderToken) return;
      this.ui.setTrainingLoading(false, model ? undefined : 'The 3D model could not load — use the name and clues instead.');
      this.preview.setModel(model);
    });
  }

  private progress() {
    const r = this.record!.responses;
    return { completed: r.length, total: this.record!.order.length, food: r.filter((x) => x.studentLabel === 'food').length, nonFood: r.filter((x) => x.studentLabel === 'non-food').length };
  }

  private async classify(e: ClassificationEvent): Promise<void> {
    const record = this.record, sessionId = this.sessionId;
    if (!record || !sessionId || this.busy || e.itemId !== this.currentItemId || this.ui.state.snapshot.current !== 'TRAINING') return;
    this.busy = true;
    try {
      const item = this.catalog.get(e.itemId)!;
      const now = new Date();
      this.record = this.store.recordResponse(sessionId, {
        itemId: e.itemId, order: this.index, studentLabel: e.choice, featuresShown: { ...item.features },
        shownAt: new Date(now.getTime() - (performance.now() - this.shownAt)).toISOString(), answeredAt: now.toISOString(),
        responseSeconds: Math.round((performance.now() - this.shownAt) / 100) / 10,
      });
      // echo the student's own choice (never whether it was "right")
      this.ui.acknowledgeTrainingChoice(`${item.displayName}: you taught Munch “${e.choice === 'food' ? 'Food' : 'Not Food'}”.`);
      await new Promise((r) => setTimeout(r, 650));
      if (this.record.responses.length >= this.record.order.length) await this.finish();
      else this.show(this.record.responses.length);
    } catch (err) {
      console.error(err); this.ui.notify('Your answer could not be saved. Please try again.', 'warning');
    } finally { this.busy = false; }
  }

  private async finish(): Promise<void> {
    if (!this.sessionId || !this.record) return;
    if (!this.record.responses.length) { this.ui.notify('Teach Munch at least one example before continuing.', 'warning'); return; }
    this.store.trainModel(this.sessionId, this.catalog);
    this.record = this.store.completeTraining(this.sessionId);
    this.index = -1; this.preview.setModel(null);
    this.ui.setTrainingCompletion({ exampleCount: this.record.responses.length, completed: true });
    try { await this.ui.showTrainingCompletion(); }
    catch (err) { console.error(err); this.ui.notify('Training finished, but progress could not be saved. Please try again.', 'warning'); }
  }

  dispose(): void { this.preview.dispose(); }
}
