import {test} from 'node:test';import assert from 'node:assert/strict';import {buildSync} from 'esbuild';import vm from 'node:vm';
const code=buildSync({entryPoints:['src/research/NormalResearch.ts'],bundle:true,write:false,format:'cjs',platform:'node',define:{'import.meta.env.VITE_SUPABASE_URL':'"https://isolated.invalid"','import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':'"public-fixture"'}}).outputFiles[0].text;
function fixture(signed=false,remembered=false,options={}){
 const data=new Map(),session=new Map();if(signed)session.set('mmc.research.admin.auth.v1',JSON.stringify({accessToken:'verified-fixture',refreshToken:'refresh-fixture',expiresAt:options.expired?0:Date.now()+3600000}));
 if(remembered){data.set('mmc.research.own-test-consent.v1','true');data.set('mmc.research.admin.selftest.v1',JSON.stringify({sessionId:'existing-own-session',consentReference:'selftest_fixture'}));}
 const store=m=>({getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)});
 const calls=[],accepted=[],stopped=[],elements=[];
 const created=[];const note={before:e=>elements.push(e),textContent:''};const document={querySelector:()=>note,createTextNode:text=>({text}),createElement:tag=>{const e={tag,append(...children){this.children=children;},addEventListener(event,cb){this[event]=cb;},setAttribute(){},remove(){this.removed=true;}};created.push(e);return e;}};
 const context={module:{exports:{}},exports:{},URLSearchParams,Date,JSON,crypto,encodeURIComponent,AbortSignal,localStorage:store(data),sessionStorage:store(session),document,history:{replaceState(){}},location:{hash:options.hash??'',pathname:'/',origin:'https://normal-game.invalid'},setInterval(){},window:{addEventListener(){}},fetch:async(url,opts)=>{calls.push({url,body:opts.body&&JSON.parse(opts.body)});const status=url.includes('/token?')&&options.refreshFailure?401:opts.body&&JSON.parse(opts.body).action==='status'&&options.ineligible?403:200;return {ok:status===200,status,json:async()=>url.endsWith('/user')?{email_confirmed_at:'verified'}:opts.body&&JSON.parse(opts.body).action==='status'?{eligible:true,selfTestOnly:true}:{sessionId:'own-session',capability:'signed-fixture'}};}};
 vm.runInNewContext(code,context);const sync={acceptLink:x=>accepted.push(x),online(){},stopAll(){},stopSession:x=>stopped.push(x)};const obj=new context.module.exports.NormalResearch(sync,()=>{},true);
 return {obj,calls,accepted,stopped,elements,data,created};
}
test('Anonymous normal gameplay never requests authorization or infers consent from a name',async()=>{const f=fixture();await f.obj.prepareNew();assert.equal(f.calls.length,0);assert.equal(f.accepted.length,0);});
test('Verified browser enrolls after explicit own-test participation; decline stops uploads',async()=>{const f=fixture(true);await f.obj.prepareNew();assert.equal(f.calls.length,2);assert.equal(f.accepted.length,0);const input=f.elements[0].children[0];input.checked=true;input.change();await f.obj.prepareNew();assert.equal(f.calls[2].body.action,'issue');assert.equal(f.calls[2].body.selfTest,true);assert.equal(f.accepted.length,1);input.checked=false;input.change();await new Promise(r=>setTimeout(r,0));assert.deepEqual(f.stopped,['own-session']);assert.equal(f.calls.at(-1).body.action,'revoke');assert.equal(f.data.has('mmc.research.admin.selftest.v1'),false);});

test('Remembered participation renews the existing authorization and issues the next adventure automatically',async()=>{const f=fixture(true,true);await f.obj.prepareNew();assert.deepEqual(f.calls.filter(x=>x.body?.action&&x.body.action!=='status').map(x=>x.body.action),['renew','issue']);assert.equal(f.calls[2].body.sessionId,'existing-own-session');assert.equal(f.accepted.length,2);});

test('Normal-URL diagnostics distinguish missing identity and authorized participation without exposing credentials',async()=>{
 const local=fixture();await local.obj.prepareNew();assert.equal(local.obj.diagnostics().state,'local_only_no_browser_identity');
 const own=fixture(true,true);await own.obj.prepareNew();assert.equal(own.obj.diagnostics().state,'authorized_own_test');assert.equal(own.obj.diagnostics().participation,true);
 assert.doesNotMatch(JSON.stringify(own.obj.diagnostics()),/verified-fixture|refresh-fixture|signed-fixture|consentReference/);
});

test('Missing identity offers optional recovery; request uses existing-account-only Auth and the normal root callback',async()=>{
 const f=fixture();await f.obj.prepareNew();assert.equal(f.calls.length,0);
 const email=f.created.find(e=>e.id==='mmc-owner-email');email.value='owner@example.invalid';
 await f.created.find(e=>e.tag==='form').submit({preventDefault(){},stopPropagation(){}});
 assert.equal(f.calls.length,1);assert.equal(f.calls[0].body.create_user,false);
 assert.equal(new URL(f.calls[0].url).searchParams.get('redirect_to'),'https://normal-game.invalid/');
 assert.equal(f.accepted.length,0);assert.equal(f.obj.diagnostics().participation,false);
});

test('A verified non-owner cannot see participation or issue a grant',async()=>{
 const f=fixture(true,false,{ineligible:true});await f.obj.prepareNew();
 assert.equal(f.obj.diagnostics().state,'local_only_identity_not_authorized');
 assert.equal(f.created.some(e=>e.id==='mmc-research-participation'),false);assert.equal(f.accepted.length,0);
});

test('Expired unusable Auth offers recovery without deleting research saves',async()=>{
 const f=fixture(true,false,{expired:true,refreshFailure:true});f.data.set('mmc.research.v1:historical','untouched');await f.obj.prepareNew();
 assert.equal(f.obj.diagnostics().state,'identity_check_failed_local_only');assert.ok(f.created.find(e=>e.id==='mmc-owner-access'));
 assert.equal(f.data.get('mmc.research.v1:historical'),'untouched');assert.equal(f.accepted.length,0);
});

test('Email callback persists the verified identity but requires explicit participation before new enrollment',async()=>{
 const f=fixture(false,false,{hash:'#access_token=verified-fixture&refresh_token=refresh-fixture&expires_in=3600'});
 await f.obj.prepareNew();assert.equal(f.obj.diagnostics().state,'participation_required');assert.equal(f.accepted.length,0);
 assert.equal(JSON.parse(f.data.get('mmc.research.admin.auth.v1')).accessToken,'verified-fixture');
});
