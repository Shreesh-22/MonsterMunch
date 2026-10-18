const { chromium } = await import(process.env.MMC_PLAYWRIGHT_MODULE ?? 'playwright');
import assert from 'node:assert/strict';
import { mkdir,writeFile } from 'node:fs/promises';
import { completeTrainingForTest, skipGameplayTutorial } from './helpers/real-training.mjs';
const output=new URL('../../documentation/screenshots/game-flow/',import.meta.url);await mkdir(output,{recursive:true});
const browser=await chromium.launch({headless:true});
const errors=[];const report={};
try{
 const page=await browser.newPage({viewport:{width:1280,height:800}});page.on('pageerror',e=>errors.push(e.message));
 const state=async expected=>await page.waitForFunction(s=>document.querySelector('#ui').dataset.state===s,expected);
 const shot=async name=>{await page.waitForTimeout(220);await page.evaluate(()=>window.__mmc.game.renderAt(2));await page.screenshot({path:new URL(name+'.png',output).pathname});};
 const load=async()=>{await page.goto('http://127.0.0.1:4173');await page.waitForFunction(()=>window.__mmc&&document.querySelector('#loading').hidden);await page.evaluate(()=>window.__mmc.game.renderAt(2));};
 await load();await state('MAIN_MENU');await shot('main-menu-desktop');
 assert.equal(await page.locator('#mmc-code').count(),0);assert.equal(await page.locator('[data-screen="MAIN_MENU"] [data-action="how-to-play"]').count(),0);
 await page.locator('#mmc-session button[type="submit"]').click();await state('MAIN_MENU');assert.match(await page.locator('#mmc-validation').innerText(),/first name and last name/);
 await page.locator('[data-screen="MAIN_MENU"] [data-action="leaderboard"]').click();await state('LEADERBOARD');await shot('leaderboard-desktop');await page.locator('[data-screen="LEADERBOARD"] .mm-lb__foot button').click();
 await page.locator('[data-screen="MAIN_MENU"] [data-action="settings"]').click();await state('SETTINGS');await page.keyboard.press('Escape');await state('MAIN_MENU');
 await page.locator('#mmc-first-name').fill('  Test').then(()=>page.locator('#mmc-last-name').fill('Explorer  '));await page.locator('#mmc-last-name').press('Enter');await state('TUTORIAL');
 const tutorial=page.locator('[data-screen="TUTORIAL"]');assert.equal(await tutorial.locator('[data-action="prev"]').isDisabled(),true);assert.equal(await tutorial.getByRole('button',{name:'Finish',exact:true}).count(),0);assert.equal(await tutorial.locator('.mmc-step:enabled').count(),0);
 for(let i=0;i<3;i++)await tutorial.locator('[data-action="next"]').click();await shot('tutorial-final-desktop');
 await tutorial.getByRole('button',{name:'Finish',exact:true}).click();await state('TRAINING');await shot('training-desktop');
 assert.equal(await page.locator('[data-action="training-preview"]').count(),0);
 report.saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('mmc.sessions.v1')).sessions);assert.equal(report.saved[0].tutorialComplete,true);assert.equal(report.saved[0].trainingComplete,false);assert.equal(report.saved[0].checkpoint,'TRAINING');assert.equal(report.saved[0].displayName,'Test Explorer');
 assert.equal(await page.evaluate(()=>{try{window.__mmcUI.state.navigate('MAIN_GAME');return false;}catch{return true;}}),true);
 await page.keyboard.press('Escape');await state('PAUSED');await page.locator('[data-screen="PAUSED"] [data-action="settings"]').click();await state('SETTINGS');await page.keyboard.press('Escape');await state('PAUSED');await page.locator('[data-screen="PAUSED"] [data-action="resume"]').click();await state('TRAINING');
 await load();await state('MAIN_MENU');await page.locator('#mmc-first-name').fill('Test').then(()=>page.locator('#mmc-last-name').fill('Explorer'));await page.locator('#mmc-last-name').press('Enter');await page.locator('[data-action="continue-adventure"]').click();await state('TRAINING');
 // Future completed-session fixture, isolated to this test browser; no shipped data or student bypass.
 await completeTrainingForTest(page);await state('TRAINING_COMPLETE');await page.locator('[data-action="begin-main-game"]').click();await state('MAIN_GAME');await skipGameplayTutorial(page); await skipGameplayTutorial(page);
 await page.waitForFunction(()=>document.querySelector('.mmc-map-player').hasAttribute('transform'));
 report.map=await page.evaluate(async()=>await(await fetch('/assets/minimap/city-map.json')).json());assert.equal(report.map.bridges.length,9);assert.equal(report.map.districts.length,9);
 report.metrics=await page.evaluate(()=>({calls:window.__mmc.game.renderer.info.render.calls,triangles:window.__mmc.game.renderer.info.render.triangles,geometries:window.__mmc.game.renderer.info.memory.geometries}));
 for(const [x,z,h] of [[0,14,0],[-66,-66,Math.PI/2],[66,66,Math.PI],[-34,0,-Math.PI/2]]){
  await page.evaluate(([x,z,h])=>{window.__mmc.player.position.set(x,window.__mmc.player.position.y,z);window.__mmc.player.heading=h;},[x,z,h]);
  const expected=`translate(50 50) rotate(${(180-h*180/Math.PI).toFixed(2)})`;
  await page.waitForFunction(t=>document.querySelector('.mmc-map-player').getAttribute('transform')===t,expected);
 }
 await page.evaluate(()=>{window.__mmc.player.position.copy(window.__mmc.grid.spawn);window.__mmc.game.frozen=false;window.__mmc.game.start();});
 const before=await page.evaluate(()=>window.__mmc.player.position.toArray());await page.keyboard.down('KeyW');await page.waitForTimeout(1200);await page.keyboard.up('KeyW');const after=await page.evaluate(()=>window.__mmc.player.position.toArray());assert.notDeepEqual(before,after);report.movement={before,after};
 await page.evaluate(()=>window.__mmc.game.renderAt(2));await page.evaluate(()=>window.__mmcUI.state.navigate('EXPLORATION'));await state('EXPLORATION');await shot('minimap-desktop');
 await page.locator('[data-screen="HUD"] [data-action="settings"]').click();assert.equal(await page.locator('.mmc-minimap').isVisible(),false);await page.keyboard.press('Escape');
 await page.setViewportSize({width:390,height:844});await shot('minimap-mobile');
 report.overlap=await page.evaluate(()=>{const a=document.querySelector('.mmc-minimap').getBoundingClientRect(),b=document.querySelector('.mmc-objective').getBoundingClientRect();return a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;});assert.equal(report.overlap,false);
 await page.evaluate(()=>{window.__mmcUI.state.navigate('MAIN_MENU');document.querySelector('#mmc-resume').hidden=true;});await page.locator('#mmc-first-name').fill('').then(()=>page.locator('#mmc-last-name').fill(''));await shot('main-menu-mobile');
 await page.locator('#mmc-first-name').fill('Test').then(()=>page.locator('#mmc-last-name').fill('Explorer'));await page.locator('#mmc-last-name').press('Enter');await page.locator('[data-action="new-adventure"]').click();await state('TUTORIAL');for(let i=0;i<3;i++)await tutorial.locator('[data-action="next"]').click();await shot('tutorial-final-mobile');await tutorial.getByRole('button',{name:'Finish',exact:true}).click();await state('TRAINING');await shot('training-mobile');
 await page.locator('[data-screen="TRAINING"] [data-action="back-menu"]').click();await page.locator('#mmc-last-name').press('Enter');await page.waitForFunction(()=>!document.querySelector('#mmc-resume').hidden);assert.equal(await page.locator('[data-action="continue-adventure"]').isVisible(),false);assert.match(await page.locator('#mmc-resume-message').innerText(),/more than one/i);await shot('duplicate-name-mobile');
 await page.locator('[data-screen="MAIN_MENU"] [data-action="leaderboard"]').click();await shot('leaderboard-mobile');
 assert.deepEqual(errors,[]);report.errors=errors;report.passed=true;await writeFile(new URL('report.json',output),JSON.stringify(report,null,2));console.log('Game flow, persistence, gates, map tracking and responsive screenshots passed.',report.metrics);
}finally{await browser.close();}
