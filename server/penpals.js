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

function hasAddress(db, userId) {
  return Boolean(db.prepare('SELECT 1 FROM addresses WHERE user_id = ?').get(userId));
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

function reconcile(db) {
  db.prepare(
    `UPDATE penpal_requests
     SET status = 'expired', resolved_at = datetime('now')
     WHERE status IN ('pending', 'passed') AND created_at <= datetime('now', '-' || ? || ' days')`,
  ).run(PENPAL.REQUEST_DAYS);
}

function isBlockedPair(db, a, b) {
  return Boolean(
    db
      .prepare(
        `SELECT 1 FROM penpal_blocks
         WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)`,
      )
      .get(a, b, b, a),
  );
}

function pairHasMatch(db, a, b) {
  return Boolean(
    db
      .prepare(
        `SELECT 1 FROM penpal_matches
         WHERE (user_a = ? AND user_b = ?) OR (user_a = ? AND user_b = ?)`,
      )
      .get(a, b, b, a),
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
function fillSuggestions(db, me, week) {
  const have = db
    .prepare('SELECT COUNT(*) AS n FROM penpal_suggestions WHERE user_id = ? AND week_key = ?')
    .get(me.id, week).n;
  const need = PENPAL.SUGGESTIONS_PER_WEEK - have;
  if (need <= 0) return;

  const myLangs = parseLanguages(me.penpal_languages);
  const rows = db
    .prepare(
      `SELECT u.*,
              EXISTS (SELECT 1 FROM penpal_suggestions s
                      WHERE s.user_id = ?1 AND s.suggested_id = u.id) AS seen_before
       FROM users u
       WHERE u.penpal_open = 1 AND u.status = 'active' AND u.id != ?1
         AND EXISTS (SELECT 1 FROM addresses a WHERE a.user_id = u.id)
         AND NOT EXISTS (SELECT 1 FROM penpal_suggestions s
                         WHERE s.user_id = ?1 AND s.suggested_id = u.id AND s.week_key = ?2)
         AND NOT EXISTS (SELECT 1 FROM penpal_blocks b
                         WHERE (b.blocker_id = u.id AND b.blocked_id = ?1)
                            OR (b.blocker_id = ?1 AND b.blocked_id = u.id))
         AND NOT EXISTS (SELECT 1 FROM penpal_requests r
                         WHERE (r.from_id = u.id AND r.to_id = ?1)
                            OR (r.from_id = ?1 AND r.to_id = u.id))
         AND NOT EXISTS (SELECT 1 FROM penpal_matches m
                         WHERE (m.user_a = u.id AND m.user_b = ?1)
                            OR (m.user_a = ?1 AND m.user_b = u.id))
         AND (SELECT COUNT(*) FROM penpal_requests r2
              WHERE r2.to_id = u.id AND r2.status = 'pending') < ?3`,
    )
    .all(me.id, week, PENPAL.INBOX_CAP);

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

  const insert = db.prepare(
    'INSERT OR IGNORE INTO penpal_suggestions (user_id, week_key, suggested_id) VALUES (?, ?, ?)',
  );
  for (const item of scored.slice(0, need)) insert.run(me.id, week, item.id);
}

function listSuggestions(db, me) {
  const week = weekKey();
  fillSuggestions(db, me, week);
  const rows = db
    .prepare(
      `SELECT u.*,
              (SELECT r.status FROM penpal_requests r
               WHERE r.from_id = ?1 AND r.to_id = u.id ORDER BY r.id DESC LIMIT 1) AS my_request
       FROM penpal_suggestions s
       INNER JOIN users u ON u.id = s.suggested_id
       WHERE s.user_id = ?1 AND s.week_key = ?2
         AND u.penpal_open = 1 AND u.status = 'active'
         AND NOT EXISTS (SELECT 1 FROM penpal_blocks b
                         WHERE (b.blocker_id = u.id AND b.blocked_id = ?1)
                            OR (b.blocker_id = ?1 AND b.blocked_id = u.id))
         AND NOT EXISTS (SELECT 1 FROM penpal_requests r
                         WHERE r.from_id = u.id AND r.to_id = ?1)
         AND NOT EXISTS (SELECT 1 FROM penpal_matches m
                         WHERE (m.user_a = u.id AND m.user_b = ?1)
                            OR (m.user_a = ?1 AND m.user_b = u.id))
       ORDER BY s.rowid`,
    )
    .all(me.id, week);
  return rows.map((row) => ({
    ...profileOf(row),
    // Geçilen istek gönderene "bekliyor" görünür; ret bildirimi yoktur.
    requested: row.my_request === 'pending' || row.my_request === 'passed',
    closed: Boolean(row.my_request) && !['pending', 'passed'].includes(row.my_request),
  }));
}

function daysLeft(createdAt) {
  const created = new Date(`${createdAt.replace(' ', 'T')}Z`).getTime();
  const left = PENPAL.REQUEST_DAYS - (Date.now() - created) / 86_400_000;
  return Math.max(1, Math.ceil(left));
}

function limitsOf(db, me) {
  const pendingOut = db
    .prepare("SELECT COUNT(*) AS n FROM penpal_requests WHERE from_id = ? AND status IN ('pending', 'passed')")
    .get(me.id).n;
  const sentThisWeek = db
    .prepare("SELECT COUNT(*) AS n FROM penpal_requests WHERE from_id = ? AND created_at > datetime('now', '-7 days')")
    .get(me.id).n;
  return {
    pendingOut,
    maxPendingOut: PENPAL.MAX_PENDING_OUT,
    sentThisWeek,
    weeklyRequests: PENPAL.WEEKLY_REQUESTS,
    noteMin: PENPAL.NOTE_MIN,
    noteMax: PENPAL.NOTE_MAX,
    requestDays: PENPAL.REQUEST_DAYS,
  };
}

export function penpalOverview(db, me) {
  reconcile(db);
  const settings = settingsOf(me);
  const base = {
    settings,
    profileReady: hasAddress(db, me.id),
    options: {
      languages: PENPAL_LANGUAGES,
      levels: PENPAL_LEVELS,
      lengths: PENPAL_LENGTHS,
      paces: PENPAL_PACES,
      maxLanguages: PENPAL.MAX_LANGUAGES,
    },
    limits: limitsOf(db, me),
  };

  // Açık eşleşmeler bölüm kapatılsa da görünür: adresler zaten paylaşılmıştır, kapatmak üyenin elinde.
  const matches = db
    .prepare(
      `SELECT m.id AS match_id, m.created_at AS matched_at, a.encrypted_payload, u.*
       FROM penpal_matches m
       INNER JOIN users u ON u.id = CASE WHEN m.user_a = ?1 THEN m.user_b ELSE m.user_a END
       LEFT JOIN addresses a ON a.user_id = u.id
       WHERE (m.user_a = ?1 OR m.user_b = ?1) AND m.status = 'open'
       ORDER BY m.id DESC`,
    )
    .all(me.id)
    .map((row) => ({
      matchId: row.match_id,
      matchedAt: row.matched_at,
      profile: profileOf(row),
      address: decryptAddress(row.encrypted_payload),
    }));

  if (!settings.open) return { ...base, suggestions: [], incoming: [], outgoing: [], matches };

  const incoming = db
    .prepare(
      `SELECT r.id AS request_id, r.note, r.created_at AS requested_at, u.*
       FROM penpal_requests r
       INNER JOIN users u ON u.id = r.from_id
       WHERE r.to_id = ? AND r.status = 'pending'
       ORDER BY r.id DESC`,
    )
    .all(me.id)
    .map((row) => ({
      requestId: row.request_id,
      note: row.note,
      daysLeft: daysLeft(row.requested_at),
      profile: profileOf(row),
    }));

  const outgoing = db
    .prepare(
      `SELECT r.id AS request_id, r.note, r.created_at AS requested_at, u.*
       FROM penpal_requests r
       INNER JOIN users u ON u.id = r.to_id
       WHERE r.from_id = ? AND r.status IN ('pending', 'passed')
       ORDER BY r.id DESC`,
    )
    .all(me.id)
    .map((row) => ({
      requestId: row.request_id,
      note: row.note,
      daysLeft: daysLeft(row.requested_at),
      profile: profileOf(row),
    }));

  return { ...base, suggestions: listSuggestions(db, me), incoming, outgoing, matches };
}

/** Bölümü açar, kapatır ya da tercihleri günceller. */
export function savePenpalSettings(db, me, body) {
  const open = body?.open === true;
  const languages = cleanLanguages(body?.languages);
  const length = PENPAL_LENGTHS.includes(body?.length) ? body.length : 'medium';
  const pace = PENPAL_PACES.includes(body?.pace) ? body.pace : 'any';

  if (open) {
    if (!hasAddress(db, me.id)) fail('profile');
    if (languages.length === 0) fail('languages');
    // 18 yaş ve "profilim önerilen üyelere gösterilsin" onayı ilk açılışta birlikte alınır.
    if (!me.penpal_consent_at && !(body?.adult === true && body?.listed === true)) fail('consent');
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `UPDATE users
       SET penpal_open = ?, penpal_languages = ?, penpal_length = ?, penpal_pace = ?,
           penpal_consent_at = CASE WHEN ? = 1 THEN COALESCE(penpal_consent_at, datetime('now')) ELSE penpal_consent_at END
       WHERE id = ?`,
    ).run(open ? 1 : 0, JSON.stringify(languages), length, pace, open ? 1 : 0, me.id);

    if (!open) {
      // Kapatınca bekleyen istekler sessizce düşer; açık eşleşmeler üye kapatana kadar kalır.
      db.prepare(
        `UPDATE penpal_requests SET status = 'withdrawn', resolved_at = datetime('now')
         WHERE from_id = ? AND status IN ('pending', 'passed')`,
      ).run(me.id);
      db.prepare(
        `UPDATE penpal_requests SET status = 'passed', resolved_at = datetime('now')
         WHERE to_id = ? AND status = 'pending'`,
      ).run(me.id);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function sendPenpalRequest(db, me, targetId, rawNote) {
  reconcile(db);
  if (!me.penpal_open) fail('not_open');
  const note = String(rawNote ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim();
  if (note.length < PENPAL.NOTE_MIN || note.length > PENPAL.NOTE_MAX) fail('note');
  if (!Number.isInteger(targetId) || targetId <= 0 || targetId === me.id) fail('unavailable');

  // Yalnızca sana önerilmiş birine istek atabilirsin; kimlik deneyerek üye taranamaz.
  const suggested = db
    .prepare('SELECT 1 FROM penpal_suggestions WHERE user_id = ? AND suggested_id = ?')
    .get(me.id, targetId);
  if (!suggested) fail('unavailable');

  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
  if (!target || !target.penpal_open || target.status !== 'active' || !hasAddress(db, target.id)) {
    fail('unavailable');
  }
  if (isBlockedPair(db, me.id, target.id) || pairHasMatch(db, me.id, target.id)) fail('unavailable');
  const earlier = db
    .prepare(
      `SELECT 1 FROM penpal_requests
       WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)`,
    )
    .get(me.id, target.id, target.id, me.id);
  if (earlier) fail('unavailable');

  const limits = limitsOf(db, me);
  if (limits.pendingOut >= PENPAL.MAX_PENDING_OUT) fail('pending_limit');
  if (limits.sentThisWeek >= PENPAL.WEEKLY_REQUESTS) fail('weekly_limit');
  const inbox = db
    .prepare("SELECT COUNT(*) AS n FROM penpal_requests WHERE to_id = ? AND status = 'pending'")
    .get(target.id).n;
  if (inbox >= PENPAL.INBOX_CAP) fail('unavailable');

  db.prepare('INSERT INTO penpal_requests (from_id, to_id, note) VALUES (?, ?, ?)').run(me.id, target.id, note);
}

function pendingRequestFor(db, me, requestId) {
  reconcile(db);
  if (!Number.isInteger(requestId) || requestId <= 0) fail('not_found');
  const row = db
    .prepare("SELECT * FROM penpal_requests WHERE id = ? AND to_id = ? AND status = 'pending'")
    .get(requestId, me.id);
  if (!row) fail('not_found');
  return row;
}

export function acceptPenpalRequest(db, me, requestId) {
  const request = pendingRequestFor(db, me, requestId);
  if (!me.penpal_open) fail('not_open');
  if (!hasAddress(db, me.id)) fail('profile');
  if (
    isBlockedPair(db, me.id, request.from_id) ||
    pairHasMatch(db, me.id, request.from_id) ||
    !hasAddress(db, request.from_id)
  ) {
    fail('not_found');
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      "UPDATE penpal_requests SET status = 'accepted', resolved_at = datetime('now') WHERE id = ?",
    ).run(request.id);
    db.prepare('INSERT INTO penpal_matches (user_a, user_b, request_id) VALUES (?, ?, ?)').run(
      request.from_id,
      me.id,
      request.id,
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/** Sessizce geçer: gönderen bunu görmez, isteği süresi dolana kadar "bekliyor" kalır. */
export function passPenpalRequest(db, me, requestId) {
  const request = pendingRequestFor(db, me, requestId);
  db.prepare(
    "UPDATE penpal_requests SET status = 'passed', resolved_at = datetime('now') WHERE id = ?",
  ).run(request.id);
}

export function closePenpalMatch(db, me, matchId) {
  if (!Number.isInteger(matchId) || matchId <= 0) fail('not_found');
  const result = db
    .prepare(
      `UPDATE penpal_matches
       SET status = 'closed', closed_at = datetime('now'), closed_by = ?1
       WHERE id = ?2 AND status = 'open' AND (user_a = ?1 OR user_b = ?1)`,
    )
    .run(me.id, matchId);
  if (result.changes === 0) fail('not_found');
}

/** Engeller; istenirse bildirim de kaydeder. Yalnızca karşılaştığın (önerilen, istek ya da eşleşme) üyeler için. */
export function blockPenpal(db, me, targetId, { report = false, reason = '', details = '' } = {}) {
  if (!Number.isInteger(targetId) || targetId <= 0 || targetId === me.id) fail('not_found');
  const known = db
    .prepare(
      `SELECT 1 WHERE
         EXISTS (SELECT 1 FROM penpal_suggestions WHERE user_id = ?1 AND suggested_id = ?2)
         OR EXISTS (SELECT 1 FROM penpal_requests
                    WHERE (from_id = ?1 AND to_id = ?2) OR (from_id = ?2 AND to_id = ?1))
         OR EXISTS (SELECT 1 FROM penpal_matches
                    WHERE (user_a = ?1 AND user_b = ?2) OR (user_a = ?2 AND user_b = ?1))`,
    )
    .get(me.id, targetId);
  if (!known) fail('not_found');
  if (report && !PENPAL_REPORT_REASONS.includes(reason)) fail('reason');

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('INSERT OR IGNORE INTO penpal_blocks (blocker_id, blocked_id) VALUES (?, ?)').run(me.id, targetId);
    db.prepare(
      `UPDATE penpal_matches
       SET status = 'closed', closed_at = datetime('now'), closed_by = ?1
       WHERE status = 'open' AND ((user_a = ?1 AND user_b = ?2) OR (user_a = ?2 AND user_b = ?1))`,
    ).run(me.id, targetId);
    db.prepare(
      `UPDATE penpal_requests SET status = 'passed', resolved_at = datetime('now')
       WHERE from_id = ? AND to_id = ? AND status = 'pending'`,
    ).run(targetId, me.id);
    db.prepare(
      `UPDATE penpal_requests SET status = 'withdrawn', resolved_at = datetime('now')
       WHERE from_id = ? AND to_id = ? AND status IN ('pending', 'passed')`,
    ).run(me.id, targetId);
    if (report) {
      db.prepare(
        'INSERT INTO penpal_reports (reporter_id, reported_id, reason, details) VALUES (?, ?, ?, ?)',
      ).run(me.id, targetId, reason, String(details || '').slice(0, 400));
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
