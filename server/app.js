// Vercel işlevinin (api/index.js) Express uygulaması.
//  - APP_ENABLED=1 değilse: yalnızca bekleme listesi ve panel (bugünkü canlı davranış).
//  - APP_ENABLED=1 ise: uygulamanın tamamı (/api altında uygulama uçları, fotoğraflar, bekleme listesi).
// Böylece bitmemiş uygulama, sahibi açana kadar canlı sitede erişilemez kalır.
import express from 'express';
import { createAppRouter, createUploadsRouter } from './api.js';
import { getDb as getAppDb } from './db.js';
import { createWaitlistRouter } from './waitlist.js';
import { getDb as getWaitlistPool } from './waitlistDb.js';

/**
 * env: ortam değişkenleri; db: uygulamanın veri katmanı; getWaitlistDb: bekleme listesinin havuzu.
 * (Son ikisi denemelerde bellekteki veritabanını takmak içindir.)
 */
export function createVercelApp({ env = process.env, db, getWaitlistDb = getWaitlistPool } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  if (env.APP_ENABLED === '1') {
    const appDb = db || getAppDb();
    // Temel güvenlik başlıkları (server/index.js ile aynı)
    app.use((req, res, next) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
      res.setHeader('X-Frame-Options', 'SAMEORIGIN');
      next();
    });
    app.use('/api', createAppRouter({ db: appDb, getWaitlistDb }));
    // Fotoğraflar /uploads/<ad> adresinden sunulur. vercel.json yalnızca /api/* ve /k/* yollarını işleve
    // yönlendirdiği için aynı fotoğraflar /api/uploads/<ad> adresinden de açılır.
    const uploads = createUploadsRouter({ db: appDb });
    app.use('/uploads', uploads);
    app.use('/api/uploads', uploads);
  }

  app.use(createWaitlistRouter({ getDb: getWaitlistDb, env }));
  app.use((req, res) => res.status(404).json({ error: 'not_found' }));

  if (env.APP_ENABLED === '1') {
    // Bozuk JSON gövdesi vb. (server/index.js ile aynı yanıt)
    app.use((err, req, res, next) => {
      if (res.headersSent) return next(err);
      const status = err.status >= 400 && err.status < 500 ? err.status : 500;
      // Hata nesnesinin tamamı yazılmaz: PostgreSQL'in "detail" alanında e-posta gibi veriler olabilir.
      if (status === 500) console.error('[server]', err?.code || '', err?.message || '');
      return res.status(status).json({ error: status === 404 ? 'not_found' : 'generic' });
    });
  }

  return app;
}
