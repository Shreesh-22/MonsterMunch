import {installDisplayPermission,readDisplayPermission,type BrowserDisplayPermission} from './DisplayPermission';
import { isValidDisplayName, validateSubmission, type LeaderboardSubmission } from './rules';

/**
 * Global (cross-device) leaderboard client.
 *
 * - Reads: paginated public RPC `mmc_leaderboard_page` (rank, approved display name/alias, score, correct, items only).
 * - Writes: the `mmc-leaderboard-submit` Edge Function, which validates and stores the result server-side.
 *   The browser only ever holds the PUBLIC publishable key; it cannot write to the table itself.
 * - Offline-first: every finished round is queued on this device with a random submission key and retried
 *   later with the SAME key, so a result is never lost and never counted twice. Queued results are shown as
 *   "not uploaded yet", never as global entries.
 * - Privacy: public rankings contain approved display snapshots or generated per-round pseudonyms. Names are copied server-side;
 *   an existing session capability verifies a private UUID/round association at submission.
 *   A private, capability-verified session link is optional; public reads never expose it.
 */
export interface GlobalConfig { url: string; key: string; enabled: boolean }
export function globalConfigFromEnv(env: Record<string, string | boolean | undefined> = (import.meta.env ?? {})): GlobalConfig {
  const url = String(env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, ''); const key = String(env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '');
  const on = String(env.VITE_GLOBAL_LEADERBOARD ?? '') === 'true';
  // the service-role/secret key must never be in the game: refuse to run with one
  const looksSecret = /^sb_secret_/.test(key) || /service_role/.test(atobSafe(key.split('.')[1] ?? ''));
  let validUrl=false;try{const u=new URL(url);validUrl=(u.protocol==='https:'||(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)))&&!u.username&&!u.password&&!u.search&&!u.hash&&u.pathname==='/';}catch{}
  return {url,key,enabled:on&&validUrl&&key.length>20&&!looksSecret};
}
function atobSafe(s: string): string { try { return typeof atob === 'function' ? atob(s.replace(/-/g, '+').replace(/_/g, '/')) : ''; } catch { return ''; } }

export const GLOBAL_QUEUE_KEY = 'mmc.leaderboard.global.v1';
export type QueueState = 'pending' | 'submitted' | 'rejected';
export interface QueuedResult {
  localEntryId: string; submissionKey: string; payload: LeaderboardSubmission; state: QueueState;
  displayPermission?:BrowserDisplayPermission; nameStatus?:'pending'|'published'|'ineligible'; sessionLinkRequired?: boolean; entryId?: string; rank?: number; attempts: number; lastTriedAt?: number; reason?: string; createdAt: string;
}
export interface GlobalRow { rank: number; displayName: string; score: number; correct: number; items: number; you: boolean }
export interface RankedBoard {rows:GlobalRow[];total:number;version:string;own?:GlobalRow}
export interface RoundResult { score: number; correct: number; wrong: number; items: number; durationSeconds: number }

type Fetch = typeof fetch;
const TIMEOUT_MS = 7000;
/** Retry back-off after failed attempts: 0 s, 15 s, 1 min, 5 min, then every 15 min. */
const BACKOFF = [0, 15_000, 60_000, 300_000, 900_000];

export class GlobalLeaderboard {
  private inFlight: Promise<void> | null = null;
  private queueUnreadable=false;
  constructor(readonly config: GlobalConfig = globalConfigFromEnv(),
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null = (() => { try { return localStorage; } catch { return null; } })(),
    private readonly fetchImpl: Fetch | null = typeof fetch === 'function' ? fetch.bind(globalThis) : null,
    private readonly now: () => number = () => Date.now(),
    private readonly sessionLink?: (localEntryId:string)=>{sessionId:string;round:number;capability:string}|undefined) {installDisplayPermission(this.storage);}

  get enabled(): boolean { return this.config.enabled && !!this.fetchImpl; }

  private read():QueuedResult[] {
    try{const raw=this.storage?.getItem(GLOBAL_QUEUE_KEY),rows=JSON.parse(raw??'[]');
      if(!Array.isArray(rows)||rows.some(r=>!r||typeof r.localEntryId!=='string'||!['pending','submitted','rejected'].includes(r.state)||!Number.isInteger(r.attempts)||r.attempts<0||!validateSubmission(r.payload).ok||r.payload.submissionKey!==r.submissionKey))throw Error('invalid queue');
      this.queueUnreadable=false;return rows;
    }catch{this.queueUnreadable=true;return [];}
  }
  private write(q:QueuedResult[]):boolean {
    if(this.queueUnreadable||!this.storage)return false;
    try{const active=q.filter(r=>r.state!=='submitted'||r.nameStatus==='pending'),history=q.filter(r=>r.state==='submitted'&&r.nameStatus!=='pending').slice(-200);this.storage.setItem(GLOBAL_QUEUE_KEY,JSON.stringify([...history,...active]));return true;}catch{return false;}
  }
  record(localEntryId: string): QueuedResult | undefined { return this.read().find((r) => r.localEntryId === localEntryId); }
  get pending(): QueuedResult[] { return this.read().filter((r) => r.state === 'pending'); }

  /** Queue a finished round once; reject malformed results without changing the local leaderboard. */
  enqueue(localEntryId: string, _firstName: string | undefined, _lastName: string | undefined, r: RoundResult): QueuedResult | null {
    const q = this.read(); const existing = q.find((x) => x.localEntryId === localEntryId); if (existing) return existing;
    const submissionKey = randomKey();
    const displayName = generatedDisplayName(submissionKey);
    const v = validateSubmission({ displayName, score: r.score, correct: r.correct, wrong: r.wrong, items: r.items, durationSeconds: Math.round(r.durationSeconds), submissionKey });
    if (!v.ok) return null;
    const rec: QueuedResult = { localEntryId, submissionKey, payload: v.value, state: 'pending', attempts: 0, createdAt: new Date(this.now()).toISOString() };
    const permission=readDisplayPermission(this.storage);if(permission){rec.displayPermission=permission;rec.nameStatus='pending';}
    q.push(rec); return this.write(q)?rec:null;
  }

  /** Try to upload every pending result (one at a time, with back-off). Safe to call often. */
  flush(force = false): Promise<void> {
    if (!this.enabled) return Promise.resolve();
    if (this.inFlight) return this.inFlight;
    const run = (async () => {
      await Promise.resolve();   // always async, so the in-flight marker below is set before it is cleared
      for (const rec of this.read().filter(r=>r.state==='pending'||(r.state==='submitted'&&r.nameStatus==='pending'))) {
        const wait = BACKOFF[Math.min(rec.attempts, BACKOFF.length - 1)];
        if (!force && rec.lastTriedAt && this.now() - rec.lastTriedAt < wait) continue;
        await this.send(rec);
      }
    })();
    this.inFlight = run.finally(() => { if (this.inFlight === guarded) this.inFlight = null; });
    const guarded = this.inFlight;
    return guarded;
  }

  private update(localEntryId: string, patch: Partial<QueuedResult>): void {
    const q = this.read(); const i = q.findIndex((x) => x.localEntryId === localEntryId); if (i < 0) return;
    q[i] = { ...q[i], ...patch }; this.write(q);
  }
  private async send(rec: QueuedResult): Promise<void> {
    this.update(rec.localEntryId, { attempts: rec.attempts + 1, lastTriedAt: this.now() });
    try {
      // Replace names in any older pending queue before sending. No identifying name is sent in the leaderboard request.
      const payload = { ...rec.payload, displayName: generatedDisplayName(rec.submissionKey) };
      this.update(rec.localEntryId, { payload });
      // Private research association is optional; ignore old persisted required-link flags.
      let link:ReturnType<NonNullable<typeof this.sessionLink>>;
      try{link=this.sessionLink?.(rec.localEntryId);}catch{link=undefined;}
      const body=link?{...payload,sessionId:link.sessionId,round:link.round}:payload;
      let res = await this.request(`${this.config.url}/functions/v1/mmc-leaderboard-submit`, body,link?.capability,rec.displayPermission);
      if(link&&[401,403,503].includes(res.status)){
        const failure=await res.clone().json().catch(()=>null) as {error?:string}|null;
        if(failure?.error==='session_not_authorized'||failure?.error==='session_not_synced')
          res=await this.request(`${this.config.url}/functions/v1/mmc-leaderboard-submit`,payload,undefined,rec.displayPermission);
      }
      if (res.status === 200 || res.status === 201) {
        const body = await res.json() as { entryId?: string; rank?: number; nameStatus?:'pending'|'published'|'ineligible' };
        if (typeof body.entryId==='string'&&body.entryId.length>0&&typeof body.rank==='number'&&Number.isSafeInteger(body.rank)&&body.rank>0) this.update(rec.localEntryId, { state: 'submitted', entryId: body.entryId, rank: body.rank, reason: undefined, ...(rec.displayPermission?{nameStatus:body.nameStatus==='published'||body.nameStatus==='ineligible'?body.nameStatus:'pending'}:{}) });
      } else if (res.status === 422 || res.status === 409) {
        this.update(rec.localEntryId, rec.state==='submitted'?{nameStatus:'ineligible'}:{state:'rejected',reason:'invalid'});   // never retried
      } else {
        this.update(rec.localEntryId, { reason: res.status === 429 ? 'busy' : 'server' });
      }
    } catch { this.update(rec.localEntryId, { reason: 'offline' }); }
  }

  /** Global top N, plus the given entry if it is outside the top N. Throws when the leaderboard can't be reached. */
  async top(limit = 10, entryId?: string): Promise<GlobalRow[]> {
    if (!this.enabled) throw new Error('disabled');
    const res = await this.request(`${this.config.url}/rest/v1/rpc/mmc_leaderboard_top`, { p_limit: limit, p_entry: entryId ?? null });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rows = await res.json() as { rank: number | string; display_name: string; score: number; correct_count: number; items_completed: number; is_you: boolean }[];
    if (!Array.isArray(rows)) throw new Error('bad response');
    if(rows.some(r=>!isValidDisplayName(r.display_name)||!Number.isSafeInteger(Number(r.rank))||Number(r.rank)<1||!Number.isInteger(r.items_completed)||r.items_completed<0||r.items_completed>23||!Number.isInteger(r.correct_count)||r.correct_count<0||r.correct_count>r.items_completed||r.score!==100*r.correct_count-50*(r.items_completed-r.correct_count)))throw Error('bad response');
    return rows.map((r) => ({ rank: Number(r.rank), displayName: String(r.display_name), score: Number(r.score), correct: Number(r.correct_count), items: Number(r.items_completed), you: !!r.is_you }));
  }

  /** Fetch only the requested prefix in bounded pages. Restart if rankings change between pages. */
  async ranked(count=25,entryId?:string):Promise<RankedBoard>{
    if(!this.enabled)throw Error('disabled');
    for(let retry=0;retry<3;retry++){
      const rows:GlobalRow[]=[];let version:string|undefined,total=0,own:GlobalRow|undefined,changed=false;
      do{
        const res=await this.request(`${this.config.url}/rest/v1/rpc/mmc_leaderboard_page`,{p_offset:rows.length,p_limit:Math.min(100,Math.max(1,count-rows.length)),p_version:version??null,p_entry:entryId??null});
        if(!res.ok)throw Error(`HTTP ${res.status}`);const body=await res.json();
        if(typeof body.version!=='string'||!Number.isSafeInteger(body.total)||body.total<0||!Array.isArray(body.rows))throw Error('bad page');
        if(body.changed){changed=true;break;}if(version&&version!==body.version)throw Error('mixed page versions');version=body.version;total=body.total;
        const parse=(r:any):GlobalRow=>{if(!r||!Number.isSafeInteger(Number(r.rank))||Number(r.rank)<1||typeof r.display_name!=='string'||(r.display_name.length<1||r.display_name.length>61||/[\x00-\x1f\x7f]/.test(r.display_name))||!Number.isInteger(r.items_completed)||r.items_completed<0||r.items_completed>23||!Number.isInteger(r.correct_count)||r.correct_count<0||r.correct_count>r.items_completed||r.score!==100*r.correct_count-50*(r.items_completed-r.correct_count))throw Error('bad page row');return {rank:Number(r.rank),displayName:r.display_name,score:r.score,correct:r.correct_count,items:r.items_completed,you:r.is_you===true};};
        const next:GlobalRow[]=body.rows.map(parse);if(next.some((r,i)=>r.rank!==rows.length+i+1)||(!next.length&&rows.length<total))throw Error('noncontiguous page');rows.push(...next);own=body.own?parse(body.own):undefined;
      }while(rows.length<Math.min(count,total));
      if(!changed)return {rows,total,version:version!,own};
    }
    throw Error('rankings_changed');
  }

  private async request(url: string, body: unknown, capability?:string,displayPermission?:BrowserDisplayPermission): Promise<Response> {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), TIMEOUT_MS) : null;
    const headers: Record<string, string> = { 'Content-Type': 'application/json', apikey: this.config.key };
    if(capability)headers['x-mmc-session-capability']=capability;
    if(displayPermission){headers['x-mmc-display-permission']=displayPermission.token;headers['x-mmc-display-prepared-at']=String(displayPermission.preparedAt);}
    if (this.config.key.split('.').length === 3) headers.Authorization = `Bearer ${this.config.key}`;   // legacy anon JWT
    try { return await this.fetchImpl!(url, { method: 'POST', headers, body: JSON.stringify(body), signal: ctl?.signal, credentials: 'omit', cache: 'no-store' }); }
    finally { if (timer) clearTimeout(timer); }
  }
}

function randomKey(): string {
  try { return crypto.randomUUID(); } catch { return Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join(''); }
}

/** Random per-round public pseudonym; independent of names and research/session IDs. */
export function generatedDisplayName(key: string): string {
  const letters = [...key.replace(/-/g, '').slice(0, 7)].map(c => String.fromCharCode(65 + (parseInt(c, 16) || 0))).join('').padEnd(7, 'A');
  return `Player ${letters.slice(0, 6)} ${letters[6]}.`;
}
