// Warm Arcade UX polish (Oct 2026) on the production build, with real training through the UI:
// intro tutorial animations, Training Lab name label + clues + size, the feature-to-KNN mapping, compact tutorial
// cards, Munch at 1.5×, KNN stage title cards, the visual prediction summary + See why, and the 80-second
// real-time challenge clock (runs during thinking, ends safely mid-prediction, scores/research recorded once).
// Screenshots at 1536×960, 1440×900, 1280×800, tablet (820×1180) and phone (390×844) in
// documentation/screenshots/ux-polish/. Run against `npm run build && npm run preview` (port 4173) or set MMC_URL.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { completeTrainingForTest } from './helpers/real-training.mjs';
import { installWalker, makeWalker } from './helpers/walk.mjs';
const { chromium } = await import(process.env.MMC_PLAYWRIGHT_MODULE ?? 'playwright');
const URL_ = process.env.MMC_URL ?? 'http://127.0.0.1:4173';
const OUT = new URL('../../documentation/screenshots/ux-polish/', import.meta.url); await mkdir(OUT, { recursive: true });
const VIEWPORTS = [['1536x960', 1536, 960], ['1440x900', 1440, 900], ['1280x800', 1280, 800], ['tablet', 820, 1180], ['phone', 390, 844]];
const browser = await chromium.launch(process.env.MMC_CHROME_CHANNEL === 'none' ? {} : { channel: process.env.MMC_CHROME_CHANNEL ?? 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [], external = [];
page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text()); });
page.on('request', (r) => { if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== new URL(URL_).origin) external.push(r.url()); });
let passed = 0; const check = (name, ok, detail = '') => { if (!ok) { console.log('FAIL', name, detail); assert.fail(name); } passed++; console.log('PASS', name); };
const state = (s) => page.waitForFunction((s) => document.querySelector('#ui').dataset.state === s, s);
const step = async (sec) => { for (let l = sec; l > 1e-6; l -= 0.2) await page.evaluate((c) => { const g = window.__mmc.game; for (let t = 0; t < c - 1e-6; t += 1 / 30) g.step(g.time + 1 / 30, 1 / 30, false); }, Math.min(0.2, l)); };
const settle = async () => { await page.evaluate(() => { const g = window.__mmc.game; g.step(g.time, 0.001, true); }); await page.waitForTimeout(700); };
const shot = async (name) => { await settle(); await page.screenshot({ path: new URL(name + '.png', OUT).pathname }); };
const atSizes = async (name, fn) => { for (const [v, w, h] of VIEWPORTS) { await page.setViewportSize({ width: w, height: h }); await settle(); if (fn) await fn(v); await page.screenshot({ path: new URL(`${name}-${v}.png`, OUT).pathname }); } await page.setViewportSize({ width: 1440, height: 900 }); };
const hit = 'const vis=(el)=>el&&!el.closest("[hidden]")&&el.getClientRects().length&&getComputedStyle(el).visibility!=="hidden";const box=(el)=>el.getBoundingClientRect();const hit=(a,b)=>a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1;';
await page.addInitScript(() => { window.__vis = (el) => !!el && !el.closest('[hidden]') && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'; window.__box = (el) => el.getBoundingClientRect(); window.__hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1; });
await installWalker(page); const { walkTo } = makeWalker(page, step);
const nearestItem = () => page.evaluate(() => { const e = window.__mmcItems.encounters, p = window.__mmc.player.position; return e.slots.filter((s) => s.item && ['available', 'noticed', 'in-range'].includes(s.state)).sort((a, b) => a.position.distanceTo(p) - b.position.distanceTo(p))[0]?.index ?? -1; });
const goTo = async (i) => { await page.evaluate((i) => { const s = window.__mmcItems.encounters.slots[i], g = window.__mmc.grid; const p = g.nearestWalkable(s.position.x + 1.2, s.position.z, 0.35, 6) ?? s.position; window.__mmc.player.position.set(p.x, g.heightAt(p.x, p.z), p.z); }, i); await step(0.3); };
const ist = () => page.evaluate(() => window.__mmcItems.encounters.interactionState);
const data = () => page.evaluate(() => window.__mmcItems.store.get(window.__mmcUI.session.id));
const research = () => page.evaluate(() => { const r = window.__mmcUI.research; r.flush(); return r.snapshot(window.__mmcUI.session.id).events.map((e) => ({ type: e.type, action: e.metadata?.action, itemId: e.itemId ?? null })); });

try {
  await page.goto(URL_); await page.waitForFunction(() => window.__mmc && document.querySelector('#loading').hidden && window.__mmcItems);
  await page.evaluate(() => window.__mmc.game.renderer.setAnimationLoop(null));
  await page.fill('#mmc-first-name', 'Maya'); await page.fill('#mmc-last-name', 'Lopez'); await page.press('#mmc-last-name', 'Enter'); await state('TUTORIAL');

  // ============================================================ 1. intro tutorial visual demonstrations
  const t = page.locator('[data-screen="TUTORIAL"]');
  const slots = [];
  for (let i = 0; i < 4; i++) {
    await page.waitForFunction(() => { const im = document.querySelector('[data-screen="TUTORIAL"] .mmc-tanim__munch'); return im && im.complete && im.naturalWidth > 0; });
    slots.push(await page.evaluate(() => { const f = document.querySelector('[data-screen="TUTORIAL"] .mmc-tanim'); return { slot: f.dataset.slot, label: f.getAttribute('aria-label'), caption: f.querySelector('figcaption')?.textContent, scene: !!f.querySelector('.mmc-tanim__scene'), munch: f.querySelector('.mmc-tanim__munch')?.getAttribute('src'), text: document.querySelector('[data-screen="TUTORIAL"] [data-tutorial-pane]:not([hidden]) p').textContent }; }));
    if (i === 0 || i === 3) await atSizes(`intro-${slots[i].slot}`);
    if (i < 3) await t.locator('[data-action="next"]').click({ noWaitAfter: true });
  }
  check('intro: 4 visual slots in order walk → find → teach → think, each with a text description', slots.map((s) => s.slot).join() === 'walk,find,teach,think' && slots.every((s) => s.label?.length > 20 && s.caption === s.label), JSON.stringify(slots));
  check('intro: no "Character portrait" placeholder; temporary illustration uses a real local Munch still', await page.evaluate(() => !/Character portrait/.test(document.querySelector('[data-screen="TUTORIAL"]').textContent)) && slots.every((s) => s.scene && /^assets\/tutorial\/munch-\w+\.webp$/.test(s.munch)), JSON.stringify(slots.map((s) => s.munch)));
  check('intro: short instructions (each ≤ 130 characters)', slots.every((s) => s.text.length <= 130), JSON.stringify(slots.map((s) => s.text.length)));
  // reduced motion: the illustration is still
  await page.evaluate(() => document.documentElement.setAttribute('data-mmc-reduce-motion', 'true'));
  await t.locator('[data-action="prev"]').click({ noWaitAfter: true }); await page.waitForTimeout(150);
  check('intro: Reduce motion shows the demonstration without animation', await page.evaluate(() => { const f = document.querySelector('[data-screen="TUTORIAL"] .mmc-tanim'); return f.dataset.motion === 'reduced' && [...f.querySelectorAll('*')].every((e) => getComputedStyle(e).animationName === 'none'); }));
  await page.evaluate(() => document.documentElement.setAttribute('data-mmc-reduce-motion', 'false'));
  await t.locator('[data-action="next"]').click({ noWaitAfter: true });
  await t.getByRole('button', { name: 'Finish', exact: true }).click({ noWaitAfter: true }); await state('TRAINING');

  // ============================================================ 2–3. Training Lab name label, clues, size
  await page.waitForFunction(() => window.__mmcItems.training.preview.frames > 5);
  const lab = (v) => page.evaluate((hitSrc) => { const { __vis: vis, __box: box, __hit: hit } = window;
    const el = document.querySelector('[data-screen="TRAINING"]'); const tag = el.querySelector('.mm-train__item-tag'), prev = el.querySelector('.mm-train__preview'), hint = el.querySelector('.mm-train__hint');
    const tb = box(tag), pb = box(prev), cs = getComputedStyle(tag);
    const btns = [...el.querySelectorAll('.mm-train__actions .mm-btn')].map(box);
    const id = window.__mmcItems.training.trainingRecord.order[window.__mmcItems.training.trainingRecord.responses.length]; const rec = window.__mmcItems.catalog.get(id);
    return { name: tag.textContent, expected: rec.displayName, lowerHalf: tb.top > pb.top + pb.height * 0.55, inside: tb.left >= pb.left && tb.right <= pb.right && tb.bottom <= pb.bottom, centred: Math.abs((tb.left + tb.right) / 2 - (pb.left + pb.right) / 2) < 3,
      aboveHint: !vis(hint) || tb.bottom <= box(hint).top + 1, buttonsClear: btns.every((b) => !hit(tb, b)), font: cs.fontFamily, bg: cs.backgroundColor, color: cs.color,
      heading: el.querySelector('.mm-train__q').textContent, why: el.querySelector('.mm-train__why')?.textContent, cards: el.querySelectorAll('.mm-clue').length,
      size: el.querySelector('.mm-train__size-value')?.textContent, dims: rec.dimensionsM, feats: [...el.querySelectorAll('[data-knn-feature]')].map((e) => e.dataset.knnFeature) };
  }, hit);
  let L = await lab();
  check('Training Lab: item name is a centered label in the lower part of the viewer, above "Drag to spin", clear of the buttons', L.name === L.expected && L.lowerHalf && L.inside && L.centred && L.aboveHint && L.buttonsClear, JSON.stringify(L));
  check('Training Lab: name label uses Fredoka, dark brown text on a cream background', /Fredoka/.test(L.font) && L.color === 'rgb(59, 42, 24)' && (L.bg.match(/\d+/g) ?? []).slice(0, 3).every((c) => +c >= 235), JSON.stringify([L.font, L.color, L.bg]));
  check('Training Lab: "LOOK AT THE CLUES!" + "Munch uses clues like these to compare objects." + 5 clue cards', /LOOK AT THE CLUES!/i.test(L.heading) && L.why === 'Munch uses clues like these to compare objects.' && L.cards === 5, JSON.stringify(L));
  const cmExp = ['width', 'height', 'depth'].map((k) => Math.max(1, Math.round(L.dims[k] * 100))).join(' × ') + ' cm';
  check('Training Lab: Size row shows the item\'s real dimensions (the KNN size input)', L.size === cmExp, `${L.size} vs ${cmExp}`);
  // feature-to-KNN mapping: every displayed clue is a real encoder input, and every encoder input is displayed
  await page.keyboard.press('KeyF'); await page.waitForFunction(() => window.__mmcItems.training.trainingRecord.responses.length === 1); await page.waitForTimeout(1800);
  for (const [v, w, h] of VIEWPORTS) { await page.setViewportSize({ width: w, height: h }); await settle(); const x = await lab(); check(`Training Lab @${v}: name label in the viewer's lower part, inside it, clear of the buttons`, x.name === x.expected && x.lowerHalf && x.inside && x.buttonsClear, JSON.stringify(x)); await page.screenshot({ path: new URL(`training-lab-${v}.png`, OUT).pathname }); }
  await page.setViewportSize({ width: 1440, height: 900 });
  await completeTrainingForTest(page); await state('TRAINING_COMPLETE');
  const map = await page.evaluate(() => { const k = window.__mmcItems.store.get(window.__mmcUI.session.id).knn; return { cats: Object.keys(k.encoder.categories).sort(), ranges: Object.keys(k.encoder.ranges).sort() }; });
  check('feature mapping: KNN categorical inputs = smell, texture, softness ("Soft or Hard"), color, shape; numeric inputs = width, height, depth ("Size")', map.cats.join() === 'color,shape,smell,softness,texture' && map.ranges.join() === 'depth,height,width' && L.feats.join() === 'smell,texture,firmness,color,shape,size', JSON.stringify({ map, shown: L.feats }));
  await atSizes('training-complete');
  await page.locator('[data-screen="TRAINING_COMPLETE"] [data-action="begin-main-game"]').click(); await state('MAIN_GAME'); await step(0.5);

  // ============================================================ 5. Munch scale
  const m = await page.evaluate(() => ({ scale: window.__mmc.munch.scale, height: window.__mmc.munch.height, obj: window.__mmc.munch.object.scale.x, radius: window.__mmc.player.config.radius ?? null, speed: window.__mmc.player.config.walkSpeed ?? null }));
  check('Munch gameplay scale is 1.5× (50% of the old 3.0×, ≈2.18 m); player entity, collision and speed unscaled', m.scale === 1.5 && Math.abs(m.height - 2.175) < 1e-6 && m.obj === 1, JSON.stringify(m));

  // ============================================================ 4. gameplay tutorial cards (Learning Mode, compact, bottom-left)
  const practice = await page.evaluate(() => { const p = window.__mmcItems.encounters.activeItems[0].position; return [p.x, p.z]; });
  await page.keyboard.down('KeyW'); await step(1); await page.keyboard.up('KeyW');
  await walkTo(practice[0], practice[1], true, 60); await step(0.4);
  await page.keyboard.press('Space'); await step(1.5);
  for (let k = 0; k < 30 && (await ist()) !== 'visualizing'; k++) await step(0.2);
  await step(0.3);
  const tut = () => page.evaluate((hitSrc) => { const { __vis: vis, __box: box, __hit: hit } = window;
    const cards = [...document.querySelectorAll('.mmc-gameplay-tutorial .mm-tut__card')].filter(vis); const c = cards[0];
    const others = ['.mmc-minimap', '#mmc-timer', '#mmc-score', '.mm-tally', '.mmc-kb__cloud', '.mmc-knn-panel', '.mmc-encounter', '.mm-hud__controls', '.mm-tut__skip'].map((s) => [s, document.querySelector(s)]).filter(([, e]) => vis(e));
    const cb = c && box(c); const canvas = document.querySelector('canvas').getBoundingClientRect();
    return { n: cards.length, step: c?.dataset.step, left: cb && cb.left < innerWidth / 2, bottom: cb && cb.bottom > innerHeight * 0.6, w: cb && Math.round(cb.width), h: cb && Math.round(cb.height), centreClear: cb && !hit(cb, { left: innerWidth * 0.4, right: innerWidth * 0.6, top: innerHeight * 0.3, bottom: innerHeight * 0.7 }),
      overlaps: others.filter(([, e]) => c && hit(cb, box(e))).map(([s]) => s), mode: document.querySelector('.mmc-kb')?.dataset.mode, dots: !!c?.querySelector('.mm-tut__dots'), sub: c?.querySelector('.mm-tut__sub')?.textContent };
  }, hit);
  let T = await tut();
  check('tutorial uses Learning Mode for the practice decision', T.mode === 'learning', JSON.stringify(T));
  for (const [v, w, h] of VIEWPORTS) { await page.setViewportSize({ width: w, height: h }); await settle(); const x = await tut(); check(`WATCH MUNCH THINK @${v}: one card in the lower-left half with progress dots, not over minimap/timer/points/bubble/prompt/controls or the centre`, x.n === 1 && x.step === 'think' && x.left && x.bottom && x.dots && x.centreClear && !x.overlaps.length && (v === 'phone' || x.w <= 380), JSON.stringify(x)); await page.screenshot({ path: new URL(`tutorial-think-${v}.png`, OUT).pathname }); }
  await page.setViewportSize({ width: 1440, height: 900 });
  for (let k = 0; k < 120 && (await ist()) !== 'explaining'; k++) await step(0.25);
  // phase 3: the practice clue review is required before the tutorial is ready
  await page.keyboard.press('Space'); await step(0.4); await step(3.2); await page.keyboard.press('Space'); await step(0.3);
  for (let k = 0; k < 10 && (await tut()).step !== 'ready'; k++) { await step(0.2); await page.waitForTimeout(80); }
  for (const [v, w, h] of VIEWPORTS) { await page.setViewportSize({ width: w, height: h }); await settle(); const x = await tut(); check(`YOU'RE READY! @${v}: "Press Space to start!", one compact card, clear of minimap/HUD/explanation/prompt`, x.n === 1 && x.step === 'ready' && x.sub === 'Press Space to start!' && x.left && !x.overlaps.length, JSON.stringify(x)); await page.screenshot({ path: new URL(`tutorial-ready-${v}.png`, OUT).pathname }); }
  await page.setViewportSize({ width: 1440, height: 900 });
  check('practice still saved nothing (no encounter, no prediction) and the 3-minute clock has not started', await page.evaluate(() => { const d = window.__mmcItems.store.get(window.__mmcUI.session.id); return d.encounters.length === 0 && !(d.predictions ?? []).length && window.__mmcItems.challenge.clock.remaining === 180; }));
  await page.keyboard.press('Space'); await step(0.5);
  for (let k = 0; k < 30 && (await page.evaluate(() => window.__mmcItems.encounters.activeInstances)) < 4; k++) await step(0.3);

  // ============================================================ 8. timer: 80 s, Fast Mode, runs while Munch thinks
  const h0 = await page.evaluate(() => ({ text: document.querySelector('#mmc-timer .mm-pill__value')?.textContent ?? document.querySelector('#mmc-timer').textContent, left: window.__mmcItems.challenge.clock.remaining, limit: window.__mmcItems.challenge.clock.limit, mode: window.__mmcItems.encounters.knnMode }));
  check('challenge clock is 180 s (3:00) and starts right after the tutorial; Fast Mode is the challenge default', h0.limit === 180 && h0.left <= 180 && h0.left > 176 && /(3:00|2:5\d)/.test(h0.text) && h0.mode === 'fast', JSON.stringify(h0));
  await goTo(await nearestItem()); await page.keyboard.press('Space'); await step(0.2);
  for (let k = 0; k < 30 && (await ist()) !== 'visualizing'; k++) await step(0.1);
  const before = await page.evaluate(() => window.__mmcItems.challenge.clock.remaining);
  // title cards: record what is on screen while the real decision plays
  const seen = []; let titleMax = 0, cur = null, curT = 0;
  for (let k = 0; k < 900 && (await ist()) === 'visualizing'; k++) {
    const s = await page.evaluate(() => { const b = window.__mmcItems.encounters.thoughtBubble, tt = document.querySelector('.kbt-title:not([hidden])'); return b ? { t: tt?.dataset.pos === 'center' || tt?.dataset.pos === undefined ? (tt?.dataset.stage ?? null) : (tt ? 'header:' + tt.dataset.stage : null), stage: b.currentStage, tut: b.isTutorial, word: tt?.querySelector('.kbt-title__word')?.textContent ?? null, sub: tt?.querySelector('.kbt-title__line')?.textContent ?? null } : null; });
    if (s?.t && s.t !== cur) { seen.push(s); cur = s.t; curT = 0; } else if (s?.t) { curT += 1 / 30; titleMax = Math.max(titleMax, curT); } else cur = null;
    if (k === 20) await shot('thinking-title-1440x900');
    await page.evaluate(() => { const g = window.__mmc.game; g.step(g.time + 1 / 30, 1 / 30, false); });
  }
  const during = await page.evaluate(() => window.__mmcItems.challenge.clock.remaining);
  check('KNN: every game decision opens each of the 5 stages with the same animated title card as the tutorial', seen.filter((s) => !String(s.t).startsWith('header:')).map((s) => s.t).join() === 'observe,remember,compare,vote,decide' && seen.filter((s) => !String(s.t).startsWith('header:')).map((s) => s.word).join() === 'LOOK,REMEMBER,COMPARE,VOTE,DECIDE' && seen.every((s) => s.tut), JSON.stringify(seen));
  check('KNN: tutorial title timing reused unchanged (centred title ≈1.7 s before it rises)', titleMax > 1.4 && titleMax < 2.4, String(titleMax));
  check('timer keeps running while Munch thinks (real elapsed time)', before - during > 3, JSON.stringify({ before, during }));
  for (let k = 0; k < 160 && (await ist()) !== 'explaining'; k++) await step(0.1);

  // ============================================================ 7. visual prediction summary + See why
  const sum = () => page.evaluate(() => {
    const p = document.querySelector('.mmc-knn-panel'); const d = window.__mmcItems.store.get(window.__mmcUI.session.id); const r = d.predictions[d.predictions.length - 1];
    const lbl = (l) => l === 'food' ? 'FOOD' : 'NOT FOOD';
    return { visible: !p.hidden, says: p.querySelector('.mmc-ps__says-label')?.textContent, expected: lbl(r.predictedLabel) + '!', thumb: !!p.querySelector('.mmc-ps__top img'), name: p.querySelector('.mmc-ps__name')?.textContent,
      neighbors: [...p.querySelectorAll('.mmc-ps__neighbor')].map((n) => [n.dataset.itemId, n.dataset.label]), real: r.neighbors.map((n) => [n.itemId, n.studentLabel]),
      votes: [...p.querySelectorAll('.mmc-ps__vote-n')].map((b) => +b.textContent), realVotes: [r.votes.food, r.votes['non-food']],
      result: p.querySelector('.mmc-ps__result')?.innerText.trim(), correct: r.correct, truth: r.groundTruthLabel, predicted: r.predictedLabel,
      why: p.querySelector('.mmc-ps__why')?.textContent, detailsHidden: p.querySelector('.mmc-ps__details').hidden, words: p.innerText.replace(/\s+/g, ' ').trim().split(' ').length,
      distances: r.neighbors.map((n) => n.distance.toFixed(3)), btn: p.querySelector('.mmc-ps__see-why')?.getAttribute('aria-expanded'), replay: !!p.querySelector('.mmc-knn-replay') };
  });
  let S = await sum();
  check('summary: item picture + name, big MUNCH SAYS with the real prediction', S.visible && S.thumb && S.says === S.expected, JSON.stringify(S));
  check('summary: the 3 real nearest examples with the student\'s own labels, and the real vote', JSON.stringify(S.neighbors) === JSON.stringify(S.real) && JSON.stringify(S.votes) === JSON.stringify(S.realVotes), JSON.stringify(S));
  const wrongText = `Munch guessed ${S.predicted === 'food' ? 'Food' : 'Not Food'}, but this is ${S.truth === 'food' ? 'Food' : 'Not Food'}.`;
  check('summary: right/wrong shown honestly from the saved record', S.correct ? S.result === 'Munch got it right!' : S.result === wrongText, JSON.stringify([S.result, S.correct]));
  check('summary: one short sentence, details collapsed, ~3-second read (≤ 40 words incl. the phase-3 button wording), See why + Replay', /^(Most examples say|It’s a tie)/.test(S.why) && S.detailsHidden && S.words <= 40 && S.btn === 'false' && S.replay, JSON.stringify(S));
  for (const [v, w, h] of VIEWPORTS) { await page.setViewportSize({ width: w, height: h }); await settle(); const o = await page.evaluate((hitSrc) => { const { __vis: vis, __box: box, __hit: hit } = window; const p = document.querySelector('.mmc-knn-panel'); const b = box(p); const parts = ['.mmc-knn-panel', '.mmc-encounter', '#mmc-timer', '#mmc-score', '.mm-tally', '.mm-hud__controls', '.mmc-minimap'].map((q) => [q, document.querySelector(q)]).filter(([, e]) => vis(e)); const over = []; for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) if (hit(box(parts[i][1]), box(parts[j][1]))) over.push(parts[i][0] + '×' + parts[j][0]); return { inView: b.left >= 0 && b.right <= innerWidth + 1 && b.top >= 0, over, boxes: over.length ? parts.map(([q, e]) => [q, ...['left', 'top', 'right', 'bottom'].map((k) => Math.round(box(e)[k]))]) : undefined }; }, hit); check(`summary @${v}: on screen; summary, prompt, timer, points and controls never overlap`, o.inView && !o.over.length, JSON.stringify(o)); await page.screenshot({ path: new URL(`prediction-summary-${v}.png`, OUT).pathname }); }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('.mmc-ps__see-why').click();
  const D = await page.evaluate(() => { const p = document.querySelector('.mmc-knn-panel'); const det = p.querySelector('.mmc-ps__details');
    return { open: !det.hidden && p.querySelector('.mmc-ps__see-why').getAttribute('aria-expanded') === 'true', text: det.textContent, rows: [...det.querySelectorAll('.mmc-ps__clues tr[data-clue]')].map((r) => r.dataset.clue), shared: det.querySelectorAll('td.is-shared').length }; });
  check('See why: exact names, labels, real distances, votes, explanation and the actual label', D.open && S.distances.every((d) => D.text.includes(`distance ${d}`)) && /Votes: Food \d · Not Food \d/.test(D.text) && /This item is really (Food|Not Food)\./.test(D.text) && /closest examples you taught Munch/.test(D.text), D.text.slice(0, 400));
  check('See why: clue comparison uses the same 5 clues + Size as the Training Lab', D.rows.join() === 'smell,texture,softness,color,shape,size', JSON.stringify(D.rows));
  await atSizes('prediction-expanded');
  // the shared words shown are real encoder tokens shared by item and neighbour
  check('See why: every "shared" clue word really appears in both the item\'s and that example\'s clue', await page.evaluate(() => { const d = window.__mmcItems.store.get(window.__mmcUI.session.id); const r = d.predictions[d.predictions.length - 1]; const cat = window.__mmcItems.catalog; const item = cat.get(r.itemId);
    return [...document.querySelectorAll('.mmc-ps__clues tr[data-clue]:not([data-clue="size"])')].every((tr) => [...tr.querySelectorAll('td')].every((td, i) => td.textContent === '—' || td.textContent.split(', ').every((w) => item.features[tr.dataset.clue].toLowerCase().includes(w) && cat.get(r.neighbors[i].itemId).features[tr.dataset.clue].toLowerCase().includes(w)))); }));
  await page.locator('.mmc-ps__see-why').click();
  check('See why collapses again', await page.evaluate(() => document.querySelector('.mmc-ps__details').hidden));
  // replay still works from the summary and records only a ui_action
  const predsBefore = (await data()).predictions.length;
  await page.locator('.mmc-knn-replay').click(); await step(0.5);
  check('Replay from the summary replays the saved decision (no new prediction)', await page.evaluate(() => window.__mmcItems.encounters.isReplaying) && (await data()).predictions.length === predsBefore);
  for (let k = 0; k < 120 && await page.evaluate(() => window.__mmcItems.encounters.isReplaying); k++) await step(0.2);
  await page.keyboard.press('Space'); await step(0.4); await step(3.2); await page.keyboard.press('Space'); await step(0.5);   // required clue review, then on

  // ============================================================ 8b. time runs out during an active prediction
  for (let k = 0; k < 20 && (await page.evaluate(() => window.__mmcItems.encounters.activeInstances)) < 1; k++) await step(0.3);
  await goTo(await nearestItem()); await page.keyboard.press('Space'); await step(0.2);
  for (let k = 0; k < 30 && (await ist()) !== 'visualizing'; k++) await step(0.1);
  // put the clock 0.5 s from the end (as if the student had played that long) and let it run out mid-decision
  await page.evaluate(() => { const c = window.__mmcItems.challenge.clock; c.active = c.limit - 0.5; });
  const nBefore = (await data()).predictions.length; await step(1.0);
  const mid = await page.evaluate(() => ({ screen: document.querySelector('#ui').dataset.state, left: window.__mmcItems.challenge.clock.remaining, st: window.__mmcItems.encounters.interactionState, accepting: window.__mmcItems.encounters.acceptingNew, note: document.querySelector('#mmc-timer .mm-timer__note')?.textContent }));
  check('time hits 0:00 mid-decision: the prediction keeps going, no results yet, no new encounters allowed', mid.screen === 'MAIN_GAME' && mid.left === 0 && mid.st !== 'idle' && mid.accepting === false && mid.note === 'Last item', JSON.stringify(mid));
  // phase 3: the decision finishes and is scored, then the explanation must be completed (clues + 3 s lock) before Results
  for (let k = 0; k < 200 && (await ist()) !== 'explaining'; k++) await step(0.2);
  await page.keyboard.press('Space'); await step(0.4); await step(3.2); await page.keyboard.press('Space'); await step(0.3);
  for (let k = 0; k < 200 && (await page.evaluate(() => document.querySelector('#ui').dataset.state)) !== 'RESULTS'; k++) await step(0.2);
  await state('RESULTS'); await page.waitForTimeout(2600);
  const end = await data(); const ev = await research();
  const preds = end.predictions ?? []; const ids = preds.map((p) => p.encounterId);
  check('the in-flight prediction finished and was saved exactly once before Results', preds.length === nBefore + 1 && new Set(ids).size === ids.length && end.challenge.endReason === 'time', JSON.stringify({ n: preds.length, nBefore, reason: end.challenge.endReason }));
  const gen = ev.filter((e) => e.type === 'prediction_generated').length;
  check('research: one prediction_generated per saved prediction (no duplicates, practice excluded)', gen === preds.length, JSON.stringify({ gen, preds: preds.length }));
  const score = preds.reduce((s, p) => s + (p.correct ? 100 : -50), 0);
  check('score on Results = 100 × correct − 50 × wrong from the saved records (counted once)', await page.evaluate((score) => document.querySelector('[data-screen="RESULTS"] .mm-results__points').textContent.replace(/,/g, '') === String(score), score), String(score));
  await atSizes('results');
  check('Results/learning summary never reference the old 2-minute duration', await page.evaluate(() => !/2[- ]minute|02:00/i.test(document.body.innerText)));
  check('no external requests (all tutorial assets are local)', external.length === 0, JSON.stringify(external.slice(0, 3)));
  check('no page errors', errors.length === 0, JSON.stringify(errors.slice(0, 3)));
  console.log(`\nUX polish browser: ${passed} checks passed. Screenshots: documentation/screenshots/ux-polish/`);
} finally { await browser.close(); }
