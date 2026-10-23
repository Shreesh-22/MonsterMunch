// Disposable PostgreSQL. Adversarial histories are never uploaded to production.
import test from 'node:test';import assert from 'node:assert/strict';import {readFile,readdir} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';import {execFileSync} from 'node:child_process';
const csvCell=v=>'"'+String(v).replaceAll('"','""')+'"';
const views=['research_session_overview','research_session_details','research_training_answers','research_gameplay_encounters'];
test('Complete private reports preserve all histories, nulls, ties, cardinality, raw values, identity separation and fresh data',async()=>{
 const db=new PGlite();try{
 await db.exec('CREATE ROLE anon NOLOGIN;CREATE ROLE authenticated NOLOGIN;CREATE ROLE service_role NOLOGIN BYPASSRLS;ALTER DEFAULT PRIVILEGES GRANT ALL ON TABLES TO anon,authenticated,service_role;');
 const dir=new URL('../../supabase/migrations/',import.meta.url);for(const f of (await readdir(dir)).filter(f=>f.endsWith('.sql')).sort())await db.exec(await readFile(new URL(f,dir),'utf8'));
 await db.exec(`INSERT INTO mmc_research.research_sessions(id,schema_version,checkpoint,status,started_at,started_at_status,last_saved_at,completed_at,data_origin) VALUES
 ('fixture-a',1,'RESULTS','completed','2026-10-22T00:00:00.123456Z','recorded',now(),'2026-10-22T00:05:20.123456Z','automated-verification'),('fixture-b',1,'MAIN_GAME','incomplete',NULL,'not_collected',now(),NULL,NULL);
 INSERT INTO mmc_identity.session_identity(session_id,nickname_status,first_name,last_name) VALUES ('fixture-a','not_applicable','Zoë, "Test"','O’Neil');
 INSERT INTO mmc_research.training_responses(id,session_id,item_id,presentation_order,features_displayed,student_label,presented_at,responded_at,response_seconds,response_time_basis,feature_priorities_status,ground_truth_label,answer_correct,attempt) VALUES
 ('t1','fixture-a','apple',0,'{"raw":0.123456789123}','food','2026-10-22T00:00:00.123456Z','2026-10-22T00:00:01.123456Z',1.123456789123,'foreground-active','not_collected','food',true,1),
 ('t2','fixture-a','apple',1,'{}','non-food',now(),now(),2,'foreground-active','not_collected','food',false,2),
 ('t3','fixture-a','custom-historical',2,'{}','food',now(),now(),3,'legacy-wall','not_collected',NULL,NULL,NULL);
 INSERT INTO mmc_research.knn_models(id,session_id,k,feature_encoding_version,encoder,training_examples,training_vectors) VALUES ('m2','fixture-a',3,'v1','{}','[{"itemId":"apple","studentLabel":"food"}]','[[0.123456789123]]'),('m1','fixture-a',3,'v2','{}','[]','[]');
 INSERT INTO mmc_research.encounters(id,session_id,item_id,slot,encountered_at,student_prediction_status,completion_status,prediction_association,field_status) VALUES
 ('e2','fixture-a','apple',0,'2026-10-22T00:01:00Z','not_collected','spawned','explicit-id','{}'),('e1','fixture-a','umbrella',1,'2026-10-22T00:01:00Z','not_collected','spawned','not_collected','{}'),('eb','fixture-b','apple',0,'2026-10-22T00:01:00Z','not_collected','spawned','not_collected','{}');
 INSERT INTO mmc_research.prediction_explanations(id,session_id,encounter_id,item_id,k,effective_k,feature_encoding_version,item_features,numeric_features,feature_vector,predicted_label,food_votes,non_food_votes,tied,explanation,ground_truth_label,correct,animation_outcome,animation_completed,trained_item,recorded_at) VALUES
 ('p2','fixture-a','e2','apple',3,2,'v1','{}','{}','[0.123456789123]','food',2,0,false,E'Explanation, "quoted"\nsecond line','food',true,'celebrate',true,false,'2026-10-22T00:01:02Z'),
 ('p1','fixture-a','e2','apple',3,1,'v1','{}','{}','[0]','non-food',0,1,false,'Wrong','food',false,'cough',false,false,'2026-10-22T00:01:02Z'),
 ('unlinked','fixture-a',NULL,'apple',3,1,'v1','{}','{}','[0]','food',1,0,false,'Historical unlinked','food',true,'celebrate',true,false,'2026-10-22T00:01:03Z');
 INSERT INTO mmc_research.prediction_neighbors(id,session_id,explanation_id,rank,training_item_id,student_label,distance,feature_vector,training_order) VALUES
 ('n2','fixture-a','p2',2,'umbrella','non-food',0.987654321987,'[0.111111111111]',1),('n1','fixture-a','p2',1,'apple','food',0.123456789123,'[0.123456789123]',0);
 INSERT INTO mmc_research.activity_events(id,session_id,event_type,occurred_at,screen,item_id,metadata) VALUES
 ('action-linked','fixture-a','ui_action','2026-10-22T00:01:02Z','MAIN_GAME','apple','{"action":"inspect","encounterId":"e2","attempted":true}'),
 ('action-near','fixture-a','ui_action','2026-10-22T00:01:02Z','MAIN_GAME','apple','{"action":"inspect"}'),
 ('action-other-session','fixture-b','ui_action','2026-10-22T00:01:02Z','MAIN_GAME','apple','{"action":"inspect","encounterId":"e2"}'),
 ('score','fixture-a','session_completed','2026-10-22T00:05:20.123456Z','RESULTS',NULL,'{"gameScore":150}');
 INSERT INTO mmc_research.session_results(id,session_id,training_examples,items_encountered,total_predictions,correct,incorrect,accuracy,score,confused_item_ids,completed_at) VALUES
 ('r1','fixture-a',2,1,1,0,1,0,0,'[]','2026-10-22T00:04:00Z'),('r2','fixture-a',2,2,2,1,1,50,1,'["apple"]','2026-10-22T00:05:20.123456Z');
 INSERT INTO mmc_research.feedback_records(id,session_id,occurred_at,feedback_kind,rating,field_status) VALUES ('f1','fixture-a',now(),'feedback_submitted','up','{}');
 INSERT INTO mmc_research.retraining_events(id,session_id,started_at,field_status,model_before,model_after) VALUES ('rt1','fixture-a',now(),'{}','{"k":1}','{"k":3}');`);
 const q=async v=>(await db.query('select * from mmc_identity.'+v+" order by session_id")).rows;
 const overview=await q(views[0]);assert.equal(overview.length,2);const a=overview.find(r=>r.session_id==='fixture-a'),b=overview.find(r=>r.session_id==='fixture-b');
 assert.equal(Number(a.total_training_attempts),3);assert.equal(Number(a.unique_training_items),2);assert.equal(Number(a.training_accuracy_pct),50);assert.equal(Number(a.total_encounters),2);assert.equal(Number(a.encounters_with_predictions),1);assert.equal(Number(a.total_prediction_records),3);assert.ok(Math.abs(Number(a.knn_prediction_accuracy_pct)-200/3)<1e-10);assert.equal(a.model_id,null);assert.equal(Number(a.saved_model_count),2);assert.equal(a.research_correct_prediction_count,1);assert.equal(a.game_points,150);assert.equal(Number(a.session_wall_duration_seconds),320);
 assert.equal(b.student_full_name,null);assert.equal(b.training_accuracy_pct,null);assert.equal(b.knn_prediction_accuracy_pct,null);assert.equal(b.game_points,null);assert.equal(b.data_origin,null);
 const details=await q(views[1]),d=details.find(r=>r.session_id==='fixture-a');
 const ids=(arr)=>arr.map(r=>r.source.id);assert.deepEqual(ids(d.training_lab_data),['t1','t2','t3']);assert.deepEqual(ids(d.knn_model_data),['m1','m2']);assert.deepEqual(ids(d.gameplay_data),['e1','e2']);assert.deepEqual(ids(d.prediction_data),['p1','p2','unlinked']);
 assert.deepEqual(ids(d.prediction_data[1].neighbors),['n1','n2']);assert.equal(d.prediction_data[1].neighbors[0].source.distance,.123456789123);assert.equal(d.training_lab_data[0].source.response_seconds,1.123456789123);assert.match(d.training_lab_data[0].source.presented_at,/123456/);assert.equal(d.training_lab_data[2].source.answer_correct,null);assert.equal(d.training_lab_data[2].item_name,'custom-historical');assert.equal(d.knn_model_data[0].created_at,null);assert.equal(d.prediction_data[0].model_id,null);
 assert.equal(d.activity_history_data.length,3);assert.equal(d.final_results_data.length,2);assert.equal(d.feedback_data.length,1);assert.equal(d.retraining_data.length,1);assert.equal(d.gameplay_data[1].explicit_student_actions.length,1);assert.equal(d.gameplay_data[1].explicit_student_actions[0].id,'action-linked');assert.match(d.training_lab_summary,/01 \| Apple/);assert.match(d.training_lab_summary,/03 \| custom-historical/);assert.match(d.gameplay_summary,/Prediction: Not recorded/);
 const games=await q(views[3]);assert.equal(games.length,3);assert.equal(games.find(r=>r.encounter_id==='e2').predictions_data.length,2);assert.equal(games.find(r=>r.encounter_id==='e2').food_votes,null);assert.equal((await q(views[2])).length,3);
 // Raw JSON source is complete, not a handpicked subset. PostgreSQL JSONB equality retains precision.
 for(const [column,table] of [['training_lab_data','training_responses'],['knn_model_data','knn_models'],['gameplay_data','encounters'],['prediction_data','prediction_explanations'],['final_results_data','session_results']]){
 const source=(await db.query(`select to_jsonb(t) raw from mmc_research.${table} t where session_id='fixture-a' order by id`)).rows.map(r=>r.raw);assert.deepEqual(d[column].map(r=>r.source).sort((a,b)=>a.id.localeCompare(b.id)),source);
 }
 // The saved names-first query joins by exact session ID, preserves missing identities,
 // and uses the existing private views without duplicating source data.
 const named=await db.query(await readFile(new URL('../../supabase/queries/named_student_research_report.sql',import.meta.url),'utf8'));
 assert.deepEqual(named.fields.slice(0,4).map(f=>f.name),['First Name','Last Name','Full Name','Session ID']);assert.equal(named.rows.length,2);
 const namedA=named.rows.find(r=>r['Session ID']==='fixture-a'),namedB=named.rows.find(r=>r['Session ID']==='fixture-b');
 assert.equal(namedA['First Name'],d.student_first_name);assert.equal(namedA['Last Name'],d.student_last_name);assert.equal(namedA['Full Name'],d.student_full_name);assert.equal(namedA['Training Lab Answers'],d.training_lab_summary);assert.equal(namedA['Gameplay Decisions and KNN Predictions'],d.gameplay_summary);assert.equal(Number(namedA['Training Accuracy (%)']),50);assert.equal(namedA['Game Points'],150);assert.equal(namedB['Full Name'],null);
 const quality=(await db.query(await readFile(new URL('../../supabase/tests/research_reporting_verification.sql',import.meta.url),'utf8'))).rows;assert.equal(quality.length,20);assert.ok(quality.every(r=>r.passed));
 const csv=Object.keys(d).map(csvCell).join(',')+'\r\n'+Object.values(d).map(x=>csvCell(typeof x==='object'&&x!==null?JSON.stringify(x):x??'')).join(',')+'\r\n';assert.ok(csv.includes('""Test""'));assert.deepEqual(JSON.parse(JSON.stringify(d.training_lab_data)),d.training_lab_data);assert.ok(csv.includes('\\n')||csv.includes('\n'));
 const exported=JSON.parse(execFileSync('python3',['-c','import csv,json,sys; print(json.dumps(list(csv.DictReader(sys.stdin))))'],{input:csv,encoding:'utf8'}))[0];assert.equal(exported.training_lab_summary,d.training_lab_summary);assert.equal(exported.student_first_name,d.student_first_name);for(const c of ['training_lab_data','gameplay_data','prediction_data','knn_model_data','activity_history_data','final_results_data','feedback_data','retraining_data'])assert.deepEqual(JSON.parse(exported[c]),d[c]);
 for(const role of ['anon','authenticated','service_role','mmc_research_reader','mmc_identity_reader','mmc_research_ingest']){await db.exec('SET ROLE '+role);for(const v of views)await assert.rejects(db.query('select * from mmc_identity.'+v),/permission denied/);await db.exec('RESET ROLE');}
 await db.exec('CREATE ROLE reporting_fixture NOLOGIN;GRANT mmc_identity_reader,mmc_research_reader TO reporting_fixture;SET ROLE reporting_fixture');assert.equal((await q(views[0])).length,2);assert.equal((await q(views[1])).length,2);await assert.rejects(db.exec("delete from mmc_research.research_sessions where id='fixture-a'"),/permission denied/);await db.exec('RESET ROLE');
 // A timestamp is not a unique result FK: preserve scores/events but do not guess their pairing.
 await db.exec("insert into mmc_research.session_results(id,session_id,training_examples,items_encountered,total_predictions,correct,incorrect,accuracy,score,confused_item_ids,completed_at) values('r3','fixture-a',3,1,1,1,0,100,1,'[]','2026-10-22T00:05:20.123456Z')");
 assert.equal((await q(views[0])).find(r=>r.session_id==='fixture-a').game_points,null);const ambiguous=(await q(views[1])).find(r=>r.session_id==='fixture-a').final_results_data.filter(r=>r.source.id!=='r1');assert.equal(ambiguous.length,2);assert.ok(ambiguous.every(r=>r.game_points===null&&Number(r.same_completion_time_result_count)===2));
 // Ordinary nonmaterialized views include a new row immediately; no refresh/trigger/table copy.
 await db.exec("insert into mmc_research.research_sessions(id,schema_version,checkpoint,status,started_at_status,last_saved_at) values('new-live',1,'TUTORIAL','incomplete','not_collected',now())");assert.equal((await q(views[0])).length,3);assert.equal((await q(views[1])).length,3);
 }finally{await db.close();}
});

test('Existing authorized checkpoint RPC keeps synchronizing while nonmaterialized reports are queried',async()=>{
 const db=new PGlite();try{
 await db.exec('CREATE ROLE anon NOLOGIN;CREATE ROLE authenticated NOLOGIN;CREATE ROLE service_role NOLOGIN BYPASSRLS;');const dir=new URL('../../supabase/migrations/',import.meta.url);for(const f of(await readdir(dir)).filter(f=>f.endsWith('.sql')).sort())await db.exec(await readFile(new URL(f,dir),'utf8'));
 const sid=crypto.randomUUID(),hash='a'.repeat(64),time='2026-10-22T12:00:00Z';
 await db.exec('SET ROLE service_role');assert.equal((await db.query('select public.mmc_research_enroll($1,$2,$3,$4,$5,$6,true) ok',[sid,'b'.repeat(64),hash,'fixture-only',new Date(Date.now()+600000).toISOString(),'c'.repeat(64)])).rows[0].ok,true);await db.exec('RESET ROLE');
 for(let seq=1;seq<=3;seq++){
 const tables={research_sessions:[{id:sid,schema_version:1,checkpoint:'TRAINING',status:'incomplete',started_at:time,started_at_status:'recorded',first_observed_at:time,last_saved_at:time,completed_at:null,active_ms:seq*1000,screen_active_ms:{TRAINING:seq*1000},activity_coverage:'prospective-only',field_status:{},data_origin:'automated-verification'}],training_responses:Array.from({length:seq},(_,n)=>({id:sid+'-answer-'+n,session_id:sid,item_id:'apple',presentation_order:n,features_displayed:{color:'Red'},student_label:'food',ground_truth_label:'food',answer_correct:true,attempt:n+1,presented_at:time,responded_at:time,response_seconds:.123456789,response_time_basis:'foreground-active',feature_priorities:null,feature_priorities_status:'not_collected',field_status:{}}))};
 for(const name of ['activity_events','training_plans','knn_models','encounters','prediction_explanations','prediction_neighbors','session_results','feedback_records','retraining_events'])tables[name]??=[];
 const params=[sid,seq,String(seq).repeat(64),'d'.repeat(64),hash,tables];
 await db.exec('SET ROLE service_role');await db.query('select public.mmc_research_sync($1,$2,$3,$4,$5,$6)',params);await db.exec('RESET ROLE');
 const [overview,details]=await Promise.all([db.query('select * from mmc_identity.research_session_overview where session_id=$1',[sid]),db.query('select * from mmc_identity.research_session_details where session_id=$1',[sid])]);assert.equal(Number(overview.rows[0].total_training_attempts),seq);assert.equal(details.rows[0].training_lab_data.length,seq);
 // Same checkpoint replay is idempotent, even after reports have read it.
 await db.exec('SET ROLE service_role');await db.query('select public.mmc_research_sync($1,$2,$3,$4,$5,$6)',params);await db.exec('RESET ROLE');assert.equal((await db.query('select count(*)::int n from mmc_research.training_responses where session_id=$1',[sid])).rows[0].n,seq);
 }
 }finally{await db.close();}
});
