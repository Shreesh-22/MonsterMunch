// USER-AUTHORIZED hosted engineering verification only. Actual UI/clock, fresh browser, no Auth or prior saves.
// Creates clearly tagged engineering-test sessions; never impersonates students or inserts SQL records.
import {chromium} from 'playwright';import assert from 'node:assert/strict';import {mkdir,writeFile} from 'node:fs/promises';
import {skipGameplayTutorial} from './helpers/real-training.mjs';
const base='https://monster-munch-six.vercel.app/',out=new URL('../../documentation/screenshots/automatic-production/',import.meta.url);await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true}),context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage();
const errors=[],auth=[],ingestion=[],sessions=[];let leaderboardSuppressed=0;
// This nonsecret header ONLY marks engineering data; it provides no authorization or extra permissions.
await context.route('**/functions/v1/mmc-research-ingest/enroll',route=>route.continue({headers:{...route.request().headers(),'x-mmc-verification':'automated-verification'}}));
// Preserve the public ranking: test rounds must not add engineering scores to the global leaderboard.
await context.route('**/functions/v1/mmc-leaderboard-submit',route=>{leaderboardSuppressed++;return route.fulfill({status:503,json:{error:'engineering_verification_not_ranked'},headers:{'Access-Control-Allow-Origin':new URL(base).origin}});});
page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/auth/'))auth.push(new URL(r.url()).pathname);});page.on('response',r=>{if(r.url().includes('/mmc-research-ingest'))ingestion.push({path:new URL(r.url()).pathname,status:r.status()});});
const state=s=>page.waitForFunction(s=>document.querySelector('#ui').dataset.state===s,s,{timeout:s==='RESULTS'?360000:120000});
const load=async()=>{await page.goto(base);await page.waitForFunction(()=>window.__mmcItems&&document.querySelector('#loading').hidden,null,{timeout:120000});};
let progress;try{
 await load();assert.equal(await page.evaluate(()=>window.__mmcResearchDiagnostics().synchronization.sourceSessions),0);assert.equal(await page.evaluate(()=>localStorage.getItem('mmc.research.admin.auth.v1')),null);assert.equal(await page.locator('#mmc-owner-access,#mmc-research-participation,#mmc-station-setup,#mmc-station-controls').count(),0);console.log('PASS fresh production browser: no login, prior storage, setup or research controls');
 for(let round=0;round<2;round++){
  if(round)await load();await page.fill('#mmc-first-name','Verification');await page.fill('#mmc-last-name',round?'Monday Two':'Monday One');await page.getByRole('button',{name:'Play',exact:true}).click();await state('TUTORIAL');
  const sid=await page.evaluate(()=>window.__mmcUI.session.id);assert.ok(!sessions.some(s=>s.sessionId===sid));
  await page.waitForFunction(sid=>JSON.parse(localStorage.getItem('mmc.research.authorizations.v1')??'{}')[sid]?.grant?.verification===true,sid,{timeout:45000});
  console.log('PASS new hosted engineering session',sid);sessions.push({sessionId:sid,firstName:'Verification',lastName:round?'Monday Two':'Monday One',startedAt:new Date().toISOString()});
  await writeFile('/tmp/mmc-automatic-production-sessions.json',JSON.stringify({sessions},null,2));
  const t=page.locator('[data-screen="TUTORIAL"]');for(let i=0;i<3;i++)await t.locator('[data-action="next"]').click();await t.getByRole('button',{name:'Finish',exact:true}).click();await state('TRAINING');
  for(let i=0;i<(round?6:4);i++){
   await page.waitForFunction(i=>{const t=window.__mmcItems.training;return t.currentItemId&&t.trainingRecord.responses.length===i&&performance.now()-t.shownPerf>=300;},i);
   await page.keyboard.press(i%2?'Digit2':'Digit1');await page.waitForFunction(i=>window.__mmcItems.training.trainingRecord.responses.length===i+1,i);
  }
  await state('TRAINING_COMPLETE');console.log('PASS natural 20-second training complete',sid);await page.locator('[data-action="begin-main-game"]').click();await state('MAIN_GAME');await skipGameplayTutorial(page);
  await page.waitForFunction(()=>window.__mmcItems.encounters?.slots.some(s=>s.item&&['available','noticed','in-range'].includes(s.state)),null,{timeout:60000});
  // Engineering navigation shortcut only; decisions, KNN, animations, clocks and records all run normally.
  await page.evaluate(()=>{const slot=window.__mmcItems.encounters.slots.find(s=>s.item&&['available','noticed','in-range'].includes(s.state)),g=window.__mmc.grid,p=g.nearestWalkable(slot.position.x+1.2,slot.position.z,.35,6)??slot.position;window.__mmc.player.position.set(p.x,g.heightAt(p.x,p.z),p.z);});
  await page.waitForFunction(()=>window.__mmcItems.encounters?.slots.some(s=>s.state==='in-range'));await page.keyboard.press('Space');
  await page.waitForFunction(()=>window.__mmcItems.encounters.interactionState==='explaining',null,{timeout:90000});await page.keyboard.press('Space');await page.waitForTimeout(3600);await page.keyboard.press('Space');
  progress=setInterval(async()=>{try{const d=await page.evaluate(()=>({remaining:Math.round(window.__mmcItems.challenge?.clock.remaining??0),state:window.__mmcUI.state.snapshot.current}));console.log('Production round progress',sid,JSON.stringify(d));}catch{}},30000);
  // No time manipulation: wait for the actual five-minute round to expire.
  await state('RESULTS');clearInterval(progress);progress=null;
  await page.waitForFunction(sid=>{const d=window.__mmcResearchDiagnostics().synchronization.sessions.find(s=>s.sessionId===sid);return d?.completed&&d.identityAcknowledged&&d.queue.pending===0&&d.queue.acknowledgedSequence>1;},sid,{timeout:90000});
  const local=await page.evaluate(()=>{const sid=window.__mmcUI.session.id,d=window.__mmcItems.store.get(sid);return {sessionId:sid,training:d.training.responses,model:d.knn,predictions:d.predictions,encounters:d.encounters,completedAt:d.gameplayCompletedAt,challenge:d.challenge,diagnostics:window.__mmcResearchDiagnostics()};});
  assert.equal(local.challenge.activeSeconds,300);assert.ok(local.predictions.length>0);assert.ok(local.predictions[0].neighbors.length>0);sessions[round].local=local;sessions[round].finishedAt=new Date().toISOString();
  await writeFile('/tmp/mmc-automatic-production-sessions.json',JSON.stringify({sessions,auth,ingestion,errors,leaderboardSuppressed},null,2));await page.screenshot({path:new URL('results-'+(round+1)+'.png',out).pathname,fullPage:true});console.log('PASS actual five-minute completed round and upload acknowledgments',sid);
 }
 assert.equal(auth.length,0);assert.equal(errors.length,0);assert.ok(!ingestion.some(r=>r.status>=400));console.log('PASS two consecutive production students; no browser authentication and no rejected ingestion requests');
}finally{if(progress)clearInterval(progress);await browser.close();}
