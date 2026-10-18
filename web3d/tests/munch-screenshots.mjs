// Visual review captures for the Rodin Munch integration (run against `vite preview` on :4173).
// Munch is turned to face the isometric camera for clarity; "close" shots narrow the view below the in-game zoom limit.
const { chromium } = await import(process.env.MMC_PLAYWRIGHT_MODULE ?? 'playwright');
import { mkdir } from 'node:fs/promises';
import { completeTrainingForTest, skipGameplayTutorial } from './helpers/real-training.mjs';
const BASE = process.env.MMC_URL ?? 'http://127.0.0.1:4173';
const output = new URL('../../documentation/screenshots/munch-character/', import.meta.url); await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }); page.setDefaultTimeout(240000);
await page.goto(`${BASE}/?devAnim=1`);
await page.waitForFunction(() => window.__mmc && document.querySelector('#loading').hidden);
await page.locator('#mmc-first-name').fill('Munch').then(()=>page.locator('#mmc-last-name').fill('Screens')); await page.locator('#mmc-last-name').press('Enter');
await page.waitForFunction(() => document.querySelector('#ui').dataset.state === 'TUTORIAL');
const tutorial = page.locator('[data-screen="TUTORIAL"]'); for (let i = 0; i < 3; i++) await tutorial.locator('[data-action="next"]').click({ noWaitAfter: true });
await tutorial.getByRole('button', { name: 'Finish', exact: true }).click({ noWaitAfter: true });
await page.waitForFunction(() => document.querySelector('#ui').dataset.state === 'TRAINING');
await completeTrainingForTest(page);
await page.locator('[data-action="begin-main-game"]').click({ noWaitAfter: true });
await page.waitForFunction(() => document.querySelector('#ui').dataset.state === 'MAIN_GAME');
await skipGameplayTutorial(page);
const view = (w) => page.evaluate((w) => { const g = window.__mmc.game; g.viewWidth = w; g.onResize(); }, w);
const face = () => page.evaluate(() => { window.__mmc.player.heading = Math.PI / 4; window.__mmc.munch.object.rotation.y = Math.PI / 4; });
const shot = async (name) => { await page.waitForTimeout(200); await page.screenshot({ path: new URL(name + '.png', output).pathname }); };
// open road just north of the spawn, so trees don't cover Munch in close-ups
await page.evaluate(() => { const g = window.__mmc.game, s = g.snapshot(); s.position.set(-1.5, s.position.y, 9.5); g.restore(s); });
await face(); await page.waitForTimeout(1500);
await view(36); await shot('01_munch_city_default_36m');
await view(16); await shot('02_munch_standing_16m');
await view(9); await shot('02b_munch_standing_close');
for (const [fn, clip, t, name] of [['playThinking', 'Thinking', 0.8, '05_munch_thinking'], ['playEating', 'Eating', 0.95, '06_munch_eating'], ['playHappy', 'Happy', 0.45, '07_munch_happy'], ['playCoughPuke', 'CoughPuke', 1.45, '08_munch_coughpuke'], ['playConfused', 'Confused', 1.35, '09_munch_confused']]) {
  await page.evaluate(([fn]) => { void window.__mmc.munch[fn](); }, [fn]);
  await page.waitForFunction(([c, t]) => window.__mmc.munch.currentClip === c && window.__mmc.munch.animator.action(c).time >= t, [clip, t]);
  await page.evaluate(() => window.__mmc.game.renderAt(window.__mmc.game.time)); // freeze on this frame for the capture
  await shot(name);
  await page.evaluate(() => { const g = window.__mmc.game; g.frozen = false; g.start(); window.__mmc.munch.playIdle(); });
}
// walking / running toward the lower-right (facing the camera side)
await page.keyboard.down('KeyS'); await page.waitForFunction(() => window.__mmc.munch.currentClip === 'Walk'); await page.waitForTimeout(600);
await page.evaluate(() => window.__mmc.game.renderAt(window.__mmc.game.time)); await shot('03_munch_walking');
await page.evaluate(() => { const g = window.__mmc.game; g.frozen = false; g.start(); });
await page.keyboard.down('ShiftLeft'); await page.waitForFunction(() => window.__mmc.munch.currentClip === 'Run'); await page.waitForTimeout(500);
await page.evaluate(() => window.__mmc.game.renderAt(window.__mmc.game.time)); await shot('04_munch_running');
await page.evaluate(() => { const g = window.__mmc.game; g.frozen = false; g.start(); });
await page.keyboard.up('ShiftLeft'); await page.keyboard.up('KeyS'); await page.waitForFunction(() => window.__mmc.munch.currentClip === 'Idle');
// night
await face(); await view(9); await page.keyboard.press('KeyN'); await page.waitForFunction(() => window.__mmc.game.night > 0.97); await shot('10_munch_night_close');
await page.keyboard.press('KeyN'); await page.waitForFunction(() => window.__mmc.game.night < 0.03);
// developer panel
await view(16); await face(); await page.keyboard.press('Backquote');
await page.locator('#mmc-dev-anim [data-clip="Happy"]').click({ noWaitAfter: true });
await page.waitForFunction(() => window.__mmc.munch.currentClip === 'Happy' && window.__mmc.munch.animator.action('Happy').time > 0.4);
await shot('11_dev_animation_panel');
await browser.close();
console.log('screenshots done');
