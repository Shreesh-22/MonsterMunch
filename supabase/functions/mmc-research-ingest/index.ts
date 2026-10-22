import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import {createClient} from 'npm:@supabase/supabase-js@2.45.4';
import {createResearchHandler} from './handler.ts';
import {createAuthorizationHandler} from './authorization.ts';
import {verifyCapability} from './capability.ts';
import {createEnrollmentHandler} from './enrollment.ts';
import {createIdentityHandler} from './identity.ts';
import {normalizeResearch,canonical,digest} from '../../backend/research.ts';
import {DeliveryConflict} from '../../backend/store.ts';
const url=Deno.env.get('SUPABASE_URL')??'',secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')??'';
const approvalId=Deno.env.get('MMC_RESEARCH_APPROVAL_ID')??'',signingKey=Deno.env.get('MMC_RESEARCH_CAPABILITY_KEY')??'';
const origins=(Deno.env.get('MMC_RESEARCH_ALLOWED_ORIGINS')??'').split(',').map(s=>s.trim()).filter(Boolean);
const selfTestOnly=Deno.env.get('MMC_RESEARCH_SELF_TEST_ONLY')==='true';
const staffIds=(Deno.env.get('MMC_RESEARCH_STAFF_IDS')??'').split(',').map(s=>s.trim()).filter(Boolean);
const admin=url&&secret?createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}}):null;
const enabled=Deno.env.get('MMC_RESEARCH_COLLECTION_ENABLED')==='true'&&!!approvalId&&signingKey.length>=32&&!!admin;
const automaticNamespace=Deno.env.get('MMC_RESEARCH_AUTOMATIC_NAMESPACE')??'';
const automaticEnabled=enabled&&Deno.env.get('MMC_RESEARCH_AUTOMATIC_ENABLED')==='true'&&!!automaticNamespace;
const rpc=async(name:string,args:Record<string,unknown>)=>{if(!admin)return false;const {data,error}=await admin.rpc(name,args);return !error&&data===true;};
const enrollment=createEnrollmentHandler({enabled:automaticEnabled,namespace:automaticNamespace,signingKey,origins,register:args=>rpc('mmc_research_enroll',args)});
const authorization=createAuthorizationHandler({selfTestOnly,enabled:enabled&&Deno.env.get('MMC_RESEARCH_ISSUANCE_ENABLED')==='true',approvalId,signingKey,origins,
 staff:async req=>{const token=(req.headers.get('authorization')??'').replace(/^Bearer /,'');if(!admin||!token||!staffIds.length)return false;const {data,error}=await admin.auth.getUser(token);return !error&&!!data.user?.email_confirmed_at&&staffIds.includes(data.user.id)?{id:data.user.id}:false;},
 manage:async args=>{if(!admin)return false;const {data,error}=await admin.rpc('mmc_research_manage_grant',args);return !error&&data===true;},
});
const authorize=async(req:Request)=>{
  const token=(req.headers.get('authorization')??'').replace(/^Bearer /,''),grant=await verifyCapability(token,signingKey,approvalId)??(automaticEnabled?await verifyCapability(token,signingKey,automaticNamespace):null);if(!grant||!admin)return null;
  if(grant.purpose==='automatic-supervised'){if(!automaticEnabled||grant.approvalId!==automaticNamespace||grant.identityAllowed!==true)return null;}
  else if(selfTestOnly&&(grant.purpose!=='administrator-self-test'||!grant.administratorId||!staffIds.includes(grant.administratorId)))return null;
  const authorizationHash=await digest(token);const {data,error}=await admin.rpc('mmc_research_check_grant',{p_token_hash:authorizationHash,p_session_id:grant.sessionId,p_consume:false});
  return !error&&data===true?{...grant,authorizationHash,...(grant.purpose==='automatic-supervised'?{dataOrigin:grant.verification?'automated-verification' as const:'participant' as const}:{})}:null;
 };
const identity=createIdentityHandler({enabled:automaticEnabled,origins,authorize,consume:cap=>rpc('mmc_research_check_grant',{p_token_hash:cap.authorizationHash,p_session_id:cap.sessionId,p_consume:true}),save:args=>rpc('mmc_research_save_identity',args)});
const ingest=createResearchHandler({enabled,allowedOrigins:origins,
 authorize,
 consumeBudget:async cap=>{if(!admin||!cap.authorizationHash)return false;const {data,error}=await admin.rpc('mmc_research_check_grant',{p_token_hash:cap.authorizationHash,p_session_id:cap.sessionId,p_consume:true});return !error&&data===true;},
 persist:async(bundle,key,sessionId,sequence,cap)=>{
  if(!admin||!cap?.authorizationHash)throw {code:'42501'};if(sequence===undefined)throw {code:'22023'};const n=normalizeResearch(bundle,{checkpoint:sequence!==undefined});if(n.sessionId!==sessionId)throw {code:'42501'};if(cap.dataOrigin)n.tables.research_sessions[0].data_origin=cap.dataOrigin;
  const args={p_session_id:sessionId,p_key_hash:await digest(key),p_payload_hash:await digest(canonical(bundle)),p_tables:n.tables};
  const {data,error}=await admin.rpc('mmc_research_sync',{...args,p_sequence:sequence,p_token_hash:cap.authorizationHash});
  if(error){if(error.code==='23505')throw new DeliveryConflict();throw {code:error.code};}
  return {sessionId,acceptedRecordIds:n.recordIds,receivedAt:String(data),idempotencyKey:key};
 },
});
Deno.serve(req=>{const path=new URL(req.url).pathname;return path.endsWith('/enroll')?enrollment(req):path.endsWith('/identity')?identity(req):path.endsWith('/authorize')?authorization(req):ingest(req);});
