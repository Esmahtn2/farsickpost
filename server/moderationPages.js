// Panelin moderasyon sayfaları: sunucuda üretilen düz HTML, JavaScript yok.
// Adres, şifre özeti ya da çözülmüş veri bu sayfalarda yer almaz.
import { DATE, esc, page, panelHeader } from './waitlistPages.js';

const CARD_REASONS = { address_visible: 'Adres yüzü görünüyor', inappropriate: 'Uygunsuz içerik', spam: 'Spam', other: 'Diğer' };
const MEMBER_REASONS = { inappropriate: 'Uygunsuz davranış', spam: 'Spam', unsafe: 'Güvensiz', other: 'Diğer' };

const when = (value) => (value ? esc(DATE.format(new Date(value))) : '');
const hidden = (fields) => Object.entries(fields).map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('');

const pager = (base, query, current, count, pageSize) => {
  const pages = Math.max(1, Math.ceil(count / pageSize));
  if (pages <= 1) return '';
  const href = (n) => `${esc(base)}${esc(query({ sayfa: n }))}`;
  return `<nav class="sayfa">${current > 1 ? `<a class="dugme" href="${href(current - 1)}">Önceki</a>` : ''}<span>${current} / ${pages}</span>${current < pages ? `<a class="dugme" href="${href(current + 1)}">Sonraki</a>` : ''}</nav>`;
};

/** Askıya alma (kısa nedenle) ya da askıyı kaldırma düğmesi. */
function suspendControl({ home, keep, id, suspended, deleted, label = 'Üyeyi askıya al', liftLabel = 'Askıyı kaldır' }) {
  if (!id || deleted) return '';
  const action = `${esc(home)}/uye/${esc(id)}`;
  if (suspended) {
    return `<form method="post" action="${action}">${keep}<input type="hidden" name="islem" value="askiyi-kaldir"><button>${liftLabel}</button></form>`;
  }
  return `<details><summary class="dugme">${label}</summary><form class="satir" method="post" action="${action}">${keep}<input type="hidden" name="islem" value="askiya-al">
    <label>Kısa neden<input name="sebep" maxlength="200"></label><button class="ana">Askıya al</button></form></details>`;
}

const memberState = (suspended, deleted) => (deleted ? ' (hesabını sildi)' : suspended ? ' (askıda)' : '');

export function noAppPage({ home, current }) {
  return page('Uygulama kapalı', `${panelHeader(home, current, current === 'uyeler' ? 'Üyeler' : 'Şikâyetler')}
    <p class="bos">Uygulama tabloları henüz kurulmamış. Uygulama açıldığında üyeler ve şikâyetler burada görünür.</p>`);
}

export function reportsPage({ home, rows, totals, count, page: current, pageSize, status }) {
  const query = (extra = {}) => {
    const q = new URLSearchParams();
    if (status) q.set('durum', status);
    for (const [k, v] of Object.entries(extra)) q.set(k, v);
    return q.size ? `?${q}` : '';
  };
  const keep = hidden({ nereden: 'sikayetler', durum: status, sayfa: current });

  const item = (r) => {
    const isCard = r.tur === 'kart';
    const reason = (isCard ? CARD_REASONS : MEMBER_REASONS)[r.reason] || r.reason;
    const subject = isCard
      ? `<p>Kart <b>${esc(r.code)}</b>. Gönderen: ${esc(r.sender_email)}${memberState(r.sender_suspended, r.sender_deleted)}. Alıcı: ${esc(r.recipient_email)}${memberState(r.recipient_suspended, r.recipient_deleted)}.
          ${r.photo_path ? `Fotoğraf var: <a href="${esc(home)}/foto/${esc(r.photo_path)}" target="_blank" rel="noopener noreferrer">fotoğrafı aç</a>.` : 'Fotoğraf yok.'}</p>`
      : `<p>Üye: <b>${esc(r.member_email)}</b>, @${esc(r.member_handle)}${memberState(r.member_suspended, r.member_deleted)}.</p>`;
    const resolve = `<form method="post" action="${esc(home)}/sikayet/${isCard ? 'kart' : 'uye'}/${esc(r.id)}">${keep}<input type="hidden" name="islem" value="${r.status === 'open' ? 'cozuldu' : 'ac'}"><button${r.status === 'open' ? ' class="ana"' : ''}>${r.status === 'open' ? 'Çözüldü işaretle' : 'Yeniden aç'}</button></form>`;
    const photo = isCard && r.photo_path
      ? `<details><summary class="dugme">Fotoğrafı kaldır</summary><form method="post" action="${esc(home)}/kart/${esc(r.card_id)}/foto-kaldir">${keep}<button>Evet, fotoğrafı kalıcı sil</button></form></details>`
      : '';
    const suspend = isCard
      ? suspendControl({ home, keep, id: r.sender_id, suspended: r.sender_suspended, deleted: r.sender_deleted, label: 'Göndereni askıya al', liftLabel: 'Gönderenin askısını kaldır' }) +
        suspendControl({ home, keep, id: r.recipient_id, suspended: r.recipient_suspended, deleted: r.recipient_deleted, label: 'Alıcıyı askıya al', liftLabel: 'Alıcının askısını kaldır' })
      : suspendControl({ home, keep, id: r.member_id, suspended: r.member_suspended, deleted: r.member_deleted });
    return `<article class="kayit"><div><strong>${esc(reason)}</strong>
      <p><span class="${r.status === 'open' ? 'rejected' : 'approved'}">${r.status === 'open' ? 'Açık' : 'Çözüldü'}</span>, ${when(r.created_at)}, bildiren: ${esc(r.reporter_email)}</p>
      ${subject}${r.details ? `<p>Açıklama: ${esc(r.details)}</p>` : ''}</div>
      <div class="islem">${resolve}${photo}${suspend}</div></article>`;
  };

  return page('Şikâyetler', `${panelHeader(home, 'sikayetler', 'Şikâyetler')}
    <ul class="ozet"><li><b>${esc(totals.open)}</b>açık</li><li><b>${esc(totals.total)}</b>toplam</li></ul>
    <form class="suz" method="get" action="${esc(home)}/sikayetler">
      <label>Durum<select name="durum"><option value="">Hepsi</option><option value="open"${status === 'open' ? ' selected' : ''}>Açık</option><option value="resolved"${status === 'resolved' ? ' selected' : ''}>Çözüldü</option></select></label>
      <button class="ana">Süz</button>
    </form>
    ${rows.length ? rows.map(item).join('') : '<p class="bos">Bu süzgeçte şikâyet yok.</p>'}
    ${pager(`${home}/sikayetler`, query, current, count, pageSize)}`);
}

export function membersPage({ home, rows, totals, cards, count, page: current, pageSize, q }) {
  const query = (extra = {}) => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    for (const [k, v] of Object.entries(extra)) params.set(k, v);
    return params.size ? `?${params}` : '';
  };
  const keep = hidden({ nereden: 'uyeler', q, sayfa: current });

  const state = (u) =>
    u.deleted_at
      ? `<span class="rejected">Hesabını sildi</span>, ${when(u.deleted_at)}`
      : u.suspended_at
        ? `<span class="rejected">Askıda</span>, ${when(u.suspended_at)}${u.suspended_reason ? `, neden: ${esc(u.suspended_reason)}` : ''}`
        : u.status === 'resting'
          ? '<span class="pending">Dinleniyor</span>'
          : '<span class="approved">Aktif</span>';

  const item = (u) => {
    const reset = u.deleted_at || u.is_demo
      ? ''
      : `<form method="post" action="${esc(home)}/uye/${esc(u.id)}">${keep}<input type="hidden" name="islem" value="sifre"><button>Şifre sıfırlama bağlantısı üret</button></form>`;
    const suspend = u.is_demo ? '' : suspendControl({ home, keep, id: u.id, suspended: u.suspended_at, deleted: u.deleted_at });
    return `<article class="kayit"><div><strong>${esc(u.email)}</strong>
      <p>@${esc(u.handle)}${u.is_demo ? ', örnek hesap' : ''}, ${state(u)}, katıldı ${when(u.created_at)}</p>
      <p>${esc(u.sent)} kart gönderdi, ${esc(u.received)} kart ona yazıldı, hakkında ${esc(u.open_reports)} açık şikâyet</p></div>
      <div class="islem">${suspend}${reset}</div></article>`;
  };

  return page('Üyeler', `${panelHeader(home, 'uyeler', 'Üyeler')}
    <ul class="ozet"><li><b>${esc(totals.members)}</b>üye</li><li><b>${esc(totals.active)}</b>aktif</li><li><b>${esc(totals.resting)}</b>dinleniyor</li><li><b>${esc(totals.suspended)}</b>askıda</li><li><b>${esc(totals.deleted)}</b>hesabını sildi</li></ul>
    <ul class="ozet"><li><b>${esc(cards.traveling)}</b>kart yolda</li><li><b>${esc(cards.stamped)}</b>damgalandı</li><li><b>${esc(cards.expired)}</b>süresi doldu</li></ul>
    <form class="suz" method="get" action="${esc(home)}/uyeler">
      <label>E-posta ya da kullanıcı adı<input name="q" value="${esc(q)}" maxlength="100" autocomplete="off"></label>
      <button class="ana">Ara</button>${q ? `<a class="dugme" href="${esc(home)}/uyeler">Temizle</a>` : ''}
    </form>
    ${rows.length ? rows.map(item).join('') : '<p class="bos">Bu aramayla eşleşen üye yok.</p>'}
    ${pager(`${home}/uyeler`, query, current, count, pageSize)}`);
}

/** Şifre sıfırlama bağlantısı yalnızca bu sayfada, bir kez gösterilir. */
export function resetLinkPage({ back, email, minutes, link }) {
  return page('Şifre sıfırlama bağlantısı', `<section class="davet"><h1>Şifre sıfırlama bağlantısı</h1>
    <p><b>${esc(email)}</b> için üretildi. Bu bağlantıyı kopyalayıp ona e-postayla gönder; ${esc(minutes)} dakika geçerlidir ve bir kez çalışır.</p>
    <label>Bağlantı<textarea rows="3" readonly autofocus>${esc(link)}</textarea></label>
    <p class="hata" role="alert">Bağlantı yalnızca şimdi görünür, bu sayfadan çıkınca bir daha gösterilemez. Kaybedersen Üyeler sayfasından yenisini üretirsin.</p>
    <div class="islem"><a class="dugme" href="${esc(back)}">Üyelere dön</a></div></section>`);
}
