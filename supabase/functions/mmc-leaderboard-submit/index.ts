// Supabase Edge Function: mmc-leaderboard-submit
// Accepts one finished Monster Munch City round and stores it on the global leaderboard through
// public.mmc_leaderboard_submit (service role, server side only). See documentation/WARM_ARCADE_UX_PHASE_2.md.
//
// Required function secrets (set with `supabase secrets set`, never in the game or in git):
//   MMC_LEADERBOARD_SALT   — random string, ≥ 32 characters (HMAC key for rate-limit hashing of caller IPs)
//   MMC_ALLOWED_ORIGINS    — comma-separated exact origins of the game, e.g. https://game.example.org,http://localhost:5173
// Provided automatically by Supabase: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
// Deploy with JWT verification off (the game sends only the public publishable key); this function does its
// own validation, origin allow-listing, rate limiting and idempotency.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { createHandler } from './handler.ts';

const url = Deno.env.get('SUPABASE_URL') ?? '';
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
function adminClient(){try{return url&&serviceKey?createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}}):null;}catch{return null;}}
const admin=adminClient();

Deno.serve(createHandler({
  configured:!!admin,
  pseudonymsOnly:true,
  displayPermissionKey:Deno.env.get('MMC_LEADERBOARD_DISPLAY_KEY')??'',
  publishName:async args=>{if(!admin)return {data:null,error:{code:'not_configured'}};const {data,error}=await admin.rpc('mmc_leaderboard_publish_name',args);return {data,error};},
  submit: async (args) => {
    if(!admin)return {data:null,error:{code:'not_configured'}};
    const { data, error } = await admin.rpc('mmc_leaderboard_submit', args);
    return { data, error: error ? { code: error.code, message: error.message } : null };
  },
  submitLinked:async args=>{if(!admin)return {data:null,error:{code:'not_configured'}};const {data,error}=await admin.rpc('mmc_leaderboard_submit_linked',args);return {data,error:error?{code:error.code,message:error.message}:null};},
  rateLimitSalt: Deno.env.get('MMC_LEADERBOARD_SALT') ?? '',
  allowedOrigins: (Deno.env.get('MMC_ALLOWED_ORIGINS') ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  log: (event, detail) => console.log(JSON.stringify({ fn: 'mmc-leaderboard-submit', event, ...(detail ?? {}) })),
}));
