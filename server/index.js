import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppRouter, createUploadsRouter } from './api.js';
import { getDb as getAppDb } from './db.js';
import { createWaitlistRouter } from './waitlist.js';
import { getDb } from './waitlistDb.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');

// .env varsa yükle (DATABASE_URL, ADDRESS_KEY, ADMIN_PATH, ADMIN_PASSWORD, PORT). Yoksa ortam değişkenleri kullanılır.
const envFile = path.join(ROOT, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

// `npm start` üretim modunda açar: adres anahtarı zorunlu olur, demo kullanıcılar ve /dev uçları kapanır, çerez Secure olur.
if (process.argv.includes('--production')) process.env.NODE_ENV = 'production';

// Güvenlik: geliştirme modunda uzak (canlı olabilecek) veritabanına yanlışlıkla yazılmasın.
// .env içinde DATABASE_URL olsa bile yerel sunucu onu yok sayar ve yerel PGlite kullanır;
// bilerek uzak veritabanına bağlanmak için YEREL_UZAK_VERITABANI=1 gerekir.
let remoteDbIgnored = false;
if (process.env.NODE_ENV !== 'production' && process.env.DATABASE_URL && process.env.YEREL_UZAK_VERITABANI !== '1') {
  delete process.env.DATABASE_URL;
  remoteDbIgnored = true;
}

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

// Yüklenen kartpostal ön yüz fotoğrafları (EXIF temizlenmiş) veritabanından sunulur.
// Önbellek kısa tutulur: bildirim sonrası kaldırılan fotoğraf tarayıcıda en çok 10 dakika kalır.
app.use('/uploads', createUploadsRouter());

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
  // Hata nesnesinin tamamı yazılmaz: PostgreSQL'in "detail" alanında e-posta gibi veriler olabilir.
  if (status === 500) console.error('[server]', err?.code || '', err?.message || '');
  res.status(status).json({ error: status === 404 ? 'not_found' : 'generic' });
});

// Veritabanı açılışta bağlanır ve tablolar kurulur: yapılandırma hatası ilk istekte değil, hemen görünür.
getAppDb()
  .ready()
  .catch((err) => {
    console.error('[server] veritabanı açılamadı:', err.code || err.message);
    process.exit(1);
  });

app.listen(PORT, () => {
  console.log(`sentbyiris sunucusu: http://localhost:${PORT}`);
  if (remoteDbIgnored) console.warn('Not: .env içindeki DATABASE_URL geliştirme modunda yok sayıldı; veriler yerel PGlite veritabanına yazılıyor.');
  if (!process.env.DATABASE_URL) {
    console.warn('Uyarı: DATABASE_URL tanımlı değil, form kayıt toplamayacak; uygulama verisi yerel PGlite veritabanında (data/pglite).');
  } else if (process.env.NODE_ENV !== 'production') {
    // .env içindeki adres canlı veritabanınınsa, yerelde yapılan her şey gerçek veriye yazılır.
    console.warn('Uyarı: bu yerel sunucu DATABASE_URL ile verilen veritabanına bağlı. Bu canlı veritabanıysa yerelde denediğin her şey gerçek veriye yazılır; denemek için DATABASE_URL satırını kapat (yerel PGlite kullanılır).');
  }
});
