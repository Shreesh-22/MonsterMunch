// Completes the Training Lab through the real UI (keyboard 1 / 2 for each of the 10 items), so the session is
// genuinely trained and the KNN model is fitted from those student choices. Replaces the old
// `setTrainingCompletion({completed:true})` fixture, which could no longer unlock the main game after training
// became mandatory (Application only allows "begin-main-game" for sessions with real training data).
export async function completeTrainingForTest(page, { choose = (i) => (i % 2 ? 'Digit2' : 'Digit1'), count = 10 } = {}) {
  // Timed Training Lab (Oct 2026): answer `count` items through the real UI (keyboard 1 / 2), then let the 20-second
  // clock run out (test-only fast-forward of the controller's active time, like the challenge-clock tests do).
  // Older untimed sessions finish on their own after their fixed list.
  await page.waitForFunction(() => window.__mmcItems?.training?.currentItemId, null, { timeout: 120000 });
  const timed = await page.evaluate(() => window.__mmcItems.training.timeLeft !== null);
  const n = timed ? count : await page.evaluate(() => window.__mmcItems.training.trainingRecord.order.length);
  for (let i = await page.evaluate(() => window.__mmcItems.training.trainingRecord.responses.length); i < n; i++) {
    await page.waitForFunction((i) => window.__mmcItems.training.currentItemId === window.__mmcItems.training.trainingRecord.order[i] && !document.querySelector('[data-screen="TRAINING"] [data-classify]').disabled, i, { timeout: 120000 });
    // the timed lab ignores answers within 250 ms of a new item (double-click guard): retry until this one is counted
    for (let tries = 0; tries < 40; tries++) {
      if (timed) await page.waitForFunction(() => performance.now() - window.__mmcItems.training.shownPerf >= 300);
      await page.keyboard.press(choose(i));
      if (!timed) break;
      let ok = false;
      for (let w = 0; w < 40 && !ok; w++) { ok = (await page.evaluate(() => window.__mmcItems.training.trainingRecord.responses.length)) >= i + 1; if (!ok) await page.waitForTimeout(50); }
      if (ok) break;
    }
    if (!timed && i < n - 1) await page.waitForFunction((k) => window.__mmcItems.training.trainingRecord.responses.length === k, i + 1, { timeout: 120000 });
  }
  if (timed) await page.evaluate(() => { const t = window.__mmcItems.training; t.active = t.trainingRecord.timeLimitSeconds; const g = window.__mmc.game; g.step(g.time + 1 / 30, 1 / 30, false); });
  await page.waitForFunction(() => document.querySelector('#ui').dataset.state === 'TRAINING_COMPLETE', null, { timeout: 120000 });
}

/**
 * The post-training gameplay tutorial (tests/tutorial-browser.mjs covers it end to end) appears once per new session
 * when the main game starts. Tests about other features skip it with the real "Skip Tutorial" button.
 */
export async function skipGameplayTutorial(page, timeout = 8000) {
  const skip = page.locator('.mmc-gameplay-tutorial .mm-tut__skip');
  try { await skip.waitFor({ state: 'visible', timeout }); } catch { return false; }
  await skip.click(); return true;
}
