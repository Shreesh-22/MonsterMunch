// Builds the game's item assets from the item collection (characters/items/) — run with `node scripts/build-item-catalog.mjs`.
// * copies each GLB byte-for-byte to public/assets/items/models/<id>.glb (flat, so URLs never reveal food/non-food)
// * writes public/assets/items/catalog.json   — student-facing data only (names, features, dimensions)
// * writes public/assets/items/ground_truth.json — answer key + look-alike pairs, read only by src/items/GroundTruth.ts
// The source GLBs and items.json are never modified.
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const root = new URL('../../characters/items/', import.meta.url);
const out = new URL('../public/assets/items/', import.meta.url);
await mkdir(new URL('models/', out), { recursive: true });
const meta = JSON.parse(await readFile(new URL('metadata/items.json', root), 'utf8'));
// Oct 2026 expansion: 41 more items live in their own metadata file (items.json is never modified)
try { const x = JSON.parse(await readFile(new URL('metadata/items_expansion.json', root), 'utf8'));
  const have = new Set(meta.items.map((m) => m.id));
  for (const m of x.items) { if (have.has(m.id)) throw new Error(`duplicate item id ${m.id}`); have.add(m.id); meta.items.push(m); }
} catch (e) { if (e.code !== 'ENOENT') throw e; }
const md5 = (b) => createHash('md5').update(b).digest('hex');
// glTF bounds (Y-up) of the exported model: exact per-vertex AABB over the scene graph
function bounds(buf) {
  const clen = buf.readUInt32LE(12); const j = JSON.parse(buf.subarray(20, 20 + clen).toString('utf8')); const bin = 20 + clen + 8;
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]; let tris = 0;
  const q2m = (n) => { const t = n.translation ?? [0, 0, 0], s = n.scale ?? [1, 1, 1], [x, y, z, w] = n.rotation ?? [0, 0, 0, 1];
    const R = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]];
    return [...R.map((r, i) => [r[0] * s[0], r[1] * s[1], r[2] * s[2], t[i]]), [0, 0, 0, 1]]; };
  const mul = (A, B) => A.map((r) => [0, 1, 2, 3].map((c) => r.reduce((s, v, k) => s + v * B[k][c], 0)));
  const walk = (ni, M) => { const n = j.nodes[ni]; const W = mul(M, q2m(n));
    if (n.mesh !== undefined) for (const p of j.meshes[n.mesh].primitives) {
      const a = j.accessors[p.attributes.POSITION], bv = j.bufferViews[a.bufferView], st = bv.byteStride ?? 12, off = bin + (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
      tris += (p.indices !== undefined ? j.accessors[p.indices].count : a.count) / 3;
      for (let i = 0; i < a.count; i++) { const v = [buf.readFloatLE(off + i * st), buf.readFloatLE(off + i * st + 4), buf.readFloatLE(off + i * st + 8)];
        for (let r = 0; r < 3; r++) { const w = W[r][0] * v[0] + W[r][1] * v[1] + W[r][2] * v[2] + W[r][3]; if (w < mn[r]) mn[r] = w; if (w > mx[r]) mx[r] = w; } } }
    for (const c of n.children ?? []) walk(c, W); };
  for (const ni of j.scenes[j.scene ?? 0].nodes) walk(ni, [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]);
  return { size: mx.map((v, i) => +(v - mn[i]).toFixed(4)), triangles: tris, materials: (j.materials ?? []).length };
}
const PAIRS = [['apple', 'plastic_apple'], ['cheeseburger', 'toy_cheeseburger'], ['vanilla_ice_cream', 'vanilla_ice_cream_candle'], ['chocolate_bar', 'chocolate_soap'],
  ['strawberry_cupcake', 'cupcake_bath_bomb'], ['watermelon_slice', 'watermelon_sponge'], ['wrapped_candy', 'candy_eraser'], ['lemon', 'lemon_soap'], ['butter', 'butter_candle'],
  ['potato', 'gray_rock'], ['chocolate_chip_cookie', 'cookies_cream_candle'], ['strawberry', 'strawberry_slime'], ['carrot', 'pencil']];
const items = [], truth = {}, checks = [];
for (const m of meta.items) {
  const src = new URL(`exports/${m.category}/${m.id}.glb`, root); const buf = await readFile(src);
  const dst = new URL(`models/${m.id}.glb`, out); await copyFile(src, dst);
  const same = md5(await readFile(dst)) === md5(buf); if (!same) throw new Error(`copy mismatch ${m.id}`);
  const b = bounds(buf);
  items.push({ id: m.id, displayName: m.displayName, modelUrl: `assets/items/models/${m.id}.glb`, bytes: buf.length, triangles: b.triangles, materialCount: b.materials,
    dimensionsM: { width: b.size[0], height: b.size[1], depth: b.size[2] },
    description: m.visualDescription,
    features: { smell: m.intendedSmell, texture: m.intendedTexture, softness: m.intendedSoftness, color: m.color, shape: m.shape } });
  truth[m.id] = m.isFood ? 'food' : 'not_food';
  checks.push([m.id, md5(buf)]);
}
// Student-facing catalog is sorted alphabetically so its order says nothing about the answer key.
items.sort((a, b) => a.id.localeCompare(b.id));
await writeFile(new URL('catalog.json', out), JSON.stringify({ version: 1, source: 'characters/items/metadata/items.json', units: 'metres', items }, null, 1) + '\n');
await writeFile(new URL('ground_truth.json', out), JSON.stringify({ version: 1, note: 'Answer key for evaluation/reporting only. Never shown to students and never used as a model prediction.', labels: truth, lookalikePairs: PAIRS.map(([food, lookalike]) => ({ food, lookalike })) }, null, 1) + '\n');
console.log(`items: ${items.length}  food: ${Object.values(truth).filter((v) => v === 'food').length}  bytes: ${items.reduce((s, i) => s + i.bytes, 0)}  triangles: ${items.reduce((s, i) => s + i.triangles, 0)}`);
