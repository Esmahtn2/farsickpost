// Uzatma tuvali: 1512x2688 beyaz tuvalin üstüne bir görselin alt dilimini (ya da tamamını) koyar.
// Kullanım: node 12-23-2026-tuval-yap.cjs <girdi> <çıktı> <alınacak alt pay 0..1 (1 = tamamı)>
const sharp = require('sharp');
const [inp, out, fracArg] = process.argv.slice(2);
(async () => {
  const W = 1512, H = 2688, frac = Number(fracArg || 0.3);
  const m = await sharp(inp).metadata();
  const sh = Math.round(m.height * frac);
  const slice = await sharp(inp).extract({ left: 0, top: m.height - sh, width: m.width, height: sh }).resize({ width: W }).toBuffer();
  const sm = await sharp(slice).metadata();
  await sharp({ create: { width: W, height: H, channels: 3, background: '#ffffff' } }).composite([{ input: slice, left: 0, top: 0 }]).png().toFile(out);
  console.log(out, 'üst dilim', sm.width + 'x' + sm.height, '=', ((sm.height / H) * 100).toFixed(0) + '%');
})();
