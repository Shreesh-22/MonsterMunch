// Synthetic only: real recorder/store/model/controller -> HTTP Edge handler -> migrated PostgreSQL -> receipt.
import test from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';
import {mkdtemp,readFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {pathToFileURL,fileURLToPath} from 'node:url';import http from 'node:http';import {PGlite} from '@electric-sql/pglite';
process.chdir(fileURLToPath(new URL('..',import.meta.url)));const temp=await mkdtemp(join(tmpdir(),'mmc-sync-test-'));
await build({stdin:{contents:[...['ResearchSync','SyncOutbox','schema','ResearchRecorder','export','upload'].map(x=>`export * from './src/research/${x}';`),...['ItemSessionStore','ItemCatalog','KNN'].map(x=>`export * from './src/items/${x}';`),...['handler','capability','authorization'].map(x=>`export * from '../supabase/functions/mmc-research-ingest/${x}';`),"export * from '../supabase/backend/research';"].join(''),resolveDir:process.cwd()},outfile:join(temp,'sync.mjs'),bundle:true,platform:'node',format:'esm',define:{'import.meta.env.BASE_URL':'"/"','import.meta.env.DEV':'false'}});
const C=await import(pathToFileURL(join(temp,'sync.mjs')));test.after(()=>rm(temp,{recursive:true,force:true}));
const storage=()=>{const m=new Map();return{m,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
const catalog=C.ItemCatalog.fromJson(JSON.parse(await readFile('public/assets/items/catalog.json','utf8'))),salt='synthetic-scope-secret-'.repeat(3),approval='isolated-approved-plan';
const missing=C.notCollected('Not collected in this synthetic test.');
async function database(){const db=new PGlite();await db.exec('CREATE ROLE anon NOLOGIN;CREATE ROLE authenticated NOLOGIN;CREATE ROLE service_role NOLOGIN BYPASSRLS;ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon,authenticated,service_role;');
 const names=['202610150001_research_foundation.sql','202610150002_research_access_design.sql',...['global_leaderboard','research_delivery_receipts','global_leaderboard_hardening','leaderboard_three_minute_rounds','research_ingestion_rpc','research_rpc_permissions','research_checkpoint_sync','research_event_order'].map((name,i)=>`20261018000${i+1}_${name}.sql`),'202610200001_simplified_research_views.sql','202610200002_research_workspace_comments.sql','202610210001_training_observations_and_five_minute_rounds.sql'];for(const n of names)await db.exec(await readFile('../supabase/migrations/'+n,'utf8'));return db;}
function fixture(sid,st=storage()){
 let counter=0;const rec=new C.ResearchRecorder(st,undefined,()=>`${sid}-event-${++counter}`),store=new C.ItemSessionStore(st,rec);
 const session={id:sid,displayName:'Synthetic Private Name',identityCollected:true,firstName:'Synthetic',lastName:'Private',checkpoint:'TRAINING',tutorialComplete:true,trainingComplete:false,lastSavedAt:new Date().toISOString()};
 return {st,rec,store,session,train(){store.startTraining(sid,catalog.items.slice(0,3).map(i=>i.id),'synthetic-existing-fixture');catalog.items.slice(0,3).forEach((item,order)=>store.recordResponse(sid,{itemId:item.id,order,studentLabel:order===0?'non-food':'food',featuresShown:item.features,shownAt:new Date().toISOString(),answeredAt:new Date().toISOString(),responseSeconds:.123456789,responseTimeBasis:'foreground-active'}));const model=store.trainModel(sid,catalog);store.completeTraining(sid);session.trainingComplete=true;return model;},play(model){session.checkpoint='MAIN_GAME';const item=catalog.items[4],spawnedAt=new Date().toISOString();store.logEncounter(sid,{itemId:item.id,slot:0,spawnedAt});store.updateEncounter(sid,spawnedAt,item.id,{noticedAt:spawnedAt,interactedAt:spawnedAt});const encounterId=store.get(sid).encounters[0].encounterId;const p={...model.predict(item.id,C.featureInput(item)),features:item.features,numeric:C.featureInput(item).numeric,groundTruthLabel:'food',recordedAt:new Date().toISOString(),trainedItem:false,animationCompleted:true,encounterId};p.correct=p.predictedLabel==='food';p.animationOutcome=p.correct?'celebrate':'cough';store.savePrediction(sid,p);store.updateEncounter(sid,spawnedAt,item.id,{resolvedAt:p.recordedAt,outcome:p.predictedLabel==='food'?'fed':'left'});store.endChallenge(sid,'all-items',42);store.completeGameplay(sid);session.checkpoint='RESULTS';return p;}};
}
async function backend(){const db=await database();let offline=false,lock=Promise.resolve();
 const run=(fn)=>{const p=lock.then(fn);lock=p.catch(e=>{console.error("Isolated SQL diagnostic:",e.code,e.message);});return p;};
 const manage=async args=>(await run(()=>db.query('select public.mmc_research_manage_grant($1,$2,$3,$4,$5,$6) ok',Object.values(args)))).rows[0].ok;
 const auth=C.createAuthorizationHandler({enabled:true,approvalId:approval,signingKey:salt,origins:['http://localhost'],staff:async req=>req.headers.get('authorization')==='Bearer isolated-researcher',manage});
 const handler=C.createResearchHandler({enabled:true,allowedOrigins:['http://localhost'],authorize:async req=>{const token=(req.headers.get('authorization')??'').replace('Bearer ',''),cap=await C.verifyCapability(token,salt,approval);if(!cap)return null;const hash=await C.digest(token),r=await run(()=>db.query('select public.mmc_research_check_grant($1,$2,false) ok',[hash,cap.sessionId]));return r.rows[0].ok?{...cap,authorizationHash:hash}:null;},consumeBudget:async cap=>(await run(()=>db.query('select public.mmc_research_check_grant($1,$2,true) ok',[cap.authorizationHash,cap.sessionId]))).rows[0].ok,persist:async(bundle,key,sid,sequence,cap)=>{const n=C.normalizeResearch(bundle,{checkpoint:true}),hash=await C.digest(key),payload=await C.digest(C.canonical(bundle));const r=await run(()=>db.query('select public.mmc_research_sync($1,$2,$3,$4,$5,$6) received',[sid,sequence,hash,payload,cap.authorizationHash,n.tables]));return {sessionId:sid,acceptedRecordIds:n.recordIds,receivedAt:r.rows[0].received.toISOString(),idempotencyKey:key};}});
 const server=http.createServer(async(req,res)=>{try{if(offline){res.writeHead(503);res.end('{}');return;}const chunks=[];for await(const c of req)chunks.push(c);const request=new Request('http://localhost'+req.url,{method:req.method,headers:req.headers,body:Buffer.concat(chunks)});const response=await(req.url.endsWith('/authorize')?auth:handler)(request);res.writeHead(response.status,Object.fromEntries(response.headers));res.end(await response.text());}catch(error){console.error('Isolated backend error:',error.code,error.message);res.writeHead(503);res.end('{}');}});await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}`;
 const request=(url,init)=>fetch(url,{...init,headers:{...init.headers,origin:'http://localhost'}});
 const issue=async(action='issue',sessionId)=>{const r=await request(url+'/authorize',{method:'POST',headers:{authorization:'Bearer isolated-researcher','content-type':'application/json'},body:JSON.stringify({action,sessionId,consentReference:'synthetic_consent_001',consentVerified:true})});assert.ok(r.ok);return r.json();};
 return {db,url,request,issue,handler,auth,manage,offline:on=>offline=on,close:async()=>{await new Promise(r=>server.close(r));await db.close();}};
}
function controller(f,token,request){const sync=new C.ResearchSync({enabled:true,url:'https://isolated.supabase.co',publishableKey:'sb_publishable_ISOLATED_FIXTURE_ONLY',storage:f.st,recorder:f.rec,session:async()=>f.session,data:sid=>f.store.get(sid),warn:()=>{},request});sync.acceptLink('#research='+encodeURIComponent(token));assert.equal(sync.newSessionId(),f.session.id);sync.begin(f.session.id,true);f.rec.onSaved=sid=>sync.saved(sid);f.rec.begin(f.session.id,true);return sync;}

test('End-to-end automatic checkpoints: training/KNN, gameplay, feedback, replay, offline refresh and revocation',async()=>{
 const b=await backend();let sync,f;try{
 const grant=await b.issue();f=fixture(grant.sessionId);
 let loseNext=false;const request=async(_url,init)=>{const r=await b.request(b.url+'/ingest',init);if(loseNext&&r.ok){loseNext=false;throw new TypeError('Synthetic response lost after durable commit');}return r;};
 sync=controller(f,grant.capability,request);await sync.tick();
 const model=f.train();f.rec.flush();await sync.tick();
 assert.equal((await b.db.query('select count(*)::int n from mmc_research.training_responses')).rows[0].n,3);
 assert.equal((await b.db.query('select student_label,response_seconds from mmc_research.training_responses order by presentation_order')).rows[0].student_label,'non-food');
 const sourceOrder=(await b.db.query('select id from mmc_research.activity_events order by source_sequence')).rows.map(r=>r.id);assert.deepEqual(sourceOrder,f.rec.snapshot(f.session.id).events.map(e=>e.id));
 const stored=(await b.db.query('select training_examples,training_vectors from mmc_research.knn_models')).rows[0];assert.deepEqual(stored.training_examples,model.snapshot.examples);assert.deepEqual(stored.training_vectors,model.snapshot.vectors);
 b.offline(true);const p=f.play(model);f.rec.flush();await sync.tick();assert.ok(sync.outbox.read(f.session.id).entries.length>0);
 // A fresh controller resumes the SAME persisted authorization and immutable queue after refresh.
 sync.dispose();sync=new C.ResearchSync({enabled:true,url:'https://isolated.supabase.co',publishableKey:'sb_publishable_ISOLATED_FIXTURE_ONLY',storage:f.st,recorder:f.rec,session:async()=>f.session,data:sid=>f.store.get(sid),warn:()=>{},request});f.rec.onSaved=sid=>sync.saved(sid);
 b.offline(false);loseNext=true;sync.online();await sync.tick();assert.ok(sync.outbox.read(f.session.id).entries.length>0);sync.online();await sync.tick();
 const sid=f.session.id;assert.equal(sync.outbox.read(sid).entries.length,0);
 const neighbors=(await b.db.query('select distance,student_label from mmc_research.prediction_neighbors order by rank')).rows;assert.deepEqual(neighbors.map(n=>n.distance),p.neighbors.map(n=>n.distance));assert.deepEqual(neighbors.map(n=>n.student_label),p.neighbors.map(n=>n.studentLabel));
 const resultId=C.stableRecordId(sid,'results','initial-model');f.rec.addFeedback({id:sid+'-feedback',sessionId:sid,at:new Date().toISOString(),itemId:C.recorded(p.itemId),kind:'feedback_submitted',rating:C.recorded('down'),correctedLabel:missing,changedExamples:missing,changedFeatures:missing,resultsBeforeId:C.recorded(resultId),resultsAfterId:missing});f.rec.flush();await sync.tick();
 const feedback=(await b.db.query('select item_id,results_before_id from mmc_research.feedback_records')).rows[0];assert.equal(feedback.item_id,p.itemId);assert.equal(feedback.results_before_id,resultId);
 f.store.startNewRound(sid);f.play(model);f.rec.flush();await sync.tick();await sync.tick();
 assert.equal((await b.db.query('select count(*)::int n from mmc_research.session_results')).rows[0].n,2);
 assert.equal((await b.db.query('select count(*)::int n from mmc_research.prediction_explanations')).rows[0].n,2);
 const counts=await b.db.query('select count(*)::int n from mmc_research.training_responses');assert.equal(counts.rows[0].n,3);
 assert.equal((await b.db.query('select count(*)::int n from mmc_identity.session_identity')).rows[0].n,0);
 const q=sync.outbox.read(sid);assert.equal(q.entries.length,0);assert.ok(q.acknowledged>=3);
 for(const view of ['student_sessions','training_lab_results','knn_models_summary','gameplay_decisions','final_game_results']){
  const rows=(await b.db.query('select * from public.'+view+' where session_id=$1',[sid])).rows;assert.ok(rows.length>0,view+' must contain the authorized completed session');
 }
 await b.issue('revoke',sid);f.rec.record(sid,'ui_action',{metadata:{action:'synthetic-after-revocation'}});f.rec.flush();await sync.tick();assert.ok(sync.outbox.read(sid).entries.length>0);assert.equal(JSON.parse(f.st.getItem(C.AUTH_KEY))[sid].revoked,true);
 }finally{sync?.dispose();f?.rec.dispose();await b.close();}
});

test('Issuance is disabled or staff-only, renewed grants stay scoped and unsigned/expired tokens fail',async()=>{
 const b=await backend();try{
 const denied=await b.auth(new Request('https://local/authorize',{method:'POST',body:'{}'}));assert.equal(denied.status,403);
 const disabled=C.createAuthorizationHandler({enabled:false,approvalId:approval,signingKey:salt,origins:[],staff:async()=>true,manage:async()=>true});assert.equal((await disabled(new Request('https://local',{method:'POST',body:'{}'}))).status,503);
 const g=await b.issue(),renewed=await b.issue('renew',g.sessionId);assert.equal(renewed.sessionId,g.sessionId);assert.notEqual(renewed.capability,g.capability);
 assert.equal(await C.verifyCapability(g.capability,salt,approval,Date.now()+900000),null);
 assert.equal(await C.verifyCapability(g.capability+'x',salt,approval),null);
 const invalid=await b.handler(new Request('https://local/ingest',{method:'POST',headers:{origin:'http://localhost','content-type':'application/json',authorization:'Bearer forged'},body:'{}'}));assert.equal(invalid.status,401);
 for(const role of ['anon','authenticated']){await b.db.exec('SET ROLE '+role);await assert.rejects(b.db.query('select * from mmc_research.training_responses'),/permission denied/);await assert.rejects(b.db.query("select public.mmc_research_sync('other',1,$1,$2,$3,'{}')",['a'.repeat(64),'b'.repeat(64),'c'.repeat(64)]),/permission denied/);await b.db.exec('RESET ROLE');}
 }finally{await b.close();}
});

test('Disabled collection and historical sessions produce no upload; queue corruption/quotas stay explicit',async()=>{
 const f=fixture('old-synthetic');f.rec.begin(f.session.id,true);f.train();f.rec.flush();let sent=0;
 const sync=new C.ResearchSync({enabled:false,url:'https://isolated.supabase.co',publishableKey:'sb_publishable_TEST',storage:f.st,recorder:f.rec,session:async()=>f.session,data:sid=>f.store.get(sid),warn:()=>{},request:async()=>{sent++;throw Error('unexpected');}});sync.saved(f.session.id);sync.online();await sync.tick();assert.equal(sent,0);assert.equal(f.st.getItem(C.AUTH_KEY),null);
 const grant={aud:'mmc-research',approvalId:approval,sessionId:f.session.id,issuedAt:Date.now(),expiresAt:Date.now()+60000,collectionApproved:true,scope:'research:write'},token=await C.signCapability(grant,salt);
 const on=new C.ResearchSync({enabled:true,url:'https://isolated.supabase.co',publishableKey:'sb_publishable_TEST',storage:f.st,recorder:f.rec,session:async()=>f.session,data:sid=>f.store.get(sid),warn:()=>{}});on.acceptLink('#research='+encodeURIComponent(token));assert.equal(on.newSessionId(),undefined);
 const st=storage(),out=new C.SyncOutbox(st),bundle=C.buildResearchBundle(f.session,f.store.get(f.session.id),f.rec.snapshot(f.session.id));out.enqueue(bundle,0,'a');st.setItem(C.SYNC_PREFIX+f.session.id,'broken');assert.throws(()=>out.read(f.session.id));assert.equal(st.getItem(C.SYNC_PREFIX+f.session.id),'broken');
 sync.dispose();on.dispose();f.rec.dispose();
});

test('Server receipts survive response loss, reject conflicts/out-of-order snapshots and enforce revocation atomically',async()=>{
 const b=await backend();let f;try{
 const g=await b.issue();f=fixture(g.sessionId);f.rec.begin(f.session.id,true);const model=f.train();f.play(model);f.rec.flush();
 const bundle=C.buildResearchBundle(f.session,f.store.get(f.session.id),f.rec.snapshot(f.session.id)),n=C.normalizeResearch(bundle,{checkpoint:true}),tokenHash=await C.digest(g.capability),keyHash=await C.digest('synthetic-persisted-key'),payloadHash=await C.digest(C.canonical(bundle));
 const params=[f.session.id,1,keyHash,payloadHash,tokenHash,n.tables],q='select public.mmc_research_sync($1,$2,$3,$4,$5,$6) received';
 const one=await b.db.query(q,params),retry=await b.db.query(q,params);assert.deepEqual(one.rows,retry.rows);
 assert.equal((await b.db.query('select count(*)::int n from mmc_research.training_responses')).rows[0].n,3);
 await assert.rejects(b.db.query(q,[f.session.id,3,'a'.repeat(64),payloadHash,tokenHash,n.tables]),/out_of_order/);
 await assert.rejects(b.db.query(q,[f.session.id,1,keyHash,'b'.repeat(64),tokenHash,n.tables]),/delivery_conflict/);
 const bad=structuredClone(n.tables);bad.training_responses[0].student_label='food';await assert.rejects(b.db.query(q,[f.session.id,2,'d'.repeat(64),'e'.repeat(64),tokenHash,bad]),/immutable_record_conflict/);
 assert.equal((await b.db.query('select sync_sequence from mmc_research.research_sessions')).rows[0].sync_sequence,1);
 await b.issue('revoke',f.session.id);await assert.rejects(b.db.query(q,[f.session.id,2,'f'.repeat(64),payloadHash,tokenHash,n.tables]),/unauthorized/);
 }finally{f?.rec.dispose();await b.close();}
});

test('Outbox preserves unacknowledged batches, detects incomplete receipts and surfaces quota failures',()=>{
 const f=fixture('queue-synthetic');try{f.rec.begin(f.session.id,true);f.train();f.rec.flush();const bundle=C.buildResearchBundle(f.session,f.store.get(f.session.id),f.rec.snapshot(f.session.id));const st=storage(),out=new C.SyncOutbox(st,()=>0);
 out.enqueue(bundle,0,'v1');const entry=out.attempt(f.session.id);assert.ok(entry);assert.throws(()=>out.acknowledge(f.session.id,entry,{sessionId:f.session.id,idempotencyKey:entry.key,receivedAt:new Date().toISOString(),acceptedRecordIds:[]}));assert.equal(out.read(f.session.id).entries.length,1);
 for(let r=1;r<8;r++)out.enqueue(bundle,r,'round'+r);assert.throws(()=>out.enqueue(bundle,8,'round8'),/limit/);assert.equal(out.read(f.session.id).entries.length,8);
 const quota=new C.SyncOutbox({getItem:()=>null,setItem:()=>{throw Error('QuotaExceededError');}});assert.throws(()=>quota.enqueue(bundle,0,'x'),/Quota/);
 }finally{f.rec.dispose();}
});

test('Administrator self-test mode refuses classroom grants and unverified/boolean identities',async()=>{
 let issued=0;const options={enabled:true,selfTestOnly:true,approvalId:'administrator-self-test-v1',signingKey:salt,origins:['http://localhost'],staff:async()=>({id:'verified-administrator'}),manage:async()=>{issued++;return true;}};
 const handler=C.createAuthorizationHandler(options),request=extra=>new Request('https://local/authorize',{method:'POST',headers:{origin:'http://localhost','content-type':'application/json'},body:JSON.stringify({action:'issue',consentReference:'selftest_authorization',consentVerified:true,...extra})});
 assert.equal((await handler(request({}))).status,403);assert.equal(issued,0);
 const response=await handler(request({selfTest:true}));assert.equal(response.status,201);const body=await response.json(),grant=await C.verifyCapability(body.capability,salt,options.approvalId);assert.equal(grant.purpose,'administrator-self-test');assert.equal(grant.administratorId,'verified-administrator');
 const denied=C.createAuthorizationHandler({...options,staff:async()=>false});assert.equal((await denied(request({selfTest:true}))).status,403);
 const missingIdentity=C.createAuthorizationHandler({...options,staff:async()=>true});assert.equal((await missingIdentity(request({selfTest:true}))).status,403);
});

test('Eligibility status verifies the allowlisted identity without minting or renewing any grant',async()=>{
 let writes=0;const deps={enabled:true,selfTestOnly:true,approvalId:'administrator-self-test-v1',signingKey:salt,origins:['http://localhost'],staff:async()=>({id:'verified-owner'}),manage:async()=>{writes++;return true;}};
 const request=()=>new Request('https://local/authorize',{method:'POST',headers:{origin:'http://localhost','content-type':'application/json'},body:JSON.stringify({action:'status'})});
 const response=await C.createAuthorizationHandler(deps)(request());assert.equal(response.status,200);assert.deepEqual(await response.json(),{eligible:true,selfTestOnly:true});assert.equal(writes,0);
 assert.equal((await C.createAuthorizationHandler({...deps,staff:async()=>false})(request())).status,403);assert.equal(writes,0);
});

test('Completed timeout automatically reaches final-results view on scheduled sync, even with zero predictions',async()=>{
 const b=await backend();let sync,f;
 try{
  const grant=await b.issue();f=fixture(grant.sessionId);sync=controller(f,grant.capability,(_url,init)=>b.request(b.url+'/ingest',init));
  f.train();f.session.checkpoint='MAIN_GAME';sync.start();await sync.tick();
  assert.equal((await b.db.query('select count(*)::int n from mmc_research.session_results')).rows[0].n,0);
  // Same persisted completion operations used by ItemIntegration.finishGame; no upload/export button.
  f.store.endChallenge(f.session.id,'time',180);f.store.completeGameplay(f.session.id);
  f.session.checkpoint='RESULTS';f.rec.transition('RESULTS',true);
  // Real recorder debounce and ten-second sync interval; no manual flush/tick/online after completion.
  await new Promise(resolve=>setTimeout(resolve,10_750));
  const saved=(await b.db.query('select * from mmc_research.session_results')).rows;
  assert.equal(saved.length,1);assert.equal(saved[0].total_predictions,0);assert.equal(saved[0].correct,0);assert.equal(saved[0].score,0);assert.ok(saved[0].completed_at);
  assert.equal(f.store.get(f.session.id).gameplayCompletedAt,new Date(saved[0].completed_at).toISOString());
  assert.equal((await b.db.query('select status from mmc_research.research_sessions')).rows[0].status,'completed');
  assert.equal((await b.db.query("select count(*)::int n from mmc_research.activity_events where event_type='session_completed'")).rows[0].n,1);
  const view=(await b.db.query('select * from public.final_game_results')).rows;
  assert.equal(view.length,1);assert.equal(view[0].session_id,f.session.id);assert.equal(view[0].total_predictions,0);assert.ok(view[0].completed_at);
  assert.equal(sync.outbox.read(f.session.id).entries.length,0);
 }finally{sync?.dispose();f?.rec.dispose();await b.close();}
});

test('Transport invokes fetch without a class receiver, matching native Window.fetch requirements',async()=>{
 const f=fixture('receiver-regression');try{
  f.rec.begin(f.session.id,true);f.train();f.rec.flush();const bundle=C.buildResearchBundle(f.session,f.store.get(f.session.id),f.rec.snapshot(f.session.id));
  let called=false;const request=async function(){assert.equal(this,undefined);called=true;return new Response(JSON.stringify({sessionId:f.session.id}));};
  const transport=new C.AuthorizedResearchTransport({url:'https://isolated.invalid',publishableKey:'sb_publishable_ISOLATED_FIXTURE_ONLY',capability:'synthetic',collectionAuthorized:true},request);
  await transport.send(bundle,'synthetic-receiver-test-key');assert.equal(called,true);
 }finally{f.rec.dispose();}
});
