// Real-key walking for browser tests: plans a route on the game's own road graph and steers Munch with actual
// W/A/S/D (+Shift) key presses relative to the real camera, re-planning and side-stepping like a player when stuck.
export async function installWalker(page) {
  await page.addInitScript(() => {
  window.__pathTo = (tx, tz) => {
    const g = window.__mmc.grid, p = window.__mmc.player.position, nx = g.nx, ny = g.ny;
    const nav = window.__mmcItems?.encounters?.planner?.nav; const ok = (i, j) => { if (nav) return nav.nav[j * nx + i] === 1; if (!g.cellWalkable(i, j)) return false; const c = g.cellCentre(i, j, new p.constructor()); return g.isWalkable(c.x, c.z, 0.35); };
    const [si, sj] = g.cellOf(p.x, p.z), [ti, tj] = g.cellOf(tx, tz); const prev = new Int32Array(nx * ny).fill(-2); const q = [sj * nx + si]; prev[q[0]] = -1; let hit = -1, best = q[0], bd = 1e18;
    for (let h = 0; h < q.length; h++) { const k = q[h], i = k % nx, j = (k - i) / nx; const d = (i - ti) ** 2 + (j - tj) ** 2; if (d < bd) { bd = d; best = k; } if (d <= 2) { hit = k; break; }
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if (!di && !dj) continue; const a = i + di, c = j + dj; if (a < 0 || c < 0 || a >= nx || c >= ny) continue; const kk = c * nx + a; if (prev[kk] !== -2 || !ok(a, c)) continue; if (nav && !(nav.edges[k] & (1 << (nav.constructor.DIRS.findIndex(([x, y]) => x === di && y === dj))))) continue; if (di && dj && (!ok(i + di, j) || !ok(i, j + dj))) continue; prev[kk] = k; q.push(kk); } }
    const end = hit >= 0 ? hit : best, pts = []; for (let k = end; k >= 0; k = prev[k]) { const i = k % nx, j = (k - i) / nx; const c = g.cellCentre(i, j, new p.constructor()); const w = g.isWalkable(c.x, c.z, 0.35) ? c : (g.nearestWalkable(c.x, c.z, 0.35, 1) ?? c); pts.push([w.x, w.z]); }
    window.__path = pts.reverse(); window.__pi = 0; return { found: hit >= 0, len: pts.length };
  };
  window.__steer = () => {
    const pl = window.__mmc.player, cam = window.__mmc.game.camera, path = window.__path; const p = pl.position;
    { let bi = window.__pi, bd = Infinity; for (let k = window.__pi; k < Math.min(path.length, window.__pi + 14); k++) { const d = Math.hypot(path[k][0] - p.x, path[k][1] - p.z); if (d < bd) { bd = d; bi = k; } } window.__pi = bi; }
    const t = path[Math.min(window.__pi + 4, path.length - 1)]; const dx = t[0] - p.x, dz = t[1] - p.z, len = Math.hypot(dx, dz);
    const end = path[path.length - 1]; const remaining = Math.hypot(end[0] - p.x, end[1] - p.z);
    const f = new p.constructor(); cam.getWorldDirection(f); f.y = 0; f.normalize(); const r = new p.constructor(-f.z, 0, f.x);   // right = forward × up
    const keys = []; const g = window.__mmc.grid; window.__sc = []; window.__dbg = { dx, dz, t, pi: window.__pi };
    if (remaining > 0.7) {
      let bestScore = -Infinity, bestKeys = [];
      for (const [kx, ky] of [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]]) {
        let wx = f.x * ky + r.x * kx, wz = f.z * ky + r.z * kx; const n = Math.hypot(wx, wz); wx /= n; wz /= n;
        let score = (wx * dx + wz * dz) / (len || 1);
        if (!g.isWalkable(p.x + wx * 0.5, p.z + wz * 0.5, 0.35)) score -= 2;   // a wall right ahead
        (window.__sc ??= []).push([kx, ky, +score.toFixed(2)]);
        if (score > bestScore) { bestScore = score; bestKeys = [ky > 0 ? 'KeyW' : ky < 0 ? 'KeyS' : '', kx > 0 ? 'KeyD' : kx < 0 ? 'KeyA' : ''].filter(Boolean); }
      }
      keys.push(...bestKeys);
    }
    return { keys, remaining, x: p.x, z: p.z, onRoute: window.__mmc.grid.isWalkable(p.x, p.z, 0.35) };
  };
});
}
export function makeWalker(page, step) {
let held = new Set();
const setKeys = async (keys) => { for (const k of [...held]) if (!keys.includes(k)) { await page.keyboard.up(k); held.delete(k); } for (const k of keys) if (!held.has(k)) { await page.keyboard.down(k); held.add(k); } };
/** Walk (or run) with real key presses to (x,z). Returns stats. */
const walkTo = async (x, z, run = false, limit = 90) => {
  const plan = await page.evaluate(([x, z]) => window.__pathTo(x, z), [x, z]);
  if (run) { await page.keyboard.down('ShiftLeft'); held.add('ShiftLeft'); }
  let off = 0, t = 0, best = Infinity, stall = 0, s, unsticks = 0;
  for (; t < limit; t += 0.1) {
    s = await page.evaluate(() => window.__steer()); if (!s.onRoute) off++;
    if ((process.env.TRACE || process.env.TRACE2) && Math.round(t*10)%5===0) console.log('T', JSON.stringify(await page.evaluate(()=>[window.__dbg,window.__sc])), t.toFixed(1), s.x.toFixed(2), s.z.toFixed(2), s.keys.join('+'), s.remaining.toFixed(1), await page.evaluate(()=>window.__pi+'/'+window.__path.length));
    if (s.remaining < 0.8) break;
    if (s.remaining < best - 0.05) { best = s.remaining; stall = 0; } else if ((stall += 0.1) > 4) break;
    // unstick like a player would: after 1.2 s without progress, sidestep briefly (alternating sides), then re-plan
    if (stall > 1.2 && Math.round(stall * 10) % 12 === 0) { const side = Math.round(stall * 10) % 24 === 0 ? 'KeyA' : 'KeyD'; await setKeys([side, 'KeyS']); await step(0.35); await setKeys([]); await page.evaluate(([x, z]) => window.__pathTo(x, z), [x, z]); unsticks++; }
    await setKeys([...s.keys, ...(run ? ['ShiftLeft'] : [])]); await step(0.1);
  }
  await setKeys([]); return { ...plan, reached: s.remaining < 1.0, seconds: +t.toFixed(1), off, remaining: +s.remaining.toFixed(2), unsticks, at: [+s.x.toFixed(2), +s.z.toFixed(2)], pi: await page.evaluate(() => window.__pi), next: await page.evaluate(() => window.__path[Math.min(window.__pi + 4, window.__path.length - 1)]) };
};

return { walkTo, setKeys };
}
