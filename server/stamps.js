/**
 * Pul Defteri: basamaklı seriler halinde kazanılan pullar.
 * Her seri tek bir sayaca bakar (ulaşan kart, km, il ...); basamak açıldıkça sıradaki hedef görünür.
 * Pul, kart gönderilince değil alıcısı damgalayınca kazanılır.
 */

// Seri → [pul kimliği, hedef]. İlk sekiz kimlik eski tek basamaklı pullardır; adları korunur.
export const STAMP_SERIES = [
  { id: 'road', metric: 'completed', tiers: [['first_wind', 1], ['slow_road', 3], ['messenger_circle', 10], ['road_25', 25], ['road_50', 50], ['road_100', 100]] },
  { id: 'distance', metric: 'totalKm', tiers: [['far_horizon', 2500], ['km_10000', 10000], ['km_20000', 20000], ['km_40000', 40000], ['km_100000', 100000]] },
  { id: 'provinces', metric: 'trCities', tiers: [['anatolian_arc', 3], ['tr_10', 10], ['tr_25', 25], ['tr_50', 50], ['tr_81', 81]] },
  { id: 'cities', metric: 'cities', tiers: [['seven_colors', 3], ['cities_10', 10], ['cities_25', 25], ['cities_50', 50]] },
  { id: 'countries', metric: 'countries', tiers: [['across_seas', 1], ['countries_3', 3], ['countries_5', 5], ['countries_10', 10], ['countries_20', 20]] },
  { id: 'continents', metric: 'continents', tiers: [['continents_2', 2], ['continents_4', 4], ['continents_6', 6]] },
  { id: 'ink', metric: 'notesOrPhotos', tiers: [['ink_keeper', 2], ['ink_10', 10], ['ink_25', 25]] },
  { id: 'months', metric: 'monthStreak', tiers: [['months_3', 3], ['months_6', 6], ['months_12', 12]] },
  { id: 'swift', metric: 'swift', tiers: [['swift_post', 1]] },
  { id: 'longway', metric: 'longWay', tiers: [['long_way', 1]] },
  { id: 'penpal', metric: 'penpals', optional: true, tiers: [['first_penpal', 1]] },
];

const CONTINENTS = {
  AF: 'DZ AO BJ BW BF BI CM CV CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW',
  EU: 'AD AL AT BA BE BG BY CH CY CZ DE DK EE ES FI FR GB GR HR HU IE IS IT LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SK SM UA VA XK',
  AS: 'AE AF AM AZ BD BH BN BT CN GE HK ID IL IN IQ IR JO JP KG KH KP KR KW KZ LA LB LK MM MN MO MV MY NP OM PH PK PS QA SA SG SY TH TJ TL TM TR TW UZ VN YE',
  NA: 'AG BB BS BZ CA CR CU DM DO GD GT HN HT JM KN LC MX NI PA SV TT US VC',
  SA: 'AR BO BR CL CO EC GY PE PY SR UY VE',
  OC: 'AU FJ FM KI MH NR NZ PG PW SB TO TV VU WS',
};
const CONTINENT_OF = {};
for (const [continent, codes] of Object.entries(CONTINENTS)) {
  for (const code of codes.split(' ')) CONTINENT_OF[code] = continent;
}

/** İki harfli ülke kodunun kıtası; bilinmeyen kod için null. */
export function continentOf(country) {
  return CONTINENT_OF[String(country || '').toUpperCase()] || null;
}

/** 'YYYY-MM' anahtarlarından üst üste gelen en uzun ay dizisi. */
export function longestMonthStreak(monthKeys) {
  const months = [...new Set(monthKeys)]
    .map((key) => {
      const [y, m] = key.split('-').map(Number);
      return y * 12 + (m - 1);
    })
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  let prev = null;
  for (const month of months) {
    run = prev !== null && month === prev + 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = month;
  }
  return best;
}

/**
 * Sayaçlardan pul defterini kurar.
 *   metrics → { completed, totalKm, trCities, cities, countries, continents, notesOrPhotos,
 *               monthStreak, swift, longWay, penpals }
 *   showOptional → isteğe bağlı seriler (mektup arkadaşı) henüz hiç kazanılmamışken de gösterilsin mi
 * Döner: { series, stamps (düz liste), next (en yakın hedef) }
 */
export function buildStampBook(metrics, { showOptional = false } = {}) {
  const series = [];
  const stamps = [];
  let next = null;

  for (const def of STAMP_SERIES) {
    const value = Math.max(0, Math.floor(Number(metrics[def.metric]) || 0));
    if (def.optional && !showOptional && value < def.tiers[0][1]) continue;

    const tiers = def.tiers.map(([id, target], index) => ({
      id,
      series: def.id,
      tier: index + 1,
      tiers: def.tiers.length,
      target,
      progress: Math.min(value, target),
      unlocked: value >= target,
    }));
    const upcoming = tiers.find((tier) => !tier.unlocked) || null;
    series.push({
      id: def.id,
      value,
      earned: tiers.filter((tier) => tier.unlocked).length,
      total: tiers.length,
      nextId: upcoming ? upcoming.id : null,
      tiers,
    });
    stamps.push(...tiers);

    if (upcoming) {
      const ratio = upcoming.progress / upcoming.target;
      // En yakın hedef; eşitlikte daha küçük hedef (daha ulaşılabilir olan) öne geçer.
      if (!next || ratio > next.ratio || (ratio === next.ratio && upcoming.target < next.stamp.target)) {
        next = { ratio, stamp: upcoming };
      }
    }
  }

  return { series, stamps, next: next ? { ...next.stamp, remaining: next.stamp.target - next.stamp.progress } : null };
}

/** Yeni açılan pulları kaydeder ve üyenin henüz görmediklerini döndürür. */
export async function syncEarnedStamps(db, userId, stamps) {
  const unlocked = stamps.filter((stamp) => stamp.unlocked).map((stamp) => stamp.id);
  if (unlocked.length > 0) {
    // Tek komut: daha önce kazanılmış pullar olduğu gibi kalır (kazanma zamanı değişmez).
    await db.run(
      `INSERT INTO user_stamps (user_id, stamp_id)
       SELECT $1, unnest($2::text[])
       ON CONFLICT DO NOTHING`,
      [userId, unlocked],
    );
  }
  const rows = await db.all('SELECT stamp_id, earned_at, seen_at FROM user_stamps WHERE user_id = $1', [userId]);
  const byId = new Map(rows.map((row) => [row.stamp_id, row]));
  for (const stamp of stamps) {
    const row = byId.get(stamp.id);
    stamp.earnedAt = stamp.unlocked && row ? row.earned_at : null;
  }
  return stamps.filter((stamp) => stamp.unlocked && byId.get(stamp.id) && !byId.get(stamp.id).seen_at);
}

export async function markStampsSeen(db, userId) {
  await db.run('UPDATE user_stamps SET seen_at = now() WHERE user_id = $1 AND seen_at IS NULL', [userId]);
}
