import type { ResearchBundle } from './schema';
/** Collection stays disabled by default; an approved-session transport must be constructed explicitly. */
export interface DeliveryReceipt { sessionId:string;acceptedRecordIds:string[];receivedAt:string;idempotencyKey:string }
export interface FutureResearchTransport { send(bundle:ResearchBundle,idempotencyKey:string):Promise<DeliveryReceipt> }
export interface PendingDelivery { id:string;sessionId:string;recordIds:string[];attempts:number;nextAttemptAt:string|null;acknowledgedAt:string|null }
export const CENTRALIZED_COLLECTION_ENABLED=false as const;
export class DisabledResearchTransport implements FutureResearchTransport {
 async send(_bundle:ResearchBundle,_key:string):Promise<DeliveryReceipt>{throw new Error('Centralized research collection is not activated.');}
}

/** Explicit approved-session transport. Construct only after consent and a server-issued grant.
 * No automatic gameplay hook exists; the default outbox still uses DisabledResearchTransport.
 */
export class AuthorizedResearchTransport implements FutureResearchTransport {
 constructor(private config:{url:string;publishableKey:string;capability:string;collectionAuthorized:boolean},private request:typeof fetch=fetch){}
 async send(bundle:ResearchBundle,idempotencyKey:string):Promise<DeliveryReceipt>{
  if(!this.config.collectionAuthorized)throw Error('Collection not authorized.');
  if(bundle.identity.status==='recorded')throw Error('Identity uploads are not authorized.');
  const base=new URL(this.config.url);
  if(base.protocol!=='https:'||base.username||base.password||base.pathname!=='/'||base.search||base.hash||!this.config.publishableKey.startsWith('sb_publishable_'))throw Error('Invalid public research configuration.');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10_000);
  try{
   const response=await this.request(new URL('/functions/v1/mmc-research-ingest',base),{method:'POST',headers:{'Content-Type':'application/json',apikey:this.config.publishableKey,Authorization:`Bearer ${this.config.capability}`},body:JSON.stringify({bundle,idempotencyKey}),signal:controller.signal,credentials:'omit',cache:'no-store'});
   if(!response.ok)throw Object.assign(Error('Research delivery unavailable.'),{status:response.status});
   return await response.json() as DeliveryReceipt; // Durable outbox validates all receipt IDs before acknowledgement.
  }finally{clearTimeout(timer);}
 }
}
