import type { GroundTruthLabel, ItemId } from './types';

/**
 * The answer key, isolated from everything students see.
 * Allowed uses: balancing which items a training session shows, and later evaluating/reporting accuracy.
 * Never: displaying it before a choice, replacing a student's label, or standing in for a model prediction.
 */
export class GroundTruth {
  private constructor(private readonly labels: ReadonlyMap<ItemId, GroundTruthLabel>, readonly lookalikePairs: readonly { food: ItemId; lookalike: ItemId }[]) {}
  static fromJson(data: unknown): GroundTruth {
    const d = data as { version?: number; labels?: Record<string, string>; lookalikePairs?: { food: string; lookalike: string }[] };
    if (d?.version !== 1 || !d.labels) throw new Error('Ground truth has an unexpected format.');
    const labels = new Map<ItemId, GroundTruthLabel>();
    for (const [id, v] of Object.entries(d.labels)) if (v === 'food' || v === 'not_food') labels.set(id, v);
    return new GroundTruth(labels, (d.lookalikePairs ?? []).filter((p) => labels.get(p.food) === 'food' && labels.get(p.lookalike) === 'not_food'));
  }
  label(id: ItemId): GroundTruthLabel | undefined { return this.labels.get(id); }
  idsWith(label: GroundTruthLabel): ItemId[] { return [...this.labels].filter(([, l]) => l === label).map(([id]) => id); }
}

export const GROUND_TRUTH_URL = `${import.meta.env.BASE_URL}assets/items/ground_truth.json`;
let pending: Promise<GroundTruth> | null = null;
export function loadGroundTruth(url = GROUND_TRUTH_URL): Promise<GroundTruth> {
  pending ??= fetch(url).then(async (r) => { if (!r.ok) throw new Error(`Ground truth failed to load (${r.status})`); return GroundTruth.fromJson(await r.json()); })
    .catch((e) => { pending = null; throw e; });
  return pending;
}
