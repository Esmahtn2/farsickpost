// server/matching.js için davranış sabitleme denemeleri.
// İşletim sisteminin geçici klasöründe açılan ayrı bir SQLite dosyasıyla çalışır; data/iris.sqlite'a dokunmaz.
// Çalıştır: node --test server/test/12-24-2026-matching.test.js
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ENV_KEYS = ['DB_PATH', 'UPLOADS_DIR', 'NODE_ENV', 'ADDRESS_KEY'];
const savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'iris-matching-test-'));
process.env.DB_PATH = path.join(tmpDir, 'test.sqlite');
process.env.UPLOADS_DIR = path.join(tmpDir, 'uploads');
// Üretim modu: demo haberciler eklenmez, adres anahtarı zorunlu olur.
process.env.NODE_ENV = 'production';
process.env.ADDRESS_KEY = 'yalnizca-deneme-icin-adres-anahtari';

const { getDb } = await import('../db.js');
const { encryptAddress } = await import('../crypto.js');
const {
  EXPIRY_DAYS,
  INACTIVE_DAYS,
  LATE_STAMP_DAYS,
  drawCardFor,
  isProfileReady,
  reconcileExpired,
  slotLimitFor,
  stampCardFor,
} = await import('../matching.js');

const db = getDb();

after(() => {
  db.close();
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  rmSync(tmpDir, { recursive: true, force: true });
});

beforeEach(() => {
  db.exec('DELETE FROM cards; DELETE FROM addresses; DELETE FROM users;');
});

/* -------------------- Yardımcılar -------------------- */

let seq = 0;

const addressOf = (name) => ({
  recipientName: `${name} Soyad`,
  line1: `${name} Sokağı No: 12`,
  line2: 'Daire 4',
  postalCode: '35000',
  city: 'İzmir',
  country: 'Türkiye',
});

function addUser(name, opts = {}) {
  seq += 1;
  const {
    displayName = name,
    city = 'İzmir',
    country = 'TR',
    status = 'active',
    scope = 'any',
    travelCity = '',
    travelCountry = '',
    credits = 0,
    isDemo = 0,
    seenDaysAgo = 0,
    address = true,
  } = opts;
  const res = db
    .prepare(
      `INSERT INTO users (email, handle, display_name, city, country, status, match_scope,
                          travel_city, travel_country, receive_credits, is_demo, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', '-' || ? || ' days'))`,
    )
    .run(
      `${name.toLowerCase()}-${seq}@deneme.invalid`,
      `${name.toLowerCase()}-${seq}`,
      displayName,
      city,
      country,
      status,
      scope,
      travelCity,
      travelCountry,
      credits,
      isDemo,
      seenDaysAgo,
    );
  const id = Number(res.lastInsertRowid);
  if (address) {
    db.prepare('INSERT INTO addresses (user_id, encrypted_payload) VALUES (?, ?)').run(
      id,
      encryptAddress(addressOf(name)),
    );
  }
  return userRow(id);
}

const userRow = (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id);
const cardRow = (id) => db.prepare('SELECT * FROM cards WHERE id = ?').get(id);
const cardByCode = (code) => db.prepare('SELECT * FROM cards WHERE code = ?').get(code);
const cardCount = () => db.prepare('SELECT COUNT(*) AS n FROM cards').get().n;

let codeSeq = 0;
function nextCode() {
  codeSeq += 1;
  return `IRIS-99-T${String(codeSeq).padStart(4, '0')}`;
}

/**
 * Kartı doğrudan tabloya yazar; ageDays kartın kaç gün önce yola çıktığıdır.
 * Kart çekildiği gün postalanmış sayılır (posted_at = sent_at); 60 günlük süre postalanma gününden işler.
 * Postalanmamış kartın 20 günlük kuralı 12-24-2026-posted.test.js içinde sınanır.
 */
function addCard(sender, recipient, { status = 'traveling', ageDays = 0, code = nextCode(), photoPath = null, photoBy = null } = {}) {
  const res = db
    .prepare(
      `INSERT INTO cards (code, sender_id, recipient_id, status, sent_at, posted_at, stamped_at, photo_path, photo_by)
       VALUES (?, ?, ?, ?, datetime('now', '-' || ? || ' days'), datetime('now', '-' || ? || ' days'),
               CASE WHEN ? = 'stamped' THEN datetime('now') ELSE NULL END, ?, ?)`,
    )
    .run(code, sender.id, recipient.id, status, ageDays, ageDays, status, photoPath, photoBy);
  return cardRow(Number(res.lastInsertRowid));
}

/**
 * Gönderene, daha önce damgalanmış bir gönderilmiş kart verir.
 * (Hiç kartı ulaşmamış üyenin aynı anda kaç kart çekebileceği başka bir işte değişiyor;
 *  birden çok yolda kart gereken denemeler bu yüzden deneyimli bir gönderenle kurulur.)
 */
function makeExperienced(sender) {
  const old = addUser('Eski', { status: 'resting' });
  addCard(sender, old, { status: 'stamped', ageDays: 20 });
  return old;
}

/* -------------------- slotLimitFor -------------------- */

test('slotLimitFor: ilk kartı ulaşmış üyede 3 slot, eşiklerde +1, en çok 8', () => {
  // slotLimitFor(0) bilerek sınanmıyor: yeni üyenin hakkı ayrı bir işte değişiyor.
  const expected = [
    [1, 3], [2, 3],
    [3, 4], [9, 4],
    [10, 5], [24, 5],
    [25, 6], [49, 6],
    [50, 7], [99, 7],
    [100, 8], [101, 8], [5000, 8],
  ];
  for (const [stamped, slots] of expected) {
    assert.equal(slotLimitFor(stamped), slots, `damgalanan ${stamped} kart için`);
  }
});

/* -------------------- isProfileReady -------------------- */

test('isProfileReady: ad, şehir, ülke ve kayıtlı adres ister', () => {
  assert.equal(isProfileReady(db, null), false);
  assert.equal(isProfileReady(db, undefined), false);
  assert.equal(isProfileReady(db, addUser('Tam')), true);
  assert.equal(isProfileReady(db, addUser('Adressiz', { address: false })), false);
  assert.equal(isProfileReady(db, addUser('Adsiz', { displayName: '' })), false);
  assert.equal(isProfileReady(db, addUser('Bosluk', { displayName: '   ' })), false);
  assert.equal(isProfileReady(db, addUser('Sehirsiz', { city: '' })), false);
  assert.equal(isProfileReady(db, addUser('Ulkesiz', { country: ' ' })), false);
});

/* -------------------- drawCardFor -------------------- */

test('çekim: profili eksik üyeye kart verilmez ve kart oluşmaz', () => {
  addUser('Alici');
  const noAddress = addUser('Adressiz', { address: false });
  const noName = addUser('Adsiz', { displayName: '' });
  const noCity = addUser('Sehirsiz', { city: '' });
  for (const sender of [noAddress, noName, noCity]) {
    assert.deepEqual(drawCardFor(db, sender), { error: 'profile_incomplete' });
  }
  assert.equal(cardCount(), 0);
});

test('çekim: gönderen kendini çekmez', () => {
  const sender = addUser('Tek', { credits: 5 });
  assert.deepEqual(drawCardFor(db, sender), { error: 'no_recipients' });
  assert.equal(cardCount(), 0);

  // Tek başka aday varken her çekim o adaya gider, gönderene asla.
  for (let i = 0; i < 15; i++) {
    db.exec('DELETE FROM cards');
    const other = addUser('Diger');
    const result = drawCardFor(db, sender);
    const row = cardRow(result.card.id);
    assert.equal(row.sender_id, sender.id);
    assert.notEqual(row.recipient_id, sender.id);
    assert.equal(row.recipient_id, other.id);
    db.prepare('DELETE FROM users WHERE id = ?').run(other.id);
  }
});

test('çekim: kart yolda olarak yazılır ve İris Kodu taşır', () => {
  const sender = addUser('Gonderen', { city: 'Ankara' });
  const recipient = addUser('Alici');
  const { card } = drawCardFor(db, sender);
  assert.match(card.code, /^IRIS-\d{2}-[2-9A-HJKMNP-Z]{5}$/);
  assert.equal(card.status, 'traveling');
  assert.equal(card.originCity, 'Ankara');
  assert.equal(card.originCountry, 'TR');
  const row = cardRow(card.id);
  assert.equal(row.code, card.code);
  assert.equal(row.status, 'traveling');
  assert.equal(row.recipient_id, recipient.id);
  assert.equal(row.stamped_at, null);
  assert.ok(card.prompt.tr && card.prompt.en);
});

test('çekim: alıcının adresi gönderene çözülmüş döner; e-posta dönmez, veritabanında düz metin yoktur', () => {
  const sender = addUser('Gonderen');
  const recipient = addUser('Alici');
  const result = drawCardFor(db, sender);
  assert.deepEqual(result.card.recipient.address, addressOf('Alici'));
  assert.equal(result.card.recipient.handle, recipient.handle);
  assert.equal(result.card.recipient.displayName, 'Alici');

  const json = JSON.stringify(result);
  assert.ok(!json.includes(recipient.email));
  assert.ok(!json.includes('@deneme.invalid'));
  assert.ok(!('id' in result.card.recipient));
  assert.ok(!('encrypted_payload' in result.card.recipient));

  const stored = db.prepare('SELECT encrypted_payload FROM addresses WHERE user_id = ?').get(recipient.id);
  assert.ok(!stored.encrypted_payload.includes('Sokağı'));
  assert.ok(!stored.encrypted_payload.includes('35000'));
});

test('çekim: aynı alıcı aynı gönderene ikinci kez çıkmaz', () => {
  const sender = addUser('Gonderen');
  makeExperienced(sender);
  const b = addUser('Bir');
  const c = addUser('Iki');

  const first = drawCardFor(db, sender);
  const second = drawCardFor(db, sender);
  const drawn = [cardRow(first.card.id).recipient_id, cardRow(second.card.id).recipient_id];
  assert.deepEqual([...drawn].sort(), [b.id, c.id].sort());
  assert.notEqual(first.card.code, second.card.code);

  // Kartlar ulaşıp slotlar boşalsa da, süresi dolsa da aynı kişiler bir daha çekilmez.
  db.prepare("UPDATE cards SET status = 'stamped', stamped_at = datetime('now') WHERE id = ?").run(first.card.id);
  db.prepare("UPDATE cards SET status = 'expired', expired_at = datetime('now') WHERE id = ?").run(second.card.id);
  assert.deepEqual(drawCardFor(db, sender), { error: 'no_recipients' });
  const pairs = db
    .prepare('SELECT recipient_id, COUNT(*) AS n FROM cards WHERE sender_id = ? GROUP BY recipient_id')
    .all(sender.id);
  for (const pair of pairs) assert.equal(pair.n, 1);
});

test('çekim: dinlenen, adresi olmayan ve yolculuk modundaki üyeler çekilmez', () => {
  const sender = addUser('Gonderen');
  addUser('Dinlenen', { status: 'resting', credits: 9 });
  addUser('Adressiz', { address: false, credits: 9 });
  addUser('Gezgin', { travelCity: 'Berlin', travelCountry: 'DE', credits: 9 });
  addUser('Adsiz', { displayName: '', credits: 9 });
  addUser('Sehirsiz', { city: '', credits: 9 });
  assert.deepEqual(drawCardFor(db, sender), { error: 'no_recipients' });
  assert.equal(cardCount(), 0);

  const eligible = addUser('Uygun');
  const result = drawCardFor(db, sender);
  assert.equal(cardRow(result.card.id).recipient_id, eligible.id);
});

test('çekim: 90 gündür görülmeyen üye çekimden önce dinlenmeye alınır ve çekilmez', () => {
  const sender = addUser('Gonderen');
  const sleepy = addUser('Uykucu', { seenDaysAgo: INACTIVE_DAYS + 1, credits: 9 });
  assert.deepEqual(drawCardFor(db, sender), { error: 'no_recipients' });
  assert.equal(userRow(sleepy.id).status, 'resting');
});

test('çekim: gönderene yolda kartı olan üye o sırada çekilmez', () => {
  const sender = addUser('Gonderen');
  const writer = addUser('Yazan');
  addCard(writer, sender, { status: 'traveling', ageDays: 3 });
  assert.deepEqual(drawCardFor(db, sender), { error: 'no_recipients' });

  // Kart damgalanınca aynı üye çekilebilir.
  db.exec("UPDATE cards SET status = 'stamped', stamped_at = datetime('now')");
  const result = drawCardFor(db, sender);
  assert.equal(cardRow(result.card.id).recipient_id, writer.id);
});

test('çekim: yurt içi tercihi olan gönderen yalnızca kendi ülkesinden alıcı çeker', () => {
  const sender = addUser('Gonderen', { scope: 'domestic', country: 'TR' });
  // Yabancı aday kredisiyle öne geçecek olsa bile seçilmez.
  addUser('Clara', { country: 'PT', city: 'Lisbon', credits: 9 });
  assert.deepEqual(drawCardFor(db, sender), { error: 'no_recipients' });

  const local = addUser('Yerli', { country: 'TR' });
  const result = drawCardFor(db, sender);
  assert.equal(cardRow(result.card.id).recipient_id, local.id);
  assert.equal(result.card.recipient.country, 'TR');
});

test('çekim: tercihi "her yer" olan gönderen yabancı alıcı çekebilir', () => {
  const sender = addUser('Gonderen', { scope: 'any', country: 'TR' });
  const clara = addUser('Clara', { country: 'PT', city: 'Lisbon' });
  const result = drawCardFor(db, sender);
  assert.equal(cardRow(result.card.id).recipient_id, clara.id);
});

test('çekim: yolculuk modundaki gönderende çıkış yeri ve yurt içi ölçütü geçici konumdur', () => {
  const sender = addUser('Gonderen', {
    scope: 'domestic',
    country: 'TR',
    city: 'İzmir',
    travelCity: 'Berlin',
    travelCountry: 'DE',
  });
  addUser('Yerli', { country: 'TR', credits: 9 });
  const german = addUser('Greta', { country: 'DE', city: 'Hamburg' });
  const result = drawCardFor(db, sender);
  assert.equal(cardRow(result.card.id).recipient_id, german.id);
  assert.equal(result.card.originCity, 'Berlin');
  assert.equal(result.card.originCountry, 'DE');
  assert.equal(cardRow(result.card.id).origin_city, 'Berlin');
});

test('çekim: seçilen alıcının alma kredisi bir azalır, sıfırın altına inmez', () => {
  const sender = addUser('Gonderen');
  const rich = addUser('Kredili', { credits: 2 });
  drawCardFor(db, sender);
  assert.equal(userRow(rich.id).receive_credits, 1);

  db.exec('DELETE FROM cards');
  db.prepare('UPDATE users SET receive_credits = 0 WHERE id = ?').run(rich.id);
  drawCardFor(db, sender);
  assert.equal(userRow(rich.id).receive_credits, 0);
});

test('çekim: slotlar doluyken yeni kart verilmez', () => {
  const sender = addUser('Gonderen');
  makeExperienced(sender); // 1 damgalanmış kart: 3 slot
  for (const name of ['Bir', 'Iki', 'Uc']) addCard(sender, addUser(name, { status: 'resting' }));
  addUser('Bekleyen');
  const before = cardCount();
  assert.deepEqual(drawCardFor(db, sender), { error: 'slot_limit', traveling: 3, limit: 3 });
  assert.equal(cardCount(), before);

  // Yoldaki kartlardan biri ulaşınca yer açılır.
  db.prepare("UPDATE cards SET status = 'stamped', stamped_at = datetime('now') WHERE id = (SELECT MIN(id) FROM cards WHERE status = 'traveling')").run();
  assert.ok(drawCardFor(db, sender).card);
});

test('çekim: süresi dolan kart slotu boşaltır', () => {
  const sender = addUser('Gonderen');
  makeExperienced(sender);
  for (const name of ['Bir', 'Iki', 'Uc']) {
    addCard(sender, addUser(name, { status: 'resting' }), { ageDays: EXPIRY_DAYS + 1 });
  }
  const waiting = addUser('Bekleyen');
  const result = drawCardFor(db, sender);
  assert.equal(cardRow(result.card.id).recipient_id, waiting.id);
  const expired = db.prepare("SELECT COUNT(*) AS n FROM cards WHERE status = 'expired'").get().n;
  assert.equal(expired, 3);
});

/* -------------------- stampCardFor -------------------- */

test('damga: biçimi bozuk kod reddedilir', () => {
  const me = addUser('Alici');
  for (const code of ['', null, undefined, 'IRIS', 'IRIS-26', 'IRIS-26-ABCD', 'IRIS-26-ABCDEF', 'XRIS-26-ABCDE', 'IRIS 26 ABCDE', "IRIS-26-AB'DE", 12345]) {
    assert.deepEqual(stampCardFor(db, me, { code }), { error: 'invalid_code' }, `kod: ${JSON.stringify(code)}`);
  }
});

test('damga: olmayan kod not_found döner', () => {
  const me = addUser('Alici');
  assert.deepEqual(stampCardFor(db, me, { code: 'IRIS-26-ZZZZZ' }), { error: 'not_found' });
});

test('damga: gönderen kendi kartını damgalayamaz', () => {
  const sender = addUser('Gonderen');
  const recipient = addUser('Alici');
  const card = addCard(sender, recipient);
  assert.deepEqual(stampCardFor(db, sender, { code: card.code }), { error: 'own_card' });
  assert.equal(cardRow(card.id).status, 'traveling');
  assert.equal(userRow(sender.id).receive_credits, 0);
});

test('damga: kodu bilen üçüncü kişi damgalayamaz', () => {
  const sender = addUser('Gonderen');
  const recipient = addUser('Alici');
  const stranger = addUser('Yabanci');
  const card = addCard(sender, recipient);
  assert.deepEqual(stampCardFor(db, stranger, { code: card.code, note: 'benim değil' }), { error: 'not_recipient' });
  const row = cardRow(card.id);
  assert.equal(row.status, 'traveling');
  assert.equal(row.thank_you_note, '');
  assert.equal(row.stamped_at, null);
  assert.equal(userRow(sender.id).receive_credits, 0);
});

test('damga: gerçek alıcı damgalar, gönderen +1 alma kredisi kazanır', () => {
  const sender = addUser('Gonderen', { city: 'Ankara', credits: 2 });
  const recipient = addUser('Alici', { credits: 4 });
  const card = addCard(sender, recipient, { ageDays: 5 });

  const result = stampCardFor(db, recipient, { code: card.code, note: '  Çok güzeldi, teşekkürler!  ' });
  assert.equal(result.error, undefined);
  assert.equal(result.stamped.id, card.id);
  assert.equal(result.stamped.code, card.code);
  assert.equal(result.stamped.senderName, 'Gonderen');
  assert.equal(result.stamped.senderCity, 'Ankara');
  assert.equal(result.stamped.thankYouNote, 'Çok güzeldi, teşekkürler!');
  assert.equal(result.stamped.photoUrl, null);

  const row = cardRow(card.id);
  assert.equal(row.status, 'stamped');
  assert.ok(row.stamped_at);
  assert.equal(row.thank_you_note, 'Çok güzeldi, teşekkürler!');
  assert.equal(userRow(sender.id).receive_credits, 3);
  assert.equal(userRow(recipient.id).receive_credits, 4);

  // Yanıtta gönderenin e-postası ya da adresi yoktur.
  const json = JSON.stringify(result);
  assert.ok(!json.includes('@deneme.invalid'));
  assert.ok(!json.includes('Sokağı'));
});

test('damga: kod küçük harfle ve boşlukla yazılsa da kabul edilir; not 600 karakterde kesilir', () => {
  const sender = addUser('Gonderen');
  const recipient = addUser('Alici');
  const card = addCard(sender, recipient, { code: 'IRIS-99-ABCDE' });
  const result = stampCardFor(db, recipient, { code: '  iris-99-abcde ', note: 'x'.repeat(900) });
  assert.equal(result.stamped.code, 'IRIS-99-ABCDE');
  assert.equal(result.stamped.thankYouNote.length, 600);
  assert.equal(cardRow(card.id).thank_you_note.length, 600);
});

test('damga: aynı kart ikinci kez damgalanamaz, kredi bir kez verilir', () => {
  const sender = addUser('Gonderen');
  const recipient = addUser('Alici');
  const card = addCard(sender, recipient);
  assert.ok(stampCardFor(db, recipient, { code: card.code, note: 'ilk not' }).stamped);
  assert.deepEqual(stampCardFor(db, recipient, { code: card.code, note: 'ikinci not' }), { error: 'already_stamped' });
  assert.equal(userRow(sender.id).receive_credits, 1);
  assert.equal(cardRow(card.id).thank_you_note, 'ilk not');
});

test('damga: alıcının fotoğrafı karta yazılır; gönderen eklediyse onunki kalır', () => {
  const sender = addUser('Gonderen');
  const recipient = addUser('Alici');

  const plain = addCard(sender, recipient);
  const first = stampCardFor(db, recipient, { code: plain.code, photoPath: 'alici.jpg' });
  assert.equal(first.stamped.photoUrl, '/uploads/alici.jpg');
  assert.equal(first.stamped.photoKept, false);
  assert.equal(cardRow(plain.id).photo_path, 'alici.jpg');
  assert.equal(cardRow(plain.id).photo_by, recipient.id);

  const other = addUser('Baska');
  const withPhoto = addCard(sender, other, { photoPath: 'gonderen.jpg', photoBy: sender.id });
  const second = stampCardFor(db, other, { code: withPhoto.code, photoPath: 'alici2.jpg' });
  assert.equal(second.stamped.photoUrl, '/uploads/gonderen.jpg');
  assert.equal(second.stamped.photoKept, true);
  assert.equal(cardRow(withPhoto.id).photo_path, 'gonderen.jpg');
  assert.equal(cardRow(withPhoto.id).photo_by, sender.id);
});

test('damga: çekilen kartın kodu yalnızca çekilen alıcıda çalışır (uçtan uca)', () => {
  const sender = addUser('Gonderen');
  const recipient = addUser('Alici');
  const { card } = drawCardFor(db, sender);
  const stranger = addUser('Yabanci');
  assert.deepEqual(stampCardFor(db, stranger, { code: card.code }), { error: 'not_recipient' });
  assert.deepEqual(stampCardFor(db, sender, { code: card.code }), { error: 'own_card' });
  assert.ok(stampCardFor(db, recipient, { code: card.code }).stamped);
  assert.equal(userRow(sender.id).receive_credits, 1);
  assert.equal(cardByCode(card.code).status, 'stamped');
});

/* -------------------- reconcileExpired: kart süresi -------------------- */

test('süre: postalanalı 60 günü aşan yoldaki kart süresi dolmuş olur, daha yenisi yolda kalır', () => {
  const sender = addUser('Gonderen');
  const old = addCard(sender, addUser('Bir'), { ageDays: EXPIRY_DAYS + 1 });
  const edge = addCard(sender, addUser('Iki'), { ageDays: EXPIRY_DAYS });
  const fresh = addCard(sender, addUser('Uc'), { ageDays: EXPIRY_DAYS - 1 });
  const done = addCard(sender, addUser('Dort'), { status: 'stamped', ageDays: 200 });

  reconcileExpired(db);
  assert.equal(cardRow(old.id).status, 'expired');
  assert.ok(cardRow(old.id).expired_at);
  assert.equal(cardRow(edge.id).status, 'expired');
  assert.equal(cardRow(fresh.id).status, 'traveling');
  assert.equal(cardRow(fresh.id).expired_at, null);
  assert.equal(cardRow(done.id).status, 'stamped');
});

test('süre: süresi dolan kart 365 güne kadar damgalanabilir ve gönderene kredi verir', () => {
  const sender = addUser('Gonderen');
  const recipient = addUser('Alici');
  const late = addCard(sender, recipient, { ageDays: EXPIRY_DAYS + 30 });
  const veryLate = addCard(sender, addUser('Gec'), { ageDays: LATE_STAMP_DAYS - 1 });
  const veryLateRecipient = userRow(veryLate.recipient_id);

  // Damgalama çağrısı süreyi kendisi işler: kart önce "expired" olur, sonra damgalanır.
  const result = stampCardFor(db, recipient, { code: late.code, note: 'geç geldi' });
  assert.ok(result.stamped);
  assert.equal(cardRow(late.id).status, 'stamped');
  assert.ok(cardRow(late.id).expired_at);
  assert.equal(userRow(sender.id).receive_credits, 1);

  assert.equal(cardRow(veryLate.id).status, 'expired');
  assert.ok(stampCardFor(db, veryLateRecipient, { code: veryLate.code }).stamped);
  assert.equal(userRow(sender.id).receive_credits, 2);
});

test('süre: 365 günü aşan kart damgalanamaz', () => {
  const sender = addUser('Gonderen');
  const recipient = addUser('Alici');
  const ancient = addCard(sender, recipient, { ageDays: LATE_STAMP_DAYS + 1 });
  assert.deepEqual(stampCardFor(db, recipient, { code: ancient.code }), { error: 'too_late' });
  assert.equal(cardRow(ancient.id).status, 'expired');
  assert.equal(userRow(sender.id).receive_credits, 0);
});

/* -------------------- reconcileExpired: hareketsiz hesap -------------------- */

test('hareketsizlik: 90 gündür görülmeyen üye dinlenmeye alınır ve auto_rested_at dolar', () => {
  const gone = addUser('Giden', { seenDaysAgo: INACTIVE_DAYS + 1 });
  const edge = addUser('Sinirda', { seenDaysAgo: INACTIVE_DAYS });
  const recent = addUser('Yakin', { seenDaysAgo: INACTIVE_DAYS - 1 });
  const today = addUser('Bugun');

  reconcileExpired(db);
  assert.equal(userRow(gone.id).status, 'resting');
  assert.ok(userRow(gone.id).auto_rested_at);
  assert.equal(userRow(edge.id).status, 'resting');
  assert.equal(userRow(recent.id).status, 'active');
  assert.equal(userRow(recent.id).auto_rested_at, null);
  assert.equal(userRow(today.id).status, 'active');
});

test('hareketsizlik: kendi isteğiyle dinlenen üyeye ve demo hesaplara dokunulmaz', () => {
  const chosen = addUser('Secen', { status: 'resting', seenDaysAgo: 400 });
  const demo = addUser('Demo', { isDemo: 1, seenDaysAgo: 400 });

  reconcileExpired(db);
  assert.equal(userRow(chosen.id).status, 'resting');
  assert.equal(userRow(chosen.id).auto_rested_at, null);
  assert.equal(userRow(demo.id).status, 'active');
  assert.equal(userRow(demo.id).auto_rested_at, null);
});

test('hareketsizlik: ikinci çalıştırma auto_rested_at zamanını değiştirmez', () => {
  const gone = addUser('Giden', { seenDaysAgo: 120 });
  reconcileExpired(db);
  db.prepare("UPDATE users SET auto_rested_at = '2020-01-01 00:00:00' WHERE id = ?").run(gone.id);
  reconcileExpired(db);
  assert.equal(userRow(gone.id).auto_rested_at, '2020-01-01 00:00:00');
});
