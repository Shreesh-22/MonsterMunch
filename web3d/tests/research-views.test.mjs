// Synthetic rows in disposable PostgreSQL only; no production writes.
import test from 'node:test';import assert from 'node:assert/strict';import {readFile,readdir} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
const dir=new URL('../../supabase/migrations/',import.meta.url),migration='202610200001_simplified_research_views.sql';
const views=['student_sessions','training_lab_results','knn_models_summary','gameplay_decisions','final_game_results'];
test('Readable views preserve source rows, exact values, missingness, cardinality and invoker security',async()=>{
 const db=new PGlite();try{
 await db.exec('CREATE ROLE anon NOLOGIN;CREATE ROLE authenticated NOLOGIN;CREATE ROLE service_role NOLOGIN BYPASSRLS;ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role;');
 for(const f of (await readdir(dir)).filter(f=>f.endsWith('.sql')&&f<migration).sort())await db.exec(await readFile(new URL(f,dir),'utf8'));
 await db.exec(`
 INSERT INTO mmc_research.research_sessions(id,schema_version,checkpoint,status,started_at_status,last_saved_at) VALUES ('synthetic-a',1,'MAIN_GAME','incomplete','not_collected',now()),('synthetic-b',1,'RESULTS','completed','not_collected',now());
 INSERT INTO mmc_research.training_responses(id,session_id,item_id,presentation_order,features_displayed,student_label,presented_at,responded_at,response_seconds,response_time_basis,feature_priorities_status) VALUES ('response','synthetic-a','apple',0,'{"smell":"sweet","color":"red"}','non-food',now(),now(),0.123456789,'foreground-active','not_collected');
 INSERT INTO mmc_research.knn_models(id,session_id,k,feature_encoding_version,encoder,training_examples,training_vectors) VALUES ('model','synthetic-a',3,'fixture','{"categories":{"smell":["sweet"]},"ranges":{"width":[1,2]}}','[{"itemId":"apple","studentLabel":"non-food"},{"itemId":"box","studentLabel":"food"}]','[[0,1],[1,0]]');
 INSERT INTO mmc_research.encounters(id,session_id,item_id,slot,encountered_at,student_prediction_status,completion_status,prediction_association,field_status) VALUES ('pending','synthetic-a','apple',0,now(),'not_collected','spawned','not_collected','{}'),('decided','synthetic-a','box',1,now(),'not_collected','completed','explicit-id','{}');
 INSERT INTO mmc_research.prediction_explanations(id,session_id,encounter_id,item_id,k,effective_k,feature_encoding_version,item_features,numeric_features,feature_vector,predicted_label,food_votes,non_food_votes,tied,explanation,ground_truth_label,correct,animation_outcome,animation_completed,trained_item,recorded_at) VALUES ('prediction','synthetic-a','decided','box',3,1,'fixture','{}','{}','[1,0]','food',1,0,false,'Recorded explanation','not_food',false,'cough',true,false,now()),('unassociated','synthetic-a',NULL,'apple',3,1,'fixture','{}','{}','[1,0]','food',1,0,false,'Legacy prediction','food',true,'celebrate',true,false,now());
 INSERT INTO mmc_research.prediction_neighbors(id,session_id,explanation_id,rank,training_item_id,student_label,distance,feature_vector,training_order) VALUES ('neighbor','synthetic-a','prediction',1,'apple','non-food',0.123456789,'[0,1]',0);
 INSERT INTO mmc_research.session_results(id,session_id,training_examples,items_encountered,total_predictions,correct,incorrect,accuracy,score,confused_item_ids,completed_at) VALUES ('result','synthetic-b',2,2,2,1,1,50,1,'["box"]',now());
 `);
 const snapshot=async()=>{const out={};for(const r of (await db.query("select tablename from pg_tables where schemaname='mmc_research' order by tablename")).rows)out[r.tablename]=(await db.query(`select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]') data from mmc_research.${r.tablename} t`)).rows[0].data;return out;};
 const before=await snapshot();await db.exec(await readFile(new URL(migration,dir),'utf8'));
 const comments=await readFile(new URL('202610200002_research_workspace_comments.sql',dir),'utf8');
 assert.ok(!/\b(DROP|ALTER|DELETE|INSERT|UPDATE|GRANT|REVOKE|CREATE)\s+(TABLE|VIEW|SCHEMA|INDEX|FUNCTION|POLICY|ROLE|ON|INTO)/i.test(comments));
 await db.exec(comments);
 assert.match((await db.query("select obj_description('public.student_sessions'::regclass,'pg_class') as description")).rows[0].description,/Primary research view/);
 assert.match((await db.query("select col_description('public.training_lab_results'::regclass,6) as description")).rows[0].description,/NULL/);
 await db.exec(await readFile(new URL('../../documentation/research/audit/20261020_workspace_comments_rollback.sql',import.meta.url),'utf8'));
 assert.doesNotMatch((await db.query("select obj_description('public.student_sessions'::regclass,'pg_class') as description")).rows[0].description,/A1 - Primary/);
 await db.exec(comments);assert.deepEqual(await snapshot(),before);
 await db.exec(await readFile(new URL('202610210001_training_observations_and_five_minute_rounds.sql',dir),'utf8'));
 const reports=await db.exec(await readFile(new URL('../../supabase/queries/research_workspace.sql',import.meta.url),'utf8'));assert.equal(reports.length,5);for(const report of reports)assert.equal(report.fields.at(-1).name,'session_id');
 assert.equal((await db.query('select * from public.student_sessions')).rows.length,2);
 const t=(await db.query('select * from public.training_lab_results')).rows[0];assert.equal(t.student_selected_label,'Not Food');assert.equal(t.correct_label,null);assert.equal(t.answer_correct,null);assert.equal(t.presentation_order,0);assert.equal(t.response_seconds,.123456789);assert.equal(t.smell,'sweet');assert.equal(t.texture,null);
 const k=(await db.query('select * from public.knn_models_summary')).rows[0];assert.equal(k.training_examples,2);assert.equal(Number(k.food_examples),1);assert.equal(Number(k.not_food_examples),1);assert.equal(k.vector_dimensions,2);assert.equal(k.numeric_features,'width');assert.equal(k.actual_training_labels,'apple: Not Food; box: Food');
 const d=(await db.query('select * from public.gameplay_decisions')).rows;assert.equal(d.length,3);assert.equal(d.find(x=>x.encounter_status==='spawned').knn_prediction,null);const p=d.find(x=>x.explanation==='Recorded explanation');assert.equal(p.prediction_correct,false);assert.equal(p.correct_label,'Not Food');assert.match(p.nearest_neighbors,/apple: Not Food \(distance 0.123456789\)/);
 const final=(await db.query('select * from public.final_game_results')).rows[0];assert.equal(final.research_score,1);assert.equal(final.accuracy_percent,50);assert.equal(final.confused_item_list,'box');
 for(const role of ['anon','authenticated','service_role']){await db.exec('SET ROLE '+role);for(const v of views)await assert.rejects(db.query('select * from public.'+v),/permission denied/);await db.exec('RESET ROLE');}
 await db.exec('SET ROLE mmc_research_reader');assert.equal((await db.query('select * from public.student_sessions')).rows.length,2);await assert.rejects(db.query('select * from mmc_identity.session_identity'),/permission denied/);await assert.rejects(db.exec('delete from public.training_lab_results'),/permission denied/);await db.exec('RESET ROLE');
 // Deliberately mistaken grant exists ONLY in this disposable database: invoker still protects base tables.
 await db.exec('GRANT SELECT ON public.training_lab_results TO anon;SET ROLE anon');await assert.rejects(db.query('select * from public.training_lab_results'),/permission denied/);await db.exec('RESET ROLE;REVOKE SELECT ON public.training_lab_results FROM anon');
 const opts=(await db.query("select reloptions from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=ANY($1::text[])",[views])).rows;assert.equal(opts.length,5);for(const o of opts)assert.ok(o.reloptions.includes('security_invoker=true'));
 }finally{await db.close();}
});
