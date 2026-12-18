/* ==================================================================== *
 * YENİ HİKÂYE: zamanlama ve varlıklar.
 * Tek bir sabit sahne var; kaydırma ilerlemesi p, "ekran" cinsindendir
 * (1 = bir ekran yüksekliği kadar kaydırma). Bölüm yüksekliği (L + 1) ekran.
 * Hikâyenin büyük kısmı "dünya" filmidir: beş klip, her biri bir öncekinin
 * son karesinden başlar, kesme yoktur. Her sayıyı burada elle ayarlayabilirsin;
 * Story.jsx yalnızca bunları okur.
 * ==================================================================== */

export const L = 33; // toplam kaydırma uzunluğu (ekran)

const A = '/assets/v2';

// Açılış: yolcu sabit perdenin önünde durur, dönüp pelerinini kameraya savurur. Masaüstünde videonun ilk karesi; telefonda kullanılmaz.
export const OPENING_STILL = `${A}/acilis-pelerin.jpg`;
// Telefon açılışı: aynı resmin dikey tuvali (yolcu ve perde kırpılıp üst kısım uzatıldı). Dikey klip üretilene kadar kaydırmayla solup zarf karelerine açılır.
export const OPENING_STILL_M = `${A}/acilis-pelerin-m.jpg`;

export const ASSETS = {
  kolos: { src: `${A}/kolos.jpg`, big: `${A}/kolos-4k.jpg`, w: 3200, h: 1800 },
  plan: { src: `${A}/inis.jpg`, w: 1080, h: 1920 }, // yalnızca azaltılmış hareket sayfasında
  toprak: { src: `${A}/toprak.jpg`, big: `${A}/toprak-4k.jpg`, small: `${A}/toprak-1280.jpg`, w: 1920, h: 1080 },
  yol: [
    { src: `${A}/yol-1.jpg`, big: `${A}/yol-1-4k.jpg`, small: `${A}/yol-1-1280.jpg`, w: 1920, h: 1080 },
    { src: `${A}/yol-2.jpg`, big: `${A}/yol-2-4k.jpg`, small: `${A}/yol-2-1280.jpg`, w: 1920, h: 1080 },
    { src: `${A}/yol-3.jpg`, big: `${A}/yol-3-4k.jpg`, small: `${A}/yol-3-1280.jpg`, w: 1920, h: 1080 },
  ],
  davet: { src: `${A}/davet.jpg`, big: `${A}/davet-4k.jpg`, small: `${A}/davet-1280.jpg`, w: 1920, h: 1080 },
};

// Kare dizileri: masaüstü ve mobil klasörleri.
export const FILMS = {
  // Dünya: zarf, mühür, Iris'in inişi, yolcu, vadi, atlı, yazan kadın (tek parça).
  // count: seq/world6.json içindeki "count" ile aynı olmalı.
  world: { base: `${A}/seq/world6`, small: `${A}/seq/world6-s`, count: 269, joins: [64, 143, 190], w: 1280, h: 720 },
  // Soğuk "Bugün" sahnesinden pelerin savrulur, perde açılır, sıcak pencere görünür.
  perde: { base: `${A}/seq/perde`, small: `${A}/seq/perde-s`, count: 64, w: 1280, h: 720 },
  eller: { base: `${A}/seq/eller-4k`, small: `${A}/seq/eller-s`, count: 72, w: 1280, h: 720 },
  davet: { base: `${A}/seq/davet-4k`, small: `${A}/seq/davet-s`, count: 60, w: 1280, h: 720 },
};

// Masaüstünde kare dizisi yerine gerçek video oynatılır (kaydırmaya bağlı).
// Klipler arka arkaya bağlanır; her klibin ilk karesi bir öncekinin son karesidir.
// dur: klibin süresi (saniye). Telefonda ve video açılamazsa FILMS'teki kareler kullanılır.
export const VIDEOS = {
  world: [
    // Açılış: temiz zarf sahnesi mühüre yaklaşır (Iris yok).
    // Yolcunun pelerini ekranı kaplar, çekilince zarf görünür (perde arkada sabit kalır). Son kare, 1c'nin ilk karesidir.
    // Toplam film süresi 31,86 sn; T.world bu süreyi 21 ekrana yayar. Klip eklenir ya da kısaltılırsa T.verse*, T.ribbon1 ve STORY_STOPS yeniden hizalanmalı.
    { src: `${A}/video/acilis-pelerin-zarf.mp4`, dur: 3.6 },
    { src: `${A}/video/dunya-1c-zarf-muhur.mp4`, dur: 4.47, soft: true },
    // Iris ve mektup tek klip: Iris mektubu bırakır, mektup denizden kumsala iner, yolcu yakalar (2b kaldırıldı,
    // aradaki birleşim kesik gibi duruyordu). Başlangıç kurdele ve parlamayla örtülü.
    { src: `${A}/video/dunya-3d-mektup-iner.mp4`, dur: 10.03 },
    // 3d'nin son karesi ile 4b'nin 4,1. saniyesi aynı kumsal sahnesi: yolcu yürümeye devam eder, ova sahnenin içinde açılır (soft: bulanıklık yok).
    // 4b'nin ilk 4,1 saniyesinde Iris hâlâ kumda duruyor; Iris yalnızca ilk sahnede olsun diye kesilir.
    { src: `${A}/video/dunya-4-topraklar.mp4`, dur: 5.93, from: 4.1, fade: 0.25, soft: true },
    // Atlı (1080p sürüm). Klibin 0,7 sn'si yolcunun kaldığı manzaradır (soft); atlı sağdan gelip sola doğru geçer.
    // Klipte at 4,0 ile 4,9 sn arasında dönüp sağa gider; o kısım atlanır, atlı hep aynı yöne (sola) gider.
    { src: `${A}/video/dunya-5b-atli-1080.mp4`, dur: 3.3, from: 0.7, fade: 0.35, soft: true },
    // Atlı sol kenarda uzaklaşır, yazan kadın görünür.
    { src: `${A}/video/dunya-5b-atli-1080.mp4`, dur: 4.53, from: 5.5, fade: 0.5 },
  ],
  perde: [{ src: `${A}/video/perde.mp4`, dur: 8.04 }],
};

// Telefon için dikey (9:16, 1080x1920) klipler: public/assets/v2/video/m/ altına konunca buraya
// VIDEOS ile aynı biçimde ({ src, dur, from? }) eklenir. Boşken telefon kare dizisini kullanır.
export const VIDEOS_MOBILE = { world: [], perde: [] };
export const VIDEO_MOBILE_SIZE = { w: 1080, h: 1920 };

// Zamanlama (ekran). [başlangıç, bitiş]
export const T = {
  title: [0.35, 1.0], // başlık söner
  world: [0.2, 21.2], // dünya filmi: kare 0 -> son kare
  verse0: [5.4, 6.4, 7.8], // [yazılmaya başla, yazıldı, sol]
  verse1: [8.0, 9.6, 11.2],
  verse2: [12.5, 13.8, 15.2],
  verse3a: [16.0, 17.5, 19.4], // "Dağları aştı zarflar..."
  verse3b: [17.8, 18.8, 19.6], // "...birbirine değdiler"
  hands: [20.6, 21.4], // Eller filmi ortadan yumuşak bir daireyle açılır, dünya yaklaşıp bulanıklaşır
  ribbon1: [5.02, 6.02], // açılış ile Iris arasındaki kesmeyi gizleyen kurdele ve parlama
  handsFilm: [21.4, 24.2], // el filmi kareleri
  today: [24.2, 26.2], // Bugün: soğuk, hızlı
  verse4: [24.6, 25.7, 26.4],
  perde: [26.2, 29.2], // pelerin savrulur, perde açılır
  davetFilm: [29.2, 32.0], // pencere, yazan el
  verse5: [29.5, 31.1, 31.6],
  card: [31.8, 32.8], // kart gelir
  ready: 32.5, // form kullanılabilir (#join burada)
};

// Akış çubuğunun durakları: L'ye bölünerek bölümün yüzdesine çevrilir.
export const STORY_STOPS = [
  { id: 'sky', numeral: 'I', selector: '.story', startAt: 0, targetAt: 0 },
  { id: 'descent', numeral: 'II', selector: '.story', startAt: 5.3 / L, targetAt: 7.6 / L },
  { id: 'earth', numeral: 'III', selector: '.story', startAt: 12.5 / L, targetAt: 14.0 / L },
  { id: 'road', numeral: 'IV', selector: '.story', startAt: 15.7 / L, targetAt: 17.8 / L },
  { id: 'invitation', numeral: 'V', selector: '.story', startAt: 26.2 / L, targetAt: 29.5 / L },
  { id: 'postcard', numeral: '✦', selector: '.story', startAt: 32.4 / L, targetAt: 32.7 / L, anchor: '#join' },
];

/**
 * Telefonda film ekrandan geniş olduğu için yanlardan kırpılır. Her film için [film zamanı 0..1, yatay odak 0..1]
 * anahtarları: odak, görüntünün ekran ortasına gelen yatay noktasıdır. (world6 kareleri bitince ayarlanır.)
 */
export const MOBILE_FOCUS = {
  world: [
    [0, 0.6], [0.11, 0.52], [0.22, 0.5], [0.25, 0.4], [0.3, 0.5], [0.37, 0.53], [0.466, 0.55],
    [0.53, 0.48], [0.56, 0.5], [0.615, 0.47], [0.69, 0.57], [0.727, 0.45], [0.8, 0.47],
    [0.877, 0.5], [0.95, 0.5], [1, 0.45],
  ],
  eller: [[0, 0.62], [0.5, 0.5], [1, 0.4]],
  davet: [[0, 0.5], [0.7, 0.55], [1, 0.72]],
};
