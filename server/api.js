import crypto from 'node:crypto';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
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
  isProfileReady,
  reconcileExpired,
  slotLimitFor,
  stampCardFor,
} from './matching.js';
import { isMailConfigured, sendStampedEmail } from './mailer.js';
import { pickPrompt } from './prompts.js';
import { computeStamps, distanceKm, resolveCityCoords } from './atlas.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CONTROL_RE = /[\u0000-\u001f\u007f]/;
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
    if (key) out[key] = decodeURIComponent(val);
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
  const base = email
    .split('@')[0]
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 20) || 'messenger';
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
    receiveCredits: user.receive_credits,
    profileReady: isProfileReady(db, user),
    address,
  };
}

/** Kullanıcının Boya Atlası rotalarını, kilometrelerini ve Pul Defterini hesaplar. */
function buildAtlasData(db, user, { includeTraveling = true, viewerId = null } = {}) {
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
              r.display_name AS recipient_name, r.city AS recipient_city, r.country AS recipient_country
       FROM cards c
       INNER JOIN users s ON s.id = c.sender_id
       INNER JOIN users r ON r.id = c.recipient_id
       WHERE (c.sender_id = ? OR c.recipient_id = ?)
         AND c.status IN ${statusFilter}
       ORDER BY COALESCE(c.stamped_at, c.sent_at) DESC`,
    )
    .all(user.id, user.id);

  const citiesSet = new Set();
  const trCitiesSet = new Set();
  const countriesSet = new Set();
  let totalKm = 0;
  let totalDays = 0;
  let stampedCount = 0;
  let sentStamped = 0;
  let receivedStamped = 0;
  let traveling = 0;
  let internationalCount = 0;
  let notesOrPhotosCount = 0;

  const routes = rows.map((row) => {
    const isSent = row.sender_id === user.id;
    const fromCoords = resolveCityCoords(row.sender_city, row.sender_country);
    const toCoords = resolveCityCoords(row.recipient_city, row.recipient_country);
    const km = distanceKm(fromCoords, toCoords);
    const days =
      row.status === 'stamped'
        ? daysBetween(row.sent_at, row.stamped_at || undefined)
        : daysBetween(row.sent_at);

    if (row.status === 'stamped') {
      stampedCount += 1;
      totalKm += km;
      totalDays += days;
      if (isSent) sentStamped += 1;
      else receivedStamped += 1;

      const peerCity = isSent ? row.recipient_city : row.sender_city;
      const peerCountry = (isSent ? row.recipient_country : row.sender_country || '').toUpperCase();
      if (peerCity) citiesSet.add(`${peerCity.toLowerCase()}|${peerCountry}`);
      if (peerCountry) countriesSet.add(peerCountry);
      if (peerCountry === 'TR' && peerCity) trCitiesSet.add(peerCity.toLowerCase());
      if ((row.sender_country || '').toUpperCase() !== (row.recipient_country || '').toUpperCase()) {
        internationalCount += 1;
      }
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
      peerName: isSent ? row.recipient_name : row.sender_name,
      from: {
        city: row.sender_city || '—',
        country: row.sender_country || 'TR',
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
      photoUrl: row.photo_path ? `/uploads/${row.photo_path}` : null,
      isFavorite: favIds.has(row.id),
    };
  });

  const stamps = computeStamps({
    completedCount: stampedCount,
    totalKm,
    uniqueCities: citiesSet.size,
    internationalCount,
    trCitiesCount: trCitiesSet.size,
    notesOrPhotosCount,
  });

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
  };
}

/** İsteğe bağlı base64 (data URL) kart fotoğrafını doğrular ve uploads/ klasörüne yazar. */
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

  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const filename = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}.${ext}`;
  writeFileSync(path.join(UPLOADS_DIR, filename), buffer);
  return { ok: true, filename };
}

function daysBetween(isoA, isoB = new Date().toISOString()) {
  const a = Date.parse(isoA.includes('T') ? isoA : `${isoA.replace(' ', 'T')}Z`);
  const b = Date.parse(isoB.includes('T') ? isoB : `${isoB.replace(' ', 'T')}Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.max(0, Math.floor((b - a) / 86_400_000));
}

export function createAppRouter() {
  const router = express.Router();
  const db = getDb();

  // IP bazlı auth hız sınırı: dakikada 10 deneme
  const authHits = new Map();
  const isAuthLimited = (ip) => {
    const now = Date.now();
    const recent = (authHits.get(ip) || []).filter((t) => now - t < 60_000);
    recent.push(now);
    authHits.set(ip, recent);
    return recent.length > 10;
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
      db.prepare("UPDATE users SET last_seen_at = datetime('now') WHERE id = ?").run(session.id);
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

  router.post('/auth/register', express.json({ limit: '5kb' }), (req, res) => {
    if (isAuthLimited(req.ip)) return res.status(429).json({ error: 'rate_limited' });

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

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      return res.status(409).json({ error: 'email_taken' });
    }

    const handle = makeHandle(db, email);
    const passwordHash = hashPassword(password);
    const inserted = db
      .prepare('INSERT INTO users (email, password_hash, handle, display_name) VALUES (?, ?, ?, ?)')
      .run(email, passwordHash, handle, displayName);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(inserted.lastInsertRowid);

    createSession(res, user.id);
    return res.status(201).json({ ok: true, user: serializeUser(db, user) });
  });

  router.post('/auth/login', express.json({ limit: '5kb' }), (req, res) => {
    if (isAuthLimited(req.ip)) return res.status(429).json({ error: 'rate_limited' });

    const email = String(req.body?.email || '')
      .trim()
      .toLowerCase();
    const password = String(req.body?.password || '');

    if (!EMAIL_RE.test(email) || !password) {
      return res.status(400).json({ error: 'invalid_credentials' });
    }

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user || user.is_demo || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'invalid_credentials' });
    }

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
    const status = body.status === 'resting' ? 'resting' : 'active';
    const matchScope = body.matchScope === 'domestic' ? 'domestic' : 'any';
    const salonPublic = body.salonPublic === false ? 0 : 1;

    if (displayName.length < 2) return res.status(400).json({ error: 'displayName' });
    if (city.length < 2) return res.status(400).json({ error: 'city' });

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
            bio = ?, tastes = ?, status = ?, match_scope = ?, salon_public = ?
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
           (SELECT COUNT(*) FROM cards WHERE recipient_id = ? AND status = 'traveling') AS incomingTraveling`,
      )
      .get(req.user.id, req.user.id, req.user.id);

    const limit = slotLimitFor(Number(stats.sentStamped || 0));

    const traveling = travelingRows.map((row) => ({
      id: row.id,
      code: row.code,
      status: row.status,
      sentAt: row.sent_at,
      daysElapsed: daysBetween(row.sent_at),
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
          : result.error === 'slot_limit'
            ? 409
            : 404;
      return res.status(code).json(result);
    }
    return res.status(201).json(result);
  });

  /* -------------------- Damgala (Kart Kayıt) -------------------- */

  router.post('/cards/stamp', requireAuth, express.json({ limit: '2mb' }), (req, res) => {
    const { code, note, photoDataUrl } = req.body ?? {};
    const saved = saveCardPhoto(photoDataUrl);
    if (!saved.ok) {
      return res.status(400).json({ error: saved.error });
    }

    const result = stampCardFor(db, req.user, {
      code,
      note,
      photoPath: saved.filename,
    });

    if (result.error) {
      const status =
        result.error === 'not_found'
          ? 404
          : result.error === 'not_recipient'
            ? 403
            : result.error === 'already_stamped'
              ? 409
              : 400;
      return res.status(status).json(result);
    }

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

    return res.json(result);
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

    const received = db
      .prepare(
        `SELECT c.*, u.display_name AS peer_name, u.city AS peer_city, u.country AS peer_country
         FROM cards c
         INNER JOIN users u ON u.id = c.sender_id
         WHERE c.recipient_id = ? AND c.status = 'stamped'
         ORDER BY c.stamped_at DESC`,
      )
      .all(req.user.id)
      .map((row) => ({
        id: row.id,
        code: row.code,
        direction: 'received',
        peerName: row.peer_name,
        peerCity: row.peer_city,
        peerCountry: row.peer_country,
        distanceKm: distanceKm(resolveCityCoords(row.peer_city, row.peer_country), homeCoords),
        sentAt: row.sent_at,
        stampedAt: row.stamped_at,
        travelDays: daysBetween(row.sent_at, row.stamped_at || undefined),
        thankYouNote: row.thank_you_note,
        photoUrl: row.photo_path ? `/uploads/${row.photo_path}` : null,
        isFavorite: favIds.has(row.id),
      }));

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
        distanceKm: distanceKm(homeCoords, resolveCityCoords(row.peer_city, row.peer_country)),
        sentAt: row.sent_at,
        stampedAt: row.stamped_at,
        travelDays: row.stamped_at ? daysBetween(row.sent_at, row.stamped_at) : daysBetween(row.sent_at),
        thankYouNote: row.thank_you_note,
        photoUrl: row.photo_path ? `/uploads/${row.photo_path}` : null,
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
        `SELECT c.id, c.sender_id, c.recipient_id, c.status,
                s.salon_public AS sender_public, r.salon_public AS recipient_public
         FROM cards c
         INNER JOIN users s ON s.id = c.sender_id
         INNER JOIN users r ON r.id = c.recipient_id
         WHERE c.id = ?`,
      )
      .get(cardId);

    if (!card) return res.status(404).json({ error: 'not_found' });
    const isOwner = card.sender_id === req.user.id || card.recipient_id === req.user.id;
    const isPublicStamped =
      card.status === 'stamped' && (card.sender_public === 1 || card.recipient_public === 1);
    if (!isOwner && !isPublicStamped) {
      return res.status(403).json({ error: 'forbidden' });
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
        INSERT INTO cards (code, sender_id, recipient_id, status, prompt_tr, prompt_en, sent_at)
        VALUES (?, ?, ?, 'traveling', ?, ?, datetime('now', '-4 days'))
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
