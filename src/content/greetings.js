// Selamlaşma sözlüğü: ülke kodu (ISO 3166-1) başına o ülkede en yaygın dilde
// kısa bir selam ve teşekkür. Latin dışı yazılarda özgün yazı (script) ve
// Latin harfli okunuş (roman) birlikte verilir. Birden çok dilli ülkelerde en
// yaygın dil seçildi ve adı yazıldı. Okunuş ipucu (hint) yalnızca gerçekten
// yardımcı olduğu yerde var.
//
// Alanlar: lang { tr, en }: dilin adı; hello / thanks: { text, roman? };
// hint?: { tr, en } okunuş; note?: { tr, en } kısa not

const ENGLISH = {
  lang: { tr: 'İngilizce', en: 'English' },
  hello: { text: 'Hello' },
  thanks: { text: 'Thank you' },
};

const SPANISH = {
  lang: { tr: 'İspanyolca', en: 'Spanish' },
  hello: { text: 'Hola' },
  thanks: { text: 'Gracias' },
};

const GERMAN = {
  lang: { tr: 'Almanca', en: 'German' },
  hello: { text: 'Hallo' },
  thanks: { text: 'Danke' },
};

const PORTUGUESE = {
  lang: { tr: 'Portekizce', en: 'Portuguese' },
  hello: { text: 'Olá' },
  thanks: { text: 'Obrigado' },
  note: {
    tr: 'Kadınlar teşekkürü "Obrigada" diye yazar.',
    en: 'Women usually write "Obrigada".',
  },
};

const DUTCH = {
  lang: { tr: 'Felemenkçe', en: 'Dutch' },
  hello: { text: 'Hallo' },
  thanks: { text: 'Dank je wel' },
  hint: { tr: 'dank ye vel', en: 'dahnk yuh vel' },
};

const ARABIC = {
  lang: { tr: 'Arapça', en: 'Arabic' },
  hello: { text: 'مرحبا', roman: 'Marhaba' },
  thanks: { text: 'شكرا', roman: 'Shukran' },
};

const GREEK = {
  lang: { tr: 'Yunanca', en: 'Greek' },
  hello: { text: 'Γεια σας', roman: 'Yia sas' },
  thanks: { text: 'Ευχαριστώ', roman: 'Efcharistó' },
  hint: { tr: 'efharistó', en: 'ef-khah-ree-STOH' },
};

const MANDARIN_SIMPLIFIED = {
  lang: { tr: 'Çince (Mandarin)', en: 'Mandarin Chinese' },
  hello: { text: '你好', roman: 'Nǐ hǎo' },
  thanks: { text: '谢谢', roman: 'Xièxie' },
  hint: { tr: 'ni hao; şiye şiye', en: 'nee how; shyeh-shyeh' },
};

export const GREETINGS = {
  TR: {
    lang: { tr: 'Türkçe', en: 'Turkish' },
    hello: { text: 'Merhaba' },
    thanks: { text: 'Teşekkürler' },
  },
  AZ: {
    lang: { tr: 'Azerbaycan Türkçesi', en: 'Azerbaijani' },
    hello: { text: 'Salam' },
    thanks: { text: 'Təşəkkür edirəm' },
  },
  DE: GERMAN,
  AT: GERMAN,
  CH: {
    lang: { tr: 'İsviçre Almancası', en: 'Swiss German' },
    hello: { text: 'Grüezi' },
    thanks: { text: 'Merci vielmal' },
    hint: { tr: 'grüetsi; mersi filmal', en: 'GROO-ets-ee; MER-see FEEL-mahl' },
  },
  LI: GERMAN,
  FR: {
    lang: { tr: 'Fransızca', en: 'French' },
    hello: { text: 'Bonjour' },
    thanks: { text: 'Merci' },
  },
  LU: {
    lang: { tr: 'Lüksemburgca', en: 'Luxembourgish' },
    hello: { text: 'Moien' },
    thanks: { text: 'Merci' },
  },
  BE: DUTCH,
  NL: DUTCH,
  ES: SPANISH,
  IT: {
    lang: { tr: 'İtalyanca', en: 'Italian' },
    hello: { text: 'Ciao' },
    thanks: { text: 'Grazie' },
  },
  MT: {
    lang: { tr: 'Maltaca', en: 'Maltese' },
    hello: { text: 'Bonġu' },
    thanks: { text: 'Grazzi' },
  },
  PT: PORTUGUESE,
  BR: PORTUGUESE,
  GB: ENGLISH,
  IE: ENGLISH,
  US: ENGLISH,
  CA: ENGLISH,
  AU: ENGLISH,
  NZ: ENGLISH,
  SE: {
    lang: { tr: 'İsveççe', en: 'Swedish' },
    hello: { text: 'Hej' },
    thanks: { text: 'Tack' },
  },
  NO: {
    lang: { tr: 'Norveççe', en: 'Norwegian' },
    hello: { text: 'Hei' },
    thanks: { text: 'Takk' },
  },
  DK: {
    lang: { tr: 'Danca', en: 'Danish' },
    hello: { text: 'Hej' },
    thanks: { text: 'Tak' },
  },
  FI: {
    lang: { tr: 'Fince', en: 'Finnish' },
    hello: { text: 'Hei' },
    thanks: { text: 'Kiitos' },
  },
  IS: {
    lang: { tr: 'İzlandaca', en: 'Icelandic' },
    hello: { text: 'Halló' },
    thanks: { text: 'Takk' },
  },
  EE: {
    lang: { tr: 'Estonca', en: 'Estonian' },
    hello: { text: 'Tere' },
    thanks: { text: 'Aitäh' },
  },
  LV: {
    lang: { tr: 'Letonca', en: 'Latvian' },
    hello: { text: 'Sveiki' },
    thanks: { text: 'Paldies' },
  },
  LT: {
    lang: { tr: 'Litvanca', en: 'Lithuanian' },
    hello: { text: 'Labas' },
    thanks: { text: 'Ačiū' },
    hint: { tr: 'açu', en: 'AH-choo' },
  },
  PL: {
    lang: { tr: 'Lehçe', en: 'Polish' },
    hello: { text: 'Cześć' },
    thanks: { text: 'Dziękuję' },
    hint: { tr: 'çeşç; cenkuye', en: 'cheshch; jen-KOO-yeh' },
  },
  CZ: {
    lang: { tr: 'Çekçe', en: 'Czech' },
    hello: { text: 'Ahoj' },
    thanks: { text: 'Děkuji' },
    hint: { tr: 'ahoy; dyekuyi', en: 'AH-hoy; DYEH-koo-yee' },
  },
  SK: {
    lang: { tr: 'Slovakça', en: 'Slovak' },
    hello: { text: 'Ahoj' },
    thanks: { text: 'Ďakujem' },
    hint: { tr: 'ahoy; dyakuyem', en: 'AH-hoy; DYAH-koo-yem' },
  },
  HU: {
    lang: { tr: 'Macarca', en: 'Hungarian' },
    hello: { text: 'Szia' },
    thanks: { text: 'Köszönöm' },
    hint: { tr: 'sia; kösönöm', en: 'SEE-yah; KUH-suh-nuhm' },
  },
  RO: {
    lang: { tr: 'Romence', en: 'Romanian' },
    hello: { text: 'Bună' },
    thanks: { text: 'Mulțumesc' },
    hint: { tr: 'bune; multsumesk', en: 'BOO-nuh; mool-tsoo-MESK' },
  },
  MD: {
    lang: { tr: 'Romence', en: 'Romanian' },
    hello: { text: 'Bună' },
    thanks: { text: 'Mulțumesc' },
    hint: { tr: 'bune; multsumesk', en: 'BOO-nuh; mool-tsoo-MESK' },
  },
  BG: {
    lang: { tr: 'Bulgarca', en: 'Bulgarian' },
    hello: { text: 'Здравей', roman: 'Zdravey' },
    thanks: { text: 'Благодаря', roman: 'Blagodarya' },
  },
  GR: GREEK,
  CY: GREEK,
  HR: {
    lang: { tr: 'Hırvatça', en: 'Croatian' },
    hello: { text: 'Bok' },
    thanks: { text: 'Hvala' },
  },
  BA: {
    lang: { tr: 'Boşnakça', en: 'Bosnian' },
    hello: { text: 'Zdravo' },
    thanks: { text: 'Hvala' },
  },
  RS: {
    lang: { tr: 'Sırpça', en: 'Serbian' },
    hello: { text: 'Здраво', roman: 'Zdravo' },
    thanks: { text: 'Хвала', roman: 'Hvala' },
  },
  ME: {
    lang: { tr: 'Karadağca', en: 'Montenegrin' },
    hello: { text: 'Zdravo' },
    thanks: { text: 'Hvala' },
  },
  SI: {
    lang: { tr: 'Slovence', en: 'Slovene' },
    hello: { text: 'Živijo' },
    thanks: { text: 'Hvala' },
  },
  MK: {
    lang: { tr: 'Makedonca', en: 'Macedonian' },
    hello: { text: 'Здраво', roman: 'Zdravo' },
    thanks: { text: 'Благодарам', roman: 'Blagodaram' },
  },
  AL: {
    lang: { tr: 'Arnavutça', en: 'Albanian' },
    hello: { text: 'Përshëndetje' },
    thanks: { text: 'Faleminderit' },
  },
  UA: {
    lang: { tr: 'Ukraynaca', en: 'Ukrainian' },
    hello: { text: 'Привіт', roman: 'Pryvit' },
    thanks: { text: 'Дякую', roman: 'Dyakuyu' },
  },
  RU: {
    lang: { tr: 'Rusça', en: 'Russian' },
    hello: { text: 'Привет', roman: 'Privet' },
    thanks: { text: 'Спасибо', roman: 'Spasibo' },
  },
  GE: {
    lang: { tr: 'Gürcüce', en: 'Georgian' },
    hello: { text: 'გამარჯობა', roman: 'Gamarjoba' },
    thanks: { text: 'მადლობა', roman: 'Madloba' },
  },
  AM: {
    lang: { tr: 'Ermenice', en: 'Armenian' },
    hello: { text: 'Բարև', roman: 'Barev' },
    thanks: { text: 'Շնորհակալություն', roman: 'Shnorhakalutyun' },
  },
  IL: {
    lang: { tr: 'İbranice', en: 'Hebrew' },
    hello: { text: 'שלום', roman: 'Shalom' },
    thanks: { text: 'תודה', roman: 'Toda' },
  },
  EG: ARABIC,
  MA: ARABIC,
  TN: ARABIC,
  JO: ARABIC,
  AE: ARABIC,
  JP: {
    lang: { tr: 'Japonca', en: 'Japanese' },
    hello: { text: 'こんにちは', roman: 'Konnichiwa' },
    thanks: { text: 'ありがとう', roman: 'Arigatō' },
  },
  KR: {
    lang: { tr: 'Korece', en: 'Korean' },
    hello: { text: '안녕하세요', roman: 'Annyeonghaseyo' },
    thanks: { text: '감사합니다', roman: 'Gamsahamnida' },
  },
  CN: MANDARIN_SIMPLIFIED,
  SG: ENGLISH,
  TW: {
    lang: { tr: 'Çince (Mandarin)', en: 'Mandarin Chinese' },
    hello: { text: '你好', roman: 'Nǐ hǎo' },
    thanks: { text: '謝謝', roman: 'Xièxie' },
    hint: { tr: 'ni hao; şiye şiye', en: 'nee how; shyeh-shyeh' },
  },
  HK: {
    lang: { tr: 'Kantonca', en: 'Cantonese' },
    hello: { text: '你好', roman: 'Néih hóu' },
    thanks: { text: '多謝', roman: 'Dō jeh' },
  },
  IN: {
    lang: { tr: 'Hintçe', en: 'Hindi' },
    hello: { text: 'नमस्ते', roman: 'Namaste' },
    thanks: { text: 'धन्यवाद', roman: 'Dhanyavaad' },
  },
  TH: {
    lang: { tr: 'Tayca', en: 'Thai' },
    hello: { text: 'สวัสดี', roman: 'Sawatdi' },
    thanks: { text: 'ขอบคุณ', roman: 'Khop khun' },
  },
  VN: {
    lang: { tr: 'Vietnamca', en: 'Vietnamese' },
    hello: { text: 'Xin chào' },
    thanks: { text: 'Cảm ơn' },
    hint: { tr: 'sin çao; kam ın', en: 'sin chow; gahm uhn' },
  },
  ID: {
    lang: { tr: 'Endonezce', en: 'Indonesian' },
    hello: { text: 'Halo' },
    thanks: { text: 'Terima kasih' },
  },
  MY: {
    lang: { tr: 'Malayca', en: 'Malay' },
    hello: { text: 'Helo' },
    thanks: { text: 'Terima kasih' },
  },
  PH: {
    lang: { tr: 'Filipince', en: 'Filipino' },
    hello: { text: 'Kumusta' },
    thanks: { text: 'Salamat' },
  },
  MX: SPANISH,
  AR: SPANISH,
  CL: SPANISH,
  CO: SPANISH,
  PE: SPANISH,
  UY: SPANISH,
  VE: SPANISH,
  EC: SPANISH,
  CR: SPANISH,
  CU: SPANISH,
};

/** Bir ülke kodunun selamlaşma kaydını döndürür (yoksa null). */
export function greetingFor(country) {
  const code = String(country || '').trim().toUpperCase();
  return GREETINGS[code] || null;
}

/** Selamı yazılacak biçimde döndürür: Latin dışıysa "Konnichiwa (こんにちは)". */
export function phrase(entry) {
  if (!entry) return '';
  return entry.roman ? `${entry.roman} (${entry.text})` : entry.text;
}
