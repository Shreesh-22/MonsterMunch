// A LOCAL stand-in for the Supabase pieces the global leaderboard uses, built from the real artefacts:
//   * the real additive migration (../../../supabase/migrations/202610180001_global_leaderboard.sql), applied after
//     both research migrations, on a disposable PGlite PostgreSQL with Supabase-style anon/authenticated/service_role
//   * POST /rest/v1/rpc/<fn>  → runs the function AS anon (like PostgREST with the publishable key)
//   * POST /rest/v1/<table>   → a direct insert AS anon (what a malicious page could try through PostgREST)
//   * POST /functions/v1/mmc-leaderboard-submit → the real Edge Function handler, writing AS service_role
// It never contacts Supabase. Control endpoints (/__control/...) let tests simulate an outage and inspect rows.
import http from 'node:http';
import { readFile, mkdtemp } from 'node:fs/promises'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { build } from 'esbuild'; import { PGlite } from '@electric-sql/pglite';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export async function startLocalSupabase({ port = 54400, key = 'sb_publishable_LOCALTEST_0123456789abcdef', allowedOrigins = [] } = {}) {
  const tmp = await mkdtemp(join(tmpdir(), 'mmc-local-sb-'));
  await build({ entryPoints: [join(ROOT, 'supabase/functions/mmc-leaderboard-submit/handler.ts')], outfile: join(tmp, 'h.mjs'), platform: 'node', format: 'esm', bundle: true, logLevel: 'error' });
  const { createHandler } = await import(pathToFileURL(join(tmp, 'h.mjs')));
  const db = new PGlite();
  await db.exec(`CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role; GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;`);
  for (const f of ['202610150001_research_foundation.sql', '202610150002_research_access_design.sql', '202610180001_global_leaderboard.sql','202610180002_research_delivery_receipts.sql','202610180003_global_leaderboard_hardening.sql','202610180004_leaderboard_three_minute_rounds.sql']) await db.exec(await readFile(join(ROOT, 'supabase/migrations', f), 'utf8'));
  let lock = Promise.resolve();
  const asRole = (role, fn) => { const run = lock.then(async () => { await db.exec(`SET ROLE ${role}`); try { return await fn(); } finally { await db.exec('RESET ROLE'); } }); lock = run.catch(() => {}); return run; };
  const state = { offline: false, requests: [] };
  const handler = createHandler({
    pseudonymsOnly:true,
    submit: (a) => asRole('service_role', async () => {
      try { const r = await db.query('select * from public.mmc_leaderboard_submit($1,$2,$3,$4,$5,$6,$7,$8)', [a.p_display_name, a.p_score, a.p_correct, a.p_wrong, a.p_items, a.p_duration, a.p_submission_key_hash, a.p_client_hash]); return { data: r.rows, error: null }; }
      catch (e) { return { data: null, error: { code: e.code, message: e.message } }; }
    }),
    rateLimitSalt: 'local-test-salt-'.repeat(3), allowedOrigins,
  });
  const cors = (req) => ({ 'Access-Control-Allow-Origin': req.headers.origin ?? '*', 'Access-Control-Allow-Headers': 'apikey, authorization, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' });
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${port}`); const chunks = []; for await (const c of req) chunks.push(c); const body = Buffer.concat(chunks).toString('utf8');
    if (url.pathname.startsWith('/__control/')) {
      if (url.pathname === '/__control/offline') state.offline = url.searchParams.get('on') === '1';
      const rows = (await asRole('postgres', () => db.query('select display_name, score, correct_count, wrong_count, items_completed, duration_seconds, submission_key_hash, client_hash from mmc_leaderboard.entries order by created_at'))).rows;
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ offline: state.offline, rows, requests: state.requests })); return;
    }
    if (state.offline) { req.socket.destroy(); return; }   // like a dropped network connection
    state.requests.push({ path: url.pathname, body });
    if (url.pathname.startsWith('/functions/v1/mmc-leaderboard-submit')) {
      const r = await handler(new Request(`http://127.0.0.1:${port}${url.pathname}`, { method: req.method, headers: Object.entries(req.headers).filter(([, v]) => typeof v === 'string'), body: ['GET', 'HEAD'].includes(req.method) ? undefined : body }));
      const h = Object.fromEntries(r.headers.entries()); res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer())); return;
    }
    if (req.method === 'OPTIONS') { res.writeHead(204, cors(req)); res.end(); return; }
    if (req.headers.apikey !== key) { res.writeHead(401, cors(req)); res.end('{"message":"Invalid API key"}'); return; }
    const send = (status, obj) => { res.writeHead(status, { ...cors(req), 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    try {
      const m = url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/);
      if (m) {   // PostgREST RPC: named args → positional, executed as anon
        const args = body ? JSON.parse(body) : {}; const names = Object.keys(args);
        const r = await asRole('anon', () => db.query(`select * from public.${m[1]}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')})`, names.map((n) => args[n])));
        send(200, r.rows); return;
      }
      const t = url.pathname.match(/^\/rest\/v1\/([a-z_]+)$/);
      if (t) { const row = JSON.parse(body || '{}'); const cols = Object.keys(row);
        await asRole('anon', () => db.query(`insert into mmc_leaderboard.${t[1]} (${cols.join(',')}) values (${cols.map((_, i) => '$' + (i + 1)).join(',')})`, cols.map((c) => row[c])));
        send(201, {}); return; }
      send(404, { message: 'not found' });
    } catch (e) { send(e.code === '42501' ? 403 : 400, { code: e.code, message: e.message }); }
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${port}`, key, state, close: async () => { await new Promise((r) => server.close(r)); await db.close(); } };
}
