import {boundedJson,BodyError} from '../_shared/http.ts';
import {signCapability,type ResearchGrant} from './capability.ts';
import {digest} from '../../backend/research.ts';
interface Deps {enabled:boolean;selfTestOnly?:boolean;approvalId:string;signingKey:string;origins:string[];staff(req:Request):Promise<boolean|{id:string}>;manage(args:Record<string,unknown>):Promise<boolean>;now?:()=>number}
/** Authenticated, explicitly allowlisted research staff only; never a student-facing consent assertion. */
export function createAuthorizationHandler(d:Deps){return async(req:Request)=>{
 const origin=req.headers.get('origin'),allowed=!!origin&&d.origins.includes(origin);
 const headers:Record<string,string>={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin'};
 if(allowed){headers['Access-Control-Allow-Origin']=origin!;headers['Access-Control-Allow-Methods']='POST, OPTIONS';headers['Access-Control-Allow-Headers']='authorization,apikey,content-type';}
 const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers});
 if(origin&&!allowed)return reply(403,{error:'origin_not_allowed'});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return reply(405,{error:'method_not_allowed'});
 if(!d.enabled||!d.approvalId||d.signingKey.length<32)return reply(503,{error:'issuance_disabled'});
 try{
  const staff=await d.staff(req);if(!staff||(d.selfTestOnly&&typeof staff!=='object'))return reply(403,{error:'researcher_not_authorized'});
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')??''))return reply(415,{error:'content_type'});
  const b=await boundedJson(req,2048) as Record<string,unknown>;
  if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!['action','sessionId','consentReference','consentVerified','selfTest'].includes(k)))return reply(422,{error:'invalid'});
  if(b.action==='status')return reply(200,{eligible:true,selfTestOnly:d.selfTestOnly===true});
  if(!['issue','renew','revoke'].includes(String(b.action)))return reply(422,{error:'invalid'});
  const now=d.now?.()??Date.now(),sid=b.action==='issue'?crypto.randomUUID():b.sessionId;
  if(typeof sid!=='string'||!sid||sid.length>200)return reply(422,{error:'invalid_session'});
  if(b.action==='revoke')return reply(await d.manage({p_action:'revoke',p_token_hash:null,p_session_id:sid,p_approval_id:d.approvalId,p_expires_at:null,p_consent_reference:null})?200:404,{revoked:true});
  if(d.selfTestOnly&&b.selfTest!==true)return reply(403,{error:'classroom_collection_disabled'});
  if(b.consentVerified!==true||typeof b.consentReference!=='string'||!/^[A-Za-z0-9_-]{8,128}$/.test(b.consentReference))return reply(422,{error:'consent_reference_required'});
  const grant:ResearchGrant={aud:'mmc-research',approvalId:d.approvalId,sessionId:sid,issuedAt:now,expiresAt:now+14*60_000,collectionApproved:true,scope:'research:write',nonce:crypto.randomUUID(),...(d.selfTestOnly&&typeof staff==='object'?{purpose:'administrator-self-test' as const,administratorId:staff.id}:{})};
  const token=await signCapability(grant,d.signingKey);
  if(!await d.manage({p_action:b.action,p_token_hash:await digest(token),p_session_id:sid,p_approval_id:d.approvalId,p_expires_at:new Date(grant.expiresAt).toISOString(),p_consent_reference:b.consentReference}))return reply(409,{error:'grant_conflict'});
  return reply(201,{sessionId:sid,expiresAt:grant.expiresAt,capability:token});
 }catch(e){return reply(e instanceof BodyError?e.status:503,{error:e instanceof BodyError?'invalid_body':'authorization_unavailable'});}
};}
