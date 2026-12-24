// world8 (bilgisayar) kare planı: masaüstü klip listesiyle aynı zaman çizgisi, doğrusal. Çıktı: her klip için "ilk kare|zamanlar" satırı ve JSON.
const clips = [
  { ad: 'acilis', src: 'acilis-pelerin-zarf.mp4', dur: 2.55 },
  { ad: 'iris', src: 'mermer-1-iris.mp4', dur: 5.0 },
  { ad: 'yolcu', src: 'mermer-2-yolcu.mp4', dur: 4.03 },
  { ad: 'yazici', src: 'mermer-3-yazici.mp4', dur: 6.03 },
  { ad: 'at', src: 'mermer-4-at.mp4', dur: 8.04 },
];
const N = 513;
const total = clips.reduce((a, c) => a + c.dur, 0);
const dt = total / (N - 1);
let start = 0;
const out = [];
for (const c of clips) {
  const end = start + c.dur;
  const idx = [];
  for (let k = 0; k < N; k++) { const tau = k * dt; if (tau >= start - 1e-9 && (tau < end - 1e-9 || (c === clips[clips.length - 1] && tau <= end + 1e-9))) idx.push(k); }
  out.push({ klip: c.ad, src: c.src, ilk: idx[0], son: idx[idx.length - 1], zamanlar: idx.map((k) => +(k * dt - start).toFixed(4)) });
  start = end;
}
if (process.argv[2] === 'json') console.log(JSON.stringify({ count: N, fps: +(1 / dt).toFixed(2), w: 1600, h: 900, klipler: out.map(({ klip, ilk, son }) => ({ klip, ilk, son })) }));
else for (const o of out) console.log([o.src, o.ilk, o.zamanlar.join(',')].join('|'));
