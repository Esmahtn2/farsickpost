// Sayfa yüklenirken ilk saniyeleri kare kare kaydeder.
// Kullanım: node 12-23-2026-yukleme-kayit.mjs <port> <genişlik> <yükseklik> <mobil 0|1> <önek> <url> [yenilemeden önce kaydırma (ekran)]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const [port, W, H, MOB, PREFIX, URL_, SCROLL] = process.argv.slice(2);
const D = new URL('.', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const ch = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + D + 'prof' + port, '--no-first-run', 'about:blank']);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let tabs;
for (let i = 0; i < 40; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (tabs.find((t) => t.type === 'page')) break; } catch {} await sleep(300); }
const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = {}; let rec = false; let t0 = 0; let n = 0; const out = [];
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend[m.id]) { pend[m.id](m); delete pend[m.id]; }
  else if (m.method === 'Page.screencastFrame') { send('Page.screencastFrameAck', { sessionId: m.params.sessionId }); if (rec) { const ms = Math.round(Date.now() - t0); const f = `${PREFIX}-${String(n++).padStart(3, '0')}-${ms}ms.jpg`; fs.writeFileSync(D + f, Buffer.from(m.params.data, 'base64')); out.push(f); } } };
for (const d of ['Runtime', 'Network', 'Page']) await send(d + '.enable');
await send('Emulation.setDeviceMetricsOverride', { width: +W, height: +H, deviceScaleFactor: 1, mobile: MOB === '1' });
if (MOB === '1') await send('Emulation.setTouchEmulationEnabled', { enabled: true });
// İlk ziyaret: önbelleği doldur (kullanıcı "yenileyince" diyor, yani önbellek dolu)
await send('Page.navigate', { url: URL_ }); await sleep(9000);
if (SCROLL) { await send('Runtime.evaluate', { expression: `window.scrollTo(0,${SCROLL}*innerHeight)` }); await sleep(1500); }
await send('Page.startScreencast', { format: 'jpeg', quality: 60, everyNthFrame: 1 });
rec = true; t0 = Date.now();
await send('Page.reload', {});
await sleep(5000);
rec = false; await send('Page.stopScreencast');
console.log(out.length + ' kare'); console.log(out.join('\n'));
ws.close(); ch.kill(); process.exit(0);
