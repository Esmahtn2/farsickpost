/* ==================================================================== *
 * TABLO AYARLARI: elle ayarlanan sabitlerin hepsi bu dosyada.
 * Bölge sınırlarını ekranda görmek için geliştirme modunda adrese
 * ?debug=1 ekle (ör. http://localhost:5173/?debug=1).
 *
 * Koordinatlar tablonun kendi UV'sidir: (0,0) sol üst, (1,1) sağ alt.
 * ==================================================================== */

export const PAINTINGS = {
  descent: {
    src: '/assets/01-02-descent-tall.jpg',
    width: 2688,
    height: 6048,
    // Ekran kartının doku sınırı büyük dosyaya yetmezse bu yüklenir.
    smallSrc: '/assets/01-02-descent-tall-1344.jpg',
    smallWidth: 1344,
    sizes: '(max-width: 767px) 160vw, 100vw',

    SKY_END: 0.53, // göğün bittiği, denizin başladığı yükseklik
    SEA_END: 0.8, // denizin bittiği, kumun başladığı yükseklik
    // Hareket etmeyen bölgeler (en çok 3 elips). center: tablo UV'si.
    // radiusX / radiusY: ikisi de tablo GENİŞLİĞİNİN oranıdır (eşitse ekranda
    // daire olur). Yarıçapın içi tamamen sabittir; koruma dışarı doğru söner.
    PROTECT: [
      { center: [0.79, 0.148], radiusX: 0.09, radiusY: 0.16 }, // kadın ve kanatlar
      { center: [0.83, 0.229], radiusX: 0.2, radiusY: 0.133 }, // altındaki bulut
      { center: [0.947, 0.15], radiusX: 0.07, radiusY: 0.09 }, // bulutun sağda yükselen kısmı
    ],

    // Gökkuşağının izlediği yol: 1344 × 3024 ızgarasında [x, y] noktaları.
    // Hem inen beyaz parıltı hem de parlama maskesi bu tek sabiti kullanır.
    RAINBOW: {
      grid: { width: 1344, height: 3024 },
      points: [
        [905, 678],
        [818, 740],
        [678, 860],
        [587, 980],
        [515, 1100],
        [458, 1220],
        [417, 1340],
        [382, 1460],
        [352, 1580],
        [335, 1700],
        [321, 1820],
        [314, 1940],
        [314, 2100],
        [316, 2240],
      ],
      bandWidth: 120, // parlama maskesinin genişliği (ızgara pikseli)
    },
  },

  earth: {
    src: '/assets/03-earth.jpg',
    width: 2720,
    height: 1530,
    smallSrc: '/assets/03-earth-1360.jpg',
    smallWidth: 1360,
    sizes: 'max(100vw, 178vh)',

    // Ufuk çizgisi 0.64'te, kıyı 0.77 civarında (debug katmanıyla ölçüldü).
    SKY_END: 0.64,
    SEA_END: 0.77,
    PROTECT: [{ center: [0.74, 0.663], radiusX: 0.065, radiusY: 0.065 }], // yazan kadın, masa, tabure

    // Tablo ekranı "cover" ile kaplar; yatay odak (0 = sol, 1 = sağ).
    FOCUS_X: 0.7,
    FOCUS_X_MOBILE: 0.8, // yazan figür kadrajda kalsın

    // Akışın dokunmadığı şerit: gökteki gökkuşağı yayı (2720 × 1530 ızgarası).
    // Yalnızca akışı durdurur, parlama yapmaz. Görmek için ?debug=1.
    CALM: {
      grid: { width: 2720, height: 1530 },
      points: [
        [794, 561],
        [888, 459],
        [1007, 349],
        [1160, 255],
        [1330, 179],
        [1517, 128],
        [1704, 105],
        [1891, 111],
        [2078, 145],
        [2248, 204],
      ],
      bandWidth: 150,
    },
  },
};

/* ---------- Eller sahnesi: aynı tablonun iki hâli (A: mektup sağ elde, B: sol avuçta) ---------- */
const HANDS = {
  width: 2720,
  height: 1530,
  smallWidth: 1360,
  sizes: 'max(104vw, 178vh)',

  // Tablonun tamamı gök: deniz ve kum bölgesi yok.
  SKY_END: 1.5,
  SEA_END: 1.6,
  PROTECT: [
    { center: [0.92, 0.735], radiusX: 0.11, radiusY: 0.075 }, // sağ el, kol ve zarf
    { center: [0.07, 0.85], radiusX: 0.11, radiusY: 0.065 }, // sol el ve kol
  ],

  // Akışın dokunmadığı şerit: gökkuşağı yayı (2720 × 1530 ızgarası).
  CALM: {
    grid: { width: 2720, height: 1530 },
    points: [
      [816, 571],
      [898, 449],
      [1034, 326],
      [1224, 231],
      [1442, 163],
      [1686, 131],
      [1958, 136],
      [2176, 190],
      [2312, 258],
    ],
    bandWidth: 170,
  },

  // Tablonun dışında kalan alanın rengi (mobilde üstte ve altta görünür):
  // tablonun üst ve alt kenarının ortalama rengi.
  FILL: { top: '#868681', bottom: '#af937a' },
  // Mobil: tablo kırpılmaz. width: sahne genişliğinin katı,
  // centerY: tablonun merkezinin sahne yüksekliğindeki yeri (0 = üst, 1 = alt).
  MOBILE_FIT: { width: 1.04, centerY: 0.56 },
};

PAINTINGS.handsA = {
  src: '/assets/07-hands-a.jpg',
  smallSrc: '/assets/07-hands-a-1360.jpg',
  ...HANDS,
};

PAINTINGS.handsB = {
  src: '/assets/07-hands-b.jpg',
  smallSrc: '/assets/07-hands-b-1360.jpg',
  ...HANDS,
};

// Düz fildişi zemin: davet sahnesi bunun üstüne boya ile açılır.
PAINTINGS.ivory = {
  solid: '#F4EFE6',
  width: 2,
  height: 2,
  SKY_END: -1, // bölge yok: hiçbir şey kıpırdamaz
  SEA_END: -1,
  PROTECT: [],
};

PAINTINGS.invitation = {
  src: '/assets/06-invitation.jpg',
  width: 2720,
  height: 1530,
  smallSrc: '/assets/06-invitation-1360.jpg',
  smallWidth: 1360,
  sizes: 'max(100vw, 178vh)',

  SKY_END: 0.6, // ufuk çizgisi
  SEA_END: 0.655, // kıyı ve kumullar
  PROTECT: [],
  // Hareket yalnızca pencerenin içinde: [sol, üst, sağ, alt] (tablo UV'si).
  // Kasa, pervaz, kartpostal ve zarf bunun dışında kalır ve sabittir.
  WINDOW: [0.135, 0.075, 0.865, 0.75],

  // Akışın dokunmadığı şerit: gökkuşağı yayı (2720 × 1530 ızgarası).
  CALM: {
    grid: { width: 2720, height: 1530 },
    points: [
      [972, 583],
      [1049, 466],
      [1166, 359],
      [1321, 272],
      [1516, 218],
      [1710, 204],
      [1865, 218],
    ],
    bandWidth: 150,
  },

  FOCUS_X: 0.5,
  FOCUS_X_MOBILE: 0.72, // kartpostal kadrajda kalsın
};

/* ---------- Canlı tablo: UV kaydırma ---------- */
export const LIVE = {
  // amplitude: en büyük kayma (tablo genişliğinin oranı)
  // frequency: gürültü sıklığı (büyüdükçe desen incelir)
  // speed: gürültü alanının saniyedeki kayması
  SKY: { amplitude: 0.003, frequency: 1.6, speed: 0.012 },
  SEA: { amplitude: 0.002, frequency: 5.0, speed: 0.05 },
  // AKIŞ: bulutlar ve su tek yöne sürekli kayar (başa sarmadan döner).
  // distance: bir döngüde kat edilen yol (tablo genişliğinin oranı); artı = sağa.
  //   Büyüdükçe hareket belirginleşir ama fırça dokusu bulanır.
  // seconds: döngü süresi; küçüldükçe hızlanır (gök ve deniz ayrı).
  FLOW: {
    SKY: { distance: -0.045, seconds: 10, variation: 1.3 }, // variation: hız farklarının sıklığı
    SEA: { distance: 0.012, seconds: 14, bands: 26 }, // bands: zıt yönlere akan yatay şerit sıklığı
    EDGE_FADE: 0.04, // tablonun sağ ve sol kenarında akış söner
  },
  // PIRILTI: denizin açık fırça darbeleri parlayıp söner.
  SHIMMER: { gain: 0.2, threshold: 0.5, frequency: 70, speed: 0.35 },
  WINDOW_SOFTNESS: 0.03, // pencere sınırında hareketin söndüğü mesafe (UV)
  PROTECT_SOFTNESS: 0.35, // koruma, yarıçapın bu oranı kadar dışında tamamen biter
  ZONE_SOFTNESS: 0.02, // bölge sınırlarının yumuşaklığı (UV yüksekliği)
  MOBILE_FACTOR: 0.5, // mobilde genlikler bununla çarpılır
  RAINBOW_PULSE: { gain: 0.06, seconds: 6 }, // parlaklık +%6, 6 sn döngü (yalnızca iniş tablosu)
  // Tablo sahneyi dikeyde kaplamıyorsa (mobilde eller) dışarıda kalan alan:
  // tablo kenarından aynalanır ve FILL_FADE mesafesinde (tablo yüksekliğinin
  // oranı) FILL rengine söner. Büyüdükçe geçiş yumuşar.
  FILL_FADE: 0.45,
  // Aynanın derinliği (tablo yüksekliğinin oranı): kenara bundan yakın bir
  // figür varsa dışarıda ikinci kez görünür. Eller alt kenara 0.07 uzakta.
  FILL_MIRROR: 0.05,
  FILL_BLUR: 5, // dışarıdaki dokunun bulanıklığı (mip düzeyi; 0 = keskin)
};

/* ---------- Boya ile açılan geçiş ---------- */
export const REVEAL = {
  SOFTNESS: 0.08, // mask = smoothstep(t - 0.08, t + 0.08, n)
  EDGE_WIDTH: 0.02, // ıslak boya şeridinin genişliği (gürültü birimi)
  EDGE_OPACITY: 0.55,
  EDGE_COLOR: '#F4EFE6',
  STRETCH: [0.7, 9.0], // gürültü sıklığı [yatay, dikey]: dikey büyük = yatay şeritler
  SLOPE: 0.4, // soldan sağa eğim (0 = yok, 1 = düz silme)
  BRISTLE: 0.22, // ince kıl izlerinin payı (0 = yok)
};

export const MAX_DPR = 1.75;
export const MOBILE_QUERY = '(max-width: 767px)';
export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** <img> için srcset: yedek (WebGL'siz) düzende kullanılır. */
export function srcSetOf(painting) {
  return `${painting.smallSrc} ${painting.smallWidth}w, ${painting.src} ${painting.width}w`;
}

/**
 * Tablonun sahnedeki dikdörtgeni (px): { x, y, width, height }.
 * WebGL tuvali de DOM katmanları da bunu kullanır; ikisi böylece hizalı kalır.
 *   - mobile ve tabloda MOBILE_FIT varsa: tablo kırpılmadan, verilen genişlikte
 *     ve dikey merkezde durur (üstü ve altı boş kalabilir).
 *   - aksi hâlde object-fit: cover; yatay odak FOCUS_X / FOCUS_X_MOBILE
 *     (yoksa 0.5), dikeyde ortalı.
 */
export function frameOf(painting, stageWidth, stageHeight, mobile) {
  const aspect = painting.height / painting.width;
  if (mobile && painting.MOBILE_FIT) {
    const width = stageWidth * painting.MOBILE_FIT.width;
    const height = width * aspect;
    return {
      x: (stageWidth - width) / 2,
      y: stageHeight * painting.MOBILE_FIT.centerY - height / 2,
      width,
      height,
    };
  }
  const cover = Math.max(stageWidth / painting.width, stageHeight / painting.height);
  const width = painting.width * cover;
  const height = painting.height * cover;
  const focus = (mobile ? painting.FOCUS_X_MOBILE : painting.FOCUS_X) ?? painting.FOCUS_X ?? 0.5;
  return { x: (stageWidth - width) * focus, y: (stageHeight - height) * 0.5, width, height };
}

/**
 * Noktalardan geçen yumuşak eğrinin parçaları (Catmull-Rom → kübik Bezier).
 * Her parça: { c1: [x, y], c2: [x, y], to: [x, y] }; başlangıç points[0].
 */
export function smoothSegments(points) {
  const segments = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    segments.push({
      c1: [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6],
      c2: [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6],
      to: p2,
    });
  }
  return segments;
}
