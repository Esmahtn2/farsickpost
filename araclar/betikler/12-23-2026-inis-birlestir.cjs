// Tuvalle uzatılmış turları tek uzun görselde birleştirir.
// Her tur 1512x2688; tur k'nin üst 806 pikseli tur k-1'in alt 806 pikselinin kopyasıdır.
// Kullanım: node 12-23-2026-inis-birlestir.cjs <çıktı.jpg> <üst kare (video son karesi)> <tur1> <tur2> ...
const sharp = require('sharp');
const [out, topFrame, ...rounds] = process.argv.slice(2);
const W = 1512, H = 2688, OV = 806, B = 260; // B: eritme bandı (bindirmenin alt kısmı)
const smooth = (t) => t * t * (3 - 2 * t);
(async () => {
  const total = H + (rounds.length - 1) * (H - OV);
  const buf = Buffer.alloc(W * total * 3);
  const raw = async (p) => {
    const { data, info } = await sharp(p).resize(W, H, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    if (info.channels !== 3) throw new Error('kanal');
    return data;
  };
  let y0 = 0;
  for (let k = 0; k < rounds.length; k++) {
    const d = await raw(rounds[k]);
    for (let y = 0; y < H; y++) {
      const gy = y0 + y;
      // k > 0: üst bindirmede (0..OV) önceki tur zaten yazıldı; son B pikselde yeni tura eritilir.
      let a = 1;
      if (k > 0) {
        if (y < OV - B) continue;
        if (y < OV) a = smooth((y - (OV - B)) / B);
      }
      for (let x = 0; x < W; x++) {
        const si = (y * W + x) * 3, di = (gy * W + x) * 3;
        if (a >= 1) { buf[di] = d[si]; buf[di + 1] = d[si + 1]; buf[di + 2] = d[si + 2]; }
        else { for (let c = 0; c < 3; c++) buf[di + c] = Math.round(buf[di + c] * (1 - a) + d[si + c] * a); }
      }
    }
    y0 += H - OV;
  }
  // En üste videonun gerçek son karesi: alt 140 pikselde tur 1'e erir.
  const tm = await sharp(topFrame).resize({ width: W }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const th = tm.info.height, TB = 140;
  for (let y = 0; y < th; y++) {
    const a = y < th - TB ? 1 : 1 - smooth((y - (th - TB)) / TB);
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      for (let c = 0; c < 3; c++) buf[i + c] = Math.round(buf[i + c] * (1 - a) + tm.data[i + c] * a);
    }
  }
  await sharp(buf, { raw: { width: W, height: total, channels: 3 } }).jpeg({ quality: 88, mozjpeg: true }).toFile(out);
  console.log(out, W + 'x' + total);
})();
