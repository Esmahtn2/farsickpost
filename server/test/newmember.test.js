// Yeni üye kuralı: ilk kartı damgalanana kadar aynı anda yalnızca 1 kart yolda olabilir.
// Bellekte açılan ayrı bir PGlite (PostgreSQL) veritabanıyla çalışır; gerçek veritabanına dokunulmaz. Çalıştır: npm test
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

// Denemeler hiçbir koşulda gerçek veritabanına bağlanmaz.
delete process.env.DATABASE_URL;
delete process.env.NODE_ENV;

const { createDb, pgliteDriver } = await import('../db.js');
const { drawCardFor, slotLimitFor } = await import('../matching.js');
const { encryptAddress } = await import('../crypto.js');

// Demo üyeler alıcı havuzunu doldursun (yerel geliştirmedeki gibi).
const db = createDb(pgliteDriver(new PGlite()), { seedDemo: true });

after(async () => {
  await db.close();
});

test('slotLimitFor: damgasız üye 1, ilk damgadan sonra eski kural', () => {
  assert.equal(slotLimitFor(0), 1);
  assert.equal(slotLimitFor(undefined), 1);
  assert.equal(slotLimitFor(1), 3);
  assert.equal(slotLimitFor(2), 3);
  assert.equal(slotLimitFor(3), 4);
  assert.equal(slotLimitFor(10), 5);
  assert.equal(slotLimitFor(100), 8);
  assert.equal(slotLimitFor(5000), 8);
});

test('yeni üye tek kart çeker; ilk damgadan sonra 3 kart yolda olabilir', async () => {
  // Yerel geliştirmedeki 4 örnek haberci eklenmiş olmalı.
  assert.equal((await db.get('SELECT COUNT(*)::int AS n FROM users WHERE is_demo = 1')).n, 4);

  const addUser = async (n) => {
    const userId = (await db.get('INSERT INTO users (email, handle, display_name, city, country) VALUES ($1, $2, $3, $4, $5) RETURNING id', [`${n}@b.co`, n, `Üye ${n}`, 'İzmir', 'TR'])).id;
    await db.run('INSERT INTO addresses (user_id, encrypted_payload) VALUES ($1, $2)', [userId, encryptAddress({ recipientName: `Üye ${n}`, line1: 'Örnek Sok. 1', line2: '', postalCode: '35000', city: 'İzmir', country: 'Türkiye' })]);
    return userId;
  };
  // Aynı kişiye ikinci kart çekilmediği için havuzda yeterince alıcı olsun
  for (let i = 0; i < 8; i++) await addUser(`alici-${i}`);
  const id = await addUser('yeni-uye');
  const sender = await db.get('SELECT * FROM users WHERE id = $1', [id]);

  const first = await drawCardFor(db, sender);
  assert.ok(first.card?.recipient.address, 'ilk kart çekilebilmeli');
  // İkinci adres, ilk kart damgalanmadan görülemez
  assert.deepEqual(await drawCardFor(db, sender), { error: 'slot_limit', traveling: 1, limit: 1 });
  assert.equal((await db.get('SELECT count(*)::int AS n FROM cards WHERE sender_id = $1', [id])).n, 1);

  // Süresi dolan kart damga sayılmaz: slot açılır ama sınır 1 kalır
  await db.run("UPDATE cards SET status = 'expired' WHERE id = $1", [first.card.id]);
  const second = await drawCardFor(db, sender);
  assert.ok(second.card);
  assert.equal((await drawCardFor(db, sender)).limit, 1);

  // İlk damga: eski kural (3 slot)
  await db.run("UPDATE cards SET status = 'stamped', stamped_at = now() WHERE id = $1", [second.card.id]);
  for (let i = 0; i < 3; i++) assert.ok((await drawCardFor(db, sender)).card, `damgadan sonra ${i + 1}. kart`);
  assert.deepEqual(await drawCardFor(db, sender), { error: 'slot_limit', traveling: 3, limit: 3 });
});
