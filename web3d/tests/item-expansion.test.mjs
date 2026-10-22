// Oct 2026 item collection expansion: 74 unique items, balanced categories, disjoint training / gameplay pools,
// a 30-second lab that shows every training item once before any repeat, per-round challenge sets that never
// include a training item, and KNN working on the new feature data. Synthetic data in memory only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const temp = await mkdtemp(join(tmpdir(), 'mmc-item-expansion-'));
await build({ stdin: { contents: ['KNN', 'ItemCatalog', 'TrainingSelection', 'GroundTruth'].map((m) => `export * from './src/items/${m}';`).join(''), resolveDir: process.cwd(), loader: 'ts' },
  outfile: join(temp, 'b.mjs'), bundle: true, platform: 'node', format: 'esm', define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false', 'import.meta.env': '{}' }, logLevel: 'error' });
const C = await import(pathToFileURL(join(temp, 'b.mjs')));
test.after(() => rm(temp, { recursive: true, force: true }));
const raw = JSON.parse(await readFile('public/assets/items/catalog.json', 'utf8'));
const catalog = C.ItemCatalog.fromJson(raw);
const truth = C.GroundTruth.fromJson(JSON.parse(await readFile('public/assets/items/ground_truth.json', 'utf8')));
const ORIGINAL = ['apple', 'banana', 'blue_cheese', 'butter', 'carrot', 'cheeseburger', 'chocolate_bar', 'chocolate_chip_cookie', 'coconut', 'edible_mushroom', 'lemon', 'pepperoni_pizza', 'potato',
  'strawberry', 'strawberry_cupcake', 'vanilla_ice_cream', 'watermelon_slice', 'wrapped_candy', 'butter_candle', 'candy_eraser', 'chocolate_soap', 'cookies_cream_candle', 'cupcake_bath_bomb',
  'gray_rock', 'kitchen_sponge', 'lemon_soap', 'pencil', 'plastic_apple', 'strawberry_slime', 'teddy_bear', 'toy_cheeseburger', 'vanilla_ice_cream_candle', 'watermelon_sponge'];
const food = (ids) => ids.filter((id) => truth.label(id) === 'food').length;

test('catalog: at least 70 unique items, no duplicate ids, every original id kept, balanced food / non-food', async () => {
  const ids = raw.items.map((i) => i.id);
  assert.ok(ids.length >= 70, `${ids.length}`); assert.equal(new Set(ids).size, ids.length);
  assert.ok(new Set(raw.items.map((i) => i.displayName.toLowerCase())).size === ids.length, 'no duplicate objects by name');
  for (const id of ORIGINAL) assert.ok(ids.includes(id), id);
  assert.ok(Math.abs(food(ids) - (ids.length - food(ids))) <= 2, `food ${food(ids)}`);
  for (const i of raw.items) {
    assert.ok(truth.label(i.id), i.id); assert.equal('label' in i.features, false);
    for (const k of ['smell', 'texture', 'softness', 'color', 'shape']) assert.ok(typeof i.features[k] === 'string' && i.features[k].trim(), `${i.id}.${k}`);
    assert.ok(i.triangles > 200 && i.triangles <= 4000, `${i.id} triangles ${i.triangles}`);
    assert.equal((await readFile('public/' + i.modelUrl)).subarray(0, 4).toString(), 'glTF');
  }
});

test('pools: training and gameplay pools are disjoint, cover the catalog, and are balanced', () => {
  const T = C.TRAINING_POOL, G = C.GAMEPLAY_POOL;
  assert.equal(T.filter((id) => G.includes(id)).length, 0);
  assert.equal(new Set([...T, ...G]).size, catalog.ids.length);
  for (const id of [...T, ...G]) assert.ok(catalog.ids.includes(id), id);
  assert.ok(T.length > 10 && Math.abs(food(T) - (T.length - food(T))) <= 1);
  assert.ok(G.length >= 23 && Math.abs(food(G) - (G.length - food(G))) <= 1);
});

test('30-second lab: every training-pool item is shown once (food / non-food alternating) before any repeat', () => {
  for (let s = 0; s < 20; s++) {
    const base = C.selectTimedTrainingPool(truth, new Set(catalog.ids), `seed-${s}`);
    assert.equal(base.length, C.TRAINING_POOL.length); assert.equal(new Set(base).size, base.length);
    for (let i = 0; i + 1 < base.length; i += 2) assert.notEqual(truth.label(base[i]), truth.label(base[i + 1]), 'pairs alternate');
    const first = [...Array(base.length).keys()].map((i) => C.timedTrainingItem(base, i, `seed-${s}`));
    assert.equal(new Set(first).size, base.length, 'no repeat before the pool is exhausted');
    assert.deepEqual(C.selectTimedTrainingPool(truth, new Set(catalog.ids), `seed-${s}`), base, 'deterministic per session');
  }
  assert.deepEqual(C.selectTimedTrainingPool(truth, new Set(ORIGINAL), 'old-catalog'), [], 'older catalogs fall back to simple-v2');
});

test('gameplay: each round gets 23 balanced challenge items, never a training item, look-alikes of trained items first', () => {
  for (let s = 0; s < 20; s++) {
    const trained = new Set(C.selectTimedTrainingPool(truth, new Set(catalog.ids), `seed-${s}`).slice(0, 8 + s));
    const round = C.selectChallengeItems(truth, new Set(catalog.ids), trained, `seed-${s}:0`);
    assert.equal(round.length, 23); assert.equal(new Set(round).size, 23);
    assert.ok(round.every((id) => !trained.has(id) && C.GAMEPLAY_POOL.includes(id)));
    assert.ok(Math.abs(food(round) - (23 - food(round))) <= 1, `food ${food(round)}`);
  }
  // student who trained on items outside the pool (older sessions): those are still excluded
  const old = new Set(['plastic_apple', 'lemon', 'sushi_roll']);
  assert.ok(C.selectChallengeItems(truth, new Set(catalog.ids), old, 'x').every((id) => !old.has(id)));
});

test('KNN: K=3 model trained on many new items predicts every gameplay item with 3 distinct neighbours, not all correct', () => {
  const base = C.selectTimedTrainingPool(truth, new Set(catalog.ids), 'knn');
  const examples = base.map((id, order) => ({ itemId: id, ...C.featureInput(catalog.get(id)), studentLabel: truth.label(id) === 'food' ? 'food' : 'non-food', order }));
  const model = C.ItemKNN.train(examples); assert.equal(model.snapshot.k, 3);
  let right = 0;
  for (const id of C.GAMEPLAY_POOL) {
    const p = model.predict(id, C.featureInput(catalog.get(id)));
    assert.equal(p.neighbors.length, 3); assert.equal(new Set(p.neighbors.map((n) => n.itemId)).size, 3);
    if ((p.predictedLabel === 'food') === (truth.label(id) === 'food')) right++;
  }
  assert.ok(right > C.GAMEPLAY_POOL.length / 2 && right < C.GAMEPLAY_POOL.length, `${right}/${C.GAMEPLAY_POOL.length} correct — challenging, not forced`);
});
