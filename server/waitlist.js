/**
 * Bekleme listesi ve yönetim paneli. Herhangi bir PostgreSQL ile çalışır (DATABASE_URL);
 * hem Vercel işlevi (api/index.js) hem kendi sunucumuz (server/index.js) aynı yönlendiriciyi kullanır.
 *
 * Ortam değişkenleri (değerleri asla depoya yazılmaz):
 *   DATABASE_URL    PostgreSQL bağlantısı
 *   ADMIN_PATH      panelin gizli adres parçası (en az 12 karakter): /k/<ADMIN_PATH>
 *   ADMIN_PASSWORD  panel şifresi (en az 12 karakter)
 *   APP_ORIGIN      (isteğe bağlı) davet bağlantılarının başı, ör. https://ornek.com; yoksa panelin açıldığı adres
 * ADMIN_* eksik ya da kısaysa panel yok sayılır (404).
 */
import crypto from 'node:crypto';
import express from 'express';
import { invitePage, loginPage, listPage } from './waitlistPages.js';
import { mountModeration } from './moderation.js';
import { sendInviteEmail } from './mailer.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const SESSION_HOURS = 12;
const PAGE_SIZE = 100;
export const STATUSES = ['pending', 'approved', 'rejected'];

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS waitlist (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    city TEXT NOT NULL,
    lang TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    consent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    decided_at TIMESTAMPTZ
  );
  CREATE TABLE IF NOT EXISTS waitlist_hits (
    key TEXT NOT NULL,
    at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS waitlist_hits_key ON waitlist_hits (key, at);
  ALTER TABLE waitlist ADD COLUMN IF NOT EXISTS invite_hash TEXT;
  ALTER TABLE waitlist ADD COLUMN IF NOT EXISTS invited_at TIMESTAMPTZ;
  ALTER TABLE waitlist ADD COLUMN IF NOT EXISTS registered_at TIMESTAMPTZ;
  ALTER TABLE waitlist ADD COLUMN IF NOT EXISTS country TEXT NOT NULL DEFAULT '';
  CREATE INDEX IF NOT EXISTS waitlist_invite_hash ON waitlist (invite_hash);
`;

const hmac = (secret, text) => crypto.createHmac('sha256', secret).update(text).digest('hex');
const same = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};

// Tablolar bağlantı başına bir kez kurulur; panel de davet yardımcıları da aynı kurulumu paylaşır.
const schemas = new WeakMap();
export async function ensureSchema(d) {
  if (!schemas.has(d)) {
    const setup = (async () => {
      for (const part of SCHEMA.split(';')) if (part.trim()) await d.query(part);
    })();
    schemas.set(d, setup);
    setup.catch(() => schemas.delete(d));
  }
  await schemas.get(d);
  return d;
}

/* ---------- Davet bağlantıları ----------
 * Onaylanan kişiye tek kullanımlık bir bağlantı verilir. Veritabanında yalnızca SHA-256 özeti durur;
 * bağlantının kendisi panelde bir kez gösterilir ve e-postayla elden gönderilir.
 * Bağlantı kişiye kendi yazdığı adresten ulaştığı için geçerli davet e-posta doğrulaması da sayılır. */
const INVITE_RE = /^[A-Za-z0-9_-]{43}$/;
const inviteHash = (token) => crypto.createHash('sha256').update(token).digest('hex');
const newInvite = () => {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, hash: inviteHash(token) };
};

/** Geçerli (onaylı, özeti tutan, henüz kullanılmamış) davet için { email, lang }; değilse null. */
export async function checkInvite(pool, token) {
  if (typeof token !== 'string' || !INVITE_RE.test(token)) return null;
  const d = await ensureSchema(pool);
  const { rows } = await d.query("SELECT email, lang FROM waitlist WHERE invite_hash = $1 AND status = 'approved' AND registered_at IS NULL", [inviteHash(token)]);
  return rows[0] ? { email: rows[0].email, lang: rows[0].lang } : null;
}

/** Daveti kullanılmış işaretler. Tek sorguda yapılır: aynı bağlantı iki kez kullanılamaz. Kullanıldıysa { email, lang }, değilse null. */
export async function consumeInvite(pool, token) {
  if (typeof token !== 'string' || !INVITE_RE.test(token)) return null;
  return consumeInviteIn(await ensureSchema(pool), token);
}

/**
 * consumeInvite'ın tablo kurulumu yapmayan hâli: açık bir işlemin (transaction) içinde çağrılır.
 * Kayıt, daveti ve yeni üyeyi aynı işlemde yazar; hesap açılamazsa davet de kullanılmamış kalır.
 * d: { query(sql, params) → { rows } }.
 */
export async function consumeInviteIn(d, token) {
  if (typeof token !== 'string' || !INVITE_RE.test(token)) return null;
  const { rows } = await d.query("UPDATE waitlist SET registered_at = now() WHERE invite_hash = $1 AND status = 'approved' AND registered_at IS NULL RETURNING email, lang", [inviteHash(token)]);
  return rows[0] ? { email: rows[0].email, lang: rows[0].lang } : null;
}

/** getDb: { query(sql, params) } döndüren (gerekirse async) işlev; veritabanı yoksa null. */
export function createWaitlistRouter({ getDb, env = process.env, sendInvite = sendInviteEmail }) {
  const router = express.Router();
  const adminPath = () => (env.ADMIN_PATH || '').trim();
  const adminPassword = () => env.ADMIN_PASSWORD || '';
  const adminReady = () => adminPath().length >= 12 && adminPassword().length >= 12;

  const db = async () => {
    const d = await getDb();
    return d ? ensureSchema(d) : null;
  };

  // Hız sınırı: IP'nin kendisi değil, geri çevrilemeyen özeti tutulur ve 1 gün içinde silinir.
  const hitKey = (kind, ip) => `${kind}:${hmac(env.DATABASE_URL || 'yerel', String(ip)).slice(0, 32)}`;
  const hitCount = async (d, key, minutes) =>
    Number((await d.query("SELECT count(*) AS n FROM waitlist_hits WHERE key = $1 AND at > now() - $2 * interval '1 minute'", [key, minutes])).rows[0].n);
  const addHit = async (d, key) => {
    await d.query('INSERT INTO waitlist_hits (key) VALUES ($1)', [key]);
    await d.query("DELETE FROM waitlist_hits WHERE at < now() - interval '1 day'");
  };

  /* ---------- Kayıt formu ---------- */
  router.post('/api/waitlist', express.json({ limit: '5kb' }), async (req, res) => {
    const body = req.body ?? {};
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const city = typeof body.city === 'string' ? body.city.trim() : '';
    // Ülke: iki harfli kod (TR, DE ...). Eski sayfadan gelen kayıtlarda yoktur; geçersizse boş yazılır.
    const country = typeof body.country === 'string' && /^[A-Za-z]{2}$/.test(body.country.trim()) ? body.country.trim().toUpperCase() : '';
    if (body.website) return res.json({ ok: true }); // bot tuzağı
    if (email.length > 254 || !EMAIL_RE.test(email) || CONTROL_CHAR_RE.test(email)) return res.status(400).json({ error: 'email' });
    if (city.length < 2 || city.length > 100 || CONTROL_CHAR_RE.test(city)) return res.status(400).json({ error: 'city' });
    if (body.consent !== true) return res.status(400).json({ error: 'consent' });
    try {
      const d = await db();
      if (!d) return res.status(503).json({ error: 'not_configured' });
      const key = hitKey('kayit', req.ip);
      if ((await hitCount(d, key, 10)) >= 8) return res.status(429).json({ error: 'rate_limited' });
      await addHit(d, key);
      // Aynı adres ikinci kez yazılmaz; kayıtlı olduğu da dışarıya söylenmez.
      await d.query('INSERT INTO waitlist (email, city, lang, country) VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING', [email, city, body.lang === 'tr' ? 'tr' : 'en', country]);
      return res.json({ ok: true });
    } catch (err) {
      console.error('[waitlist] kayıt alınamadı:', err.code || err.name);
      return res.status(502).json({ error: 'generic' });
    }
  });

  /* ---------- Yönetim paneli ---------- */
  const notFound = (res) => res.status(404).type('text/plain').send('Not found');
  const cookieName = 'k_oturum';
  const sign = (until) => hmac(crypto.createHash('sha256').update(`panel:${adminPassword()}:${adminPath()}`).digest(), String(until));
  const readCookie = (req) => {
    const hit = (req.headers.cookie || '').split(';').map((c) => c.trim()).find((c) => c.startsWith(`${cookieName}=`));
    return hit ? hit.slice(cookieName.length + 1) : '';
  };
  const signedIn = (req) => {
    const [until, mac] = readCookie(req).split('.');
    return Boolean(mac) && Number(until) > Date.now() && same(mac, sign(until));
  };
  const setCookie = (req, res, value, seconds) =>
    res.setHeader('Set-Cookie', `${cookieName}=${value}; Path=/k; HttpOnly; SameSite=Strict; Max-Age=${seconds}${req.secure ? '; Secure' : ''}`);

  const panel = express.Router({ mergeParams: true });
  router.use('/k/:gizli', (req, res, next) => (adminReady() && same(req.params.gizli, adminPath()) ? next() : notFound(res)), panel);
  router.use('/k', (req, res) => notFound(res));

  panel.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
    if (req.method === 'POST') {
      // Başka siteden gönderilen formları reddet
      let host = null;
      try {
        host = new URL(req.headers.origin || '').host;
      } catch {
        /* origin yok ya da bozuk */
      }
      if (host !== (req.headers['x-forwarded-host'] || req.headers.host)) return res.status(403).type('text/plain').send('Forbidden');
    }
    return next();
  });
  panel.use(express.urlencoded({ extended: false, limit: '5kb' }));
  const home = () => `/k/${encodeURIComponent(adminPath())}`;
  // Davet bağlantısının başı: isteğin geldiği adres (POST'ta Origin zaten doğrulanmış olur).
  // Uygulama panelden başka bir adreste yayınlanıyorsa APP_ORIGIN ile değiştirilebilir.
  const inviteOrigin = (req) => {
    for (const candidate of [env.APP_ORIGIN, req.headers.origin]) {
      try {
        const url = new URL(String(candidate || '').trim());
        if (url.protocol === 'https:' || url.protocol === 'http:') return url.origin;
      } catch {
        /* sıradakini dene */
      }
    }
    return `${req.protocol}://${req.headers.host}`;
  };
  const guard = (fn) => async (req, res) => {
    try {
      const d = await db();
      if (!d) return res.status(503).type('text/plain').send('Veritabanı bağlı değil (DATABASE_URL).');
      return await fn(req, res, d);
    } catch (err) {
      console.error('[panel]', err.code || err.name);
      return res.status(500).type('text/plain').send('Bir şey ters gitti, tekrar dene.');
    }
  };

  panel.post('/giris', guard(async (req, res, d) => {
    const key = hitKey('giris', req.ip);
    if ((await hitCount(d, key, 15)) >= 5 || (await hitCount(d, 'giris:hepsi', 60)) >= 40) {
      return res.status(429).send(loginPage({ home: home(), message: 'Çok fazla yanlış deneme. 15 dakika sonra tekrar dene.' }));
    }
    if (!same(req.body?.sifre ?? '', adminPassword())) {
      await addHit(d, key);
      await addHit(d, 'giris:hepsi');
      return res.status(401).send(loginPage({ home: home(), message: 'Şifre yanlış.' }));
    }
    const until = Date.now() + SESSION_HOURS * 3600_000;
    setCookie(req, res, `${until}.${sign(until)}`, SESSION_HOURS * 3600);
    return res.redirect(303, home());
  }));

  // Buradan sonrası oturum ister
  panel.use((req, res, next) => {
    if (signedIn(req)) return next();
    if (req.method === 'GET' && req.path === '/') return res.send(loginPage({ home: home() }));
    return res.redirect(303, home());
  });

  const filters = (query) => {
    const status = STATUSES.includes(query.durum) ? query.durum : '';
    const city = typeof query.sehir === 'string' ? query.sehir.trim().slice(0, 100) : '';
    const where = [];
    const params = [];
    if (status) where.push(`status = $${params.push(status)}`);
    if (city) where.push(`lower(city) = lower($${params.push(city)})`);
    return { status, city, params, sql: where.length ? `WHERE ${where.join(' AND ')}` : '' };
  };

  panel.get('/', guard(async (req, res, d) => {
    const f = filters(req.query);
    const page = Math.max(1, Math.min(10_000, Number.parseInt(req.query.sayfa, 10) || 1));
    const [totals, cities, count, rows] = [
      await d.query(`SELECT count(*) AS total, count(*) FILTER (WHERE status = 'pending') AS pending,
        count(*) FILTER (WHERE status = 'approved') AS approved,
        count(*) FILTER (WHERE (consent_at AT TIME ZONE 'Europe/Istanbul')::date = (now() AT TIME ZONE 'Europe/Istanbul')::date) AS today FROM waitlist`),
      await d.query('SELECT min(city) AS city, count(*) AS n FROM waitlist GROUP BY lower(city) ORDER BY n DESC, 1 LIMIT 200'),
      await d.query(`SELECT count(*) AS n FROM waitlist ${f.sql}`, f.params),
      await d.query(`SELECT id, email, city, country, lang, status, consent_at, invited_at, registered_at FROM waitlist ${f.sql} ORDER BY id DESC LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`, f.params),
    ];
    res.send(listPage({ home: home(), totals: totals.rows[0], cities: cities.rows, rows: rows.rows, count: Number(count.rows[0].n), page, pageSize: PAGE_SIZE, status: f.status, city: f.city }));
  }));

  panel.post('/kayit/:id', guard(async (req, res, d) => {
    if (!/^\d{1,18}$/.test(req.params.id)) return notFound(res);
    const action = req.body?.islem;
    const back = new URLSearchParams();
    for (const name of ['durum', 'sehir', 'sayfa']) if (req.body?.[name]) back.set(name, String(req.body[name]).slice(0, 100));
    const backUrl = `${home()}${back.size ? `?${back}` : ''}`;
    let invited = null;
    const invite = newInvite();
    if (action === 'sil') await d.query('DELETE FROM waitlist WHERE id = $1', [req.params.id]);
    else if (action === 'approved') {
      // Onay: yeni davet üretilir. Zaten onaylı kayıtta bağlantı değişmez (yenilemek için 'davet').
      invited = (await d.query("UPDATE waitlist SET status = 'approved', decided_at = now(), invite_hash = $1, invited_at = now(), registered_at = NULL WHERE id = $2 AND status <> 'approved' RETURNING email, lang", [invite.hash, req.params.id])).rows[0];
    } else if (action === 'davet') {
      // Bağlantıyı yenile: eski bağlantı artık çalışmaz. Kayıt olmuş kişiye yeni bağlantı üretilmez.
      invited = (await d.query("UPDATE waitlist SET invite_hash = $1, invited_at = now() WHERE id = $2 AND status = 'approved' AND registered_at IS NULL RETURNING email, lang", [invite.hash, req.params.id])).rows[0];
    } else if (STATUSES.includes(action)) {
      // Ret ya da beklemeye alma daveti geçersiz kılar
      await d.query("UPDATE waitlist SET status = $1, decided_at = CASE WHEN $1 = 'pending' THEN NULL ELSE now() END, invite_hash = NULL, invited_at = NULL WHERE id = $2", [action, req.params.id]);
    }
    if (!invited) return res.redirect(303, backUrl);
    // Bağlantı yalnızca bu sayfada, bir kez görünür; sayfa saklanmaz (no-store) ve bağlantı veritabanında durmaz.
    const link = `${inviteOrigin(req)}/login?davet=${invite.token}`;
    // E-posta servisi bağlıysa davet kendiliğinden gider; gitmezse bağlantı elle gönderilmek üzere yine gösterilir.
    let sent = false;
    try {
      sent = Boolean((await sendInvite({ to: invited.email, inviteLink: link, lang: invited.lang === 'tr' ? 'tr' : 'en' }))?.sent);
    } catch {
      sent = false;
    }
    return res.send(invitePage({ back: backUrl, email: invited.email, lang: invited.lang, link, sent }));
  }));

  panel.get('/liste.csv', guard(async (req, res, d) => {
    const f = filters(req.query);
    const { rows } = await d.query(`SELECT email, city, country, lang, status, consent_at FROM waitlist ${f.sql} ORDER BY id`, f.params);
    // Excel formül sanmasın: = + - @ ile başlayan değerin önüne ' konur
    const cell = (v) => `"${String(v).replace(/^([=+\-@\t\r])/, "'$1").replace(/"/g, '""')}"`;
    const lines = [['eposta', 'sehir', 'ulke', 'dil', 'durum', 'kayit'], ...rows.map((r) => [r.email, r.city, r.country || '', r.lang, r.status, new Date(r.consent_at).toISOString()])];
    res.setHeader('Content-Disposition', 'attachment; filename="bekleme-listesi.csv"');
    res.type('text/csv; charset=utf-8').send(`\ufeff${lines.map((l) => l.map(cell).join(';')).join('\r\n')}`);
  }));

  // Şikâyetler ve üyeler: aynı oturum, aynı Origin denetimi, aynı başlıklar.
  mountModeration(panel, { guard, home, linkOrigin: inviteOrigin });

  panel.post('/cikis', (req, res) => {
    setCookie(req, res, '', 0);
    res.redirect(303, home());
  });
  panel.use((req, res) => notFound(res));

  return router;
}
