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

    SKY_END: 0.508, // göğün bittiği, denizin başladığı yükseklik
    SEA_END: 0.83, // denizin bittiği, kumun başladığı yükseklik
    // Hareket etmeyen bölgeler (en çok 3 elips). center: tablo UV'si.
    // radiusX / radiusY: ikisi de tablo GENİŞLİĞİNİN oranıdır (eşitse ekranda
    // daire olur). Yarıçapın içi tamamen sabittir; koruma dışarı doğru söner.
    PROTECT: [
      { center: [0.745, 0.205], radiusX: 0.2, radiusY: 0.31 }, // kadın ve kanatlar
      { center: [0.72, 0.365], radiusX: 0.33, radiusY: 0.14 }, // altındaki bulut
      { center: [0.9, 0.28], radiusX: 0.12, radiusY: 0.12 }, // bulutun sağda yükselen kısmı
    ],

    // Gökkuşağının izlediği yol: 1344 × 3024 ızgarasında [x, y] noktaları.
    // Hem inen beyaz parıltı hem de parlama maskesi bu tek sabiti kullanır.
    RAINBOW: {
      grid: { width: 1344, height: 3024 },
      points: [
        [833, 1089],
        [745, 1160],
        [668, 1220],
        [564, 1340],
        [476, 1460],
        [412, 1580],
        [349, 1700],
        [301, 1820],
        [262, 1940],
        [230, 2060],
        [205, 2200],
        [197, 2260],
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

    // Ufuk çizgisi 0.592'de, kıyı 0.745 civarında.
    SKY_END: 0.592,
    SEA_END: 0.745,
    PROTECT: [{ center: [0.79, 0.645], radiusX: 0.085, radiusY: 0.09 }], // yazan kadın, masa, tabure

    // Tablo ekranı "cover" ile kaplar; yatay odak (0 = sol, 1 = sağ).
    FOCUS_X: 0.7,
    FOCUS_X_MOBILE: 0.85, // yazan figür kadrajda kalsın

    // Akışın dokunmadığı şerit: gökteki gökkuşağı yayı (2720 × 1530 ızgarası).
    // Yalnızca akışı durdurur, parlama yapmaz. Görmek için ?debug=1.
    CALM: {
      grid: { width: 2720, height: 1530 },
      points: [
        [2040, 34],
        [1904, 77],
        [1717, 162],
        [1530, 281],
        [1394, 400],
        [1292, 510],
        [1216, 612],
        [1173, 680],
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
    { center: [0.8, 0.51], radiusX: 0.23, radiusY: 0.1 }, // sağ el, kol ve zarf
    { center: [0.19, 0.73], radiusX: 0.23, radiusY: 0.11 }, // sol el, kol ve (B hâlinde) zarf
  ],

  // Akışın dokunmadığı şerit: gökkuşağı yayı (2720 × 1530 ızgarası).
  CALM: {
    grid: { width: 2720, height: 1530 },
    points: [
      [315, 748],
      [408, 612],
      [561, 459],
      [765, 323],
      [1020, 221],
      [1360, 170],
      [1700, 213],
      [1955, 306],
      [2176, 442],
      [2329, 578],
    ],
    bandWidth: 170,
  },

  // Tablonun dışında kalan alanın rengi (mobilde üstte ve altta görünür):
  // tablonun üst ve alt kenarının ortalama rengi.
  FILL: { top: '#6e4b4d', bottom: '#92655f' },
  // Mobil: tablo kırpılmaz. width: sahne genişliğinin katı,
  // centerY: tablonun merkezinin sahne yüksekliğindeki yeri (0 = üst, 1 = alt).
  MOBILE_FIT: { width: 1.4, centerY: 0.56 },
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

PAINTINGS.invitation = {
  src: '/assets/06-invitation.jpg',
  width: 2720,
  height: 1530,
  smallSrc: '/assets/06-invitation-1360.jpg',
  smallWidth: 1360,
  sizes: 'max(100vw, 178vh)',

  SKY_END: 0.502, // ufuk çizgisi
  SEA_END: 0.62, // kıyı ve kumullar
  PROTECT: [],
  // Hareket yalnızca pencerenin içinde: [sol, üst, sağ, alt] (tablo UV'si).
  // Kasa, pervaz, kartpostal ve zarf bunun dışında kalır ve sabittir.
  WINDOW: [0.135, 0.09, 0.865, 0.74],

  // Akışın dokunmadığı şerit: gökkuşağı yayı (2720 × 1530 ızgarası).
  CALM: {
    grid: { width: 2720, height: 1530 },
    points: [
      [1105, 238],
      [1394, 213],
      [1632, 272],
      [1836, 383],
      [1972, 510],
      [2066, 629],
      [2108, 697],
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
  SEA: { amplitude: 0.004, frequency: 5.0, speed: 0.07 },
  // AKIŞ: bulutlar ve su tek yöne sürekli kayar (başa sarmadan döner).
  // distance: bir döngüde kat edilen yol (tablo genişliğinin oranı); artı = sağa.
  //   Büyüdükçe hareket belirginleşir ama fırça dokusu bulanır.
  // seconds: döngü süresi; küçüldükçe hızlanır (gök ve deniz ayrı).
  FLOW: {
    SKY: { distance: -0.045, seconds: 10, variation: 1.3 }, // variation: hız farklarının sıklığı
    SEA: { distance: 0.028, seconds: 9, bands: 26 }, // bands: zıt yönlere akan yatay şerit sıklığı
    EDGE_FADE: 0.04, // tablonun sağ ve sol kenarında akış söner
  },
  // PIRILTI: denizin açık fırça darbeleri parlayıp söner.
  SHIMMER: { gain: 0.32, threshold: 0.5, frequency: 70, speed: 0.45 },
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
