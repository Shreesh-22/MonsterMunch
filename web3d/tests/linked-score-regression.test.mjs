import test from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {pathToFileURL,fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),dir=await mkdtemp(join(tmpdir(),'mmc-linked-score-'));
await build({entryPoints:[join(root,'src/leaderboard/GlobalLeaderboard.ts')],outfile:join(dir,'module.mjs'),bundle:true,platform:'node',format:'esm',define:{'import.meta.env':'{"VITE_RESEARCH_SYNC":"true"}'}});
const {GlobalLeaderboard}=await import(pathToFileURL(join(dir,'module.mjs')));test.after(()=>rm(dir,{recursive:true,force:true}));
test('new score waits for its research UUID and does not become an unlinked public score',async()=>{
 const sid='a1111111-1111-4111-8111-111111111111',map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
 let link,serverReady=false;const calls=[];
 const request=async(_url,init)=>{const body=JSON.parse(init.body);calls.push({body,linked:!!init.headers['x-mmc-session-capability']});return serverReady?new Response(JSON.stringify({entryId:sid,rank:1}),{status:201}):new Response(JSON.stringify({error:'session_not_synced'}),{status:503});};
 const board=new GlobalLeaderboard({url:'https://isolated.supabase.co',key:'sb_publishable_TEST',enabled:true},storage,request,Date.now,()=>link);
 const row=board.enqueue(sid+'#0','Engineering','Verification',{score:100,correct:1,wrong:0,items:1,durationSeconds:300});assert.equal(row.sessionLinkRequired,true);
 await board.flush(true);assert.equal(calls.length,0);assert.equal(board.record(sid+'#0').state,'pending');
 link={sessionId:sid,round:0,capability:'test-capability'};await board.flush(true);assert.equal(calls.length,1);assert.equal(calls[0].linked,true);assert.equal(calls[0].body.sessionId,sid);assert.equal(board.record(sid+'#0').state,'pending');
 serverReady=true;await board.flush(true);assert.equal(calls.length,2);assert.equal(calls[1].body.submissionKey,calls[0].body.submissionKey);assert.equal(board.record(sid+'#0').state,'submitted');
});
