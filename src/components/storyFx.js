/**
 * Hikâye sahnesinin iki tuval efekti (ikisi de küçük bir ızgaraya çizilip büyütülür, o yüzden hafiftir):
 *  - createDust: kenarlardan ortaya kapanan piksel tozu. Sahne kesmesi tam kapalıyken yapılır.
 *  - createPixelate: alttaki sahneyi (tuval, video ya da resim) iri karelere böler; kareler küçüldükçe resim açılır.
 */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

// Kobalt tonları (açılış duvarının rengi) ve toz kenarındaki krem benek
const DUST = [
  [31, 95, 166],
  [42, 107, 179],
  [26, 84, 150],
  [36, 100, 172],
];
const SPARK = [255, 246, 226];

export function createDust(canvas) {
  const ctx = canvas.getContext('2d');
  let cols = 0;
  let rows = 0;
  let thr = null; // her hücrenin kapanma eşiği 0-1
  let shade = null;
  let img = null;
  let last = -1;

  const resize = (vw, vh) => {
    const cell = vw < 768 ? 4 : 5;
    cols = Math.ceil(vw / cell);
    rows = Math.ceil(vh / cell);
    canvas.width = cols;
    canvas.height = rows;
    thr = new Float32Array(cols * rows);
    shade = new Uint8Array(cols * rows);
    img = ctx.createImageData(cols, rows);
    // Sabit tohumlu gürültü: her yüklemede aynı desen
    let s = 20261223;
    const rnd = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < cols; x += 1) {
        const edge = Math.abs(x / (cols - 1) - 0.5) * 2; // 1 kenar, 0 orta
        // İri lekeler için alçak frekanslı dalga + ince toz için hücre gürültüsü
        const wave = 0.5 + 0.5 * Math.sin(y * 0.11 + Math.sin(x * 0.07) * 2.2);
        const i = y * cols + x;
        thr[i] = clamp((1 - edge) * 0.62 + wave * 0.1 + rnd() * 0.28);
        shade[i] = Math.floor(rnd() * DUST.length);
      }
    }
    last = -1;
  };

  /** c: 0 açık, 1 tamamen kapalı. */
  const draw = (c) => {
    if (!img) return;
    const k = Math.round(c * 400) / 400;
    if (k === last) return;
    last = k;
    const d = img.data;
    const cover = k * 1.08;
    for (let i = 0; i < thr.length; i += 1) {
      const o = i * 4;
      const diff = cover - thr[i];
      if (diff <= 0) {
        d[o + 3] = 0;
      } else {
        const col = diff < 0.035 && k < 0.98 ? SPARK : DUST[shade[i]];
        d[o] = col[0];
        d[o + 1] = col[1];
        d[o + 2] = col[2];
        d[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  };

  return { resize, draw };
}

export function createPixelate(canvas) {
  const ctx = canvas.getContext('2d');
  const buf = document.createElement('canvas');
  const bctx = buf.getContext('2d');
  let vw = 0;
  let vh = 0;

  const resize = (w, h) => {
    vw = w;
    vh = h;
    canvas.width = w;
    canvas.height = h;
  };

  /**
   * layers: [{ node, alpha }] alttan üste. cell: karenin ekrandaki kenarı (px).
   * Kaynağın ekrandaki yeri (kırpma, odak, ölçek) getBoundingClientRect ile aynen alınır.
   */
  const draw = (layers, cell) => {
    if (!vw) return false;
    const cols = Math.max(2, Math.ceil(vw / cell));
    const rows = Math.max(2, Math.ceil(vh / cell));
    if (buf.width !== cols || buf.height !== rows) {
      buf.width = cols;
      buf.height = rows;
    }
    const host = canvas.getBoundingClientRect();
    let drawn = false;
    bctx.globalAlpha = 1;
    bctx.clearRect(0, 0, cols, rows);
    layers.forEach(({ node, alpha }) => {
      if (!node || alpha <= 0.004) return;
      const ready = node.tagName === 'VIDEO' ? node.readyState >= 2 : node.tagName === 'IMG' ? node.complete && node.naturalWidth > 0 : node.width > 0;
      if (!ready) return;
      const r = node.getBoundingClientRect();
      if (!r.width || !r.height) return;
      bctx.globalAlpha = clamp(alpha);
      try {
        bctx.drawImage(node, (r.left - host.left) / cell, (r.top - host.top) / cell, r.width / cell, r.height / cell);
        drawn = true;
      } catch {
        /* kaynak henüz çizilemiyor */
      }
    });
    if (!drawn) return false;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, vw, vh);
    ctx.drawImage(buf, 0, 0, cols, rows, 0, 0, cols * cell, rows * cell);
    return true;
  };

  return { resize, draw };
}

// Pelerinin yeşilleri ve altın şeridi: yırtığın kenarından kopan toz bu renklerde
const CLOTH = [
  [22, 84, 62],
  [30, 104, 76],
  [16, 66, 50],
  [38, 118, 88],
];
const GOLD = [200, 156, 66];

/**
 * Kumaş yırtığı: bir karenin anlık görüntüsü ortadan dikey, dalgalı bir hat boyunca ikiye ayrılır ve iki yana açılır.
 * Yırtık üstten başlayıp aşağı iner; kenarı iri piksellere dağılır, aralığa kumaş renginde toz saçılır.
 * Tuval sabit 1280x720 tamponla çizilir (CSS ile büyütülür); görüntü şerit şerit kaydırılır.
 *   draw(t): t = 0 kapalı (görüntü bütün), t = 1 tamamen açık (boş).
 */
export function createTear(canvas, src, size = {}) {
  const ctx = canvas.getContext('2d');
  // Varsayılan masaüstü (yatay video karesi). Telefonda dikey kare dizisinin ölçüsü ve oranlı hücre verilir.
  const W = size.w || 1280;
  const H = size.h || 720;
  const CELL = size.cell || 8;
  const ROWS = H / CELL;
  canvas.width = W;
  canvas.height = H;
  const hash = (a, b) => {
    const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  // Yırtık hattı: iki yavaş dalga + satır başına küçük çentik. Çift sayıya yuvarlanır (kaynakta tam piksele denk gelsin).
  const edge = new Float32Array(ROWS);
  for (let j = 0; j < ROWS; j += 1) {
    const y = j * CELL;
    const x = W * (0.5 + 0.03 * Math.sin(y * 0.012 + 1.3) + 0.014 * Math.sin(y * 0.047 + 0.4)) + (hash(j, 7) - 0.5) * 14;
    edge[j] = Math.round(x / 2) * 2;
  }
  const img = new Image();
  let ok = false;
  let last = -1;
  img.decoding = 'async';
  img.onload = () => {
    ok = true;
    last = -1;
  };
  img.src = src;
  const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;

  const draw = (t) => {
    if (!ok) return false;
    const k = Math.round(t * 600) / 600;
    if (k === last) return true;
    last = k;
    const sx = img.naturalWidth / W;
    const sy = img.naturalHeight / H;
    ctx.clearRect(0, 0, W, H);
    for (let j = 0; j < ROWS; j += 1) {
      const y = j * CELL;
      const v = y / H;
      // Yırtık üstten aşağı ilerler: üst satırlar önce açılır
      const tl = clamp(k * 1.5 - v * 0.5);
      const e = tl * tl * (3 - 2 * tl);
      const off = Math.round(e * W * 0.64 * (1 + 0.05 * Math.sin(v * 7 + 1)));
      const ex = edge[j];
      if (ex - off > 0) ctx.drawImage(img, 0, y * sy, ex * sx, CELL * sy, -off, y, ex, CELL);
      if (ex + off < W) ctx.drawImage(img, ex * sx, y * sy, (W - ex) * sx, CELL * sy, ex + off, y, W - ex, CELL);
      if (off < 1) continue;
      const amt = clamp(off / (CELL * 5)); // yırtık açıldıkça kenar dağılır
      const life = Math.pow(Math.sin(Math.PI * tl), 0.7); // toz ortada en yoğun, sonda söner
      for (let side = -1; side <= 1; side += 2) {
        const fx = ex + side * off; // kumaşın bu yandaki kenarı
        // Kenardan içeri doğru kumaş pikselleri kopar
        for (let c = 0; c < 6; c += 1) {
          if (hash(j * 3 + side, c + 11) < amt * Math.pow(1 - c / 6, 1.3) * 0.85) {
            ctx.clearRect(side > 0 ? fx + c * CELL : fx - (c + 1) * CELL, y, CELL, CELL);
          }
        }
        // Aralığa saçılan toz: kenara yakın yoğun, ortaya doğru seyrek
        const reach = Math.min(18, Math.floor((off * 0.95) / CELL));
        for (let c = 0; c < reach; c += 1) {
          const h1 = hash(j * 5 + side * 2, c + 29);
          if (h1 < life * Math.pow(1 - c / 18, 2) * 0.62) {
            const h2 = hash(j + 31, c * 3 + side);
            ctx.fillStyle = h2 > 0.93 ? rgb(SPARK) : h2 > 0.84 ? rgb(GOLD) : rgb(CLOTH[Math.floor(h2 * 4.76) % 4]);
            ctx.fillRect(side > 0 ? fx - (c + 1) * CELL : fx + c * CELL, y, CELL, CELL);
          }
        }
      }
    }
    return true;
  };

  return { draw, ready: () => ok };
}

/**
 * Kül ve kıvılcım: karanlıkta yavaşça yukarı savrulan turuncu korlar ve gri kül pulları.
 * Parçacıkların konumu yalnızca zamandan hesaplanır (durum tutulmaz): kaydırma dursa da süzülürler.
 * draw(amount, t, fx, fy, focus): amount 0..1 yoğunluk, t saniye, (fx, fy) 0..1 odak (zarf), focus 0..1 odağa toplanma.
 */
export function createEmbers(canvas) {
  const ctx = canvas.getContext('2d');
  let W = 0;
  let H = 0;
  let dpr = 1;
  let parts = [];
  const rnd = (i, k) => {
    const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };

  const resize = (vw, vh, mobile) => {
    dpr = Math.min(1.5, window.devicePixelRatio || 1);
    W = vw;
    H = vh;
    canvas.width = Math.round(vw * dpr);
    canvas.height = Math.round(vh * dpr);
    const n = mobile ? 54 : 150;
    parts = [];
    for (let i = 0; i < n; i += 1) {
      const ash = rnd(i, 1) < 0.42;
      parts.push({
        ash,
        x: rnd(i, 2),
        y: rnd(i, 3),
        near: rnd(i, 4), // odağa ne kadar çekildiği
        speed: (ash ? 0.012 : 0.022) + rnd(i, 5) * (ash ? 0.018 : 0.04), // ekran/sn
        size: ash ? 1.6 + rnd(i, 6) * 2.6 : 0.9 + rnd(i, 6) * 1.9,
        sway: 0.012 + rnd(i, 7) * 0.03,
        freq: 0.25 + rnd(i, 8) * 0.6,
        phase: rnd(i, 9) * 6.283,
        rank: rnd(i, 10), // yoğunluk arttıkça sırayla belirir
      });
    }
  };

  const draw = (amount, t, fx = 0.5, fy = 0.5, focus = 0) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (amount <= 0.001 || !W) return;
    for (let i = 0; i < parts.length; i += 1) {
      const q = parts[i];
      const show = clamp((amount - q.rank * 0.85) / 0.15);
      if (show <= 0) continue;
      // Dikeyde sarmal: alttan girer, üstten çıkar; kenarlarda söner
      const yy = (((q.y - t * q.speed) % 1) + 1) % 1;
      const edge = Math.min(1, yy * 6, (1 - yy) * 5);
      const pull = focus * q.near * 0.75;
      const bx = q.x + (fx + (q.x - 0.5) * 0.55 - q.x) * pull;
      const by = yy + (fy + (yy - 0.5) * 0.7 - yy) * pull * 0.6;
      const x = (bx + Math.sin(t * q.freq + q.phase) * q.sway + Math.sin(t * 0.13 + q.phase * 2) * 0.01) * W;
      const y = by * H;
      if (q.ash) {
        const a = 0.2 * show * edge;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(t * q.freq * 0.8 + q.phase);
        ctx.fillStyle = `rgba(168, 166, 170, ${a.toFixed(3)})`;
        ctx.fillRect(-q.size, -q.size * 0.35, q.size * 2, q.size * 0.7);
        ctx.restore();
      } else {
        const flick = 0.55 + 0.45 * Math.sin(t * (2 + q.freq * 4) + q.phase * 3);
        const a = show * edge * flick;
        ctx.fillStyle = `rgba(255, 128, 48, ${(a * 0.16).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, q.size * 3.2, 0, 6.283);
        ctx.fill();
        ctx.fillStyle = `rgba(255, 186, 110, ${(a * 0.9).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, q.size, 0, 6.283);
        ctx.fill();
      }
    }
  };

  return { resize, draw };
}
