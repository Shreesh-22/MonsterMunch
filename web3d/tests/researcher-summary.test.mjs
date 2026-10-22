// Disposable PostgreSQL only; no hosted records or permission changes.
import test from 'node:test';import assert from 'node:assert/strict';import {readFile,readdir} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
test('Private researcher summary preserves one row/session, known-answer accuracy, missingness and latest round scores',async()=>{
 const db=new PGlite();try{
 await db.exec('CREATE ROLE anon NOLOGIN;CREATE ROLE authenticated NOLOGIN;CREATE ROLE service_role NOLOGIN BYPASSRLS;');
 const dir=new URL('../../supabase/migrations/',import.meta.url);for(const f of (await readdir(dir)).filter(f=>f.endsWith('.sql')).sort())await db.exec(await readFile(new URL(f,dir),'utf8'));
 await db.exec(`INSERT INTO mmc_research.research_sessions(id,schema_version,checkpoint,status,started_at_status,last_saved_at) VALUES ('synthetic-complete',1,'RESULTS','completed','not_collected',now()),('synthetic-missing',1,'TUTORIAL','incomplete','not_collected',now());
 INSERT INTO mmc_identity.session_identity(session_id,nickname_status,first_name,last_name) VALUES ('synthetic-complete','not_applicable','Summary','Fixture');
 INSERT INTO mmc_research.training_responses(id,session_id,item_id,presentation_order,features_displayed,student_label,presented_at,responded_at,response_seconds,response_time_basis,feature_priorities_status,ground_truth_label,answer_correct) VALUES
 ('t1','synthetic-complete','apple',0,'{}','food',now(),now(),.1,'foreground-active','not_collected','food',true),
 ('t2','synthetic-complete','apple',1,'{}','non-food',now(),now(),.2,'foreground-active','not_collected','food',false),
 ('t3','synthetic-complete','apple',2,'{}','food',now(),now(),.3,'foreground-active','not_collected',NULL,NULL);
 INSERT INTO mmc_research.session_results(id,session_id,training_examples,items_encountered,total_predictions,correct,incorrect,accuracy,score,confused_item_ids,completed_at) VALUES ('r1','synthetic-complete',3,1,1,0,1,0,0,'[]','2026-10-22T01:00:00Z'),('r2','synthetic-complete',3,1,1,1,0,100,1,'[]','2026-10-22T02:00:00Z');
 INSERT INTO mmc_research.activity_events(id,session_id,event_type,screen,occurred_at,metadata) VALUES ('score','synthetic-complete','session_completed','RESULTS','2026-10-22T02:00:00Z','{"gameScore":100}');`);
 const q=await readFile(new URL('../../supabase/queries/researcher_student_results.sql',import.meta.url),'utf8');const rows=(await db.query(q)).rows;assert.equal(rows.length,2);
 const a=rows.find(r=>r.session_uuid==='synthetic-complete');assert.equal(a.student_first_name,'Summary');assert.equal(a.student_last_name,'Fixture');assert.equal(Number(a.training_questions_answered),3);assert.equal(Number(a.training_answers_with_recorded_correctness),2);assert.equal(Number(a.training_accuracy_percent),50);assert.equal(Number(a.latest_result_number),2);assert.equal(a.research_score,1);assert.equal(a.game_points,100);
 const b=rows.find(r=>r.session_uuid==='synthetic-missing');assert.equal(b.student_first_name,null);assert.equal(b.training_accuracy_percent,null);assert.equal(b.game_points,null);assert.equal(b.final_completion_time,null);
 for(const role of ['anon','authenticated','mmc_research_reader','mmc_identity_reader']){await db.exec('SET ROLE '+role);await assert.rejects(db.query(q),/permission denied/);await db.exec('RESET ROLE');}
 }finally{await db.close();}
});
