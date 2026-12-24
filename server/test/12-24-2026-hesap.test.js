// Hesap temelleri için denemeler: şifre sıfırlama, hesap silme (başkalarının geçmişine zarar vermeden),
// verilerimi indir, 18 yaş onayı, kaydın davetle aynı işlemde yazılması, girişte eski oturumların temizlenmesi.
// Bellekte açılan ayrı bir PGlite (PostgreSQL) veritabanıyla çalışır; gerçek veritabanına ve data/ klasörüne dokunmaz.
// Çalıştır: node --test server/test/12-24-2026-hesap.test.js
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import nodeCrypto from 'node:crypto';
import express from 'express';
import { PGlite } from '@electric-sql/pglite';

const ENV_KEYS = ['DATABASE_URL', 'NODE_ENV', 'ADDRESS_KEY', 'RESEND_API_KEY', 'APP_ORIGIN', 'MAIL_FROM'];
const savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

// Denemeler hiçbir koşulda gerçek veritabanına bağlanmaz ve gerçek e-posta göndermez.
delete process.env.DATABASE_URL;
delete process.env.NODE_ENV;
delete process.env.RESEND_API_KEY;
delete process.env.APP_ORIGIN;
process.env.ADDRESS_KEY = 'yalnizca-deneme-icin-adres-anahtari';

const { createDb, pgliteDriver } = await import('../db.js');
const { encryptAddress, hashPassword, hashToken, verifyPassword } = await import('../crypto.js');
const { drawCardFor } = await import('../matching.js');
const { createAppRouter } = await import('../api.js');
const { checkInvite, ensureSchema: ensureWaitlist } = await import('../waitlist.js');

const lite = new PGlite();
const db = createDb(pgliteDriver(lite));
const app = express();
app.set('trust proxy', 1);
app.use('/api', createAppRouter({ db, getWaitlistDb: () => lite }));
// Beklenmeyen hata: sunucudaki gibi yalnızca { error: 'generic' } döner.
app.use((err, req, res, next) => (res.headersSent ? next(err) : res.status(500).json({ error: 'generic' })));
const server = await new Promise((resolve) => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s));
});
const BASE = `http://127.0.0.1:${server.address().port}`;
await ensureWaitlist(lite);

// E-posta sağlayıcısına giden istekler yakalanır; sunucuya giden istekler olduğu gibi geçer.
const realFetch = globalThis.fetch;
const sentMail = [];
globalThis.fetch = (url, options) => {
  if (String(url).startsWith('https://api.resend.com/')) {
    sentMail.push(JSON.parse(options.body));
    return Promise.resolve(new Response('{}', { status: 200 }));
  }
  return realFetch(url, options);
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

/* -------------------- Yardımcılar -------------------- */

let seq = 0;
const SIFRE = 'eski-sifre-12345';

const addressOf = (name) => ({
  recipientName: `${name} Soyad`,
  line1: `${name} Sokağı No: 12`,
  line2: '',
  postalCode: '35000',
  city: 'İzmir',
  country: 'Türkiye',
});

const userRow = (id) => db.get('SELECT * FROM users WHERE id = $1', [id]);
const count = async (sql, params) => (await db.get(sql, params)).n;

/** Kullanıcıyı, adresini ve oturumunu doğrudan tabloya yazar; token çerez değeridir. */
async function addUser(name, { city = 'İzmir', country = 'TR', demo = 0 } = {}) {
  seq += 1;
  const { id } = await db.get(
    `INSERT INTO users (email, password_hash, handle, display_name, city, country, is_demo)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id`,
    [`${name.toLowerCase()}-${seq}@deneme.example`, hashPassword(SIFRE), `${name.toLowerCase()}-${seq}`, name, city, country, demo],
  );
  await db.run('INSERT INTO addresses (user_id, encrypted_payload) VALUES ($1, $2)', [id, encryptAddress(addressOf(name))]);
  const token = `deneme-oturum-${seq}-${nodeCrypto.randomBytes(8).toString('hex')}`;
  await db.run("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '1 day')", [
    hashToken(token),
    id,
  ]);
  return { ...(await userRow(id)), token };
}

let codeSeq = 0;
async function addCard(sender, recipient, { status = 'traveling', posted = true, photoBy = null } = {}) {
  codeSeq += 1;
  const code = `IRIS-97-H${String(codeSeq).padStart(4, '0')}`;
  let photo = null;
  if (photoBy) {
    photo = `1700000000000-${nodeCrypto.randomBytes(8).toString('hex')}.png`;
    await db.run('INSERT INTO card_photos (filename, mime, bytes) VALUES ($1, $2, $3)', [photo, 'image/png', Buffer.from([1, 2, 3])]);
  }
  return db.get(
    `INSERT INTO cards (code, sender_id, recipient_id, status, origin_city, origin_country, posted_at, stamped_at, thank_you_note, photo_path, photo_by)
     VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $7 THEN now() ELSE NULL END, CASE WHEN $4 = 'stamped' THEN now() ELSE NULL END,
             CASE WHEN $4 = 'stamped' THEN 'Teşekkürler, kart ulaştı.' ELSE '' END, $8, $9)
     RETURNING *`,
    [code, sender.id, recipient.id, status, sender.city, sender.country, posted, photo, photoBy ? photoBy.id : null],
  );
}

let ipSeq = 0;
/** Her istek ayrı IP'den gelir: hız sınırları denemeleri birbirine karıştırmasın. */
async function call(user, method, url, body, headers = {}) {
  ipSeq += 1;
  const all = { 'X-Forwarded-For': `10.1.${Math.floor(ipSeq / 250)}.${(ipSeq % 250) + 1}`, ...headers };
  if (user) all.Cookie = `iris_session=${user.token}`;
  if (body !== undefined) all['Content-Type'] = 'application/json';
  const res = await realFetch(`${BASE}/api${url}`, { method, headers: all, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    /* JSON değil */
  }
  return { status: res.status, data, text, headers: res.headers };
}

const login = (email, password) => call(null, 'POST', '/auth/login', { email, password });
const restEveryone = () => db.run("UPDATE users SET status = 'resting'");
const tokens = () => count("SELECT COUNT(*)::int AS n FROM magic_tokens WHERE purpose = 'reset'");

/** Bilinen bir sıfırlama bağlantısını doğrudan tabloya yazar (yalnızca özeti). */
async function addResetToken(email, { minutes = 60 } = {}) {
  const token = nodeCrypto.randomBytes(32).toString('base64url');
  await db.run(
    "INSERT INTO magic_tokens (token_hash, email, purpose, expires_at) VALUES ($1, $2, 'reset', now() + make_interval(mins => $3::int))",
    [hashToken(token), email, minutes],
  );
  return token;
}

/* -------------------- Şifre sıfırlama -------------------- */

test('sıfırlama isteği: yanıt hep 200; bağlantı yalnızca gerçek, açık bir hesap için üretilir', async () => {
  const real = await addUser('Gercek');
  const demo = await addUser('Ornek', { demo: 1 });
  const suspended = await addUser('Askida');
  await db.run('UPDATE users SET suspended_at = now() WHERE id = $1', [suspended.id]);
  const before = await tokens();

  for (const email of ['yok@deneme.example', 'bozuk-adres', '', demo.email, suspended.email]) {
    const res = await call(null, 'POST', '/auth/reset/request', { email });
    assert.equal(res.status, 200, email);
    assert.deepEqual(res.data, { ok: true }, email);
  }
  assert.equal(await tokens(), before, 'hesap yoksa, örnekse ya da askıdaysa bağlantı üretilmez');

  const res = await call(null, 'POST', '/auth/reset/request', { email: real.email.toUpperCase() });
  assert.equal(res.status, 200);
  assert.deepEqual(res.data, { ok: true });
  assert.equal(await tokens(), before + 1);
  const row = await db.get('SELECT * FROM magic_tokens WHERE email = $1', [real.email]);
  assert.match(row.token_hash, /^[0-9a-f]{64}$/);
  assert.equal(row.used_at, null);
  const minutes = (Date.parse(row.expires_at) - Date.now()) / 60_000;
  assert.ok(minutes > 58 && minutes <= 60, `60 dakika geçerli olmalı: ${minutes}`);
});

test('sıfırlama isteği: hesap başına 15 dakikada 3 bağlantı; sonrası yine 200 ama bağlantı üretmez', async () => {
  const user = await addUser('Sinir');
  for (let i = 0; i < 5; i += 1) {
    assert.equal((await call(null, 'POST', '/auth/reset/request', { email: user.email })).status, 200);
  }
  assert.equal(await count('SELECT COUNT(*)::int AS n FROM magic_tokens WHERE email = $1', [user.email]), 3);
  // Aynı IP'den 10 istekten sonra 429 (hesaptan bağımsız).
  const ip = { 'X-Forwarded-For': '203.0.113.77' };
  for (let i = 0; i < 10; i += 1) {
    assert.equal((await call(null, 'POST', '/auth/reset/request', { email: `yok-${i}@deneme.example` }, ip)).status, 200);
  }
  assert.equal((await call(null, 'POST', '/auth/reset/request', { email: 'yok@deneme.example' }, ip)).status, 429);
});

test('sıfırlama e-postası: bağlantı APP_ORIGIN ile başlar; yayında APP_ORIGIN yoksa e-posta gönderilmez', async () => {
  const user = await addUser('Posta');
  process.env.RESEND_API_KEY = 'deneme-anahtari';
  process.env.APP_ORIGIN = 'https://ornek.example/';
  try {
    sentMail.length = 0;
    assert.equal((await call(null, 'POST', '/auth/reset/request', { email: user.email, lang: 'en' })).status, 200);
    assert.equal(sentMail.length, 1);
    assert.deepEqual(sentMail[0].to, [user.email]);
    assert.match(sentMail[0].subject, /Reset your Sent by Iris password/);
    const token = sentMail[0].text.match(/https:\/\/ornek\.example\/login\?sifirla=([A-Za-z0-9_-]{43})/)?.[1];
    assert.ok(token, 'e-postada sıfırlama bağlantısı olmalı');
    // Veritabanında bağlantının kendisi değil, özeti durur.
    assert.ok(await db.get('SELECT 1 AS x FROM magic_tokens WHERE token_hash = $1', [hashToken(token)]));
    assert.equal(await count('SELECT COUNT(*)::int AS n FROM magic_tokens WHERE token_hash = $1', [token]), 0);

    // Olmayan hesaba e-posta gitmez.
    sentMail.length = 0;
    await call(null, 'POST', '/auth/reset/request', { email: 'yok@deneme.example' });
    assert.equal(sentMail.length, 0);

    // Bağlantı gerçek uçla çalışır.
    const ok = await call(null, 'POST', '/auth/reset/confirm', { token, password: 'postadan-yeni-sifre' });
    assert.equal(ok.status, 200);
    assert.equal((await login(user.email, 'postadan-yeni-sifre')).status, 200);

    // Yayında APP_ORIGIN yoksa bağlantının başı istekten (Host başlığından) alınmaz: e-posta gönderilmez.
    delete process.env.APP_ORIGIN;
    process.env.NODE_ENV = 'production';
    sentMail.length = 0;
    const res = await call(null, 'POST', '/auth/reset/request', { email: user.email }, { Host: 'kotu.example' });
    assert.equal(res.status, 200);
    assert.equal(sentMail.length, 0);
  } finally {
    delete process.env.NODE_ENV;
    delete process.env.RESEND_API_KEY;
    delete process.env.APP_ORIGIN;
  }
});

test('sıfırlama onayı: bir kez çalışır, oturumları kapatır, giriş yaptırmaz; süresi dolmuş, kullanılmış, uydurma bağlantı reddedilir', async () => {
  const user = await addUser('Unutkan');
  const other = await addUser('Baskasi');
  const token = await addResetToken(user.email);
  const spare = await addResetToken(user.email);

  // Kısa şifre: 400 "password"; bağlantı yanmaz.
  const short = await call(null, 'POST', '/auth/reset/confirm', { token, password: 'kisa' });
  assert.equal(short.status, 400);
  assert.deepEqual(short.data, { error: 'password' });

  const ok = await call(null, 'POST', '/auth/reset/confirm', { token, password: 'yepyeni-sifre-1' });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.data, { ok: true });
  assert.equal(ok.headers.get('set-cookie'), null, 'sıfırlama giriş yaptırmaz');

  // Bütün oturumları kapandı; başkasınınki duruyor.
  assert.equal(await count('SELECT COUNT(*)::int AS n FROM sessions WHERE user_id = $1', [user.id]), 0);
  assert.equal((await call(user, 'GET', '/desk')).status, 401);
  assert.equal((await call(other, 'GET', '/desk')).status, 200);

  // Yeni şifre geçerli, eskisi değil.
  assert.ok(verifyPassword('yepyeni-sifre-1', (await userRow(user.id)).password_hash));
  assert.equal((await login(user.email, SIFRE)).status, 401);
  assert.equal((await login(user.email, 'yepyeni-sifre-1')).status, 200);

  // Aynı bağlantı ikinci kez çalışmaz; aynı hesabın bekleyen öteki bağlantısı da geçersiz olur.
  for (const used of [token, spare]) {
    const again = await call(null, 'POST', '/auth/reset/confirm', { token: used, password: 'baska-bir-sifre-2' });
    assert.equal(again.status, 400);
    assert.deepEqual(again.data, { error: 'reset_invalid' });
  }

  // Süresi dolmuş bağlantı.
  const expired = await addResetToken(user.email, { minutes: -1 });
  const late = await call(null, 'POST', '/auth/reset/confirm', { token: expired, password: 'baska-bir-sifre-2' });
  assert.equal(late.status, 400);
  assert.deepEqual(late.data, { error: 'reset_invalid' });

  // Uydurma ya da eksik bağlantı.
  for (const bad of ['x'.repeat(43), 'kisa', '', undefined, 42, "' OR 1=1 --"]) {
    const res = await call(null, 'POST', '/auth/reset/confirm', { token: bad, password: 'baska-bir-sifre-2' });
    assert.equal(res.status, 400, String(bad));
    assert.deepEqual(res.data, { error: 'reset_invalid' }, String(bad));
  }
  assert.ok(verifyPassword('yepyeni-sifre-1', (await userRow(user.id)).password_hash), 'şifre değişmemeli');
});

/* -------------------- Hesap silme -------------------- */

test('hesap silme: şifre ister; adres, oturum ve kendi fotoğrafları gider, satır adsız kalır, başkalarının geçmişi durur', async () => {
  await restEveryone();
  const leaver = await addUser('Giden', { city: 'Bursa' });
  const sender = await addUser('Yazan');
  const friend = await addUser('Dost', { city: 'Ankara' });
  await db.run('UPDATE users SET receive_credits = 2 WHERE id = $1', [leaver.id]);

  const incoming = await addCard(sender, leaver, { posted: false }); // ona doğru yolda, henüz postalanmadı
  const sentByLeaver = await addCard(leaver, friend, { status: 'stamped', photoBy: leaver }); // fotoğrafı kendisi ekledi
  const sentToLeaver = await addCard(friend, leaver, { status: 'stamped', photoBy: friend }); // fotoğrafı dostu ekledi
  await db.run('INSERT INTO card_favorites (user_id, card_id) VALUES ($1, $2)', [leaver.id, sentToLeaver.id]);
  await addResetToken(leaver.email);
  await db.run("INSERT INTO penpal_matches (user_a, user_b, status) VALUES ($1, $2, 'open')", [leaver.id, friend.id]);
  await db.run("INSERT INTO penpal_requests (from_id, to_id, note) VALUES ($1, $2, 'Merhaba, yazışalım mı?')", [sender.id, leaver.id]);
  await db.run('INSERT INTO penpal_blocks (blocker_id, blocked_id) VALUES ($1, $2)', [leaver.id, sender.id]);

  // Ayrılmadan önce dostun defteri ve haritası.
  const ledgerBefore = (await call(friend, 'GET', '/ledger')).data;
  const atlasBefore = (await call(friend, 'GET', '/atlas')).data;
  assert.equal(ledgerBefore.sent[0].peerName, 'Giden');
  assert.equal((await call(sender, 'GET', '/desk')).data.slots.used, 1);

  // Oturum ve şifre şart.
  assert.equal((await call(null, 'DELETE', '/account', { password: SIFRE })).status, 401);
  for (const body of [{ password: 'yanlis-sifre-1' }, {}, undefined]) {
    const wrong = await call(leaver, 'DELETE', '/account', body);
    assert.equal(wrong.status, 403);
    assert.deepEqual(wrong.data, { error: 'invalid_credentials' });
  }
  assert.equal((await userRow(leaver.id)).deleted_at, null);

  const res = await call(leaver, 'DELETE', '/account', { password: SIFRE });
  assert.equal(res.status, 200);
  assert.deepEqual(res.data, { ok: true });
  assert.match(res.headers.get('set-cookie'), /iris_session=;.*Max-Age=0/);

  // Adres, oturum, favori, sıfırlama bağlantısı ve mektup arkadaşlığı kayıtları gitti.
  for (const [table, column] of [['addresses', 'user_id'], ['sessions', 'user_id'], ['card_favorites', 'user_id']]) {
    assert.equal(await count(`SELECT COUNT(*)::int AS n FROM ${table} WHERE ${column} = $1`, [leaver.id]), 0, table);
  }
  assert.equal(await count('SELECT COUNT(*)::int AS n FROM magic_tokens WHERE email = $1', [leaver.email]), 0);
  assert.equal(await count('SELECT COUNT(*)::int AS n FROM penpal_requests WHERE to_id = $1 OR from_id = $1', [leaver.id]), 0);
  assert.equal(await count('SELECT COUNT(*)::int AS n FROM penpal_blocks WHERE blocker_id = $1 OR blocked_id = $1', [leaver.id]), 0);
  assert.equal((await db.get('SELECT status FROM penpal_matches WHERE user_a = $1', [leaver.id])).status, 'closed');
  assert.deepEqual((await call(friend, 'GET', '/penpals')).data.matches, []);

  // Kendi eklediği fotoğraf silindi; dostunun eklediği duruyor.
  const afterOwn = await db.get('SELECT photo_path, photo_by FROM cards WHERE id = $1', [sentByLeaver.id]);
  assert.deepEqual(afterOwn, { photo_path: null, photo_by: null });
  assert.equal(await count('SELECT COUNT(*)::int AS n FROM card_photos WHERE filename = $1', [sentByLeaver.photo_path]), 0);
  assert.equal((await db.get('SELECT photo_path FROM cards WHERE id = $1', [sentToLeaver.id])).photo_path, sentToLeaver.photo_path);
  assert.equal(await count('SELECT COUNT(*)::int AS n FROM card_photos WHERE filename = $1', [sentToLeaver.photo_path]), 1);

  // Satır silinmedi, adsız bir kayda döndü.
  const tomb = await userRow(leaver.id);
  assert.equal(tomb.email, `silindi-${leaver.id}@silindi.invalid`);
  assert.equal(tomb.handle, `ayrilan-${leaver.id}`);
  assert.equal(tomb.password_hash, '');
  for (const field of ['display_name', 'city', 'country', 'bio', 'tastes', 'languages']) assert.equal(tomb[field], '', field);
  assert.equal(tomb.status, 'resting');
  assert.equal(tomb.salon_public, 0);
  assert.equal(tomb.penpal_open, 0);
  assert.equal(tomb.receive_credits, 0);
  assert.ok(tomb.deleted_at);
  assert.equal(await count('SELECT COUNT(*)::int AS n FROM cards WHERE sender_id = $1 OR recipient_id = $1', [leaver.id]), 3);

  // Ona doğru yolda olan kart düştü: gönderenin hakkı açıldı, gönderene "postalamadı" sayılmadı, ayrılana kredi yok.
  const dropped = await db.get('SELECT status, posted_at, expired_at FROM cards WHERE id = $1', [incoming.id]);
  assert.equal(dropped.status, 'expired');
  assert.ok(dropped.posted_at && dropped.expired_at);
  assert.equal((await call(sender, 'GET', '/desk')).data.slots.used, 0);

  // Eski oturum, eski e-posta ve yeni e-posta ile giriş yok.
  assert.equal((await call(leaver, 'GET', '/desk')).status, 401);
  assert.equal((await call(leaver, 'GET', '/auth/me')).data.authenticated, false);
  assert.equal((await login(leaver.email, SIFRE)).status, 401);
  assert.equal((await login(tomb.email, SIFRE)).status, 401);
  assert.equal((await login(tomb.email, '')).status, 400);
  // Bu adrese sıfırlama bağlantısı da üretilmez; bu alan adıyla kayıt da olunmaz.
  await call(null, 'POST', '/auth/reset/request', { email: tomb.email });
  assert.equal(await count('SELECT COUNT(*)::int AS n FROM magic_tokens WHERE email = $1', [tomb.email]), 0);
  assert.equal((await call(null, 'POST', '/auth/register', { email: 'silindi-999@silindi.invalid', password: SIFRE, adult: true })).status, 400);

  // Çekilmez: adresi geri gelse ve durumu elle aktif yapılsa bile.
  await restEveryone();
  await db.run("UPDATE users SET status = 'active', display_name = 'x', city = 'y' WHERE id = $1", [leaver.id]);
  await db.run('INSERT INTO addresses (user_id, encrypted_payload) VALUES ($1, $2)', [leaver.id, encryptAddress(addressOf('x'))]);
  const fresh = await addUser('Taze');
  assert.deepEqual(await drawCardFor(db, await userRow(fresh.id)), { error: 'no_recipients' });
  await db.run("UPDATE users SET status = 'resting', display_name = '', city = '' WHERE id = $1", [leaver.id]);
  await db.run('DELETE FROM addresses WHERE user_id = $1', [leaver.id]);

  // Duvarı yok: ne eski ne yeni kullanıcı adıyla.
  assert.equal((await call(null, 'GET', `/salon/${leaver.handle}`)).status, 404);
  assert.equal((await call(friend, 'GET', `/salon/${tomb.handle}`)).status, 404);

  // Dostun defteri eski kartları hâlâ listeler: ad boş (arayüz "Ayrılan üye" yazar), şehir ve mesafe aynı.
  const ledgerAfter = (await call(friend, 'GET', '/ledger')).data;
  assert.equal(ledgerAfter.sent.length, 1);
  assert.equal(ledgerAfter.received.length, 1);
  assert.equal(ledgerAfter.sent[0].peerName, '');
  assert.equal(ledgerAfter.received[0].peerName, '');
  for (const side of ['sent', 'received']) {
    assert.equal(ledgerAfter[side][0].code, ledgerBefore[side][0].code);
    assert.equal(ledgerAfter[side][0].peerCity, 'Bursa', side);
    assert.equal(ledgerAfter[side][0].distanceKm, ledgerBefore[side][0].distanceKm, side);
    assert.equal(ledgerAfter[side][0].thankYouNote, ledgerBefore[side][0].thankYouNote, side);
  }
  const atlasAfter = (await call(friend, 'GET', '/atlas')).data;
  assert.equal(atlasAfter.totals.totalKm, atlasBefore.totals.totalKm);
  assert.equal(atlasAfter.totals.uniqueCities, atlasBefore.totals.uniqueCities);
  assert.deepEqual(atlasAfter.routes.map((r) => [r.code, r.peerName, r.from.city, r.to.city]).sort(), atlasBefore.routes.map((r) => [r.code, '', r.from.city, r.to.city]).sort());
  assert.equal((await call(friend, 'GET', '/summary')).status, 200);
  assert.equal((await call(friend, 'GET', '/gallery')).status, 200);
  // Hiçbir yanıtta eski ad ya da e-posta kalmadı.
  for (const url of ['/ledger', '/atlas', '/gallery', '/summary', '/desk', '/penpals']) {
    const text = (await call(friend, 'GET', url)).text;
    assert.ok(!text.includes('Giden') && !text.includes(leaver.email), url);
  }
});

test('hesap silme: bekleme listesindeki kayda dokunulmaz; "ayrilan-<id>" adı doluysa yine silinir', async () => {
  const user = await addUser('Listeli');
  await lite.query("INSERT INTO waitlist (email, city, lang, status) VALUES ($1, 'İzmir', 'tr', 'approved')", [user.email]);
  // Kullanıcı adı önceden başkasında.
  const squatter = await addUser('Isgal');
  await db.run('UPDATE users SET handle = $1 WHERE id = $2', [`ayrilan-${user.id}`, squatter.id]);

  assert.equal((await call(user, 'DELETE', '/account', { password: SIFRE })).status, 200);
  const tomb = await userRow(user.id);
  assert.ok(tomb.deleted_at);
  assert.match(tomb.handle, new RegExp(`^ayrilan-${user.id}-[0-9a-f]{6}$`));
  assert.equal((await lite.query('SELECT count(*)::int AS n FROM waitlist WHERE email = $1', [user.email])).rows[0].n, 1);
});

/* -------------------- Verilerimi indir -------------------- */

test('verilerimi indir: kendi adresi var; başka üyenin e-postası ve adresi yok', async () => {
  await restEveryone();
  const me = await addUser('Sahip', { city: 'Bursa' });
  const peer = await addUser('Karsi', { city: 'Ankara' });
  const traveling = await addCard(me, peer); // şu an yazdığı kart: alıcının adresi masada görünür
  const sent = await addCard(me, peer, { status: 'stamped', photoBy: peer });
  const received = await addCard(peer, me, { status: 'stamped' });
  const incoming = await addCard(peer, me); // ona doğru yolda: kodu henüz bilmemeli
  await db.run('INSERT INTO card_favorites (user_id, card_id) VALUES ($1, $2)', [me.id, received.id]);
  await db.run("INSERT INTO user_stamps (user_id, stamp_id) VALUES ($1, 'ilk-kart')", [me.id]);
  await db.run("INSERT INTO penpal_matches (user_a, user_b, status) VALUES ($1, $2, 'open')", [me.id, peer.id]);

  assert.equal((await call(null, 'GET', '/account/export')).status, 401);
  const res = await call(me, 'GET', '/account/export');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-disposition'), 'attachment; filename="sentbyiris-verilerim.json"');
  assert.match(res.headers.get('content-type'), /application\/json/);
  assert.match(res.headers.get('cache-control'), /no-store/);

  const data = res.data;
  assert.equal(data.profile.email, me.email);
  assert.equal(data.profile.displayName, 'Sahip');
  assert.deepEqual(data.address, addressOf('Sahip'));
  assert.equal(data.settings.status, 'active');
  assert.deepEqual(data.cardsSent.map((c) => c.code).sort(), [traveling.code, sent.code].sort());
  const sentRow = data.cardsSent.find((c) => c.code === sent.code);
  assert.equal(sentRow.status, 'stamped');
  assert.equal(sentRow.toCity, 'Ankara');
  assert.equal(sentRow.fromCity, 'Bursa');
  assert.equal(sentRow.noteReceived, 'Teşekkürler, kart ulaştı.');
  assert.equal(sentRow.photoUrl, `/uploads/${sent.photo_path}`);
  assert.ok(sentRow.drawnAt && sentRow.stampedAt);
  assert.deepEqual(data.cardsReceived.map((c) => c.code), [received.code]);
  assert.equal(data.cardsReceived[0].noteWritten, 'Teşekkürler, kart ulaştı.');
  assert.equal(data.cardsReceived[0].fromCity, 'Ankara');
  assert.deepEqual(data.stamps.map((s) => s.id), ['ilk-kart']);
  assert.deepEqual(data.favorites.map((f) => f.code), [received.code]);
  assert.equal(data.penpals.matches.length, 1);
  assert.equal(data.penpals.matches[0].name, 'Karsi');

  // Karşı tarafın e-postası, adresi, şifre özeti ve yoldaki gelen kartın kodu dosyada yok.
  const peerAddress = addressOf('Karsi');
  for (const secret of [peer.email, peerAddress.recipientName, peerAddress.line1, incoming.code, 'scrypt:', 'password']) {
    assert.ok(!res.text.includes(secret), secret);
  }
});

/* -------------------- Kayıt -------------------- */

test('kayıt: 18 yaş onayı olmadan hesap açılmaz; onay zamanı saklanır', async () => {
  for (const adult of [undefined, false, 'true', 1]) {
    const res = await call(null, 'POST', '/auth/register', { email: 'genc@deneme.example', password: SIFRE, adult });
    assert.equal(res.status, 400, String(adult));
    assert.deepEqual(res.data, { error: 'adult' });
  }
  assert.equal(await count("SELECT COUNT(*)::int AS n FROM users WHERE email = 'genc@deneme.example'"), 0);

  const ok = await call(null, 'POST', '/auth/register', { email: 'yetiskin@deneme.example', password: SIFRE, adult: true });
  assert.equal(ok.status, 201);
  const row = await db.get("SELECT adult_confirmed_at FROM users WHERE email = 'yetiskin@deneme.example'");
  assert.ok(row.adult_confirmed_at);
});

/** Bekleme listesine onaylı bir kayıt ve bilinen bir davet yazar. */
async function addInvite(email) {
  const token = nodeCrypto.randomBytes(32).toString('base64url');
  await lite.query(
    "INSERT INTO waitlist (email, city, lang, status, invite_hash, invited_at) VALUES ($1, 'İzmir', 'tr', 'approved', $2, now())",
    [email, nodeCrypto.createHash('sha256').update(token).digest('hex')],
  );
  return token;
}

test('kayıt: aynı e-posta ikinci kez 409 döner ve davet kullanılmamış kalır', async () => {
  const email = 'cift@deneme.example';
  const invite = await addInvite(email);
  // Hesap önceden (davetsiz, yerelde) açılmış.
  assert.equal((await call(null, 'POST', '/auth/register', { email, password: SIFRE, adult: true })).status, 201);

  const dup = await call(null, 'POST', '/auth/register', { email, password: SIFRE, adult: true, invite });
  assert.equal(dup.status, 409);
  assert.deepEqual(dup.data, { error: 'email_taken' });
  assert.deepEqual(await checkInvite(lite, invite), { email, lang: 'tr' });
  assert.equal((await lite.query('SELECT registered_at FROM waitlist WHERE email = $1', [email])).rows[0].registered_at, null);
});

test('kayıt: aynı anda gelen iki kayıt 500 üretmez; tek hesap açılır, davet yalnızca hesabı açan kayıtla tüketilir', async () => {
  for (let round = 0; round < 4; round += 1) {
    const email = `yaris-${round}@deneme.example`;
    const invite = await addInvite(email);
    const [withInvite, without] = await Promise.all([
      call(null, 'POST', '/auth/register', { email, password: SIFRE, adult: true, invite }),
      call(null, 'POST', '/auth/register', { email, password: SIFRE, adult: true }),
    ]);
    assert.deepEqual([withInvite.status, without.status].sort(), [201, 409], `tur ${round}`);
    assert.equal(await count('SELECT COUNT(*)::int AS n FROM users WHERE email = $1', [email]), 1);
    const stillValid = Boolean(await checkInvite(lite, invite));
    assert.equal(stillValid, withInvite.status !== 201, 'davet, hesabı açmayan kayıtta yanmamalı');
  }
});

test('kayıt: hesap açılamazsa (işlem geri alınırsa) davet kullanılmamış kalır', async () => {
  const email = 'geri@deneme.example';
  const invite = await addInvite(email);
  // Kayıt sırasındaki INSERT'i bozmak için e-posta sütununa geçici bir kural konur (yalnızca bu denemede).
  await db.exec("ALTER TABLE users ADD CONSTRAINT deneme_engel CHECK (email <> 'geri@deneme.example')");
  try {
    const res = await call(null, 'POST', '/auth/register', { email, password: SIFRE, adult: true, invite });
    assert.equal(res.status, 500);
    assert.deepEqual(await checkInvite(lite, invite), { email, lang: 'tr' });
  } finally {
    await db.exec('ALTER TABLE users DROP CONSTRAINT deneme_engel');
  }
  const ok = await call(null, 'POST', '/auth/register', { email, password: SIFRE, adult: true, invite });
  assert.equal(ok.status, 201);
  assert.equal(await checkInvite(lite, invite), null);
});

/* -------------------- Giriş -------------------- */

test('giriş: başarılı girişte üyenin süresi dolmuş oturumları silinir, geçerli olanlar kalır', async () => {
  const user = await addUser('Eski');
  const other = await addUser('Oteki');
  for (const owner of [user, user, other]) {
    await db.run("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() - interval '1 hour')", [
      hashToken(nodeCrypto.randomBytes(8).toString('hex')),
      owner.id,
    ]);
  }
  assert.equal((await login(user.email, SIFRE)).status, 200);
  assert.equal(await count('SELECT COUNT(*)::int AS n FROM sessions WHERE user_id = $1 AND expires_at <= now()', [user.id]), 0);
  assert.equal(await count('SELECT COUNT(*)::int AS n FROM sessions WHERE user_id = $1', [user.id]), 2); // eski geçerli + yeni
  assert.equal(await count('SELECT COUNT(*)::int AS n FROM sessions WHERE user_id = $1 AND expires_at <= now()', [other.id]), 1);
});
