import assert from 'node:assert/strict';import {writeFile} from 'node:fs/promises';
const {chromium}=await import(process.env.MMC_PLAYWRIGHT_MODULE || 'playwright');
const output=new URL('../../documentation/screenshots/',import.meta.url).pathname;
const browser=await chromium.launch({headless:true});
try {
const page=await browser.newPage();await page.goto(process.env.MMC_TEST_URL || 'http://localhost:5173');await page.locator('#loading').waitFor({state:'hidden',timeout:60000});
const measurements=await page.evaluate(async()=>{const game=window.__mmc.game,original=game.renderer.render;let renders=0;game.renderer.render=function(){renders++;};const results=[];for(const cap of [30,60,0]){game.setFpsCap(cap);await new Promise(resolve=>setTimeout(resolve,250));const before=game.snapshot().time,start=performance.now(),count=renders;await new Promise(resolve=>setTimeout(resolve,1000));const seconds=(performance.now()-start)/1000;results.push({cap,renderRate:(renders-count)/seconds,reportedFps:window.__mmcPerf.fps,simulationDelta:game.snapshot().time-before,seconds});}game.renderer.render=original;return results;});
assert.ok(measurements[0].renderRate<=35);assert.ok(measurements[1].renderRate>measurements[0].renderRate*1.5);
for(const sample of measurements){assert.ok(Math.abs(sample.simulationDelta/sample.seconds-1)<0.15);assert.ok(Math.abs(sample.reportedFps-sample.renderRate)<8);}
await writeFile(output+'fps-verification.json',JSON.stringify({note:'Renderer replaced with a lightweight call counter to isolate cap/timing behavior. These rates are not GPU benchmarks.',measurements},null,2));console.log(measurements);
}finally{await browser.close();}
