import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
const {chromium}=await import(process.env.MMC_PLAYWRIGHT_MODULE??'playwright');
const browser=await chromium.launch({headless:true});const report={};
try{
 for(const [name,url] of [['baseline',process.env.MMC_BASELINE_URL??'http://127.0.0.1:4180'],['current',process.env.MMC_TEST_URL??'http://127.0.0.1:4173']]){
  const page=await browser.newPage({viewport:{width:960,height:600}});await page.goto(url);await page.waitForFunction(()=>window.__mmc&&document.querySelector('#loading').hidden);
  report[name]=await page.evaluate(()=>{const {game,alarms}=window.__mmc;game.renderAt(2);const metrics={quality:game.qualityLevel,calls:game.renderer.info.render.calls,triangles:game.renderer.info.render.triangles,geometries:game.renderer.info.memory.geometries};
   for(const s of alarms.schedule)alarms.trigger(s.alarm);
   for(let i=0;i<300;i++)game.step(i/60,1/60,false);
   const milliseconds=[];for(let j=0;j<5;j++){const start=performance.now();for(let i=0;i<1000;i++)game.step(i/60,1/60,false);milliseconds.push((performance.now()-start)/1000);}
   return {...metrics,stepMilliseconds:milliseconds,medianStepMilliseconds:[...milliseconds].sort((a,b)=>a-b)[2],audioSources:window.__mmc.spatialAudio?.diagnostics.sources.length};
  });await page.close();
 }
 for(const key of ['quality','calls','triangles','geometries'])assert.equal(report.current[key],report.baseline[key]);
 // Software WebGL timings vary; this isolates CPU simulation/effects with rendering omitted.
 assert.ok(report.current.medianStepMilliseconds-report.baseline.medianStepMilliseconds<0.5);
 report.note='Same viewport, quality, time and city. Step timings omit renderer and include existing environment effects; these are not real GPU FPS measurements.';
 await writeFile(new URL('../../documentation/screenshots/polish-spatial/performance.json',import.meta.url),JSON.stringify(report,null,2));console.log(report);
}finally{await browser.close();}
