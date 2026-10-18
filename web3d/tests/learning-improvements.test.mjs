// Regression tests for the instructor-feedback milestone: visual KNN reasoning, road/bridge movement boundaries,
// and first/last name entry. Run with `node --test tests/learning-improvements.test.mjs` (also part of `npm test`).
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
const tmp = await mkdtemp(join(tmpdir(), 'mmc-improve-'));
const modules = ['./src/items/KNN', './src/items/KnnThoughtBubble', './src/items/ItemCatalog', './src/items/ItemSessionStore', './src/world/Collision', './src/world/RouteVisuals',
  './src/player/PlayerController', './src/ui/SessionRepository', './src/research/export', './src/research/schema', './src/research/ResearchRecorder', './src/items/ItemEncounterSystem'];
await build({ stdin: { contents: modules.map((m) => `export * from '${m}';`).join(''), resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', platform: 'node',
  outfile: join(tmp, 'bundle.mjs'), define: { 'import.meta.env.DEV': 'false', 'import.meta.env.BASE_URL': '"/"' }, logLevel: 'error' });
const M = await import(pathToFileURL(join(tmp, 'bundle.mjs')).href);
await rm(tmp, { recursive: true, force: true });
const catalog = M.ItemCatalog.fromJson(JSON.parse(await readFile('public/assets/items/catalog.json', 'utf8')));
const example = (id, label, order) => { const it = catalog.get(id); return { itemId: id, studentLabel: label, order, features: { ...it.features }, numeric: M.featureInput(it).numeric }; };
const dom = () => { const { document, window } = parseHTML('<!doctype html><html><body><div id="hud"></div></body></html>'); globalThis.document = document; globalThis.window = window; return document.getElementById('hud'); };
const run = (bubble, seconds, dt = 1 / 30) => { for (let t = 0; t < seconds; t += dt) bubble.update(dt); };

// ------------------------------------------------------------------ Priority 1: visual KNN decision-making
test('similarity bands come from actual distances and are fixed per encoding version', () => {
  assert.equal(M.SIMILARITY_BANDS.encodingVersion, M.ENCODING_VERSION);
  assert.equal(M.similarityLevel(0), 3); assert.equal(M.similarityLevel(1.85), 3); assert.equal(M.similarityLevel(1.9), 2); assert.equal(M.similarityLevel(2.05), 2); assert.equal(M.similarityLevel(2.3), 1);
  assert.throws(() => M.similarityLevel(NaN)); assert.throws(() => M.similarityLevel(-1));
});

test('thought bubble shows exactly the engine neighbors, labels, distances, votes and decision', () => {
  const ids = ['apple', 'plastic_apple', 'potato', 'gray_rock', 'cheeseburger', 'toy_cheeseburger', 'lemon', 'lemon_soap', 'banana', 'pencil'];
  const labels = ['food', 'non-food', 'food', 'non-food', 'food', 'food', 'non-food', 'non-food', 'food', 'non-food'];   // student choices, some "wrong" on purpose
  const model = M.ItemKNN.train(ids.map((id, i) => example(id, labels[i], i)), 3);
  for (const target of ['strawberry', 'chocolate_soap', 'carrot', 'teddy_bear']) {
    const item = catalog.get(target); const p = model.predict(target, M.featureInput(item));
    const host = dom(); const b = new M.KnnThoughtBubble(host, catalog, item, p);
    const lis = [...host.querySelectorAll('.mmc-kb__neighbor')];
    assert.equal(lis.length, 3);
    assert.deepEqual(lis.map((li) => li.dataset.itemId), p.neighbors.map((n) => n.itemId), 'same neighbors, same order');
    assert.deepEqual(lis.map((li) => li.dataset.label), p.neighbors.map((n) => n.studentLabel), 'student labels, not answers');
    assert.deepEqual(lis.map((li) => Number(li.dataset.similarity)), p.neighbors.map((n) => M.similarityLevel(n.distance)));
    assert.deepEqual(lis.map((li) => Number(li.dataset.distance)), p.neighbors.map((n) => n.distance));
    assert.ok(lis.every((li) => li.querySelectorAll('.mmc-kb-sim i.is-on').length === Number(li.dataset.similarity)), 'dot count = level (not colour alone)');
    assert.ok(lis.every((li) => /you taught (Food|Not Food)/.test(li.getAttribute('aria-label'))), 'accessible names include the label');
    run(b, 1.0); assert.equal(host.querySelector('.mmc-kb').dataset.stage, 'observe');
    run(b, 1.5); assert.equal(host.querySelector('.mmc-kb').dataset.stage, 'remember');
    run(b, 2.0); assert.equal(host.querySelector('.mmc-kb').dataset.stage, 'compare');
    assert.equal(host.querySelectorAll('.mmc-kb__link').length, p.neighbors.length, 'one comparison line per real neighbor');
    run(b, 2.0); assert.equal(host.querySelector('.mmc-kb').dataset.stage, 'vote');
    run(b, 2.0); assert.equal(host.querySelector('.mmc-kb').dataset.stage, 'decide');
    const tally = (l) => Number(host.querySelector(`.mmc-kb__tally[data-label="${l}"] .mmc-kb__tally-count`).textContent);
    assert.equal(tally('food'), p.votes.food); assert.equal(tally('non-food'), p.votes['non-food']);
    assert.ok(host.querySelector('.mmc-kb__result').classList.contains(`mmc-kb__result--${p.predictedLabel === 'food' ? 'food' : 'nonfood'}`));
    assert.match(host.querySelector('.mmc-kb__sr').textContent, new RegExp(`Munch decides: ${p.predictedLabel === 'food' ? 'Food' : 'Not Food'}`));
    let done = false; b.done.then(() => { done = true; });
    run(b, 1.0); assert.ok(b.finishedAt);
    assert.deepEqual(b.shown, ['observe', 'remember', 'compare', 'vote', 'decide', 'out', 'done']);
    b.dispose(); assert.equal(host.querySelector('.mmc-kb'), null);
    void done;
  }
});

test('Learning mode ≈9 s in five stages (phase 2), Fast ≈5 s, mode switch keeps progress, Skip jumps to the real result', () => {
  const L = M.BUBBLE_DURATIONS.learning;
  assert.deepEqual([L.observe, L.remember, L.compare, L.vote, L.decide], [1.5, 2, 2, 2, 1.5]);
  assert.ok(M.bubbleTotal('learning', false) >= 8.5 && M.bubbleTotal('learning', false) <= 9.5);
  assert.ok(M.STAGE_TITLE_SECONDS.learning >= 1.2 && M.STAGE_TITLE_SECONDS.fast >= 0.7, 'title cards long enough to read');
  assert.ok(M.bubbleTotal('fast', false) >= 4.5 && M.bubbleTotal('fast', false) <= 5.5);
  const model = M.ItemKNN.train([example('apple', 'food', 0), example('pencil', 'non-food', 1), example('banana', 'food', 2)], 3);
  const item = catalog.get('lemon'); const p = model.predict('lemon', M.featureInput(item));
  // default is Learning; finishes after ~9.3 s, not before
  const h0 = dom(); const b0 = new M.KnnThoughtBubble(h0, catalog, item, p); assert.equal(b0.currentMode, 'learning');
  assert.ok(h0.querySelector('.mmc-kb__mode[data-mode="learning"]').getAttribute('aria-pressed') === 'true');
  run(b0, 8.6); assert.ok(!b0.finishedAt); run(b0, 1.0); assert.ok(b0.finishedAt);
  // Fast mode: every stage still shown, ~5 s
  const hf = dom(); const bf = new M.KnnThoughtBubble(hf, catalog, item, p, { mode: 'fast' }); run(bf, 5.6); assert.ok(bf.finishedAt);
  assert.deepEqual(bf.shown.slice(0, 5), ['observe', 'remember', 'compare', 'vote', 'decide']);
  // switching mode mid-stage keeps the stage and reports the choice
  let chosen = null; const hm = dom(); const bm = new M.KnnThoughtBubble(hm, catalog, item, p, { onModeChange: (m) => { chosen = m; } });
  run(bm, 2.0); hm.querySelector('.mmc-kb__mode[data-mode="fast"]').click();
  assert.equal(bm.currentMode, 'fast'); assert.equal(chosen, 'fast'); assert.equal(bm.currentStage, 'remember');
  // Skip
  const host = dom(); const b = new M.KnnThoughtBubble(host, catalog, item, p);
  run(b, 0.5); b.skip();
  assert.equal(host.querySelector('.mmc-kb').dataset.stage, 'decide');
  assert.equal(Number(host.querySelector('.mmc-kb__tally[data-label="food"] .mmc-kb__tally-count').textContent), p.votes.food);
  run(b, 1.5); assert.ok(b.finishedAt, 'finishes shortly after skipping');
  // replay badge
  const hr = dom(); new M.KnnThoughtBubble(hr, catalog, item, p, { replay: true }); assert.ok(hr.querySelector('.mmc-kb__replay-badge'));
});

test('fewer than three examples: empty slots, real votes only; a tie shows the closest-example rule', () => {
  const one = M.ItemKNN.train([example('apple', 'food', 0)], 3); const item = catalog.get('carrot');
  const p1 = one.predict('carrot', M.featureInput(item)); const h1 = dom(); const b1 = new M.KnnThoughtBubble(h1, catalog, item, p1);
  assert.equal(h1.querySelectorAll('.mmc-kb__neighbor').length, 3); assert.equal(h1.querySelectorAll('.mmc-kb__neighbor.is-empty').length, 2);
  run(b1, 12); assert.equal(Number(h1.querySelector('.mmc-kb__tally[data-label="food"] .mmc-kb__tally-count').textContent), 1);
  assert.equal(Number(h1.querySelector('.mmc-kb__tally[data-label="non-food"] .mmc-kb__tally-count').textContent), 0);
  const two = M.ItemKNN.train([example('apple', 'food', 0), example('pencil', 'non-food', 1)], 3);
  const p2 = two.predict('carrot', M.featureInput(item)); assert.ok(p2.tied);
  const h2 = dom(); new M.KnnThoughtBubble(h2, catalog, item, p2);
  assert.ok(h2.querySelector('.mmc-kb__tie')); assert.ok(h2.querySelector('.mmc-kb__neighbor.is-tiebreak').dataset.itemId === p2.neighbors[0].itemId);
  assert.equal(h2.querySelector('.mmc-kb__result').classList.contains('mmc-kb__result--food'), p2.predictedLabel === 'food');
  assert.throws(() => new M.KnnThoughtBubble(dom(), catalog, catalog.get('apple'), p2), /another item/);
});

test('the bubble module never reads the answer key', async () => {
  const src = await readFile('src/items/KnnThoughtBubble.ts', 'utf8');
  assert.ok(!/GroundTruth|ground_truth|groundTruth/.test(src));
});

// ------------------------------------------------------------------ Priority 2: roads, bridges and navigation
const collision = JSON.parse(await readFile('public/assets/city/mmc_city_full_collision.json', 'utf8'));
const routeMask = JSON.parse(await readFile('public/assets/city/mmc_city_route_mask.json', 'utf8'));
const grids = () => { const base = new M.CollisionGrid(structuredClone(collision)); const routed = new M.CollisionGrid(structuredClone(collision)); routed.applyRouteMask(routeMask); return { base, routed }; };

test('route mask only removes land the collision grid allowed; never opens blocked cells', () => {
  const { base, routed } = grids(); let opened = 0, closed = 0;
  for (let j = 0; j < base.ny; j++) for (let i = 0; i < base.nx; i++) { const a = base.cellWalkable(i, j), b = routed.cellWalkable(i, j); if (b && !a) opened++; if (a && !b) closed++; }
  assert.equal(opened, 0); assert.ok(closed > 1000, 'lawns and terrain are now off-route');
  assert.ok(routed.isWalkable(routed.spawn.x, routed.spawn.z), 'spawn stays walkable');
  assert.throws(() => routed.applyRouteMask({ ...routeMask, nx: routeMask.nx - 1 }), /does not match/);
});

test('every designated route, bridge and gameplay zone is reachable from the spawn (no trapped pockets)', () => {
  const { routed: g } = grids(); const R = 0.35;
  const stand = (i, j) => { const c = g.cellCentre(i, j, new THREE.Vector3()); return g.isWalkable(c.x, c.z, R); };
  const [si, sj] = g.cellOf(g.spawn.x, g.spawn.z); const seen = new Uint8Array(g.nx * g.ny); const q = [sj * g.nx + si]; seen[q[0]] = 1;
  for (let h = 0; h < q.length; h++) { const k = q[h], i = k % g.nx, j = (k - i) / g.nx; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= g.nx || b >= g.ny) continue; const kk = b * g.nx + a; if (!seen[kk] && stand(a, b)) { seen[kk] = 1; q.push(kk); } } }
  let orphan = 0; for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) if (stand(i, j) && !seen[j * g.nx + i]) orphan++;
  assert.equal(orphan, 0, 'standable route cells unreachable from spawn');
  // gameplay zones (Blender x,y → Three x,-y) are reachable within their radius (zone centres can be a fountain/statue)
  for (const [bx, by] of [[0, 0], [-63, 3], [-30, 70], [66, 49], [50, 26], [55, 8]]) { const [i, j] = g.cellOf(bx, -by); let near = false; for (let dj = -20; dj <= 20 && !near; dj++) for (let di = -20; di <= 20; di++) if (seen[(j + dj) * g.nx + i + di]) { near = true; break; } assert.ok(near, `zone at ${bx},${by}`); }
});

test('all nine bridges/footbridges stay crossable', async () => {
  const svg = await readFile('public/assets/minimap/city-map.svg', 'utf8'); const { routed: g } = grids();
  const d = svg.match(/<path fill="#ffc23d" d="([^"]*)"/)[1]; let crossable = 0, total = 0;
  for (const r of d.matchAll(/M(-?[\d.]+) (-?[\d.]+)h(-?[\d.]+)v(-?[\d.]+)/g)) { if (+r[3] * +r[4] < 2) continue; total++; const x = +r[1] + +r[3] / 2, z = +r[2] + +r[4] / 2; if (g.nearestWalkable(x, z, 0.35, 1.5)) crossable++; }
  assert.ok(total >= 9 && crossable / total > 0.9, `${crossable}/${total} bridge deck rectangles reachable`);
});

const fakeView = () => ({ object: new THREE.Object3D(), play() {}, update() {} });
const fakeInput = (axis, run = false) => ({ moveAxis: () => axis, running: () => run });
const camera = () => { const c = new THREE.OrthographicCamera(); c.position.set(10, 10, 10); c.lookAt(0, 0, 0); c.updateMatrixWorld(); return c; };

test('no tunnelling: running with long frames never leaves the routes', () => {
  const { routed: g } = grids(); let escapes = 0, steps = 0;
  for (const [ax, ay] of [[1, 0], [0, 1], [-1, 0], [0, -1], [0.7071, 0.7071], [-0.7071, 0.7071], [1, 1]]) {
    const pc = new M.PlayerController(fakeView(), fakeInput({ x: ax, y: ay }, true), g, camera());
    for (const dt of [1 / 60, 1 / 15, 0.25, 0.6]) for (let n = 0; n < 120; n++) { pc.update(dt); steps++; if (!g.isWalkable(pc.position.x, pc.position.z, 0.35)) escapes++; }
  }
  assert.equal(escapes, 0, `${escapes}/${steps} frames off-route`);
});

test('diagonal input is not faster than straight input; walk/run speeds +17.5% (4.7 / 8.2 m/s)', () => {
  assert.equal(M.DEFAULT_MOVEMENT.walkSpeed, 4.7); assert.equal(M.DEFAULT_MOVEMENT.runSpeed, 8.2); assert.equal(M.DEFAULT_MOVEMENT.radius, 0.35, 'collision radius independent of Munch visual scale');
  const open = { isWalkable: () => true, heightAt: () => 0, spawn: new THREE.Vector3() };   // unobstructed plane
  const dist = (axis) => { const pc = new M.PlayerController(fakeView(), fakeInput(axis), open, camera()); for (let n = 0; n < 300; n++) pc.update(1 / 60); return Math.hypot(pc.position.x, pc.position.z); };
  const straight = dist({ x: 1, y: 0 }), diagonal = dist({ x: 1, y: 1 });
  assert.ok(Math.abs(straight - diagonal) < 0.05, `${straight} vs ${diagonal}`);
});

test('a player restored off the routes is moved to the nearest route instead of being trapped', () => {
  const { routed: g, base } = grids();
  let lawn = null; for (let j = 0; j < g.ny && !lawn; j += 3) for (let i = 0; i < g.nx; i += 3) if (g.cellOffRoute(i, j)) { const c = g.cellCentre(i, j, new THREE.Vector3()); if (base.isWalkable(c.x, c.z) && !g.isWalkable(c.x, c.z)) { lawn = c; break; } }
  assert.ok(lawn);
  const pc = new M.PlayerController(fakeView(), fakeInput({ x: 0, y: 0 }), g, camera()); pc.position.copy(lawn); pc.update(1 / 60);
  assert.ok(g.isWalkable(pc.position.x, pc.position.z, 0.35)); assert.equal(pc.recoveries, 1);
  assert.ok(Math.hypot(pc.position.x - lawn.x, pc.position.z - lawn.z) < 20);
});

test('route outline and guidance are generated from the same mask', () => {
  const { routed: g, base } = grids();
  const outline = M.createRouteOutline(g); assert.ok(outline && outline.geometry.index.count > 600);
  assert.equal(M.createRouteOutline(base), null, 'no outline without a route mask');
  const { planner } = M.navFor(g); const spots = []; for (let i = 0; i < 4; i++) spots.push(planner.pick('outline-test', i, g.spawn, spots).position);
  assert.ok(spots.every((s) => g.isWalkable(s.x, s.z, 0.9)));
  const guide = new M.RouteGuide(g); const from = g.spawn.clone(); const far = spots.reduce((a, b) => (a.distanceTo(from) > b.distanceTo(from) ? a : b));
  guide.setTarget(far); guide.update(0.1, from);
  assert.ok(guide.visibleDots > 0 && guide.pathLength > 2 && guide.arrowVisible);
  guide.update(0.1, far.clone()); assert.equal(guide.visibleDots, 0, 'hidden when the item is close');
  guide.setTarget(null); guide.update(0.1, from); assert.equal(guide.visibleDots, 0); assert.ok(!guide.arrowVisible);
});

// ------------------------------------------------------------------ Priority 3: first and last name
test('name validation messages', () => {
  assert.equal(M.namePartProblem('Maya', 'first'), ''); assert.equal(M.namePartProblem("O'Neil-Brown", 'last'), ''); assert.equal(M.namePartProblem('José María', 'first'), ''); assert.equal(M.namePartProblem('Nguyễn', 'last'), '');
  assert.match(M.namePartProblem('  ', 'first'), /enter your first name/); assert.match(M.namePartProblem('', 'last'), /enter your last name/);
  assert.match(M.namePartProblem('x'.repeat(31), 'first'), /up to 30/); assert.match(M.namePartProblem('R2D2', 'last'), /letters/); assert.match(M.namePartProblem('---', 'first'), /letters/);
  assert.equal(M.fullName('  Maya ', ' Lopez  '), 'Maya Lopez');
});

const memoryStorage = () => { const map = new Map(); return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k), map }; };
const iso = '2026-10-15T12:00:00.000Z';
test('legacy single-name saves stay valid, are found, and are never rewritten', async () => {
  globalThis.localStorage = memoryStorage();
  const legacy = { id: 'legacy-1', displayName: 'Maya', identityCollected: true, checkpoint: 'TRAINING', tutorialComplete: true, trainingComplete: false, lastSavedAt: iso };
  const raw = JSON.stringify({ version: 1, sessions: [legacy] }); localStorage.setItem(M.sessionKey, raw);
  const repo = new M.LocalSessionRepository();
  assert.deepEqual((await repo.findByPerson('maya', 'Lopez')).map((s) => s.id), ['legacy-1'], 'legacy nickname = first name');
  assert.deepEqual((await repo.findByPerson('Sam', 'Lee')).length, 0);
  assert.equal(localStorage.getItem(M.sessionKey), raw, 'lookup never rewrites the save');
  const fresh = { id: 'new-1', displayName: 'Maya Lopez', firstName: 'Maya', lastName: 'Lopez', identityCollected: true, checkpoint: 'TUTORIAL', tutorialComplete: false, trainingComplete: false, lastSavedAt: iso };
  await repo.save(fresh);
  assert.deepEqual((await repo.findByPerson('MAYA', 'lopez')).map((s) => s.id).sort(), ['legacy-1', 'new-1']);
  assert.ok(M.validSession(legacy) && M.validSession(fresh));
  assert.ok(!M.validSession({ ...fresh, lastName: undefined }), 'first and last name must both be present');
  assert.ok(!M.validSession({ ...fresh, firstName: 'x'.repeat(31) }));
});

test('names stay out of research records and default exports; only an explicit opt-in includes them', () => {
  const store = new M.ItemSessionStore(memoryStorage());
  const session = { id: 'new-1', displayName: 'Maya Lopez', firstName: 'Maya', lastName: 'Lopez', identityCollected: true, checkpoint: 'MAIN_GAME', tutorialComplete: true, trainingComplete: true, lastSavedAt: iso };
  const rec = new M.ResearchRecorder(memoryStorage(), { iso: () => iso, monotonic: () => 0 }, () => 'id-' + Math.random().toString(36).slice(2));
  rec.record(session.id, 'session_started');
  const journal = rec.snapshot(session.id);
  assert.ok(!JSON.stringify(journal).includes('Maya') && !JSON.stringify(store.get(session.id)).includes('Maya'), 'journal and item data hold no names');
  const def = M.buildResearchBundle(session, store.get(session.id), journal, { exportedAt: iso });
  assert.equal(def.identity.status, 'not_collected'); assert.ok(!JSON.stringify(def).includes('Maya') && !JSON.stringify(def).includes('Lopez'));
  const csv = M.csvTables(def); assert.ok(!Object.values(csv).join('').includes('Lopez'));
  const opt = M.buildResearchBundle(session, store.get(session.id), journal, { exportedAt: iso, includeIdentity: true });
  assert.equal(opt.identity.value.firstName.value, 'Maya'); assert.equal(opt.identity.value.lastName.value, 'Lopez'); assert.equal(opt.identity.value.nickname.status, 'not_applicable');
  assert.match(M.csvTables(opt)['session_identity.csv'], /firstName_status.*\r\n.*Maya.*Lopez/s);
  const legacy = M.buildResearchBundle({ ...session, displayName: 'Maya', firstName: undefined, lastName: undefined }, store.get(session.id), journal, { exportedAt: iso, includeIdentity: true });
  assert.equal(legacy.identity.value.nickname.value, 'Maya'); assert.equal(legacy.identity.value.firstName.status, 'not_collected');
});
