// Timed (20-second) Training Lab on the production build: countdown, unlimited answers, repeats, pause / hidden tab,
// refresh, expiry, the 0-answer retry, and the hand-off to the main game. Local only: research uploads are not
// configured in this build and no request leaves the page.
// Run against `npm run build && npm run preview` (port 4173) or set MMC_URL. Screenshots: documentation/screenshots/timed-training/
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const { chromium } = await import(process.env.MMC_PLAYWRIGHT_MODULE ?? 'playwright');
const URL_ = process.env.MMC_URL ?? 'http://127.0.0.1:4173';
const OUT = new URL('../../documentation/screenshots/timed-training/', import.meta.url); await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ channel: process.env.MMC_CHROME_CHANNEL === 'none' ? undefined : 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
let passed = 0; const check = (name, ok, details) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); assert.ok(ok, name + ' ' + (details ?? '')); passed++; };
const outside = []; await context.route('**/*', (route) => { const u = route.request().url(); if (/^https?:/.test(u) && new URL(u).origin !== new URL(URL_).origin) { outside.push(u); return route.abort(); } return route.continue(); });

const page = await context.newPage(); page.setDefaultTimeout(120000);
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
const state = (s) => page.waitForFunction((s) => document.querySelector('#ui').dataset.state === s, s);
const T = () => page.evaluate(() => { const t = window.__mmcItems.training, r = t.trainingRecord, el = document.querySelector('.mm-train__timer');
  return { left: t.timeLeft, running: t.timerRunning, n: r?.responses.length ?? 0, order: r?.order.length ?? 0, current: t.currentItemId, shown: el && !el.hidden ? el.textContent.replace(/\s+/g, ' ').trim() : null,
    warn: !!el?.classList.contains('is-warn'), danger: !!el?.classList.contains('is-danger'), count: document.querySelector('[data-screen="TRAINING"] .mm-progress__count')?.textContent.replace(/\s+/g, ' ').trim(),
    disabled: !!document.querySelector('[data-screen="TRAINING"] [data-classify]')?.disabled, completed: !!r?.completed, screen: document.querySelector('#ui').dataset.state }; });
const setActive = (s) => page.evaluate((s) => { window.__mmcItems.training.active = s; }, s);
async function answer(key = 'Digit1') {
  const n0 = (await T()).n;
  await page.waitForFunction(() => window.__mmcItems.training.currentItemId && !document.querySelector('[data-screen="TRAINING"] [data-classify]').disabled);
  for (let i = 0; i < 10; i++) {
    await page.waitForFunction(()=>performance.now()-window.__mmcItems.training.shownPerf>=300);
    await page.keyboard.press(key);
    for (let w = 0; w < 40; w++) { const n = await page.evaluate(() => window.__mmcItems.training.trainingRecord.responses.length); if (n > n0) { if (n !== n0 + 1) throw new Error('one press recorded ' + (n - n0) + ' answers'); return; } await page.waitForTimeout(50); }
  }
  throw new Error('answer not recorded ' + JSON.stringify(await T()) + ' ' + JSON.stringify(await page.evaluate(() => ({ busy: window.__mmcItems.training.busy, exp: window.__mmcItems.training.expired, wf: window.__mmcItems.training.waitingForFirst, active: window.__mmcItems.training.active, cur: document.querySelector('#ui').dataset.state, item: window.__mmcUI.training?.item?.id }))));
}
async function enter(first, last, cont = false) {
  await page.goto(URL_); await page.waitForFunction(() => window.__mmc && window.__mmcItems && document.querySelector('#loading').hidden);
  await page.fill('#mmc-first-name', first); await page.fill('#mmc-last-name', last); await page.press('#mmc-last-name', 'Enter');
  if (cont) { await page.locator('[data-action="continue-adventure"]').click(); await state('TRAINING'); return; }
  await state('TUTORIAL'); const t = page.locator('[data-screen="TUTORIAL"]'); for (let i = 0; i < 3; i++) await t.locator('[data-action="next"]').click(); await t.getByRole('button', { name: 'Finish', exact: true }).click();
  await state('TRAINING');
}

// ============================================================ 1. starts at 20 s when the first item appears
await enter('Tia', 'Reyes');
await page.waitForFunction(() => window.__mmcItems.training.currentItemId);
let s = await T();
check('timer starts at 20 s, shown at the top of the Training Lab', s.left !== null && s.left > 17 && /Time left\s*(20|19|18)s/i.test(s.shown ?? ''), JSON.stringify(s));
check('counter shows "Examples trained: 0"', /Examples trained: 0/i.test(s.count ?? ''), JSON.stringify(s));
await page.screenshot({ path: new URL('start.png', OUT).pathname });

// ============================================================ 2. more than 10 answers (repeats), one continuous clock
const t0 = (await T()).left;
for (let i = 0; i < 13; i++) { if (i % 4 === 0) await setActive(Math.min(5, (await page.evaluate(() => window.__mmcItems.training.active)))); await answer(i % 2 ? 'Digit2' : 'Digit1'); }
s = await T();
check('students can classify more than 10 items (13 recorded, plan grows with each item shown)', s.n === 13 && s.order === 14 && !s.completed, JSON.stringify(s));
check('counter reads "Examples trained: 13"; the next item is shown at once', /Examples trained: 13/i.test(s.count ?? '') && !!s.current, JSON.stringify(s));
const rec = await page.evaluate(() => { const r = window.__mmcItems.training.trainingRecord; return { orders: r.responses.map((x) => x.order), attempts: r.responses.map((x) => x.attempt), ids: r.responses.map((x) => x.itemId), base: r.baseCount }; });
check('every answer saved in presentation order; 13 different items (no repeats while the 37-item pool lasts)', rec.orders.join() === [...Array(13).keys()].join() && rec.attempts.every((a) => a === 1) && new Set(rec.ids).size === 13 && rec.base === 37, JSON.stringify(rec));
check('the clock never restarted per item', (await T()).left < 20, JSON.stringify(await T()));

// double click guard: two presses in a row record one answer
const before = (await T()).n; await page.waitForTimeout(300);
await page.evaluate(() => { const b = document.querySelector('[data-screen="TRAINING"] [data-classify="food"]'); b.click(); b.click(); setTimeout(() => b.click(), 120); }); await page.waitForTimeout(600);
check('a rapid double (and triple) click records only one answer', (await T()).n === before + 1, JSON.stringify(await T()));

// ============================================================ 5. refresh keeps answers and time left
await setActive(Math.max(12, await page.evaluate(() => window.__mmcItems.store.get(window.__mmcUI.session.id).training.activeSeconds ?? 0) + 1)); await page.waitForTimeout(1500);   // saved about once a second
const beforeReload = await T(); const savedActive = await page.evaluate(() => window.__mmcItems.store.get(window.__mmcUI.session.id).training.activeSeconds);
await enter('Tia', 'Reyes', true); await page.waitForFunction(() => window.__mmcItems.training.currentItemId);
s = await T();
check('refresh does not reset to 20 s: the saved time is kept (saved time only ever goes up)', savedActive >= 12 && s.left <= 20 - savedActive + 0.05 && s.left > 3, JSON.stringify({ savedActive, s }));
check('refresh keeps every answer and continues with the next item', s.n === beforeReload.n && s.order === beforeReload.n + 1, JSON.stringify({ before: beforeReload, s }));

// ============================================================ 3. colours at 10 s and 5 s
await setActive(10.5); for (let w = 0; w < 80 && !/Time left\s*(10|9)s/i.test((await T()).shown ?? ''); w++) await page.waitForTimeout(100); s = await T();
check('≤ 10 s: timer turns orange', s.warn && !s.danger && /Time left\s*(10|9)s/i.test(s.shown), JSON.stringify(s));
await page.screenshot({ path: new URL('orange.png', OUT).pathname });
await setActive(15.5); for (let w = 0; w < 80 && !/Time left\s*[1-5]s/i.test((await T()).shown ?? ''); w++) await page.waitForTimeout(100); s = await T();
check('≤ 5 s: timer turns red', s.danger && !s.warn, JSON.stringify(s));
await page.screenshot({ path: new URL('red.png', OUT).pathname });
await setActive(10); await page.waitForTimeout(250);

// ============================================================ 4. pause and hidden tab stop the clock
await page.keyboard.press('Escape'); await state('PAUSED');
const p0 = (await page.evaluate(() => window.__mmcItems.training.active)); await page.waitForTimeout(1500);
check('pause stops the training clock', Math.abs((await page.evaluate(() => window.__mmcItems.training.active)) - p0) < 0.01 && !(await T()).running);
await page.locator('[data-screen="PAUSED"] [data-action="resume"]').click(); await state('TRAINING'); await page.waitForTimeout(1200);
check('resume continues from the same time (counts again)', (await page.evaluate(() => window.__mmcItems.training.active)) > p0 + 0.5);
await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
const h0 = await page.evaluate(() => window.__mmcItems.training.active); await page.waitForTimeout(1200);
check('a hidden tab stops the clock', Math.abs((await page.evaluate(() => window.__mmcItems.training.active)) - h0) < 0.01);
await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });

// ============================================================ 6. time runs out → no more answers → model from every answer
const nFinal = (await T()).n;
await setActive(20); for (let w = 0; w < 100; w++) { const x = await T(); if (x.disabled || x.screen === 'TRAINING_COMPLETE') break; await page.waitForTimeout(100); }
s = await T();
check('at 0 the buttons lock and no further answers are accepted', s.left === 0 && (s.disabled || s.screen === 'TRAINING_COMPLETE'), JSON.stringify(s));
await state('TRAINING_COMPLETE');
const done = await page.evaluate(() => { const d = window.__mmcItems.store.get(window.__mmcUI.session.id), t = d.training; return { n: t.responses.length, completed: t.completed, end: t.endReason, active: t.activeSeconds, examples: d.knn.examples.length, distinct: new Set(t.responses.map((r) => r.itemId)).size, labels: d.knn.examples.every((e) => { const mine = t.responses.filter((r) => r.itemId === e.itemId); return mine[mine.length - 1].studentLabel === e.studentLabel; }), k: d.knn.k }; });
check('timer ends at zero (never negative); training completed by time', done.completed && done.end === 'time' && done.active === 20 && (await T()).left === 0, JSON.stringify(done));
check('KNN built from every answered item (latest label per item), K = 3', done.n === nFinal && done.examples === done.distinct && done.labels && done.k === 3, JSON.stringify(done));
await page.screenshot({ path: new URL('complete.png', OUT).pathname });
const events = await page.evaluate(() => { const j = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k === 'mmc.research.v1:' + window.__mmcUI.session.id))); return j.events.filter((e) => /^training_/.test(e.type)).map((e) => [e.type, e.metadata]); });
const lab = events.filter((e) => e[0] === 'training_label_submitted'), comp = events.find((e) => e[0] === 'training_completed');
check('research journal: one label event per answer (with attempt / repeat), completion with counts and end reason', lab.length === done.n && lab.every((e, i) => e[1].order === i && e[1].attempt >= 1) && comp?.[1].count === done.n && comp?.[1].endReason === 'time' && comp?.[1].timeLimitSeconds === 20, JSON.stringify({ lab: lab.length, comp }));

// existing gameplay continues
await page.locator('[data-screen="TRAINING_COMPLETE"] [data-action="begin-main-game"]').click(); await state('MAIN_GAME');
check('the main game starts as before (5:00 challenge)', await page.evaluate(() => window.__mmcItems.challenge.clock.remaining === 300));

// ============================================================ 7. zero answers: safe retry, no model
await enter('Zed', 'Quinn'); await page.waitForFunction(() => window.__mmcItems.training.currentItemId);
await setActive(20); for (let w = 0; w < 100; w++) { const x = await T(); if (x.left === 20 && !x.running) break; await page.waitForTimeout(100); }
s = await T();
check('0 answers at time-up: no model, stays in the lab with a fresh 20 s that waits for the first answer', s.screen === 'TRAINING' && s.n === 0 && s.left === 20 && !s.running && !s.completed && !(await page.evaluate(() => window.__mmcItems.store.get(window.__mmcUI.session.id).knn)), JSON.stringify(s));
check('a clear message explains the retry', await page.evaluate(() => /needs at least one example/i.test(document.body.textContent)));
await page.screenshot({ path: new URL('zero-retry.png', OUT).pathname });
await answer('Digit2'); await page.waitForTimeout(600);
s = await T(); check('the retry clock starts with the first answer', s.n === 1 && s.running && s.left < 20, JSON.stringify(s));

check('no request left the page (research uploads not configured here)', outside.length === 0, JSON.stringify(outside.slice(0, 3)));
check('no page errors', errors.length === 0, JSON.stringify(errors));
await browser.close();
console.log(`Timed training browser: ${passed} checks passed.`);
