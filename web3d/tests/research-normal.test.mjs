import {test} from 'node:test';import assert from 'node:assert/strict';import {buildSync} from 'esbuild';import vm from 'node:vm';
const code=buildSync({entryPoints:['src/research/NormalResearch.ts'],bundle:true,write:false,format:'cjs',platform:'node',define:{'import.meta.env.VITE_SUPABASE_URL':'"https://isolated.invalid"','import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':'"public-fixture"'}}).outputFiles[0].text;
function fixture(signed=false,remembered=false){
 const data=new Map(),session=new Map();if(signed)session.set('mmc.research.admin.auth.v1',JSON.stringify({accessToken:'verified-fixture',refreshToken:'refresh-fixture',expiresAt:Date.now()+3600000}));
 if(remembered){data.set('mmc.research.own-test-consent.v1','true');data.set('mmc.research.admin.selftest.v1',JSON.stringify({sessionId:'existing-own-session',consentReference:'selftest_fixture'}));}
 const store=m=>({getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)});
 const calls=[],accepted=[],stopped=[],elements=[];
 const note={before:e=>elements.push(e),textContent:''};const document={querySelector:()=>note,createTextNode:text=>({text}),createElement:()=>({append(...children){this.children=children;},addEventListener(event,cb){this[event]=cb;}})};
 const context={module:{exports:{}},exports:{},URLSearchParams,Date,JSON,crypto,encodeURIComponent,AbortSignal,localStorage:store(data),sessionStorage:store(session),document,history:{replaceState(){}},location:{hash:'',pathname:'/'},setInterval(){},window:{addEventListener(){}},fetch:async(url,opts)=>{calls.push({url,body:opts.body&&JSON.parse(opts.body)});return {ok:true,json:async()=>url.endsWith('/user')?{email_confirmed_at:'verified'}:{sessionId:'own-session',capability:'signed-fixture'}};}};
 vm.runInNewContext(code,context);const sync={acceptLink:x=>accepted.push(x),online(){},stopAll(){},stopSession:x=>stopped.push(x)};const obj=new context.module.exports.NormalResearch(sync,()=>{},true);
 return {obj,calls,accepted,stopped,elements,data};
}
test('Anonymous normal gameplay never requests authorization or infers consent from a name',async()=>{const f=fixture();await f.obj.prepareNew();assert.equal(f.calls.length,0);assert.equal(f.accepted.length,0);});
test('Verified browser enrolls after explicit own-test participation; decline stops uploads',async()=>{const f=fixture(true);await f.obj.prepareNew();assert.equal(f.calls.length,1);assert.equal(f.accepted.length,0);const input=f.elements[0].children[0];input.checked=true;input.change();await f.obj.prepareNew();assert.equal(f.calls[1].body.action,'issue');assert.equal(f.calls[1].body.selfTest,true);assert.equal(f.accepted.length,1);input.checked=false;input.change();await new Promise(r=>setTimeout(r,0));assert.deepEqual(f.stopped,['own-session']);assert.equal(f.calls.at(-1).body.action,'revoke');assert.equal(f.data.has('mmc.research.admin.selftest.v1'),false);});

test('Remembered participation renews the existing authorization and issues the next adventure automatically',async()=>{const f=fixture(true,true);await f.obj.prepareNew();assert.deepEqual(f.calls.filter(x=>x.body?.action).map(x=>x.body.action),['renew','issue']);assert.equal(f.calls[1].body.sessionId,'existing-own-session');assert.equal(f.accepted.length,2);});

test('Normal-URL diagnostics distinguish missing identity and authorized participation without exposing credentials',async()=>{
 const local=fixture();await local.obj.prepareNew();assert.equal(local.obj.diagnostics().state,'local_only_no_browser_identity');
 const own=fixture(true,true);await own.obj.prepareNew();assert.equal(own.obj.diagnostics().state,'authorized_own_test');assert.equal(own.obj.diagnostics().participation,true);
 assert.doesNotMatch(JSON.stringify(own.obj.diagnostics()),/verified-fixture|refresh-fixture|signed-fixture|consentReference/);
});
