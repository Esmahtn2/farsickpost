// server/crypto.js için davranış sabitleme denemeleri. Dışarıya bağlanmaz, diske yazmaz.
// Çalıştır: node --test server/test/12-24-2026-crypto.test.js
import test, { after, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  decryptAddress,
  encryptAddress,
  generateIrisCode,
  hashPassword,
  verifyPassword,
} from '../crypto.js';

const TEST_KEY = 'yalnizca-deneme-icin-adres-anahtari';
const saved = { ADDRESS_KEY: process.env.ADDRESS_KEY, NODE_ENV: process.env.NODE_ENV };

function restore(name, value) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

beforeEach(() => {
  process.env.ADDRESS_KEY = TEST_KEY;
  restore('NODE_ENV', saved.NODE_ENV);
});
afterEach(() => {
  process.env.ADDRESS_KEY = TEST_KEY;
  restore('NODE_ENV', saved.NODE_ENV);
});
after(() => {
  restore('ADDRESS_KEY', saved.ADDRESS_KEY);
  restore('NODE_ENV', saved.NODE_ENV);
});

const ADDRESS = {
  recipientName: 'Işıl Çağlayan',
  line1: 'Gül Sokağı No: 7 Daire: 3',
  line2: 'Kuzguncuk / Üsküdar',
  postalCode: '34674',
  city: 'İstanbul',
  country: 'Türkiye',
};

/** Yükün bir parçasında tek bir baytı bozar (base64url dolgu bitlerine takılmadan). */
function flipByte(payload, partIndex) {
  const parts = payload.split('.');
  const bytes = Buffer.from(parts[partIndex], 'base64url');
  bytes[0] ^= 0x01;
  parts[partIndex] = bytes.toString('base64url');
  return parts.join('.');
}

test('adres: şifrele ve çöz aynı nesneyi verir', () => {
  const payload = encryptAddress(ADDRESS);
  assert.deepEqual(decryptAddress(payload), ADDRESS);
});

test('adres: yük "iv.tag.veri" biçimindedir ve düz metin içermez', () => {
  const payload = encryptAddress(ADDRESS);
  const parts = payload.split('.');
  assert.equal(parts.length, 3);
  for (const part of parts) assert.match(part, /^[A-Za-z0-9_-]+$/);
  assert.equal(Buffer.from(parts[0], 'base64url').length, 12);
  assert.equal(Buffer.from(parts[1], 'base64url').length, 16);
  assert.ok(!payload.includes('34674'));
  assert.ok(!Buffer.from(parts[2], 'base64url').toString('utf8').includes('Kuzguncuk'));
});

test('adres: aynı adres her seferinde farklı yük üretir (rastgele IV)', () => {
  const a = encryptAddress(ADDRESS);
  const b = encryptAddress(ADDRESS);
  assert.notEqual(a, b);
  assert.deepEqual(decryptAddress(a), decryptAddress(b));
});

test('adres: IV, etiket ya da verisi bozulmuş yük null döner', () => {
  const payload = encryptAddress(ADDRESS);
  assert.equal(decryptAddress(flipByte(payload, 0)), null);
  assert.equal(decryptAddress(flipByte(payload, 1)), null);
  assert.equal(decryptAddress(flipByte(payload, 2)), null);
});

test('adres: kısaltılmış doğrulama etiketi kabul edilmez', () => {
  const [iv, tag, data] = encryptAddress(ADDRESS).split('.');
  for (const len of [4, 8, 12]) {
    const short = Buffer.from(tag, 'base64url').subarray(0, len).toString('base64url');
    assert.equal(decryptAddress(`${iv}.${short}.${data}`), null);
  }
});

test('adres: başka anahtarla şifrelenmiş yük çözülmez', () => {
  const payload = encryptAddress(ADDRESS);
  process.env.ADDRESS_KEY = 'bambaska-bir-anahtar';
  assert.equal(decryptAddress(payload), null);
  process.env.ADDRESS_KEY = TEST_KEY;
  assert.deepEqual(decryptAddress(payload), ADDRESS);
});

test('adres: biçimi bozuk yük null döner, hata fırlatmaz', () => {
  for (const bad of [null, undefined, '', 'abc', 'a.b', 'a.b.c.d', '..', 'a.b.c', 123, {}, '!!!.???.***']) {
    assert.equal(decryptAddress(bad), null, `beklenen null: ${JSON.stringify(bad)}`);
  }
});

test('üretim: ADDRESS_KEY yoksa encryptAddress hata fırlatır', () => {
  process.env.NODE_ENV = 'production';
  delete process.env.ADDRESS_KEY;
  assert.throws(() => encryptAddress(ADDRESS), /ADDRESS_KEY/);
  process.env.ADDRESS_KEY = '   ';
  assert.throws(() => encryptAddress(ADDRESS), /ADDRESS_KEY/);
});

test('üretim: ADDRESS_KEY yoksa decryptAddress null dönmez, hata fırlatır', () => {
  const payload = encryptAddress(ADDRESS);
  process.env.NODE_ENV = 'production';
  delete process.env.ADDRESS_KEY;
  assert.throws(() => decryptAddress(payload), /ADDRESS_KEY/);
  process.env.ADDRESS_KEY = '   ';
  assert.throws(() => decryptAddress(payload), /ADDRESS_KEY/);
  // Boş ya da biçimi bozuk kayıt anahtara hiç bakmadan null döner.
  assert.equal(decryptAddress(''), null);
  assert.equal(decryptAddress('tek-parca'), null);
});

test('üretim: anahtar varken kurcalanmış kayıt yine null döner', () => {
  process.env.NODE_ENV = 'production';
  const [iv, tag, data] = encryptAddress(ADDRESS).split('.');
  const flipped = (data[0] === 'A' ? 'B' : 'A') + data.slice(1);
  assert.equal(decryptAddress(`${iv}.${tag}.${flipped}`), null);
});

test('geliştirme: ADDRESS_KEY yoksa uyarı verip yedek anahtarla çalışır', (t) => {
  t.mock.method(console, 'warn', () => {});
  process.env.NODE_ENV = 'development';
  delete process.env.ADDRESS_KEY;
  const payload = encryptAddress(ADDRESS);
  assert.deepEqual(decryptAddress(payload), ADDRESS);
  // Gerçek anahtar takılınca yedek anahtarla yazılmış kayıt okunmaz.
  process.env.ADDRESS_KEY = TEST_KEY;
  assert.equal(decryptAddress(payload), null);
});

test('şifre: özet "scrypt:tuz:özet" biçimindedir ve her seferinde farklı tuz alır', () => {
  const a = hashPassword('dogru-at-pil-zimba');
  const b = hashPassword('dogru-at-pil-zimba');
  assert.match(a, /^scrypt:[0-9a-f]{32}:[0-9a-f]{128}$/);
  assert.notEqual(a, b);
  assert.ok(!a.includes('dogru-at-pil-zimba'));
});

test('şifre: doğru şifre geçer, yanlış şifre geçmez', () => {
  const stored = hashPassword('Gizli-Şifre-123');
  assert.equal(verifyPassword('Gizli-Şifre-123', stored), true);
  assert.equal(verifyPassword('gizli-şifre-123', stored), false);
  assert.equal(verifyPassword('Gizli-Şifre-123 ', stored), false);
  assert.equal(verifyPassword('', stored), false);
});

test('şifre: biçimi bozuk kayıt hiçbir şifreyi kabul etmez', () => {
  const good = hashPassword('herhangi-bir-sifre');
  const [, salt, hex] = good.split(':');
  const bads = ['', null, undefined, 'duz-metin', 'scrypt:', 'scrypt:tuz', 'scrypt:tuz:', 'scrypt::abcd', `bcrypt:${salt}:${hex}`];
  for (const bad of bads) {
    assert.equal(verifyPassword('herhangi-bir-sifre', bad), false, `beklenen false: ${JSON.stringify(bad)}`);
  }
  // Tuzu ya da özeti değişmiş kayıt da geçmez.
  const flipped = (hex[0] === '0' ? '1' : '0') + hex.slice(1);
  assert.equal(verifyPassword('herhangi-bir-sifre', `scrypt:${salt}00:${hex}`), false);
  assert.equal(verifyPassword('herhangi-bir-sifre', `scrypt:${salt}:${flipped}`), false);
});

test(
  'şifre: özeti onaltılık olmayan kayıt hiçbir şifreyi kabul etmemeli',
  () => {
    assert.equal(verifyPassword('herhangi', 'scrypt:tuz:zz'), false);
    assert.equal(verifyPassword('herhangi', 'scrypt:tuz:0'), false);
  },
);

test('İris Kodu: IRIS-YY-XXXXX biçiminde, karışan karakter (0/O/1/I/L) yok', () => {
  const year = String(new Date().getFullYear()).slice(-2);
  const seen = new Set();
  for (let i = 0; i < 2000; i++) {
    const code = generateIrisCode();
    assert.match(code, /^IRIS-\d{2}-[2-9A-HJKMNP-Z]{5}$/);
    assert.equal(code.slice(5, 7), year);
    assert.doesNotMatch(code.slice(8), /[01OIL]/);
    // Damgalama ucunun kabul ettiği biçimle uyumlu olmalı (server/matching.js).
    assert.match(code, /^IRIS-[A-Z0-9]{2}-[A-Z0-9]{5}$/);
    seen.add(code);
  }
  // 31^5 olasılık içinde 2000 kodun neredeyse tamamı farklı olmalı.
  assert.ok(seen.size > 1990, `beklenenden çok tekrar: ${seen.size}`);
});
