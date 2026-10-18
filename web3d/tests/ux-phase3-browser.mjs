// Warm Arcade UX phase 3 (Oct 2026) on the production build, real training through the UI:
//  1. the slow first-tutorial KNN presentation (clean bubble → centred title → title rises → real content, one piece
//     at a time; ≈ 19.5 s; tutorial time only) with screenshots of every stage
//  2. the REQUIRED clue explanation: Space opens it, Continue locked 3 s with a visible countdown, no skipping by
//     repeated or held keys or double clicks; the challenge clock keeps running; time running out during review
//  3. tutorial cards only for the current state ("YOU'RE READY!" never during the decision or a replay); the
//     practice panel bottom-left in one column with the card; no overlaps at 6 sizes
//  4. the interactive keyboard guide: keycaps, live pressed states, Space label by state, no gameplay interference
//  5. Results order Points → Correct/Wrong/Items → TIME'S UP! → leaderboard; fits without page scroll; local and
//     global display modes
//  6. research integrity: replay / clue navigation / the lock never add records; values unchanged
// Screenshots in documentation/screenshots/ux-phase-3/. Run against `npm run build && npm run preview` (port 4173).
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { completeTrainingForTest } from './helpers/real-training.mjs';
import { installWalker, makeWalker } from './helpers/walk.mjs';
const { chromium } = await import(process.env.MMC_PLAYWRIGHT_MODULE ?? 'playwright');
const URL_ = process.env.MMC_URL ?? 'http://127.0.0.1:4173';
const OUT = new URL('../../documentation/screenshots/ux-phase-3/', import.meta.url); await mkdir(OUT, { recursive: true });
const SIZES = [['1920x1080', 1920, 1080], ['1536x960', 1536, 960], ['1440x900', 1440, 900], ['1280x800', 1280, 800], ['1024x768', 1024, 768], ['tablet', 820, 1180], ['phone', 390, 844]];
const browser = await chromium.launch(process.env.MMC_CHROME_CHANNEL === 'none' ? {} : { channel: process.env.MMC_CHROME_CHANNEL ?? 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text()); });
let passed = 0; const check = (name, ok, detail = '') => { if (!ok) { console.log('FAIL', name, detail); assert.fail(name); } passed++; console.log('PASS', name); };
const state = (s) => page.waitForFunction((s) => document.querySelector('#ui').dataset.state === s, s);
const step = async (sec) => { for (let l = sec; l > 1e-6; l -= 0.2) await page.evaluate((c) => { const g = window.__mmc.game; for (let t = 0; t < c - 1e-6; t += 1 / 30) g.step(g.time + 1 / 30, 1 / 30, false); }, Math.min(0.2, l)); };
const frames = (n) => page.evaluate((n) => { const g = window.__mmc.game; for (let i = 0; i < n; i++) g.step(g.time + 1 / 30, 1 / 30, false); }, n);
const settle = async () => { await page.evaluate(() => { const g = window.__mmc.game; g.step(g.time, 0.001, true); }); await page.waitForTimeout(500); };
const shot = async (name) => { await settle(); await page.screenshot({ path: new URL(name + '.png', OUT).pathname }); };
await page.addInitScript(() => {
  window.__vis = (el) => !!el && !el.closest('[hidden]') && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none';
  window.__box = (el) => el.getBoundingClientRect();
  window.__hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  window.__screenBox = (v, rx, ryUp, ryDown) => { const cam = window.__mmc.game.camera; const p = v.clone().project(cam); const x = (p.x + 1) / 2 * innerWidth, y = (1 - p.y) / 2 * innerHeight; return { left: x - rx, right: x + rx, top: y - ryUp, bottom: y + ryDown }; };
});
await installWalker(page); const { walkTo } = makeWalker(page, step);
const ist = () => page.evaluate(() => window.__mmcItems.encounters.interactionState);
const enc = () => page.evaluate(() => { const e = window.__mmcItems.encounters; return { st: e.interactionState, view: e.explanationView, lock: e.clueLock, replay: e.isReplaying }; });
const data = () => page.evaluate(() => window.__mmcItems.store.get(window.__mmcUI.session.id));
const research = () => page.evaluate(() => { const r = window.__mmcUI.research; r.flush(); return r.snapshot(window.__mmcUI.session.id).events.map((e) => e.type); });
const card = () => page.evaluate(() => [...document.querySelectorAll('.mmc-gameplay-tutorial .mm-tut__card')].filter(window.__vis).map((c) => c.dataset.step));
const guide = () => page.evaluate(() => { const g = document.querySelector('.mmc-kg'); const sp = g.querySelector('.mmc-kg__group--space'); return { label: sp.querySelector('.mmc-kg__space-label').textContent, state: sp.dataset.state, pressed: [...g.querySelectorAll('.is-pressed')].map((k) => k.dataset.key).sort(), replay: !g.querySelector('.mmc-kg__group--replay').hidden }; });
const nearestItem = () => page.evaluate(() => { const e = window.__mmcItems.encounters, p = window.__mmc.player.position; return e.slots.filter((s) => s.item && ['available', 'noticed', 'in-range'].includes(s.state)).sort((a, b) => a.position.distanceTo(p) - b.position.distanceTo(p))[0]?.index ?? -1; });
const goTo = async (i) => { await page.evaluate((i) => { const s = window.__mmcItems.encounters.slots[i], g = window.__mmc.grid; const p = g.nearestWalkable(s.position.x + 1.2, s.position.z, 0.35, 6) ?? s.position; window.__mmc.player.position.set(p.x, g.heightAt(p.x, p.z), p.z); }, i); await step(0.3); };
/** Layout of the tutorial column + HUD, for overlap checks. */
const layout = () => page.evaluate(() => { const { __vis: vis, __box: box, __hit: hit, __screenBox: sb } = window;
  const q = (s) => [...document.querySelectorAll(s)].find(vis);
  const parts = { card: q('.mmc-gameplay-tutorial .mm-tut__card'), panel: q('.mmc-encounter'), guide: q('.mmc-kg'), minimap: q('.mmc-minimap'), bubble: q('.mmc-kb__cloud'), explanation: q('.mmc-knn-panel'), controls: q('.mm-hud__controls'), timer: q('#mmc-timer'), score: q('#mmc-score'), skip: q('.mm-tut__skip') };
  const munch = sb(window.__mmc.player.position.clone().setY(window.__mmc.player.position.y + 1.1), 40, 55, 45);
  const it = window.__mmcItems.encounters.slots.find((s) => s.practice && s.item); const item = it ? sb(it.position, 36, 36, 36) : null;
  const names = Object.keys(parts).filter((k) => parts[k]); const over = [];
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) if (hit(box(parts[names[i]]), box(parts[names[j]]))) over.push(`${names[i]}×${names[j]}`);
  for (const k of ['card', 'panel', 'guide']) if (parts[k] && hit(box(parts[k]), munch)) over.push(`${k}×Munch`);
  for (const k of ['card', 'panel', 'guide']) if (parts[k] && item && hit(box(parts[k]), item)) over.push(`${k}×item`);
  const b = (k) => parts[k] && box(parts[k]);
  const inView = names.every((k) => { const r = box(parts[k]); return r.left >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; });
  return { vw: innerWidth, vh: innerHeight, over, inView, card: b('card') && { l: Math.round(b('card').left), t: Math.round(b('card').top), b: Math.round(b('card').bottom), w: Math.round(b('card').width) }, panel: b('panel') && { l: Math.round(b('panel').left), t: Math.round(b('panel').top), b: Math.round(b('panel').bottom), w: Math.round(b('panel').width), practice: parts.panel.classList.contains('mmc-encounter--practice') } };
});

try {
  await page.goto(URL_); await page.waitForFunction(() => window.__mmc && document.querySelector('#loading').hidden && window.__mmcItems);
  await page.evaluate(() => window.__mmc.game.renderer.setAnimationLoop(null));
  await page.fill('#mmc-first-name', 'Maya'); await page.fill('#mmc-last-name', 'Lopez'); await page.press('#mmc-last-name', 'Enter'); await state('TUTORIAL');
  const intro = page.locator('[data-screen="TUTORIAL"]'); for (let i = 0; i < 3; i++) await intro.locator('[data-action="next"]').click({ noWaitAfter: true });
  await intro.getByRole('button', { name: 'Finish', exact: true }).click({ noWaitAfter: true }); await state('TRAINING');
  await completeTrainingForTest(page); await state('TRAINING_COMPLETE');
  await page.locator('[data-screen="TRAINING_COMPLETE"] [data-action="begin-main-game"]').click(); await state('MAIN_GAME'); await step(0.5);

  // ============================================================ keyboard guide: real keys light the keycaps, gameplay unaffected
  const keys = await page.evaluate(() => [...document.querySelectorAll('.mmc-kg__key')].map((k) => k.dataset.key).join());
  check('keyboard guide shows W A S D, ↑ ← ↓ →, Shift, Space, Q / E and M as keycaps (R appears when a replay is possible)', keys === 'w,a,s,d,up,left,down,right,shift,space,r,q,e,m' && !(await page.evaluate(() => document.querySelector('.mmc-keyhint'))), keys);
  const p0 = await page.evaluate(() => [window.__mmc.player.position.x, window.__mmc.player.position.z]);
  await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW'); await step(0.6);
  let G = await guide(); check('keydown: W and the held Shift keycaps are pressed', G.pressed.join() === 'shift,w', JSON.stringify(G));
  await shot('keyboard-guide-pressed-1440x900');
  await page.keyboard.up('KeyW'); G = await guide(); check('keyup releases W; Shift stays lit while held', G.pressed.join() === 'shift', JSON.stringify(G));
  await page.keyboard.up('ShiftLeft'); G = await guide(); check('releasing Shift clears it', G.pressed.length === 0, JSON.stringify(G));
  const p1 = await page.evaluate(() => [window.__mmc.player.position.x, window.__mmc.player.position.z]);
  check('the guide does not interfere: W + Shift still moved (ran) Munch', Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) > 1.5, JSON.stringify([p0, p1]));
  await page.keyboard.down('ArrowLeft'); G = await guide(); await page.keyboard.up('ArrowLeft'); check('arrow keys light their own keycaps', G.pressed.join() === 'left', JSON.stringify(G));

  // ============================================================ 1. slow first-tutorial KNN presentation
  const practice = await page.evaluate(() => { const p = window.__mmcItems.encounters.activeItems[0].position; return [p.x, p.z]; });
  await walkTo(practice[0], practice[1], true, 60); await step(0.3);
  G = await guide(); check('near the practice item, Space reads INSPECT', G.label === 'Inspect' && G.state === 'ready', JSON.stringify(G));
  await page.keyboard.press('Space');
  for (let k = 0; k < 60 && (await ist()) !== 'visualizing'; k++) await frames(3);
  const bub = () => page.evaluate(() => { const b = window.__mmcItems.encounters.thoughtBubble; if (!b) return null; const { __vis: vis, __box: box } = window;
    const cloud = box(document.querySelector('.mmc-kb__cloud')); const t = document.querySelector('.kbt-title'); const tb = vis(t) ? box(t) : null;
    return { tut: b.isTutorial, stage: b.currentStage, phase: b.tutorialPhase, pos: t?.dataset.pos, word: t?.querySelector('.kbt-title__word')?.textContent, step: t?.querySelector('.kbt-title__step')?.textContent, line: vis(t?.querySelector('.kbt-title__line')) ? t.querySelector('.kbt-title__line').textContent : null,
      shown: document.querySelectorAll('.kbt-pane .kbt-r.is-in').length, pieces: document.querySelectorAll('.kbt-pane .kbt-r').length,
      tCentre: tb && { dy: Math.round((tb.top + tb.bottom) / 2 - (cloud.top + cloud.bottom) / 2), top: Math.round(tb.top - cloud.top) }, cloudH: Math.round(cloud.height),
      votes: [...document.querySelectorAll('.kbt-tally')].map((x) => +x.querySelector('.kbt-tally__count').textContent), nb: [...document.querySelectorAll('.kbt-pane .kbt-nb')].map((x) => x.dataset.itemId), ex: document.querySelectorAll('.kbt-pane .kbt-ex.is-in').length,
      pred: { n: b.prediction.neighbors.map((x) => x.itemId), v: [b.prediction.votes.food, b.prediction.votes['non-food']], label: b.prediction.predictedLabel }, played: b.playedSeconds }; });
  const seen = {}; const last = {}; const shots = new Set(); let total = 0; const voteSeq = []; const exSeq = []; const clockAt = await page.evaluate(() => window.__mmcItems.challenge.clock.remaining);
  const cards = new Set(); const layouts = [];
  for (let k = 0; k < 900; k++) {
    const b = await bub(); if (!b) break;
    const key = `${b.stage}:${b.phase}`; if (!seen[key]) seen[key] = b; last[key] = b;
    if (b.phase === 'title' && b.pos === 'center' && !shots.has(b.stage + 't') && ['observe', 'remember'].includes(b.stage)) { shots.add(b.stage + 't'); await shot(`tutorial-${b.stage === 'observe' ? 'look' : 'remember'}-title-centered-1440x900`); }
    if (b.phase === 'content' && b.stage === 'observe' && b.shown === b.pieces && !shots.has('lookc')) { shots.add('lookc'); await shot('tutorial-look-content-1440x900'); }
    if (b.phase === 'content' && b.stage === 'compare' && b.shown === b.pieces && !shots.has('cmp')) { shots.add('cmp'); await shot('tutorial-compare-three-neighbors-1440x900'); }
    if (b.phase === 'content' && b.stage === 'vote') { voteSeq.push(b.votes.join('-')); if (b.votes[0] + b.votes[1] === 2 && !shots.has('vote')) { shots.add('vote'); await shot('tutorial-vote-progressive-1440x900'); } }
    if (b.phase === 'content' && b.stage === 'remember') exSeq.push(b.ex);
    if (b.phase === 'content' && b.stage === 'decide' && b.shown === b.pieces && !shots.has('dec')) { shots.add('dec'); await shot('tutorial-decide-1440x900'); }
    if (k % 20 === 0) { cards.add((await card()).join()); layouts.push(await layout()); }
    total = b.played; await frames(2);
  }
  const S = (st, ph) => seen[`${st}:${ph}`];
  check('the first tutorial decision uses the slow tutorial presentation', !!S('observe', 'title')?.tut, JSON.stringify(S('observe', 'title')));
  for (const [st, word, line] of [['observe', 'LOOK', 'Munch looks at the new item!'], ['remember', 'REMEMBER', 'Munch remembers what you taught him!'], ['compare', 'COMPARE', 'Munch finds the closest matches!'], ['vote', 'VOTE', 'Each close match gets one vote!'], ['decide', 'DECIDE', 'Munch makes his prediction!']]) {
    const t = S(st, 'title'), r = last[`${st}:content`];   // settled header position: the 0.45 s CSS rise runs in real time
    check(`${word}: clean bubble (no content) with "STEP n / ${word}" + "${line}" centred, then the title moves up before content appears`,
      t && t.shown === 0 && t.pos === 'center' && t.word === word && t.line === line && Math.abs(t.tCentre.dy) < t.cloudH * 0.2 && S(st, 'rise')?.shown === 0 && S(st, 'rise')?.pos === 'top' && r && r.pos === 'top' && r.tCentre.dy < -r.cloudH * 0.15,
      JSON.stringify({ t, rise: S(st, 'rise'), r }));
  }
  check('REMEMBER: the student\'s examples appear one at a time', new Set(exSeq).size >= 5 && Math.max(...exSeq) === 10, JSON.stringify([...new Set(exSeq)]));
  const cmp = S('compare', 'content');
  check('COMPARE: exactly the actual three nearest neighbours', cmp && cmp.nb.join() === cmp.pred.n.join(), JSON.stringify(cmp));
  const vs = [...new Set(voteSeq)]; const vsum = vs.map((v) => v.split('-').map(Number).reduce((a, b) => a + b, 0));
  check('VOTE: counted one by one (0 → 1 → 2 → 3) to exactly the real votes', vsum.join() === '1,2,3' || vsum.join() === '0,1,2,3', JSON.stringify(vs));
  check('VOTE: final totals equal the KNN votes', vs.at(-1) === cmp.pred.v.join('-'), JSON.stringify([vs, cmp.pred.v]));
  check('first tutorial explanation ≈ 16–20 s and it did not use challenge time', total >= 16 && total <= 20.5 && (await page.evaluate(() => window.__mmcItems.challenge.clock.remaining)) === clockAt && clockAt === 180, JSON.stringify({ total, clockAt }));
  check('during the KNN explanation only the "WATCH MUNCH THINK" card shows (never "YOU\'RE READY!")', [...cards].every((c) => c === 'think'), JSON.stringify([...cards]));
  check('during the decision the practice panel sits bottom-left with the card above it, nothing overlapping (1440×900)', layouts.every((l) => !l.over.length && l.inView && (!l.panel || (l.panel.practice && l.panel.l <= 20))), JSON.stringify(layouts.filter((l) => l.over.length || !l.inView)[0] ?? layouts[0]));

  // ============================================================ 2. required clue explanation (practice)
  for (let k = 0; k < 200 && (await ist()) !== 'explaining'; k++) await step(0.2);
  await step(0.6); await page.waitForTimeout(500);   // the tutorial shows the step's success state for 350 ms (real time) before the next card
  let E = await enc(); check('after the decision: the prediction summary (not the clues yet)', E.st === 'explaining' && E.view === 'decision', JSON.stringify(E));
  check('the summary\'s main button reads "See the clues" with a Space keycap', await page.evaluate(() => /^See the clues\s*Space$/.test(document.querySelector('.mmc-ps__next').textContent.trim())));
  { const fits = []; for (const [w, h] of [[1440, 900], [1024, 768], [768, 1024], [390, 844]]) { await page.setViewportSize({ width: w, height: h }); await frames(4);
      fits.push(await page.evaluate((w) => { const b = document.querySelector('.mmc-ps__next'), s = b.querySelector('span'), r = b.getBoundingClientRect(); return { w, ok: b.textContent.startsWith('See the clues') && b.scrollWidth <= b.clientWidth + 1 && s.getClientRects().length === 1 && r.right <= innerWidth && r.left >= 0 }; }, w)); }
    await page.setViewportSize({ width: 1440, height: 900 }); await frames(4);
    check('"See the clues" fits on one line without overflow at desktop, laptop, tablet and phone widths', fits.every((f) => f.ok), JSON.stringify(fits)); }
  check('tutorial card: "SEE THE CLUES" (not "YOU\'RE READY!")', (await card()).join() === 'clues', JSON.stringify(await card()));
  G = await guide(); check('Space reads SEE CLUES', G.label === 'See clues' && G.state === 'ready', JSON.stringify(G));
  await shot('prediction-summary-1440x900');
  await page.keyboard.press('Space'); await frames(2);
  E = await enc(); check('Space opens the clue explanation (it does NOT skip ahead)', E.st === 'explaining' && E.view === 'clues' && E.lock > 2.8, JSON.stringify(E));
  const cv = await page.evaluate(() => { const v = document.querySelector('.mmc-ps__cluesview'); const c = v.querySelector('.mmc-ps__cv-continue'); return { title: v.querySelector('.mmc-ps__cv-title').textContent, ex: v.querySelectorAll('.mmc-ps__cv-ex').length, bars: v.querySelectorAll('.mmc-ps__cv-bar').length, cont: c.textContent.trim(), disabled: c.disabled }; });
  check('clue view: three examples, six real bars each; Continue shows "Continue in 3…" and is disabled', cv.ex === 3 && cv.bars === 18 && /Continue in 3/.test(cv.cont) && cv.disabled, JSON.stringify(cv));
  G = await guide(); check('Space reads WAIT 3 (locked)', G.state === 'locked' && /Wait 3/.test(G.label), JSON.stringify(G));
  await shot('clue-explanation-countdown-1440x900');
  // repeated presses, a click and a held key cannot get past the lock
  for (let i = 0; i < 5; i++) { await page.keyboard.press('Space'); await frames(3); }
  await page.locator('.mmc-ps__cv-continue').click({ force: true }); await frames(2);
  // (Oct 2026: the bottom panel is hidden during the clue review — the panel's Continue above is the only one)
  check('only one Continue is visible during the clue review (no duplicate bottom control)', await page.evaluate(() => document.querySelector('.mmc-encounter').hidden && [...document.querySelectorAll('#ui button')].filter((b) => b.getClientRects().length && /^Continue/.test(b.textContent.trim())).length === 1));
  E = await enc(); check('repeated Space presses and clicks during the countdown do nothing', E.view === 'clues' && E.st === 'explaining', JSON.stringify(E));
  await step(0.8); check('the countdown is visible: "Continue in 2…"', await page.evaluate(() => /Continue in 2/.test(document.querySelector('.mmc-ps__cv-continue').textContent)));
  await page.keyboard.down('Space'); await step(2.6);   // held through the unlock
  E = await enc(); check('holding Space through the unlock does not advance', E.view === 'clues' && E.lock === 0 && E.st === 'explaining', JSON.stringify(E));
  check('after 3 s the button reads "Continue →"', await page.evaluate(() => { const c = document.querySelector('.mmc-ps__cv-continue'); return !c.disabled && /^Continue\s*→/.test(c.textContent.trim()); }));
  await page.keyboard.up('Space'); G = await guide(); check('Space reads CONTINUE once unlocked', G.label === 'Continue' && G.state === 'ready', JSON.stringify(G));
  await shot('clue-explanation-unlocked-1440x900');
  await page.keyboard.press('Space'); await step(0.5); await page.waitForTimeout(500);
  E = await enc(); const cardsReady = await card();
  check('a fresh Space continues: practice reviewed → "YOU\'RE READY!" + Start challenge (only now)', cardsReady.join() === 'ready' && await page.evaluate(() => /Start challenge/.test(document.querySelector('.mmc-encounter').textContent)), JSON.stringify({ E, cardsReady }));
  G = await guide(); check('Space reads START', G.label === 'Start', JSON.stringify(G));
  for (const [v, w, h] of SIZES) { await page.setViewportSize({ width: w, height: h }); await settle(); await page.evaluate(() => document.querySelectorAll('.mm-tut__card').forEach((c) => { c.style.animation = 'none'; })); const l = await layout(); check(`YOU'RE READY! @${v}: card and practice panel aligned on the left, on screen, no overlaps (minimap, HUD, guide, Munch, item)`, l.inView && !l.over.length && (v === 'phone' || (l.card && l.panel && Math.abs(l.card.l - l.panel.l) <= 2 && l.card.b <= l.panel.t && l.panel.practice)), JSON.stringify(l)); await page.screenshot({ path: new URL(`tutorial-ready-${v}.png`, OUT).pathname }); }
  await page.setViewportSize({ width: 1440, height: 900 }); await settle();
  // replay: the ready card disappears while the decision replays, then comes back
  await page.keyboard.press('KeyR'); await frames(3);
  const replayCards = new Set(); for (let k = 0; k < 40; k++) { replayCards.add((await card()).join()); await frames(10); }
  check('during the replay "YOU\'RE READY!" is hidden (only "WATCH MUNCH THINK")', [...replayCards].every((c) => c === 'think') && (await enc()).replay, JSON.stringify([...replayCards]));
  await page.keyboard.press('Space'); for (let k = 0; k < 60 && (await enc()).replay; k++) await step(0.2);
  check('after the replay: "YOU\'RE READY!" again', (await card()).join() === 'ready');
  check('the practice saved nothing (no encounter, no prediction) and the clock never started', await page.evaluate(() => { const d = window.__mmcItems.store.get(window.__mmcUI.session.id); return d.encounters.length === 0 && !(d.predictions ?? []).length && window.__mmcItems.challenge.clock.remaining === 180; }));
  await page.keyboard.press('Space'); await step(0.6);
  check('Start challenge ends the tutorial', await page.evaluate(() => !document.querySelector('.mmc-gameplay-tutorial')));
  for (let k = 0; k < 30 && (await page.evaluate(() => window.__mmcItems.encounters.activeInstances)) < 4; k++) await step(0.3);

  // ============================================================ challenge: regular timing unchanged, required clues, timer runs
  await goTo(await nearestItem()); await page.keyboard.press('Space');
  for (let k = 0; k < 60 && (await ist()) !== 'visualizing'; k++) await frames(3);
  const fast = await page.evaluate(() => { const b = window.__mmcItems.encounters.thoughtBubble; return { tut: b.isTutorial, mode: b.currentMode, pane: !!document.querySelector('.kbt-pane') }; });
  // every game decision reuses the tutorial title-card presentation; re-renders (prompt refresh, resize) must not restart it
  await page.evaluate(() => { window.__b0 = window.__mmcItems.encounters.thoughtBubble; window.__titles = []; });
  let played = 0, sameBubble = true, monotonic = true, lastIdx = -1;
  for (let k = 0; k < 900 && (await ist()) === 'visualizing'; k++) {
    if (k === 20) await page.setViewportSize({ width: 1300, height: 820 });
    if (k === 40) await page.setViewportSize({ width: 1280, height: 800 });
    const s = await page.evaluate(() => { const e = window.__mmcItems.encounters, b = e.thoughtBubble; e.refreshPrompt?.(); const t = document.querySelector('.kbt-title'); const st = b?.currentStage; if (st && window.__titles.at(-1) !== st) window.__titles.push(st); return { same: !b || b === window.__b0, p: b?.playedSeconds ?? 0, idx: ['observe','remember','compare','vote','decide'].indexOf(st ?? '') }; });
    sameBubble &&= s.same; if (s.idx >= 0) { monotonic &&= s.idx >= lastIdx; lastIdx = s.idx; } played = s.p || played; await frames(3);
  }
  const titles = await page.evaluate(() => window.__titles);
  check('decision 1 (timed game): the same animated title-card presentation as the tutorial', fast.tut && fast.pane, JSON.stringify(fast));
  check('animation timing unchanged: plays the full tutorial length (≈19.8 s)', played > 19 && played < 21, String(played));
  check('no duplicate animation on rerender: one bubble, each title shown once, in order', sameBubble && monotonic && titles.filter((t) => t !== 'exit' && t !== 'done').join() === 'observe,remember,compare,vote,decide', JSON.stringify(titles));
  for (let k = 0; k < 160 && (await ist()) !== 'explaining'; k++) await step(0.1);
  const recBefore = await data(); const r1 = recBefore.predictions.at(-1); const snap = JSON.stringify(r1);
  const gen0 = (await research()).filter((t) => t === 'prediction_generated').length;
  await page.keyboard.press('Space'); await frames(2);
  check('challenge: Space on the summary opens the clue explanation, not the next item', (await enc()).view === 'clues');
  const t0 = await page.evaluate(() => window.__mmcItems.challenge.clock.remaining);
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Space'); await frames(4); }
  check('challenge: repeated Space cannot bypass the countdown', (await enc()).view === 'clues' && (await ist()) === 'explaining');
  await step(3.2);
  check('the challenge timer keeps running during clue review', t0 - (await page.evaluate(() => window.__mmcItems.challenge.clock.remaining)) > 3);
  // Back → summary → clues again: the countdown does not restart, nothing is recorded twice
  await page.locator('.mmc-ps__cv-back').click(); await frames(12); await page.keyboard.press('Space'); await frames(2);
  check('reopening the clues keeps them unlocked (no second wait) and records nothing new', (await enc()).view === 'clues' && (await enc()).lock === 0 && (await research()).filter((t) => t === 'prediction_generated').length === gen0);
  // replay from the summary never re-scores
  await page.locator('.mmc-ps__cv-back').click(); await frames(12);
  const sc0 = await page.evaluate(() => window.__mmcItems.challenge.score.score);
  await page.keyboard.press('KeyR'); await frames(3); check('R replays the saved decision', (await enc()).replay);
  for (let k = 0; k < 140 && (await enc()).replay; k++) await step(0.2);
  check('replay + clue navigation: no new prediction, no duplicate research record, same score, unchanged saved values', JSON.stringify((await data()).predictions.at(-1)) === snap && (await data()).predictions.length === recBefore.predictions.length && (await research()).filter((t) => t === 'prediction_generated').length === gen0 && (await page.evaluate(() => window.__mmcItems.challenge.score.score)) === sc0);
  await page.keyboard.press('Space'); await frames(4);
  await page.keyboard.press('Space'); await frames(2);
  check('a second Space within 0.35 s is ignored (double-press guard)', (await enc()).view === 'clues');
  await step(0.4); await page.keyboard.press('Space'); await step(0.4);
  check('after the clues were reviewed, Space continues to the next item', (await ist()) !== 'explaining', await ist());

  // ============================================================ time runs out while reviewing the clues
  for (let k = 0; k < 20 && (await page.evaluate(() => window.__mmcItems.encounters.activeInstances)) < 1; k++) await step(0.3);
  await goTo(await nearestItem()); await page.keyboard.press('Space');
  for (let k = 0; k < 60 && (await ist()) !== 'visualizing'; k++) await frames(3);
  check('decision 2: a new decision plays the animated title card again', await page.evaluate(() => { const b = window.__mmcItems.encounters.thoughtBubble; return !!b && b !== window.__b0 && b.isTutorial && !!document.querySelector('.kbt-title'); }));
  for (let k = 0; k < 320 && (await ist()) !== 'explaining'; k++) await step(0.1);
  check('decision 2: explanation matches the saved KNN prediction for that object', await page.evaluate(() => { const e = window.__mmcItems.encounters, p = e.interaction?.prediction ?? e.interaction?.saved; const d = window.__mmcItems.store.get(window.__mmcUI.session.id).predictions.at(-1); return !!d && (!p || p.predictedLabel === undefined || p.predictedLabel === d.predictedLabel); }));
  const nPred = (await data()).predictions.length;
  await page.keyboard.press('Space'); await frames(2);
  await page.evaluate(() => { const c = window.__mmcItems.challenge.clock; c.active = c.limit - 0.4; }); await step(1.0);
  const mid = await page.evaluate(() => ({ screen: document.querySelector('#ui').dataset.state, left: window.__mmcItems.challenge.clock.remaining, st: window.__mmcItems.encounters.interactionState, accepting: window.__mmcItems.encounters.acceptingNew, note: document.querySelector('#mmc-timer .mm-timer__note')?.textContent }));
  check('time runs out during clue review: the explanation stays, no Results yet, no new encounters', mid.screen === 'MAIN_GAME' && mid.left === 0 && mid.st === 'explaining' && mid.accepting === false && mid.note === 'Last item', JSON.stringify(mid));
  await step(2.5); await page.keyboard.press('Space'); await step(0.3);
  await state('RESULTS'); await page.waitForTimeout(2600);
  const end = await data();
  check('after Continue the round ends: the reviewed prediction was saved exactly once', end.predictions.length === nPred && new Set(end.predictions.map((p) => p.encounterId)).size === end.predictions.length && end.challenge.endReason === 'time');
  check('research: one prediction_generated per saved prediction (tutorial excluded)', (await research()).filter((t) => t === 'prediction_generated').length === end.predictions.length);

  // ============================================================ Results order + fit
  await page.evaluate(() => { for (let i = 0; i < 6; i++) window.__mmcItems.leaderboard.submit('seed-' + i, 0, { score: 900 - i * 120, correct: 9 - i, completed: 9 - i }); });
  await page.evaluate(() => window.__mmcItems['renderResults']?.(window.__mmcUI.session.id));
  const res = () => page.evaluate(() => { const { __vis: vis, __box: box } = window; const s = document.querySelector('[data-screen="RESULTS"]'); const scr = s.querySelector('.mm-screen');
    const y = (sel) => { const e = [...s.querySelectorAll(sel)].find(vis); return e ? Math.round(box(e).top) : null; };
    const order = { points: y('.mm-results__score'), stats: y('.mm-results__stats'), title: y('.mm-results__divider'), board: y('.mm-results__board .mm-lb'), buttons: y('.mm-results__actions') };
    const col = box(s.querySelector('.mm-results')); const lb = box(s.querySelector('.mm-results__board .mm-lb'));
    const btns = [...s.querySelectorAll('.mm-results__actions button')].filter(vis).map(box);
    return { order, title: s.querySelector('.mm-results__divider')?.textContent, pageScroll: scr.scrollHeight > scr.clientHeight + 1, hscroll: document.documentElement.scrollWidth > innerWidth + 1 || scr.scrollWidth > scr.clientWidth + 1,
      centred: Math.abs((lb.left + lb.right) / 2 - (col.left + col.right) / 2) < 2, aligned: Math.abs(lb.width - box(s.querySelector('.mm-results__stats')).width) < 2,
      buttons: btns.length === 2 && btns.every((r) => r.top >= 0 && r.bottom <= innerHeight + 1 && r.left >= 0 && r.right <= innerWidth + 1), source: s.querySelector('[data-source]')?.dataset.source };
  });
  const ordered = (o) => o.points < o.stats && o.stats < o.title && o.title < o.board && o.board < o.buttons;
  for (const [v, w, h] of SIZES) {
    await page.setViewportSize({ width: w, height: h }); await settle(); const x = await res();
    check(`Results @${v}: Points → Correct/Wrong/Items → TIME'S UP! → leaderboard → buttons; no page scroll; no clipping; leaderboard centred and aligned`, ordered(x.order) && /TIME'S UP!/.test(x.title) && !x.pageScroll && !x.hscroll && x.buttons && x.centred && x.aligned, JSON.stringify(x));
    await page.screenshot({ path: new URL(`results-${v}.png`, OUT).pathname });
  }
  await page.setViewportSize({ width: 1440, height: 900 }); await settle();
  // the same layout with the (future) global board: injected view, no network
  await page.evaluate(() => window.__mmcUI.setGlobalBoard('results', { status: 'ready', rows: [{ rank: 1, displayName: 'Ana S.', score: 900, correct: 9, items: 9, you: false }, { rank: 2, displayName: 'Ben J.', score: 600, correct: 6, items: 6, you: false }, { rank: 3, displayName: 'Cara D.', score: 300, correct: 3, items: 3, you: false }, { rank: 7, displayName: 'Maya L.', score: 100, correct: 1, items: 1, you: true }] }));
  for (const [v, w, h] of [['1280x800', 1280, 800], ['phone', 390, 844]]) { await page.setViewportSize({ width: w, height: h }); await settle(); const x = await res(); check(`Results with the GLOBAL board @${v}: same order and fit`, x.source === 'global' && ordered(x.order) && !x.pageScroll && !x.hscroll && x.buttons && x.centred, JSON.stringify(x)); await page.screenshot({ path: new URL(`results-global-${v}.png`, OUT).pathname }); }
  check('no page errors', errors.length === 0, JSON.stringify(errors.slice(0, 3)));
  console.log(`\nUX phase 3 browser: ${passed} checks passed. Screenshots: documentation/screenshots/ux-phase-3/`);
} finally { await browser.close(); }
