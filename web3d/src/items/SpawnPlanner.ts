import * as THREE from 'three';
import type { CollisionGrid } from '../world/Collision';
import { NavGraph } from '../world/NavGraph';
import { rng } from './TrainingSelection';

/**
 * Randomised, road-constrained item placement.
 *
 * Candidate spots are taken from the same route-restricted collision grid Munch walks on: navigable cells with a
 * clear 1.9 m radius (so never inside buildings, trees, lamps, props or water), level ground, and reachable from
 * the city spawn along the road network. Each new item is placed by sampling random candidates and keeping one
 * with the largest WALKING distance (Dijkstra over the network, not straight-line) from the other active items
 * and from Munch. If the strict spacing cannot be met, the rules relax step by step (never freezing).
 * Every choice is a pure function of (layout seed, spawn index, Munch's position, active items), so a spawn can be
 * reconstructed exactly for debugging.
 */
export interface SpawnRules { minSeparation: number; minFromPlayer: number; maxFromPlayer: number }
/** Strict first, then progressively relaxed. The last level accepts any reachable spot not on top of Munch/items. */
export const SPAWN_LEVELS: readonly SpawnRules[] = [
  { minSeparation: 30, minFromPlayer: 14, maxFromPlayer: 120 },
  { minSeparation: 22, minFromPlayer: 10, maxFromPlayer: 160 },
  { minSeparation: 14, minFromPlayer: 6, maxFromPlayer: Infinity },
  { minSeparation: 7, minFromPlayer: 3, maxFromPlayer: Infinity },
  { minSeparation: 2, minFromPlayer: 1.5, maxFromPlayer: Infinity },
];
/** Clear walkable radius around a spot. 1.9 m ≥ half the largest enlarged item (3.75 m), so an item never overlaps
 *  a building, tree, lamp, lawn edge or water, and narrow paths/footbridges are never chosen. */
export const SPAWN_CLEAR_RADIUS = 1.9;
const SAMPLES_PER_LEVEL = 80;

export interface SpawnChoice {
  position: THREE.Vector3; cell: number; relaxLevel: number;
  /** Walking distance (m) from Munch, and to the nearest other active item (Infinity if none). */
  pathFromPlayer: number; separation: number; candidatesConsidered: number;
}

export class SpawnPlanner {
  readonly nav: NavGraph;
  /** Valid spawn cells (indices into the grid). */
  readonly candidates: Int32Array;
  private readonly fromSpawn: Float32Array;
  private readonly playerField: Float32Array;
  private readonly itemField: Float32Array;

  constructor(readonly grid: CollisionGrid, nav?: NavGraph) {
    this.nav = nav ?? new NavGraph(grid);
    const n = grid.nx * grid.ny;
    this.fromSpawn = this.nav.distances([this.nav.nearestNav(grid.spawn.x, grid.spawn.z)]);
    this.playerField = new Float32Array(n); this.itemField = new Float32Array(n);
    const out: number[] = []; const c = new THREE.Vector3();
    for (let k = 0; k < n; k++) {
      if (!this.nav.nav[k] || !Number.isFinite(this.fromSpawn[k])) continue;
      this.nav.centre(k, c);
      if (!SpawnPlanner.validSpot(grid, c.x, c.z)) continue;
      out.push(k);
    }
    this.candidates = Int32Array.from(out);
  }

  /** Clear radius, level footprint and dry land at a world point (also used by tests). */
  static validSpot(grid: CollisionGrid, x: number, z: number): boolean {
    if (!grid.isWalkable(x, z, SPAWN_CLEAR_RADIUS) || !grid.isWalkable(x, z, SPAWN_CLEAR_RADIUS * 0.5)) return false;
    const y = grid.heightAt(x, z); if (y < -0.8) return false;
    for (const [dx, dz] of [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]]) if (Math.abs(grid.heightAt(x + dx, z + dz) - y) > 0.12) return false;
    return true;
  }

  /** True if the spot is on the network reachable from the city spawn. */
  reachable(x: number, z: number): boolean { const k = this.nav.nearestNav(x, z, 2); return k >= 0 && Number.isFinite(this.fromSpawn[k]); }
  /** Walking distance between two world points along the network (Infinity if disconnected). */
  pathDistance(a: THREE.Vector3, b: THREE.Vector3): number {
    const ka = this.nav.nearestNav(a.x, a.z), kb = this.nav.nearestNav(b.x, b.z); if (ka < 0 || kb < 0) return Infinity;
    return this.nav.distances([ka], undefined, undefined)[kb];
  }

  /** `levels` defaults to SPAWN_LEVELS (normal spawning); the tutorial's practice item passes closer, shorter rules. */
  pick(seed: string, spawnIndex: number, player: THREE.Vector3, active: readonly THREE.Vector3[], levels: readonly SpawnRules[] = SPAWN_LEVELS): SpawnChoice | null {
    if (!this.candidates.length) return null;
    const r = rng(`${seed}:spawn:${spawnIndex}`);
    let pk = this.nav.nearestNav(player.x, player.z, 10); if (pk < 0) pk = this.nav.nearestNav(this.grid.spawn.x, this.grid.spawn.z);
    this.nav.distances([pk], this.playerField);
    const sources = active.map((p) => this.nav.nearestNav(p.x, p.z)).filter((k) => k >= 0);
    if (sources.length) this.nav.distances(sources, this.itemField); else this.itemField.fill(Infinity);
    let considered = 0;
    for (let level = 0; level < levels.length; level++) {
      const rule = levels[level]; const ok: { k: number; sep: number; dp: number }[] = [];
      const tries = level === levels.length - 1 ? this.candidates.length : SAMPLES_PER_LEVEL;
      for (let t = 0; t < tries; t++) {
        const k = level === levels.length - 1 ? this.candidates[(t + Math.floor(r() * this.candidates.length)) % this.candidates.length] : this.candidates[Math.floor(r() * this.candidates.length)];
        considered++;
        const dp = this.playerField[k], sep = this.itemField[k];
        if (!Number.isFinite(dp)) continue;                          // must be reachable from where Munch is now
        if (dp < rule.minFromPlayer || dp > rule.maxFromPlayer || sep < rule.minSeparation) continue;
        ok.push({ k, sep, dp });
        if (level === levels.length - 1) break;
      }
      if (!ok.length) continue;
      // spread out: among valid samples prefer the most separated, with a little randomness for variety
      ok.sort((a, b) => Math.min(b.sep, 80) - Math.min(a.sep, 80) || a.dp - b.dp);
      const pickFrom = ok.slice(0, Math.min(3, ok.length)); const c = pickFrom[Math.floor(r() * pickFrom.length)];
      const position = this.nav.centre(c.k, new THREE.Vector3()); position.y = this.grid.heightAt(position.x, position.z);
      return { position, cell: c.k, relaxLevel: level, pathFromPlayer: c.dp, separation: c.sep, candidatesConsidered: considered };
    }
    // Munch is somewhere the network cannot reach from (should not happen): plan from the city spawn instead
    if (player.distanceToSquared(this.grid.spawn) > 1) return this.pick(seed, spawnIndex, this.grid.spawn, active, levels);
    return null;
  }
}
