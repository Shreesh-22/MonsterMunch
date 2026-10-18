// "See the clues" (UX phase 2): the per-clue similarity must be an exact decomposition of the real KNN distance,
// and a clue may only be called "similar" when the encoded values (and, for word clues, real shared words) support it.
import test from 'node:test'; import assert from 'node:assert/strict'; import { build } from 'esbuild';
import { mkdtemp, readFile, rm } from 'node:fs/promises'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const tmp = await mkdtemp(join(tmpdir(), 'mmc-clues-'));
await build({ stdin: { contents: "export * from './src/items/KNN';export * from './src/items/ClueSimilarity';export * from './src/items/ItemCatalog';", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: join(tmp, 'b.mjs'), logLevel: 'error', define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false' } });
const M = await import(pathToFileURL(join(tmp, 'b.mjs')).href); await rm(tmp, { recursive: true, force: true });
const catalog = M.ItemCatalog.fromJson(JSON.parse(await readFile('public/assets/items/catalog.json', 'utf8')));
const all = catalog.items ?? catalog.all?.() ?? [...(catalog.records?.values?.() ?? [])];
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

test('per-clue similarities sum exactly to the real squared KNN distance, over many random training sets', () => {
  assert.ok(all.length >= 30, 'catalogue loaded');
  let checked = 0, similarTags = 0, overall = 0;
  for (let trial = 0; trial < 40; trial++) {
    const shuffled = [...all].sort(() => rnd() - 0.5); const train = shuffled.slice(0, 10); const tests = shuffled.slice(10, 16);
    const model = M.ItemKNN.train(train.map((it, i) => ({ itemId: it.id, studentLabel: rnd() < 0.5 ? 'food' : 'non-food', order: i, features: { ...it.features }, numeric: M.featureInput(it).numeric })), 3);
    const enc = model.snapshot.encoder;
    for (const it of tests) {
      const p = model.predict(it.id, M.featureInput(it));
      for (const n of p.neighbors) {
        const nb = catalog.get(n.itemId);
        const c = M.compareClues(enc, p.vector, n.vector, it.features, nb.features);
        assert.equal(c.scores.length, 6);
        assert.ok(Math.abs(c.distanceSquared - n.distance ** 2) < 1e-9, 'Σ(1 − similarity) = distance²');
        for (const s of c.scores) {
          assert.ok(s.squaredGap <= 1 + 1e-9, 'each clue adds at most 1 to the squared distance');
          assert.ok(s.similarity >= 0 && s.similarity <= 1 && Math.abs(s.squaredGap - (1 - s.similarity)) < 1e-9);
          if (s.group === 'size') { if (s.similar) assert.ok(s.similarity >= M.SIMILAR_AT.size); }
          else {
            const mine = M.categoryTokens(it.features[s.group]), theirs = M.categoryTokens(nb.features[s.group]);
            assert.deepEqual(s.sharedWords, mine.filter((t) => theirs.includes(t) && enc.categories[s.group].includes(t)), 'shared words are real tokens of both items');
            if (s.similar) { assert.ok(s.similarity >= M.SIMILAR_AT.clue); assert.ok(s.sharedWords.length > 0, 'never "similar" without a real shared word'); similarTags++; }
            if (!s.sharedWords.length) assert.ok(!s.similar);
          }
        }
        assert.ok(c.top.length <= 3 && c.top.every((t) => t.similar));
        for (let i = 1; i < c.top.length; i++) assert.ok(c.top[i - 1].similarity >= c.top[i].similarity, 'most similar first');
        if (!c.top.length) overall++;
        checked++;
      }
    }
  }
  assert.ok(checked > 600 && similarTags > 0, JSON.stringify({ checked, similarTags, overall }));
});

test('groups line up with the encoder: identical items are 100% alike, vectors from another encoding are refused', () => {
  const train = all.slice(0, 10);
  const model = M.ItemKNN.train(train.map((it, i) => ({ itemId: it.id, studentLabel: i % 2 ? 'food' : 'non-food', order: i, features: { ...it.features }, numeric: M.featureInput(it).numeric })), 3);
  const p = model.predict(train[0].id, M.featureInput(train[0]));
  const self = p.neighbors.find((n) => n.itemId === train[0].id);
  const c = M.compareClues(model.snapshot.encoder, p.vector, self.vector, train[0].features, train[0].features);
  assert.ok(c.scores.every((s) => Math.abs(s.similarity - 1) < 1e-12) && c.top.length === 3);
  const sl = M.groupSlices(model.snapshot.encoder); assert.equal(sl.size[1], p.vector.length);
  assert.throws(() => M.compareClues(model.snapshot.encoder, p.vector.slice(1), self.vector));
});
