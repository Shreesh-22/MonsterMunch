import {boundedJson,BodyError} from '../_shared/http.ts';
import {signCapability,type ResearchGrant} from './capability.ts';
import {digest} from '../../backend/research.ts';
interface Deps {enabled:boolean;namespace:string;signingKey:string;origins:string[];register(args:Record<string,unknown>):Promise<boolean>;now?:()=>number}
/** Public write-only enrollment: no accounts, names-as-authentication, research reads or staff privileges. */
export function createEnrollmentHandler(d:Deps){return async(req:Request)=>{
 const origin=req.headers.get('origin'),allowed=!!origin&&d.origins.includes(origin),headers:Record<string,string>={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin'};
 if(allowed)Object.assign(headers,{'Access-Control-Allow-Origin':origin!,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'apikey,content-type,x-mmc-verification'});
 const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers});
 if(!allowed)return reply(403,{error:'origin_not_allowed'});if(req.method==='OPTIONS')return new Response(null,{status:204,headers});if(req.method!=='POST')return reply(405,{error:'method_not_allowed'});if(!d.enabled||!d.namespace)return reply(503,{error:'enrollment_unavailable'});
 try{
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')??''))return reply(415,{error:'content_type'});
 const b=await boundedJson(req,1024) as Record<string,unknown>;
 if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!['sessionId','enrollmentKey'].includes(k))||typeof b.sessionId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(b.sessionId)||typeof b.enrollmentKey!=='string'||!/^[0-9a-f]{64}$/.test(b.enrollmentKey))return reply(422,{error:'invalid_enrollment'});
 const now=d.now?.()??Date.now(),verification=req.headers.get('x-mmc-verification')==='automated-verification';
 const grant:ResearchGrant={aud:'mmc-research',sessionId:b.sessionId,scope:'research:write',collectionApproved:true,approvalId:d.namespace,purpose:'automatic-supervised',identityAllowed:true,verification,issuedAt:now,expiresAt:now+14*60_000,nonce:crypto.randomUUID()},capability=await signCapability(grant,d.signingKey);
 // Only a keyed, hourly network bucket is stored; raw addresses never enter research records.
 const network=(req.headers.get('x-forwarded-for')??'unknown').split(',').at(-1)!.trim().slice(0,200),rateHash=await digest(d.signingKey+':rate:'+network+':'+Math.floor(now/3600000));
 if(!await d.register({p_session_id:b.sessionId,p_enrollment_key_hash:await digest(b.enrollmentKey),p_token_hash:await digest(capability),p_namespace:d.namespace,p_expires_at:new Date(grant.expiresAt).toISOString(),p_rate_hash:rateHash,p_verification:verification}))return reply(429,{error:'enrollment_unavailable'});
 return reply(201,{sessionId:b.sessionId,expiresAt:grant.expiresAt,capability});
 }catch(e){return reply(e instanceof BodyError?e.status:503,{error:'enrollment_unavailable'});}
};}
