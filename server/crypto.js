import crypto from 'node:crypto';

const DEV_FALLBACK_SECRET = 'sent-by-iris-dev-only-secret-change-in-env';

const warnedDev = new Set();

function rawSecret(envKey) {
  const value = (process.env[envKey] || '').trim();
  if (value) return value;
  if (process.env.NODE_ENV === 'production') {
    throw new Error(`${envKey} ortam değişkeni üretimde zorunludur.`);
  }
  if (!warnedDev.has(envKey)) {
    warnedDev.add(envKey);
    console.warn(`UYARI: ${envKey} tanımlı değil, herkesçe bilinen geliştirme anahtarı kullanılıyor. Canlıda NODE_ENV=production ve ${envKey} ayarla.`);
  }
  return `${DEV_FALLBACK_SECRET}:${envKey}`;
}

function deriveKey(envKey) {
  return crypto.createHash('sha256').update(rawSecret(envKey)).digest();
}

/** 32 baytlık rastgele URL-güvenli token üretir. */
export function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

/** Token ve oturum anahtarlarını veritabanında düz metin yerine özet olarak saklar. */
export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/** Şifreyi rastgele tuzla scrypt kullanarak özetler ("scrypt:salt:hash"). */
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

/** Şifreyi zamanlama saldırısına dayanıklı biçimde doğrular. */
export function verifyPassword(password, stored) {
  if (!stored || !stored.startsWith('scrypt:')) return false;
  const [, salt, hex] = stored.split(':');
  // Bozuk ya da kısalmış kayıt (onaltılık değil, 64 bayt değil) hiçbir şifreyi kabul etmez.
  if (!salt || !/^[0-9a-f]{128}$/.test(hex)) return false;
  const expected = Buffer.from(hex, 'hex');
  const actual = crypto.scryptSync(String(password), salt, expected.length);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

/**
 * Fiziksel posta adresini AES-256-GCM ile şifreler.
 * Çıktı: "iv.tag.ciphertext" (base64url).
 */
export function encryptAddress(addressObj) {
  const key = deriveKey('ADDRESS_KEY');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(addressObj), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

/** Şifreli adres kaydını çözer. */
export function decryptAddress(payload) {
  if (!payload) return null;
  const parts = String(payload).split('.');
  if (parts.length !== 3) return null;
  // Anahtar try dışında alınır: üretimde ADDRESS_KEY yoksa bu bir yapılandırma hatasıdır ve
  // "adres yok" (null) gibi görünmemeli. Bozuk ya da kurcalanmış kayıt yine null döner.
  const key = deriveKey('ADDRESS_KEY');
  try {
    const [ivB64, tagB64, dataB64] = parts;
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(ivB64, 'base64url'),
    );
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64url')),
      decipher.final(),
    ]);
    return JSON.parse(decrypted.toString('utf8'));
  } catch {
    return null;
  }
}

/**
 * Benzersiz, tahmin edilmesi güç İris Kodu üretir: ör. "IRIS-26-K7M4P".
 * Karışabilen karakterler (0/O, 1/I/L) kullanılmaz ki elle yazarken okunaklı olsun.
 */
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

export function generateIrisCode() {
  const year = String(new Date().getFullYear()).slice(-2);
  const bytes = crypto.randomBytes(5);
  let suffix = '';
  for (let i = 0; i < 5; i++) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `IRIS-${year}-${suffix}`;
}
