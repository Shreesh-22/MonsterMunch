// Request handling for the `mmc-leaderboard-submit` Edge Function, kept free of Deno/Supabase APIs so it can be
// tested directly (Node) and reused by index.ts. All secrets arrive through `deps`; nothing here logs them.
import {verifyDisplayPermission} from './display-permission.ts';
import {boundedJson,BodyError} from '../_shared/http.ts';
import { validateSubmission, type LeaderboardSubmission } from './rules.ts';

export interface SubmitRow { entry_id: string; rank: number | string; duplicate: boolean }
export interface HandlerDeps {
  configured?:boolean;
  displayPermissionKey?:string;
  publishName?(args:Record<string,unknown>):Promise<{data:string|null;error:unknown}>;
  pseudonymsOnly?:boolean;
  /** Calls public.mmc_leaderboard_submit with the service role (server side only). Parameterised RPC, no SQL text. */
  submit(args: { p_display_name: string; p_score: number; p_correct: number; p_wrong: number; p_items: number; p_duration: number; p_submission_key_hash: string; p_client_hash: string }): Promise<{ data: SubmitRow[] | SubmitRow | null; error: { code?: string; message?: string } | null }>;
  submitLinked?(args:Record<string,unknown>):Promise<{data:SubmitRow[]|SubmitRow|null;error:{code?:string;message?:string}|null}>;
  /** Server-only secret used to HMAC the caller's IP for rate limiting (raw IPs are never stored). */
  rateLimitSalt: string;
  /** Exact origins allowed to call (CORS). Empty = only same-origin/non-browser callers. */
  allowedOrigins: readonly string[];
  /** Optional structured logger: receives codes only, never names, keys or IPs. */
  log?: (event: string, detail?: Record<string, string | number | boolean>) => void;
}

const MAX_BODY_BYTES = 2048;
const enc = new TextEncoder();
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const sha256Hex = async (s: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
export async function hmacHex(secret: string, s: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(s)));
}
/** First address in X-Forwarded-For (set by Supabase's edge), else other common headers, else 'unknown'. */
export function clientIp(req: Request): string {
  const xff = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return xff || req.headers.get('cf-connecting-ip') || req.headers.get('x-real-ip') || 'unknown';
}

export function createHandler(deps: HandlerDeps): (req: Request) => Promise<Response> {
  const cors = (origin: string | null): Record<string, string> => {
    const h: Record<string, string> = { 'Vary': 'Origin', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
    if (origin && deps.allowedOrigins.includes(origin)) {
      h['Access-Control-Allow-Origin'] = origin;
      h['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
      h['Access-Control-Allow-Headers'] = 'authorization, apikey, content-type, x-client-info, x-mmc-session-capability, x-mmc-display-permission, x-mmc-display-prepared-at';
      h['Access-Control-Max-Age'] = '600';
    }
    return h;
  };
  const json = (status: number, body: unknown, origin: string | null) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors(origin), 'Content-Type': 'application/json; charset=utf-8' } });

  return async (req: Request): Promise<Response> => {
    const origin = req.headers.get('origin');
    // a browser on a non-approved origin gets no CORS headers (the browser blocks it) and a 403
    if (origin && !deps.allowedOrigins.includes(origin)) return json(403, { error: 'origin_not_allowed' }, null);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' }, origin);
    if (deps.configured===false)return json(503,{error:'not_configured'},origin);
    if (!deps.rateLimitSalt || deps.rateLimitSalt.length < 32) { deps.log?.('misconfigured_salt'); return json(503, { error: 'not_configured' }, origin); }
    if (!(req.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) return json(415, { error: 'content_type' }, origin);
    let body:unknown;try{body=await boundedJson(req,MAX_BODY_BYTES);}catch(error){return json(error instanceof BodyError?error.status:400,{error:'body'},origin);}
    let link:{sessionId:string;round:number;token:string}|undefined;
    if(body&&typeof body==='object'&&!Array.isArray(body)&&('sessionId' in body||'round' in body)){
      const b=body as Record<string,unknown>,token=req.headers.get('x-mmc-session-capability')??'';
      if(typeof b.sessionId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(b.sessionId)||!Number.isSafeInteger(b.round)||(b.round as number)<0||(b.round as number)>2147483647||!token||token.length>4096)return json(422,{error:'invalid',reason:'session_link'},origin);
      link={sessionId:b.sessionId,round:b.round as number,token};const {sessionId,round,...payload}=b;body=payload;
    }
    const v = validateSubmission(body);
    if (!v.ok) { deps.log?.('rejected', { reason: v.error }); return json(422, { error: 'invalid', reason: v.error }, origin); }
    const s: LeaderboardSubmission = v.value;
    if(deps.pseudonymsOnly&&!/^Player [A-P]{6} [A-P]\.$/.test(s.displayName))return json(422,{error:'invalid',reason:'display_name'},origin);
    let keyHash:string,clientHash:string;
    try{[keyHash,clientHash]=await Promise.all([sha256Hex(`mmc-leaderboard:${s.submissionKey}`),hmacHex(deps.rateLimitSalt,clientIp(req))]);}catch{return json(503,{error:'unavailable'},origin);}
    let res;
    try {
      const args={ p_display_name: s.displayName, p_score: s.score, p_correct: s.correct, p_wrong: s.wrong, p_items: s.items, p_duration: s.durationSeconds, p_submission_key_hash: keyHash, p_client_hash: clientHash };
      if(link){if(!deps.submitLinked)return json(503,{error:'not_configured'},origin);res=await deps.submitLinked({...args,p_session_id:link.sessionId,p_round:link.round,p_token_hash:await sha256Hex(link.token)});}else res=await deps.submit(args);
    } catch { deps.log?.('db_unreachable'); return json(503, { error: 'unavailable' }, origin); }
    if (res.error) {
      const msg = res.error.message ?? '';
      if(/session_not_authorized/.test(msg))return json(403,{error:'session_not_authorized'},origin);
      if(/session_not_synced/.test(msg))return json(503,{error:'session_not_synced'},origin);
      if (/submission_conflict/.test(msg))return json(409,{error:'submission_conflict'},origin);
      if (/rate_limited/.test(msg)) { deps.log?.('rate_limited'); return json(429, { error: 'rate_limited' }, origin); }
      if (res.error.code === '23514' || res.error.code === '22023') { deps.log?.('db_rejected', { code: res.error.code }); return json(422, { error: 'invalid', reason: 'constraint' }, origin); }
      deps.log?.('db_error', { code: res.error.code ?? 'unknown' }); return json(500, { error: 'server' }, origin);
    }
    const row = Array.isArray(res.data) ? res.data[0] : res.data;
    if (!row?.entry_id) { deps.log?.('db_no_row'); return json(500, { error: 'server' }, origin); }
    // Score success never depends on name publication. Retry the same idempotency key if identity is delayed.
    let nameStatus:'published'|'pending'|'ineligible'|undefined;
    const displayToken=req.headers.get('x-mmc-display-permission');
    if(displayToken){
      const permission=await verifyDisplayPermission(displayToken,deps.displayPermissionKey??'');
      const preparedAt=Number(req.headers.get('x-mmc-display-prepared-at'));
      if(!permission||!Number.isSafeInteger(preparedAt)||preparedAt<permission.notBefore||preparedAt>Date.now())nameStatus='ineligible';
      else if(!link||!deps.publishName)nameStatus='pending';
      else try{
        const published=await deps.publishName({p_entry:row.entry_id,p_session_id:link.sessionId,p_round:link.round,p_token_hash:await sha256Hex(link.token),p_permission_id:permission.id,p_not_before:new Date(preparedAt).toISOString()});
        nameStatus=!published.error&&['published','ineligible'].includes(published.data??'')?published.data as 'published'|'ineligible':'pending';
      }catch{nameStatus='pending';}
    }
    deps.log?.(row.duplicate ? 'duplicate' : 'accepted');
    return json(row.duplicate ? 200 : 201, { entryId: row.entry_id, rank: Number(row.rank), duplicate: !!row.duplicate, ...(nameStatus?{nameStatus}:{}) }, origin);
  };
}
