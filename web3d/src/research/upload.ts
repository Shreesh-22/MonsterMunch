import type { ResearchBundle } from './schema';
/** Collection stays disabled by default; an approved-session transport must be constructed explicitly. */
export interface DeliveryReceipt { sessionId:string;acceptedRecordIds:string[];receivedAt:string;idempotencyKey:string }
export interface FutureResearchTransport { send(bundle:ResearchBundle,idempotencyKey:string):Promise<DeliveryReceipt> }
export interface PendingDelivery { id:string;sessionId:string;recordIds:string[];attempts:number;nextAttemptAt:string|null;acknowledgedAt:string|null }
export const CENTRALIZED_COLLECTION_ENABLED=String((import.meta.env??{}).VITE_RESEARCH_SYNC??'')==='true';
export class DisabledResearchTransport implements FutureResearchTransport {
 async send(_bundle:ResearchBundle,_key:string):Promise<DeliveryReceipt>{throw new Error('Centralized research collection is not activated.');}
}

/** Explicit approved-session transport. Construct only after consent and a server-issued grant.
 * The lifecycle controller constructs this only for an enrolled, authorized session.
 */
export class AuthorizedResearchTransport implements FutureResearchTransport {
 constructor(private config:{url:string;publishableKey:string;capability:string;collectionAuthorized:boolean;sequence?:number},private request:typeof fetch=fetch){}
 async sendIdentity(sessionId:string,identity:{firstName:string;lastName:string}):Promise<void>{
  const base=new URL(this.config.url);if(!this.config.collectionAuthorized||base.protocol!=='https:'||base.username||base.password||base.pathname!=='/'||base.search||base.hash||!this.config.publishableKey.startsWith('sb_publishable_'))throw Error('Invalid public identity configuration.');
  const request=this.request,response=await request(new URL('/functions/v1/mmc-research-ingest/identity',base),{method:'POST',headers:{'Content-Type':'application/json',apikey:this.config.publishableKey,Authorization:`Bearer ${this.config.capability}`},body:JSON.stringify({sessionId,firstName:identity.firstName,lastName:identity.lastName}),signal:AbortSignal.timeout(10000),credentials:'omit',cache:'no-store'});
  if(!response.ok)throw Object.assign(Error('Identity delivery unavailable.'),{status:response.status});const ack=await response.json();if(ack.sessionId!==sessionId||ack.saved!==true)throw Error('Incomplete identity acknowledgment.');
 }
 async send(bundle:ResearchBundle,idempotencyKey:string):Promise<DeliveryReceipt>{
  if(!this.config.collectionAuthorized)throw Error('Collection not authorized.');
  if(bundle.identity.status==='recorded')throw Error('Identity uploads are not authorized.');
  const base=new URL(this.config.url);
  if(base.protocol!=='https:'||base.username||base.password||base.pathname!=='/'||base.search||base.hash||!this.config.publishableKey.startsWith('sb_publishable_'))throw Error('Invalid public research configuration.');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10_000);
  try{
   // Native Window.fetch rejects a class instance as its receiver. Call the injected function unbound.
   const request=this.request;
   const response=await request(new URL('/functions/v1/mmc-research-ingest',base),{method:'POST',headers:{'Content-Type':'application/json',apikey:this.config.publishableKey,Authorization:`Bearer ${this.config.capability}`},body:JSON.stringify({bundle,idempotencyKey,...(this.config.sequence===undefined?{}:{sequence:this.config.sequence})}),signal:controller.signal,credentials:'omit',cache:'no-store'});
   if(!response.ok)throw Object.assign(Error('Research delivery unavailable.'),{status:response.status});
   return await response.json() as DeliveryReceipt; // Durable outbox validates all receipt IDs before acknowledgement.
  }finally{clearTimeout(timer);}
 }
}
