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
/** 'simple-v2' (October 2026): mostly clear examples first, then one moderately tricky item of each kind.
 *  Earlier sessions keep their saved order and their 'balanced-v1' tag. */
export const SELECTION_STRATEGY = 'simple-v2';

/**
 * Curated pools for 'simple-v2'. Every label comes from the answer key (checked at run time); these lists only
 * decide which items are easy enough to TEACH with. Look-alike items (plastic apple, soaps, candles, bath bomb,
 * slime, toy burger…) are kept out of the "clear" pools so students learn the basic pattern first.
 */
export const SIMPLE_POOLS = {
  clearFood: ['apple', 'banana', 'carrot', 'strawberry', 'watermelon_slice', 'cheeseburger', 'pepperoni_pizza', 'chocolate_chip_cookie'],
  clearNonFood: ['teddy_bear', 'pencil', 'gray_rock', 'kitchen_sponge'],
  /** Real food that looks or feels unusual. */
  trickyFood: ['coconut', 'blue_cheese', 'edible_mushroom', 'potato'],
  /** Non-food that resembles food (a look-alike whose food twin is NOT in the training set when possible). */
  trickyNonFood: ['plastic_apple', 'toy_cheeseburger', 'lemon_soap', 'chocolate_soap', 'watermelon_sponge', 'candy_eraser'],
} as const;
export const SIMPLE_COUNTS = { clearFood: 4, clearNonFood: 4, trickyFood: 1, trickyNonFood: 1 } as const;

/**
 * 10 training items: 4 clear food + 4 clear non-food (shuffled together, shown first), then 1 moderately tricky
 * food and 1 moderately tricky non-food (shuffled, shown last). Deterministic per seed. Falls back to
 * balanced-v1 if the catalog is missing pool items.
 */
export function selectSimpleTrainingItems(truth: GroundTruth, available: ReadonlySet<ItemId>, seed: string): ItemId[] {
  const r = rng(`${seed}:simple-v2`);
  const ok = (ids: readonly string[], label: 'food' | 'not_food') => ids.filter((id) => available.has(id) && truth.label(id) === label);
  const clearFood = shuffle(ok(SIMPLE_POOLS.clearFood, 'food'), r).slice(0, SIMPLE_COUNTS.clearFood);
  const clearNon = shuffle(ok(SIMPLE_POOLS.clearNonFood, 'not_food'), r).slice(0, SIMPLE_COUNTS.clearNonFood);
  const chosen = new Set<ItemId>([...clearFood, ...clearNon]);
  const trickyFood = shuffle(ok(SIMPLE_POOLS.trickyFood, 'food'), r).filter((id) => !chosen.has(id)).slice(0, SIMPLE_COUNTS.trickyFood);
  // prefer a look-alike whose food twin is not being taught (so the tricky item is not "explained away")
  const twinOf = new Map(truth.lookalikePairs.map((p) => [p.lookalike, p.food] as const));
  const nonCandidates = shuffle(ok(SIMPLE_POOLS.trickyNonFood, 'not_food'), r);
  const trickyNon = [...nonCandidates.filter((id) => !chosen.has(twinOf.get(id) ?? '')), ...nonCandidates].slice(0, SIMPLE_COUNTS.trickyNonFood);
  if (clearFood.length < 4 || clearNon.length < 4 || trickyFood.length < 1 || trickyNon.length < 1) return selectTrainingItems(truth, available, seed);
  return [...shuffle([...clearFood, ...clearNon], r), ...shuffle([...trickyFood, ...trickyNon], r)];
}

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

/** Timed Training Lab (Oct 2026): 30 seconds; students label as many items as they can. */
export const TRAINING_TIME_LIMIT_SECONDS = 30;
export const TIMED_SELECTION_STRATEGY = 'simple-v2-timed';
/**
 * Item for presentation `index` in timed training. The first pass is the session's balanced set (`base`, the usual
 * 10 simple-v2 items). After that the SAME set repeats — no new items are introduced and the 23 challenge items stay
 * untouched — each further pass reshuffled deterministically per session, never showing one item twice in a row.
 */
export function timedTrainingItem(base: readonly ItemId[], index: number, seed: string): ItemId {
  const n = base.length; if (!n) throw new Error('No training items.');
  if (index < n) return base[index];
  return timedCycle(base, Math.floor(index / n), seed)[index % n];
}
function timedCycle(base: readonly ItemId[], k: number, seed: string): ItemId[] {
  if (k === 0) return [...base];
  const list = shuffle([...base], rng(`${seed}:timed-repeat:${k}`));
  const prevLast = timedCycle(base, k - 1, seed)[base.length - 1];
  if (list.length > 1 && list[0] === prevLast) list.push(list.shift()!);
  return list;
}
