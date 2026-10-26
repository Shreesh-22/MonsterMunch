import { stableRecordId } from '../research/schema';
import type { ResearchRecorder } from '../research/ResearchRecorder';
import { ItemKNN, featureInput } from './KNN';
import { predictionResults, type PredictionRecord } from './PredictionResults';
import {scoreFromPredictions} from './Challenge';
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

  /** Start training. With `timeLimitSeconds` the lab is timed: `order` holds only the first item, later items are
   *  appended one at a time as they are shown (see appendTrainingItem), so the plan is exactly what was presented. */
  startTraining(sessionId: string, order: ItemId[], strategy: string, timed?: { timeLimitSeconds: number; baseCount: number; timingMode?: 'per-item' | 'session'; itemSequence?: ItemId[] }): TrainingRecord {
    const record=this.update(sessionId, (s) => { s.training = { order: [...order], selectionStrategy: strategy, responses: [], completed: false, startedAt: new Date().toISOString(), ...(timed ? { timeLimitSeconds: timed.timeLimitSeconds, activeSeconds: 0, baseCount: timed.baseCount, ...(timed.timingMode?{timingMode:timed.timingMode,itemSequence:[...timed.itemSequence!],...(timed.timingMode==='per-item'?{itemActiveSeconds:0}:{})}:{}) } : {}) }; }).training!;
    this.research?.record(sessionId,'training_started',{at:record.startedAt,metadata:{count:timed?timed.baseCount:order.length,strategy,...(timed?{timeLimitSeconds:timed.timeLimitSeconds,timed:true,...(timed.timingMode?{timeLimitScope:timed.timingMode==='per-item'?'item':'session',withoutReplacement:true}:{})}:{})},dedupeKey:'training_started:'+record.startedAt});return record;
  }
  /** Add the next presented item; per-item sessions enforce the saved sequence without repeats. */
  appendTrainingItem(sessionId: string, itemId: ItemId, expectedLength: number): TrainingRecord {
    return this.update(sessionId, (s) => {
      const t = s.training; if (!t || t.completed) throw new Error('Training is not active.');
      if(t.itemSequence&&(t.itemSequence[expectedLength]!==itemId||(t.order.length===expectedLength&&t.order.includes(itemId))))throw new Error('Training item is repeated or outside the saved sequence.');
      if (t.order.length === expectedLength) t.order.push(itemId);   // idempotent: a second call for the same slot does nothing
    }).training!;
  }
  /** Persist the original per-item presentation time, without restarting it on recovery. */
  markTrainingItemShown(sessionId: string, at: string): TrainingRecord {
    return this.update(sessionId,s=>{if(s.training?.timingMode==='per-item'&&!s.training.completed)s.training.currentItemShownAt??=at;}).training!;
  }
  /** Persist total active seconds and, for per-item sessions, the current item countdown. */
  saveTrainingTime(sessionId: string, activeSeconds: number, itemActiveSeconds?: number): TrainingRecord | null {
    return this.update(sessionId, (s) => {
      const t = s.training; if (!t || t.completed || t.timeLimitSeconds === undefined) return;
      t.activeSeconds = Math.min(t.timingMode==='per-item'?Infinity:t.timeLimitSeconds, Math.max(t.activeSeconds ?? 0, Math.round(activeSeconds * 1000) / 1000));
      if(t.timingMode==='per-item'&&itemActiveSeconds!==undefined)t.itemActiveSeconds=Math.min(t.timeLimitSeconds,Math.max(t.itemActiveSeconds??0,Math.round(itemActiveSeconds*1000)/1000));
    }).training;
  }
  /** Timed training that ended with no answers: start a fresh 30 s attempt (nothing is discarded — there was nothing). */
  restartEmptyTraining(sessionId: string, firstItem: ItemId): TrainingRecord {
    const record = this.update(sessionId, (s) => {
      const t = s.training; if (!t || t.completed || t.responses.length) throw new Error('Only an empty training attempt can be restarted.');
      t.order = [firstItem]; t.activeSeconds = 0; t.startedAt = new Date().toISOString();
    }).training!;
    this.research?.record(sessionId,'training_started',{at:record.startedAt,metadata:{count:record.baseCount??0,strategy:record.selectionStrategy,timeLimitSeconds:record.timeLimitSeconds??null,timed:true,retryAfterNoResponses:true},dedupeKey:'training_started:'+record.startedAt});
    return record;
  }
  /** Append the student's answer. Rejects duplicates for the same position (double clicks). */
  recordResponse(sessionId: string, response: TrainingResponse): TrainingRecord {
    const record=this.update(sessionId, (s) => {
      const t = s.training; if (!t) throw new Error('Training has not started for this session.');
      if (t.completed || t.order[response.order] !== response.itemId || t.responses.some((r) => r.order === response.order)) throw new Error('Response does not match the next training item.');
      const attempt = t.responses.filter((r) => r.itemId === response.itemId).length + 1;
      if(t.timingMode==='per-item'){t.itemActiveSeconds=0;delete t.currentItemShownAt;}
      t.responses.push({ ...response, attempt, responseId:response.responseId??stableRecordId(sessionId,'training',String(response.order)), featuresShown: { ...response.featuresShown } });
    }).training!;
    this.research?.record(sessionId,'training_label_submitted',{itemId:response.itemId,at:response.answeredAt,metadata:{responseId:stableRecordId(sessionId,'training',String(response.order)),order:response.order,studentLabel:response.studentLabel,responseSeconds:response.responseSeconds,attempt:record.responses[record.responses.length-1]?.attempt??1,repeat:(record.responses[record.responses.length-1]?.attempt??1)>1},dedupeKey:'training-label:'+response.order});return record;
  }
  completeTraining(sessionId: string, endReason?: 'time' | 'all-items'): TrainingRecord {
    const record=this.update(sessionId, (s) => { if (s.training) { s.training.completed = true; s.training.completedAt ??= new Date().toISOString(); if (endReason) s.training.endReason ??= endReason; if (endReason === 'time' && s.training.timeLimitSeconds !== undefined) {if(s.training.timingMode==='per-item')s.training.itemActiveSeconds=s.training.timeLimitSeconds;else s.training.activeSeconds=s.training.timeLimitSeconds;} } }).training!;
    const distinct = new Set(record.responses.map((r) => r.itemId)).size;
    this.research?.record(sessionId,'training_completed',{metadata:{count:record.responses.length,distinctItems:distinct,repeatResponses:record.responses.length-distinct,modelExamples:distinct,...(record.timeLimitSeconds!==undefined?{timeLimitSeconds:record.timeLimitSeconds,activeSeconds:record.activeSeconds??null,...(record.timingMode?{timeLimitScope:record.timingMode==='per-item'?'item':'session',...(record.timingMode==='per-item'?{itemActiveSeconds:record.itemActiveSeconds??null}:{})}:{}),endReason:record.endReason??null}:{})},dedupeKey:'training_completed'});return record;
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
    this.research?.record(sessionId,'session_completed',{at:data.gameplayCompletedAt,metadata:{predictions:data.predictions?.length??0,accuracy:data.finalAccuracy??0,gameScore:scoreFromPredictions(data.predictions??[]).score},dedupeKey:'session_completed'+(this.get(sessionId).round?':'+this.get(sessionId).round:'')});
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
  /** The current round's challenge timer, created on first use (300 s of real play). A round saved with an older
   *  limit keeps it, so resuming never changes the rules mid-round. */
  challenge(sessionId: string, limitSeconds = 300): import('./types').ChallengeState {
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
      const ch = s.challenge ?? (s.challenge = { version: 1, limitSeconds: 300, activeSeconds: 0, startedAt: new Date().toISOString() });
      if (ch.endedAt) return;
      ch.activeSeconds = Math.min(ch.limitSeconds, Math.max(ch.activeSeconds, activeSeconds)); if (reason === 'time') ch.activeSeconds = ch.limitSeconds;
      ch.endedAt = new Date().toISOString(); ch.endReason = reason;
    }).challenge!;
    this.research?.record(sessionId, 'ui_action', { metadata: { action: 'challenge_ended', reason: c.endReason ?? null, activeSeconds: c.activeSeconds, limitSeconds: c.limitSeconds, round: this.get(sessionId).round ?? 0 }, dedupeKey: `challenge_ended:${this.get(sessionId).round ?? 0}` });
    return c;
  }
  /**
   * Play Again: archive this round (encounters, predictions, layout, timer) and start a fresh one with the SAME
   * trained model. Nothing is deleted; the next round gets a new random layout and a full 300 s.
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

  /** Student-taught examples for KNN — student labels only, no ground truth.
   *  Timed training can show an item more than once: the model gets ONE example per item, carrying the student's
   *  most recent label for it (every answer, including earlier ones, stays in `training.responses` for research).
   *  Examples keep presentation order (by that latest answer). Without repeats this is exactly every response. */
  studentExamples(sessionId: string): StudentTrainingExample[] {
    const latest = new Map<ItemId, TrainingResponse>();
    for (const r of this.get(sessionId).training?.responses ?? []) { const prev = latest.get(r.itemId); if (!prev || r.order > prev.order) latest.set(r.itemId, r); }
    return [...latest.values()].sort((a, b) => a.order - b.order).map((r) => ({ itemId: r.itemId, features: { ...r.featuresShown }, studentLabel: r.studentLabel, order: r.order }));
  }
}
