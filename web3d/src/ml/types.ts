/**
 * Educational ML domain model (food / not-food classification).
 * No trained model ships here — classifiers are trained by the student's own examples.
 */
export type Label = 'food' | 'not_food';

/** Feature values a student can toggle on/off when training (e.g. "edible", "grows", "made of metal"). */
export type FeatureId = string;

export interface ItemDefinition {
  id: string;
  displayName: string;
  /** Ground-truth label used only for feedback/accuracy, never shown to the classifier. */
  trueLabel: Label;
  features: Record<FeatureId, number>; // 0..1
  modelUrl?: string; // optional 3D asset for the item in the world
}

export interface TrainingExample { itemId: string; label: Label; features: Record<FeatureId, number> }

export interface Prediction { itemId: string; predicted: Label; confidence: number; correct: boolean }

export interface Classifier {
  readonly name: string;
  readonly trained: boolean;
  train(examples: TrainingExample[], enabledFeatures: FeatureId[]): void;
  predict(item: ItemDefinition): Prediction;
}

export interface AccuracyReport { total: number; correct: number; accuracy: number }
