// Scoring, 80-second real-time challenge timer, local leaderboard, simpler training selection and item/Munch scale.
// Run with `node --test tests/challenge.test.mjs` (also part of `npm test`).
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { parseHTML } from 'linkedom';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const tmp = await mkdtemp(join(tmpdir(), 'mmc-challenge-'));
const modules = ['./src/items/Challenge', './src/items/ChallengeController', './src/items/Leaderboard', './src/items/ItemSessionStore', './src/items/TrainingSelection', './src/items/GroundTruth',
  './src/items/ItemCatalog', './src/items/ItemDisplay', './src/items/KNN', './src/items/PredictionResults', './src/player/MunchCharacter', './src/player/PlayerController'];
await build({ stdin: { contents: modules.map((m) => `export * from '${m}';`).join(''), resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', platform: 'node',
  outfile: join(tmp, 'bundle.mjs'), define: { 'import.meta.env.DEV': 'false', 'import.meta.env.BASE_URL': '"/"' }, logLevel: 'error' });
const M = await import(pathToFileURL(join(tmp, 'bundle.mjs')).href);
await rm(tmp, { recursive: true, force: true });
globalThis.document = parseHTML('<html><body></body></html>').document;
const catalog = M.ItemCatalog.fromJson(JSON.parse(await readFile('public/assets/items/catalog.json', 'utf8')));
const truth = M.GroundTruth.fromJson(JSON.parse(await readFile('public/assets/items/ground_truth.json', 'utf8')));
const memory = () => { const map = new Map(); return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), map }; };
const rec = (itemId, correct, extra = {}) => ({ itemId, correct, encounterId: `enc-${itemId}`, ...extra });

// ------------------------------------------------------------------ scoring
test('scoring: +100 correct, −50 incorrect, starts at 0, negative scores are not clamped', () => {
  assert.deepEqual(M.scoreFromPredictions([]), { score: 0, correct: 0, incorrect: 0, completed: 0 });
  assert.equal(M.scoreFromPredictions([rec('a', true)]).score, 100);
  assert.equal(M.scoreFromPredictions([rec('a', false)]).score, -50);
  assert.equal(M.scoreFromPredictions([rec('a', false), rec('b', false), rec('c', false)]).score, -150, 'negative allowed');
  const s = M.scoreFromPredictions([rec('a', true), rec('b', false), rec('c', true)]);
  assert.deepEqual(s, { score: 150, correct: 2, incorrect: 1, completed: 3 });
  assert.deepEqual(M.SCORE_RULES, { correct: 100, incorrect: -50 });
});

test('scoring: duplicates never count twice; order of encounters does not matter', () => {
  const a = rec('a', true), b = rec('b', false);
  assert.equal(M.scoreFromPredictions([a, a, a, b]).score, 50);
  assert.equal(M.scoreFromPredictions([b, a]).score, M.scoreFromPredictions([a, b]).score);
});

test('scoring uses the evaluation against the answer key (not the student labels) and survives reload', () => {
  const storage = memory(); const store = new M.ItemSessionStore(storage);
  // student taught "apple = non-food"; Munch predicts non-food for strawberry; the answer key says food → wrong
  const p = { ...M.ItemKNN.train([{ itemId: 'apple', studentLabel: 'non-food', order: 0, ...M.featureInput(catalog.get('apple')) }]).predict('strawberry', M.featureInput(catalog.get('strawberry'))) };
  const evaluation = M.evaluatePrediction(p.predictedLabel, truth.label('strawberry'));
  assert.equal(evaluation.correct, false);
  store.savePrediction('s', { ...p, ...evaluation, encounterId: 'e1', features: {}, numeric: {}, groundTruthLabel: truth.label('strawberry'), animationCompleted: true, trainedItem: false, recordedAt: 'now' });
  store.savePrediction('s', { ...p, ...evaluation, encounterId: 'e1', features: {}, numeric: {}, groundTruthLabel: truth.label('strawberry'), animationCompleted: true, trainedItem: false, recordedAt: 'later' });
  const reloaded = new M.ItemSessionStore(storage);
  assert.equal(M.scoreFromPredictions(reloaded.get('s').predictions).score, -50, 'one wrong prediction = −50 exactly once, after reload too');
});

// ------------------------------------------------------------------ timer
test('clock: starts at 300 s (5:00), MM:SS, counts only while the gate is play, warnings at 30 s and 10 s, expires once', () => {
  const saves = []; const store = new M.ItemSessionStore(memory());
  assert.equal(M.CHALLENGE_SECONDS, 300);
  const clock = new M.ChallengeClock(store.challenge('t'), (s) => saves.push(s));
  assert.equal(clock.remaining, 300); assert.equal(M.formatClock(300), '05:00'); assert.equal(M.formatClock(80), '01:20'); assert.equal(M.formatClock(61.2), '01:02'); assert.equal(M.formatClock(0), '00:00');
  for (const gate of ['tutorial', 'paused', 'hidden', 'not-main-game']) { clock.tick(5, gate); assert.equal(clock.remaining, 300, `${gate} does not count`); }
  const warnings = []; let expired = 0; clock.onWarning = (w) => warnings.push(w); clock.onExpired = () => expired++;
  for (let i = 0; i < 269 * 10; i++) clock.tick(0.1, 'play');
  assert.ok(Math.abs(clock.remaining - 31) < 1e-6); assert.deepEqual(warnings, []);
  for (let i = 0; i < 20; i++) clock.tick(0.1, 'play'); assert.deepEqual(warnings, [30]); assert.equal(clock.level, 'soft');
  for (let i = 0; i < 200; i++) clock.tick(0.1, 'play'); assert.deepEqual(warnings, [30, 10]); assert.equal(clock.level, 'urgent');
  for (let i = 0; i < 200; i++) clock.tick(0.1, 'play');
  assert.equal(clock.remaining, 0); assert.equal(expired, 1, 'expires exactly once'); assert.ok(clock.ended);
  clock.tick(1, 'play'); assert.equal(expired, 1);
  assert.ok(saves.length > 140 && saves.every((v, i) => i === 0 || v >= saves[i - 1]), 'saved about once per second, monotonic');
});

test('clock: huge frame gaps are clamped (a frozen/background tab cannot burn time); persists and restores exactly', () => {
  const storage = memory(); const store = new M.ItemSessionStore(storage);
  const clock = new M.ChallengeClock(store.challenge('r'), (s) => store.saveChallengeTime('r', s));
  clock.tick(30, 'play'); assert.ok(clock.activeSeconds <= 0.25 + 1e-9, 'one frame counts at most 0.25 s');
  for (let i = 0; i < 400; i++) clock.tick(0.1, 'play'); clock.tick(0, 'paused');   // gate change flushes
  const used = clock.activeSeconds;
  const again = new M.ChallengeClock(new M.ItemSessionStore(storage).challenge('r'), () => {});
  assert.ok(Math.abs(again.activeSeconds - used) < 1e-6, 'remaining time restored after reload, not reset');
  store.saveChallengeTime('r', used - 10); assert.ok(Math.abs(new M.ItemSessionStore(storage).get('r').challenge.activeSeconds - used) < 1e-6, 'never goes backwards');
  store.endChallenge('r', 'all-items', used); store.endChallenge('r', 'time', 120);
  const ended = new M.ItemSessionStore(storage).get('r').challenge; assert.equal(ended.endReason, 'all-items', 'first end wins'); assert.ok(ended.endedAt);
  assert.ok(new M.ChallengeClock(ended, () => {}).ended, 'restored ended challenge stays ended');
});

function fakes({ state = 'idle' } = {}) {
  const updaters = new Set(); let locked = false;
  const game = { updaters, isGameplayEnabled: true, setEncounterLocked: (v) => { locked = v; } };
  const encounters = { interactionState: state, predictionInFlight: false, reviewInFlight: false, acceptingNew: true, onPredictionSaved: null, active: true, setActive(v) { this.active = v; } };
  const hud = []; const pts = []; const notes = [];
  const ui = { setChallengeHud: (v) => hud.push(v), showPoints: (p, c) => pts.push([p, c]), announce: (m) => notes.push(m), state: { snapshot: { screen: 'MAIN_GAME', current: 'MAIN_GAME', gameplayEnabled: true } } };
  const step = (sec, dt = 0.1) => { for (let t = 0; t < sec - 1e-9; t += dt) for (const u of updaters) u(0, dt); };
  return { game, encounters, ui, hud, pts, notes, step, get locked() { return locked; } };
}

test('controller: real elapsed time — keeps running while Munch thinks/reacts/explains; stops only for pause, menus, hidden tabs and the tutorial', () => {
  const store = new M.ItemSessionStore(memory()); const f = fakes();
  const c = new M.ChallengeController(f.game, store, 'c', f.encounters, f.ui);
  assert.equal(f.game.updaters.size, 1, 'one updater only');
  f.step(10); assert.ok(Math.abs(c.clock.remaining - 290) < 1e-6);
  for (const st of ['thinking', 'visualizing', 'eating', 'leaving', 'explaining']) { f.encounters.interactionState = st; f.step(2); }
  assert.ok(Math.abs(c.clock.remaining - 280) < 1e-6, 'decisions and explanations use real time');
  f.encounters.interactionState = 'idle';
  f.ui.state.snapshot.gameplayEnabled = false; f.step(5); f.ui.state.snapshot.gameplayEnabled = true;   // pause / settings / map
  f.game.isGameplayEnabled = false; f.step(5); f.game.isGameplayEnabled = true;
  globalThis.document.hidden = true; f.step(5); globalThis.document.hidden = false;
  f.encounters.practiceActive = true; f.step(5); assert.equal(f.hud.at(-1).note, 'Practice'); f.encounters.practiceActive = false;
  assert.ok(Math.abs(c.clock.remaining - 280) < 1e-6);
  f.step(2); assert.ok(Math.abs(c.clock.remaining - 278) < 1e-6, 'resumes when control returns');
  assert.equal(f.hud.at(-1).clock, '04:38'); assert.equal(f.hud.at(-1).running, true);
  c.dispose(); assert.equal(f.game.updaters.size, 0); assert.equal(f.hud.at(-1), null);
});

test('controller: time-out ends once, stops movement and new encounters; all-items ends early; resumed controller does not double-count', () => {
  const storage = memory(); const store = new M.ItemSessionStore(storage); const f = fakes();
  const c = new M.ChallengeController(f.game, store, 'e', f.encounters, f.ui); const ends = []; c.onEnd = (r) => ends.push(r);
  f.step(260); c.dispose();
  // reload: a second controller continues from the saved time (old one removed — no duplicate updaters)
  const f2 = fakes(); const c2 = new M.ChallengeController(f2.game, new M.ItemSessionStore(storage), 'e', f2.encounters, f2.ui); c2.onEnd = (r) => ends.push(r);
  assert.ok(Math.abs(c2.clock.remaining - 40) < 0.01, `remaining ${c2.clock.remaining}`);
  f2.step(41);
  assert.deepEqual(ends, ['time']); assert.equal(f2.encounters.active, false, 'no new encounters'); assert.equal(f2.locked, true, 'movement stopped');
  c2.allItemsDone(); assert.deepEqual(ends, ['time'], 'never ends twice');
  assert.deepEqual(f2.notes, ['30 seconds left', '10 seconds left!']);
  const f3 = fakes(); const c3 = new M.ChallengeController(f3.game, new M.ItemSessionStore(memory()), 'x', f3.encounters, f3.ui); const e3 = []; c3.onEnd = (r) => e3.push(r);
  f3.step(20); c3.allItemsDone(); assert.deepEqual(e3, ['all-items']); assert.ok(c3.clock.remaining > 159);
});

test('controller: time runs out mid-prediction → that prediction finishes and is scored once, nothing new starts, the clue review finishes, then the round ends once', () => {
  const store = new M.ItemSessionStore(memory()); const f = fakes();
  const c = new M.ChallengeController(f.game, store, 'p', f.encounters, f.ui); const ends = []; c.onEnd = (r) => ends.push(r);
  f.step(290); f.encounters.interactionState = 'visualizing'; f.encounters.predictionInFlight = true;
  f.step(12);
  assert.equal(c.clock.remaining, 0); assert.deepEqual(ends, [], 'waits for the decision under way');
  assert.equal(f.encounters.acceptingNew, false, 'no new encounter can start'); assert.equal(f.encounters.active, true, 'the current one is not aborted');
  assert.equal(f.hud.at(-1).note, 'Last item'); assert.equal(f.hud.at(-1).clock, '00:00');
  // the prediction is saved (ItemEncounterSystem calls onPredictionSaved exactly once per encounter)
  f.encounters.interactionState = 'explaining'; f.encounters.predictionInFlight = false; f.encounters.reviewInFlight = true;
  f.encounters.onPredictionSaved({ correct: true });
  f.step(6); assert.deepEqual(ends, [], 'phase 3: Results wait while the student reviews the required clue explanation');
  assert.equal(f.encounters.acceptingNew, false, 'still no new encounter');
  f.encounters.reviewInFlight = false; f.step(0.1);   // the student pressed Continue
  assert.deepEqual(ends, ['time']); assert.deepEqual(f.pts, [[100, true]], 'points shown once');
  f.step(2); c.allItemsDone(); assert.deepEqual(ends, ['time'], 'never ends twice');
  assert.equal(f.encounters.active, false); assert.equal(f.locked, true);
  // an aborted decision (no record) also ends the round on the next frame
  const g = fakes(); const d = new M.ChallengeController(g.game, new M.ItemSessionStore(memory()), 'q', g.encounters, g.ui); const e2 = []; d.onEnd = (r) => e2.push(r);
  g.encounters.predictionInFlight = true; g.step(301); assert.deepEqual(e2, []); g.encounters.predictionInFlight = false; g.step(0.2); assert.deepEqual(e2, ['time']);
});

test('controller: +100 / −50 pop once per saved prediction; replay (no save) awards nothing', () => {
  const store = new M.ItemSessionStore(memory()); const f = fakes();
  const c = new M.ChallengeController(f.game, store, 'p', f.encounters, f.ui);
  store.savePrediction('p', { itemId: 'apple', correct: true, encounterId: 'a', predictedLabel: 'food', recordedAt: 'x' }); f.encounters.onPredictionSaved({ correct: true });
  store.savePrediction('p', { itemId: 'pencil', correct: false, encounterId: 'b', predictedLabel: 'food', recordedAt: 'x' }); f.encounters.onPredictionSaved({ correct: false });
  assert.deepEqual(f.pts, [[100, true], [-50, false]]);
  assert.equal(c.score.score, 50); assert.equal(f.hud.at(-1).score, 50);
  f.encounters.interactionState = 'explaining'; f.step(3);   // a replay = no save, no callback
  assert.equal(c.score.score, 50); assert.equal(f.pts.length, 2);
});

test('Play Again archives the round (nothing deleted) and starts a fresh challenge with the same model', () => {
  const storage = memory(); const store = new M.ItemSessionStore(storage);
  store.challenge('g'); store.spawnLayout('g'); store.savePrediction('g', { itemId: 'apple', correct: true, encounterId: 'a', predictedLabel: 'food', recordedAt: 'x' });
  assert.throws(() => store.startNewRound('g'), /not ended/);
  store.endChallenge('g', 'time', 120); const seed = store.get('g').spawnLayout.seed;
  assert.equal(store.startNewRound('g'), 1);
  const d = new M.ItemSessionStore(storage).get('g');
  assert.equal(d.round, 1); assert.equal(d.predictions.length, 0); assert.equal(d.challenge, undefined); assert.equal(d.spawnLayout, undefined);
  assert.equal(d.pastRounds.length, 1); assert.equal(d.pastRounds[0].predictions.length, 1); assert.equal(d.pastRounds[0].spawnLayout.seed, seed);
  assert.equal(store.challenge('g').activeSeconds, 0); assert.notEqual(store.spawnLayout('g').seed, seed);
});

// ------------------------------------------------------------------ leaderboard
test('leaderboard: sorted by score, then correct, then completed, then earliest; top 10; current player highlighted', () => {
  const lb = new M.LocalLeaderboard(memory());
  const add = (id, score, correct, completed) => lb.submit(id, 0, { score, correct, completed });
  add('s1', 200, 2, 2); add('s2', 200, 3, 5); add('s3', 200, 3, 6); add('s4', -50, 0, 1); add('s5', 200, 3, 6);
  const order = lb.ranked().map((e) => e.entryId);
  assert.deepEqual(order, ['s3#0', 's5#0', 's2#0', 's1#0', 's4#0'], 'score → correct → completed → earliest');
  for (let i = 0; i < 12; i++) add(`m${i}`, 1000 + i, 1, 1);
  const v = lb.view('s4#0'); assert.equal(v.rows.filter((r) => !r.you).length, 10); assert.equal(v.rows.length, 11, 'own entry appended when outside top 10');
  assert.ok(v.rows.at(-1).you && v.rows.at(-1).rank === 17); assert.equal(v.rows[0].score, 1011);
});

test('leaderboard: no duplicates after refresh; persists; pseudonyms only; separate key; storage failures handled', () => {
  const storage = memory(); const lb = new M.LocalLeaderboard(storage);
  const a = lb.submit('session-abc', 0, { score: 300, correct: 3, completed: 3 });
  lb.submit('session-abc', 0, { score: 999, correct: 9, completed: 9 });                 // refresh/re-render
  const lb2 = new M.LocalLeaderboard(storage); lb2.submit('session-abc', 0, { score: 300, correct: 3, completed: 3 });
  assert.equal(lb2.ranked().length, 1); assert.equal(lb2.ranked()[0].score, 300);
  lb2.submit('session-abc', 1, { score: 100, correct: 1, completed: 1 }); assert.equal(lb2.ranked().length, 2, 'a new round is a new entry');
  assert.equal(lb2.ranked()[1].pseudonym, a.pseudonym, 'same player keeps the same pseudonym');
  assert.match(a.pseudonym, /^[A-Z][a-z]+ [A-Z][a-z]+ \d{2}$/);
  assert.deepEqual([...storage.map.keys()], [M.LEADERBOARD_KEY]); assert.equal(M.LEADERBOARD_KEY, 'mmc.leaderboard.v1');
  const raw = storage.map.get(M.LEADERBOARD_KEY); assert.ok(!/firstName|lastName|displayName|Maya|Lopez/.test(raw), 'no real names');
  const broken = new M.LocalLeaderboard({ getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); } });
  const e = broken.submit('s', 0, { score: 1, correct: 1, completed: 1 }); assert.ok(e && broken.lastError, 'keeps working with a message');
  assert.equal(broken.ranked().length, 1, 'kept in memory for this visit');
  const corrupt = memory(); corrupt.setItem(M.LEADERBOARD_KEY, '{nope'); const c = new M.LocalLeaderboard(corrupt); assert.deepEqual(c.ranked(), []); assert.ok(c.lastError);
});

// ------------------------------------------------------------------ training selection
test('simpler training: exactly 10 = 4 clear food + 4 clear non-food first, then 1 tricky food + 1 tricky non-food', () => {
  const available = new Set(catalog.ids); const seen = new Set();
  for (let i = 0; i < 40; i++) {
    const order = M.selectSimpleTrainingItems(truth, available, `seed-${i}`);
    assert.equal(order.length, 10); assert.equal(new Set(order).size, 10);
    const first8 = order.slice(0, 8), last2 = order.slice(8);
    assert.equal(first8.filter((id) => M.SIMPLE_POOLS.clearFood.includes(id)).length, 4);
    assert.equal(first8.filter((id) => M.SIMPLE_POOLS.clearNonFood.includes(id)).length, 4);
    assert.equal(last2.filter((id) => M.SIMPLE_POOLS.trickyFood.includes(id)).length, 1);
    assert.equal(last2.filter((id) => M.SIMPLE_POOLS.trickyNonFood.includes(id)).length, 1);
    assert.equal(order.filter((id) => truth.label(id) === 'food').length, 5, 'balanced');
    assert.deepEqual(M.selectSimpleTrainingItems(truth, available, `seed-${i}`), order, 'deterministic');
    order.forEach((id) => seen.add(id));
  }
  for (const [pool, label] of [['clearFood', 'food'], ['clearNonFood', 'not_food'], ['trickyFood', 'food'], ['trickyNonFood', 'not_food']]) assert.ok(M.SIMPLE_POOLS[pool].every((id) => truth.label(id) === label), `${pool} labels match the answer key`);
  assert.ok(seen.size >= 18, 'variety across sessions');
  assert.equal(M.SELECTION_STRATEGY, 'simple-v2');
  // the remaining 64 items never overlap the training set (simple-v2 is now the fallback for catalogs without the expansion)
  const order = M.selectSimpleTrainingItems(truth, available, 'x'); assert.equal(catalog.ids.filter((id) => !order.includes(id)).length, 64);
});

test('simpler training gives useful feature coverage: every feature has several distinct values in each set', () => {
  for (let i = 0; i < 10; i++) {
    const order = M.selectSimpleTrainingItems(truth, new Set(catalog.ids), `cov-${i}`);
    for (const key of ['smell', 'texture', 'softness', 'color', 'shape']) assert.ok(new Set(order.map((id) => catalog.get(id).features[key])).size >= 6, key);
  }
});

// ------------------------------------------------------------------ scale
test('items are 3× their previous display size (same size order); Munch is 2× (scale 3.0)', () => {
  const old = (it) => Math.min(1.25, Math.max(0.75, 0.6 + M.ItemCatalog.largest(it) * 3));
  for (const it of catalog.items) assert.ok(Math.abs(M.worldDisplaySize(it) - 3 * old(it)) < 1e-9, it.id);
  const sizes = catalog.items.map((it) => M.worldDisplaySize(it)); assert.ok(Math.min(...sizes) >= 2.25 && Math.max(...sizes) <= 3.75);
  assert.equal(M.MUNCH_DEFAULT_SCALE, 1.5); assert.ok(Math.abs(M.MUNCH_BASE_HEIGHT * M.MUNCH_DEFAULT_SCALE - 2.175) < 1e-9);
});
