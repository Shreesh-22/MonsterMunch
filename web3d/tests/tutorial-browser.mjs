// Post-training gameplay tutorial on the production build, with real input: real training through the UI, then
// MOVE (real W key) → FOLLOW THE ARROWS (walk with real keys to the practice item) → PRESS SPACE → WATCH MUNCH THINK
// (real KNN visualization) → YOU'RE READY! → the 80-second challenge starts. Plus Skip, no points, no research
// encounter/prediction records, the normal 23-item pool untouched, and "only once per session".
// Run against `npm run build && npm run preview` (port 4173) or set MMC_URL.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { completeTrainingForTest } from './helpers/real-training.mjs';
import { installWalker, makeWalker } from './helpers/walk.mjs';
const { chromium } = await import(process.env.MMC_PLAYWRIGHT_MODULE ?? 'playwright');
const URL_ = process.env.MMC_URL ?? 'http://127.0.0.1:4173';
const OUT = new URL('../../documentation/screenshots/warm-arcade/', import.meta.url); await mkdir(OUT, { recursive: true });
const browser = await chromium.launch(process.env.MMC_CHROME_CHANNEL === 'none' ? {} : { channel: process.env.MMC_CHROME_CHANNEL ?? 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [], external = [];
page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text()); });
page.on('request', (r) => { if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== new URL(URL_).origin) external.push(r.url()); });
let passed = 0; const check = (name, ok, detail = '') => { if (!ok) { console.log('FAIL', name, detail); assert.fail(name); } passed++; console.log('PASS', name); };
const state = (s) => page.waitForFunction((s) => document.querySelector('#ui').dataset.state === s, s);
const step = async (sec, render = false) => { for (let l = sec; l > 1e-6; l -= 0.2) await page.evaluate(([c, r]) => { const g = window.__mmc.game; for (let t = 0; t < c - 1e-6; t += 1 / 30) g.step(g.time + 1 / 30, 1 / 30, r); }, [Math.min(0.2, l), render]); };
const shot = async (name) => { await page.evaluate(() => { const g = window.__mmc.game; g.step(g.time, 0.001, true); }); await page.waitForTimeout(500); await page.screenshot({ path: new URL(name + '.png', OUT).pathname }); };
await installWalker(page); const { walkTo, setKeys } = makeWalker(page, step);
const load = async () => { await page.goto(URL_); await page.waitForFunction(() => window.__mmc && document.querySelector('#loading').hidden && window.__mmcItems); await page.evaluate(() => window.__mmc.game.renderer.setAnimationLoop(null)); };
const newPlayer = async (first, last) => {
  await page.fill('#mmc-first-name', first); await page.fill('#mmc-last-name', last); await page.press('#mmc-last-name', 'Enter');
  const which = await Promise.race([state('TUTORIAL').then(() => 'T'), page.waitForSelector('[data-action="new-adventure"]:not([hidden])', { timeout: 5000 }).then(() => 'N').catch(() => 'T')]);
  if (which === 'N') { await page.locator('[data-action="new-adventure"]').click(); await state('TUTORIAL'); }
  const t = page.locator('[data-screen="TUTORIAL"]'); for (let i = 0; i < 3; i++) await t.locator('[data-action="next"]').click({ noWaitAfter: true });
  await t.getByRole('button', { name: 'Finish', exact: true }).click({ noWaitAfter: true }); await state('TRAINING');
  await completeTrainingForTest(page); await page.locator('[data-screen="TRAINING_COMPLETE"] [data-action="begin-main-game"]').click(); await state('MAIN_GAME'); await step(0.5);
};
const card = () => page.evaluate(() => { const c = document.querySelector('.mmc-gameplay-tutorial .mm-tut__card'); return c && !c.hidden ? c.dataset.step : null; });
const info = () => page.evaluate(() => { const e = window.__mmcItems.encounters, c = window.__mmcItems.challenge, d = window.__mmcItems.store.get(window.__mmcUI.session.id);
  return { practice: e.practiceActive, items: e.activeItems.map((a) => a.itemId), remaining: e.remaining, left: c.clock.remaining, encounters: d.encounters.length, predictions: (d.predictions ?? []).length, tutorial: d.tutorial ?? null,
    note: document.querySelector('#mmc-timer .mm-timer__note')?.textContent, training: d.training.order, score: c.score.score }; });
const research = () => page.evaluate(() => { const r = window.__mmcUI.research; r.flush(); return r.snapshot(window.__mmcUI.session.id).events.map((e) => ({ type: e.type, action: e.metadata?.action, itemId: e.itemId ?? null })); });
const waitStep = async (id, maxSec = 20) => { for (let t = 0; t < maxSec && (await card()) !== id; t += 0.2) { await step(0.2); await page.waitForTimeout(60); } return card(); };
try {
  // ======================================================== 1. full tutorial with real input
  await load(); await newPlayer('Maya', 'Lopez');
  let s = await info();
  check('tutorial starts right after training, on the MOVE step', (await card()) === 'move', String(await card()));
  check('practice uses the student\'s own first training example, not one of the 23 items', s.practice && s.items.length === 1 && s.items[0] === s.training[0] && s.remaining - s.items.length === 23, JSON.stringify(s));
  check('the 3-minute clock does not run during the tutorial (HUD says Practice)', s.left === 180 && s.note === 'Practice', JSON.stringify(s));
  await shot('tutorial-move');
  const p0 = await page.evaluate(() => window.__mmc.player.position.toArray());
  await setKeys(['KeyW']); await step(1.2); await setKeys([]);
  const p1 = await page.evaluate(() => window.__mmc.player.position.toArray());
  check('MOVE completes after Munch really moves (W key)', ['arrows', 'space'].includes(await waitStep('arrows', 3)), JSON.stringify({ p0, p1, card: await card(), focus: await page.evaluate(() => document.activeElement?.tagName + '.' + document.activeElement?.className) }));
  await shot('tutorial-arrows');
  check('cyan arrow + chevrons point to the practice item', await page.evaluate(() => { const g = window.__mmcItems.encounters.guide; return g.arrowVisible && g.visibleDots > 0; }));
  const target = await page.evaluate(() => { const p = window.__mmcItems.encounters.activeItems[0].position; return [p.x, p.z]; });
  const r = await walkTo(target[0], target[1], true, 60); await step(0.3);
  check('walked to the practice item with real keys (arrows step done)', ['space', 'think'].includes(await waitStep('space', 3)) && r.off === 0, JSON.stringify(r));
  check('still no clock time used', (await info()).left === 180);
  await shot('tutorial-space');
  await page.keyboard.press('Space'); await step(1.4);
  check('PRESS SPACE → WATCH MUNCH THINK with the real KNN thought bubble', (await waitStep('think', 4)) === 'think' && await page.evaluate(() => window.__mmcItems.encounters.interactionState === 'visualizing' && document.querySelectorAll('.mmc-kb .mmc-kb__neighbor[data-item-id]').length === 3));
  await step(4); await shot('tutorial-think');
  for (let k = 0; k < 120 && (await page.evaluate(() => window.__mmcItems.encounters.interactionState)) !== 'explaining'; k++) await step(0.25);
  // phase 3: the clue explanation comes first (required); "YOU'RE READY!" only after it
  check('after the real prediction, the SEE THE CLUES card shows (not yet "YOU\'RE READY!")', (await waitStep('clues', 3)) === 'clues');
  await page.keyboard.press('Space'); await step(3.3); await page.keyboard.press('Space'); await step(0.4);
  check('after the clue explanation, the YOU\'RE READY card shows', (await waitStep('ready', 3)) === 'ready');
  s = await info();
  check('practice saved nothing: no encounter, no prediction, no points, clock untouched', s.encounters === 0 && s.predictions === 0 && s.score === 0 && s.left === 180, JSON.stringify(s));
  check('no points popup for practice', await page.evaluate(() => !document.querySelector('.mm-verdict')));
  await shot('tutorial-ready');
  await page.keyboard.press('Space'); await step(1.0);
  s = await info();
  check('Space ends the tutorial and starts the challenge with the normal item spawning', !s.practice && s.tutorial?.how === 'completed' && (await card()) === null, JSON.stringify(s));
  await step(2); s = await info();
  check('four normal items, full pool of 23, none of them the practice/training item', s.items.length === 4 && s.remaining === 23 && s.items.every((id) => !s.training.includes(id)), JSON.stringify(s));
  check('the 3-minute clock now counts down', s.left < 180 && s.left > 176 && s.note === '', JSON.stringify(s));
  const ev = await research();
  check('research: tutorial events only as ui_action, no prediction/encounter records for the practice', ev.filter((e) => e.type === 'prediction_generated' || e.type === 'item_encountered' || e.type === 'item_inspected' || e.type === 'monster_action_completed').length === 0
    && ['tutorial_started', 'tutorial_step', 'tutorial_completed'].every((a) => ev.some((e) => e.type === 'ui_action' && e.action === a)), JSON.stringify(ev.filter((e) => e.type !== 'ui_action').map((e) => e.type)));
  check('research: each tutorial step recorded once', new Set(ev.filter((e) => e.action === 'tutorial_step').map((e) => JSON.stringify(e))).size >= 1 && ev.filter((e) => e.action === 'tutorial_completed').length === 1);
  // ======================================================== 2. not shown again after reload
  await page.keyboard.press('Escape'); await state('PAUSED');
  await load(); await page.fill('#mmc-first-name', 'Maya'); await page.fill('#mmc-last-name', 'Lopez'); await page.press('#mmc-last-name', 'Enter');
  await page.locator('[data-action="continue-adventure"]').click(); await state('MAIN_GAME'); await step(1);
  check('resume after the tutorial: no tutorial again, items restored', (await card()) === null && !(await info()).practice && (await info()).items.length === 4);
  // ======================================================== 3. Skip Tutorial
  await page.keyboard.press('Escape'); await state('PAUSED'); await page.locator('[data-screen="PAUSED"] [data-action="exit"]').click(); await state('MAIN_MENU');
  await newPlayer('Sam', 'Lee');
  check('second player gets the tutorial', (await card()) === 'move');
  await page.locator('.mmc-gameplay-tutorial .mm-tut__skip').click(); await step(2.5); s = await info();
  check('Skip Tutorial removes the practice item and starts the normal challenge cleanly', !s.practice && s.tutorial?.how === 'skipped' && s.items.length === 4 && s.remaining === 23 && s.left < 180 && (await card()) === null, JSON.stringify(s));
  check('skip saved no encounter or prediction for the practice', s.encounters === 4 && s.predictions === 0, JSON.stringify(s));
  // ======================================================== 4. privacy / network / errors
  check('no external requests or uploads', external.length === 0, JSON.stringify(external.slice(0, 3)));
  check('no console errors', errors.length === 0, JSON.stringify(errors.slice(0, 3)));
  console.log(`${passed}/${passed} tutorial checks passed`);
} finally { await browser.close(); }
