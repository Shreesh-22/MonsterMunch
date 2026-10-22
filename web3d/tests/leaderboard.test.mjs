// Global leaderboard (UX phase 2): shared rules, the game's offline queue, the Edge Function handler, and the real
// additive migration on a disposable PGlite PostgreSQL with Supabase-style roles. Nothing here talks to Supabase.
import test from 'node:test'; import assert from 'node:assert/strict'; import { build } from 'esbuild';
import { mkdtemp, readFile } from 'node:fs/promises'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url'; import { PGlite } from '@electric-sql/pglite';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const tmp = await mkdtemp(join(tmpdir(), 'mmc-leaderboard-test-'));
await build({ stdin: { contents: "export * from './src/leaderboard/GlobalLeaderboard';export * from './src/leaderboard/rules';", resolveDir: process.cwd() }, outfile: join(tmp, 'client.mjs'), platform: 'node', format: 'esm', bundle: true, define: { 'import.meta.env': '{}' } });
await build({ entryPoints: ['../supabase/functions/mmc-leaderboard-submit/handler.ts'], outfile: join(tmp, 'handler.mjs'), platform: 'node', format: 'esm', bundle: true });
const C = await import(pathToFileURL(join(tmp, 'client.mjs')));
const H = await import(pathToFileURL(join(tmp, 'handler.mjs')));
const MIGRATION = '202610180001_global_leaderboard.sql';
const storage = () => { const m = new Map(); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const cfg = { url: 'https://example.supabase.co', key: 'sb_publishable_TESTKEY_000000000000', enabled: true };
const good = (o = {}) => ({ displayName: 'Maya L.', score: 250, correct: 3, wrong: 1, items: 4, durationSeconds: 80, submissionKey: '0123456789abcdef0123', ...o });

test('shared rules: the game and the server use byte-identical copies', async () => {
  assert.equal(await readFile('src/leaderboard/rules.ts', 'utf8'), await readFile('../supabase/functions/mmc-leaderboard-submit/rules.ts', 'utf8'));
});

test('public name is first name + last initial only; full last names never appear', () => {
  assert.equal(C.publicDisplayName('Shreesh', 'Kumar'), 'Shreesh K.');
  assert.equal(C.publicDisplayName('  maya ', ' lopez-garcia '), 'Maya L.');
  assert.equal(C.publicDisplayName("o'neil", 'van der berg'), "O'neil V.");
  assert.equal(C.publicDisplayName('José', 'Álvarez'), 'José Á.');
  assert.equal(C.publicDisplayName('Maximiliananananana', 'Smith'), 'Maximilianananan S.');   // 16-char cap
  assert.equal(C.publicDisplayName('<script>', 'X'), 'Script X.');                           // symbols stripped
  assert.equal(C.publicDisplayName('', 'Lopez'), null); assert.equal(C.publicDisplayName('Maya', ''), null);
  assert.equal(C.publicDisplayName(undefined, undefined), null); assert.equal(C.publicDisplayName('123', 'Lopez'), null);
  for (const n of ['Shreesh K.', 'Maya L.', "O'neil V.", 'José Á.', 'Mary Ann B.']) assert.ok(C.isValidDisplayName(n), n);
  for (const n of ['Maya Lopez', 'Maya', 'maya l', 'M4ya L.', 'Maya  L.', 'Maya L', '<b>Maya L.', 'Maya L.;drop', 'A very very long name L.']) assert.ok(!C.isValidDisplayName(n), n);
});

test('submission validation: scoring rule, counts, duration, plausibility, no extra fields', () => {
  assert.ok(C.validateSubmission(good()).ok);
  assert.ok(C.validateSubmission(good({ durationSeconds: 300 })).ok);
  const bad = { score: 999, correct: 2, items: 9, wrong: -1, durationSeconds: 0, submissionKey: 'short', displayName: 'Maya Lopez' };
  for (const [k, v] of Object.entries(bad)) assert.ok(!C.validateSubmission(good({ [k]: v })).ok, k);
  assert.ok(!C.validateSubmission(good({ durationSeconds: 301 })).ok);
  assert.ok(!C.validateSubmission(good({ correct: 20, wrong: 0, items: 20, score: 2000, durationSeconds: 20 })).ok, 'implausibly fast');
  assert.ok(C.validateSubmission(good({ correct: 20, wrong: 0, items: 20, score: 2000, durationSeconds: 80 })).ok);
  assert.ok(!C.validateSubmission({ ...good(), sessionId: 'x' }).ok, 'research ids are not accepted');
  assert.ok(!C.validateSubmission({ ...good(), lastName: 'Lopez' }).ok, 'full names are not accepted');
  assert.ok(!C.validateSubmission(good({ score: 250.5 })).ok);
});

test('config: off unless enabled with a URL + publishable key; never runs with a secret/service-role key', () => {
  assert.equal(C.globalConfigFromEnv({}).enabled, false);
  assert.equal(C.globalConfigFromEnv({ VITE_GLOBAL_LEADERBOARD: 'true', VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abcdefghijklmnopqrst' }).enabled, true);
  assert.equal(C.globalConfigFromEnv({ VITE_GLOBAL_LEADERBOARD: 'true', VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_abcdefghijklmnopqrstuvwx' }).enabled, false);
  const jwt = ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url'), 'sig'].join('.');
  assert.equal(C.globalConfigFromEnv({ VITE_GLOBAL_LEADERBOARD: 'true', VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: jwt }).enabled, false);
});

test('offline queue: one entry per round, same key on every retry, never lost, never shown as uploaded', async () => {
  const s = storage(); const sent = []; let mode = 'offline'; let t = 1_000_000;
  const fetchImpl = async (url, init) => {
    sent.push({ url, body: JSON.parse(init.body), headers: init.headers });
    if (mode === 'offline') throw new TypeError('Failed to fetch');
    if (mode === 'busy') return new Response('{"error":"rate_limited"}', { status: 429 });
    if (mode === 'invalid') return new Response('{"error":"invalid"}', { status: 422 });
    return new Response(JSON.stringify({ entryId: '11111111-1111-4111-8111-111111111111', rank: 2, duplicate: sent.length > 3 }), { status: 201 });
  };
  const g = new C.GlobalLeaderboard(cfg, s, fetchImpl, () => t);
  const r = { score: 250, correct: 3, wrong: 1, items: 4, durationSeconds: 80 };
  const longRound=g.enqueue('long#0','Maya','Lopez',{...r,durationSeconds:300});
  assert.equal(longRound.payload.durationSeconds,300);
  assert.equal(g.enqueue('invalid-duration#0','Maya','Lopez',{...r,durationSeconds:301}),null);
  s.m.clear();
  const a = g.enqueue('sess#0', 'Maya', 'Lopez', r); const again = g.enqueue('sess#0', 'Maya', 'Lopez', r);
  assert.equal(a.submissionKey, again.submissionKey); assert.equal(g.pending.length, 1);
  assert.match(a.payload.displayName, /^Player [A-P]{6} [A-P]\.$/); assert.ok(!JSON.stringify(a).includes('Lopez'), 'full last name never stored in the queue');
  await g.flush(); assert.equal(g.record('sess#0').state, 'pending'); assert.equal(g.record('sess#0').reason, 'offline');
  await g.flush(); assert.equal(sent.length, 1, 'back-off: no immediate re-send');
  t += 20_000; mode = 'busy'; await g.flush(); assert.equal(g.record('sess#0').state, 'pending'); assert.equal(sent.length, 2);
  mode = 'ok'; await g.flush(true); assert.equal(g.record('sess#0').state, 'submitted'); assert.equal(g.record('sess#0').rank, 2);
  assert.ok(sent.every((x) => x.body.submissionKey === a.submissionKey), 'every retry reuses the same idempotency key');
  assert.ok(sent.every((x) => x.url.endsWith('/functions/v1/mmc-leaderboard-submit') && x.headers.apikey === cfg.key && !x.headers.Authorization));
  await g.flush(true); assert.equal(sent.length, 3, 'submitted results are not sent again');
  // a rejected (invalid) result is kept locally and never retried
  mode = 'invalid'; g.enqueue('sess#1', 'Maya', 'Lopez', r); await g.flush(true); await g.flush(true);
  assert.equal(g.record('sess#1').state, 'rejected'); assert.equal(sent.length, 4);
  // no name → not queued; impossible result → not queued
  assert.ok(g.enqueue('sess#2', undefined, undefined, r));
  assert.equal(g.enqueue('sess#3', 'Maya', 'Lopez', { ...r, score: 9999 }), null);
  // a fresh client on the same device sees the same queue (survives reloads)
  assert.equal(new C.GlobalLeaderboard(cfg, s, fetchImpl, () => t).record('sess#0').state, 'submitted');
});

test('reads: only the approved fields are used; errors surface as errors (caller falls back to this device)', async () => {
  const rows = [{ rank: '1', display_name: 'Ana B.', score: 300, correct_count: 3, items_completed: 3, is_you: false, extra: 'ignored' }];
  const g = new C.GlobalLeaderboard(cfg, storage(), async (url, init) => { assert.ok(url.endsWith('/rest/v1/rpc/mmc_leaderboard_top')); assert.deepEqual(JSON.parse(init.body), { p_limit: 10, p_entry: 'e1' }); return new Response(JSON.stringify(rows), { status: 200 }); });
  assert.deepEqual(await g.top(10, 'e1'), [{ rank: 1, displayName: 'Ana B.', score: 300, correct: 3, items: 3, you: false }]);
  await assert.rejects(new C.GlobalLeaderboard(cfg, storage(), async () => new Response('x', { status: 503 })).top());
  await assert.rejects(new C.GlobalLeaderboard(cfg, storage(), async () => { throw new TypeError('offline'); }).top());
  await assert.rejects(new C.GlobalLeaderboard({ ...cfg, enabled: false }, storage(), async () => new Response('[]')).top());
});

test('Edge Function handler: origin allow-list, method/size/type checks, validation, hashing, rate limits, idempotency', async () => {
  const calls = []; let reply = { data: [{ entry_id: 'e1', rank: 4, duplicate: false }], error: null };
  const handle = H.createHandler({ submit: async (a) => { calls.push(a); return reply; }, rateLimitSalt: 'x'.repeat(40), allowedOrigins: ['http://localhost:5173'] });
  const req = (body, o = {}) => new Request('https://fn.local/', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://localhost:5173', 'x-forwarded-for': '203.0.113.9, 10.0.0.1', ...(o.headers ?? {}) }, body: typeof body === 'string' ? body : JSON.stringify(body), ...o });
  let r = await handle(req(good())); assert.equal(r.status, 201); assert.deepEqual(await r.json(), { entryId: 'e1', rank: 4, duplicate: false });
  assert.equal(r.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  const a = calls[0]; assert.match(a.p_submission_key_hash, /^[0-9a-f]{64}$/); assert.match(a.p_client_hash, /^[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(a).includes('203.0.113.9') && !JSON.stringify(a).includes(good().submissionKey), 'raw IP and raw key are never passed on');
  assert.equal(a.p_display_name, 'Maya L.'); assert.equal(a.p_score, 250);
  r = await handle(req(good(), { headers: { origin: 'https://evil.example' } })); assert.equal(r.status, 403); assert.equal(r.headers.get('access-control-allow-origin'), null);
  r = await handle(new Request('https://fn.local/', { method: 'OPTIONS', headers: { origin: 'http://localhost:5173' } })); assert.equal(r.status, 204);
  r = await handle(new Request('https://fn.local/', { method: 'GET' })); assert.equal(r.status, 405);
  r = await handle(req('{"x":"' + 'a'.repeat(3000) + '"}')); assert.equal(r.status, 413);
  r = await handle(req('not json')); assert.equal(r.status, 400);
  r = await handle(req(good(), { headers: { 'content-type': 'text/plain' } })); assert.equal(r.status, 415);
  r = await handle(req(good({ score: 5000 }))); assert.equal(r.status, 422);
  r = await handle(req({ ...good(), lastName: 'Lopez' })); assert.equal(r.status, 422);
  const before = calls.length;
  reply = { data: null, error: { code: 'P0001', message: 'rate_limited' } }; r = await handle(req(good())); assert.equal(r.status, 429);
  reply = { data: null, error: { code: '23514', message: 'new row violates check constraint' } }; r = await handle(req(good())); assert.equal(r.status, 422);
  assert.ok(!(await r.text()).includes('constraint "'), 'database details are not leaked');
  reply = { data: [{ entry_id: 'e1', rank: 4, duplicate: true }], error: null }; r = await handle(req(good())); assert.equal(r.status, 200); assert.equal((await r.json()).duplicate, true);
  assert.equal(calls.length, before + 3); assert.equal(new Set(calls.map((c) => c.p_submission_key_hash)).size, 1, 'same key → same hash (idempotent)');
  const noSalt = H.createHandler({ submit: async () => reply, rateLimitSalt: '', allowedOrigins: [] });
  assert.equal((await noSalt(new Request('https://fn.local/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(good()) }))).status, 503, 'fails closed without its secret');
});

// ---------------------------------------------------------------------------------------------------- database
const SUPABASE_LIKE = `
  CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
  -- Supabase grants new objects in public to the API roles by default; the migration must undo that for writes.
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
  GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;`;
const FINGERPRINT = `SELECT md5(string_agg(x, '|' ORDER BY x)) AS fp FROM (
  SELECT 'col:'||table_schema||'.'||table_name||'.'||column_name||':'||data_type||':'||is_nullable||':'||coalesce(column_default,'') x FROM information_schema.columns WHERE table_schema IN ('mmc_research','mmc_identity')
  UNION ALL SELECT 'pol:'||schemaname||'.'||tablename||'.'||policyname||':'||array_to_string(roles,',')||':'||cmd||':'||coalesce(qual,'')||':'||coalesce(with_check,'') FROM pg_policies WHERE schemaname IN ('mmc_research','mmc_identity')
  UNION ALL SELECT 'grant:'||grantee||':'||table_schema||'.'||table_name||':'||privilege_type FROM information_schema.role_table_grants WHERE table_schema IN ('mmc_research','mmc_identity')
  UNION ALL SELECT 'rls:'||n.nspname||'.'||c.relname||':'||c.relrowsecurity||':'||c.relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('mmc_research','mmc_identity')
  UNION ALL SELECT 'con:'||conrelid::regclass||':'||conname||':'||pg_get_constraintdef(oid) FROM pg_constraint WHERE connamespace IN (SELECT oid FROM pg_namespace WHERE nspname IN ('mmc_research','mmc_identity'))
  UNION ALL SELECT 'role:'||rolname||':'||rolcanlogin||':'||rolbypassrls FROM pg_roles WHERE rolname LIKE 'mmc_%'
  UNION ALL SELECT 'nsp:'||nspname||':'||coalesce(nspacl::text,'') FROM pg_namespace WHERE nspname IN ('mmc_research','mmc_identity')) t`;

async function freshDb() {
  const db = new PGlite(); await db.exec(SUPABASE_LIKE);
  for (const name of ['202610150001_research_foundation.sql', '202610150002_research_access_design.sql']) await db.exec(await readFile('../supabase/migrations/' + name, 'utf8'));
  const before = (await db.query(FINGERPRINT)).rows[0].fp;
  await db.exec(await readFile('../supabase/migrations/' + MIGRATION, 'utf8'));
  return { db, before };
}
const hex = (c) => c.repeat(64);
const submitSql = (o = {}) => { const v = { name: 'Maya L.', score: 250, c: 3, w: 1, i: 4, d: 80, key: hex('a'), client: hex('1'), ...o };
  return [`select * from public.mmc_leaderboard_submit($1,$2,$3,$4,$5,$6,$7,$8)`, [v.name, v.score, v.c, v.w, v.i, v.d, v.key, v.client]]; };

test('migration is additive: research schemas, tables, RLS, policies, grants and roles are byte-for-byte unchanged', async () => {
  const { db, before } = await freshDb();
  try {
    assert.equal((await db.query(FINGERPRINT)).rows[0].fp, before);
    const t = (await db.query(`select relname, relrowsecurity, relforcerowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where nspname='mmc_leaderboard' and relkind='r' order by relname`)).rows;
    assert.deepEqual(t, [{ relname: 'entries', relrowsecurity: true, relforcerowsecurity: true }, { relname: 'rate_events', relrowsecurity: true, relforcerowsecurity: true }]);
    const pols = (await db.query(`select policyname, roles from pg_policies where schemaname='mmc_leaderboard'`)).rows;
    assert.ok(pols.every((p) => !String(p.roles).match(/anon|authenticated|public/)), 'no browser/public policies');
    assert.equal((await db.query(`select count(*)::int n from information_schema.role_table_grants where table_schema='mmc_leaderboard' and grantee in ('anon','authenticated','PUBLIC')`)).rows[0].n, 0);
    const priv = async (role, fn) => (await db.query(`select has_function_privilege($1, $2, 'EXECUTE') ok`, [role, fn])).rows[0].ok;
    const submitSig = 'public.mmc_leaderboard_submit(text,integer,integer,integer,integer,integer,text,text)';
    assert.equal(await priv('anon', submitSig), false); assert.equal(await priv('authenticated', submitSig), false); assert.equal(await priv('service_role', submitSig), true);
    assert.equal(await priv('anon', 'public.mmc_leaderboard_top(integer,uuid)'), true);
    assert.equal((await db.query(`select has_schema_privilege('anon','mmc_leaderboard','USAGE') ok`)).rows[0].ok, false);
  } finally { await db.close(); }
});

test('browser roles cannot read, insert, update or delete leaderboard rows, or call the write function', async () => {
  const { db } = await freshDb();
  try {
    await db.exec('SET ROLE service_role'); await db.query(...submitSql()); await db.exec('RESET ROLE');
    for (const role of ['anon', 'authenticated']) {
      await db.exec('SET ROLE ' + role);
      await assert.rejects(db.query('select * from mmc_leaderboard.entries'));
      await assert.rejects(db.query('select * from mmc_leaderboard.rate_events'));
      await assert.rejects(db.exec(`insert into mmc_leaderboard.entries(display_name,score,correct_count,wrong_count,items_completed,duration_seconds,submission_key_hash,client_hash) values ('Evil E.',2300,23,0,23,80,'${hex('b')}','${hex('2')}')`));
      await assert.rejects(db.exec(`update mmc_leaderboard.entries set score=2300`));
      await assert.rejects(db.exec(`delete from mmc_leaderboard.entries`));
      await assert.rejects(db.query(...submitSql({ key: hex('c') })), /permission denied/);
      const rows = (await db.query('select * from public.mmc_leaderboard_top(10)')).rows;
      assert.equal(rows.length, 1);
      assert.deepEqual(Object.keys(rows[0]).sort(), ['correct_count', 'display_name', 'is_you', 'items_completed', 'rank', 'score'], 'public reads return only approved fields');
      await assert.rejects(db.query('select * from mmc_research.research_sessions'));
      await db.exec('RESET ROLE');
    }
  } finally { await db.close(); }
});

test('server submissions: valid accepted, duplicates idempotent, invalid/impossible rejected, rate limited', async () => {
  const { db } = await freshDb();
  try {
    await db.exec('SET ROLE service_role');
    const first = (await db.query(...submitSql())).rows[0]; assert.equal(first.duplicate, false); assert.equal(Number(first.rank), 1);
    const dup = (await db.query(...submitSql())).rows[0]; assert.equal(dup.duplicate, true); assert.equal(dup.entry_id, first.entry_id);
    assert.equal((await db.query('select count(*)::int n from public.mmc_leaderboard_top(50)')).rows[0].n, 1, 'duplicate did not add a row');
    let rk = 100; const reject = async (o, why) => { rk++; await assert.rejects(db.query(...submitSql({ key: rk.toString(16).padStart(64, '0'), client: hex('5'), ...o })), undefined, why); };
    await reject({ score: 2300 }, 'score must follow the scoring rule');
    await reject({ c: 3, w: 1, i: 5, score: 250 }, 'counts must add up');
    await reject({ c: 24, w: 0, i: 24, score: 2400 }, 'max 23 items');
    await reject({ d: 400 }, 'duration limit');
    await reject({ c: 20, w: 0, i: 20, score: 2000, d: 20 }, 'implausibly fast');
    await reject({ name: 'Maya Lopez' }, 'full names are rejected');
    await reject({ name: 'M4ya L.' }, 'digits rejected');
    await reject({ name: "<img src=x>" }, 'markup rejected');
    await reject({ key: 'not-a-hash' }, 'key hash format');
    // rate limit: at most 4 new submissions per client per minute
    const fresh = (n) => submitSql({ key: n.toString(16).padStart(64, '0'), client: hex('7') });
    for (let n = 1; n <= 4; n++) await db.query(...fresh(n));
    await assert.rejects(db.query(...fresh(5)), /rate_limited/);
    // a retry of an already-accepted round is still answered (idempotency comes before the rate limit)
    assert.equal((await db.query(...fresh(1))).rows[0].duplicate, true);
    await db.exec('RESET ROLE');
  } finally { await db.close(); }
});

test('ranking is deterministic and matches the game: score, then correct, then items, then earliest', async () => {
  const { db } = await freshDb();
  try {
    await db.exec('SET ROLE service_role');
    const add = async (name, c, w, n) => (await db.query(...submitSql({ name, c, w, i: c + w, score: 100 * c - 50 * w, key: n.toString(16).padStart(64, '0'), client: (n % 15 + 1).toString(16).repeat(64) }))).rows[0];
    await add('Ana B.', 3, 0, 1); await add('Cal D.', 4, 2, 2); const eve = await add('Eve F.', 3, 0, 3); await add('Gus H.', 5, 0, 4); await add('Ivy J.', 2, 0, 5);
    for (let n = 6; n < 18; n++) await add('Kai L.', 1, 0, n);
    await db.exec('RESET ROLE; SET ROLE anon');
    const top = (await db.query('select rank::int, display_name, score from public.mmc_leaderboard_top(5)')).rows;
    assert.deepEqual(top.map((r) => r.display_name), ['Gus H.', 'Cal D.', 'Ana B.', 'Eve F.', 'Ivy J.'], 'Cal (300, 4 correct) above Ana (300, 3 correct); Ana before Eve (tie → earliest)');
    assert.deepEqual(top.map((r) => r.rank), [1, 2, 3, 4, 5]);
    const again = (await db.query('select display_name from public.mmc_leaderboard_top(5)')).rows.map((r) => r.display_name);
    assert.deepEqual(again, top.map((r) => r.display_name), 'same order on every read');
    const last = (await db.query(`select rank::int, display_name, is_you from public.mmc_leaderboard_top(3, $1)`, [eve.entry_id])).rows;
    assert.deepEqual(last.map((r) => [r.rank, r.is_you]), [[1, false], [2, false], [3, false], [4, true]], 'own row appended when outside the top N');
    assert.equal((await db.query('select count(*)::int n from public.mmc_leaderboard_top(1000)')).rows[0].n, 17 > 50 ? 50 : 17, 'limit is clamped to 50');
    assert.equal((await db.query('select count(*)::int n from public.mmc_leaderboard_top(-5)')).rows[0].n, 1);
  } finally { await db.close(); }
});

test('Old named pending results are converted to generated pseudonyms before transmission',async()=>{
 const s=storage();s.setItem(C.GLOBAL_QUEUE_KEY,JSON.stringify([{localEntryId:'old#0',submissionKey:good().submissionKey,payload:good(),state:'pending',attempts:0,createdAt:new Date().toISOString()}]));let sent;
 const g=new C.GlobalLeaderboard(cfg,s,async(_url,init)=>{sent=JSON.parse(init.body);return new Response(JSON.stringify({entryId:'e1',rank:1}),{status:201});});
 await g.flush(true);assert.match(sent.displayName,/^Player [A-P]{6} [A-P]\.$/);assert.ok(!JSON.stringify(sent).includes('Maya'));assert.equal(g.record('old#0').payload.displayName,sent.displayName);
});


test('Production handler rejects identifying display names and accepts generated pseudonyms',async()=>{
 let writes=0;const handler=H.createHandler({pseudonymsOnly:true,configured:true,allowedOrigins:['https://game.example'],rateLimitSalt:'isolated-salt-'.repeat(4),submit:async()=>{writes++;return {data:[{entry_id:'e1',rank:1,duplicate:false}],error:null};}});
 const req=b=>new Request('https://local.example',{method:'POST',headers:{origin:'https://game.example','content-type':'application/json'},body:JSON.stringify(b)});
 assert.equal((await handler(req(good()))).status,422);assert.equal(writes,0);
 assert.equal((await handler(req(good({displayName:C.generatedDisplayName(good().submissionKey),durationSeconds:300})))).status,201);assert.equal(writes,1);
});
