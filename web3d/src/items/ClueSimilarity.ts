import { FEATURE_KEYS, type ItemFeatures } from './types';
export type FeatureKey = keyof ItemFeatures;
import { categoryTokens, type EncoderState } from './KNN';

/**
 * "Why these examples?" — a per-clue breakdown of the REAL KNN distance, read straight from the encoded vectors.
 *
 * In encoding `item-clues-tokens-dimensions-v1` (see {@link FeatureEncoder}) the vector is, in order:
 *   for each clue in FEATURE_KEYS: one multi-hot slot per vocabulary token + one "unknown token" slot, every set
 *   slot = 1/√(2n) (n = set slots), so each clue's sub-vector has length 1/√2;
 *   then width/height/depth (sorted keys), each min-max normalised over the training examples and divided by √3.
 * Consequently every clue group — and the size group — can add at most exactly 1 to the squared distance
 * (two clue sub-vectors with nothing in common: ½ + ½; size: 3 × (1/√3)²). So for each group
 *   similarity = 1 − (that group's share of the squared distance)  ∈ [0, 1]
 * is an exact, unweighted decomposition: Σ(1 − similarity) = distance². Nothing is re-weighted or invented.
 */
export type ClueGroup = FeatureKey | 'size';
export const CLUE_GROUPS: readonly ClueGroup[] = [...FEATURE_KEYS, 'size'];
/** A clue counts as "similar" only at or above these levels (categorical: at least half the clue words in common,
 *  e.g. 1 of 2 words each → 0.5; size: per-dimension normalised gaps that add up to ≤ 0.1 of the maximum). */
export const SIMILAR_AT: Record<'clue' | 'size', number> = { clue: 0.5, size: 0.9 };

export interface ClueScore {
  group: ClueGroup;
  /** 1 = identical in the model's encoding, 0 = nothing in common. */
  similarity: number;
  /** This group's contribution to the squared distance (= 1 − similarity). */
  squaredGap: number;
  similar: boolean;
  /** Clue words the item and the example really share (categorical clues only). */
  sharedWords: string[];
}
export interface NeighborClues { scores: ClueScore[]; /** Similar clues, most similar first (max 3). */ top: ClueScore[]; distanceSquared: number }

/** Slice positions of each group inside an encoded vector for this encoder. */
export function groupSlices(encoder: EncoderState): Record<ClueGroup, [number, number]> {
  const out = {} as Record<ClueGroup, [number, number]>; let at = 0;
  for (const key of FEATURE_KEYS) { const n = (encoder.categories[key]?.length ?? 0) + 1; out[key] = [at, at + n]; at += n; }
  out.size = [at, at + Object.keys(encoder.ranges).length];
  return out;
}

export function compareClues(encoder: EncoderState, itemVector: readonly number[], neighborVector: readonly number[],
  itemFeatures?: Partial<Record<FeatureKey, string>>, neighborFeatures?: Partial<Record<FeatureKey, string>>): NeighborClues {
  const slices = groupSlices(encoder); const end = slices.size[1];
  if (itemVector.length !== end || neighborVector.length !== end) throw new Error('Vector does not match this model’s encoding.');
  let total = 0;
  const scores = CLUE_GROUPS.map((group): ClueScore => {
    const [a, b] = slices[group]; let gap = 0;
    for (let i = a; i < b; i++) gap += (itemVector[i] - neighborVector[i]) ** 2;
    total += gap;
    const similarity = Math.max(0, Math.min(1, 1 - gap));
    const vocab = group === 'size' ? [] : encoder.categories[group] ?? [];
    const sharedWords = group === 'size' || !itemFeatures?.[group] || !neighborFeatures?.[group] ? []
      : categoryTokens(itemFeatures[group]!).filter((t) => vocab.includes(t) && categoryTokens(neighborFeatures[group]!).includes(t));
    const similar = group === 'size' ? similarity >= SIMILAR_AT.size : similarity >= SIMILAR_AT.clue && sharedWords.length > 0;
    return { group, similarity, squaredGap: gap, similar, sharedWords };
  });
  const top = scores.filter((s) => s.similar).sort((x, y) => y.similarity - x.similarity || CLUE_GROUPS.indexOf(x.group) - CLUE_GROUPS.indexOf(y.group)).slice(0, 3);
  return { scores, top, distanceSquared: total };
}
