/**
 * Bekleme listesi ve yönetim paneli. Herhangi bir PostgreSQL ile çalışır (DATABASE_URL);
 * hem Vercel işlevi (api/index.js) hem kendi sunucumuz (server/index.js) aynı yönlendiriciyi kullanır.
 *
 * Ortam değişkenleri (değerleri asla depoya yazılmaz):
 *   DATABASE_URL    PostgreSQL bağlantısı
 *   ADMIN_PATH      panelin gizli adres parçası (en az 12 karakter): /k/<ADMIN_PATH>
 *   ADMIN_PASSWORD  panel şifresi (en az 12 karakter)
 * ADMIN_* eksik ya da kısaysa panel yok sayılır (404).
 */
import crypto from 'node:crypto';
import express from 'express';
import { loginPage, listPage } from './waitlistPages.js';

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
`;

const hmac = (secret, text) => crypto.createHmac('sha256', secret).update(text).digest('hex');
const same = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};

/** getDb: { query(sql, params) } döndüren (gerekirse async) işlev; veritabanı yoksa null. */
export function createWaitlistRouter({ getDb, env = process.env }) {
  const router = express.Router();
  const adminPath = () => (env.ADMIN_PATH || '').trim();
  const adminPassword = () => env.ADMIN_PASSWORD || '';
  const adminReady = () => adminPath().length >= 12 && adminPassword().length >= 12;

  let schema = null;
  const db = async () => {
    const d = await getDb();
    if (!d) return null;
    if (!schema) {
      schema = (async () => {
        for (const part of SCHEMA.split(';')) if (part.trim()) await d.query(part);
      })();
      schema.catch(() => {
        schema = null;
      });
    }
    await schema;
    return d;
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
      await d.query('INSERT INTO waitlist (email, city, lang) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING', [email, city, body.lang === 'tr' ? 'tr' : 'en']);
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
      await d.query(`SELECT id, email, city, lang, status, consent_at FROM waitlist ${f.sql} ORDER BY id DESC LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`, f.params),
    ];
    res.send(listPage({ home: home(), totals: totals.rows[0], cities: cities.rows, rows: rows.rows, count: Number(count.rows[0].n), page, pageSize: PAGE_SIZE, status: f.status, city: f.city }));
  }));

  panel.post('/kayit/:id', guard(async (req, res, d) => {
    if (!/^\d{1,18}$/.test(req.params.id)) return notFound(res);
    const action = req.body?.islem;
    if (action === 'sil') await d.query('DELETE FROM waitlist WHERE id = $1', [req.params.id]);
    else if (STATUSES.includes(action)) {
      await d.query("UPDATE waitlist SET status = $1, decided_at = CASE WHEN $1 = 'pending' THEN NULL ELSE now() END WHERE id = $2", [action, req.params.id]);
    }
    const back = new URLSearchParams();
    for (const name of ['durum', 'sehir', 'sayfa']) if (req.body?.[name]) back.set(name, String(req.body[name]).slice(0, 100));
    return res.redirect(303, `${home()}${back.size ? `?${back}` : ''}`);
  }));

  panel.get('/liste.csv', guard(async (req, res, d) => {
    const f = filters(req.query);
    const { rows } = await d.query(`SELECT email, city, lang, status, consent_at FROM waitlist ${f.sql} ORDER BY id`, f.params);
    // Excel formül sanmasın: = + - @ ile başlayan değerin önüne ' konur
    const cell = (v) => `"${String(v).replace(/^([=+\-@\t\r])/, "'$1").replace(/"/g, '""')}"`;
    const lines = [['eposta', 'sehir', 'dil', 'durum', 'kayit'], ...rows.map((r) => [r.email, r.city, r.lang, r.status, new Date(r.consent_at).toISOString()])];
    res.setHeader('Content-Disposition', 'attachment; filename="bekleme-listesi.csv"');
    res.type('text/csv; charset=utf-8').send(`\ufeff${lines.map((l) => l.map(cell).join(';')).join('\r\n')}`);
  }));

  panel.post('/cikis', (req, res) => {
    setCookie(req, res, '', 0);
    res.redirect(303, home());
  });
  panel.use((req, res) => notFound(res));

  return router;
}
