// UX phase 3 unit tests: the slow first-tutorial KNN presentation (clean stage → centred title → title rises →
// real content one piece at a time), its timing and vote counting, and the keyboard guide's pressed states / labels.
import test from 'node:test'; import assert from 'node:assert/strict'; import { build } from 'esbuild';
import { mkdtemp, readFile, rm } from 'node:fs/promises'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url'; import { parseHTML } from 'linkedom';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const tmp = await mkdtemp(join(tmpdir(), 'mmc-phase3-'));
await build({ stdin: { contents: ['KNN', 'KnnThoughtBubble', 'KnnTutorialStages', 'ItemCatalog'].map((m) => `export * from './src/items/${m}';`).join('') + "export * from './src/ui/KeyboardGuide';", resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, format: 'esm', platform: 'node', outfile: join(tmp, 'b.mjs'), define: { 'import.meta.env.DEV': 'false', 'import.meta.env.BASE_URL': '"/"' }, logLevel: 'error' });
const M = await import(pathToFileURL(join(tmp, 'b.mjs')).href); await rm(tmp, { recursive: true, force: true });
const catalog = M.ItemCatalog.fromJson(JSON.parse(await readFile('public/assets/items/catalog.json', 'utf8')));
const example = (id, label, order) => { const it = catalog.get(id); return { itemId: id, studentLabel: label, order, features: { ...it.features }, numeric: M.featureInput(it).numeric }; };
const dom = () => { const { document, window } = parseHTML('<!doctype html><html><body><div id="hud"></div></body></html>'); globalThis.document = document; globalThis.window = window; return document.getElementById('hud'); };
const ids = ['apple', 'plastic_apple', 'potato', 'gray_rock', 'cheeseburger', 'toy_cheeseburger', 'lemon', 'lemon_soap', 'banana', 'pencil'];
const labels = ['food', 'non-food', 'food', 'non-food', 'food', 'food', 'non-food', 'non-food', 'food', 'non-food'];
const model = M.ItemKNN.train(ids.map((id, i) => example(id, labels[i], i)), 3);
const tutorialData = { examples: model.snapshot.examples.map((e) => ({ itemId: e.itemId, studentLabel: e.studentLabel, order: e.order })), encoder: model.snapshot.encoder };

test('first-tutorial timing: ≈ 2 s centred title per stage, total within 16–20 s; regular modes unchanged', () => {
  const T = M.TUTORIAL_TIMING;
  assert.ok(T.title >= 1.6 && T.title <= 2.1, 'title held about 2 seconds');
  const total = M.tutorialTotal(false); assert.ok(total >= 16 && total <= 20, String(total));
  assert.deepEqual(Object.values(M.BUBBLE_DURATIONS.learning).slice(0, 5), [1.5, 2, 2, 2, 1.5]);
  assert.ok(Math.abs(M.bubbleTotal('fast', false) - 5) < 1e-9);
});

test('each stage: clean content area → centred title → title rises → real content appears one piece at a time', () => {
  for (const target of ['strawberry', 'chocolate_soap', 'carrot']) {
    const host = dom(); const item = catalog.get(target); const p = model.predict(target, M.featureInput(item));
    const b = new M.KnnThoughtBubble(host, catalog, item, p, { tutorial: tutorialData });
    const pane = () => host.querySelector('.kbt-pane'); const title = () => host.querySelector('.kbt-title');
    const T = M.TUTORIAL_TIMING; const step = 1 / 30;
    const timeline = [];
    let elapsed = 0;
    const advance = (s) => { for (let t = 0; t < s - 1e-9; t += step) { b.update(step); elapsed += step; } };
    const stageWords = []; const vote = [];
    for (const stage of ['observe', 'remember', 'compare', 'vote', 'decide']) {
      assert.equal(b.currentStage, stage);
      // just entered: nothing of this stage is visible, and no title yet
      assert.equal(b.tutorialPhase, 'clear');
      advance(T.clear);
      assert.equal(b.tutorialPhase, 'title'); assert.equal(title().dataset.pos, 'center'); assert.ok(!title().hidden);
      assert.equal(pane().querySelectorAll('.kbt-r.is-in').length, 0, `${stage}: the content area is empty while the title is centred`);
      stageWords.push(title().querySelector('.kbt-title__word').textContent + '|' + title().querySelector('.kbt-title__step').textContent);
      advance(T.title - 0.05); assert.equal(title().dataset.pos, 'center', 'held centred ~2 s');
      assert.equal(pane().querySelectorAll('.kbt-r.is-in').length, 0);
      advance(0.1); assert.equal(title().dataset.pos, 'top', 'then it rises'); assert.equal(pane().querySelectorAll('.kbt-r.is-in').length, 0, 'content waits for the title to finish rising');
      advance(T.rise); assert.equal(b.tutorialPhase, 'content');
      // pieces appear one after another, not all at once
      const counts = []; for (let k = 0; k < Math.floor(T.content[stage] / 0.2 - 1e-9); k++) { advance(0.2); counts.push(pane().querySelectorAll('.kbt-r.is-in').length); if (stage === 'vote') vote.push([...host.querySelectorAll('.kbt-tally')].map((t) => +t.querySelector('.kbt-tally__count').textContent)); }
      if (stage !== 'decide' && stage !== 'vote') assert.ok(new Set(counts).size >= 3, `${stage}: staggered reveals ${counts}`);
      timeline.push([stage, counts.at(-1)]);
      if (stage === 'observe') {
        const clues = [...pane().querySelectorAll('.kbt-clue')]; assert.equal(clues.length, 6);
        for (const c of clues.filter((c) => c.dataset.clue !== 'size')) assert.equal(c.querySelector('.kbt-clue__value').textContent, item.features[c.dataset.clue], 'real clue values');
      }
      if (stage === 'remember') assert.deepEqual([...pane().querySelectorAll('.kbt-ex')].map((e) => [e.dataset.itemId, e.dataset.label]), ids.map((id, i) => [id, labels[i]]), 'the student\'s own examples and labels, in order');
      if (stage === 'compare') assert.deepEqual([...pane().querySelectorAll('.kbt-nb')].map((e) => e.dataset.itemId), p.neighbors.map((n) => n.itemId), 'the actual nearest neighbours');
      for (let k = 0; k < 600 && b.currentStage === stage; k++) advance(step);
    }
    assert.deepEqual(stageWords, ['LOOK|STEP 1', 'REMEMBER|STEP 2', 'COMPARE|STEP 3', 'VOTE|STEP 4', 'DECIDE|STEP 5']);
    // VOTE counted one by one to exactly the real votes
    const finalVote = vote.at(-1); assert.deepEqual(finalVote, [p.votes.food, p.votes['non-food']]);
    for (let i = 1; i < vote.length; i++) assert.ok(vote[i][0] + vote[i][1] - (vote[i - 1][0] + vote[i - 1][1]) <= 1, 'one vote at a time');
    assert.ok(vote.some((v) => v[0] + v[1] === 1) && vote.some((v) => v[0] + v[1] === 2), 'counts climb 0 → 1 → 2 → 3');
    assert.match(host.querySelector('.kbt-result__label').textContent, p.predictedLabel === 'food' ? /^FOOD!$/ : /^NOT FOOD!$/);
    for (let k = 0; k < 120 && !b.finishedAt; k++) advance(step); assert.ok(b.finishedAt); assert.ok(Math.abs(elapsed - M.tutorialTotal()) < 0.25 && elapsed >= 16 && elapsed <= 20, `total ${elapsed} vs ${M.tutorialTotal()}`);
    b.dispose();
  }
});

test('tutorial Skip jumps to the real decision with all real votes counted; regular bubbles never use the tutorial presentation', () => {
  const host = dom(); const item = catalog.get('strawberry'); const p = model.predict('strawberry', M.featureInput(item));
  const b = new M.KnnThoughtBubble(host, catalog, item, p, { tutorial: tutorialData });
  b.update(0.5); b.skip();
  assert.equal(b.currentStage, 'decide'); assert.deepEqual(b.shown.slice(0, 5), ['observe', 'remember', 'compare', 'vote', 'decide']);
  assert.deepEqual([...host.querySelectorAll('.kbt-tally__count')].map((e) => +e.textContent), [p.votes.food, p.votes['non-food']]);
  for (let t = 0; t < 1.5; t += 1 / 30) b.update(1 / 30); assert.ok(b.finishedAt);
  const h2 = dom(); const normal = new M.KnnThoughtBubble(h2, catalog, item, p, { mode: 'learning' });
  assert.equal(h2.querySelector('.kbt-pane'), null); assert.equal(normal.isTutorial, false);
  for (let t = 0; t < 9.4; t += 1 / 30) normal.update(1 / 30); assert.ok(normal.finishedAt, 'Learning Mode still ≈ 9 s');
});

test('keyboard guide: keydown shows a pressed keycap, keyup releases it, Shift stays lit while held; Space label follows the action', () => {
  const host = dom(); const g = new M.KeyboardGuide(host);
  const pressed = () => [...host.querySelectorAll('.is-pressed')].map((k) => k.dataset.key).sort();
  g.press('KeyW'); assert.deepEqual(pressed(), ['w']); g.release('KeyW'); assert.deepEqual(pressed(), []);
  g.press('ShiftLeft'); g.press('ArrowLeft'); assert.deepEqual(pressed(), ['left', 'shift']); g.release('ArrowLeft'); assert.deepEqual(pressed(), ['shift']);
  g.press('ShiftRight'); g.release('ShiftLeft'); assert.deepEqual(pressed(), ['shift'], 'still held by the other Shift'); g.release('ShiftRight'); assert.deepEqual(pressed(), []);
  g.press('Space'); g.press('KeyQ'); g.releaseAll(); assert.deepEqual(pressed(), []);
  g.press('KeyZ'); assert.deepEqual(pressed(), [], 'unknown keys ignored');
  const L = M.spaceLabelFor;
  assert.deepEqual(L(undefined), { label: 'Inspect', state: 'none' });
  assert.deepEqual(L({ id: 'inspect', label: 'Inspect' }), { label: 'Inspect', state: 'ready' });
  assert.deepEqual(L({ id: 'see-clues', label: 'See the clues' }), { label: 'See clues', state: 'ready' });
  assert.deepEqual(L({ id: 'continue', label: 'Continue in 2…', disabled: true }), { label: 'Wait 2', state: 'locked' });
  assert.deepEqual(L({ id: 'continue', label: 'Continue' }), { label: 'Continue', state: 'ready' });
  assert.deepEqual(L({ id: 'continue', label: 'Start challenge' }), { label: 'Start', state: 'ready' });
  g.setSpace('Wait 2', 'locked'); assert.equal(host.querySelector('.mmc-kg__group--space').dataset.state, 'locked'); assert.equal(g.space.label, 'WAIT 2');
  g.setReplay(false); assert.ok(host.querySelector('.mmc-kg__group--replay').hidden); g.setReplay(true); assert.ok(!host.querySelector('.mmc-kg__group--replay').hidden);
  assert.deepEqual([...host.querySelectorAll('.mmc-kg__key')].map((k) => k.dataset.key), ['w', 'a', 's', 'd', 'up', 'left', 'down', 'right', 'shift', 'space', 'r', 'q', 'e', 'm']);
});
