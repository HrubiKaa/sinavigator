// Browser check of the built app in a clean headless Chrome at phone size, with a simulated GPS.
// Usage: node scripts/e2e.mjs [--url https://...] [--shots folder]
// Without --url it serves the local build, and switches the server off for the offline check.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const root = fileURLToPath(new URL('..', import.meta.url));
const live = arg('--url');
const url = live ?? 'http://localhost:4175/sinavigator/';
const shots = arg('--shots') ?? mkdtempSync(join(tmpdir(), 'sinavigator-shots-'));
mkdirSync(shots, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROME = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail === '' ? '' : ` (${detail})`}`); };
const server = live ? null : spawn(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'preview', '--port', '4175', '--strictPort'], { cwd: root, stdio: 'ignore' });
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=9333', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'sinavigator-chrome-'))}`, '--no-first-run', '--no-default-browser-check', '--use-mock-keychain', 'about:blank'], { stdio: 'ignore' });
const stop = (code) => { server?.kill(); chrome.kill(); process.exit(code); };
setTimeout(() => { console.log('FAIL time limit reached'); stop(2); }, 85_000).unref();

let target;
for (let i = 0; i < 60 && !target; i++) { await sleep(200); try { target = (await (await fetch('http://127.0.0.1:9333/json')).json()).find((t) => t.type === 'page'); } catch {} }
let up = false;
for (let i = 0; i < 40 && !up; i++) { try { up = (await fetch(url)).ok; } catch {} if (!up) await sleep(250); }
if (!target || !up) { console.log('FAIL Chrome or the page is not reachable'); stop(3); }

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const pending = new Map();
let problems = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); }
  else if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') problems.push(`${m.params.entry.text} ${m.params.entry.url ?? ''}`);
  else if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) problems.push(m.params.args.map((a) => a.description ?? a.value).join(' '));
};
export const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const js = async (expression) => { const r = await send('Runtime.evaluate', { expression: `(async()=>(${expression}))()`, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result.result.value; };
const until = async (expression, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { try { if (await js(expression)) return true; } catch {} await sleep(150); } return false; };
const shot = async (name) => writeFileSync(join(shots, `${name}.png`), Buffer.from((await send('Page.captureScreenshot')).result.data, 'base64'));
const click = (text) => js(`(()=>{const b=[...document.querySelectorAll('button')].filter(b=>b.offsetParent!==null||b.closest('dialog[open]')||b.closest('.banner')).find(b=>b.textContent.trim()===${JSON.stringify(text)});if(!b)throw new Error('no button '+${JSON.stringify(text)});b.click();return true})()`);
const text = (selector) => js(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? ''`);
const gps = (longitude, latitude, extra = {}) => send('Emulation.setGeolocationOverride', { longitude, latitude, accuracy: 5, altitude: 1500, altitudeAccuracy: 5, speed: 10, ...extra });
const open = async () => { await until(`document.documentElement.dataset.map === 'ready'`, 12_000); if (await js(`document.querySelector('#safety').open`)) await click('I understand'); };
const rendered = (layer) => js(`new Set(sinavigator.map.queryRenderedFeatures({layers:['${layer}']}).map(f=>f.properties.id)).size`);

for (const d of ['Page', 'Runtime', 'Log', 'Network']) await send(`${d}.enable`);
await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
await send('Browser.grantPermissions', { origin: new URL(url).origin, permissions: ['geolocation'] });
await gps(13.72, 47.37);

const ctx = { send, js, until, shot, click, text, gps, open, rendered, check, sleep, url };
await send('Page.navigate', { url });
await until(`document.querySelector('#safety')?.open`);
await shot('01-start');
check('safety warning is shown first', await js(`document.querySelector('#safety').open`));

const { default: steps } = await import('./e2e-steps.mjs');
for (const [name, step] of steps) {
  try { await step(ctx); } catch (e) { check(name, false, e.message); await shot(`error-${name.replace(/\W+/g, '-')}`); }
}

if (server) { server.kill(); await sleep(400); } else await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
const online = [...new Set(problems)];
problems = [];
await send('Page.reload');
await sleep(500);
await open();
await sleep(1500);
check('offline: slopes are drawn', (await rendered('pistes')) > 150, await rendered('pistes'));
check('offline: lifts are drawn', (await rendered('lifts')) > 30, await rendered('lifts'));
await shot('99-offline');
check('no errors in the console while online', online.length === 0, online.join(' | ').slice(0, 600));
check('no errors in the console while offline', problems.length === 0, [...new Set(problems)].join(' | ').slice(0, 600));
console.log(`screenshots: ${shots}`);
console.log(failed ? `${failed} FAILED` : 'ALL OK');
await send('Browser.close');
stop(failed ? 1 : 0);
