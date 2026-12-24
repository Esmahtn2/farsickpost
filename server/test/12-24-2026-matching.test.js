// server/matching.js için davranış sabitleme denemeleri.
// Bellekte açılan ayrı bir PGlite (PostgreSQL) veritabanıyla çalışır; gerçek veritabanına ve data/ klasörüne dokunmaz.
// Çalıştır: node --test server/test/12-24-2026-matching.test.js
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

const ENV_KEYS = ['DATABASE_URL', 'NODE_ENV', 'ADDRESS_KEY'];
const savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

// Denemeler hiçbir koşulda gerçek veritabanına bağlanmaz.
delete process.env.DATABASE_URL;
// Üretim modu: demo haberciler eklenmez, adres anahtarı zorunlu olur.
process.env.NODE_ENV = 'production';
process.env.ADDRESS_KEY = 'yalnizca-deneme-icin-adres-anahtari';

const { createDb, pgliteDriver } = await import('../db.js');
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

const db = createDb(pgliteDriver(new PGlite()));

after(async () => {
  await db.close();
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

beforeEach(async () => {
  await db.exec('DELETE FROM cards; DELETE FROM addresses; DELETE FROM users;');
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

async function addUser(name, opts = {}) {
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
  const { id } = await db.get(
    `INSERT INTO users (email, handle, display_name, city, country, status, match_scope,
                        travel_city, travel_country, receive_credits, is_demo, last_seen_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now() - make_interval(secs => $12::float8 * 86400))
     RETURNING id`,
    [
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
    ],
  );
  if (address) {
    await db.run('INSERT INTO addresses (user_id, encrypted_payload) VALUES ($1, $2)', [
      id,
      encryptAddress(addressOf(name)),
    ]);
  }
  return userRow(id);
}

const userRow = (id) => db.get('SELECT * FROM users WHERE id = $1', [id]);
const cardRow = (id) => db.get('SELECT * FROM cards WHERE id = $1', [id]);
const cardByCode = (code) => db.get('SELECT * FROM cards WHERE code = $1', [code]);
const cardCount = async () => (await db.get('SELECT COUNT(*)::int AS n FROM cards')).n;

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
async function addCard(sender, recipient, { status = 'traveling', ageDays = 0, code = nextCode(), photoPath = null, photoBy = null } = {}) {
  return db.get(
    `INSERT INTO cards (code, sender_id, recipient_id, status, sent_at, posted_at, stamped_at, photo_path, photo_by)
     VALUES ($1, $2, $3, $4,
             now() - make_interval(secs => $5::float8 * 86400), now() - make_interval(secs => $5::float8 * 86400),
             CASE WHEN $4 = 'stamped' THEN now() ELSE NULL END, $6, $7)
     RETURNING *`,
    [code, sender.id, recipient.id, status, ageDays, photoPath, photoBy],
  );
}

/**
 * Gönderene, daha önce damgalanmış bir gönderilmiş kart verir.
 * (Hiç kartı ulaşmamış üyenin aynı anda kaç kart çekebileceği başka bir işte değişiyor;
 *  birden çok yolda kart gereken denemeler bu yüzden deneyimli bir gönderenle kurulur.)
 */
async function makeExperienced(sender) {
  const old = await addUser('Eski', { status: 'resting' });
  await addCard(sender, old, { status: 'stamped', ageDays: 20 });
  return old;
}

/* -------------------- slotLimitFor -------------------- */

test('slotLimitFor: ilk kartı ulaşmış üyede 3 slot, eşiklerde +1, en çok 8', async () => {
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

test('isProfileReady: ad, şehir, ülke ve kayıtlı adres ister', async () => {
  assert.equal(await isProfileReady(db, null), false);
  assert.equal(await isProfileReady(db, undefined), false);
  assert.equal(await isProfileReady(db, (await addUser('Tam'))), true);
  assert.equal(await isProfileReady(db, (await addUser('Adressiz', { address: false }))), false);
  assert.equal(await isProfileReady(db, (await addUser('Adsiz', { displayName: '' }))), false);
  assert.equal(await isProfileReady(db, (await addUser('Bosluk', { displayName: '   ' }))), false);
  assert.equal(await isProfileReady(db, (await addUser('Sehirsiz', { city: '' }))), false);
  assert.equal(await isProfileReady(db, (await addUser('Ulkesiz', { country: ' ' }))), false);
});

/* -------------------- drawCardFor -------------------- */

test('çekim: profili eksik üyeye kart verilmez ve kart oluşmaz', async () => {
  await addUser('Alici');
  const noAddress = await addUser('Adressiz', { address: false });
  const noName = await addUser('Adsiz', { displayName: '' });
  const noCity = await addUser('Sehirsiz', { city: '' });
  for (const sender of [noAddress, noName, noCity]) {
    assert.deepEqual(await drawCardFor(db, sender), { error: 'profile_incomplete' });
  }
  assert.equal(await cardCount(), 0);
});

test('çekim: gönderen kendini çekmez', async () => {
  const sender = await addUser('Tek', { credits: 5 });
  assert.deepEqual(await drawCardFor(db, sender), { error: 'no_recipients' });
  assert.equal(await cardCount(), 0);

  // Tek başka aday varken her çekim o adaya gider, gönderene asla.
  for (let i = 0; i < 15; i++) {
    await db.exec('DELETE FROM cards');
    const other = await addUser('Diger');
    const result = await drawCardFor(db, sender);
    const row = await cardRow(result.card.id);
    assert.equal(row.sender_id, sender.id);
    assert.notEqual(row.recipient_id, sender.id);
    assert.equal(row.recipient_id, other.id);
    await db.run('DELETE FROM users WHERE id = $1', [other.id]);
  }
});

test('çekim: kart yolda olarak yazılır ve İris Kodu taşır', async () => {
  const sender = await addUser('Gonderen', { city: 'Ankara' });
  const recipient = await addUser('Alici');
  const { card } = await drawCardFor(db, sender);
  assert.match(card.code, /^IRIS-\d{2}-[2-9A-HJKMNP-Z]{5}$/);
  assert.equal(card.status, 'traveling');
  assert.equal(card.originCity, 'Ankara');
  assert.equal(card.originCountry, 'TR');
  const row = await cardRow(card.id);
  assert.equal(row.code, card.code);
  assert.equal(row.status, 'traveling');
  assert.equal(row.recipient_id, recipient.id);
  assert.equal(row.stamped_at, null);
  assert.ok(card.prompt.tr && card.prompt.en);
});

test('çekim: alıcının adresi gönderene çözülmüş döner; e-posta dönmez, veritabanında düz metin yoktur', async () => {
  const sender = await addUser('Gonderen');
  const recipient = await addUser('Alici');
  const result = await drawCardFor(db, sender);
  assert.deepEqual(result.card.recipient.address, addressOf('Alici'));
  assert.equal(result.card.recipient.handle, recipient.handle);
  assert.equal(result.card.recipient.displayName, 'Alici');

  const json = JSON.stringify(result);
  assert.ok(!json.includes(recipient.email));
  assert.ok(!json.includes('@deneme.invalid'));
  assert.ok(!('id' in result.card.recipient));
  assert.ok(!('encrypted_payload' in result.card.recipient));

  const stored = await db.get('SELECT encrypted_payload FROM addresses WHERE user_id = $1', [recipient.id]);
  assert.ok(!stored.encrypted_payload.includes('Sokağı'));
  assert.ok(!stored.encrypted_payload.includes('35000'));
});

test('çekim: aynı alıcı aynı gönderene ikinci kez çıkmaz', async () => {
  const sender = await addUser('Gonderen');
  await makeExperienced(sender);
  const b = await addUser('Bir');
  const c = await addUser('Iki');

  const first = await drawCardFor(db, sender);
  const second = await drawCardFor(db, sender);
  const drawn = [(await cardRow(first.card.id)).recipient_id, (await cardRow(second.card.id)).recipient_id];
  assert.deepEqual([...drawn].sort(), [b.id, c.id].sort());
  assert.notEqual(first.card.code, second.card.code);

  // Kartlar ulaşıp slotlar boşalsa da, süresi dolsa da aynı kişiler bir daha çekilmez.
  await db.run("UPDATE cards SET status = 'stamped', stamped_at = now() WHERE id = $1", [first.card.id]);
  await db.run("UPDATE cards SET status = 'expired', expired_at = now() WHERE id = $1", [second.card.id]);
  assert.deepEqual(await drawCardFor(db, sender), { error: 'no_recipients' });
  const pairs = await db.all('SELECT recipient_id, COUNT(*)::int AS n FROM cards WHERE sender_id = $1 GROUP BY recipient_id', [sender.id]);
  for (const pair of pairs) assert.equal(pair.n, 1);
});

test('çekim: dinlenen, adresi olmayan ve yolculuk modundaki üyeler çekilmez', async () => {
  const sender = await addUser('Gonderen');
  await addUser('Dinlenen', { status: 'resting', credits: 9 });
  await addUser('Adressiz', { address: false, credits: 9 });
  await addUser('Gezgin', { travelCity: 'Berlin', travelCountry: 'DE', credits: 9 });
  await addUser('Adsiz', { displayName: '', credits: 9 });
  await addUser('Sehirsiz', { city: '', credits: 9 });
  assert.deepEqual(await drawCardFor(db, sender), { error: 'no_recipients' });
  assert.equal(await cardCount(), 0);

  const eligible = await addUser('Uygun');
  const result = await drawCardFor(db, sender);
  assert.equal((await cardRow(result.card.id)).recipient_id, eligible.id);
});

test('çekim: 90 gündür görülmeyen üye çekimden önce dinlenmeye alınır ve çekilmez', async () => {
  const sender = await addUser('Gonderen');
  const sleepy = await addUser('Uykucu', { seenDaysAgo: INACTIVE_DAYS + 1, credits: 9 });
  assert.deepEqual(await drawCardFor(db, sender), { error: 'no_recipients' });
  assert.equal((await userRow(sleepy.id)).status, 'resting');
});

test('çekim: gönderene yolda kartı olan üye o sırada çekilmez', async () => {
  const sender = await addUser('Gonderen');
  const writer = await addUser('Yazan');
  await addCard(writer, sender, { status: 'traveling', ageDays: 3 });
  assert.deepEqual(await drawCardFor(db, sender), { error: 'no_recipients' });

  // Kart damgalanınca aynı üye çekilebilir.
  await db.exec("UPDATE cards SET status = 'stamped', stamped_at = now()");
  const result = await drawCardFor(db, sender);
  assert.equal((await cardRow(result.card.id)).recipient_id, writer.id);
});

test('çekim: yurt içi tercihi olan gönderen yalnızca kendi ülkesinden alıcı çeker', async () => {
  const sender = await addUser('Gonderen', { scope: 'domestic', country: 'TR' });
  // Yabancı aday kredisiyle öne geçecek olsa bile seçilmez.
  await addUser('Clara', { country: 'PT', city: 'Lisbon', credits: 9 });
  assert.deepEqual(await drawCardFor(db, sender), { error: 'no_recipients' });

  const local = await addUser('Yerli', { country: 'TR' });
  const result = await drawCardFor(db, sender);
  assert.equal((await cardRow(result.card.id)).recipient_id, local.id);
  assert.equal(result.card.recipient.country, 'TR');
});

test('çekim: tercihi "her yer" olan gönderen yabancı alıcı çekebilir', async () => {
  const sender = await addUser('Gonderen', { scope: 'any', country: 'TR' });
  const clara = await addUser('Clara', { country: 'PT', city: 'Lisbon' });
  const result = await drawCardFor(db, sender);
  assert.equal((await cardRow(result.card.id)).recipient_id, clara.id);
});

test('çekim: yolculuk modundaki gönderende çıkış yeri ve yurt içi ölçütü geçici konumdur', async () => {
  const sender = await addUser('Gonderen', {
    scope: 'domestic',
    country: 'TR',
    city: 'İzmir',
    travelCity: 'Berlin',
    travelCountry: 'DE',
  });
  await addUser('Yerli', { country: 'TR', credits: 9 });
  const german = await addUser('Greta', { country: 'DE', city: 'Hamburg' });
  const result = await drawCardFor(db, sender);
  assert.equal((await cardRow(result.card.id)).recipient_id, german.id);
  assert.equal(result.card.originCity, 'Berlin');
  assert.equal(result.card.originCountry, 'DE');
  assert.equal((await cardRow(result.card.id)).origin_city, 'Berlin');
});

test('çekim: seçilen alıcının alma kredisi bir azalır, sıfırın altına inmez', async () => {
  const sender = await addUser('Gonderen');
  const rich = await addUser('Kredili', { credits: 2 });
  await drawCardFor(db, sender);
  assert.equal((await userRow(rich.id)).receive_credits, 1);

  await db.exec('DELETE FROM cards');
  await db.run('UPDATE users SET receive_credits = 0 WHERE id = $1', [rich.id]);
  await drawCardFor(db, sender);
  assert.equal((await userRow(rich.id)).receive_credits, 0);
});

test('çekim: slotlar doluyken yeni kart verilmez', async () => {
  const sender = await addUser('Gonderen');
  await makeExperienced(sender); // 1 damgalanmış kart: 3 slot
  for (const name of ['Bir', 'Iki', 'Uc']) await addCard(sender, (await addUser(name, { status: 'resting' })));
  await addUser('Bekleyen');
  const before = await cardCount();
  assert.deepEqual(await drawCardFor(db, sender), { error: 'slot_limit', traveling: 3, limit: 3 });
  assert.equal(await cardCount(), before);

  // Yoldaki kartlardan biri ulaşınca yer açılır.
  await db.run("UPDATE cards SET status = 'stamped', stamped_at = now() WHERE id = (SELECT MIN(id) FROM cards WHERE status = 'traveling')");
  assert.ok((await drawCardFor(db, sender)).card);
});

test('çekim: süresi dolan kart slotu boşaltır', async () => {
  const sender = await addUser('Gonderen');
  await makeExperienced(sender);
  for (const name of ['Bir', 'Iki', 'Uc']) {
    await addCard(sender, await addUser(name, { status: 'resting' }), { ageDays: EXPIRY_DAYS + 1 });
  }
  const waiting = await addUser('Bekleyen');
  const result = await drawCardFor(db, sender);
  assert.equal((await cardRow(result.card.id)).recipient_id, waiting.id);
  const expired = (await db.get("SELECT COUNT(*)::int AS n FROM cards WHERE status = 'expired'")).n;
  assert.equal(expired, 3);
});

/* -------------------- stampCardFor -------------------- */

test('damga: biçimi bozuk kod reddedilir', async () => {
  const me = await addUser('Alici');
  for (const code of ['', null, undefined, 'IRIS', 'IRIS-26', 'IRIS-26-ABCD', 'IRIS-26-ABCDEF', 'XRIS-26-ABCDE', 'IRIS 26 ABCDE', "IRIS-26-AB'DE", 12345]) {
    assert.deepEqual(await stampCardFor(db, me, { code }), { error: 'invalid_code' }, `kod: ${JSON.stringify(code)}`);
  }
});

test('damga: olmayan kod not_found döner', async () => {
  const me = await addUser('Alici');
  assert.deepEqual(await stampCardFor(db, me, { code: 'IRIS-26-ZZZZZ' }), { error: 'not_found' });
});

test('damga: gönderen kendi kartını damgalayamaz', async () => {
  const sender = await addUser('Gonderen');
  const recipient = await addUser('Alici');
  const card = await addCard(sender, recipient);
  assert.deepEqual(await stampCardFor(db, sender, { code: card.code }), { error: 'own_card' });
  assert.equal((await cardRow(card.id)).status, 'traveling');
  assert.equal((await userRow(sender.id)).receive_credits, 0);
});

test('damga: kodu bilen üçüncü kişi damgalayamaz', async () => {
  const sender = await addUser('Gonderen');
  const recipient = await addUser('Alici');
  const stranger = await addUser('Yabanci');
  const card = await addCard(sender, recipient);
  assert.deepEqual(await stampCardFor(db, stranger, { code: card.code, note: 'benim değil' }), { error: 'not_found' });
  const row = await cardRow(card.id);
  assert.equal(row.status, 'traveling');
  assert.equal(row.thank_you_note, '');
  assert.equal(row.stamped_at, null);
  assert.equal((await userRow(sender.id)).receive_credits, 0);
});

test('damga: gerçek alıcı damgalar, gönderen +1 alma kredisi kazanır', async () => {
  const sender = await addUser('Gonderen', { city: 'Ankara', credits: 2 });
  const recipient = await addUser('Alici', { credits: 4 });
  const card = await addCard(sender, recipient, { ageDays: 5 });

  const result = await stampCardFor(db, recipient, { code: card.code, note: '  Çok güzeldi, teşekkürler!  ' });
  assert.equal(result.error, undefined);
  assert.equal(result.stamped.id, card.id);
  assert.equal(result.stamped.code, card.code);
  assert.equal(result.stamped.senderName, 'Gonderen');
  assert.equal(result.stamped.senderCity, 'Ankara');
  assert.equal(result.stamped.thankYouNote, 'Çok güzeldi, teşekkürler!');
  assert.equal(result.stamped.photoUrl, null);

  const row = await cardRow(card.id);
  assert.equal(row.status, 'stamped');
  assert.ok(row.stamped_at);
  assert.equal(row.thank_you_note, 'Çok güzeldi, teşekkürler!');
  assert.equal((await userRow(sender.id)).receive_credits, 3);
  assert.equal((await userRow(recipient.id)).receive_credits, 4);

  // Yanıtta gönderenin e-postası ya da adresi yoktur.
  const json = JSON.stringify(result);
  assert.ok(!json.includes('@deneme.invalid'));
  assert.ok(!json.includes('Sokağı'));
});

test('damga: kod küçük harfle ve boşlukla yazılsa da kabul edilir; not 600 karakterde kesilir', async () => {
  const sender = await addUser('Gonderen');
  const recipient = await addUser('Alici');
  const card = await addCard(sender, recipient, { code: 'IRIS-99-ABCDE' });
  const result = await stampCardFor(db, recipient, { code: '  iris-99-abcde ', note: 'x'.repeat(900) });
  assert.equal(result.stamped.code, 'IRIS-99-ABCDE');
  assert.equal(result.stamped.thankYouNote.length, 600);
  assert.equal((await cardRow(card.id)).thank_you_note.length, 600);
});

test('damga: aynı kart ikinci kez damgalanamaz, kredi bir kez verilir', async () => {
  const sender = await addUser('Gonderen');
  const recipient = await addUser('Alici');
  const card = await addCard(sender, recipient);
  assert.ok((await stampCardFor(db, recipient, { code: card.code, note: 'ilk not' })).stamped);
  assert.deepEqual(await stampCardFor(db, recipient, { code: card.code, note: 'ikinci not' }), { error: 'already_stamped' });
  assert.equal((await userRow(sender.id)).receive_credits, 1);
  assert.equal((await cardRow(card.id)).thank_you_note, 'ilk not');
});

test('damga: alıcının fotoğrafı karta yazılır; gönderen eklediyse onunki kalır', async () => {
  const sender = await addUser('Gonderen');
  const recipient = await addUser('Alici');

  const plain = await addCard(sender, recipient);
  const first = await stampCardFor(db, recipient, { code: plain.code, photoPath: 'alici.jpg' });
  assert.equal(first.stamped.photoUrl, '/uploads/alici.jpg');
  assert.equal(first.stamped.photoKept, false);
  assert.equal((await cardRow(plain.id)).photo_path, 'alici.jpg');
  assert.equal((await cardRow(plain.id)).photo_by, recipient.id);

  const other = await addUser('Baska');
  const withPhoto = await addCard(sender, other, { photoPath: 'gonderen.jpg', photoBy: sender.id });
  const second = await stampCardFor(db, other, { code: withPhoto.code, photoPath: 'alici2.jpg' });
  assert.equal(second.stamped.photoUrl, '/uploads/gonderen.jpg');
  assert.equal(second.stamped.photoKept, true);
  assert.equal((await cardRow(withPhoto.id)).photo_path, 'gonderen.jpg');
  assert.equal((await cardRow(withPhoto.id)).photo_by, sender.id);
});

test('damga: çekilen kartın kodu yalnızca çekilen alıcıda çalışır (uçtan uca)', async () => {
  const sender = await addUser('Gonderen');
  const recipient = await addUser('Alici');
  const { card } = await drawCardFor(db, sender);
  const stranger = await addUser('Yabanci');
  assert.deepEqual(await stampCardFor(db, stranger, { code: card.code }), { error: 'not_found' });
  assert.deepEqual(await stampCardFor(db, sender, { code: card.code }), { error: 'own_card' });
  assert.ok((await stampCardFor(db, recipient, { code: card.code })).stamped);
  assert.equal((await userRow(sender.id)).receive_credits, 1);
  assert.equal((await cardByCode(card.code)).status, 'stamped');
});

/* -------------------- reconcileExpired: kart süresi -------------------- */

test('süre: postalanalı 60 günü aşan yoldaki kart süresi dolmuş olur, daha yenisi yolda kalır', async () => {
  const sender = await addUser('Gonderen');
  const old = await addCard(sender, await addUser('Bir'), { ageDays: EXPIRY_DAYS + 1 });
  const edge = await addCard(sender, await addUser('Iki'), { ageDays: EXPIRY_DAYS });
  const fresh = await addCard(sender, await addUser('Uc'), { ageDays: EXPIRY_DAYS - 1 });
  const done = await addCard(sender, await addUser('Dort'), { status: 'stamped', ageDays: 200 });

  await reconcileExpired(db);
  assert.equal((await cardRow(old.id)).status, 'expired');
  assert.ok((await cardRow(old.id)).expired_at);
  assert.equal((await cardRow(edge.id)).status, 'expired');
  assert.equal((await cardRow(fresh.id)).status, 'traveling');
  assert.equal((await cardRow(fresh.id)).expired_at, null);
  assert.equal((await cardRow(done.id)).status, 'stamped');
});

test('süre: süresi dolan kart 365 güne kadar damgalanabilir ve gönderene kredi verir', async () => {
  const sender = await addUser('Gonderen');
  const recipient = await addUser('Alici');
  const late = await addCard(sender, recipient, { ageDays: EXPIRY_DAYS + 30 });
  const veryLate = await addCard(sender, await addUser('Gec'), { ageDays: LATE_STAMP_DAYS - 1 });
  const veryLateRecipient = await userRow(veryLate.recipient_id);

  // Damgalama çağrısı süreyi kendisi işler: kart önce "expired" olur, sonra damgalanır.
  const result = await stampCardFor(db, recipient, { code: late.code, note: 'geç geldi' });
  assert.ok(result.stamped);
  assert.equal((await cardRow(late.id)).status, 'stamped');
  assert.ok((await cardRow(late.id)).expired_at);
  assert.equal((await userRow(sender.id)).receive_credits, 1);

  assert.equal((await cardRow(veryLate.id)).status, 'expired');
  assert.ok((await stampCardFor(db, veryLateRecipient, { code: veryLate.code })).stamped);
  assert.equal((await userRow(sender.id)).receive_credits, 2);
});

test('süre: 365 günü aşan kart damgalanamaz', async () => {
  const sender = await addUser('Gonderen');
  const recipient = await addUser('Alici');
  const ancient = await addCard(sender, recipient, { ageDays: LATE_STAMP_DAYS + 1 });
  assert.deepEqual(await stampCardFor(db, recipient, { code: ancient.code }), { error: 'too_late' });
  assert.equal((await cardRow(ancient.id)).status, 'expired');
  assert.equal((await userRow(sender.id)).receive_credits, 0);
});

/* -------------------- reconcileExpired: hareketsiz hesap -------------------- */

test('hareketsizlik: 90 gündür görülmeyen üye dinlenmeye alınır ve auto_rested_at dolar', async () => {
  const gone = await addUser('Giden', { seenDaysAgo: INACTIVE_DAYS + 1 });
  const edge = await addUser('Sinirda', { seenDaysAgo: INACTIVE_DAYS });
  const recent = await addUser('Yakin', { seenDaysAgo: INACTIVE_DAYS - 1 });
  const today = await addUser('Bugun');

  await reconcileExpired(db);
  assert.equal((await userRow(gone.id)).status, 'resting');
  assert.ok((await userRow(gone.id)).auto_rested_at);
  assert.equal((await userRow(edge.id)).status, 'resting');
  assert.equal((await userRow(recent.id)).status, 'active');
  assert.equal((await userRow(recent.id)).auto_rested_at, null);
  assert.equal((await userRow(today.id)).status, 'active');
});

test('hareketsizlik: kendi isteğiyle dinlenen üyeye ve demo hesaplara dokunulmaz', async () => {
  const chosen = await addUser('Secen', { status: 'resting', seenDaysAgo: 400 });
  const demo = await addUser('Demo', { isDemo: 1, seenDaysAgo: 400 });

  await reconcileExpired(db);
  assert.equal((await userRow(chosen.id)).status, 'resting');
  assert.equal((await userRow(chosen.id)).auto_rested_at, null);
  assert.equal((await userRow(demo.id)).status, 'active');
  assert.equal((await userRow(demo.id)).auto_rested_at, null);
});

test('hareketsizlik: ikinci çalıştırma auto_rested_at zamanını değiştirmez', async () => {
  const gone = await addUser('Giden', { seenDaysAgo: 120 });
  await reconcileExpired(db);
  await db.run("UPDATE users SET auto_rested_at = '2020-01-01 00:00:00+00' WHERE id = $1", [gone.id]);
  await reconcileExpired(db);
  assert.equal((await userRow(gone.id)).auto_rested_at, '2020-01-01T00:00:00.000Z');
});
