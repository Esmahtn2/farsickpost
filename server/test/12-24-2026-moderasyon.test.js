// Panelin moderasyon tarafı için denemeler: şikâyetler, fotoğraf kaldırma, askıya alma, üye arama,
// panelden şifre sıfırlama bağlantısı. Bekleme listesi ve uygulama, canlıdaki gibi aynı veritabanını paylaşır.
// Bellekte açılan ayrı bir PGlite (PostgreSQL) veritabanıyla çalışır; gerçek veritabanına ve data/ klasörüne dokunmaz.
// Çalıştır: node --test server/test/12-24-2026-moderasyon.test.js
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import nodeCrypto from 'node:crypto';
import express from 'express';
import { PGlite } from '@electric-sql/pglite';

const ENV_KEYS = ['DATABASE_URL', 'NODE_ENV', 'ADDRESS_KEY', 'RESEND_API_KEY', 'APP_ORIGIN'];
const savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

// Denemeler hiçbir koşulda gerçek veritabanına bağlanmaz.
delete process.env.DATABASE_URL;
delete process.env.NODE_ENV;
delete process.env.RESEND_API_KEY;
delete process.env.APP_ORIGIN;
process.env.ADDRESS_KEY = 'yalnizca-deneme-icin-adres-anahtari';

const { createDb, pgliteDriver } = await import('../db.js');
const { encryptAddress, hashPassword, hashToken } = await import('../crypto.js');
const { drawCardFor } = await import('../matching.js');
const { createAppRouter } = await import('../api.js');
const { createWaitlistRouter } = await import('../waitlist.js');
const { escapeLike } = await import('../moderation.js');

const GIZLI = 'deneme-adresi-123';
const SIFRE_PANEL = 'deneme-sifresi-123';
const SIFRE = 'uye-sifresi-12345';

const servers = [];
async function listen(app) {
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  servers.push(server);
  return `http://127.0.0.1:${server.address().port}`;
}

const lite = new PGlite();
const db = createDb(pgliteDriver(lite));
const app = express();
app.set('trust proxy', 1);
app.use('/api', createAppRouter({ db, getWaitlistDb: () => lite }));
app.use(createWaitlistRouter({ getDb: () => lite, env: { ADMIN_PATH: GIZLI, ADMIN_PASSWORD: SIFRE_PANEL } }));
const BASE = await listen(app);
const PANEL = `${BASE}/k/${GIZLI}`;
await db.ready();

after(async () => {
  for (const server of servers) await new Promise((resolve) => server.close(resolve));
  await db.close();
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

/* -------------------- Yardımcılar -------------------- */

const panelPost = (path, form = {}, cookie = '', origin = BASE) =>
  fetch(`${PANEL}${path}`, { method: 'POST', redirect: 'manual', headers: { Origin: origin, Cookie: cookie }, body: new URLSearchParams(form) });
const panelGet = (path, cookie = '') => fetch(`${PANEL}${path}`, { redirect: 'manual', headers: { Cookie: cookie } });
const COOKIE = (await panelPost('/giris', { sifre: SIFRE_PANEL })).headers.get('set-cookie').split(';')[0];
const pageText = async (path) => (await panelGet(path, COOKIE)).text();

let seq = 0;
const addressOf = (name) => ({
  recipientName: `${name} Soyad`,
  line1: `${name} Sokağı No: 12`,
  line2: '',
  postalCode: '35000',
  city: 'İzmir',
  country: 'Türkiye',
});
const userRow = (id) => db.get('SELECT * FROM users WHERE id = $1', [id]);

async function addUser(name, { email, handle } = {}) {
  seq += 1;
  const { id } = await db.get(
    `INSERT INTO users (email, password_hash, handle, display_name, city, country)
     VALUES ($1, $2, $3, $4, 'İzmir', 'TR')
     RETURNING id`,
    [email || `${name.toLowerCase()}-${seq}@deneme.example`, hashPassword(SIFRE), handle || `${name.toLowerCase()}-${seq}`, name],
  );
  await db.run('INSERT INTO addresses (user_id, encrypted_payload) VALUES ($1, $2)', [id, encryptAddress(addressOf(name))]);
  const token = `deneme-oturum-${seq}-${nodeCrypto.randomBytes(8).toString('hex')}`;
  await db.run("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '1 day')", [hashToken(token), id]);
  return { ...(await userRow(id)), token };
}

let codeSeq = 0;
async function addCard(sender, recipient, { status = 'stamped', photo = false } = {}) {
  codeSeq += 1;
  const code = `IRIS-96-M${String(codeSeq).padStart(4, '0')}`;
  let filename = null;
  if (photo) {
    filename = `1700000000000-${nodeCrypto.randomBytes(8).toString('hex')}.png`;
    await db.run('INSERT INTO card_photos (filename, mime, bytes) VALUES ($1, $2, $3)', [filename, 'image/png', Buffer.from([137, 80, 78, 71, 1, 2, 3])]);
  }
  return db.get(
    `INSERT INTO cards (code, sender_id, recipient_id, status, posted_at, stamped_at, photo_path, photo_by)
     VALUES ($1, $2, $3, $4, now(), CASE WHEN $4 = 'stamped' THEN now() ELSE NULL END, $5, $6)
     RETURNING *`,
    [code, sender.id, recipient.id, status, filename, filename ? recipient.id : null],
  );
}

let ipSeq = 0;
async function call(user, method, url, body) {
  ipSeq += 1;
  const headers = { 'X-Forwarded-For': `10.2.0.${(ipSeq % 250) + 1}` };
  if (user) headers.Cookie = `iris_session=${user.token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE}/api${url}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => null) };
}

const restEveryone = () => db.run("UPDATE users SET status = 'resting'");
/** Sayfadaki tek bir <article> parçası: içinde verilen metin geçen kayıt. */
const articleWith = (html, needle) => html.split('<article').find((part) => part.includes(needle)) || '';

/* -------------------- Erişim -------------------- */

test('panel: moderasyon sayfaları oturum ister; başka siteden gelen POST reddedilir', async () => {
  const member = await addUser('Korunan');
  const reporter = await addUser('Bildiren');
  const card = await addCard(member, reporter, { photo: true });
  await db.run("INSERT INTO card_reports (reporter_id, card_id, reason) VALUES ($1, $2, 'spam')", [reporter.id, card.id]);
  const report = await db.get('SELECT id FROM card_reports WHERE card_id = $1', [card.id]);

  // Oturumsuz: sayfalar girişe yönlenir, fotoğraf açılmaz.
  for (const path of ['/sikayetler', '/uyeler', `/foto/${card.photo_path}`]) {
    const res = await panelGet(path);
    assert.equal(res.status, 303, path);
    assert.equal(res.headers.get('location'), `/k/${GIZLI}`);
  }
  // Yanlış gizli adres: 404.
  assert.equal((await fetch(`${BASE}/k/yanlis-adres-12345/uyeler`, { headers: { Cookie: COOKIE } })).status, 404);

  const actions = [
    [`/sikayet/kart/${report.id}`, { islem: 'cozuldu' }],
    [`/kart/${card.id}/foto-kaldir`, {}],
    [`/uye/${member.id}`, { islem: 'askiya-al', sebep: 'deneme' }],
    [`/uye/${member.id}`, { islem: 'sifre' }],
  ];
  const untouched = async () => {
    assert.equal((await db.get('SELECT status FROM card_reports WHERE id = $1', [report.id])).status, 'open');
    assert.equal((await db.get('SELECT photo_path FROM cards WHERE id = $1', [card.id])).photo_path, card.photo_path);
    assert.equal((await userRow(member.id)).suspended_at, null);
    assert.equal((await db.get('SELECT COUNT(*)::int AS n FROM magic_tokens WHERE email = $1', [member.email])).n, 0);
  };
  for (const [path, form] of actions) {
    // Oturumsuz POST hiçbir şey yapmaz.
    assert.equal((await panelPost(path, form)).status, 303, path);
    // Oturum olsa da başka siteden gelen form reddedilir.
    assert.equal((await panelPost(path, form, COOKIE, 'https://kotu.example')).status, 403, path);
    // Origin başlığı hiç yoksa da reddedilir.
    const noOrigin = await fetch(`${PANEL}${path}`, { method: 'POST', redirect: 'manual', headers: { Cookie: COOKIE, 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString() });
    assert.equal(noOrigin.status, 403, path);
  }
  await untouched();
});

test('panel: her moderasyon sayfası no-store, noindex, sıkı CSP taşır ve JavaScript içermez; sayfalar arası bağlantılar var', async () => {
  for (const path of ['', '/sikayetler', '/uyeler']) {
    const res = await panelGet(path, COOKIE);
    assert.equal(res.status, 200, path);
    assert.match(res.headers.get('cache-control'), /no-store/);
    assert.match(res.headers.get('x-robots-tag'), /noindex/);
    assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    const html = await res.text();
    assert.ok(!/<script/i.test(html) && !/\son[a-z]+=/i.test(html), path);
    for (const [href, label] of [[`/k/${GIZLI}`, 'Bekleme listesi'], [`/k/${GIZLI}/sikayetler`, 'Şikâyetler'], [`/k/${GIZLI}/uyeler`, 'Üyeler']]) {
      assert.ok(html.includes(`href="${href}"`) && html.includes(`>${label}</a>`), `${path} → ${label}`);
    }
  }
});

test('panel: uygulama tabloları yoksa sayfalar bunu söyler ve tablo kurmaz', async () => {
  const empty = new PGlite();
  const bare = express();
  bare.use(createWaitlistRouter({ getDb: () => empty, env: { ADMIN_PATH: GIZLI, ADMIN_PASSWORD: SIFRE_PANEL } }));
  const base = await listen(bare);
  const cookie = (await fetch(`${base}/k/${GIZLI}/giris`, { method: 'POST', redirect: 'manual', headers: { Origin: base }, body: new URLSearchParams({ sifre: SIFRE_PANEL }) })).headers.get('set-cookie').split(';')[0];
  for (const path of ['/sikayetler', '/uyeler']) {
    const res = await fetch(`${base}/k/${GIZLI}${path}`, { headers: { Cookie: cookie } });
    assert.equal(res.status, 200);
    assert.match(await res.text(), /Uygulama tabloları henüz kurulmamış/);
  }
  const post = await fetch(`${base}/k/${GIZLI}/uye/1`, { method: 'POST', redirect: 'manual', headers: { Origin: base, Cookie: cookie }, body: new URLSearchParams({ islem: 'sifre' }) });
  assert.equal(post.status, 200);
  const tables = (await empty.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1")).rows.map((r) => r.table_name);
  assert.deepEqual(tables, ['waitlist', 'waitlist_hits']);
  await empty.close();
});

/* -------------------- Şikâyetler -------------------- */

test('şikâyetler: kart ve üye bildirimleri listelenir; çözüldü / yeniden aç ve fotoğrafı kaldır çalışır', async () => {
  const sender = await addUser('Gonderen');
  const recipient = await addUser('Alici');
  const reporter = await addUser('Sikayetci');
  const card = await addCard(sender, recipient, { photo: true });
  const plain = await addCard(recipient, sender);
  await db.run("INSERT INTO card_reports (reporter_id, card_id, reason, details) VALUES ($1, $2, 'inappropriate', 'Fotoğraf <b>uygunsuz</b>')", [reporter.id, card.id]);
  await db.run("INSERT INTO card_reports (reporter_id, card_id, reason, status) VALUES ($1, $2, 'other', 'resolved')", [reporter.id, plain.id]);
  await db.run("INSERT INTO penpal_reports (reporter_id, reported_id, reason, details) VALUES ($1, $2, 'unsafe', 'Israrcı mesaj')", [reporter.id, sender.id]);
  const cardReport = await db.get('SELECT id FROM card_reports WHERE card_id = $1', [card.id]);
  const palReport = await db.get('SELECT id FROM penpal_reports WHERE reported_id = $1', [sender.id]);

  const html = await pageText('/sikayetler');
  const cardItem = articleWith(html, card.code);
  assert.ok(cardItem, 'kart bildirimi listede olmalı');
  for (const text of ['Uygunsuz içerik', reporter.email, sender.email, recipient.email, 'Fotoğraf var', `href="/k/${GIZLI}/foto/${card.photo_path}"`, 'Fotoğrafı kaldır', 'Göndereni askıya al', 'Alıcıyı askıya al', 'Çözüldü işaretle']) {
    assert.ok(cardItem.includes(text), text);
  }
  // Üyenin yazdığı açıklama HTML olarak değil, düz yazı olarak gösterilir.
  assert.ok(cardItem.includes('Fotoğraf &lt;b&gt;uygunsuz&lt;/b&gt;') && !cardItem.includes('<b>uygunsuz</b>'));
  const palItem = articleWith(html, 'Israrcı mesaj');
  for (const text of ['Güvensiz', reporter.email, sender.email, `@${sender.handle}`, 'Üyeyi askıya al']) assert.ok(palItem.includes(text), text);
  const plainItem = articleWith(html, plain.code);
  assert.ok(plainItem.includes('Fotoğraf yok') && plainItem.includes('Yeniden aç') && !plainItem.includes('Fotoğrafı kaldır'));
  // Açık bildirimler çözülmüşlerden önce gelir.
  assert.ok(html.indexOf(card.code) < html.indexOf(plain.code) && html.indexOf('Israrcı mesaj') < html.indexOf(plain.code));
  // Adres, şifre özeti ya da oturum bilgisi sayfada yok.
  for (const secret of ['Sokağı', 'Soyad', 'scrypt:', sender.token]) assert.ok(!html.includes(secret), secret);

  // Süzgeç.
  const onlyResolved = await pageText('/sikayetler?durum=resolved');
  assert.ok(onlyResolved.includes(plain.code) && !onlyResolved.includes(card.code));
  const onlyOpen = await pageText('/sikayetler?durum=open');
  assert.ok(onlyOpen.includes(card.code) && !onlyOpen.includes(plain.code));

  // Fotoğraf panel oturumuyla açılır.
  const photo = await panelGet(`/foto/${card.photo_path}`, COOKIE);
  assert.equal(photo.status, 200);
  assert.equal(photo.headers.get('content-type'), 'image/png');
  assert.match(photo.headers.get('cache-control'), /no-store/);
  assert.equal((await photo.arrayBuffer()).byteLength, 7);
  assert.equal((await panelGet('/foto/..%2F..%2Fetc', COOKIE)).status, 404);
  assert.equal((await panelGet('/foto/1700000000000-0000000000000000.png', COOKIE)).status, 404);

  // Çözüldü işaretle, sonra yeniden aç (kart bildirimi ve üye bildirimi ayrı tablolarda).
  const resolved = await panelPost(`/sikayet/kart/${cardReport.id}`, { islem: 'cozuldu', nereden: 'sikayetler', durum: 'open', sayfa: '1' }, COOKIE);
  assert.equal(resolved.status, 303);
  assert.equal(resolved.headers.get('location'), `/k/${GIZLI}/sikayetler?durum=open&sayfa=1`);
  assert.equal((await db.get('SELECT status FROM card_reports WHERE id = $1', [cardReport.id])).status, 'resolved');
  assert.equal((await db.get('SELECT status FROM penpal_reports WHERE id = $1', [palReport.id])).status, 'open');
  await panelPost(`/sikayet/uye/${palReport.id}`, { islem: 'cozuldu' }, COOKIE);
  assert.equal((await db.get('SELECT status FROM penpal_reports WHERE id = $1', [palReport.id])).status, 'resolved');
  await panelPost(`/sikayet/kart/${cardReport.id}`, { islem: 'ac' }, COOKIE);
  await panelPost(`/sikayet/uye/${palReport.id}`, { islem: 'ac' }, COOKIE);
  assert.equal((await db.get('SELECT status FROM card_reports WHERE id = $1', [cardReport.id])).status, 'open');
  assert.equal((await db.get('SELECT status FROM penpal_reports WHERE id = $1', [palReport.id])).status, 'open');
  // Bilinmeyen tür, bozuk kimlik ya da bilinmeyen işlem hiçbir şeyi değiştirmez.
  assert.equal((await panelPost(`/sikayet/baska/${cardReport.id}`, { islem: 'cozuldu' }, COOKIE)).status, 404);
  assert.equal((await panelPost('/sikayet/kart/1;DROP', { islem: 'cozuldu' }, COOKIE)).status, 404);
  await panelPost(`/sikayet/kart/${cardReport.id}`, { islem: 'sil' }, COOKIE);
  assert.equal((await db.get('SELECT status FROM card_reports WHERE id = $1', [cardReport.id])).status, 'open');
  // Dönüş adresi dışarıya yönlendirilemez.
  const away = await panelPost(`/sikayet/kart/${cardReport.id}`, { islem: 'ac', nereden: 'https://kotu.example', durum: '//kotu.example' }, COOKIE);
  assert.equal(away.headers.get('location'), `/k/${GIZLI}/sikayetler`);

  // Fotoğrafı kaldır: karttan ayrılır, baytlar silinir, uygulamanın /uploads yolu da artık bulamaz.
  const removed = await panelPost(`/kart/${card.id}/foto-kaldir`, { nereden: 'sikayetler' }, COOKIE);
  assert.equal(removed.status, 303);
  assert.deepEqual(await db.get('SELECT photo_path, photo_by FROM cards WHERE id = $1', [card.id]), { photo_path: null, photo_by: null });
  assert.equal((await db.get('SELECT COUNT(*)::int AS n FROM card_photos WHERE filename = $1', [card.photo_path])).n, 0);
  assert.equal((await panelGet(`/foto/${card.photo_path}`, COOKIE)).status, 404);
  assert.ok(articleWith(await pageText('/sikayetler'), card.code).includes('Fotoğraf yok'));
  // İkinci kez kaldırmak hata vermez.
  assert.equal((await panelPost(`/kart/${card.id}/foto-kaldir`, {}, COOKIE)).status, 303);
});

/* -------------------- Askıya alma -------------------- */

test('askıya alma: üye giremez, eski oturumu 403 alır, çekilmez, önerilmez, duvarı kapanır; askı kalkınca geri döner', async () => {
  await restEveryone();
  const bad = await addUser('Sorunlu');
  const viewer = await addUser('Izleyen');
  // İkisi de mektup arkadaşlığına açık ve ortak dilleri var.
  await db.run(`UPDATE users SET penpal_open = 1, penpal_consent_at = now(), penpal_languages = '[{"code":"TR","level":"fluent"}]' WHERE id IN ($1, $2)`, [bad.id, viewer.id]);

  // Askıdan önce: çekilebilir.
  assert.equal((await call(bad, 'GET', '/desk')).status, 200);
  assert.equal((await call(null, 'GET', `/salon/${bad.handle}`)).status, 200);

  const res = await panelPost(`/uye/${bad.id}`, { islem: 'askiya-al', sebep: '  Uygunsuz fotoğraf\u0007  ', nereden: 'uyeler', q: 'sorunlu' }, COOKIE);
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), `/k/${GIZLI}/uyeler?q=sorunlu`);
  const row = await userRow(bad.id);
  assert.ok(row.suspended_at);
  assert.equal(row.suspended_reason, 'Uygunsuz fotoğraf');

  // Giriş: doğru şifreyle 403 "suspended"; yanlış şifre yine 401 (hesabın durumu ele verilmez).
  const login = await call(null, 'POST', '/auth/login', { email: bad.email, password: SIFRE });
  assert.equal(login.status, 403);
  assert.deepEqual(login.data, { error: 'suspended' });
  assert.equal((await call(null, 'POST', '/auth/login', { email: bad.email, password: 'yanlis-sifre-1' })).status, 401);

  // Eski oturum: giriş isteyen uçlar 403 "suspended"; /auth/me oturumsuz + askıda der.
  for (const [method, url] of [['GET', '/desk'], ['GET', '/ledger'], ['POST', '/cards/draw'], ['GET', '/account/export'], ['GET', '/penpals']]) {
    const blocked = await call(bad, method, url);
    assert.equal(blocked.status, 403, url);
    assert.deepEqual(blocked.data, { error: 'suspended' }, url);
  }
  assert.deepEqual((await call(bad, 'GET', '/auth/me')).data, { authenticated: false, devMode: true, suspended: true });
  // Oturumu olmayan biri yine 401 alır.
  assert.equal((await call(null, 'GET', '/desk')).status, 401);

  // Çekilmez ve önerilmez; duvarı 404.
  assert.deepEqual(await drawCardFor(db, await userRow(viewer.id)), { error: 'no_recipients' });
  assert.deepEqual((await call(viewer, 'GET', '/penpals')).data.suggestions, []);
  assert.equal((await call(null, 'GET', `/salon/${bad.handle}`)).status, 404);
  assert.equal((await call(viewer, 'GET', `/salon/${bad.handle}`)).status, 404);

  // Üyeler sayfası durumu ve nedeni gösterir.
  const item = articleWith(await pageText('/uyeler?q=sorunlu'), bad.email);
  assert.ok(item.includes('Askıda') && item.includes('Uygunsuz fotoğraf') && item.includes('Askıyı kaldır') && !item.includes('value="askiya-al"'));

  // Askıyı kaldır: eski oturum yeniden çalışır, giriş açılır, üye yeniden önerilir ve çekilir.
  assert.equal((await panelPost(`/uye/${bad.id}`, { islem: 'askiyi-kaldir', nereden: 'uyeler' }, COOKIE)).status, 303);
  const lifted = await userRow(bad.id);
  assert.equal(lifted.suspended_at, null);
  assert.equal(lifted.suspended_reason, '');
  assert.equal((await call(bad, 'GET', '/desk')).status, 200);
  assert.equal((await call(null, 'POST', '/auth/login', { email: bad.email, password: SIFRE })).status, 200);
  assert.deepEqual((await call(viewer, 'GET', '/penpals')).data.suggestions.map((s) => s.id), [bad.id]);
  assert.equal((await drawCardFor(db, await userRow(viewer.id))).card.recipient.handle, bad.handle);
});

/* -------------------- Üyeler -------------------- */

test('üyeler: toplamlar, arama (% ve _ düz karakter), sayımlar; adres ve şifre özeti görünmez', async () => {
  const under = await addUser('Alt', { email: 'a_b@ara.example', handle: 'alt-cizgi' });
  const similar = await addUser('Benzer', { email: 'axb@ara.example', handle: 'benzer-ad' });
  const percent = await addUser('Yuzde', { email: 'yuz%de@ara.example', handle: 'yuzde-isareti' });
  const card = await addCard(under, similar, { status: 'traveling' });
  await addCard(similar, under);
  await db.run("INSERT INTO card_reports (reporter_id, card_id, reason) VALUES ($1, $2, 'spam')", [similar.id, card.id]);
  await db.run("INSERT INTO penpal_reports (reporter_id, reported_id, reason) VALUES ($1, $2, 'spam')", [similar.id, under.id]);

  assert.equal(escapeLike('a_b%c\\d'), 'a\\_b\\%c\\\\d');

  const found = async (q) => {
    const html = await pageText(`/uyeler?q=${encodeURIComponent(q)}`);
    return [under, similar, percent].filter((u) => html.includes(`<strong>${u.email.replace('%', '%')}</strong>`)).map((u) => u.email);
  };
  assert.deepEqual(await found('a_b'), [under.email]); // "_" tek karakter joker değil
  assert.deepEqual(await found('a_b@ara.example'), [under.email]); // tam eşleşme
  assert.deepEqual(await found('A_B@ARA'), [under.email]); // büyük/küçük harf fark etmez
  assert.deepEqual(await found('ax'), [similar.email]); // baştan eşleşme
  assert.deepEqual(await found('benzer'), [similar.email]); // kullanıcı adıyla
  assert.deepEqual(await found('%'), []); // "%" her şeyi getirmez
  assert.deepEqual(await found('_'), []);
  assert.deepEqual(await found('yuz%'), [percent.email]);
  assert.deepEqual(await found('ara.example'), []); // ortadan eşleşme yok
  assert.deepEqual(await found("' OR 1=1 --"), []);

  // Satır: durum, sayımlar, açık şikâyetler (kendi bildirdiği sayılmaz).
  const html = await pageText('/uyeler?q=a_b');
  const row = articleWith(html, under.email);
  for (const text of ['@alt-cizgi', '1 kart gönderdi', '1 kart ona yazıldı', 'hakkında 2 açık şikâyet', 'Şifre sıfırlama bağlantısı üret', 'Üyeyi askıya al']) {
    assert.ok(row.includes(text), text);
  }
  assert.ok(articleWith(await pageText('/uyeler?q=axb'), similar.email).includes('hakkında 0 açık şikâyet'));
  // Arama kutusu yazılanı düz yazı olarak geri gösterir.
  assert.ok((await pageText(`/uyeler?q=${encodeURIComponent('"><b>x')}`)).includes('value="&quot;&gt;&lt;b&gt;x"'));

  // Toplamlar veritabanıyla aynı.
  const all = await pageText('/uyeler');
  const totals = await db.get(
    `SELECT COUNT(*) FILTER (WHERE deleted_at IS NULL)::int AS members,
            COUNT(*) FILTER (WHERE suspended_at IS NOT NULL)::int AS suspended,
            (SELECT COUNT(*)::int FROM cards WHERE status = 'traveling') AS traveling,
            (SELECT COUNT(*)::int FROM cards WHERE status = 'stamped') AS stamped
     FROM users`,
  );
  assert.ok(all.includes(`<b>${totals.members}</b>üye`) && all.includes(`<b>${totals.suspended}</b>askıda`));
  assert.ok(all.includes(`<b>${totals.traveling}</b>kart yolda`) && all.includes(`<b>${totals.stamped}</b>damgalandı`));
  assert.ok(all.includes('hesabını sildi') && all.includes('süresi doldu') && all.includes('dinleniyor'));

  // Adres, şifre özeti, oturum bilgisi hiçbir üye sayfasında yok.
  for (const page of [all, html]) {
    for (const secret of ['Sokağı', 'Soyad', 'scrypt:', under.token]) assert.ok(!page.includes(secret), secret);
  }
});

test('üyeler: hesabını silen üye "hesabını sildi" görünür; askıya alınamaz, şifre bağlantısı üretilemez', async () => {
  const gone = await addUser('Silinecek');
  assert.equal((await call(gone, 'DELETE', '/account', { password: SIFRE })).status, 200);
  const tomb = await userRow(gone.id);
  const item = articleWith(await pageText(`/uyeler?q=${encodeURIComponent('silindi-')}`), tomb.email);
  assert.ok(item.includes('Hesabını sildi') && !item.includes('askiya-al') && !item.includes('value="sifre"'));

  assert.equal((await panelPost(`/uye/${gone.id}`, { islem: 'askiya-al', sebep: 'x' }, COOKIE)).status, 303);
  assert.equal((await userRow(gone.id)).suspended_at, null);
  assert.equal((await panelPost(`/uye/${gone.id}`, { islem: 'sifre' }, COOKIE)).status, 303);
  assert.equal((await db.get('SELECT COUNT(*)::int AS n FROM magic_tokens WHERE email = $1', [tomb.email])).n, 0);
  // Olmayan üye ve bozuk kimlik.
  assert.equal((await panelPost('/uye/999999', { islem: 'sifre' }, COOKIE)).status, 303);
  assert.equal((await panelPost('/uye/abc', { islem: 'sifre' }, COOKIE)).status, 404);
});

test('üyeler: panelden üretilen şifre sıfırlama bağlantısı bir kez gösterilir ve onay ucuyla çalışır', async () => {
  const member = await addUser('Sifresiz');
  const res = await panelPost(`/uye/${member.id}`, { islem: 'sifre', nereden: 'uyeler', q: 'sifresiz' }, COOKIE);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control'), /no-store/);
  assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
  const html = await res.text();
  assert.ok(!html.includes('<script') && html.includes(member.email) && html.includes('60 dakika'));
  assert.ok(html.includes(`href="/k/${GIZLI}/uyeler?q=sifresiz"`));
  const token = html.match(new RegExp(`${BASE.replace(/[.]/g, '\\.')}/login\\?sifirla=([A-Za-z0-9_-]{43})`))?.[1];
  assert.ok(token, 'sayfada sıfırlama bağlantısı olmalı');

  // Veritabanında yalnızca özeti durur; üyeler sayfasında bağlantı yok.
  const stored = await db.get('SELECT token_hash, purpose, used_at FROM magic_tokens WHERE email = $1', [member.email]);
  assert.deepEqual(stored, { token_hash: hashToken(token), purpose: 'reset', used_at: null });
  assert.ok(!(await pageText('/uyeler?q=sifresiz')).includes(token));

  const ok = await call(null, 'POST', '/auth/reset/confirm', { token, password: 'panelden-yeni-sifre' });
  assert.equal(ok.status, 200);
  assert.equal((await call(member, 'GET', '/desk')).status, 401); // eski oturum kapandı
  assert.equal((await call(null, 'POST', '/auth/login', { email: member.email, password: 'panelden-yeni-sifre' })).status, 200);
  assert.equal((await call(null, 'POST', '/auth/login', { email: member.email, password: SIFRE })).status, 401);
  const again = await call(null, 'POST', '/auth/reset/confirm', { token, password: 'bir-daha-deneme-1' });
  assert.equal(again.status, 400);
  assert.deepEqual(again.data, { error: 'reset_invalid' });
});

test('bekleme listesi sayfası eskisi gibi çalışır', async () => {
  const join = await fetch(`${BASE}/api/waitlist`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'bekleyen@deneme.example', city: 'İzmir', lang: 'tr', consent: true }) });
  assert.deepEqual(await join.json(), { ok: true });
  const html = await pageText('');
  assert.ok(html.includes('<h1>Bekleme listesi</h1>') && html.includes('bekleyen@deneme.example') && html.includes('value="approved"') && html.includes('Listeyi indir'));
  assert.equal((await panelPost('/cikis', {}, COOKIE)).status, 303);
});
