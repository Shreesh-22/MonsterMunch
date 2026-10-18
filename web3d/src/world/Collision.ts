import * as THREE from 'three';

/**
 * Walkability grid exported from Blender (see documentation/BLENDER_EXPORT.md).
 * Grid is stored in Blender coordinates (x east, y north). Three.js uses x = bx, z = -by.
 */
interface CollisionFile {
  origin: [number, number];
  cell: number;
  nx: number;
  ny: number;
  walkable_b64: string;
  height_cm_int16_b64: string;
  spawn: [number, number];
}

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Designated-route mask (see scripts/build-route-mask.mjs); same grid as the collision file. */
export interface RouteMaskFile { version: 1; origin: [number, number]; cell: number; nx: number; ny: number; route_b64: string }

export class CollisionGrid {
  private walk: Uint8Array;
  /** Walkability before route restriction (water/buildings/props only). */
  private baseWalk: Uint8Array | null = null;
  private route: Uint8Array | null = null;
  private heights: Int16Array;
  readonly ox: number; readonly oy: number; readonly cell: number; readonly nx: number; readonly ny: number;
  readonly spawn: THREE.Vector3;

  constructor(data: CollisionFile) {
    this.ox = data.origin[0]; this.oy = data.origin[1]; this.cell = data.cell; this.nx = data.nx; this.ny = data.ny;
    this.walk = b64ToBytes(data.walkable_b64);
    const hb = b64ToBytes(data.height_cm_int16_b64);
    this.heights = new Int16Array(hb.buffer, hb.byteOffset, hb.byteLength / 2);
    this.spawn = new THREE.Vector3(data.spawn[0], 0, -data.spawn[1]);
    this.spawn.y = this.heightAt(this.spawn.x, this.spawn.z);
  }

  static async load(url: string): Promise<CollisionGrid> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Collision data failed to load (${res.status})`);
    return new CollisionGrid(await res.json());
  }

  private index(x: number, z: number): number {
    const bx = x, by = -z;
    const i = Math.floor((bx - this.ox) / this.cell);
    const j = Math.floor((by - this.oy) / this.cell);
    if (i < 0 || j < 0 || i >= this.nx || j >= this.ny) return -1;
    return j * this.nx + i;
  }

  /** True if a disc of the given radius centred at (x,z) is fully walkable. */
  isWalkable(x: number, z: number, radius = 0.35): boolean {
    const samples: Array<[number, number]> = [[0, 0], [radius, 0], [-radius, 0], [0, radius], [0, -radius]];
    for (const [dx, dz] of samples) {
      const k = this.index(x + dx, z + dz);
      if (k < 0 || this.walk[k] === 0) return false;
    }
    return true;
  }

  /** True once a route mask restricts movement to roads, paths, plazas, bridges and gameplay zones. */
  get routesApplied(): boolean { return !!this.route; }

  /** Restrict walkability to designated routes. Cells blocked by the collision grid stay blocked. */
  applyRouteMask(mask: RouteMaskFile): void {
    if (mask.nx !== this.nx || mask.ny !== this.ny || mask.cell !== this.cell || mask.origin[0] !== this.ox || mask.origin[1] !== this.oy) throw new Error('Route mask does not match the collision grid.');
    const route = b64ToBytes(mask.route_b64); if (route.length !== this.walk.length) throw new Error('Route mask has the wrong size.');
    this.baseWalk ??= this.walk.slice(); this.route = route;
    for (let k = 0; k < this.walk.length; k++) this.walk[k] = this.baseWalk[k] && route[k] ? 1 : 0;
    // the spawn pad must always be standable
    if (!this.isWalkable(this.spawn.x, this.spawn.z)) console.warn('[routes] spawn is not on a route');
  }

  static async loadRouteMask(url: string): Promise<RouteMaskFile> {
    const res = await fetch(url); if (!res.ok) throw new Error(`Route mask failed to load (${res.status})`);
    const data = await res.json(); if (data?.version !== 1 || typeof data.route_b64 !== 'string') throw new Error('Unsupported route mask.');
    return data as RouteMaskFile;
  }

  /** Nearest position (cell centre) where a disc of `radius` fits, searching outward up to `maxDistance` metres.
   *  Used to recover a player restored or pushed off the routes, so Munch can never be trapped. */
  nearestWalkable(x: number, z: number, radius = 0.35, maxDistance = 40): THREE.Vector3 | null {
    if (this.isWalkable(x, z, radius)) return new THREE.Vector3(x, this.heightAt(x, z), z);
    const steps = Math.ceil(maxDistance / this.cell);
    for (let ring = 1; ring <= steps; ring++) {
      let best: THREE.Vector3 | null = null, bestD = Infinity;
      for (let dj = -ring; dj <= ring; dj++) for (let di = -ring; di <= ring; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== ring) continue;
        const px = x + di * this.cell, pz = z + dj * this.cell;
        if (!this.isWalkable(px, pz, radius)) continue;
        const d = di * di + dj * dj; if (d < bestD) { bestD = d; best = new THREE.Vector3(px, this.heightAt(px, pz), pz); }
      }
      if (best) return best;
    }
    return null;
  }

  /** Cell size, origin and raw walkability for route tools (read-only use). */
  cellCentre(i: number, j: number, out: THREE.Vector3): THREE.Vector3 { const bx = this.ox + (i + 0.5) * this.cell, by = this.oy + (j + 0.5) * this.cell; return out.set(bx, this.heights[j * this.nx + i] / 100, -by); }
  cellWalkable(i: number, j: number): boolean { return i >= 0 && j >= 0 && i < this.nx && j < this.ny && this.walk[j * this.nx + i] === 1; }
  /** True where the route mask (not the collision grid) blocks an otherwise walkable land cell. */
  cellOffRoute(i: number, j: number): boolean { if (!this.baseWalk || i < 0 || j < 0 || i >= this.nx || j >= this.ny) return false; const k = j * this.nx + i; return this.baseWalk[k] === 1 && this.walk[k] === 0 && this.heights[k] > -80; }
  cellOf(x: number, z: number): [number, number] { return [Math.floor((x - this.ox) / this.cell), Math.floor((-z - this.oy) / this.cell)]; }

  /** Developer view of the route restriction: off-route land in amber, designated routes in teal. */
  createRouteDebugMesh(): THREE.Group {
    const group = new THREE.Group(); group.name = 'RouteDebug'; group.visible = false;
    const geo = new THREE.PlaneGeometry(this.cell * 0.92, this.cell * 0.92).rotateX(-Math.PI / 2);
    const make = (test: (k: number) => boolean, color: number, opacity: number) => {
      let n = 0; for (let k = 0; k < this.walk.length; k++) if (test(k)) n++;
      const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }), n);
      const m = new THREE.Matrix4(); let c = 0;
      for (let j = 0; j < this.ny; j++) for (let i = 0; i < this.nx; i++) { const k = j * this.nx + i; if (!test(k)) continue;
        m.makeTranslation(this.ox + (i + 0.5) * this.cell, this.heights[k] / 100 + 0.06, -(this.oy + (j + 0.5) * this.cell)); mesh.setMatrixAt(c++, m); }
      mesh.renderOrder = 5; return mesh;
    };
    if (this.baseWalk) group.add(make((k) => this.baseWalk![k] === 1 && this.walk[k] === 0 && this.heights[k] > -80, 0xff9f1c, 0.45));
    group.add(make((k) => this.walk[k] === 1, 0x45c4ba, 0.22));
    return group;
  }

  heightAt(x: number, z: number): number {
    const k = this.index(x, z);
    return k < 0 ? 0 : this.heights[k] / 100;
  }

  /** Marks an axis-aligned world-space box (Three.js x/z) as not walkable, e.g. parked vehicles. */
  blockBox(box: THREE.Box3, pad = 0.15): void {
    for (let z = box.min.z - pad; z <= box.max.z + pad; z += this.cell * 0.5)
      for (let x = box.min.x - pad; x <= box.max.x + pad; x += this.cell * 0.5) {
        const k = this.index(x, z); if (k >= 0) this.walk[k] = 0;
      }
  }

  /** Debug overlay of blocked cells (off by default). */
  createDebugMesh(): THREE.InstancedMesh {
    let blocked = 0;
    // only blocked cells on land / bridges / water features (not the open sea around the islands)
    const shown = (k: number) => !this.walk[k] && this.heights[k] > -80;
    for (let k = 0; k < this.walk.length; k++) if (shown(k)) blocked++;
    const geo = new THREE.PlaneGeometry(this.cell * 0.9, this.cell * 0.9).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: 0xff3355, transparent: true, opacity: 0.35, depthWrite: false });
    const mesh = new THREE.InstancedMesh(geo, mat, blocked);
    const m = new THREE.Matrix4(); let n = 0;
    for (let j = 0; j < this.ny; j++) for (let i = 0; i < this.nx; i++) {
      const k = j * this.nx + i; if (!shown(k)) continue;
      const bx = this.ox + (i + 0.5) * this.cell, by = this.oy + (j + 0.5) * this.cell;
      m.makeTranslation(bx, this.heights[k] / 100 + 0.05, -by); mesh.setMatrixAt(n++, m);
    }
    mesh.visible = false;
    return mesh;
  }
}
