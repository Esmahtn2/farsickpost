/**
 * Şehir düzeyi koordinat sözlüğü, mesafe hesabı ve Pul Defteri değerlendiricisi.
 * Mahremiyet kuralı: yalnızca şehir merkezi (veya ülke başkenti) koordinatları
 * kullanılır; hiçbir zaman sokak/ev koordinatı hesaplanmaz.
 */

const CITY_COORDS = {
  // Türkiye
  istanbul: [41.01, 28.97],
  ankara: [39.93, 32.86],
  izmir: [38.42, 27.14],
  eskisehir: [39.77, 30.52],
  bursa: [40.19, 29.06],
  antalya: [36.89, 30.71],
  adana: [37.0, 35.32],
  gaziantep: [37.06, 37.38],
  konya: [37.87, 32.49],
  trabzon: [41.0, 39.72],
  samsun: [41.29, 36.33],
  mugla: [37.21, 28.36],
  bodrum: [37.04, 27.43],
  fethiye: [36.62, 29.11],
  canakkale: [40.15, 26.41],
  edirne: [41.68, 26.56],
  denizli: [37.77, 29.09],
  kayseri: [38.73, 35.48],
  mersin: [36.81, 34.64],
  diyarbakir: [37.91, 40.23],
  van: [38.49, 43.38],
  erzurum: [39.9, 41.27],
  mardin: [37.31, 40.73],
  sanliurfa: [37.16, 38.79],
  nevsehir: [38.62, 34.71],
  hatay: [36.2, 36.16],
  antakya: [36.2, 36.16],
  balikesir: [39.65, 27.89],
  kocaeli: [40.77, 29.94],
  izmit: [40.77, 29.94],
  sakarya: [40.78, 30.4],
  tekirdag: [40.98, 27.51],
  rize: [41.02, 40.52],
  ordu: [40.98, 37.88],
  malatya: [38.35, 38.31],
  sivas: [39.75, 37.02],
  kars: [40.6, 43.1],
  sinop: [42.03, 35.15],
  amasya: [40.65, 35.83],
  aydin: [37.85, 27.85],
  manisa: [38.61, 27.43],
  afyonkarahisar: [38.76, 30.54],
  bolu: [40.73, 31.61],
  yalova: [40.65, 29.27],
  bartin: [41.63, 32.34],
  artvin: [41.18, 41.82],
  giresun: [40.91, 38.39],
  elazig: [38.67, 39.22],
  isparta: [37.76, 30.55],
  kahramanmaras: [37.58, 36.93],
  zonguldak: [41.45, 31.79],
  kastamonu: [41.39, 33.78],

  // Avrupa & Akdeniz
  lisbon: [38.72, -9.14],
  lisboa: [38.72, -9.14],
  lizbon: [38.72, -9.14],
  porto: [41.15, -8.61],
  madrid: [40.42, -3.7],
  barcelona: [41.39, 2.17],
  paris: [48.86, 2.35],
  lyon: [45.76, 4.84],
  marseille: [43.3, 5.37],
  london: [51.51, -0.13],
  londra: [51.51, -0.13],
  edinburgh: [55.95, -3.19],
  dublin: [53.35, -6.26],
  berlin: [52.52, 13.41],
  munich: [48.14, 11.58],
  hamburg: [53.55, 9.99],
  amsterdam: [52.37, 4.9],
  rotterdam: [51.92, 4.48],
  brussels: [50.85, 4.35],
  bruksel: [50.85, 4.35],
  rome: [41.9, 12.5],
  roma: [41.9, 12.5],
  milan: [45.46, 9.19],
  milano: [45.46, 9.19],
  florence: [43.77, 11.25],
  venice: [45.44, 12.32],
  vienna: [48.21, 16.37],
  viyana: [48.21, 16.37],
  prague: [50.08, 14.44],
  prag: [50.08, 14.44],
  zurich: [47.37, 8.54],
  geneva: [46.2, 6.14],
  athens: [37.98, 23.73],
  atina: [37.98, 23.73],
  thessaloniki: [40.64, 22.94],
  selanik: [40.64, 22.94],
  warsaw: [52.23, 21.01],
  krakow: [50.06, 19.94],
  budapest: [47.5, 19.04],
  bucharest: [44.43, 26.1],
  sofia: [42.7, 23.32],
  belgrade: [44.82, 20.46],
  stockholm: [59.33, 18.07],
  oslo: [59.91, 10.75],
  copenhagen: [55.68, 12.57],
  helsinki: [60.17, 24.94],
  reykjavik: [64.15, -21.94],
  tbilisi: [41.72, 44.83],
  tiflis: [41.72, 44.83],
  baku: [40.41, 49.87],
  nicosia: [35.19, 33.38],
  lefkosa: [35.19, 33.38],

  // Dünya
  tokyo: [35.68, 139.69],
  kyoto: [35.01, 135.77],
  osaka: [34.69, 135.5],
  seoul: [37.57, 126.98],
  taipei: [25.03, 121.57],
  singapore: [1.35, 103.82],
  bangkok: [13.76, 100.5],
  sydney: [-33.87, 151.21],
  melbourne: [-37.81, 144.96],
  'new york': [40.71, -74.01],
  'san francisco': [37.77, -122.42],
  chicago: [41.88, -87.63],
  boston: [42.36, -71.06],
  seattle: [47.61, -122.33],
  toronto: [43.65, -79.38],
  montreal: [45.5, -73.57],
  vancouver: [49.28, -123.12],
  'mexico city': [19.43, -99.13],
  'buenos aires': [-34.6, -58.38],
  'rio de janeiro': [-22.91, -43.17],
  'sao paulo': [-23.55, -46.63],
  cairo: [30.04, 31.24],
  kahire: [30.04, 31.24],
  'cape town': [-33.92, 18.42],
};

const COUNTRY_FALLBACK = {
  TR: [39.93, 32.86],
  PT: [38.72, -9.14],
  ES: [40.42, -3.7],
  FR: [48.86, 2.35],
  GB: [51.51, -0.13],
  UK: [51.51, -0.13],
  DE: [52.52, 13.41],
  NL: [52.37, 4.9],
  BE: [50.85, 4.35],
  IT: [41.9, 12.5],
  AT: [48.21, 16.37],
  CZ: [50.08, 14.44],
  CH: [46.95, 7.45],
  GR: [37.98, 23.73],
  PL: [52.23, 21.01],
  HU: [47.5, 19.04],
  RO: [44.43, 26.1],
  BG: [42.7, 23.32],
  SE: [59.33, 18.07],
  NO: [59.91, 10.75],
  DK: [55.68, 12.57],
  FI: [60.17, 24.94],
  IE: [53.35, -6.26],
  IS: [64.15, -21.94],
  GE: [41.72, 44.83],
  AZ: [40.41, 49.87],
  CY: [35.19, 33.38],
  JP: [35.68, 139.69],
  KR: [37.57, 126.98],
  TW: [25.03, 121.57],
  SG: [1.35, 103.82],
  AU: [-33.87, 151.21],
  US: [40.71, -74.01],
  CA: [43.65, -79.38],
  MX: [19.43, -99.13],
  AR: [-34.6, -58.38],
  BR: [-22.91, -43.17],
  EG: [30.04, 31.24],
  ZA: [-33.92, 18.42],
};

function normalizeKey(value) {
  return String(value || '')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

/** Şehir ve ülke kodundan yalnızca şehir düzeyi [lat, lon] döndürür. */
export function resolveCityCoords(city, country = 'TR') {
  const key = normalizeKey(city);
  if (key && CITY_COORDS[key]) {
    const [lat, lon] = CITY_COORDS[key];
    return { lat, lon };
  }
  const cc = String(country || 'TR')
    .trim()
    .toUpperCase();
  if (COUNTRY_FALLBACK[cc]) {
    const [lat, lon] = COUNTRY_FALLBACK[cc];
    return { lat, lon };
  }
  return { lat: 39.93, lon: 32.86 };
}

/** İki koordinat arasındaki büyük çember mesafesi (km). */
export function distanceKm(a, b) {
  if (!a || !b) return 0;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return Math.round(6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)));
}

/**
 * Sent by Iris Pul Defteri: kilometre taşlarına göre kazanılan özgün pullar.
 */
export function computeStamps({
  completedCount,
  totalKm,
  uniqueCities,
  internationalCount,
  trCitiesCount,
  notesOrPhotosCount,
}) {
  return [
    {
      id: 'first_wind',
      unlocked: completedCount >= 1,
      progress: Math.min(completedCount, 1),
      target: 1,
    },
    {
      id: 'slow_road',
      unlocked: completedCount >= 3,
      progress: Math.min(completedCount, 3),
      target: 3,
    },
    {
      id: 'across_seas',
      unlocked: internationalCount >= 1,
      progress: Math.min(internationalCount, 1),
      target: 1,
    },
    {
      id: 'far_horizon',
      unlocked: totalKm >= 2500,
      progress: Math.min(totalKm, 2500),
      target: 2500,
    },
    {
      id: 'seven_colors',
      unlocked: uniqueCities >= 3,
      progress: Math.min(uniqueCities, 3),
      target: 3,
    },
    {
      id: 'ink_keeper',
      unlocked: notesOrPhotosCount >= 2,
      progress: Math.min(notesOrPhotosCount, 2),
      target: 2,
    },
    {
      id: 'anatolian_arc',
      unlocked: trCitiesCount >= 3,
      progress: Math.min(trCitiesCount, 3),
      target: 3,
    },
    {
      id: 'messenger_circle',
      unlocked: completedCount >= 10,
      progress: Math.min(completedCount, 10),
      target: 10,
    },
  ];
}
