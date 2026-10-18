/**
 * Builds the designated-route mask used to keep Munch on the city's roads, sidewalks/paths, plazas and bridges.
 * Source: the mesh-derived layers already baked into public/assets/minimap/city-map.svg by build-minimap.mjs
 * (roads = Roads_Asphalt__*, paths = Roads_Walks__/Park_Paths__/Central_Plaza_Paving, bridges = Bridge_/Footbridge_*),
 * plus the manifest's gameplay zones (lawns used for gameplay). Lawns, terrain and water outside them are not routes.
 * Output: public/assets/city/mmc_city_route_mask.json, aligned 1:1 with mmc_city_full_collision.json cells.
 * Never modifies the city GLBs, the collision file, the minimap or Blender files.  Run from web3d:
 *   node scripts/build-route-mask.mjs
 */
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const asset = (p) => new URL(`../public/assets/${p}`, import.meta.url);
const svgBytes = await readFile(asset('minimap/city-map.svg')); const svg = svgBytes.toString('utf8');
const collisionBytes = await readFile(asset('city/mmc_city_full_collision.json')); const col = JSON.parse(collisionBytes);
const manifest = JSON.parse(await readFile(asset('city/mmc_city_manifest.json'), 'utf8'));
const LAYERS = { roads: '#6e5a48', paths: '#fffbf2', bridges: '#ffc23d' };
const { nx, ny, cell } = col; const [ox, oy] = col.origin;
const route = new Uint8Array(nx * ny);
const walk = Buffer.from(col.walkable_b64, 'base64');
const counts = {};
const mark = (x0, z0, w, h, v = 1) => {
  // rect in Three.js x/z; Blender by = -z. Mark collision cells whose centre lies inside the rect.
  const i0 = Math.max(0, Math.ceil((x0 - ox) / cell - 0.5)), i1 = Math.min(nx - 1, Math.floor((x0 + w - ox) / cell - 0.5));
  const j0 = Math.max(0, Math.ceil((-(z0 + h) - oy) / cell - 0.5)), j1 = Math.min(ny - 1, Math.floor((-z0 - oy) / cell - 0.5));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) route[j * nx + i] = v;
};
for (const [layer, fill] of Object.entries(LAYERS)) {
  const m = svg.match(new RegExp(`<path fill="${fill}" d="([^"]*)"`)); if (!m) throw new Error(`layer ${layer} missing from city-map.svg`);
  let n = 0; for (const r of m[1].matchAll(/M(-?[\d.]+) (-?[\d.]+)h(-?[\d.]+)v(-?[\d.]+)h-?[\d.]+z/g)) { mark(+r[1], +r[2], +r[3], +r[4]); n++; }
  counts[layer] = n;
}
// gameplay zones (Blender x/y/z, radius): walkable lawns/plazas the game uses
for (const z of manifest.gameplay_zones) {
  const [bx, by] = z.xyz, r = z.radius;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const cx = ox + (i + 0.5) * cell, cy = oy + (j + 0.5) * cell; if ((cx - bx) ** 2 + (cy - by) ** 2 <= r * r) route[j * nx + i] = 1; }
}
// spawn pad: the start point is always a route
{ const [sx, sy] = col.spawn; const i = Math.floor((sx - ox) / cell), j = Math.floor((sy - oy) / cell); for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) route[(j + dj) * nx + i + di] = 1; }
// one-cell dilation: the mesh raster is centre-sampled, so kerb edges and narrow bridge decks would otherwise lose
// a half cell on each side and the 0.35 m player disc could not fit through legitimate 1–1.5 m footbridges.
const dil = route.slice();
for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const k = j * nx + i; if (route[k]) continue; if (route[k - 1] || route[k + 1] || route[k - nx] || route[k + nx]) dil[k] = 1; }
// Connectivity: every designated piece (e.g. a footbridge whose landing is lawn in the mesh data) must be reachable
// from the spawn. For each unreachable piece, open the shortest walkable corridor (through the ORIGINAL collision grid)
// back to the network, two cells wide. This never opens anything the collision grid blocks.
const heights = new Int16Array(Buffer.from(col.height_cm_int16_b64, 'base64').buffer.slice(0));
const R = 0.35;
const stand = (m, i, j) => { const x = ox + (i + 0.5) * cell, y = oy + (j + 0.5) * cell;
  for (const [dx, dy] of [[0, 0], [R, 0], [-R, 0], [0, R], [0, -R]]) { const a = Math.floor((x + dx - ox) / cell), b = Math.floor((y + dy - oy) / cell); if (a < 0 || b < 0 || a >= nx || b >= ny || !m[b * nx + a]) return false; } return true; };
const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const both = () => { const m = new Uint8Array(nx * ny); for (let k = 0; k < m.length; k++) m[k] = dil[k] && walk[k] ? 1 : 0; return m; };
const flood = (m, seeds) => { const seen = new Uint8Array(nx * ny), q = []; for (const k of seeds) { seen[k] = 1; q.push(k); }
  for (let h = 0; h < q.length; h++) { const k = q[h], i = k % nx, j = (k - i) / nx; for (const [di, dj] of N4) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= nx || b >= ny) continue; const kk = b * nx + a; if (!seen[kk] && stand(m, a, b)) { seen[kk] = 1; q.push(kk); } } } return seen; };
const spawnK = Math.floor((col.spawn[1] - oy) / cell) * nx + Math.floor((col.spawn[0] - ox) / cell);
let bridged = 0;
for (let pass = 0; pass < 20; pass++) {
  const m = both(), reach = flood(m, [spawnK]);
  const orphan = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; if (m[k] && !reach[k] && stand(m, i, j)) orphan.push(k); }
  if (!orphan.length) break;
  // multi-source BFS from the orphan cells through the original walkable grid until a reachable cell is hit
  const comp = flood(m, [orphan[0]]), prev = new Int32Array(nx * ny).fill(-1), seen = new Uint8Array(nx * ny), q = [];
  for (let k = 0; k < comp.length; k++) if (comp[k]) { seen[k] = 1; q.push(k); }
  let hit = -1;
  for (let h = 0; h < q.length && hit < 0; h++) { const k = q[h], i = k % nx, j = (k - i) / nx;
    for (const [di, dj] of N4) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= nx || b >= ny) continue; const kk = b * nx + a;
      if (seen[kk] || !stand(walk, a, b)) continue; seen[kk] = 1; prev[kk] = k; if (reach[kk]) { hit = kk; break; } q.push(kk); } }
  if (hit < 0) { for (let k = 0; k < comp.length; k++) if (comp[k]) dil[k] = 0; continue; }   // truly isolated by the collision grid: drop it
  for (let k = hit; k >= 0 && !comp[k]; k = prev[k]) { const i = k % nx, j = (k - i) / nx; for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < nx && b < ny) dil[b * nx + a] = 1; } bridged++; }
}
counts.connectorCells = bridged;
let routeCells = 0, walkRoute = 0; for (let k = 0; k < dil.length; k++) { if (dil[k]) routeCells++; if (dil[k] && walk[k]) walkRoute++; }
const out = { version: 1, note: 'Designated routes (roads, sidewalks/paths, plazas, bridges, gameplay zones). Same grid as mmc_city_full_collision.json; 1 = route.',
  origin: col.origin, cell, nx, ny, route_b64: Buffer.from(dil).toString('base64'), counts: { ...counts, zones: manifest.gameplay_zones.length, routeCells, walkableRouteCells: walkRoute },
  sources: { 'minimap/city-map.svg': createHash('sha256').update(svgBytes).digest('hex'), 'city/mmc_city_full_collision.json': createHash('sha256').update(collisionBytes).digest('hex') } };
await writeFile(asset('city/mmc_city_route_mask.json'), JSON.stringify(out) + '\n');
console.log(JSON.stringify(out.counts));
