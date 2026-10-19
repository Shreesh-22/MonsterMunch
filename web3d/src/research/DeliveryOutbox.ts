/** Legacy final-snapshot queue. Automatic checkpoints use SyncOutbox/ResearchSync; default transport stays disabled. */
import {parseResearchBundle,type ResearchBundle} from './schema';
import {deliveryRecordIds} from './deliveryIds';
import {DisabledResearchTransport,type FutureResearchTransport} from './upload';
interface Entry {bundle:ResearchBundle;key:string;attempts:number;nextAttemptAt:number;state:'pending'|'acknowledged'|'blocked'}
const PREFIX='mmc.research.outbox.v1:';
export class DeliveryOutbox {
 private busy=new Set<string>();
 constructor(private storage:Pick<Storage,'getItem'|'setItem'>,private transport:FutureResearchTransport=new DisabledResearchTransport(),private now=()=>Date.now(),private jitter=()=>Math.random()){}
 private slot(sid:string){return PREFIX+encodeURIComponent(sid);}
 read(sid:string):Entry|null {
  const raw=this.storage.getItem(this.slot(sid));if(!raw)return null;
  const e=JSON.parse(raw) as Entry;parseResearchBundle(e.bundle);
  if(e.bundle.session.id!==sid||!['pending','acknowledged','blocked'].includes(e.state)||!Number.isInteger(e.attempts)||e.attempts<0||!Number.isFinite(e.nextAttemptAt)||!/^[A-Za-z0-9_-]{16,128}$/.test(e.key))throw Error('Unreadable outbox entry; original preserved.');
  return e;
 }
 enqueue(input:unknown,key:string):void {
  const bundle=parseResearchBundle(input);if(bundle.identity.status==='recorded'||bundle.session.status!=='completed')throw Error('Only finalized identity-excluded bundles may be queued.');
  if(!/^[A-Za-z0-9_-]{16,128}$/.test(key))throw Error('Invalid delivery key.');
  const old=this.read(bundle.session.id);if(old){if(old.key!==key||JSON.stringify(old.bundle)!==JSON.stringify(bundle))throw Error('Existing delivery preserved; conflicting snapshot.');return;}
  this.storage.setItem(this.slot(bundle.session.id),JSON.stringify({bundle,key,attempts:0,nextAttemptAt:0,state:'pending'}));
 }
 async flush(sid:string):Promise<void>{
  if(this.busy.has(sid))return;const entry=this.read(sid);if(!entry||entry.state!=='pending'||this.now()<entry.nextAttemptAt)return;
  this.busy.add(sid);
  try{
   entry.attempts++;entry.nextAttemptAt=this.now()+Math.min(900000,15000*2**Math.min(6,entry.attempts-1))*(.8+.4*this.jitter());
   this.storage.setItem(this.slot(sid),JSON.stringify(entry)); // Storage failure must prevent sending an unpersisted retry.
   try{
    const receipt=await this.transport.send(structuredClone(entry.bundle),entry.key),expected=deliveryRecordIds(entry.bundle);
    if(receipt.sessionId!==sid||receipt.idempotencyKey!==entry.key||!Number.isFinite(Date.parse(receipt.receivedAt))||!Array.isArray(receipt.acceptedRecordIds)||receipt.acceptedRecordIds.length!==expected.length||new Set(receipt.acceptedRecordIds).size!==expected.length||expected.some(id=>!receipt.acceptedRecordIds.includes(id)))throw Error('Incomplete receipt');
    entry.state='acknowledged';
   }catch(error){if([401,403,409,422].includes((error as {status?:number})?.status??0))entry.state='blocked';}
   this.storage.setItem(this.slot(sid),JSON.stringify(entry)); // Never delete original journal or queued snapshot.
  }finally{this.busy.delete(sid);}
 }
}
