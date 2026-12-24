import crypto from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import {
  decryptAddress,
  encryptAddress,
  generateIrisCode,
  hashPassword,
  hashToken,
  randomToken,
  verifyPassword,
} from './crypto.js';
import { getDb } from './db.js';
import {
  drawCardFor,
  EXPIRY_DAYS,
  POST_DAYS,
  hasProfileFields,
  isProfileReady,
  reconcileExpired,
  markCardPosted,
  slotLimitForSender,
  findStampableCard,
  stampCardFor,
} from './matching.js';
import { isMailConfigured, sendPasswordResetEmail, sendStampedEmail } from './mailer.js';
import { stripImageMetadata } from './imageClean.js';
import { pickPrompt } from './prompts.js';
import { distanceKm, resolveCityCoords } from './atlas.js';
import { checkInvite, consumeInviteIn } from './waitlist.js';
import { buildStampBook, continentOf, longestMonthStreak, markStampsSeen, syncEarnedStamps } from './stamps.js';
import {
  acceptPenpalRequest,
  blockPenpal,
  closePenpalMatch,
  isPenpalError,
  passPenpalRequest,
  penpalOverview,
  savePenpalSettings,
  sendPenpalRequest,
} from './penpals.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function optionalAsset(filename) {
  const inPublic = path.join(ROOT_DIR, 'public', 'assets', filename);
  const inDist = path.join(ROOT_DIR, 'dist', 'assets', filename);
  return existsSync(inPublic) || existsSync(inDist) ? `/assets/${filename}` : null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CONTROL_RE = /[\u0000-\u001f\u007f]/g;
const SESSION_COOKIE = 'iris_session';
const SESSION_DAYS = 30;
const MAX_IMAGE_BYTES = 1_200_000;
const PHOTO_NAME_RE = /^[a-z0-9-]{1,80}\.(jpg|png|webp)$/;
// Şifre sıfırlama bağlantısı: 32 rastgele bayt (base64url), 60 dakika geçerli, tek kullanımlık.
const RESET_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
export const RESET_MINUTES = 60;
// Hesabını silen üyenin satırında kalan, kimseye ait olmayan e-posta alanı; bu alanla kayıt olunamaz.
const TOMBSTONE_DOMAIN = '@silindi.invalid';

/** Kullanıcıdan gelen kimlik INTEGER sütununa sığan pozitif bir tam sayı mı? */
const isId = (n) => Number.isInteger(n) && n > 0 && n <= 2147483647;

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      // Bozuk kodlanmış çerez yok sayılır; istek anonim devam eder.
    }
  }
  return out;
}

function setSessionCookie(res, token) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  const maxAge = SESSION_DAYS * 24 * 60 * 60;
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`,
  );
}

function clearSessionCookie(res) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`,
  );
}

function cleanText(value, maxLen) {
  return String(value ?? '')
    .replace(CONTROL_RE, ' ')
    .trim()
    .slice(0, maxLen);
}

async function makeHandle(db, email) {
  let base = email
    .split('@')[0]
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 20);
  // Sayfa adresi (/@kullanici) en az 2 karakter ister; kısa ya da Latin dışı e-posta adları için yedek ad.
  if (base.length < 2) base = 'messenger';
  let candidate = base;
  while (await db.get('SELECT 1 AS x FROM users WHERE handle = $1', [candidate])) {
    candidate = `${base}-${crypto.randomInt(100, 999)}`;
  }
  return candidate;
}

async function serializeUser(db, user) {
  const addrRow = await db.get('SELECT encrypted_payload FROM addresses WHERE user_id = $1', [user.id]);
  const address = decryptAddress(addrRow?.encrypted_payload) || {
    recipientName: '',
    line1: '',
    line2: '',
    postalCode: '',
    city: user.city || '',
    country: user.country === 'TR' ? 'Türkiye' : user.country || '',
  };

  return {
    id: user.id,
    email: user.email,
    handle: user.handle,
    displayName: user.display_name,
    city: user.city,
    country: user.country,
    languages: user.languages,
    bio: user.bio,
    tastes: user.tastes,
    status: user.status,
    matchScope: user.match_scope,
    salonPublic: Boolean(user.salon_public),
    travelCity: user.travel_city || '',
    travelCountry: user.travel_country || '',
    isTravelingMode: Boolean(user.travel_city && user.travel_city.trim()),
    receiveCredits: user.receive_credits,
    profileReady: hasProfileFields(user) && Boolean(addrRow?.encrypted_payload),
    penpalOpen: Boolean(user.penpal_open),
    address,
  };
}

/** Kullanıcının Boya Atlası rotalarını, kilometrelerini ve Pul Defterini hesaplar. */
async function buildAtlasData(db, user, { includeTraveling = true, viewerId = null, publicView = false } = {}) {
  const homeCoords = resolveCityCoords(user.city || 'İstanbul', user.country || 'TR');
  const home = {
    city: user.city || 'İstanbul',
    country: user.country || 'TR',
    ...homeCoords,
  };

  const favIds = new Set(
    viewerId
      ? (await db.all('SELECT card_id FROM card_favorites WHERE user_id = $1', [viewerId])).map((r) => r.card_id)
      : [],
  );

  const statusFilter = includeTraveling ? "('stamped', 'traveling')" : "('stamped')";
  const rows = await db.all(
    `SELECT c.*,
            s.display_name AS sender_name, s.city AS sender_city, s.country AS sender_country,
            r.display_name AS recipient_name,
            COALESCE(c.dest_city, r.city) AS recipient_city, COALESCE(c.dest_country, r.country) AS recipient_country,
            s.salon_public AS sender_public, r.salon_public AS recipient_public
     FROM cards c
     INNER JOIN users s ON s.id = c.sender_id
     INNER JOIN users r ON r.id = c.recipient_id
     WHERE (c.sender_id = $1 OR c.recipient_id = $1)
       AND c.status IN ${statusFilter}
       AND NOT (c.status = 'traveling' AND c.recipient_id = $1)
       ${publicView ? 'AND r.salon_public = 1' : ''}
     ORDER BY COALESCE(c.stamped_at, c.sent_at) DESC`,
    [user.id],
  );

  const citiesSet = new Set();
  const trCitiesSet = new Set();
  const countriesSet = new Set();
  let totalKm = 0;
  let totalDays = 0;
  let stampedCount = 0;
  let sentStamped = 0;
  let receivedStamped = 0;
  let traveling = 0;
  let notesOrPhotosCount = 0;
  let fastestDays = Infinity;
  let slowestDays = 0;
  const homeCountry = (user.country || 'TR').toUpperCase();
  const foreignCountries = new Set();
  const continents = new Set([continentOf(homeCountry)].filter(Boolean));
  const sentMonths = [];

  const routes = rows.map((row) => {
    const isSent = row.sender_id === user.id;
    const senderHidden = publicView && !isSent && row.sender_public !== 1;
    const fromCity = row.origin_city || row.sender_city;
    const fromCountry = row.origin_country || row.sender_country;
    const fromCoords = resolveCityCoords(fromCity, fromCountry);
    const toCoords = resolveCityCoords(row.recipient_city, row.recipient_country);
    const km = distanceKm(fromCoords, toCoords);
    const days =
      row.status === 'stamped'
        ? daysBetween(row.sent_at, row.stamped_at || undefined)
        : daysBetween(row.sent_at);

    if (row.status === 'stamped') {
      stampedCount += 1;
      // Süreklilik: gönderdiğin ve yerine ulaşan kartların gönderildiği aylar.
      if (isSent) sentMonths.push(String(row.sent_at || '').slice(0, 7));
      fastestDays = Math.min(fastestDays, days);
      slowestDays = Math.max(slowestDays, days);
      totalKm += km;
      totalDays += days;
      if (isSent) sentStamped += 1;
      else receivedStamped += 1;

      const peerCity = isSent ? row.recipient_city : fromCity;
      const peerCountry = (isSent ? row.recipient_country : fromCountry || '').toUpperCase();
      if (peerCity) citiesSet.add(`${peerCity.toLowerCase()}|${peerCountry}`);
      if (peerCountry) countriesSet.add(peerCountry);
      if (peerCountry === 'TR' && peerCity) trCitiesSet.add(peerCity.toLowerCase());
      if (peerCountry && peerCountry !== homeCountry) foreignCountries.add(peerCountry);
      if (continentOf(peerCountry)) continents.add(continentOf(peerCountry));
      if ((row.thank_you_note && row.thank_you_note.trim()) || row.photo_path) {
        notesOrPhotosCount += 1;
      }
    } else if (row.status === 'traveling') {
      traveling += 1;
    }

    return {
      id: row.id,
      code: row.code,
      direction: isSent ? 'sent' : 'received',
      status: row.status,
      // Kamuya açık duvarda, duvarı gizli olan karşı tarafın adı, şehri, ülkesi ve koordinatı döndürülmez.
      peerName: isSent ? row.recipient_name : senderHidden ? '' : row.sender_name,
      from: senderHidden
        ? { city: '', country: '', lat: null, lon: null }
        : {
            city: fromCity || '—',
            country: fromCountry || 'TR',
            ...fromCoords,
          },
      to: {
        city: row.recipient_city || '—',
        country: row.recipient_country || 'TR',
        ...toCoords,
      },
      distanceKm: km,
      travelDays: days,
      sentAt: row.sent_at,
      stampedAt: row.stamped_at,
      thankYouNote: row.thank_you_note,
      // Kamuya açık duvarda, duvarı gizli olan karşı tarafın eklediği fotoğraf da gösterilmez.
      photoUrl:
        row.photo_path &&
        !(
          publicView &&
          (row.photo_by ?? row.recipient_id) !== user.id &&
          (isSent ? row.recipient_public : row.sender_public) !== 1
        )
          ? `/uploads/${row.photo_path}`
          : null,
      photoMine: viewerId ? isPhotoMine(row, viewerId) : false,
      isFavorite: favIds.has(row.id),
      // Paylaşılabilir görselde karşı tarafın şehri yalnızca onun duvarı açıksa yazılır.
      peerPublic: (isSent ? row.recipient_public : row.sender_public) === 1,
    };
  });

  const penpals = (
    await db.get('SELECT COUNT(*)::int AS n FROM penpal_matches WHERE user_a = $1 OR user_b = $1', [user.id])
  ).n;
  const book = buildStampBook(
    {
      completed: stampedCount,
      totalKm,
      trCities: trCitiesSet.size,
      cities: citiesSet.size,
      countries: foreignCountries.size,
      continents: continents.size,
      notesOrPhotos: notesOrPhotosCount,
      monthStreak: longestMonthStreak(sentMonths),
      swift: stampedCount > 0 && fastestDays <= 3 ? 1 : 0,
      longWay: slowestDays >= 30 ? 1 : 0,
      penpals: publicView ? 0 : penpals,
    },
    { showOptional: !publicView && Boolean(user.penpal_open) },
  );
  const { stamps } = book;
  // Yeni açılan pullar yalnızca üyenin kendi görünümünde kaydedilir; kamuya açık duvar bir şey yazmaz.
  const freshStamps = publicView ? [] : await syncEarnedStamps(db, user.id, stamps);

  return {
    home,
    totals: {
      totalKm,
      avgDays: stampedCount > 0 ? Math.round((totalDays / stampedCount) * 10) / 10 : 0,
      uniqueCities: citiesSet.size,
      uniqueCountries: countriesSet.size,
      sentStamped,
      receivedStamped,
      traveling,
    },
    routes,
    stamps,
    stampSeries: book.series,
    nextStamp: book.next,
    freshStamps,
  };
}

/** Yüklenmiş bir fotoğrafı veritabanından siler (yoksa sessizce geçer). */
async function removeCardPhoto(db, filename) {
  if (!filename || !PHOTO_NAME_RE.test(filename)) return;
  await db.run('DELETE FROM card_photos WHERE filename = $1', [filename]);
}

/** Fotoğrafı bu kullanıcı mı ekledi? (photo_by boşsa eski kayıt: alıcı eklemiştir.) */
function isPhotoMine(row, userId) {
  return Boolean(row.photo_path) && (row.photo_by ?? row.recipient_id) === userId;
}

/** İsteğe bağlı base64 (data URL) kart fotoğrafını doğrular ve card_photos tablosuna yazar. */
async function saveCardPhoto(db, dataUrl) {
  if (!dataUrl) return { ok: true, filename: null };
  const match = String(dataUrl).match(/^data:(image\/jpeg|image\/png|image\/webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return { ok: false, error: 'invalid_image' };

  const mime = match[1];
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
    return { ok: false, error: 'image_too_large' };
  }

  // Sihirli bayt (magic bytes) kontrolü
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  const isWebp = buffer.slice(0, 4).toString('ascii') === 'RIFF' && buffer.slice(8, 12).toString('ascii') === 'WEBP';
  if (
    (mime === 'image/jpeg' && !isJpeg) ||
    (mime === 'image/png' && !isPng) ||
    (mime === 'image/webp' && !isWebp)
  ) {
    return { ok: false, error: 'invalid_image' };
  }

  // Konum (GPS), kamera ve metin bilgisi kaydedilmeden önce ayıklanır; ayıklanamayan dosya reddedilir.
  const clean = stripImageMetadata(mime, buffer);
  if (!clean) return { ok: false, error: 'invalid_image' };

  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const filename = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}.${ext}`;
  await db.run('INSERT INTO card_photos (filename, mime, bytes) VALUES ($1, $2, $3)', [filename, mime, clean]);
  return { ok: true, filename };
}

function daysBetween(isoA, isoB = new Date().toISOString()) {
  const a = Date.parse(isoA.includes('T') ? isoA : `${isoA.replace(' ', 'T')}Z`);
  const b = Date.parse(isoB.includes('T') ? isoB : `${isoB.replace(' ', 'T')}Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.max(0, Math.floor((b - a) / 86_400_000));
}

/** Şifre kuralı (kayıt ve sıfırlama için aynı): 8-128 karakter. */
const validPassword = (password) => typeof password === 'string' && password.length >= 8 && password.length <= 128;

// E-posta gönderimi yanıttan önce en çok bu kadar beklenir.
const MAIL_WAIT_MS = 4000;

/** Sözü en çok ms kadar bekler; süre dolarsa ya da söz hata verirse sessizce devam eder. */
async function withTimeout(promise, ms) {
  let timer;
  try {
    await Promise.race([
      promise,
      new Promise((resolve) => {
        timer = setTimeout(resolve, ms);
      }),
    ]);
  } catch {
    // E-posta hatası isteği başarısız kılmaz.
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Kart fotoğraflarını veritabanından sunar: GET /uploads/<dosya adı>.
 * Dosya adı katı bir kalıba uymak zorundadır; klasör ayırıcısı ya da ".." içeren ad hiç aranmaz.
 * Önbellek kısa tutulur: bildirim sonrası kaldırılan fotoğraf tarayıcıda en çok 10 dakika kalır.
 */
export function createUploadsRouter({ db = getDb() } = {}) {
  const router = express.Router();
  router.get('/:filename', async (req, res) => {
    const filename = String(req.params.filename || '');
    if (!PHOTO_NAME_RE.test(filename)) return res.status(404).json({ error: 'not_found' });
    const row = await db.get('SELECT mime, bytes FROM card_photos WHERE filename = $1', [filename]);
    if (!row || !['image/jpeg', 'image/png', 'image/webp'].includes(row.mime)) {
      return res.status(404).json({ error: 'not_found' });
    }
    const bytes = Buffer.from(row.bytes);
    res.setHeader('Content-Type', row.mime);
    res.setHeader('Content-Length', String(bytes.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=600');
    return res.end(bytes);
  });
  router.use((req, res) => res.status(404).json({ error: 'not_found' }));
  return router;
}

/**
 * db: veri katmanı (varsayılan: getDb()).
 * getWaitlistDb: bekleme listesinin PostgreSQL havuzunu döndüren işlev (davet doğrulaması için); yoksa null.
 */
/** İstek gövdesindeki arayüz dili: yalnızca 'tr' ya da 'en'; başka her şey boş sayılır. */
const uiLangOf = (body) => (['tr', 'en'].includes(body?.lang) ? body.lang : '');

export function createAppRouter({ db = getDb(), getWaitlistDb = () => null } = {}) {
  const router = express.Router();

  // Hız sınırı (veritabanında, rate_hits tablosu: sunucusuz ortamda da örnekler arasında ortaktır).
  // Giriş için yalnızca BAŞARISIZ denemeler sayılır:
  //  - IP başına dakikada 10 başarısız giriş,
  //  - hesap (e-posta) başına 5 dakikada 10 başarısız giriş.
  // Kayıt için IP başına 10 dakikada 10 deneme sayılır. Başarılı giriş, çıkış ve /auth/me sayılmaz.
  // IP, e-posta ya da üye kimliği tabloya yazılmaz; yalnızca anahtarlı, geri çevrilemeyen SHA-256 özeti yazılır.
  const hitKey = (key) =>
    crypto.createHmac('sha256', process.env.DATABASE_URL || 'yerel').update(key).digest('hex');
  const isOver = async (key, windowMs, max) =>
    (
      await db.get(
        'SELECT COUNT(*)::int AS n FROM rate_hits WHERE key = $1 AND at > now() - make_interval(secs => $2::float8 / 1000)',
        [hitKey(key), windowMs],
      )
    ).n >= max;
  const addHit = async (key) => {
    await db.run('INSERT INTO rate_hits (key) VALUES ($1)', [hitKey(key)]);
    // En uzun pencereden (15 dakika) eski kayıtlar fırsat buldukça silinir.
    await db.run('DELETE FROM rate_hits WHERE at < now() - make_interval(secs => $1::float8 / 1000)', [STAMP_WINDOW]);
  };
  // Şifre denenen yerlerde sayım ve yazım TEK işlemde, anahtar başına kilitle yapılır: aynı anda gelen
  // istekler sınırı birlikte aşamaz. Hak önce ayrılır; şifre doğruysa dropHit ile geri verilir.
  const takeHit = (key, windowMs, max) =>
    db.tx(async (t) => {
      const k = hitKey(key);
      await t.run('SELECT pg_advisory_xact_lock(hashtext($1))', [k]);
      const { n } = await t.get(
        'SELECT COUNT(*)::int AS n FROM rate_hits WHERE key = $1 AND at > now() - make_interval(secs => $2::float8 / 1000)',
        [k, windowMs],
      );
      if (n >= max) return null;
      const row = await t.get('INSERT INTO rate_hits (key) VALUES ($1) RETURNING at::text AS at', [k]);
      return { k, at: row.at };
    });
  const dropHit = async (hit) => {
    if (hit) await db.run('DELETE FROM rate_hits WHERE key = $1 AND at = $2::timestamptz', [hit.k, hit.at]);
  };
  const sweepHits = () =>
    db.run('DELETE FROM rate_hits WHERE at < now() - make_interval(secs => $1::float8 / 1000)', [STAMP_WINDOW]);
  const LOGIN_IP_WINDOW = 60_000;
  const LOGIN_ACCT_WINDOW = 300_000;
  const REGISTER_WINDOW = 600_000;
  const LIMIT = 10;
  // Şifre sıfırlama: IP başına 15 dakikada 10 istek, hesap başına 15 dakikada 3 istek.
  const RESET_WINDOW = 900_000;
  const RESET_ACCT_LIMIT = 3;
  // Damga: üye başına 15 dakikada 8 BAŞARISIZ deneme; başarılı damga sayılmaz.
  const STAMP_WINDOW = 900_000;
  const STAMP_LIMIT = 8;

  // Bilinmeyen e-postada da bir scrypt doğrulaması çalışsın diye sabit sahte özet:
  // yanıt süresi hesabın var olup olmadığını ele vermez.
  const DUMMY_PASSWORD_HASH = hashPassword(randomToken(24));

  // Son görülme zamanını tazeler. Hesap hareketsizlik kuralıyla (auto_rested_at dolu)
  // dinlenmeye alınmışsa tekrar aktif yapar; üyenin kendi seçtiği dinlenme korunur.
  // Her istekte yazmamak için son görülme yalnızca bir saatten eskiyse güncellenir;
  // hareketsizlikten dinlenen hesap ise beklemeden, ilk istekte uyanır.
  const TOUCH_EVERY_MS = 3_600_000;
  const touchUser = async (user) => {
    const autoRested = user.status === 'resting' && Boolean(user.auto_rested_at);
    const fresh = Date.now() - Date.parse(user.last_seen_at) < TOUCH_EVERY_MS;
    if (fresh && !autoRested) return;
    await db.run(
      `UPDATE users
       SET last_seen_at = now(),
           status = CASE WHEN status = 'resting' AND auto_rested_at IS NOT NULL THEN 'active' ELSE status END,
           auto_rested_at = CASE WHEN status = 'resting' AND auto_rested_at IS NOT NULL THEN NULL ELSE auto_rested_at END
       WHERE id = $1`,
      [user.id],
    );
    if (autoRested) {
      user.status = 'active';
      user.auto_rested_at = null;
    }
  };

  // Oturum çözümleme ara katmanı
  router.use(async (req, _res, next) => {
    const cookies = parseCookies(req.headers.cookie);
    const raw = cookies[SESSION_COOKIE];
    if (!raw) return next();

    const session = await db.get(
      `SELECT s.user_id, u.*
       FROM sessions s
       INNER JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [hashToken(raw)],
    );

    // Hesabını silmiş üyenin oturumu yok sayılır. Askıdaki üye de oturumsuz sayılır;
    // ama giriş isteyen uçlar ona 403 "suspended" döner ki arayüz nedenini söyleyebilsin.
    if (session && !session.deleted_at) {
      if (session.suspended_at) {
        req.suspended = true;
      } else {
        req.user = session;
        await touchUser(session);
      }
    }
    return next();
  });

  const requireAuth = (req, res, next) => {
    if (!req.user) {
      return req.suspended
        ? res.status(403).json({ error: 'suspended' })
        : res.status(401).json({ error: 'unauthorized' });
    }
    return next();
  };

  const createSession = async (res, userId) => {
    const sessionToken = randomToken(32);
    await db.run(
      `INSERT INTO sessions (token_hash, user_id, expires_at)
       VALUES ($1, $2, now() + make_interval(secs => $3::int * 86400))`,
      [hashToken(sessionToken), userId, SESSION_DAYS],
    );
    setSessionCookie(res, sessionToken);
  };

  /* -------------------- Kimlik Doğrulama (E-posta + Şifre) -------------------- */

  // Davet bağlantısındaki e-postayı kayıt formuna önceden yazmak için. Yalnızca geçersiz denemeler sayılır.
  router.get('/auth/invite', async (req, res) => {
    const key = `invite:${req.ip}`;
    if (await isOver(key, REGISTER_WINDOW, LIMIT)) {
      return res.status(429).json({ error: 'rate_limited' });
    }
    let invite = null;
    try {
      const pool = await getWaitlistDb();
      if (pool) invite = await checkInvite(pool, typeof req.query.token === 'string' ? req.query.token : '');
    } catch (err) {
      console.error('[auth] davet okunamadı:', err.code || err.name);
      return res.status(503).json({ error: 'generic' });
    }
    if (!invite) {
      await addHit(key);
      return res.status(404).json({ error: 'invite_invalid' });
    }
    return res.json({ ok: true, email: invite.email });
  });

  // Yayında kayıt yalnızca davetle: bekleme listesinde onaylanan kişiye panelden üretilen bağlantı gerekir.
  // Yerel geliştirmede davet gönderilmezse kayıt açık kalır; gönderilirse yine doğrulanır.
  router.post('/auth/register', express.json({ limit: '5kb' }), async (req, res) => {
    if (await isOver(`reg:${req.ip}`, REGISTER_WINDOW, LIMIT)) {
      return res.status(429).json({ error: 'rate_limited' });
    }
    await addHit(`reg:${req.ip}`);

    const inviteToken = typeof req.body?.invite === 'string' ? req.body.invite.trim() : '';
    if (!inviteToken && process.env.NODE_ENV === 'production') {
      return res.status(403).json({ error: 'invite_required' });
    }

    const email = String(req.body?.email || '')
      .trim()
      .toLowerCase();
    const password = String(req.body?.password || '');
    const displayName = cleanText(req.body?.displayName, 60);

    // Denetim karakteri (ör. NUL) taşıyan adres PostgreSQL'e hiç gönderilmez.
    if (
      email.length > 254 ||
      !EMAIL_RE.test(email) ||
      email.search(CONTROL_RE) !== -1 ||
      email.endsWith(TOMBSTONE_DOMAIN)
    ) {
      return res.status(400).json({ error: 'email' });
    }
    if (!validPassword(password)) {
      return res.status(400).json({ error: 'password' });
    }
    if (displayName && displayName.length < 2) {
      return res.status(400).json({ error: 'displayName' });
    }
    // 18 yaş onayı işaretlenmeden hesap açılmaz.
    if (req.body?.adult !== true) {
      return res.status(400).json({ error: 'adult' });
    }

    if (inviteToken) {
      try {
        const pool = await getWaitlistDb();
        // Davet yalnızca gönderildiği e-posta adresiyle kullanılabilir.
        const invite = pool ? await checkInvite(pool, inviteToken) : null;
        if (!invite || invite.email.toLowerCase() !== email) {
          return res.status(403).json({ error: 'invite_invalid' });
        }
      } catch (err) {
        console.error('[auth] davet doğrulanamadı:', err.code || err.name);
        return res.status(503).json({ error: 'generic' });
      }
    }

    const existing = await db.get('SELECT id FROM users WHERE email = $1', [email]);
    if (existing) {
      return res.status(409).json({ error: 'email_taken' });
    }

    // Davet ve yeni üye TEK işlemde yazılır (bekleme listesi uygulamayla aynı veritabanındadır):
    // hesap açılamazsa davet de kullanılmamış kalır, aynı bağlantıyla ikinci hesap da açılamaz.
    const handle = await makeHandle(db, email);
    const passwordHash = hashPassword(password);
    let user;
    try {
      user = await db.tx(async (t) => {
        if (inviteToken && !(await consumeInviteIn({ query: (sql, params) => t.run(sql, params) }, inviteToken))) {
          return null;
        }
        return t.get(
          `INSERT INTO users (email, password_hash, handle, display_name, adult_confirmed_at, ui_lang)
           VALUES ($1, $2, $3, $4, now(), $5)
           RETURNING *`,
          [email, passwordHash, handle, displayName, uiLangOf(req.body)],
        );
      });
    } catch (err) {
      // Aynı anda gelen ikinci kayıt: e-posta benzersizlik kuralına takılır, işlem geri alınır, davet yanmaz.
      if (err?.code === '23505' && (await db.get('SELECT 1 AS x FROM users WHERE email = $1', [email]))) {
        return res.status(409).json({ error: 'email_taken' });
      }
      throw err;
    }
    if (!user) return res.status(403).json({ error: 'invite_invalid' });

    await createSession(res, user.id);
    return res.status(201).json({ ok: true, user: await serializeUser(db, user) });
  });

  router.post('/auth/login', express.json({ limit: '5kb' }), async (req, res) => {
    const email = String(req.body?.email || '')
      .trim()
      .toLowerCase();
    const password = String(req.body?.password || '');

    if (email.length > 254 || !EMAIL_RE.test(email) || email.search(CONTROL_RE) !== -1 || !password) {
      return res.status(400).json({ error: 'invalid_credentials' });
    }

    const ipKey = `login-ip:${req.ip}`;
    const acctKey = `login-acct:${email}`;
    const ipHit = await takeHit(ipKey, LOGIN_IP_WINDOW, LIMIT);
    const acctHit = ipHit ? await takeHit(acctKey, LOGIN_ACCT_WINDOW, LIMIT) : null;
    if (!ipHit || !acctHit) {
      await dropHit(ipHit);
      return res.status(429).json({ error: 'rate_limited' });
    }

    const user = await db.get('SELECT * FROM users WHERE email = $1', [email]);
    const canLogin = Boolean(user) && !user.is_demo && !user.deleted_at;
    const passwordOk = verifyPassword(password, canLogin ? user.password_hash : DUMMY_PASSWORD_HASH);
    if (!canLogin || !passwordOk) {
      // Ayrılan iki hak başarısız deneme olarak kalır.
      await sweepHits();
      return res.status(401).json({ error: 'invalid_credentials' });
    }
    // Şifre doğru: ayrılan haklar geri verilir (yalnızca başarısız denemeler sayılır).
    await dropHit(ipHit);
    await dropHit(acctHit);

    // Askıdaki üye giremez. Bu yanıt yalnızca doğru şifreden sonra döner; hesabın varlığını ele vermez.
    if (user.suspended_at) {
      return res.status(403).json({ error: 'suspended' });
    }

    // Girişte son görülme tazelenir; hareketsizlikten dinlenmeye alınmış hesap geri açılır.
    await touchUser(user);
    // Üyenin süresi dolmuş eski oturumları temizlenir.
    await db.run('DELETE FROM sessions WHERE user_id = $1 AND expires_at <= now()', [user.id]);
    // Girişte arayüz dili hatırlanır; e-postalar üyeye bu dilde gider.
    const loginLang = uiLangOf(req.body);
    if (loginLang && loginLang !== user.ui_lang) {
      await db.run('UPDATE users SET ui_lang = $1 WHERE id = $2', [loginLang, user.id]);
    }
    await createSession(res, user.id);
    return res.json({ ok: true, user: await serializeUser(db, user) });
  });

  router.post('/auth/logout', async (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[SESSION_COOKIE]) {
      await db.run('DELETE FROM sessions WHERE token_hash = $1', [hashToken(cookies[SESSION_COOKIE])]);
    }
    clearSessionCookie(res);
    return res.json({ ok: true });
  });

  router.get('/auth/me', async (req, res) => {
    if (!req.user) {
      return res.json({
        authenticated: false,
        devMode: process.env.NODE_ENV !== 'production',
        ...(req.suspended ? { suspended: true } : {}),
      });
    }
    return res.json({
      authenticated: true,
      devMode: process.env.NODE_ENV !== 'production',
      user: await serializeUser(db, req.user),
    });
  });

  /* -------------------- Şifre sıfırlama -------------------- */

  // Sıfırlama e-postasındaki bağlantının başı. İstekteki Host başlığına güvenilmez (bağlantı başka bir
  // siteye yönlendirilebilirdi): yayında yalnızca APP_ORIGIN kullanılır, tanımlı değilse e-posta gönderilmez.
  const resetOrigin = (req) => {
    try {
      const url = new URL(String(process.env.APP_ORIGIN || '').trim());
      if (url.protocol === 'https:' || url.protocol === 'http:') return url.origin;
    } catch {
      /* tanımlı değil ya da bozuk */
    }
    return process.env.NODE_ENV === 'production' ? null : `${req.protocol}://${req.headers.host}`;
  };

  // Yanıt her zaman aynıdır ({ ok: true }): hesabın var olup olmadığı söylenmez.
  // Tek istisna, hesaptan bağımsız olan IP sınırıdır (429).
  router.post('/auth/reset/request', express.json({ limit: '5kb' }), async (req, res) => {
    const ipKey = `reset-ip:${req.ip}`;
    if (await isOver(ipKey, RESET_WINDOW, LIMIT)) {
      return res.status(429).json({ error: 'rate_limited' });
    }
    await addHit(ipKey);

    const email = String(req.body?.email || '')
      .trim()
      .toLowerCase();
    if (email.length > 254 || !EMAIL_RE.test(email) || email.search(CONTROL_RE) !== -1) {
      return res.json({ ok: true });
    }
    // Hesap başına sınır, hesap olsa da olmasa da aynı biçimde sayılır ve aynı yanıtı verir.
    const acctKey = `reset-acct:${email}`;
    if (await isOver(acctKey, RESET_WINDOW, RESET_ACCT_LIMIT)) {
      return res.json({ ok: true });
    }
    await addHit(acctKey);

    const user = await db.get('SELECT id, email, is_demo, deleted_at, suspended_at FROM users WHERE email = $1', [email]);
    if (!user || user.is_demo || user.deleted_at || user.suspended_at) {
      return res.json({ ok: true });
    }

    // Veritabanında yalnızca bağlantının SHA-256 özeti durur. Süresi çoktan dolmuş bağlantılar temizlenir.
    const token = randomToken(32);
    await db.run("DELETE FROM magic_tokens WHERE purpose = 'reset' AND expires_at < now() - interval '1 day'");
    await db.run(
      `INSERT INTO magic_tokens (token_hash, email, purpose, expires_at)
       VALUES ($1, $2, 'reset', now() + make_interval(mins => $3::int))`,
      [hashToken(token), user.email, RESET_MINUTES],
    );

    const origin = resetOrigin(req);
    if (isMailConfigured() && !origin) {
      console.error('[auth] APP_ORIGIN tanımlı değil: şifre sıfırlama e-postası gönderilmedi.');
    } else if (isMailConfigured()) {
      // Dil: isteğin geldiği arayüzün dili; yoksa üyenin bekleme listesine yazıldığı dil.
      let lang = ['tr', 'en'].includes(req.body?.lang) ? req.body.lang : '';
      if (!lang) {
        try {
          const pool = await getWaitlistDb();
          const row = pool ? (await pool.query('SELECT lang FROM waitlist WHERE email = $1', [user.email])).rows[0] : null;
          lang = row?.lang === 'en' ? 'en' : 'tr';
        } catch {
          lang = 'tr';
        }
      }
      // Yanıttan önce beklenir (sunucusuz ortam yarım gönderimi dondurur); hata isteği başarısız kılmaz.
      await withTimeout(
        sendPasswordResetEmail({ to: user.email, resetLink: `${origin}/login?sifirla=${token}`, lang }),
        MAIL_WAIT_MS,
      );
    }
    return res.json({ ok: true });
  });

  // Bağlantı bir kez çalışır: yeni şifre yazılır, üyenin BÜTÜN oturumları kapanır, giriş yapılmaz.
  router.post('/auth/reset/confirm', express.json({ limit: '5kb' }), async (req, res) => {
    const ipKey = `reset-confirm:${req.ip}`;
    if (await isOver(ipKey, RESET_WINDOW, LIMIT)) {
      return res.status(429).json({ error: 'rate_limited' });
    }
    const password = req.body?.password;
    if (!validPassword(password)) {
      return res.status(400).json({ error: 'password' });
    }
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const passwordHash = RESET_TOKEN_RE.test(token) ? hashPassword(password) : '';

    const done =
      Boolean(passwordHash) &&
      (await db.tx(async (t) => {
        // Tek korumalı UPDATE: aynı bağlantıyla aynı anda gelen iki istekten yalnızca biri geçer.
        const used = await t.get(
          `UPDATE magic_tokens SET used_at = now()
           WHERE token_hash = $1 AND purpose = 'reset' AND used_at IS NULL AND expires_at > now()
           RETURNING email`,
          [hashToken(token)],
        );
        if (!used) return false;
        const user = await t.get(
          'UPDATE users SET password_hash = $1 WHERE email = $2 AND is_demo = 0 AND deleted_at IS NULL RETURNING id',
          [passwordHash, used.email],
        );
        if (!user) return false;
        await t.run('DELETE FROM sessions WHERE user_id = $1', [user.id]);
        // Aynı hesap için bekleyen öteki sıfırlama bağlantıları da geçersiz olur.
        await t.run("DELETE FROM magic_tokens WHERE email = $1 AND purpose = 'reset' AND used_at IS NULL", [used.email]);
        return true;
      }));

    if (!done) {
      await addHit(ipKey);
      return res.status(400).json({ error: 'reset_invalid' });
    }
    return res.json({ ok: true });
  });

  /* -------------------- Hesap: verilerimi indir, hesabımı sil -------------------- */

  // Üyenin kendi verileri, tek JSON dosyası. Başka hiçbir üyenin e-postası ya da adresi yer almaz;
  // yolda olan kartların alıcı adresi (masada zaten görünür) de dosyaya yazılmaz.
  router.get('/account/export', requireAuth, async (req, res) => {
    const me = req.user;
    const addrRow = await db.get('SELECT encrypted_payload, updated_at FROM addresses WHERE user_id = $1', [me.id]);
    const photoUrl = (row) => (row.photo_path ? `/uploads/${row.photo_path}` : null);

    const sent = await db.all(
      `SELECT c.code, c.status, c.sent_at, c.posted_at, c.stamped_at, c.expired_at, c.origin_city, c.origin_country,
              c.thank_you_note, c.photo_path, c.prompt_tr, c.prompt_en,
              COALESCE(c.dest_city, r.city) AS to_city, COALESCE(c.dest_country, r.country) AS to_country
       FROM cards c INNER JOIN users r ON r.id = c.recipient_id
       WHERE c.sender_id = $1 ORDER BY c.sent_at`,
      [me.id],
    );
    // Gelen kartlardan yalnızca damgalananlar: yoldaki kartın kodu, kart eline ulaşmadan alıcıya gösterilmez.
    const received = await db.all(
      `SELECT c.code, c.status, c.sent_at, c.stamped_at, c.thank_you_note, c.photo_path,
              CASE WHEN c.origin_city <> '' THEN c.origin_city ELSE s.city END AS from_city,
              CASE WHEN c.origin_country <> '' THEN c.origin_country ELSE s.country END AS from_country
       FROM cards c INNER JOIN users s ON s.id = c.sender_id
       WHERE c.recipient_id = $1 AND c.status = 'stamped' ORDER BY c.stamped_at`,
      [me.id],
    );
    const stamps = await db.all('SELECT stamp_id, earned_at FROM user_stamps WHERE user_id = $1 ORDER BY earned_at', [me.id]);
    const favorites = await db.all(
      `SELECT c.code, f.created_at FROM card_favorites f INNER JOIN cards c ON c.id = f.card_id
       WHERE f.user_id = $1 ORDER BY f.created_at`,
      [me.id],
    );
    const matches = await db.all(
      `SELECT m.status, m.created_at, m.closed_at, u.display_name, u.city, u.country
       FROM penpal_matches m
       INNER JOIN users u ON u.id = CASE WHEN m.user_a = $1 THEN m.user_b ELSE m.user_a END
       WHERE m.user_a = $1 OR m.user_b = $1 ORDER BY m.id`,
      [me.id],
    );
    const requestsSent = await db.all(
      'SELECT note, status, created_at FROM penpal_requests WHERE from_id = $1 ORDER BY id',
      [me.id],
    );

    const data = {
      exportedAt: new Date().toISOString(),
      profile: {
        email: me.email,
        handle: me.handle,
        displayName: me.display_name,
        city: me.city,
        country: me.country,
        languages: me.languages,
        bio: me.bio,
        tastes: me.tastes,
        createdAt: me.created_at,
        adultConfirmedAt: me.adult_confirmed_at || null,
      },
      address: decryptAddress(addrRow?.encrypted_payload),
      settings: {
        status: me.status,
        matchScope: me.match_scope,
        salonPublic: Boolean(me.salon_public),
        travelCity: me.travel_city || '',
        travelCountry: me.travel_country || '',
      },
      cardsSent: sent.map((row) => ({
        code: row.code,
        status: row.status,
        drawnAt: row.sent_at,
        postedAt: row.posted_at,
        stampedAt: row.stamped_at,
        expiredAt: row.expired_at,
        fromCity: row.origin_city || me.city,
        fromCountry: row.origin_country || me.country,
        toCity: row.to_city,
        toCountry: row.to_country,
        prompt: { tr: row.prompt_tr, en: row.prompt_en },
        noteReceived: row.thank_you_note,
        photoUrl: photoUrl(row),
      })),
      cardsReceived: received.map((row) => ({
        code: row.code,
        status: row.status,
        sentAt: row.sent_at,
        stampedAt: row.stamped_at,
        fromCity: row.from_city,
        fromCountry: row.from_country,
        noteWritten: row.thank_you_note,
        photoUrl: photoUrl(row),
      })),
      stamps: stamps.map((row) => ({ id: row.stamp_id, earnedAt: row.earned_at })),
      favorites: favorites.map((row) => ({ code: row.code, addedAt: row.created_at })),
      penpals: {
        settings: {
          open: Boolean(me.penpal_open),
          consentAt: me.penpal_consent_at || null,
          languages: (() => {
            try {
              return JSON.parse(me.penpal_languages || '[]');
            } catch {
              return [];
            }
          })(),
          length: me.penpal_length,
          pace: me.penpal_pace,
        },
        matches: matches.map((row) => ({
          status: row.status,
          matchedAt: row.created_at,
          closedAt: row.closed_at,
          name: row.display_name,
          city: row.city,
          country: row.country,
        })),
        requestsSent: requestsSent.map((row) => ({ note: row.note, status: row.status, sentAt: row.created_at })),
      },
    };

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="sentbyiris-verilerim.json"');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(JSON.stringify(data, null, 2));
  });

  // Hesap silme. Üyenin satırı silinmez, çünkü başkalarının kartları ona bağlıdır: adres ve profil o an
  // silinir, satır adsız bir "ayrılan üye" kaydına döner. Karşılıklı gidip gelmiş kartlar öteki üyelerin
  // defterinde, haritasında ve kilometresinde olduğu gibi kalır.
  router.delete('/account', requireAuth, express.json({ limit: '5kb' }), async (req, res) => {
    const key = `delete:${req.user.id}`;
    const hit = await takeHit(key, LOGIN_ACCT_WINDOW, LIMIT);
    if (!hit) {
      return res.status(429).json({ error: 'rate_limited' });
    }
    if (!verifyPassword(String(req.body?.password || ''), req.user.password_hash)) {
      await sweepHits();
      return res.status(403).json({ error: 'invalid_credentials' });
    }
    await dropHit(hit);

    const id = req.user.id;
    await db.tx(async (t) => {
      const me = await t.get('SELECT * FROM users WHERE id = $1 FOR UPDATE', [id]);
      if (!me || me.deleted_at) return;

      await t.run('DELETE FROM addresses WHERE user_id = $1', [id]);
      await t.run('DELETE FROM sessions WHERE user_id = $1', [id]);
      await t.run('DELETE FROM card_favorites WHERE user_id = $1', [id]);
      await t.run("DELETE FROM magic_tokens WHERE email = $1 AND used_at IS NULL", [me.email]);

      // Mektup arkadaşlığı: açık eşleşmeler kapanır (karşı taraf adresi artık görmez), gerisi silinir.
      await t.run(
        `UPDATE penpal_matches SET status = 'closed', closed_at = now(), closed_by = $1
         WHERE status = 'open' AND (user_a = $1 OR user_b = $1)`,
        [id],
      );
      await t.run('DELETE FROM penpal_suggestions WHERE user_id = $1 OR suggested_id = $1', [id]);
      await t.run('DELETE FROM penpal_requests WHERE from_id = $1 OR to_id = $1', [id]);
      await t.run('DELETE FROM penpal_blocks WHERE blocker_id = $1 OR blocked_id = $1', [id]);

      // Üyenin KENDİ eklediği fotoğraflar silinir (photo_by boşsa eski kayıt: alıcı eklemiştir).
      const photos = await t.all(
        'SELECT id, photo_path FROM cards WHERE photo_path IS NOT NULL AND COALESCE(photo_by, recipient_id) = $1',
        [id],
      );
      for (const photo of photos) {
        await t.run('DELETE FROM card_photos WHERE filename = $1', [photo.photo_path]);
        await t.run('UPDATE cards SET photo_path = NULL, photo_by = NULL WHERE id = $1', [photo.id]);
      }

      // Kartların şehirleri kartın üstünde kalır: profil boşalınca öteki üyelerin rotaları bozulmaz.
      await t.run('UPDATE cards SET dest_city = $2, dest_country = $3 WHERE recipient_id = $1 AND dest_city IS NULL', [
        id,
        me.city,
        me.country,
      ]);
      await t.run(
        `UPDATE cards
         SET origin_city = CASE WHEN origin_city = '' THEN $2 ELSE origin_city END,
             origin_country = CASE WHEN origin_country = '' THEN $3 ELSE origin_country END
         WHERE sender_id = $1 AND (origin_city = '' OR origin_country = '')`,
        [id, me.city, me.country],
      );

      // Ona doğru yolda olan kartlar düşer: gönderenlerin hakkı hemen açılır, ayrılan üyeye kredi yazılmaz.
      // posted_at doldurulur ki kart gönderenin "postalamadan iptal olan kart" sayımına girmesin.
      await t.run(
        `UPDATE cards SET status = 'expired', expired_at = now(), posted_at = COALESCE(posted_at, now())
         WHERE recipient_id = $1 AND status = 'traveling'`,
        [id],
      );

      // Kullanıcı adı başka bir üyede varsa (ör. e-postası "ayrilan-7@…" olan biri) sonuna rastgele ek gelir.
      let handle = `ayrilan-${id}`;
      while (await t.get('SELECT 1 AS x FROM users WHERE handle = $1 AND id != $2', [handle, id])) {
        handle = `ayrilan-${id}-${crypto.randomBytes(3).toString('hex')}`;
      }
      await t.run(
        `UPDATE users
         SET email = $2, password_hash = '', handle = $3, display_name = '',
             city = '', country = '', bio = '', tastes = '', languages = '',
             travel_city = '', travel_country = '',
             status = 'resting', auto_rested_at = NULL,
             salon_public = 0, receive_credits = 0,
             penpal_open = 0, penpal_languages = '[]', penpal_consent_at = NULL,
             deleted_at = now()
         WHERE id = $1`,
        [id, `silindi-${id}${TOMBSTONE_DOMAIN}`, handle],
      );
    });

    clearSessionCookie(res);
    return res.json({ ok: true });
  });

  /* -------------------- Profil & Şifreli Adres Kasası -------------------- */

  router.put('/profile', requireAuth, express.json({ limit: '16kb' }), async (req, res) => {
    const body = req.body ?? {};
    const displayName = cleanText(body.displayName, 60);
    const city = cleanText(body.city, 80);
    const country = cleanText(body.country, 40).toUpperCase() || 'TR';
    const languages = cleanText(body.languages, 80);
    const bio = cleanText(body.bio, 400);
    const tastes = cleanText(body.tastes, 400);
    // Gövdede hiç gönderilmeyen durum, kapsam ve duvar gizliliği olduğu gibi kalır:
    // eksik alan dinlenen üyeyi uyandırmaz, gizli duvarı açmaz.
    const status =
      body.status === undefined ? req.user.status : body.status === 'resting' ? 'resting' : 'active';
    const matchScope =
      body.matchScope === undefined ? req.user.match_scope : body.matchScope === 'domestic' ? 'domestic' : 'any';
    const salonPublic =
      body.salonPublic === undefined ? (req.user.salon_public ? 1 : 0) : body.salonPublic === false ? 0 : 1;
    const travelCity = cleanText(body.travelCity, 80);
    const travelCountry = travelCity ? cleanText(body.travelCountry, 10).toUpperCase() || country : '';

    if (displayName.length < 2) return res.status(400).json({ error: 'displayName' });
    if (city.length < 2) return res.status(400).json({ error: 'city' });
    // Ülke iki harfli ISO kodu olmalı; "Türkiye" gibi serbest yazı yurt içi eşleşmesini bozar.
    if (!/^[A-Z]{2}$/.test(country)) return res.status(400).json({ error: 'country' });
    if (travelCountry && !/^[A-Z]{2}$/.test(travelCountry)) return res.status(400).json({ error: 'country' });

    const addr = body.address ?? {};
    const cleanAddr = {
      recipientName: cleanText(addr.recipientName, 100),
      line1: cleanText(addr.line1, 160),
      line2: cleanText(addr.line2, 160),
      postalCode: cleanText(addr.postalCode, 30),
      city: cleanText(addr.city || city, 80),
      country: cleanText(addr.country || (country === 'TR' ? 'Türkiye' : country), 80),
    };

    if (cleanAddr.recipientName.length < 2 || cleanAddr.line1.length < 4) {
      return res.status(400).json({ error: 'address' });
    }

    const encrypted = encryptAddress(cleanAddr);
    const updated = await db.tx(async (t) => {
      const row = await t.get(
        `UPDATE users
         SET display_name = $1, city = $2, country = $3, languages = $4,
             bio = $5, tastes = $6, status = $7, match_scope = $8, salon_public = $9,
             travel_city = $10, travel_country = $11,
             auto_rested_at = NULL -- durumu üye kendisi belirledi
         WHERE id = $12
         RETURNING *`,
        [
          displayName,
          city,
          country,
          languages,
          bio,
          tastes,
          status,
          matchScope,
          salonPublic,
          travelCity,
          travelCountry,
          req.user.id,
        ],
      );

      await t.run(
        `INSERT INTO addresses (user_id, encrypted_payload, updated_at)
         VALUES ($1, $2, now())
         ON CONFLICT (user_id) DO UPDATE SET
           encrypted_payload = EXCLUDED.encrypted_payload,
           updated_at = now()`,
        [req.user.id, encrypted],
      );
      return row;
    });

    return res.json({ ok: true, user: await serializeUser(db, updated) });
  });

  /* -------------------- Yazı Masası (Desk) & Kart Çekme -------------------- */

  router.get('/desk', requireAuth, async (req, res) => {
    await reconcileExpired(db);

    const travelingRows = await db.all(
      `SELECT c.*, u.handle, u.display_name, u.city, u.country, u.languages, u.bio, u.tastes, a.encrypted_payload
       FROM cards c
       INNER JOIN users u ON u.id = c.recipient_id
       LEFT JOIN addresses a ON a.user_id = u.id
       WHERE c.sender_id = $1 AND c.status = 'traveling'
       ORDER BY c.sent_at DESC`,
      [req.user.id],
    );

    const stats = await db.get(
      `SELECT
         (SELECT COUNT(*)::int FROM cards WHERE sender_id = $1 AND status = 'stamped') AS sent_stamped,
         (SELECT COUNT(*)::int FROM cards WHERE recipient_id = $1 AND status = 'stamped') AS received_stamped,
         -- Alıcıya yalnızca sayı söylenir ve yalnızca gönderenin "postaladım" dediği kartlar sayılır.
         (SELECT COUNT(*)::int FROM cards
           WHERE recipient_id = $1 AND status = 'traveling' AND posted_at IS NOT NULL) AS incoming_traveling`,
      [req.user.id],
    );

    const limit = await slotLimitForSender(db, req.user.id);

    const traveling = travelingRows.map((row) => ({
      id: row.id,
      code: row.code,
      status: row.status,
      originCity: row.origin_city || req.user.city,
      originCountry: row.origin_country || req.user.country,
      sentAt: row.sent_at,
      // Postalanmadıysa null; o zaman postByDaysLeft 20 günlük süreden kalan tam gündür.
      postedAt: row.posted_at || null,
      postByDaysLeft: row.posted_at ? null : Math.max(0, POST_DAYS - daysBetween(row.sent_at)),
      // Yoldaki gün sayısı postalandığı günden başlar; postalanmadıysa çekildiği günden.
      daysElapsed: daysBetween(row.posted_at || row.sent_at),
      expiryDays: EXPIRY_DAYS,
      prompt: { tr: row.prompt_tr, en: row.prompt_en },
      recipient: {
        handle: row.handle,
        displayName: row.display_name,
        city: row.city,
        country: row.country,
        languages: row.languages,
        bio: row.bio,
        tastes: row.tastes,
        address: decryptAddress(row.encrypted_payload),
      },
    }));

    return res.json({
      profileReady: await isProfileReady(db, req.user),
      assets: { deskTop: optionalAsset('desk-top.jpg') },
      home: { city: req.user.city || '', country: req.user.country || '' },
      travelMode: req.user.travel_city
        ? { city: req.user.travel_city, country: req.user.travel_country || req.user.country }
        : null,
      slots: { used: traveling.length, limit },
      stats: {
        sentStamped: Number(stats.sent_stamped || 0),
        receivedStamped: Number(stats.received_stamped || 0),
        incomingTraveling: Number(stats.incoming_traveling || 0),
      },
      traveling,
    });
  });

  router.post('/cards/draw', requireAuth, async (req, res) => {
    const result = await drawCardFor(db, req.user);
    if (result.error) {
      const code =
        result.error === 'profile_incomplete'
          ? 400
          : result.error === 'slot_limit' || result.error === 'resting'
            ? 409
            : 404;
      return res.status(code).json(result);
    }
    return res.status(201).json(result);
  });

  // Gönderen kartı posta kutusuna attığını işaretler.
  router.post('/cards/:id/posted', requireAuth, async (req, res) => {
    const result = await markCardPosted(db, req.user, Number(req.params.id));
    if (result.error) {
      return res.status(result.error === 'not_found' ? 404 : 409).json(result);
    }
    return res.json({ ok: true, ...result });
  });

  /* -------------------- Damgala (Kart Kayıt) -------------------- */

  router.post('/cards/stamp', requireAuth, express.json({ limit: '2mb' }), async (req, res) => {
    const { code, photoDataUrl } = req.body ?? {};
    // NUL baytı PostgreSQL metin sütununa yazılamaz; nottan ayıklanır.
    const note = String(req.body?.note || '').replace(/\u0000/g, '');

    const stampKey = `stamp:${req.user.id}`;
    if (await isOver(stampKey, STAMP_WINDOW, STAMP_LIMIT)) {
      return res.status(429).json({ error: 'rate_limited' });
    }
    // Başkasına ait kod da "bulunamadı" döner (404): kodun var olup olmadığı söylenmez.
    const stampFailed = async (failure) => {
      await addHit(stampKey);
      const status =
        failure.error === 'not_found'
          ? 404
          : failure.error === 'own_card'
            ? 403
            : failure.error === 'already_stamped'
              ? 409
              : 400;
      return res.status(status).json(failure);
    };

    // Kod, fotoğraf kaydedilmeden önce doğrulanır: başarısız deneme fotoğraf yazıp silmez.
    const checked = await findStampableCard(db, req.user, code);
    if (checked.error) return stampFailed(checked);

    const saved = await saveCardPhoto(db, photoDataUrl);
    if (!saved.ok) {
      return res.status(400).json({ error: saved.error });
    }

    const result = await stampCardFor(db, req.user, {
      code,
      note,
      photoPath: saved.filename,
    });

    // Kart damgalanamadıysa ya da kartta zaten fotoğraf varsa yeni yükleme kullanılmaz.
    if (saved.filename && (result.error || result.stamped.photoKept)) {
      await removeCardPhoto(db, saved.filename);
    }

    if (result.error) return stampFailed(result);

    // Gönderene "Kartın ulaştı" e-postası (RESEND_API_KEY varsa). Yanıttan ÖNCE beklenir: sunucusuz
    // ortam yanıt gidince işlevi dondurur, yarım kalan gönderim kaybolur. En çok 4 saniye beklenir;
    // e-posta gönderilemese de damga geçerlidir. Hesabını silmiş gönderene e-posta gitmez.
    const senderRow = await db.get(
      `SELECT u.email, u.display_name, u.deleted_at, u.ui_lang FROM cards c
       INNER JOIN users u ON u.id = c.sender_id WHERE c.id = $1`,
      [result.stamped.id],
    );
    if (senderRow && !senderRow.deleted_at && isMailConfigured()) {
      await withTimeout(
        sendStampedEmail({
          to: senderRow.email,
          senderName: senderRow.display_name,
          recipientName: req.user.display_name || req.user.handle,
          recipientCity: req.user.city || '',
          code: result.stamped.code,
          note: result.stamped.thankYouNote,
          lang: senderRow.ui_lang === 'en' ? 'en' : 'tr',
        }),
        MAIL_WAIT_MS,
      );
    }

    // Paylaşılabilir görsel için yalnızca şehir, ülke, km ve gün; gönderenin duvarı gizliyse şehri boş kalır.
    const shareRow = await db.get(
      `SELECT c.sent_at, c.stamped_at, c.origin_city, c.origin_country,
              s.city AS sender_city, s.country AS sender_country, s.salon_public AS sender_public
       FROM cards c INNER JOIN users s ON s.id = c.sender_id WHERE c.id = $1`,
      [result.stamped.id],
    );
    let share = null;
    if (shareRow) {
      const fromCity = shareRow.origin_city || shareRow.sender_city;
      const fromCountry = shareRow.origin_country || shareRow.sender_country;
      share = {
        direction: 'received',
        fromCity: shareRow.sender_public === 1 ? fromCity : '',
        fromCountry: fromCountry || '',
        toCity: req.user.city || '',
        toCountry: req.user.country || '',
        km: distanceKm(
          resolveCityCoords(fromCity, fromCountry),
          resolveCityCoords(req.user.city, req.user.country),
        ),
        days: daysBetween(shareRow.sent_at, shareRow.stamped_at || undefined),
        stampedAt: shareRow.stamped_at,
      };
    }

    return res.json({ ...result, share });
  });

  /* -------------------- Mektup Defteri (Ledger) & Favoriler -------------------- */

  router.get('/ledger', requireAuth, async (req, res) => {
    await reconcileExpired(db);

    const favIds = new Set(
      (await db.all('SELECT card_id FROM card_favorites WHERE user_id = $1', [req.user.id])).map((r) => r.card_id),
    );
    const homeCoords = resolveCityCoords(req.user.city || 'İstanbul', req.user.country || 'TR');
    // Çıkış yeri kartın yola çıktığı şehirdir (yolculuk modu); boşsa gönderenin şehri kullanılır.
    const originOf = (row, city, country) => ({
      city: row.origin_city || city,
      country: row.origin_country || country,
    });

    const received = (
      await db.all(
        `SELECT c.*, u.display_name AS peer_name, u.city AS peer_city, u.country AS peer_country
         FROM cards c
         INNER JOIN users u ON u.id = c.sender_id
         WHERE c.recipient_id = $1 AND c.status = 'stamped'
         ORDER BY c.stamped_at DESC`,
        [req.user.id],
      )
    ).map((row) => {
        const from = originOf(row, row.peer_city, row.peer_country);
        return {
          id: row.id,
          code: row.code,
          direction: 'received',
          peerName: row.peer_name,
          peerCity: from.city,
          peerCountry: from.country,
          distanceKm: distanceKm(resolveCityCoords(from.city, from.country), homeCoords),
          sentAt: row.sent_at,
          stampedAt: row.stamped_at,
          travelDays: daysBetween(row.sent_at, row.stamped_at || undefined),
          thankYouNote: row.thank_you_note,
          photoUrl: row.photo_path ? `/uploads/${row.photo_path}` : null,
          photoMine: isPhotoMine(row, req.user.id),
          isFavorite: favIds.has(row.id),
        };
      });

    const sent = (
      await db.all(
        `SELECT c.*, u.display_name AS peer_name,
                COALESCE(c.dest_city, u.city) AS peer_city, COALESCE(c.dest_country, u.country) AS peer_country
         FROM cards c
         INNER JOIN users u ON u.id = c.recipient_id
         WHERE c.sender_id = $1 AND c.status IN ('stamped', 'expired')
         ORDER BY COALESCE(c.stamped_at, c.expired_at, c.sent_at) DESC`,
        [req.user.id],
      )
    ).map((row) => ({
        id: row.id,
        code: row.code,
        direction: 'sent',
        status: row.status,
        peerName: row.peer_name,
        peerCity: row.peer_city,
        peerCountry: row.peer_country,
        distanceKm: distanceKm(
          row.origin_city ? resolveCityCoords(row.origin_city, row.origin_country || req.user.country) : homeCoords,
          resolveCityCoords(row.peer_city, row.peer_country),
        ),
        sentAt: row.sent_at,
        stampedAt: row.stamped_at,
        travelDays: row.stamped_at ? daysBetween(row.sent_at, row.stamped_at) : daysBetween(row.sent_at),
        thankYouNote: row.thank_you_note,
        photoUrl: row.photo_path ? `/uploads/${row.photo_path}` : null,
        photoMine: isPhotoMine(row, req.user.id),
        isFavorite: favIds.has(row.id),
      }));

    return res.json({ received, sent });
  });

  router.post('/cards/:id/favorite', requireAuth, async (req, res) => {
    const cardId = Number(req.params.id);
    if (!isId(cardId)) {
      return res.status(400).json({ error: 'invalid_id' });
    }

    const card = await db.get(
      `SELECT c.id, c.sender_id, c.recipient_id, c.status, r.salon_public AS recipient_public
       FROM cards c
       INNER JOIN users r ON r.id = c.recipient_id
       WHERE c.id = $1`,
      [cardId],
    );

    // Yalnızca ulaşmış (damgalanmış) kartlar favorilenebilir; yoldaki kart alıcıya görünmez.
    // Başkasının kartı sergi kuralıyla görünür: yalnızca ALICININ duvarı açıksa.
    // Görülemeyen kart, hiç olmayan kartla aynı yanıtı alır: kartın var olduğu söylenmez.
    const isOwner = card && (card.sender_id === req.user.id || card.recipient_id === req.user.id);
    if (!card || card.status !== 'stamped' || (!isOwner && card.recipient_public !== 1)) {
      return res.status(404).json({ error: 'not_found' });
    }

    // Önce silmeyi dener; silinen satır yoksa ekler. Aynı anda gelen iki istek hata üretmez.
    const removed = await db.run('DELETE FROM card_favorites WHERE user_id = $1 AND card_id = $2', [
      req.user.id,
      cardId,
    ]);
    if (removed.rowCount > 0) {
      return res.json({ ok: true, isFavorite: false });
    }

    await db.run('INSERT INTO card_favorites (user_id, card_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
      req.user.id,
      cardId,
    ]);
    return res.json({ ok: true, isFavorite: true });
  });

  /* -------------------- Boya Atlası & Pul Defteri -------------------- */

  router.get('/atlas', requireAuth, async (req, res) => {
    await reconcileExpired(db);
    return res.json(
      await buildAtlasData(db, req.user, { includeTraveling: true, viewerId: req.user.id }),
    );
  });

  /* -------------------- Yıllık Posta Özeti (yalnızca üyenin kendi kartları) -------------------- */

  router.get('/summary', requireAuth, async (req, res) => {
    await reconcileExpired(db);
    // Yeni kazanılan pullar user_stamps tablosuna yazılsın diye Pul Defteri bir kez hesaplanır.
    await buildAtlasData(db, req.user, { viewerId: req.user.id });

    const me = req.user.id;
    // Yıl, eskisi gibi UTC takvimine göre sayılır.
    const year = new Date().getUTCFullYear();
    const rows = await db.all(
      `SELECT c.sender_id, c.sent_at, c.stamped_at, c.origin_city, c.origin_country,
              s.city AS sender_city, s.country AS sender_country, s.salon_public AS sender_public,
              COALESCE(c.dest_city, r.city) AS recipient_city, COALESCE(c.dest_country, r.country) AS recipient_country,
              r.salon_public AS recipient_public
       FROM cards c
       INNER JOIN users s ON s.id = c.sender_id
       INNER JOIN users r ON r.id = c.recipient_id
       WHERE (c.sender_id = $1 OR c.recipient_id = $1)
         AND c.status = 'stamped'
         AND EXTRACT(YEAR FROM c.stamped_at AT TIME ZONE 'UTC')::int = $2`,
      [me, year],
    );

    let sent = 0;
    let received = 0;
    let totalKm = 0;
    const cities = new Set();
    const countries = new Set();
    const months = new Map();
    const trips = rows.map((row) => {
      const isSent = row.sender_id === me;
      if (isSent) sent += 1;
      else received += 1;
      const fromCity = row.origin_city || row.sender_city || '';
      const fromCountry = (row.origin_country || row.sender_country || '').toUpperCase();
      const toCity = row.recipient_city || '';
      const toCountry = (row.recipient_country || '').toUpperCase();
      const km = distanceKm(resolveCityCoords(fromCity, fromCountry), resolveCityCoords(toCity, toCountry));
      totalKm += km;
      const peerCity = isSent ? toCity : fromCity;
      const peerCountry = isSent ? toCountry : fromCountry;
      if (peerCity) cities.add(`${peerCity.toLocaleLowerCase('tr')}|${peerCountry}`);
      if (peerCountry) countries.add(peerCountry);
      const month = String(row.stamped_at).slice(0, 7);
      months.set(month, (months.get(month) || 0) + 1);
      // Karşı tarafın şehri yalnızca onun duvarı açıksa döner; ülkesi her zaman.
      const peerPublic = (isSent ? row.recipient_public : row.sender_public) === 1;
      return {
        direction: isSent ? 'sent' : 'received',
        km,
        days: daysBetween(row.sent_at, row.stamped_at || undefined),
        from: { city: isSent || peerPublic ? fromCity : '', country: fromCountry },
        to: { city: !isSent || peerPublic ? toCity : '', country: toCountry },
      };
    });

    const pick = (better) => trips.reduce((best, trip) => (!best || better(trip, best) ? trip : best), null);
    const longest = pick((a, b) => a.km > b.km);
    const fastest = pick((a, b) => a.days < b.days || (a.days === b.days && a.km > b.km));
    const slowest = pick((a, b) => a.days > b.days);
    let busiestMonth = null;
    for (const [month, count] of months) {
      if (!busiestMonth || count > busiestMonth.count) busiestMonth = { month, count };
    }

    const stampsEarned = (
      await db.get(
        "SELECT COUNT(*)::int AS n FROM user_stamps WHERE user_id = $1 AND EXTRACT(YEAR FROM earned_at AT TIME ZONE 'UTC')::int = $2",
        [me, year],
      )
    ).n;
    const penpals = (
      await db.get(
        "SELECT COUNT(*)::int AS n FROM penpal_matches WHERE (user_a = $1 OR user_b = $1) AND EXTRACT(YEAR FROM created_at AT TIME ZONE 'UTC')::int = $2",
        [me, year],
      )
    ).n;

    return res.json({
      year: Number(year),
      sent,
      received,
      totalKm,
      cities: cities.size,
      countries: countries.size,
      longest,
      fastest,
      slowest,
      busiestMonth,
      stampsEarned: Number(stampsEarned || 0),
      penpals: Number(penpals || 0),
    });
  });

  /* -------------------- Kamuya Açık Sergi Duvarı (/@handle) -------------------- */

  router.get('/salon/:handle', async (req, res) => {
    await reconcileExpired(db);
    const handle = String(req.params.handle || '')
      .trim()
      .toLowerCase();
    // Denetim karakteri (ör. NUL) taşıyan ad hiçbir üyenin adı olamaz; veritabanına sorulmaz.
    if (!handle || handle.search(CONTROL_RE) !== -1) return res.status(404).json({ error: 'not_found' });

    const owner = await db.get('SELECT * FROM users WHERE handle = $1', [handle]);
    // Hesabını silmiş ya da askıya alınmış üyenin duvarı yoktur.
    if (!owner || owner.deleted_at || owner.suspended_at) return res.status(404).json({ error: 'not_found' });

    const isSelf = req.user?.id === owner.id;
    if (!owner.salon_public && !isSelf) {
      return res.status(403).json({ error: 'private_salon' });
    }

    const atlas = await buildAtlasData(db, owner, {
      includeTraveling: false,
      viewerId: req.user?.id || null,
      // Sahibi kendi duvarına bakmıyorsa karşı tarafın gizliliği korunur.
      publicView: !isSelf,
    });

    // Kamuya açık sergide e-posta ve fiziksel adres ASLA dönülmez.
    return res.json({
      profile: {
        handle: owner.handle,
        displayName: owner.display_name || owner.handle,
        city: owner.city,
        country: owner.country,
        languages: owner.languages,
        bio: owner.bio,
        tastes: owner.tastes,
        status: owner.status,
      },
      ...atlas,
    });
  });

  /* -------------------- Topluluk Galerisi & Temalar -------------------- */

  // Sergi yalnızca giriş yapmış üyelere açıktır.
  router.get('/gallery', requireAuth, async (req, res) => {
    await reconcileExpired(db);

    // Gizlilik kuralı: kart yalnızca ALICININ duvarı açıksa sergilenir (not ve fotoğraf alıcıya aittir).
    // Askıya alınmış bir üyenin gönderdiği ya da aldığı kartlar sergide görünmez; karşı tarafın defterinde kalır.
    // Gönderenin duvarı kapalıysa adı, kullanıcı adı, çıkış şehri ve ülkesi döndürülmez.
    const galleryFrom = `FROM cards c
         INNER JOIN users s ON s.id = c.sender_id
         INNER JOIN users r ON r.id = c.recipient_id
         WHERE c.status = 'stamped'
           AND r.salon_public = 1
           AND s.suspended_at IS NULL
           AND r.suspended_at IS NULL`;
    const gallerySelect = `SELECT c.*,
                s.handle AS sender_handle, s.display_name AS sender_name,
                s.city AS sender_city, s.country AS sender_country, s.salon_public AS sender_public,
                r.handle AS recipient_handle, r.display_name AS recipient_name,
                r.city AS recipient_city, r.country AS recipient_country
         ${galleryFrom}`;
    const offset = Math.max(0, Math.min(5000, Number.parseInt(req.query.offset, 10) || 0));
    const rows = await db.all(`${gallerySelect} ORDER BY c.stamped_at DESC LIMIT 24 OFFSET $1`, [offset]);
    const total = (
      await db.get(
        `SELECT COUNT(*)::int AS n FROM cards c
         INNER JOIN users s ON s.id = c.sender_id
         INNER JOIN users r ON r.id = c.recipient_id
         WHERE c.status = 'stamped' AND r.salon_public = 1 AND s.suspended_at IS NULL AND r.suspended_at IS NULL`,
      )
    ).n;

    // Bugünün kartı: aynı sergi kuralları, yalnızca fotoğraflı kartlar. Seçim İstanbul takvim gününün
    // karmasından gelir; böylece gün boyunca herkes aynı kartı görür. Bugün damgalananlar ertesi güne kalır.
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());
    // Göndericinin eklediği fotoğraf, göndericinin duvarı kapalıysa sergilenmez (bugünün kartı için de).
    const photoFilter =
      "AND c.photo_path IS NOT NULL AND c.photo_path != '' AND NOT (COALESCE(c.photo_by, c.recipient_id) = c.sender_id AND COALESCE(s.salon_public, 0) != 1)";
    // "Bugünden önce" sınırı eskisi gibi: damga zamanının UTC günü, İstanbul'un bugünkü tarihinden küçük olmalı.
    // Bütün fotoğraflı kartlar belleğe alınmaz: önce sayılır, sonra sıradaki tek kart okunur.
    let dayHash = 2166136261;
    for (const ch of today) dayHash = Math.imul(dayHash ^ ch.charCodeAt(0), 16777619) >>> 0;
    let featuredPool = { where: `${photoFilter} AND c.stamped_at < $1::timestamptz`, params: [`${today}T00:00:00Z`] };
    const countPool = async () =>
      (await db.get(`SELECT COUNT(*)::int AS n ${galleryFrom} ${featuredPool.where}`, featuredPool.params)).n;
    let photoCount = await countPool();
    if (photoCount === 0) {
      featuredPool = { where: photoFilter, params: [] };
      photoCount = await countPool();
    }
    const featuredRow = photoCount
      ? await db.get(
          `${gallerySelect} ${featuredPool.where} ORDER BY c.id LIMIT 1 OFFSET $${featuredPool.params.length + 1}`,
          [...featuredPool.params, dayHash % photoCount],
        )
      : null;

    const toCard = (row) => {
      const fromCity = row.origin_city || row.sender_city;
      const fromCountry = row.origin_country || row.sender_country;
      const senderPublic = row.sender_public === 1;
      return {
        id: row.id,
        code: row.code,
        fromCity: senderPublic ? fromCity : '',
        fromCountry: senderPublic ? fromCountry : '',
        toCity: row.recipient_city,
        toCountry: row.recipient_country,
        senderName: senderPublic ? row.sender_name : null,
        senderHandle: senderPublic ? row.sender_handle : null,
        recipientName: row.recipient_name,
        recipientHandle: row.recipient_handle,
        distanceKm: distanceKm(
          resolveCityCoords(fromCity, fromCountry),
          resolveCityCoords(row.recipient_city, row.recipient_country),
        ),
        travelDays: daysBetween(row.sent_at, row.stamped_at || undefined),
        stampedAt: row.stamped_at,
        thankYouNote: row.thank_you_note,
        photoUrl:
          row.photo_path && !((row.photo_by ?? row.recipient_id) === row.sender_id && !senderPublic)
            ? `/uploads/${row.photo_path}`
            : null,
      };
    };
    const cards = rows.map(toCard);

    return res.json({
      assets: {
        wall: optionalAsset('gallery-wall.jpg'),
        postcardBack: optionalAsset('postcard-back.jpg'),
      },
      cards,
      total: Number(total),
      featured: featuredRow ? toCard(featuredRow) : null,
    });
  });

  /* -------------------- Güvenlik & Moderasyon Bildirimi -------------------- */

  const REPORT_REASONS = new Set(['address_visible', 'inappropriate', 'spam', 'other']);

  // Karta fotoğraf ekleme: gönderen her zaman, alıcı kart damgalandıktan sonra.
  // Kart başına tek fotoğraf; ilk ekleyenin fotoğrafı kalır, yalnızca o değiştirebilir.
  const photoCardFor = async (req) => {
    const cardId = Number(req.params.id);
    if (!isId(cardId)) return { status: 400, error: 'invalid_id' };
    const card = await db.get('SELECT * FROM cards WHERE id = $1', [cardId]);
    if (!card) return { status: 404, error: 'not_found' };
    const isSender = card.sender_id === req.user.id;
    const isRecipient = card.recipient_id === req.user.id && card.status === 'stamped';
    if (!isSender && !isRecipient) return { status: 403, error: 'forbidden' };
    if (card.photo_path && !isPhotoMine(card, req.user.id)) return { status: 409, error: 'photo_exists' };
    return { card };
  };

  router.put('/cards/:id/photo', requireAuth, express.json({ limit: '2mb' }), async (req, res) => {
    const found = await photoCardFor(req);
    if (found.error) return res.status(found.status).json({ error: found.error });

    const saved = await saveCardPhoto(db, req.body?.photoDataUrl);
    if (!saved.ok) return res.status(400).json({ error: saved.error });
    if (!saved.filename) return res.status(400).json({ error: 'invalid_image' });

    await db.run('UPDATE cards SET photo_path = $1, photo_by = $2 WHERE id = $3', [
      saved.filename,
      req.user.id,
      found.card.id,
    ]);
    await removeCardPhoto(db, found.card.photo_path);
    return res.json({ ok: true, photoUrl: `/uploads/${saved.filename}`, photoMine: true });
  });

  router.delete('/cards/:id/photo', requireAuth, async (req, res) => {
    const found = await photoCardFor(req);
    if (found.error) return res.status(found.status).json({ error: found.error });
    if (!found.card.photo_path) return res.json({ ok: true, photoUrl: null, photoMine: false });

    await db.run('UPDATE cards SET photo_path = NULL, photo_by = NULL WHERE id = $1', [found.card.id]);
    await removeCardPhoto(db, found.card.photo_path);
    return res.json({ ok: true, photoUrl: null, photoMine: false });
  });

  router.post('/reports', requireAuth, express.json({ limit: '5kb' }), async (req, res) => {
    const cardId = Number(req.body?.cardId);
    const reason = String(req.body?.reason || '').trim();
    const details = cleanText(req.body?.details, 400);

    if (!isId(cardId)) {
      return res.status(400).json({ error: 'invalid_card' });
    }
    if (!REPORT_REASONS.has(reason)) {
      return res.status(400).json({ error: 'invalid_reason' });
    }

    const card = await db.get(
      `SELECT c.id, c.sender_id, c.recipient_id, c.status, c.photo_path, r.salon_public AS recipient_public
       FROM cards c
       INNER JOIN users r ON r.id = c.recipient_id
       WHERE c.id = $1`,
      [cardId],
    );
    if (!card) return res.status(404).json({ error: 'not_found' });
    // Kart taraflarına her zaman görünür; başkası yalnızca sergide görebildiği kartı bildirebilir
    // (damgalanmış ve ALICININ duvarı açık). Görülemeyen kart, hiç olmayan kartla aynı yanıtı alır.
    const isPartyOfCard = card.sender_id === req.user.id || card.recipient_id === req.user.id;
    const inGallery = card.status === 'stamped' && card.recipient_public === 1;
    if (!isPartyOfCard && !inGallery) return res.status(404).json({ error: 'not_found' });

    await db.run(
      `INSERT INTO card_reports (reporter_id, card_id, reason, details)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (reporter_id, card_id) DO UPDATE SET
         reason = EXCLUDED.reason,
         details = EXCLUDED.details`,
      [req.user.id, cardId, reason, details],
    );

    // Kartın alıcısı veya göndericisi "adres yüzü görünüyor" bildirirse fotoğrafı anında gizle.
    const isParty = card.sender_id === req.user.id || card.recipient_id === req.user.id;
    let photoHidden = false;
    if (reason === 'address_visible' && isParty) {
      await db.run('UPDATE cards SET photo_path = NULL, photo_by = NULL WHERE id = $1', [cardId]);
      // Fotoğrafın kendisi de silinir; yoksa adresi bilen herkes /uploads yolundan fotoğrafa ulaşmaya devam eder.
      await removeCardPhoto(db, card.photo_path);
      photoHidden = true;
    }

    return res.status(201).json({ ok: true, photoHidden });
  });

  /* -------------------- Pul Defteri -------------------- */

  // Sıradaki hedef ve üyenin henüz görmediği yeni pullar (kazanma anı için).
  router.get('/stamps', requireAuth, async (req, res) => {
    await reconcileExpired(db);
    const data = await buildAtlasData(db, req.user, { viewerId: req.user.id });
    return res.json({ series: data.stampSeries, next: data.nextStamp, fresh: data.freshStamps });
  });

  router.post('/stamps/seen', requireAuth, async (req, res) => {
    await markStampsSeen(db, req.user.id);
    return res.json({ ok: true });
  });

  /* -------------------- Mektup arkadaşlığı (isteğe bağlı) -------------------- */

  const PENPAL_STATUS = {
    not_found: 404,
    unavailable: 409,
    pending_limit: 429,
    weekly_limit: 429,
  };
  // Mektup işlemlerini çalıştırır, kural hatalarını { error } olarak döndürür,
  // başarıda güncel genel görünümü (ve üyeyi) yollar.
  const penpalAction = (handler) => async (req, res) => {
    try {
      await handler(req);
    } catch (err) {
      if (!isPenpalError(err)) throw err;
      return res.status(PENPAL_STATUS[err.code] || 400).json({ error: err.code });
    }
    const fresh = await db.get('SELECT * FROM users WHERE id = $1', [req.user.id]);
    return res.json({ ok: true, user: await serializeUser(db, fresh), ...(await penpalOverview(db, fresh)) });
  };
  const penpalJson = express.json({ limit: '8kb' });

  router.get('/penpals', requireAuth, async (req, res) => res.json(await penpalOverview(db, req.user)));

  router.put(
    '/penpals/settings',
    requireAuth,
    penpalJson,
    penpalAction((req) => savePenpalSettings(db, req.user, req.body ?? {})),
  );

  router.post(
    '/penpals/requests',
    requireAuth,
    penpalJson,
    penpalAction((req) => sendPenpalRequest(db, req.user, Number(req.body?.userId), req.body?.note)),
  );

  router.post(
    '/penpals/requests/:id/accept',
    requireAuth,
    penpalAction((req) => acceptPenpalRequest(db, req.user, Number(req.params.id))),
  );

  router.post(
    '/penpals/requests/:id/pass',
    requireAuth,
    penpalAction((req) => passPenpalRequest(db, req.user, Number(req.params.id))),
  );

  router.post(
    '/penpals/matches/:id/close',
    requireAuth,
    penpalAction((req) => closePenpalMatch(db, req.user, Number(req.params.id))),
  );

  router.post(
    '/penpals/block',
    requireAuth,
    penpalJson,
    penpalAction((req) =>
      blockPenpal(db, req.user, Number(req.body?.userId), {
        report: req.body?.report === true,
        reason: String(req.body?.reason || ''),
        details: cleanText(req.body?.details, 400),
      }),
    ),
  );

  /* -------------------- Geliştirme Yardımcısı: Örnek Gelen Kart -------------------- */

  if (process.env.NODE_ENV !== 'production') {
    router.post('/dev/sample-incoming', requireAuth, async (req, res) => {
      const sender = await db.get('SELECT * FROM users WHERE id != $1 AND is_demo = 1 ORDER BY RANDOM() LIMIT 1', [
        req.user.id,
      ]);
      if (!sender) return res.status(404).json({ error: 'no_demo_sender' });

      let code = generateIrisCode();
      while (await db.get('SELECT 1 AS x FROM cards WHERE code = $1', [code])) {
        code = generateIrisCode();
      }
      const prompt = pickPrompt(crypto.randomInt(0, 100));
      await db.run(
        `INSERT INTO cards (code, sender_id, recipient_id, status, prompt_tr, prompt_en, sent_at, posted_at)
         VALUES ($1, $2, $3, 'traveling', $4, $5,
                 now() - make_interval(secs => 4 * 86400), now() - make_interval(secs => 4 * 86400))`,
        [code, sender.id, req.user.id, prompt.tr, prompt.en],
      );

      return res.status(201).json({
        code,
        senderName: sender.display_name,
        senderCity: sender.city,
      });
    });
  }

  return router;
}
