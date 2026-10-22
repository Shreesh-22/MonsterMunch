import {boundedJson,BodyError} from '../_shared/http.ts';
import type {Capability} from './handler.ts';
interface Deps {enabled:boolean;origins:string[];authorize(req:Request):Promise<(Capability&{identityAllowed?:boolean})|null>;consume(cap:Capability):Promise<boolean>;save(args:Record<string,unknown>):Promise<boolean>}
/** Separate write-only identity channel. Never returns a name or joins it to a public view. */
export function createIdentityHandler(d:Deps){return async(req:Request)=>{
 const origin=req.headers.get('origin'),allowed=!!origin&&d.origins.includes(origin),headers:Record<string,string>={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin'};
 if(allowed)Object.assign(headers,{'Access-Control-Allow-Origin':origin!,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-mmc-verification'});
 const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers});
 if(!allowed)return reply(403,{error:'origin_not_allowed'});if(req.method==='OPTIONS')return new Response(null,{status:204,headers});if(req.method!=='POST')return reply(405,{error:'method_not_allowed'});if(!d.enabled)return reply(503,{error:'identity_collection_disabled'});
 try{const cap=await d.authorize(req);if(!cap?.identityAllowed||!cap.authorizationHash)return reply(403,{error:'identity_not_authorized'});if(!await d.consume(cap))return reply(429,{error:'rate_limited'});
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')??''))return reply(415,{error:'content_type'});
 const b=await boundedJson(req,1024) as Record<string,unknown>;
 if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!['sessionId','firstName','lastName'].includes(k))||b.sessionId!==cap.sessionId)return reply(422,{error:'invalid_identity'});
 for(const k of ['firstName','lastName'])if(typeof b[k]!=='string'||!(b[k] as string).trim()||(b[k] as string).length>30||/[\x00-\x1f\x7f]/.test(b[k] as string))return reply(422,{error:'invalid_identity'});
 const ok=await d.save({p_session_id:cap.sessionId,p_token_hash:cap.authorizationHash,p_first_name:b.firstName,p_last_name:b.lastName});return reply(ok?200:409,ok?{sessionId:cap.sessionId,saved:true}:{error:'identity_conflict'});
 }catch(e){return reply(e instanceof BodyError?e.status:503,{error:'identity_unavailable'});}
};}
