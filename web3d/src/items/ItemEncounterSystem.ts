import { featureInput, type ItemKNN, type KNNPrediction } from './KNN';
import { evaluatePrediction, type PredictionRecord } from './PredictionResults';
import type { GroundTruth } from './GroundTruth';
import { renderPrediction } from './PredictionPanel';
import * as THREE from 'three';
import type { Game } from '../core/Game';
import type { CollisionGrid } from '../world/Collision';
import type { EncounterPromptView } from '../ui/contracts';
import { DEFAULT_GRIP } from '../player/MunchCharacter';
import type { ItemCatalog } from './ItemCatalog';
import type { ItemAssetLibrary } from './ItemAssetLibrary';
import type { ItemSessionStore } from './ItemSessionStore';
import { FloatingItem } from './FloatingItem';
import { gripFor, worldDisplayScale, worldDisplaySize } from './ItemDisplay';
import { rng } from './TrainingSelection';
import type { EncounterState, InteractionOutcome, InteractionState, ItemId, ItemObservation } from './types';

export interface EncounterConfig {
  /** Maximum simultaneous item instances in the city. */
  slots: number;
  /** Search rings around the spawn point for encounter spots (metres). */
  ringRadii: readonly number[];
  minSpacing: number;
  /** Required clear walkable radius around a spot, so items never sit in buildings or obstacles. */
  clearRadius: number;
  noticeDistance: number;
  interactDistance: number;
  respawnSeconds: number;
}
export const DEFAULT_ENCOUNTERS: EncounterConfig = { slots: 4, ringRadii: [5, 6.5, 8, 9.5, 11, 12.5, 14], minSpacing: 4.5, clearRadius: 0.9, noticeDistance: 7, interactDistance: 1.9, respawnSeconds: 3 };

interface Slot {
  index: number;
  position: THREE.Vector3;
  item: FloatingItem | null;
  itemId: ItemId | null;
  state: EncounterState;
  spawnedAt: string;
  respawnIn: number;
  loading: boolean;
}

export interface PromptSink { predictionStage: HTMLElement; notify(message: string, tone?: 'info'|'success'|'warning'|'danger'): void; setEncounterPrompt(view: EncounterPromptView | null): void; onEncounterAction: ((id: string) => void) | null }

/**
 * Controlled item encounters in the city (no random scattering): a few fixed, validated spots near the start point
 * each show one unseen item at a time. Inspection starts real KNN prediction, an automatic animation outcome,
 * and an explanation of the student's nearest examples. Completed predictions persist independently of outcomes.
 */
export class ItemEncounterSystem {
  readonly group = new THREE.Group();
  readonly slots: Slot[] = [];
  private queue: ItemId[] = [];
  private fading = new Set<FloatingItem>();
  private seen = new Set<ItemId>();
  private focus: Slot | null = null;
  private interaction: { slot: Slot; state: InteractionState; startedAt: THREE.Vector3; token: number; elapsed: number; prediction?: KNNPrediction; record?: PredictionRecord } | null = null;
  private token = 0;
  private active = false;
  private lastPrompt = '';
  private readonly playerXZ = new THREE.Vector2();
  private readonly tmp = new THREE.Vector2();
  private readonly update = (_t: number, dt: number) => this.tick(dt);
  reduceMotion = false;
  /** Fired when an item has been resolved (fed / left). */
  onResolved: ((itemId: ItemId, outcome: InteractionOutcome) => void) | null = null;
  /** All items have been met at least once this session. */
  onAllMet: (() => void) | null = null;

  constructor(
    private readonly game: Game,
    private readonly catalog: ItemCatalog,
    private readonly assets: ItemAssetLibrary,
    private readonly store: ItemSessionStore,
    private readonly prompt: PromptSink,
    private readonly sessionId: string,
    private readonly model: ItemKNN,
    private readonly truth: GroundTruth,
    private readonly config: EncounterConfig = DEFAULT_ENCOUNTERS,
  ) {
    this.group.name = 'ItemEncounters';
    const grid = game.grid;
    if (grid) for (const [i, p] of findEncounterSpots(grid, config).entries()) this.slots.push({ index: i, position: p, item: null, itemId: null, state: 'cleared', spawnedAt: '', respawnIn: 0.2 + i * 0.25, loading: false });
    // continue where this session left off: resolved items are not shown again
    for (const e of store.get(sessionId).encounters) if (e.outcome === 'fed' || e.outcome === 'left') this.seen.add(e.itemId);
    for (const p of store.get(sessionId).predictions ?? []) this.seen.add(p.itemId);
    const trainingIds = new Set(model.snapshot.examples.map(e => e.itemId));
    const r = rng(`${sessionId}:city`);
    this.queue = catalog.ids.filter((id) => !this.seen.has(id) && !trainingIds.has(id));
    for (let i = this.queue.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]]; }
    game.scene.add(this.group);
    game.updaters.add(this.update);
    prompt.onEncounterAction = (id) => this.act(id);
    if (!this.slots.length) console.warn('[items] no valid encounter spots found near the spawn point.');
  }

  /** Items are only present while the main game screen is active. */
  setActive(active: boolean): void {
    if (active === this.active) return;
    this.active = active;
    this.group.visible = active;
    if (!active) { this.abortInteraction(); this.setPrompt(null); }
  }

  get remaining(): number { return this.queue.length + this.slots.filter((s) => s.itemId).length; }
  get activeInstances(): number { return this.slots.filter((s) => s.item).length; }
  get interactionState(): InteractionState { return this.interaction?.state ?? 'idle'; }

  /** Gameplay snapshot of the items in the city, for a future classifier (features only — no answer key). */
  observations(): ItemObservation[] {
    return this.slots.filter((s) => s.itemId).map((s) => ({ itemId: s.itemId!, features: { ...this.catalog.get(s.itemId!)!.features }, encounterState: s.state, interactionState: this.interaction?.slot === s ? this.interaction.state : 'idle' }));
  }

  // ------------------------------------------------------------------------------------------ per frame
  private tick(dt: number): void {
    if (!this.active || !this.game.isGameplayEnabled) return;
    for (const s of this.slots) s.item?.update(dt, this.reduceMotion);
    for (const f of this.fading) f.update(dt, this.reduceMotion);
    if (!this.active) return;
    const pose = this.game.playerPose;
    if (!pose) return;
    this.playerXZ.set(pose.position.x, pose.position.z);
    let nearest: Slot | null = null, nearestD = Infinity;
    for (const s of this.slots) {
      if (!s.itemId && !s.loading) { s.respawnIn -= dt; if (s.respawnIn <= 0) void this.spawn(s); continue; }
      if (!s.item || s.state === 'interacting' || s.state === 'held' || s.state === 'consumed' || s.state === 'cleared') continue;
      const d = this.tmp.set(s.position.x, s.position.z).distanceTo(this.playerXZ);
      if (s.state === 'available' && d < this.config.noticeDistance) { s.state = 'noticed'; this.store.updateEncounter(this.sessionId, s.spawnedAt, s.itemId!, { noticedAt: new Date().toISOString() }); }
      const reach = this.config.interactDistance + s.item.displaySize * 0.5;
      const inRange = d < reach;
      if (inRange && s.state === 'noticed') s.state = 'in-range';
      else if (!inRange && s.state === 'in-range') s.state = 'noticed';
      if (inRange && d < nearestD) { nearest = s; nearestD = d; }
    }
    for (const s of this.slots) s.item?.setHighlighted(s === nearest || this.interaction?.slot === s);
    if (this.interaction?.state === 'thinking') {
      this.interaction.elapsed += dt;
      if(this.interaction.elapsed >= 1.4) void this.predictDecision();
    }
    this.focus = this.interaction ? this.interaction.slot : nearest;
    this.refreshPrompt();
  }

  private refreshPrompt(): void {
    if (!this.active || !this.game.isGameplayEnabled) { this.setPrompt(null); return; }
    const i = this.interaction, f = this.focus;
    if (i) {
      const name = this.catalog.get(i.slot.itemId!)!.displayName;
      if (i.state === 'explaining') this.setPrompt({ itemName:name, text:'Compare the clues and votes, then continue exploring.', actions:[{id:'continue',label:'Next encounter',key:'Space',tone:'primary'}] });
      else this.setPrompt({ itemName:name, text:i.state === 'thinking' ? 'Munch is comparing this item with your training examples…' : 'Watch Munch’s decision and reaction…', actions:[] });
      return;
    }
    if (f?.itemId) this.setPrompt({ itemName: this.catalog.get(f.itemId)!.displayName, text: 'Show this item to Munch.', actions: [{ id: 'inspect', label: 'Inspect', key: 'Space', tone: 'primary' }] });
    else this.setPrompt(null);
  }
  private setPrompt(view: EncounterPromptView | null): void {
    const key = view ? `${view.itemName}|${view.text}|${view.actions.map((a) => a.id).join()}` : '';
    if (key === this.lastPrompt) return; this.lastPrompt = key; this.prompt.setEncounterPrompt(view);
  }

  // ------------------------------------------------------------------------------------------ spawning
  private async spawn(slot: Slot): Promise<void> {
    if (slot.loading || slot.itemId) return;
    const id = this.queue.shift();
    if (!id) { slot.respawnIn = Infinity; if (this.slots.every((s) => !s.itemId && !s.loading)) this.onAllMet?.(); return; }
    slot.loading = true;
    const model = await this.assets.createInstance(id);
    slot.loading = false;
    if (!this.group.parent) return;                      // system disposed while loading
    if (!model) { slot.respawnIn = 0.1; return; }         // missing asset: skip it, try the next item
    const record = this.catalog.get(id)!;
    const fi = new FloatingItem(id, model, worldDisplayScale(record), worldDisplaySize(record));
    fi.root.position.copy(slot.position);
    this.group.add(fi.root); fi.show();
    slot.item = fi; slot.itemId = id; slot.state = 'available'; slot.spawnedAt = new Date().toISOString();
    this.store.logEncounter(this.sessionId, { itemId: id, slot: slot.index, spawnedAt: slot.spawnedAt });
  }

  private clearSlot(slot: Slot, outcome: InteractionOutcome): void {
    const id = slot.itemId!;
    slot.item?.remove(); slot.item = null; slot.itemId = null; slot.state = 'cleared';
    slot.respawnIn = this.config.respawnSeconds;
    this.seen.add(id);
    this.store.updateEncounter(this.sessionId, slot.spawnedAt, id, { outcome, resolvedAt: new Date().toISOString() });
    this.onResolved?.(id, outcome);
  }

  /** Replace the item in a slot with the next queued item (the current one returns to the end of the queue). */
  replace(slotIndex: number): void {
    const s = this.slots[slotIndex]; if (!s?.itemId || this.interaction?.slot === s) return;
    this.queue.push(s.itemId); const item = s.item;
    if (item) { this.fading.add(item); item.hide(() => { item.remove(); this.fading.delete(item); }); }
    s.item = null; s.itemId = null; s.state = 'cleared'; s.respawnIn = 0.6;
  }

  // ------------------------------------------------------------------------------------------ interaction
  act(actionId: string): void {
    if (!this.active || !this.game.isGameplayEnabled) return;
    if (actionId === 'inspect') this.inspect();
    else if (actionId === 'continue') this.continueEncounter();
  }

  private inspect(): void {
    const slot = this.focus;
    if (this.interaction || !slot?.itemId || !slot.item || slot.state !== 'in-range') return;   // one interaction at a time
    const pose = this.game.playerPose!; const token = ++this.token;
    this.interaction = { slot, state: 'thinking', startedAt: pose.position.clone(), token, elapsed:0 };
    this.game.setEncounterLocked(true);
    slot.state = 'interacting';
    this.store.updateEncounter(this.sessionId, slot.spawnedAt, slot.itemId, { interactedAt: new Date().toISOString() });
    void this.game.munchCharacter?.playThinking();
    this.refreshPrompt();
  }

  private async predictDecision(): Promise<void> {
    const i=this.interaction;
    if(!i || i.state!=='thinking' || !i.slot.itemId || !i.slot.item)return;
    const slot=i.slot, fi=slot.item!, item=this.catalog.get(slot.itemId!)!;
    i.state='predicting'; // no manual food-choice actions are exposed
    try {
      const input=featureInput(item);
      const prediction=this.model.predict(item.id,input); i.prediction=prediction;
      renderPrediction(this.prompt.predictionStage,this.catalog,item,prediction);
      // The answer key is consulted only AFTER the prediction and its votes have been fixed.
      const truth=this.truth.label(item.id); if(!truth)throw new Error('This item has no evaluation answer.');
      const evaluation=evaluatePrediction(prediction.predictedLabel,truth);
      i.state=prediction.predictedLabel==='food'?'eating':'leaving';
      this.refreshPrompt();
      const munch=this.game.munchCharacter;
      let animationCompleted=false;
      if(munch) {
        // playOutcome owns the existing sequence and robotic-hand markers; no GLB/clip changes.
        if(prediction.predictedLabel==='food'){fi.animate=false;fi.setGroundMarkers(false);slot.state='held';}
        animationCompleted=await munch.playOutcome(evaluation.animationOutcome,{
          think:0.05, item:prediction.predictedLabel==='food'?fi.display:undefined,
          grip:gripFor(item,{...DEFAULT_GRIP,fitSize:undefined}),
          onConsumed:()=>{slot.state='consumed';},
        });
      }
      if(this.interaction?.token!==i.token)return;
      // Null/missing character still yields a prediction; never claim its reaction was played.
      i.record={...prediction,...evaluation,features:{...item.features},numeric:{...input.numeric},groundTruthLabel:truth,
        animationCompleted,trainedItem:this.model.snapshot.examples.some(e=>e.itemId===item.id),recordedAt:new Date().toISOString()};
      try{this.store.savePrediction(this.sessionId,i.record);}catch{this.prompt.notify('Your prediction could not be saved. Next encounter will retry.','warning');}
      i.state='explaining';
      renderPrediction(this.prompt.predictionStage,this.catalog,item,prediction,i.record);
      this.refreshPrompt();
    }catch(err){
      console.error('[KNN]',err);this.prompt.notify('Munch could not predict this item. Your labels have not been changed. Please reload to retry.','warning');this.abortInteraction();
    }
  }

  private continueEncounter(): void {
    const i=this.interaction;if(!i || i.state!=='explaining' || !i.record)return;
    try {
      this.store.savePrediction(this.sessionId,i.record); // also retries a previous storage failure
      this.clearSlot(i.slot,i.record.predictedLabel==='food'?'fed':'left');
      this.interaction=null;this.game.munchCharacter?.playIdle();this.game.setEncounterLocked(false);
      this.prompt.predictionStage.hidden=true;this.focus=null;this.refreshPrompt();
    }catch{this.prompt.notify('Progress could not be saved. Please try Next encounter again.','warning');}
  }

  private abortInteraction(): void {
    const i=this.interaction;this.interaction=null;++this.token;
    if(i?.slot.itemId){i.slot.state='in-range';i.slot.item?.setGroundMarkers(true);if(i.slot.item)i.slot.item.animate=true;}
    this.game.munchCharacter?.playIdle();this.game.setEncounterLocked(false);this.prompt.predictionStage.hidden=true;
  }

  /** Remove everything from the scene. Shared geometry/materials stay in the asset cache. */
  dispose(): void {
    this.game.updaters.delete(this.update);
    this.abortInteraction();
    this.game.munchCharacter?.hand?.release();
    for (const s of this.slots) { s.item?.remove(); s.item = null; }
    for (const f of this.fading) f.remove(); this.fading.clear();
    this.group.removeFromParent();
    if (this.prompt.onEncounterAction) this.prompt.onEncounterAction = null;
    this.prompt.setEncounterPrompt(null);
  }
}

/** Deterministic, validated encounter spots: clear walkable ground on rings around the spawn point, spaced apart. */
export function findEncounterSpots(grid: CollisionGrid, config: EncounterConfig = DEFAULT_ENCOUNTERS): THREE.Vector3[] {
  const spots: THREE.Vector3[] = []; const spawn = grid.spawn;
  for (const r of config.ringRadii) {
    const steps = Math.max(12, Math.round((Math.PI * 2 * r) / 1.5));
    for (let k = 0; k < steps && spots.length < config.slots; k++) {
      const a = (k / steps) * Math.PI * 2 + r * 0.37;
      const x = spawn.x + Math.cos(a) * r, z = spawn.z + Math.sin(a) * r;
      if (!grid.isWalkable(x, z, config.clearRadius) || !grid.isWalkable(x, z, config.clearRadius * 0.5)) continue;
      const y = grid.heightAt(x, z);
      if (Math.abs(y - spawn.y) > 1.2) continue;
      // the ground under the whole footprint must be level (no kerbs/steps cutting through the item)
      let level = true; for (const [dx, dz] of [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) if (Math.abs(grid.heightAt(x + dx, z + dz) - y) > 0.12) level = false;
      if (!level) continue;
      if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < config.minSpacing)) continue;
      spots.push(new THREE.Vector3(x, y, z));
    }
    if (spots.length >= config.slots) break;
  }
  return spots;
}
