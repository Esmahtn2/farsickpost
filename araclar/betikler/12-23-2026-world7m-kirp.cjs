// world7 ham 1080p karelerinden telefon için DİKEY (660x1080) kare dizisi. Odak (MOBILE_FOCUS.world) kareye gömülür.
const sharp = require('sharp'), fs = require('fs'), path = require('path');
const [src, out] = process.argv.slice(2);
const KF = [[0, 0.66], [0.075, 0.6], [0.103, 0.52], [0.15, 0.52], [0.185, 0.6], [0.225, 0.62], [0.26, 0.5], [0.3, 0.55], [0.37, 0.52], [0.44, 0.5], [0.52, 0.42], [0.59, 0.5], [0.74, 0.5], [0.777, 0.6], [0.85, 0.53], [0.92, 0.5], [1, 0.5]];
const ease = (t) => t * t * (3 - 2 * t);
const focus = (t) => { for (let i = 0; i < KF.length; i++) if (t <= KF[i][0]) { if (!i) return KF[0][1]; const [t0, f0] = KF[i - 1], [t1, f1] = KF[i]; return f0 + (f1 - f0) * ease((t - t0) / (t1 - t0)); } return KF[KF.length - 1][1]; };
const W = 660, H = 1080, SW = 1920;
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const files = fs.readdirSync(src).filter((f) => f.endsWith('.png')).sort();
  let total = 0;
  for (let i = 0; i < files.length; i++) {
    const fx = focus(i / (files.length - 1));
    const left = Math.max(0, Math.min(SW - W, Math.round(fx * SW - W / 2)));
    const b = await sharp(path.join(src, files[i])).extract({ left, top: 0, width: W, height: H }).webp({ quality: 80, effort: 5 }).toBuffer();
    fs.writeFileSync(path.join(out, files[i].replace('.png', '.webp')), b);
    total += b.length;
  }
  console.log(files.length, 'kare', (total / 1048576).toFixed(2), 'MB');
})();
