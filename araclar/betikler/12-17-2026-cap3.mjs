// Kullanım: node cap3.mjs <port> <genişlik> <yükseklik> <mobil 0|1> <önek> <konumlar virgülle>
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const [port, W, H, MOB, PREFIX, POS] = process.argv.slice(2);
const D = new URL('.', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const ch = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + D + 'prof' + port, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let tabs;
for (let i = 0; i < 40; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (tabs.find((t) => t.type === 'page')) break; } catch {} await sleep(300); }
const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = {}; const logs = [];
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend[m.id]) { pend[m.id](m); delete pend[m.id]; } else if (m.method === 'Runtime.exceptionThrown') logs.push('EXC ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text)); else if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) logs.push('HTTP ' + m.params.response.status + ' ' + m.params.response.url); };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
for (const d of ['Runtime', 'Network', 'Page']) await send(d + '.enable');
await send('Emulation.setDeviceMetricsOverride', { width: +W, height: +H, deviceScaleFactor: 1, mobile: MOB === '1' });
if (MOB === '1') await send('Emulation.setTouchEmulationEnabled', { enabled: true });
await send('Page.navigate', { url: 'http://localhost:5173/' });
await sleep(+(process.env.WAIT || 9000));
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true })).result.result.value;
for (const p of POS.split(',')) {
  await ev(`window.scrollTo(0,${p} * innerHeight)`); await sleep(1000);
  const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 62 });
  fs.writeFileSync(D + `12-17-2026-${PREFIX}-${p.replace('.', '_')}.jpg`, Buffer.from(s.result.data, 'base64'));
}
console.log('taşma', await ev('document.documentElement.scrollWidth + "/" + innerWidth'));
console.log([...new Set(logs)].join('\n') || 'hata yok');
ws.close(); ch.kill(); process.exit(0);
