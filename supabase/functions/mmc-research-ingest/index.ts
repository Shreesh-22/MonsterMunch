// Infrastructure is deployed disabled until the specific collection/consent/access/retention plan is approved.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import {createClient} from 'npm:@supabase/supabase-js@2.45.4';
import {createResearchHandler} from './handler.ts';
import {verifyCapability} from './capability.ts';
import {normalizeResearch,canonical,digest} from '../../backend/research.ts';
import {DeliveryConflict} from '../../backend/store.ts';
const url=Deno.env.get('SUPABASE_URL')??'',secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')??'';
const approvalId=Deno.env.get('MMC_RESEARCH_APPROVAL_ID')??'',signingKey=Deno.env.get('MMC_RESEARCH_CAPABILITY_KEY')??'';
const admin=url&&secret?createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}}):null;
// Explicit opt-in requires an approval-specific issuer and a configured signing key; defaults fail closed.
const enabled=Deno.env.get('MMC_RESEARCH_COLLECTION_ENABLED')==='true'&&!!approvalId&&signingKey.length>=32&&!!admin;
Deno.serve(createResearchHandler({
 enabled,
 allowedOrigins:(Deno.env.get('MMC_RESEARCH_ALLOWED_ORIGINS')??'').split(',').map(s=>s.trim()).filter(Boolean),
 authorize:async req=>verifyCapability((req.headers.get('authorization')??'').replace(/^Bearer /,''),signingKey,approvalId),
 // Shared per-capability budget is enforced by the server-only database RPC below.
 consumeBudget:async cap=>{if(!admin)return false;const {data,error}=await admin.rpc('mmc_research_budget',{p_token_hash:await digest(cap.sessionId+':'+cap.expiresAt),p_expires_at:new Date(cap.expiresAt).toISOString()});return !error&&data===true;},
 persist:async(bundle,key,sessionId)=>{
  if(!admin)throw Error('not_configured');const n=normalizeResearch(bundle);if(n.sessionId!==sessionId)throw Error('unauthorized_session');
  const {data,error}=await admin.rpc('mmc_research_deliver',{p_session_id:sessionId,p_key_hash:await digest(key),p_payload_hash:await digest(canonical(bundle)),p_tables:n.tables});
  if(error){if(error.code==='23505')throw new DeliveryConflict();throw {code:error.code};}
  return {sessionId,acceptedRecordIds:n.recordIds,receivedAt:String(data),idempotencyKey:key};
 },
}));
