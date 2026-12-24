// Bekleme listesinde ülke alanı için denemeler: geçerli kod yazılır, geçersiz ya da eksik ülke kaydı engellemez,
// panelde ve dışa aktarımda görünür. Bellekteki PGlite ile çalışır; gerçek veritabanına dokunmaz.
// Çalıştır: node --test server/test/12-24-2026-on-kayit-ulke.test.js
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { PGlite } from '@electric-sql/pglite';

const saved = process.env.DATABASE_URL;
delete process.env.DATABASE_URL;
const { createWaitlistRouter } = await import('../waitlist.js');

const GIZLI = 'deneme-adresi-123';
const SIFRE = 'deneme-sifresi-123';
const lite = new PGlite();
const app = express();
app.set('trust proxy', 1);
app.use(createWaitlistRouter({ getDb: () => lite, env: { ADMIN_PATH: GIZLI, ADMIN_PASSWORD: SIFRE } }));
const server = await new Promise((resolve) => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s));
});
const BASE = `http://127.0.0.1:${server.address().port}`;

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await lite.close();
  if (saved !== undefined) process.env.DATABASE_URL = saved;
});

let ip = 0;
const join = async (body) => {
  ip += 1;
  const res = await fetch(`${BASE}/api/waitlist`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.4.0.${ip}` },
    body: JSON.stringify({ consent: true, lang: 'en', ...body }),
  });
  return res.status;
};
const countryOf = async (email) => (await lite.query('SELECT country FROM waitlist WHERE email = $1', [email])).rows[0]?.country;

test('ön kayıt: ülke kodu büyük harfle yazılır', async () => {
  assert.equal(await join({ email: 'pt@deneme.example', city: 'Lisboa', country: 'pt' }), 200);
  assert.equal(await countryOf('pt@deneme.example'), 'PT');
});

test('ön kayıt: ülke eksikse ya da geçersizse kayıt yine alınır, ülke boş kalır', async () => {
  assert.equal(await join({ email: 'eski@deneme.example', city: 'İzmir' }), 200);
  assert.equal(await countryOf('eski@deneme.example'), '');
  for (const [i, bad] of ['Türkiye', 'T', 'TR<', 12, null, "T'"].entries()) {
    const email = `gecersiz-${i}@deneme.example`;
    assert.equal(await join({ email, city: 'Ankara', country: bad }), 200);
    assert.equal(await countryOf(email), '', String(bad));
  }
});

test('panel ve dışa aktarım: ülke görünür', async () => {
  const login = await fetch(`${BASE}/k/${GIZLI}/giris`, {
    method: 'POST',
    redirect: 'manual',
    headers: { Origin: BASE },
    body: new URLSearchParams({ sifre: SIFRE }),
  });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const html = await (await fetch(`${BASE}/k/${GIZLI}`, { headers: { Cookie: cookie } })).text();
  assert.ok(html.includes('Lisboa (PT)'));
  assert.ok(html.includes('İzmir,'));

  const links = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]).filter((h) => /csv|aktar|indir/i.test(h));
  assert.ok(links.length > 0, 'dışa aktarım bağlantısı');
  const csv = await (await fetch(new URL(links[0].replace(/&amp;/g, '&'), BASE), { headers: { Cookie: cookie } })).text();
  assert.match(csv.split('\n')[0], /sehir.*ulke.*dil/);
  assert.ok(csv.includes('PT'));
});
