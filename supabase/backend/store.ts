/** Adapter contract: a restricted DB login + transaction, never a browser/service-role research client. */
import {canonical,digest,normalizeResearch,type Row} from './research.ts';
export interface Transaction {query<T extends Row=Row>(sql:string,params?:unknown[]):Promise<{rows:T[]}>}
export interface Database {transaction<T>(fn:(tx:Transaction)=>Promise<T>):Promise<T>}
export interface Receipt {sessionId:string;acceptedRecordIds:string[];receivedAt:string;idempotencyKey:string}
export class DeliveryConflict extends Error {constructor(){super('delivery_conflict');}}
const insert=(table:string,row:Row)=>{const keys=Object.keys(row);return {sql:`INSERT INTO mmc_research.${table} (${keys.join(',')}) VALUES (${keys.map((_,i)=>'$'+(i+1)).join(',')})`,params:keys.map(k=>row[k]!==null&&typeof row[k]==='object'?JSON.stringify(row[k]):row[k])};};
export async function persistResearch(db:Database,input:unknown,key:string,authorizedSessionId:string):Promise<Receipt>{
 const normalized=normalizeResearch(input);if(normalized.sessionId!==authorizedSessionId)throw Error('unauthorized_session');
 if(!/^[A-Za-z0-9_-]{16,128}$/.test(key))throw Error('invalid_delivery_key');
 const [keyHash,payloadHash]=await Promise.all([digest(key),digest(canonical(input))]);
 return db.transaction(async tx=>{
  await tx.query('SET LOCAL ROLE mmc_research_ingest');
  await tx.query("SELECT set_config('mmc.authorized_session_id',$1,true)",[authorizedSessionId]);
  const row={...normalized.tables.research_sessions[0],delivery_key_hash:keyHash,payload_hash:payloadHash};const q=insert('research_sessions',row);
  const created=await tx.query(q.sql+' ON CONFLICT (id) DO NOTHING RETURNING received_at',q.params);
  let received=created.rows[0]?.received_at;
  if(!received){const prior=await tx.query('SELECT delivery_key_hash,payload_hash,received_at FROM mmc_research.research_sessions WHERE id=$1',[authorizedSessionId]);const old=prior.rows[0];if(!old||old.delivery_key_hash!==keyHash||old.payload_hash!==payloadHash)throw new DeliveryConflict();received=old.received_at;}
  else for(const [table,rows]of Object.entries(normalized.tables)){if(table==='research_sessions')continue;for(const child of rows){const q=insert(table,child);await tx.query(q.sql,q.params);}}
  return {sessionId:authorizedSessionId,acceptedRecordIds:normalized.recordIds,receivedAt:received instanceof Date?received.toISOString():String(received),idempotencyKey:key};
 });
}
