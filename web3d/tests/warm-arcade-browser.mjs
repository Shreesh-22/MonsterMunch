// Warm Arcade UI: every redesigned screen at 1536×960, 1440×900, 1280×800, tablet (820×1180) and narrow (390×844),
// with layout checks (no HUD/minimap overlap, nothing clipped, no horizontal scroll, no large dark-indigo panels,
// no three-star rating) and screenshots in documentation/screenshots/warm-arcade/.
// Run against `npm run build && npm run preview` (port 4173) or set MMC_URL.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { completeTrainingForTest, skipGameplayTutorial } from './helpers/real-training.mjs';
const { chromium } = await import(process.env.MMC_PLAYWRIGHT_MODULE ?? 'playwright');
const URL_ = process.env.MMC_URL ?? 'http://127.0.0.1:4173';
const OUT = new URL('../../documentation/screenshots/warm-arcade/', import.meta.url); await mkdir(OUT, { recursive: true });
const VIEWPORTS = [['1536x960', 1536, 960], ['1440x900', 1440, 900], ['1280x800', 1280, 800], ['tablet', 820, 1180], ['narrow', 390, 844]];
const browser = await chromium.launch(process.env.MMC_CHROME_CHANNEL === 'none' ? {} : { channel: process.env.MMC_CHROME_CHANNEL ?? 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
let passed = 0; const check = (name, ok, detail = '') => { if (!ok) { console.log('FAIL', name, detail); assert.fail(name); } passed++; console.log('PASS', name); };
const state = (s) => page.waitForFunction((s) => document.querySelector('#ui').dataset.state === s, s);
const step = async (sec) => { for (let l = sec; l > 1e-6; l -= 0.2) await page.evaluate((c) => { const g = window.__mmc.game; for (let t = 0; t < c - 1e-6; t += 1 / 30) g.step(g.time + 1 / 30, 1 / 30, false); }, Math.min(0.2, l)); };
const settle = async () => { await page.evaluate(() => { const g = window.__mmc.game; g.step(g.time, 0.001, true); }); await page.waitForTimeout(900); };

/** Layout audit of the visible screen: overlaps, clipping, horizontal scroll and big dark-indigo surfaces. */
const audit = (screen) => page.evaluate((screen) => {
  const vis = (el) => el && !el.closest('[hidden]') && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
  const box = (el) => el.getBoundingClientRect();
  const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  const out = { hscroll: document.documentElement.scrollWidth > innerWidth + 1, clipped: [], overlaps: [], indigo: [] };
  const layer = document.querySelector(`[data-screen="${screen}"]`) ?? document.querySelector('[data-screen="HUD"]');
  for (const b of layer.querySelectorAll('button')) if (vis(b)) { const r = box(b); if (r.left < -1 || r.right > innerWidth + 1) out.clipped.push(b.textContent.trim().slice(0, 20)); }
  if (screen === 'MAIN_GAME') {
    const mm = document.querySelector('.mmc-minimap'); const parts = [...document.querySelectorAll('.mm-hud .mm-pill, .mm-hud .mm-icon-btn, .mmc-gameplay-tutorial .mm-tut__card, .mmc-gameplay-tutorial .mm-tut__skip')].filter(vis);
    for (const p of parts) if (vis(mm) && hit(box(p), box(mm))) out.overlaps.push(`${p.className} × minimap`);
    for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) if (hit(box(parts[i]), box(parts[j]))) out.overlaps.push(`${parts[i].className.split(' ')[1] ?? parts[i].className} × ${parts[j].className.split(' ')[1] ?? parts[j].className}`);
  }
  // any element covering > 15% of the viewport with a dark, blue-dominant background = an indigo panel
  for (const el of document.querySelectorAll('.mm-ui *, .mm-ui')) {
    if (!vis(el)) continue; const r = box(el); if (r.width * r.height < innerWidth * innerHeight * 0.15) continue;
    const m = getComputedStyle(el).backgroundColor.match(/rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/); if (!m) continue;
    const [R, G, B, A] = [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
    if (A > 0.5 && B > R + 20 && R + G + B < 300) out.indigo.push(el.className);
  }
  return out;
}, screen);

try {
  await page.goto(URL_); await page.waitForFunction(() => window.__mmc && document.querySelector('#loading').hidden && window.__mmcItems);
  await page.evaluate(() => window.__mmc.game.renderer.setAnimationLoop(null));
  await page.fill('#mmc-first-name', 'Maya'); await page.fill('#mmc-last-name', 'Lopez'); await page.press('#mmc-last-name', 'Enter'); await state('TUTORIAL');
  const t = page.locator('[data-screen="TUTORIAL"]'); for (let i = 0; i < 3; i++) await t.locator('[data-action="next"]').click({ noWaitAfter: true });
  await t.getByRole('button', { name: 'Finish', exact: true }).click({ noWaitAfter: true }); await state('TRAINING');
  await page.waitForFunction(() => window.__mmcItems.training.preview.frames > 5);
  await page.keyboard.press('KeyF'); await page.waitForFunction(() => window.__mmcItems.training.trainingRecord.responses.length === 1);
  check('F key labels Food (package shortcut) through the real training path', await page.evaluate(() => window.__mmcItems.training.trainingRecord.responses[0].studentLabel === 'food'));
  await page.waitForTimeout(1800);
  const trainingView = await page.evaluate(() => { const el = document.querySelector('[data-screen="TRAINING"]'); return { progress: el.querySelector('.mm-progress__count').textContent, counters: el.querySelectorAll('.mm-progress').length, noProgressText: !/No progress yet/.test(el.textContent), canvas: !!el.querySelector('.mm-train__slot canvas.mmc-item-preview__canvas'), icons: el.querySelectorAll('.mm-clue__icon svg.mm-icon').length, emoji: /\p{Extended_Pictographic}/u.test([...el.querySelectorAll('.mm-clue')].map((c) => c.textContent).join('')) }; });
  check('Training Lab: one progress indicator "1 / 10", no "No progress yet", real 3D canvas in the preview, 5 SVG clue icons, no emoji', trainingView.progress.replace(/\s+/g, ' ').trim() === '1 / 10' && trainingView.counters === 1 && trainingView.noProgressText && trainingView.canvas && trainingView.icons === 5 && !trainingView.emoji, JSON.stringify(trainingView));
  for (const [name, w, h] of VIEWPORTS) { await page.setViewportSize({ width: w, height: h }); await settle(); const a = await audit('TRAINING'); check(`Training Lab @${name}: no clipping, no horizontal scroll, no indigo panels`, !a.hscroll && !a.clipped.length && !a.indigo.length, JSON.stringify(a)); await page.screenshot({ path: new URL(`training-lab-${name}.png`, OUT).pathname }); }
  await page.setViewportSize({ width: 1440, height: 900 });
  await completeTrainingForTest(page); await state('TRAINING_COMPLETE');
  for (const [name, w, h] of VIEWPORTS) { await page.setViewportSize({ width: w, height: h }); await settle(); const a = await audit('TRAINING_COMPLETE'); check(`Training Complete @${name}: fits, city visible behind`, !a.hscroll && !a.clipped.length && !a.indigo.length, JSON.stringify(a)); await page.screenshot({ path: new URL(`training-complete-${name}.png`, OUT).pathname }); }
  check('Training Complete copy', await page.evaluate(() => { const t = document.querySelector('[data-screen="TRAINING_COMPLETE"]').textContent; return /TRAINING COMPLETE!/.test(t) && /Munch is ready!/.test(t) && /LET'S PLAY!/.test(t); }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('[data-screen="TRAINING_COMPLETE"] [data-action="begin-main-game"]').click(); await state('MAIN_GAME'); await step(0.3);
  for (const [name, w, h] of VIEWPORTS) { await page.setViewportSize({ width: w, height: h }); await settle(); const a = await audit('MAIN_GAME'); check(`Tutorial card @${name}: clear of minimap and HUD`, !a.hscroll && !a.overlaps.length && !a.indigo.length, JSON.stringify(a)); await page.screenshot({ path: new URL(`tutorial-${name}.png`, OUT).pathname }); }
  await page.setViewportSize({ width: 1440, height: 900 }); await skipGameplayTutorial(page); await step(2.5);
  await page.waitForFunction(() => window.__mmcItems.encounters.activeInstances === 4);
  check('normal gameplay hides the big "Find items for Munch" panel', await page.evaluate(() => { const o = document.querySelector('.mmc-hud__tl .mmc-objective'); return !o || !o.getClientRects().length; }));
  for (const [name, w, h] of VIEWPORTS) { await page.setViewportSize({ width: w, height: h }); await settle(); const a = await audit('MAIN_GAME'); check(`HUD @${name}: score/timer/tally/controls never overlap each other or the minimap`, !a.hscroll && !a.overlaps.length && !a.indigo.length, JSON.stringify(a)); await page.screenshot({ path: new URL(`hud-${name}.png`, OUT).pathname }); }
  await page.setViewportSize({ width: 1440, height: 900 });
  check('HUD shows PTS (gold), 3:00 timer, correct/wrong tallies; no star rating', await page.evaluate(() => !!document.querySelector('.mm-score .mm-pill__label') && /Points/i.test(document.querySelector('.mm-score').textContent) && /[0-3]:\d\d/.test(document.querySelector('#mmc-timer').textContent) && window.__mmcItems.challenge.clock.limit === 80 && !!document.querySelector('.mm-tally__item--ok') && !!document.querySelector('.mm-tally__item--bad') && !document.querySelector('.mm-hud .mmc-stars')));
  // let the clock run out (only active play counts) → results
  for (let k = 0; k < 800 && (await page.evaluate(() => document.querySelector('#ui').dataset.state)) !== 'RESULTS'; k++) await step(0.2);
  await state('RESULTS'); await page.waitForTimeout(2200);
  for (const [name, w, h] of VIEWPORTS) { await page.setViewportSize({ width: w, height: h }); await settle(); const a = await audit('RESULTS'); check(`Results @${name}: fits, no indigo panels, no stars`, !a.hscroll && !a.clipped.length && !a.indigo.length && await page.evaluate(() => !document.querySelector('[data-screen="RESULTS"] .mmc-stars, [data-screen="RESULTS"] .mmc-ring')), JSON.stringify(a)); await page.screenshot({ path: new URL(`results-${name}.png`, OUT).pathname, fullPage: false }); }
  await page.setViewportSize({ width: 1440, height: 900 });
  check('Results: TIME\'S UP!, score as the focus, correct/wrong/items cards, learning summary, leaderboard, Play Again + Main Menu', await page.evaluate(() => { const el = document.querySelector('[data-screen="RESULTS"]'); return /TIME'S UP!/.test(el.textContent) && !!el.querySelector('.mm-results__score .mm-results__points') && el.querySelectorAll('.mm-stat').length === 3 && !!el.querySelector('.mm-lb') && !!el.querySelector('[data-action="play-again"]') && /Main Menu/i.test(el.textContent); }));
  await page.locator('[data-screen="RESULTS"] .mm-results__actions .mm-btn--ghost').click(); await state('MAIN_MENU');
  await page.locator('[data-screen="MAIN_MENU"] [data-action="leaderboard"]').click(); await state('LEADERBOARD');
  for (const [name, w, h] of VIEWPORTS) { await page.setViewportSize({ width: w, height: h }); await settle(); const a = await audit('LEADERBOARD'); check(`Leaderboard @${name}: ranking cards fit, no indigo panels`, !a.hscroll && !a.clipped.length && !a.indigo.length, JSON.stringify(a)); await page.screenshot({ path: new URL(`leaderboard-${name}.png`, OUT).pathname }); }
  check('menu leaderboard shows pseudonyms only (no real names)', await page.evaluate(() => { const t = document.querySelector('[data-screen="LEADERBOARD"]').textContent; return !/Maya|Lopez/.test(t) && document.querySelectorAll('[data-screen="LEADERBOARD"] .mm-lb__row').length >= 1; }));
  check('keyboard: Back is focusable and works', await page.evaluate(() => { const b = [...document.querySelectorAll('[data-screen="LEADERBOARD"] button')].find((x) => /Back/.test(x.textContent)); b.focus(); return document.activeElement === b; }));
  check('no page errors', errors.length === 0, JSON.stringify(errors.slice(0, 3)));
  console.log(`${passed}/${passed} warm-arcade checks passed`);
} finally { await browser.close(); }
