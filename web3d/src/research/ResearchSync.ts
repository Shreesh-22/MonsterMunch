import {buildResearchBundle} from './export';
import {SYNC_PREFIX,SyncOutbox} from './SyncOutbox';
import {AuthorizedResearchTransport} from './upload';
import type {ResearchRecorder} from './ResearchRecorder';
import type {LocalSession} from '../ui/SessionRepository';
import type {ItemSessionData} from '../items/types';
interface Grant {sessionId:string;expiresAt:number;issuedAt:number;approvalId:string;scope:string;collectionApproved:boolean;identityAllowed?:boolean}
interface Enrollment {token:string;grant:Grant;authorizedAt:number;revoked?:boolean;identityAcknowledged?:boolean;identityError?:string}
export const AUTH_KEY='mmc.research.authorizations.v1';
interface Options {enabled:boolean;url:string;publishableKey:string;storage:Storage;recorder:ResearchRecorder;session:(sid:string)=>Promise<LocalSession|undefined>;data:(sid:string)=>ItemSessionData;warn:(message:string)=>void;request?:typeof fetch;now?:()=>number}
/** Live lifecycle controller. Instantiated by Application even when collection is disabled. */
export class ResearchSync {
 readonly outbox:SyncOutbox;private enrollments:Record<string,Enrollment>={};private pending:Enrollment|null=null;private authorizationUnreadable=false;
 private flight:Promise<void>|null=null;private timer:ReturnType<typeof setInterval>|null=null;private dirty=new Set<string>();private warned=false;private rerun=false;
 private completionQueued=new Map<string,string>();
 constructor(private o:Options){this.outbox=new SyncOutbox(o.storage,()=>this.now());
  try{const raw=o.storage.getItem(AUTH_KEY);if(raw){const parsed=JSON.parse(raw);if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)||Object.keys(parsed).length>2048)throw Error('Invalid authorizations');this.enrollments=parsed;}}catch{this.authorizationUnreadable=true;this.fail();}
 }
 private now(){return this.o.now?.()??Date.now();}
 private fail(){if(!this.warned){this.warned=true;this.o.warn('Research synchronization needs attention. Local records and CSV exports are preserved; tell the researcher.');}}
 private valid(e:Enrollment|undefined|null):e is Enrollment{return !!e&&!e.revoked&&e.grant?.collectionApproved===true&&e.grant.scope==='research:write'&&Number.isFinite(e.grant.expiresAt)&&e.grant.expiresAt>this.now()&&typeof e.grant.sessionId==='string';}
 /** Fragment is removed immediately. Client decoding selects a session; server signature + registry authorize it. */
 acceptLink(fragment:string):void{
  const token=new URLSearchParams(fragment.replace(/^#/,'' )).get('research');if(!token)return;
  if(!this.o.enabled||this.authorizationUnreadable)return;
  try{if(token.length>4096)throw Error('Invalid grant');const b=token.split('.')[0].replace(/-/g,'+').replace(/_/g,'/');const grant=JSON.parse(atob(b)) as Grant;const e={token,grant,authorizedAt:this.now()};if(!this.valid(e)||!grant.approvalId)throw Error('Invalid grant');
   const existing=this.enrollments[grant.sessionId];if(existing){this.enrollments[grant.sessionId]={...e,identityAcknowledged:existing.identityAcknowledged};this.persist();this.outbox.wake(grant.sessionId);this.dirty.add(grant.sessionId);}else this.pending=e;
  }catch{this.fail();}
 }
 private persist(){if(Object.keys(this.enrollments).length>2048)throw Error('Research authorization capacity reached.');this.o.storage.setItem(AUTH_KEY,JSON.stringify(this.enrollments));}
 /** Called only for a durable NEW-adventure automatic enrollment entry, including delayed offline issuance. */
 acceptAutomaticSession(sid:string,token:string){this.acceptLink('#research='+encodeURIComponent(token));if(this.pending?.grant.sessionId===sid&&this.pending.grant.identityAllowed===true)this.begin(sid,true);}
 /** Grants can enroll only a NEW, empty local session. Historical saves are never adopted. */
 newSessionId():string|undefined{
  const e=this.pending;if(!this.o.enabled||this.authorizationUnreadable||!this.valid(e))return;
  const sid=e.grant.sessionId;
  try{if(this.o.storage.getItem('mmc.research.v1:'+sid)||this.o.storage.getItem(SYNC_PREFIX+sid)||JSON.parse(this.o.storage.getItem('mmc.items.v1')??'{"sessions":{}}').sessions?.[sid]||JSON.parse(this.o.storage.getItem('mmc.sessions.v1')??'{"sessions":[]}').sessions?.some((s:{id:string})=>s.id===sid))throw Error('Historical session cannot be enrolled.');return sid;}catch{this.fail();return;}
 }
 begin(sid:string,isNew:boolean){
  if(!this.o.enabled||this.authorizationUnreadable)return;
  try{if(isNew&&this.pending?.grant.sessionId===sid&&this.valid(this.pending)){this.enrollments[sid]=this.pending;this.persist();this.pending=null;}
   if(this.valid(this.enrollments[sid])){this.dirty.add(sid);void this.tick();}
  }catch{this.fail();}
 }
 saved(sid:string){if(this.o.enabled&&this.valid(this.enrollments[sid])){this.dirty.add(sid);try{const completed=this.o.data(sid).gameplayCompletedAt;if(completed&&this.completionQueued.get(sid)!==completed){this.completionQueued.set(sid,completed);if(this.flight)this.rerun=true;void this.tick();}}catch{this.fail();}}}
 start(){if(!this.o.enabled||this.timer)return;for(const sid of Object.keys(this.enrollments))if(this.valid(this.enrollments[sid]))this.dirty.add(sid);this.timer=setInterval(()=>void this.tick(),10_000);void this.tick();}
 online(){if(!this.o.enabled)return;for(const sid of Object.keys(this.enrollments))if(this.valid(this.enrollments[sid])){this.outbox.wake(sid);this.dirty.add(sid);}void this.tick();}
 private async capture(sid:string){
  const session=await this.o.session(sid);if(!session)return;
  const data=this.o.data(sid),journal=this.o.recorder.snapshot(sid);
  // Failed source persistence must never be replaced by a successful network acknowledgement.
  if(!this.o.recorder.flush())throw Error('Local journal not durable');
  const queue=this.outbox.read(sid);
  for(const past of data.pastRounds??[]){if(past.round<=queue.archivedThrough)continue;
   const cutoff=past.gameplayCompletedAt;
   const j=cutoff?{...journal,events:journal.events,feedback:journal.feedback.filter(e=>e.at<=cutoff),retraining:journal.retraining.filter(e=>e.startedAt<=cutoff)}:journal;
   const snapshot=buildResearchBundle(session,{...data,...past,sessionId:sid},j);
   this.outbox.enqueue(snapshot,past.round,'archive:'+past.round);this.outbox.archive(sid,past.round);
  }
  const bundle=buildResearchBundle(session,data,journal),fingerprint=JSON.stringify({...bundle,exportedAt:''});
  this.outbox.enqueue(bundle,data.round??0,fingerprint);
 }
 tick():Promise<void>{if(!this.o.enabled)return Promise.resolve();if(this.flight)return this.flight;this.flight=this.run().finally(()=>{this.flight=null;if(this.rerun){this.rerun=false;void this.tick();}});return this.flight;}
 private async run():Promise<void>{
  const work=async()=>{
   for(const [sid,e]of Object.entries(this.enrollments)){
    if(!this.valid(e)){try{if(this.outbox.read(sid).entries.length)this.fail();}catch{this.fail();}continue;}
    try{
     if(this.dirty.has(sid)){this.dirty.delete(sid);try{await this.capture(sid);}catch{this.dirty.add(sid);this.fail();}}
     // Bounded work per wake-up; final batches remain queued through refresh/offline periods.
     for(let i=0;i<2;i++){
      if(!this.valid(e))break;const batch=this.outbox.attempt(sid);if(!batch)break;
      try{const transport=new AuthorizedResearchTransport({url:this.o.url,publishableKey:this.o.publishableKey,capability:e.token,collectionAuthorized:true,sequence:batch.sequence},this.o.request);
       const receipt=await transport.send(batch.bundle,batch.key);this.outbox.acknowledge(sid,batch,receipt);
      }catch(error){const status=(error as {status?:number}).status;this.outbox.fail(sid,batch,status);if(status===401||status===403){e.revoked=true;this.persist();}if(status&&[401,403,409,413,415,422].includes(status))this.fail();break;}
     }
     if(e.grant.identityAllowed&&!e.identityAcknowledged&&this.outbox.read(sid).acknowledged>0){
      try{const session=await this.o.session(sid);if(!session?.enteredIdentity)throw Error('identity_source_unavailable');
       const transport=new AuthorizedResearchTransport({url:this.o.url,publishableKey:this.o.publishableKey,capability:e.token,collectionAuthorized:true},this.o.request);
       await transport.sendIdentity(sid,session.enteredIdentity);e.identityAcknowledged=true;delete e.identityError;this.persist();
      }catch(error){e.identityError=(error as {status?:number}).status?'http_'+(error as {status:number}).status:'identity_pending';this.persist();this.fail();}
     }
    }catch{this.fail();}
   }
  };
  try{if(typeof navigator!=='undefined'&&navigator.locks)await navigator.locks.request('mmc-research-sync',work);else await work();}catch{this.fail();}
 }
 /** Write-only session authority for the private leaderboard association, never for reading identity. */
 leaderboardCapability(sid:string):string|undefined{const e=this.enrollments[sid];return this.o.enabled&&this.valid(e)?e.token:undefined;}
 diagnostics(currentSessionId?:string){
  let items:Record<string,ItemSessionData>={};try{items=JSON.parse(this.o.storage.getItem('mmc.items.v1')??'{"sessions":{}}').sessions??{};}catch{}
  const ids=[...new Set([...Object.keys(items),...Object.keys(this.enrollments),...(currentSessionId?[currentSessionId]:[])])];
  return {enabled:this.o.enabled,currentSessionId:currentSessionId??null,sourceSessions:ids.length,sessions:ids.map(sid=>{
   const e=this.enrollments[sid],d=items[sid];let journalEvents:number|null=null,queue:unknown=null;
   try{const j=JSON.parse(this.o.storage.getItem('mmc.research.v1:'+sid)??'null');journalEvents=j?.events?.length??0;}catch{}
   try{const q=this.outbox.read(sid);queue={pending:q.entries.length,acknowledgedSequence:q.acknowledged,oldestReason:q.entries[0]?.reason??null,oldestState:q.entries[0]?.state??null,attempts:q.entries[0]?.attempts??0};}catch{queue={unreadable:true};}
   return {sessionId:sid,authorized:this.valid(e),revoked:e?.revoked??false,expiresAt:e?.grant?.expiresAt??null,identityRequired:e?.grant?.identityAllowed===true,identityAcknowledged:e?.identityAcknowledged??false,identityError:e?.identityError??null,trainingResponses:d?.training?.responses.length??0,modelExamples:d?.knn?.examples.length??0,encounters:d?.encounters.length??0,predictions:d?.predictions?.length??0,completed:!!d?.gameplayCompletedAt,journalEvents,queue};
  })};
 }
 stopAll(){this.pending=null;for(const sid of Object.keys(this.enrollments))this.stopSession(sid);}
 stopSession(sid:string){if(this.pending?.grant.sessionId===sid)this.pending=null;const e=this.enrollments[sid];if(e){e.revoked=true;try{this.persist();}catch{this.fail();}}this.dirty.delete(sid);}
 dispose(){if(this.timer)clearInterval(this.timer);this.timer=null;}
}
