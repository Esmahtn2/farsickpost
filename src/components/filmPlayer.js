/**
 * Kaydırmaya bağlı film oynatıcısı (bilgisayar ve telefon).
 *
 * İki bellek katmanı vardır:
 *   1. İnen dosyalar (blob, küçük): hepsi tutulur. Önce seyrek kareler (her STEPS[0]. kare), sonra araları iner;
 *      hızlı kaydırınca boşluk yerine yakındaki kare hazırdır.
 *   2. Çözülmüş kareler (ImageBitmap, büyük): yalnızca konumun çevresindekiler tutulur. Çözme işi ana iş parçacığının
 *      dışında yapılır; çizim yalnızca hazır bitmap'i kopyalar, bu yüzden ileri ve geri kaydırma aynı akıcılıktadır.
 *
 *   base  : karelerin klasörü (000.webp, 001.webp, ...)
 *   ahead / behind : kaydırma yönünde ve ters yönde çözülmüş tutulan kare sayısı
 *   draw(t): t = 0-1 arası konum
 */
const STEPS = [8, 4, 2, 1];

export function createFilmPlayer({ base, count, canvas, onFirst, onError, ahead = 18, behind = 8, downloads = 8, decodes = 3 }) {
  const context = canvas.getContext('2d', { alpha: false });
  const blobs = new Array(count).fill(null);
  const fetching = new Set();
  const tries = new Uint8Array(count);
  const bitmaps = new Map();
  const decoding = new Set();
  const abort = new AbortController();
  let target = 0;
  let dir = 1;
  let shown = -1;
  let started = false;
  let dead = false;
  let failed = 0;

  const inWindow = (i) => {
    const d = (i - target) * dir;
    return d <= ahead + 2 && d >= -(behind + 2);
  };

  const paint = () => {
    if (dead || !bitmaps.size) return;
    let best = -1;
    let gap = Infinity;
    for (const i of bitmaps.keys()) {
      const d = Math.abs(i - target);
      if (d < gap) {
        gap = d;
        best = i;
      }
    }
    if (best === shown) return;
    const bitmap = bitmaps.get(best);
    const first = shown < 0;
    if (first) {
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
    }
    context.drawImage(bitmap, 0, 0);
    shown = best;
    if (first) onFirst?.();
  };

  /** Çözülecek sıradaki kare: önce hedef, sonra gidiş yönü, en son geride kalanlar. */
  const nextDecode = () => {
    const free = (i) => i >= 0 && i < count && blobs[i] && !bitmaps.has(i) && !decoding.has(i);
    for (let d = 0; d <= ahead; d++) if (free(target + d * dir)) return target + d * dir;
    for (let d = 1; d <= behind; d++) if (free(target - d * dir)) return target - d * dir;
    // Pencerede hiç kare yoksa (uzak atlama) inmiş en yakın kareyi göster
    if (![...bitmaps.keys(), ...decoding].some(inWindow)) {
      for (let d = 1; d < count; d++) {
        if (free(target + d)) return target + d;
        if (free(target - d)) return target - d;
      }
    }
    return -1;
  };

  const decode = () => {
    while (!dead && decoding.size < decodes) {
      const i = nextDecode();
      if (i < 0) return;
      decoding.add(i);
      createImageBitmap(blobs[i]).then(
        (bitmap) => {
          decoding.delete(i);
          if (dead) return bitmap.close();
          bitmaps.set(i, bitmap);
          paint();
          evict();
          decode();
          return undefined;
        },
        () => {
          decoding.delete(i);
          blobs[i] = null; // bozuk dosya: bir kez daha indirilir
          download();
        },
      );
    }
  };

  /** Pencereden çıkan çözülmüş kareleri bırak; ekrandaki kare hep kalır. */
  const evict = () => {
    for (const [i, bitmap] of bitmaps) {
      if (i === shown || inWindow(i)) continue;
      bitmap.close();
      bitmaps.delete(i);
    }
  };

  /** İndirilecek sıradaki kare: yakın çevre seyrekten sıkıya, sonra filmin geri kalanı seyrekten sıkıya. */
  const nextDownload = () => {
    const free = (i) => i >= 0 && i < count && !blobs[i] && !fetching.has(i) && tries[i] < 3;
    if (free(target)) return target;
    const near = ahead * 3;
    for (const step of STEPS) {
      const from = Math.round(target / step) * step;
      for (let d = 0; d <= near; d += step) if (free(from + d * dir)) return from + d * dir;
    }
    for (const step of STEPS) {
      for (let i = Math.ceil(target / step) * step; i < count; i += step) if (free(i)) return i;
      for (let i = Math.floor(target / step) * step; i >= 0; i -= step) if (free(i)) return i;
    }
    return -1;
  };

  const download = () => {
    while (!dead && started && fetching.size < downloads) {
      const i = nextDownload();
      if (i < 0) return;
      fetching.add(i);
      tries[i] += 1;
      fetch(`${base}/${String(i).padStart(3, '0')}.webp`, { signal: abort.signal })
        .then((r) => {
          if (!r.ok) throw new Error(String(r.status));
          return r.blob();
        })
        .then((blob) => {
          blobs[i] = blob;
        })
        .catch(() => {
          if (tries[i] >= 3) failed += 1;
          // Hiç kare gösterilemeden çok sayıda hata: sahne durağan görselle kalır
          if (!dead && shown < 0 && failed === 6) onError?.();
        })
        .finally(() => {
          fetching.delete(i);
          if (dead) return;
          decode();
          download();
        });
    }
  };

  const draw = (t) => {
    const next = Math.max(0, Math.min(count - 1, Math.round(t * (count - 1))));
    if (next === target) return;
    dir = next > target ? 1 : -1;
    target = next;
    paint();
    evict();
    decode();
    download();
  };

  const load = () => {
    if (started || dead) return;
    started = true;
    download();
  };

  const destroy = () => {
    dead = true;
    abort.abort();
    bitmaps.forEach((bitmap) => bitmap.close());
    bitmaps.clear();
  };

  return { load, draw, destroy, glow: () => 0, isReady: () => shown >= 0 };
}
