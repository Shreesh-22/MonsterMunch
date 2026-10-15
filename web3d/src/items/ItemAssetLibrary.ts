import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { ItemCatalog } from './ItemCatalog';
import type { ItemId } from './types';

/**
 * Shared GLB cache for all item views (training preview + main-game encounters).
 *  - each GLB is requested at most once per page (in-flight promises are shared)
 *  - instances are `clone(true)` copies: they share geometry and materials with the cached template,
 *    so removing an instance never disposes GPU resources another instance still uses
 *  - only `dispose()` (whole library) frees geometry/materials
 *  - a failed load resolves to `null` (logged once) instead of throwing, so gameplay keeps running
 */
export class ItemAssetLibrary {
  private templates = new Map<ItemId, Promise<THREE.Object3D | null>>();
  private loaded = new Map<ItemId, THREE.Object3D>();
  private failed = new Set<ItemId>();
  private loader = new GLTFLoader();
  /** Count of network requests actually made (tests/diagnostics). */
  requests = 0;

  constructor(private readonly catalog: ItemCatalog, private readonly baseUrl = import.meta.env.BASE_URL) {}

  isLoaded(id: ItemId): boolean { return this.loaded.has(id); }
  hasFailed(id: ItemId): boolean { return this.failed.has(id); }
  get loadedCount(): number { return this.loaded.size; }

  /** Resolve the cached template for an item (loading it if needed). */
  load(id: ItemId): Promise<THREE.Object3D | null> {
    let p = this.templates.get(id);
    if (p) return p;
    const record = this.catalog.get(id);
    if (!record) { console.warn(`[items] unknown item id "${id}"`); return Promise.resolve(null); }
    this.requests++;
    p = this.loader.loadAsync(this.baseUrl + record.modelUrl).then((gltf) => {
      const root = gltf.scene; root.name = `ItemTemplate_${id}`;
      root.traverse((o) => {
        const mesh = o as THREE.Mesh; if (!mesh.isMesh) return;
        mesh.castShadow = true; mesh.receiveShadow = false;
        for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          // keep transparent parts (glass, wrappers, slime) from writing depth over what is behind them
          if (m.transparent) m.depthWrite = false;
        }
      });
      root.updateMatrixWorld(true);
      this.loaded.set(id, root);
      return root;
    }).catch((err: unknown) => {
      this.failed.add(id);
      console.warn(`[items] could not load "${id}" (${record.modelUrl}); the item will be skipped.`, err);
      return null;
    });
    this.templates.set(id, p);
    return p;
  }

  /** Load many items without blocking; resolves when all settle. */
  preload(ids: readonly ItemId[]): Promise<void> { return Promise.all(ids.map((id) => this.load(id))).then(() => undefined); }

  /** A new scene-graph copy sharing geometry/materials with the template; null if the item could not load. */
  async createInstance(id: ItemId): Promise<THREE.Object3D | null> {
    const t = await this.load(id);
    return t ? this.cloneTemplate(id, t) : null;
  }

  /** Synchronous clone when the template is already loaded. */
  instantiateLoaded(id: ItemId): THREE.Object3D | null {
    const t = this.loaded.get(id);
    return t ? this.cloneTemplate(id, t) : null;
  }

  private cloneTemplate(id: ItemId, t: THREE.Object3D): THREE.Object3D {
    const c = t.clone(true); c.name = `Item_${id}`; c.userData.itemId = id;
    return c;
  }

  /** Free every cached GPU resource. Call only when no instance is in use any more. */
  dispose(): void {
    const geometries = new Set<THREE.BufferGeometry>(); const materials = new Set<THREE.Material>();
    for (const t of this.loaded.values()) t.traverse((o) => {
      const mesh = o as THREE.Mesh; if (!mesh.isMesh) return;
      geometries.add(mesh.geometry);
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(m);
    });
    geometries.forEach((g) => g.dispose()); materials.forEach((m) => m.dispose());
    this.templates.clear(); this.loaded.clear(); this.failed.clear();
  }
}
