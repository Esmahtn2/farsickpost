import crypto from 'node:crypto';
import { existsSync, unlinkSync, writeFileSync } from 'node:fs';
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
import { getDb, UPLOADS_DIR } from './db.js';
import {
  drawCardFor,
  EXPIRY_DAYS,
  POST_DAYS,
  isProfileReady,
  reconcileExpired,
  markCardPosted,
  slotLimitForSender,
  findStampableCard,
  stampCardFor,
} from './matching.js';
import { isMailConfigured, sendStampedEmail } from './mailer.js';
import { stripImageMetadata } from './imageClean.js';
import { pickPrompt } from './prompts.js';
import { distanceKm, resolveCityCoords } from './atlas.js';
import { checkInvite, consumeInvite } from './waitlist.js';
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

function makeHandle(db, email) {
  let base = email
    .split('@')[0]
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 20);
  // Sayfa adresi (/@kullanici) en az 2 karakter ister; kısa ya da Latin dışı e-posta adları için yedek ad.
  if (base.length < 2) base = 'messenger';
  let candidate = base;
  while (db.prepare('SELECT 1 FROM users WHERE handle = ?').get(candidate)) {
    candidate = `${base}-${crypto.randomInt(100, 999)}`;
  }
  return candidate;
}

function serializeUser(db, user) {
  const addrRow = db
    .prepare('SELECT encrypted_payload FROM addresses WHERE user_id = ?')
    .get(user.id);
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
    profileReady: isProfileReady(db, user),
    penpalOpen: Boolean(user.penpal_open),
    address,
  };
}

/** Kullanıcının Boya Atlası rotalarını, kilometrelerini ve Pul Defterini hesaplar. */
function buildAtlasData(db, user, { includeTraveling = true, viewerId = null, publicView = false } = {}) {
  const homeCoords = resolveCityCoords(user.city || 'İstanbul', user.country || 'TR');
  const home = {
    city: user.city || 'İstanbul',
    country: user.country || 'TR',
    ...homeCoords,
  };

  const favIds = new Set(
    viewerId
      ? db
          .prepare('SELECT card_id FROM card_favorites WHERE user_id = ?')
          .all(viewerId)
          .map((r) => r.card_id)
      : [],
  );

  const statusFilter = includeTraveling ? "('stamped', 'traveling')" : "('stamped')";
  const rows = db
    .prepare(
      `SELECT c.*,
              s.display_name AS sender_name, s.city AS sender_city, s.country AS sender_country,
              r.display_name AS recipient_name, r.city AS recipient_city, r.country AS recipient_country,
              s.salon_public AS sender_public, r.salon_public AS recipient_public
       FROM cards c
       INNER JOIN users s ON s.id = c.sender_id
       INNER JOIN users r ON r.id = c.recipient_id
       WHERE (c.sender_id = ? OR c.recipient_id = ?)
         AND c.status IN ${statusFilter}
         AND NOT (c.status = 'traveling' AND c.recipient_id = ?)
         ${publicView ? 'AND r.salon_public = 1' : ''}
       ORDER BY COALESCE(c.stamped_at, c.sent_at) DESC`,
    )
    .all(user.id, user.id, user.id);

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

  const penpals = db
    .prepare('SELECT COUNT(*) AS n FROM penpal_matches WHERE user_a = ? OR user_b = ?')
    .get(user.id, user.id).n;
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
  const freshStamps = publicView ? [] : syncEarnedStamps(db, user.id, stamps);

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

/** İsteğe bağlı base64 (data URL) kart fotoğrafını doğrular ve uploads/ klasörüne yazar. */
/** Yüklenmiş bir fotoğraf dosyasını siler (yoksa sessizce geçer). */
function removeCardPhoto(filename) {
  if (!filename || !/^[a-z0-9-]+\.(jpg|png|webp)$/.test(filename)) return;
  try {
    unlinkSync(path.join(UPLOADS_DIR, filename));
  } catch {
    /* dosya zaten yok */
  }
}

/** Fotoğrafı bu kullanıcı mı ekledi? (photo_by boşsa eski kayıt: alıcı eklemiştir.) */
function isPhotoMine(row, userId) {
  return Boolean(row.photo_path) && (row.photo_by ?? row.recipient_id) === userId;
}

function saveCardPhoto(dataUrl) {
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

  // Konum (GPS), kamera ve metin bilgisi diske yazılmadan önce ayıklanır; ayıklanamayan dosya reddedilir.
  const clean = stripImageMetadata(mime, buffer);
  if (!clean) return { ok: false, error: 'invalid_image' };

  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const filename = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}.${ext}`;
  writeFileSync(path.join(UPLOADS_DIR, filename), clean);
  return { ok: true, filename };
}

function daysBetween(isoA, isoB = new Date().toISOString()) {
  const a = Date.parse(isoA.includes('T') ? isoA : `${isoA.replace(' ', 'T')}Z`);
  const b = Date.parse(isoB.includes('T') ? isoB : `${isoB.replace(' ', 'T')}Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.max(0, Math.floor((b - a) / 86_400_000));
}

/** getWaitlistDb: bekleme listesinin PostgreSQL havuzunu döndüren işlev (davet doğrulaması için); yoksa null. */
export function createAppRouter({ getWaitlistDb = () => null } = {}) {
  const router = express.Router();
  const db = getDb();

  // Hız sınırı (bellekte). Giriş için yalnızca BAŞARISIZ denemeler sayılır:
  //  - IP başına dakikada 10 başarısız giriş,
  //  - hesap (e-posta) başına 5 dakikada 10 başarısız giriş.
  // Kayıt için IP başına 10 dakikada 10 deneme sayılır. Başarılı giriş, çıkış ve /auth/me sayılmaz.
  const failHits = new Map();
  const recentHits = (key, windowMs) => {
    const now = Date.now();
    const recent = (failHits.get(key) || []).filter((t) => now - t < windowMs);
    if (recent.length) failHits.set(key, recent);
    else failHits.delete(key);
    return recent;
  };
  const isOver = (key, windowMs, max) => recentHits(key, windowMs).length >= max;
  const addHit = (key, windowMs) => {
    const recent = recentHits(key, windowMs);
    recent.push(Date.now());
    failHits.set(key, recent);
  };
  const LOGIN_IP_WINDOW = 60_000;
  const LOGIN_ACCT_WINDOW = 300_000;
  const REGISTER_WINDOW = 600_000;
  const LIMIT = 10;
  // Damga: üye başına 15 dakikada 8 BAŞARISIZ deneme; başarılı damga sayılmaz.
  const STAMP_WINDOW = 900_000;
  const STAMP_LIMIT = 8;
  setInterval(() => {
    for (const key of [...failHits.keys()]) recentHits(key, STAMP_WINDOW);
  }, 60_000).unref();

  // Bilinmeyen e-postada da bir scrypt doğrulaması çalışsın diye sabit sahte özet:
  // yanıt süresi hesabın var olup olmadığını ele vermez.
  const DUMMY_PASSWORD_HASH = hashPassword(randomToken(24));

  // Son görülme zamanını tazeler. Hesap hareketsizlik kuralıyla (auto_rested_at dolu)
  // dinlenmeye alınmışsa tekrar aktif yapar; üyenin kendi seçtiği dinlenme korunur.
  const touchUser = (user) => {
    db.prepare(
      `UPDATE users
       SET last_seen_at = datetime('now'),
           status = CASE WHEN status = 'resting' AND auto_rested_at IS NOT NULL THEN 'active' ELSE status END,
           auto_rested_at = CASE WHEN status = 'resting' AND auto_rested_at IS NOT NULL THEN NULL ELSE auto_rested_at END
       WHERE id = ?`,
    ).run(user.id);
    if (user.status === 'resting' && user.auto_rested_at) {
      user.status = 'active';
      user.auto_rested_at = null;
    }
  };

  // Oturum çözümleme ara katmanı
  router.use((req, _res, next) => {
    const cookies = parseCookies(req.headers.cookie);
    const raw = cookies[SESSION_COOKIE];
    if (!raw) return next();

    const session = db
      .prepare(
        `SELECT s.user_id, u.*
         FROM sessions s
         INNER JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > datetime('now')`,
      )
      .get(hashToken(raw));

    if (session) {
      req.user = session;
      touchUser(session);
    }
    next();
  });

  const requireAuth = (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'unauthorized' });
    return next();
  };

  const createSession = (res, userId) => {
    const sessionToken = randomToken(32);
    db.prepare(`
      INSERT INTO sessions (token_hash, user_id, expires_at)
      VALUES (?, ?, datetime('now', '+' || ? || ' days'))
    `).run(hashToken(sessionToken), userId, SESSION_DAYS);
    setSessionCookie(res, sessionToken);
  };

  /* -------------------- Kimlik Doğrulama (E-posta + Şifre) -------------------- */

  // Davet bağlantısındaki e-postayı kayıt formuna önceden yazmak için. Yalnızca geçersiz denemeler sayılır.
  router.get('/auth/invite', async (req, res) => {
    const key = `invite:${req.ip}`;
    if (isOver(key, REGISTER_WINDOW, LIMIT)) {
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
      addHit(key, REGISTER_WINDOW);
      return res.status(404).json({ error: 'invite_invalid' });
    }
    return res.json({ ok: true, email: invite.email });
  });

  // Yayında kayıt yalnızca davetle: bekleme listesinde onaylanan kişiye panelden üretilen bağlantı gerekir.
  // Yerel geliştirmede davet gönderilmezse kayıt açık kalır; gönderilirse yine doğrulanır.
  router.post('/auth/register', express.json({ limit: '5kb' }), async (req, res) => {
    if (isOver(`reg:${req.ip}`, REGISTER_WINDOW, LIMIT)) {
      return res.status(429).json({ error: 'rate_limited' });
    }
    addHit(`reg:${req.ip}`, REGISTER_WINDOW);

    const inviteToken = typeof req.body?.invite === 'string' ? req.body.invite.trim() : '';
    if (!inviteToken && process.env.NODE_ENV === 'production') {
      return res.status(403).json({ error: 'invite_required' });
    }

    const email = String(req.body?.email || '')
      .trim()
      .toLowerCase();
    const password = String(req.body?.password || '');
    const displayName = cleanText(req.body?.displayName, 60);

    if (email.length > 254 || !EMAIL_RE.test(email)) {
      return res.status(400).json({ error: 'email' });
    }
    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: 'password' });
    }
    if (displayName && displayName.length < 2) {
      return res.status(400).json({ error: 'displayName' });
    }

    let pool = null;
    if (inviteToken) {
      try {
        pool = await getWaitlistDb();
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

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      return res.status(409).json({ error: 'email_taken' });
    }

    if (inviteToken) {
      // Davet, hesap açılmadan önce tek sorguda tüketilir: aynı bağlantıyla ikinci hesap açılamaz.
      try {
        if (!(await consumeInvite(pool, inviteToken))) {
          return res.status(403).json({ error: 'invite_invalid' });
        }
      } catch (err) {
        console.error('[auth] davet tüketilemedi:', err.code || err.name);
        return res.status(503).json({ error: 'generic' });
      }
    }

    let user;
    try {
      const handle = makeHandle(db, email);
      const passwordHash = hashPassword(password);
      const inserted = db
        .prepare('INSERT INTO users (email, password_hash, handle, display_name) VALUES (?, ?, ?, ?)')
        .run(email, passwordHash, handle, displayName);
      user = db.prepare('SELECT * FROM users WHERE id = ?').get(inserted.lastInsertRowid);
    } catch (err) {
      // Davet tüketildi ama hesap açılamadı: panelden yeni bağlantı üretilmesi gerekir.
      if (inviteToken) console.error('[auth] davet tüketildi ama hesap açılamadı:', err.code || err.name);
      throw err;
    }

    createSession(res, user.id);
    return res.status(201).json({ ok: true, user: serializeUser(db, user) });
  });

  router.post('/auth/login', express.json({ limit: '5kb' }), (req, res) => {
    const email = String(req.body?.email || '')
      .trim()
      .toLowerCase();
    const password = String(req.body?.password || '');

    if (email.length > 254 || !EMAIL_RE.test(email) || !password) {
      return res.status(400).json({ error: 'invalid_credentials' });
    }

    const ipKey = `login-ip:${req.ip}`;
    const acctKey = `login-acct:${email}`;
    if (isOver(ipKey, LOGIN_IP_WINDOW, LIMIT) || isOver(acctKey, LOGIN_ACCT_WINDOW, LIMIT)) {
      return res.status(429).json({ error: 'rate_limited' });
    }

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    const canLogin = Boolean(user) && !user.is_demo;
    const passwordOk = verifyPassword(password, canLogin ? user.password_hash : DUMMY_PASSWORD_HASH);
    if (!canLogin || !passwordOk) {
      addHit(ipKey, LOGIN_IP_WINDOW);
      addHit(acctKey, LOGIN_ACCT_WINDOW);
      return res.status(401).json({ error: 'invalid_credentials' });
    }

    // Girişte son görülme tazelenir; hareketsizlikten dinlenmeye alınmış hesap geri açılır.
    touchUser(user);
    createSession(res, user.id);
    return res.json({ ok: true, user: serializeUser(db, user) });
  });

  router.post('/auth/logout', (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[SESSION_COOKIE]) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(
        hashToken(cookies[SESSION_COOKIE]),
      );
    }
    clearSessionCookie(res);
    return res.json({ ok: true });
  });

  router.get('/auth/me', (req, res) => {
    if (!req.user) {
      return res.json({ authenticated: false, devMode: process.env.NODE_ENV !== 'production' });
    }
    return res.json({
      authenticated: true,
      devMode: process.env.NODE_ENV !== 'production',
      user: serializeUser(db, req.user),
    });
  });

  /* -------------------- Profil & Şifreli Adres Kasası -------------------- */

  router.put('/profile', requireAuth, express.json({ limit: '16kb' }), (req, res) => {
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

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(`
        UPDATE users
        SET display_name = ?, city = ?, country = ?, languages = ?,
            bio = ?, tastes = ?, status = ?, match_scope = ?, salon_public = ?,
            travel_city = ?, travel_country = ?,
            auto_rested_at = NULL -- durumu üye kendisi belirledi
        WHERE id = ?
      `).run(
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
      );

      const encrypted = encryptAddress(cleanAddr);
      db.prepare(`
        INSERT INTO addresses (user_id, encrypted_payload, updated_at)
        VALUES (?, ?, datetime('now'))
        ON CONFLICT(user_id) DO UPDATE SET
          encrypted_payload = excluded.encrypted_payload,
          updated_at = datetime('now')
      `).run(req.user.id, encrypted);

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    return res.json({ ok: true, user: serializeUser(db, updated) });
  });

  /* -------------------- Yazı Masası (Desk) & Kart Çekme -------------------- */

  router.get('/desk', requireAuth, (req, res) => {
    reconcileExpired(db);

    const travelingRows = db
      .prepare(
        `SELECT c.*, u.handle, u.display_name, u.city, u.country, u.languages, u.bio, u.tastes, a.encrypted_payload
         FROM cards c
         INNER JOIN users u ON u.id = c.recipient_id
         LEFT JOIN addresses a ON a.user_id = u.id
         WHERE c.sender_id = ? AND c.status = 'traveling'
         ORDER BY c.sent_at DESC`,
      )
      .all(req.user.id);

    const stats = db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM cards WHERE sender_id = ? AND status = 'stamped') AS sentStamped,
           (SELECT COUNT(*) FROM cards WHERE recipient_id = ? AND status = 'stamped') AS receivedStamped,
           -- Alıcıya yalnızca sayı söylenir ve yalnızca gönderenin "postaladım" dediği kartlar sayılır.
           (SELECT COUNT(*) FROM cards
             WHERE recipient_id = ? AND status = 'traveling' AND posted_at IS NOT NULL) AS incomingTraveling`,
      )
      .get(req.user.id, req.user.id, req.user.id);

    const limit = slotLimitForSender(db, req.user.id);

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
      profileReady: isProfileReady(db, req.user),
      assets: { deskTop: optionalAsset('desk-top.jpg') },
      home: { city: req.user.city || '', country: req.user.country || '' },
      travelMode: req.user.travel_city
        ? { city: req.user.travel_city, country: req.user.travel_country || req.user.country }
        : null,
      slots: { used: traveling.length, limit },
      stats: {
        sentStamped: Number(stats.sentStamped || 0),
        receivedStamped: Number(stats.receivedStamped || 0),
        incomingTraveling: Number(stats.incomingTraveling || 0),
      },
      traveling,
    });
  });

  router.post('/cards/draw', requireAuth, (req, res) => {
    const result = drawCardFor(db, req.user);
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
  router.post('/cards/:id/posted', requireAuth, (req, res) => {
    const result = markCardPosted(db, req.user, Number(req.params.id));
    if (result.error) {
      return res.status(result.error === 'not_found' ? 404 : 409).json(result);
    }
    return res.json({ ok: true, ...result });
  });

  /* -------------------- Damgala (Kart Kayıt) -------------------- */

  router.post('/cards/stamp', requireAuth, express.json({ limit: '2mb' }), (req, res) => {
    const { code, note, photoDataUrl } = req.body ?? {};

    const stampKey = `stamp:${req.user.id}`;
    if (isOver(stampKey, STAMP_WINDOW, STAMP_LIMIT)) {
      return res.status(429).json({ error: 'rate_limited' });
    }
    // Başkasına ait kod da "bulunamadı" döner (404): kodun var olup olmadığı söylenmez.
    const stampFailed = (failure) => {
      addHit(stampKey, STAMP_WINDOW);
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

    // Kod, fotoğraf diske yazılmadan önce doğrulanır: başarısız deneme dosya yazıp silmez.
    const checked = findStampableCard(db, req.user, code);
    if (checked.error) return stampFailed(checked);

    const saved = saveCardPhoto(photoDataUrl);
    if (!saved.ok) {
      return res.status(400).json({ error: saved.error });
    }

    const result = stampCardFor(db, req.user, {
      code,
      note,
      photoPath: saved.filename,
    });

    // Kart damgalanamadıysa ya da kartta zaten fotoğraf varsa yeni yükleme kullanılmaz.
    if (saved.filename && (result.error || result.stamped.photoKept)) {
      removeCardPhoto(saved.filename);
    }

    if (result.error) return stampFailed(result);

    // Gönderene arka planda "Kartın ulaştı" e-postası gönder (RESEND_API_KEY varsa)
    const senderRow = db
      .prepare(
        `SELECT u.email, u.display_name FROM cards c
         INNER JOIN users u ON u.id = c.sender_id WHERE c.id = ?`,
      )
      .get(result.stamped.id);
    if (senderRow && isMailConfigured()) {
      sendStampedEmail({
        to: senderRow.email,
        senderName: senderRow.display_name,
        recipientName: req.user.display_name || req.user.handle,
        recipientCity: req.user.city || '',
        code: result.stamped.code,
        note: result.stamped.thankYouNote,
      }).catch(() => {});
    }

    // Paylaşılabilir görsel için yalnızca şehir, ülke, km ve gün; gönderenin duvarı gizliyse şehri boş kalır.
    const shareRow = db
      .prepare(
        `SELECT c.sent_at, c.stamped_at, c.origin_city, c.origin_country,
                s.city AS sender_city, s.country AS sender_country, s.salon_public AS sender_public
         FROM cards c INNER JOIN users s ON s.id = c.sender_id WHERE c.id = ?`,
      )
      .get(result.stamped.id);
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

  router.get('/ledger', requireAuth, (req, res) => {
    reconcileExpired(db);

    const favIds = new Set(
      db
        .prepare('SELECT card_id FROM card_favorites WHERE user_id = ?')
        .all(req.user.id)
        .map((r) => r.card_id),
    );
    const homeCoords = resolveCityCoords(req.user.city || 'İstanbul', req.user.country || 'TR');
    // Çıkış yeri kartın yola çıktığı şehirdir (yolculuk modu); boşsa gönderenin şehri kullanılır.
    const originOf = (row, city, country) => ({
      city: row.origin_city || city,
      country: row.origin_country || country,
    });

    const received = db
      .prepare(
        `SELECT c.*, u.display_name AS peer_name, u.city AS peer_city, u.country AS peer_country
         FROM cards c
         INNER JOIN users u ON u.id = c.sender_id
         WHERE c.recipient_id = ? AND c.status = 'stamped'
         ORDER BY c.stamped_at DESC`,
      )
      .all(req.user.id)
      .map((row) => {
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

    const sent = db
      .prepare(
        `SELECT c.*, u.display_name AS peer_name, u.city AS peer_city, u.country AS peer_country
         FROM cards c
         INNER JOIN users u ON u.id = c.recipient_id
         WHERE c.sender_id = ? AND c.status IN ('stamped', 'expired')
         ORDER BY COALESCE(c.stamped_at, c.expired_at, c.sent_at) DESC`,
      )
      .all(req.user.id)
      .map((row) => ({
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

  router.post('/cards/:id/favorite', requireAuth, (req, res) => {
    const cardId = Number(req.params.id);
    if (!Number.isInteger(cardId) || cardId <= 0) {
      return res.status(400).json({ error: 'invalid_id' });
    }

    const card = db
      .prepare(
        `SELECT c.id, c.sender_id, c.recipient_id, c.status, r.salon_public AS recipient_public
         FROM cards c
         INNER JOIN users r ON r.id = c.recipient_id
         WHERE c.id = ?`,
      )
      .get(cardId);

    // Yalnızca ulaşmış (damgalanmış) kartlar favorilenebilir; yoldaki kart alıcıya görünmez.
    // Başkasının kartı sergi kuralıyla görünür: yalnızca ALICININ duvarı açıksa.
    // Görülemeyen kart, hiç olmayan kartla aynı yanıtı alır: kartın var olduğu söylenmez.
    const isOwner = card && (card.sender_id === req.user.id || card.recipient_id === req.user.id);
    if (!card || card.status !== 'stamped' || (!isOwner && card.recipient_public !== 1)) {
      return res.status(404).json({ error: 'not_found' });
    }

    const existing = db
      .prepare('SELECT 1 FROM card_favorites WHERE user_id = ? AND card_id = ?')
      .get(req.user.id, cardId);

    if (existing) {
      db.prepare('DELETE FROM card_favorites WHERE user_id = ? AND card_id = ?').run(
        req.user.id,
        cardId,
      );
      return res.json({ ok: true, isFavorite: false });
    }

    db.prepare('INSERT INTO card_favorites (user_id, card_id) VALUES (?, ?)').run(
      req.user.id,
      cardId,
    );
    return res.json({ ok: true, isFavorite: true });
  });

  /* -------------------- Boya Atlası & Pul Defteri -------------------- */

  router.get('/atlas', requireAuth, (req, res) => {
    reconcileExpired(db);
    return res.json(
      buildAtlasData(db, req.user, { includeTraveling: true, viewerId: req.user.id }),
    );
  });

  /* -------------------- Yıllık Posta Özeti (yalnızca üyenin kendi kartları) -------------------- */

  router.get('/summary', requireAuth, (req, res) => {
    reconcileExpired(db);
    // Yeni kazanılan pullar user_stamps tablosuna yazılsın diye Pul Defteri bir kez hesaplanır.
    buildAtlasData(db, req.user, { viewerId: req.user.id });

    const me = req.user.id;
    const year = String(new Date().getUTCFullYear());
    const rows = db
      .prepare(
        `SELECT c.sender_id, c.sent_at, c.stamped_at, c.origin_city, c.origin_country,
                s.city AS sender_city, s.country AS sender_country, s.salon_public AS sender_public,
                r.city AS recipient_city, r.country AS recipient_country, r.salon_public AS recipient_public
         FROM cards c
         INNER JOIN users s ON s.id = c.sender_id
         INNER JOIN users r ON r.id = c.recipient_id
         WHERE (c.sender_id = ? OR c.recipient_id = ?)
           AND c.status = 'stamped'
           AND substr(c.stamped_at, 1, 4) = ?`,
      )
      .all(me, me, year);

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

    const stampsEarned = db
      .prepare('SELECT COUNT(*) AS n FROM user_stamps WHERE user_id = ? AND substr(earned_at, 1, 4) = ?')
      .get(me, year).n;
    const penpals = db
      .prepare(
        'SELECT COUNT(*) AS n FROM penpal_matches WHERE (user_a = ? OR user_b = ?) AND substr(created_at, 1, 4) = ?',
      )
      .get(me, me, year).n;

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

  router.get('/salon/:handle', (req, res) => {
    reconcileExpired(db);
    const handle = String(req.params.handle || '')
      .trim()
      .toLowerCase();
    if (!handle) return res.status(404).json({ error: 'not_found' });

    const owner = db.prepare('SELECT * FROM users WHERE handle = ?').get(handle);
    if (!owner) return res.status(404).json({ error: 'not_found' });

    const isSelf = req.user?.id === owner.id;
    if (!owner.salon_public && !isSelf) {
      return res.status(403).json({ error: 'private_salon' });
    }

    const atlas = buildAtlasData(db, owner, {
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
  router.get('/gallery', requireAuth, (req, res) => {
    reconcileExpired(db);

    // Gizlilik kuralı: kart yalnızca ALICININ duvarı açıksa sergilenir (not ve fotoğraf alıcıya aittir).
    // Gönderenin duvarı kapalıysa adı, kullanıcı adı, çıkış şehri ve ülkesi döndürülmez.
    const gallerySelect = `SELECT c.*,
                s.handle AS sender_handle, s.display_name AS sender_name,
                s.city AS sender_city, s.country AS sender_country, s.salon_public AS sender_public,
                r.handle AS recipient_handle, r.display_name AS recipient_name,
                r.city AS recipient_city, r.country AS recipient_country
         FROM cards c
         INNER JOIN users s ON s.id = c.sender_id
         INNER JOIN users r ON r.id = c.recipient_id
         WHERE c.status = 'stamped'
           AND r.salon_public = 1`;
    const offset = Math.max(0, Math.min(5000, Number.parseInt(req.query.offset, 10) || 0));
    const rows = db.prepare(`${gallerySelect} ORDER BY c.stamped_at DESC LIMIT 24 OFFSET ?`).all(offset);
    const total = db
      .prepare(`SELECT COUNT(*) AS n FROM cards c INNER JOIN users r ON r.id = c.recipient_id WHERE c.status = 'stamped' AND r.salon_public = 1`)
      .get().n;

    // Bugünün kartı: aynı sergi kuralları, yalnızca fotoğraflı kartlar. Seçim İstanbul takvim gününün
    // karmasından gelir; böylece gün boyunca herkes aynı kartı görür. Bugün damgalananlar ertesi güne kalır.
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());
    // Göndericinin eklediği fotoğraf, göndericinin duvarı kapalıysa sergilenmez (bugünün kartı için de).
    const photoFilter =
      "AND c.photo_path IS NOT NULL AND c.photo_path != '' AND NOT (COALESCE(c.photo_by, c.recipient_id) = c.sender_id AND COALESCE(s.salon_public, 0) != 1)";
    let photoRows = db
      .prepare(`${gallerySelect} ${photoFilter} AND c.stamped_at < ? ORDER BY c.id`)
      .all(today);
    if (photoRows.length === 0) photoRows = db.prepare(`${gallerySelect} ${photoFilter} ORDER BY c.id`).all();
    let dayHash = 2166136261;
    for (const ch of today) dayHash = Math.imul(dayHash ^ ch.charCodeAt(0), 16777619) >>> 0;
    const featuredRow = photoRows.length ? photoRows[dayHash % photoRows.length] : null;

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
  const photoCardFor = (req) => {
    const cardId = Number(req.params.id);
    if (!Number.isInteger(cardId) || cardId <= 0) return { status: 400, error: 'invalid_id' };
    const card = db.prepare('SELECT * FROM cards WHERE id = ?').get(cardId);
    if (!card) return { status: 404, error: 'not_found' };
    const isSender = card.sender_id === req.user.id;
    const isRecipient = card.recipient_id === req.user.id && card.status === 'stamped';
    if (!isSender && !isRecipient) return { status: 403, error: 'forbidden' };
    if (card.photo_path && !isPhotoMine(card, req.user.id)) return { status: 409, error: 'photo_exists' };
    return { card };
  };

  router.put('/cards/:id/photo', requireAuth, express.json({ limit: '2mb' }), (req, res) => {
    const found = photoCardFor(req);
    if (found.error) return res.status(found.status).json({ error: found.error });

    const saved = saveCardPhoto(req.body?.photoDataUrl);
    if (!saved.ok) return res.status(400).json({ error: saved.error });
    if (!saved.filename) return res.status(400).json({ error: 'invalid_image' });

    db.prepare('UPDATE cards SET photo_path = ?, photo_by = ? WHERE id = ?').run(
      saved.filename,
      req.user.id,
      found.card.id,
    );
    removeCardPhoto(found.card.photo_path);
    return res.json({ ok: true, photoUrl: `/uploads/${saved.filename}`, photoMine: true });
  });

  router.delete('/cards/:id/photo', requireAuth, (req, res) => {
    const found = photoCardFor(req);
    if (found.error) return res.status(found.status).json({ error: found.error });
    if (!found.card.photo_path) return res.json({ ok: true, photoUrl: null, photoMine: false });

    db.prepare('UPDATE cards SET photo_path = NULL, photo_by = NULL WHERE id = ?').run(found.card.id);
    removeCardPhoto(found.card.photo_path);
    return res.json({ ok: true, photoUrl: null, photoMine: false });
  });

  router.post('/reports', requireAuth, express.json({ limit: '5kb' }), (req, res) => {
    const cardId = Number(req.body?.cardId);
    const reason = String(req.body?.reason || '').trim();
    const details = cleanText(req.body?.details, 400);

    if (!Number.isInteger(cardId) || cardId <= 0) {
      return res.status(400).json({ error: 'invalid_card' });
    }
    if (!REPORT_REASONS.has(reason)) {
      return res.status(400).json({ error: 'invalid_reason' });
    }

    const card = db
      .prepare(
        `SELECT c.id, c.sender_id, c.recipient_id, c.status, c.photo_path, r.salon_public AS recipient_public
         FROM cards c
         INNER JOIN users r ON r.id = c.recipient_id
         WHERE c.id = ?`,
      )
      .get(cardId);
    if (!card) return res.status(404).json({ error: 'not_found' });
    // Kart taraflarına her zaman görünür; başkası yalnızca sergide görebildiği kartı bildirebilir
    // (damgalanmış ve ALICININ duvarı açık). Görülemeyen kart, hiç olmayan kartla aynı yanıtı alır.
    const isPartyOfCard = card.sender_id === req.user.id || card.recipient_id === req.user.id;
    const inGallery = card.status === 'stamped' && card.recipient_public === 1;
    if (!isPartyOfCard && !inGallery) return res.status(404).json({ error: 'not_found' });

    db.prepare(`
      INSERT INTO card_reports (reporter_id, card_id, reason, details)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(reporter_id, card_id) DO UPDATE SET
        reason = excluded.reason,
        details = excluded.details
    `).run(req.user.id, cardId, reason, details);

    // Kartın alıcısı veya göndericisi "adres yüzü görünüyor" bildirirse fotoğrafı anında gizle.
    const isParty = card.sender_id === req.user.id || card.recipient_id === req.user.id;
    let photoHidden = false;
    if (reason === 'address_visible' && isParty) {
      db.prepare('UPDATE cards SET photo_path = NULL, photo_by = NULL WHERE id = ?').run(cardId);
      // Dosya da silinir; yoksa adresi bilen herkes /uploads yolundan fotoğrafa ulaşmaya devam eder.
      removeCardPhoto(card.photo_path);
      photoHidden = true;
    }

    return res.status(201).json({ ok: true, photoHidden });
  });

  /* -------------------- Pul Defteri -------------------- */

  // Sıradaki hedef ve üyenin henüz görmediği yeni pullar (kazanma anı için).
  router.get('/stamps', requireAuth, (req, res) => {
    reconcileExpired(db);
    const data = buildAtlasData(db, req.user, { viewerId: req.user.id });
    return res.json({ series: data.stampSeries, next: data.nextStamp, fresh: data.freshStamps });
  });

  router.post('/stamps/seen', requireAuth, (req, res) => {
    markStampsSeen(db, req.user.id);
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
  const penpalAction = (handler) => (req, res) => {
    try {
      handler(req);
    } catch (err) {
      if (!isPenpalError(err)) throw err;
      return res.status(PENPAL_STATUS[err.code] || 400).json({ error: err.code });
    }
    const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    return res.json({ ok: true, user: serializeUser(db, fresh), ...penpalOverview(db, fresh) });
  };
  const penpalJson = express.json({ limit: '8kb' });

  router.get('/penpals', requireAuth, (req, res) => res.json(penpalOverview(db, req.user)));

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
    router.post('/dev/sample-incoming', requireAuth, (req, res) => {
      const sender = db
        .prepare('SELECT * FROM users WHERE id != ? AND is_demo = 1 ORDER BY RANDOM() LIMIT 1')
        .get(req.user.id);
      if (!sender) return res.status(404).json({ error: 'no_demo_sender' });

      let code = generateIrisCode();
      while (db.prepare('SELECT 1 FROM cards WHERE code = ?').get(code)) {
        code = generateIrisCode();
      }
      const prompt = pickPrompt(crypto.randomInt(0, 100));
      db.prepare(`
        INSERT INTO cards (code, sender_id, recipient_id, status, prompt_tr, prompt_en, sent_at, posted_at)
        VALUES (?, ?, ?, 'traveling', ?, ?, datetime('now', '-4 days'), datetime('now', '-4 days'))
      `).run(code, sender.id, req.user.id, prompt.tr, prompt.en);

      return res.status(201).json({
        code,
        senderName: sender.display_name,
        senderCity: sender.city,
      });
    });
  }

  return router;
}
