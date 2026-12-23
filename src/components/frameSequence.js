/**
 * Kaydırmaya bağlı film: bir videodan alınmış kare dizisini <canvas>'a çizer.
 * İleri kaydırınca ileri, geri kaydırınca geri oynar. Karelerin hepsi
 * yüklenene kadar hazır sayılmaz; o zamana kadar sahne tablolarla çalışır.
 *
 *   base  : karelerin klasörü (000.webp, 001.webp, ...)
 *   count : kare sayısı
 *   draw(t): t = 0-1 arası konum
 */
export function createFrameSequence({ base, count, canvas, onReady }) {
  const images = new Array(count);
  const context = canvas.getContext('2d');
  let loaded = 0;
  let started = false;
  let ready = false;
  let dead = false;
  let current = -1;

  const draw = (t) => {
    if (!ready || dead) return;
    const index = Math.max(0, Math.min(count - 1, Math.round(t * (count - 1))));
    if (index === current) return;
    current = index;
    context.clearRect(0, 0, canvas.width, canvas.height); // şeffaf kareler üst üste birikmesin
    context.drawImage(images[index], 0, 0, canvas.width, canvas.height);
  };

  const load = () => {
    if (started || dead) return;
    started = true;
    for (let i = 0; i < count; i++) {
      const image = new Image();
      image.decoding = 'async';
      image.onload = () => {
        loaded += 1;
        if (loaded !== count || dead) return;
        canvas.width = images[0].naturalWidth;
        canvas.height = images[0].naturalHeight;
        ready = true;
        onReady?.();
      };
      // Tek bir kare bile gelmezse film hiç açılmaz; sahne tablolarla kalır.
      image.onerror = () => {
        dead = true;
      };
      image.src = `${base}/${String(i).padStart(3, '0')}.webp`;
      images[i] = image;
    }
  };

  const destroy = () => {
    dead = true;
    images.forEach((image) => {
      if (image) image.onload = image.onerror = null;
    });
  };

  return { load, draw, destroy, isReady: () => ready };
}

/**
 * Uzun, kesintisiz film: yüzlerce kare, kaydırma konumuna yakın olandan başlayarak
 * sırayla yüklenir (hepsini beklemez). Kareler arası geçişte iki kare harmanlanır;
 * böylece saniyede 8 kare bile akıcı görünür. Henüz gelmemiş kare yerine en yakın
 * yüklü kare gösterilir.
 *
 *   base  : karelerin klasörü (000.webp, 001.webp, ...)
 *   count : kare sayısı
 *   draw(t): t = 0-1 arası konum
 */
/**
 * joins: yeni bir klibin başladığı kare numaraları. Bu karelerin çevresinde (joinSpan kare)
 * giden klip son karesinde, gelen klip ilk karesinde bekleyip birbirine yumuşakça karışır.
 */
const JOIN_PUSH = 0.075;

/**
 * keep > 0 (telefon): bellek penceresi. Yalnızca konumun ilerisindeki lookahead ve gerisindeki lookback kare indirilir;
 * konumdan keep kareden uzaktaki kareler bırakılır (geri gelinirse tarayıcı önbelleğinden yeniden gelir).
 */
export function createWorldFilm({ base, count, canvas, onFirst, lookahead = 90, lookback = 0, keep = 0, parallel = 6, joins = [], joinSpan = 4 }) {
  const context = canvas.getContext('2d');
  const images = new Array(count).fill(null);
  const state = new Uint8Array(count); // 0 yok, 1 iniyor, 2 hazır
  let target = 0;
  let inflight = 0;
  let started = false;
  let dead = false;
  let sized = false;
  let lastKey = '';
  let lastT = 0;
  let dir = 1; // kaydırma yönü: bellek penceresinde (keep) öncelik bu yöndeki karelerdedir

  const nearest = (i) => {
    for (let d = 0; d < count; d++) {
      if (i - d >= 0 && state[i - d] === 2) return i - d;
      if (i + d < count && state[i + d] === 2) return i + d;
    }
    return -1;
  };

  const redraw = () => {
    if (!sized || dead) return;
    const pos = Math.max(0, Math.min(1, lastT)) * (count - 1);
    const i0 = Math.floor(pos);
    const i1 = Math.min(count - 1, i0 + 1);
    const frac = Math.round((pos - i0) * 8) / 8; // 1/8'lik adımlarla çiz: her kaydırma olayında yeniden çizme

    // Klip birleşimi: çapraz geçiş
    const J = joins.find((j) => pos > j - joinSpan && pos < j + joinSpan);
    if (J !== undefined) {
      const raw = (pos - (J - joinSpan)) / (2 * joinSpan);
      const u = Math.round(raw * raw * (3 - 2 * raw) * 8) / 8;
      const under = nearest(pos < J ? i0 : J - 1);
      const over = nearest(pos >= J ? i0 : J);
      if (under < 0 || over < 0) return;
      const jkey = `j${under}|${over}|${u}`;
      if (jkey === lastKey) return;
      lastKey = jkey;
      // İçinden geçme: giden kare yaklaşır, gelen kare yakından gelip oturur; ikisi ışıkta karışır
      const W = canvas.width;
      const H = canvas.height;
      const drawScaled = (img, s) => {
        const w = W * s;
        const h = H * s;
        context.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
      };
      context.globalAlpha = 1;
      drawScaled(images[under], 1 + JOIN_PUSH * u);
      // Gelen kare ilk yarıda yavaş, ikinci yarıda hızlı biner: çift görüntü anı kısalır
      const o = Math.max(0, Math.min(1, (u - 0.15) / 0.7));
      context.globalAlpha = o * o * (3 - 2 * o);
      drawScaled(images[over], 1 + JOIN_PUSH * (1 - u));
      context.globalAlpha = 1;
      return;
    }
    // İki kareyi üst üste karıştırma: kamera hızlı hareket ettiği için karışım çift görüntü ve bulanıklık yapıyordu. En yakın tek kare çizilir, net kalır.
    const near = pos - i0 >= 0.5 && state[i1] === 2 ? i1 : i0;
    const b = -1;
    const a = nearest(near);
    if (a < 0) return;
    const key = `${a}`; // aynı kare yeniden çizilmez
    if (key === lastKey) return;
    lastKey = key;
    context.globalAlpha = 1;
    context.drawImage(images[a], 0, 0, canvas.width, canvas.height);
    if (b >= 0) {
      context.globalAlpha = frac;
      context.drawImage(images[b], 0, 0, canvas.width, canvas.height);
      context.globalAlpha = 1;
    }
  };

  const next = () => {
    // Önce konumun ilerisi (lookahead kare), sonra geri kalanı, en sonda gerisi
    if (keep > 0 && dir < 0) {
      // Geriye kaydırılıyor: önce gerideki kareler (lookahead kadar), sonra ilerideki birkaç kare
      for (let d = 0; d < lookahead; d++) if (target - d >= 0 && state[target - d] === 0) return target - d;
      for (let d = 1; d <= lookback; d++) if (target + d < count && state[target + d] === 0) return target + d;
      return -1;
    }
    for (let d = 0; d < lookahead; d++) if (target + d < count && state[target + d] === 0) return target + d;
    if (keep > 0) {
      for (let d = 1; d <= lookback; d++) if (target - d >= 0 && state[target - d] === 0) return target - d;
      return -1;
    }
    for (let d = lookahead; d < count; d++) if (target + d < count && state[target + d] === 0) return target + d;
    for (let d = 1; d < count; d++) if (target - d >= 0 && state[target - d] === 0) return target - d;
    return -1;
  };

  const pump = () => {
    if (dead) return;
    while (inflight < parallel) {
      const i = next();
      if (i < 0) return;
      state[i] = 1;
      inflight += 1;
      const image = new Image();
      image.decoding = 'async';
      const done = () => {
        if (dead) return;
        inflight -= 1;
        if (keep > 0 && Math.abs(i - target) > keep) {
          state[i] = 0; // gelene kadar konum uzaklaştı: tutma
          pump();
          return;
        }
        images[i] = image;
        state[i] = 2;
        if (!sized) {
          sized = true;
          canvas.width = image.naturalWidth;
          canvas.height = image.naturalHeight;
          onFirst?.();
        }
        redraw();
        pump();
      };
      // Çizmeden önce çöz: ilk çizimde takılma olmaz.
      image.onload = () => (image.decode ? image.decode().then(done, done) : done());
      image.onerror = () => {
        // Bir kare gelmezse tüm film ölmez: o kare atlanır, komşusu gösterilir.
        inflight -= 1;
        state[i] = 3;
        pump();
      };
      image.src = `${base}/${String(i).padStart(3, '0')}.webp`;
    }
  };

  // Bellek penceresi: konumdan uzak kareleri bırak (birleşim kareleri hariç: geçiş onları hep ister).
  const evict = () => {
    for (let i = 0; i < count; i++) {
      if (state[i] !== 2 || Math.abs(i - target) <= keep) continue;
      if (joins.some((j) => i === j || i === j - 1)) continue;
      images[i] = null;
      state[i] = 0;
    }
  };

  const draw = (t) => {
    lastT = t;
    const prev = target;
    target = Math.max(0, Math.min(count - 1, Math.round(t * (count - 1))));
    if (target !== prev) dir = target > prev ? 1 : -1;
    if (started && target !== prev) {
      if (keep > 0) evict();
      pump();
    }
    redraw();
  };

  const load = () => {
    if (started || dead) return;
    started = true;
    pump();
  };

  const destroy = () => {
    dead = true;
    images.forEach((image) => {
      if (image) image.onload = image.onerror = null;
    });
  };

  /** Birleşimdeki ışık sızıntısının gücü 0-1 (Story bir katmanla gösterir). */
  const glow = () => {
    const pos = Math.max(0, Math.min(1, lastT)) * (count - 1);
    const J = joins.find((j) => pos > j - joinSpan && pos < j + joinSpan);
    if (J === undefined) return 0;
    const raw = (pos - (J - joinSpan)) / (2 * joinSpan);
    return Math.pow(Math.sin(Math.PI * raw), 1.4);
  };

  return { load, draw, destroy, glow, isReady: () => sized };
}
