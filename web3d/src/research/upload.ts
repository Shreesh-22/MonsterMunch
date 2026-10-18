import type { ResearchBundle } from './schema';
/** Contract only. No fetch, Supabase client, worker, retry timer or live endpoint exists. */
export interface DeliveryReceipt { sessionId:string;acceptedRecordIds:string[];receivedAt:string;idempotencyKey:string }
export interface FutureResearchTransport { send(bundle:ResearchBundle,idempotencyKey:string):Promise<DeliveryReceipt> }
export interface PendingDelivery { id:string;sessionId:string;recordIds:string[];attempts:number;nextAttemptAt:string|null;acknowledgedAt:string|null }
export const CENTRALIZED_COLLECTION_ENABLED=false as const;
export class DisabledResearchTransport implements FutureResearchTransport {
 async send(_bundle:ResearchBundle,_key:string):Promise<DeliveryReceipt>{throw new Error('Centralized research collection is not activated.');}
}
