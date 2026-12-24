// Yedek alma ve geri yükleme betikleri (araclar/betikler/12-24-2026-yedek-al.mjs, -yedek-yukle.mjs).
// Dolu bir PGlite veritabanı tek JSON dosyasına alınır, ikinci, boş bir PGlite'a yüklenir ve karşılaştırılır.
// Yedek dosyası işletim sisteminin geçici klasörüne yazılır ve sonunda silinir; gerçek veritabanına dokunulmaz.
// Çalıştır: node --test server/test/12-24-2026-yedek.test.js
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import nodeCrypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const ENV_KEYS = ['DATABASE_URL', 'NODE_ENV', 'ADDRESS_KEY'];
const savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

// Denemeler hiçbir koşulda gerçek veritabanına bağlanmaz.
delete process.env.DATABASE_URL;
process.env.NODE_ENV = 'production';
process.env.ADDRESS_KEY = 'yalnizca-deneme-icin-adres-anahtari';

const { createDb, pgliteDriver } = await import('../db.js');
const { decryptAddress, encryptAddress } = await import('../crypto.js');
const { ensureSchema: ensureWaitlistSchema } = await import('../waitlist.js');
const { yedekAl } = await import('../../araclar/betikler/12-24-2026-yedek-al.mjs');
const { yedekYukle } = await import('../../araclar/betikler/12-24-2026-yedek-yukle.mjs');

const SCRIPTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'araclar', 'betikler');
const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'iris-yedek-test-'));
const opened = [];
const open = (options) => {
  const lite = new PGlite();
  const db = createDb(pgliteDriver(lite), options);
  opened.push(db);
  return { lite, db };
};

after(async () => {
  for (const db of opened) await db.close().catch(() => {});
  rmSync(tmpDir, { recursive: true, force: true });
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

const ADDRESS = { recipientName: 'Işıl Çağlayan', line1: 'Gül Sokağı No: 7 Daire: 3', line2: 'Kuzguncuk', postalCode: '34674', city: 'İstanbul', country: 'Türkiye' };
const PHOTO = nodeCrypto.randomBytes(70_000);

/** Her tabloya en az bir satır yazar; kimlikler bilerek aralıklıdır (silinmiş kayıtlar varmış gibi). */
async function seed(db, lite) {
  await ensureWaitlistSchema(lite);
  await lite.query("INSERT INTO waitlist (email, city, lang, status, invite_hash) VALUES ('bir@b.co', 'İzmir', 'tr', 'approved', 'abc'), ('iki@b.co', 'Van', 'en', 'pending', NULL)");
  await lite.query("INSERT INTO waitlist_hits (key) VALUES ('kayit:ozet')");

  const ids = [];
  for (const [id, name] of [[3, 'Defne'], [7, 'Kerem'], [41, 'Clara']]) {
    await db.run(
      `INSERT INTO users (id, email, password_hash, handle, display_name, city, receive_credits, penpal_open, penpal_languages, last_seen_at)
       VALUES ($1, $2, 'scrypt:tuz:ozet', $3, $4, 'İzmir', 2, 1, '[{"code":"TR","level":"fluent"}]', '2026-03-04 05:06:07.891234+00')`,
      [id, `${name.toLowerCase()}@deneme.invalid`, name.toLowerCase(), name],
    );
    await db.run('INSERT INTO addresses (user_id, encrypted_payload) VALUES ($1, $2)', [id, encryptAddress({ ...ADDRESS, recipientName: `${name} Soyad` })]);
    ids.push(id);
  }
  await db.run('UPDATE addresses SET encrypted_payload = $1 WHERE user_id = 7', [encryptAddress(ADDRESS)]);
  await db.run("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ('oturum-ozeti', 3, now() + interval '30 days')");
  await db.run("INSERT INTO magic_tokens (token_hash, email, expires_at) VALUES ('sihirli-ozet', 'defne@deneme.invalid', now())");
  await db.run(
    `INSERT INTO cards (id, code, sender_id, recipient_id, status, origin_city, thank_you_note, photo_path, photo_by, sent_at, posted_at, stamped_at)
     VALUES (12, 'IRIS-26-AAAAA', 3, 7, 'stamped', 'İzmir', 'Teşekkürler! "tırnak" ve
satır sonu', '1700000000000-0123456789abcdef.jpg', 7, '2026-11-20 08:30:00.123456+00', '2026-11-21 09:00:00+00', '2026-12-01 10:00:00+00'),
            (19, 'IRIS-26-BBBBB', 7, 41, 'traveling', '', '', NULL, NULL, now(), NULL, NULL)`,
  );
  await db.run("INSERT INTO card_photos (filename, mime, bytes) VALUES ('1700000000000-0123456789abcdef.jpg', 'image/jpeg', $1), ('1700000000001-fedcba9876543210.png', 'image/png', $2)", [PHOTO, Buffer.alloc(0)]);
  await db.run('INSERT INTO card_favorites (user_id, card_id) VALUES (41, 12)');
  await db.run("INSERT INTO card_reports (reporter_id, card_id, reason) VALUES (41, 12, 'spam')");
  await db.run("INSERT INTO user_stamps (user_id, stamp_id, seen_at) VALUES (3, 'ilk-kart', now()), (3, 'ikinci', NULL)");
  await db.run("INSERT INTO penpal_suggestions (user_id, week_key, suggested_id) VALUES (3, '2026-12-21', 41), (3, '2026-12-21', 7)");
  const request = await db.get("INSERT INTO penpal_requests (id, from_id, to_id, note, status) VALUES (5, 3, 7, 'Merhaba!', 'accepted') RETURNING id");
  await db.run('INSERT INTO penpal_matches (id, user_a, user_b, request_id) VALUES (9, 3, 7, $1)', [request.id]);
  await db.run('INSERT INTO penpal_blocks (blocker_id, blocked_id) VALUES (41, 3)');
  await db.run("INSERT INTO penpal_reports (reporter_id, reported_id, reason) VALUES (41, 3, 'spam')");
  await db.run("INSERT INTO rate_hits (key) VALUES ('ozet-1'), ('ozet-1'), ('ozet-2')");
  return ids;
}

const tableCounts = async (db) => {
  const names = (await db.all("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1")).map((r) => r.table_name);
  const out = {};
  for (const name of names) out[name] = (await db.get(`SELECT COUNT(*)::int AS n FROM "${name}"`)).n;
  return out;
};

test('yedek: dolu veritabanı dosyaya alınır, boş veritabanına yüklenir; sayılar, adres, fotoğraf ve zamanlar aynıdır', async () => {
  const source = open();
  await seed(source.db, source.lite);
  const file = path.join(tmpDir, '12-24-2026-deneme-yedek.json');

  const dumped = await yedekAl(source.db, file);
  const sourceCounts = await tableCounts(source.db);
  assert.deepEqual(dumped, sourceCounts);
  assert.equal(Object.keys(dumped).length, 17); // 15 uygulama tablosu + waitlist + waitlist_hits
  for (const [name, n] of Object.entries(dumped)) assert.ok(n > 0, `${name} tablosunda en az bir satır olmalı`);

  // Dosya geçerli tek bir JSON'dur; adres düz metin olarak, fotoğraf ham bayt olarak içinde durmaz.
  const text = readFileSync(file, 'utf8');
  const parsed = JSON.parse(text);
  assert.equal(parsed.format, 'sentbyiris-yedek');
  assert.ok(!text.includes('Gül Sokağı') && !text.includes('34674'));
  const users = parsed.tables.find((t) => t.name === 'users');
  assert.deepEqual(users.rows.map((r) => r[0]), ['3', '7', '41']); // birincil anahtara göre sıralı
  const photos = parsed.tables.find((t) => t.name === 'card_photos');
  const bytesCol = photos.columns.findIndex((c) => c.name === 'bytes');
  assert.deepEqual(Buffer.from(photos.rows[0][bytesCol], 'base64'), PHOTO);

  // Var olan yedeğin üzerine yazılmaz.
  await assert.rejects(() => yedekAl(source.db, file), { code: 'EEXIST' });
  assert.equal(readFileSync(file, 'utf8'), text);

  // Yedek almak kaynağı değiştirmez.
  assert.deepEqual(await tableCounts(source.db), sourceCounts);

  // --- Boş hedefe yükle (hedefte tablolar bile yok) ---
  const target = open({ schema: false });
  const loaded = await yedekYukle(target.db, file);
  assert.equal(loaded.ok, true);
  for (const [name, n] of Object.entries(sourceCounts)) {
    assert.deepEqual(loaded.counts[name], { beklenen: n, yuklenen: n }, name);
  }
  assert.deepEqual(await tableCounts(target.db), sourceCounts);

  // Şifreli adres aynı anahtarla çözülür.
  const addr = await target.db.get('SELECT encrypted_payload FROM addresses WHERE user_id = 7');
  assert.deepEqual(decryptAddress(addr.encrypted_payload), ADDRESS);
  assert.equal(addr.encrypted_payload, (await source.db.get('SELECT encrypted_payload FROM addresses WHERE user_id = 7')).encrypted_payload);

  // Fotoğrafın baytları birebir aynıdır; boş BYTEA da korunur.
  const photo = await target.db.get("SELECT mime, bytes FROM card_photos WHERE filename = '1700000000000-0123456789abcdef.jpg'");
  assert.equal(photo.mime, 'image/jpeg');
  assert.deepEqual(Buffer.from(photo.bytes), PHOTO);
  assert.equal(Buffer.from((await target.db.get("SELECT bytes FROM card_photos WHERE filename LIKE '%.png'")).bytes).length, 0);

  // Her tablonun her satırı metin olarak birebir aynıdır (zamanlar mikrosaniyesiyle, NULL'lar, çok satırlı not).
  for (const name of Object.keys(sourceCounts)) {
    const rowText = (db) => db.all(`SELECT md5(t::text) AS h FROM "${name}" t ORDER BY 1`);
    assert.deepEqual(await rowText(target.db), await rowText(source.db), name);
  }
  assert.equal(
    (await target.db.get("SELECT sent_at::text AS s FROM cards WHERE id = 12")).s,
    (await source.db.get("SELECT sent_at::text AS s FROM cards WHERE id = 12")).s,
  );
  assert.match((await target.db.get('SELECT last_seen_at::text AS s FROM users WHERE id = 3')).s, /05:06:07\.891234/);

  // Kimlik sayaçları ileri alınmıştır: yeni kayıtlar eskilerle çakışmaz.
  const newUser = await target.db.get("INSERT INTO users (email, handle) VALUES ('yeni@deneme.invalid', 'yeni') RETURNING id");
  assert.equal(newUser.id, 42);
  assert.equal((await target.db.get("INSERT INTO cards (code, sender_id, recipient_id) VALUES ('IRIS-26-CCCCC', 3, 41) RETURNING id")).id, 20);
  assert.equal((await target.db.get("INSERT INTO penpal_requests (from_id, to_id) VALUES (7, 41) RETURNING id")).id, 6);
  assert.equal((await target.db.get('INSERT INTO penpal_matches (user_a, user_b) VALUES (7, 41) RETURNING id')).id, 10);
  assert.equal((await target.db.get("INSERT INTO waitlist (email, city, lang) VALUES ('uc@b.co', 'Muş', 'tr') RETURNING id::int AS id")).id, 3);
  const seqs = await target.db.all("SELECT suggested_id, seq FROM penpal_suggestions ORDER BY seq");
  assert.deepEqual(seqs.map((r) => r.suggested_id), [41, 7]); // öneri sırası korunur
  await target.db.run("INSERT INTO penpal_suggestions (user_id, week_key, suggested_id) VALUES (7, '2026-12-21', 3)");
  assert.equal((await target.db.get('SELECT MAX(seq)::int AS m FROM penpal_suggestions')).m, seqs[1].seq + 1);

  // --- Dolu hedefe yükleme reddedilir, hiçbir şey değişmez ---
  const before = await tableCounts(target.db);
  await assert.rejects(() => yedekYukle(target.db, file), /boş değil/);
  assert.deepEqual(await tableCounts(target.db), before);

  // Tek bir tabloda tek satır olsa da reddedilir.
  const almostEmpty = open();
  await almostEmpty.db.run("INSERT INTO rate_hits (key) VALUES ('tek-satir')");
  await assert.rejects(() => yedekYukle(almostEmpty.db, file), /boş değil/);
  assert.equal((await almostEmpty.db.get('SELECT COUNT(*)::int AS n FROM users')).n, 0);
});

test('yedek: bozuk ya da eksik dosya yüklenmez; yarıda kalan yükleme tamamen geri alınır', async () => {
  const source = open();
  await seed(source.db, source.lite);
  const file = path.join(tmpDir, '12-24-2026-saglam.json');
  await yedekAl(source.db, file);
  const good = JSON.parse(readFileSync(file, 'utf8'));

  const write = (name, value) => {
    const p = path.join(tmpDir, name);
    writeFileSync(p, typeof value === 'string' ? value : JSON.stringify(value));
    return p;
  };

  const target = open();
  await assert.rejects(() => yedekYukle(target.db, write('baska.json', { merhaba: 1 })), /yedeği değil/);

  // Satırı eksik dosya (rowCount tutmuyor)
  const short = structuredClone(good);
  short.tables.find((t) => t.name === 'cards').rows.pop();
  await assert.rejects(() => yedekYukle(target.db, write('eksik.json', short)), /dosya eksik/);

  // Yükleme ortasında hata (kullanıcısı olmayan adres): önce yüklenen tablolar da geri alınır.
  const broken = structuredClone(good);
  const addresses = broken.tables.find((t) => t.name === 'addresses');
  addresses.rows[0][0] = '99999';
  await assert.rejects(() => yedekYukle(target.db, write('bozuk.json', broken)));
  assert.equal((await target.db.get('SELECT COUNT(*)::int AS n FROM users')).n, 0);
  assert.equal((await target.db.get('SELECT COUNT(*)::int AS n FROM card_photos')).n, 0);

  // Aynı hedef hâlâ boş olduğu için sağlam dosya sonradan yüklenebilir.
  assert.equal((await yedekYukle(target.db, file)).ok, true);
  assert.equal((await target.db.get('SELECT COUNT(*)::int AS n FROM users')).n, 3);
});

test('yedek betikleri: bağlantı adresi yoksa ya da bağlanamazsa hata koduyla çıkar ve adresi yazdırmaz', () => {
  const env = { ...process.env };
  delete env.DATABASE_URL;
  const out = path.join(tmpDir, '12-24-2026-cli.json');

  for (const script of ['12-24-2026-yedek-al.mjs', '12-24-2026-yedek-yukle.mjs']) {
    const noArg = spawnSync(process.execPath, [path.join(SCRIPTS, script)], { env, encoding: 'utf8' });
    assert.equal(noArg.status, 2, script);
    assert.match(noArg.stderr, /Kullanım/);

    const noUrl = spawnSync(process.execPath, [path.join(SCRIPTS, script), out], { env, encoding: 'utf8' });
    assert.equal(noUrl.status, 1, script);
    assert.match(noUrl.stderr, /DATABASE_URL/);
  }

  // Kimsenin dinlemediği yerel bir kapı: bağlantı hemen reddedilir. Parola çıktıda görünmemeli.
  const secret = 'cok-gizli-parola-9731';
  const url = `postgres://kullanici:${secret}@127.0.0.1:1/yok`;
  const failed = spawnSync(process.execPath, [path.join(SCRIPTS, '12-24-2026-yedek-al.mjs'), out], {
    env: { ...env, DATABASE_URL: url },
    encoding: 'utf8',
  });
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /Yedek alınamadı/);
  assert.ok(!`${failed.stdout}${failed.stderr}`.includes(secret));
  assert.ok(!`${failed.stdout}${failed.stderr}`.includes(url));
});
