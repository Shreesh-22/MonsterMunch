import type { ItemId, ItemRecord } from './types';

export const ITEM_CATALOG_URL = `${import.meta.env.BASE_URL}assets/items/catalog.json`;

/** Student-facing item metadata (33 items). Loaded once and shared by training and the main game. */
export class ItemCatalog {
  private constructor(readonly items: readonly ItemRecord[], private readonly byId: ReadonlyMap<ItemId, ItemRecord>) {}

  static fromJson(data: unknown): ItemCatalog {
    const d = data as { version?: number; items?: ItemRecord[] };
    if (d?.version !== 1 || !Array.isArray(d.items)) throw new Error('Item catalog has an unexpected format.');
    const ok = d.items.filter((i) => typeof i?.id === 'string' && typeof i.modelUrl === 'string' && typeof i.displayName === 'string' && i.features && i.dimensionsM);
    if (ok.length !== d.items.length) console.warn(`[items] ${d.items.length - ok.length} catalog entries were malformed and skipped.`);
    const map = new Map(ok.map((i) => [i.id, i] as const));
    if (map.size !== ok.length) throw new Error('Item catalog contains duplicate ids.');
    return new ItemCatalog(ok, map);
  }

  get(id: ItemId): ItemRecord | undefined { return this.byId.get(id); }
  has(id: ItemId): boolean { return this.byId.has(id); }
  get ids(): ItemId[] { return this.items.map((i) => i.id); }
  /** Largest real-world dimension in metres. */
  static largest(item: ItemRecord): number { const d = item.dimensionsM; return Math.max(d.width, d.height, d.depth); }
}

let pending: Promise<ItemCatalog> | null = null;
/** Shared catalog (fetched once per page). A failure is not cached, so a later call retries. */
export function loadItemCatalog(url = ITEM_CATALOG_URL): Promise<ItemCatalog> {
  pending ??= fetch(url).then(async (r) => {
    if (!r.ok) throw new Error(`Item catalog failed to load (${r.status})`);
    return ItemCatalog.fromJson(await r.json());
  }).catch((e) => { pending = null; throw e; });
  return pending;
}
