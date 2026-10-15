import { ItemKNN, featureInput } from './KNN';
import { predictionResults, type PredictionRecord } from './PredictionResults';
import type { ItemCatalog } from './ItemCatalog';
import type { EncounterLogEntry, ItemId, ItemSessionData, StudentTrainingExample, TrainingRecord, TrainingResponse } from './types';

/**
 * Per-session item data, saved next to the existing session store (`mmc.sessions.v1`) using the same conventions:
 * browser localStorage, versioned JSON, keyed by the random session id (never by name). No personal data, no network.
 * Old saves without item data simply start with an empty record, so existing progress stays compatible.
 */
export const ITEM_STORE_KEY = 'mmc.items.v1';
const MAX_ENCOUNTERS = 500;

interface StoreFile { version: 1; sessions: Record<string, ItemSessionData> }

export class ItemSessionStore {
  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {}

  private readAll(): StoreFile {
    const raw = this.storage.getItem(ITEM_STORE_KEY);
    if (!raw) return { version: 1, sessions: {} };
    try {
      const d = JSON.parse(raw) as StoreFile;
      if (d?.version === 1 && d.sessions && typeof d.sessions === 'object') return d;
    } catch { /* fall through */ }
    // keep unreadable data for inspection instead of silently losing it
    try { this.storage.setItem(`${ITEM_STORE_KEY}.unreadable.${Date.now()}`, raw); } catch { /* storage full */ }
    return { version: 1, sessions: {} };
  }
  private writeAll(file: StoreFile): void { this.storage.setItem(ITEM_STORE_KEY, JSON.stringify(file)); }

  get(sessionId: string): ItemSessionData {
    const s = this.readAll().sessions[sessionId];
    return s && s.sessionId === sessionId ? { ...s, training: s.training ?? null, encounters: Array.isArray(s.encounters) ? s.encounters : [], sessionId } : { sessionId, training: null, encounters: [] };
  }
  private update(sessionId: string, fn: (s: ItemSessionData) => void): ItemSessionData {
    const file = this.readAll(); const s = file.sessions[sessionId] ?? { sessionId, training: null, encounters: [] };
    fn(s); file.sessions[sessionId] = s; this.writeAll(file); return s;
  }

  startTraining(sessionId: string, order: ItemId[], strategy: string): TrainingRecord {
    return this.update(sessionId, (s) => { s.training = { order: [...order], selectionStrategy: strategy, responses: [], completed: false, startedAt: new Date().toISOString() }; }).training!;
  }
  /** Append the student's answer. Rejects duplicates for the same position (double clicks). */
  recordResponse(sessionId: string, response: TrainingResponse): TrainingRecord {
    return this.update(sessionId, (s) => {
      const t = s.training; if (!t) throw new Error('Training has not started for this session.');
      if (t.completed || t.order[response.order] !== response.itemId || t.responses.some((r) => r.order === response.order)) throw new Error('Response does not match the next training item.');
      t.responses.push({ ...response, featuresShown: { ...response.featuresShown } });
    }).training!;
  }
  completeTraining(sessionId: string): TrainingRecord {
    return this.update(sessionId, (s) => { if (s.training) { s.training.completed = true; s.training.completedAt = new Date().toISOString(); } }).training!;
  }

  logEncounter(sessionId: string, entry: EncounterLogEntry): number {
    let index = -1;
    this.update(sessionId, (s) => { s.encounters.push({ ...entry }); if (s.encounters.length > MAX_ENCOUNTERS) s.encounters.splice(0, s.encounters.length - MAX_ENCOUNTERS); index = s.encounters.length - 1; });
    return index;
  }
  updateEncounter(sessionId: string, spawnedAt: string, itemId: ItemId, patch: Partial<EncounterLogEntry>): void {
    this.update(sessionId, (s) => { const e = [...s.encounters].reverse().find((x) => x.spawnedAt === spawnedAt && x.itemId === itemId); if (e) Object.assign(e, patch); });
  }

  trainModel(sessionId: string, catalog: ItemCatalog): ItemKNN {
    const saved = this.get(sessionId).knn;
    if (saved) return ItemKNN.restore(saved);
    const examples = this.studentExamples(sessionId).map(e => {
      const item = catalog.get(e.itemId); if (!item) throw new Error('A training item is missing.');
      return { ...e, numeric: featureInput(item).numeric };
    });
    const model = ItemKNN.train(examples);
    this.update(sessionId, s => { s.knn = model.snapshot; });
    return model;
  }
  savePrediction(sessionId: string, prediction: PredictionRecord): void {
    this.update(sessionId, s => {
      s.predictions ??= [];
      if (!s.predictions.some(p => p.itemId === prediction.itemId)) s.predictions.push(prediction);
      s.finalAccuracy = predictionResults(s.predictions, s.training?.responses.length ?? 0).accuracy;
    });
  }
  completeGameplay(sessionId: string): void {
    this.update(sessionId, s => { s.gameplayCompletedAt ??= new Date().toISOString(); s.finalAccuracy = predictionResults(s.predictions ?? [], s.training?.responses.length ?? 0).accuracy; });
  }

  /** Student-taught examples for KNN — student labels only, no ground truth. */
  studentExamples(sessionId: string): StudentTrainingExample[] {
    return (this.get(sessionId).training?.responses ?? []).map((r) => ({ itemId: r.itemId, features: { ...r.featuresShown }, studentLabel: r.studentLabel, order: r.order }));
  }
}
