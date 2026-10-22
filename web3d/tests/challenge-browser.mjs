// Browser checks for the 3-minute (180 s) (real elapsed time) challenge on the production build: real training through the UI, timer
// gating, scoring, replay, reload, time-out → results + "This Device's Leaderboard", Play Again, scale/visibility.
// Run against `npm run build && npm run preview` (port 4173) or set MMC_URL.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { completeTrainingForTest, skipGameplayTutorial } from './helpers/real-training.mjs';
const { chromium } = await import(process.env.MMC_PLAYWRIGHT_MODULE ?? 'playwright');
const URL_ = process.env.MMC_URL ?? 'http://127.0.0.1:4173';
const OUT = new URL('../../documentation/screenshots/challenge/', import.meta.url); await mkdir(OUT, { recursive: true });
const browser = await chromium.launch(process.env.MMC_CHROME_CHANNEL === 'none' ? {} : { channel: process.env.MMC_CHROME_CHANNEL ?? 'chrome' });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [], external = [];
page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text()); });
page.on('request', (r) => { if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== new URL(URL_).origin) external.push(r.url()); });
let passed = 0; const check = (name, ok, detail = '') => { if (!ok) { console.log('FAIL', name, detail); assert.fail(name); } passed++; console.log('PASS', name); };
const state = (s) => page.waitForFunction((s) => document.querySelector('#ui').dataset.state === s, s);
const step = async (sec, render = false) => { for (let l = sec; l > 1e-6; l -= 0.2) await page.evaluate(([c, r]) => { const g = window.__mmc.game; for (let t = 0; t < c - 1e-6; t += 1 / 30) g.step(g.time + 1 / 30, 1 / 30, r); }, [Math.min(0.2, l), render]); };
const shot = async (name) => { await page.evaluate(() => { const g = window.__mmc.game; g.step(g.time, 0.001, true); }); await page.screenshot({ path: new URL(name + '.png', OUT).pathname }); };
const load = async () => { await page.goto(URL_); await page.waitForFunction(() => window.__mmc && document.querySelector('#loading').hidden && window.__mmcItems); await page.evaluate(() => window.__mmc.game.renderer.setAnimationLoop(null)); };
const login = async () => { await page.fill('#mmc-first-name', 'Maya'); await page.fill('#mmc-last-name', "O'Neil"); await page.press('#mmc-last-name', 'Enter'); };
const hud = () => page.evaluate(() => ({ timer: document.querySelector('#mmc-timer .mm-pill__value').textContent, score: Number(document.querySelector('#mmc-score .mm-pill__value')?.textContent.replace(/,/g, '')), shown: !document.querySelector('.mm-hud').hidden,
  remaining: window.__mmcItems.challenge?.clock.remaining, level: document.querySelector('#mmc-timer').dataset.level }));
const nearestItem = () => page.evaluate(() => { const e = window.__mmcItems.encounters, p = window.__mmc.player.position; return e.slots.filter((s) => s.item && ['available', 'noticed', 'in-range'].includes(s.state)).sort((a, b) => a.position.distanceTo(p) - b.position.distanceTo(p))[0]?.index ?? -1; });
const goTo = async (i) => { await page.evaluate((i) => { const s = window.__mmcItems.encounters.slots[i], g = window.__mmc.grid; const p = g.nearestWalkable(s.position.x + 1.2, s.position.z, 0.35, 6) ?? s.position; window.__mmc.player.position.set(p.x, g.heightAt(p.x, p.z), p.z); }, i); await step(0.2); };
try {
  await load(); await login(); await state('TUTORIAL');
  const t = page.locator('[data-screen="TUTORIAL"]'); for (let i = 0; i < 3; i++) await t.locator('[data-action="next"]').click({ noWaitAfter: true });
  await t.getByRole('button', { name: 'Finish', exact: true }).click({ noWaitAfter: true }); await state('TRAINING');
  await page.waitForFunction(() => window.__mmcItems.training.currentItemId);
  const order = await page.evaluate(() => window.__mmcItems.training.firstPassItems);
  const truth = await page.evaluate(() => fetch('assets/items/ground_truth.json').then((r) => r.json()));
  const clearFood = ['apple', 'banana', 'carrot', 'strawberry', 'watermelon_slice', 'cheeseburger', 'pepperoni_pizza', 'chocolate_chip_cookie'], clearNon = ['teddy_bear', 'pencil', 'gray_rock', 'kitchen_sponge'];
  check('training: first pass is the whole 37-item training pool, balanced 18 food / 19 not food', order.length === 37 && new Set(order).size === 37 && order.filter((id) => truth.labels[id] === 'food').length === 18);
  check('training: all 12 clear originals are in the training pool', [...clearFood, ...clearNon].every((id) => order.includes(id)), order.join());
  check('training strategy recorded as pool-v3-timed (30-second lab)', await page.evaluate(() => window.__mmcItems.training.trainingRecord.selectionStrategy === 'pool-v3-timed' && window.__mmcItems.training.trainingRecord.timeLimitSeconds === 30));
  await completeTrainingForTest(page, { choose: (i) => (truth.labels[order[i]] === 'food' ? 'Digit1' : 'Digit2') });
  check('KNN trained on the 10 real student labels, K=3', await page.evaluate(() => { const d = window.__mmcItems.store.get(window.__mmcUI.session.id); return d.knn.k === 3 && d.knn.examples.length === 10; }));
  await page.locator('[data-action="begin-main-game"]').click(); await state('MAIN_GAME'); await skipGameplayTutorial(page); await step(0.1);
  let h = await hud();
  check('timer starts at 3:00 and score at 0', h.shown && h.timer === '3:00' && h.score === 0, JSON.stringify(h));
  await step(2); await page.waitForFunction(() => window.__mmcItems.encounters?.activeInstances === 4); await step(0.6);
  check('four active items, each with a "?" badge and light beacon', await page.evaluate(() => window.__mmcItems.encounters.slots.filter((s) => s.item).every((s) => s.item.badge.visible && s.item.beaconColumn.visible && s.item.root.getObjectByName('ItemBadge')) && window.__mmcItems.encounters.activeInstances === 4));
  check('items are ~3x larger (2.25–3.75 m) and Munch is 1.5× (≈2.18 m)', await page.evaluate(() => window.__mmcItems.encounters.slots.filter((s) => s.item).every((s) => s.item.displaySize >= 2.25 && s.item.displaySize <= 3.75) && window.__mmc.munch.scale === 1.5 && Math.abs(window.__mmc.munch.height - 2.175) < 1e-6));
  check('items spawn with 1.9 m clearance on routes', await page.evaluate(() => window.__mmcItems.encounters.activeItems.every((a) => window.__mmc.grid.isWalkable(a.position.x, a.position.z, 1.9))));
  check('gameplay pool: 23 challenge items this round, none of them a training item', await page.evaluate(() => { const e = window.__mmcItems.encounters, c = e.challengeItems, t = window.__mmcItems.training.trainingRecord.order; return c.length === 23 && c.every((id) => !t.includes(id)) && e.activeItems.every((a) => c.includes(a.itemId ?? a.id)); }));
  check('minimap shows 4 enlarged "?" markers with halos and one cyan target ring', await page.evaluate(() => { const g = [...document.querySelectorAll('.mmc-minimap .mmc-map-item')]; return g.length === 4 && g.every((x) => x.querySelector('.mmc-map-item__halo') && x.querySelector('circle:not(.mmc-map-item__halo):not(.mmc-map-item__ring)').getAttribute('r') === '3.9') && document.querySelectorAll('.mmc-minimap .mmc-map-item__ring').length === 1; }));
  await shot('hud-start');
  h = await hud(); const before = h.remaining;
  await step(5, false); h = await hud();
  check('timer counts down during normal play', Math.abs(before - 5 - h.remaining) < 0.05, `${before} → ${h.remaining}`);
  // ---- encounter: real elapsed time — the timer keeps running while Munch thinks, reacts and explains; only Pause freezes it
  await goTo(await nearestItem()); await page.keyboard.press('Space'); await step(0.3);
  const atInspect = (await hud()).remaining;
  check('Space starts the encounter', await page.evaluate(() => window.__mmcItems.encounters.interactionState === 'thinking'));
  await step(3); const atVis = (await hud()).remaining;
  check('timer keeps running during the KNN visualization (real elapsed time)', (await page.evaluate(() => window.__mmcItems.encounters.interactionState)) === 'visualizing' && Math.abs(atInspect - 3 - atVis) < 0.15, JSON.stringify([atInspect, atVis]));
  check('HUD does not say paused while Munch thinks', await page.evaluate(() => !/paused/i.test(document.querySelector('#mmc-timer .mm-timer__note').textContent)));
  await page.keyboard.press('Escape'); await state('PAUSED'); await step(4); check('timer frozen in the pause menu', (await hud()).remaining === atVis);
  await page.locator('[data-screen="PAUSED"] [data-action="resume"]').click(); await state('MAIN_GAME');
  await page.evaluate(() => { window.__verdicts = []; new MutationObserver(() => { const p = document.querySelector('.mm-verdict'); if (p && p.textContent.trim()) window.__verdicts.push({ text: p.textContent, icon: !!p.querySelector('svg.mm-icon') }); }).observe(document.body, { subtree: true, childList: true, characterData: true }); });
  await step(10); await shot('bubble-learning');
  for (let i = 0; i < 80 && (await page.evaluate(() => window.__mmcItems.encounters.interactionState)) !== 'explaining'; i++) await step(0.4);
  check('encounter reaches the explanation', await page.evaluate(() => window.__mmcItems.encounters.interactionState === 'explaining'));
  const rec = await page.evaluate(() => window.__mmcItems.store.get(window.__mmcUI.session.id).predictions[0]);
  const expected = rec.correct ? 100 : -50;
  check('points match Munch\'s real prediction vs the answer key', rec.correct === (rec.predictedLabel === (rec.groundTruthLabel === 'food' ? 'food' : 'non-food')) && (await hud()).score === expected, JSON.stringify({ c: rec.correct, s: (await hud()).score }));
  check(`animated ${expected > 0 ? '+100' : '−50'} shown with an icon and a word`, await page.evaluate((e) => window.__verdicts.some((p) => p.text.includes(e > 0 ? '+100' : '-50') && /Correct!|Wrong!/.test(p.text) && p.icon), expected));
  await shot('points-pop');
  const atExplain = (await hud()).remaining; await step(1); check('timer keeps running during the explanation', (await hud()).remaining < atExplain - 0.9);
  await page.keyboard.press('KeyR'); await step(0.3); check('replay running', await page.evaluate(() => window.__mmcItems.encounters.isReplaying));
  for (let i = 0; i < 120 && (await page.evaluate(() => window.__mmcItems.encounters.isReplaying)); i++) await step(0.25);   // the full title-card replay (≈20 s)
  check('replay adds no points and no prediction', (await hud()).score === expected && (await page.evaluate(() => window.__mmcItems.store.get(window.__mmcUI.session.id).predictions.length)) === 1);
  // phase 3: Space opens the required clue explanation; Continue unlocks after 3 s
  await page.keyboard.press('Space'); await step(3.3); await page.keyboard.press('Space'); await step(0.3);
  const atIdle = (await hud()).remaining;
  check('timer keeps counting after the encounter', await page.evaluate(() => window.__mmcItems.encounters.interactionState === 'idle') && (await step(1, false), (await hud()).remaining < atIdle - 0.9));
  // ---- reload: same remaining time (within the 1 s save cadence), same score, same items
  await step(1.2, false); await page.keyboard.press('Escape'); await state('PAUSED');   // pause flushes the clock to storage
  const saved = await page.evaluate(() => ({ r: window.__mmcItems.challenge.clock.remaining, items: window.__mmcItems.encounters.activeItems.map((a) => a.itemId + '@' + a.position.x.toFixed(2)).sort() }));
  await load(); await login(); await page.locator('[data-action="continue-adventure"]').click(); await state('MAIN_GAME'); await step(0.1);
  h = await hud();
  check('reload restores remaining time (not reset) and score (not duplicated)', Math.abs(h.remaining - saved.r) < 0.15 && h.score === expected, `${saved.r} vs ${h.remaining}, score ${h.score}`);
  await page.waitForFunction(() => window.__mmcItems.encounters.activeItems.length >= 3); await step(0.2);
  check('reload restores the same active items', JSON.stringify(await page.evaluate(() => window.__mmcItems.encounters.activeItems.map((a) => a.itemId + '@' + a.position.x.toFixed(2)).sort())) === JSON.stringify(saved.items));
  // ---- warnings and time-out
  const left = h.remaining; await step(Math.max(0, left - 29.5), false); h = await hud();
  check('subtle warning at 30 s', h.level === 'soft' && await page.evaluate(() => /30 seconds left/.test(document.querySelector('#mmc-timer-live').textContent)), JSON.stringify(h));
  await step(20, false); h = await hud(); check('clear warning at 10 s (red chip + toast)', h.level === 'urgent' && await page.evaluate(() => /10 seconds left/.test(document.querySelector('.mmc-toast-stack').textContent)), JSON.stringify(h));
  await shot('timer-urgent');
  await step(10.5, false); await state('RESULTS'); await step(0.1); await page.waitForTimeout(2600);   // score count-up animation
  const res = await page.evaluate(() => { const el = document.querySelector('[data-screen="RESULTS"]'); return { text: el.innerText, rows: [...el.querySelectorAll('.mm-lb__row')].map((r) => ({ you: r.classList.contains('is-you'), text: r.textContent })), again: !!el.querySelector('[data-action="play-again"]:not([hidden])'), reason: el.querySelector('.mm-screen').dataset.reason, score: el.querySelector('.mm-results__points').textContent.replace(/,/g, ''), stars: !!el.querySelector('.mmc-stars:not([hidden]), .mm-stars') }; });
  check('time-out shows results: Time\'s Up, final score, correct/wrong/items, leaderboard, Play Again', res.reason === 'time' && /TIME'S UP!/i.test(res.text) && res.score === String(expected) && /Correct/i.test(res.text) && /Wrong/i.test(res.text) && /Items/i.test(res.text) && res.again && /THIS DEVICE'S LEADERBOARD/i.test(res.text) && !res.stars, JSON.stringify(res).slice(0, 400));
  check('leaderboard has exactly this result, highlighted as You, under the name the player entered (this device only)', res.rows.length === 1 && res.rows[0].you && /Maya O'Neil/.test(res.rows[0].text) && /YOU/.test(res.rows[0].text), JSON.stringify(res.rows));
  check('movement stopped and HUD timer hidden after the challenge', await page.evaluate(() => document.querySelector('.mm-hud').hidden && !window.__mmc.game.isGameplayEnabled));
  const finalData = await page.evaluate(() => window.__mmcItems.store.get(window.__mmcUI.session.id));
  check('challenge saved as ended by time with 180 s used; unfinished encounters not counted', finalData.challenge.endReason === 'time' && finalData.challenge.activeSeconds === 180 && finalData.predictions.length === 1);
  await shot('results-desktop'); await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(150); await shot('results-mobile');
  check('results fit the phone width (no horizontal scroll)', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.setViewportSize({ width: 1280, height: 800 });
  // ---- reload results: no duplicate leaderboard entry; Play Again
  await load(); await login(); await page.locator('[data-action="continue-adventure"]').click(); await state('RESULTS');
  check('reload does not duplicate the leaderboard entry', await page.evaluate(() => JSON.parse(localStorage.getItem('mmc.leaderboard.v1')).entries.length === 1 && document.querySelectorAll('[data-screen="RESULTS"] .mm-lb__row').length === 1));
  await page.locator('[data-screen="RESULTS"] [data-action="play-again"]').click(); await state('MAIN_GAME'); await step(2.5);
  await page.waitForFunction(() => window.__mmcItems.encounters?.activeInstances === 4); h = await hud();
  check('Play Again: fresh 180-second challenge, score 0, same trained model, previous round kept', h.remaining > 176 && h.remaining <= 180 ? h.score === 0 && await page.evaluate(() => { const d = window.__mmcItems.store.get(window.__mmcUI.session.id); return d.round === 1 && d.pastRounds.length === 1 && d.pastRounds[0].predictions.length === 1 && d.knn.examples.length === 10; }) : false, JSON.stringify(h));
  await page.keyboard.press('Escape'); await state('PAUSED'); await page.locator('[data-screen="PAUSED"] [data-action="back-menu"]').click().catch(() => {}); await state('MAIN_MENU').catch(() => {});
  if ((await page.evaluate(() => document.querySelector('#ui').dataset.state)) === 'MAIN_MENU') {
    await page.locator('[data-screen="MAIN_MENU"] [data-action="leaderboard"]').click(); await state('LEADERBOARD');
    check('menu leaderboard: "This Device\'s Leaderboard", local only, shows the entered name', await page.evaluate(() => { const el = document.querySelector('[data-screen="LEADERBOARD"]'); return /THIS DEVICE'S LEADERBOARD/i.test(el.textContent) && /this device only/i.test(el.textContent) && el.querySelectorAll('.mm-lb__row').length === 1 && /Maya O'Neil/.test(el.textContent); }));
    await shot('menu-leaderboard');
  }
  const storage = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
  check('this device\'s leaderboard stores the entered name (Oct 2026); research journal, item store and the global queue contain no names', /Maya O'Neil|Maya O\\u0027Neil/.test(storage['mmc.leaderboard.v1']) && Object.entries(storage).filter(([k]) => k !== 'mmc.sessions.v1' && k !== 'mmc.leaderboard.v1').every(([, v]) => !/Maya|O'Neil|O\\u0027Neil/.test(v)));
  check('no external requests or uploads', external.length === 0, JSON.stringify(external.slice(0, 3)));
  check('no console errors', errors.length === 0, JSON.stringify(errors.slice(0, 3)));
  console.log(`${passed}/${passed} challenge checks passed`);
} finally { await browser.close(); }
