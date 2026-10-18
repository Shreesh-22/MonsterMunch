// Final gameplay cleanup (Oct 2026): local leaderboard shows the entered name; cinematic decision camera maths;
// cyan route arrows draw their fill after their outline. Run with `node --test tests/final-cleanup.test.mjs`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const tmp = await mkdtemp(join(tmpdir(), 'mmc-final-'));
await build({ stdin: { contents: "export * from './src/items/Leaderboard'; export * from './src/core/CinematicCamera'; export * as THREE from 'three';", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', platform: 'node',
  outfile: join(tmp, 'bundle.mjs'), define: { 'import.meta.env.DEV': 'false', 'import.meta.env.BASE_URL': '"/"' }, logLevel: 'error' });
const M = await import(pathToFileURL(join(tmp, 'bundle.mjs')).href);
await rm(tmp, { recursive: true, force: true });
const { THREE } = M;
const memory = () => { const map = new Map(); return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), map }; };
const R = { score: 300, correct: 4, completed: 6 };

test('local leaderboard: the entered first + last name is shown exactly (capitals kept, spaces tidied)', () => {
  const lb = new M.LocalLeaderboard(memory());
  const e = lb.submit('s1', 0, R, '  María   de la Cruz ');
  assert.equal(e.pseudonym, 'María de la Cruz');
  assert.equal(lb.pseudonym('s1', 'María de la Cruz'), 'María de la Cruz');
  assert.equal(lb.view(e.entryId).rows[0].pseudonym, 'María de la Cruz');
});
test('local leaderboard: replay keeps the name; separate players stay separate; no duplicates', () => {
  const lb = new M.LocalLeaderboard(memory());
  lb.submit('a', 0, R, 'Ava Stone'); lb.submit('a', 1, { ...R, score: 500 }, 'Ava Stone'); lb.submit('a', 1, { ...R, score: 999 }, 'Ava Stone');
  lb.submit('b', 0, { ...R, score: 100 }, 'Ben Ortiz');
  const rows = lb.ranked();
  assert.equal(rows.length, 3, 'one entry per finished round, never twice');
  assert.deepEqual(rows.map((r) => r.pseudonym), ['Ava Stone', 'Ava Stone', 'Ben Ortiz']);
  assert.equal(rows[0].score, 500);
});
test('local leaderboard: no name (collection off) falls back to the pseudonym; old entries stay readable', () => {
  const store = memory();
  store.setItem(M.LEADERBOARD_KEY, JSON.stringify({ version: 1, nextSeq: 1, pseudonyms: { old: 'Swift Otter 42' }, entries: [{ entryId: 'old#0', pseudonym: 'Swift Otter 42', score: 200, correct: 2, completed: 2, finishedAt: '2026-10-01T00:00:00Z', seq: 0 }] }));
  const lb = new M.LocalLeaderboard(store);
  const e = lb.submit('anon', 0, R, '   ');
  assert.match(e.pseudonym, /^[A-Z][a-z]+ [A-Z][a-z]+ \d\d$/, 'blank name → pseudonym, never empty');
  assert.ok(lb.ranked().some((r) => r.pseudonym === 'Swift Otter 42'));
  assert.equal(M.cleanDisplayName(null), null); assert.equal(M.cleanDisplayName('  '), null);
});

// ------------------------------------------------------------------ cinematic camera
const iso = new THREE.Vector3(Math.sin(Math.PI / 4) * Math.sin(Math.PI / 3), Math.cos(Math.PI / 3), Math.cos(Math.PI / 4) * Math.sin(Math.PI / 3));
const ortho = () => { const o = new THREE.OrthographicCamera(-22, 22, 13.75, -13.75, 0.5, 400); return o; };
const run = (cam, sec, o, tgt) => { for (let t = 0; t < sec - 1e-9; t += 1 / 60) cam.update(1 / 60, o, tgt, 1.6); };

test('cinematic camera: starts exactly on the orthographic framing (no snap) along the isometric direction', () => {
  const cam = new M.CinematicCamera(iso), o = ortho(), tgt = new THREE.Vector3(5, 0, -3);
  cam.enter({ position: new THREE.Vector3(5, 0, -3), heading: 0, height: 4.4 }, o, tgt, 1.6, [], () => false);
  cam.update(0, o, tgt, 1.6);
  const c = cam.camera, dir = c.position.clone().sub(tgt).normalize();
  assert.ok(dir.distanceTo(iso) < 1e-6, 'same viewing direction as the gameplay camera');
  const visH = 2 * c.position.distanceTo(tgt) * Math.tan(THREE.MathUtils.degToRad(c.fov) / 2);
  assert.ok(Math.abs(visH - 27.5) < 1e-6, `same visible height (${visH})`);
});
test('cinematic camera: ends low and in FRONT of Munch, for any heading; ~1 s; no roll; no stacking', () => {
  for (const heading of [0, Math.PI / 2, Math.PI, -2.2]) {
    const cam = new M.CinematicCamera(iso), o = ortho(), feet = new THREE.Vector3(10, 1, 20), tgt = feet.clone();
    cam.enter({ position: feet, heading, height: 4.4 }, o, tgt, 1.6, [], () => false);
    run(cam, 0.5, o, tgt); assert.equal(cam.state, 'in');
    cam.enter({ position: feet, heading: heading + 1, height: 4.4 }, o, tgt, 1.6, [], () => false);   // ignored: no stacking
    run(cam, 0.55, o, tgt); assert.equal(cam.state, 'hold', 'arrives after ~1 s');
    const c = cam.camera, fwd = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading));
    const toCam = c.position.clone().sub(feet); toCam.y = 0;
    assert.ok(toCam.normalize().dot(fwd) > 0.99, `camera in front of Munch (heading ${heading})`);
    assert.ok(c.position.y - feet.y < 6 && c.position.y - feet.y > 2, 'low, near face height');
    assert.ok(c.position.distanceTo(feet) > 8, 'never inside Munch');
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(c.quaternion); assert.ok(up.y > 0.9, 'no roll');
  }
});
test('cinematic camera: obstacles push the view to a clear angle; exit returns to the gameplay camera; reset is immediate', () => {
  const cam = new M.CinematicCamera(iso), o = ortho(), feet = new THREE.Vector3(0, 0, 0);
  const wall = new THREE.Mesh(new THREE.BoxGeometry(6, 10, 1), new THREE.MeshBasicMaterial()); wall.position.set(0, 3, 6); wall.updateMatrixWorld(true);
  cam.enter({ position: feet, heading: 0, height: 4.4 }, o, feet, 1.6, [wall], () => false);
  assert.notEqual(cam.lastYawOffset, 0, 'the blocked straight-ahead view is avoided');
  run(cam, 1.1, o, feet); assert.equal(cam.state, 'hold');
  cam.exit(o, feet); run(cam, 0.5, o, feet); assert.equal(cam.state, 'out'); run(cam, 0.6, o, feet);
  assert.equal(cam.state, 'off'); assert.equal(cam.active, false);
  cam.enter({ position: feet, heading: 0, height: 4.4 }, o, feet, 1.6, [], () => false); cam.reset(); assert.equal(cam.active, false);
});
