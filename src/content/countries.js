// Ülke seçimi: sunucu iki harfli ISO 3166-1 kodu saklar (TR, DE, PT ...).
// Adlar tarayıcının kendi sözlüğünden (Intl.DisplayNames) seçili dilde üretilir.
export const COUNTRY_CODES = (
  'AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ ' +
  'CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET ' +
  'FI FJ FM FR GA GB GD GE GH GM GN GQ GR GT GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT ' +
  'JM JO JP KE KG KH KI KM KN KP KR KW KZ LA LB LC LI LK LR LS LT LU LV LY ' +
  'MA MC MD ME MG MH MK ML MM MN MO MR MT MU MV MW MX MY MZ NA NE NG NI NL NO NP NR NZ ' +
  'OM PA PE PG PH PK PL PS PT PW PY QA RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ ' +
  'TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VN VU WS XK YE ZA ZM ZW'
).split(' ');

const cache = {};

/** Seçili dilde ada göre sıralı [{ code, name }] listesi. */
export function countryOptions(lang) {
  if (cache[lang]) return cache[lang];
  let names = null;
  try {
    names = new Intl.DisplayNames([lang], { type: 'region' });
  } catch {
    /* eski tarayıcı: kodlar gösterilir */
  }
  const list = COUNTRY_CODES.map((code) => {
    let name = code;
    try {
      name = names?.of(code) || code;
    } catch {
      /* bilinmeyen kod */
    }
    return { code, name };
  });
  const collator = new Intl.Collator(lang);
  list.sort((a, b) => collator.compare(a.name, b.name));
  cache[lang] = list;
  return list;
}

/** Kayıtlı değer geçerli bir kodsa onu, değilse boş döndürür (eski, elle yazılmış değerler için). */
export function normalizeCountry(value) {
  const code = String(value || '').trim().toUpperCase();
  return COUNTRY_CODES.includes(code) ? code : '';
}
