import { selectChallengeItems } from './TrainingSelection';
import { emitAudio } from '../audio/events';
import { stableRecordId } from '../research/schema';
import type { ResearchRecorder } from '../research/ResearchRecorder';
import { featureInput, type ItemKNN, type KNNPrediction } from './KNN';
import { evaluatePrediction, type PredictionRecord } from './PredictionResults';
import type { GroundTruth } from './GroundTruth';
import { renderPrediction, type PredictionPanelControl } from './PredictionPanel';
import { KnnThoughtBubble, type BubbleMode } from './KnnThoughtBubble';
import { RouteGuide } from '../world/RouteVisuals';
import { NavGraph } from '../world/NavGraph';
import { SpawnPlanner, type SpawnRules } from './SpawnPlanner';
import * as THREE from 'three';
import type { Game } from '../core/Game';
import type { CollisionGrid } from '../world/Collision';
import type { EncounterPromptView } from '../ui/contracts';
import type { MapMarker } from '../ui/MapCoordinates';
import { DEFAULT_GRIP } from '../player/MunchCharacter';
import type { ItemCatalog } from './ItemCatalog';
import type { ItemAssetLibrary } from './ItemAssetLibrary';
import type { ItemSessionStore } from './ItemSessionStore';
import { FloatingItem } from './FloatingItem';
/** Tutorial practice events. 'replay' = the practice decision is being replayed; 'reviewed' = the clue explanation was completed. */
export type PracticeEvent = 'noticed' | 'inspect' | 'visualizing' | 'explaining' | 'replay' | 'reviewed' | 'done';
/** Seconds the clue explanation must stay open before Continue unlocks (game time: it pauses with the game). */
export const CLUE_LOCK_SECONDS = 3;
import { gripFor, worldDisplayScale, worldDisplaySize } from './ItemDisplay';
import { rng } from './TrainingSelection';
import type { EncounterLogEntry, EncounterState, InteractionOutcome, InteractionState, ItemId, ItemObservation, ItemRecord } from './types';

export interface EncounterConfig {
  /** Maximum simultaneously active items. */
  slots: number;
  noticeDistance: number;
  interactDistance: number;
  /** Seconds before a completed item's replacement appears. */
  respawnSeconds: number;
}
// Items are ~3x larger and Munch 2x taller than before, so reach and notice distances grow with them
// (reach = interactDistance + half the item's display size).
export const DEFAULT_ENCOUNTERS: EncounterConfig = { slots: 4, noticeDistance: 11, interactDistance: 2.6, respawnSeconds: 1.5 };

interface Slot {
  index: number;
  position: THREE.Vector3;
  item: FloatingItem | null;
  itemId: ItemId | null;
  state: EncounterState;
  spawnedAt: string;
  respawnIn: number;
  loading: boolean;
  /** Tutorial practice item: never logged, saved, scored or counted as one of the 23 encounters. */
  practice?: boolean;
}

export interface PromptSink {
  research?: ResearchRecorder; predictionStage: HTMLElement; /** Host for the visual KNN thought bubble. */ bubbleHost?: HTMLElement;
  notify(message: string, tone?: 'info' | 'success' | 'warning' | 'danger'): void;
  setEncounterPrompt(view: EncounterPromptView | null): void; onEncounterAction: ((id: string) => void) | null;
  /** Minimap / full-map item markers (optional so other hosts keep working). */
  setMapMarkers?(markers: readonly MapMarker[]): void;
}

/** Held-item size follows Munch's visual scale (grip sizes were tuned at the old 1.5× default). */
function scaledGrip<T extends { fitSize?: number }>(g: T, munchScale: number): T { return { ...g, fitSize: (g.fitSize ?? 0.16) * (munchScale / 1.5) }; }

/** One road graph + planner per collision grid, shared by spawning and guidance. */
const navCache = new WeakMap<CollisionGrid, { nav: NavGraph; planner: SpawnPlanner }>();
export function navFor(grid: CollisionGrid): { nav: NavGraph; planner: SpawnPlanner } {
  let v = navCache.get(grid);
  if (!v) { const nav = new NavGraph(grid); v = { nav, planner: new SpawnPlanner(grid, nav) }; navCache.set(grid, v); }
  return v;
}

/**
 * Main-game encounters: up to four active items at randomised, spread-out, reachable spots on the road network,
 * approachable in any order. Placement (SpawnPlanner) is seeded per session and every chosen spot is saved with
 * its encounter, so a resumed session restores exactly the same items in the same places. Completed items never
 * return; a fresh unused item replaces each one until the pool runs out.
 */
export class ItemEncounterSystem {
  readonly group = new THREE.Group();
  readonly slots: Slot[] = [];
  /** Cyan arrow + chevron trail toward the nearest item by walking distance (null without a collision grid). */
  readonly guide: RouteGuide | null;
  readonly planner: SpawnPlanner | null;
  private seen = new Set<ItemId>();
  private trainingIds: Set<ItemId>;
  /** The challenge items available this round (see selectChallengeItems). */
  private roundItems: Set<ItemId>;
  private fading = new Set<FloatingItem>();
  private focus: Slot | null = null;
  private interaction: { slot: Slot; state: InteractionState; startedAt: THREE.Vector3; token: number; elapsed: number; prediction?: KNNPrediction; record?: PredictionRecord; bubble?: KnnThoughtBubble; replaying?: boolean;
    /** After the decision: the summary first, then the REQUIRED clue explanation. */
    view?: 'decision' | 'clues'; panel?: PredictionPanelControl;
    /** Seconds left before Continue unlocks in the clue view (-1 = not opened yet). */
    lock?: number;
    /** The clue explanation has been completed (practice: the tutorial is then ready). */
    reviewed?: boolean } | null = null;
  /** Game-time stamp of the last view change, to swallow accidental double clicks/taps. */
  private lastStep = -1;
  private gameTime = 0;
  /** Seconds of Thinking before the KNN thought bubble opens. */
  thinkSeconds = 0.8;
  /** Extra playback multiplier for the bubble (tests). Students choose Learning / Fast instead. */
  bubbleSpeed = 1;
  private token = 0;
  private active = false;
  private lastPrompt = '';
  private lastMarkers = '';
  private allMetSent = false;
  readonly layoutSeed: string;
  private readonly playerXZ = new THREE.Vector2();
  private readonly tmp = new THREE.Vector2();
  private readonly update = (_t: number, dt: number) => this.tick(dt);
  reduceMotion = false;
  onResolved: ((itemId: ItemId, outcome: InteractionOutcome) => void) | null = null;
  /** A new prediction was evaluated and saved (fires once per encounter; never for replays). */
  onPredictionSaved: ((record: PredictionRecord) => void) | null = null;
  /** Tutorial practice progress (real gameplay events from the practice encounter). */
  onPractice: ((event: PracticeEvent) => void) | null = null;
  private holdSpawning = false;
  private practiceId: ItemId | null = null;
  /** False once the challenge time is up: the prediction already under way finishes, no new one can start. */
  acceptingNew = true;
  /** Every encounter item has been completed this session. */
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
    const shared = grid ? navFor(grid) : null;
    this.planner = shared?.planner ?? null;
    this.guide = grid && shared ? new RouteGuide(grid, shared.nav) : null;
    if (this.guide) this.group.add(this.guide.group);
    this.trainingIds = new Set(model.snapshot.examples.map((e) => e.itemId));
    const data = store.get(sessionId);
    // this round's challenge items: up to 23 from the gameplay pool (never a training item); items already logged in
    // this round stay available so a resumed round never loses an encounter
    this.roundItems = new Set([...selectChallengeItems(truth, new Set(catalog.ids), this.trainingIds, `${sessionId}:${data.round ?? 0}`), ...data.encounters.map((e) => e.itemId)]);
    for (const e of data.encounters) if (e.outcome === 'fed' || e.outcome === 'left') this.seen.add(e.itemId);
    for (const p of data.predictions ?? []) this.seen.add(p.itemId);
    this.layoutSeed = store.spawnLayout(sessionId).seed;
    for (let i = 0; i < config.slots; i++) this.slots.push({ index: i, position: new THREE.Vector3(), item: null, itemId: null, state: 'cleared', spawnedAt: '', respawnIn: 0.1, loading: false });
    this.restoreActive(data.encounters);
    game.scene.add(this.group);
    game.updaters.add(this.update);
    prompt.onEncounterAction = (id) => this.act(id);
    if (!this.planner?.candidates.length) console.warn('[items] no valid spawn locations on the road network.');
  }

  /** Items placed earlier in this session and not yet completed come back exactly where they were. */
  private restoreActive(entries: readonly EncounterLogEntry[]): void {
    const latest = new Map<ItemId, EncounterLogEntry>();
    for (const e of entries) latest.set(e.itemId, e);
    for (const e of latest.values()) {
      if (!e.position || e.resolvedAt || e.outcome || this.seen.has(e.itemId) || this.trainingIds.has(e.itemId)) continue;
      const slot = this.slots[e.slot]; if (!slot || slot.itemId) continue;
      slot.itemId = e.itemId; slot.spawnedAt = e.spawnedAt; slot.position.set(e.position[0], e.position[1], e.position[2]);
      slot.state = 'available'; slot.respawnIn = 0;
      void this.loadInto(slot, e.itemId);
    }
  }

  /** Items are only present while the main game screen is active. */
  setActive(active: boolean): void {
    if (active === this.active) return;
    this.active = active;
    this.group.visible = active;
    if (!active) { this.abortInteraction(); this.setPrompt(null); this.guide?.hide(); }
    this.publishMarkers(true);
  }

  /** Unused items: not completed, not active, never a training example. */
  private pool(): ItemId[] {
    const busy = new Set(this.slots.filter((s) => s.itemId).map((s) => s.itemId!));
    return this.catalog.ids.filter((id) => this.roundItems.has(id) && !this.seen.has(id) && !this.trainingIds.has(id) && !busy.has(id));
  }
  /** This round's challenge items (diagnostics/tests). */
  get challengeItems(): ItemId[] { return [...this.roundItems]; }
  get remaining(): number { return this.pool().length + this.slots.filter((s) => s.itemId).length; }
  get activeInstances(): number { return this.slots.filter((s) => s.item).length; }
  /** Active items and their positions (diagnostics/tests; no labels). */
  get activeItems(): { itemId: ItemId; slot: number; position: THREE.Vector3; state: EncounterState; loaded: boolean }[] {
    return this.slots.filter((s) => s.itemId).map((s) => ({ itemId: s.itemId!, slot: s.index, position: s.position.clone(), state: s.state, loaded: !!s.item }));
  }
  get completedItems(): ItemId[] { return [...this.seen]; }
  get interactionState(): InteractionState { return this.interaction?.state ?? 'idle'; }
  /** A decision is under way and its prediction record is not saved yet (thinking → reaction). */
  get predictionInFlight(): boolean { const s = this.interaction?.state; return !!s && s !== 'explaining' && !this.interaction?.slot.practice; }
  get isReplaying(): boolean { return !!this.interaction?.replaying; }
  /** A saved decision is being reviewed (summary → clues → Continue). If time runs out now, Results wait for it. */
  get reviewInFlight(): boolean { const i = this.interaction; return !!i && i.state === 'explaining' && !i.slot.practice; }
  /** Which explanation view is open, and the Continue countdown (diagnostics/tests and the keyboard guide). */
  get explanationView(): 'decision' | 'clues' | null { const i = this.interaction; return i?.state === 'explaining' && !i.replaying ? (i.reviewed && i.slot.practice ? null : i.view ?? 'decision') : null; }
  get clueLock(): number { return Math.max(0, this.interaction?.lock ?? 0); }
  /** The KNN thought bubble currently on screen (diagnostics/tests). */
  get thoughtBubble(): KnnThoughtBubble | null { return this.interaction?.bubble && !this.interaction.bubble.finishedAt ? this.interaction.bubble : null; }
  get knnMode(): BubbleMode { return this.store.knnMode(this.sessionId); }
  setKnnMode(mode: BubbleMode): void { this.store.setKnnMode(this.sessionId, mode); this.interaction?.bubble?.setMode(mode); }

  /** Gameplay snapshot of the items in the city, for a future classifier (features only — no answer key). */
  observations(): ItemObservation[] {
    return this.slots.filter((s) => s.itemId).map((s) => ({ itemId: s.itemId!, features: { ...this.catalog.get(s.itemId!)!.features }, encounterState: s.state, interactionState: this.interaction?.slot === s ? this.interaction.state : 'idle' }));
  }

  // ------------------------------------------------------------------------------------------ per frame
  private tick(dt: number): void {
    if (!this.active || !this.game.isGameplayEnabled) { this.guide?.hide(); return; }
    this.gameTime += dt;
    for (const s of this.slots) s.item?.update(dt, this.reduceMotion);
    for (const f of this.fading) f.update(dt, this.reduceMotion);
    const pose = this.game.playerPose;
    if (!pose) return;
    this.playerXZ.set(pose.position.x, pose.position.z);
    let nearest: Slot | null = null, nearestD = Infinity;
    for (const s of this.slots) {
      if (!s.itemId && !s.loading) { if (this.holdSpawning) continue; s.respawnIn -= dt; if (s.respawnIn <= 0) this.spawn(s); continue; }
      if (!s.item || s.state === 'interacting' || s.state === 'held' || s.state === 'consumed' || s.state === 'cleared') continue;
      const d = this.tmp.set(s.position.x, s.position.z).distanceTo(this.playerXZ);
      if (s.state === 'available' && d < this.config.noticeDistance) { s.state = 'noticed'; if (s.practice) this.onPractice?.('noticed'); else this.store.updateEncounter(this.sessionId, s.spawnedAt, s.itemId!, { noticedAt: new Date().toISOString() }); }
      const reach = this.config.interactDistance + s.item.displaySize * 0.5;
      const inRange = d < reach;
      if (inRange && s.state === 'noticed') s.state = 'in-range';
      else if (!inRange && s.state === 'in-range') s.state = 'noticed';
      if (inRange && d < nearestD) { nearest = s; nearestD = d; }
    }
    for (const s of this.slots) s.item?.setHighlighted(s === nearest || this.interaction?.slot === s);
    if (this.interaction?.state === 'thinking') {
      this.interaction.elapsed += dt;
      // the KNN bubble starts once the cinematic camera has arrived in front of Munch (its own timing is unchanged)
      if (this.interaction.elapsed >= this.thinkSeconds && !this.game.cinematic?.moving) void this.predictDecision();
    } else if (this.interaction?.state === 'visualizing' || this.interaction?.replaying) this.interaction.bubble?.update(dt);
    else if (this.interaction?.state === 'explaining' && this.interaction.view === 'clues' && (this.interaction.lock ?? 0) > 0) {
      // the countdown runs on game time (it pauses with the game); only Continue waits — the challenge clock is unaffected
      const i = this.interaction; i.lock = Math.max(0, (i.lock ?? 0) - dt); i.panel?.setLock(i.lock);
    }
    this.focus = this.interaction ? this.interaction.slot : nearest;
    this.game.setCinematic?.(!!this.interaction);   // idempotent: close-up while a decision is open, gameplay camera otherwise
    if (this.guide) {
      // arrow + chevrons only while exploring: hidden during thinking, visualization, reactions, explanations, replays
      if (this.interaction || nearest) this.guide.hide();
      else {
        this.guide.setTargets(this.slots.filter((s) => s.item && (s.state === 'available' || s.state === 'noticed')).map((s) => s.position));
        this.guide.update(dt, pose.position, this.reduceMotion);
      }
    }
    this.publishMarkers(false);
    this.refreshPrompt();
    if (!this.allMetSent && !this.interaction && this.remaining === 0) { this.allMetSent = true; this.onAllMet?.(); }
  }

  /** One neutral white "?" marker per active item (never Food / Not Food); the guide's target gets a ring. */
  private publishMarkers(force: boolean): void {
    if (!this.prompt.setMapMarkers) return;
    const target = this.guide?.target ?? null;
    const markers: MapMarker[] = !this.active ? [] : this.slots.filter((s) => s.itemId && s.state !== 'consumed' && s.state !== 'held').map((s) => ({
      id: `item-${s.index}`, position: { x: s.position.x, z: s.position.z }, label: 'Item', category: 'item' as const, icon: '?',
      tooltip: 'An item to show Munch', highlight: !!target && Math.hypot(target.x - s.position.x, target.z - s.position.z) < 0.5,
    }));
    const key = markers.map((m) => `${m.id}:${m.position.x.toFixed(2)},${m.position.z.toFixed(2)}:${m.highlight ? 1 : 0}`).join('|');
    if (!force && key === this.lastMarkers) return;
    this.lastMarkers = key; this.prompt.setMapMarkers(markers);
  }

  private refreshPrompt(): void {
    if (!this.active || !this.game.isGameplayEnabled) { this.setPrompt(null); return; }
    const i = this.interaction, f = this.focus;
    if (i) {
      const name = this.catalog.get(i.slot.itemId!)!.displayName;
      const practice = !!i.slot.practice, label = practice ? `${name} · practice` : name, variant = practice ? 'practice' as const : undefined;
      if (i.replaying) this.setPrompt({ itemName: label, variant, hidden: true, text: 'Replay: watch how Munch decided (same decision, nothing changes).', actions: [{ id: 'skip-visual', label: 'Skip', key: 'Space', tone: 'secondary' }] });
      else if (i.state === 'visualizing') this.setPrompt({ itemName: label, variant, hidden: true, text: practice ? 'Watch Munch think, one step at a time…' : 'Watch Munch compare this item with the examples you taught…', actions: [{ id: 'skip-visual', label: 'Skip', key: 'Space', tone: 'secondary' }] });
      else if (i.state === 'explaining' && practice && i.reviewed) this.setPrompt({ itemName: label, variant, text: 'You’re ready! That was practice — no points.', actions: [{ id: 'replay', label: 'Replay', key: 'KeyR', tone: 'secondary' }, { id: 'continue', label: 'Start challenge', key: 'Space', tone: 'primary' }] });
      else if (i.state === 'explaining' && i.view === 'clues') {
        const left = Math.ceil((i.lock ?? 0) - 1e-6);
        this.setPrompt({ itemName: label, variant, hidden: true, text: left > 0 ? 'Look at the clues Munch compared…' : 'Ready when you are!', actions: [left > 0 ? { id: 'continue', label: `Continue in ${left}…`, key: 'Space', tone: 'primary', disabled: true } : { id: 'continue', label: 'Continue', key: 'Space', tone: 'primary' }] });
      }
      else if (i.state === 'explaining') this.setPrompt({ itemName: label, variant, hidden: true, text: 'See the clues.', actions: [{ id: 'replay', label: 'Replay', key: 'KeyR', tone: 'secondary' }, { id: 'see-clues', label: 'See the clues', key: 'Space', tone: 'primary' }] });
      else this.setPrompt({ itemName: name, hidden: true, text: i.state === 'thinking' ? 'Munch is looking closely at this item…' : 'Watch Munch’s decision and reaction…', actions: [] });
      return;
    }
    if (f?.itemId && f.practice) this.setPrompt({ itemName: `${this.catalog.get(f.itemId)!.displayName} · practice`, variant: 'practice', text: 'Practice item — press Space to show it to Munch.', actions: [{ id: 'inspect', label: 'Inspect', key: 'Space', tone: 'primary' }] });
    else if (f?.itemId && !this.acceptingNew) this.setPrompt(null);
    else if (f?.itemId) this.setPrompt({ itemName: this.catalog.get(f.itemId)!.displayName, text: '', actions: [{ id: 'inspect', label: 'Inspect', key: 'Space', tone: 'primary' }] });
    else this.setPrompt(null);
  }
  private setPrompt(view: EncounterPromptView | null): void {
    const key = view ? `${view.itemName}|${view.variant ?? ''}|${view.hidden ? 'h' : ''}|${view.text}|${view.actions.map((a) => `${a.id}:${a.label}:${a.disabled ? 1 : 0}`).join()}` : '';
    if (key === this.lastPrompt) return; this.lastPrompt = key; this.prompt.setEncounterPrompt(view);
  }

  // ------------------------------------------------------------------------------------------ spawning
  /** Pick the item and its spot synchronously (so slots filled in the same frame see each other), then load. */
  private spawn(slot: Slot): void {
    if (slot.loading || slot.itemId) return;
    const pool = this.pool();
    if (!pool.length || !this.planner) { slot.respawnIn = Infinity; return; }
    const pose = this.game.playerPose;
    const player = pose ? pose.position.clone() : this.planner.grid.spawn.clone();
    const index = this.store.nextSpawnIndex(this.sessionId);
    const active = this.slots.filter((s) => s.itemId).map((s) => s.position);
    const choice = this.planner.pick(this.layoutSeed, index, player, active);
    if (!choice) { slot.respawnIn = 1; console.warn('[items] no reachable spawn spot found; retrying.'); return; }
    const id = pool[Math.floor(rng(`${this.layoutSeed}:item:${index}`)() * pool.length)];
    slot.itemId = id; slot.position.copy(choice.position); slot.state = 'available'; slot.spawnedAt = new Date().toISOString();
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    const entry: EncounterLogEntry = {
      itemId: id, slot: slot.index, spawnedAt: slot.spawnedAt,
      position: [r3(choice.position.x), r3(choice.position.y), r3(choice.position.z)], spawnIndex: index, layoutSeed: this.layoutSeed,
      relaxLevel: choice.relaxLevel, pathFromPlayer: Number.isFinite(choice.pathFromPlayer) ? r3(choice.pathFromPlayer) : undefined,
      separation: Number.isFinite(choice.separation) ? r3(choice.separation) : null, playerAt: [r3(player.x), r3(player.z)],
    };
    this.store.logEncounter(this.sessionId, {...entry,features:{...this.catalog.get(id)!.features}});
    this.publishMarkers(true);
    void this.loadInto(slot, id);
  }

  private async loadInto(slot: Slot, id: ItemId): Promise<void> {
    slot.loading = true;
    const model = await this.assets.createInstance(id);
    slot.loading = false;
    if (!this.group.parent || slot.itemId !== id) return;            // disposed or replaced while loading
    if (!model) { console.warn(`[items] model for ${id} could not be loaded.`); return; }
    const record = this.catalog.get(id)!;
    const fi = new FloatingItem(id, model, worldDisplayScale(record), worldDisplaySize(record));
    fi.root.position.copy(slot.position);
    this.group.add(fi.root); fi.show();
    slot.item = fi;
  }

  private clearSlot(slot: Slot, outcome: InteractionOutcome): void {
    const id = slot.itemId!;
    slot.item?.remove(); slot.item = null; slot.itemId = null; slot.state = 'cleared';
    slot.respawnIn = this.config.respawnSeconds;
    this.seen.add(id);
    this.store.updateEncounter(this.sessionId, slot.spawnedAt, id, { outcome, resolvedAt: new Date().toISOString() });
    this.onResolved?.(id, outcome);
    this.publishMarkers(true);
  }

  // ------------------------------------------------------------------------------------------ interaction
  act(actionId: string): void {
    if (!this.active || !this.game.isGameplayEnabled) return;
    if(['inspect','see-clues','back','continue','skip-visual'].includes(actionId)){const itemId=this.interaction?.slot.itemId??this.focus?.itemId;if(itemId)this.prompt.research?.record(this.sessionId,'ui_action',{itemId,metadata:{action:actionId,attempted:true,encounterId:this.interaction?.record?.encounterId??null,practice:!!this.interaction?.slot.practice}});}
    if (actionId === 'inspect') this.inspect();
    else if (actionId === 'see-clues') this.openClues();
    else if (actionId === 'back') this.backToDecision();
    else if (actionId === 'continue') this.continueEncounter();
    else if (actionId === 'skip-visual') this.interaction?.bubble?.skip();
    else if (actionId === 'replay') void this.replay();
  }

  private inspect(): void {
    const slot = this.focus;
    if (this.interaction || !this.acceptingNew || !slot?.itemId || !slot.item || slot.state !== 'in-range') return;   // one interaction at a time; none after time is up
    const pose = this.game.playerPose!; const token = ++this.token;
    this.interaction = { slot, state: 'thinking', startedAt: pose.position.clone(), token, elapsed: 0 };
    this.game.setEncounterLocked(true);
    slot.state = 'interacting';
    emitAudio({type:'inspect'});
    if (slot.practice) this.onPractice?.('inspect'); else this.store.updateEncounter(this.sessionId, slot.spawnedAt, slot.itemId, { interactedAt: new Date().toISOString() });
    void this.game.munchCharacter?.playThinking();
    this.game.setCinematic?.(true, [this.group]);   // the camera starts moving (items count as obstacles for the view) the moment Inspect is chosen
    this.guide?.hide();
    this.refreshPrompt();
  }

  private makeBubble(item: ItemRecord, prediction: KNNPrediction, replay: boolean, practice = false): KnnThoughtBubble | null {
    const host = this.prompt.bubbleHost; if (!host) return null;
    // the guided tutorial always shows Learning Mode (~9 s); the timed challenge uses the saved choice (Fast by default)
    return new KnnThoughtBubble(host, this.catalog, item, prediction, {
      mode: practice ? 'learning' : this.knnMode, speed: this.bubbleSpeed, reduceMotion: this.reduceMotion, replay,
      // every decision (tutorial practice AND timed game) opens with the same animated title-card presentation;
      // the bubble is built once per new prediction (and on an explicit Replay), so re-renders never restart it
      tutorial: { examples: this.model.snapshot.examples.map((e) => ({ itemId: e.itemId, studentLabel: e.studentLabel, order: e.order })), encoder: this.model.snapshot.encoder },
      onModeChange: practice ? undefined : (m) => this.store.setKnnMode(this.sessionId, m),
    });
  }

  private async predictDecision(): Promise<void> {
    const i = this.interaction;
    if (!i || i.state !== 'thinking' || !i.slot.itemId || !i.slot.item) return;
    const slot = i.slot, fi = slot.item!, item = this.catalog.get(slot.itemId!)!;
    i.state = 'predicting';
    try {
      const input = featureInput(item);
      const prediction = this.model.predict(item.id, input); i.prediction = prediction;
      if (!slot.practice) this.prompt.research?.record(this.sessionId, 'prediction_generated', { itemId: item.id, metadata: { prediction: JSON.parse(JSON.stringify(prediction)) }, dedupeKey: 'prediction:' + JSON.stringify([slot.spawnedAt, slot.index, item.id]) });
      this.prompt.predictionStage.hidden = true;
      const bubble = this.makeBubble(item, prediction, false, !!slot.practice);
      if (bubble) {
        i.bubble = bubble; i.state = 'visualizing'; this.refreshPrompt(); if (slot.practice) this.onPractice?.('visualizing');
        await bubble.done;
        bubble.dispose(); i.bubble = undefined;
        if (this.interaction?.token !== i.token) return;
      }
      // The answer key is consulted only AFTER the prediction and its votes have been fixed.
      const truth = this.truth.label(item.id); if (!truth) throw new Error('This item has no evaluation answer.');
      const evaluation = evaluatePrediction(prediction.predictedLabel, truth);
      i.state = prediction.predictedLabel === 'food' ? 'eating' : 'leaving';
      this.refreshPrompt();
      const munch = this.game.munchCharacter;
      let animationCompleted = false;
      if (munch) {
        if (prediction.predictedLabel === 'food') { fi.animate = false; fi.setGroundMarkers(false); slot.state = 'held'; }
        animationCompleted = await munch.playOutcome(evaluation.animationOutcome, {
          think: 0.05, item: prediction.predictedLabel === 'food' ? fi.display : undefined,
          grip: scaledGrip(gripFor(item, { ...DEFAULT_GRIP, fitSize: undefined }), munch.scale),
          onConsumed: () => { slot.state = 'consumed'; },
        });
      }
      if (this.interaction?.token !== i.token) return;
      i.record = { ...prediction, ...evaluation, encounterId: stableRecordId(this.sessionId, 'encounter', JSON.stringify([slot.spawnedAt, slot.index, item.id])), features: { ...item.features }, numeric: { ...input.numeric }, groundTruthLabel: truth,
        animationCompleted, trainedItem: this.model.snapshot.examples.some((e) => e.itemId === item.id), recordedAt: new Date().toISOString() };
      if (!slot.practice) { try { this.store.savePrediction(this.sessionId, i.record); this.onPredictionSaved?.(i.record); } catch { this.prompt.notify('Your prediction could not be saved. Next encounter will retry.', 'warning'); } }
      i.state = 'explaining'; i.view = 'decision'; i.lock = -1; i.reviewed = false;
      emitAudio({type:'outcome',correct:evaluation.correct});
      this.showExplanation();
      if (slot.practice) this.onPractice?.('explaining');
    } catch (err) {
      console.error('[KNN]', err); this.prompt.notify('Munch could not predict this item. Your labels have not been changed. Please reload to retry.', 'warning'); this.abortInteraction();
    }
  }

  private showExplanation(): void {
    const i = this.interaction; if (!i?.record) return;
    if (i.slot.practice && i.reviewed) { this.prompt.predictionStage.hidden = true; i.panel = undefined; this.refreshPrompt(); return; }
    i.panel = renderPrediction(this.prompt.predictionStage, this.catalog, this.catalog.get(i.record.itemId)!, i.record, i.record, () => this.act('replay'),
      { encoder: this.model.snapshot.encoder, view: i.view ?? 'decision', onSeeClues: () => this.act('see-clues'), onBack: () => this.act('back'), onContinue: () => this.act('continue') });
    if (!i.panel.hasClues) i.lock = 0;
    i.panel.setLock(Math.max(0, i.lock ?? CLUE_LOCK_SECONDS));
    this.refreshPrompt();
  }

  /**
   * Watch the decision again from the SAVED prediction: no new prediction, no store write, no Munch reaction,
   * no score/model change. Logged only as a `ui_action` with action "knn_replay", never as a prediction.
   */
  private async replay(): Promise<void> {
    const i = this.interaction;
    if (!i || i.state !== 'explaining' || !i.record || i.replaying) return;
    const item = this.catalog.get(i.record.itemId); if (!item) return;
    const saved = (this.store.get(this.sessionId).predictions ?? []).find((p) => p.encounterId === i.record!.encounterId) ?? i.record;
    const bubble = this.makeBubble(item, saved, true, !!i.slot.practice); if (!bubble) return;
    this.prompt.research?.record(this.sessionId, 'ui_action', { itemId: item.id, metadata: { action: 'knn_replay', replay: true, encounterId: saved.encounterId ?? null, mode: this.knnMode, practice: !!i.slot.practice } });
    i.replaying = true; i.bubble = bubble; this.prompt.predictionStage.hidden = true; this.refreshPrompt();
    if (i.slot.practice) this.onPractice?.('replay');
    await bubble.done; bubble.dispose();
    if (this.interaction !== i) return;
    i.replaying = false; i.bubble = undefined; if (!(i.slot.practice && i.reviewed)) i.view = 'decision'; this.showExplanation();
    if (i.slot.practice) this.onPractice?.('explaining');
  }

  /** True if an advancing action arrives too soon after the previous view change (double click / double tap). */
  private tooSoon(): boolean { if (this.lastStep >= 0 && this.gameTime - this.lastStep < 0.35) return true; this.lastStep = this.gameTime; return false; }
  /** Summary → the required clue explanation (Continue stays locked for CLUE_LOCK_SECONDS the first time). */
  private openClues(): void {
    const i = this.interaction; if (!i || i.state !== 'explaining' || !i.record || i.replaying || i.view !== 'decision' || (i.slot.practice && i.reviewed)) return;
    if (!i.panel?.hasClues || this.tooSoon()) return;
    i.view = 'clues'; if ((i.lock ?? -1) < 0) i.lock = CLUE_LOCK_SECONDS;
    i.panel.show('clues'); i.panel.setLock(i.lock!); this.refreshPrompt();
  }
  private backToDecision(): void {
    const i = this.interaction; if (!i || i.state !== 'explaining' || i.replaying || i.view !== 'clues') return;
    i.view = 'decision'; i.panel?.show('decision'); this.refreshPrompt();
  }
  private continueEncounter(): void {
    const i = this.interaction; if (!i || i.state !== 'explaining' || !i.record || i.replaying) return;
    // the clue explanation is required: Continue works only from the clue view, after its countdown
    if (!(i.slot.practice && i.reviewed)) {
      if (i.panel?.hasClues && (i.view !== 'clues' || (i.lock ?? 1) > 0)) return;
      if (this.tooSoon()) return;
      if (i.slot.practice) { i.reviewed = true; this.prompt.predictionStage.hidden = true; i.panel = undefined; this.refreshPrompt(); this.onPractice?.('reviewed'); return; }
    } else if (this.tooSoon()) return;
    if (i.slot.practice) {   // practice: nothing saved, nothing scored, the item is not one of the 23
      this.removePracticeItem(); this.interaction = null; this.game.munchCharacter?.playIdle(); this.game.setEncounterLocked(false); this.game.setCinematic?.(false);
      this.prompt.predictionStage.hidden = true; this.focus = null; this.refreshPrompt(); this.onPractice?.('done'); return;
    }
    try {
      this.store.savePrediction(this.sessionId, i.record); // also retries a previous storage failure
      this.clearSlot(i.slot, i.record.predictedLabel === 'food' ? 'fed' : 'left');
      this.interaction = null; this.game.munchCharacter?.playIdle(); this.game.setEncounterLocked(false); this.game.setCinematic?.(false);
      this.prompt.predictionStage.hidden = true; this.focus = null; this.refreshPrompt();
    } catch { this.prompt.notify('Progress could not be saved. Please try Next item again.', 'warning'); }
  }

  private abortInteraction(): void {
    const i = this.interaction; this.interaction = null; ++this.token; i?.bubble?.dispose();
    if (i?.slot.itemId) { i.slot.state = 'in-range'; i.slot.item?.setGroundMarkers(true); if (i.slot.item) i.slot.item.animate = true; }
    this.game.munchCharacter?.playIdle(); this.game.setEncounterLocked(false); this.game.setCinematic?.(false); this.prompt.predictionStage.hidden = true;
  }

  // ------------------------------------------------------------------------------------------ tutorial practice
  /** Close, reachable spot for the practice item (separate seed; never uses the session's spawn counter). */
  static readonly PRACTICE_LEVELS: readonly SpawnRules[] = [
    { minSeparation: 0, minFromPlayer: 22, maxFromPlayer: 40 }, { minSeparation: 0, minFromPlayer: 14, maxFromPlayer: 60 }, { minSeparation: 0, minFromPlayer: 3, maxFromPlayer: Infinity },
  ];
  get practiceActive(): boolean { return this.holdSpawning; }
  get practiceItemId(): ItemId | null { return this.practiceId; }
  /**
   * Start the tutorial's practice encounter with one of the student's OWN training items (so none of the 23
   * challenge items is used). Normal spawning is held until endPractice(). Returns false if it cannot start.
   */
  startPractice(itemId: ItemId): boolean {
    if (!this.planner || this.slots.some((s) => s.itemId || s.loading) || !this.catalog.get(itemId)) return false;
    const pose = this.game.playerPose; const player = pose ? pose.position.clone() : this.planner.grid.spawn.clone();
    const choice = this.planner.pick(`${this.layoutSeed}:practice`, 0, player, [], ItemEncounterSystem.PRACTICE_LEVELS);
    if (!choice) return false;
    this.holdSpawning = true; this.practiceId = itemId;
    const slot = this.slots[0];
    slot.practice = true; slot.itemId = itemId; slot.position.copy(choice.position); slot.state = 'available'; slot.spawnedAt = `practice:${new Date().toISOString()}`;
    this.publishMarkers(true);
    void this.loadInto(slot, itemId);
    return true;
  }
  /** End the practice (finished or skipped): remove the practice item and let the normal 4-item spawning begin. */
  endPractice(): void {
    if (!this.holdSpawning) return;
    if (this.interaction?.slot.practice) this.abortInteraction();
    this.removePracticeItem();
    this.holdSpawning = false; this.practiceId = null;
    for (const s of this.slots) if (!s.itemId) s.respawnIn = 0.1 + s.index * 0.05;
    this.refreshPrompt(); this.publishMarkers(true);
  }
  private removePracticeItem(): void {
    const slot = this.slots.find((s) => s.practice); if (!slot) return;
    slot.item?.remove(); slot.item = null; slot.itemId = null; slot.state = 'cleared'; slot.practice = false; slot.respawnIn = 0.1;
    this.publishMarkers(true);
  }

  /** Remove everything from the scene. Shared geometry/materials stay in the asset cache. */
  dispose(): void {
    this.game.updaters.delete(this.update);
    this.abortInteraction();
    this.guide?.dispose();
    this.game.munchCharacter?.hand?.release();
    for (const s of this.slots) { s.item?.remove(); s.item = null; }
    for (const f of this.fading) f.remove(); this.fading.clear();
    this.group.removeFromParent();
    if (this.prompt.onEncounterAction) this.prompt.onEncounterAction = null;
    this.prompt.setEncounterPrompt(null);
    this.prompt.setMapMarkers?.([]);
  }
}
