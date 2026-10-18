// Munch visual scale: default 1.5× (Oct 2026 UX polish: half the previous 3.0×), developer presets 1.5/3.0/3.75/4.5×, reset, grounding, animations,
// item attachment, controller/camera/collision unchanged, nothing saved. Runs against `vite preview` (:4173) with ?devAnim=1.
const { chromium } = await import(process.env.MMC_PLAYWRIGHT_MODULE ?? 'playwright');
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { completeTrainingForTest, skipGameplayTutorial } from './helpers/real-training.mjs';
const BASE = process.env.MMC_URL ?? 'http://127.0.0.1:4173';
const output = new URL('../../documentation/screenshots/munch-scale/', import.meta.url); await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name + ' ' + detail); assert.ok(ok, `${name} ${detail}`); };
const state = (page, s) => page.waitForFunction((s) => document.querySelector('#ui').dataset.state === s, s);

async function openGame(page, query) {
  page.setDefaultTimeout(240000);
  await page.goto(`${BASE}/${query}`);
  await page.waitForFunction(() => window.__mmc && document.querySelector('#loading').hidden);
  await page.locator('#mmc-first-name').fill('Size').then(()=>page.locator('#mmc-last-name').fill('Check')); await page.locator('#mmc-last-name').press('Enter');
  if (await page.evaluate(() => document.querySelector('#ui').dataset.state) === 'MAIN_MENU') await page.locator('[data-action="continue-adventure"]').click({ noWaitAfter: true });
  await page.waitForFunction(() => ['TUTORIAL', 'TRAINING'].includes(document.querySelector('#ui').dataset.state));
  if (await page.evaluate(() => document.querySelector('#ui').dataset.state) === 'TUTORIAL') {
    const t = page.locator('[data-screen="TUTORIAL"]'); for (let i = 0; i < 3; i++) await t.locator('[data-action="next"]').click({ noWaitAfter: true });
    await t.getByRole('button', { name: 'Finish', exact: true }).click({ noWaitAfter: true });
  }
  await state(page, 'TRAINING');
  await completeTrainingForTest(page);
  await page.locator('[data-action="begin-main-game"]').click({ noWaitAfter: true }); await state(page, 'MAIN_GAME'); await skipGameplayTutorial(page);
}
// posed, skinned world-space extent of the character + ground height under the player
const measure = (page) => page.evaluate(() => {
  const { munch, player, grid } = window.__mmc; munch.model.updateMatrixWorld(true);
  let minY = Infinity, maxY = -Infinity; const p = munch.object.position.clone();
  munch.model.traverse((o) => { if (o.isSkinnedMesh) { const v = o.geometry.attributes.position; for (let i = 0; i < v.count; i += 5) { p.fromBufferAttribute(v, i); o.applyBoneTransform(i, p); p.applyMatrix4(o.matrixWorld); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); } } });
  return { scale: munch.scale, height: +(maxY - minY).toFixed(3), feet: +(minY - grid.heightAt(player.position.x, player.position.z)).toFixed(3),
    objScale: munch.object.scale.x, pos: player.position.toArray().map((v) => +v.toFixed(4)), cfg: { ...player.config }, label: document.querySelector('#mmc-dev-anim [data-size]')?.textContent };
});

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  const prefsBefore = await page.evaluate(() => null);
  await openGame(page, '?devAnim=1');
  // open road, facing the camera, close view for the captures
  await page.evaluate(() => { const g = window.__mmc.game, s = g.snapshot(); s.position.set(-1.5, s.position.y, 9.5); g.restore(s); window.__mmc.player.heading = Math.PI / 4; window.__mmc.munch.object.rotation.y = Math.PI / 4; g.viewWidth = 12; g.onResize(); });
  // let the existing controller ease the player onto the ground height at the new spot before measuring
  await page.waitForFunction(() => { const { player, grid } = window.__mmc; return Math.abs(player.position.y - grid.heightAt(player.position.x, player.position.z)) < 0.003; });
  await page.waitForTimeout(500);
  const base = await measure(page);
  check('defaults to 1.5×', base.scale === 1.5);
  check('default height ≈ 2.18 m (posed Idle)', Math.abs(base.height - 2.18) < 0.1, base.height);
  check('feet on the ground at 1.5×', Math.abs(base.feet) < 0.08, base.feet);
  check('player entity itself is not scaled', base.objScale === 1);
  const cfg0 = JSON.stringify(base.cfg); const pos0 = base.pos;
  await page.keyboard.press('Backquote');
  for (const s of [1.5, 3.0, 3.75, 4.5]) {
    await page.locator(`#mmc-dev-anim [data-scale="${s}"]`).click({ noWaitAfter: true });
    await page.waitForFunction((s) => window.__mmc.munch.scale === s, s);
    await page.waitForTimeout(400);
    const m = await measure(page);
    check(`${s}× applies immediately`, m.scale === s && m.label.startsWith(`${s}×`), m.label);
    check(`${s}× height ≈ ${(1.45 * s).toFixed(3)} m, proportions kept`, Math.abs(m.height / s - base.height / 3) < 0.03, m.height);
    check(`${s}× feet grounded`, Math.abs(m.feet) < 0.04 * s, m.feet);
    check(`${s}× no position or controller change`, m.pos[0] === pos0[0] && m.pos[2] === pos0[2] && Math.abs(m.pos[1] - pos0[1]) < 0.005 && JSON.stringify(m.cfg) === cfg0, JSON.stringify({ pos: m.pos, pos0 }));
    await page.evaluate(() => { window.__mmc.player.heading = Math.PI / 4; window.__mmc.munch.object.rotation.y = Math.PI / 4; window.__mmc.game.renderAt(window.__mmc.game.time); });
    await page.screenshot({ path: new URL(`munch_scale_${String(s).replace('.', '_')}x.png`, output).pathname });
    await page.evaluate(() => { const g = window.__mmc.game; g.frozen = false; g.start(); });
  }
  await page.locator('#mmc-dev-anim [data-act="reset-size"]').click({ noWaitAfter: true });
  await page.waitForFunction(() => window.__mmc.munch.scale === 1.5);
  check('Reset restores 1.5×', (await measure(page)).scale === 1.5);

  // animations + item attachment + sequences at the largest size
  await page.locator('#mmc-dev-anim [data-scale="4.5"]').click({ noWaitAfter: true }); await page.waitForFunction(() => window.__mmc.munch.scale === 4.5);
  for (const c of ['Idle', 'Walk', 'Run', 'Thinking', 'Eating', 'Happy', 'CoughPuke', 'Confused', 'Jump']) {
    await page.evaluate((c) => void window.__mmc.munch.animator.playClip(c, { loop: true }), c);
    await page.waitForFunction((c) => window.__mmc.munch.currentClip === c && window.__mmc.munch.animator.action(c).time > 0.2, c);
    const f = (await measure(page)).feet;
    check(`4.5× ${c} plays, skinned mesh stays on the ground`, Jump(c) || Math.abs(f) < 0.15, f);
  }
  function Jump(c) { return c === 'Jump'; }
  await page.evaluate(() => window.__mmc.munch.playIdle());
  const att = await page.evaluate(async () => {
    const m = window.__mmc.munch, scene = window.__mmc.game.scene;
    const item = new (m.object.constructor)(); scene.add(item);
    const p = m.playEating({ item });
    await new Promise((r) => { const t = setInterval(() => { if (m.animator.action('Eating').time > 0.6) { clearInterval(t); r(); } }, 20); });
    const held = item.parent === m.hand.bone; const done = await p;
    return { held, done, back: item.parent === scene && !item.visible };
  });
  check('4.5× food attaches to hand.L and is consumed', att.held && att.done && att.back, JSON.stringify(att));
  const seq = await page.evaluate(() => new Promise((res) => { const log = []; const a = window.__mmc.munch.animator; const prev = a.onChange; a.onChange = (c, l) => { log.push(c); prev(c, l); }; window.__mmc.munch.playOutcome('incorrect-eat', { think: 0.5 }).then((d) => { a.onChange = prev; res({ d, log }); }); }));
  check('4.5× reaction sequence completes in order', seq.d && JSON.stringify(seq.log) === JSON.stringify(['Thinking', 'Eating', 'CoughPuke', 'Idle']), JSON.stringify(seq));

  // movement, running, camera, minimap, collision radius at 4.5×
  // move from the spawn point toward the open road (the earlier close-up spot sits against a kerb/planter)
  await page.evaluate(() => { const g = window.__mmc.game, s = g.snapshot(); s.position.copy(window.__mmc.grid.spawn); g.restore(s); });
  const before = await page.evaluate(() => window.__mmc.player.position.toArray());
  await page.keyboard.down('KeyD'); await page.waitForFunction(() => window.__mmc.munch.currentClip === 'Walk');
  await page.keyboard.down('ShiftLeft'); await page.waitForFunction(() => window.__mmc.munch.currentClip === 'Run');
  await page.waitForFunction((b) => Math.hypot(window.__mmc.player.position.x - b[0], window.__mmc.player.position.z - b[2]) > 3, before);
  await page.keyboard.up('ShiftLeft'); await page.keyboard.up('KeyD'); await page.waitForFunction(() => window.__mmc.munch.currentClip === 'Idle');
  const after = await page.evaluate(() => ({ p: window.__mmc.player.position.toArray(), cam: window.__mmc.game.camTarget.distanceTo(window.__mmc.player.position), walk: window.__mmc.grid.isWalkable(window.__mmc.player.position.x, window.__mmc.player.position.z, window.__mmc.player.config.radius), cfg: JSON.stringify(window.__mmc.player.config), map: document.querySelector('.mmc-map-player')?.getAttribute('transform') }));
  check('4.5× walking and running work', Math.hypot(after.p[0] - before[0], after.p[2] - before[2]) > 3);
  check('camera still tracks the player', after.cam < 0.6, after.cam);
  check('collision radius/speeds unchanged, player on walkable cells', after.walk && after.cfg === cfg0, after.cfg);
  check('minimap marker still tracks', !!after.map, after.map);
  // obstacle check: stand Munch (4.5×) right next to the nearest blocked cell (wall/kerb/building) and capture.
  // Collision still uses the 0.35 m radius, so a larger body can visually overlap obstacles (documented, physics unchanged).
  const wall = await page.evaluate(() => {
    const { grid, player } = window.__mmc, o = player.position.clone();
    for (let r = 1; r < 40; r += 0.25) for (let a = 0; a < 16; a++) { const x = o.x + Math.cos(a / 16 * Math.PI * 2) * r, z = o.z + Math.sin(a / 16 * Math.PI * 2) * r;
      if (!grid.isWalkable(x, z, 0.05)) { const d = Math.hypot(x - o.x, z - o.z), k = (d - 0.45) / d; const px = o.x + (x - o.x) * k, pz = o.z + (z - o.z) * k;
        if (grid.isWalkable(px, pz, player.config.radius)) { const g = window.__mmc.game, s = g.snapshot(); s.position.set(px, s.position.y, pz); g.restore(s); g.viewWidth = 16; g.onResize(); return { x: px, z: pz, wall: [x, z] }; } } }
    return null; });
  await page.waitForFunction(() => { const { player, grid } = window.__mmc; return Math.abs(player.position.y - grid.heightAt(player.position.x, player.position.z)) < 0.003; });
  if (wall) { await page.evaluate(() => window.__mmc.game.renderAt(window.__mmc.game.time)); await page.screenshot({ path: new URL('munch_2_0x_next_to_obstacle.png', output).pathname }); await page.evaluate(() => { const g = window.__mmc.game; g.frozen = false; g.start(); }); }
  check('placed next to an obstacle; still on a walkable cell', !!wall && await page.evaluate(() => window.__mmc.grid.isWalkable(window.__mmc.player.position.x, window.__mmc.player.position.z, window.__mmc.player.config.radius)), JSON.stringify(wall));
  // save/resume snapshot keeps working; scale is not part of it and is never written to storage
  const snap = await page.evaluate(() => { const g = window.__mmc.game; const s = g.snapshot(); return JSON.stringify(s); });
  check('snapshot format unchanged (no scale field)', !/scale/i.test(snap), snap);
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  check('dev scale never saved to localStorage', !/"(scale|visualScale|munchScale|characterScale)"|1\.75|munch.?scale/i.test(stored), stored.slice(0, 300));
  await page.reload(); await page.waitForFunction(() => window.__mmc && window.__mmc.munch && document.querySelector('#loading').hidden);
  check('reload returns to the 1.5× default', (await page.evaluate(() => window.__mmc.munch.scale)) === 1.5);
  check('no page errors', errors.length === 0, JSON.stringify(errors));
  void prefsBefore;
} finally {
  console.log(JSON.stringify({ passed: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length }));
  await browser.close();
}
