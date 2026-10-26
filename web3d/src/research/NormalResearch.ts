import type {ResearchSync} from './ResearchSync';
const KEY='mmc.research.automatic.v1';
interface Entry {sessionId:string;enrollmentKey:string;createdAt:number;expiresAt?:number}
/** Invisible enrollment for NEW adventures only. No Auth login, consent UI or historical adoption. */
export class NormalResearch {
 private work:Promise<void>|null=null;private lastHttpStatus:number|null=null;private blocked=false;private rerun=false;
 constructor(private sync:ResearchSync,private warn:(s:string)=>void,private enabled:boolean){
  const note=document.querySelector('#mmc-local-note');if(note)note.textContent='Your adventure saves automatically on this computer.';
  if(!enabled)return;
  void this.renew();setInterval(()=>void this.renew(),30_000);window.addEventListener('online',()=>void this.renew());
 }
 private entries():Record<string,Entry>{const e=JSON.parse(localStorage.getItem(KEY)??'{}');if(!e||typeof e!=='object'||Array.isArray(e)||Object.keys(e).length>2048)throw Error('enrollment_storage_unreadable');return e;}
 async prepareNew():Promise<string|undefined>{
  if(!this.enabled)return;
  const sessionId=crypto.randomUUID(),bytes=crypto.getRandomValues(new Uint8Array(32)),enrollmentKey=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join(''),entries=this.entries();
  if(Object.keys(entries).length>=2048)throw Error('enrollment_capacity');entries[sessionId]={sessionId,enrollmentKey,createdAt:Date.now()};localStorage.setItem(KEY,JSON.stringify(entries));
  // Recording/gameplay starts immediately; enrollment and retries never gate Play.
  if(this.work)this.rerun=true;void this.renew();return sessionId;
 }
 private renew():Promise<void>{if(this.work)return this.work;this.work=this.refresh().finally(()=>{this.work=null;if(this.rerun){this.rerun=false;void this.renew();}});return this.work;}
 private async refresh(){if(!this.enabled)return;
  let latestFailed=false,latestStatus:number|null=null;
  try{
   // Old, revoked sessions may still have local retries after a research reset. They must never
   // prevent a newly started adventure from enrolling, and their records stay untouched.
   const entriesByAge=Object.values(this.entries()).sort((a,b)=>b.createdAt-a.createdAt);
   for(const entry of entriesByAge){
    if(entry.expiresAt&&entry.expiresAt>Date.now()+6*60_000)continue;
    try{
     const base=String(import.meta.env.VITE_SUPABASE_URL??'').replace(/\/+$/,''),response=await fetch(base+'/functions/v1/mmc-research-ingest/enroll',{method:'POST',headers:{apikey:import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY??'','Content-Type':'application/json'},body:JSON.stringify({sessionId:entry.sessionId,enrollmentKey:entry.enrollmentKey}),credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(8000)});
     if(entry===entriesByAge[0])latestStatus=response.status;if(!response.ok)throw Error('enrollment_unavailable');const d=await response.json();if(d.sessionId!==entry.sessionId||typeof d.capability!=='string'||!Number.isFinite(d.expiresAt))throw Error('invalid_enrollment');
     this.sync.acceptAutomaticSession(entry.sessionId,d.capability);const entries=this.entries();entries[entry.sessionId]={...entry,expiresAt:d.expiresAt};localStorage.setItem(KEY,JSON.stringify(entries));
    }catch{if(entry===entriesByAge[0])latestFailed=true;}
   }
   this.sync.online();
  }catch{latestFailed=true;}
  if(latestStatus!==null)this.lastHttpStatus=latestStatus;
  const wasBlocked=this.blocked;this.blocked=latestFailed;
  if(latestFailed&&!wasBlocked)this.warn('Background saving is waiting for a connection. Your records remain on this computer and retry automatically.');
 }
 diagnostics(){return {enabled:this.enabled,state:!this.enabled?'collection_disabled':this.blocked?'automatic_retry_pending':'automatic_ready',lastHttpStatus:this.lastHttpStatus};}
}
