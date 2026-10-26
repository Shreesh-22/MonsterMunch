import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const dir=await mkdtemp(join(tmpdir(),'mmc-enrollment-'));
await build({entryPoints:[join(root,'src/research/NormalResearch.ts')],outfile:join(dir,'module.mjs'),bundle:true,platform:'node',format:'esm',define:{'import.meta.env.VITE_SUPABASE_URL':'"https://isolated.supabase.co"','import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':'"sb_publishable_ISOLATED_FIXTURE"'}});
const {NormalResearch}=await import(pathToFileURL(join(dir,'module.mjs')));
test.after(()=>rm(dir,{recursive:true,force:true}));

test('a denied historical enrollment cannot block a new adventure or erase its old local queue',async()=>{
 const original={document:globalThis.document,window:globalThis.window,localStorage:globalThis.localStorage,fetch:globalThis.fetch,setInterval:globalThis.setInterval};
 const entries=new Map(),old='1226e555-ff82-40a1-85e0-b440b1a9f590';
 entries.set('mmc.research.automatic.v1',JSON.stringify({[old]:{sessionId:old,enrollmentKey:'a'.repeat(64),createdAt:Date.now()-86400000}}));
 const accepted=[],requested=[],warnings=[];
 try{
  globalThis.document={querySelector:()=>null};globalThis.window={addEventListener:()=>{}};
  globalThis.localStorage={getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v)};
  globalThis.setInterval=()=>0;
  globalThis.fetch=async(_url,options)=>{const sid=JSON.parse(options.body).sessionId;requested.push(sid);if(sid===old){await new Promise(r=>setTimeout(r,20));return new Response(JSON.stringify({error:'enrollment_unavailable'}),{status:429});}return new Response(JSON.stringify({sessionId:sid,capability:'test-capability',expiresAt:Date.now()+840000}),{status:201});};
  const sync={acceptAutomaticSession:(sid)=>accepted.push(sid),online:()=>{}};
  const normal=new NormalResearch(sync,message=>warnings.push(message),true);
  const fresh=await normal.prepareNew();
  for(let i=0;i<100&&!accepted.includes(fresh);i++)await new Promise(r=>setTimeout(r,10));
  for(let i=0;i<100&&normal.diagnostics().state!=='automatic_ready';i++)await new Promise(r=>setTimeout(r,10));
  assert.deepEqual(accepted,[fresh]);
  assert.ok(requested.includes(old));assert.ok(requested.includes(fresh));
  assert.equal(normal.diagnostics().state,'automatic_ready');
  const saved=JSON.parse(entries.get('mmc.research.automatic.v1'));
  assert.ok(saved[old]);assert.ok(saved[fresh]?.expiresAt>Date.now());
  assert.equal(warnings.length,1); // The first historical retry warned before the new enrollment succeeded.
 }finally{Object.assign(globalThis,original);}
});
