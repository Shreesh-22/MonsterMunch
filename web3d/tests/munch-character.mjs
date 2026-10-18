// Rodin Munch integration test: run `npm run build && npx vite preview --port 4173` first.
// Uses the same Playwright setup as the other browser tests (MMC_PLAYWRIGHT_MODULE overrides the module).
const { chromium } = await import(process.env.MMC_PLAYWRIGHT_MODULE ?? 'playwright');
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { completeTrainingForTest, skipGameplayTutorial } from './helpers/real-training.mjs';
const BASE = process.env.MMC_URL ?? 'http://127.0.0.1:4173';
const output = new URL('../../documentation/screenshots/munch-character/', import.meta.url); await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const report = {}; const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log((ok ? 'PASS ' : 'FAIL ') + name + ' ' + detail); assert.ok(ok, `${name} ${detail}`); };

async function openGame(page, query = '') {
  page.setDefaultTimeout(180000);
  const glbRequests = [];
  page.on('request', (r) => { if (r.url().endsWith('.glb') && r.url().includes('/characters/')) glbRequests.push(r.url()); });
  await page.goto(`${BASE}/${query}`);
  await page.waitForFunction(() => window.__mmc && document.querySelector('#loading').hidden, null, { timeout: 120000 });
  // isolated test session (same fixture approach as tests/game-flow.mjs): reaches gameplay without shipped bypasses
  await page.locator('#mmc-first-name').fill('Munch').then(()=>page.locator('#mmc-last-name').fill('Test')); await page.locator('#mmc-last-name').press('Enter');
  await page.waitForFunction(() => document.querySelector('#ui').dataset.state === 'TUTORIAL');
  const tutorial = page.locator('[data-screen="TUTORIAL"]'); for (let i = 0; i < 3; i++) await tutorial.locator('[data-action="next"]').click({ noWaitAfter: true });
  await tutorial.getByRole('button', { name: 'Finish', exact: true }).click({ noWaitAfter: true });
  await page.waitForFunction(() => document.querySelector('#ui').dataset.state === 'TRAINING');
  await completeTrainingForTest(page);
  await page.locator('[data-action="begin-main-game"]').click({ noWaitAfter: true });
  await page.waitForFunction(() => document.querySelector('#ui').dataset.state === 'MAIN_GAME');
  await skipGameplayTutorial(page);
  return glbRequests;
}
const shot = async (page, name) => { await page.waitForTimeout(150); await page.screenshot({ path: new URL(name + '.png', output).pathname }); };
const clip = (page) => page.evaluate(() => window.__mmc.munch.currentClip);
const waitClip = (page, name, timeout = 180000) => page.waitForFunction((n) => window.__mmc.munch.currentClip === n, name, { timeout });

try {
  // ------------------------------------------------------------------ main run (MUNCH_SECTIONS=dev,fallback skips it)
  const SECTIONS = (process.env.MUNCH_SECTIONS ?? 'main,dev,fallback').split(',');
  if (SECTIONS.includes('main')) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = []; const consoleErrors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_TUNNEL_CONNECTION_FAILED|ERR_PROXY|ERR_NAME_NOT_RESOLVED/.test(m.text())) consoleErrors.push(m.text()); }); // offline/sandbox network failures for external resources are not game errors
  const glb = await openGame(page);
  await page.waitForTimeout(500);
  report.loaded = await page.evaluate(() => {
    const m = window.__mmc.munch; if (!m) return null;
    const THREE_Box = m.model.parent.constructor; void THREE_Box;
    let tris = 0, bones = 0; const tex = {}; let env = false, emissive = 0;
    m.model.traverse((o) => { if (o.isSkinnedMesh) { tris += o.geometry.index.count / 3; bones = o.skeleton.bones.length; const mat = o.material;
      for (const k of ['map', 'normalMap', 'metalnessMap', 'roughnessMap', 'emissiveMap']) tex[k] = !!(mat[k] && mat[k].image && mat[k].image.width);
      env = !!mat.envMap; emissive = mat.emissiveIntensity; } });
    return { name: m.object.name, clips: window.__mmc.munch.animator.missing, actions: window.__mmc.munch.animator.mixer._actions.length, tris, bones, tex, env, emissive,
      handBone: m.hand?.bone.name ?? null, dev: !!document.querySelector('#mmc-dev-anim') };
  });
  check('GLB loads as the player character', report.loaded && report.loaded.name === 'PlayerMunch');
  check('all nine clips detected', report.loaded.clips.length === 0 && report.loaded.actions === 9, JSON.stringify(report.loaded.clips));
  check('30k triangles, 24 bones', report.loaded.tris === 30000 && report.loaded.bones === 24);
  check('all PBR + emissive textures present', Object.values(report.loaded.tex).every(Boolean), JSON.stringify(report.loaded.tex));
  check('Munch-only environment reflection set', report.loaded.env);
  check('emissive eye active', report.loaded.emissive >= 1);
  check('hand.L bone located', /^hand\.?L$/.test(report.loaded.handBone ?? ''), report.loaded.handBone);
  check('dev panel absent in production build without ?devAnim', report.loaded.dev === false);

  report.geometry = await page.evaluate(() => {
    const { munch, player, grid } = window.__mmc; const obj = munch.object;
    // Box of the posed, skinned mesh in world space
    const pts = []; munch.model.traverse((o) => { if (o.isSkinnedMesh) { const v = o.geometry.attributes.position; const p = o.position.clone();
      for (let i = 0; i < v.count; i += 7) { p.fromBufferAttribute(v, i); o.applyBoneTransform(i, p); p.applyMatrix4(o.matrixWorld); pts.push(p.clone()); } } });
    let minY = Infinity, maxY = -Infinity; for (const p of pts) { minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
    const ground = grid.heightAt(player.position.x, player.position.z);
    // facing: heading 0 must face +Z. Munch's robotic hand is on his LEFT, which is +X when facing +Z.
    const hand = munch.hand.bone.getWorldPosition(obj.position.clone());
    return { height: +(maxY - minY).toFixed(3), feet: +(minY - ground).toFixed(3), parentScale: obj.scale.toArray(), modelScale: munch.model.scale.toArray(),
      handLocalX: +(hand.x - obj.position.x).toFixed(3), heading: player.facingRadians, spawn: grid.spawn.toArray(), pos: player.position.toArray() };
  });
  check('default 1.5× visual scale: ≈2.18 m tall (posed)', Math.abs(report.geometry.height - 1.45 * 1.5) < 0.1, report.geometry.height);
  check('feet on the ground (±6 cm)', Math.abs(report.geometry.feet) < 0.06, report.geometry.feet);
  check('player entity unscaled; uniform 1.5× on the model node only', report.geometry.parentScale.every((s) => s === 1) && report.geometry.modelScale.every((s) => s === 1.5));
  check('spawns at the existing spawn point', Math.hypot(report.geometry.pos[0] - report.geometry.spawn[0], report.geometry.pos[2] - report.geometry.spawn[2]) < 0.01);
  check('faces +Z at heading 0 (robotic hand on +X)', Math.abs(report.geometry.heading) < 1e-6 && report.geometry.handLocalX > 0.2, report.geometry.handLocalX);
  check('GLB requested exactly once', glb.length === 1, glb.length);
  await waitClip(page, 'Idle'); check('Idle when stationary', (await clip(page)) === 'Idle');
  await page.evaluate(() => window.__mmc.game['viewWidth'] = 36); await shot(page, '01_munch_city_default_36m');
  await page.keyboard.press('KeyQ'); await page.keyboard.press('KeyQ'); await page.keyboard.press('KeyQ'); await page.keyboard.press('KeyQ'); await page.keyboard.press('KeyQ');
  await shot(page, '02_munch_standing_16m');

  // ------------------------------------------------------------------ movement → locomotion
  const changes = await page.evaluate(() => { window.__clipLog = []; const a = window.__mmc.munch.animator; const prev = a.onChange; a.onChange = (c, l) => { window.__clipLog.push(c); prev(c, l); }; return true; });
  void changes;
  const before = await page.evaluate(() => window.__mmc.player.position.toArray());
  await page.keyboard.down('KeyD'); await waitClip(page, 'Walk'); await page.waitForTimeout(700);
  const walkState = await page.evaluate(() => { const a = window.__mmc.munch.animator.action('Walk'); return { clip: window.__mmc.munch.currentClip, ts: a.timeScale, heading: window.__mmc.player.facingRadians, objRot: window.__mmc.munch.object.rotation.y }; });
  await shot(page, '03_munch_walking');
  check('Walk while walking', walkState.clip === 'Walk');
  check('model rotation = controller heading', Math.abs(walkState.heading - walkState.objRot) < 1e-6);
  await page.keyboard.down('ShiftLeft'); await waitClip(page, 'Run'); await page.waitForTimeout(500); await shot(page, '04_munch_running');
  check('Run while running (Shift)', (await clip(page)) === 'Run');
  await page.keyboard.up('ShiftLeft'); await waitClip(page, 'Walk');
  await page.keyboard.up('KeyD'); await waitClip(page, 'Idle');
  const after = await page.evaluate(() => window.__mmc.player.position.toArray());
  const log = await page.evaluate(() => window.__clipLog);
  check('movement still works', Math.hypot(after[0] - before[0], after[2] - before[2]) > 1, JSON.stringify({ before, after }));
  check('locomotion order Idle→Walk→Run→Walk→Idle without flicker', JSON.stringify(log) === JSON.stringify(['Walk', 'Run', 'Walk', 'Idle']), JSON.stringify(log));
  check('no actions created during transitions', (await page.evaluate(() => window.__mmc.munch.animator.mixer._actions.length)) === 9);
  report.collision = await page.evaluate(() => { const { player, grid } = window.__mmc; return { walkable: grid.isWalkable(player.position.x, player.position.z, player.config.radius), radius: player.config.radius }; });
  check('player stays on walkable cells (existing collision radius)', report.collision.walkable && report.collision.radius === 0.35);
  const cam = await page.evaluate(() => { const g = window.__mmc.game; return g['camTarget'].distanceTo(window.__mmc.player.position); });
  check('camera follows the player', cam < 0.6, cam);
  const mapT = await page.evaluate(() => document.querySelector('.mmc-map-player')?.getAttribute('transform'));
  check('minimap player marker present', !!mapT, mapT);

  // ------------------------------------------------------------------ gameplay clips
  await page.evaluate(() => { window.__clipLog = []; });
  await page.evaluate(() => void window.__mmc.munch.playThinking());
  await waitClip(page, 'Thinking'); await page.waitForTimeout(400); await shot(page, '05_munch_thinking');
  const loops = await page.evaluate(() => new Promise((res) => { const a = window.__mmc.munch.animator.action('Thinking'); let wraps = 0, last = a.time; const t = setInterval(() => { if (a.time < last) wraps++; last = a.time; if (wraps >= 1) { clearInterval(t); res({ wraps, clip: window.__mmc.munch.currentClip }); } }, 30); setTimeout(() => { clearInterval(t); res({ wraps, clip: window.__mmc.munch.currentClip }); }, 150000); }));
  check('Thinking loops', loops.wraps >= 1 && loops.clip === 'Thinking', JSON.stringify(loops));

  for (const [fn, name, file, mid] of [['playEating', 'Eating', '06_munch_eating', 0.9], ['playHappy', 'Happy', '07_munch_happy', 0.5], ['playCoughPuke', 'CoughPuke', '08_munch_coughpuke', 1.4], ['playConfused', 'Confused', '09_munch_confused', 1.3]]) {
    await page.evaluate(([fn]) => { window.__done = null; window.__mmc.munch[fn]().then((d) => (window.__done = d)); }, [fn]);
    await waitClip(page, name);
    await page.waitForFunction(([n, t]) => window.__mmc.munch.animator.action(n).time >= t, [name, mid], { timeout: 180000 });
    await shot(page, file);
    await page.waitForFunction(() => window.__done !== null, null, { timeout: 180000 });
    const st = await page.evaluate(([n]) => ({ done: window.__done, clip: window.__mmc.munch.currentClip, loop: window.__mmc.munch.animator.action(n).loop }), [name]);
    check(`${name} plays once and returns to Idle`, st.done === true && st.clip === 'Idle' && st.loop === 2200 /* THREE.LoopOnce */, JSON.stringify(st));
  }

  // ------------------------------------------------------------------ sequences (animation only)
  const seq = {};
  for (const [o, expect] of [['correct-eat', ['Thinking', 'Eating', 'Happy', 'Idle']], ['incorrect-eat', ['Thinking', 'Eating', 'CoughPuke', 'Idle']], ['correct-reject', ['Thinking', 'Happy', 'Idle']], ['incorrect-reject', ['Thinking', 'Confused', 'Idle']]]) {
    seq[o] = await page.evaluate((o) => new Promise((res) => { const a = window.__mmc.munch.animator; window.__clipLog = []; window.__mmc.munch.playOutcome(o, { think: 0.6 }).then((d) => res({ done: d, log: window.__clipLog.slice() })); }), o);
    check(`sequence ${o}`, seq[o].done === true && JSON.stringify(seq[o].log) === JSON.stringify(expect), JSON.stringify(seq[o]));
  }
  const saves = await page.evaluate(() => localStorage.getItem('mmc.sessions.v1'));
  report.sessionUnchangedBySequences = saves;

  // ------------------------------------------------------------------ food attachment
  const attach = await page.evaluate(async () => {
    const m = window.__mmc.munch, scene = window.__mmc.game.scene;
    const make = () => { const g = new (window.__mmc.munch.object.constructor)(); g.name = 'TestItem'; scene.add(g); return g; };
    const item = make(); const out = {};
    const p = m.playEating({ item });
    await new Promise((r) => { const t = setInterval(() => { if (m.animator.action('Eating').time > 0.5) { clearInterval(t); r(); } }, 20); });
    out.attachedToHand = item.parent === m.hand.bone; out.visibleWhileHeld = item.visible;
    out.done = await p; out.afterParent = item.parent === scene; out.afterVisible = item.visible; out.handEmpty = m.hand.item === null;
    // interrupted Eating must release the item back to its original parent
    const item2 = make(); void m.playEating({ item: item2 });
    await new Promise((r) => { const t = setInterval(() => { if (m.animator.action('Eating').time > 0.6) { clearInterval(t); r(); } }, 20); });
    out.held2 = item2.parent === m.hand.bone; m.stopAnimation();
    out.released2 = item2.parent === scene && m.hand.item === null;
    item.removeFromParent(); item2.removeFromParent();
    out.boneChildrenClean = m.hand.bone.children.every((c) => c.isBone);
    return out;
  });
  check('item attaches to hand.L during Eating', attach.attachedToHand && attach.visibleWhileHeld, JSON.stringify(attach));
  check('item consumed (hidden) and detached at the end', attach.done && attach.afterParent && attach.afterVisible === false && attach.handEmpty);
  check('interrupted Eating releases the item', attach.held2 && attach.released2 && attach.boneChildrenClean);

  // ------------------------------------------------------------------ movement cancels previews
  await page.evaluate(() => void window.__mmc.munch.playThinking()); await waitClip(page, 'Thinking');
  await page.keyboard.down('KeyW'); await waitClip(page, 'Walk'); await page.keyboard.up('KeyW'); await waitClip(page, 'Idle');
  check('moving cancels a gameplay clip (movement keeps authority)', true);

  // ------------------------------------------------------------------ pause freezes animation; save/restore
  await page.keyboard.press('Escape'); await page.waitForFunction(() => document.querySelector('#ui').dataset.state === 'PAUSED');
  const t0 = await page.evaluate(() => window.__mmc.munch.animator.action('Idle').time); await page.waitForTimeout(700);
  const t1 = await page.evaluate(() => window.__mmc.munch.animator.action('Idle').time);
  check('animation frozen while paused', t0 === t1, `${t0} ${t1}`);
  await page.locator('[data-screen="PAUSED"] [data-action="resume"]').click({ noWaitAfter: true }); await page.waitForFunction(() => document.querySelector('#ui').dataset.state === 'MAIN_GAME');
  await page.waitForTimeout(400);
  check('animation resumes after pause', (await page.evaluate(() => window.__mmc.munch.animator.action('Idle').time)) !== t1);
  const restore = await page.evaluate(() => { const g = window.__mmc.game; const snap = g.snapshot(); snap.position.set(-34, snap.position.y, 0); g.restore(snap); return new Promise((r) => setTimeout(() => r({ p: window.__mmc.munch.object.position.toArray(), json: JSON.stringify(g.snapshot()) }), 400)); });
  check('character appears at a restored position', Math.abs(restore.p[0] + 34) < 0.01 && Math.abs(restore.p[2]) < 0.01, JSON.stringify(restore.p));
  check('snapshot format unchanged (position/viewWidth/night/time)', /^\{"position":\{"x":[-\d.e]+,"y":[-\d.e]+,"z":[-\d.e]+\},"viewWidth":[\d.]+,"night":[\d.]+,"time":[\d.e]+\}$/.test(restore.json), restore.json);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('mmc.sessions.v1')));
  check('session save format untouched (version 1, no animation data)', saved.version === 1 && !JSON.stringify(saved).includes('Munch'.toLowerCase() + 'Anim'));
  await page.evaluate(() => { const g = window.__mmc.game; const s = g.snapshot(); s.position.copy(window.__mmc.grid.spawn); g.restore(s); });

  // night: eye still glows, reflections dimmed
  await page.keyboard.press('KeyN'); await page.waitForFunction(() => window.__mmc.game.night > 0.97); await page.waitForTimeout(300); await shot(page, '10_munch_night');
  const night = await page.evaluate(() => { let e = 0, i = 0; window.__mmc.munch.model.traverse((o) => { if (o.isSkinnedMesh) { e = o.material.emissiveIntensity; i = o.material.envMapIntensity; } }); return { e, i }; });
  check('night: reflections dimmed, eye glow kept', night.i < 0.3 && night.e >= 1, JSON.stringify(night));
  await page.keyboard.press('KeyN'); await page.waitForFunction(() => window.__mmc.game.night < 0.03);

  report.perf = await page.evaluate(() => new Promise((res) => { const r = window.__mmc.game.renderer; const t0 = performance.now(); let frames = 0; const loop = () => { frames++; if (performance.now() - t0 < 4000) requestAnimationFrame(loop); else res({ fps: +(frames / 4).toFixed(1), calls: r.info.render.calls, triangles: r.info.render.triangles, geometries: r.info.memory.geometries, textures: r.info.memory.textures }); }; requestAnimationFrame(loop); }));
  check('no page errors', errors.length === 0, JSON.stringify(errors));
  check('no console errors', consoleErrors.length === 0, JSON.stringify(consoleErrors));
  await page.close();
  }

  // ------------------------------------------------------------------ developer panel (?devAnim=1), hidden by default
  if (SECTIONS.includes('dev')) {
  const dev = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await openGame(dev, '?devAnim=1');
  check('dev panel exists but hidden by default', await dev.evaluate(() => { const p = document.querySelector('#mmc-dev-anim'); return !!p && p.hidden; }));
  await dev.evaluate(() => window.__mmc.game['canvas'] ?? null); await dev.keyboard.press('Backquote');
  check('backquote opens the dev panel', await dev.evaluate(() => !document.querySelector('#mmc-dev-anim').hidden));
  for (let i = 0; i < 5; i++) await dev.keyboard.press('KeyQ');
  await dev.locator('#mmc-dev-anim [data-seq="correct-eat"]').click({ noWaitAfter: true });
  await dev.waitForFunction(() => window.__mmc.munch.currentClip === 'Eating', null, { timeout: 180000 });
  await dev.waitForFunction(() => window.__mmc.munch.animator.action('Eating').time > 0.8, null, { timeout: 180000 });
  await shot(dev, '11_dev_panel_correct_eat');
  await dev.waitForFunction(() => window.__mmc.munch.currentClip === 'Idle', null, { timeout: 180000 });
  check('dev buttons do not steal movement keys', await dev.evaluate(() => document.activeElement === document.body || document.activeElement?.tagName === 'CANVAS'));
  await dev.keyboard.press('Backquote');
  check('dev panel toggles closed', await dev.evaluate(() => document.querySelector('#mmc-dev-anim').hidden));
  await dev.close();
  }

  // ------------------------------------------------------------------ fallback: GLB unavailable
  if (SECTIONS.includes('fallback')) {
  const fb = await browser.newPage({ viewport: { width: 1280, height: 800 } }); const fbErrors = []; const fbLogs = [];
  fb.on('pageerror', (e) => fbErrors.push(e.message)); fb.on('console', (m) => { if (m.type() === 'error') fbLogs.push(m.text()); });
  await fb.route('**/characters/munch/*.glb', (r) => r.abort());
  await openGame(fb);
  const fbState = await fb.evaluate(() => ({ name: window.__mmc.character.object.name, munch: !!window.__mmc.munch, api: typeof window.__mmc.game.characterAnimations.playEating }));
  const fbBefore = await fb.evaluate(() => window.__mmc.player.position.toArray()); await fb.keyboard.down('KeyD'); await fb.waitForFunction((b) => Math.hypot(window.__mmc.player.position.x - b[0], window.__mmc.player.position.z - b[2]) > 1.5, fbBefore, { timeout: 180000 }).catch(() => {}); await fb.keyboard.up('KeyD');
  const fbAfter = await fb.evaluate(() => window.__mmc.player.position.toArray());
  check('fallback placeholder used when the GLB fails', fbState.name === 'PlayerPlaceholder' && !fbState.munch && fbState.api === 'function', JSON.stringify(fbState));
  check('fallback logs a useful error', fbLogs.some((l) => l.includes('[Munch] could not load')), JSON.stringify(fbLogs));
  check('fallback movement works, no crash', fbErrors.length === 0 && Math.hypot(fbAfter[0] - fbBefore[0], fbAfter[2] - fbBefore[2]) > 1, JSON.stringify({ fbErrors, fbBefore, fbAfter }));
  await fb.close();
  }
} finally {
  await writeFile(new URL('report.json', output), JSON.stringify({ report, results }, null, 1));
  console.log(JSON.stringify({ passed: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok), report }, null, 1));
  await browser.close();
}
