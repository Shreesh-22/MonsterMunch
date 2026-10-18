// Final gameplay cleanup (Oct 2026) on the production build: cyan route arrows, one decision interface, simpler item
// discovery, the entered name on this device's leaderboard, and the cinematic decision camera.
// Run against `npm run build && npm run preview` (port 4173) or set MMC_URL. Screenshots: documentation/screenshots/final-cleanup/
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { completeTrainingForTest, skipGameplayTutorial } from './helpers/real-training.mjs';
const { chromium } = await import(process.env.MMC_PLAYWRIGHT_MODULE ?? 'playwright');
const URL_ = process.env.MMC_URL ?? 'http://127.0.0.1:4173';
const OUT = new URL('../../documentation/screenshots/final-cleanup/', import.meta.url); await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ channel: process.env.MMC_CHROME_CHANNEL === 'none' ? undefined : 'chrome', headless: true });
let passed = 0; let device = null; const check = (name, ok, details) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); assert.ok(ok, name + ' ' + (details ?? '')); passed++; };

async function player(first, last, w = 1440, h = 900) {
  // one browser context = one device (shared localStorage), as for two students on the same computer
  device ??= await browser.newContext(); const page = await device.newPage(); await page.setViewportSize({ width: w, height: h }); page.setDefaultTimeout(120000);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL_); await page.waitForFunction(() => window.__mmc && window.__mmcItems && document.querySelector('#loading').hidden);
  await page.fill('#mmc-first-name', first); await page.fill('#mmc-last-name', last); await page.press('#mmc-last-name', 'Enter');
  await page.waitForFunction(() => document.querySelector('#ui').dataset.state === 'TUTORIAL');
  const t = page.locator('[data-screen="TUTORIAL"]'); for (let i = 0; i < 3; i++) await t.locator('[data-action="next"]').click(); await t.getByRole('button', { name: 'Finish', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('#ui').dataset.state === 'TRAINING');
  await completeTrainingForTest(page); await page.locator('[data-screen="TRAINING_COMPLETE"] [data-action="begin-main-game"]').click();
  await page.waitForFunction(() => document.querySelector('#ui').dataset.state === 'MAIN_GAME'); await skipGameplayTutorial(page);
  await page.waitForFunction(() => window.__mmcItems.encounters.slots.filter((s) => s.item && s.state !== 'cleared').length >= 3, null, { timeout: 60000 });
  await page.evaluate(() => window.__mmc.game.renderer.setAnimationLoop(null));
  const step = (sec, render = true) => page.evaluate(async ([sec, render]) => { const g = window.__mmc.game; for (let n = 0; n < sec - 1e-6; n += 1 / 30) { g.step(g.time + 1 / 30, 1 / 30, false); await Promise.resolve(); } if (render) g.step(g.time + 0.001, 0.001, true); }, [sec, render]);
  return { page, errors, step };
}
const S = (page) => page.evaluate(() => {
  const g = window.__mmc.game, c = g.cinematic, e = window.__mmcItems.encounters, vis = (el) => !!el && !el.hidden && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const btns = [...document.querySelectorAll('#ui button')].filter(vis).map((b) => b.textContent.trim());
  return { cam: c.state, ist: e.interactionState, view: e.interaction?.view ?? null, prompt: vis(document.querySelector('.mmc-encounter')),
    promptText: document.querySelector('.mmc-encounter__text')?.textContent ?? '', promptTextVisible: vis(document.querySelector('.mmc-encounter__text')),
    skips: btns.filter((t) => /^Skip/.test(t)).length, continues: btns.filter((t) => /^Continue/.test(t)).length, seeClues: btns.filter((t) => /^See the clues/.test(t)).length,
    clock: window.__mmcItems.challenge.clock.remaining, stage: e.thoughtBubble?.currentStage ?? null, yawOff: c.lastYawOffset };
});
const goTo = (page, k) => page.evaluate((k) => {
  const e = window.__mmcItems.encounters, g = window.__mmc.grid, pl = window.__mmc.player;
  const slots = e.slots.filter((s) => s.item && s.state !== 'cleared'); const s = slots[k % slots.length];
  const p = g.nearestWalkable(s.position.x + 1.2, s.position.z, 0.35, 6) ?? s.position; pl.position.set(p.x, g.heightAt(p.x, p.z), p.z);
}, k);
const frontal = (page) => page.evaluate(() => {
  const g = window.__mmc.game, c = g.cinematic.camera, p = window.__mmc.player, h = p.facingRadians + g.cinematic.lastYawOffset;
  const to = { x: c.position.x - p.position.x, z: c.position.z - p.position.z }, len = Math.hypot(to.x, to.z);
  const dot = (to.x * Math.sin(h) + to.z * Math.cos(h)) / len;
  const head = p.position.clone(); head.y += (g.munchCharacter?.height ?? 3) * 0.75; head.project(c);
  return { dot, dist: Math.hypot(len, c.position.y - p.position.y), headOnScreen: Math.abs(head.x) < 0.95 && Math.abs(head.y) < 0.95, headX: head.x };
});

// ============================================================ player 1
const A = await player('Ava', 'Stone');
const { page, step } = A;
await step(1.5);

// ---- 1. arrows: always draw the cyan fill after the dark outline (no state-dependent sort flips), unlit + unfogged
const arrow = await page.evaluate(() => { const gd = window.__mmcItems.encounters.guide, o = gd.arrow.children[0], f = gd.arrow.children[1];
  return { arrowFillAbove: f.renderOrder > o.renderOrder, chevFillAbove: gd.mesh.renderOrder > page_outline(gd), fog: f.material.fog, tone: f.material.toneMapped, color: f.material.color.getHexString(), type: f.material.type };
  function page_outline(gd) { return gd.group.children.find((c) => c.name === 'RouteGuideOutline').renderOrder; } });
check('arrows: cyan fill always drawn after its outline (arrow + chevrons), unlit, not fogged or tone-mapped', arrow.arrowFillAbove && arrow.chevFillAbove && arrow.fog === false && arrow.tone === false && arrow.type === 'MeshBasicMaterial' && arrow.color === '3ff0ff', JSON.stringify(arrow));
// pixel check from several places on the map: the arrow at Munch's feet is cyan on screen
const pix = [];
for (const k of [0, 1, 2, 3, 4]) {
  await page.evaluate((k) => { const g = window.__mmc.grid, p = window.__mmc.player; const a = k * 2.1, r = 20 + k * 12; const q = g.nearestWalkable(Math.sin(a) * r, Math.cos(a) * r, 0.35, 40); if (q) p.position.set(q.x, g.heightAt(q.x, q.z), q.z); }, k);
  await step(4);
  const at = await page.evaluate(() => { const g = window.__mmc.game, gd = window.__mmcItems.encounters.guide; if (!gd.arrowVisible) return null; const f = gd.arrow.children[1], w = f.getWorldPosition(f.position.clone()), v = w.clone();
    // skip spots where scenery (a tree canopy, a roof) stands between the camera and the arrow — that is not a colour problem
    const dir = g.camera.getWorldDirection(w.clone()); const origin = w.clone().addScaledVector(dir, -200);
    const city = window.__mmc.city?.root ?? window.__mmc.city; let blocked = false;
    if (city && g.cinematic) { const rc = g.cinematic.ray; rc.set(origin, dir); rc.near = 0; rc.far = 199.5; rc.camera = g.camera; try { blocked = rc.intersectObjects([city], true).some((h) => h.object.visible && h.object.isMesh); } catch {} }
    if (blocked) return { blocked: true };
    v.project(g.camera); return { x: Math.round((v.x + 1) / 2 * innerWidth), y: Math.round((1 - v.y) / 2 * innerHeight) }; });
  if (!at || at.blocked) continue;
  const buf = await page.screenshot({ clip: { x: Math.max(0, at.x - 14), y: Math.max(0, at.y - 14), width: 29, height: 29 } });   // a patch: a tree can cover part of it
  const rgb = await page.evaluate(async (b64) => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let r = 0, g = 0, b = 0, n = 0, cyan = 0, dark = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; if (d[i + 2] > 170 && d[i + 1] > 170 && d[i] < 140) cyan++; if (d[i] < 40 && d[i + 1] < 100 && d[i + 2] < 120 && d[i + 2] > d[i]) dark++; } return { r: r / n | 0, g: g / n | 0, b: b / n | 0, cyan: cyan / n, dark: dark / n }; }, buf.toString('base64'));
  pix.push(rgb); if (k === 0) await page.screenshot({ path: new URL('arrow-cyan.png', OUT).pathname });
}
check('arrows: the arrow is bright cyan on screen from several map locations (unobstructed spots)', pix.length >= 2 && pix.every((p) => p.cyan > 0.05 && p.dark < p.cyan) && pix.filter((p) => p.cyan > 0.15).length >= 2, JSON.stringify(pix));

// ---- 2/3. discovery: only the item name + Inspect [Space]
await goTo(page, 0); await step(1.5);
let s = await S(page);
check('discovery: panel shows the item name and Inspect [Space] only — no extra sentence', s.prompt && !s.promptTextVisible && s.promptText === '' && await page.evaluate(() => { const b = [...document.querySelectorAll('.mmc-encounter__actions button')]; return b.length === 1 && /^Inspect\s*Space$/.test(b[0].textContent.trim()) && !!document.querySelector('.mmc-encounter__name').textContent.trim(); }), JSON.stringify(s));
await page.screenshot({ path: new URL('discovery.png', OUT).pathname });

// ---- 5/6. camera: moves the moment Inspect is chosen; bubble waits for it; frontal close-up
const clock0 = s.clock;
await page.keyboard.press('Space'); await step(0.1, true);
s = await S(page); check('camera: Inspect starts the cinematic move at once; the bottom panel disappears', s.cam === 'in' && !s.prompt, JSON.stringify(s));
await step(0.4); s = await S(page); check('camera: the KNN bubble waits while the camera is still moving', s.cam === 'in' && s.ist === 'thinking', JSON.stringify(s));
await page.screenshot({ path: new URL('camera-moving.png', OUT).pathname });
for (let i = 0; i < 20 && (await S(page)).ist !== 'visualizing'; i++) await step(0.1);
s = await S(page); check('camera: arrives in ≈1 s, then the five-stage sequence starts', s.cam === 'hold' && s.ist === 'visualizing' && s.stage === 'observe', JSON.stringify(s));
let f = await frontal(page); check('camera: in front of Munch, looking at his face, outside his body', f.dot > 0.95 && f.headOnScreen && f.dist > 8 && f.headX < 0.1, JSON.stringify(f));

// ---- 2. one decision interface during the animation
s = await S(page); check('UI: during the sequence only the thought bubble shows (no bottom panel), with exactly one Skip', !s.prompt && s.skips === 1, JSON.stringify(s));
await step(3); await page.screenshot({ path: new URL('camera-closeup.png', OUT).pathname });
const stBefore = (await S(page)).stage;
await page.keyboard.press('Space'); await step(0.1);
s = await S(page); check('UI: Space operates the one Skip (jumps to DECIDE), once', s.stage === 'decide' && stBefore !== 'decide', JSON.stringify({ stBefore, s }));
for (let i = 0; i < 40 && (await S(page)).ist !== 'explaining'; i++) await step(0.25);
s = await S(page); check('UI: summary — one "See the clues" button (in the panel), bottom panel hidden', s.ist === 'explaining' && !s.prompt && s.seeClues === 1 && s.cam === 'hold', JSON.stringify(s));
await page.keyboard.press('Space'); await step(0.2);
s = await S(page); check('UI: Space opens the required clue review; one Continue (locked), no duplicate bottom controls', s.view === 'clues' && s.continues === 1 && !s.prompt, JSON.stringify(s));
await page.keyboard.press('Space'); await step(0.5); await page.keyboard.press('Space'); await step(0.2);
s = await S(page); check('clue review stays mandatory: Space during the lock does nothing', s.view === 'clues' && s.ist === 'explaining', JSON.stringify(s));
await page.screenshot({ path: new URL('clue-review.png', OUT).pathname });
await step(3); await page.keyboard.press('Space'); await step(0.5);
s = await S(page); check('after the review: the camera returns smoothly (moving out), gameplay resumes', s.ist === 'idle' && s.cam === 'out', JSON.stringify(s));
await step(0.7); s = await S(page); check('camera: back on the gameplay camera after ≈1 s; movement works again', s.cam === 'off' && await page.evaluate(() => window.__mmc.game.viewCamera === window.__mmc.game.camera), JSON.stringify(s));
check('timer kept running through the camera moves and the decision', clock0 - s.clock > 10, String(clock0 - s.clock));

// ---- camera from another location / facing
await page.evaluate(() => { window.__mmc.player.position.x += 0; });
await goTo(page, 2); await step(1.5); await page.keyboard.press('Space');
for (let i = 0; i < 30 && (await S(page)).ist !== 'visualizing'; i++) await step(0.1);
f = await frontal(page); s = await S(page);
check('camera: second location / different facing — frontal close-up, head on screen', s.cam === 'hold' && f.dot > 0.95 && f.headOnScreen, JSON.stringify({ f, s }));

// ---- time runs out during the cinematic decision: review finishes, then Results; camera released
await page.evaluate(() => { const c = window.__mmcItems.challenge.clock; c.active = c.limit - 0.5; });
await step(1);
s = await S(page); check('time up mid-decision: camera stays on Munch, no Results yet', s.cam === 'hold' && (await page.evaluate(() => document.querySelector('#ui').dataset.state)) === 'MAIN_GAME', JSON.stringify(s));
for (let i = 0; i < 80 && (await S(page)).ist !== 'explaining'; i++) await step(0.5);
await step(0.5); await page.keyboard.press('Space'); await step(3.3); await page.keyboard.press('Space'); await step(0.5);
for (let i = 0; i < 40 && (await page.evaluate(() => document.querySelector('#ui').dataset.state)) !== 'RESULTS'; i++) await step(0.25);
await step(1.2, true);
{ const r = await page.evaluate(() => ({ cam: window.__mmc.game.cinematic.state, p: window.__mmc.game.cinematic.progress, screen: document.querySelector('#ui').dataset.state })); check('Results after the review; the camera has gone back to normal behind Results', r.cam === 'off' && r.screen === 'RESULTS', JSON.stringify(r)); }

// ---- 4. leaderboard: entered name, kept through Results and replay
await page.waitForTimeout(2600);
const names = await page.evaluate(() => [...document.querySelectorAll('.mm-lb__name')].map((n) => n.textContent.trim()));
check('leaderboard: the entered name "Ava Stone" is shown on this device\'s board (no animal nickname)', names.some((n) => /^Ava Stone/.test(n)) && !names.some((n) => /Badger|Owl|Otter/.test(n)), JSON.stringify(names));
await page.screenshot({ path: new URL('leaderboard-name.png', OUT).pathname });
const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('mmc.leaderboard.v1')).entries.map((e) => e.pseudonym));
check('leaderboard: stored locally with the exact name', stored.includes('Ava Stone'), JSON.stringify(stored));
const globalQueue = await page.evaluate(() => Object.keys(localStorage).filter((k) => /global/i.test(k)).map((k) => localStorage.getItem(k)).join(''));
check('privacy: no full name is queued for the global leaderboard', !/Stone/.test(globalQueue));
// Play Again: a new round, normal camera, same name
await page.locator('[data-screen="RESULTS"] [data-action="play-again"]').click();
await page.waitForFunction(() => document.querySelector('#ui').dataset.state === 'MAIN_GAME'); await step(0.1);
s = await S(page); check('Play Again: new 3:00 round on the normal gameplay camera', s.cam === 'off' && s.clock > 179.5, JSON.stringify(s));
check('no page errors (player 1)', A.errors.length === 0, JSON.stringify(A.errors));
// (page left open: closing the last page would not clear the shared storage anyway)

// ============================================================ player 2 on the same device: separate entry
const B = await player('Ben', 'Ortiz', 390, 844);
await B.page.evaluate(() => { const c = window.__mmcItems.challenge.clock; c.active = c.limit - 0.3; }); await B.step(1);
for (let i = 0; i < 40 && (await B.page.evaluate(() => document.querySelector('#ui').dataset.state)) !== 'RESULTS'; i++) await B.step(0.25); await B.page.waitForTimeout(2600);
const names2 = await B.page.evaluate(() => JSON.parse(localStorage.getItem('mmc.leaderboard.v1')).entries.map((e) => e.pseudonym));
check('leaderboard: a second player gets a separate entry with their own name; the first is unchanged', names2.includes('Ben Ortiz') && names2.includes('Ava Stone'), JSON.stringify(names2));
await B.page.screenshot({ path: new URL('leaderboard-phone.png', OUT).pathname });
check('no page errors (player 2)', B.errors.length === 0, JSON.stringify(B.errors));
await browser.close();
console.log(`Final cleanup browser: ${passed} checks passed.`);
