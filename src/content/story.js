/* ==================================================================== *
 * YENİ HİKÂYE: zamanlama ve varlıklar.
 * Tek bir sabit sahne var; kaydırma ilerlemesi p, "ekran" cinsindendir
 * (1 = bir ekran yüksekliği kadar kaydırma). Bölüm yüksekliği (L + 1) ekran.
 * Hikâyenin büyük kısmı "dünya" filmidir: beş klip, her biri bir öncekinin
 * son karesinden başlar, kesme yoktur. Her sayıyı burada elle ayarlayabilirsin;
 * Story.jsx yalnızca bunları okur.
 * ==================================================================== */

// Pelerin perdesi: Iris'e kesmede film HOLD ekran boyunca bekler, perde bu sürede açılır (curtain.js).
// Kesmeden sonraki bütün zamanlar HOLD kadar ileridedir; aşağıdaki sayılar beklemesiz yazılır, T ve duraklar kendiliğinden kayar.
export const HOLD = 1.6;
// TAIL: form açıldıktan sonra sahnenin yerinde kaldığı ek kaydırma (ekran). Kısa olunca telefonda tek parmak hareketi formu geçip alt bilgiye iniyordu.
export const TAIL = 1.2;
// HOW: "nasıl işliyor" açıklaması. Zarf ekrana gelmeden önceki karanlıkta iniş HOW.len ekran bekler, üç adım sırayla belirir.
// at: beklemesiz zaman çizgisindeki yeri (verse6 söndükten sonra, verse5a başlamadan).
// İki ekran: önce kartın üç adımı, sonra mektup arkadaşlığı. Her biri len / 2 ekran sürer.
export const HOW = { at: 25.2, len: 4.4 };
export const L = 29.95 + HOLD + HOW.len + TAIL; // toplam kaydırma uzunluğu (ekran)

const A = '/assets/v2';

// Açılış: yolcu sabit perdenin önünde durur, dönüp pelerinini kameraya savurur. Masaüstünde videonun ilk karesi; telefonda kullanılmaz.
export const OPENING_STILL = `${A}/acilis-pelerin.jpg`;
// Telefon açılışı: aynı resmin dikey tuvali (yolcu ve perde kırpılıp üst kısım uzatıldı). Dikey klip üretilene kadar kaydırmayla solup zarf karelerine açılır.
export const OPENING_STILL_M = `${A}/acilis-pelerin-m.jpg`;

// İniş: at klibinin son karesinden sonra aşağı kayan uzun görsel (üstte at, ortada ipe uzanan heykeller, en altta zarf).
// GEÇİCİ görsel: yenisi gelince yalnızca bu satır (dosya, genişlik, yükseklik) değişir.
// Dört tur tuvalle uzatılıp birleştirildi (en üstte at klibinin gerçek son karesi, en altta siyah zarf). 16:9 ekranda yaklaşık 9,3 ekran boyu.
// big: 2 kat büyütülüp keskinleştirilmiş kopya (3024x15800), yalnızca geniş ekranlarda yüklenir.
export const DESCENT = { src: `${A}/inis-mermer-2.jpg`, big: `${A}/inis-mermer-2-2x.jpg`, w: 1512, h: 7900, envelope: { x: 790, y: 7390, top: 7215 } }; // envelope: zarfın görseldeki ortası ve üst kenarı (kaynak piksel); kart buradan yükselir, küller buraya toplanır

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
  // Dünya (telefon ve video açılamazsa): masaüstü klip listesiyle aynı zaman çizgisi, 283 kare (saniyede 11):
  // açılış 0-28, Iris 29-83, yolcu 84-127, yazıcı 128-193, at 194-282 (seq/world7.json). Klip listesi değişirse kareler yeniden çıkarılmalı.
  // joins: yalnızca pelerin -> Iris (29). Mermer klipler zincirleme olduğu için birleşimleri sürekli; orada bekleme ya da yakınlaşma yok.
  // desk: bilgisayar kareleri (1600x900, saniyede 20; aynı zaman çizgisi, seq/world8.json). join: pelerin -> Iris kesmesinin ilk karesi.
  // world11m = world9m + dikey at klibi (kare 212–267), sonu eski "tam arkadan" karelere eriyerek bağlanır (268–277). world9m = world7m + Iris ve yazıcı geniş planlarında geri çekilmiş kadraj (araclar/betikler/12-24-2026-world9m-kirp.cjs).
  // phone: telefon için DİKEY kareler (660x1080, 1080p kaynaktan kırpıldı; aynı 283 kare). Odak (MOBILE_FOCUS.world) kareye gömülü:
  // telefon dar bir şeridi 3,5 kat büyütmek yerine kareyi neredeyse bire bir gösterir. MOBILE_FOCUS.world değişirse kareler yeniden kırpılmalı.
  world: { base: `${A}/seq/world7`, small: `${A}/seq/world7`, phone: { base: `${A}/seq/world11m`, w: 660, h: 1080, count: 283, join: 29 }, desk: { base: `${A}/seq/world8`, w: 1600, h: 900, count: 513, join: 51 }, count: 283, joins: [29], w: 1280, h: 720 },
  // Soğuk "Bugün" sahnesinden pelerin savrulur, perde açılır, sıcak pencere görünür.
  perde: { base: `${A}/seq/perde`, small: `${A}/seq/perde-s`, count: 64, w: 1280, h: 720 },
  eller: { base: `${A}/seq/eller-4k`, small: `${A}/seq/eller-s`, count: 72, w: 1280, h: 720 },
  davet: { base: `${A}/seq/davet-4k`, small: `${A}/seq/davet-s`, count: 60, w: 1280, h: 720 },
};

// Dünya filminin KAYNAK klipleri: seq/world7m ve seq/world8 kareleri bunlardan çıkarılır, sitede video olarak oynatılmaz. Süreleri zaman eğrisi için kullanılır.
// Klipler arka arkaya bağlanır; her klibin ilk karesi bir öncekinin son karesidir.
// dur: klibin süresi (saniye). Telefonda ve video açılamazsa FILMS'teki kareler kullanılır.
export const VIDEOS = {
  world: [
    // Açılış: yolcu perdenin önünde dönüp pelerinini kameraya savurur. Klip yalnızca pelerin ekranı kaplayana kadar (2,55 sn) oynar;
    // devamındaki yağlıboya dev zarf ve mühür sahnesi (dunya-1c) akıştan çıkarıldı. Pelerin ekranı kaplamışken mermer Iris'e geçilir.
    // Toplam film süresi 25,65 sn; T.world bunu 16,9 ekrana yayar (saniyesi 0,659 ekran). Klip eklenir ya da kısaltılırsa T.verse* ve STORY_STOPS yeniden hizalanmalı.
    { src: `${A}/video/acilis-pelerin-zarf.mp4`, dur: 2.55 },
    // Mermer klipler arasında çapraz geçiş yok (fade 0,02 sn): iki kare neredeyse aynı olduğu için uzun geçiş kenarlarda çift görüntü (hale) yapıyordu.
    // Buradan sonrası mermer film (1080p). Klipler zincirleme üretildi: her klibin ilk karesi bir öncekinin kullanılan son karesi.
    // Iris kaidede, kamera ip boyunca dalar. Yalnızca ilk 5 sn kullanılır. Açılışla birleşim: pelerin perde gibi iki yana açılır (curtain.js).
    // Açılışla birleşim sert kesmedir (fade 0,02, soft): kesme perdenin altında olur, Iris baştan sona net kalır.
    { src: `${A}/video/mermer-1-iris.mp4`, dur: 5.0, fade: 0.02, soft: true },
    // Kamera yolcuya varır (Iris klibinin 5. saniyesindeki kareden başlar).
    { src: `${A}/video/mermer-2-yolcu.mp4`, dur: 4.03, fade: 0.02, soft: true },
    // Mum ışığında mektubunu mühürleyen yazıcı.
    { src: `${A}/video/mermer-3-yazici.mp4`, dur: 6.03, fade: 0.02, soft: true },
    // Kızıl gökte şaha kalkmış at ve ulak; kamera tam tur atar, arkadan bakışla biter.
    { src: `${A}/video/mermer-4-at.mp4`, dur: 8.04, fade: 0.02, soft: true },
  ],
  perde: [], // eski yağlıboya son (perde) yeni akışta yok
};

// Telefon için dikey (9:16, 1080x1920) klipler: public/assets/v2/video/m/ altına konunca buraya
// VIDEOS ile aynı biçimde ({ src, dur, from? }) eklenir. Boşken telefon kare dizisini kullanır.
// Pelerin -> Iris geçişi: kare dizisinin birleşimden önceki son karesi (kumaş ekranı kaplamış) perde olur. rest: açılmadan önceki kısa duruş (ekran).
export const CURTAIN = { rest: 0.12 };

export const VIDEOS_MOBILE ={ world: [], perde: [] };
export const VIDEO_MOBILE_SIZE = { w: 1080, h: 1920 };

/**
 * Dünya filminin zaman eğrisi: [doğrusal konum (film saniyesi), gösterilen film saniyesi] kontrol noktaları, arası doğrusal.
 * Listelenen aralığın dışında film birebir akar. Yazıcı klibi film 11,58 – 17,61 sn arasındadır (klip saniyesi = film - 11,58):
 * 0,9 – 1,6. saniyeleri neredeyse siyah (mum yeni yanıyor), o bölüm hızlı geçer; kazanılan kaydırma mum ışığındaki geniş plana
 * (1,6 – 3,3 sn: yazıcı masada, çevresi koyu duvar; dize burada okunur) verilir. Klibin başı ve sonu yerinde durur.
 * Kaydırma karşılıkları (ekran): 7,83 · 8,30 · 8,50 · 10,20 · 11,80. Boş dizi: eğri yok.
 */
export const WORLD_TIME = [
  [11.58, 11.58],
  [12.293, 12.48],
  [12.597, 13.18],
  [15.177, 14.88],
  [17.61, 17.61],
];

// Zamanlama (ekran). [başlangıç, bitiş]
const TIMES = {
  title: [0.35, 1.0], // başlık söner
  world: [0.2, 17.1], // dünya filmi: kare 0 -> son kare
  // Klip başlangıçları (ekran): Iris 1,88 · yolcu 5,17 · yazıcı 7,83 · at 11,80 · son 17,1
  // ribbon1 (gökkuşağı kurdelesi ve krem ışık) kaldırıldı: zarf sahnesi artık telefonda da yok. Geri istenirse ribbon1: [başla, bit] eklenir.
  verse0: [3.6, 4.3, 5.0], // [yazılmaya başla, yazıldı, sol] Iris: heykelin yakın planı bitince, ip dalışının koyu zemininde yazılır (heykelin üstüne binmez)
  verse1: [6.0, 6.8, 7.4], // yolcu: yolcu ekrana girince başlar, yazıcıya kesmeden (7,83) önce sönmüş olur
  verse2: [8.6, 9.25, 9.95], // yazıcı, mühür: mum ışığındaki geniş planda (WORLD_TIME ile 8,5 – 10,2), sol üstteki koyu duvarda; eller yakın planı parlak, orada dize yok
  verse3a: [13.3, 14.2, 16.2], // ulak: at ekrana gelince (13,4) başlar
  verse3b: [14.2, 15.0, 16.3],
  // İniş: görsel at klibinin son karesinin üstüne biner (ilk 0,5 ekran), hemen ardından aşağı kayar ve zarfta durur.
  inis: [16.95, 27.95],
  // İnişteki üç beyit, T.inis[0]'a göre: heykeller +1,3 · karanlık +5,6 · davet +8,6. inis değişirse birlikte kaydırılmalı.
  verse4: [18.25, 19.2, 21.6], // "Çağlar boyu bir habere uzandı eller…" inişin aydınlık, heykelli bölümünde
  verse6: [22.5, 23.4, 25.0], // "Şimdi söz yollanır…" son heykellerle zarf arasındaki karanlıkta
  // Davet iki ayrı satır: ilki zarf yaklaşırken, ikincisi zarf ekrandayken yazılır.
  verse5a: [25.5, 26.2, 27.7],
  verse5b: [26.2, 27.0, 27.7],
  card: [28.2, 29.7], // kart zarfın arkasından yükselir, zarf aşağı çekilir, zemin siyaha döner
  ready: 29.5, // form kullanılabilir (#join burada)
  // hands, handsFilm, today, perde, davetFilm: eski yağlıboya son. Bu anahtarlar yokken Story.jsx o sahneleri kurmaz ve yüklemez.
};
/** Dünya filminin beklemesiz aralığı; kaydırmadan film konumuna geçiş Story.jsx içinde HOLD hesaba katılarak yapılır. */
export const WORLD_SPAN = TIMES.world;
const AFTER_CUT = 2; // kesme 1,9 civarında: bundan büyük zamanlar perdeden sonradır
const later = (v) => (v > AFTER_CUT ? v + HOLD : v) + (v > HOW.at ? HOW.len : 0);
export const T = Object.fromEntries(Object.entries(TIMES).map(([key, v]) => [key, Array.isArray(v) ? v.map(later) : later(v)]));

// Sahnenin üstünde beliren dev bölüm yazısı (Haberci, Yolcu…). false yapılırsa bölüm adı yalnızca üstteki akış çubuğunda görünür.
export const CHAPTER_WORDS = false;

// Duraklar klibin başında değil, yeni sahne ekranda göründüğünde başlar (kliplerin ilk kareleri önceki sahnedir).
// wordLen (isteğe bağlı): dev bölüm yazısının tam göründüğü süre (ekran). Iris'te kısa: kamera heykele yaklaşmadan silinir.
// Akış çubuğunun durakları: L'ye bölünerek bölümün yüzdesine çevrilir.
export const STORY_STOPS = [
  { id: 'sky', numeral: 'I', selector: '.story', startAt: 0, targetAt: 0 },
  { id: 'iris', numeral: 'II', selector: '.story', startAt: later(2.3) / L, targetAt: later(3.3) / L, wordLen: 0.45 },
  { id: 'traveller', numeral: 'III', selector: '.story', startAt: later(6.0) / L, targetAt: later(6.8) / L },
  { id: 'seal', numeral: 'IV', selector: '.story', startAt: later(8.5) / L, targetAt: later(9.4) / L },
  { id: 'courier', numeral: 'V', selector: '.story', startAt: later(13.3) / L, targetAt: later(14.2) / L },
  { id: 'invitation', numeral: 'VI', selector: '.story', startAt: later(17.5) / L, targetAt: later(24.9) / L },
  { id: 'postcard', numeral: '✦', selector: '.story', startAt: later(29.3) / L, targetAt: later(29.55) / L, anchor: '#join' },
];

/**
 * Telefonda film ekrandan geniş olduğu için yanlardan kırpılır. Her film için [film zamanı 0..1, yatay odak 0..1]
 * anahtarları: odak, görüntünün ekran ortasına gelen yatay noktasıdır. (world6 kareleri bitince ayarlanır.)
 */
export const MOBILE_FOCUS = {
  // world7 (mermer film). Telefon karenin yalnızca dar bir dikey şeridini görür; odak konuyu izler:
  // yolcu ve perde (0,66) · pelerin (0,6) · Iris (0,52) · ipi tutan el ve ip (0,6) · ip dalışı (0,5-0,55) · yolcu (0,5)
  // yazıcı: mum ile yüz arası (0,42), sonra mühür (0,5) · at önce sağda (0,6), sonra ortada (0,5; iniş görseli de ortadan başlar).
  world: [[0, 0.66], [0.075, 0.6], [0.103, 0.52], [0.15, 0.52], [0.185, 0.6], [0.225, 0.62], [0.26, 0.5], [0.3, 0.55], [0.37, 0.52], [0.44, 0.5], [0.52, 0.42], [0.59, 0.5], [0.74, 0.5], [0.777, 0.6], [0.85, 0.53], [0.92, 0.5], [1, 0.5]],
  eller: [[0, 0.62], [0.5, 0.5], [1, 0.4]],
  davet: [[0, 0.5], [0.7, 0.55], [1, 0.72]],
};
