// Synthetic localhost ONLY. Real game -> real issuer/ingest handlers -> disposable PostgreSQL -> five views.
// Build with VITE_RESEARCH_SYNC=true VITE_SUPABASE_URL=https://isolated.invalid
// VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_ISOLATED_FIXTURE_ONLY VITE_GLOBAL_LEADERBOARD=false, then preview on 4175.
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,mkdir,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';import {PGlite} from '@electric-sql/pglite';import {chromium} from 'playwright';
import {completeTrainingForTest,skipGameplayTutorial} from './helpers/real-training.mjs';
const base='http://127.0.0.1:4175',temp=await mkdtemp(join(tmpdir(),'mmc-owner-flow-')),out=new URL('../../documentation/screenshots/automatic-research/',import.meta.url);await mkdir(out,{recursive:true});
await build({stdin:{contents:[...['authorization','handler','capability','enrollment','identity'].map(n=>`export * from '../supabase/functions/mmc-research-ingest/${n}';`),"export * from '../supabase/backend/research';"].join(''),resolveDir:process.cwd()},outfile:join(temp,'backend.mjs'),bundle:true,platform:'node',format:'esm'});
const C=await import(pathToFileURL(join(temp,'backend.mjs'))),db=new PGlite(),key='synthetic-test-signing-key-'.repeat(3),approval='synthetic-owner-test';
await db.exec('CREATE ROLE anon NOLOGIN;CREATE ROLE authenticated NOLOGIN;CREATE ROLE service_role NOLOGIN BYPASSRLS;ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon,authenticated,service_role;');
for(const name of (await readdir('../supabase/migrations')).filter(n=>n.endsWith('.sql')).sort())await db.exec(await readFile('../supabase/migrations/'+name,'utf8'));
let lock=Promise.resolve();const sql=(q,p=[])=>{const next=lock.then(()=>db.query(q,p));lock=next.catch(()=>{});return next;};
const enrollment=C.createEnrollmentHandler({enabled:true,namespace:approval,signingKey:key,origins:[base],register:async a=>(await sql('select public.mmc_research_enroll($1,$2,$3,$4,$5,$6,$7) ok',Object.values(a))).rows[0].ok});
const authorize=async req=>{const token=(req.headers.get('authorization')??'').replace('Bearer ',''),cap=await C.verifyCapability(token,key,approval);if(!cap)return null;const h=await C.digest(token),r=await sql('select public.mmc_research_check_grant($1,$2,false) ok',[h,cap.sessionId]);return r.rows[0].ok?{...cap,authorizationHash:h,dataOrigin:cap.verification?'automated-verification':'participant'}:null;};
const consume=async cap=>(await sql('select public.mmc_research_check_grant($1,$2,true) ok',[cap.authorizationHash,cap.sessionId])).rows[0].ok;
const ingest=C.createResearchHandler({enabled:true,allowedOrigins:[base],authorize,consumeBudget:consume,persist:async(bundle,id,sid,sequence,cap)=>{const n=C.normalizeResearch(bundle,{checkpoint:true});n.tables.research_sessions[0].data_origin=cap.dataOrigin;const r=await sql('select public.mmc_research_sync($1,$2,$3,$4,$5,$6) received',[sid,sequence,await C.digest(id),await C.digest(C.canonical(bundle)),cap.authorizationHash,n.tables]);return {sessionId:sid,acceptedRecordIds:n.recordIds,receivedAt:r.rows[0].received.toISOString(),idempotencyKey:id};}});
const identity=C.createIdentityHandler({enabled:true,origins:[base],authorize,consume,save:async a=>(await sql('select public.mmc_research_save_identity($1,$2,$3,$4) ok',Object.values(a))).rows[0].ok});
const browser=await chromium.launch({channel:'chrome',headless:true}),context=await browser.newContext({viewport:{width:1440,height:1000}});let emails=0,requests=0,offline=false;const errors=[],responses=[];
await context.route('**/*',async route=>{
 const req=route.request(),url=new URL(req.url());if(url.origin===base)return route.continue();
 if(url.origin!=='https://isolated.invalid')throw Error('Unexpected external request blocked: '+url.origin);
 const headers={...req.headers(),origin:base};
 if(url.pathname.startsWith('/auth/')){
  if(url.pathname.endsWith('/otp')){assert.equal(req.postDataJSON().create_user,false);assert.equal(url.searchParams.get('redirect_to'),base+'/');emails++;return route.fulfill({json:{},headers:{'Access-Control-Allow-Origin':base}});}
  assert.equal(url.pathname,'/auth/v1/user');return route.fulfill({json:{email_confirmed_at:new Date().toISOString()},headers:{'Access-Control-Allow-Origin':base}});
 }
 if(offline)return route.fulfill({status:503,json:{error:'synthetic_offline'}});
 const request=new Request(req.url(),{method:req.method(),headers,body:req.method()==='OPTIONS'?undefined:req.postData()});
 const response=await(url.pathname.endsWith('/enroll')?enrollment:url.pathname.endsWith('/identity')?identity:ingest)(request);responses.push(response.status);if(!url.pathname.endsWith('/authorize')&&req.method()==='POST')requests++;
 return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
});
const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));let checks=0;const check=(label,value)=>{assert.ok(value,label);console.log('PASS',label);checks++;};
const state=s=>page.waitForFunction(s=>document.querySelector('#ui').dataset.state===s,s);
const load=async url=>{await page.goto(url);await page.waitForFunction(()=>window.__mmcItems&&document.querySelector('#loading').hidden);};
const step=async sec=>{for(let t=0;t<sec;t+=.2)await page.evaluate(()=>{const g=window.__mmc.game;for(let t=0;t<.2;t+=1/30)g.step(g.time+1/30,1/30,false);});};
const waitRow=async(q,p)=>{for(let i=0;i<160;i++){const r=await sql(q,p);if(r.rows.length)return r.rows;await new Promise(resolve=>setTimeout(resolve,250));}assert.fail('Expected automatic database observation did not arrive');};
const names=async(first,last)=>{await page.fill('#mmc-first-name',first);await page.fill('#mmc-last-name',last);};
const play=async(first,last)=>{await names(first,last);await page.getByRole('button',{name:'Play',exact:true}).click();await state('TUTORIAL');return page.evaluate(()=>window.__mmcUI.session.id);};
const reload=async()=>{await page.reload();await page.waitForFunction(()=>window.__mmcItems&&document.querySelector('#loading').hidden);};
try{
 await load(base);check('fresh browser has no owner login or research controls',await page.locator('#mmc-owner-access,#mmc-research-participation,#mmc-station-setup,#mmc-station-controls').count()===0);
 await page.evaluate(()=>{for(let i=0;i<18;i++)localStorage.setItem('mmc.research.v1:historical-'+i,JSON.stringify({events:[],marker:'preserve-'+i}));});
 const sid=await play('  Zoë  ','O’Neil');const t=page.locator('[data-screen="TUTORIAL"]');for(let i=0;i<3;i++)await t.locator('[data-action="next"]').click();await t.getByRole('button',{name:'Finish',exact:true}).click();await state('TRAINING');await completeTrainingForTest(page,{count:4});await page.locator('[data-action="begin-main-game"]').click();await state('MAIN_GAME');await skipGameplayTutorial(page);await page.evaluate(()=>window.__mmc.game.renderer.setAnimationLoop(null));await step(3);
 const slot=await page.evaluate(()=>window.__mmcItems.encounters.slots.find(s=>s.item&&['available','noticed','in-range'].includes(s.state)).index);
 await page.evaluate(i=>{const s=window.__mmcItems.encounters.slots[i],g=window.__mmc.grid,p=g.nearestWalkable(s.position.x+1.2,s.position.z,.35,6)??s.position;window.__mmc.player.position.set(p.x,g.heightAt(p.x,p.z),p.z);},slot);await step(.4);await page.keyboard.press('Space');await step(20);
 for(let i=0;i<100&&await page.evaluate(()=>window.__mmcItems.encounters.interactionState!=='explaining');i++)await step(.4);
 await page.keyboard.press('Space');await step(3.4);await page.keyboard.press('Space');await step(.4);await step(310);await state('RESULTS');await waitRow('select * from mmc_research.session_results where session_id=$1',[sid]);const mapping=(await waitRow('select * from mmc_identity.session_identity where session_id=$1',[sid]))[0];
 check('exact entered name is automatically mapped to the game UUID',mapping.first_name==='  Zoë  '&&mapping.last_name==='O’Neil');
 for(const view of ['student_sessions','training_lab_results','knn_models_summary','gameplay_decisions','final_game_results']){const rows=(await sql('select * from public.'+view+' where session_id=$1',[sid])).rows;check('automatic records reach '+view+' without names',rows.length>0&&!JSON.stringify(rows).includes('Zoë'));}
 check('training keys/attempts and actual KNN vectors/neighbors persist',(await sql('select * from mmc_research.training_responses where session_id=$1',[sid])).rows.every(r=>r.ground_truth_label!==null&&r.answer_correct!==null&&r.attempt>0)&&(await sql('select * from mmc_research.prediction_neighbors where session_id=$1',[sid])).rows.length>0);
 await reload();const sid2=await play('Alex','Kim');await waitRow('select * from mmc_identity.session_identity where session_id=$1',[sid2]);check('consecutive student has a separate correct name/UUID mapping',sid2!==sid&&(await sql('select first_name from mmc_identity.session_identity where session_id=$1',[sid2])).rows[0].first_name==='Alex');
 await reload();const sid3=await play('Alex','Kim');await waitRow('select * from mmc_identity.session_identity where session_id=$1',[sid3]);check('Play creates a new UUID even when names match',sid3!==sid2&&(await sql("select count(*)::int n from mmc_identity.session_identity where first_name='Alex' and last_name='Kim'")).rows[0].n===2);
 await reload();await names('Alex','Kim');await page.locator('#mmc-resume-session').waitFor();await page.selectOption('#mmc-resume-session',sid2);await page.locator('[data-action="continue-adventure"]').click();await state('TUTORIAL');check('explicitly resuming an interrupted adventure keeps its UUID',await page.evaluate(s=>window.__mmcUI.session.id===s,sid2));
 await reload();offline=true;const sid4=await play('Offline','Student');check('offline Play starts without waiting for authorization',![sid,sid2,sid3].includes(sid4));offline=false;await page.evaluate(()=>window.dispatchEvent(new Event('online')));await waitRow('select * from mmc_identity.session_identity where session_id=$1',[sid4]);check('offline data and name recover automatically',(await sql('select first_name from mmc_identity.session_identity where session_id=$1',[sid4])).rows[0].first_name==='Offline');
 check('historical sessions remain unchanged and unuploaded',await page.evaluate(()=>Array.from({length:18},(_,i)=>JSON.parse(localStorage.getItem('mmc.research.v1:historical-'+i)).marker==='preserve-'+i).every(Boolean))&&(await sql('select count(*)::int n from mmc_research.research_sessions')).rows[0].n===4);
 const token=await page.evaluate(s=>JSON.parse(localStorage.getItem('mmc.research.authorizations.v1'))[s].token,sid2),hash=await C.digest(token);
 check('duplicate identity writes do not create duplicates',(await sql('select public.mmc_research_save_identity($1,$2,$3,$4) ok',[sid2,hash,'Alex','Kim'])).rows[0].ok);check('conflicting names cannot overwrite a session mapping',!(await sql('select public.mmc_research_save_identity($1,$2,$3,$4) ok',[sid2,hash,'Other','Name'])).rows[0].ok);
 check('private identities stay inaccessible to browser roles',(await sql("select not has_table_privilege('anon','mmc_identity.session_identity','select') and not has_table_privilege('authenticated','mmc_identity.session_identity','select') as private")).rows[0].private);
 check('no Supabase Auth requests were made',emails===0);check('no browser errors',errors.length===0);await reload();await page.screenshot({path:new URL('fresh-normal-menu.png',out).pathname,fullPage:true});console.log(checks+' automatic research browser checks passed.');
}catch(error){console.log('Local diagnostic',JSON.stringify(await page.evaluate(()=>window.__mmcResearchDiagnostics())));console.log('Local statuses',responses);throw error;}finally{await browser.close();await db.close();await rm(temp,{recursive:true,force:true});}
