// Gerçek PostgreSQL motoruyla (PGlite, bellekte) çalışır; dışarıya bağlanmaz. Çalıştır: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { PGlite } from '@electric-sql/pglite';
import { createWaitlistRouter } from '../waitlist.js';

const GIZLI = 'deneme-adresi-123';
const SIFRE = 'deneme-sifresi-123';
async function start(env = { ADMIN_PATH: GIZLI, ADMIN_PASSWORD: SIFRE }, noDb = false) {
  const lite = new PGlite();
  const app = express();
  app.set('trust proxy', 1);
  app.use(createWaitlistRouter({ getDb: () => (noDb ? null : lite), env }));
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const join = (body, ip = '1.1.1.1') => fetch(`${base}/api/waitlist`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: JSON.stringify({ city: 'İzmir', lang: 'tr', consent: true, ...body }) });
  const post = (path, form, cookie = '', headers = {}) => fetch(`${base}/k/${GIZLI}${path}`, { method: 'POST', redirect: 'manual', headers: { Origin: base, Cookie: cookie, ...headers }, body: new URLSearchParams(form) });
  const get = (path, cookie = '') => fetch(`${base}${path}`, { redirect: 'manual', headers: { Cookie: cookie } });
  const login = async () => (await post('/giris', { sifre: SIFRE })).headers.get('set-cookie').split(';')[0];
  return { lite, join, post, get, login, stop: async () => { server.close(); await lite.close(); } };
}

test('kayıt: doğrular, bir kez yazar, sınırlar', async () => {
  const s = await start();
  assert.equal((await s.join({ email: 'bozuk' })).status, 400);
  assert.equal((await s.join({ email: 'a@b.co', consent: false })).status, 400);
  assert.equal((await s.join({ email: 'A@b.co' })).status, 200);
  assert.equal((await s.join({ email: 'a@b.co' })).status, 200);
  assert.equal((await s.join({ email: 'bot@b.co', website: 'x' })).status, 200);
  const { rows } = await s.lite.query('SELECT email, city, status FROM waitlist');
  assert.deepEqual(rows, [{ email: 'a@b.co', city: 'İzmir', status: 'pending' }]);
  let last;
  for (let i = 0; i < 9; i++) last = await s.join({ email: `k${i}@b.co` }, '2.2.2.2');
  assert.equal(last.status, 429);
  await s.stop();
});

test('veritabanı yoksa kayıt alınmış gibi davranmaz', async () => {
  const s = await start({}, true);
  assert.equal((await s.join({ email: 'a@b.co' })).status, 503);
  await s.stop();
});

test('panel: adres gizli, şifresiz veri görünmez', async () => {
  const s = await start();
  await s.join({ email: 'gizli@b.co' });
  assert.equal((await s.get('/k/yanlis')).status, 404);
  const page = await s.get(`/k/${GIZLI}`);
  assert.ok(!(await page.text()).includes('gizli@b.co'));
  assert.match(page.headers.get('x-robots-tag'), /noindex/);
  assert.equal((await s.get(`/k/${GIZLI}/liste.csv`)).status, 303);
  assert.equal((await s.get(`/k/${GIZLI}/liste.csv`, `k_oturum=${Date.now() + 1e6}.sahte`)).status, 303);
  await s.post('/kayit/1', { islem: 'sil' });
  assert.equal((await s.lite.query('SELECT 1 FROM waitlist')).rows.length, 1);
  await s.stop();
  const kapali = await start({ ADMIN_PATH: GIZLI, ADMIN_PASSWORD: 'kisa' });
  assert.equal((await kapali.get(`/k/${GIZLI}`)).status, 404);
  await kapali.stop();
});

test('panel: onayla, süz, indir, sil, çık', async () => {
  const s = await start();
  await s.join({ email: 'bir@b.co', city: '<b>X</b>' });
  await s.join({ email: 'iki@b.co', city: '=1+1' });
  const c = await s.login();
  const html = await (await s.get(`/k/${GIZLI}`, c)).text();
  assert.ok(html.includes('bir@b.co') && html.includes('&lt;b&gt;X') && !html.includes('<b>X</b>'));
  await s.post('/kayit/1', { islem: 'approved' }, c);
  const approved = await (await s.get(`/k/${GIZLI}?durum=approved`, c)).text();
  assert.ok(approved.includes('bir@b.co') && !approved.includes('iki@b.co'));
  assert.ok((await (await s.get(`/k/${GIZLI}/liste.csv`, c)).text()).includes(`"'=1+1"`));
  assert.equal((await s.post('/kayit/2', { islem: 'sil' }, c, { Origin: 'https://kotu.example' })).status, 403);
  await s.post('/kayit/2', { islem: 'sil' }, c);
  assert.equal((await s.lite.query('SELECT 1 FROM waitlist')).rows.length, 1);
  assert.match((await s.post('/cikis', {}, c)).headers.get('set-cookie'), /Max-Age=0/);
  await s.stop();
});

test('giriş: 5 yanlıştan sonra doğru şifre de beklemeye alınır', async () => {
  const s = await start();
  for (let i = 0; i < 5; i++) assert.equal((await s.post('/giris', { sifre: 'x' })).status, 401);
  assert.equal((await s.post('/giris', { sifre: SIFRE })).status, 429);
  await s.stop();
});
