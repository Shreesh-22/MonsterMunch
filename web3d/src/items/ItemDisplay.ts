import * as THREE from 'three';
import { ItemCatalog } from './ItemCatalog';
import type { ItemId, ItemRecord } from './types';
import type { GripOptions } from '../player/HandAttachment';

/**
 * Display-size rules. Models keep their real-world size (catalog dimensionsM); only the wrapper node is scaled.
 * Uniform scaling only — proportions are never stretched.
 */
export const DISPLAY = {
  /** Main game: largest dimension maps to 0.75–1.25 m (Munch is ~2.2 m tall at 1.5×). Small things grow more than
   *  large ones, but the size order is kept (a candy still reads smaller than a burger). */
  /** ×3 (October 2026, items were hard to see): largest dimension now 2.25–3.75 m, same size order as before. */
  world: { base: 1.8, perMetre: 9.0, min: 2.25, max: 3.75 },
  /** Floating presentation in the city (height/bob scaled with the larger items; never below the road). */
  float: { height: 0.9, bob: 0.15, bobHz: 0.35, spinRadPerSec: 0.45 },
  /** Grip in Munch's robotic hand: held size is real size × factor, clamped (metres, world units). */
  grip: { factor: 1.7, min: 0.17, max: 0.3 },
} as const;

/** Largest dimension the item should have in the city (metres). */
export function worldDisplaySize(item: ItemRecord): number {
  const real = ItemCatalog.largest(item); const w = DISPLAY.world;
  return THREE.MathUtils.clamp(w.base + real * w.perMetre, w.min, w.max);
}
export function worldDisplayScale(item: ItemRecord): number { return worldDisplaySize(item) / Math.max(1e-6, ItemCatalog.largest(item)); }

/** Per-item grip overrides (hand.L local space). Long items are held a little further out and turned along the fingers. */
const GRIP_OVERRIDES: Partial<Record<ItemId, Partial<GripOptions>>> = {
  carrot: { rotation: [0, 0, Math.PI / 2] },
  pencil: { rotation: [0, 0, Math.PI / 2] },
  banana: { rotation: [0, 0, Math.PI / 2] },
  butter: { rotation: [0, 0, Math.PI / 2] },
  butter_candle: { rotation: [0, 0, Math.PI / 2] },
  coconut: { offset: [0, 0.12, 0.05] },
};
/** Grip used by MunchCharacter.playEating for this item (Eating clip timing is unchanged: 0.33 s grab, 1.20 s consume). */
export function gripFor(item: ItemRecord, base: GripOptions): GripOptions {
  const g = DISPLAY.grip;
  const fitSize = THREE.MathUtils.clamp(ItemCatalog.largest(item) * g.factor, g.min, g.max);
  return { ...base, fitSize, ...GRIP_OVERRIDES[item.id] };
}

/** Deterministic 0..1 phase per item id so items never move in lock-step. */
export function phaseFor(id: string): number {
  let h = 2166136261; for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 10000) / 10000;
}
