// End-to-end test of the 33-item integration: asset loading/caching, Training Lab, main-game encounters, Munch
// interaction, persistence and resume. Run against `npm run build && npm run preview` (port 4173) or set MMC_URL.
const { chromium } = await import(process.env.MMC_PLAYWRIGHT_MODULE ?? 'playwright');
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
const URL_ = process.env.MMC_URL ?? 'http://127.0.0.1:4173';
const output = new URL('../../documentation/screenshots/knn/', import.meta.url); await mkdir(output, { recursive: true });
const results = []; const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' ' + detail : '')); assert.ok(ok, `${name} ${detail}`); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(240000);
const errors = []; let navigating = false;
// requests aborted by our own page reloads (e.g. background item preloads) are not application errors
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !(navigating && /Failed to fetch|aborted/i.test(m.text()))) errors.push(m.text()); });
// Headless software WebGL renders the city at well under 1 fps, so gameplay time is advanced deterministically
// (the same Game.step the real loop uses, without rendering) instead of waiting in real time.
const advance = (seconds) => page.evaluate(async (seconds) => { const g = window.__mmc.game; window.__knnClips ??= []; window.__knnHeld ??= []; for (let t = 0; t < seconds; t += 1 / 30) {g.step(g.time + 1 / 30, 1 / 30, false);if(window.__knnClips.at(-1)!==g.munchCharacter?.currentClip)window.__knnClips.push(g.munchCharacter?.currentClip);if(g.munchCharacter?.hand?.item)window.__knnHeld.push(g.munchCharacter.hand.item.parent.name);await Promise.resolve();} }, seconds);
const state = (s) => page.waitForFunction((s) => document.querySelector('#ui').dataset.state === s, s);
const shot = async (name, el) => { await page.waitForTimeout(150); await page.evaluate(()=>window.__mmc.game.step(window.__mmc.game.time,.001,true)); await (el ? page.locator(el).screenshot({ path: new URL(name + '.png', output).pathname }) : page.screenshot({ path: new URL(name + '.png', output).pathname })); };
const load = async () => { navigating = true; await page.goto(URL_); await page.waitForFunction(() => window.__mmc && document.querySelector('#loading').hidden && window.__mmcItems); await page.evaluate(()=>window.__mmc.game.renderer.setAnimationLoop(null)); navigating = false; };
await page.addInitScript(()=>{localStorage.setItem('mmc.quality','low');Object.defineProperty(crypto,'randomUUID',{value:()=> 'knn-browser-session-v1'});});
const training = () => page.locator('[data-screen="TRAINING"]');
try {
  await load(); await state('MAIN_MENU');
  // ---------------------------------------------------------------- 1-5 asset loading
  const assets = await page.evaluate(async () => {
    const it = window.__mmcItems; const ids = it.catalog.ids; const before = it.assets.requests;
    await it.assets.preload(ids); const first = it.assets.requests - before;
    await it.assets.preload(ids); const second = it.assets.requests - before - first;
    const failed = ids.filter((id) => it.assets.hasFailed(id));
    const a = await it.assets.createInstance('apple'), b = await it.assets.createInstance('apple');
    let meshA = null, meshB = null; a.traverse((o) => { if (o.isMesh && !meshA) meshA = o; }); b.traverse((o) => { if (o.isMesh && !meshB) meshB = o; });
    let mats = 0, missingMat = []; for (const id of ids) { const t = await it.assets.load(id); t.traverse((o) => { if (o.isMesh) { const m = Array.isArray(o.material) ? o.material : [o.material]; mats += m.length; if (m.some((x) => !x)) missingMat.push(id); } }); }
    const truthRes = await fetch('assets/items/ground_truth.json').then((r) => r.json());
    return { count: ids.length, first, second, failed, shared: meshA.geometry === meshB.geometry && meshA.material === meshB.material, distinct: meshA !== meshB, mats, missingMat,
      truthIds: Object.keys(truthRes.labels).sort().join() === [...ids].sort().join(), urls: it.catalog.items.map((i) => i.modelUrl) };
  });
  check('33 catalog entries', assets.count === 33);
  check('all 33 GLBs load', assets.failed.length === 0, JSON.stringify(assets.failed));
  check('each GLB requested once', assets.first === 33 && assets.second === 0, `${assets.first}/${assets.second}`);
  check('instances share geometry/materials', assets.shared && assets.distinct);
  check('all metadata ids resolve to the answer key', assets.truthIds);
  check('no missing materials', assets.missingMat.length === 0 && assets.mats > 33);
  check('model URLs never encode the answer', assets.urls.every((u) => /^assets\/items\/models\/[a-z_]+\.glb$/.test(u) && !/food/.test(u.replace(/models\/.*$/, ''))));
  // ---------------------------------------------------------------- 6-13 training
  await page.locator('#mmc-name').fill('Item Tester'); await page.locator('#mmc-name').press('Enter'); await state('TUTORIAL');
  const t = page.locator('[data-screen="TUTORIAL"]'); for (let i = 0; i < 3; i++) await t.locator('[data-action="next"]').click({ noWaitAfter: true });
  await t.getByRole('button', { name: 'Finish', exact: true }).click({ noWaitAfter: true }); await state('TRAINING');
  check('Training opens', await training().isVisible());
  check('no skip control in Training', (await page.evaluate(() => [...document.querySelectorAll('#ui button')].filter((b) => /skip/i.test(b.textContent) && b.getClientRects().length).length)) === 0);
  await page.waitForFunction(() => window.__mmcItems.training.currentItemId && window.__mmcItems.training.preview.frames > 5);
  const view = await page.evaluate(() => {
    const el = document.querySelector('[data-screen="TRAINING"]'); const canvas = el.querySelector('.mmc-item-preview__canvas');
    return { name: el.querySelector('.mmc-item-name').textContent, cards: [...el.querySelectorAll('.mmc-feature-card')].map((c) => c.dataset.feature), canvas: !!canvas && canvas.getClientRects().length > 0 && canvas.width > 50,
      order: window.__mmcItems.training.trainingRecord.order, text: el.innerText, html: el.innerHTML };
  });
  check('3D item displays', view.canvas);
  check('item name displays', view.name.length > 0, view.name);
  check('5 feature cards (smell, texture, softness, color, shape)', view.cards.join() === 'smell,texture,softness,color,shape', view.cards.join());
  check('answer not revealed before choice', !/not_food|non_food|isFood|ground.?truth|correct/i.test(view.html) && !/\b(is|=)\s*(a )?(food|not food)\b/i.test(view.text.replace(/Food or Not Food/g, '')));
  const truth = await page.evaluate(() => fetch('assets/items/ground_truth.json').then((r) => r.json()));
  const order = view.order; const food = order.filter((id) => truth.labels[id] === 'food').length;
  check('balanced selection (10 items, 5 food / 5 non-food)', order.length === 10 && food === 5 && new Set(order).size === 10, `food=${food}`);
  const pairs = truth.lookalikePairs.filter((p) => order.includes(p.food) && order.includes(p.lookalike)).length;
  check('includes confusing look-alike pairs', pairs >= 2, `pairs=${pairs}`);
  await page.evaluate(() => window.__mmcItems.training.preview.render(0.5)); await shot('training-item', '[data-screen="TRAINING"] .mmc-app-panel');
  // answer: deliberately mixed choices (including "wrong" ones) — they must be stored exactly as chosen
  const choices = order.map((id, i) => (i % 3 === 0 ? 'non-food' : 'food'));
  for (let i = 0; i < 3; i++) {
    await page.waitForFunction((i) => window.__mmcItems.training.currentItemId === window.__mmcItems.training.trainingRecord.order[i] && !document.querySelector('[data-screen="TRAINING"] .mmc-classify').disabled, i);
    await page.keyboard.press(choices[i] === 'food' ? 'Digit1' : 'Digit2');
    await page.waitForFunction((n) => window.__mmcItems.training.trainingRecord.responses.length === n, i + 1);
  }
  // reload mid-training → resume at item 4 with the same order
  await load(); await state('MAIN_MENU'); await page.locator('#mmc-name').fill('Item Tester'); await page.locator('#mmc-name').press('Enter');
  await page.locator('[data-action="continue-adventure"]').click(); await state('TRAINING');
  await page.waitForFunction(() => window.__mmcItems.training.currentItemId);
  const resumed = await page.evaluate(() => ({ order: window.__mmcItems.training.trainingRecord.order, current: window.__mmcItems.training.currentItemId, n: window.__mmcItems.training.trainingRecord.responses.length }));
  check('resume keeps order and continues at item 4', resumed.order.join() === order.join() && resumed.current === order[3] && resumed.n === 3);
  for (let i = 3; i < order.length; i++) {
    await page.waitForFunction((i) => window.__mmcItems.training.currentItemId === window.__mmcItems.training.trainingRecord.order[i] && !document.querySelector('[data-screen="TRAINING"] .mmc-classify').disabled, i);
    if (i === 5) { const pressed = await page.evaluate(() => { const b = document.querySelector('[data-screen="TRAINING"] .mmc-classify[data-value="food"]'); b.click(); b.click(); return true; }); check('double click records once', pressed); }
    else await training().locator(`.mmc-classify[data-value="${choices[i]}"]`).click({ noWaitAfter: true });
    if (i === 5) choices[5] = 'food';
    if (i < order.length - 1) await page.waitForFunction((n) => window.__mmcItems.training.trainingRecord.responses.length === n, i + 1);
  }
  await state('TRAINING_COMPLETE');
  const saved = await page.evaluate(() => ({ items: JSON.parse(localStorage.getItem('mmc.items.v1')), sessions: JSON.parse(localStorage.getItem('mmc.sessions.v1')).sessions, id: window.__mmcUI.session.id }));
  const rec = saved.items.sessions[saved.id].training;
  check('student responses recorded exactly as chosen', rec.responses.map((r) => r.studentLabel).join() === choices.join() && rec.responses.length === 10);
  check('responses keep order, ids and features shown', rec.responses.every((r, i) => r.order === i && r.itemId === order[i] && r.featuresShown && r.featuresShown.smell));
  check('training completion saved', rec.completed && saved.sessions.find((s) => s.id === saved.id).trainingComplete === true);
  check('completion screen reports the example count', /10 examples/.test(await page.locator('[data-screen="TRAINING_COMPLETE"]').innerText()));
  const examples = await page.evaluate(() => window.__mmcItems.store.studentExamples(window.__mmcUI.session.id));
  check('student examples for KNN contain no ground truth', examples.length === 10 && examples.every((e) => !('trueLabel' in e) && !('groundTruth' in e) && (e.studentLabel === 'food' || e.studentLabel === 'non-food')));
  const modelSaved=await page.evaluate(()=>window.__mmcItems.store.get(window.__mmcUI.session.id).knn);
  check('KNN fitted to the 10 student labels, K=3, versioned vectors', modelSaved.k===3&&modelSaved.examples.length===10&&modelSaved.vectors.length===10&&modelSaved.encodingVersion==='item-clues-tokens-dimensions-v1'&&modelSaved.examples.every((e,i)=>e.studentLabel===choices[i]));
  await page.locator('[data-action="begin-main-game"]').click();await state('MAIN_GAME');await advance(2);
  await page.waitForFunction(()=>window.__mmcItems.encounters?.activeInstances===4);
  check('23 unseen game items, 4 encounter locations',await page.evaluate(()=>window.__mmcItems.encounters.remaining===23&&window.__mmcItems.encounters.slots.length===4));
  check('walkable encounter locations',await page.evaluate(()=>window.__mmcItems.encounters.slots.every(s=>window.__mmc.grid.isWalkable(s.position.x,s.position.z,.9))));
  check('Munch default scale preserved at 1.5',await page.evaluate(()=>window.__mmc.munch.scale===1.5));
  const goTo=async index=>{await page.evaluate(index=>{const s=window.__mmcItems.encounters.slots[index],g=window.__mmc.grid;window.__mmc.player.position.set(s.position.x,g.heightAt(s.position.x,s.position.z),s.position.z);},index);await advance(.2);};
  await goTo(0);await page.keyboard.press('Space');await advance(.3);
  check('Space begins Thinking without Feed/Leave choices',await page.evaluate(()=>window.__mmcItems.encounters.interactionState==='thinking'&&window.__mmc.munch.currentClip==='Thinking'&&!/Feed Munch|Leave it/.test(document.querySelector('.mmc-encounter').textContent)));
  await page.keyboard.press('Escape');await state('PAUSED');const paused=await page.evaluate(()=>window.__mmc.munch.animator.action('Thinking').time);await advance(3);
  check('pause freezes prediction and Munch animation',await page.evaluate(time=>window.__mmcItems.encounters.interactionState==='thinking'&&window.__mmc.munch.animator.action('Thinking').time===time,paused));
  await page.locator('[data-screen="PAUSED"] [data-action="resume"]').click();await state('MAIN_GAME');
  await advance(1.2);
  check('neighbor explanation uses three real training labels',await page.evaluate(()=>{const el=document.querySelector('.mmc-knn-panel');return !el.hidden&&el.querySelectorAll('ol li').length===3&&/Votes: Food/.test(el.textContent)}));
  await page.evaluate(()=>window.__mmc.game.step(window.__mmc.game.time,.001,true));await shot('prediction-explanation');
  await advance(15);
  check('automatic decision and full reaction complete',await page.evaluate(()=>window.__mmcItems.encounters.interactionState==='explaining'&&window.__mmc.munch.currentClip==='Idle'));
  const first=await page.evaluate(()=>window.__mmcItems.store.get(window.__mmcUI.session.id).predictions[0]);
  check('prediction contains actual votes, vectors, evaluation and animation result',first.neighbors.length===3&&first.vector.length>5&&typeof first.correct==='boolean'&&first.animationCompleted&&first.trainedItem===false);
  check('prediction follows the actual majority votes',first.predictedLabel=== (first.votes.food>first.votes['non-food']?'food':'non-food'));
  check('neighbors come only from training, evaluated item was unseen',first.neighbors.every(n=>order.includes(n.itemId))&&!order.includes(first.itemId));
  check('reaction corresponds to prediction and truth',first.animationOutcome===(first.predictedLabel==='food'?(first.correct?'correct-eat':'incorrect-eat'):(first.correct?'correct-reject':'incorrect-reject')));
  check('neighbor explanation reveals the actual outcome',await page.evaluate(()=>/Munch was right|Munch got this one wrong/.test(document.querySelector('.mmc-knn-panel').textContent)));
  await page.setViewportSize({width:390,height:844});await page.evaluate(()=>window.__mmc.game.step(window.__mmc.game.time,.001,true));
  check('mobile explanation and Next button stay inside viewport without overlap',await page.evaluate(()=>{const a=document.querySelector('.mmc-knn-panel').getBoundingClientRect(),b=document.querySelector('.mmc-encounter').getBoundingClientRect();return a.left>=0&&a.right<=innerWidth&&a.top>=0&&a.bottom<=b.top&&b.bottom<=innerHeight}));
  await shot('mobile-prediction');await page.setViewportSize({width:1280,height:800});
  await page.getByRole('button',{name:'Next encounter',exact:false}).click();await advance(.2);
  check('Next encounter advances without manual food choice',await page.evaluate(()=>window.__mmcItems.encounters.interactionState==='idle'&&window.__mmcItems.store.get(window.__mmcUI.session.id).predictions.length===1));
  await page.keyboard.press('KeyM');await state('MAP');await page.keyboard.press('KeyM');await state('MAIN_GAME');check('map and minimap still work',await page.locator('.mmc-minimap').isVisible());
  // Reload after a resolved decision: fitted model and predictions must survive.
  await load();await page.locator('#mmc-name').fill('Item Tester');await page.locator('#mmc-name').press('Enter');await page.locator('[data-action="continue-adventure"]').click();await state('MAIN_GAME');await advance(2);await page.waitForFunction(()=>window.__mmcItems.encounters?.activeInstances===4);
  check('resume restores identical model and completed prediction',await page.evaluate(({firstId,model})=>{const d=window.__mmcItems.store.get(window.__mmcUI.session.id);return JSON.stringify(d.knn)===JSON.stringify(model)&&d.predictions.length===1&&window.__mmcItems.encounters.remaining===22&&!window.__mmcItems.encounters.slots.some(s=>s.itemId===firstId)}, {firstId:first.itemId,model:modelSaved}));
  // Finish all unseen items using the production encounter and animation APIs. Only travel/time is accelerated.
  for(let round=0;round<22;round++){
    await advance(4);await page.waitForFunction(()=>window.__mmcItems.encounters.slots.some(s=>s.itemId));
    const index=await page.evaluate(()=>window.__mmcItems.encounters.slots.findIndex(s=>s.itemId));await goTo(index);await page.keyboard.press('Space');await advance(18);
    check(`automatic prediction ${round+2} completes`,await page.evaluate(()=>window.__mmcItems.encounters.interactionState==='explaining'));
    await page.keyboard.press('Space');await advance(.1);
  }
  await advance(5);await state('RESULTS');
  const final=await page.evaluate(()=>window.__mmcItems.store.get(window.__mmcUI.session.id));const correct=final.predictions.filter(p=>p.correct).length;
  check('results use all 23 actual predictions',final.predictions.length===23&&new Set(final.predictions.map(p=>p.itemId)).size===23&&final.finalAccuracy===100*correct/23&&!!final.gameplayCompletedAt);
  check('no unseen example silently retrains model',JSON.stringify(final.knn)===JSON.stringify(modelSaved));
  check('results show training count, accuracy, mistakes and KNN explanation',await page.evaluate(()=>{const t=document.querySelector('.mmc-learning-results').textContent;return t.includes('10 training examples')&&t.includes('23 items')&&t.includes('Accuracy:')&&t.includes('Items Munch confused')&&t.includes('K-Nearest Neighbors')}));
  await shot('learning-results','[data-screen="RESULTS"]');
  check('Eating attaches objects to hand.L',await page.evaluate(()=>window.__knnHeld.some(n=>/hand/i.test(n))));
  check('four reaction outcomes exercised by real encounters',new Set(final.predictions.map(p=>p.animationOutcome)).size===4,JSON.stringify([...new Set(final.predictions.map(p=>p.animationOutcome))]));
  check('no application console errors',errors.length===0,JSON.stringify(errors.slice(0,5)));
  await load();await page.locator('#mmc-name').fill('Item Tester');await page.locator('#mmc-name').press('Enter');await page.locator('[data-action="continue-adventure"]').click();await state('RESULTS');
  check('results resume with recorded statistics',await page.evaluate(()=>document.querySelector('.mmc-learning-results').textContent.includes('23 items')));
  await writeFile(new URL('knn-browser-report.json',output),JSON.stringify({results,predictions:final.predictions.length,correct,accuracy:final.finalAccuracy},null,2));
  console.log(`${results.length}/${results.length} browser checks passed`);
}finally{await browser.close();}
