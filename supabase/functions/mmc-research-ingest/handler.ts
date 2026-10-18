import {boundedJson,BodyError} from '../_shared/http.ts';
import {normalizeResearch} from '../../backend/research.ts';
import {DeliveryConflict,type Receipt} from '../../backend/store.ts';
export interface Capability {sessionId:string;expiresAt:number;collectionApproved:boolean;scope:'research:write'}
export interface ResearchDeps {
 enabled:boolean;allowedOrigins:readonly string[];
 /** Must verify an institution-approved signed/opaque capability, never trust browser JSON/session IDs. */
 authorize(req:Request):Promise<Capability|null>;
 consumeBudget(capability:Capability):Promise<boolean>;
 persist(bundle:unknown,key:string,authorizedSessionId:string):Promise<Receipt>;
 now?:()=>number;
}
export function createResearchHandler(deps:ResearchDeps):(req:Request)=>Promise<Response>{return async req=>{
 const origin=req.headers.get('origin'),allowed=!!origin&&deps.allowedOrigins.includes(origin);
 const headers:Record<string,string>={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin','X-Content-Type-Options':'nosniff'};
 if(allowed){headers['Access-Control-Allow-Origin']=origin!;headers['Access-Control-Allow-Methods']='POST, OPTIONS';headers['Access-Control-Allow-Headers']='authorization, apikey, content-type';}
 const reply=(status:number,error:string)=>new Response(JSON.stringify({error}),{status,headers});
 if(!allowed)return reply(403,'origin_not_allowed');
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return reply(405,'method_not_allowed');
 if(!deps.enabled)return reply(503,'collection_disabled');
 try{
  const cap=await deps.authorize(req);
  if(!cap||!cap.collectionApproved||cap.scope!=='research:write'||!Number.isFinite(cap.expiresAt)||cap.expiresAt<=(deps.now?.()??Date.now()))return reply(401,'unauthorized');
  if(!await deps.consumeBudget(cap))return reply(429,'rate_limited');
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')??''))return reply(415,'content_type');
  const body=await boundedJson(req,1024*1024);
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['bundle','idempotencyKey'].includes(k)))return reply(422,'invalid');
  const {bundle,idempotencyKey}=body as {bundle:unknown;idempotencyKey:unknown};
  let normalized;try{normalized=normalizeResearch(bundle);}catch{return reply(422,'invalid');}
  if(normalized.sessionId!==cap.sessionId)return reply(403,'session_not_authorized');
  if(typeof idempotencyKey!=='string'||!/^[A-Za-z0-9_-]{16,128}$/.test(idempotencyKey))return reply(422,'invalid');
  const receipt=await deps.persist(bundle,idempotencyKey,cap.sessionId);
  return new Response(JSON.stringify(receipt),{status:200,headers});
 }catch(error){if(error instanceof BodyError)return reply(error.status,'invalid_body');if(error instanceof DeliveryConflict||(error as {code?:string})?.code==='23505')return reply(409,'delivery_conflict');if(['23503','23514','22001','22P02'].includes((error as {code?:string})?.code??''))return reply(422,'invalid');return reply(503,'unavailable');}
};}
