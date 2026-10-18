// One isolated two-browser smoke test. No production scores or research records are created.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {startLocalSupabase} from './helpers/local-supabase.mjs';
const sb=await startLocalSupabase({allowedOrigins:['http://127.0.0.1:54400']});
const compiled=await build({stdin:{contents:"export * from './src/leaderboard/GlobalLeaderboard';export * from './src/items/Leaderboard';",resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'browser',define:{'import.meta.env':'{}'}});
const moduleUrl='data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64');
const browser=await chromium.launch({channel:'chrome'});
try{
 const first=await browser.newContext(),second=await browser.newContext();const a=await first.newPage(),b=await second.newPage();
 const setup=async page=>{await page.goto(sb.url+'/__control/state');await page.evaluate(async({moduleUrl,url,key})=>{window.C=await import(moduleUrl);window.board=new C.GlobalLeaderboard({url,key,enabled:true});},{moduleUrl,url:sb.url,key:sb.key});};
 await setup(a);await setup(b);
 const result=await a.evaluate(async()=>{const r={score:250,correct:3,wrong:1,items:4,durationSeconds:180};const q=board.enqueue('isolated-round#0','Synthetic','PrivateSurname',r);await board.flush(true);await board.flush(true);return board.record(q.localEntryId);});
 assert.equal(result.state,'submitted');assert.equal(result.payload.durationSeconds,180);assert.match(result.payload.displayName,/^Player [A-P]{6} [A-P]\.$/);assert.ok(!JSON.stringify(result.payload).includes('Synthetic'));
 const rows=await b.evaluate(()=>board.top());assert.equal(rows.length,1);assert.equal(rows[0].rank,1);assert.equal(rows[0].displayName,result.payload.displayName);
 const state=await(await fetch(sb.url+'/__control/state')).json();assert.equal(state.rows.length,1);assert.equal(state.rows[0].duration_seconds,180);
 await fetch(sb.url+'/__control/offline?on=1');
 const offline=await a.evaluate(async()=>{const q=board.enqueue('isolated-round#1',undefined,undefined,{score:100,correct:1,wrong:0,items:1,durationSeconds:180});await board.flush(true);const local=new C.LocalLeaderboard();local.submit('isolated',1,{score:100,correct:1,completed:1});return{state:board.record(q.localEntryId).state,local:local.ranked().length};});assert.deepEqual(offline,{state:'pending',local:1});
 console.log('PASS: two isolated browser profiles, 180-second round, real handler/database, ranking, pseudonym-only payload, duplicate prevention, offline queue and local fallback.');
}finally{await browser.close();await sb.close();}
