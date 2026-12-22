// Live smoke test: checks the deployed site and its Amplify backend from the outside, the way a stranger would.
// Usage: node smoke.mjs [https://kahraba.amplify.app]   (exit code 1 if any check fails)
import { check } from './public/engine.mjs';
import { readFileSync } from 'node:fs';

const base = (process.argv[2] || 'https://kahraba.amplify.app').replace(/\/$/, '');
const pack = JSON.parse(readFileSync(new URL('./public/tariffs.json', import.meta.url), 'utf8'));
let failed = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); if (!cond) failed++; };
const get = async (path, opts) => { const r = await fetch(base + path, { redirect: 'follow', ...opts }); return { status: r.status, text: await r.text() }; };

// 1. the page is reachable and readable without running any script
const home = await get('/');
ok('home answers 200', home.status === 200);
for (const k of ['Check the paper before you pay the man', '3,520,500 LL', 'energyandwater.gov.lb', 'github.com/eliosaliba166-bit/kahraba', 'application/ld+json']) {
  ok('static HTML contains: ' + k, home.text.includes(k));
}
for (const p of ['/tariffs.json', '/engine.mjs', '/favicon.png', '/robots.txt', '/sitemap.xml', '/og-cover.png', '/llms.txt', '/sample-bill.png', '/manifest.webmanifest', '/sw.js', '/icon-192.png', '/icon-512.png']) {
  const r = await fetch(base + p); ok('GET ' + p, r.status === 200, String(r.status));
}

// 2. the worked example in the article is what the engine says
const ex = check(pack, { month: '2026-01', zone: 'city', amps: 10, kwh: 100, charged: 4000000 });
ok('worked example: bill at tariff 3,520,500', ex.lawful === 3520500);
ok('worked example: difference +479,500', ex.difference === 479500);

// 3. the live Amplify backend: public ledger readable, private data and writes refused
let cfg;
try { cfg = JSON.parse((await get('/backend.json')).text); } catch { cfg = null; }
ok('backend.json served', !!(cfg && cfg.url && cfg.key));
if (cfg) {
  const h = { apikey: cfg.key, 'content-type': 'application/json' };
  const rows = await (await fetch(cfg.url + '/rest/tariff_months?select=month,city,status&order=month', { headers: h })).json();
  ok('public ledger readable', Array.isArray(rows) && rows.length === pack.months.length, rows.length + ' rows');
  const official = rows.filter((r) => r.status === 'official').map((r) => r.month).join(',');
  ok('database and bundled file agree on official months', official === pack.months.filter((m) => m.status === 'official').map((m) => m.month).join(','), official);
  const priv = await fetch(cfg.url + '/rest/saved_checks?select=*', { headers: h });
  ok('anonymous read of private table refused', priv.status === 401 || priv.status === 403, String(priv.status));
  const write = await fetch(cfg.url + '/rest/tariff_months', { method: 'POST', headers: h, body: JSON.stringify({ pack: 'x', month: '2030-01', status: 'press', source: 's', fetched: '2026-12-22' }) });
  ok('anonymous write to the ledger refused', write.status === 401 || write.status === 403, String(write.status));
  const cc = await fetch(cfg.url + '/rest/rpc/community_counts', { method: 'POST', headers: h, body: JSON.stringify({ p_pack: pack.pack }) });
  ok('community_counts callable by anyone and returns a list', cc.status === 200 && Array.isArray(await cc.json()));
  const health = await fetch(cfg.url + '/health');
  ok('backend /health answers', health.status === 200, String(health.status));
}
console.log(failed ? `\n${failed} check(s) FAILED` : '\nall checks passed');
process.exit(failed ? 1 : 0);
