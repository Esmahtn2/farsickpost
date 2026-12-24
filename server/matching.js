import crypto from 'node:crypto';
import { decryptAddress, generateIrisCode } from './crypto.js';
import { pickPrompt } from './prompts.js';

// Sent by Iris özgün denge kuralları
export const EXPIRY_DAYS = 60;
export const INACTIVE_DAYS = 90;
// Süresi dolan kart, yola çıkışından en çok bu kadar gün sonra damgalanabilir.
export const LATE_STAMP_DAYS = 365;
const SLOT_MILESTONES = [3, 10, 25, 50, 100]; // ilk damgadan sonra 3 slot, her eşikte +1 (en çok 8)
// Yeni üye: gönderdiği hiçbir kart henüz damgalanmadıysa aynı anda yalnızca 1 kart yolda olabilir.
// Böylece yeni açılmış bir hesap tek seferde birden çok ev adresi göremez.
const NEW_MEMBER_SLOTS = 1;

/** Tamamlanan (damgalanan) kart sayısına göre eşzamanlı yolda kart hakkı. */
export function slotLimitFor(stampedSentCount) {
  if (!(stampedSentCount > 0)) return NEW_MEMBER_SLOTS;
  let slots = 3;
  for (const milestone of SLOT_MILESTONES) {
    if (stampedSentCount >= milestone) slots += 1;
  }
  return slots;
}

/** 60 günü aşmış yolda kartları süresi dolmuş işaretler, 90 gün pasif gerçek hesapları dinlenmeye alır. */
export function reconcileExpired(db) {
  db.prepare(`
    UPDATE cards
    SET status = 'expired', expired_at = datetime('now')
    WHERE status = 'traveling'
      AND julianday('now') - julianday(sent_at) >= ?
  `).run(EXPIRY_DAYS);

  db.prepare(`
    UPDATE users
    SET status = 'resting', auto_rested_at = datetime('now')
    WHERE is_demo = 0
      AND status = 'active'
      AND julianday('now') - julianday(last_seen_at) >= ?
  `).run(INACTIVE_DAYS);
}

/** Kullanıcının profil + şifreli adresi eşleşmeye hazır mı? */
export function isProfileReady(db, user) {
  if (!user) return false;
  if (!user.display_name.trim() || !user.city.trim() || !user.country.trim()) return false;
  const addr = db.prepare('SELECT encrypted_payload FROM addresses WHERE user_id = ?').get(user.id);
  return Boolean(addr?.encrypted_payload);
}

/**
 * Gönderici için yeni bir alıcı seçer ve benzersiz İris Kodu ile kart oluşturur.
 * Kurallar:
 *  - Kendisi olamaz, alıcı aktif ve adresi kayıtlı olmalı.
 *  - Göndericinin match_scope = 'domestic' ise aynı ülke tercih edilir.
 *  - Son 60 gün içinde aynı kişiye gönderilmiş veya şu an yolda olan çift elenir.
 *  - Karşılıklılık: receive_credits > 0 olan (kartı ulaşmış) kullanıcılar önceliklidir.
 */
export function drawCardFor(db, sender) {
  reconcileExpired(db);

  if (!isProfileReady(db, sender)) {
    return { error: 'profile_incomplete' };
  }

  const counts = db
    .prepare(
      `SELECT
         SUM(CASE WHEN status = 'traveling' THEN 1 ELSE 0 END) AS traveling,
         SUM(CASE WHEN status = 'stamped' THEN 1 ELSE 0 END) AS stamped
       FROM cards WHERE sender_id = ?`,
    )
    .get(sender.id);

  const traveling = Number(counts?.traveling || 0);
  const stamped = Number(counts?.stamped || 0);
  const limit = slotLimitFor(stamped);

  if (traveling >= limit) {
    return { error: 'slot_limit', traveling, limit };
  }

  // Yolculuk Modundaysa gönderim konumu geçici şehir/ülkedir.
  const isTravelingMode = Boolean(sender.travel_city && sender.travel_city.trim());
  const originCity = isTravelingMode ? sender.travel_city.trim() : sender.city;
  const originCountry = (isTravelingMode ? sender.travel_country : sender.country) || sender.country || 'TR';

  const scopeClause = sender.match_scope === 'domestic' ? 'AND u.country = ?' : '';
  const params = [sender.id, sender.id, sender.id];
  if (sender.match_scope === 'domestic') params.push(originCountry);

  // Yolculuk Modundaki kullanıcılar (travel_city dolu) evdeki posta kutusu dolmasın diye alıcı havuzundan hariç tutulur.
  const candidates = db
    .prepare(
      `SELECT u.*, a.encrypted_payload
       FROM users u
       INNER JOIN addresses a ON a.user_id = u.id
       WHERE u.id != ?
         AND u.status = 'active'
         AND u.travel_city = ''
         AND u.display_name != ''
         AND u.city != ''
         AND NOT EXISTS (
           -- İki üye arasında aynı yönde yalnızca bir kart: daha önce yazılan kişi tekrar çekilmez.
           SELECT 1 FROM cards c
           WHERE c.sender_id = ? AND c.recipient_id = u.id
         )
         AND NOT EXISTS (
           SELECT 1 FROM cards c
           WHERE c.sender_id = u.id AND c.recipient_id = ? AND c.status = 'traveling'
         )
         ${scopeClause}
       ORDER BY
         (u.receive_credits > 0) DESC,
         u.receive_credits DESC,
         u.is_demo ASC,
         u.last_seen_at DESC
       LIMIT 12`,
    )
    .all(...params);

  if (candidates.length === 0) {
    return { error: 'no_recipients' };
  }

  // En yüksek öncelikli havuzdan (ilk 4 aday arasından) rastgele seçim
  const topPool = candidates.slice(0, Math.min(4, candidates.length));
  const chosen = topPool[crypto.randomInt(0, topPool.length)];
  const prompt = pickPrompt(crypto.randomInt(0, 10000));

  let code = generateIrisCode();
  while (db.prepare('SELECT 1 FROM cards WHERE code = ?').get(code)) {
    code = generateIrisCode();
  }

  let cardId;
  db.exec('BEGIN IMMEDIATE');
  try {
    const insert = db.prepare(`
      INSERT INTO cards (code, sender_id, recipient_id, status, origin_city, origin_country, prompt_tr, prompt_en)
      VALUES (?, ?, ?, 'traveling', ?, ?, ?, ?)
    `);
    const res = insert.run(
      code,
      sender.id,
      chosen.id,
      originCity,
      originCountry,
      prompt.tr,
      prompt.en,
    );
    cardId = Number(res.lastInsertRowid);

    if (chosen.receive_credits > 0) {
      db.prepare('UPDATE users SET receive_credits = receive_credits - 1 WHERE id = ?').run(
        chosen.id,
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return {
    card: {
      id: cardId,
      code,
      status: 'traveling',
      originCity,
      originCountry,
      prompt: { tr: prompt.tr, en: prompt.en },
      sentAt: new Date().toISOString(),
      recipient: {
        handle: chosen.handle,
        displayName: chosen.display_name,
        city: chosen.city,
        country: chosen.country,
        languages: chosen.languages,
        bio: chosen.bio,
        tastes: chosen.tastes,
        address: decryptAddress(chosen.encrypted_payload),
      },
    },
  };
}

/**
 * Alıcının gelen kartı İris Kodu ile damgalaması.
 * Kart "stamped" olur, göndericinin slotu açılır ve alıcı havuzunda +1 kredi kazanır.
 */
export function stampCardFor(db, recipient, { code, note, photoPath }) {
  reconcileExpired(db);

  const normalized = String(code || '')
    .trim()
    .toUpperCase();
  if (!/^IRIS-[A-Z0-9]{2}-[A-Z0-9]{5}$/.test(normalized)) {
    return { error: 'invalid_code' };
  }

  const card = db
    .prepare(
      `SELECT c.*, u.display_name AS sender_name, u.city AS sender_city, u.country AS sender_country,
              julianday('now') - julianday(c.sent_at) AS age_days
       FROM cards c
       INNER JOIN users u ON u.id = c.sender_id
       WHERE c.code = ?`,
    )
    .get(normalized);

  if (!card) return { error: 'not_found' };
  if (card.sender_id === recipient.id) return { error: 'own_card' };
  if (card.recipient_id !== recipient.id) return { error: 'not_recipient' };
  if (card.status === 'stamped') return { error: 'already_stamped' };
  if (card.status === 'expired' && card.age_days > LATE_STAMP_DAYS) return { error: 'too_late' };

  const cleanNote = String(note || '').trim().slice(0, 600);
  // İlk eklenen fotoğraf kalır: gönderen eklediyse alıcınınki kullanılmaz.
  const finalPhoto = card.photo_path || photoPath || null;

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`
      UPDATE cards
      SET status = 'stamped',
          thank_you_note = ?,
          photo_by = CASE WHEN photo_path IS NULL AND ? IS NOT NULL THEN ? ELSE photo_by END,
          photo_path = COALESCE(photo_path, ?),
          stamped_at = datetime('now')
      WHERE id = ?
    `).run(cleanNote, photoPath || null, recipient.id, photoPath || null, card.id);

    // Gönderen artık alıcı havuzunda öncelik kazanır (karşılıklılık kuralı)
    db.prepare('UPDATE users SET receive_credits = receive_credits + 1 WHERE id = ?').run(
      card.sender_id,
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return {
    stamped: {
      id: card.id,
      code: card.code,
      senderName: card.sender_name,
      senderCity: card.sender_city,
      senderCountry: card.sender_country,
      thankYouNote: cleanNote,
      photoUrl: finalPhoto ? `/uploads/${finalPhoto}` : null,
      photoKept: Boolean(card.photo_path),
      stampedAt: new Date().toISOString(),
    },
  };
}
