// Usage: npm run dev (in another terminal), then: npm run bench [-- 1,2,5]
// DPR=1 npm run bench for a non-Retina screen; default is 2, like a laptop screen.
// Runs the #3 renderer benchmark in a dedicated Chrome window with background throttling off,
// once per scale, and prints the Markdown each run produces.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9333;
const profile = mkdtempSync(join(tmpdir(), 'prototype-chrome-bench-'));
const chrome = spawn(CHROME, [
  `--user-data-dir=${profile}`, `--remote-debugging-port=${PORT}`, '--no-first-run', '--no-default-browser-check',
  '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling',
  '--window-size=1440,900', `--force-device-scale-factor=${process.env.DPR ?? 2}`, 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 50 && !target; i++) {
  await sleep(300);
  try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page'); } catch {}
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const pending = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); pending.get(d.id)?.(d); pending.delete(d.id); };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true })).result?.result?.value;

for (const scale of (process.argv[2] ?? '1,2,5').split(',')) {
  await send('Page.navigate', { url: `http://localhost:5173/?variant=A&scenario=map&scale=${scale}&autorun=1` });
  const t0 = Date.now();
  let md;
  while (!(md = await evaluate('window.__benchMarkdown')) && Date.now() - t0 < 300_000) await sleep(2000);
  console.log(`\n### Scale ${scale}× (${((Date.now() - t0) / 1000).toFixed(0)} s)\n`);
  console.log(md ?? 'TIMED OUT');
}
ws.close();
chrome.kill();
