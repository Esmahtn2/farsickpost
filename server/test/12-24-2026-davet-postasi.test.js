// Onayda davet e-postası kendiliğinden gider; gitmezse panel bağlantıyı elle göndermek üzere gösterir.
import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { PGlite } from '@electric-sql/pglite';

const { createWaitlistRouter } = await import('../waitlist.js');
const GIZLI = 'deneme-gizli-yol-1';
const SIFRE = 'deneme-sifresi-123';

async function start(sendInvite) {
  const lite = new PGlite();
  const app = express();
  app.set('trust proxy', 1);
  app.use(createWaitlistRouter({ getDb: () => lite, env: { ADMIN_PATH: GIZLI, ADMIN_PASSWORD: SIFRE, APP_ORIGIN: 'https://ornek.test' }, sendInvite }));
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (p, form, cookie = '') => fetch(`${base}/k/${GIZLI}${p}`, { method: 'POST', redirect: 'manual', headers: { Origin: base, Cookie: cookie }, body: new URLSearchParams(form) });
  const join = (email, lang) => fetch(`${base}/api/waitlist`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, city: 'İzmir', lang, consent: true }) });
  const cookie = (await post('/giris', { sifre: SIFRE })).headers.get('set-cookie').split(';')[0];
  return { post, join, cookie, stop: async () => { server.close(); await lite.close(); } };
}

test('onay: davet e-postası kişinin diliyle ve sayfadaki bağlantının aynısıyla gönderilir', async () => {
  const calls = [];
  const s = await start(async (m) => { calls.push(m); return { sent: true }; });
  try {
    assert.equal((await s.join('ada@example.com', 'en')).status, 200);
    const html = await (await s.post('/kayit/1', { islem: 'approved' }, s.cookie)).text();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].to, 'ada@example.com');
    assert.equal(calls[0].lang, 'en');
    assert.match(calls[0].inviteLink, /^https:\/\/ornek\.test\/login\?davet=[A-Za-z0-9_-]{43}$/);
    assert.ok(html.includes(calls[0].inviteLink.replace(/&/g, '&amp;')));
    assert.match(html, /davet e-postası gönderildi/);
    // Bağlantıyı yenilemek de yeni bağlantıyı postalar
    await s.post('/kayit/1', { islem: 'davet' }, s.cookie);
    assert.equal(calls.length, 2);
    assert.notEqual(calls[1].inviteLink, calls[0].inviteLink);
  } finally { await s.stop(); }
});

test('onay: posta gitmezse ya da gönderici hata verirse onay yine tamamlanır ve bağlantı elle gönderilmek üzere görünür', async () => {
  for (const sender of [async () => ({ sent: false, reason: 'not_configured' }), async () => { throw new Error('ağ hatası'); }]) {
    const s = await start(sender);
    try {
      await s.join('bora@example.com', 'tr');
      const res = await s.post('/kayit/1', { islem: 'approved' }, s.cookie);
      const html = await res.text();
      assert.equal(res.status, 200);
      assert.match(html, /Davet e-postası gönderilemedi/);
      assert.match(html, /\/login\?davet=[A-Za-z0-9_-]{43}/);
    } finally { await s.stop(); }
  }
});

test('ret ve beklemeye alma posta göndermez', async () => {
  const calls = [];
  const s = await start(async (m) => { calls.push(m); return { sent: true }; });
  try {
    await s.join('cem@example.com', 'tr');
    await s.post('/kayit/1', { islem: 'rejected' }, s.cookie);
    await s.post('/kayit/1', { islem: 'pending' }, s.cookie);
    assert.equal(calls.length, 0);
  } finally { await s.stop(); }
});
