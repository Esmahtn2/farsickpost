// Üyenin arayüz dili (ui_lang) ve askıya alınan üyenin sergide gizlenmesi için denemeler.
// Bellekte açılan ayrı bir PGlite (PostgreSQL) veritabanıyla çalışır; gerçek veritabanına ve data/ klasörüne dokunmaz.
// Gerçek e-posta gitmez: posta servisine giden istek yakalanır.
// Çalıştır: node --test server/test/12-24-2026-dil-ve-sergi.test.js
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

const { createDb, pgliteDriver } = await import('../db.js');
const { encryptAddress, hashPassword, hashToken } = await import('../crypto.js');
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

// Posta servisine giden istekler burada toplanır; başka her istek olduğu gibi geçer.
const realFetch = globalThis.fetch;
const mails = [];
globalThis.fetch = async (url, init) => {
  if (String(url).startsWith('https://api.resend.com/')) {
    mails.push(JSON.parse(init.body));
    return new Response('{"id":"deneme"}', { status: 200 });
  }
  return realFetch(url, init);
};

after(async () => {
  globalThis.fetch = realFetch;
  await new Promise((resolve) => server.close(resolve));
  await db.close();
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

let seq = 0;
async function addUser(name, { uiLang = '' } = {}) {
  seq += 1;
  const { id } = await db.get(
    `INSERT INTO users (email, password_hash, handle, display_name, city, country, ui_lang)
     VALUES ($1, $2, $3, $4, 'İzmir', 'TR', $5) RETURNING id`,
    [`${name.toLowerCase()}-${seq}@deneme.example`, hashPassword(SIFRE), `${name.toLowerCase()}-${seq}`, name, uiLang],
  );
  await db.run('INSERT INTO addresses (user_id, encrypted_payload) VALUES ($1, $2)', [
    id,
    encryptAddress({ recipientName: name, line1: 'Sokak 1', line2: '', postalCode: '35000', city: 'İzmir', country: 'Türkiye' }),
  ]);
  const token = `deneme-oturum-${seq}-${nodeCrypto.randomBytes(8).toString('hex')}`;
  await db.run("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '1 day')", [hashToken(token), id]);
  return { ...(await db.get('SELECT * FROM users WHERE id = $1', [id])), token };
}

let codeSeq = 0;
async function addCard(sender, recipient, status) {
  codeSeq += 1;
  return db.get(
    `INSERT INTO cards (code, sender_id, recipient_id, status, posted_at, stamped_at)
     VALUES ($1, $2, $3, $4, now(), CASE WHEN $4 = 'stamped' THEN now() ELSE NULL END) RETURNING *`,
    [`IRIS-96-D${String(codeSeq).padStart(4, '0')}`, sender.id, recipient.id, status],
  );
}

let ipSeq = 0;
async function call(user, method, url, body) {
  ipSeq += 1;
  const headers = { 'X-Forwarded-For': `10.3.0.${(ipSeq % 250) + 1}` };
  if (user) headers.Cookie = `iris_session=${user.token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await realFetch(`${BASE}/api${url}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const langOf = async (id) => (await db.get('SELECT ui_lang FROM users WHERE id = $1', [id])).ui_lang;

test('kayıt: arayüz dili üyeye yazılır; tanınmayan dil boş kalır', async () => {
  const en = await call(null, 'POST', '/auth/register', { email: 'dil-en@deneme.example', password: SIFRE, displayName: 'Dil En', adult: true, lang: 'en' });
  assert.equal(en.status, 201);
  assert.equal(await langOf(en.data.user.id), 'en');

  const odd = await call(null, 'POST', '/auth/register', { email: 'dil-yok@deneme.example', password: SIFRE, displayName: 'Dil Yok', adult: true, lang: 'xx; DROP' });
  assert.equal(odd.status, 201);
  assert.equal(await langOf(odd.data.user.id), '');
});

test('giriş: arayüz dili güncellenir; dil gönderilmezse eskisi korunur', async () => {
  const member = await addUser('Gezgin', { uiLang: 'tr' });
  const inEn = await call(null, 'POST', '/auth/login', { email: member.email, password: SIFRE, lang: 'en' });
  assert.equal(inEn.status, 200);
  assert.equal(await langOf(member.id), 'en');

  const noLang = await call(null, 'POST', '/auth/login', { email: member.email, password: SIFRE });
  assert.equal(noLang.status, 200);
  assert.equal(await langOf(member.id), 'en');
});

test('damga: "kartın ulaştı" e-postası gönderenin dilinde gider', async () => {
  process.env.RESEND_API_KEY = 'deneme-anahtari';
  try {
    const english = await addUser('Sender', { uiLang: 'en' });
    const turkish = await addUser('Gonderen', { uiLang: 'tr' });
    const unknown = await addUser('Bilinmeyen');
    const recipient = await addUser('Alici');

    for (const sender of [english, turkish, unknown]) {
      const card = await addCard(sender, recipient, 'traveling');
      mails.length = 0;
      const res = await call(recipient, 'POST', '/cards/stamp', { code: card.code, note: '' });
      assert.equal(res.status, 200, JSON.stringify(res.data));
      assert.equal(mails.length, 1);
      assert.deepEqual(mails[0].to, [sender.email]);
      if (sender === english) assert.match(mails[0].subject, /has arrived/);
      else assert.match(mails[0].subject, /ulaştı/);
    }
  } finally {
    delete process.env.RESEND_API_KEY;
  }
});

test('sergi: askıya alınan üyenin gönderdiği ve aldığı kartlar görünmez, askı kalkınca geri gelir', async () => {
  const viewer = await addUser('Izleyen');
  const good = await addUser('Duzgun');
  const bad = await addUser('Askida');
  const sentByBad = await addCard(bad, good, 'stamped');
  const receivedByBad = await addCard(good, bad, 'stamped');
  const clean = await addCard(good, viewer, 'stamped');

  const codes = async () => {
    const res = await call(viewer, 'GET', '/gallery');
    assert.equal(res.status, 200);
    return { list: res.data.cards.map((c) => c.code), total: res.data.total };
  };

  const before = await codes();
  for (const card of [sentByBad, receivedByBad, clean]) assert.ok(before.list.includes(card.code));

  await db.run("UPDATE users SET suspended_at = now(), suspended_reason = 'deneme' WHERE id = $1", [bad.id]);
  const during = await codes();
  assert.ok(during.list.includes(clean.code));
  assert.ok(!during.list.includes(sentByBad.code));
  assert.ok(!during.list.includes(receivedByBad.code));
  assert.equal(during.total, before.total - 2);

  // Kart silinmez: karşı tarafın defterinde durur.
  assert.equal((await db.get('SELECT COUNT(*)::int AS n FROM cards WHERE id IN ($1, $2)', [sentByBad.id, receivedByBad.id])).n, 2);

  await db.run("UPDATE users SET suspended_at = NULL, suspended_reason = '' WHERE id = $1", [bad.id]);
  assert.equal((await codes()).total, before.total);
});
