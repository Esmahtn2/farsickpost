// İnceleme bulgularının düzeltmeleri için denemeler: damga hız sınırı ve kod sızıntısı, yurt içi kapsamı,
// dinlenen gönderen, profil kaydı, defterde çıkış şehri, favori/bildirim sızıntısı, giriş zamanlaması.
// İşletim sisteminin geçici klasöründe açılan ayrı bir SQLite dosyasıyla çalışır; data/iris.sqlite'a dokunmaz.
// Çalıştır: node --test server/test/12-24-2026-review-fixes.test.js
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import nodeCrypto from 'node:crypto';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';

const ENV_KEYS = ['DB_PATH', 'UPLOADS_DIR', 'NODE_ENV', 'ADDRESS_KEY'];
const savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'iris-review-test-'));
process.env.DB_PATH = path.join(tmpDir, 'test.sqlite');
process.env.UPLOADS_DIR = path.join(tmpDir, 'uploads');
// Üretim modu: demo haberciler eklenmez, adres anahtarı zorunlu olur.
process.env.NODE_ENV = 'production';
process.env.ADDRESS_KEY = 'yalnizca-deneme-icin-adres-anahtari';

const { getDb } = await import('../db.js');
const { encryptAddress, hashPassword, hashToken } = await import('../crypto.js');
const { drawCardFor } = await import('../matching.js');
const { createAppRouter } = await import('../api.js');

const db = getDb();
const app = express();
app.use('/api', createAppRouter());
const server = await new Promise((resolve) => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s));
});
const BASE = `http://127.0.0.1:${server.address().port}`;

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  db.close();
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  rmSync(tmpDir, { recursive: true, force: true });
});

/* -------------------- Yardımcılar -------------------- */

let seq = 0;

const addressOf = (name) => ({
  recipientName: `${name} Soyad`,
  line1: `${name} Sokağı No: 12`,
  line2: '',
  postalCode: '35000',
  city: 'İzmir',
  country: 'Türkiye',
});

const userRow = (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id);

/** Kullanıcıyı ve oturumunu doğrudan tabloya yazar; token çerez değeridir. */
function addUser(name, opts = {}) {
  seq += 1;
  const {
    city = 'İzmir',
    country = 'TR',
    status = 'active',
    scope = 'any',
    salonPublic = 1,
    password = null,
  } = opts;
  const res = db
    .prepare(
      `INSERT INTO users (email, password_hash, handle, display_name, city, country, status, match_scope, salon_public)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      `${name.toLowerCase()}-${seq}@deneme.invalid`,
      password ? hashPassword(password) : '',
      `${name.toLowerCase()}-${seq}`,
      name,
      city,
      country,
      status,
      scope,
      salonPublic,
    );
  const id = Number(res.lastInsertRowid);
  db.prepare('INSERT INTO addresses (user_id, encrypted_payload) VALUES (?, ?)').run(
    id,
    encryptAddress(addressOf(name)),
  );
  const token = `deneme-oturum-${seq}-${nodeCrypto.randomBytes(8).toString('hex')}`;
  db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, datetime('now', '+1 day'))").run(
    hashToken(token),
    id,
  );
  return { ...userRow(id), token };
}

let codeSeq = 0;
function addCard(sender, recipient, { status = 'traveling', originCity = '', originCountry = '' } = {}) {
  codeSeq += 1;
  const code = `IRIS-98-R${String(codeSeq).padStart(4, '0')}`;
  const res = db
    .prepare(
      `INSERT INTO cards (code, sender_id, recipient_id, status, origin_city, origin_country, posted_at, stamped_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'), CASE WHEN ? = 'stamped' THEN datetime('now') ELSE NULL END)`,
    )
    .run(code, sender.id, recipient.id, status, originCity, originCountry, status);
  return db.prepare('SELECT * FROM cards WHERE id = ?').get(Number(res.lastInsertRowid));
}

async function call(user, method, url, body) {
  const headers = {};
  if (user) headers.Cookie = `iris_session=${user.token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE}/api${url}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}

/** Diğer denemelerin kullanıcıları çekilişe karışmasın diye herkesi dinlenmeye alır. */
const restEveryone = () => db.prepare("UPDATE users SET status = 'resting'").run();

const uploadedFiles = () => {
  try {
    return readdirSync(process.env.UPLOADS_DIR);
  } catch {
    return [];
  }
};

const profileBody = (extra = {}) => ({
  displayName: 'Yeni Ad',
  city: 'İzmir',
  country: 'TR',
  address: { recipientName: 'Yeni Ad Soyad', line1: 'Deneme Sokağı No: 3' },
  ...extra,
});

/* -------------------- 1. Damga: kod sızıntısı ve hız sınırı -------------------- */

test('damga: var olan ama başkasına ait kod ile hiç olmayan kod aynı yanıtı verir', async () => {
  const sender = addUser('Gonderen');
  const recipient = addUser('Alici');
  const stranger = addUser('Yabanci');
  const card = addCard(sender, recipient);

  const foreign = await call(stranger, 'POST', '/cards/stamp', { code: card.code });
  const missing = await call(stranger, 'POST', '/cards/stamp', { code: 'IRIS-98-ZZZZZ' });
  assert.equal(foreign.status, 404);
  assert.deepEqual(foreign.data, { error: 'not_found' });
  assert.equal(missing.status, foreign.status);
  assert.deepEqual(missing.data, foreign.data);

  // Gönderenin kendi kartı için yanıt değişmedi.
  const own = await call(sender, 'POST', '/cards/stamp', { code: card.code });
  assert.equal(own.status, 403);
  assert.equal(own.data.error, 'own_card');
});

test('damga: kod, fotoğraf diske yazılmadan önce doğrulanır', async () => {
  const stranger = addUser('Yabanci');
  const before = uploadedFiles().length;
  // 1x1 PNG
  const png =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const withPhoto = await call(stranger, 'POST', '/cards/stamp', { code: 'IRIS-98-YYYYY', photoDataUrl: png });
  assert.equal(withPhoto.data.error, 'not_found');
  // Bozuk fotoğrafla da önce kod reddedilir: fotoğrafa hiç bakılmaz.
  const badPhoto = await call(stranger, 'POST', '/cards/stamp', {
    code: 'IRIS-98-YYYYY',
    photoDataUrl: 'data:image/png;base64,AAAA',
  });
  assert.equal(badPhoto.status, 404);
  assert.equal(badPhoto.data.error, 'not_found');
  assert.equal(uploadedFiles().length, before);
});

test('damga: 15 dakikada 8 başarısız denemeden sonra 429; başarılı damga sayılmaz, sınır üyeye özeldir', async () => {
  const sender = addUser('Gonderen');
  const guesser = addUser('Deneyen');
  const recipient = addUser('Alici');

  // Başarılı damgalar sayılmaz.
  for (let i = 0; i < 9; i += 1) {
    const card = addCard(sender, recipient);
    const ok = await call(recipient, 'POST', '/cards/stamp', { code: card.code });
    assert.equal(ok.status, 200, `başarılı damga ${i + 1}`);
  }

  for (let i = 0; i < 8; i += 1) {
    const miss = await call(guesser, 'POST', '/cards/stamp', { code: `IRIS-98-X${String(i).padStart(4, '0')}` });
    assert.equal(miss.status, 404, `deneme ${i + 1}`);
  }
  const blocked = await call(guesser, 'POST', '/cards/stamp', { code: 'IRIS-98-X9999' });
  assert.equal(blocked.status, 429);
  assert.deepEqual(blocked.data, { error: 'rate_limited' });

  // Sınırı aşan üye, kendisine gelen gerçek kartı da o sürede damgalayamaz; kart yolda kalır.
  const mine = addCard(sender, guesser);
  assert.equal((await call(guesser, 'POST', '/cards/stamp', { code: mine.code })).status, 429);
  assert.equal(db.prepare('SELECT status FROM cards WHERE id = ?').get(mine.id).status, 'traveling');

  // Başka üye etkilenmez.
  const other = addCard(sender, recipient);
  assert.equal((await call(recipient, 'POST', '/cards/stamp', { code: other.code })).status, 200);
});

/* -------------------- 2. Yurt içi kapsamı iki yönlü -------------------- */

test('çekiliş: yalnızca yurt içi isteyen alıcı başka ülkeden gönderene çıkmaz', () => {
  restEveryone();
  const domestic = addUser('Yerli', { city: 'Berlin', country: 'DE', scope: 'domestic' });
  const abroad = addUser('Disarida', { city: 'İzmir', country: 'TR' });
  assert.deepEqual(drawCardFor(db, abroad), { error: 'no_recipients' });

  const neighbour = addUser('Komsu', { city: 'Hamburg', country: 'DE' });
  db.prepare("UPDATE users SET status = 'resting' WHERE id = ?").run(abroad.id);
  const drawn = drawCardFor(db, neighbour);
  assert.equal(drawn.card.recipient.handle, domestic.handle);
});

/* -------------------- 3. Dinlenen gönderen -------------------- */

test('çekiliş: dinlenen üye kart çekemez (409 resting)', async () => {
  restEveryone();
  addUser('Aktif');
  const resting = addUser('Dinlenen', { status: 'resting' });
  assert.deepEqual(drawCardFor(db, userRow(resting.id)), { error: 'resting' });

  const res = await call(resting, 'POST', '/cards/draw');
  assert.equal(res.status, 409);
  assert.deepEqual(res.data, { error: 'resting' });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cards WHERE sender_id = ?').get(resting.id).n, 0);
});

/* -------------------- 4. Profil kaydı gönderilmeyen alanı sıfırlamaz -------------------- */

test('profil: gövdede olmayan durum, kapsam ve duvar gizliliği olduğu gibi kalır', async () => {
  const member = addUser('Uye', { status: 'resting', scope: 'domestic', salonPublic: 0 });
  const res = await call(member, 'PUT', '/profile', profileBody());
  assert.equal(res.status, 200);
  const row = userRow(member.id);
  assert.equal(row.display_name, 'Yeni Ad');
  assert.equal(row.status, 'resting');
  assert.equal(row.match_scope, 'domestic');
  assert.equal(row.salon_public, 0);

  // Gönderilen değerler eskisi gibi uygulanır.
  const explicit = await call(member, 'PUT', '/profile', profileBody({ status: 'active', matchScope: 'any', salonPublic: true }));
  assert.equal(explicit.status, 200);
  const after = userRow(member.id);
  assert.equal(after.status, 'active');
  assert.equal(after.match_scope, 'any');
  assert.equal(after.salon_public, 1);

  const back = await call(member, 'PUT', '/profile', profileBody({ status: 'resting', matchScope: 'domestic', salonPublic: false }));
  assert.equal(back.status, 200);
  const last = userRow(member.id);
  assert.equal(last.status, 'resting');
  assert.equal(last.match_scope, 'domestic');
  assert.equal(last.salon_public, 0);
});

/* -------------------- 5. Defter: kartın çıkış şehri -------------------- */

test('defter: çıkış yeri ve mesafe kartın yola çıktığı şehirden hesaplanır', async () => {
  const sender = addUser('Gezgin', { city: 'İzmir', country: 'TR' });
  const recipient = addUser('Evde', { city: 'İzmir', country: 'TR' });
  const fromBerlin = addCard(sender, recipient, { status: 'stamped', originCity: 'Berlin', originCountry: 'DE' });
  const noOrigin = addCard(sender, recipient, { status: 'stamped' });

  const sentLedger = (await call(sender, 'GET', '/ledger')).data.sent;
  const sentBerlin = sentLedger.find((c) => c.id === fromBerlin.id);
  assert.ok(sentBerlin.distanceKm > 1000, `Berlin'den İzmir'e mesafe: ${sentBerlin.distanceKm}`);
  // Çıkış yeri boş eski kartta üyenin kendi şehri kullanılır.
  assert.ok(sentLedger.find((c) => c.id === noOrigin.id).distanceKm < 50);

  const receivedLedger = (await call(recipient, 'GET', '/ledger')).data.received;
  const gotBerlin = receivedLedger.find((c) => c.id === fromBerlin.id);
  assert.equal(gotBerlin.peerCity, 'Berlin');
  assert.equal(gotBerlin.peerCountry, 'DE');
  assert.ok(gotBerlin.distanceKm > 1000);
  const gotHome = receivedLedger.find((c) => c.id === noOrigin.id);
  assert.equal(gotHome.peerCity, 'İzmir');
  assert.equal(gotHome.peerCountry, 'TR');
});

/* -------------------- 6. Favori ve bildirim: kartın varlığı sızmaz -------------------- */

test('favori: görülemeyen kart ile olmayan kart aynı 404 yanıtını verir; sergi kuralı alıcının duvarıdır', async () => {
  const publicSender = addUser('AcikGonderen', { salonPublic: 1 });
  const privateRecipient = addUser('GizliAlici', { salonPublic: 0 });
  const publicRecipient = addUser('AcikAlici', { salonPublic: 1 });
  const stranger = addUser('Yabanci');
  const hidden = addCard(publicSender, privateRecipient, { status: 'stamped' });
  const shown = addCard(publicSender, publicRecipient, { status: 'stamped' });
  const onRoad = addCard(publicSender, publicRecipient);

  const missing = await call(stranger, 'POST', '/cards/999999/favorite');
  assert.equal(missing.status, 404);
  assert.deepEqual(missing.data, { error: 'not_found' });
  for (const card of [hidden, onRoad]) {
    const res = await call(stranger, 'POST', `/cards/${card.id}/favorite`);
    assert.equal(res.status, 404);
    assert.deepEqual(res.data, missing.data);
  }

  // Sergide görünen kart favorilenir; gönderen ve alıcı kendi kartını her zaman favoriler.
  assert.deepEqual((await call(stranger, 'POST', `/cards/${shown.id}/favorite`)).data, { ok: true, isFavorite: true });
  assert.equal((await call(publicSender, 'POST', `/cards/${hidden.id}/favorite`)).status, 200);
  assert.equal((await call(privateRecipient, 'POST', `/cards/${hidden.id}/favorite`)).status, 200);
});

test('bildirim: görülemeyen kart ile olmayan kart aynı 404 yanıtını verir', async () => {
  const publicSender = addUser('AcikGonderen', { salonPublic: 1 });
  const privateRecipient = addUser('GizliAlici', { salonPublic: 0 });
  const publicRecipient = addUser('AcikAlici', { salonPublic: 1 });
  const stranger = addUser('Yabanci');
  const hidden = addCard(publicSender, privateRecipient, { status: 'stamped' });
  const shown = addCard(publicSender, publicRecipient, { status: 'stamped' });
  const onRoad = addCard(publicSender, publicRecipient);

  const missing = await call(stranger, 'POST', '/reports', { cardId: 999999, reason: 'spam' });
  assert.equal(missing.status, 404);
  assert.deepEqual(missing.data, { error: 'not_found' });
  for (const card of [hidden, onRoad]) {
    const res = await call(stranger, 'POST', '/reports', { cardId: card.id, reason: 'spam' });
    assert.equal(res.status, 404);
    assert.deepEqual(res.data, missing.data);
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM card_reports WHERE reporter_id = ?').get(stranger.id).n, 0);

  assert.equal((await call(stranger, 'POST', '/reports', { cardId: shown.id, reason: 'spam' })).status, 201);
  // Kartın tarafları kartı her durumda bildirebilir.
  assert.equal((await call(privateRecipient, 'POST', '/reports', { cardId: hidden.id, reason: 'other' })).status, 201);
  assert.equal((await call(publicSender, 'POST', '/reports', { cardId: onRoad.id, reason: 'other' })).status, 201);
});

/* -------------------- 8. Giriş zamanlaması -------------------- */

test('giriş: bilinmeyen e-postada da bir scrypt doğrulaması çalışır', async (t) => {
  const member = addUser('Girisci', { password: 'dogru-sifre-123' });
  const spy = t.mock.method(nodeCrypto, 'scryptSync');
  const login = (email, password) => call(null, 'POST', '/auth/login', { email, password });

  const wrong = await login(member.email, 'yanlis-sifre-123');
  assert.equal(wrong.status, 401);
  const knownCalls = spy.mock.callCount();
  assert.equal(knownCalls, 1);

  const unknown = await login('hic-yok@deneme.invalid', 'yanlis-sifre-123');
  assert.equal(unknown.status, 401);
  assert.deepEqual(unknown.data, wrong.data);
  assert.equal(spy.mock.callCount() - knownCalls, 1);

  // Doğru şifre hâlâ giriş yapar.
  const ok = await login(member.email, 'dogru-sifre-123');
  assert.equal(ok.status, 200);
});
