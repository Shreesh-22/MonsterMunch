import { stableRecordId } from '../research/schema';
import type { ResearchRecorder } from '../research/ResearchRecorder';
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


const roundKey = (round?: number) => (round ? `r${round}:` : '');
interface StoreFile { version: 1; sessions: Record<string, ItemSessionData> }

export class ItemSessionStore {
  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage, private readonly research?: ResearchRecorder) {}

  private readAll(): StoreFile {
    const raw = this.storage.getItem(ITEM_STORE_KEY);
    if (!raw) return { version: 1, sessions: {} };
    try {
      const d = JSON.parse(raw) as StoreFile;
      if (d?.version === 1 && d.sessions && typeof d.sessions === 'object') return d;
    } catch { /* fall through */ }
    // keep unreadable data for inspection instead of silently losing it
    try { this.storage.setItem(`${ITEM_STORE_KEY}.unreadable.${Date.now()}`, raw); } catch { /* storage full */ }
    throw new Error('Item session storage is unreadable. Original records have been preserved.');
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
    const record=this.update(sessionId, (s) => { s.training = { order: [...order], selectionStrategy: strategy, responses: [], completed: false, startedAt: new Date().toISOString() }; }).training!;
    this.research?.record(sessionId,'training_started',{at:record.startedAt,metadata:{count:order.length,strategy},dedupeKey:'training_started:'+record.startedAt});return record;
  }
  /** Append the student's answer. Rejects duplicates for the same position (double clicks). */
  recordResponse(sessionId: string, response: TrainingResponse): TrainingRecord {
    const record=this.update(sessionId, (s) => {
      const t = s.training; if (!t) throw new Error('Training has not started for this session.');
      if (t.completed || t.order[response.order] !== response.itemId || t.responses.some((r) => r.order === response.order)) throw new Error('Response does not match the next training item.');
      t.responses.push({ ...response, responseId:response.responseId??stableRecordId(sessionId,'training',String(response.order)), featuresShown: { ...response.featuresShown } });
    }).training!;
    this.research?.record(sessionId,'training_label_submitted',{itemId:response.itemId,at:response.answeredAt,metadata:{responseId:stableRecordId(sessionId,'training',String(response.order)),order:response.order,studentLabel:response.studentLabel,responseSeconds:response.responseSeconds},dedupeKey:'training-label:'+response.order});return record;
  }
  completeTraining(sessionId: string): TrainingRecord {
    const record=this.update(sessionId, (s) => { if (s.training) { s.training.completed = true; s.training.completedAt ??= new Date().toISOString(); } }).training!;
    this.research?.record(sessionId,'training_completed',{metadata:{count:record.responses.length},dedupeKey:'training_completed'});return record;
  }

  logEncounter(sessionId: string, entry: EncounterLogEntry): number {
    let index = -1;
    this.update(sessionId, (s) => { s.encounters.push({ ...entry,encounterId:entry.encounterId??stableRecordId(sessionId,'encounter',JSON.stringify([entry.spawnedAt,entry.slot,entry.itemId])) }); index = s.encounters.length - 1; });
    return index;
  }
  updateEncounter(sessionId: string, spawnedAt: string, itemId: ItemId, patch: Partial<EncounterLogEntry>): void {
    this.update(sessionId, (s) => { const e = [...s.encounters].reverse().find((x) => x.spawnedAt === spawnedAt && x.itemId === itemId); if (e) Object.assign(e, patch); });
    const key=JSON.stringify([spawnedAt,itemId]);
    if(patch.noticedAt)this.research?.record(sessionId,'item_encountered',{itemId,at:patch.noticedAt,dedupeKey:'notice:'+key});
    if(patch.interactedAt)this.research?.record(sessionId,'item_inspected',{itemId,at:patch.interactedAt,dedupeKey:'inspect:'+key});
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
    this.research?.record(sessionId,'monster_action_completed',{itemId:prediction.itemId,at:prediction.recordedAt,metadata:{action:prediction.predictedLabel==='food'?'eat':'leave',animationOutcome:prediction.animationOutcome,animationCompleted:prediction.animationCompleted,correct:prediction.correct},dedupeKey:'action:'+roundKey(this.get(sessionId).round)+prediction.itemId});
  }
  completeGameplay(sessionId: string): void {
    const data=this.update(sessionId, s => { s.gameplayCompletedAt ??= new Date().toISOString(); s.finalAccuracy = predictionResults(s.predictions ?? [], s.training?.responses.length ?? 0).accuracy; });
    this.research?.record(sessionId,'session_completed',{at:data.gameplayCompletedAt,metadata:{predictions:data.predictions?.length??0,accuracy:data.finalAccuracy??0},dedupeKey:'session_completed'+(this.get(sessionId).round?':'+this.get(sessionId).round:'')});
  }

  /** The session's spawn layout; created once (random seed) the first time the main game starts. */
  spawnLayout(sessionId: string): import('./types').SpawnLayout {
    const existing = this.get(sessionId).spawnLayout; if (existing) return existing;
    const seed = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
    return this.update(sessionId, (s) => { s.spawnLayout ??= { seed, nextIndex: 0, createdAt: new Date().toISOString() }; }).spawnLayout!;
  }
  /** Reserve the next spawn index (persisted before the item appears, so a reload never reuses it). */
  nextSpawnIndex(sessionId: string): number {
    let index = 0; this.update(sessionId, (s) => { if (!s.spawnLayout) throw new Error('No spawn layout.'); index = s.spawnLayout.nextIndex++; }); return index;
  }
  /** The current round's challenge timer, created on first use (180 s of real play). A round saved with an older
   *  limit keeps it, so resuming never changes the rules mid-round. */
  challenge(sessionId: string, limitSeconds = 180): import('./types').ChallengeState {
    const existing = this.get(sessionId).challenge; if (existing) return existing;
    return this.update(sessionId, (s) => { s.challenge ??= { version: 1, limitSeconds, activeSeconds: 0, startedAt: new Date().toISOString() }; }).challenge!;
  }
  /** Persist active-play seconds (monotonic: never decreases, never exceeds the limit, frozen once ended). */
  saveChallengeTime(sessionId: string, activeSeconds: number): import('./types').ChallengeState {
    return this.update(sessionId, (s) => {
      const c = s.challenge; if (!c || c.endedAt) return;
      c.activeSeconds = Math.min(c.limitSeconds, Math.max(c.activeSeconds, Math.round(activeSeconds * 1000) / 1000));
    }).challenge!;
  }
  /** End the challenge once; later calls keep the first reason and time. */
  endChallenge(sessionId: string, reason: 'time' | 'all-items', activeSeconds: number): import('./types').ChallengeState {
    const c = this.update(sessionId, (s) => {
      const ch = s.challenge ?? (s.challenge = { version: 1, limitSeconds: 180, activeSeconds: 0, startedAt: new Date().toISOString() });
      if (ch.endedAt) return;
      ch.activeSeconds = Math.min(ch.limitSeconds, Math.max(ch.activeSeconds, activeSeconds)); if (reason === 'time') ch.activeSeconds = ch.limitSeconds;
      ch.endedAt = new Date().toISOString(); ch.endReason = reason;
    }).challenge!;
    this.research?.record(sessionId, 'ui_action', { metadata: { action: 'challenge_ended', reason: c.endReason ?? null, activeSeconds: c.activeSeconds, limitSeconds: c.limitSeconds, round: this.get(sessionId).round ?? 0 }, dedupeKey: `challenge_ended:${this.get(sessionId).round ?? 0}` });
    return c;
  }
  /**
   * Play Again: archive this round (encounters, predictions, layout, timer) and start a fresh one with the SAME
   * trained model. Nothing is deleted; the next round gets a new random layout and a full 80 s.
   */
  startNewRound(sessionId: string): number {
    let round = 0;
    this.update(sessionId, (s) => {
      if (!s.challenge?.endedAt && !s.gameplayCompletedAt) throw new Error('The current challenge has not ended.');
      s.pastRounds ??= [];
      s.pastRounds.push({ round: s.round ?? 0, encounters: s.encounters, predictions: s.predictions ?? [], spawnLayout: s.spawnLayout, challenge: s.challenge, finalAccuracy: s.finalAccuracy, gameplayCompletedAt: s.gameplayCompletedAt });
      round = (s.round ?? 0) + 1; s.round = round;
      s.encounters = []; s.predictions = []; delete s.spawnLayout; delete s.challenge; delete s.finalAccuracy; delete s.gameplayCompletedAt;
    });
    this.research?.record(sessionId, 'ui_action', { metadata: { action: 'challenge_play_again', round }, dedupeKey: `play_again:${round}` });
    return round;
  }
  /** Post-training gameplay tutorial (shown once per session, before the first challenge). */
  tutorialDone(sessionId: string): boolean { return !!this.get(sessionId).tutorial; }
  setTutorialDone(sessionId: string, how: 'completed' | 'skipped' | 'unavailable'): void {
    this.update(sessionId, (s) => { s.tutorial ??= { endedAt: new Date().toISOString(), how }; });
  }
  /** Decision speed for the timed challenge: Fast (~5 s) unless the student chose Learning (~9 s). */
  knnMode(sessionId: string): 'learning' | 'fast' { return this.get(sessionId).knnMode ?? 'fast'; }
  setKnnMode(sessionId: string, mode: 'learning' | 'fast'): void { this.update(sessionId, (s) => { s.knnMode = mode; }); }

  /** Student-taught examples for KNN — student labels only, no ground truth. */
  studentExamples(sessionId: string): StudentTrainingExample[] {
    return (this.get(sessionId).training?.responses ?? []).map((r) => ({ itemId: r.itemId, features: { ...r.featuresShown }, studentLabel: r.studentLabel, order: r.order }));
  }
}
