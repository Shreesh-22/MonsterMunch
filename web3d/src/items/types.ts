/**
 * Item system types. Two strictly separate views of every item:
 *  - student-facing data (ItemRecord / ItemFeatures)  → public/assets/items/catalog.json
 *  - the answer key (GroundTruthLabel)                → public/assets/items/ground_truth.json, read only via GroundTruth.ts
 * Student training labels are recorded as the student chose them and are never replaced by ground truth.
 */
export type ItemId = string;

/** Descriptive features shown to students (from characters/items/metadata/items.json). */
export interface ItemFeatures { smell: string; texture: string; softness: string; color: string; shape: string }
export const FEATURE_KEYS = ['smell', 'texture', 'softness', 'color', 'shape'] as const satisfies readonly (keyof ItemFeatures)[];

export interface ItemRecord {
  id: ItemId;
  displayName: string;
  /** Relative to Vite BASE_URL. Flat path — never encodes the answer. */
  modelUrl: string;
  bytes: number;
  triangles: number;
  materialCount: number;
  /** Real-world size of the source model (glTF Y-up, metres). Display scaling never changes these. */
  dimensionsM: { width: number; height: number; depth: number };
  description: string;
  features: ItemFeatures;
}

/** What a student chose in training. Same wording as the existing UI contract (ClassificationChoice). */
export type StudentLabel = 'food' | 'non-food';
/** Answer key value. Kept in its own type so it cannot be passed where a student label is expected by accident. */
export type GroundTruthLabel = 'food' | 'not_food';

/** One answered training item, stored exactly as presented and answered. */
export interface TrainingResponse {
  responseId?: string;
  responseTimeBasis?: 'foreground-active' | 'legacy-wall';
  featurePriorities?: Record<string, number>;
  itemId: ItemId;
  /** 0-based position in this session's training order (presentation order; unique per response). */
  order: number;
  /** Timed training: 1 for the first time this item was answered, 2+ for a repeat of the same item. */
  attempt?: number;
  groundTruthLabel?: GroundTruthLabel;
  answerCorrect?: boolean;
  studentLabel: StudentLabel;
  /** Feature values that were on screen when the student answered. */
  featuresShown: ItemFeatures;
  shownAt: string;
  answeredAt: string;
  /** Seconds the item was on screen before the answer. */
  responseSeconds: number;
}

export interface TrainingRecord {
  /** Item ids in the order they are/were presented (fixed when the session's training starts). */
  order: ItemId[];
  selectionStrategy: string;
  responses: TrainingResponse[];
  completed: boolean;
  startedAt: string;
  completedAt?: string;
  /** Timed Training Lab (Oct 2026): seconds allowed (legacy whole-lab or per item). Absent on older 10-item sessions, which stay untimed. */
  timeLimitSeconds?: number;
  /** New adventures use a fresh countdown for each item; old saves retain their original whole-lab timer. */
  timingMode?: 'per-item' | 'session';
  /** Full shuffled eligible sequence, saved once; order contains only items actually presented. */
  itemSequence?: ItemId[];
  /** Active seconds spent on the current item, preserved on interrupted-session recovery. */
  itemActiveSeconds?: number;
  /** Original presentation timestamp for the current item, retained across recovery. */
  currentItemShownAt?: string;
  /** Total active (foreground, unpaused) training seconds; legacy whole-lab saves cap this at their limit. */
  activeSeconds?: number;
  /** Number of eligible items; only legacy timed sessions repeat their first-pass set. */
  baseCount?: number;
  /** Why training ended. */
  endReason?: 'time' | 'all-items';
}

/** Main-game encounter lifecycle. */
export type EncounterState = 'spawning' | 'available' | 'noticed' | 'in-range' | 'interacting' | 'held' | 'consumed' | 'cleared';
/** Persisted interaction action; historical manual decisions and new automatic decisions share these values. */
export type InteractionOutcome = 'fed' | 'left' | 'cancelled';
export type InteractionState = 'idle' | 'thinking' | 'predicting' | 'visualizing' | 'awaiting-choice' | 'eating' | 'leaving' | 'explaining';

export interface EncounterLogEntry {
  encounterId?: string;
  /** Actual feature snapshot captured at spawn, absent on legacy records. */
  features?: ItemFeatures;
  itemId: ItemId;
  slot: number;
  spawnedAt: string;
  noticedAt?: string;
  interactedAt?: string;
  outcome?: InteractionOutcome;
  resolvedAt?: string;
  /** Randomised placement (local save only; see documentation/NAVIGATION_SPAWNING.md). World x, y, z in metres. */
  position?: [number, number, number];
  spawnIndex?: number;
  layoutSeed?: string;
  relaxLevel?: number;
  /** Walking distances at spawn time (m): from Munch, and to the nearest other active item (null = none). */
  pathFromPlayer?: number;
  separation?: number | null;
  /** Munch's x, z when the spot was chosen (needed to reconstruct the choice). */
  playerAt?: [number, number];
}

/** Per-session randomised layout state: a random seed fixed when the main game first starts. */
export interface SpawnLayout { seed: string; nextIndex: number; createdAt: string }

export interface ItemSessionData {
  sessionId: string;
  training: TrainingRecord | null;
  encounters: EncounterLogEntry[];
  knn?: import('./KNN').ModelSnapshot;
  predictions?: import('./PredictionResults').PredictionRecord[];
  finalAccuracy?: number;
  gameplayCompletedAt?: string;
  spawnLayout?: SpawnLayout;
  /** Thinking-bubble speed chosen by the student for this session. */
  knnMode?: 'learning' | 'fast';
  /** Two-minute active-play challenge for the current round. */
  challenge?: ChallengeState;
  /** Current round (0 = first challenge). Play Again archives the round and starts the next one. */
  round?: number;
  /** The post-training gameplay tutorial has been finished or skipped (shown once per session). */
  tutorial?: { endedAt: string; how: 'completed' | 'skipped' | 'unavailable' };
  /** Earlier rounds of this session, kept intact for research (never shown on the leaderboard twice). */
  pastRounds?: ArchivedRound[];
}

/** Active-play timer state. Only time with normal control of Munch counts; saved so a reload never resets it. */
export interface ChallengeState {
  version: 1;
  limitSeconds: number;
  activeSeconds: number;
  startedAt: string;
  endedAt?: string;
  endReason?: 'time' | 'all-items';
}
export interface ArchivedRound {
  round: number;
  encounters: EncounterLogEntry[];
  predictions: import('./PredictionResults').PredictionRecord[];
  spawnLayout?: SpawnLayout;
  challenge?: ChallengeState;
  finalAccuracy?: number;
  gameplayCompletedAt?: string;
}

/**
 * Hand-off for KNN. Built only from what the student taught; no ground truth inside.
 */
export interface StudentTrainingExample { itemId: ItemId; features: ItemFeatures; studentLabel: StudentLabel; order: number }

/** Snapshot of one item as gameplay sees it, for future decision logic. */
export interface ItemObservation { itemId: ItemId; features: ItemFeatures; encounterState: EncounterState; interactionState: InteractionState }
