import type { GroundTruthLabel, StudentLabel } from './types';
import type { KNNPrediction } from './KNN';
export type AnimationOutcome = 'correct-eat' | 'incorrect-eat' | 'correct-reject' | 'incorrect-reject';
export interface PredictionRecord extends KNNPrediction {
  encounterId?: string;
  features: import('./types').ItemFeatures; numeric: Record<string, number>; groundTruthLabel: GroundTruthLabel;
  correct: boolean; animationOutcome: AnimationOutcome; animationCompleted: boolean; trainedItem: boolean; recordedAt: string;
}
export function evaluatePrediction(predicted: StudentLabel, truth: GroundTruthLabel): { correct: boolean; animationOutcome: AnimationOutcome } {
  const correct = predicted === (truth === 'food' ? 'food' : 'non-food');
  return { correct, animationOutcome: predicted === 'food' ? correct ? 'correct-eat' : 'incorrect-eat' : correct ? 'correct-reject' : 'incorrect-reject' };
}
export function predictionResults(records: readonly PredictionRecord[], trainingExamples: number) {
  const correct = records.filter(r => r.correct).length;
  return { trainingExamples, total: records.length, correct, incorrect: records.length - correct, accuracy: records.length ? 100 * correct / records.length : 0, confused: records.filter(r => !r.correct) };
}
