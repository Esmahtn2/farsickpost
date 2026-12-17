// Şehir ve ülke adlarını cümle içinde kullanmak için küçük yardımcılar.
// Türkçe ekler (Kars'tan, İzmir'e, Lyon'a) son ünlüye ve son harfe göre seçilir.

const VOWELS = 'aeıioöuü';
const BACK = 'aıou';
const HARD = 'fstkçşhp';

const nameCache = {};

/** İki harfli ülke kodunu seçili dilde ada çevirir (bilinmeyen kodda boş döner). */
export function countryName(code, lang) {
  const cc = String(code || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc)) return '';
  if (lang === 'tr' && cc === 'US') return 'ABD';
  if (lang === 'en' && cc === 'US') return 'the United States';
  if (lang === 'en' && cc === 'GB') return 'the United Kingdom';
  if (lang === 'en' && cc === 'NL') return 'the Netherlands';
  try {
    nameCache[lang] = nameCache[lang] || new Intl.DisplayNames([lang], { type: 'region' });
    const name = nameCache[lang].of(cc);
    return name && name !== cc ? name : '';
  } catch {
    return '';
  }
}

function lower(text) {
  return String(text).toLocaleLowerCase('tr');
}

// Kısaltmalar harf harf okunur: ABD "abede", AB "abe".
const SPOKEN = { ABD: 'abede', AB: 'abe', BAE: 'bea', KKTC: 'kakate' };

function soundOf(name) {
  const trimmed = String(name || '').trim();
  return lower(SPOKEN[trimmed] || trimmed);
}

function lastVowel(sound) {
  for (let i = sound.length - 1; i >= 0; i -= 1) {
    if (VOWELS.includes(sound[i])) return sound[i];
  }
  return 'e';
}

/** "Amerika Birleşik Devletleri" gibi iyelikli adlar ekten önce "n" alır. */
function hasPossessive(name) {
  return /(leri|ları|si|sı|su|sü)$/.test(lower(String(name).trim())) && /\s/.test(String(name).trim());
}

function suffix(name, kind) {
  const trimmed = String(name || '').trim();
  if (!trimmed) return '';
  const sound = soundOf(trimmed);
  const back = BACK.includes(lastVowel(sound));
  const last = sound[sound.length - 1];
  const endsVowel = VOWELS.includes(last);
  const n = hasPossessive(trimmed) ? 'n' : '';
  let ending;
  if (kind === 'dative') {
    ending = n ? `${n}${back ? 'a' : 'e'}` : `${endsVowel ? 'y' : ''}${back ? 'a' : 'e'}`;
  } else {
    // ablative
    const d = !n && HARD.includes(last) ? 't' : 'd';
    ending = `${n}${d}${back ? 'an' : 'en'}`;
  }
  return `${trimmed}'${ending}`;
}

/** Kars → Kars'tan, İzmir → İzmir'den */
export function trFrom(name) {
  return suffix(name, 'ablative');
}

/** Lyon → Lyon'a, İzmir → İzmir'e, Roma → Roma'ya */
export function trTo(name) {
  return suffix(name, 'dative');
}

/** Bir yer için gösterilecek ad: şehir varsa şehir, yoksa ülke adı. */
export function placeLabel(city, country, lang) {
  const c = String(city || '').trim();
  if (c && c !== '—') return c;
  return countryName(country, lang);
}

/**
 * "Kars'tan İzmir'e" / "From Kars to İzmir". Taraflardan biri bilinmiyorsa
 * yalnızca bilinen yön yazılır; ikisi de yoksa boş döner.
 */
export function routePhrase(from, to, lang) {
  if (lang === 'tr') {
    if (from && to) return `${trFrom(from)} ${trTo(to)}`;
    if (from) return trFrom(from);
    if (to) return trTo(to);
    return '';
  }
  if (from && to) return `From ${from} to ${to}`;
  if (from) return `From ${from}`;
  if (to) return `To ${to}`;
  return '';
}
