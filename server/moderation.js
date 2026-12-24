/**
 * Yönetim panelinin moderasyon tarafı: şikâyetler ve üyeler.
 * Bekleme listesi panelinin yönlendiricisine takılır (server/waitlist.js); oradaki oturum denetimi,
 * Origin denetimi, güvenlik başlıkları ve "JavaScript yok" kuralı buradaki her sayfa için de geçerlidir.
 *
 * Panelde adres, şifre özeti ya da çözülmüş veri ASLA gösterilmez.
 * Uygulama tabloları bekleme listesiyle aynı PostgreSQL veritabanındadır; uygulama henüz açılmadıysa
 * (tablolar yoksa) sayfalar bunu söyler, hiçbir tablo kurmaz.
 */
import { hashToken, randomToken } from './crypto.js';
import { ADDITIVE_COLUMNS } from './db.js';
import { membersPage, noAppPage, reportsPage, resetLinkPage } from './moderationPages.js';

const PAGE_SIZE = 50;
const RESET_MINUTES = 60;
const PHOTO_NAME_RE = /^[a-z0-9-]{1,80}\.(jpg|png|webp)$/;
const ID_RE = /^\d{1,9}$/;

// Uygulama tabloları kuruluysa, sonradan eklenen sütunlar bağlantı başına bir kez tamamlanır
// (yalnızca "ADD COLUMN IF NOT EXISTS": var olan veriye dokunmaz).
const prepared = new WeakMap();
async function appTablesReady(d) {
  const { rows } = await d.query("SELECT to_regclass('users') IS NOT NULL AS var");
  if (!rows[0]?.var) return false;
  if (!prepared.has(d)) {
    const setup = (async () => {
      for (const sql of ADDITIVE_COLUMNS) await d.query(sql);
    })();
    prepared.set(d, setup);
    setup.catch(() => prepared.delete(d));
  }
  await prepared.get(d);
  return true;
}

/** LIKE kalıbındaki özel karakterleri (%, _, \) düz karaktere çevirir. */
export const escapeLike = (text) => String(text).replace(/[\\%_]/g, (c) => `\\${c}`);

const pageOf = (value) => Math.max(1, Math.min(10_000, Number.parseInt(value, 10) || 1));

/**
 * panel: /k/:gizli altındaki yönlendirici (oturum denetiminden SONRA çağrılır).
 * guard: veritabanını açıp hatayı yakalayan sarmalayıcı; home(): panelin adresi;
 * linkOrigin(req): üretilen bağlantıların başı (APP_ORIGIN ya da panelin açıldığı adres).
 */
export function mountModeration(panel, { guard, home, linkOrigin }) {
  const notFound = (res) => res.status(404).type('text/plain').send('Not found');
  // Uygulama tabloları yoksa sayfa bunu söyler.
  const withApp = (current, fn) =>
    guard(async (req, res, d) => {
      if (!(await appTablesReady(d))) return res.send(noAppPage({ home: home(), current }));
      return fn(req, res, d);
    });

  // İşlemden sonra dönülecek sayfa: yalnızca bilinen iki sayfa ve bilinen alanlar.
  const backUrl = (body) => {
    const q = new URLSearchParams();
    if (body?.nereden === 'uyeler') {
      if (body.q) q.set('q', String(body.q).slice(0, 100));
      if (body.sayfa) q.set('sayfa', String(pageOf(body.sayfa)));
      return `${home()}/uyeler${q.size ? `?${q}` : ''}`;
    }
    if (['open', 'resolved'].includes(body?.durum)) q.set('durum', body.durum);
    if (body?.sayfa) q.set('sayfa', String(pageOf(body.sayfa)));
    return `${home()}/sikayetler${q.size ? `?${q}` : ''}`;
  };

  /* ---------- Şikâyetler ---------- */
  const REPORTS = `
    SELECT 'kart' AS tur, r.id, r.created_at, r.reason, r.details, r.status, rep.email AS reporter_email,
           c.id AS card_id, c.code, c.photo_path,
           s.id AS sender_id, s.email AS sender_email, s.suspended_at AS sender_suspended, s.deleted_at AS sender_deleted,
           rc.id AS recipient_id, rc.email AS recipient_email, rc.suspended_at AS recipient_suspended, rc.deleted_at AS recipient_deleted,
           NULL::int AS member_id, NULL::text AS member_email, NULL::text AS member_handle,
           NULL::timestamptz AS member_suspended, NULL::timestamptz AS member_deleted
    FROM card_reports r
    INNER JOIN users rep ON rep.id = r.reporter_id
    INNER JOIN cards c ON c.id = r.card_id
    INNER JOIN users s ON s.id = c.sender_id
    INNER JOIN users rc ON rc.id = c.recipient_id
    UNION ALL
    SELECT 'uye', r.id, r.created_at, r.reason, r.details, r.status, rep.email,
           NULL::int, NULL::text, NULL::text,
           NULL::int, NULL::text, NULL::timestamptz, NULL::timestamptz,
           NULL::int, NULL::text, NULL::timestamptz, NULL::timestamptz,
           m.id, m.email, m.handle, m.suspended_at, m.deleted_at
    FROM penpal_reports r
    INNER JOIN users rep ON rep.id = r.reporter_id
    INNER JOIN users m ON m.id = r.reported_id`;

  panel.get('/sikayetler', withApp('sikayetler', async (req, res, d) => {
    const status = ['open', 'resolved'].includes(req.query.durum) ? req.query.durum : '';
    const page = pageOf(req.query.sayfa);
    const where = status ? 'WHERE x.status = $1' : '';
    const params = status ? [status] : [];
    const totals = (await d.query(`SELECT count(*) AS total, count(*) FILTER (WHERE x.status = 'open') AS open FROM (${REPORTS}) x`)).rows[0];
    const count = Number((await d.query(`SELECT count(*) AS n FROM (${REPORTS}) x ${where}`, params)).rows[0].n);
    // Açık şikâyetler önce, sonra en yeniden eskiye.
    const { rows } = await d.query(
      `SELECT * FROM (${REPORTS}) x ${where}
       ORDER BY (x.status = 'open') DESC, x.created_at DESC, x.id DESC
       LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
      params,
    );
    res.send(reportsPage({ home: home(), rows, totals, count, page, pageSize: PAGE_SIZE, status }));
  }));

  // Şikâyeti çözüldü işaretle ya da yeniden aç. tur: kart | uye.
  panel.post('/sikayet/:tur/:id', withApp('sikayetler', async (req, res, d) => {
    const table = { kart: 'card_reports', uye: 'penpal_reports' }[req.params.tur];
    const next = { cozuldu: 'resolved', ac: 'open' }[req.body?.islem];
    if (!table || !ID_RE.test(req.params.id)) return notFound(res);
    if (next) await d.query(`UPDATE ${table} SET status = $1 WHERE id = $2`, [next, req.params.id]);
    return res.redirect(303, backUrl(req.body));
  }));

  // Şikâyet edilen kartın fotoğrafını kaldırır: önce karttan ayrılır, sonra baytlar silinir.
  panel.post('/kart/:id/foto-kaldir', withApp('sikayetler', async (req, res, d) => {
    if (!ID_RE.test(req.params.id)) return notFound(res);
    const card = (await d.query('SELECT photo_path FROM cards WHERE id = $1', [req.params.id])).rows[0];
    if (card?.photo_path) {
      await d.query('UPDATE cards SET photo_path = NULL, photo_by = NULL WHERE id = $1', [req.params.id]);
      await d.query('DELETE FROM card_photos WHERE filename = $1', [card.photo_path]);
    }
    return res.redirect(303, backUrl(req.body));
  }));

  // Şikâyet edilen fotoğrafı panel oturumuyla açar (uygulamanın /uploads yolu kapalı olsa da çalışır).
  panel.get('/foto/:filename', withApp('sikayetler', async (req, res, d) => {
    const filename = String(req.params.filename || '');
    if (!PHOTO_NAME_RE.test(filename)) return notFound(res);
    const row = (await d.query('SELECT mime, bytes FROM card_photos WHERE filename = $1', [filename])).rows[0];
    if (!row || !['image/jpeg', 'image/png', 'image/webp'].includes(row.mime)) return notFound(res);
    const bytes = Buffer.from(row.bytes);
    res.setHeader('Content-Type', row.mime);
    res.setHeader('Content-Length', String(bytes.length));
    return res.end(bytes);
  }));

  /* ---------- Üyeler ---------- */
  panel.get('/uyeler', withApp('uyeler', async (req, res, d) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase().slice(0, 100) : '';
    const page = pageOf(req.query.sayfa);
    // E-posta ya da kullanıcı adı: tam ya da baştan eşleşme. %, _ ve \ düz karakter sayılır.
    const where = q ? "WHERE lower(u.email) LIKE $1 ESCAPE '\\' OR lower(u.handle) LIKE $1 ESCAPE '\\'" : '';
    const params = q ? [`${escapeLike(q)}%`] : [];
    const totals = (await d.query(
      `SELECT count(*) FILTER (WHERE deleted_at IS NULL AND is_demo = 0) AS members,
              count(*) FILTER (WHERE deleted_at IS NULL AND is_demo = 0 AND suspended_at IS NULL AND status = 'active') AS active,
              count(*) FILTER (WHERE deleted_at IS NULL AND is_demo = 0 AND suspended_at IS NULL AND status = 'resting') AS resting,
              count(*) FILTER (WHERE deleted_at IS NULL AND suspended_at IS NOT NULL) AS suspended,
              count(*) FILTER (WHERE deleted_at IS NOT NULL) AS deleted
       FROM users`,
    )).rows[0];
    const cards = (await d.query(
      `SELECT count(*) FILTER (WHERE status = 'traveling') AS traveling,
              count(*) FILTER (WHERE status = 'stamped') AS stamped,
              count(*) FILTER (WHERE status = 'expired') AS expired
       FROM cards`,
    )).rows[0];
    const count = Number((await d.query(`SELECT count(*) AS n FROM users u ${where}`, params)).rows[0].n);
    const { rows } = await d.query(
      `SELECT u.id, u.email, u.handle, u.status, u.is_demo, u.created_at, u.suspended_at, u.suspended_reason, u.deleted_at,
              (SELECT count(*) FROM cards c WHERE c.sender_id = u.id) AS sent,
              (SELECT count(*) FROM cards c WHERE c.recipient_id = u.id) AS received,
              (SELECT count(*) FROM card_reports r INNER JOIN cards c ON c.id = r.card_id
                WHERE r.status = 'open' AND r.reporter_id <> u.id AND (c.sender_id = u.id OR c.recipient_id = u.id))
              + (SELECT count(*) FROM penpal_reports r WHERE r.status = 'open' AND r.reported_id = u.id) AS open_reports
       FROM users u ${where}
       ORDER BY u.id DESC
       LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
      params,
    );
    res.send(membersPage({ home: home(), rows, totals, cards, count, page, pageSize: PAGE_SIZE, q }));
  }));

  // Üye işlemleri: askıya al (kısa nedenle), askıyı kaldır, şifre sıfırlama bağlantısı üret.
  panel.post('/uye/:id', withApp('uyeler', async (req, res, d) => {
    if (!ID_RE.test(req.params.id)) return notFound(res);
    const id = Number(req.params.id);
    const action = req.body?.islem;
    const back = backUrl(req.body);

    if (action === 'askiya-al') {
      const reason = String(req.body?.sebep ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 200);
      // Var olan oturumlar silinmez: askıdaki üye girişte ve açık sayfalarında nedenini görebilsin diye
      // oturum ara katmanı onu "askıda" olarak tanır. Örnek ve silinmiş hesaplar askıya alınmaz.
      await d.query(
        'UPDATE users SET suspended_at = now(), suspended_reason = $1 WHERE id = $2 AND suspended_at IS NULL AND deleted_at IS NULL AND is_demo = 0',
        [reason, id],
      );
    } else if (action === 'askiyi-kaldir') {
      await d.query("UPDATE users SET suspended_at = NULL, suspended_reason = '' WHERE id = $1 AND suspended_at IS NOT NULL", [id]);
    } else if (action === 'sifre') {
      const user = (await d.query('SELECT email FROM users WHERE id = $1 AND deleted_at IS NULL AND is_demo = 0', [id])).rows[0];
      if (user) {
        // Bağlantı yalnızca bu sayfada, bir kez görünür (no-store); veritabanında yalnızca özeti durur.
        const token = randomToken(32);
        await d.query(
          `INSERT INTO magic_tokens (token_hash, email, purpose, expires_at)
           VALUES ($1, $2, 'reset', now() + make_interval(mins => ${RESET_MINUTES}))`,
          [hashToken(token), user.email],
        );
        return res.send(resetLinkPage({ back, email: user.email, minutes: RESET_MINUTES, link: `${linkOrigin(req)}/login?sifirla=${token}` }));
      }
    }
    return res.redirect(303, back);
  }));
}
