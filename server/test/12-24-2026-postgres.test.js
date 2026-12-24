// PostgreSQL'e geçişle gelen davranışlar: fotoğrafların veritabanından sunulması, veritabanındaki hız sınırı,
// eşzamanlı çekim/süre/damga/kabul güvenliği, son görülme yazımının seyreltilmesi, ISO zaman damgaları,
// mektup arkadaşlığı akışı ve Vercel işlevinin APP_ENABLED anahtarı.
// Bellekte açılan ayrı bir PGlite (PostgreSQL) veritabanıyla çalışır; gerçek veritabanına ve data/ klasörüne dokunmaz.
// Not: PGlite tek bağlantılıdır; eşzamanlılık denemeleri denetimin işlem (transaction) içinde yapıldığını
// doğrular, gerçek PostgreSQL'deki satır kilitlerini değil.
// Çalıştır: node --test server/test/12-24-2026-postgres.test.js
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import nodeCrypto from 'node:crypto';
import express from 'express';
import { PGlite } from '@electric-sql/pglite';

const ENV_KEYS = ['DATABASE_URL', 'NODE_ENV', 'ADDRESS_KEY', 'APP_ENABLED'];
const savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

// Denemeler hiçbir koşulda gerçek veritabanına bağlanmaz.
delete process.env.DATABASE_URL;
delete process.env.APP_ENABLED;
// Üretim modu: demo haberciler eklenmez, adres anahtarı zorunlu olur, yerel PGlite klasörü açılmaz.
process.env.NODE_ENV = 'production';
process.env.ADDRESS_KEY = 'yalnizca-deneme-icin-adres-anahtari';

const { createDb, pgliteDriver, getDb } = await import('../db.js');
const { encryptAddress, hashPassword, hashToken } = await import('../crypto.js');
const { POST_DAYS, drawCardFor, reconcileExpired, stampCardFor } = await import('../matching.js');
const { acceptPenpalRequest, isPenpalError } = await import('../penpals.js');
const { createAppRouter, createUploadsRouter } = await import('../api.js');
const { createVercelApp } = await import('../app.js');

const db = createDb(pgliteDriver(new PGlite()));
const app = express();
app.set('trust proxy', 1);
app.use('/api', createAppRouter({ db }));
app.use('/uploads', createUploadsRouter({ db }));
const servers = [];
const listen = async (expressApp) => {
  const s = await new Promise((resolve) => {
    const started = expressApp.listen(0, '127.0.0.1', () => resolve(started));
  });
  servers.push(s);
  return `http://127.0.0.1:${s.address().port}`;
};
const BASE = await listen(app);

after(async () => {
  await Promise.all(servers.map((s) => new Promise((resolve) => s.close(resolve))));
  await db.close();
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

/* -------------------- Yardımcılar -------------------- */

let seq = 0;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
// 1x1 PNG
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

const userRow = (id) => db.get('SELECT * FROM users WHERE id = $1', [id]);
const count = async (sql, params) => (await db.get(sql, params)).n;

async function addUser(name, { city = 'İzmir', country = 'TR', status = 'active', salonPublic = 1, password = null, penpal = false } = {}) {
  seq += 1;
  const { id } = await db.get(
    `INSERT INTO users (email, password_hash, handle, display_name, city, country, status, salon_public,
                        penpal_open, penpal_consent_at, penpal_languages)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CASE WHEN $9 = 1 THEN now() ELSE NULL END, $10)
     RETURNING id`,
    [
      `${name.toLowerCase()}-${seq}@deneme.invalid`,
      password ? hashPassword(password) : '',
      `${name.toLowerCase()}-${seq}`,
      name,
      city,
      country,
      status,
      salonPublic,
      penpal ? 1 : 0,
      penpal ? JSON.stringify([{ code: 'TR', level: 'fluent' }]) : '[]',
    ],
  );
  await db.run('INSERT INTO addresses (user_id, encrypted_payload) VALUES ($1, $2)', [
    id,
    encryptAddress({ recipientName: `${name} Soyad`, line1: `${name} Sokağı No: 12`, line2: '', postalCode: '35000', city, country: 'Türkiye' }),
  ]);
  const token = `deneme-oturum-${seq}-${nodeCrypto.randomBytes(8).toString('hex')}`;
  await db.run("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '1 day')", [hashToken(token), id]);
  return { ...(await userRow(id)), token };
}

let codeSeq = 0;
async function addCard(sender, recipient, { status = 'traveling', drawnDaysAgo = 0, posted = true } = {}) {
  codeSeq += 1;
  return db.get(
    `INSERT INTO cards (code, sender_id, recipient_id, status, sent_at, posted_at, stamped_at)
     VALUES ($1, $2, $3, $4, now() - make_interval(secs => $5::float8 * 86400),
             CASE WHEN $6 = 1 THEN now() - make_interval(secs => $5::float8 * 86400) ELSE NULL END,
             CASE WHEN $4 = 'stamped' THEN now() ELSE NULL END)
     RETURNING *`,
    [`IRIS-96-G${String(codeSeq).padStart(4, '0')}`, sender.id, recipient.id, status, drawnDaysAgo, posted ? 1 : 0],
  );
}

async function call(user, method, url, body, headers = {}) {
  const h = { ...headers };
  if (user) h.Cookie = `iris_session=${user.token}`;
  if (body !== undefined) h['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE}/api${url}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    /* JSON değil */
  }
  return { status: res.status, data, text };
}

const restEveryone = () => db.run("UPDATE users SET status = 'resting'");

/* -------------------- Fotoğraflar veritabanında -------------------- */

test('fotoğraf: damgayla yüklenen fotoğraf veritabanına yazılır ve /uploads yolundan başlıklarıyla sunulur', async () => {
  const sender = await addUser('Gonderen');
  const recipient = await addUser('Alici');
  const card = await addCard(sender, recipient);

  const stamped = await call(recipient, 'POST', '/cards/stamp', { code: card.code, note: 'geldi', photoDataUrl: PNG });
  assert.equal(stamped.status, 200);
  assert.match(stamped.data.stamped.photoUrl, /^\/uploads\/\d+-[0-9a-f]{16}\.png$/);
  assert.match(stamped.data.stamped.stampedAt, ISO_RE);
  assert.match(stamped.data.share.stampedAt, ISO_RE);
  const filename = stamped.data.stamped.photoUrl.slice('/uploads/'.length);
  assert.equal((await db.get('SELECT photo_path FROM cards WHERE id = $1', [card.id])).photo_path, filename);

  const stored = await db.get('SELECT mime, bytes FROM card_photos WHERE filename = $1', [filename]);
  assert.equal(stored.mime, 'image/png');

  const res = await fetch(`${BASE}/uploads/${filename}`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/png');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('cache-control'), 'public, max-age=600');
  const body = Buffer.from(await res.arrayBuffer());
  assert.deepEqual(body, Buffer.from(stored.bytes));
  assert.deepEqual([...body.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);

  // Defter ve atlas aynı adresi döndürür.
  const ledger = await call(recipient, 'GET', '/ledger');
  assert.equal(ledger.data.received[0].photoUrl, `/uploads/${filename}`);
  assert.match(ledger.data.received[0].stampedAt, ISO_RE);
  assert.match(ledger.data.received[0].sentAt, ISO_RE);

  // Fotoğrafı ekleyen kaldırınca satır silinir, adres artık açılmaz.
  const removed = await call(recipient, 'DELETE', `/cards/${card.id}/photo`);
  assert.deepEqual(removed.data, { ok: true, photoUrl: null, photoMine: false });
  assert.equal(await count('SELECT COUNT(*)::int AS n FROM card_photos WHERE filename = $1', [filename]), 0);
  assert.equal((await fetch(`${BASE}/uploads/${filename}`)).status, 404);
});

test('fotoğraf: bilinmeyen ad 404; klasör dışına çıkmaya çalışan ya da kalıba uymayan ad veritabanına sorulmadan 404', async () => {
  const missing = await fetch(`${BASE}/uploads/1700000000000-0123456789abcdef.jpg`);
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { error: 'not_found' });

  // Kalıba uymayan adlarda sorgu hiç çalışmaz: veritabanı yerine hata fırlatan bir sahte katman kullanılır.
  const guarded = express();
  guarded.use(
    '/uploads',
    createUploadsRouter({
      db: {
        get: async () => {
          throw new Error('bu ad için veritabanına sorulmamalıydı');
        },
      },
    }),
  );
  const guardedBase = await listen(guarded);
  const bad = [
    '..%2F..%2Fserver%2Fdb.js',
    '..%5C..%5C.env',
    '%2e%2e%2f.env',
    '.env',
    'a.jpg%00.png',
    'A.JPG',
    'foto.gif',
    'foto.jpg.exe',
    'alt/klasor.jpg',
    `${'a'.repeat(200)}.jpg`,
  ];
  for (const name of bad) {
    const res = await fetch(`${guardedBase}/uploads/${name}`);
    assert.equal(res.status, 404, name);
  }
  assert.equal((await fetch(`${guardedBase}/uploads/`)).status, 404);
});

test('fotoğraf: gönderen ekler ve değiştirir; eski fotoğrafın satırı silinir; bildirimle gizlenen fotoğraf da silinir', async () => {
  const sender = await addUser('Gonderen');
  const recipient = await addUser('Alici');
  const card = await addCard(sender, recipient);

  const first = await call(sender, 'PUT', `/cards/${card.id}/photo`, { photoDataUrl: PNG });
  assert.equal(first.status, 200);
  const second = await call(sender, 'PUT', `/cards/${card.id}/photo`, { photoDataUrl: PNG });
  assert.equal(second.status, 200);
  assert.notEqual(first.data.photoUrl, second.data.photoUrl);
  assert.equal((await fetch(`${BASE}${first.data.photoUrl}`)).status, 404);
  assert.equal((await fetch(`${BASE}${second.data.photoUrl}`)).status, 200);

  assert.equal((await call(sender, 'PUT', `/cards/${card.id}/photo`, { photoDataUrl: 'data:image/png;base64,AAAA' })).status, 400);
  assert.equal((await call(recipient, 'PUT', `/cards/${card.id}/photo`, { photoDataUrl: PNG })).status, 403);
  assert.equal((await call(sender, 'PUT', '/cards/99999999999/photo', { photoDataUrl: PNG })).status, 400);

  const report = await call(sender, 'POST', '/reports', { cardId: card.id, reason: 'address_visible' });
  assert.deepEqual(report.data, { ok: true, photoHidden: true });
  assert.equal((await fetch(`${BASE}${second.data.photoUrl}`)).status, 404);
  assert.equal(await count('SELECT COUNT(*)::int AS n FROM card_photos WHERE filename = $1', [second.data.photoUrl.slice(9)]), 0);
});

/* -------------------- Hız sınırı veritabanında -------------------- */

test('hız sınırı: başarısız girişler veritabanında sayılır, sınırda 429, pencere geçince açılır; IP ve e-posta düz yazılmaz', async () => {
  const member = await addUser('Girisci', { password: 'dogru-sifre-123' });
  const ip = '203.0.113.77';
  const login = (password) =>
    call(null, 'POST', '/auth/login', { email: member.email, password }, { 'X-Forwarded-For': ip });

  await db.run('DELETE FROM rate_hits');
  for (let i = 0; i < 10; i += 1) assert.equal((await login('yanlis-sifre-123')).status, 401, `deneme ${i + 1}`);
  const blocked = await login('dogru-sifre-123');
  assert.equal(blocked.status, 429);
  assert.deepEqual(blocked.data, { error: 'rate_limited' });

  const hits = await db.all('SELECT key FROM rate_hits');
  assert.equal(hits.length, 20); // her başarısız giriş: IP + hesap
  for (const hit of hits) {
    assert.match(hit.key, /^[0-9a-f]{64}$/);
    assert.ok(!hit.key.includes(ip) && !hit.key.includes(member.email));
  }
  assert.equal(new Set(hits.map((h) => h.key)).size, 2);

  // Başka IP'den aynı hesaba giriş de hesap sınırına takılır (5 dakikada 10).
  assert.equal(
    (await call(null, 'POST', '/auth/login', { email: member.email, password: 'dogru-sifre-123' }, { 'X-Forwarded-For': '203.0.113.78' })).status,
    429,
  );

  // 2 dakika geçmiş gibi: IP penceresi (1 dk) açılır, hesap penceresi (5 dk) hâlâ kapalıdır.
  await db.run("UPDATE rate_hits SET at = at - interval '2 minutes'");
  assert.equal((await login('dogru-sifre-123')).status, 429);
  // 6 dakika geçmiş gibi: ikisi de açılır, doğru şifre giriş yapar.
  await db.run("UPDATE rate_hits SET at = at - interval '4 minutes'");
  const ok = await login('dogru-sifre-123');
  assert.equal(ok.status, 200);

  // Eski kayıtlar bir sonraki sayımda silinir (en uzun pencere 15 dakika).
  await db.run("UPDATE rate_hits SET at = at - interval '20 minutes'");
  assert.equal((await login('yanlis-sifre-123')).status, 401);
  assert.equal(await count('SELECT COUNT(*)::int AS n FROM rate_hits'), 2);
});

test('hız sınırı: kayıt denemeleri IP başına 10 dakikada 10 ile sınırlı', async () => {
  await db.run('DELETE FROM rate_hits');
  process.env.NODE_ENV = 'production';
  const register = () => call(null, 'POST', '/auth/register', { email: 'yeni@deneme.invalid', password: 'cok-gizli-sifre' }, { 'X-Forwarded-For': '203.0.113.90' });
  for (let i = 0; i < 10; i += 1) assert.equal((await register()).status, 403, `deneme ${i + 1}`); // davet yok
  assert.equal((await register()).status, 429);
  await db.run("UPDATE rate_hits SET at = at - interval '11 minutes'");
  assert.equal((await register()).status, 403);
});

/* -------------------- Eşzamanlılık -------------------- */

test('eşzamanlı çekim: tek boş hakkı olan üyenin aynı anda gelen iki çekiminden yalnızca biri kart alır', async () => {
  await restEveryone();
  const sender = await addUser('Yeni'); // hiç damgası yok: 1 hak
  await addUser('Bir');
  await addUser('Iki');
  await addUser('Uc');

  const results = await Promise.all([drawCardFor(db, sender), drawCardFor(db, sender), drawCardFor(db, sender)]);
  assert.equal(results.filter((r) => r.card).length, 1);
  assert.deepEqual(
    results.filter((r) => r.error),
    [
      { error: 'slot_limit', traveling: 1, limit: 1 },
      { error: 'slot_limit', traveling: 1, limit: 1 },
    ],
  );
  assert.equal(await count("SELECT COUNT(*)::int AS n FROM cards WHERE sender_id = $1 AND status = 'traveling'", [sender.id]), 1);

  // HTTP üzerinden de: deneyimli üye (3 hak), 2 kartı yolda, tek boş hak.
  await restEveryone();
  const pro = await addUser('Deneyimli');
  await addCard(pro, await addUser('Eski', { status: 'resting' }), { status: 'stamped', drawnDaysAgo: 5 });
  await addCard(pro, await addUser('Yolda1', { status: 'resting' }));
  await addCard(pro, await addUser('Yolda2', { status: 'resting' }));
  await addUser('Aday1');
  await addUser('Aday2');
  const http = await Promise.all([call(pro, 'POST', '/cards/draw'), call(pro, 'POST', '/cards/draw')]);
  assert.deepEqual(http.map((r) => r.status).sort(), [201, 409]);
  assert.equal(await count("SELECT COUNT(*)::int AS n FROM cards WHERE sender_id = $1 AND status = 'traveling'", [pro.id]), 3);
});

test('eşzamanlı çekim: aynı alıcı aynı gönderene iki kez çıkmaz, alıcının kredisi sıfırın altına inmez', async () => {
  await restEveryone();
  const pro = await addUser('Deneyimli');
  await addCard(pro, await addUser('Eski', { status: 'resting' }), { status: 'stamped', drawnDaysAgo: 5 });
  const only = await addUser('TekAday');
  await db.run('UPDATE users SET receive_credits = 1 WHERE id = $1', [only.id]);

  const results = await Promise.all([drawCardFor(db, pro), drawCardFor(db, pro), drawCardFor(db, pro)]);
  assert.equal(results.filter((r) => r.card).length, 1);
  assert.equal(results.filter((r) => r.error === 'no_recipients').length, 2);
  assert.equal(await count('SELECT COUNT(*)::int AS n FROM cards WHERE sender_id = $1 AND recipient_id = $2', [pro.id, only.id]), 1);
  assert.equal((await userRow(only.id)).receive_credits, 0);
});

test('eşzamanlı süre işleme: aynı anda çalışan çağrılar alıcıya kart başına tam bir kredi yazar', async () => {
  const lazy = await addUser('Unutan', { status: 'resting' });
  const waiting = await addUser('Bekleyen', { status: 'resting' });
  const other = await addUser('Diger', { status: 'resting' });
  const a = await addCard(lazy, waiting, { drawnDaysAgo: POST_DAYS + 1, posted: false });
  const b = await addCard(other, waiting, { drawnDaysAgo: POST_DAYS + 2, posted: false });
  const fresh = await addCard(lazy, other, { drawnDaysAgo: POST_DAYS - 1, posted: false });

  await Promise.all([reconcileExpired(db), reconcileExpired(db), reconcileExpired(db), reconcileExpired(db)]);
  await reconcileExpired(db);

  const rows = await db.all('SELECT id, status, expired_at FROM cards WHERE id = ANY($1::int[]) ORDER BY id', [[a.id, b.id, fresh.id]]);
  assert.deepEqual(rows.map((r) => r.status), ['expired', 'expired', 'traveling']);
  assert.match(rows[0].expired_at, ISO_RE);
  // İki kart düştü: tam iki kredi (kart başına bir).
  assert.equal((await userRow(waiting.id)).receive_credits, 2);
  assert.equal((await userRow(other.id)).receive_credits, 0);
});

test('eşzamanlı damga: aynı kartın aynı anda gelen iki damgasından biri geçer, gönderen tek kredi alır', async () => {
  const sender = await addUser('Gonderen', { status: 'resting' });
  const recipient = await addUser('Alici', { status: 'resting' });
  const card = await addCard(sender, recipient);

  const results = await Promise.all([
    stampCardFor(db, recipient, { code: card.code, note: 'bir' }),
    stampCardFor(db, recipient, { code: card.code, note: 'iki' }),
  ]);
  assert.equal(results.filter((r) => r.stamped).length, 1);
  assert.deepEqual(results.filter((r) => r.error), [{ error: 'already_stamped' }]);
  assert.equal((await userRow(sender.id)).receive_credits, 1);
  const winner = results.find((r) => r.stamped);
  assert.equal((await db.get('SELECT thank_you_note FROM cards WHERE id = $1', [card.id])).thank_you_note, winner.stamped.thankYouNote);
});

test('eşzamanlı kabul: aynı mektup isteğinin iki kabulü tek eşleşme üretir', async () => {
  const from = await addUser('Isteyen', { penpal: true, status: 'resting' });
  const to = await addUser('Kabul', { penpal: true, status: 'resting' });
  const request = await db.get("INSERT INTO penpal_requests (from_id, to_id, note) VALUES ($1, $2, 'Merhaba, yazışalım mı?') RETURNING id", [from.id, to.id]);

  const results = await Promise.allSettled([acceptPenpalRequest(db, to, request.id), acceptPenpalRequest(db, to, request.id)]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const rejected = results.find((r) => r.status === 'rejected');
  assert.ok(isPenpalError(rejected.reason) && rejected.reason.code === 'not_found');
  assert.equal(await count('SELECT COUNT(*)::int AS n FROM penpal_matches WHERE user_a = $1 AND user_b = $2', [from.id, to.id]), 1);
  assert.equal((await db.get('SELECT status FROM penpal_requests WHERE id = $1', [request.id])).status, 'accepted');
});

/* -------------------- Son görülme -------------------- */

test('son görülme: bir saatten yeniyse yazılmaz, eskiyse tazelenir; hareketsizlikten dinlenen hesap hemen uyanır', async () => {
  const member = await addUser('Uye');
  const seen = async () => (await userRow(member.id)).last_seen_at;

  await db.run("UPDATE users SET last_seen_at = now() - interval '30 minutes' WHERE id = $1", [member.id]);
  const before = await seen();
  assert.equal((await call(member, 'GET', '/auth/me')).data.authenticated, true);
  assert.equal(await seen(), before, '30 dakika önce görülen üyede yazma olmamalı');

  await db.run("UPDATE users SET last_seen_at = now() - interval '61 minutes' WHERE id = $1", [member.id]);
  const stale = await seen();
  await call(member, 'GET', '/auth/me');
  const refreshed = await seen();
  assert.notEqual(refreshed, stale);
  assert.ok(Date.now() - Date.parse(refreshed) < 60_000);

  // Hareketsizlik kuralıyla dinlenen hesap: ilk istekte aktif olur, auto_rested_at boşalır.
  await db.run("UPDATE users SET status = 'resting', auto_rested_at = now() WHERE id = $1", [member.id]);
  const woke = await call(member, 'GET', '/auth/me');
  assert.equal(woke.data.user.status, 'active');
  const row = await userRow(member.id);
  assert.equal(row.status, 'active');
  assert.equal(row.auto_rested_at, null);

  // Kendi isteğiyle dinlenen üye uyanmaz.
  await db.run("UPDATE users SET status = 'resting', auto_rested_at = NULL, last_seen_at = now() - interval '3 hours' WHERE id = $1", [member.id]);
  assert.equal((await call(member, 'GET', '/auth/me')).data.user.status, 'resting');
  assert.equal((await userRow(member.id)).status, 'resting');
});

/* -------------------- Uçların tamamı PostgreSQL üzerinde çalışır -------------------- */

test('uçlar: masa, atlas, pullar, özet, sergi, duvar, favori ve profil PostgreSQL üzerinde çalışır; zamanlar ISO biçimindedir', async () => {
  await restEveryone();
  const sender = await addUser('Sergici', { city: 'Ankara' });
  const recipient = await addUser('Duvarci');
  const drawn = await call(sender, 'POST', '/cards/draw');
  assert.equal(drawn.status, 201);
  assert.match(drawn.data.card.sentAt, ISO_RE);
  const cardId = drawn.data.card.id;

  const desk = (await call(sender, 'GET', '/desk')).data;
  assert.match(desk.traveling[0].sentAt, ISO_RE);
  assert.equal(desk.traveling[0].postedAt, null);
  const posted = await call(sender, 'POST', `/cards/${cardId}/posted`);
  assert.match(posted.data.posted.postedAt, ISO_RE);
  assert.equal((await call(sender, 'POST', '/cards/99999999999/posted')).status, 404);

  const stamped = await call(recipient, 'POST', '/cards/stamp', { code: drawn.data.card.code, note: 'çok güzel', photoDataUrl: PNG });
  assert.equal(stamped.status, 200);

  const atlas = (await call(sender, 'GET', '/atlas')).data;
  assert.equal(atlas.totals.sentStamped, 1);
  assert.match(atlas.routes[0].sentAt, ISO_RE);
  assert.match(atlas.routes[0].stampedAt, ISO_RE);
  assert.ok(atlas.stamps.some((s) => s.unlocked), 'ilk pul açılmış olmalı');
  assert.match(atlas.stamps.find((s) => s.unlocked).earnedAt, ISO_RE);

  const stamps = (await call(sender, 'GET', '/stamps')).data;
  assert.ok(stamps.fresh.length > 0);
  assert.deepEqual((await call(sender, 'POST', '/stamps/seen')).data, { ok: true });
  assert.equal((await call(sender, 'GET', '/stamps')).data.fresh.length, 0);
  // Aynı pul ikinci kez yazılmaz, kazanma zamanı değişmez.
  const earned = await db.all('SELECT stamp_id, earned_at FROM user_stamps WHERE user_id = $1 ORDER BY stamp_id', [sender.id]);
  await call(sender, 'GET', '/atlas');
  assert.deepEqual(await db.all('SELECT stamp_id, earned_at FROM user_stamps WHERE user_id = $1 ORDER BY stamp_id', [sender.id]), earned);

  const summary = (await call(sender, 'GET', '/summary')).data;
  assert.equal(summary.year, new Date().getUTCFullYear());
  assert.equal(summary.sent, 1);
  assert.equal(summary.received, 0);
  assert.equal(summary.stampsEarned, earned.length);
  assert.match(summary.busiestMonth.month, /^\d{4}-\d{2}$/);

  const gallery = (await call(sender, 'GET', '/gallery?offset=0')).data;
  assert.ok(gallery.total >= 1);
  const shown = gallery.cards.find((c) => c.id === cardId);
  assert.match(shown.stampedAt, ISO_RE);
  assert.match(shown.photoUrl, /^\/uploads\//);
  assert.ok(gallery.featured, 'fotoğraflı kart varken bugünün kartı seçilmeli');

  const fav = await call(sender, 'POST', `/cards/${cardId}/favorite`);
  assert.deepEqual(fav.data, { ok: true, isFavorite: true });
  assert.equal((await call(sender, 'GET', '/atlas')).data.routes[0].isFavorite, true);
  assert.deepEqual((await call(sender, 'POST', `/cards/${cardId}/favorite`)).data, { ok: true, isFavorite: false });
  assert.equal((await call(sender, 'POST', '/cards/99999999999/favorite')).status, 400);

  const salon = await call(null, 'GET', `/salon/${recipient.handle}`);
  assert.equal(salon.status, 200);
  assert.equal(salon.data.routes.length, 1);
  assert.ok(!salon.text.includes('@deneme.invalid') && !salon.text.includes('Sokağı'));
  assert.equal((await call(null, 'GET', '/salon/hic-yok')).status, 404);
  assert.equal((await call(null, 'GET', '/salon/a%00b')).status, 404);

  // Profil kaydı adresi şifreli yazar ve aynı satırı günceller.
  const profile = await call(sender, 'PUT', '/profile', {
    displayName: 'Sergici',
    city: 'Ankara',
    country: 'TR',
    address: { recipientName: 'Sergici Soyad', line1: 'Yeni Sokak No: 5' },
  });
  assert.equal(profile.status, 200);
  assert.equal(profile.data.user.address.line1, 'Yeni Sokak No: 5');
  assert.equal(await count('SELECT COUNT(*)::int AS n FROM addresses WHERE user_id = $1', [sender.id]), 1);

  // NUL baytı taşıyan e-posta veritabanına gitmeden reddedilir.
  assert.equal((await call(null, 'POST', '/auth/login', { email: 'a\u0000b@deneme.invalid', password: 'x' })).status, 400);

  // Çıkış oturumu siler.
  assert.deepEqual((await call(sender, 'POST', '/auth/logout')).data, { ok: true });
  assert.equal((await call(sender, 'GET', '/desk')).status, 401);
});

test('mektup arkadaşlığı: aç, öneri al, istek at, kabul et, kapat, engelle ve bildir', async () => {
  await db.exec('DELETE FROM penpal_matches; DELETE FROM penpal_requests; DELETE FROM penpal_suggestions; DELETE FROM penpal_blocks;');
  await db.run('UPDATE users SET penpal_open = 0');
  const me = await addUser('Yazar');
  const friend = await addUser('Dost', { penpal: true });
  const third = await addUser('Ucuncu', { penpal: true });
  const langs = [{ code: 'TR', level: 'fluent' }];

  // Onaysız açılamaz; dil seçmeden açılamaz.
  assert.equal((await call(me, 'PUT', '/penpals/settings', { open: true, languages: langs })).data.error, 'consent');
  assert.equal((await call(me, 'PUT', '/penpals/settings', { open: true, languages: [], adult: true, listed: true })).data.error, 'languages');
  const opened = await call(me, 'PUT', '/penpals/settings', { open: true, languages: langs, length: 'short', pace: 'slow', adult: true, listed: true });
  assert.equal(opened.status, 200);
  assert.equal(opened.data.user.penpalOpen, true);
  assert.equal(opened.data.settings.consented, true);
  assert.deepEqual(opened.data.suggestions.map((s) => s.id).sort(), [friend.id, third.id].sort());
  // Önerilen profillerde e-posta ya da adres yoktur.
  const suggested = JSON.stringify(opened.data.suggestions);
  assert.ok(!suggested.includes('@deneme.invalid') && !suggested.includes('Sokağı') && !suggested.includes('35000'));

  // Öneriler hafta boyunca aynı sırada kalır.
  const again = await call(me, 'GET', '/penpals');
  assert.deepEqual(again.data.suggestions.map((s) => s.id), opened.data.suggestions.map((s) => s.id));
  assert.equal(await count('SELECT COUNT(*)::int AS n FROM penpal_suggestions WHERE user_id = $1', [me.id]), 2);

  assert.equal((await call(me, 'POST', '/penpals/requests', { userId: friend.id, note: 'kısa' })).data.error, 'note');
  assert.equal((await call(me, 'POST', '/penpals/requests', { userId: 99999999999, note: 'Merhaba, yazışalım mı?' })).status, 409);
  const sent = await call(me, 'POST', '/penpals/requests', { userId: friend.id, note: 'Merhaba, yazışalım mı?' });
  assert.equal(sent.status, 200);
  assert.equal(sent.data.outgoing.length, 1);
  assert.equal(sent.data.outgoing[0].daysLeft, 14);
  assert.equal(sent.data.limits.pendingOut, 1);
  assert.equal(sent.data.limits.sentThisWeek, 1);

  const inbox = await call(friend, 'GET', '/penpals');
  assert.equal(inbox.data.incoming.length, 1);
  const requestId = inbox.data.incoming[0].requestId;
  assert.equal((await call(third, 'POST', `/penpals/requests/${requestId}/accept`)).status, 404);
  const accepted = await call(friend, 'POST', `/penpals/requests/${requestId}/accept`);
  assert.equal(accepted.status, 200);
  assert.equal(accepted.data.matches.length, 1);
  assert.match(accepted.data.matches[0].matchedAt, ISO_RE);
  assert.equal(accepted.data.matches[0].profile.id, me.id);
  assert.equal(accepted.data.matches[0].address.line1, 'Yazar Sokağı No: 12');
  assert.equal((await call(friend, 'POST', `/penpals/requests/${requestId}/accept`)).status, 404);

  // 14 günü geçen istek düşer.
  const old = await call(me, 'POST', '/penpals/requests', { userId: third.id, note: 'Merhaba, yazışalım mı?' });
  assert.equal(old.status, 200);
  await db.run("UPDATE penpal_requests SET created_at = now() - interval '15 days' WHERE to_id = $1", [third.id]);
  assert.equal((await call(third, 'GET', '/penpals')).data.incoming.length, 0);
  assert.equal((await db.get('SELECT status FROM penpal_requests WHERE to_id = $1', [third.id])).status, 'expired');

  const mine = await call(me, 'GET', '/penpals');
  const matchId = mine.data.matches[0].matchId;
  assert.equal((await call(third, 'POST', `/penpals/matches/${matchId}/close`)).status, 404);
  const closed = await call(me, 'POST', `/penpals/matches/${matchId}/close`);
  assert.equal(closed.status, 200);
  assert.equal(closed.data.matches.length, 0);

  const blocked = await call(me, 'POST', '/penpals/block', { userId: friend.id, report: true, reason: 'spam', details: 'deneme' });
  assert.equal(blocked.status, 200);
  assert.equal(await count('SELECT COUNT(*)::int AS n FROM penpal_blocks WHERE blocker_id = $1 AND blocked_id = $2', [me.id, friend.id]), 1);
  assert.equal(await count('SELECT COUNT(*)::int AS n FROM penpal_reports WHERE reporter_id = $1', [me.id]), 1);
  // İkinci engel yeni satır eklemez.
  assert.equal((await call(me, 'POST', '/penpals/block', { userId: friend.id })).status, 200);
  assert.equal(await count('SELECT COUNT(*)::int AS n FROM penpal_blocks WHERE blocker_id = $1', [me.id]), 1);
  assert.equal((await call(me, 'POST', '/penpals/block', { userId: 424242 })).status, 404);

  // Kapatınca bölüm kapanır.
  const off = await call(me, 'PUT', '/penpals/settings', { open: false });
  assert.equal(off.data.user.penpalOpen, false);
  assert.deepEqual(off.data.suggestions, []);
});

test('geliştirme: örnek haberciler eklenir ve örnek gelen kart ucu çalışır', async () => {
  process.env.NODE_ENV = 'development';
  const devDb = createDb(pgliteDriver(new PGlite()), { seedDemo: true });
  try {
    const dev = express();
    dev.use('/api', createAppRouter({ db: devDb }));
    const base = await listen(dev);
    assert.equal((await devDb.get('SELECT COUNT(*)::int AS n FROM users WHERE is_demo = 1')).n, 4);
    assert.equal((await devDb.get('SELECT COUNT(*)::int AS n FROM addresses')).n, 4);

    const { id } = await devDb.get("INSERT INTO users (email, handle, display_name, city) VALUES ('ben@deneme.invalid', 'ben', 'Ben', 'İzmir') RETURNING id");
    await devDb.run("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '1 day')", [hashToken('gelistirme-oturumu'), id]);
    const res = await fetch(`${base}/api/dev/sample-incoming`, { method: 'POST', headers: { Cookie: 'iris_session=gelistirme-oturumu' } });
    assert.equal(res.status, 201);
    const sample = await res.json();
    assert.match(sample.code, /^IRIS-\d{2}-[2-9A-HJKMNP-Z]{5}$/);
    const card = await devDb.get("SELECT status, recipient_id, (EXTRACT(EPOCH FROM (now() - sent_at)) / 86400)::float8 AS age, posted_at = sent_at AS same FROM cards WHERE code = $1", [sample.code]);
    assert.equal(card.status, 'traveling');
    assert.equal(card.recipient_id, id);
    assert.ok(card.age >= 4 && card.age < 4.01);
    assert.equal(card.same, true);
    // İkinci açılışta demo kayıtlar yeniden eklenmez.
    assert.equal((await devDb.get('SELECT COUNT(*)::int AS n FROM users')).n, 5);
  } finally {
    process.env.NODE_ENV = 'production';
    await devDb.close();
  }
});

/* -------------------- Vercel işlevi: APP_ENABLED -------------------- */

test('vercel: APP_ENABLED yokken uygulama uçları 404; yalnızca bekleme listesi ve panel çalışır', async () => {
  const lite = new PGlite();
  for (const env of [{}, { APP_ENABLED: '0' }, { APP_ENABLED: 'true' }, { APP_ENABLED: '' }]) {
    const base = await listen(createVercelApp({ env: { ADMIN_PATH: 'deneme-adresi-123', ADMIN_PASSWORD: 'deneme-sifresi-123', ...env }, getWaitlistDb: () => lite }));
    for (const [method, url] of [
      ['GET', '/api/auth/me'],
      ['GET', '/api/desk'],
      ['POST', '/api/auth/login'],
      ['POST', '/api/auth/register'],
      ['POST', '/api/cards/draw'],
      ['GET', '/api/gallery'],
      ['GET', '/api/salon/biri'],
      ['GET', '/api/health'],
      ['GET', '/uploads/1700000000000-0123456789abcdef.jpg'],
      ['GET', '/api/uploads/1700000000000-0123456789abcdef.jpg'],
    ]) {
      const res = await fetch(`${base}${url}`, { method, headers: { 'Content-Type': 'application/json' }, body: method === 'POST' ? '{}' : undefined });
      assert.equal(res.status, 404, `${JSON.stringify(env)} ${method} ${url}`);
      assert.deepEqual(await res.json(), { error: 'not_found' });
    }
    // Bekleme listesi ve panel eskisi gibi.
    const join = await fetch(`${base}/api/waitlist`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `a${Object.keys(env).length}${String(env.APP_ENABLED)}@b.co`, city: 'İzmir', lang: 'tr', consent: true }) });
    assert.deepEqual(await join.json(), { ok: true });
    assert.equal((await fetch(`${base}/k/deneme-adresi-123`)).status, 200);
    assert.equal((await fetch(`${base}/k/yanlis-adres-12345`)).status, 404);
  }
  // Kapalıyken uygulama tabloları hiç kurulmaz.
  const tables = (await lite.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1")).rows.map((r) => r.table_name);
  assert.deepEqual(tables, ['waitlist', 'waitlist_hits']);
  await lite.close();
});

test('vercel: APP_ENABLED=1 iken uygulamanın tamamı, fotoğraflar ve bekleme listesi aynı işlevde çalışır', async () => {
  const lite = new PGlite();
  const appDb = createDb(pgliteDriver(lite));
  const base = await listen(createVercelApp({ env: { APP_ENABLED: '1', ADMIN_PATH: 'deneme-adresi-123', ADMIN_PASSWORD: 'deneme-sifresi-123' }, db: appDb, getWaitlistDb: () => lite }));

  const me = await fetch(`${base}/api/auth/me`);
  assert.equal(me.status, 200);
  assert.equal((await me.json()).authenticated, false);
  assert.equal(me.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await fetch(`${base}/api/desk`)).status, 401);
  // Yayında davetsiz kayıt yok.
  const reg = await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'x@b.co', password: 'cok-gizli-sifre' }) });
  assert.equal(reg.status, 403);
  // Bozuk JSON 400 döner, 500 değil.
  const broken = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bozuk' });
  assert.equal(broken.status, 400);
  assert.deepEqual(await broken.json(), { error: 'generic' });

  // Fotoğraf iki adresten de açılır (/uploads ve vercel.json'un işleve yönlendirdiği /api/uploads).
  const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  await appDb.run('INSERT INTO card_photos (filename, mime, bytes) VALUES ($1, $2, $3)', ['1700000000000-0123456789abcdef.png', 'image/png', bytes]);
  for (const prefix of ['/uploads', '/api/uploads']) {
    const res = await fetch(`${base}${prefix}/1700000000000-0123456789abcdef.png`);
    assert.equal(res.status, 200, prefix);
    assert.equal(res.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), bytes);
    assert.equal((await fetch(`${base}${prefix}/1700000000000-ffffffffffffffff.png`)).status, 404);
  }

  const join = await fetch(`${base}/api/waitlist`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'bir@b.co', city: 'İzmir', lang: 'tr', consent: true }) });
  assert.deepEqual(await join.json(), { ok: true });
  assert.equal((await fetch(`${base}/k/deneme-adresi-123`)).status, 200);
  assert.equal((await fetch(`${base}/api/olmayan`)).status, 404);
  // Sağlık ucu işlevde yok: yapılandırma hakkında bir şey söylemez.
  assert.equal((await fetch(`${base}/api/health`)).status, 404);

  // Tek veritabanı: bekleme listesi ve uygulama tabloları yan yana.
  const tables = (await lite.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'")).rows.map((r) => r.table_name);
  for (const name of ['waitlist', 'waitlist_hits', 'users', 'cards', 'card_photos', 'rate_hits']) assert.ok(tables.includes(name), name);
  await lite.close();
});

test('vercel: api/index.js ortamdaki APP_ENABLED değerine göre açılır', async () => {
  // Gerçek dosya içe aktarılır; istekler veritabanına hiç dokunmayan uçlara gider (çerez yok).
  delete process.env.APP_ENABLED;
  const off = (await import('../../api/index.js?kapali')).default;
  const offBase = await listen(off);
  assert.equal((await fetch(`${offBase}/api/auth/me`)).status, 404);
  assert.equal((await fetch(`${offBase}/api/desk`)).status, 404);
  assert.equal((await fetch(`${offBase}/api/waitlist`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'a@b.co', city: 'İzmir', consent: true }) })).status, 503);

  process.env.APP_ENABLED = '1';
  try {
    const on = (await import('../../api/index.js?acik')).default;
    const onBase = await listen(on);
    const me = await fetch(`${onBase}/api/auth/me`);
    assert.equal(me.status, 200);
    assert.equal((await me.json()).authenticated, false);
    assert.equal((await fetch(`${onBase}/api/desk`)).status, 401);
    assert.equal((await fetch(`${onBase}/uploads/..%2F.env`)).status, 404);
  } finally {
    delete process.env.APP_ENABLED;
  }
});

/* -------------------- Bağlantı kaynağı -------------------- */

test('üretimde DATABASE_URL yoksa getDb açık bir hata verir, yerel PGlite açılmaz', async () => {
  assert.equal(process.env.NODE_ENV, 'production');
  assert.equal(process.env.DATABASE_URL, undefined);
  await assert.rejects(() => getDb().get('SELECT 1 AS x'), /DATABASE_URL/);
  // İkinci deneme de aynı açık hatayı verir (yarım kalmış bağlantı saklanmaz).
  await assert.rejects(() => getDb().ready(), /DATABASE_URL/);
});

test('işlem: hata fırlatan tx geri alınır, başarılı tx kalıcıdır; tarih ve sayılar JS türlerine çevrilir', async () => {
  const before = await count('SELECT COUNT(*)::int AS n FROM rate_hits');
  await assert.rejects(
    () =>
      db.tx(async (t) => {
        await t.run("INSERT INTO rate_hits (key) VALUES ('geri-alinacak')");
        assert.equal((await t.get("SELECT COUNT(*)::int AS n FROM rate_hits WHERE key = 'geri-alinacak'")).n, 1);
        throw new Error('vazgeç');
      }),
    /vazgeç/,
  );
  assert.equal(await count('SELECT COUNT(*)::int AS n FROM rate_hits'), before);

  const out = await db.tx(async (t) => {
    const res = await t.run("INSERT INTO rate_hits (key) VALUES ('kalici') RETURNING key, at");
    return res;
  });
  assert.equal(out.rowCount, 1);
  assert.match(out.rows[0].at, ISO_RE);
  assert.equal(await db.get("SELECT 1 AS x FROM rate_hits WHERE key = 'yok'"), undefined);
  assert.deepEqual(await db.all("SELECT key FROM rate_hits WHERE key = 'kalici'"), [{ key: 'kalici' }]);
  assert.equal(typeof (await userRow((await addUser('Tur')).id)).id, 'number');
  await db.run("DELETE FROM rate_hits WHERE key = 'kalici'");
});
