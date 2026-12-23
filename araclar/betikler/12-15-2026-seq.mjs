// Videodan eşit aralıklı kareler alır (başsız Chrome). Kullanım: node seq.mjs <chrome> <profil> <video> <çıktı klasörü> <kare sayısı> <port>
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const [chromePath, profileDir, videoPath, outDir, countArg, portArg] = process.argv.slice(2);
const count = Number(countArg), port = Number(portArg);
mkdirSync(outDir, { recursive: true });
const chrome = spawn(chromePath, ['--headless=new', '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required', `--remote-debugging-port=${port}`, `--user-data-dir=${profileDir}`, 'about:blank']);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  let target;
  for (let i = 0; i < 40 && !target; i++) { await sleep(250); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {} }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pending = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) pending.get(m.id)(m.result); };
  const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;
  await send('Page.enable');
  await send('Page.navigate', { url: pathToFileURL(videoPath).href }); await sleep(2500);
  const info = JSON.parse(await ev(`(() => { const v = document.querySelector('video'); v.pause(); v.controls = false; v.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;object-fit:fill;background:#000'; return JSON.stringify({ w: v.videoWidth, h: v.videoHeight, d: v.duration }); })()`));
  await send('Emulation.setDeviceMetricsOverride', { width: info.w, height: info.h, deviceScaleFactor: 1, mobile: false });
  const last = info.d - 0.05;
  for (let i = 0; i < count; i++) {
    const t = (last * i) / (count - 1);
    await ev(`new Promise((res) => { const v = document.querySelector('video'); v.onseeked = () => requestAnimationFrame(() => requestAnimationFrame(() => res(1))); v.currentTime = ${t}; })`);
    await sleep(90);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(`${outDir}/${String(i).padStart(3, '0')}.png`, Buffer.from(shot.data, 'base64'));
  }
  console.log(JSON.stringify(info), 'kare', count);
} finally { chrome.kill(); }
