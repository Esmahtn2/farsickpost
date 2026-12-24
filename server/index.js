import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppRouter } from './api.js';
import { UPLOADS_DIR } from './db.js';
import { createWaitlistRouter } from './waitlist.js';
import { getDb } from './waitlistDb.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');

// .env varsa yükle (DATABASE_URL, ADMIN_PATH, ADMIN_PASSWORD, PORT). Yoksa ortam değişkenleri kullanılır.
const envFile = path.join(ROOT, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

// `npm start` üretim modunda açar: adres anahtarı zorunlu olur, demo kullanıcılar ve /dev uçları kapanır, çerez Secure olur.
if (process.argv.includes('--production')) process.env.NODE_ENV = 'production';

const PORT = Number(process.env.PORT) || 3001;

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

app.get('/api/health', (req, res) => {
  res.json({ ok: true, formConfigured: Boolean(process.env.DATABASE_URL) });
});

// Kayıt davetle: davetler bekleme listesinin veritabanında (PostgreSQL) durur.
app.use('/api', createAppRouter({ getWaitlistDb: getDb }));

// Yüklenen kartpostal ön yüz fotoğrafları (EXIF temizlenmiş).
// Önbellek kısa tutulur: bildirim sonrası kaldırılan fotoğraf tarayıcıda en çok 10 dakika kalır.
app.use(
  '/uploads',
  express.static(UPLOADS_DIR, {
    fallthrough: false,
    maxAge: '10m',
  }),
);

// Bekleme listesi ve yönetim paneli (PostgreSQL)
app.use(createWaitlistRouter({ getDb }));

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
  if (!process.env.DATABASE_URL) console.warn('Uyarı: DATABASE_URL tanımlı değil, form kayıt toplamayacak.');
});
