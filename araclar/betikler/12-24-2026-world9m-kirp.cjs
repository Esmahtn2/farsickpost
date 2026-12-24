// world9m: telefon kareleri (660x1080). world7m ile aynı, ancak geniş konuların sığmadığı iki bölümde kamera geri çekilir:
// Iris geniş planı ve yazıcının mum ışığındaki geniş planı. Uzaklaşınca üstte ve altta kalan boşluk, karenin kenar satırları
// uzatılıp karartılarak doldurulur (iki sahnenin de zemini koyu). Kullanım: node 12-24-2026-world9m-kirp.cjs <1080p png klasörü> <world7m> <çıktı> [sharp yolu]
const [src, old, out, sharpPath] = process.argv.slice(2);
const sharp = require(sharpPath || 'sharp'), fs = require('fs'), path = require('path');
const kf = fs.readFileSync(path.join(__dirname, '12-23-2026-world7m-kirp.cjs'), 'utf8').match(/const KF = (\[\[.*?\]\]);/)[1];
const KF = JSON.parse(kf);
const ease = (t) => t * t * (3 - 2 * t);
const focus = (t) => { for (let i = 0; i < KF.length; i++) if (t <= KF[i][0]) { if (!i) return KF[0][1]; const [t0, f0] = KF[i - 1], [t1, f1] = KF[i]; return f0 + (f1 - f0) * ease((t - t0) / (t1 - t0)); } return KF[KF.length - 1][1]; };
// [kare, uzaklaşma katsayısı, dikey yerleşim]: arası yumuşak geçer. 29: Iris'in ilk karesi (perdenin altında sert kesme).
const ZOOM = [[28, 1, 0.5], [29, 1.6, 0.5], [41, 1.6, 0.5], [50, 1, 0.5], [133, 1, 0.45], [140, 1.62, 0.45], [150, 1.62, 0.45], [161, 1, 0.45]];
const zoomAt = (i) => { for (let k = 1; k < ZOOM.length; k++) if (i <= ZOOM[k][0]) { const [a, za, va] = ZOOM[k - 1], [b, zb, vb] = ZOOM[k]; if (i < a) return [1, 0.5]; const u = b - a <= 1 ? 1 : ease((i - a) / (b - a)); return [za + (zb - za) * u, va + (vb - va) * u]; } return [1, 0.5]; };
const W = 660, H = 1080, SW = 1920;
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const files = fs.readdirSync(src).filter((f) => f.endsWith('.png')).sort();
  let changed = 0;
  const one = async (i) => {
    const name = files[i].replace('.png', '.webp');
    const [z, vy] = zoomAt(i);
    if (z < 1.004) return fs.copyFileSync(path.join(old, name), path.join(out, name));
    changed += 1;
    const cw = Math.min(SW, Math.round(W * z));
    const fx = focus(i / (files.length - 1));
    const left = Math.max(0, Math.min(SW - cw, Math.round(fx * SW - cw / 2)));
    const ih = Math.round((W * H) / cw);
    const img = await sharp(path.join(src, files[i])).extract({ left, top: 0, width: cw, height: H }).resize(W, ih).png().toBuffer();
    const top = Math.round((H - ih) * vy), bot = H - ih - top;
    const shade = (h, up) => Buffer.from(`<svg width="${W}" height="${h}" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g" x1="0" y1="${up ? 1 : 0}" x2="0" y2="${up ? 0 : 1}"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.8"/></linearGradient></defs><rect width="${W}" height="${h}" fill="url(#g)"/></svg>`);
    const fill = async (y, h, up) => sharp(img).extract({ left: 0, top: y, width: W, height: 8 }).resize(W, h, { fit: 'fill' }).blur(14).composite([{ input: shade(h, up) }]).png().toBuffer();
    const parts = [{ input: img, left: 0, top }];
    if (top > 0) parts.push({ input: await fill(0, top, true), left: 0, top: 0 });
    if (bot > 0) parts.push({ input: await fill(ih - 8, bot, false), left: 0, top: top + ih });
    // Dikiş yeri görünmesin: birleşim çizgilerinin üstüne ince bir yumuşatma şeridi
    await sharp({ create: { width: W, height: H, channels: 3, background: '#000' } }).composite(parts).webp({ quality: 80, effort: 5 }).toFile(path.join(out, name));
  };
  let next = 0;
  await Promise.all([0, 1, 2, 3].map(async () => { while (next < files.length) await one(next++); }));
  console.log(files.length, 'kare,', changed, 'yeniden kırpıldı');
})();
