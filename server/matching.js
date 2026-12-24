import crypto from 'node:crypto';
import { retryOnDeadlock } from './db.js';
import { decryptAddress, generateIrisCode } from './crypto.js';
import { pickPrompt } from './prompts.js';

// Sent by Iris özgün denge kuralları
// Çekilen kart bu kadar gün içinde "postaladım" diye işaretlenmezse iptal olur (gönderilmemiş kart).
export const POST_DAYS = 20;
// Postalanan kart, postalandığı günden bu kadar gün sonra damgalanmamışsa süresi dolar (kayıp kart).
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

/**
 * Gönderenin eşzamanlı yolda kart hakkı: slotLimitFor + iki gönderilmemiş kart kuralı.
 * Gönderilmemiş kart: süresi dolmuş ve hiç "postaladım" diye işaretlenmemiş kart.
 * Son damgalanan kartından sonra (ya da hiç damgalanan kartı yokken) 2 veya daha çok kartı
 * postalanmadan iptal olduysa hak 1'e iner; sonraki bir kartı damgalanınca olağan hak geri gelir.
 */
export async function slotLimitForSender(db, senderId) {
  const row = await db.get(
    `SELECT
       (SELECT COUNT(*)::int FROM cards WHERE sender_id = $1 AND status = 'stamped') AS stamped,
       (SELECT COUNT(*)::int FROM cards c
         WHERE c.sender_id = $1 AND c.status = 'expired' AND c.posted_at IS NULL
           AND (
             NOT EXISTS (SELECT 1 FROM cards s WHERE s.sender_id = c.sender_id AND s.status = 'stamped')
             OR COALESCE(c.expired_at, c.sent_at) >
                (SELECT MAX(s.stamped_at) FROM cards s WHERE s.sender_id = c.sender_id AND s.status = 'stamped')
           )) AS strikes`,
    [senderId],
  );
  const limit = slotLimitFor(Number(row?.stamped || 0));
  return Number(row?.strikes || 0) >= 2 ? Math.min(limit, NEW_MEMBER_SLOTS) : limit;
}

/**
 * Süresi dolan yoldaki kartları işaretler, 90 gün pasif gerçek hesapları dinlenmeye alır.
 *  - Postalanmamış kart, çekildikten POST_DAYS gün sonra iptal olur (gönderilmemiş).
 *  - Postalanmış kart, postalandıktan EXPIRY_DAYS gün sonra süresi dolmuş sayılır (kayıp).
 * İki durumda da alıcı, kart başına yalnızca bir kez +1 alma kredisi kazanır; böylece sıradaki
 * çekim ona yönelir. Gönderenin slotu, kart artık yolda olmadığı için kendiliğinden açılır.
 */
export async function reconcileExpired(db) {
  // Tek komut, tek işlem: kartı "expired" yapan UPDATE ... RETURNING hangi kartları gerçekten
  // değiştirdiyse kredi yalnızca onlar için yazılır. Aynı anda çalışan ikinci çağrı satır kilidini
  // bekler, sonra kartın artık yolda olmadığını görür ve onu atlar: kredi kart başına bir kez verilir.
  // Demo hesaplara kredi yazılmaz.
  await db.run(
    `WITH due AS (
       UPDATE cards
       SET status = 'expired', expired_at = now()
       WHERE status = 'traveling'
         AND (
           (posted_at IS NULL AND EXTRACT(EPOCH FROM (now() - sent_at)) / 86400 >= $1)
           OR (posted_at IS NOT NULL AND EXTRACT(EPOCH FROM (now() - posted_at)) / 86400 >= $2)
         )
       RETURNING recipient_id
     )
     UPDATE users u
     SET receive_credits = u.receive_credits + d.n
     FROM (SELECT recipient_id, COUNT(*)::int AS n FROM due GROUP BY recipient_id) d
     WHERE u.id = d.recipient_id AND u.is_demo = 0`,
    [POST_DAYS, EXPIRY_DAYS],
  );

  await db.run(
    `UPDATE users
     SET status = 'resting', auto_rested_at = now()
     WHERE is_demo = 0
       AND status = 'active'
       AND EXTRACT(EPOCH FROM (now() - last_seen_at)) / 86400 >= $1`,
    [INACTIVE_DAYS],
  );
}

/** Profil alanları (ad, şehir, ülke) dolu mu? Adres ayrıca aranır. */
export function hasProfileFields(user) {
  return Boolean(user && user.display_name.trim() && user.city.trim() && user.country.trim());
}

/** Kullanıcının profil + şifreli adresi eşleşmeye hazır mı? */
export async function isProfileReady(db, user) {
  if (!hasProfileFields(user)) return false;
  const addr = await db.get('SELECT encrypted_payload FROM addresses WHERE user_id = $1', [user.id]);
  return Boolean(addr?.encrypted_payload);
}

/**
 * Gönderici için yeni bir alıcı seçer ve benzersiz İris Kodu ile kart oluşturur.
 * Kurallar:
 *  - Kendisi olamaz, alıcı aktif ve adresi kayıtlı olmalı.
 *  - Dinlenen (status = 'resting') üye kart çekemez.
 *  - Yurt içi kapsamı iki yönlüdür: göndericinin match_scope = 'domestic' ise yalnızca gönderim
 *    ülkesindeki alıcılar çıkar; alıcının match_scope = 'domestic' ise yalnızca kendi ülkesinden
 *    gönderen ona kart çekebilir.
 *  - Daha önce yazılan kişi tekrar çekilmez; gönderene o sırada kartı yolda olan üye de elenir.
 *  - Karşılıklılık: receive_credits > 0 olan (kartı ulaşmış ya da kendisine yazılan kart
 *    postalanmadan/ulaşmadan düşmüş) kullanıcılar önceliklidir.
 *  - Kart "yolda" durumunda ama posted_at boş olarak oluşur: çekildi, henüz postalanmadı.
 */
export async function drawCardFor(db, sender) {
  await reconcileExpired(db);

  if (!(await isProfileReady(db, sender))) {
    return { error: 'profile_incomplete' };
  }
  // Dinlenmeyi kendisi seçen üye kart çekemez; hareketsizlikten dinlenen hesap oturumla zaten uyanır.
  if (sender.status === 'resting') {
    return { error: 'resting' };
  }

  // Yolculuk Modundaysa gönderim konumu geçici şehir/ülkedir.
  const isTravelingMode = Boolean(sender.travel_city && sender.travel_city.trim());
  const originCity = isTravelingMode ? sender.travel_city.trim() : sender.city;
  const originCountry = (isTravelingMode ? sender.travel_country : sender.country) || sender.country || 'TR';

  const prompt = pickPrompt(crypto.randomInt(0, 10000));

  // Hak sayımı, alıcı seçimi ve kartın yazılması tek işlemde yapılır. Önce gönderenin satırı kilitlenir:
  // aynı üyenin aynı anda gelen iki çekimi sıraya girer, ikincisi ilkinin kartını sayar ve hakkını aşamaz.
  // (FOR NO KEY UPDATE: aynı üyenin çekimlerini sıraya sokar, ama o üyeye kart yazan başkalarını bekletmez.)
  // İki üye aynı anda birbirini çekerse veritabanı birini iptal edebilir (kilitlenme); o çekim baştan denenir.
  return retryOnDeadlock(() =>
    db.tx(async (t) => {
    await t.get('SELECT id FROM users WHERE id = $1 FOR NO KEY UPDATE', [sender.id]);

    const counts = await t.get(
      "SELECT COUNT(*)::int AS traveling FROM cards WHERE sender_id = $1 AND status = 'traveling'",
      [sender.id],
    );
    const traveling = Number(counts?.traveling || 0);
    const limit = await slotLimitForSender(t, sender.id);

    if (traveling >= limit) {
      return { error: 'slot_limit', traveling, limit };
    }

    const params = [sender.id, originCountry];
    const scopeClause = sender.match_scope === 'domestic' ? 'AND u.country = $2' : '';

    // Yolculuk Modundaki kullanıcılar (travel_city dolu) evdeki posta kutusu dolmasın diye alıcı havuzundan hariç tutulur.
    const candidates = await t.all(
      `SELECT u.*, a.encrypted_payload
       FROM users u
       INNER JOIN addresses a ON a.user_id = u.id
       WHERE u.id != $1
         AND u.status = 'active'
         -- Askıdaki üye ve hesabını silmiş üye alıcı havuzunda yer almaz.
         AND u.suspended_at IS NULL
         AND u.deleted_at IS NULL
         AND u.travel_city = ''
         AND u.display_name != ''
         AND u.city != ''
         AND NOT EXISTS (
           -- İki üye arasında aynı yönde yalnızca bir kart: daha önce yazılan kişi tekrar çekilmez.
           SELECT 1 FROM cards c
           WHERE c.sender_id = $1 AND c.recipient_id = u.id
         )
         AND NOT EXISTS (
           SELECT 1 FROM cards c
           WHERE c.sender_id = u.id AND c.recipient_id = $1 AND c.status = 'traveling'
         )
         ${scopeClause}
         -- Alıcı yalnızca yurt içi istiyorsa, kart onun ülkesinden yola çıkmalı.
         AND (u.match_scope != 'domestic' OR u.country = $2)
       ORDER BY
         (u.receive_credits > 0) DESC,
         u.receive_credits DESC,
         u.is_demo ASC,
         u.last_seen_at DESC
       LIMIT 12`,
      params,
    );

    if (candidates.length === 0) {
      return { error: 'no_recipients' };
    }

    // En yüksek öncelikli havuzdan (ilk 4 aday arasından) rastgele seçim
    const topPool = candidates.slice(0, Math.min(4, candidates.length));
    const chosen = topPool[crypto.randomInt(0, topPool.length)];

    let code = generateIrisCode();
    while (await t.get('SELECT 1 FROM cards WHERE code = $1', [code])) {
      code = generateIrisCode();
    }

    const inserted = await t.get(
      `INSERT INTO cards (code, sender_id, recipient_id, status, origin_city, origin_country, prompt_tr, prompt_en)
       VALUES ($1, $2, $3, 'traveling', $4, $5, $6, $7)
       RETURNING id`,
      [code, sender.id, chosen.id, originCity, originCountry, prompt.tr, prompt.en],
    );
    const cardId = Number(inserted.id);

    if (chosen.receive_credits > 0) {
      // Koşul, aynı alıcıyı aynı anda çeken iki gönderende kredinin sıfırın altına inmesini önler.
      await t.run('UPDATE users SET receive_credits = receive_credits - 1 WHERE id = $1 AND receive_credits > 0', [
        chosen.id,
      ]);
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
        postedAt: null,
        postByDaysLeft: POST_DAYS,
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
    }),
  );
}

/**
 * Gönderenin "postaladım" işareti: kart yolda ve henüz işaretlenmemişse posted_at şimdi olur.
 * Yalnızca gönderen işaretleyebilir; başkasına kartın var olduğu da söylenmez (not_found).
 */
export async function markCardPosted(db, sender, cardId) {
  await reconcileExpired(db);

  const id = Number(cardId);
  // Kimlik INTEGER sütununa sığmalı; sığmayan sayı hiç olmayan kartla aynı yanıtı alır.
  if (!Number.isInteger(id) || id <= 0 || id > 2147483647) return { error: 'not_found' };

  const card = await db.get('SELECT id, sender_id, status, posted_at FROM cards WHERE id = $1', [id]);
  if (!card || card.sender_id !== sender.id) return { error: 'not_found' };
  if (card.status !== 'traveling') return { error: 'not_traveling' };
  if (card.posted_at) return { error: 'already_posted' };

  // Tek korumalı UPDATE: aynı anda gelen iki işaretten yalnızca biri satırı değiştirir.
  const res = await db.run(
    "UPDATE cards SET posted_at = now() WHERE id = $1 AND status = 'traveling' AND posted_at IS NULL RETURNING posted_at",
    [id],
  );
  if (res.rowCount !== 1) return { error: 'already_posted' };

  return { posted: { id, postedAt: res.rows[0].posted_at } };
}

/**
 * Damgalamadan önceki denetim: kod biçimi, kartın varlığı ve damgalayanın alıcı olması.
 * Hiçbir şey yazmaz; fotoğraf kaydedilmeden önce kodu reddetmek için ayrı çağrılabilir.
 */
export async function findStampableCard(db, recipient, code) {
  await reconcileExpired(db);

  const normalized = String(code || '')
    .trim()
    .toUpperCase();
  if (!/^IRIS-[A-Z0-9]{2}-[A-Z0-9]{5}$/.test(normalized)) {
    return { error: 'invalid_code' };
  }

  const card = await db.get(
    `SELECT c.*, u.display_name AS sender_name, u.city AS sender_city, u.country AS sender_country,
            (EXTRACT(EPOCH FROM (now() - c.sent_at)) / 86400)::float8 AS age_days
     FROM cards c
     INNER JOIN users u ON u.id = c.sender_id
     WHERE c.code = $1`,
    [normalized],
  );

  if (!card) return { error: 'not_found' };
  if (card.sender_id === recipient.id) return { error: 'own_card' };
  // Başkasına yazılmış kart, hiç olmayan kodla aynı yanıtı alır: kodun var olduğu söylenmez.
  if (card.recipient_id !== recipient.id) return { error: 'not_found' };
  if (card.status === 'stamped') return { error: 'already_stamped' };
  if (card.status === 'expired' && card.age_days > LATE_STAMP_DAYS) return { error: 'too_late' };

  return { card };
}

/**
 * Alıcının gelen kartı İris Kodu ile damgalaması.
 * Kart "stamped" olur, göndericinin slotu açılır ve alıcı havuzunda +1 kredi kazanır.
 * Gönderen "postaladım" diye işaretlememiş olsa da kart damgalanabilir: ulaştığına göre postalanmıştır.
 */
export async function stampCardFor(db, recipient, { code, note, photoPath }) {
  const checked = await findStampableCard(db, recipient, code);
  if (checked.error) return checked;
  const { card } = checked;

  const cleanNote = String(note || '').trim().slice(0, 600);

  const stamped = await db.tx(async (t) => {
    // "status <> 'stamped'" koşulu: aynı anda gelen iki damgadan yalnızca biri satırı değiştirir,
    // gönderene kredi de yalnızca o zaman yazılır.
    const res = await t.run(
      `UPDATE cards
       SET status = 'stamped',
           thank_you_note = $1,
           photo_by = CASE WHEN photo_path IS NULL AND $2::text IS NOT NULL THEN $3::int ELSE photo_by END,
           photo_path = COALESCE(photo_path, $2::text),
           posted_at = COALESCE(posted_at, now()),
           stamped_at = now()
       WHERE id = $4 AND status <> 'stamped'
       RETURNING photo_path, photo_by`,
      [cleanNote, photoPath || null, recipient.id, card.id],
    );
    if (res.rowCount !== 1) return null;

    // Gönderen artık alıcı havuzunda öncelik kazanır (karşılıklılık kuralı)
    await t.run('UPDATE users SET receive_credits = receive_credits + 1 WHERE id = $1', [card.sender_id]);
    return res.rows[0];
  });
  if (!stamped) return { error: 'already_stamped' };

  // İlk eklenen fotoğraf kalır: gönderen eklediyse alıcınınki kullanılmaz.
  const finalPhoto = stamped.photo_path || null;
  const photoKept = Boolean(finalPhoto) && finalPhoto !== (photoPath || null);

  return {
    stamped: {
      id: card.id,
      code: card.code,
      senderName: card.sender_name,
      senderCity: card.sender_city,
      senderCountry: card.sender_country,
      thankYouNote: cleanNote,
      photoUrl: finalPhoto ? `/uploads/${finalPhoto}` : null,
      photoKept,
      stampedAt: new Date().toISOString(),
    },
  };
}
