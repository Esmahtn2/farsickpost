// "Postaladım" adımı: 20 günlük postalama süresi, postalandıktan sonra 60 günlük yol süresi,
// alıcıya kredi, iki gönderilmemiş kart kuralı ve alıcıya yalnızca sayı gösterilmesi.
// İşletim sisteminin geçici klasöründe açılan ayrı bir SQLite dosyasıyla çalışır; data/iris.sqlite'a dokunmaz.
// Çalıştır: node --test server/test/12-24-2026-posted.test.js
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import express from 'express';

const ENV_KEYS = ['DB_PATH', 'UPLOADS_DIR', 'NODE_ENV', 'ADDRESS_KEY'];
const savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'iris-posted-test-'));
process.env.DB_PATH = path.join(tmpDir, 'test.sqlite');
process.env.UPLOADS_DIR = path.join(tmpDir, 'uploads');
// Üretim modu: demo haberciler eklenmez, adres anahtarı zorunlu olur.
process.env.NODE_ENV = 'production';
process.env.ADDRESS_KEY = 'yalnizca-deneme-icin-adres-anahtari';

// Geçiş denemesi için: getDb çağrılmadan önce posted_at sütunu OLMAYAN eski biçimli bir cards tablosu
// ve içinde iki eski kart hazırlanır. (Yabancı anahtar denetimi kapalı: users tablosu henüz yok.)
{
  const old = new DatabaseSync(process.env.DB_PATH, { enableForeignKeyConstraints: false });
  old.exec(`
    CREATE TABLE cards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'traveling' CHECK (status IN ('traveling', 'stamped', 'expired')),
      origin_city TEXT NOT NULL DEFAULT '',
      origin_country TEXT NOT NULL DEFAULT '',
      theme_slug TEXT NOT NULL DEFAULT '',
      prompt_tr TEXT NOT NULL DEFAULT '',
      prompt_en TEXT NOT NULL DEFAULT '',
      thank_you_note TEXT NOT NULL DEFAULT '',
      photo_path TEXT,
      sent_at TEXT NOT NULL DEFAULT (datetime('now')),
      stamped_at TEXT,
      expired_at TEXT
    );
    INSERT INTO cards (code, sender_id, recipient_id, status, sent_at)
    VALUES ('IRIS-98-ESKI1', 9001, 9002, 'traveling', '2026-11-20 08:30:00'),
           ('IRIS-98-ESKI2', 9002, 9001, 'expired', '2026-06-01 10:00:00');
  `);
  old.close();
}

const { getDb } = await import('../db.js');
const { encryptAddress, hashToken } = await import('../crypto.js');
const {
  EXPIRY_DAYS,
  POST_DAYS,
  drawCardFor,
  markCardPosted,
  reconcileExpired,
  slotLimitFor,
  slotLimitForSender,
  stampCardFor,
} = await import('../matching.js');
const { createAppRouter } = await import('../api.js');

const db = getDb();
// Geçişten hemen sonraki durum; sonraki denemeler tabloyu boşaltmadan önce alınır.
const migratedCols = db.prepare('PRAGMA table_info(cards)').all().map((c) => c.name);
const migratedRows = db.prepare('SELECT code, sent_at, posted_at FROM cards ORDER BY id').all();

const app = express();
app.use('/api', createAppRouter());
const server = await new Promise((resolve) => {
  const s = app.listen(0, () => resolve(s));
});
const base = `http://127.0.0.1:${server.address().port}`;

after(() => {
  server.close();
  db.close();
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  rmSync(tmpDir, { recursive: true, force: true });
});

beforeEach(() => {
  db.exec('PRAGMA foreign_keys = OFF; DELETE FROM cards; PRAGMA foreign_keys = ON;');
  db.exec('DELETE FROM sessions; DELETE FROM addresses; DELETE FROM users;');
});

/* -------------------- Yardımcılar -------------------- */

let seq = 0;

function addUser(name, { city = 'İzmir', status = 'active', credits = 0, isDemo = 0 } = {}) {
  seq += 1;
  const res = db
    .prepare(
      `INSERT INTO users (email, handle, display_name, city, country, status, receive_credits, is_demo)
       VALUES (?, ?, ?, ?, 'TR', ?, ?, ?)`,
    )
    .run(`${name.toLowerCase()}-${seq}@deneme.invalid`, `${name.toLowerCase()}-${seq}`, name, city, status, credits, isDemo);
  const id = Number(res.lastInsertRowid);
  db.prepare('INSERT INTO addresses (user_id, encrypted_payload) VALUES (?, ?)').run(
    id,
    encryptAddress({ recipientName: `${name} Soyad`, line1: 'Örnek Sok. 1', line2: '', postalCode: '35000', city, country: 'Türkiye' }),
  );
  return userRow(id);
}

const userRow = (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id);
const cardRow = (id) => db.prepare('SELECT * FROM cards WHERE id = ?').get(id);
const credits = (user) => userRow(user.id).receive_credits;

let codeSeq = 0;
/**
 * Kartı doğrudan tabloya yazar. drawnDaysAgo: kaç gün önce çekildi.
 * postedDaysAgo: kaç gün önce postalandı (null ise hiç işaretlenmedi). stampedDaysAgo yalnızca damgalı kartta.
 */
function addCard(sender, recipient, { status = 'traveling', drawnDaysAgo = 0, postedDaysAgo = null, stampedDaysAgo = 0 } = {}) {
  codeSeq += 1;
  const res = db
    .prepare(
      `INSERT INTO cards (code, sender_id, recipient_id, status, sent_at, posted_at, stamped_at)
       VALUES (?, ?, ?, ?, datetime('now', '-' || ? || ' days'),
               CASE WHEN ? IS NULL THEN NULL ELSE datetime('now', '-' || ? || ' days') END,
               CASE WHEN ? = 'stamped' THEN datetime('now', '-' || ? || ' days') ELSE NULL END)`,
    )
    .run(
      `IRIS-97-P${String(codeSeq).padStart(4, '0')}`,
      sender.id,
      recipient.id,
      status,
      drawnDaysAgo,
      postedDaysAgo,
      postedDaysAgo,
      status,
      stampedDaysAgo,
    );
  return cardRow(Number(res.lastInsertRowid));
}

/** Üye için oturum açar ve o üye adına istek atan bir işlev döndürür. */
function sessionFor(user) {
  const token = `deneme-oturumu-${user.id}-${(seq += 1)}`;
  db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, datetime('now', '+1 day'))").run(
    hashToken(token),
    user.id,
  );
  return async (method, url) => {
    const res = await fetch(`${base}${url}`, { method, headers: { Cookie: `iris_session=${token}` } });
    const text = await res.text();
    return { status: res.status, text, data: text ? JSON.parse(text) : null };
  };
}

/* -------------------- Geçiş -------------------- */

test('geçiş: posted_at sütunu eklenir ve eski kartlarda sent_at ile doldurulur', () => {
  assert.ok(migratedCols.includes('posted_at'));
  assert.equal(migratedRows.length, 2);
  assert.deepEqual(
    migratedRows.map((r) => ({ ...r })),
    [
      { code: 'IRIS-98-ESKI1', sent_at: '2026-11-20 08:30:00', posted_at: '2026-11-20 08:30:00' },
      { code: 'IRIS-98-ESKI2', sent_at: '2026-06-01 10:00:00', posted_at: '2026-06-01 10:00:00' },
    ],
  );
});

/* -------------------- markCardPosted -------------------- */

test('postaladım: çekilen kart postalanmamış doğar; yalnızca gönderen, yalnızca bir kez işaretler', () => {
  const sender = addUser('Gonderen');
  const recipient = addUser('Alici');
  const stranger = addUser('Yabanci', { status: 'resting' });
  const { card } = drawCardFor(db, sender);
  assert.equal(card.postedAt, null);
  assert.equal(card.postByDaysLeft, POST_DAYS);
  assert.equal(cardRow(card.id).status, 'traveling');
  assert.equal(cardRow(card.id).posted_at, null);

  // Alıcı ya da üçüncü kişi işaretleyemez; kartın var olduğu da söylenmez.
  assert.deepEqual(markCardPosted(db, recipient, card.id), { error: 'not_found' });
  assert.deepEqual(markCardPosted(db, stranger, card.id), { error: 'not_found' });
  assert.deepEqual(markCardPosted(db, sender, 999999), { error: 'not_found' });
  assert.deepEqual(markCardPosted(db, sender, 'abc'), { error: 'not_found' });
  assert.equal(cardRow(card.id).posted_at, null);

  const result = markCardPosted(db, sender, card.id);
  assert.equal(result.posted.id, card.id);
  assert.ok(result.posted.postedAt);
  assert.equal(cardRow(card.id).posted_at, result.posted.postedAt);
  assert.equal(cardRow(card.id).status, 'traveling');

  // İkinci işaret zamanı değiştirmez.
  db.prepare("UPDATE cards SET posted_at = datetime('now', '-2 days') WHERE id = ?").run(card.id);
  const firstMark = cardRow(card.id).posted_at;
  assert.deepEqual(markCardPosted(db, sender, card.id), { error: 'already_posted' });
  assert.equal(cardRow(card.id).posted_at, firstMark);
});

test('postaladım: damgalanmış ya da süresi dolmuş kart işaretlenemez', () => {
  const sender = addUser('Gonderen');
  const stamped = addCard(sender, addUser('Bir'), { status: 'stamped', postedDaysAgo: 3 });
  const unsent = addCard(sender, addUser('Iki'), { drawnDaysAgo: POST_DAYS + 1 });
  assert.deepEqual(markCardPosted(db, sender, stamped.id), { error: 'not_traveling' });
  // Çağrı süreyi kendisi işler: 20 günü geçen kart önce iptal olur.
  assert.deepEqual(markCardPosted(db, sender, unsent.id), { error: 'not_traveling' });
  assert.equal(cardRow(unsent.id).status, 'expired');
  assert.equal(cardRow(unsent.id).posted_at, null);
});

/* -------------------- Süreler -------------------- */

test('süre: postalanmayan kart 20. günde iptal olur, slot açılır, alıcı tam bir kredi alır', () => {
  const sender = addUser('Gonderen'); // hiç damgası yok: 1 slot
  const waiting = addUser('Bekleyen', { credits: 2 });
  const early = addUser('Erken');
  const due = addCard(sender, waiting, { drawnDaysAgo: POST_DAYS });
  const fresh = addCard(addUser('Baska'), early, { drawnDaysAgo: POST_DAYS - 1 });

  reconcileExpired(db);
  reconcileExpired(db);
  assert.equal(cardRow(due.id).status, 'expired');
  assert.ok(cardRow(due.id).expired_at);
  assert.equal(cardRow(due.id).posted_at, null);
  assert.equal(credits(waiting), 3);
  assert.equal(cardRow(fresh.id).status, 'traveling');
  assert.equal(credits(early), 0);

  // Gönderenin tek slotu boşaldı: yeni kart çekebilir. Çekim de süreyi yeniden işler; kredi yine artmaz.
  db.prepare("UPDATE users SET status = 'resting' WHERE id IN (?, ?)").run(early.id, fresh.sender_id);
  const next = addUser('Siradaki');
  const drawn = drawCardFor(db, sender);
  assert.equal(cardRow(drawn.card.id).recipient_id, next.id);
  assert.equal(credits(waiting), 3);
});

test('süre: iptal olan kartın alıcısı sıradaki çekimde öne geçer', () => {
  const lazy = addUser('Unutan');
  const waiting = addUser('Bekleyen');
  // Kredisiz ama daha yeni görülmüş adaylar: kredi olmasa Bekleyen ilk dörde giremezdi.
  for (const name of ['Bir', 'Iki', 'Uc', 'Dort', 'Bes']) addUser(name);
  db.prepare("UPDATE users SET last_seen_at = datetime('now', '-30 days') WHERE id = ?").run(waiting.id);
  addCard(lazy, waiting, { drawnDaysAgo: POST_DAYS + 2 });

  reconcileExpired(db);
  assert.equal(credits(waiting), 1);
  db.prepare("UPDATE users SET status = 'resting' WHERE id = ?").run(lazy.id);

  // Kredili tek aday olduğu için ilk dörtlük havuzun başındadır; 40 çekimde en az bir kez çıkmalı.
  const writer = addUser('Yazan');
  let reached = false;
  for (let i = 0; i < 40 && !reached; i++) {
    const { card } = drawCardFor(db, writer);
    reached = cardRow(card.id).recipient_id === waiting.id;
    if (!reached) db.prepare('DELETE FROM cards WHERE id = ?').run(card.id);
  }
  assert.ok(reached, 'kredisi artan alıcı çekilmeli');
  assert.equal(credits(waiting), 0);
});

test('süre: postalanan kart 20. günde düşmez; postalandıktan 60 gün sonra düşer ve alıcı tam bir kredi alır', () => {
  const sender = addUser('Gonderen');
  const a = addUser('Bir');
  const b = addUser('Iki');
  const c = addUser('Uc');
  const d = addUser('Dort');
  // 25 gün önce çekildi, 24 gün önce postalandı: 20 gün kuralı işlemez.
  const posted = addCard(sender, a, { drawnDaysAgo: POST_DAYS + 5, postedDaysAgo: POST_DAYS + 4 });
  // 75 gün önce çekildi ama 59 gün önce postalandı: süre postalanma gününden sayılır.
  const almost = addCard(sender, b, { drawnDaysAgo: EXPIRY_DAYS + 15, postedDaysAgo: EXPIRY_DAYS - 1 });
  const lostEdge = addCard(sender, c, { drawnDaysAgo: EXPIRY_DAYS + 15, postedDaysAgo: EXPIRY_DAYS });
  const lost = addCard(sender, d, { drawnDaysAgo: EXPIRY_DAYS + 20, postedDaysAgo: EXPIRY_DAYS + 10 });

  reconcileExpired(db);
  reconcileExpired(db);
  assert.equal(cardRow(posted.id).status, 'traveling');
  assert.equal(cardRow(almost.id).status, 'traveling');
  assert.equal(cardRow(lostEdge.id).status, 'expired');
  assert.equal(cardRow(lost.id).status, 'expired');
  assert.ok(cardRow(lost.id).posted_at);
  assert.deepEqual([a, b, c, d].map(credits), [0, 0, 1, 1]);
});

test('süre: demo alıcıya kredi yazılmaz', () => {
  const sender = addUser('Gonderen');
  const demo = addUser('Demo', { isDemo: 1, credits: 2 });
  const card = addCard(sender, demo, { drawnDaysAgo: POST_DAYS + 1 });
  reconcileExpired(db);
  assert.equal(cardRow(card.id).status, 'expired');
  assert.equal(credits(demo), 2);
});

/* -------------------- Damga -------------------- */

test('damga: işaretlenmemiş kart damgalanabilir ve posted_at dolar; işaretli kartın zamanı değişmez', () => {
  const sender = addUser('Gonderen');
  const first = addUser('Bir');
  const second = addUser('Iki');
  const unticked = addCard(sender, first, { drawnDaysAgo: 6 });
  const ticked = addCard(sender, second, { drawnDaysAgo: 6, postedDaysAgo: 5 });
  const tickedAt = ticked.posted_at;

  assert.ok(stampCardFor(db, first, { code: unticked.code }).stamped);
  assert.equal(cardRow(unticked.id).status, 'stamped');
  assert.ok(cardRow(unticked.id).posted_at);
  assert.equal(cardRow(unticked.id).posted_at, cardRow(unticked.id).stamped_at);

  assert.ok(stampCardFor(db, second, { code: ticked.code }).stamped);
  assert.equal(cardRow(ticked.id).posted_at, tickedAt);
  assert.equal(credits(sender), 2);
});

test('damga: postalanmadan iptal olan kart sonradan ulaşırsa yine damgalanır', () => {
  const sender = addUser('Gonderen');
  const recipient = addUser('Alici');
  const card = addCard(sender, recipient, { drawnDaysAgo: POST_DAYS + 10 });

  const result = stampCardFor(db, recipient, { code: card.code, note: 'geldi' });
  assert.ok(result.stamped);
  const row = cardRow(card.id);
  assert.equal(row.status, 'stamped');
  assert.ok(row.expired_at);
  assert.ok(row.posted_at);
  assert.equal(credits(sender), 1);
});

/* -------------------- İki gönderilmemiş kart kuralı -------------------- */

test('iki kart kuralı: son damgadan sonra 2 gönderilmemiş kartı olan üye 1 karta iner, sonraki damgayla açılır', () => {
  const sender = addUser('Gonderen');
  // 30 gün önce damgalanmış bir kart: olağan hak 3.
  addCard(sender, addUser('Eski', { status: 'resting' }), { status: 'stamped', drawnDaysAgo: 40, postedDaysAgo: 40, stampedDaysAgo: 30 });
  assert.equal(slotLimitForSender(db, sender.id), 3);

  // Bir gönderilmemiş kart hakkı düşürmez.
  addCard(sender, addUser('Bir', { status: 'resting' }), { drawnDaysAgo: POST_DAYS + 1 });
  reconcileExpired(db);
  assert.equal(slotLimitForSender(db, sender.id), 3);

  // Postalanıp kaybolan kart sayılmaz.
  addCard(sender, addUser('Kayip', { status: 'resting' }), { drawnDaysAgo: EXPIRY_DAYS + 5, postedDaysAgo: EXPIRY_DAYS + 4 });
  reconcileExpired(db);
  assert.equal(slotLimitForSender(db, sender.id), 3);

  // İkinci gönderilmemiş kart: hak 1.
  addCard(sender, addUser('Iki', { status: 'resting' }), { drawnDaysAgo: POST_DAYS + 3 });
  reconcileExpired(db);
  assert.equal(slotLimitForSender(db, sender.id), 1);
  assert.equal(slotLimitFor(1), 3, 'slotLimitFor değişmedi');

  addUser('X');
  addUser('Y');
  const first = drawCardFor(db, sender);
  assert.ok(first.card);
  assert.deepEqual(drawCardFor(db, sender), { error: 'slot_limit', traveling: 1, limit: 1 });

  // Yeni kartı damgalanınca eski gönderilmemiş kartlar geride kalır: olağan hak (2 damga: 3 slot).
  const recipient = userRow(cardRow(first.card.id).recipient_id);
  assert.ok(stampCardFor(db, recipient, { code: first.card.code }).stamped);
  // Damga zamanı iptal zamanlarından kesin sonra olsun (saniye çözünürlüğü).
  db.prepare("UPDATE cards SET stamped_at = datetime('now', '+5 seconds') WHERE id = ?").run(first.card.id);
  assert.equal(slotLimitForSender(db, sender.id), 3);
  assert.ok(drawCardFor(db, sender).card);
});

test('iki kart kuralı: eski gönderilmemiş kartlar, sonradan damga alan üyeyi kısıtlamaz; yenileri kısıtlar', () => {
  const sender = addUser('Gonderen');
  const resting = (name) => addUser(name, { status: 'resting' });
  // İki eski gönderilmemiş kart (40 gün önce iptal), ardından 10 gün önce damgalanan bir kart.
  for (const name of ['Bir', 'Iki']) {
    const card = addCard(sender, resting(name), { drawnDaysAgo: 60 });
    db.prepare("UPDATE cards SET status = 'expired', expired_at = datetime('now', '-40 days') WHERE id = ?").run(card.id);
  }
  addCard(sender, resting('Damgali'), { status: 'stamped', drawnDaysAgo: 20, postedDaysAgo: 19, stampedDaysAgo: 10 });
  assert.equal(slotLimitForSender(db, sender.id), 3);

  // Damgadan sonra iki yeni gönderilmemiş kart: yeniden 1.
  for (const name of ['Uc', 'Dort']) {
    const card = addCard(sender, resting(name), { drawnDaysAgo: 30 });
    db.prepare("UPDATE cards SET status = 'expired', expired_at = datetime('now', '-5 days') WHERE id = ?").run(card.id);
  }
  assert.equal(slotLimitForSender(db, sender.id), 1);
});

test('iki kart kuralı: hiç damgası olmayan üyede hak zaten 1, kural onu değiştirmez', () => {
  const sender = addUser('Gonderen');
  for (const name of ['Bir', 'Iki', 'Uc']) {
    addCard(sender, addUser(name, { status: 'resting' }), { drawnDaysAgo: POST_DAYS + 1 });
  }
  reconcileExpired(db);
  assert.equal(slotLimitForSender(db, sender.id), 1);
  addUser('Yeni');
  assert.ok(drawCardFor(db, sender).card);
});

/* -------------------- HTTP: masa ve işaretleme -------------------- */

test('http: gönderen masada süreyi görür, işaretler; alıcı yalnızca sayıyı görür', async () => {
  const sender = addUser('GizliGonderen', { city: 'Zonguldak' });
  const recipient = addUser('Alici');
  const asSender = sessionFor(sender);
  const asRecipient = sessionFor(recipient);

  const drawn = await asSender('POST', '/api/cards/draw');
  assert.equal(drawn.status, 201);
  const { id, code } = drawn.data.card;
  // Kart 3 gün önce çekilmiş olsun.
  db.prepare("UPDATE cards SET sent_at = datetime('now', '-3 days') WHERE id = ?").run(id);

  let desk = (await asSender('GET', '/api/desk')).data;
  assert.equal(desk.traveling.length, 1);
  assert.equal(desk.traveling[0].postedAt, null);
  assert.equal(desk.traveling[0].postByDaysLeft, POST_DAYS - 3);
  assert.deepEqual(desk.slots, { used: 1, limit: 1 });

  // Postalanmamış kart alıcıya sayılmaz.
  const leaks = (text) => [code, 'GizliGonderen', sender.handle, 'Zonguldak', sender.email].filter((s) => text.includes(s));
  let theirs = await asRecipient('GET', '/api/desk');
  assert.equal(theirs.data.stats.incomingTraveling, 0);
  assert.deepEqual(leaks(theirs.text), []);

  // Yalnızca gönderen işaretler.
  assert.equal((await fetch(`${base}/api/cards/${id}/posted`, { method: 'POST' })).status, 401);
  const wrong = await asRecipient('POST', `/api/cards/${id}/posted`);
  assert.equal(wrong.status, 404);
  assert.deepEqual(wrong.data, { error: 'not_found' });
  assert.equal((await asSender('POST', '/api/cards/999999/posted')).status, 404);
  assert.equal((await asSender('POST', '/api/cards/abc/posted')).status, 404);

  const ok = await asSender('POST', `/api/cards/${id}/posted`);
  assert.equal(ok.status, 200);
  assert.equal(ok.data.posted.id, id);
  assert.ok(ok.data.posted.postedAt);
  const again = await asSender('POST', `/api/cards/${id}/posted`);
  assert.equal(again.status, 409);
  assert.deepEqual(again.data, { error: 'already_posted' });

  desk = (await asSender('GET', '/api/desk')).data;
  assert.equal(desk.traveling[0].postedAt, ok.data.posted.postedAt);
  assert.equal(desk.traveling[0].postByDaysLeft, null);
  assert.equal(desk.traveling[0].daysElapsed, 0);
  assert.equal(desk.traveling[0].expiryDays, EXPIRY_DAYS);

  // Alıcı artık bir kartın yolda olduğunu bilir; kimden, nereden, hangi kodla geldiğini bilmez.
  theirs = await asRecipient('GET', '/api/desk');
  assert.equal(theirs.data.stats.incomingTraveling, 1);
  assert.deepEqual(theirs.data.traveling, []);
  for (const url of ['/api/desk', '/api/atlas', '/api/ledger', '/api/summary']) {
    const res = await asRecipient('GET', url);
    assert.equal(res.status, 200, url);
    assert.deepEqual(leaks(res.text), [], url);
  }

  // Damgalanmış kartı işaretleme: 409.
  db.prepare("UPDATE cards SET status = 'stamped', stamped_at = datetime('now') WHERE id = ?").run(id);
  const late = await asSender('POST', `/api/cards/${id}/posted`);
  assert.equal(late.status, 409);
});

test('http: iki gönderilmemiş kart kuralı masadaki hakla çekimdeki hakkı aynı gösterir', async () => {
  const sender = addUser('Gonderen');
  const resting = (name) => addUser(name, { status: 'resting' });
  addCard(sender, resting('Eski'), { status: 'stamped', drawnDaysAgo: 50, postedDaysAgo: 50, stampedDaysAgo: 40 });
  addCard(sender, resting('Bir'), { drawnDaysAgo: POST_DAYS + 1 });
  addCard(sender, resting('Iki'), { drawnDaysAgo: POST_DAYS + 2 });
  addUser('X');
  addUser('Y');
  const asSender = sessionFor(sender);

  assert.deepEqual((await asSender('GET', '/api/desk')).data.slots, { used: 0, limit: 1 });
  assert.equal((await asSender('POST', '/api/cards/draw')).status, 201);
  const full = await asSender('POST', '/api/cards/draw');
  assert.equal(full.status, 409);
  assert.deepEqual(full.data, { error: 'slot_limit', traveling: 1, limit: 1 });
  assert.deepEqual((await asSender('GET', '/api/desk')).data.slots, { used: 1, limit: 1 });
});
