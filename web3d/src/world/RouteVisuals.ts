import * as THREE from 'three';
import type { CollisionGrid } from './Collision';
import { NavGraph } from './NavGraph';

/**
 * Soft edge lines along the designated routes, generated from the same route mask that restricts movement, so the
 * outline always shows exactly where Munch can walk. Edges are only drawn where the route meets land that the
 * route mask (not a building or water) blocks. One merged mesh, one draw call.
 */
export function createRouteOutline(grid: CollisionGrid, opts: { width?: number; color?: number; opacity?: number } = {}): THREE.Mesh | null {
  if (!grid.routesApplied) return null;
  const half = (opts.width ?? 0.12) / 2, lift = 0.035;
  const pos: number[] = []; const idx: number[] = [];
  const c = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  // Marching squares over cell centres: 1 = route, 0 = land blocked only by the route mask; buildings/water count
  // as "inside" so lines are drawn only where a route meets lawn/terrain. Gives smooth 45° corners, not stair steps.
  // 1 = route, 0 = land blocked only by the route mask, -1 = building/water/prop (resolved per square below)
  const r = (i: number, j: number) => (grid.cellWalkable(i, j) ? 1 : grid.cellOffRoute(i, j) ? 0 : -1);
  const v = (i: number, j: number) => Math.max(0, r(i, j));
  const h = (i: number, j: number) => grid.cellCentre(i, j, c).y;
  const seg = (ax: number, az: number, bx: number, bz: number, y: number) => {
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1, px = (-dz / len) * half, pz = (dx / len) * half, base = pos.length / 3;
    pos.push(ax + px, y, az + pz, bx + px, y, bz + pz, bx - px, y, bz - pz, ax - px, y, az - pz);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (let j = 0; j < grid.ny - 1; j++) for (let i = 0; i < grid.nx - 1; i++) {
    let c0 = r(i, j), c1 = r(i + 1, j), c2 = r(i + 1, j + 1), c3 = r(i, j + 1);
    // props inside a lawn (lamps, trees) get no ring; buildings beside a route get no line along their walls
    const fill = c0 === 1 || c1 === 1 || c2 === 1 || c3 === 1 ? 1 : 0;
    if (c0 < 0) c0 = fill; if (c1 < 0) c1 = fill; if (c2 < 0) c2 = fill; if (c3 < 0) c3 = fill;
    const code = c0 | (c1 << 1) | (c2 << 2) | (c3 << 3);
    if (code === 0 || code === 15) continue;
    const p0 = grid.cellCentre(i, j, a).clone(), p2 = grid.cellCentre(i + 1, j + 1, b).clone();
    const x0 = p0.x, x1 = p2.x, z0 = p0.z, z1 = p2.z, xm = (x0 + x1) / 2, zm = (z0 + z1) / 2;
    // edge midpoints: bottom (c0-c1), right (c1-c2), top (c2-c3), left (c3-c0)
    const E: Record<string, [number, number]> = { b: [xm, z0], r: [x1, zm], t: [xm, z1], l: [x0, zm] };
    let y = -Infinity; for (const [di, dj] of [[0, 0], [1, 0], [1, 1], [0, 1]]) if (v(i + di, j + dj)) y = Math.max(y, h(i + di, j + dj));
    y += lift;
    const L: Record<number, string[]> = { 1: ['l', 'b'], 2: ['b', 'r'], 3: ['l', 'r'], 4: ['r', 't'], 5: ['l', 't', 'b', 'r'], 6: ['b', 't'], 7: ['l', 't'], 8: ['t', 'l'], 9: ['t', 'b'], 10: ['b', 'l', 'r', 't'], 11: ['t', 'r'], 12: ['r', 'l'], 13: ['r', 'b'], 14: ['b', 'l'] };
    const e = L[code];
    for (let k = 0; k < e.length; k += 2) seg(E[e[k]][0], E[e[k]][1], E[e[k + 1]][0], E[e[k + 1]][1], y);
  }
  if (!idx.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({ color: opts.color ?? 0xfff3c8, transparent: true, opacity: opts.opacity ?? 0.75, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new THREE.Mesh(geo, mat); mesh.name = 'RouteOutline'; mesh.renderOrder = 2; mesh.frustumCulled = false;
  return mesh;
}

/**
 * Route guidance toward the nearest reachable item, by WALKING distance along the road network (NavGraph):
 *  - a cyan arrow on the ground at Munch's feet pointing along the route (not through buildings),
 *  - a trail of glowing cyan chevrons along the route itself.
 * Both always use the same target and the same path. The target only switches to another item when that item is
 * clearly closer (hysteresis), so near-ties never make the arrow flicker. Paths are recomputed a few times per
 * second (Dijkstra over ~28k road cells); drawing uses two instanced meshes and one arrow, no per-frame allocation.
 */
export class RouteGuide {
  readonly group = new THREE.Group();
  readonly mesh: THREE.InstancedMesh;           // chevron fill (kept name for older tests)
  private readonly outline: THREE.InstancedMesh;
  readonly arrow = new THREE.Group();
  readonly nav: NavGraph;
  private targets: THREE.Vector3[] = [];
  private targetIndex = -1;
  private targetPos: THREE.Vector3 | null = null;
  private pathPts: THREE.Vector3[] = [];
  private dist: Float32Array; private prev: Int32Array;
  private recompute = 0;
  private t = 0;
  private arrowAngle = NaN;
  private readonly lastFrom = new THREE.Vector3(Infinity, 0, 0);
  private readonly m = new THREE.Matrix4(); private readonly q = new THREE.Quaternion(); private readonly s = new THREE.Vector3(); private readonly p = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  /** Path distance (m) from Munch to each current target (Infinity = unreachable), refreshed with the path. */
  distances: number[] = [];
  static readonly CHEVRONS = 10;
  static readonly SPACING = 2.6;
  /** Chevron size multiplier (scaled up with the larger Munch and items). */
  static readonly CHEVRON_SIZE = 1.7;
  /** Guidance hides when the item is this close (the item itself is the cue). */
  static readonly NEAR = 4.5;
  /** Arrow distance from Munch's centre and size (Munch is ~4.4 m tall at the default 3× scale). */
  static readonly ARROW_RING = 2.0; static readonly ARROW_SIZE = 1.45; static readonly TRAIL_START = 3.4;
  /** A different item must be this much closer (fraction and metres) before the target switches. */
  static readonly SWITCH_RATIO = 0.8; static readonly SWITCH_METRES = 3;

  constructor(private readonly grid: CollisionGrid, nav?: NavGraph) {
    this.nav = nav ?? new NavGraph(grid);
    const n = grid.nx * grid.ny; this.dist = new Float32Array(n); this.prev = new Int32Array(n);
    const chevron = (w: number, len: number, th: number) => { const sh = new THREE.Shape(); sh.moveTo(-w, -len / 2); sh.lineTo(0, len / 2 - th); sh.lineTo(w, -len / 2); sh.lineTo(w, -len / 2 + th); sh.lineTo(0, len / 2); sh.lineTo(-w, -len / 2 + th); sh.closePath(); return new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2); };
    // unlit, not tone-mapped and not fogged, so the cyan is the same under any light or camera distance
    const fill = new THREE.MeshBasicMaterial({ color: 0x3ff0ff, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false, fog: false });
    const dark = new THREE.MeshBasicMaterial({ color: 0x0b3a52, transparent: true, opacity: 0.75, depthWrite: false, fog: false });
    this.outline = new THREE.InstancedMesh(chevron(0.36, 0.5, 0.2), dark, RouteGuide.CHEVRONS);
    this.mesh = new THREE.InstancedMesh(chevron(0.28, 0.38, 0.13), fill, RouteGuide.CHEVRONS);
    // explicit draw order: the dark outline ALWAYS before the cyan fill. With equal renderOrder, three.js sorts these
    // transparent meshes by depth (bounding-sphere centre), which flips with the camera and painted the dark outline
    // over the cyan fill (the "dark green / nearly invisible" arrows).
    for (const im of [this.outline, this.mesh]) { im.count = 0; im.frustumCulled = false; }
    this.outline.renderOrder = 4; this.mesh.renderOrder = 5;
    this.mesh.name = 'RouteGuide'; this.outline.name = 'RouteGuideOutline';
    // arrow at Munch's feet: dark outline + cyan fill, flat on the ground
    const arrowShape = (sc: number) => { const sh = new THREE.Shape(); const pts = [[0, 0.62], [0.42, 0.12], [0.16, 0.12], [0.16, -0.4], [-0.16, -0.4], [-0.16, 0.12], [-0.42, 0.12]]; sh.moveTo(pts[0][0] * sc, pts[0][1] * sc); for (const [x, y] of pts.slice(1)) sh.lineTo(x * sc, y * sc); sh.closePath(); return new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2); };
    const aOut = new THREE.Mesh(arrowShape(1.22), dark.clone()); (aOut.material as THREE.MeshBasicMaterial).opacity = 0.85;
    const aFill = new THREE.Mesh(arrowShape(1), fill.clone()); aFill.position.y = 0.004;
    for (const m of [aOut, aFill]) m.frustumCulled = false;
    aOut.renderOrder = 6; aFill.renderOrder = 7;   // outline first, cyan fill on top (same reason as the chevrons)
    this.arrow.add(aOut, aFill); this.arrow.name = 'GuideArrow'; this.arrow.visible = false;
    this.group.add(this.outline, this.mesh, this.arrow); this.group.name = 'RouteGuidance';
  }
  get visibleDots(): number { return this.mesh.count; }
  get pathLength(): number { return this.pathPts.length; }
  get arrowVisible(): boolean { return this.arrow.visible; }
  /** World-space direction the arrow points (radians, atan2(x, z)). */
  get arrowHeading(): number { return this.arrowAngle; }
  get target(): THREE.Vector3 | null { return this.targetPos; }
  get path(): readonly THREE.Vector3[] { return this.pathPts; }

  setTarget(target: THREE.Vector3 | null): void { this.setTargets(target ? [target] : []); }
  /** Candidate items; the guide picks the nearest by walking distance (with hysteresis). */
  setTargets(targets: readonly THREE.Vector3[]): void {
    const same = targets.length === this.targets.length && targets.every((t, i) => t.distanceToSquared(this.targets[i]) < 0.01);
    if (same) return;
    const keep = this.targetPos; this.targets = targets.map((t) => t.clone());
    this.targetIndex = keep ? this.targets.findIndex((t) => t.distanceToSquared(keep) < 0.25) : -1;
    if (this.targetIndex < 0) this.targetPos = null;
    this.recompute = 0;
  }
  /** Hide everything (interaction, pause, menus). */
  hide(): void { this.mesh.count = 0; this.outline.count = 0; this.arrow.visible = false; }

  update(dt: number, from: Readonly<THREE.Vector3>, reduceMotion = false): void {
    this.t += dt;
    if (!this.targets.length) { this.targetPos = null; this.targetIndex = -1; this.pathPts.length = 0; this.hide(); return; }
    this.recompute -= dt;
    if (this.recompute <= 0 || this.lastFrom.distanceToSquared(from) > 2.25) { this.plan(from); this.recompute = 0.35; this.lastFrom.copy(from); }
    if (!this.targetPos || Math.hypot(this.targetPos.x - from.x, this.targetPos.z - from.z) < RouteGuide.NEAR || this.pathPts.length < 2) { this.hide(); return; }
    // ---- arrow: point at the route ~2.2 m ahead
    const ahead = this.pointAlong(from, 3.0, this.p);
    const want = Math.atan2(ahead.x - from.x, ahead.z - from.z);
    if (Number.isNaN(this.arrowAngle)) this.arrowAngle = want;
    else { let d = want - this.arrowAngle; d = Math.atan2(Math.sin(d), Math.cos(d)); this.arrowAngle += d * Math.min(1, dt * (reduceMotion ? 20 : 8)); }
    const ring = RouteGuide.ARROW_RING, bob = reduceMotion ? 0 : Math.sin(this.t * 4) * 0.1;
    const ax = from.x + Math.sin(this.arrowAngle) * (ring + bob), az = from.z + Math.cos(this.arrowAngle) * (ring + bob);
    // sit on the ground under the arrow itself (not at Munch's feet): a kerb or lawn next to the road used to bury it
    this.arrow.position.set(ax, Math.max(from.y, this.grid.heightAt(ax, az)) + 0.07, az);
    this.arrow.rotation.set(0, this.arrowAngle + Math.PI, 0); this.arrow.visible = true;
    const pulse = reduceMotion ? 1 : 1 + Math.sin(this.t * 4) * 0.06; this.arrow.scale.setScalar(pulse * RouteGuide.ARROW_SIZE);
    // ---- chevrons along the path, oriented along it, with a soft travelling glow
    let placed = 0, acc = 0, next = RouteGuide.TRAIL_START; const pts = this.pathPts;
    for (let k = 1; k < pts.length && placed < RouteGuide.CHEVRONS; k++) {
      const a = pts[k - 1], b = pts[k], seg = Math.hypot(b.x - a.x, b.z - a.z); if (seg < 1e-4) continue;
      while (next <= acc + seg && placed < RouteGuide.CHEVRONS) {
        const f = (next - acc) / seg; this.p.set(a.x + (b.x - a.x) * f, 0, a.z + (b.z - a.z) * f);
        if (Math.hypot(this.targetPos.x - this.p.x, this.targetPos.z - this.p.z) < 2.6) { placed = RouteGuide.CHEVRONS + 1; break; }
        this.p.y = this.grid.heightAt(this.p.x, this.p.z) + 0.045;
        this.q.setFromAxisAngle(this.up, Math.atan2(b.x - a.x, b.z - a.z) + Math.PI);
        const wave = reduceMotion ? 1 : 0.82 + 0.25 * Math.max(0, Math.sin(this.t * 3.2 - placed * 0.75));
        this.s.setScalar(RouteGuide.CHEVRON_SIZE * wave * (1 - placed * 0.035)); this.m.compose(this.p, this.q, this.s);
        this.mesh.setMatrixAt(placed, this.m); this.outline.setMatrixAt(placed, this.m); placed++; next += RouteGuide.SPACING;
      }
      acc += seg;
    }
    const count = Math.min(placed, RouteGuide.CHEVRONS); this.mesh.count = count; this.outline.count = count;
    this.mesh.instanceMatrix.needsUpdate = true; this.outline.instanceMatrix.needsUpdate = true;
  }

  /** Dijkstra from Munch; choose the target (with hysteresis) and extract its path. */
  private plan(from: Readonly<THREE.Vector3>): void {
    const start = this.nav.nearestNav(from.x, from.z, 8); this.distances = this.targets.map(() => Infinity);
    if (start < 0) { this.pathPts.length = 0; return; }
    this.nav.distances([start], this.dist, this.prev);
    const cells = this.targets.map((t) => this.nav.nearestNav(t.x, t.z, 4));
    this.distances = cells.map((k) => (k >= 0 ? this.dist[k] : Infinity));
    let best = -1; for (let i = 0; i < cells.length; i++) if (Number.isFinite(this.distances[i]) && (best < 0 || this.distances[i] < this.distances[best])) best = i;
    const cur = this.targetIndex;
    if (cur >= 0 && Number.isFinite(this.distances[cur]) && best >= 0 && best !== cur && !(this.distances[best] < this.distances[cur] * RouteGuide.SWITCH_RATIO - RouteGuide.SWITCH_METRES)) best = cur;
    this.targetIndex = best; this.targetPos = best >= 0 ? this.targets[best] : null;
    this.pathPts.length = 0; if (best < 0) return;
    const cellsPath = this.nav.path(this.prev, cells[best]); const c = new THREE.Vector3();
    this.pathPts.push(new THREE.Vector3(from.x, 0, from.z));
    for (let n = 1; n < cellsPath.length; n++) { if (n % 2 && n !== cellsPath.length - 1) continue; this.nav.centre(cellsPath[n], c); this.pathPts.push(new THREE.Vector3(c.x, 0, c.z)); }
    this.pathPts.push(new THREE.Vector3(this.targetPos!.x, 0, this.targetPos!.z));
  }
  private pointAlong(from: Readonly<THREE.Vector3>, metres: number, out: THREE.Vector3): THREE.Vector3 {
    const pts = this.pathPts; let acc = 0;
    for (let k = 1; k < pts.length; k++) { const a = k === 1 ? from : pts[k - 1], b = pts[k], seg = Math.hypot(b.x - a.x, b.z - a.z); if (acc + seg >= metres && seg > 1e-4) { const f = (metres - acc) / seg; return out.set(a.x + (b.x - a.x) * f, 0, a.z + (b.z - a.z) * f); } acc += seg; }
    const last = pts[pts.length - 1]; return out.set(last.x, 0, last.z);
  }

  dispose(): void {
    this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
    this.group.removeFromParent();
  }
}
