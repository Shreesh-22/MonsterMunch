// Synthetic localhost ONLY. Real game -> real issuer/ingest handlers -> disposable PostgreSQL -> five views.
// Build with VITE_RESEARCH_SYNC=true VITE_SUPABASE_URL=https://isolated.invalid
// VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_ISOLATED_FIXTURE_ONLY VITE_GLOBAL_LEADERBOARD=false, then preview on 4175.
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,mkdir,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';import {PGlite} from '@electric-sql/pglite';import {chromium} from 'playwright';
import {completeTrainingForTest,skipGameplayTutorial} from './helpers/real-training.mjs';
const base='http://127.0.0.1:4175',temp=await mkdtemp(join(tmpdir(),'mmc-owner-flow-')),out=new URL('../../documentation/screenshots/research-authorization/',import.meta.url);await mkdir(out,{recursive:true});
await build({stdin:{contents:[...['authorization','handler','capability'].map(n=>`export * from '../supabase/functions/mmc-research-ingest/${n}';`),"export * from '../supabase/backend/research';"].join(''),resolveDir:process.cwd()},outfile:join(temp,'backend.mjs'),bundle:true,platform:'node',format:'esm'});
const C=await import(pathToFileURL(join(temp,'backend.mjs'))),db=new PGlite(),key='synthetic-test-signing-key-'.repeat(3),approval='synthetic-owner-test';
await db.exec('CREATE ROLE anon NOLOGIN;CREATE ROLE authenticated NOLOGIN;CREATE ROLE service_role NOLOGIN BYPASSRLS;ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon,authenticated,service_role;');
for(const name of (await readdir('../supabase/migrations')).filter(n=>n.endsWith('.sql')).sort())await db.exec(await readFile('../supabase/migrations/'+name,'utf8'));
let lock=Promise.resolve();const sql=(q,p=[])=>{const next=lock.then(()=>db.query(q,p));lock=next.catch(()=>{});return next;};
const issuer=C.createAuthorizationHandler({enabled:true,selfTestOnly:true,approvalId:approval,signingKey:key,origins:[base],staff:async req=>req.headers.get('authorization')==='Bearer synthetic-owner'?{id:'synthetic-allowlisted-owner'}:false,manage:async args=>(await sql('select public.mmc_research_manage_grant($1,$2,$3,$4,$5,$6) ok',Object.values(args))).rows[0].ok});
const ingest=C.createResearchHandler({enabled:true,allowedOrigins:[base],authorize:async req=>{const token=(req.headers.get('authorization')??'').replace('Bearer ',''),cap=await C.verifyCapability(token,key,approval);if(!cap)return null;const h=await C.digest(token),r=await sql('select public.mmc_research_check_grant($1,$2,false) ok',[h,cap.sessionId]);return r.rows[0].ok?{...cap,authorizationHash:h}:null;},consumeBudget:async cap=>(await sql('select public.mmc_research_check_grant($1,$2,true) ok',[cap.authorizationHash,cap.sessionId])).rows[0].ok,persist:async(bundle,id,sid,sequence,cap)=>{const n=C.normalizeResearch(bundle,{checkpoint:true}),r=await sql('select public.mmc_research_sync($1,$2,$3,$4,$5,$6) received',[sid,sequence,await C.digest(id),await C.digest(C.canonical(bundle)),cap.authorizationHash,n.tables]);return {sessionId:sid,acceptedRecordIds:n.recordIds,receivedAt:r.rows[0].received.toISOString(),idempotencyKey:id};}});
const browser=await chromium.launch({channel:'chrome',headless:true}),context=await browser.newContext({viewport:{width:1440,height:1000}});let emails=0,requests=0;const errors=[],responses=[];
await context.route('**/*',async route=>{
 const req=route.request(),url=new URL(req.url());if(url.origin===base)return route.continue();
 if(url.origin!=='https://isolated.invalid')throw Error('Unexpected external request blocked: '+url.origin);
 const headers={...req.headers(),origin:base};
 if(url.pathname.startsWith('/auth/')){
  if(url.pathname.endsWith('/otp')){assert.equal(req.postDataJSON().create_user,false);assert.equal(url.searchParams.get('redirect_to'),base+'/');emails++;return route.fulfill({json:{},headers:{'Access-Control-Allow-Origin':base}});}
  assert.equal(url.pathname,'/auth/v1/user');return route.fulfill({json:{email_confirmed_at:new Date().toISOString()},headers:{'Access-Control-Allow-Origin':base}});
 }
 const request=new Request(req.url(),{method:req.method(),headers,body:req.method()==='OPTIONS'?undefined:req.postData()});
 const response=await(url.pathname.endsWith('/authorize')?issuer:ingest)(request);responses.push(response.status);if(!url.pathname.endsWith('/authorize')&&req.method()==='POST')requests++;
 return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
});
const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));let checks=0;const check=(label,value)=>{assert.ok(value,label);console.log('PASS',label);checks++;};
const state=s=>page.waitForFunction(s=>document.querySelector('#ui').dataset.state===s,s);
const load=async url=>{await page.goto(url);await page.waitForFunction(()=>window.__mmcItems&&document.querySelector('#loading').hidden);};
const step=async sec=>{for(let t=0;t<sec;t+=.2)await page.evaluate(()=>{const g=window.__mmc.game;for(let t=0;t<.2;t+=1/30)g.step(g.time+1/30,1/30,false);});};
try{
 await load(base);await page.evaluate(()=>{for(let i=0;i<18;i++)localStorage.setItem('mmc.research.v1:historical-'+i,JSON.stringify({events:[],marker:'preserve-'+i}));});
 check('normal root reports missing identity and offers optional recovery',await page.locator('#mmc-owner-access').count()===1&&await page.evaluate(()=>window.__mmcResearchDiagnostics().authorization.state==='local_only_no_browser_identity'));
 await page.locator('#mmc-owner-access summary').click();await page.fill('#mmc-owner-email','owner@example.invalid');await page.getByRole('button',{name:'Email sign-in link'}).click();await page.waitForFunction(()=>document.querySelector('#mmc-owner-access-status').textContent.includes('check its inbox'));
 check('email request alone authorizes no session',emails===1&&(await sql('select count(*)::int n from mmc_ingestion.capability_budgets')).rows[0].n===0);
 await page.screenshot({path:new URL('recovery.png',out).pathname,fullPage:true});
 // Simulate receipt of a valid mailbox verification in this isolated browser only; never production credentials.
 await page.goto('about:blank');await load(base+'/#access_token=synthetic-owner&refresh_token=synthetic-refresh&expires_in=3600');await page.locator('#mmc-research-participation').waitFor();
 check('callback removes fragment and still requires explicit participation',new URL(page.url()).hash===''&&await page.evaluate(()=>window.__mmcResearchDiagnostics().authorization.participation===false));
 await page.locator('#mmc-research-participation').check();await page.screenshot({path:new URL('participation.png',out).pathname,fullPage:true});
 await page.fill('#mmc-first-name','Synthetic');await page.fill('#mmc-last-name','Owner');await page.press('#mmc-last-name','Enter');await state('TUTORIAL');
 const sid=await page.evaluate(()=>window.__mmcUI.session.id);check('new adventure receives a signed fresh session, not historical enrollment',!sid.startsWith('historical-')&&(await sql('select count(*)::int n from mmc_ingestion.capability_budgets where session_id=$1',[sid])).rows[0].n===1);
 const t=page.locator('[data-screen="TUTORIAL"]');for(let i=0;i<3;i++)await t.locator('[data-action="next"]').click();await t.getByRole('button',{name:'Finish',exact:true}).click();await state('TRAINING');
 await completeTrainingForTest(page,{count:4});await page.locator('[data-action="begin-main-game"]').click();await state('MAIN_GAME');await skipGameplayTutorial(page);await page.evaluate(()=>window.__mmc.game.renderer.setAnimationLoop(null));await step(3);
 const slot=await page.evaluate(()=>window.__mmcItems.encounters.slots.find(s=>s.item&&['available','noticed','in-range'].includes(s.state)).index);
 await page.evaluate(i=>{const s=window.__mmcItems.encounters.slots[i],g=window.__mmc.grid,p=g.nearestWalkable(s.position.x+1.2,s.position.z,.35,6)??s.position;window.__mmc.player.position.set(p.x,g.heightAt(p.x,p.z),p.z);},slot);await step(.4);await page.keyboard.press('Space');await step(20);
 for(let i=0;i<100&&await page.evaluate(()=>window.__mmcItems.encounters.interactionState!=='explaining');i++)await step(.4);
 check('actual local gameplay creates prediction and neighbors',await page.evaluate(()=>{const p=window.__mmcItems.store.get(window.__mmcUI.session.id).predictions[0];return p&&p.neighbors.length>0;}));
 await page.keyboard.press('Space');await step(3.4);await page.keyboard.press('Space');await step(.4);await step(310);await state('RESULTS');
 // No manual upload/tick: allow recorder debounce and automatic synchronization to acknowledge completion.
 for(let i=0;i<160;i++){if((await sql('select count(*)::int n from mmc_research.session_results where session_id=$1',[sid])).rows[0].n)break;await new Promise(resolve=>setTimeout(resolve,250));}
 await page.waitForFunction(()=>{const d=window.__mmcResearchDiagnostics().synchronization;const s=d.sessions.find(s=>s.sessionId===d.currentSessionId);return s?.completed&&s.queue.pending===0&&s.queue.acknowledgedSequence>0;},null,{timeout:30000});
 for(const view of ['student_sessions','training_lab_results','knn_models_summary','gameplay_decisions','final_game_results'])check('authorized round reaches '+view,(await sql('select * from public.'+view+' where session_id=$1',[sid])).rows.length>0);
 check('all four training responses and actual nearest neighbors persist',(await sql('select count(*)::int n from mmc_research.training_responses')).rows[0].n===4&&(await sql('select count(*)::int n from mmc_research.prediction_neighbors')).rows[0].n>0);
 check('all eighteen historical journals remain unchanged and absent from database',await page.evaluate(()=>Array.from({length:18},(_,i)=>JSON.parse(localStorage.getItem('mmc.research.v1:historical-'+i)).marker==='preserve-'+i).every(Boolean))&&(await sql('select count(*)::int n from mmc_research.research_sessions')).rows[0].n===1);
 check('no rejected upload responses or page errors',errors.length===0&&!responses.some(s=>s>=400));check('automatic ingestion requests occurred',requests>0);
 await page.screenshot({path:new URL('completed-round.png',out).pathname,fullPage:true});console.log(checks+' owner-authorization browser checks passed; synthetic data remained disposable and local.');
}catch(error){console.log('Local flow diagnostics',JSON.stringify(await page.evaluate(()=>({state:window.__mmcUI.state.snapshot.current,encounter:window.__mmcItems.encounters?.interactionState,research:window.__mmcResearchDiagnostics()}))));console.log('Local response statuses',responses);throw error;}finally{await browser.close();await db.close();await rm(temp,{recursive:true,force:true});}
