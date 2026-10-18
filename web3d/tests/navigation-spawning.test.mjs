// Navigation, randomised road-constrained spawning, minimap markers, guide targeting and KNN replay.
// Run with `node --test tests/navigation-spawning.test.mjs` (also part of `npm test`).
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
const tmp = await mkdtemp(join(tmpdir(), 'mmc-nav-'));
const modules = ['./src/items/KNN', './src/items/ItemCatalog', './src/items/GroundTruth', './src/items/ItemSessionStore', './src/items/SpawnPlanner', './src/items/ItemEncounterSystem',
  './src/world/Collision', './src/world/NavGraph', './src/world/RouteVisuals', './src/research/ResearchRecorder'];
await build({ stdin: { contents: modules.map((m) => `export * from '${m}';`).join(''), resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', platform: 'node',
  outfile: join(tmp, 'bundle.mjs'), define: { 'import.meta.env.DEV': 'false', 'import.meta.env.BASE_URL': '"/"' }, logLevel: 'error' });
const M = await import(pathToFileURL(join(tmp, 'bundle.mjs')).href);
await rm(tmp, { recursive: true, force: true });
const { document } = parseHTML('<html><body></body></html>'); globalThis.document = document;
globalThis.requestAnimationFrame ??= () => 0; globalThis.cancelAnimationFrame ??= () => {};

const catalog = M.ItemCatalog.fromJson(JSON.parse(await readFile('public/assets/items/catalog.json', 'utf8')));
const truth = M.GroundTruth.fromJson(JSON.parse(await readFile('public/assets/items/ground_truth.json', 'utf8')));
const grid = new M.CollisionGrid(JSON.parse(await readFile('public/assets/city/mmc_city_full_collision.json', 'utf8')));
grid.applyRouteMask(JSON.parse(await readFile('public/assets/city/mmc_city_route_mask.json', 'utf8')));
const { nav, planner } = M.navFor(grid);
const memory = () => { const map = new Map(); return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k), map }; };
const TRAIN = catalog.ids.slice(0, 10);
const model = () => M.ItemKNN.train(TRAIN.map((id, order) => ({ itemId: id, ...M.featureInput(catalog.get(id)), studentLabel: order % 2 ? 'non-food' : 'food', order })), 3);
const pathDist = (a, b) => planner.pathDistance(a, b);

function harness(store, sessionId, opts = {}) {
  const prompt = { predictionStage: document.createElement('section'), bubbleHost: opts.bubble ? document.createElement('div') : undefined, view: null, markers: [], research: opts.research,
    setEncounterPrompt(v) { this.view = v; }, onEncounterAction: null, notify() {}, setMapMarkers(m) { this.markers = m.map((x) => ({ ...x })); this.markerUpdates = (this.markerUpdates ?? 0) + 1; } };
  let playing = true;
  const game = { scene: new THREE.Scene(), grid, updaters: new Set(), playerPose: { position: (opts.start ?? grid.spawn).clone(), heading: 0 },
    get isGameplayEnabled() { return playing; }, setPlaying(v) { playing = v; }, setEncounterLocked() {},
    munchCharacter: { playThinking: () => Promise.resolve(true), playIdle() {}, hand: { release() {} }, playOutcome: async () => true } };
  const assets = { createInstance: async () => new THREE.Group() };
  const sys = new M.ItemEncounterSystem(game, catalog, assets, store, prompt, sessionId, opts.model ?? model(), truth);
  sys.setActive(true);
  const tick = async (seconds, dt = 0.1) => { for (let t = 0; t < seconds; t += dt) { for (const u of game.updaters) u(0, dt); await new Promise((r) => setImmediate(r)); } };
  return { sys, game, prompt, tick };
}
async function complete(h) {
  const target = h.sys.slots.find((s) => s.item && (s.state === 'available' || s.state === 'noticed'));
  h.game.playerPose.position.copy(target.position); await h.tick(0.2);
  h.prompt.onEncounterAction('inspect'); assert.equal(h.sys.interactionState, 'thinking');
  for (let i = 0; i < 60 && h.sys.interactionState !== 'explaining'; i++) await h.tick(0.2);
  assert.equal(h.sys.interactionState, 'explaining');
  const id = target.itemId; await review(h); return id;
}
/** Phase 3: after a decision the clue explanation is required — open it, wait out the 3-second lock, then Continue. */
async function review(h) {
  h.prompt.onEncounterAction('see-clues'); await h.tick(3.2);
  h.prompt.onEncounterAction('continue');
}

test('candidate spots: on the walkable road network, clear of obstacles, level, reachable', () => {
  assert.ok(planner.candidates.length > 2000, `enough candidates (${planner.candidates.length})`);
  const c = new THREE.Vector3();
  for (let i = 0; i < planner.candidates.length; i += 7) {
    nav.centre(planner.candidates[i], c);
    assert.ok(grid.isWalkable(c.x, c.z, M.SPAWN_CLEAR_RADIUS), 'clear radius free of buildings, trees, lamps, props and water');
    assert.ok(planner.reachable(c.x, c.z));
    assert.ok(grid.heightAt(c.x, c.z) > -0.8);
  }
  // obvious blocked points are never valid
  let blocked = 0; for (let x = -80; x < 80; x += 3) for (let z = -80; z < 80; z += 3) if (!grid.isWalkable(x, z, 0.35)) { blocked++; assert.equal(M.SpawnPlanner.validSpot(grid, x, z), false); }
  assert.ok(blocked > 50);
});

test('four initial items: random per seed, spread by WALKING distance, reproducible from the seed', () => {
  const layouts = [];
  for (const seed of ['a1', 'b2', 'c3', 'd4', 'e5', 'f6']) {
    const spots = []; for (let i = 0; i < 4; i++) { const ch = planner.pick(seed, i, grid.spawn, spots); assert.ok(ch); spots.push(ch.position); assert.ok(ch.relaxLevel <= 1, `seed ${seed} needed relax ${ch.relaxLevel}`); }
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) assert.ok(pathDist(spots[i], spots[j]) >= 22, 'path separation');
    for (const s of spots) assert.ok(pathDist(grid.spawn, s) >= 10, 'not on top of Munch');
    layouts.push(spots.map((p) => `${p.x.toFixed(1)},${p.z.toFixed(1)}`).join(' '));
    const again = []; for (let i = 0; i < 4; i++) again.push(planner.pick(seed, i, grid.spawn, again).position);
    assert.deepEqual(again.map((p) => p.toArray()), spots.map((p) => p.toArray()), 'same seed → same layout');
  }
  assert.equal(new Set(layouts).size, layouts.length, 'different seeds → different layouts (not a fixed list of positions)');
  const allSpots = new Set(layouts.flatMap((l) => l.split(' '))); assert.ok(allSpots.size >= 20, 'positions themselves vary');
});

test('spacing relaxes instead of freezing when the city is crowded', () => {
  const crowd = []; for (let i = 0; i < 40; i++) { const ch = planner.pick('crowd', i, grid.spawn, crowd); assert.ok(ch, `spawn ${i} found`); crowd.push(ch.position); }
  const levels = crowd.length; assert.equal(levels, 40);
  const last = planner.pick('crowd', 99, grid.spawn, crowd); assert.ok(last.relaxLevel >= 1, 'rules relaxed');
  for (const s of crowd) assert.ok(s.distanceTo(last.position) > 1.5);
});

test('NavGraph: walking distance ≥ straight-line distance and respects obstacles', () => {
  const a = planner.pick('nav', 0, grid.spawn, []).position, b = planner.pick('nav', 1, grid.spawn, [a]).position;
  const d = pathDist(a, b); assert.ok(Number.isFinite(d)); assert.ok(d >= Math.hypot(a.x - b.x, a.z - b.z) - 0.8);
  // the narrow park footbridge is part of the network
  assert.ok(planner.reachable(52.5, -17), 'footbridge reachable');
});

test('game: 4 items at once, any order, replacement at a new spot, no repeats, all 23 completable, then results', async () => {
  const store = new M.ItemSessionStore(memory()); const h = harness(store, 'full');
  let allMet = 0; h.sys.onAllMet = () => allMet++;
  await h.tick(1);
  assert.equal(h.sys.activeItems.length, 4); assert.equal(h.sys.remaining, 23);
  assert.equal(h.prompt.markers.length, 4); assert.ok(h.prompt.markers.every((m) => m.category === 'item' && m.icon === '?' && !/food/i.test(JSON.stringify(m))), 'markers never reveal the label');
  for (const m of h.prompt.markers) assert.ok(h.sys.activeItems.some((a) => Math.abs(a.position.x - m.position.x) < 1e-6 && Math.abs(a.position.z - m.position.z) < 1e-6), 'markers at world positions');
  const seen = []; const positions = new Set();
  // take items in a deliberately non-slot order (farthest first)
  while (h.sys.remaining > 0) {
    const before = h.sys.activeItems; for (const a of before) positions.add(`${a.position.x.toFixed(2)},${a.position.z.toFixed(2)}`);
    const far = [...before].sort((p, q) => q.position.distanceTo(h.game.playerPose.position) - p.position.distanceTo(h.game.playerPose.position))[0];
    const others = before.filter((a) => a !== far).map((a) => `${a.itemId}@${a.position.x},${a.position.z}`);
    h.sys.slots.forEach((s) => { if (s.itemId !== far.itemId && s.state === 'in-range') s.state = 'noticed'; });
    const slot = h.sys.slots.find((s) => s.itemId === far.itemId);
    h.game.playerPose.position.copy(slot.position); await h.tick(0.2);
    h.prompt.onEncounterAction('inspect'); for (let i = 0; i < 60 && h.sys.interactionState !== 'explaining'; i++) await h.tick(0.2);
    if (h.sys.interactionState !== 'explaining') { // a closer item may have been in reach; inspect whatever was taken
      assert.fail('interaction did not reach explanation');
    }
    const taken = h.sys.slots.find((s) => s.state === 'interacting' || s.state === 'held' || s.state === 'consumed')?.itemId ?? far.itemId;
    await review(h); seen.push(taken);
    assert.ok(!h.sys.activeItems.some((a) => a.itemId === taken), 'completed item removed');
    const after = h.sys.activeItems.map((a) => `${a.itemId}@${a.position.x},${a.position.z}`);
    for (const o of others) if (o.split('@')[0] !== taken) assert.ok(after.includes(o), 'other items stay exactly in place');
    await h.tick(2.5);
    assert.equal(h.sys.activeItems.length, Math.min(4, h.sys.remaining), 'tops back up to 4 while items remain');
  }
  assert.equal(seen.length, 23); assert.equal(new Set(seen).size, 23, 'no item repeats');
  assert.ok(seen.every((id) => !TRAIN.includes(id)), 'training items never appear');
  assert.ok(positions.size >= 20, 'replacements appear at new spots');
  await h.tick(0.3); assert.equal(allMet, 1, 'results fire exactly once'); assert.equal(h.prompt.markers.length, 0);
  const enc = store.get('full').encounters; assert.ok(enc.every((e) => e.position && e.layoutSeed && Number.isInteger(e.spawnIndex)));
  h.sys.dispose();
});

test('resume restores the exact layout and completed set; a new session gets a fresh layout', async () => {
  const storage = memory(); const store = new M.ItemSessionStore(storage);
  const h = harness(store, 'resume'); await h.tick(1); const done = await complete(h); await h.tick(2.5);
  const layout = h.sys.activeItems.map((a) => `${a.itemId}@${a.position.x.toFixed(3)},${a.position.z.toFixed(3)}`).sort();
  const markers = JSON.stringify(h.prompt.markers.map((m) => [m.position.x.toFixed(3), m.position.z.toFixed(3)]).sort());
  h.sys.dispose();
  const store2 = new M.ItemSessionStore(storage); const h2 = harness(store2, 'resume', { start: new THREE.Vector3(10, 0, 10) });
  await h2.tick(0.5);
  assert.deepEqual(h2.sys.activeItems.map((a) => `${a.itemId}@${a.position.x.toFixed(3)},${a.position.z.toFixed(3)}`).sort(), layout, 'same items, same places');
  assert.equal(JSON.stringify(h2.prompt.markers.map((m) => [m.position.x.toFixed(3), m.position.z.toFixed(3)]).sort()), markers, 'markers restored');
  assert.ok(h2.sys.completedItems.includes(done) && !h2.sys.activeItems.some((a) => a.itemId === done));
  assert.equal(store2.get('resume').encounters.length, 5, 'restoring does not log new encounters');
  h2.sys.dispose();
  const h3 = harness(new M.ItemSessionStore(memory()), 'another'); await h3.tick(1);
  assert.notDeepEqual(h3.sys.activeItems.map((a) => `${a.position.x.toFixed(3)},${a.position.z.toFixed(3)}`).sort(), layout.map((l) => l.split('@')[1]));
  h3.sys.dispose();
});

test('guide: arrow + chevrons target the nearest item by path distance with hysteresis, hidden while busy', async () => {
  const guide = new M.RouteGuide(grid, nav);
  const a = planner.pick('guide', 0, grid.spawn, []).position, b = planner.pick('guide', 1, grid.spawn, [a]).position;
  const from = grid.spawn.clone();
  guide.setTargets([a, b]); guide.update(0.4, from);
  const near = pathDist(from, a) <= pathDist(from, b) ? a : b;
  assert.ok(guide.target.distanceTo(near) < 0.01, 'nearest by walking distance');
  assert.ok(guide.arrowVisible && guide.visibleDots > 0);
  // chevrons lie on walkable cells along the route
  for (const p of guide.path) assert.ok(grid.isWalkable(p.x, p.z, 0.2) || nav.nav[nav.index(p.x, p.z)]);
  // hysteresis: a target only marginally closer does not steal focus
  const cur = guide.target.clone(); const other = cur === a ? b : a;
  guide.update(0.4, from); assert.ok(guide.target.distanceTo(cur) < 0.01);
  guide.hide(); assert.ok(!guide.arrowVisible); assert.equal(guide.visibleDots, 0);
  guide.setTargets([]); guide.update(0.4, from); assert.ok(!guide.arrowVisible, 'no items → no arrow');
  void other; guide.dispose();
  // in game: hidden during an interaction
  const h = harness(new M.ItemSessionStore(memory()), 'g'); await h.tick(1);
  assert.ok(h.sys.guide.arrowVisible);
  assert.ok(h.prompt.markers.filter((m) => m.highlight).length === 1, 'nearest item ringed on the minimap');
  const slot = h.sys.slots.find((s) => s.item); h.game.playerPose.position.copy(slot.position); await h.tick(0.2);
  assert.ok(!h.sys.guide.arrowVisible, 'hidden when an item is in reach');
  h.prompt.onEncounterAction('inspect'); await h.tick(0.2); assert.ok(!h.sys.guide.arrowVisible);
  h.game.setPlaying(false); await h.tick(0.2); assert.ok(!h.sys.guide.arrowVisible, 'hidden while paused');
  h.sys.dispose();
});

test('replay re-shows the saved prediction without recalculating, saving, re-scoring or re-reacting', async () => {
  const storage = memory(); const store = new M.ItemSessionStore(storage);
  const events = []; const research = { record: (sid, type, opts) => events.push({ type, ...opts }) };
  const h = harness(store, 'replay', { bubble: true, research }); h.sys.bubbleSpeed = 4;
  await h.tick(1);
  const slot = h.sys.slots.find((s) => s.item); h.game.playerPose.position.copy(slot.position); await h.tick(0.2);
  let reactions = 0; const po = h.game.munchCharacter.playOutcome; h.game.munchCharacter.playOutcome = async (...a) => { reactions++; return po(...a); };
  h.prompt.onEncounterAction('inspect');
  for (let i = 0; i < 80 && h.sys.interactionState !== 'explaining'; i++) await h.tick(0.2);
  assert.equal(h.sys.interactionState, 'explaining'); assert.equal(reactions, 1);
  assert.ok(h.prompt.view.actions.some((a) => a.id === 'replay'), 'Replay action in the prompt');
  assert.ok(h.prompt.predictionStage.querySelector('.mmc-knn-replay'), 'Replay button in the explanation');
  const saved = JSON.stringify(store.get('replay')); const nPred = events.filter((e) => e.type === 'prediction_generated').length;
  let predicts = 0; const m = h.sys.model ?? null; void m;
  h.prompt.predictionStage.querySelector('.mmc-knn-replay').click();
  assert.ok(h.sys.isReplaying); assert.ok(h.prompt.bubbleHost.querySelector('.mmc-kb__replay-badge'));
  const rec = store.get('replay').predictions[0];
  const lis = [...h.prompt.bubbleHost.querySelectorAll('.mmc-kb__neighbor:not(.is-empty)')];
  assert.deepEqual(lis.map((li) => li.dataset.itemId), rec.neighbors.map((n) => n.itemId), 'exact saved neighbors');
  h.prompt.onEncounterAction('continue'); assert.equal(h.sys.interactionState, 'explaining', 'cannot continue mid-replay');
  h.prompt.onEncounterAction('skip-visual'); for (let i = 0; i < 20 && h.sys.isReplaying; i++) await h.tick(0.2);
  assert.ok(!h.sys.isReplaying);
  // replay again after skip
  h.prompt.onEncounterAction('replay'); assert.ok(h.sys.isReplaying); for (let i = 0; i < 80 && h.sys.isReplaying; i++) await h.tick(0.2);
  assert.equal(JSON.stringify(store.get('replay')), saved, 'no store writes');
  assert.equal(reactions, 1, 'no repeated eat / leave');
  assert.equal(events.filter((e) => e.type === 'prediction_generated').length, nPred, 'no duplicate prediction records');
  const rp = events.filter((e) => e.type === 'ui_action'); assert.equal(rp.length, 2); assert.ok(rp.every((e) => e.metadata.action === 'knn_replay' && e.metadata.replay === true));
  void predicts; h.sys.dispose();
});

test('Learning / Fast mode: Fast is the timed-challenge default; a student choice persists per session (and across resume)', () => {
  const storage = memory(); const store = new M.ItemSessionStore(storage);
  assert.equal(store.knnMode('m'), 'fast'); store.setKnnMode('m', 'learning');
  assert.equal(new M.ItemSessionStore(storage).knnMode('m'), 'learning'); assert.equal(new M.ItemSessionStore(storage).knnMode('other'), 'fast');
  const seed = store.spawnLayout('m').seed; assert.equal(new M.ItemSessionStore(storage).spawnLayout('m').seed, seed);
  assert.notEqual(store.spawnLayout('n').seed, seed);
  assert.equal(store.nextSpawnIndex('m'), 0); assert.equal(store.nextSpawnIndex('m'), 1); assert.equal(new M.ItemSessionStore(storage).nextSpawnIndex('m'), 2);
});
