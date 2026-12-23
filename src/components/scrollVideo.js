/**
 * Kaydırmaya bağlı gerçek video: kare kare çizmek yerine <video> oynatılır.
 * İleri kaydırınca video kendi 24 kare/sn akışıyla ileri akar ve kaydırma
 * hızına yetişir; geri kaydırınca ilgili ana atlar. Birden fazla klip arka
 * arkaya bağlanır ve birleşimlerde kısa bir çapraz geçişle (FADE) birbirine karışır:
 * giden klip son karesinde, gelen klip ilk karesinde bekler, kesme hissi olmaz.
 *
 *   clips     : [{ src, dur, from? }] klip dosyaları, süreleri (saniye) ve istenirse
 *               klibin kaçıncı saniyeden başlayacağı (from; ilk saniyeleri kesmek için)
 *   container : videoların ekleneceği öğe (.shot)
 *   draw(t)   : t = 0-1 arası konum, tüm kliplerin toplamı üzerinde
 */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (u) => u * u * (3 - 2 * u);

/**
 * Birleşimde çapraz geçişin yarım genişliği (saniye): toplam geçiş 2 * FADE.
 * Bir klip kendi birleşimi için { fade } verebilir (pozlar çok farklıysa daha uzun geçiş).
 * { soft: true }: bu birleşimde iki karenin aynı olduğu biliniyorsa yakınlaşma, bulanıklık ve ışık uygulanmaz.
 */
const FADE = 0.35;
/** Birleşimde "içinden geçme": giden klip yaklaşır ve bulanıklaşır, gelen klip yakından gelip oturur. */
const PUSH = 0.075;
const BLUR = 8;

export function createScrollVideo({ clips, container, onFirstFrame, onError }) {
  const total = clips.reduce((sum, c) => sum + c.dur, 0);
  const starts = [];
  let acc = 0;
  clips.forEach((c) => {
    starts.push(acc);
    acc += c.dur;
  });

  // Aynı kapta eski bir örnekten kalan video olursa temizle (çift kurulum güvenliği)
  container.querySelectorAll('video.film__video').forEach((old) => old.remove());

  let dead = false;
  let target = 0; // toplam süre üzerinde saniye
  let raf = 0;
  let firstShown = false;
  const lastSeek = clips.map(() => 0);

  const vids = clips.map((clip, i) => {
    const v = document.createElement('video');
    v.className = 'film__video';
    v.muted = true;
    v.defaultMuted = true;
    v.playsInline = true;
    v.loop = false;
    v.controls = false;
    v.disablePictureInPicture = true;
    v.setAttribute('muted', '');
    v.setAttribute('playsinline', '');
    v.setAttribute('aria-hidden', 'true');
    v.tabIndex = -1;
    v.preload = i === 0 ? 'auto' : 'none';
    v.style.visibility = 'hidden';
    v._op = -1;
    v._asked = i === 0;
    v.addEventListener('error', () => {
      if (!dead) onError?.();
    });
    v.addEventListener('loadeddata', () => {
      if (i === 0 && !firstShown) {
        firstShown = true;
        onFirstFrame?.();
      }
      kick();
    });
    // Arama bitince ya da veri gelince ekranı güncelle: yeni klip hazır olduğu anda görünür olsun
    ['seeked', 'canplay', 'playing'].forEach((name) => v.addEventListener(name, () => kick()));
    v.src = clip.src;
    container.appendChild(v);
    return v;
  });

  /** Klibi indirmeye başlat (yalnızca bir kez). */
  const ask = (i) => {
    const v = vids[i];
    if (!v || v._asked || dead) return;
    v._asked = true;
    v.preload = 'auto';
    v.load();
  };

  /** Klibin o anki hedef saniyesi (kendi dosyasında). Uçlarda sabit kalır. */
  const local = (i) => clamp(target - starts[i], 0, clips[i].dur) + (clips[i].from || 0);

  /** i. klibin başındaki birleşimin yarım genişliği (saniye). */
  const fadeOf = (i) => (i > 0 && i < clips.length ? clips[i].fade || FADE : FADE);

  /** i. klibin başındaki birleşimde ilerleme 0-1 (birleşim dışında 0 ya da 1). */
  const joinU = (i) => clamp((target - (starts[i] - fadeOf(i))) / (2 * fadeOf(i)), 0, 1);

  /** Klibin görünürlüğü 0-1: önceki klibin üstüne kendi başında yumuşakça biner. */
  const opacityOf = (i) => {
    const end = starts[i] + clips[i].dur;
    if (i + 1 < clips.length && target > end + fadeOf(i + 1) && vids[i + 1].readyState >= 2) return 0; // sonraki tamamen kapladı
    if (i === 0) return 1;
    if (target < starts[i] - fadeOf(i)) return 0;
    // Gelen klip ilk yarıda yavaş, ikinci yarıda hızlı biner: ortadaki "çift görüntü" anı kısalır
    const u = joinU(i);
    const o = smooth(clamp((u - 0.15) / 0.7, 0, 1));
    // Önceki klip hazır değilse gelen klip hemen tam görünsün (boş kare olmasın)
    return vids[i - 1].readyState >= 2 ? o : o > 0 ? 1 : 0;
  };

  /** Klibin birleşimlerdeki ölçek ve bulanıklığı: [ölçek, bulanıklık px]. */
  const depthOf = (i) => {
    let s = 1;
    let b = 0;
    if (i > 0) {
      const u = joinU(i); // gelen: yakından gelip oturur
      if (u > 0 && u < 1 && !clips[i].soft) {
        s += PUSH * (1 - smooth(u));
        b += BLUR * Math.sin(Math.PI * u); // bulanıklık tam ortada, iki görüntü üst üsteyken en fazla
      }
    }
    if (i + 1 < clips.length) {
      const u = joinU(i + 1); // giden: yaklaşır
      if (u > 0 && u < 1 && !clips[i + 1].soft) {
        s += PUSH * smooth(u);
        b += BLUR * Math.sin(Math.PI * u);
      }
    }
    return [s, b];
  };

  /** Birleşimdeki ışık sızıntısının gücü 0-1 (Story bir katmanla gösterir). */
  const glow = () => {
    let g = 0;
    for (let i = 1; i < clips.length; i++) {
      const u = joinU(i);
      if (u > 0 && u < 1 && !clips[i].soft) g = Math.max(g, Math.pow(Math.sin(Math.PI * u), 1.4));
    }
    return g;
  };

  const paint = () => {
    vids.forEach((v, i) => {
      let op = opacityOf(i);
      // Hazır olmayan klip görünmez; arkada hazır olan kalır
      if (op > 0 && v.readyState < 2) op = 0;
      if (op > 0) {
        const [s, b] = depthOf(i);
        const key = `${s.toFixed(4)}|${b.toFixed(2)}`;
        if (v._dk !== key) {
          v._dk = key;
          v.style.transform = s > 1.0001 ? `scale(${s.toFixed(4)})` : '';
          v.style.filter = b > 0.05 ? `blur(${b.toFixed(2)}px) brightness(${(1 + b / 40).toFixed(3)})` : '';
        }
      }
      if (v._op === op) return;
      v._op = op;
      // 'inherit': kapsayıcı gizliyse video da gizli kalsın ('visible' bunu delerdi)
      v.style.visibility = op > 0 ? 'inherit' : 'hidden';
      v.style.opacity = op >= 1 ? '' : op.toFixed(3);
    });
  };

  /** Bir klibi kendi hedefine getir. Hâlâ ilerlemesi gerekiyorsa true döner. */
  const control = (i) => {
    const v = vids[i];
    if (!v || v.readyState < 2) return false;
    const want = local(i);
    const diff = want - v.currentTime;
    if (diff > 0.04 && diff < 1.6) {
      // İleri: videoyu oynat, hızını yetişecek kadar ayarla
      const rate = clamp(diff * 4, 0.6, 8);
      if (Math.abs(v.playbackRate - rate) > 0.15) v.playbackRate = rate;
      if (v.paused) v.play().catch(() => {});
      return true;
    }
    if (!v.paused) v.pause();
    if (Math.abs(diff) >= 1.6 || diff < -0.04) {
      // Geri ya da uzak bir yere atlama: aramalar 70 ms'den sık yapılmaz
      const now = performance.now();
      if (now - lastSeek[i] > 70 && !v.seeking) {
        lastSeek[i] = now;
        v.currentTime = clamp(want, 0, (v.duration || (clips[i].from || 0) + clips[i].dur) - 0.02);
      }
      return Math.abs(diff) > 0.02;
    }
    return false;
  };

  const loop = () => {
    raf = 0;
    if (dead) return;
    let again = false;
    // Yalnızca görünen ya da birleşime yakın klipler denetlenir
    for (let i = 0; i < vids.length; i++) {
      const near = target >= starts[i] - fadeOf(i) - 1.5 && target <= starts[i] + clips[i].dur + fadeOf(i + 1) + 1.5;
      if (near && control(i)) again = true;
    }
    paint();
    if (again) raf = requestAnimationFrame(loop);
  };

  function kick() {
    if (dead || raf) return;
    raf = requestAnimationFrame(loop);
  }

  const draw = (t) => {
    if (dead) return;
    target = clamp(t, 0, 1) * total;
    let k = 0;
    for (let i = 0; i < clips.length; i++) if (starts[i] <= target + 1e-6) k = i;
    ask(k);
    ask(k + 1);
    if (target - starts[k] > clips[k].dur * 0.5) ask(k + 2);
    kick();
  };

  /** Hepsini sırayla indirmeye başla (ilk klip hazır olduktan sonra). */
  const load = () => {
    clips.forEach((_, i) => setTimeout(() => ask(i), 2500 * i));
  };

  const destroy = () => {
    dead = true;
    cancelAnimationFrame(raf);
    vids.forEach((v) => {
      v.pause();
      v.removeAttribute('src');
      v.load();
      v.remove();
    });
  };

  /** O an ekranda en görünür olan klip (piksel efekti kaynağı olarak kullanılır). */
  const current = () => {
    let best = null;
    vids.forEach((v) => {
      if (v.readyState >= 2 && (v._op || 0) > 0 && (!best || v._op >= best._op)) best = v;
    });
    return best;
  };

  /** i. klibin başladığı an, filmin 0-1 ilerlemesi olarak. */
  const startOf = (i) => (starts[i] || 0) / total;

  return { draw, load, destroy, glow, current, startOf, isReady: () => firstShown };
}
