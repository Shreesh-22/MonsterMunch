// Global leaderboard end to end, fully LOCAL (never touches the real Supabase project or its leaderboard):
// two separate browser profiles ("devices") play real rounds against a local stand-in built from the real migration
// and the real Edge Function handler (tests/helpers/local-supabase.mjs). Covers: shared cross-device board,
// "First L." names only, offline → pending → uploaded once, deterministic ranking, duplicate/invalid rejection,
// no direct browser writes, public reads limited to approved fields. Starts its own Vite dev server (port 5176).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { completeTrainingForTest, skipGameplayTutorial } from './helpers/real-training.mjs';
import { startLocalSupabase } from './helpers/local-supabase.mjs';
const { chromium } = await import(process.env.MMC_PLAYWRIGHT_MODULE ?? 'playwright');
const GAME_PORT = 5176, GAME = `http://127.0.0.1:${GAME_PORT}`;
const OUT = new URL('../../documentation/screenshots/ux-phase-2/', import.meta.url); await mkdir(OUT, { recursive: true });
let passed = 0; const check = (name, ok, detail = '') => { if (!ok) { console.log('FAIL', name, detail); assert.fail(name); } passed++; console.log('PASS', name); };

const sb = await startLocalSupabase({ allowedOrigins: [GAME] });
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(GAME_PORT), '--strictPort', '--host', '127.0.0.1'], {
  cwd: fileURLToPath(new URL('..', import.meta.url)), stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, VITE_GLOBAL_LEADERBOARD: 'true', VITE_SUPABASE_URL: sb.url, VITE_SUPABASE_PUBLISHABLE_KEY: sb.key, VITE_COLLECT_NICKNAMES: 'true' } });
await new Promise((ok, bad) => { const t = setTimeout(() => bad(new Error('vite did not start')), 60000); vite.stdout.on('data', (d) => { if (/Local:|ready in/i.test(String(d))) { clearTimeout(t); ok(); } }); });
const control = async (path) => (await fetch(sb.url + '/__control/' + path)).json();
const browser = await chromium.launch(process.env.MMC_CHROME_CHANNEL === 'none' ? {} : { channel: process.env.MMC_CHROME_CHANNEL ?? 'chrome' });
// the shim blocks non-local URLs; the stand-in is local, so it is reachable (the real Supabase never is)

async function playRound(first, last, { offline = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const page = await ctx.newPage();
  page.setDefaultTimeout(240000); const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  const state = (s) => page.waitForFunction((s) => document.querySelector('#ui').dataset.state === s, s);
  const step = async (sec) => { for (let l = sec; l > 1e-6; l -= 0.2) await page.evaluate((c) => { const g = window.__mmc.game; for (let t = 0; t < c - 1e-6; t += 1 / 30) g.step(g.time + 1 / 30, 1 / 30, false); }, Math.min(0.2, l)); };
  await page.goto(GAME); await page.waitForFunction(() => window.__mmc && document.querySelector('#loading').hidden && window.__mmcItems, null, { timeout: 240000 });
  await page.evaluate(() => window.__mmc.game.renderer.setAnimationLoop(null));
  await page.fill('#mmc-first-name', first); await page.fill('#mmc-last-name', last); await page.press('#mmc-last-name', 'Enter'); await state('TUTORIAL');
  const t = page.locator('[data-screen="TUTORIAL"]'); for (let i = 0; i < 3; i++) await t.locator('[data-action="next"]').click({ noWaitAfter: true });
  await t.getByRole('button', { name: 'Finish', exact: true }).click({ noWaitAfter: true }); await state('TRAINING');
  await completeTrainingForTest(page);
  await page.locator('[data-screen="TRAINING_COMPLETE"] [data-action="begin-main-game"]').click(); await state('MAIN_GAME'); await step(0.3);
  await skipGameplayTutorial(page); await step(0.5);
  if (offline) await control('offline?on=1');
  for (let k = 0; k < 900 && (await page.evaluate(() => document.querySelector('#ui').dataset.state)) !== 'RESULTS'; k++) await step(0.2);
  await state('RESULTS');
  return { ctx, page, errors };
}
const board = (page, screen = 'RESULTS') => page.evaluate((screen) => { const s = document.querySelector(`[data-screen="${screen}"]`); const b = s.querySelector('.mm-results__board, .mm-ui:has(.mm-lb)') ?? s;
  const host = s.querySelector('[data-source]');
  return { source: host?.dataset.source, status: host?.dataset.status, title: s.querySelector('.mm-lb__title')?.textContent, note: s.querySelector('.mm-lb__note')?.textContent, mine: s.querySelector('.mm-lb__note')?.dataset.mine,
    rows: [...s.querySelectorAll('.mm-lb__row')].map((r) => ({ rank: +r.dataset.rank, name: r.querySelector('.mm-lb__name span')?.textContent, you: r.classList.contains('is-you') })), text: s.textContent }; }, screen);
const waitBoard = (page, status, screen = 'RESULTS') => page.waitForFunction(({ status, screen }) => document.querySelector(`[data-screen="${screen}"] [data-source]`)?.dataset.status === status, { status, screen }, { timeout: 60000 });

let A, B;
try {
  // ---------------------------------------------------------------- device A, online
  A = await playRound('Ana', 'Smith');
  await waitBoard(A.page, 'ready');
  let a = await board(A.page);
  check('device A: Results show the GLOBAL LEADERBOARD with the player as "Ana S." (YOU)', a.source === 'global' && /GLOBAL LEADERBOARD/.test(a.title) && a.rows.some((r) => r.name === 'Ana S.' && r.you), JSON.stringify(a));
  check('device A: the full last name is never shown', !/Smith/.test(a.text));
  let rows = (await control('state')).rows;
  check('server: one row, display name "Ana S." only — no full name, no research ids, no raw IP', rows.length === 1 && rows[0].display_name === 'Ana S.' && !JSON.stringify(rows).includes('Smith') && rows[0].client_hash === null && rows[0].duration_seconds >= 79 && rows[0].duration_seconds <= 81, JSON.stringify(rows));
  check('server: the submission body carried only the approved fields', (await control('state')).requests.filter((r) => r.path.includes('mmc-leaderboard-submit')).every((r) => Object.keys(JSON.parse(r.body)).sort().join() === 'correct,displayName,durationSeconds,items,score,submissionKey,wrong'));
  await A.page.screenshot({ path: new URL('global-leaderboard-results-1440x900.png', OUT).pathname });

  // ---------------------------------------------------------------- device B, offline at the end of the round
  B = await playRound('Ben', 'Jones', { offline: true });
  await B.page.waitForFunction(() => ['error'].includes(document.querySelector('[data-screen="RESULTS"] [data-source]')?.dataset.status), null, { timeout: 60000 });
  let b = await board(B.page);
  check('device B offline: friendly message, this device\'s board is shown (clearly labelled), nothing claimed as global', b.source === 'device' && /THIS DEVICE'S LEADERBOARD/.test(b.title) && /Couldn't reach the global leaderboard/.test(b.note), JSON.stringify(b));
  const q1 = await B.page.evaluate(() => JSON.parse(localStorage.getItem('mmc.leaderboard.global.v1')));
  check('device B offline: the result is kept on the device as pending (not lost), with a fixed idempotency key', q1.length === 1 && q1[0].state === 'pending' && q1[0].payload.displayName === 'Ben J.' && /^[0-9a-f-]{36}$/.test(q1[0].submissionKey), JSON.stringify(q1));
  check('server: nothing arrived while offline', (await control('state')).rows.length === 1);
  await B.page.screenshot({ path: new URL('global-leaderboard-offline-1440x900.png', OUT).pathname });
  // back online: opening the leaderboard from the main menu uploads the pending result once and shows the shared board
  await control('offline?on=0');
  await B.page.locator('[data-screen="RESULTS"] .mm-results__actions .mm-btn--ghost').click(); await B.page.waitForFunction(() => document.querySelector('#ui').dataset.state === 'MAIN_MENU');
  await B.page.locator('[data-screen="MAIN_MENU"] [data-action="leaderboard"]').click(); await waitBoard(B.page, 'ready', 'LEADERBOARD');
  b = await board(B.page, 'LEADERBOARD');
  check('device B back online: the main-menu GLOBAL LEADERBOARD shows players from both devices', b.source === 'global' && b.rows.map((r) => r.name).sort().join() === 'Ana S.,Ben J.', JSON.stringify(b));
  const q2 = await B.page.evaluate(() => JSON.parse(localStorage.getItem('mmc.leaderboard.global.v1')));
  check('device B: the pending result is now marked uploaded, with the same key', q2[0].state === 'submitted' && q2[0].submissionKey === q1[0].submissionKey && !!q2[0].entryId, JSON.stringify(q2));
  await B.page.screenshot({ path: new URL('global-leaderboard-menu-1440x900.png', OUT).pathname });
  // repeat flushes / reopening never duplicates
  await B.page.evaluate(() => window.__mmcItems.global.flush(true)); await B.page.evaluate(() => window.__mmcItems.global.flush(true));
  rows = (await control('state')).rows;
  check('no duplicate submissions: exactly one row per finished round', rows.length === 2 && rows.map((r) => r.display_name).sort().join() === 'Ana S.,Ben J.', JSON.stringify(rows.map((r) => r.display_name)));
  // ---------------------------------------------------------------- device A sees device B (cross-device)
  await A.page.locator('[data-screen="RESULTS"] .mm-results__actions .mm-btn--ghost').click(); await A.page.waitForFunction(() => document.querySelector('#ui').dataset.state === 'MAIN_MENU');
  await A.page.locator('[data-screen="MAIN_MENU"] [data-action="leaderboard"]').click(); await waitBoard(A.page, 'ready', 'LEADERBOARD');
  a = await board(A.page, 'LEADERBOARD');
  check('cross-device: device A sees Ben J. from device B on the same global leaderboard', a.rows.map((r) => r.name).sort().join() === 'Ana S.,Ben J.', JSON.stringify(a));
  // ranking: both scored the same → earliest result first, identical on both devices, every read
  check('ranking is deterministic and identical on both devices (tie → earliest first)', JSON.stringify(a.rows.map((r) => [r.rank, r.name])) === JSON.stringify(b.rows.map((r) => [r.rank, r.name])) && a.rows[0].name === 'Ana S.', JSON.stringify([a.rows, b.rows]));

  // ---------------------------------------------------------------- abuse attempts from a browser page (publishable key only)
  const abuse = await A.page.evaluate(async ({ url, key }) => {
    const post = async (path, body, extra = {}) => { const r = await fetch(url + path, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: key, ...extra }, body: JSON.stringify(body) }); return { status: r.status, body: await r.text() }; };
    const good = { displayName: 'Cara D.', score: 100, correct: 1, wrong: 0, items: 1, durationSeconds: 60, submissionKey: 'abcdefabcdefabcdef12' };
    return {
      directInsert: await post('/rest/v1/entries', { display_name: 'Hack E.', score: 2300, correct_count: 23, wrong_count: 0, items_completed: 23, duration_seconds: 80, submission_key_hash: 'a'.repeat(64), client_hash: 'b'.repeat(64) }),
      directRpcWrite: await post('/rest/v1/rpc/mmc_leaderboard_submit', { p_display_name: 'Hack E.', p_score: 2300, p_correct: 23, p_wrong: 0, p_items: 23, p_duration: 80, p_submission_key_hash: 'c'.repeat(64), p_client_hash: 'd'.repeat(64) }),
      fakeScore: await post('/functions/v1/mmc-leaderboard-submit', { ...good, score: 2300, submissionKey: 'abcdefabcdefabcdef13' }),
      fullName: await post('/functions/v1/mmc-leaderboard-submit', { ...good, displayName: 'Cara Diaz', submissionKey: 'abcdefabcdefabcdef14' }),
      first: await post('/functions/v1/mmc-leaderboard-submit', good), again: await post('/functions/v1/mmc-leaderboard-submit', good),
      read: await post('/rest/v1/rpc/mmc_leaderboard_top', { p_limit: 10 }),
    };
  }, { url: sb.url, key: sb.key });
  check('browser cannot insert rows directly or call the write function (permission denied)', abuse.directInsert.status === 403 && abuse.directRpcWrite.status === 403 && /permission denied/.test(abuse.directRpcWrite.body), JSON.stringify([abuse.directInsert, abuse.directRpcWrite]));
  check('impossible scores and full names are rejected by the server (422)', abuse.fakeScore.status === 422 && abuse.fullName.status === 422, JSON.stringify([abuse.fakeScore, abuse.fullName]));
  check('duplicate submission of the same round is idempotent (201 then 200, same entry)', abuse.first.status === 201 && abuse.again.status === 200 && JSON.parse(abuse.first.body).entryId === JSON.parse(abuse.again.body).entryId, JSON.stringify([abuse.first, abuse.again]));
  const readRows = JSON.parse(abuse.read.body);
  check('public reads return only rank, display name, score, correct, items (+ is_you)', readRows.length === 3 && readRows.every((r) => Object.keys(r).sort().join() === 'correct_count,display_name,is_you,items_completed,rank,score'), abuse.read.body);
  check('no page errors on either device', !A.errors.length && !B.errors.length, JSON.stringify([...A.errors, ...B.errors].slice(0, 3)));
  console.log(`\nGlobal leaderboard browser: ${passed} checks passed (local stand-in; the hosted project was not used).`);
} finally {
  await A?.ctx.close().catch(() => {}); await B?.ctx.close().catch(() => {}); await browser.close(); vite.kill(); await sb.close();
}
