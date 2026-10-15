import type { GroundTruth } from './GroundTruth';
import type { ItemId } from './types';

/** Configurable balanced training selection. Defaults: 10 items, half food, 2 complete look-alike pairs. */
export interface SelectionConfig {
  /** Items per training session (must be ≥ 2). */
  count: number;
  /** Number of complete look-alike pairs (e.g. Apple + Plastic Apple) to include. */
  lookalikePairs: number;
  /** Extra single look-alike twins (non-food that resembles a food not otherwise shown). */
  extraLookalikes: number;
}
export const DEFAULT_SELECTION: SelectionConfig = { count: 10, lookalikePairs: 2, extraLookalikes: 1 };
export const SELECTION_STRATEGY = 'balanced-v1';

/** Small deterministic PRNG (mulberry32) so a session's selection can be reproduced from its seed. */
export function rng(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function shuffle<T>(list: T[], r: () => number): T[] { for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } return list; }

/**
 * Picks a balanced, non-repeating set: equal food / non-food (±1), at least `lookalikePairs` complete confusing pairs,
 * plus familiar items. Pair members are never shown back-to-back. Ground truth is used only to balance the set;
 * nothing about it is shown to the student.
 */
export function selectTrainingItems(truth: GroundTruth, available: ReadonlySet<ItemId>, seed: string, config: SelectionConfig = DEFAULT_SELECTION): ItemId[] {
  const r = rng(seed);
  const food = truth.idsWith('food').filter((id) => available.has(id));
  const nonFood = truth.idsWith('not_food').filter((id) => available.has(id));
  const count = Math.max(2, Math.min(config.count, food.length + nonFood.length));
  const wantFood = Math.min(food.length, Math.ceil(count / 2)), wantNon = Math.min(nonFood.length, count - wantFood);
  const chosen = new Set<ItemId>(); let f = 0, n = 0;
  const pairs = shuffle(truth.lookalikePairs.filter((p) => available.has(p.food) && available.has(p.lookalike)), r);
  const pairOf = new Map<ItemId, ItemId>();
  for (const p of pairs.slice(0, config.lookalikePairs)) {
    if (f >= wantFood || n >= wantNon) break;
    chosen.add(p.food); chosen.add(p.lookalike); pairOf.set(p.food, p.lookalike); pairOf.set(p.lookalike, p.food); f++; n++;
  }
  // a few extra confusing non-food twins whose food partner is NOT in the set
  for (const p of pairs.slice(config.lookalikePairs)) {
    if (n >= wantNon || chosen.size - pairOf.size >= config.extraLookalikes) break;
    if (!chosen.has(p.food)) { chosen.add(p.lookalike); n++; }
  }
  for (const id of shuffle([...food], r)) { if (f >= wantFood) break; if (!chosen.has(id)) { chosen.add(id); f++; } }
  for (const id of shuffle([...nonFood], r)) { if (n >= wantNon) break; if (!chosen.has(id)) { chosen.add(id); n++; } }
  // order: shuffle, then separate pair members that ended up adjacent
  const order = shuffle([...chosen], r);
  for (let pass = 0; pass < 4; pass++) for (let i = 1; i < order.length; i++) {
    if (pairOf.get(order[i]) !== order[i - 1]) continue;
    const j = order.findIndex((id, k) => k !== i && k !== i - 1 && pairOf.get(id) !== order[i - 1] && (k === 0 || pairOf.get(order[k - 1]) !== order[i]) && (k === order.length - 1 || pairOf.get(order[k + 1]) !== order[i]));
    if (j >= 0) [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}
