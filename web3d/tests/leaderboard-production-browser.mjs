// USER-AUTHORIZED hosted engineering verification only. Actual UI/clock, fresh browser, no Auth or prior saves.
// Creates clearly tagged engineering-test sessions; never impersonates students or inserts SQL records.
import {chromium} from 'playwright';import assert from 'node:assert/strict';import {mkdir,writeFile} from 'node:fs/promises';
import {skipGameplayTutorial} from './helpers/real-training.mjs';
const prefix=process.env.MMC_VERIFY_PREFIX??'mmc-leaderboard-production',label=process.env.MMC_VERIFY_LABEL??'Monday',resilience=process.env.MMC_VERIFY_RESILIENCE==='true',file='/tmp/'+prefix+'-sessions.json';
const base='https://monster-munch-six.vercel.app/',out=new URL('../../documentation/screenshots/'+prefix+'/',import.meta.url);await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true}),context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage();
const errors=[],auth=[],ingestion=[],sessions=[],boardReads=[];let leaderboardAttempts=0,lastLeaderboardRequest=null;let leaderboardSuppressed=0,offline=false,offlineFailures=0,duplicateReplays=0,lastDelivery=null;
// This nonsecret header ONLY marks engineering data; it provides no authorization or extra permissions.
await context.route('**/functions/v1/mmc-research-ingest/enroll',route=>route.continue({headers:{...route.request().headers(),'x-mmc-verification':'automated-verification'}}));
// User-authorized leaderboard verification: real completed engineering rounds are submitted normally.
await context.route('**/functions/v1/mmc-leaderboard-submit',route=>{if(route.request().method()==='POST'){leaderboardAttempts++;if(process.env.MMC_VERIFY_FAIL_LEADERBOARD_ONCE==='true'&&leaderboardAttempts===1)return route.abort('internetdisconnected');}return route.continue();});
page.on('response',async r=>{if(r.url().includes('/rpc/mmc_leaderboard_top')&&r.status()===200)try{boardReads.push({at:Date.now(),rows:await r.json()});}catch{};if(r.url().endsWith('/mmc-leaderboard-submit')&&[200,201].includes(r.status())){lastLeaderboardRequest={url:r.url(),headers:r.request().headers(),body:r.request().postData()};}});
// Transient delivery failure only: saves and game clocks continue; no records are fabricated.
await context.route('**/functions/v1/mmc-research-ingest',async route=>{if(offline&&route.request().method()==='POST'){offlineFailures++;return route.abort('internetdisconnected');}return route.continue();});
page.on('response',r=>{if(r.url().endsWith('/mmc-research-ingest')&&r.status()===200&&r.request().method()==='POST'){const q=r.request(),h=q.headers();lastDelivery={url:q.url(),body:q.postData(),headers:{'content-type':'application/json',apikey:h.apikey,authorization:h.authorization}};}});
page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/auth/'))auth.push(new URL(r.url()).pathname);});page.on('response',r=>{if(r.url().includes('/mmc-research-ingest'))ingestion.push({path:new URL(r.url()).pathname,status:r.status()});});
const state=s=>page.waitForFunction(s=>document.querySelector('#ui').dataset.state===s,s,{timeout:s==='RESULTS'?360000:120000});
const load=async()=>{await page.goto(base);await page.waitForFunction(()=>window.__mmcItems&&document.querySelector('#loading').hidden,null,{timeout:120000});};
let progress;try{
 await load();assert.equal(await page.evaluate(()=>window.__mmcResearchDiagnostics().synchronization.sourceSessions),0);assert.equal(await page.evaluate(()=>localStorage.getItem('mmc.research.admin.auth.v1')),null);assert.equal(await page.locator('#mmc-owner-access,#mmc-research-participation,#mmc-station-setup,#mmc-station-controls').count(),0);console.log('PASS fresh production browser: no login, prior storage, setup or research controls');
 for(let round=0;round<1;round++){
  const firstName=process.env.MMC_VERIFY_DISTINCT_NAMES==='true'?(round?'Verification Beta':'Verification Alpha'):'Verification';
  if(round)await load();await page.fill('#mmc-first-name',firstName);await page.fill('#mmc-last-name',label+(round?' Two':' One'));await page.getByRole('button',{name:'Play',exact:true}).click();await state('TUTORIAL');
  const sid=await page.evaluate(()=>window.__mmcUI.session.id);assert.ok(!sessions.some(s=>s.sessionId===sid));
  await page.waitForFunction(sid=>JSON.parse(localStorage.getItem('mmc.research.authorizations.v1')??'{}')[sid]?.grant?.verification===true,sid,{timeout:45000});
  await page.waitForFunction(sid=>window.__mmcResearchDiagnostics().synchronization.sessions.find(s=>s.sessionId===sid)?.identityAcknowledged===true,sid,{timeout:90000});
  console.log('PASS automatic identity acknowledgment before Training Lab',sid);sessions.push({sessionId:sid,firstName,lastName:label+(round?' Two':' One'),startedAt:new Date().toISOString(),identityAcknowledgedBeforeTraining:true});
  await writeFile(file,JSON.stringify({sessions},null,2));
  const t=page.locator('[data-screen="TUTORIAL"]');for(let i=0;i<3;i++)await t.locator('[data-action="next"]').click();await t.getByRole('button',{name:'Finish',exact:true}).click();await state('TRAINING');
  for(let i=0;i<(round?6:4);i++){
   await page.waitForFunction(i=>{const t=window.__mmcItems.training;return t.currentItemId&&t.trainingRecord.responses.length===i&&performance.now()-t.shownPerf>=300;},i);
   await page.keyboard.press(i%2?'Digit2':'Digit1');await page.waitForFunction(i=>window.__mmcItems.training.trainingRecord.responses.length===i+1,i);
  }
  await state('TRAINING_COMPLETE');console.log('PASS natural 20-second training complete',sid);await page.locator('[data-action="begin-main-game"]').click();await state('MAIN_GAME');await skipGameplayTutorial(page);
  if(resilience&&round===0){offline=true;await page.waitForTimeout(22000);assert.ok(offlineFailures>0);assert.ok(await page.evaluate(()=>window.__mmcResearchDiagnostics().synchronization.sessions.some(s=>s.queue.pending>0)));offline=false;await page.evaluate(()=>window.dispatchEvent(new Event('online')));console.log('PASS queued research survives connection failures and retries automatically');}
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
  await page.waitForFunction(sid=>window.__mmcItems.global.record(sid+'#0')?.state==='submitted',sid,{timeout:90000});
  const leaderboard=await page.evaluate(sid=>{const r=window.__mmcItems.global.record(sid+'#0');return {entryId:r.entryId,rank:r.rank,pseudonym:r.payload.displayName,submissionKey:r.submissionKey,score:r.payload.score};},sid);sessions[round].leaderboard=leaderboard;assert.ok(lastLeaderboardRequest);const replay=await page.evaluate(async r=>{const response=await fetch(r.url,{method:'POST',headers:r.headers,body:r.body});return {status:response.status,body:await response.json()};},lastLeaderboardRequest);assert.equal(replay.status,200);assert.equal(replay.body.entryId,leaderboard.entryId);assert.equal(replay.body.duplicate,true);sessions[round].duplicateRetryVerified=true;
  assert.equal(local.challenge.activeSeconds,300);assert.ok(local.predictions.length>0);assert.ok(local.predictions[0].neighbors.length>0);sessions[round].local=local;sessions[round].finishedAt=new Date().toISOString();
  if(resilience){assert.ok(lastDelivery);const receipt=await page.evaluate(async d=>{const r=await fetch(d.url,{method:'POST',headers:d.headers,body:d.body});return {status:r.status,body:await r.json()};},lastDelivery);assert.equal(receipt.status,200);assert.equal(receipt.body.sessionId,sid);assert.equal(receipt.body.idempotencyKey,JSON.parse(lastDelivery.body).idempotencyKey);duplicateReplays++;console.log('PASS identical delivery replay acknowledged without a new record');}
  await writeFile(file,JSON.stringify({sessions,auth,ingestion,errors,leaderboardSuppressed,offlineFailures,duplicateReplays},null,2));await page.locator('[data-screen="RESULTS"] .mm-results__points').waitFor({state:'visible',timeout:30000});await page.waitForTimeout(1800);await page.screenshot({path:new URL('results-'+(round+1)+'.png',out).pathname,fullPage:true});console.log('PASS actual five-minute completed round and upload acknowledgments',sid);
 }
 assert.equal(auth.length,0);assert.equal(errors.length,0);assert.ok(!ingestion.some(r=>r.status>=400));console.log('PASS completed production leaderboard submission; no browser authentication and no rejected ingestion requests');
 await page.reload();await page.waitForFunction(()=>window.__mmcItems&&document.querySelector('#loading').hidden);await page.locator('[data-screen="MAIN_MENU"] [data-action="leaderboard"]').click();
 await page.waitForTimeout(65000);await page.screenshot({path:new URL('leaderboard-after-refresh.png',out).pathname,fullPage:true});const ranks=await page.locator('[data-screen="LEADERBOARD"] .mm-lb__row').allTextContents();sessions[0].menuRankingsAfterReload=ranks;await writeFile(file,JSON.stringify({sessions,auth,ingestion,errors,leaderboardSuppressed,leaderboardAttempts,boardReads},null,2));
}finally{if(progress)clearInterval(progress);await browser.close();}
