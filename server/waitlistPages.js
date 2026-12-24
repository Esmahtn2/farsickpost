// Panelin sayfaları: sunucuda üretilen düz HTML, JavaScript yok.
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const LABELS = { pending: 'Bekliyor', approved: 'Onaylı', rejected: 'Reddedildi' };
export const DATE = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' });

const STYLE = `
  :root { --zemin: #101a2e; --yuzey: #18253f; --cizgi: #2d3d5e; --yazi: #edf1f8; --soluk: #a9b6cf; --muhur: #b3272a; --onay: #8fd0a5; --red: #f0a09a; }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--zemin); color: var(--yazi); font: 16px/1.5 system-ui, sans-serif; }
  main { max-width: 1080px; margin: 0 auto; padding: 32px 20px 64px; }
  h1 { font: 500 28px/1.2 Georgia, serif; margin: 0; }
  header { display: flex; justify-content: space-between; align-items: center; gap: 16px; }
  .ozet { display: flex; flex-wrap: wrap; gap: 8px 32px; margin: 20px 0 28px; padding: 0; list-style: none; color: var(--soluk); }
  .ozet b { color: var(--yazi); font-size: 22px; font-variant-numeric: tabular-nums; margin-right: 6px; }
  form.suz { display: flex; flex-wrap: wrap; gap: 10px; align-items: end; margin-bottom: 20px; }
  label { display: grid; gap: 4px; font-size: 14px; color: var(--soluk); }
  select, input { font: inherit; color: var(--yazi); background: var(--yuzey); border: 1px solid var(--cizgi); border-radius: 6px; padding: 9px 11px; min-height: 42px; }
  button, .dugme { font: inherit; font-size: 14px; color: var(--yazi); background: transparent; border: 1px solid var(--cizgi); border-radius: 6px; padding: 8px 12px; min-height: 40px; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; }
  button:hover, .dugme:hover { background: var(--cizgi); }
  .ana { background: var(--muhur); border-color: var(--muhur); }
  .ana:hover { background: #c93336; }
  :focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
  .kayit { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 10px 20px; align-items: center; padding: 14px 0; border-top: 1px solid var(--cizgi); }
  .kayit strong { font-weight: 600; overflow-wrap: anywhere; }
  .kayit p { margin: 2px 0 0; font-size: 14px; color: var(--soluk); overflow-wrap: anywhere; }
  .approved { color: var(--onay); } .rejected { color: var(--red); } .pending { color: var(--yazi); }
  .islem { display: flex; flex-wrap: wrap; gap: 8px; }
  details { position: relative; } summary { list-style: none; } summary::-webkit-details-marker { display: none; }
  .sayfa { display: flex; gap: 10px; align-items: center; margin-top: 24px; color: var(--soluk); }
  .bos { padding: 40px 0; color: var(--soluk); border-top: 1px solid var(--cizgi); }
  .giris { max-width: 340px; margin: 18vh auto 0; display: grid; gap: 16px; }
  .giris button { justify-content: center; } .hata { color: var(--red); margin: 0; }
  .davet { max-width: 720px; display: grid; gap: 16px; }
  .davet p { margin: 0; color: var(--soluk); } .davet p b { color: var(--yazi); overflow-wrap: anywhere; }
  .davet textarea { font: 15px/1.5 ui-monospace, Consolas, monospace; color: var(--yazi); background: var(--yuzey); border: 1px solid var(--cizgi); border-radius: 6px; padding: 12px; width: 100%; resize: none; overflow-wrap: anywhere; word-break: break-all; }
  .gezin { display: flex; flex-wrap: wrap; gap: 8px; margin: 18px 0 0; }
  .gezin [aria-current] { background: var(--cizgi); }
  .satir { display: flex; flex-wrap: wrap; gap: 8px; align-items: end; }
  details[open] > summary { margin-bottom: 8px; }
  @media (max-width: 640px) { .kayit { grid-template-columns: 1fr; } }
`;

export const page = (title, body) => `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${title}</title><style>${STYLE}</style></head><body><main>${body}</main></body></html>`;

/** Panelin üç sayfası arasındaki düz bağlantılar. current: 'liste' | 'sikayetler' | 'uyeler'. */
export function panelNav(home, current) {
  const link = (key, href, label) => `<a class="dugme" href="${esc(href)}"${key === current ? ' aria-current="page"' : ''}>${label}</a>`;
  return `<nav class="gezin" aria-label="Panel sayfaları">${link('liste', home, 'Bekleme listesi')}${link('sikayetler', `${home}/sikayetler`, 'Şikâyetler')}${link('uyeler', `${home}/uyeler`, 'Üyeler')}</nav>`;
}

/** Başlık, çıkış düğmesi ve sayfa bağlantıları. */
export function panelHeader(home, current, title) {
  return `<header><h1>${esc(title)}</h1><form method="post" action="${esc(home)}/cikis"><button>Çıkış</button></form></header>${panelNav(home, current)}`;
}

export function loginPage({ home, message = '' }) {
  return page('Giriş', `<form class="giris" method="post" action="${esc(home)}/giris"><h1>Giriş</h1>
    ${message ? `<p class="hata" role="alert">${esc(message)}</p>` : ''}
    <label>Şifre<input type="password" name="sifre" autocomplete="current-password" required autofocus></label>
    <button class="ana">Gir</button></form>`);
}

// Davet e-postasının hazır metni (kişinin bekleme listesine yazıldığı dilde)
const MAIL = {
  tr: { subject: 'Sent by Iris davetin hazır', body: (link) => `Merhaba,\n\nSıran geldi. Aşağıdaki bağlantıyla hesabını oluşturabilirsin. Bağlantı yalnızca sana ait ve bir kez kullanılabilir:\n\n${link}\n\nSent by Iris` },
  en: { subject: 'Your Sent by Iris invitation', body: (link) => `Hello,\n\nIt's your turn. You can create your account with the link below. It is yours alone and works once:\n\n${link}\n\nSent by Iris` },
};

/** Davet bağlantısı yalnızca bu sayfada, bir kez gösterilir. */
export function invitePage({ back, email, lang, link, sent = false }) {
  const mail = MAIL[lang === 'tr' ? 'tr' : 'en'];
  const mailto = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(mail.subject)}&body=${encodeURIComponent(mail.body(link))}`;
  return page('Davet bağlantısı', `<section class="davet"><h1>Davet bağlantısı</h1>
    ${sent ? `<p><b>${esc(email)}</b> onaylı ve davet e-postası gönderildi. Bir şey yapmana gerek yok; bağlantı yalnızca bu adresle ve bir kez kayıt için çalışır. Posta ulaşmazsa aşağıdaki bağlantıyı elle gönderebilirsin.</p>` : `<p><b>${esc(email)}</b> onaylı. Davet e-postası gönderilemedi (e-posta servisi bağlı değil ya da hata verdi). Bu bağlantıyı kopyalayıp ona e-postayla gönder; yalnızca bu adresle ve bir kez kayıt olunabilir.</p>`}
    <label>Bağlantı<textarea rows="3" readonly autofocus>${esc(link)}</textarea></label>
    <p class="hata" role="alert">Bağlantı yalnızca şimdi görünür, bu sayfadan çıkınca bir daha gösterilemez. Kaybedersen listeden “Yeni davet bağlantısı” ile yenisini üretirsin; eskisi o an geçersiz olur.</p>
    <div class="islem"><a class="dugme ana" href="${esc(mailto)}">E-posta taslağı aç</a><a class="dugme" href="${esc(back)}">Listeye dön</a></div></section>`);
}

export function listPage({ home, totals, cities, rows, count, page: current, pageSize, status, city }) {
  const query = (extra = {}) => {
    const q = new URLSearchParams();
    if (status) q.set('durum', status);
    if (city) q.set('sehir', city);
    for (const [k, v] of Object.entries(extra)) q.set(k, v);
    return q.size ? `?${q}` : '';
  };
  const keep = `<input type="hidden" name="durum" value="${esc(status)}"><input type="hidden" name="sehir" value="${esc(city)}"><input type="hidden" name="sayfa" value="${current}">`;
  const button = (id, action, label) => `<form method="post" action="${esc(home)}/kayit/${esc(id)}">${keep}<input type="hidden" name="islem" value="${action}"><button>${label}</button></form>`;
  // Onaylı kaydın davet durumu: kayıt oldu / davet üretildi
  const invite = (r) => (r.status !== 'approved' ? '' : r.registered_at ? `, kayıt oldu ${esc(DATE.format(new Date(r.registered_at)))}` : r.invited_at ? `, davet üretildi ${esc(DATE.format(new Date(r.invited_at)))}` : ', davet yok');
  const item = (r) => `<article class="kayit"><div><strong>${esc(r.email)}</strong>
      <p><span class="${esc(r.status)}">${LABELS[r.status]}</span>, ${esc(r.city)}${r.country ? ` (${esc(r.country)})` : ''}, ${r.lang === 'tr' ? 'Türkçe' : 'İngilizce'}, ${esc(DATE.format(new Date(r.consent_at)))}${invite(r)}</p></div>
      <div class="islem">${r.status !== 'approved' ? button(r.id, 'approved', 'Onayla') : ''}${r.status === 'approved' && !r.registered_at ? button(r.id, 'davet', 'Yeni davet bağlantısı') : ''}${r.status !== 'rejected' ? button(r.id, 'rejected', 'Reddet') : ''}${r.status !== 'pending' ? button(r.id, 'pending', 'Beklemeye al') : ''}
      <details><summary class="dugme">Sil</summary>${button(r.id, 'sil', 'Evet, kalıcı sil')}</details></div></article>`;
  const pages = Math.max(1, Math.ceil(count / pageSize));
  return page('Bekleme listesi', `${panelHeader(home, 'liste', 'Bekleme listesi')}
    <ul class="ozet"><li><b>${esc(totals.total)}</b>toplam</li><li><b>${esc(totals.today)}</b>bugün</li><li><b>${esc(totals.pending)}</b>bekliyor</li><li><b>${esc(totals.approved)}</b>onaylı</li></ul>
    <form class="suz" method="get" action="${esc(home)}">
      <label>Durum<select name="durum"><option value="">Hepsi</option>${Object.entries(LABELS).map(([k, v]) => `<option value="${k}"${k === status ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      <label>Şehir<select name="sehir"><option value="">Hepsi</option>${cities.map((c) => `<option value="${esc(c.city)}"${c.city.toLowerCase() === city.toLowerCase() ? ' selected' : ''}>${esc(c.city)} (${esc(c.n)})</option>`).join('')}</select></label>
      <button class="ana">Süz</button><a class="dugme" href="${esc(home)}/liste.csv${esc(query())}">Listeyi indir</a>
    </form>
    ${rows.length ? rows.map(item).join('') : '<p class="bos">Bu süzgeçte kayıt yok.</p>'}
    ${pages > 1 ? `<nav class="sayfa">${current > 1 ? `<a class="dugme" href="${esc(home)}${esc(query({ sayfa: current - 1 }))}">Önceki</a>` : ''}<span>${current} / ${pages}</span>${current < pages ? `<a class="dugme" href="${esc(home)}${esc(query({ sayfa: current + 1 }))}">Sonraki</a>` : ''}</nav>` : ''}`);
}
