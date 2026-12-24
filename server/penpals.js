import { decryptAddress } from './crypto.js';

/**
 * Mektup arkadaşlığı: isteğe bağlı bir tanıştırma.
 *  - Tam üye listesi yok; her üyeye haftada birkaç önerilen profil gösterilir.
 *  - Üye, önerilen birine tek seferlik kısa notla istek atar.
 *  - Karşı taraf kabul ederse iki taraf birbirinin adresini görür; geçerse bildirim gitmez.
 *  - Sohbet, sıra takibi, hatırlatma ya da yazışma kaydı tutulmaz.
 */
export const PENPAL = {
  SUGGESTIONS_PER_WEEK: 6,
  NOTE_MIN: 10,
  NOTE_MAX: 280,
  MAX_PENDING_OUT: 3, // aynı anda bekleyen istek
  WEEKLY_REQUESTS: 5, // son 7 günde gönderilen istek
  INBOX_CAP: 5, // bu kadar bekleyen isteği olan üye önerilerden çıkar
  REQUEST_DAYS: 14, // yanıtlanmayan istek bu kadar günde düşer
  MAX_LANGUAGES: 4,
};

export const PENPAL_LANGUAGES = ['TR', 'EN', 'DE', 'FR', 'ES', 'IT', 'PT', 'NL', 'RU', 'AR', 'JA', 'KO'];
export const PENPAL_LEVELS = ['fluent', 'ok', 'learning'];
export const PENPAL_LENGTHS = ['short', 'medium', 'long'];
export const PENPAL_PACES = ['monthly', 'slow', 'any'];
export const PENPAL_REPORT_REASONS = ['inappropriate', 'spam', 'unsafe', 'other'];

const LEVEL_WEIGHT = { fluent: 3, ok: 2, learning: 1 };

class PenpalError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}
const fail = (code) => {
  throw new PenpalError(code);
};
export const isPenpalError = (err) => err instanceof PenpalError;

/** Haftanın anahtarı: o haftanın pazartesi günü (UTC), YYYY-MM-DD. */
export function weekKey(now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const sinceMonday = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - sinceMonday);
  return d.toISOString().slice(0, 10);
}

export function parseLanguages(text) {
  try {
    const list = JSON.parse(text || '[]');
    return cleanLanguages(list);
  } catch {
    return [];
  }
}

export function cleanLanguages(input) {
  if (!Array.isArray(input)) return [];
  const seen = new Set();
  const out = [];
  for (const item of input) {
    const code = String(item?.code || '').toUpperCase();
    const level = String(item?.level || '');
    if (!PENPAL_LANGUAGES.includes(code) || !PENPAL_LEVELS.includes(level) || seen.has(code)) continue;
    seen.add(code);
    out.push({ code, level });
    if (out.length >= PENPAL.MAX_LANGUAGES) break;
  }
  return out;
}

/** Kullanıcıdan gelen kimlik INTEGER sütununa sığan pozitif bir tam sayı mı? */
const isId = (n) => Number.isInteger(n) && n > 0 && n <= 2147483647;

async function hasAddress(db, userId) {
  return Boolean(await db.get('SELECT 1 AS x FROM addresses WHERE user_id = $1', [userId]));
}

function settingsOf(user) {
  return {
    open: Boolean(user.penpal_open),
    consented: Boolean(user.penpal_consent_at),
    languages: parseLanguages(user.penpal_languages),
    length: PENPAL_LENGTHS.includes(user.penpal_length) ? user.penpal_length : 'medium',
    pace: PENPAL_PACES.includes(user.penpal_pace) ? user.penpal_pace : 'any',
  };
}

/** Başka bir üyeye gösterilen mektup profili. Adres, e-posta ve fotoğraf içermez. */
function profileOf(row) {
  return {
    id: row.id,
    displayName: row.display_name,
    city: row.city,
    country: row.country,
    languages: parseLanguages(row.penpal_languages),
    length: PENPAL_LENGTHS.includes(row.penpal_length) ? row.penpal_length : 'medium',
    pace: PENPAL_PACES.includes(row.penpal_pace) ? row.penpal_pace : 'any',
    tastes: row.tastes || '',
    bio: row.bio || '',
  };
}

async function reconcile(db) {
  await db.run(
    `UPDATE penpal_requests
     SET status = 'expired', resolved_at = now()
     WHERE status IN ('pending', 'passed') AND created_at <= now() - make_interval(secs => $1::int * 86400)`,
    [PENPAL.REQUEST_DAYS],
  );
}

async function isBlockedPair(db, a, b) {
  return Boolean(
    await db.get(
      `SELECT 1 AS x FROM penpal_blocks
       WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1)`,
      [a, b],
    ),
  );
}

async function pairHasMatch(db, a, b) {
  return Boolean(
    await db.get(
      `SELECT 1 AS x FROM penpal_matches
       WHERE (user_a = $1 AND user_b = $2) OR (user_a = $2 AND user_b = $1)`,
      [a, b],
    ),
  );
}

function scopeAllows(me, other) {
  if (me.match_scope === 'domestic' && other.country !== me.country) return false;
  if (other.match_scope === 'domestic' && other.country !== me.country) return false;
  return true;
}

/** Ortak dillerde iki tarafın da en rahat olduğu düzey (0 = ortak dil yok). */
function commonLanguageScore(mine, theirs) {
  let best = 0;
  for (const a of mine) {
    const b = theirs.find((x) => x.code === a.code);
    if (b) best = Math.max(best, Math.min(LEVEL_WEIGHT[a.level], LEVEL_WEIGHT[b.level]));
  }
  return best;
}

function paceMatches(a, b) {
  return a === 'any' || b === 'any' || a === b;
}

/** Bu hafta için eksik önerileri tamamlar; var olan öneriler hafta boyunca değişmez. */
async function fillSuggestions(db, me, week) {
  const have = (
    await db.get('SELECT COUNT(*)::int AS n FROM penpal_suggestions WHERE user_id = $1 AND week_key = $2', [
      me.id,
      week,
    ])
  ).n;
  const need = PENPAL.SUGGESTIONS_PER_WEEK - have;
  if (need <= 0) return;

  const myLangs = parseLanguages(me.penpal_languages);
  const rows = await db.all(
    `SELECT u.*,
            EXISTS (SELECT 1 FROM penpal_suggestions s
                    WHERE s.user_id = $1 AND s.suggested_id = u.id) AS seen_before
     FROM users u
     WHERE u.penpal_open = 1 AND u.status = 'active' AND u.id != $1
       AND u.suspended_at IS NULL AND u.deleted_at IS NULL
       AND EXISTS (SELECT 1 FROM addresses a WHERE a.user_id = u.id)
       AND NOT EXISTS (SELECT 1 FROM penpal_suggestions s
                       WHERE s.user_id = $1 AND s.suggested_id = u.id AND s.week_key = $2)
       AND NOT EXISTS (SELECT 1 FROM penpal_blocks b
                       WHERE (b.blocker_id = u.id AND b.blocked_id = $1)
                          OR (b.blocker_id = $1 AND b.blocked_id = u.id))
       AND NOT EXISTS (SELECT 1 FROM penpal_requests r
                       WHERE (r.from_id = u.id AND r.to_id = $1)
                          OR (r.from_id = $1 AND r.to_id = u.id))
       AND NOT EXISTS (SELECT 1 FROM penpal_matches m
                       WHERE (m.user_a = u.id AND m.user_b = $1)
                          OR (m.user_a = $1 AND m.user_b = u.id))
       AND (SELECT COUNT(*) FROM penpal_requests r2
            WHERE r2.to_id = u.id AND r2.status = 'pending') < $3`,
    [me.id, week, PENPAL.INBOX_CAP],
  );

  const scored = [];
  for (const row of rows) {
    if (!scopeAllows(me, row)) continue;
    const lang = commonLanguageScore(myLangs, parseLanguages(row.penpal_languages));
    if (lang === 0) continue;
    let score = lang;
    if (row.penpal_length === me.penpal_length) score += 1.5;
    if (paceMatches(row.penpal_pace, me.penpal_pace)) score += 1;
    if (row.seen_before) score -= 3; // daha önce önerilenler sona kalır
    scored.push({ id: row.id, score: score + Math.random() * 0.9 });
  }
  scored.sort((a, b) => b.score - a.score);

  // Sırayla eklenir: seq sütunu önerilerin gösterilme sırasını tutar.
  for (const item of scored.slice(0, need)) {
    await db.run(
      'INSERT INTO penpal_suggestions (user_id, week_key, suggested_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
      [me.id, week, item.id],
    );
  }
}

async function listSuggestions(db, me) {
  const week = weekKey();
  await fillSuggestions(db, me, week);
  const rows = await db.all(
    `SELECT u.*,
            (SELECT r.status FROM penpal_requests r
             WHERE r.from_id = $1 AND r.to_id = u.id ORDER BY r.id DESC LIMIT 1) AS my_request
     FROM penpal_suggestions s
     INNER JOIN users u ON u.id = s.suggested_id
     WHERE s.user_id = $1 AND s.week_key = $2
       AND u.penpal_open = 1 AND u.status = 'active'
       AND u.suspended_at IS NULL AND u.deleted_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM penpal_blocks b
                       WHERE (b.blocker_id = u.id AND b.blocked_id = $1)
                          OR (b.blocker_id = $1 AND b.blocked_id = u.id))
       AND NOT EXISTS (SELECT 1 FROM penpal_requests r
                       WHERE r.from_id = u.id AND r.to_id = $1)
       AND NOT EXISTS (SELECT 1 FROM penpal_matches m
                       WHERE (m.user_a = u.id AND m.user_b = $1)
                          OR (m.user_a = $1 AND m.user_b = u.id))
     ORDER BY s.seq`,
    [me.id, week],
  );
  return rows.map((row) => ({
    ...profileOf(row),
    // Geçilen istek gönderene "bekliyor" görünür; ret bildirimi yoktur.
    requested: row.my_request === 'pending' || row.my_request === 'passed',
    closed: Boolean(row.my_request) && !['pending', 'passed'].includes(row.my_request),
  }));
}

function daysLeft(createdAt) {
  const created = new Date(createdAt).getTime();
  const left = PENPAL.REQUEST_DAYS - (Date.now() - created) / 86_400_000;
  return Math.max(1, Math.ceil(left));
}

async function limitsOf(db, me) {
  const row = await db.get(
    `SELECT
       (SELECT COUNT(*)::int FROM penpal_requests
         WHERE from_id = $1 AND status IN ('pending', 'passed')) AS pending_out,
       (SELECT COUNT(*)::int FROM penpal_requests
         WHERE from_id = $1 AND created_at > now() - make_interval(secs => 7 * 86400)) AS sent_this_week`,
    [me.id],
  );
  return {
    pendingOut: row.pending_out,
    maxPendingOut: PENPAL.MAX_PENDING_OUT,
    sentThisWeek: row.sent_this_week,
    weeklyRequests: PENPAL.WEEKLY_REQUESTS,
    noteMin: PENPAL.NOTE_MIN,
    noteMax: PENPAL.NOTE_MAX,
    requestDays: PENPAL.REQUEST_DAYS,
  };
}

export async function penpalOverview(db, me) {
  await reconcile(db);
  const settings = settingsOf(me);
  const base = {
    settings,
    profileReady: await hasAddress(db, me.id),
    options: {
      languages: PENPAL_LANGUAGES,
      levels: PENPAL_LEVELS,
      lengths: PENPAL_LENGTHS,
      paces: PENPAL_PACES,
      maxLanguages: PENPAL.MAX_LANGUAGES,
    },
    limits: await limitsOf(db, me),
  };

  // Açık eşleşmeler bölüm kapatılsa da görünür: adresler zaten paylaşılmıştır, kapatmak üyenin elinde.
  // (u.* önce gelir: match_id ve matched_at takma adları üyenin sütunlarıyla çakışmaz.)
  const matches = (
    await db.all(
      `SELECT u.*, m.id AS match_id, m.created_at AS matched_at, a.encrypted_payload
       FROM penpal_matches m
       INNER JOIN users u ON u.id = CASE WHEN m.user_a = $1 THEN m.user_b ELSE m.user_a END
       LEFT JOIN addresses a ON a.user_id = u.id
       WHERE (m.user_a = $1 OR m.user_b = $1) AND m.status = 'open'
       ORDER BY m.id DESC`,
      [me.id],
    )
  ).map((row) => ({
    matchId: row.match_id,
    matchedAt: row.matched_at,
    profile: profileOf(row),
    address: decryptAddress(row.encrypted_payload),
  }));

  if (!settings.open) return { ...base, suggestions: [], incoming: [], outgoing: [], matches };

  const incoming = (
    await db.all(
      `SELECT u.*, r.id AS request_id, r.note, r.created_at AS requested_at
       FROM penpal_requests r
       INNER JOIN users u ON u.id = r.from_id
       WHERE r.to_id = $1 AND r.status = 'pending'
         AND u.suspended_at IS NULL -- askıdaki üyenin isteği gösterilmez
       ORDER BY r.id DESC`,
      [me.id],
    )
  ).map((row) => ({
    requestId: row.request_id,
    note: row.note,
    daysLeft: daysLeft(row.requested_at),
    profile: profileOf(row),
  }));

  const outgoing = (
    await db.all(
      `SELECT u.*, r.id AS request_id, r.note, r.created_at AS requested_at
       FROM penpal_requests r
       INNER JOIN users u ON u.id = r.to_id
       WHERE r.from_id = $1 AND r.status IN ('pending', 'passed')
       ORDER BY r.id DESC`,
      [me.id],
    )
  ).map((row) => ({
    requestId: row.request_id,
    note: row.note,
    daysLeft: daysLeft(row.requested_at),
    profile: profileOf(row),
  }));

  return { ...base, suggestions: await listSuggestions(db, me), incoming, outgoing, matches };
}

/** Bölümü açar, kapatır ya da tercihleri günceller. */
export async function savePenpalSettings(db, me, body) {
  const open = body?.open === true;
  const languages = cleanLanguages(body?.languages);
  const length = PENPAL_LENGTHS.includes(body?.length) ? body.length : 'medium';
  const pace = PENPAL_PACES.includes(body?.pace) ? body.pace : 'any';

  if (open) {
    if (!(await hasAddress(db, me.id))) fail('profile');
    if (languages.length === 0) fail('languages');
    // 18 yaş ve "profilim önerilen üyelere gösterilsin" onayı ilk açılışta birlikte alınır.
    if (!me.penpal_consent_at && !(body?.adult === true && body?.listed === true)) fail('consent');
  }

  await db.tx(async (t) => {
    await t.run(
      `UPDATE users
       SET penpal_open = $1, penpal_languages = $2, penpal_length = $3, penpal_pace = $4,
           penpal_consent_at = CASE WHEN $1 = 1 THEN COALESCE(penpal_consent_at, now()) ELSE penpal_consent_at END
       WHERE id = $5`,
      [open ? 1 : 0, JSON.stringify(languages), length, pace, me.id],
    );

    if (!open) {
      // Kapatınca bekleyen istekler sessizce düşer; açık eşleşmeler üye kapatana kadar kalır.
      await t.run(
        `UPDATE penpal_requests SET status = 'withdrawn', resolved_at = now()
         WHERE from_id = $1 AND status IN ('pending', 'passed')`,
        [me.id],
      );
      await t.run(
        `UPDATE penpal_requests SET status = 'passed', resolved_at = now()
         WHERE to_id = $1 AND status = 'pending'`,
        [me.id],
      );
    }
  });
}

export async function sendPenpalRequest(db, me, targetId, rawNote) {
  await reconcile(db);
  if (!me.penpal_open) fail('not_open');
  const note = String(rawNote ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim();
  if (note.length < PENPAL.NOTE_MIN || note.length > PENPAL.NOTE_MAX) fail('note');
  if (!isId(targetId) || targetId === me.id) fail('unavailable');

  // Yalnızca sana önerilmiş birine istek atabilirsin; kimlik deneyerek üye taranamaz.
  const suggested = await db.get('SELECT 1 AS x FROM penpal_suggestions WHERE user_id = $1 AND suggested_id = $2', [
    me.id,
    targetId,
  ]);
  if (!suggested) fail('unavailable');

  const target = await db.get('SELECT * FROM users WHERE id = $1', [targetId]);
  if (
    !target ||
    !target.penpal_open ||
    target.status !== 'active' ||
    target.suspended_at ||
    target.deleted_at ||
    !(await hasAddress(db, target.id))
  ) {
    fail('unavailable');
  }
  if ((await isBlockedPair(db, me.id, target.id)) || (await pairHasMatch(db, me.id, target.id))) fail('unavailable');
  const earlier = await db.get(
    `SELECT 1 AS x FROM penpal_requests
     WHERE (from_id = $1 AND to_id = $2) OR (from_id = $2 AND to_id = $1)`,
    [me.id, target.id],
  );
  if (earlier) fail('unavailable');

  const limits = await limitsOf(db, me);
  if (limits.pendingOut >= PENPAL.MAX_PENDING_OUT) fail('pending_limit');
  if (limits.sentThisWeek >= PENPAL.WEEKLY_REQUESTS) fail('weekly_limit');
  const inbox = (
    await db.get("SELECT COUNT(*)::int AS n FROM penpal_requests WHERE to_id = $1 AND status = 'pending'", [target.id])
  ).n;
  if (inbox >= PENPAL.INBOX_CAP) fail('unavailable');

  await db.run('INSERT INTO penpal_requests (from_id, to_id, note) VALUES ($1, $2, $3)', [me.id, target.id, note]);
}

async function pendingRequestFor(db, me, requestId) {
  await reconcile(db);
  if (!isId(requestId)) fail('not_found');
  const row = await db.get("SELECT * FROM penpal_requests WHERE id = $1 AND to_id = $2 AND status = 'pending'", [
    requestId,
    me.id,
  ]);
  if (!row) fail('not_found');
  return row;
}

export async function acceptPenpalRequest(db, me, requestId) {
  const request = await pendingRequestFor(db, me, requestId);
  if (!me.penpal_open) fail('not_open');
  if (!(await hasAddress(db, me.id))) fail('profile');
  // Askıdaki üyeyle adres paylaşılmaz: isteği yokmuş gibi davranılır.
  const sender = await db.get('SELECT suspended_at, deleted_at FROM users WHERE id = $1', [request.from_id]);
  if (!sender || sender.suspended_at || sender.deleted_at) fail('not_found');
  if (
    (await isBlockedPair(db, me.id, request.from_id)) ||
    (await pairHasMatch(db, me.id, request.from_id)) ||
    !(await hasAddress(db, request.from_id))
  ) {
    fail('not_found');
  }

  await db.tx(async (t) => {
    // İki üyeye özel kilit: aynı çift için aynı anda yürüyen iki kabul sıraya girer.
    await t.run('SELECT pg_advisory_xact_lock($1::int, $2::int)', [
      Math.min(me.id, request.from_id),
      Math.max(me.id, request.from_id),
    ]);
    // İstek hâlâ bekliyorsa kabul edilir; aynı isteğin ikinci kabulü hiçbir satırı değiştirmez.
    const accepted = await t.run(
      "UPDATE penpal_requests SET status = 'accepted', resolved_at = now() WHERE id = $1 AND status = 'pending'",
      [request.id],
    );
    // Kilit alındıktan sonra yeniden bakılır: çift için ikinci bir eşleşme oluşmaz.
    if (accepted.rowCount !== 1 || (await pairHasMatch(t, me.id, request.from_id))) fail('not_found');
    await t.run('INSERT INTO penpal_matches (user_a, user_b, request_id) VALUES ($1, $2, $3)', [
      request.from_id,
      me.id,
      request.id,
    ]);
  });
}

/** Sessizce geçer: gönderen bunu görmez, isteği süresi dolana kadar "bekliyor" kalır. */
export async function passPenpalRequest(db, me, requestId) {
  const request = await pendingRequestFor(db, me, requestId);
  await db.run("UPDATE penpal_requests SET status = 'passed', resolved_at = now() WHERE id = $1 AND status = 'pending'", [
    request.id,
  ]);
}

export async function closePenpalMatch(db, me, matchId) {
  if (!isId(matchId)) fail('not_found');
  const result = await db.run(
    `UPDATE penpal_matches
     SET status = 'closed', closed_at = now(), closed_by = $1
     WHERE id = $2 AND status = 'open' AND (user_a = $1 OR user_b = $1)`,
    [me.id, matchId],
  );
  if (result.rowCount === 0) fail('not_found');
}

/** Engeller; istenirse bildirim de kaydeder. Yalnızca karşılaştığın (önerilen, istek ya da eşleşme) üyeler için. */
export async function blockPenpal(db, me, targetId, { report = false, reason = '', details = '' } = {}) {
  if (!isId(targetId) || targetId === me.id) fail('not_found');
  const known = await db.get(
    `SELECT 1 AS x WHERE
       EXISTS (SELECT 1 FROM penpal_suggestions WHERE user_id = $1 AND suggested_id = $2)
       OR EXISTS (SELECT 1 FROM penpal_requests
                  WHERE (from_id = $1 AND to_id = $2) OR (from_id = $2 AND to_id = $1))
       OR EXISTS (SELECT 1 FROM penpal_matches
                  WHERE (user_a = $1 AND user_b = $2) OR (user_a = $2 AND user_b = $1))`,
    [me.id, targetId],
  );
  if (!known) fail('not_found');
  if (report && !PENPAL_REPORT_REASONS.includes(reason)) fail('reason');

  await db.tx(async (t) => {
    await t.run('INSERT INTO penpal_blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
      me.id,
      targetId,
    ]);
    await t.run(
      `UPDATE penpal_matches
       SET status = 'closed', closed_at = now(), closed_by = $1
       WHERE status = 'open' AND ((user_a = $1 AND user_b = $2) OR (user_a = $2 AND user_b = $1))`,
      [me.id, targetId],
    );
    await t.run(
      `UPDATE penpal_requests SET status = 'passed', resolved_at = now()
       WHERE from_id = $1 AND to_id = $2 AND status = 'pending'`,
      [targetId, me.id],
    );
    await t.run(
      `UPDATE penpal_requests SET status = 'withdrawn', resolved_at = now()
       WHERE from_id = $1 AND to_id = $2 AND status IN ('pending', 'passed')`,
      [me.id, targetId],
    );
    if (report) {
      await t.run('INSERT INTO penpal_reports (reporter_id, reported_id, reason, details) VALUES ($1, $2, $3, $4)', [
        me.id,
        targetId,
        reason,
        String(details || '').slice(0, 400).replace(/\u0000/g, ''),
      ]);
    }
  });
}
