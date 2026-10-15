import type { AccuracyReport, Classifier, FeatureId, ItemDefinition, Label, Prediction, TrainingExample } from './types';
import { telemetry } from '../telemetry/Telemetry';

/**
 * Transparent nearest-centroid classifier: the "model" is just the average feature
 * vector of each label from the student's own examples. Easy to explain to K–12 students.
 */
export class CentroidClassifier implements Classifier {
  readonly name = 'nearest-centroid';
  private centroids = new Map<Label, Record<FeatureId, number>>();
  private features: FeatureId[] = [];
  get trained(): boolean { return this.centroids.size === 2; }

  train(examples: TrainingExample[], enabledFeatures: FeatureId[]): void {
    this.features = enabledFeatures;
    this.centroids.clear();
    for (const label of ['food', 'not_food'] as Label[]) {
      const ex = examples.filter((e) => e.label === label);
      if (!ex.length) continue;
      const c: Record<FeatureId, number> = {};
      for (const f of enabledFeatures) c[f] = ex.reduce((s, e) => s + (e.features[f] ?? 0), 0) / ex.length;
      this.centroids.set(label, c);
    }
  }

  predict(item: ItemDefinition): Prediction {
    if (!this.trained) throw new Error('Classifier has not been trained with both labels yet.');
    const dist = (label: Label) => {
      const c = this.centroids.get(label)!;
      return Math.sqrt(this.features.reduce((s, f) => s + ((item.features[f] ?? 0) - c[f]) ** 2, 0));
    };
    const dF = dist('food'), dN = dist('not_food');
    const predicted: Label = dF <= dN ? 'food' : 'not_food';
    const confidence = Math.abs(dF - dN) / (dF + dN + 1e-6);
    return { itemId: item.id, predicted, confidence, correct: predicted === item.trueLabel };
  }
}

/** Orchestrates the train → predict → feedback → retrain loop and reports to telemetry. */
export class TrainingSession {
  examples: TrainingExample[] = [];
  enabledFeatures: FeatureId[] = [];
  private round = 0;
  constructor(public classifier: Classifier = new CentroidClassifier()) {}

  addExample(item: ItemDefinition, label: Label): void {
    this.examples.push({ itemId: item.id, label, features: { ...item.features } });
    telemetry.track({ type: 'training_example', itemId: item.id, label, features: this.enabledFeatures });
  }

  train(): void {
    this.round++;
    this.classifier.train(this.examples, this.enabledFeatures);
    telemetry.track({ type: 'retrain', round: this.round, exampleCount: this.examples.length, features: this.enabledFeatures });
  }

  evaluate(items: ItemDefinition[]): { predictions: Prediction[]; report: AccuracyReport } {
    const predictions = items.map((i) => this.classifier.predict(i));
    for (const p of predictions) telemetry.track({ type: 'prediction', round: this.round, ...p });
    const correct = predictions.filter((p) => p.correct).length;
    const report = { total: items.length, correct, accuracy: items.length ? correct / items.length : 0 };
    telemetry.track({ type: 'accuracy', round: this.round, ...report });
    return { predictions, report };
  }
}
