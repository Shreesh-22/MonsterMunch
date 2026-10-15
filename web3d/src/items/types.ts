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
  itemId: ItemId;
  /** 0-based position in this session's training order. */
  order: number;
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
}

/** Main-game encounter lifecycle. */
export type EncounterState = 'spawning' | 'available' | 'noticed' | 'in-range' | 'interacting' | 'held' | 'consumed' | 'cleared';
/** Persisted interaction action; historical manual decisions and new automatic decisions share these values. */
export type InteractionOutcome = 'fed' | 'left' | 'cancelled';
export type InteractionState = 'idle' | 'thinking' | 'predicting' | 'awaiting-choice' | 'eating' | 'leaving' | 'explaining';

export interface EncounterLogEntry {
  itemId: ItemId;
  slot: number;
  spawnedAt: string;
  noticedAt?: string;
  interactedAt?: string;
  outcome?: InteractionOutcome;
  resolvedAt?: string;
}

export interface ItemSessionData {
  sessionId: string;
  training: TrainingRecord | null;
  encounters: EncounterLogEntry[];
  knn?: import('./KNN').ModelSnapshot;
  predictions?: import('./PredictionResults').PredictionRecord[];
  finalAccuracy?: number;
  gameplayCompletedAt?: string;
}

/**
 * Hand-off for KNN. Built only from what the student taught; no ground truth inside.
 */
export interface StudentTrainingExample { itemId: ItemId; features: ItemFeatures; studentLabel: StudentLabel; order: number }

/** Snapshot of one item as gameplay sees it, for future decision logic. */
export interface ItemObservation { itemId: ItemId; features: ItemFeatures; encounterState: EncounterState; interactionState: InteractionState }
