// Timed (20-second) Training Lab: unlimited answers, repeats of the session's set, one model example per item with the
// latest label, every answer recorded, and the research pipeline (normalizer → disposable PostgreSQL → readable
// views) accepting any number of training responses. Synthetic data in memory only; nothing is sent anywhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const temp = await mkdtemp(join(tmpdir(), 'mmc-timed-training-'));
await build({ stdin: { contents: [...['schema', 'ResearchRecorder', 'export'].map((m) => `export * from './src/research/${m}';`), ...['KNN', 'ItemSessionStore', 'ItemCatalog', 'PredictionResults', 'TrainingSelection', 'GroundTruth'].map((m) => `export * from './src/items/${m}';`), "export * from '../supabase/backend/research';export * from '../supabase/backend/store';"].join(''), resolveDir: process.cwd() },
  outfile: join(temp, 'test.mjs'), bundle: true, platform: 'node', format: 'esm', define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false', 'import.meta.env': '{}' }, logLevel: 'error' });
const C = await import(pathToFileURL(join(temp, 'test.mjs')));
test.after(() => rm(temp, { recursive: true, force: true }));
const iso = '2026-10-20T12:00:00.000Z'; let next = 0;
const storage = () => { const m = new Map(); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const catalog = C.ItemCatalog.fromJson(JSON.parse(await readFile('public/assets/items/catalog.json', 'utf8')));
const truth = C.GroundTruth.fromJson(JSON.parse(await readFile('public/assets/items/ground_truth.json', 'utf8')));
const base = C.selectSimpleTrainingItems(truth, new Set(catalog.ids), 'synthetic-timed');

/** Simulates the controller: plan grows one item at a time; the student answers `n` items (label flips on repeats). */
function timedSession(n, sid = 'synthetic-timed') {
  const st = storage(), rec = new C.ResearchRecorder(st, { iso: () => iso, monotonic: () => 0 }, () => `synthetic-event-${++next}`), store = new C.ItemSessionStore(st, rec);
  rec.begin(sid, true);
  store.startTraining(sid, [base[0]], C.TIMED_SELECTION_STRATEGY, { timeLimitSeconds: C.TRAINING_TIME_LIMIT_SECONDS, baseCount: base.length });
  for (let i = 0; i < n; i++) {
    if (i > 0) store.appendTrainingItem(sid, C.timedTrainingItem(base, i, sid), i);
    const id = store.get(sid).training.order[i], item = catalog.get(id);
    const label = i < base.length ? (i % 2 ? 'non-food' : 'food') : (i % 2 ? 'food' : 'non-food');   // repeats answered the other way
    store.recordResponse(sid, { itemId: id, order: i, studentLabel: label,groundTruthLabel:truth.label(id),answerCorrect:label===(truth.label(id)==='food'?'food':'non-food'), featuresShown: item.features, shownAt: iso, answeredAt: iso, responseSeconds: 0.5 + i / 100, responseTimeBasis: 'foreground-active' });
  }
  return { st, rec, store, sid };
}

test('timed selection: first pass is the balanced set, then the SAME set repeats, reshuffled, never twice in a row', () => {
  const seq = Array.from({ length: 45 }, (_, i) => C.timedTrainingItem(base, i, 'synthetic-timed'));
  assert.deepEqual(seq.slice(0, base.length), base);
  assert.ok(seq.every((id) => base.includes(id)), 'no new items are introduced');
  for (let k = 1; k < 4; k++) assert.deepEqual([...seq.slice(k * base.length, (k + 1) * base.length)].sort(), [...base].sort(), `pass ${k + 1} repeats the set once each`);
  assert.ok(seq.every((id, i) => i === 0 || id !== seq[i - 1]), 'never the same item twice in a row');
  assert.deepEqual(seq, Array.from({ length: 45 }, (_, i) => C.timedTrainingItem(base, i, 'synthetic-timed')), 'deterministic (a refresh shows the same next item)');
  assert.equal(C.TRAINING_TIME_LIMIT_SECONDS, 20);
});

test('more than 10 answers are kept; repeats are numbered; the plan equals what was presented', () => {
  const { store, sid } = timedSession(17);
  const t = store.get(sid).training;
  assert.equal(t.responses.length, 17, 'no 10-item limit');
  assert.equal(t.order.length, 17, 'plan = items actually presented, in order');
  assert.deepEqual(t.responses.map((r) => r.order), [...Array(17).keys()]);
  assert.ok(t.responses.slice(0, 10).every((r) => r.attempt === 1));
  assert.ok(t.responses.slice(10).every((r) => r.attempt === 2), 'second pass marked attempt 2');
  assert.throws(() => store.recordResponse(sid, { ...t.responses[16] }), /does not match/, 'a double click on the same position is rejected');
  assert.equal(t.timeLimitSeconds, 20); assert.equal(t.baseCount, base.length);
});

test('KNN: one example per item with the student\'s LATEST label; labels never corrected; K stays 3', () => {
  const { store, sid } = timedSession(14);
  const responses = store.get(sid).training.responses, ex = store.studentExamples(sid);
  assert.equal(ex.length, new Set(responses.map((r) => r.itemId)).size);
  for (const e of ex) {
    const mine = responses.filter((r) => r.itemId === e.itemId), latest = mine[mine.length - 1];
    assert.equal(e.studentLabel, latest.studentLabel, `${e.itemId} uses the latest answer`); assert.equal(e.order, latest.order);
  }
  const model = store.trainModel(sid, catalog);
  assert.equal(model.snapshot.k, 3); assert.equal(model.snapshot.examples.length, ex.length);
  const item = catalog.items.find((i) => !base.includes(i.id)), p = model.predict(item.id, C.featureInput(item));
  assert.equal(new Set(p.neighbors.map((n) => n.itemId)).size, p.neighbors.length, 'neighbours are distinct items');
  // without repeats every response is an example (exactly as before)
  const { store: s2, sid: id2 } = timedSession(7, 'synthetic-seven');
  assert.equal(s2.studentExamples(id2).length, 7);
});

test('1–2 answers use the existing effective-K behaviour; no examples are invented', () => {
  for (const n of [1, 2]) {
    const { store, sid } = timedSession(n, 'synthetic-small-' + n), model = store.trainModel(sid, catalog);
    const item = catalog.items.find((i) => !base.includes(i.id)), p = model.predict(item.id, C.featureInput(item));
    assert.equal(model.snapshot.examples.length, n); assert.equal(p.effectiveK, n); assert.equal(p.k, 3);
  }
});

test('time is saved monotonically, capped at 20 s, frozen once complete; 0-answer attempts restart cleanly', () => {
  const st = storage(), store = new C.ItemSessionStore(st), sid = 'synthetic-clock';
  store.startTraining(sid, [base[0]], C.TIMED_SELECTION_STRATEGY, { timeLimitSeconds: 20, baseCount: base.length });
  store.saveTrainingTime(sid, 12.3456); assert.equal(store.get(sid).training.activeSeconds, 12.346);
  store.saveTrainingTime(sid, 5); assert.equal(store.get(sid).training.activeSeconds, 12.346, 'never goes back (refresh cannot reset the clock)');
  store.saveTrainingTime(sid, 99); assert.equal(store.get(sid).training.activeSeconds, 20, 'never above the limit');
  // a reload reads the same saved time
  assert.equal(new C.ItemSessionStore(st).get(sid).training.activeSeconds, 20);
  const r = store.restartEmptyTraining(sid, base[0]); assert.equal(r.activeSeconds, 0); assert.deepEqual(r.order, [base[0]]);
  store.appendTrainingItem(sid, base[1], 1); assert.equal(store.get(sid).training.order.length, 2);
  store.appendTrainingItem(sid, base[1], 1); assert.equal(store.get(sid).training.order.length, 2, 'append is idempotent');
  store.recordResponse(sid, { itemId: base[0], order: 0, studentLabel: 'food', featuresShown: catalog.get(base[0]).features, shownAt: iso, answeredAt: iso, responseSeconds: 1, responseTimeBasis: 'foreground-active' });
  assert.throws(() => store.restartEmptyTraining(sid, base[0]), /empty/, 'an attempt with answers is never discarded');
  const done = store.completeTraining(sid, 'time'); assert.equal(done.endReason, 'time'); assert.equal(done.activeSeconds, 20);
  store.saveTrainingTime(sid, 1); assert.equal(store.get(sid).training.activeSeconds, 20, 'frozen after completion');
});

test('research events record count, attempts/repeats, start + completion; bundle validates with 23 answers', () => {
  const { store, rec, sid } = timedSession(23);
  store.trainModel(sid, catalog); store.completeTraining(sid, 'time');
  const events = rec.snapshot(sid).events;
  const labels = events.filter((e) => e.type === 'training_label_submitted');
  assert.equal(labels.length, 23);
  assert.deepEqual(labels.map((e) => e.metadata.attempt), store.get(sid).training.responses.map((r) => r.attempt));
  assert.ok(labels.slice(10).every((e) => e.metadata.repeat === true));
  const started = events.find((e) => e.type === 'training_started'), done = events.find((e) => e.type === 'training_completed');
  assert.equal(started.metadata.timeLimitSeconds, 20); assert.equal(started.metadata.timed, true);
  assert.equal(done.metadata.count, 23); assert.equal(done.metadata.distinctItems, base.length); assert.equal(done.metadata.repeatResponses, 23 - base.length);
  assert.equal(done.metadata.endReason, 'time');
  const session = { id: sid, displayName: 'Synthetic', identityCollected: false, checkpoint: 'TRAINING_COMPLETE', tutorialComplete: true, trainingComplete: true, lastSavedAt: iso };
  const b = C.buildResearchBundle(session, store.get(sid), rec.snapshot(sid), { exportedAt: iso });
  assert.equal(C.ResearchBundleSchema.safeParse(b).success, true);
  assert.equal(b.training.length, 23); assert.equal(b.trainingPlan.value.order.length, 23);
  assert.equal(b.knn.value.examples.length, base.length, 'model dataset = one example per item');
});

test('Supabase pipeline: normalizer → all migrations (disposable PostgreSQL) → readable views show every answer', async () => {
  const { store, rec, sid } = timedSession(23, 'synthetic-pipeline');
  const model = store.trainModel(sid, catalog); store.completeTraining(sid, 'time');
  const item = catalog.items.find((i) => !base.includes(i.id));
  store.logEncounter(sid, { itemId: item.id, slot: 0, spawnedAt: iso }); store.updateEncounter(sid, iso, item.id, { noticedAt: iso, interactedAt: iso });
  const encounterId = store.get(sid).encounters[0].encounterId, actual = model.predict(item.id, C.featureInput(item));
  store.savePrediction(sid, { ...actual, ...C.evaluatePrediction(actual.predictedLabel, 'food'), features: item.features, numeric: C.featureInput(item).numeric, groundTruthLabel: 'food', recordedAt: iso, trainedItem: false, animationCompleted: true, encounterId });
  store.updateEncounter(sid, iso, item.id, { outcome: actual.predictedLabel === 'food' ? 'fed' : 'left', resolvedAt: iso }); store.completeGameplay(sid);
  const session = { id: sid, displayName: 'Synthetic', identityCollected: false, checkpoint: 'RESULTS', tutorialComplete: true, trainingComplete: true, lastSavedAt: iso };
  const b = C.buildResearchBundle(session, store.get(sid), rec.snapshot(sid), { exportedAt: iso });
  const n = C.normalizeResearch(b);
  assert.equal(n.tables.training_responses.length, 23);
  const db = new PGlite();
  try {
    await db.exec('CREATE ROLE anon NOLOGIN;CREATE ROLE authenticated NOLOGIN;CREATE ROLE service_role NOLOGIN BYPASSRLS;ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon,authenticated,service_role;');
    const dir = '../supabase/migrations/';
    for (const f of (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) await db.exec(await readFile(dir + f, 'utf8'));
    const adapter = { transaction: (fn) => db.transaction((tx) => fn({ query: (sql, params) => tx.query(sql, params) })) };
    await C.persistResearch(adapter, b, 'synthetic_delivery_key_timed', sid);
    const one = async (sql) => (await db.query(sql, [sid])).rows[0];
    assert.equal(Number((await one('SELECT count(*) AS c FROM public.training_lab_results WHERE session_id=$1')).c), 23, 'training_lab_results: one row per answer');
    const observed=(await db.query('SELECT ground_truth_label,answer_correct,attempt,student_label FROM mmc_research.training_responses WHERE session_id=$1 ORDER BY presentation_order',[sid])).rows;
    observed.forEach((row,i)=>{const src=store.get(sid).training.responses[i];assert.equal(row.student_label,src.studentLabel);assert.equal(row.ground_truth_label,src.groundTruthLabel);assert.equal(row.answer_correct,src.answerCorrect);assert.equal(row.attempt,src.attempt);});
    const readable=(await db.query('SELECT correct_label,answer_correct FROM public.training_lab_results WHERE session_id=$1 ORDER BY presentation_order',[sid])).rows;assert.ok(readable.every((x,i)=>x.correct_label===(observed[i].ground_truth_label==='food'?'Food':'Not Food')&&x.answer_correct===observed[i].answer_correct));
    const repeats = (await db.query('SELECT training_item, count(*) AS c FROM public.training_lab_results WHERE session_id=$1 GROUP BY 1 HAVING count(*)>1', [sid])).rows;
    assert.ok(repeats.length >= 1, 'repeated items appear as separate rows');
    assert.equal(Number((await one('SELECT training_responses FROM public.student_sessions WHERE session_id=$1')).training_responses), 23);
    assert.equal(Number((await one('SELECT training_examples FROM public.knn_models_summary WHERE session_id=$1')).training_examples), base.length, 'knn_models_summary: the dataset the model actually used');
    assert.equal(Number((await one('SELECT count(*) AS c FROM public.gameplay_decisions WHERE session_id=$1')).c), 1);
    assert.equal(Number((await one('SELECT training_examples FROM public.final_game_results WHERE session_id=$1')).training_examples), 23, 'final results report all answers');
  } finally { await db.close(); }
});
