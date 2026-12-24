// Sağlamlık denemeleri: aynı anda gelen yanlış şifre denemelerinde sınırın aşılmaması, kilitlenmede
// yeniden deneme, sergide "bugünün kartı"nın bütün kartları yüklemeden seçilmesi.
// Bellekte açılan ayrı bir PGlite (PostgreSQL) veritabanıyla çalışır; gerçek veritabanına ve data/ klasörüne dokunmaz.
// Çalıştır: node --test server/test/12-24-2026-saglamlik.test.js
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import nodeCrypto from 'node:crypto';
import express from 'express';
import { PGlite } from '@electric-sql/pglite';

const ENV_KEYS = ['DATABASE_URL', 'NODE_ENV', 'ADDRESS_KEY', 'RESEND_API_KEY', 'APP_ORIGIN'];
const savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
delete process.env.DATABASE_URL;
delete process.env.NODE_ENV;
delete process.env.RESEND_API_KEY;
delete process.env.APP_ORIGIN;
process.env.ADDRESS_KEY = 'yalnizca-deneme-icin-adres-anahtari';

const { createDb, pgliteDriver, retryOnDeadlock } = await import('../db.js');
const { hashPassword, hashToken } = await import('../crypto.js');
const { createAppRouter } = await import('../api.js');

const SIFRE = 'uye-sifresi-12345';
const lite = new PGlite();
const db = createDb(pgliteDriver(lite));
const app = express();
app.set('trust proxy', 1);
app.use('/api', createAppRouter({ db, getWaitlistDb: () => lite }));
const server = await new Promise((resolve) => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s));
});
const BASE = `http://127.0.0.1:${server.address().port}`;
await db.ready();

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await db.close();
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

let seq = 0;
async function addUser(name) {
  seq += 1;
  const { id } = await db.get(
    `INSERT INTO users (email, password_hash, handle, display_name, city, country)
     VALUES ($1, $2, $3, $4, 'İzmir', 'TR') RETURNING id`,
    [`${name.toLowerCase()}-${seq}@deneme.example`, hashPassword(SIFRE), `${name.toLowerCase()}-${seq}`, name],
  );
  const token = `deneme-oturum-${seq}-${nodeCrypto.randomBytes(8).toString('hex')}`;
  await db.run("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '1 day')", [hashToken(token), id]);
  return { ...(await db.get('SELECT * FROM users WHERE id = $1', [id])), token };
}

async function call(method, url, body, { ip, user } = {}) {
  const headers = { 'X-Forwarded-For': ip || '10.9.0.1' };
  if (user) headers.Cookie = `iris_session=${user.token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE}/api${url}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const hits = async () => (await db.get('SELECT COUNT(*)::int AS n FROM rate_hits')).n;

test('giriş: aynı anda gelen 30 yanlış şifreden yalnızca 10\'u denenir, kalanı sınıra takılır', async () => {
  const member = await addUser('Hedef');
  // Her istek ayrı IP'den: sınayan şey hesap başına sınır.
  const results = await Promise.all(
    Array.from({ length: 30 }, (_, i) =>
      call('POST', '/auth/login', { email: member.email, password: 'yanlis-sifre-000' }, { ip: `10.9.1.${i + 1}` }),
    ),
  );
  const count = (s) => results.filter((r) => r.status === s).length;
  assert.equal(count(401), 10);
  assert.equal(count(429), 20);

  // Sınır dolunca doğru şifre de bekler (hesap kilidi), sınıra takılan istek hak bırakmaz.
  const before = await hits();
  assert.equal((await call('POST', '/auth/login', { email: member.email, password: SIFRE }, { ip: '10.9.2.1' })).status, 429);
  assert.equal(await hits(), before);
});

test('giriş: doğru şifre sayılmaz; art arda 15 başarılı giriş sınıra takılmaz ve iz bırakmaz', async () => {
  const member = await addUser('Duzenli');
  const before = await hits();
  for (let i = 0; i < 15; i += 1) {
    const res = await call('POST', '/auth/login', { email: member.email, password: SIFRE }, { ip: '10.9.3.1' });
    assert.equal(res.status, 200, `giriş ${i + 1}`);
  }
  assert.equal(await hits(), before);
});

test('hesap silme: aynı anda gelen 25 yanlış şifreden yalnızca 10\'u denenir; hesap durur', async () => {
  const member = await addUser('Silinmeyen');
  const results = await Promise.all(
    Array.from({ length: 25 }, () => call('DELETE', '/account', { password: 'yanlis-sifre-000' }, { user: member })),
  );
  assert.equal(results.filter((r) => r.status === 403).length, 10);
  assert.equal(results.filter((r) => r.status === 429).length, 15);
  assert.equal((await db.get('SELECT deleted_at FROM users WHERE id = $1', [member.id])).deleted_at, null);
});

test('kilitlenme: işlem baştan denenir; başka hata ve tükenen deneme olduğu gibi yükselir', async () => {
  let calls = 0;
  const out = await retryOnDeadlock(async () => {
    calls += 1;
    if (calls < 3) throw Object.assign(new Error('deadlock detected'), { code: '40P01' });
    return 'tamam';
  });
  assert.equal(out, 'tamam');
  assert.equal(calls, 3);

  calls = 0;
  await assert.rejects(
    retryOnDeadlock(async () => {
      calls += 1;
      throw Object.assign(new Error('unique'), { code: '23505' });
    }),
    { code: '23505' },
  );
  assert.equal(calls, 1);

  calls = 0;
  await assert.rejects(
    retryOnDeadlock(async () => {
      calls += 1;
      throw Object.assign(new Error('deadlock detected'), { code: '40P01' });
    }),
    { code: '40P01' },
  );
  assert.equal(calls, 3);
});

test('sergi: bugünün kartı fotoğraflı kartlardan biridir, gün içinde değişmez, askıdaki üyeninki seçilmez', async () => {
  const viewer = await addUser('Izleyen');
  const a = await addUser('Ayla');
  const b = await addUser('Bora');
  const codes = [];
  for (let i = 0; i < 5; i += 1) {
    const filename = `1700000000000-${nodeCrypto.randomBytes(8).toString('hex')}.png`;
    await db.run('INSERT INTO card_photos (filename, mime, bytes) VALUES ($1, $2, $3)', [filename, 'image/png', Buffer.from([137, 80, 78, 71])]);
    const code = `IRIS-96-S${String(i).padStart(4, '0')}`;
    // Dünden önce damgalanmış: "bugünden önce" havuzuna girer.
    await db.run(
      `INSERT INTO cards (code, sender_id, recipient_id, status, posted_at, stamped_at, photo_path, photo_by)
       VALUES ($1, $2, $3, 'stamped', now() - interval '5 days', now() - interval '3 days', $4, $3)`,
      [code, a.id, b.id, filename],
    );
    codes.push(code);
  }
  // Fotoğrafsız kart hiçbir zaman bugünün kartı olmaz.
  await db.run(
    `INSERT INTO cards (code, sender_id, recipient_id, status, posted_at, stamped_at)
     VALUES ('IRIS-96-S9999', $1, $2, 'stamped', now() - interval '5 days', now() - interval '3 days')`,
    [b.id, a.id],
  );

  const first = await call('GET', '/gallery', undefined, { user: viewer });
  assert.equal(first.status, 200);
  assert.ok(codes.includes(first.data.featured.code));
  const second = await call('GET', '/gallery', undefined, { user: viewer });
  assert.equal(second.data.featured.code, first.data.featured.code);

  await db.run('UPDATE users SET suspended_at = now() WHERE id = $1', [a.id]);
  const hidden = await call('GET', '/gallery', undefined, { user: viewer });
  assert.equal(hidden.data.featured, null);
  await db.run('UPDATE users SET suspended_at = NULL WHERE id = $1', [a.id]);
});
