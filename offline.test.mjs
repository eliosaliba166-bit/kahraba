// Offline test: loads the live page in headless Chrome, lets the service worker save it, then switches the network off
// (Chrome DevTools Protocol) and reloads. The page must still show up and still compute a bill.
// Usage: node offline.test.mjs [https://kahraba.amplify.app]   needs Chrome installed.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const base = (process.argv[2] || 'https://kahraba.amplify.app').replace(/\/$/, '');
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
if (!CHROME) { console.log('no Chrome found'); process.exit(2); }
const port = 9300 + Math.floor(Math.random() * 500);
const proc = spawn(CHROME, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'kb-'))}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 40; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (targets.length) break; } catch {} await sleep(250); }
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const waiting = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && waiting.has(d.id)) { waiting.get(d.id)(d); waiting.delete(d.id); } };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; waiting.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
let failed = 0; const ok = (n, c, x = '') => { console.log((c ? 'ok   ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!c) failed++; };
try {
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Page.navigate', { url: base + '/' }); await sleep(6000);
  const active = await ev("navigator.serviceWorker.ready.then(r => !!r.active)");
  ok('service worker active', active === true);
  await send('Page.navigate', { url: base + '/?second=1' }); await sleep(3000); // second visit so everything is saved
  await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await send('Page.navigate', { url: base + '/#m=2026-01&z=city&a=10&k=100&c=4000000' }); await sleep(10000);
  const title = await ev('document.title');
  ok('page loads with the network off', /Kahraba/.test(title || ''), String(title));
  let stamp = '', rows = 0, err = '';
  for (let i = 0; i < 30; i++) { // the receipt prints line by line
    stamp = (await ev("[...document.querySelectorAll('.stamp')].map((e) => e.textContent).join(' ')")) || '';
    rows = (await ev("document.querySelectorAll('.rl').length")) || 0;
    if (stamp) break; await sleep(1000);
  }
  err = (await ev("document.querySelector('.err')?.textContent || ''")) || '';
  ok('receipt rows printed with the network off', rows > 5, rows + ' rows' + (err ? ' error: ' + err : ''));
  ok('offline stamp shows OVER', /OVER/.test(stamp), JSON.stringify(stamp));
} catch (e) { console.log('error', e); failed++; }
ws.close(); proc.kill();
console.log(failed ? `\n${failed} check(s) FAILED` : '\nall offline checks passed');
process.exit(failed ? 1 : 0);
