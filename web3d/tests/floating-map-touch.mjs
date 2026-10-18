import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import { completeTrainingForTest, skipGameplayTutorial } from './helpers/real-training.mjs';
const {chromium}=await import(process.env.MMC_PLAYWRIGHT_MODULE??'playwright');
const output=new URL('../../documentation/screenshots/floating-navigation/',import.meta.url);
await mkdir(output,{recursive:true});
const browser=await chromium.launch({headless:true});
const report={errors:[],textLayouts:[]};
try{
 const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
 const page=await context.newPage();page.on('pageerror',e=>report.errors.push(e.message));
 await page.goto(process.env.MMC_TEST_URL??'http://127.0.0.1:4173');
 await page.waitForFunction(()=>window.__mmc&&document.querySelector('#loading').hidden);
 await page.evaluate(()=>window.__mmc.game.renderAt(2));
 await page.locator('#mmc-first-name').fill('Floating').then(()=>page.locator('#mmc-last-name').fill('Touch Explorer'));await page.locator('#mmc-last-name').press('Enter');
 for(let i=0;i<4;i++)await page.locator('[data-screen="TUTORIAL"] [data-action="next"]').click();
 await completeTrainingForTest(page);
 await page.locator('[data-action="begin-main-game"]').click();
 await page.waitForFunction(()=>document.querySelector('#ui').dataset.state==='MAIN_GAME'); await skipGameplayTutorial(page);
 const snapshot=()=>page.evaluate(()=>({player:window.__mmc.player.position.toArray(),camera:window.__mmc.game.camera.position.toArray(),session:localStorage.getItem('mmc.sessions.v1')}));
 const before=await snapshot();
 await page.locator('.mmc-minimap__badge').tap();
 await page.waitForFunction(()=>document.querySelector('#ui').dataset.state==='MAP');
 const transform=()=>page.locator('.mmc-city-map__canvas').evaluate(el=>el.style.transform);
 const initial=await transform(),viewport=await page.locator('.mmc-city-map__viewport').boundingBox();
 // The upper-left of the viewport is transparent space, outside the island silhouettes.
 const session=await context.newCDPSession(page),start={x:viewport.x+8,y:viewport.y+8};
 await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[start]});
 for(let i=1;i<=5;i++)await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:start.x+i*14,y:start.y+i*10}]});
 await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await page.waitForTimeout(80);assert.notEqual(await transform(),initial);report.transparentTouchPan=true;
 await page.locator('[data-map-control="in"]').tap();assert.equal(await page.locator('output.mmc-city-map__zoom').textContent(),'125%');
 await page.locator('[data-map-control="reset"]').tap();assert.equal(await page.locator('output.mmc-city-map__zoom').textContent(),'100%');
 await page.locator('.mmc-city-map__viewport').focus();await page.keyboard.press('ArrowRight');assert.notEqual(await transform(),initial);report.keyboardPan=true;
 for(const width of [390,320])for(const scale of [1,1.25,1.5]){
  await page.setViewportSize({width,height:844});await page.evaluate(scale=>document.querySelector('#ui').style.setProperty('--mmc-text-scale',String(scale)),scale);
  const layout=await page.evaluate(()=>{const h=document.querySelector('.mmc-city-map__header p').getBoundingClientRect(),c=document.querySelector('.mmc-map-close').getBoundingClientRect(),p=document.querySelector('.mmc-city-map').getBoundingClientRect();return {hintOverlapsClose:h.right>c.left&&h.top<c.bottom&&h.bottom>c.top,overflow:document.documentElement.scrollWidth>innerWidth,panelOverflow:p.right>innerWidth||p.bottom>innerHeight};});
  assert.equal(layout.hintOverlapsClose,false);assert.equal(layout.overflow,false);assert.equal(layout.panelOverflow,false);report.textLayouts.push({width,scale,...layout});
 }
 assert.deepEqual(await snapshot(),before);await page.locator('.mmc-map-close').tap();await page.waitForFunction(()=>document.querySelector('#ui').dataset.state==='MAIN_GAME');assert.deepEqual(await snapshot(),before);
 assert.deepEqual(report.errors,[]);report.passed=true;
 await writeFile(new URL('touch-report.json',output),JSON.stringify(report,null,2));console.log('Transparent-space touch drag, touch buttons, keyboard panning and six mobile text-size layouts passed.');
}finally{await browser.close();}
