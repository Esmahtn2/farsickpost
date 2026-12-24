// Yeni üye kuralı: ilk kartı damgalanana kadar aynı anda yalnızca 1 kart yolda olabilir.
// Geçici bir SQLite dosyasıyla çalışır; data/iris.sqlite'a dokunulmaz. Çalıştır: npm test
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// server/db.js içe aktarılmadan önce ayarlanmalı
const TMP = mkdtempSync(path.join(os.tmpdir(), 'iris-yeni-uye-'));
process.env.DB_PATH = path.join(TMP, 'deneme.sqlite');
process.env.UPLOADS_DIR = path.join(TMP, 'uploads');
delete process.env.NODE_ENV; // demo üyeler alıcı havuzunu doldursun

const { getDb } = await import('../db.js');
const { drawCardFor, slotLimitFor } = await import('../matching.js');
const { encryptAddress } = await import('../crypto.js');

after(() => {
  getDb().close();
  rmSync(TMP, { recursive: true, force: true });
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

test('yeni üye tek kart çeker; ilk damgadan sonra 3 kart yolda olabilir', () => {
  const db = getDb();
  const addUser = (n) => {
    const userId = Number(db.prepare('INSERT INTO users (email, handle, display_name, city, country) VALUES (?, ?, ?, ?, ?)').run(`${n}@b.co`, n, `Üye ${n}`, 'İzmir', 'TR').lastInsertRowid);
    db.prepare('INSERT INTO addresses (user_id, encrypted_payload) VALUES (?, ?)').run(userId, encryptAddress({ recipientName: `Üye ${n}`, line1: 'Örnek Sok. 1', line2: '', postalCode: '35000', city: 'İzmir', country: 'Türkiye' }));
    return userId;
  };
  // Aynı kişiye ikinci kart çekilmediği için havuzda yeterince alıcı olsun
  for (let i = 0; i < 8; i++) addUser(`alici-${i}`);
  const id = addUser('yeni-uye');
  const sender = db.prepare('SELECT * FROM users WHERE id = ?').get(id);

  const first = drawCardFor(db, sender);
  assert.ok(first.card?.recipient.address, 'ilk kart çekilebilmeli');
  // İkinci adres, ilk kart damgalanmadan görülemez
  assert.deepEqual(drawCardFor(db, sender), { error: 'slot_limit', traveling: 1, limit: 1 });
  assert.equal(db.prepare('SELECT count(*) AS n FROM cards WHERE sender_id = ?').get(id).n, 1);

  // Süresi dolan kart damga sayılmaz: slot açılır ama sınır 1 kalır
  db.prepare("UPDATE cards SET status = 'expired' WHERE id = ?").run(first.card.id);
  const second = drawCardFor(db, sender);
  assert.ok(second.card);
  assert.equal(drawCardFor(db, sender).limit, 1);

  // İlk damga: eski kural (3 slot)
  db.prepare("UPDATE cards SET status = 'stamped', stamped_at = datetime('now') WHERE id = ?").run(second.card.id);
  for (let i = 0; i < 3; i++) assert.ok(drawCardFor(db, sender).card, `damgadan sonra ${i + 1}. kart`);
  assert.deepEqual(drawCardFor(db, sender), { error: 'slot_limit', traveling: 3, limit: 3 });
});
