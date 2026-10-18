import * as THREE from 'three';
import type { CollisionGrid } from './Collision';

/**
 * Road-network graph built directly on the existing route-restricted CollisionGrid (same cells, same coordinates).
 * A cell is navigable when Munch's 0.35 m disc can stand somewhere inside it (cell centre or ±0.2 m), so narrow but
 * legitimate decks such as the 1 m park footbridge are included while 0.5 m slits are not.
 * Distances are true walking distances along the network (8-connected Dijkstra, no corner cutting), used for
 * spawn spacing, reachability, nearest-item choice, the guide arrow and the chevron trail.
 */
export class NavGraph {
  readonly nav: Uint8Array;
  /** Per cell: bit d set when the move to neighbour d (see DIRS) keeps Munch's whole disc on walkable ground. */
  readonly edges: Uint8Array;
  private readonly fitX: Float32Array; private readonly fitZ: Float32Array;
  static readonly DIRS: readonly (readonly [number, number])[] = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
  readonly nx: number; readonly ny: number; readonly cell: number;
  private heap: Int32Array;
  private heapKey: Float32Array;
  private readonly tmp = new THREE.Vector3();
  static readonly RADIUS = 0.35;

  constructor(readonly grid: CollisionGrid) {
    this.nx = grid.nx; this.ny = grid.ny; this.cell = grid.cell;
    const n = this.nx * this.ny; this.nav = new Uint8Array(n);
    const c = this.tmp, o = 0.2, R = NavGraph.RADIUS;
    this.fitX = new Float32Array(n); this.fitZ = new Float32Array(n); this.edges = new Uint8Array(n);
    for (let j = 0; j < this.ny; j++) for (let i = 0; i < this.nx; i++) {
      if (!grid.cellWalkable(i, j)) continue;
      grid.cellCentre(i, j, c);
      for (const [dx, dz] of [[0, 0], [o, 0], [-o, 0], [0, o], [0, -o]]) if (grid.isWalkable(c.x + dx, c.z + dz, R)) { const k = j * this.nx + i; this.nav[k] = 1; this.fitX[k] = c.x + dx; this.fitZ[k] = c.z + dz; break; }
    }
    // an edge exists only if Munch's disc also fits halfway between the two standing points (no squeezing
    // through pinch points such as diagonal kerb corners); the 1 m footbridge stays connected
    for (let j = 0; j < this.ny; j++) for (let i = 0; i < this.nx; i++) {
      const k = j * this.nx + i; if (!this.nav[k]) continue; let bits = 0;
      NavGraph.DIRS.forEach(([di, dj], d) => {
        const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= this.nx || b >= this.ny) return; const kk = b * this.nx + a; if (!this.nav[kk]) return;
        if (grid.isWalkable((this.fitX[k] + this.fitX[kk]) / 2, (this.fitZ[k] + this.fitZ[kk]) / 2, R * 0.95)) bits |= 1 << d;
      });
      this.edges[k] = bits;
    }
    this.heap = new Int32Array(n); this.heapKey = new Float32Array(n);
  }

  index(x: number, z: number): number { const [i, j] = this.grid.cellOf(x, z); return i < 0 || j < 0 || i >= this.nx || j >= this.ny ? -1 : j * this.nx + i; }
  /** Navigable cell nearest to a world point (within `maxCells`), or -1. */
  nearestNav(x: number, z: number, maxCells = 6): number {
    const [ci, cj] = this.grid.cellOf(x, z);
    for (let r = 0; r <= maxCells; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
      const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= this.nx || j >= this.ny) continue;
      if (this.nav[j * this.nx + i]) return j * this.nx + i;
    }
    return -1;
  }
  centre(k: number, out = new THREE.Vector3()): THREE.Vector3 { const i = k % this.nx, j = (k - i) / this.nx; return this.grid.cellCentre(i, j, out); }

  /**
   * Walking distance (metres) from the sources to every navigable cell; Infinity where unreachable.
   * `prev` (optional) receives the predecessor of each cell for path extraction.
   */
  distances(sources: readonly number[], out?: Float32Array, prev?: Int32Array, maxMetres = Infinity): Float32Array {
    const n = this.nx * this.ny, dist = out ?? new Float32Array(n); dist.fill(Infinity); prev?.fill(-1);
    const heap = this.heap, key = this.heapKey; let size = 0;
    const push = (k: number, d: number) => { let i = size++; while (i > 0) { const p = (i - 1) >> 1; if (key[p] <= d) break; heap[i] = heap[p]; key[i] = key[p]; i = p; } heap[i] = k; key[i] = d; };
    const pop = () => { const top = heap[0]; const lastK = heap[--size], lastD = key[size]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= size) break; if (c + 1 < size && key[c + 1] < key[c]) c++; if (key[c] >= lastD) break; heap[i] = heap[c]; key[i] = key[c]; i = c; } heap[i] = lastK; key[i] = lastD; return top; };
    for (const s of sources) if (s >= 0 && this.nav[s]) { dist[s] = 0; push(s, 0); }
    const nx = this.nx, nav = this.nav, edges = this.edges, dirs = NavGraph.DIRS, c1 = this.cell, c2 = this.cell * Math.SQRT2;
    while (size > 0) {
      const d0 = key[0], k = pop(); if (d0 > dist[k]) continue; if (d0 > maxMetres) break;
      const i = k % nx, j = (k - i) / nx;
      const e = edges[k];
      for (let d = 0; d < 8; d++) {
        if (!(e & (1 << d))) continue; const [di, dj] = dirs[d]; const a = i + di, b = j + dj;
        const kk = b * nx + a;
        if (di && dj && (!nav[j * nx + a] || !nav[b * nx + i])) continue;   // no corner cutting past obstacles
        const nd = d0 + (di && dj ? c2 : c1);
        if (nd < dist[kk]) { dist[kk] = nd; if (prev) prev[kk] = k; push(kk, nd); }
      }
    }
    return dist;
  }

  /** Cells from `target` back to the source of a `distances()` run, returned source → target. */
  path(prev: Int32Array, target: number, limit = 6000): number[] {
    const out: number[] = []; for (let k = target; k >= 0 && out.length < limit; k = prev[k]) out.push(k);
    return out.reverse();
  }
}
