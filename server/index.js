import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppRouter } from './api.js';
import { UPLOADS_DIR } from './db.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');

// .env varsa yükle (FORMSPREE_ID, PORT). Yoksa ortam değişkenleri kullanılır.
const envFile = path.join(ROOT, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

// `npm start` üretim modunda açar: adres anahtarı zorunlu olur, demo kullanıcılar ve /dev uçları kapanır, çerez Secure olur.
if (process.argv.includes('--production')) process.env.NODE_ENV = 'production';

const PORT = Number(process.env.PORT) || 3001;
const FORMSPREE_ID = (process.env.FORMSPREE_ID || '').trim();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;

function isValidCity(value) {
  return value.length >= 2 && value.length <= 100 && !CONTROL_CHAR_RE.test(value);
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Temel güvenlik başlıkları
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

// Basit hız sınırı: IP başına dakikada 5 kayıt denemesi (bellekte tutulur).
const WINDOW_MS = 60_000;
const MAX_HITS = 5;
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((time) => now - time < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > MAX_HITS;
}
setInterval(() => {
  const now = Date.now();
  for (const [ip, times] of hits) {
    if (times.every((time) => now - time >= WINDOW_MS)) hits.delete(ip);
  }
}, WINDOW_MS).unref();

app.get('/api/health', (req, res) => {
  res.json({ ok: true, formConfigured: Boolean(FORMSPREE_ID) });
});

app.use('/api', createAppRouter());

// Yüklenen kartpostal ön yüz fotoğrafları (EXIF temizlenmiş)
app.use(
  '/uploads',
  express.static(UPLOADS_DIR, {
    fallthrough: false,
    maxAge: '7d',
  }),
);

app.post('/api/waitlist', express.json({ limit: '5kb' }), async (req, res) => {
  const body = req.body ?? {};
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const city = typeof body.city === 'string' ? body.city.trim() : '';
  const lang = body.lang === 'en' ? 'en' : 'tr';

  // Bot tuzağı doluysa kaydetmeden başarılı gibi yanıtla.
  if (body.website) return res.json({ ok: true });

  if (email.length > 254 || !EMAIL_RE.test(email)) return res.status(400).json({ error: 'email' });
  if (!isValidCity(city)) return res.status(400).json({ error: 'city' });
  if (body.consent !== true) return res.status(400).json({ error: 'consent' });
  if (rateLimited(req.ip)) return res.status(429).json({ error: 'rate_limited' });

  if (!FORMSPREE_ID) {
    console.warn('[waitlist] FORMSPREE_ID tanımlı değil; kayıt alınamadı.');
    return res.status(503).json({ error: 'not_configured' });
  }

  // Yalnızca e-posta, şehir, dil ve rıza zamanı iletilir. Sunucuda saklanmaz, loglanmaz.
  try {
    const upstream = await fetch(`https://formspree.io/f/${encodeURIComponent(FORMSPREE_ID)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        email,
        city,
        lang,
        consent: 'yes',
        consentAt: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!upstream.ok) {
      console.error(`[waitlist] Formspree yanıtı: ${upstream.status}`);
      return res.status(502).json({ error: 'generic' });
    }
    return res.json({ ok: true });
  } catch (err) {
    console.error(`[waitlist] Formspree'ye ulaşılamadı: ${err.name}`);
    return res.status(502).json({ error: 'generic' });
  }
});

app.use('/api', (req, res) => res.status(404).json({ error: 'not_found' }));

// Üretim: derlenmiş React uygulamasını sun (önce `npm run build`).
if (existsSync(DIST)) {
  app.use(express.static(DIST));
  app.use((req, res) => res.sendFile(path.join(DIST, 'index.html')));
} else {
  app.use((req, res) =>
    res.status(404).type('text').send('dist/ bulunamadı. Önce "npm run build" çalıştır.'),
  );
}

// Bozuk JSON gövdesi vb.
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error('[server]', err);
  res.status(status).json({ error: status === 404 ? 'not_found' : 'generic' });
});

app.listen(PORT, () => {
  console.log(`sentbyiris sunucusu: http://localhost:${PORT}`);
  if (!FORMSPREE_ID) console.warn('Uyarı: FORMSPREE_ID tanımlı değil, form kayıt toplamayacak.');
});
