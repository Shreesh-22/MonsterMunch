// End-to-end test of the 33-item integration: asset loading/caching, Training Lab, main-game encounters, Munch
// interaction, persistence and resume. Run against `npm run build && npm run preview` (port 4173) or set MMC_URL.
const { chromium } = await import(process.env.MMC_PLAYWRIGHT_MODULE ?? 'playwright');
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { completeTrainingForTest, skipGameplayTutorial } from './helpers/real-training.mjs';
const URL_ = process.env.MMC_URL ?? 'http://127.0.0.1:4173';
const output = new URL(process.env.MMC_SCREENSHOT_DIR ?? '../../documentation/screenshots/knn/', import.meta.url); await mkdir(output, { recursive: true });
const results = []; const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' ' + detail : '')); assert.ok(ok, `${name} ${detail}`); };
const browser = await chromium.launch({ headless: true, ...(process.env.MMC_CHROME_CHANNEL === 'none' ? {} : { channel: 'chrome' }) });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(240000);
const externalRequests=[];page.on('request',r=>{if(/^https?:/.test(r.url())&&new URL(r.url()).origin!==new URL(URL_).origin)externalRequests.push(r.url());});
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
  check('74 catalog entries (Oct 2026 expansion)', assets.count === 74);
  check('all 74 GLBs load', assets.failed.length === 0, JSON.stringify(assets.failed));
  check('each GLB requested once', assets.first === 74 && assets.second === 0, `${assets.first}/${assets.second}`);
  check('instances share geometry/materials', assets.shared && assets.distinct);
  check('all metadata ids resolve to the answer key', assets.truthIds);
  check('no missing materials', assets.missingMat.length === 0 && assets.mats > 74);
  check('model URLs never encode the answer', assets.urls.every((u) => /^assets\/items\/models\/[a-z_]+\.glb$/.test(u) && !/food/.test(u.replace(/models\/.*$/, ''))));
  // ---------------------------------------------------------------- 6-13 training
  await page.locator('#mmc-first-name').fill('Item').then(()=>page.locator('#mmc-last-name').fill('Tester')); await page.locator('#mmc-last-name').press('Enter'); await state('TUTORIAL');
  const t = page.locator('[data-screen="TUTORIAL"]'); for (let i = 0; i < 3; i++) await t.locator('[data-action="next"]').click({ noWaitAfter: true });
  await t.getByRole('button', { name: 'Finish', exact: true }).click({ noWaitAfter: true }); await state('TRAINING');
  check('Training opens', await training().isVisible());
  check('no skip control in Training', (await page.evaluate(() => [...document.querySelectorAll('#ui button')].filter((b) => /skip/i.test(b.textContent) && b.getClientRects().length).length)) === 0);
  await page.waitForFunction(() => window.__mmcItems.training.currentItemId && window.__mmcItems.training.preview.frames > 5);
  const view = await page.evaluate(() => {
    const el = document.querySelector('[data-screen="TRAINING"]'); const canvas = el.querySelector('.mmc-item-preview__canvas');
    return { name: el.querySelector('.mmc-item-name').textContent, cards: [...el.querySelectorAll('.mm-clue')].map((c) => [...c.classList].find((x) => x.startsWith('mm-clue--')).slice(9)), canvas: !!canvas && canvas.getClientRects().length > 0 && canvas.width > 50,
      order: window.__mmcItems.training.firstPassItems, text: el.innerText, html: el.innerHTML };
  });
  check('3D item displays', view.canvas);
  check('item name displays', view.name.length > 0, view.name);
  check('5 clue cards with the package icons (smell, texture, soft-or-hard, color, shape)', view.cards.join() === 'smell,texture,firmness,color,shape', view.cards.join());
  check('answer not revealed before choice', !/not_food|non_food|isFood|ground.?truth|correct/i.test(view.html) && !/\b(is|=)\s*(a )?(food|not food)\b/i.test(view.text.replace(/Food or Not Food/g, '')));
  const truth = await page.evaluate(() => fetch('assets/items/ground_truth.json').then((r) => r.json()));
  const order = view.order; const food = order.filter((id) => truth.labels[id] === 'food').length;
  check('first pass = the whole 37-item training pool, no repeats, balanced (18 food / 19 non-food)', order.length === 37 && food === 18 && new Set(order).size === 37, `food=${food}`);
  const strategy = await page.evaluate(() => window.__mmcItems.training.trainingRecord.selectionStrategy);
  const clear = ['apple','banana','carrot','strawberry','watermelon_slice','cheeseburger','pepperoni_pizza','chocolate_chip_cookie','teddy_bear','pencil','gray_rock','kitchen_sponge'];
  check('pool-v3-timed: food / non-food alternate, and no tricky look-alike is in the training pool', strategy === 'pool-v3-timed' && order.slice(0, 36).every((id, i) => i % 2 || truth.labels[id] !== truth.labels[order[i + 1]]) && clear.every((id) => order.includes(id)) && !order.includes('plastic_apple'), strategy + ' ' + order.join());
  await page.evaluate(() => window.__mmcItems.training.preview.render(0.5)); await shot('training-item');
  // answer: deliberately mixed choices (including "wrong" ones) — they must be stored exactly as chosen
  const choices = order.map((id, i) => (i % 3 === 0 ? 'non-food' : 'food'));
  for (let i = 0; i < 3; i++) {
    await page.waitForFunction((i) => window.__mmcItems.training.currentItemId === window.__mmcItems.training.trainingRecord.order[i] && !document.querySelector('[data-screen="TRAINING"] [data-classify]').disabled, i);
    await page.waitForTimeout(300);   // the timed lab ignores answers within 250 ms of a new item (double-click guard)
    await page.keyboard.press(choices[i] === 'food' ? 'Digit1' : 'Digit2');
    await page.waitForFunction((n) => window.__mmcItems.training.trainingRecord.responses.length === n, i + 1);
  }
  // reload mid-training → resume at item 4 with the same order
  await load(); await state('MAIN_MENU'); await page.locator('#mmc-first-name').fill('Item').then(()=>page.locator('#mmc-last-name').fill('Tester')); await page.locator('#mmc-last-name').press('Enter');
  await page.locator('[data-action="continue-adventure"]').click(); await state('TRAINING');
  await page.waitForFunction(() => window.__mmcItems.training.currentItemId);
  const resumed = await page.evaluate(() => ({ order: window.__mmcItems.training.trainingRecord.order, current: window.__mmcItems.training.currentItemId, n: window.__mmcItems.training.trainingRecord.responses.length }));
  check('resume keeps the presented order and continues at item 4', resumed.order.join() === order.slice(0, 4).join() && resumed.current === order[3] && resumed.n === 3, JSON.stringify(resumed));
  for (let i = 3; i < 10; i++) {   // answer 10 of the 37-item pool, then the clock is fast-forwarded
    await page.waitForFunction((i) => window.__mmcItems.training.currentItemId === window.__mmcItems.training.trainingRecord.order[i] && !document.querySelector('[data-screen="TRAINING"] [data-classify]').disabled, i);
    await page.waitForTimeout(300);
    if (i === 5) { const pressed = await page.evaluate(() => { const b = document.querySelector('[data-screen="TRAINING"] [data-classify="food"]'); b.click(); b.click(); return true; }); check('double click records once', pressed); }
    else await training().locator(`[data-classify="${choices[i]}"]`).click({ noWaitAfter: true });
    if (i === 5) choices[5] = 'food';
    await page.waitForFunction((n) => window.__mmcItems.training.trainingRecord.responses.length === n, i + 1);
  }
  // the timed lab ends when its 30 s run out (test-only fast-forward of the active time)
  await page.evaluate(() => { const t = window.__mmcItems.training; t.active = t.trainingRecord.timeLimitSeconds; });
  await state('TRAINING_COMPLETE');
  const saved = await page.evaluate(() => ({ items: JSON.parse(localStorage.getItem('mmc.items.v1')), sessions: JSON.parse(localStorage.getItem('mmc.sessions.v1')).sessions, id: window.__mmcUI.session.id }));
  const rec = saved.items.sessions[saved.id].training;
  check('student responses recorded exactly as chosen', rec.responses.map((r) => r.studentLabel).join() === choices.slice(0, 10).join() && rec.responses.length === 10);
  check('responses keep order, ids and features shown', rec.responses.every((r, i) => r.order === i && r.itemId === order[i] && r.featuresShown && r.featuresShown.smell));
  check('training completion saved', rec.completed && saved.sessions.find((s) => s.id === saved.id).trainingComplete === true);
  check('completion screen reports the example count', /10 examples/.test(await page.locator('[data-screen="TRAINING_COMPLETE"]').innerText()));
  const examples = await page.evaluate(() => window.__mmcItems.store.studentExamples(window.__mmcUI.session.id));
  check('student examples for KNN contain no ground truth', examples.length === 10 && examples.every((e) => !('trueLabel' in e) && !('groundTruth' in e) && (e.studentLabel === 'food' || e.studentLabel === 'non-food')));
  const modelSaved=await page.evaluate(()=>window.__mmcItems.store.get(window.__mmcUI.session.id).knn);
  check('KNN fitted to the 10 student labels, K=3, versioned vectors', modelSaved.k===3&&modelSaved.examples.length===10&&modelSaved.vectors.length===10&&modelSaved.encodingVersion==='item-clues-tokens-dimensions-v1'&&modelSaved.examples.every((e,i)=>e.studentLabel===choices[i]));
  await page.locator('[data-action="begin-main-game"]').click();await state('MAIN_GAME'); await skipGameplayTutorial(page);await advance(2);
  await page.waitForFunction(()=>window.__mmcItems.encounters?.activeInstances===4);
  await advance(.6);
  check('23 unseen game items, 4 encounter locations',await page.evaluate(()=>window.__mmcItems.encounters.remaining===23&&window.__mmcItems.encounters.slots.length===4));
  check('walkable encounter locations',await page.evaluate(()=>window.__mmcItems.encounters.slots.every(s=>window.__mmc.grid.isWalkable(s.position.x,s.position.z,.9))));
  check('minimap shows one neutral "?" marker per active item',await page.evaluate(()=>{const g=[...document.querySelectorAll('.mmc-minimap .mmc-map-item')];return g.length===4&&g.every(x=>x.textContent.startsWith('?')&&!/food/i.test(x.outerHTML))&&document.querySelectorAll('.mmc-minimap .mmc-map-item.is-target').length===1;}),await page.evaluate(()=>JSON.stringify({n:document.querySelectorAll('.mmc-minimap .mmc-map-item').length,t:document.querySelectorAll('.mmc-minimap .mmc-map-item.is-target').length,txt:[...document.querySelectorAll('.mmc-minimap .mmc-map-item')].map(x=>x.textContent),target:!!window.__mmcItems.encounters.guide.target})));
  check('cyan arrow and chevron trail guide toward an item',await page.evaluate(()=>{const g=window.__mmcItems.encounters.guide;return g.arrowVisible&&g.visibleDots>0&&!!g.target;}));
  check('items spread out by walking distance (randomised layout)',await page.evaluate(()=>{const e=window.__mmcItems.encounters,p=e.planner,a=e.activeItems;let min=Infinity;for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length;j++)min=Math.min(min,p.pathDistance(a[i].position,a[j].position));return min>=14;}));
  check('Munch default scale is 1.5 (half the previous 3.0)',await page.evaluate(()=>window.__mmc.munch.scale===1.5));
  const goTo=async index=>{await page.evaluate(index=>{const s=window.__mmcItems.encounters.slots[index],g=window.__mmc.grid;window.__mmc.player.position.set(s.position.x,g.heightAt(s.position.x,s.position.z),s.position.z);},index);await advance(.2);};
  await goTo(0);await page.keyboard.press('Space');await advance(.3);
  check('Space begins Thinking without Feed/Leave choices',await page.evaluate(()=>window.__mmcItems.encounters.interactionState==='thinking'&&window.__mmc.munch.currentClip==='Thinking'&&!/Feed Munch|Leave it/.test(document.querySelector('.mmc-encounter').textContent)));
  await page.keyboard.press('Escape');await state('PAUSED');const paused=await page.evaluate(()=>window.__mmc.munch.animator.action('Thinking').time);await advance(3);
  check('pause freezes prediction and Munch animation',await page.evaluate(time=>window.__mmcItems.encounters.interactionState==='thinking'&&window.__mmc.munch.animator.action('Thinking').time===time,paused));
  await page.locator('[data-screen="PAUSED"] [data-action="resume"]').click();await state('MAIN_GAME');
  await advance(1.0);
  check('thought bubble opens with the item and its three actual nearest examples',await page.evaluate(()=>{const e=window.__mmcItems.encounters,b=document.querySelector('.mmc-kb');return e.interactionState==='visualizing'&&!!e.thoughtBubble&&!!b&&b.querySelectorAll('.mmc-kb__neighbor[data-item-id]').length===3&&document.querySelector('.mmc-knn-panel')?.hidden!==false;}));
  check('Skip control offered during the visual sequence (in the thought bubble only; bottom panel hidden)',await page.evaluate(()=>document.querySelector('.mmc-encounter').hidden&&!!document.querySelector('.mmc-kb__skip')));
  // Oct 2026: every decision uses the tutorial's title-card presentation (fixed ~19.8 s pace); the Learning/Fast toggle is not offered there
  check('every decision uses the title-card presentation (no Learning/Fast toggle)',await page.evaluate(()=>window.__mmcItems.encounters.thoughtBubble?.isTutorial===true&&document.querySelector('.mmc-kb').dataset.presentation==='tutorial'));


  const stages=[];let lines=0;let shownAll=[];for(let t=0;t<23&&(await page.evaluate(()=>document.querySelector('.mmc-kb')?.dataset.stage))!=='decide';t+=.4){await advance(.4);const st=await page.evaluate(()=>document.querySelector('.mmc-kb')?.dataset.stage);const sh=await page.evaluate(()=>window.__mmcItems.encounters.thoughtBubble?.shown.filter(s=>['observe','remember','compare','vote','decide'].includes(s)));if(sh&&sh.length>=shownAll.length)shownAll=sh;if(st&&stages.at(-1)!==st)stages.push(st);
    if(st==='compare')lines=Math.max(lines,await page.evaluate(()=>document.querySelectorAll('.kbt-link').length));}
  check('the bubble shows Observe → Remember → Compare → Vote → Decide',JSON.stringify(shownAll)===JSON.stringify(['observe','remember','compare','vote','decide'])&&stages.filter(s=>s!=='out').at(-1)==='decide',JSON.stringify({stages,shownAll}));
  check('Compare stage draws one line to each of the 3 neighbors',lines===3,String(lines));
  check('arrow hidden during the visualization',await page.evaluate(()=>!window.__mmcItems.encounters.guide.arrowVisible));
  const bubbleView=await page.evaluate(()=>{const b=document.querySelector('.mmc-kb');const n=[...b.querySelectorAll('.mmc-kb__neighbor[data-item-id]')];const t=l=>Number(b.querySelector(`.mmc-kb__tally[data-label="${l}"] .mmc-kb__tally-count`).textContent);
    return {stage:b.dataset.stage,ids:n.map(x=>x.dataset.itemId),labels:n.map(x=>x.dataset.label),distances:n.map(x=>Number(x.dataset.distance)),sims:n.map(x=>Number(x.dataset.similarity)),food:t('food'),non:t('non-food'),result:b.querySelector('.mmc-kb__result').className,live:b.querySelector('.mmc-kb__sr').textContent,
      thumbs:[...b.querySelectorAll('.mmc-kb-thumb img')].map(i=>i.getAttribute('src'))};});
  check('bubble reaches the decision after the full title-card sequence',bubbleView.stage==='decide',bubbleView.stage);
  check('thumbnails use neutral item URLs only',bubbleView.thumbs.length===4&&bubbleView.thumbs.every(u=>/^assets\/items\/thumbs\/[a-z_]+\.webp$/.test(u)));
  await page.evaluate(()=>window.__mmc.game.step(window.__mmc.game.time,.001,true));await shot('knn-thought-bubble');
  await advance(5);
  check('bubble closes and Munch acts on the decision',await page.evaluate(()=>!document.querySelector('.mmc-kb')&&['eating','leaving','explaining'].includes(window.__mmcItems.encounters.interactionState)));
  await advance(15);
  check('detailed neighbor explanation kept for students and researchers',await page.evaluate(()=>{const el=document.querySelector('.mmc-knn-panel');return !el.hidden&&el.querySelectorAll('.mmc-ps__neighbor').length===3&&el.querySelectorAll('.mmc-ps__details .mmc-ps__list li').length===3&&/Votes: Food/.test(el.textContent)}));
  await page.evaluate(()=>window.__mmc.game.step(window.__mmc.game.time,.001,true));await shot('prediction-explanation');
  check('automatic decision and full reaction complete',await page.evaluate(()=>window.__mmcItems.encounters.interactionState==='explaining'&&window.__mmc.munch.currentClip==='Idle'));
  const first=await page.evaluate(()=>window.__mmcItems.store.get(window.__mmcUI.session.id).predictions[0]);
  check('prediction contains actual votes, vectors, evaluation and animation result',first.neighbors.length===3&&first.vector.length>5&&typeof first.correct==='boolean'&&first.animationCompleted&&first.trainedItem===false);
  check('prediction follows the actual majority votes',first.predictedLabel=== (first.votes.food>first.votes['non-food']?'food':'non-food'));
  check('bubble showed exactly the recorded neighbors, student labels and distances',JSON.stringify(bubbleView.ids)===JSON.stringify(first.neighbors.map(n=>n.itemId))&&JSON.stringify(bubbleView.labels)===JSON.stringify(first.neighbors.map(n=>n.studentLabel))&&bubbleView.distances.every((d,i)=>d===first.neighbors[i].distance));   // on-screen votes of the title-card presentation are checked in ux-phase3-browser (VOTE stage counts)
  check('similarity indicator derived from actual distances',bubbleView.sims.every((s,i)=>s===(first.neighbors[i].distance<=1.85?3:first.neighbors[i].distance<=2.05?2:1)));
  check('neighbors come only from training, evaluated item was unseen',first.neighbors.every(n=>order.includes(n.itemId))&&!order.includes(first.itemId));
  check('reaction corresponds to prediction and truth',first.animationOutcome===(first.predictedLabel==='food'?(first.correct?'correct-eat':'incorrect-eat'):(first.correct?'correct-reject':'incorrect-reject')));
  check('neighbor explanation reveals the actual outcome',await page.evaluate(()=>/Munch got it right!|Munch guessed (Food|Not Food), but this is (Food|Not Food)\./.test(document.querySelector('.mmc-knn-panel').textContent)));
  await page.setViewportSize({width:390,height:844});await page.evaluate(()=>window.__mmc.game.step(window.__mmc.game.time,.001,true));
  check('mobile explanation and its own buttons stay inside the viewport (bottom panel hidden: one set of controls)',await page.evaluate(()=>{const a=document.querySelector('.mmc-knn-panel').getBoundingClientRect(),bs=[...document.querySelectorAll('.mmc-knn-panel button')].filter(x=>x.getClientRects().length).map(x=>x.getBoundingClientRect());return document.querySelector('.mmc-encounter').hidden&&a.left>=0&&a.right<=innerWidth&&a.top>=0&&a.bottom<=innerHeight&&bs.length>0&&bs.every(r=>r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight)}),await page.evaluate(()=>{const a=document.querySelector('.mmc-knn-panel').getBoundingClientRect(),b=document.querySelector('.mmc-encounter').getBoundingClientRect();return JSON.stringify({a,b,h:innerHeight,w:innerWidth})}));
  await shot('mobile-prediction');await page.setViewportSize({width:1280,height:800});
  const beforeReplay=await page.evaluate(()=>JSON.stringify(window.__mmcItems.store.get(window.__mmcUI.session.id),(k,v)=>k==='activeSeconds'?undefined:v));
  await page.locator('.mmc-knn-replay').click();await advance(.2);
  check('Replay shows the saved decision again with a Replay badge',await page.evaluate(()=>window.__mmcItems.encounters.isReplaying&&!!document.querySelector('.mmc-kb__replay-badge')));
  await page.keyboard.press('Space');await advance(2);
  check('Skip works during replay',await page.evaluate(()=>!window.__mmcItems.encounters.isReplaying&&window.__mmcItems.encounters.interactionState==='explaining'));
  await page.keyboard.press('KeyR');await advance(.2);check('R replays again after Skip',await page.evaluate(()=>window.__mmcItems.encounters.isReplaying));
  await advance(23);   // the full title-card replay (~20 s)
  check('replay changes nothing: same predictions, encounters, score; Munch not re-reacting',await page.evaluate(b=>JSON.stringify(window.__mmcItems.store.get(window.__mmcUI.session.id),(k,v)=>k==='activeSeconds'?undefined:v)===b&&!window.__mmcItems.encounters.isReplaying&&window.__mmc.munch.currentClip==='Idle',beforeReplay));
  // Phase 3: the clue review is required — Space opens it, Continue unlocks after 3 s, then the next item
  await page.keyboard.press('Space');await advance(.4);check('Space on the summary opens the required clue review (it does not skip it)',await page.evaluate(()=>window.__mmcItems.encounters.interactionState==='explaining'&&document.querySelector('.mmc-knn-panel').dataset.view==='clues'));
  await advance(3.2);await page.getByRole('button',{name:'Continue',exact:false}).first().click();await advance(.2);
  check('Next encounter advances without manual food choice',await page.evaluate(()=>window.__mmcItems.encounters.interactionState==='idle'&&window.__mmcItems.store.get(window.__mmcUI.session.id).predictions.length===1));
  if(process.env.MMC_RESEARCH_AUDIT){
    const before=await page.evaluate(()=>{const p=window.__mmc.player.position;return{x:p.x,z:p.z,width:window.__mmc.game.snapshot().viewWidth}});
    await page.keyboard.down('KeyW');await advance(.25);await page.keyboard.up('KeyW');
    check('movement keyboard works immediately after clicking Next',await page.evaluate(p=>Math.hypot(window.__mmc.player.position.x-p.x,window.__mmc.player.position.z-p.z)>.1,before));
    await page.keyboard.press('KeyQ');check('camera zoom-in keyboard works',await page.evaluate(w=>window.__mmc.game.snapshot().viewWidth===w-4,before.width));
    await page.keyboard.press('KeyE');check('camera zoom-out keyboard works',await page.evaluate(w=>window.__mmc.game.snapshot().viewWidth===w,before.width));
  }
  await page.keyboard.press('KeyM');await state('MAP');await page.keyboard.press('KeyM');await state('MAIN_GAME');check('map and minimap still work',await page.locator('.mmc-minimap').isVisible());
  // Reload after a resolved decision: fitted model and predictions must survive.
  await load();await page.locator('#mmc-first-name').fill('Item').then(()=>page.locator('#mmc-last-name').fill('Tester'));await page.locator('#mmc-last-name').press('Enter');await page.locator('[data-action="continue-adventure"]').click();await state('MAIN_GAME');await advance(2);await page.waitForFunction(()=>window.__mmcItems.encounters?.activeInstances===4);
  check('resume restores identical model and completed prediction',await page.evaluate(({firstId,model})=>{const d=window.__mmcItems.store.get(window.__mmcUI.session.id);return JSON.stringify(d.knn)===JSON.stringify(model)&&d.predictions.length===1&&window.__mmcItems.encounters.remaining===22&&!window.__mmcItems.encounters.slots.some(s=>s.itemId===firstId)}, {firstId:first.itemId,model:modelSaved}));
  // Finish all unseen items using the production encounter and animation APIs. Only travel/time is accelerated.
  for(let round=0;round<22;round++){
    // 23 decisions take longer than the 80-second clock; this test checks the all-items ending, so it rewinds the
    // clock between encounters (test-only; the real-time rules are covered by challenge-browser and ux-polish-browser)
    await page.evaluate(()=>{window.__mmcItems.challenge.clock.active=0;});
    await advance(2);await page.waitForFunction(()=>window.__mmcItems.encounters.slots.some(s=>s.item));
    const index=await page.evaluate(()=>window.__mmcItems.encounters.slots.findIndex(s=>s.item));await goTo(index);await page.keyboard.press('Space');for(let w=0;w<40&&(await page.evaluate(()=>window.__mmcItems.encounters.interactionState))!=='explaining';w++)await advance(1);   // camera move + full title-card sequence + reaction
    check(`automatic prediction ${round+2} completes`,await page.evaluate(()=>window.__mmcItems.encounters.interactionState==='explaining'),await page.evaluate(()=>JSON.stringify({st:window.__mmcItems.encounters.interactionState,slots:window.__mmcItems.encounters.slots.map(s=>[s.itemId,s.state,!!s.item]),p:window.__mmc.player.position})));
    await page.keyboard.press('Space');await advance(.4);await advance(3.2);await page.keyboard.press('Space');await advance(.1);
  }
  await advance(5);await state('RESULTS');await page.waitForTimeout(2600);
  const final=await page.evaluate(()=>window.__mmcItems.store.get(window.__mmcUI.session.id));const correct=final.predictions.filter(p=>p.correct).length;
  check('all 23 done before the clock ran out: ended as all-items with time left, score = 100×correct − 50×wrong',final.challenge?.endReason==='all-items'&&final.challenge.activeSeconds<80&&await page.evaluate(c=>{const t=document.querySelector('[data-screen="RESULTS"]');return /CHALLENGE COMPLETE!/i.test(t.textContent)&&/left/.test(t.querySelector('.mm-results__note').textContent)&&t.querySelector('.mm-results__points').textContent.replace(/,/g,'')===String(100*c-50*(23-c))&&t.querySelectorAll('.mm-lb__row.is-you').length===1},correct),JSON.stringify(final.challenge));
  check('results use all 23 actual predictions',final.predictions.length===23&&new Set(final.predictions.map(p=>p.itemId)).size===23&&final.finalAccuracy===100*correct/23&&!!final.gameplayCompletedAt);
  check('no unseen example silently retrains model',JSON.stringify(final.knn)===JSON.stringify(modelSaved));
  check('learning summary: real "got X out of 23", the real tricky item with its real neighbours, and the KNN explanation under Learn More',await page.evaluate(c=>{const s=document.querySelector('[data-screen="RESULTS"] .mm-learn');const head=s.querySelector('.mm-learn__headline').textContent;s.querySelector('.mm-learn__toggle').click();const t=s.textContent;return head.includes(`${c} OUT OF 23`)&&(c===23?s.querySelector('.mm-learn__tricky').hidden:/Tricky item/i.test(t)&&s.querySelectorAll('.mm-neighbor').length===3)&&t.includes('K-Nearest Neighbors')&&/never changes its mind/.test(t)},correct));
  await page.waitForTimeout(2600);await shot('learning-results');
  check('Eating attaches objects to hand.L',await page.evaluate(()=>window.__knnHeld.some(n=>/hand/i.test(n))));
  check('four reaction outcomes exercised by real encounters',new Set(final.predictions.map(p=>p.animationOutcome)).size===4,JSON.stringify([...new Set(final.predictions.map(p=>p.animationOutcome))]));
  check('no application console errors',errors.length===0,JSON.stringify(errors.slice(0,5)));
  await load();await page.locator('#mmc-first-name').fill('Item').then(()=>page.locator('#mmc-last-name').fill('Tester'));await page.locator('#mmc-last-name').press('Enter');await page.locator('[data-action="continue-adventure"]').click();await state('RESULTS');
  check('results resume with recorded statistics',await page.evaluate(()=>/OUT OF 23/.test(document.querySelector('[data-screen="RESULTS"] .mm-learn__headline').textContent)));
  if(process.env.MMC_RESEARCH_AUDIT){
    check('no unintended external gameplay requests or uploads',externalRequests.length===0,JSON.stringify(externalRequests));
    check('developer controls hidden in production build',await page.evaluate(()=>!document.querySelector('#mmc-dev-anim')&&![...document.querySelectorAll('#ui button')].some(b=>b.getClientRects().length&&/DEV: SKIP/.test(b.textContent))));
    const research=await page.evaluate(()=>{const r=window.__mmcUI.research;r.flush();return r.snapshot(window.__mmcUI.session.id)});
    check('research schema version and session associations',research.schemaVersion===1&&research.events.every(e=>e.sessionId===research.sessionId));
    check('research event IDs remain unique across refresh',new Set(research.events.map(e=>e.id)).size===research.events.length);
    check('all 10 actual training responses have activity events',research.events.filter(e=>e.type==='training_label_submitted').length===10);
    check('all 23 generated predictions and completed actions recorded',research.events.filter(e=>e.type==='prediction_generated').length===23&&research.events.filter(e=>e.type==='monster_action_completed').length===23);
    check('completion and results events exist',research.events.some(e=>e.type==='session_completed')&&research.events.some(e=>e.type==='results_viewed'));
    check('no feedback or retraining invented',research.feedback.length===0&&research.retraining.length===0);
    check('new response times use foreground active time',await page.evaluate(()=>window.__mmcItems.store.get(window.__mmcUI.session.id).training.responses.every(r=>r.responseTimeBasis==='foreground-active')));
    const raw=await page.evaluate(()=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>k.startsWith('mmc.'))));
    await writeFile(process.env.MMC_RESEARCH_FIXTURE??'/tmp/mmc-research-browser-fixture.json',JSON.stringify(raw));
  }
  await writeFile(new URL('knn-browser-report.json',output),JSON.stringify({results,predictions:final.predictions.length,correct,accuracy:final.finalAccuracy},null,2));
  console.log(`${results.length}/${results.length} browser checks passed`);
}finally{await browser.close();}
