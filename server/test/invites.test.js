// Davet bağlantıları ve davetle kayıt. PostgreSQL yerine PGlite (bellekte), SQLite için geçici dosya kullanılır;
// gerçek veritabanlarına dokunulmaz. Çalıştır: npm test
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { PGlite } from '@electric-sql/pglite';

// server/db.js içe aktarılmadan önce: veriler geçici klasöre gider (data/iris.sqlite'a dokunulmaz).
const TMP = mkdtempSync(path.join(os.tmpdir(), 'iris-davet-'));
process.env.DB_PATH = path.join(TMP, 'deneme.sqlite');
process.env.UPLOADS_DIR = path.join(TMP, 'uploads');
delete process.env.NODE_ENV;

const { createWaitlistRouter, checkInvite, consumeInvite } = await import('../waitlist.js');
const { createAppRouter } = await import('../api.js');
const { getDb } = await import('../db.js');

after(() => {
  getDb().close();
  rmSync(TMP, { recursive: true, force: true });
});

const GIZLI = 'deneme-adresi-123';
const SIFRE = 'deneme-sifresi-123';

async function start(env = {}) {
  const lite = new PGlite();
  const app = express();
  app.set('trust proxy', 1);
  app.use('/api', createAppRouter({ getWaitlistDb: () => lite }));
  app.use(createWaitlistRouter({ getDb: () => lite, env: { ADMIN_PATH: GIZLI, ADMIN_PASSWORD: SIFRE, ...env } }));
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  let ip = 0;
  const join = (email, lang = 'tr') => fetch(`${base}/api/waitlist`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, city: 'İzmir', lang, consent: true }) });
  const post = (p, form, cookie = '') => fetch(`${base}/k/${GIZLI}${p}`, { method: 'POST', redirect: 'manual', headers: { Origin: base, Cookie: cookie }, body: new URLSearchParams(form) });
  const get = (p, cookie = '') => fetch(`${base}${p}`, { redirect: 'manual', headers: { Cookie: cookie } });
  const cookie = (await post('/giris', { sifre: SIFRE })).headers.get('set-cookie').split(';')[0];
  // Her kayıt denemesi ayrı IP'den: bellekteki hız sınırı denemeleri birbirine karıştırmasın
  const register = (body) => fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.0.0.${++ip}` }, body: JSON.stringify({ password: 'cok-gizli-sifre', ...body }) });
  // Onayla (ya da yenile) ve sayfadaki bağlantıdan anahtarı çıkar
  const invite = async (id, islem = 'approved') => {
    const res = await post(`/kayit/${id}`, { islem }, cookie);
    const html = await res.text();
    return { res, html, token: html.match(/\/login\?davet=([A-Za-z0-9_-]{43})/)?.[1] };
  };
  return { lite, base, join, post, get, cookie, register, invite, stop: async () => { server.close(); await lite.close(); } };
}

test('onay davet üretir, bağlantı bir kez gösterilir, yalnızca özeti saklanır', async () => {
  const s = await start();
  await s.join('bir@b.co');
  const { res, html, token } = await s.invite(1);
  assert.equal(res.status, 200);
  assert.ok(token, 'sayfada davet bağlantısı olmalı');
  assert.ok(html.includes(`${s.base}/login?davet=${token}`) && html.includes('bir@b.co'));
  assert.match(res.headers.get('cache-control'), /no-store/);
  assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
  assert.ok(!html.includes('<script'));
  const { rows } = await s.lite.query('SELECT status, invite_hash, invited_at, registered_at FROM waitlist');
  assert.equal(rows[0].status, 'approved');
  assert.match(rows[0].invite_hash, /^[0-9a-f]{64}$/);
  assert.ok(rows[0].invited_at && !rows[0].registered_at);
  assert.ok(!rows[0].invite_hash.includes(token));
  // Liste sayfasında bağlantı yok; yalnızca durumu ve yenileme düğmesi var
  const list = await (await s.get(`/k/${GIZLI}`, s.cookie)).text();
  assert.ok(!list.includes(token) && list.includes('davet üretildi') && list.includes('value="davet"'));
  // Zaten onaylı kayıt yeniden onaylanınca bağlantı değişmez
  assert.equal((await s.post('/kayit/1', { islem: 'approved' }, s.cookie)).status, 303);
  assert.deepEqual(await checkInvite(s.lite, token), { email: 'bir@b.co', lang: 'tr' });
  // Oturumsuz ya da başka siteden gelen istek davet üretemez
  await s.join('iki@b.co');
  assert.equal((await s.post('/kayit/2', { islem: 'approved' })).status, 303);
  assert.equal((await fetch(`${s.base}/k/${GIZLI}/kayit/2`, { method: 'POST', redirect: 'manual', headers: { Origin: 'https://kotu.example', Cookie: s.cookie }, body: new URLSearchParams({ islem: 'approved' }) })).status, 403);
  assert.equal((await s.lite.query('SELECT invite_hash FROM waitlist WHERE id = 2')).rows[0].invite_hash, null);
  await s.stop();
});

test('APP_ORIGIN tanımlıysa bağlantı o adresle başlar', async () => {
  const s = await start({ APP_ORIGIN: 'https://ornek.example/' });
  await s.join('bir@b.co');
  const { html, token } = await s.invite(1);
  assert.ok(html.includes(`https://ornek.example/login?davet=${token}`));
  await s.stop();
});

test('checkInvite / consumeInvite: geçerli, yanlış, iki kez kullanım', async () => {
  const s = await start();
  await s.join('bir@b.co', 'en');
  const { token } = await s.invite(1);
  assert.deepEqual(await checkInvite(s.lite, token), { email: 'bir@b.co', lang: 'en' });
  assert.equal(await checkInvite(s.lite, `${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`), null);
  for (const bad of ['', 'kisa', null, undefined, 42, `${token}x`]) {
    assert.equal(await checkInvite(s.lite, bad), null);
    assert.equal(await consumeInvite(s.lite, bad), null);
  }
  // Aynı anda iki kullanım: yalnızca biri geçer
  const both = await Promise.all([consumeInvite(s.lite, token), consumeInvite(s.lite, token)]);
  assert.equal(both.filter(Boolean).length, 1);
  assert.equal(await consumeInvite(s.lite, token), null);
  assert.equal(await checkInvite(s.lite, token), null);
  assert.ok((await s.lite.query('SELECT registered_at FROM waitlist')).rows[0].registered_at);
  // Kayıt olmuş kişiye yeni bağlantı üretilmez
  assert.equal((await s.invite(1, 'davet')).res.status, 303);
  const list = await (await s.get(`/k/${GIZLI}`, s.cookie)).text();
  assert.ok(list.includes('kayıt oldu') && !list.includes('value="davet"'));
  await s.stop();
});

test('bağlantıyı yenilemek eskisini geçersiz kılar; ret ve bekleme daveti siler', async () => {
  const s = await start();
  await s.join('bir@b.co');
  const first = (await s.invite(1)).token;
  const second = (await s.invite(1, 'davet')).token;
  assert.ok(second && second !== first);
  assert.equal(await checkInvite(s.lite, first), null);
  assert.equal(await consumeInvite(s.lite, first), null);
  assert.ok(await checkInvite(s.lite, second));
  for (const islem of ['rejected', 'pending']) {
    assert.equal((await s.post('/kayit/1', { islem }, s.cookie)).status, 303);
    const { rows } = await s.lite.query('SELECT status, invite_hash, invited_at FROM waitlist');
    assert.deepEqual(rows[0], { status: islem, invite_hash: null, invited_at: null });
    assert.equal(await checkInvite(s.lite, second), null);
    const again = (await s.invite(1)).token;
    assert.ok(await checkInvite(s.lite, again));
    assert.equal(await checkInvite(s.lite, second), null);
  }
  // Bekleyen kayıt için 'davet' işlemi bağlantı üretmez
  await s.post('/kayit/1', { islem: 'pending' }, s.cookie);
  assert.equal((await s.invite(1, 'davet')).res.status, 303);
  await s.stop();
});

test('eski tabloya davet sütunları eklenir', async () => {
  const lite = new PGlite();
  await lite.query(`CREATE TABLE waitlist (id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, email TEXT NOT NULL UNIQUE, city TEXT NOT NULL, lang TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')), consent_at TIMESTAMPTZ NOT NULL DEFAULT now(), decided_at TIMESTAMPTZ)`);
  await lite.query("INSERT INTO waitlist (email, city, lang, status) VALUES ('eski@b.co', 'Van', 'tr', 'approved')");
  assert.equal(await checkInvite(lite, 'A'.repeat(43)), null);
  assert.equal((await lite.query('SELECT invite_hash, invited_at, registered_at FROM waitlist')).rows.length, 1);
  await lite.close();
});

test('kayıt: yayında davet şart, davet e-postaya bağlı ve tek kullanımlık', async () => {
  const s = await start();
  await s.join('davetli@b.co');
  const { token } = await s.invite(1);

  // Formun e-postayı önceden yazması için
  const peek = await s.get(`/api/auth/invite?token=${token}`);
  assert.deepEqual(await peek.json(), { ok: true, email: 'davetli@b.co' });
  assert.equal((await s.get(`/api/auth/invite?token=${'x'.repeat(43)}`)).status, 404);
  assert.equal((await s.get('/api/auth/invite')).status, 404);

  process.env.NODE_ENV = 'production';
  try {
    const none = await s.register({ email: 'davetli@b.co' });
    assert.equal(none.status, 403);
    assert.deepEqual(await none.json(), { error: 'invite_required' });

    const wrong = await s.register({ email: 'davetli@b.co', invite: 'x'.repeat(43) });
    assert.equal(wrong.status, 403);
    assert.deepEqual(await wrong.json(), { error: 'invite_invalid' });

    // Başkasının davetiyle başka adres kaydolamaz; davet de yanmaz
    const other = await s.register({ email: 'baskasi@b.co', invite: token });
    assert.equal(other.status, 403);
    assert.deepEqual(await other.json(), { error: 'invite_invalid' });
    assert.ok(await checkInvite(s.lite, token));

    // Geçersiz şifre daveti tüketmez
    assert.equal((await s.register({ email: 'davetli@b.co', invite: token, password: 'kisa' })).status, 400);
    assert.ok(await checkInvite(s.lite, token));

    const ok = await s.register({ email: 'Davetli@B.co', invite: token });
    assert.equal(ok.status, 201);
    assert.equal((await ok.json()).user.email, 'davetli@b.co');
    assert.equal(await checkInvite(s.lite, token), null);

    // Aynı bağlantı ikinci kez çalışmaz
    const again = await s.register({ email: 'davetli@b.co', invite: token });
    assert.equal(again.status, 403);
    assert.deepEqual(await again.json(), { error: 'invite_invalid' });
    assert.equal((await s.get(`/api/auth/invite?token=${token}`)).status, 404);
  } finally {
    delete process.env.NODE_ENV;
  }
  assert.equal(getDb().prepare("SELECT count(*) AS n FROM users WHERE email IN ('davetli@b.co', 'baskasi@b.co')").get().n, 1);
  await s.stop();
});

test('kayıt: yerelde davetsiz açık, gönderilen davet yine doğrulanır', async () => {
  const s = await start();
  assert.equal((await s.register({ email: 'yerel@b.co' })).status, 201);
  const bad = await s.register({ email: 'yerel2@b.co', invite: 'x'.repeat(43) });
  assert.equal(bad.status, 403);
  assert.deepEqual(await bad.json(), { error: 'invite_invalid' });
  await s.stop();
});
