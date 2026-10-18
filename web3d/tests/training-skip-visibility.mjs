// Regression test: the developer "DEV: SKIP TO CITY" control must never appear in the normal experience.
// It now requires a Vite dev build AND ?devSkip in the URL. Run with `npm run dev` (port 5173) active.
const { chromium } = await import(process.env.MMC_PLAYWRIGHT_MODULE ?? 'playwright');
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { completeTrainingForTest, skipGameplayTutorial } from './helpers/real-training.mjs';
const DEV = process.env.MMC_DEV_URL ?? 'http://127.0.0.1:5173';
const output = new URL('../../documentation/screenshots/training-skip/', import.meta.url); await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name + ' ' + detail); assert.ok(ok, `${name} ${detail}`); };
const state = (page, s) => page.waitForFunction((s) => document.querySelector('#ui').dataset.state === s, s);
const visibleSkips = (page) => page.evaluate(() => [...document.querySelectorAll('#ui button, #ui [role="tab"], #ui a')]
  .filter((b) => /skip/i.test(b.textContent ?? '') && b.getClientRects().length && !b.closest('[hidden]')).map((b) => b.textContent.trim()));
const shot = async (page, name) => { await page.evaluate(() => window.__mmc.game.renderAt(2)); await page.screenshot({ path: new URL(name + '.png', output).pathname }); };

async function open(page, query) {
  page.setDefaultTimeout(240000);
  await page.goto(`${DEV}/${query}`);
  await page.waitForFunction(() => window.__mmc && document.querySelector('#loading').hidden);
  await state(page, 'MAIN_MENU');
}
async function toTraining(page, name) {
  await page.locator('#mmc-first-name').fill(String(name).trim().split(/\s+/)[0]).then(()=>page.locator('#mmc-last-name').fill(String(name).trim().split(/\s+/).slice(1).join(' ')||'Tester')); await page.locator('#mmc-last-name').press('Enter');
  await state(page, 'TUTORIAL');
  check(`[${name}] no skip on Tutorial`, (await visibleSkips(page)).length === 0, JSON.stringify(await visibleSkips(page)));
  const t = page.locator('[data-screen="TUTORIAL"]'); for (let i = 0; i < 3; i++) await t.locator('[data-action="next"]').click({ noWaitAfter: true });
  await t.getByRole('button', { name: 'Finish', exact: true }).click({ noWaitAfter: true });
  await state(page, 'TRAINING');
}

try {
  // ------------------------------------------------------------------ normal `npm run dev` (no flag): student experience
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await open(page, '');
  check('no skip on Main Menu', (await visibleSkips(page)).length === 0);
  await toTraining(page, 'Skip Check');
  check('Training opens', (await page.locator('[data-screen="TRAINING"]').isVisible()));
  check('Training question displays (TRAIN MUNCH / LOOK AT THE CLUES! / Is it food?)', /LOOK AT THE CLUES!/i.test(await page.locator('[data-screen="TRAINING"] .mm-train__q').innerText()) && /Is it food\?/i.test(await page.locator('[data-screen="TRAINING"] .mm-train__ask').innerText()) && /TRAIN MUNCH/i.test(await page.locator('[data-screen="TRAINING"] .mm-train__title').innerText()));
  check('DEV skip absent from Training without ?devSkip', (await page.locator('[data-action="dev-skip-city"]').count()) === 0);
  check('no visible skip control anywhere in Training', (await visibleSkips(page)).length === 0, JSON.stringify(await visibleSkips(page)));
  check('skip callback not registered without the flag', await page.evaluate(() => typeof window.__mmcUI.state.developmentSkip === 'undefined'));
  await page.evaluate(() => document.querySelector('#ui').dispatchEvent(new CustomEvent('mmc:action', { detail: { action: 'dev-skip-city' } })));
  await page.waitForTimeout(300); check('forged skip action does nothing', (await page.evaluate(() => document.querySelector('#ui').dataset.state)) === 'TRAINING');
  await shot(page, '01_training_no_skip');
  // pause / settings / resume
  await page.keyboard.press('Escape'); await state(page, 'PAUSED');
  check('no skip on Pause', (await visibleSkips(page)).length === 0);
  await page.locator('[data-screen="PAUSED"] [data-action="settings"]').click({ noWaitAfter: true }); await state(page, 'SETTINGS');
  check('no skip on Settings', (await visibleSkips(page)).length === 0);
  await page.keyboard.press('Escape'); await state(page, 'PAUSED');
  await page.locator('[data-screen="PAUSED"] [data-action="resume"]').click({ noWaitAfter: true }); await state(page, 'TRAINING');
  check('pause/resume returns to Training without skip', (await page.locator('[data-action="dev-skip-city"]').count()) === 0 && (await visibleSkips(page)).length === 0);
  // classification controls as currently implemented (gameplay supplies items; here an isolated test item)
  const events = await page.evaluate(async () => {
    const ui = window.__mmcUI; const got = []; ui.onClassification = (e) => got.push(e);
    ui.setTraining({ item: { id: 'test-apple', displayName: 'Apple' }, progress: { completed: 0, total: 3, food: 0, nonFood: 0 }, instruction: 'Is this Food or Non-Food?' });
    document.querySelector('[data-screen="TRAINING"] [data-classify="food"]').click();
    document.querySelector('[data-screen="TRAINING"] [data-classify="non-food"]').click();
    await new Promise((r) => setTimeout(r, 200)); ui.onClassification = null; return got;
  });
  check('food/non-food controls emit classification events', events.length === 2 && events[0].choice === 'food' && events[1].choice === 'non-food', JSON.stringify(events));
  check('still no skip after training interaction', (await visibleSkips(page)).length === 0);
  // save / resume: reload and continue → Training checkpoint, still no skip
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('mmc.sessions.v1')));
  check('checkpoint saved as Training (not complete)', saved.sessions[0].checkpoint === 'TRAINING' && saved.sessions[0].trainingComplete === false);
  await open(page, ''); await page.locator('#mmc-first-name').fill('Skip').then(()=>page.locator('#mmc-last-name').fill('Check')); await page.locator('#mmc-last-name').press('Enter');
  await page.locator('[data-action="continue-adventure"]').click({ noWaitAfter: true }); await state(page, 'TRAINING');
  check('resumed Training has no skip', (await page.locator('[data-action="dev-skip-city"]').count()) === 0 && (await visibleSkips(page)).length === 0);
  // back to menu and into Training again (restart path)
  await page.locator('[data-screen="TRAINING"] [data-action="back-menu"]').click({ noWaitAfter: true }); await state(page, 'MAIN_MENU');
  check('Main Menu after Training has no skip', (await visibleSkips(page)).length === 0);
  await page.locator('#mmc-first-name').fill('Skip').then(()=>page.locator('#mmc-last-name').fill('Check')); await page.locator('#mmc-last-name').press('Enter');
  await page.locator('[data-action="continue-adventure"]').click({ noWaitAfter: true }); await state(page, 'TRAINING');
  check('re-entered Training has no skip', (await visibleSkips(page)).length === 0);
  // completion through the real Training UI → completion screen → main game
  await completeTrainingForTest(page);
  await state(page, 'TRAINING_COMPLETE');
  check('Training completion screen shows, no skip', (await visibleSkips(page)).length === 0 && /10 examples/.test(await page.locator('[data-screen="TRAINING_COMPLETE"]').innerText()));
  await shot(page, '02_training_complete');
  await page.locator('[data-action="begin-main-game"]').click({ noWaitAfter: true }); await state(page, 'MAIN_GAME'); await skipGameplayTutorial(page);
  check('navigation to the main game works', true);
  check('no skip in gameplay HUD', (await visibleSkips(page)).length === 0);
  await page.keyboard.press('Escape'); await state(page, 'PAUSED'); await page.locator('[data-screen="PAUSED"] [data-action="resume"]').click({ noWaitAfter: true }); await state(page, 'MAIN_GAME');
  check('pause/resume in gameplay works', true);
  await page.keyboard.press('KeyM'); await state(page, 'MAP'); check('no skip on full map', (await visibleSkips(page)).length === 0); await page.keyboard.press('Escape'); await state(page, 'MAIN_GAME');
  check('no page errors', errors.length === 0, JSON.stringify(errors));
  await page.close();

  // ------------------------------------------------------------------ explicit developer opt-in (?devSkip)
  const dev = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await open(dev, '?devSkip');
  check('[devSkip] not on Main Menu', (await visibleSkips(dev)).length === 0);
  await toTraining(dev, 'Dev Skip');
  check('[devSkip] DEV skip visible in Training only', await dev.locator('[data-screen="TRAINING"] [data-action="dev-skip-city"]').isVisible());
  await dev.keyboard.press('Escape'); await state(dev, 'PAUSED');
  check('[devSkip] not interactive behind Pause (Training layer inert, like every Training control)', await dev.evaluate(() => document.querySelector('[data-screen="TRAINING"]').inert === true));
  await dev.locator('[data-screen="PAUSED"] [data-action="resume"]').click({ noWaitAfter: true }); await state(dev, 'TRAINING');
  await shot(dev, '03_training_dev_skip_opt_in');
  const before = await dev.evaluate(() => localStorage.getItem('mmc.sessions.v1'));
  await dev.locator('[data-action="dev-skip-city"]').click({ noWaitAfter: true }); await state(dev, 'MAIN_GAME');
  check('[devSkip] legitimate dev skip still works and writes no save', (await dev.evaluate(() => localStorage.getItem('mmc.sessions.v1'))) === before && (await dev.evaluate(() => window.__mmcUI.session.trainingComplete)) === false);
  check('[devSkip] skip not shown outside Training', (await visibleSkips(dev)).length === 0);
  await dev.close();
} finally {
  console.log(JSON.stringify({ passed: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length }));
  await browser.close();
}
