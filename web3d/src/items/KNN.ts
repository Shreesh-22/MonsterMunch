import { FEATURE_KEYS, type ItemFeatures, type ItemRecord, type StudentLabel, type StudentTrainingExample } from './types';

export const ENCODING_VERSION = 'item-clues-tokens-dimensions-v1';
export interface FeatureInput { features: ItemFeatures; numeric: Record<string, number> }
export interface KNNExample extends StudentTrainingExample { numeric: Record<string, number> }
export interface EncoderState { categories: Record<string, string[]>; ranges: Record<string, [number, number]> }
export interface Neighbor { itemId: string; studentLabel: StudentLabel; distance: number; vector: number[]; order: number }
export interface KNNPrediction {
  itemId: string; k: number; effectiveK: number; encodingVersion: string; vector: number[];
  predictedLabel: StudentLabel; neighbors: Neighbor[]; votes: Record<StudentLabel, number>; tied: boolean; explanation: string;
}
export interface ModelSnapshot { k: number; encodingVersion: string; encoder: EncoderState; examples: KNNExample[]; vectors: number[][] }
const canonical = (s: string) => s.normalize('NFKC').toLowerCase();
// Multi-hot categorical tokens share descriptive clues (e.g. red / sweet) without an answer-key dictionary.
export function categoryTokens(s: string): string[] { return [...new Set(canonical(s).match(/[a-z0-9]+/g) ?? ['unknown'])].sort(); }
export function featureInput(item: ItemRecord): FeatureInput { return { features: { ...item.features }, numeric: { width: item.dimensionsM.width, height: item.dimensionsM.height, depth: item.dimensionsM.depth } }; }
export function distance(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length || [...a, ...b].some(x => !Number.isFinite(x))) throw new Error('Invalid feature vectors.');
  return Math.sqrt(a.reduce((sum, x, i) => sum + (x - b[i]) ** 2, 0));
}
export class FeatureEncoder {
  constructor(readonly state: EncoderState) {}
  static fit(inputs: readonly FeatureInput[]): FeatureEncoder {
    const categories: EncoderState['categories'] = {}, ranges: EncoderState['ranges'] = {};
    for (const key of FEATURE_KEYS) categories[key] = [...new Set(inputs.flatMap(x => categoryTokens(x.features[key])))].sort();
    const numericKeys = [...new Set(inputs.flatMap(x => Object.keys(x.numeric)))].sort();
    for (const key of numericKeys) {
      const values = inputs.map(x => x.numeric[key]);
      if (values.some(x => !Number.isFinite(x))) throw new Error('Numeric training features must be finite.');
      ranges[key] = [Math.min(...values), Math.max(...values)];
    }
    return new FeatureEncoder({ categories, ranges });
  }
  encode(input: FeatureInput): number[] {
    const vector: number[] = [];
    for (const key of FEATURE_KEYS) {
      const vocab = this.state.categories[key]; const tokens = categoryTokens(input.features[key]);
      const known = tokens.filter(t => vocab.includes(t)); const unknown = known.length !== tokens.length;
      const weight = 1 / Math.sqrt(2 * Math.max(1, known.length + Number(unknown)));
      vector.push(...vocab.map(t => known.includes(t) ? weight : 0), unknown ? weight : 0);
    }
    const keys = Object.keys(this.state.ranges).sort();
    for (const key of keys) {
      const value = input.numeric[key], [min, max] = this.state.ranges[key];
      if (!Number.isFinite(value)) throw new Error(`Missing numeric feature: ${key}`);
      // Training-only min/max; clip unseen outliers. Constant dimensions carry no distance signal.
      vector.push((max === min ? 0 : Math.max(0, Math.min(1, (value - min) / (max - min)))) / Math.sqrt(Math.max(1, keys.length)));
    }
    return vector;
  }
}
/** No GroundTruth import: fitting and voting can only see the student's examples and observable clues. */
export class ItemKNN {
  private constructor(readonly snapshot: ModelSnapshot) {}
  static train(examples: readonly KNNExample[], k = 3): ItemKNN {
    if (!Number.isInteger(k) || k < 1) throw new Error('K must be a positive integer.');
    if (!examples.length) throw new Error('Teach Munch at least one example before predicting.');
    if (new Set(examples.map(x => x.itemId)).size !== examples.length || examples.some(x => !['food','non-food'].includes(x.studentLabel))) throw new Error('Invalid training examples.');
    const copy: KNNExample[] = JSON.parse(JSON.stringify(examples)); const encoder = FeatureEncoder.fit(copy);
    return new ItemKNN({ k, encodingVersion: ENCODING_VERSION, encoder: encoder.state, examples: copy, vectors: copy.map(x => encoder.encode(x)) });
  }
  static restore(snapshot: ModelSnapshot): ItemKNN {
    if (snapshot.encodingVersion !== ENCODING_VERSION) throw new Error('This saved model uses a different feature encoding.');
    const model = ItemKNN.train(snapshot.examples, snapshot.k);
    if (JSON.stringify(model.snapshot) !== JSON.stringify(snapshot)) throw new Error('Saved model is inconsistent.');
    return model;
  }
  predict(itemId: string, input: FeatureInput): KNNPrediction {
    const s = this.snapshot, vector = new FeatureEncoder(s.encoder).encode(input);
    const neighbors = s.examples.map((e, i) => ({ itemId: e.itemId, studentLabel: e.studentLabel, order: e.order, vector: [...s.vectors[i]], distance: distance(vector, s.vectors[i]) }))
      .sort((a,b) => a.distance - b.distance || a.order - b.order || (a.itemId < b.itemId ? -1 : a.itemId > b.itemId ? 1 : 0)).slice(0, s.k);
    const votes = { food: 0, 'non-food': 0 }; for (const n of neighbors) votes[n.studentLabel]++;
    const tied = votes.food === votes['non-food'];
    // Even-K / small-sample tie: closest neighbor, then original training order, then stable item ID.
    const predictedLabel = tied ? neighbors[0].studentLabel : votes.food > votes['non-food'] ? 'food' : 'non-food';
    const label = predictedLabel === 'food' ? 'Food' : 'Not Food';
    return { itemId, k: s.k, effectiveK: neighbors.length, encodingVersion: s.encodingVersion, vector, neighbors, votes, predictedLabel, tied,
      explanation: `${votes[predictedLabel]} of the ${neighbors.length} closest examples you taught Munch were labeled ${label}.${tied ? ' The vote tied, so Munch used the closest example (training order breaks equal distances).' : ''}${neighbors.length < s.k ? ` Only ${neighbors.length} examples were available, so Munch used those.` : ''}` };
  }
}
