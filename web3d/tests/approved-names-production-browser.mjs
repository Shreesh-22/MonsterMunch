// Authorized fictional engineering sessions only: real training UI and natural five-minute rounds.
// Preparation links and capabilities stay outside Git and are never logged.
import {chromium} from 'playwright';import assert from 'node:assert/strict';import {readFile,mkdir,writeFile} from 'node:fs/promises';import {skipGameplayTutorial} from './helpers/real-training.mjs';
const base='https://monster-munch-six.vercel.app/',linkFile=process.env.MMC_DISPLAY_PREPARATION_FILE;
if(!linkFile)throw Error('Set MMC_DISPLAY_PREPARATION_FILE to the protected preparation text file');
const link=(await readFile(linkFile,'utf8')).split('\n').find(x=>x.startsWith(base+'#leaderboard-display='));if(!link)throw Error('Missing preparation link');
const out=new URL('../../documentation/screenshots/approved-leaderboard-names/',import.meta.url);await mkdir(out,{recursive:true});
const browsers=[],devices=[];
async function round(i){
 const browser=await chromium.launch({channel:'chrome',headless:true});browsers.push(browser);const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage(),errors=[];let submission;
 page.on('request',r=>{if(r.url().endsWith('/mmc-leaderboard-submit')&&r.method()==='POST')submission={url:r.url(),body:r.postData(),headers:Object.fromEntries(Object.entries(r.headers()).filter(([k])=>['content-type','apikey','authorization','x-mmc-session-capability','x-mmc-display-permission','x-mmc-display-prepared-at'].includes(k)))};});
 await context.route('**/functions/v1/mmc-research-ingest/enroll',r=>r.continue({headers:{...r.request().headers(),'x-mmc-verification':'automated-verification'}}));
 page.on('pageerror',e=>errors.push(e.message));const state=s=>page.waitForFunction(s=>document.querySelector('#ui').dataset.state===s,s,{timeout:s==='RESULTS'?360000:120000});
 try{await page.goto(link);}catch{throw Error('Private preparation navigation failed');}await page.waitForFunction(()=>window.__mmcItems&&document.querySelector('#loading').hidden,null,{timeout:120000});if(new URL(page.url()).hash)throw Error('Preparation token was not removed from the URL');assert.equal(await page.evaluate(()=>window.__mmcResearchDiagnostics().synchronization.sourceSessions),0);
 // Return to the normal URL: preparation is durable, and no research interface is shown.
 await page.goto(base);await page.waitForFunction(()=>window.__mmcItems&&document.querySelector('#loading').hidden);
 const firstName=i?'Verification Beta':'Verification Alpha',lastName=i?'Display-林 B':'Display-Élan A',fullName=firstName+' '+lastName;
 await page.fill('#mmc-first-name',firstName);await page.fill('#mmc-last-name',lastName);await page.getByRole('button',{name:'Play',exact:true}).click();await state('TUTORIAL');const sid=await page.evaluate(()=>window.__mmcUI.session.id);console.log('New prospective engineering session',i,sid);
 await page.waitForFunction(sid=>window.__mmcResearchDiagnostics().synchronization.sessions.find(s=>s.sessionId===sid)?.identityAcknowledged===true,sid,{timeout:90000});
 const tutorial=page.locator('[data-screen="TUTORIAL"]');for(let n=0;n<3;n++)await tutorial.locator('[data-action="next"]').click();await tutorial.getByRole('button',{name:'Finish',exact:true}).click();await state('TRAINING');
 for(let n=0;n<4+i;n++){await page.waitForFunction(n=>{const t=window.__mmcItems.training;return t.currentItemId&&t.trainingRecord.responses.length===n&&performance.now()-t.shownPerf>=300;},n);await page.keyboard.press(n%2?'Digit2':'Digit1');await page.waitForFunction(n=>window.__mmcItems.training.trainingRecord.responses.length===n+1,n);}
 await state('TRAINING_COMPLETE');await page.locator('[data-action="begin-main-game"]').click();await state('MAIN_GAME');await skipGameplayTutorial(page);
 await page.waitForFunction(()=>window.__mmcItems.encounters?.slots.some(s=>s.item&&['available','noticed','in-range'].includes(s.state)),null,{timeout:60000});
 // Navigation shortcut only. The actual interaction, KNN decisions and five-minute timer are unchanged.
 await page.evaluate(()=>{const slot=window.__mmcItems.encounters.slots.find(s=>s.item&&['available','noticed','in-range'].includes(s.state)),g=window.__mmc.grid,p=g.nearestWalkable(slot.position.x+1.2,slot.position.z,.35,6)??slot.position;window.__mmc.player.position.set(p.x,g.heightAt(p.x,p.z),p.z);});await page.waitForFunction(()=>window.__mmcItems.encounters.slots.some(s=>s.state==='in-range'));await page.keyboard.press('Space');await page.waitForFunction(()=>window.__mmcItems.encounters.interactionState==='explaining',null,{timeout:90000});await page.keyboard.press('Space');await page.waitForTimeout(3600);await page.keyboard.press('Space');
 const progress=setInterval(()=>console.log('Waiting for natural round completion',i),45000);
 try{await state('RESULTS');}finally{clearInterval(progress);}
 await page.waitForFunction(sid=>{const rows=JSON.parse(localStorage.getItem('mmc.leaderboard.global.v1')??'[]');return rows.some(r=>r.localEntryId.startsWith(sid+'#')&&r.state==='submitted'&&r.nameStatus==='published');},sid,{timeout:120000});
 await page.waitForFunction(sid=>{const d=window.__mmcResearchDiagnostics().synchronization.sessions.find(s=>s.sessionId===sid);return d?.completed&&d.identityAcknowledged&&d.queue.pending===0;},sid,{timeout:90000});
 assert.ok(submission);const duplicate=await page.evaluate(async s=>{const r=await fetch(s.url,{method:'POST',headers:s.headers,body:s.body});return {status:r.status,body:await r.json()};},submission);assert.equal(duplicate.status,200);assert.equal(duplicate.body.duplicate,true);assert.equal(duplicate.body.nameStatus,'published');
 const local=await page.evaluate(sid=>{const row=JSON.parse(localStorage.getItem('mmc.leaderboard.global.v1')).find(r=>r.localEntryId.startsWith(sid+'#')),d=window.__mmcItems.store.get(sid);return {entryId:row.entryId,score:row.payload.score,correct:row.payload.correct,items:row.payload.items,activeSeconds:d.challenge.activeSeconds,round:+row.localEntryId.split('#')[1],sessionProof:JSON.parse(localStorage.getItem('mmc.research.authorizations.v1'))[sid]};},sid);assert.equal(local.activeSeconds,300);assert.deepEqual(errors,[]);
 // Keep original retry proof protected locally; do not put it in evidence committed to Git.
 await writeFile('/tmp/mmc-approved-name-device-'+i+'.json',JSON.stringify({sessionId:sid,firstName,lastName,...local}),{mode:0o600});delete local.sessionProof;
 await page.screenshot({path:new URL('results-'+i+'.png',out).pathname,fullPage:true});
 const d={browser,context,page,sessionId:sid,firstName,lastName,fullName,...local};devices.push(d);console.log('PASS automatic approved-name publication',i,sid,local.score);return d;
}
try{
 const two=await Promise.all([round(0),round(1)]);assert.notEqual(two[0].sessionId,two[1].sessionId);
 for(const d of two){await d.page.goto(base);await d.page.waitForFunction(()=>window.__mmcItems&&document.querySelector('#loading').hidden);await d.page.locator('[data-screen="MAIN_MENU"] [data-action="leaderboard"]').click();await d.page.waitForFunction(names=>names.every(name=>[...document.querySelectorAll('[data-screen="LEADERBOARD"] .mm-lb__name')].some(el=>el.textContent===name)),two.map(d=>d.fullName),{timeout:45000});}
 const rows=await Promise.all(two.map(d=>d.page.locator('[data-screen="LEADERBOARD"] .mm-lb__row').allTextContents()));assert.deepEqual(rows[0],rows[1]);
 // Verify automatic 15-second reads on both independent browser processes.
 const polls=[0,0];two.forEach((d,i)=>d.page.on('response',r=>{if(r.url().includes('/rpc/mmc_leaderboard_page')&&r.status()===200)polls[i]++;}));await new Promise(r=>setTimeout(r,17000));assert.ok(polls.every(n=>n>=1));
 for(let i=0;i<two.length;i++){await two[i].page.screenshot({path:new URL('global-'+i+'.png',out).pathname,fullPage:true});}
 const evidence={engineering_verification:true,sessions:two.map(({sessionId,entryId,fullName,score,correct,items})=>({sessionId,entryId,displayName:fullName,score,correct,items})),identical_rankings:true,reload_persistence:true,natural_five_minute_rounds:true,automatic_name_publication:true,refresh_requests:polls};await writeFile('/tmp/mmc-approved-names-production-verified.json',JSON.stringify(evidence,null,2));console.log('PASS two independent devices: exact names, scores, reload and automatic refresh');
}finally{for(const d of devices)await d.context.close();await Promise.allSettled(browsers.map(b=>b.close()));}
