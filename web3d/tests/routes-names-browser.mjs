// Browser checks for designated-route movement and the first/last name form (production build).
// Run against `npm run build && npm run preview` (port 4173) or set MMC_URL.
const { chromium } = await import(process.env.MMC_PLAYWRIGHT_MODULE ?? 'playwright');
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
const URL_ = process.env.MMC_URL ?? 'http://127.0.0.1:4173';
const output = new URL(process.env.MMC_SCREENSHOT_DIR ?? '../../documentation/screenshots/learning-improvements/', import.meta.url); await mkdir(output, { recursive: true });
const results = []; const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' ' + detail : '')); assert.ok(ok, `${name} ${detail}`); };
const browser = await chromium.launch({ headless: true });
const errors = [];
const open = async (viewport, init) => {
  const page = await browser.newPage({ viewport }); page.setDefaultTimeout(240000);
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript((init) => { localStorage.setItem('mmc.quality', 'low'); if (init) for (const [k, v] of Object.entries(init)) localStorage.setItem(k, v); }, init ?? null);
  await page.goto(URL_); await page.waitForFunction(() => window.__mmc && document.querySelector('#loading').hidden);
  await page.evaluate(() => window.__mmc.game.renderer.setAnimationLoop(null));
  return page;
};
const state = (page, s) => page.waitForFunction((s) => document.querySelector('#ui').dataset.state === s, s);
try {
  // ------------------------------------------------------------------ names
  let page = await open({ width: 1280, height: 800 });
  check('two required name fields replace the nickname field', await page.evaluate(() => !document.querySelector('#mmc-name') && document.querySelector('#mmc-first-name').required && document.querySelector('#mmc-last-name').required));
  check('fields are labelled First Name and Last Name', (await page.getByLabel('First Name').count()) === 1 && (await page.getByLabel('Last Name').count()) === 1);
  await page.locator('#mmc-session button[type="submit"]').click(); await state(page, 'MAIN_MENU');
  check('empty submit asks for both names', /first name and last name/.test(await page.locator('#mmc-validation').innerText()));
  check('invalid fields are marked for assistive technology', await page.evaluate(() => document.querySelector('#mmc-first-name').getAttribute('aria-invalid') === 'true' && document.querySelector('#mmc-last-name').getAttribute('aria-invalid') === 'true'));
  await page.fill('#mmc-first-name', 'Maya'); await page.fill('#mmc-last-name', 'L0pez'); await page.press('#mmc-last-name', 'Enter'); await state(page, 'MAIN_MENU');
  check('helpful message for an invalid last name', /last name can use letters/.test(await page.locator('#mmc-validation').innerText()) && await page.evaluate(() => document.activeElement.id === 'mmc-last-name'));
  await page.fill('#mmc-last-name', 'López');
  check('fixing a field clears its error', await page.evaluate(() => document.querySelector('#mmc-last-name').getAttribute('aria-invalid') === 'false'));
  await page.screenshot({ path: new URL('name-form-desktop.png', output).pathname });
  await page.press('#mmc-last-name', 'Enter'); await state(page, 'TUTORIAL');
  const saved = await page.evaluate(() => ({ session: window.__mmcUI.session, items: localStorage.getItem('mmc.items.v1') ?? '', research: Object.entries(localStorage).filter(([k]) => k.startsWith('mmc.research')).map(([, v]) => v).join('') }));
  check('session keeps a generated internal id and both names', /^[0-9a-f-]{36}$/.test(saved.session.id) && saved.session.firstName === 'Maya' && saved.session.lastName === 'López' && saved.session.displayName === 'Maya López');
  check('research journal and item records contain no names', !/Maya|López/.test(saved.research) && !/Maya|López/.test(saved.items), String(saved.research.length));
  await page.close();
  // legacy single-name save: found by first name, resumed, not rewritten
  const legacy = JSON.stringify({ version: 1, sessions: [{ id: '00000000-0000-4000-8000-000000000001', displayName: 'Sam', identityCollected: true, checkpoint: 'TUTORIAL', tutorialComplete: false, trainingComplete: false, lastSavedAt: '2026-10-01T10:00:00.000Z' }] });
  page = await open({ width: 390, height: 844 }, { 'mmc.sessions.v1': legacy });
  await page.fill('#mmc-first-name', 'Sam'); await page.fill('#mmc-last-name', 'Rivera'); await page.press('#mmc-last-name', 'Enter');
  await page.waitForFunction(() => !document.querySelector('#mmc-resume').hidden);
  check('older single-name adventure is found from the new form', /Welcome back/.test(await page.locator('#mmc-resume-message').innerText()));
  check('older save is untouched by the lookup', (await page.evaluate(() => localStorage.getItem('mmc.sessions.v1'))) === legacy);
  await page.screenshot({ path: new URL('name-form-mobile-returning.png', output).pathname });
  await page.locator('[data-action="continue-adventure"]').click(); await state(page, 'TUTORIAL');
  check('older adventure resumes with its original id', await page.evaluate(() => window.__mmcUI.session.id === '00000000-0000-4000-8000-000000000001' && window.__mmcUI.session.firstName === undefined));
  check('mobile form fits without horizontal scrolling', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await page.close();

  // ------------------------------------------------------------------ routes
  page = await open({ width: 1280, height: 800 });
  const routes = await page.evaluate(() => {
    const { grid, player, game } = window.__mmc;
    const out = { applied: grid.routesApplied, outline: !!game.routeOutline && game.routeOutline.geometry.index.count, spawn: grid.isWalkable(grid.spawn.x, grid.spawn.z) };
    // find an off-route lawn cell near the spawn and try to walk onto it from the adjacent route
    let lawn = null;
    for (let r = 4; r < 80 && !lawn; r++) for (let a = 0; a < 64; a++) { const x = grid.spawn.x + Math.cos(a / 64 * Math.PI * 2) * r * 0.5, z = grid.spawn.z + Math.sin(a / 64 * Math.PI * 2) * r * 0.5; const [i, j] = grid.cellOf(x, z); if (grid.cellOffRoute(i, j)) { lawn = { x, z }; break; } }
    out.lawn = lawn;
    player.position.set(lawn.x, 0, lawn.z); player.update(1 / 60);
    out.recovered = grid.isWalkable(player.position.x, player.position.z, 0.35) && player.recoveries >= 1;
    out.recoveredDistance = Math.hypot(player.position.x - lawn.x, player.position.z - lawn.z);
    return out;
  });
  check('route mask applied to the collision grid', routes.applied && routes.spawn);
  check('route outline geometry present', routes.outline > 600, String(routes.outline));
  check('player placed on a lawn is moved back to the nearest route', routes.recovered && routes.recoveredDistance < 5, routes.recoveredDistance.toFixed(2));
  // city view with outlines (UI hidden only for this screenshot)
  await page.addStyleTag({ content: '#ui{visibility:hidden!important}' });
  await page.evaluate(() => { const { player, grid, game } = window.__mmc; player.position.copy(grid.spawn); game.restore?.({ ...game.snapshot(), position: grid.spawn.clone() }); game.renderAt?.(2); });
  await page.screenshot({ path: new URL('route-outlines.png', output).pathname });
  check('developer route view is not present in production', await page.evaluate(() => !window.__mmc.game.scene.getObjectByName('RouteDebug')));
  check('no console errors', errors.length === 0, JSON.stringify(errors.slice(0, 3)));
  await writeFile(new URL('routes-names-report.json', output), JSON.stringify({ results, routes }, null, 2));
  console.log(`${results.length}/${results.length} route/name checks passed`);
} finally { await browser.close(); }
