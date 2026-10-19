import {parseResearchBundle,type ResearchBundle} from './schema';
import {deliveryRecordIds} from './deliveryIds';
import type {DeliveryReceipt} from './upload';
export interface SyncEntry {sequence:number;round:number;bundle:ResearchBundle;key:string;attempts:number;nextAttemptAt:number;state:'pending'|'blocked';reason?:string}
interface Queue {version:2;nextSequence:number;acknowledged:number;entries:SyncEntry[];lastFingerprint:string;archivedThrough:number}
export const SYNC_PREFIX='mmc.research.sync.v2:';
export class SyncOutbox {
 constructor(private storage:Pick<Storage,'getItem'|'setItem'>,private now=()=>Date.now()){}
 read(sid:string):Queue{
  const raw=this.storage.getItem(SYNC_PREFIX+sid);if(!raw)return {version:2,nextSequence:1,acknowledged:0,entries:[],lastFingerprint:'',archivedThrough:-1};
  const q=JSON.parse(raw) as Queue;
  if(!Number.isInteger(q.archivedThrough)||q.archivedThrough< -1||q.version!==2||!Number.isSafeInteger(q.nextSequence)||!Number.isSafeInteger(q.acknowledged)||q.nextSequence<1||q.acknowledged<0||!Array.isArray(q.entries)||q.entries.length>8||typeof q.lastFingerprint!=='string')throw Error('Research queue unreadable; original preserved.');
  let prior=q.acknowledged;
  for(const e of q.entries){parseResearchBundle(e.bundle);if(e.bundle.session.id!==sid||!Number.isSafeInteger(e.sequence)||e.sequence!==prior+1||!Number.isInteger(e.round)||e.round<0||!Number.isInteger(e.attempts)||e.attempts<0||!Number.isFinite(e.nextAttemptAt)||!['pending','blocked'].includes(e.state)||!/^[A-Za-z0-9_-]{16,128}$/.test(e.key))throw Error('Research queue inconsistent; original preserved.');prior=e.sequence;}
  if(q.nextSequence!==prior+1)throw Error('Research queue sequence inconsistent; original preserved.');return q;
 }
 private save(sid:string,q:Queue){const text=JSON.stringify(q);if(text.length>4*1024*1024)throw Error('Research queue size limit reached; source records remain local.');this.storage.setItem(SYNC_PREFIX+sid,text);}
 enqueue(bundle:ResearchBundle,round:number,fingerprint:string):boolean{
  parseResearchBundle(bundle);if(bundle.identity.status==='recorded')throw Error('Identity uploads are disabled.');
  const sid=bundle.session.id,q=this.read(sid);if(q.lastFingerprint===fingerprint)return false;
  const tail=q.entries[q.entries.length-1];if(tail&&tail.attempts===0&&tail.round===round){tail.bundle=structuredClone(bundle);q.lastFingerprint=fingerprint;this.save(sid,q);return true;}
  if(q.entries.length>=8||q.nextSequence>256)throw Error('Research queue limit reached; source records remain local.');
  q.entries.push({sequence:q.nextSequence++,round,bundle:structuredClone(bundle),key:crypto.randomUUID(),attempts:0,nextAttemptAt:0,state:'pending'});q.lastFingerprint=fingerprint;this.save(sid,q);return true;
 }
 /** Storage succeeds before the request starts. Only the oldest immutable batch can be transmitted. */
 attempt(sid:string):SyncEntry|null{const q=this.read(sid),e=q.entries[0];if(!e||e.state!=='pending'||e.nextAttemptAt>this.now())return null;e.attempts++;e.nextAttemptAt=this.now()+Math.min(900000,15000*2**Math.min(6,e.attempts-1));this.save(sid,q);return structuredClone(e);}
 acknowledge(sid:string,e:SyncEntry,receipt:DeliveryReceipt){
  const expected=deliveryRecordIds(e.bundle);
  if(receipt.sessionId!==sid||receipt.idempotencyKey!==e.key||!Number.isFinite(Date.parse(receipt.receivedAt))||!Array.isArray(receipt.acceptedRecordIds)||receipt.acceptedRecordIds.length!==expected.length||new Set(receipt.acceptedRecordIds).size!==expected.length||expected.some(id=>!receipt.acceptedRecordIds.includes(id)))throw Error('Incomplete research acknowledgement; batch remains pending.');
  const q=this.read(sid);if(q.entries[0]?.key!==e.key)return;q.entries.shift();q.acknowledged=e.sequence;this.save(sid,q);
 }
 fail(sid:string,e:SyncEntry,status?:number){const q=this.read(sid),head=q.entries[0];if(head?.key!==e.key)return;head.reason=status?'http_'+status:'network_or_receipt';if([409,413,415,422].includes(status??0))head.state='blocked';this.save(sid,q);}
 archive(sid:string,round:number){const q=this.read(sid);q.archivedThrough=round;this.save(sid,q);}
 wake(sid:string){const q=this.read(sid);if(q.entries[0]?.state==='pending'){q.entries[0].nextAttemptAt=0;this.save(sid,q);}}
}
