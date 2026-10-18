// Warm Arcade UX phase 2 (Oct 2026) on the production build with real training through the UI:
//  1. tutorial THINK/READY card: lower centre-left, prominent, clear of the minimap, Munch, the item (projected from
//     the 3D scene), timer, score, KNN bubble/explanation, prompt, controls and Skip; reduced motion; 6 screen sizes
//  2. KNN stages: Learning ≈ 9 s (tutorial), Fast ≈ 5 s (challenge), all five title cards readable, real data
//  3. two-step explanation: decision summary → "See the clues" (real per-clue similarity of the real neighbours)
//     → Back / Continue; optional; keyboard; compact; timer keeps running; replay never re-scores or duplicates
//  4. compact Results dashboard: fits 1280×800+ without scrolling, aligned stats, centred leaderboard (top 3 +
//     View more), Learning Summary + Learn More, Play Again / Main Menu; 1024×768, tablet and phone usable
// Screenshots: documentation/screenshots/ux-phase-2/. Run against `npm run build && npm run preview` (port 4173).
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { completeTrainingForTest } from './helpers/real-training.mjs';
import { installWalker, makeWalker } from './helpers/walk.mjs';
const { chromium } = await import(process.env.MMC_PLAYWRIGHT_MODULE ?? 'playwright');
const URL_ = process.env.MMC_URL ?? 'http://127.0.0.1:4173';
const OUT = new URL('../../documentation/screenshots/ux-phase-2/', import.meta.url); await mkdir(OUT, { recursive: true });
const VIEWPORTS = [['1536x960', 1536, 960], ['1440x900', 1440, 900], ['1280x800', 1280, 800], ['1024x768', 1024, 768], ['tablet', 820, 1180], ['phone', 390, 844]];
const browser = await chromium.launch(process.env.MMC_CHROME_CHANNEL === 'none' ? {} : { channel: process.env.MMC_CHROME_CHANNEL ?? 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text()); });
let passed = 0; const check = (name, ok, detail = '') => { if (!ok) { console.log('FAIL', name, detail); assert.fail(name); } passed++; console.log('PASS', name); };
const state = (s) => page.waitForFunction((s) => document.querySelector('#ui').dataset.state === s, s);
const step = async (sec) => { for (let l = sec; l > 1e-6; l -= 0.2) await page.evaluate((c) => { const g = window.__mmc.game; for (let t = 0; t < c - 1e-6; t += 1 / 30) g.step(g.time + 1 / 30, 1 / 30, false); }, Math.min(0.2, l)); };
const frame = () => page.evaluate(() => { const g = window.__mmc.game; g.step(g.time + 1 / 30, 1 / 30, false); });
const settle = async () => { await page.evaluate(() => { const g = window.__mmc.game; g.step(g.time, 0.001, true); }); await page.waitForTimeout(700); };
const atSizes = async (name, fn) => { for (const [v, w, h] of VIEWPORTS) { await page.setViewportSize({ width: w, height: h }); await settle(); if (fn) await fn(v, w, h); await page.screenshot({ path: new URL(`${name}-${v}.png`, OUT).pathname }); } await page.setViewportSize({ width: 1440, height: 900 }); await settle(); };
await page.addInitScript(() => {
  window.__vis = (el) => !!el && !el.closest('[hidden]') && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none';
  window.__box = (el) => el.getBoundingClientRect();
  window.__hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  /** Screen box around a 3D point (Munch / an item), from the real camera. */
  window.__screenBox = (v, rx, ryUp, ryDown) => { const cam = window.__mmc.game.camera; const p = v.clone().project(cam); const x = (p.x + 1) / 2 * innerWidth, y = (1 - p.y) / 2 * innerHeight; return { left: x - rx, right: x + rx, top: y - ryUp, bottom: y + ryDown, x, y }; };
});
await installWalker(page); const { walkTo } = makeWalker(page, step);
const ist = () => page.evaluate(() => window.__mmcItems.encounters.interactionState);
const data = () => page.evaluate(() => window.__mmcItems.store.get(window.__mmcUI.session.id));
const research = () => page.evaluate(() => { const r = window.__mmcUI.research; r.flush(); return r.snapshot(window.__mmcUI.session.id).events.map((e) => e.type); });
const nearestItem = () => page.evaluate(() => { const e = window.__mmcItems.encounters, p = window.__mmc.player.position; return e.slots.filter((s) => s.item && ['available', 'noticed', 'in-range'].includes(s.state)).sort((a, b) => a.position.distanceTo(p) - b.position.distanceTo(p))[0]?.index ?? -1; });
const goTo = async (i) => { await page.evaluate((i) => { const s = window.__mmcItems.encounters.slots[i], g = window.__mmc.grid; const p = g.nearestWalkable(s.position.x + 1.2, s.position.z, 0.35, 6) ?? s.position; window.__mmc.player.position.set(p.x, g.heightAt(p.x, p.z), p.z); }, i); await step(0.3); };

/** Stage timeline of the bubble now on screen: game-seconds spent in each stage and the longest title-card run. */
async function timeBubble(shotAt) {
  const t = { observe: 0, remember: 0, compare: 0, vote: 0, decide: 0 }; const titles = {}; const scales = {}; let k = 0; const words = [];
  // time the bubble had already played before we started sampling (always within the first stage)
  const pre = await page.evaluate(() => { const b = window.__mmcItems.encounters.thoughtBubble; return b ? { played: b.playedSeconds, stage: b.currentStage } : null; });
  if (pre && pre.stage in t) t[pre.stage] += pre.played;
  for (; k < 600 && (await ist()) === 'visualizing'; k++) {
    const s = await page.evaluate(() => { const b = window.__mmcItems.encounters.thoughtBubble; if (!b) return null; const w = document.querySelector('.mmc-kb__title:not([hidden])');
      return { stage: b.currentStage, title: b.titleCard, mode: b.currentMode, word: w?.querySelector('.mmc-kb__title-word')?.textContent ?? null, sub: w?.querySelector('.mmc-kb__title-sub')?.textContent ?? null,
        current: document.querySelector('.mmc-kb__stage.is-current')?.dataset.stage ?? null, currentScale: (() => { const c = document.querySelector('.mmc-kb__stage.is-current'); return c ? getComputedStyle(c).transform : null; })() }; });
    if (!s) break;
    if (s.stage in t) t[s.stage] += 1 / 30;
    if (s.current) { const sc = parseFloat((s.currentScale ?? '').match(/matrix\(([\d.]+)/)?.[1] ?? '1'); scales[s.current] = Math.max(scales[s.current] ?? 0, sc); }
    if (s.title) { titles[s.title] = (titles[s.title] ?? (s.title === pre?.stage ? pre.played : 0)) + 1 / 30; if (!words.find((w) => w.t === s.title)) words.push({ t: s.title, word: s.word, sub: s.sub, mode: s.mode, current: s.current, scale: s.currentScale }); }
    if (shotAt && k === shotAt[0]) { await settle(); await page.screenshot({ path: new URL(shotAt[1], OUT).pathname }); }
    await frame();
  }
  return { t, titles, words, scales, total: Object.values(t).reduce((a, b) => a + b, 0) };
}

try {
  await page.goto(URL_); await page.waitForFunction(() => window.__mmc && document.querySelector('#loading').hidden && window.__mmcItems);
  await page.evaluate(() => window.__mmc.game.renderer.setAnimationLoop(null));
  await page.fill('#mmc-first-name', 'Maya'); await page.fill('#mmc-last-name', 'Lopez'); await page.press('#mmc-last-name', 'Enter'); await state('TUTORIAL');
  const intro = page.locator('[data-screen="TUTORIAL"]'); for (let i = 0; i < 3; i++) await intro.locator('[data-action="next"]').click({ noWaitAfter: true });
  await intro.getByRole('button', { name: 'Finish', exact: true }).click({ noWaitAfter: true }); await state('TRAINING');
  await completeTrainingForTest(page); await state('TRAINING_COMPLETE');
  await page.locator('[data-screen="TRAINING_COMPLETE"] [data-action="begin-main-game"]').click(); await state('MAIN_GAME'); await step(0.5);

  // ============================================================ 1. tutorial (real movement, arrows, Space)
  const practice = await page.evaluate(() => { const p = window.__mmcItems.encounters.activeItems[0].position; return [p.x, p.z]; });
  await page.keyboard.down('KeyW'); await step(1); await page.keyboard.up('KeyW');
  await walkTo(practice[0], practice[1], true, 60); await step(0.4);
  await page.keyboard.press('Space'); await step(0.3);
  for (let k = 0; k < 40 && (await ist()) !== 'visualizing'; k++) await step(0.1);
  await step(0.2);
  const card = () => page.evaluate(() => { const { __vis: vis, __box: box, __hit: hit, __screenBox: sb } = window;
    const cards = [...document.querySelectorAll('.mmc-gameplay-tutorial .mm-tut__card')].filter(vis); const c = cards[0]; const cb = c && box(c);
    const munch = sb(window.__mmc.player.position.clone().setY(window.__mmc.player.position.y + 1.1), 46, 60, 50);
    const it = window.__mmcItems.encounters.slots.find((s) => s.practice && s.item); const item = it ? sb(it.position, 40, 40, 40) : null;
    const others = ['.mmc-minimap', '#mmc-timer', '#mmc-score', '.mm-tally', '.mmc-kb__cloud', '.mmc-knn-panel', '.mmc-encounter', '.mm-hud__controls', '.mm-tut__skip'].map((s) => [s, document.querySelector(s)]).filter(([, e]) => vis(e));
    const cs = c && getComputedStyle(c);
    return { n: cards.length, step: c?.dataset.step, title: c?.querySelector('.mm-tut__title')?.textContent, sub: c?.querySelector('.mm-tut__sub')?.textContent, dots: c?.querySelectorAll('.mm-tut__dot').length, on: c?.querySelectorAll('.mm-tut__dot.is-on').length,
      box: cb && { l: Math.round(cb.left), r: Math.round(cb.right), t: Math.round(cb.top), b: Math.round(cb.bottom), w: Math.round(cb.width) }, vw: innerWidth, vh: innerHeight,
      overlaps: others.filter(([, e]) => c && hit(cb, box(e))).map(([s]) => s), munch: c ? hit(cb, munch) : null, item: c && item ? hit(cb, item) : null,
      border: cs && parseFloat(cs.borderTopWidth), bg: cs?.backgroundColor, icon: c && c.querySelector('.mm-tut__icon').offsetWidth, anim: cs?.animationName, inView: cb && cb.left >= 0 && cb.right <= innerWidth && cb.top >= 0 && cb.bottom <= innerHeight };
  });
  const placement = (x, v) => {
    if (v === 'phone' || x.vw <= 640) return x.box.l <= 16 && x.box.b >= x.vh - 80;            // phones: bottom-left beside the controls
    // phase 3: one left-hand tutorial column — the card sits directly above the practice panel, 16 px from the left
    return x.box.l >= 0 && x.box.l <= 44 && x.box.r <= x.vw / 2 && x.box.b < x.vh - 100;   // left column (±the card's gentle bob scale)
  };
  let C = await card();
  check('WATCH MUNCH THINK: new copy, big icon, thick chocolate outline, cream card, progress dots (4 of 6 — phase 3 added SEE THE CLUES)', C.n === 1 && C.step === 'think' && C.title === 'WATCH MUNCH THINK' && C.sub === 'See how Munch makes a choice!' && C.border >= 4 && C.icon >= 50 && C.dots === 6 && C.on === 4 && /255, 251, 242/.test(C.bg), JSON.stringify(C));
  check('WATCH MUNCH THINK: gentle pop-in + bob animation (no flashing)', /mmc-tut-pop/.test(C.anim), C.anim);
  await atSizes('tutorial-think', async (v) => { const x = await card(); check(`WATCH MUNCH THINK @${v}: lower centre-left, on screen, not over minimap/timer/points/bubble/explanation/prompt/controls/Skip, Munch or the item`, x.n === 1 && x.inView && placement(x, v) && !x.overlaps.length && x.munch === false && x.item !== true, JSON.stringify(x)); });
  await page.evaluate(() => document.documentElement.setAttribute('data-mmc-reduce-motion', 'true')); await settle();
  check('reduced motion: the tutorial card does not animate', (await card()).anim === 'none');
  await page.evaluate(() => document.documentElement.setAttribute('data-mmc-reduce-motion', 'false'));

  // ============================================================ 2a. Learning Mode in the tutorial ≈ 9 s, titles readable
  const L = await timeBubble([40, 'knn-title-learning-1440x900.png']);
  // phase 3: the FIRST tutorial decision now uses the slow one-idea-at-a-time presentation (ux-phase3-browser covers it
  // in detail); Learning Mode's 9 s timing is covered by learning-improvements.test.mjs and phase3.test.mjs
  check('tutorial decision: all five stages in order, slow phase-3 presentation (16–20.5 s)', Object.values(L.t).every((x) => x > 2) && L.total >= 16 && L.total <= 20.5, JSON.stringify({ t: L.t, total: L.total }));
  for (let k = 0; k < 120 && (await ist()) !== 'explaining'; k++) await step(0.25);
  await page.keyboard.press('Space'); await step(0.4); await step(3.2); await page.keyboard.press('Space'); await step(0.3);   // phase 3: required clue review
  for (let k = 0; k < 10 && (await card()).step !== 'ready'; k++) { await step(0.2); await page.waitForTimeout(80); }
  C = await card();
  check("YOU'RE READY!: \"Press Space to start!\", 6 of 6 dots", C.step === 'ready' && C.title === "YOU'RE READY!" && C.sub === 'Press Space to start!' && C.on === 6, JSON.stringify(C));
  await atSizes('tutorial-ready', async (v) => { const x = await card(); check(`YOU'RE READY! @${v}: lower centre-left, clear of minimap/HUD/explanation/prompt/controls and Munch`, x.n === 1 && x.inView && placement(x, v) && !x.overlaps.length && x.munch === false, JSON.stringify(x)); });
  check('tutorial still saved nothing and the 80-second clock has not started', await page.evaluate(() => { const d = window.__mmcItems.store.get(window.__mmcUI.session.id); return d.encounters.length === 0 && !(d.predictions ?? []).length && window.__mmcItems.challenge.clock.remaining === 80; }));
  await page.keyboard.press('Space'); await step(0.5);
  for (let k = 0; k < 30 && (await page.evaluate(() => window.__mmcItems.encounters.activeInstances)) < 4; k++) await step(0.3);

  // ============================================================ 2b. Fast Mode in the challenge ≈ 5 s, timer keeps running
  await goTo(await nearestItem()); await page.keyboard.press('Space'); await step(0.2);
  for (let k = 0; k < 40 && (await ist()) !== 'visualizing'; k++) await step(0.1);
  const before = await page.evaluate(() => window.__mmcItems.challenge.clock.remaining);
  const F = await timeBubble([12, 'knn-title-fast-1440x900.png']);
  const during = await page.evaluate(() => window.__mmcItems.challenge.clock.remaining);
  check('challenge decision uses Fast Mode by default with all five stages', F.words.map((w) => w.t).join() === 'observe,remember,compare,vote,decide' && F.words.every((w) => w.mode === 'fast'), JSON.stringify(F.words));
  check('Fast Mode ≈ 5 s total, still clearly shorter than Learning', Math.abs(F.total - 5) < 0.35 && L.total - F.total > 3, JSON.stringify(F.t));
  check('the active stage chip is highlighted and enlarged (challenge bubble)', F.words.every((w) => w.current === w.t) && Object.keys(F.scales).length === 5 && Object.values(F.scales).every((x) => x >= 1.15), JSON.stringify(F.scales));
  check('Fast Mode title cards are readable (≥ 0.6 s each, no flashing)', Object.values(F.titles).every((s) => s >= 0.6), JSON.stringify(F.titles));
  check('the 80-second timer keeps running during the decision', before - during > 4, JSON.stringify({ before, during }));
  for (let k = 0; k < 160 && (await ist()) !== 'explaining'; k++) await step(0.1);

  // ============================================================ 3. two-step explanation
  const rec = async () => { const d = await data(); return d.predictions[d.predictions.length - 1]; };
  const r1 = await rec(); const snapshot = JSON.stringify(r1);
  const V1 = await page.evaluate(() => { const p = document.querySelector('.mmc-knn-panel'); return { view: p.dataset.view, summary: !p.querySelector('.mmc-ps__summary').hidden, clues: p.querySelector('.mmc-ps__cluesview')?.hidden,
    buttons: [...p.querySelectorAll('.mmc-ps__summary .mmc-ps__actions button')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()), neighbors: [...p.querySelectorAll('.mmc-ps__neighbor')].map((n) => n.dataset.itemId), votes: [...p.querySelectorAll('.mmc-ps__vote-n')].map((b) => +b.textContent),
    says: p.querySelector('.mmc-ps__says-label')?.textContent, result: p.querySelector('.mmc-ps__result')?.textContent, prompt: [...document.querySelectorAll('.mmc-encounter button')].map((b) => b.textContent.trim()) }; });
  check('View 1 (decision): summary with the real neighbours/votes and "See the clues" (phase 3), Replay, See why; prompt offers See the clues', V1.view === 'decision' && V1.summary && V1.clues === true && /^See the clues/.test(V1.buttons[0]) && V1.buttons.some((b) => /Replay$/.test(b)) && V1.buttons.includes('See why') && JSON.stringify(V1.neighbors) === JSON.stringify(r1.neighbors.map((n) => n.itemId)) && JSON.stringify(V1.votes) === JSON.stringify([r1.votes.food, r1.votes['non-food']]) && V1.prompt.some((t) => /See the clues/.test(t)) && !V1.prompt.some((t) => /Next item/.test(t)), JSON.stringify(V1));
  check('View 1: a wrong prediction is shown honestly', r1.correct ? /Munch got it right!/.test(V1.result) : V1.result.includes(`Munch guessed ${r1.predictedLabel === 'food' ? 'Food' : 'Not Food'}, but this is ${r1.groundTruthLabel === 'food' ? 'Food' : 'Not Food'}.`), V1.result);
  await atSizes('decision-summary');
  const t0 = await page.evaluate(() => window.__mmcItems.challenge.clock.remaining);
  await page.locator('.mmc-ps__next').click(); await step(0.1);
  const V2 = await page.evaluate(() => { const { __vis: vis, __box: box, __hit: hit } = window; const p = document.querySelector('.mmc-knn-panel'); const v = p.querySelector('.mmc-ps__cluesview'); const pb = box(p);
    return { view: p.dataset.view, shown: vis(v), summaryHidden: p.querySelector('.mmc-ps__summary').hidden, title: v.querySelector('.mmc-ps__cv-title').textContent, current: v.querySelector('.mmc-ps__cv-current').textContent,
      ex: [...v.querySelectorAll('.mmc-ps__cv-ex')].map((li) => ({ id: li.dataset.itemId, similar: li.dataset.similar ? li.dataset.similar.split(' ') : [], tags: [...li.querySelectorAll('.mmc-ps__cv-tag:not([data-diff])')].map((t) => t.dataset.group ?? 'overall'), bars: [...li.querySelectorAll('.mmc-ps__cv-bar')].map((b) => [b.dataset.group, +b.dataset.similarity, b.classList.contains('is-similar')]) })),
      foot: v.querySelector('.mmc-ps__cv-foot').textContent, focus: !!document.activeElement?.closest?.('.mmc-knn-panel') || document.activeElement === document.querySelector('.mmc-knn-panel'), h: Math.round(pb.height), vh: innerHeight, minimap: vis(document.querySelector('.mmc-minimap')) && hit(pb, box(document.querySelector('.mmc-minimap'))) };
  });
  check('View 2 (See the clues): WHY THESE EXAMPLES?, current item, the same three real neighbours in order', V2.view === 'clues' && V2.shown && V2.summaryHidden && V2.title === 'WHY THESE EXAMPLES?' && V2.ex.map((e) => e.id).join() === r1.neighbors.map((n) => n.itemId).join(), JSON.stringify(V2));
  // independent recomputation from the saved record + the saved model: Σ(1 − similarity) must equal distance², and every "similar" claim must hold
  const proof = await page.evaluate(({ ex }) => { const d = window.__mmcItems.store.get(window.__mmcUI.session.id); const r = d.predictions[d.predictions.length - 1]; const enc = d.knn.encoder; const cat = window.__mmcItems.catalog; const item = cat.get(r.itemId);
    const keys = ['smell', 'texture', 'softness', 'color', 'shape']; const tok = (s) => [...new Set((s.normalize('NFKC').toLowerCase().match(/[a-z0-9]+/g) ?? ['unknown']))];
    return ex.map((e, i) => { const n = r.neighbors[i]; const sumGap = e.bars.reduce((s, [, sim]) => s + (1 - sim), 0); const nb = cat.get(n.itemId);
      const claims = e.similar.map((g) => { const sim = e.bars.find((b) => b[0] === g)[1]; if (g === 'size') return sim >= 0.9; const shared = tok(item.features[g]).filter((t) => tok(nb.features[g]).includes(t) && enc.categories[g].includes(t)); return sim >= 0.5 && shared.length > 0; });
      return { id: n.itemId, sumGap, d2: n.distance ** 2, ok: Math.abs(sumGap - n.distance ** 2) < 0.006, claims, groups: e.bars.map((b) => b[0]).join(), sizeIdx: keys.length }; }); }, { ex: V2.ex });
  check('See the clues: the six bars are an exact breakdown of each neighbour\'s real distance (Σ(1 − similarity) = distance²)', proof.every((p) => p.ok && p.groups === 'smell,texture,softness,color,shape,size'), JSON.stringify(proof));
  check('See the clues: every "Similar …" claim is backed by the normalized values (and real shared clue words); otherwise "Closest overall match"', proof.every((p) => p.claims.every(Boolean)) && V2.ex.every((e) => e.tags.length >= 1 && (e.similar.length ? e.tags.join() === e.similar.join() : e.tags.join() === 'overall')), JSON.stringify({ proof, tags: V2.ex.map((e) => [e.tags, e.similar]) }));
  check('See the clues: compact (≤ 75% of the screen height), clear of the minimap, keyboard focus kept in the panel (phase 3: on the panel, so Space means the next step)', V2.h <= V2.vh * 0.75 && !V2.minimap && V2.focus, JSON.stringify({ h: V2.h, vh: V2.vh, minimap: V2.minimap, focus: V2.focus }));
  await atSizes('shared-clues', async (v) => { const o = await page.evaluate(() => { const { __vis: vis, __box: box, __hit: hit } = window; const p = box(document.querySelector('.mmc-knn-panel')); const parts = ['.mmc-encounter', '#mmc-timer', '#mmc-score', '.mm-hud__controls', '.mmc-minimap'].map((q) => [q, document.querySelector(q)]).filter(([, e]) => vis(e)); return { inView: p.left >= -1 && p.right <= innerWidth + 1 && p.top >= -1, over: parts.filter(([, e]) => hit(p, box(e))).map(([q]) => q), hscroll: document.documentElement.scrollWidth > innerWidth + 1 }; }); check(`See the clues @${v}: on screen, no horizontal scroll, not over the prompt, timer, points, controls or minimap`, o.inView && !o.hscroll && !o.over.length, JSON.stringify(o)); });
  // keyboard: Back returns to the decision; Next again; timer kept running while reading
  await page.locator('.mmc-ps__cv-back').focus(); await page.keyboard.press('Enter'); await step(0.05);
  check('keyboard: Enter on Back returns to the decision view (focus stays in the panel)', await page.evaluate(() => document.querySelector('.mmc-knn-panel').dataset.view === 'decision' && !!document.activeElement?.closest?.('.mmc-knn-panel')));
  await step(3);
  check('the challenge timer keeps running while the student reads the optional explanation', t0 - (await page.evaluate(() => window.__mmcItems.challenge.clock.remaining)) > 2.5);
  check('opening the clue view changed nothing in the saved prediction', JSON.stringify(await rec()) === snapshot);
  // replay: same decision, nothing re-scored or duplicated
  const before2 = { preds: (await data()).predictions.length, enc: (await data()).encounters.length, score: await page.evaluate(() => window.__mmcItems.challenge.score.score), gen: (await research()).filter((t) => t === 'prediction_generated').length };
  await page.locator('.mmc-knn-replay').click(); await step(0.3);
  const rb = await page.evaluate(() => { const b = window.__mmcItems.encounters.thoughtBubble; return b && { replay: window.__mmcItems.encounters.isReplaying, ids: [...document.querySelectorAll('.mmc-kb__neighbor[data-item-id]')].map((n) => n.dataset.itemId), dist: [...document.querySelectorAll('.mmc-kb__neighbor[data-item-id]')].map((n) => +n.dataset.distance) }; });
  check('Replay shows the original decision (same neighbours and distances)', rb?.replay && rb.ids.join() === r1.neighbors.map((n) => n.itemId).join() && rb.dist.join() === r1.neighbors.map((n) => n.distance).join(), JSON.stringify(rb));
  for (let k = 0; k < 120 && await page.evaluate(() => window.__mmcItems.encounters.isReplaying); k++) await step(0.2);
  const after2 = { preds: (await data()).predictions.length, enc: (await data()).encounters.length, score: await page.evaluate(() => window.__mmcItems.challenge.score.score), gen: (await research()).filter((t) => t === 'prediction_generated').length };
  check('Replay never awards points again or duplicates encounters, predictions or research prediction records', JSON.stringify(after2) === JSON.stringify(before2) && JSON.stringify(await rec()) === snapshot, JSON.stringify({ before2, after2 }));
  // Continue from the clue view = straight on to the next item (optional, never a trap)
  await page.locator('.mmc-ps__next').click(); await step(0.1); await step(3.2);   // phase 3: Continue unlocks after 3 s of clue review
  await page.locator('.mmc-ps__cv-continue').click(); await step(0.3);
  check('Continue from the clue view goes on to the next item (explanation closed, encounter finished)', await page.evaluate(() => window.__mmcItems.encounters.interactionState !== 'explaining' && document.querySelector('.mmc-knn-panel').hidden !== false));

  // a second encounter with the keyboard only. Phase 3 made the clue review REQUIRED (it was optional in phase 2):
  // Space opens it, Space during the 3-second lock does nothing, then Space continues
  for (let k = 0; k < 20 && (await page.evaluate(() => window.__mmcItems.encounters.activeInstances)) < 1; k++) await step(0.3);
  await goTo(await nearestItem()); await page.keyboard.press('Space');
  for (let k = 0; k < 200 && (await ist()) !== 'explaining'; k++) await step(0.1);
  await page.keyboard.press('Space'); await step(0.4); await page.keyboard.press('Space'); await step(0.3);
  check('phase 3: Space cannot skip the explanation (summary → clue review; Space during the lock does nothing)', (await ist()) === 'explaining' && await page.evaluate(() => document.querySelector('.mmc-knn-panel').dataset.view === 'clues'));
  await step(3); await page.keyboard.press('Space'); await step(0.3);
  check('after the 3-second lock, Space continues to the next item', (await ist()) !== 'explaining');

  // ============================================================ 4. Results dashboard
  // seed this device's leaderboard with a few other results so "View more" has something to show
  await page.evaluate(() => { for (let i = 0; i < 6; i++) window.__mmcItems.leaderboard.submit('seed-' + i, 0, { score: 900 - i * 120, correct: 9 - i, completed: 9 - i }); });
  for (let k = 0; k < 900 && (await page.evaluate(() => document.querySelector('#ui').dataset.state)) !== 'RESULTS'; k++) await step(0.2);
  await state('RESULTS'); await page.waitForTimeout(2600);
  const res = () => page.evaluate(() => { const { __vis: vis, __box: box } = window; const s = document.querySelector('[data-screen="RESULTS"]'); const scr = s.querySelector('.mm-screen'); const col = box(s.querySelector('.mm-results'));
    const stats = [...s.querySelectorAll('.mm-stat')].map(box); const learn = s.querySelector('.mm-learn'), lb = s.querySelector('.mm-results__board .mm-lb'); const btns = [...s.querySelectorAll('.mm-results__actions button')].filter(vis).map((b) => ({ t: b.textContent.trim(), r: box(b) }));
    const inView = (r) => r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1;
    return { vw: innerWidth, vh: innerHeight, pageScroll: scr.scrollHeight > scr.clientHeight + 1, hscroll: document.documentElement.scrollWidth > innerWidth + 1 || scr.scrollWidth > scr.clientWidth + 1,
      statsRow: stats.length === 3 && stats.every((r) => Math.abs(r.top - stats[0].top) < 1 && Math.abs(r.height - stats[0].height) < 1 && Math.abs(r.width - stats[0].width) < 1.5),
      lbCentred: Math.abs((box(lb).left + box(lb).right) / 2 - (col.left + col.right) / 2) < 2, lbAligned: Math.abs(box(lb).width - box(learn).width) < 2 && Math.abs(box(lb).left - box(learn).left) < 2,
      learnVisible: vis(learn) && inView(box(learn)), lbVisible: inView(box(lb)), buttons: btns.map((b) => b.t), buttonsInView: btns.length === 2 && btns.every((b) => inView(b.r)),
      rows: [...lb.querySelectorAll('.mm-lb__row')].filter(vis).length, you: !!lb.querySelector('.mm-lb__row.is-you'), youVisible: vis(lb.querySelector('.mm-lb__row.is-you')), more: vis(s.querySelector('.mm-lb__more')) ? s.querySelector('.mm-lb__more').textContent : null,
      title: s.querySelector('.mm-lb__title').textContent, points: s.querySelector('.mm-results__points').textContent, scoreH: Math.round(box(s.querySelector('.mm-results__score')).height) };
  });
  await atSizes('results', async (v, w, h) => { const x = await res();
    if (w >= 1280) check(`Results @${v}: fits one screen — no page scroll; stats in one aligned row; Learning Summary, leaderboard and both buttons visible; leaderboard centred and aligned`, !x.pageScroll && !x.hscroll && x.statsRow && x.learnVisible && x.lbVisible && x.buttonsInView && x.lbCentred && x.lbAligned, JSON.stringify(x));
    else check(`Results @${v}: compact and usable — no horizontal overflow, stats in one row, leaderboard centred, buttons reachable`, !x.hscroll && x.statsRow && x.lbCentred && x.lbAligned && x.buttons.length === 2, JSON.stringify(x)); });
  let R = await res();
  check('Results: smaller points display; Play Again + Main Menu; leaderboard shows the top 3 + your row, with View more', R.scoreH <= 90 && R.buttons.join('|').match(/Play Again/) && /Main Menu/.test(R.buttons.join()) && R.rows <= 4 && R.you && R.youVisible && /^View more/.test(R.more ?? ''), JSON.stringify(R));
  check('Results: with the global leaderboard not configured in this build, the board is clearly labelled as this device\'s', /THIS DEVICE'S LEADERBOARD/.test(R.title) && await page.evaluate(() => /not connected/.test(document.querySelector('[data-screen="RESULTS"] .mm-lb__note').textContent)));
  await page.locator('[data-screen="RESULTS"] .mm-lb__more').click(); await page.waitForTimeout(200);
  R = await res(); check('View more reveals the rest inside the leaderboard (internal list scroll, page still fits at 1440×900)', R.rows > 4 && !R.pageScroll, JSON.stringify(R));
  await page.screenshot({ path: new URL('results-viewmore-1440x900.png', OUT).pathname });
  await page.locator('[data-screen="RESULTS"] .mm-lb__more').click();
  // Learn More stays available (collapsible); the buttons stay reachable when it is open
  const learnMore = page.locator('[data-screen="RESULTS"] .mm-learn__toggle');
  if (await learnMore.count()) { await learnMore.click(); await page.waitForTimeout(300);
    check('Learn More expands the detailed learning summary; Play Again stays reachable', await page.evaluate(() => { const s = document.querySelector('[data-screen="RESULTS"]'); const b = s.querySelector('[data-action="play-again"]'); b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return s.querySelector('.mm-learn__toggle').getAttribute('aria-expanded') === 'true' && r.bottom <= innerHeight + 1; }));
    await page.screenshot({ path: new URL('results-learnmore-1440x900.png', OUT).pathname }); await learnMore.click(); }
  check('no page errors', errors.length === 0, JSON.stringify(errors.slice(0, 3)));
  console.log(`\nUX phase 2 browser: ${passed} checks passed. Screenshots: documentation/screenshots/ux-phase-2/`);
} finally { await browser.close(); }
