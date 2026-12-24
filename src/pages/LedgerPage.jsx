import { useState } from 'react';
import { appCopy } from '../content/appCopy.js';
import { apiRequest } from '../lib/api.js';
import { countryOptions, normalizeCountry } from '../content/countries.js';
import '../styles/room.css';

/**
 * Hesap sayfaları, tek form durumunu paylaşan iki görünüm:
 *   view="profile"  → Profil: solda başkalarının gördüğü tanışma kartı, sağda düzenlenen alanlar
 *   view="settings" → Adres ve ayarlar: adres, eşleşme kapsamı, yolculuk modu, hesap durumu
 * Profil henüz hazır değilse (ad, şehir ya da adres eksik) ikisinin zorunlu
 * alanları tek sayfada, "ilk kurulum" olarak gösterilir.
 * Sunucu profili tek istekte kaydeder; her görünüm formun tamamını gönderir.
 * Mektup arkadaşlığı tercihleri yalnızca Mektup arkadaşı sayfasında düzenlenir;
 * profilde durumu ve o sayfaya giden bağlantı durur.
 */

/** Ayarlar yaprağı: solda başlık ve kısa açıklama, sağda alanlar. */
function Group({ id, title, hint, children }) {
  return (
    <section className="room-sheet ledger-group" aria-labelledby={id}>
      <div className="ledger-group__head">
        <h2 className="ledger-group__title" id={id}>
          {title}
        </h2>
        {hint && <p className="ledger-group__hint">{hint}</p>}
      </div>
      <div className="ledger-group__body">{children}</div>
    </section>
  );
}

export default function LedgerPage({ lang, user, view = 'profile', onUserUpdated, onAccountDeleted, onNavigate }) {
  const t = appCopy[lang].profile;
  const f = appCopy[lang].ledger; // alan etiketleri
  const countries = countryOptions(lang);
  const isSetup = !user.profileReady;
  const mode = isSetup ? 'setup' : view;

  const [form, setForm] = useState(() => ({
    displayName: user.displayName || '',
    city: user.city || '',
    country: normalizeCountry(user.country || 'TR'),
    languages: user.languages || 'TR, EN',
    bio: user.bio || '',
    tastes: user.tastes || '',
    status: user.status || 'active',
    matchScope: user.matchScope || 'any',
    salonPublic: user.salonPublic !== false,
    travelCity: user.travelCity || '',
    travelCountry: normalizeCountry(user.travelCountry),
    address: {
      recipientName: user.address?.recipientName || '',
      line1: user.address?.line1 || '',
      line2: user.address?.line2 || '',
      postalCode: user.address?.postalCode || '',
      country: user.address?.country || 'Türkiye',
    },
  }));
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const [copiedLink, setCopiedLink] = useState(false);
  // Hesap silme: şifre sorulur; form profil formundan ayrıdır.
  const [deletePassword, setDeletePassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const onDeleteAccount = async (event) => {
    event.preventDefault();
    if (deleting || !deletePassword) return;
    setDeleting(true);
    setDeleteError('');
    const res = await apiRequest('/api/account', { method: 'DELETE', body: { password: deletePassword } });
    setDeleting(false);
    if (res.ok) {
      onAccountDeleted?.();
    } else {
      setDeleteError(t.deleteErrors[res.data?.error] || t.deleteErrors.generic);
    }
  };

  const setField = (key) => (e) => {
    setForm((curr) => ({ ...curr, [key]: e.target.value }));
    setFeedback({ type: '', text: '' });
  };

  const setAddr = (key) => (e) => {
    setForm((curr) => ({ ...curr, address: { ...curr.address, [key]: e.target.value } }));
    setFeedback({ type: '', text: '' });
  };

  const onSave = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setFeedback({ type: '', text: '' });

    const res = await apiRequest('/api/profile', {
      method: 'PUT',
      body: { ...form, address: { ...form.address, city: form.city } },
    });
    setSaving(false);

    if (res.ok) {
      onUserUpdated(res.data.user);
      setFeedback({ type: 'ok', text: isSetup && res.data.user.profileReady ? t.savedReady : t.saved });
    } else {
      setFeedback({ type: 'error', text: t.errors[res.data?.error] || t.errors.generic });
    }
  };

  const salonPath = `/@${user.handle}`;

  const copySalonUrl = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${salonPath}`);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      /* pano izni kapalı */
    }
  };

  const go = (to) => (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    onNavigate(to);
  };

  const countryName = (code) => countries.find((c) => c.code === code)?.name || code;

  const identityFields = (
    <div className="room-fields room-fields--2">
      <div className="iris-field">
        <label htmlFor="l-name">{f.displayName}</label>
        <input id="l-name" value={form.displayName} onChange={setField('displayName')} required />
      </div>
      <div className="iris-field">
        <label htmlFor="l-lang">{f.languages}</label>
        <input id="l-lang" value={form.languages} onChange={setField('languages')} />
      </div>
      <div className="iris-field">
        <label htmlFor="l-city">{f.city}</label>
        <input id="l-city" value={form.city} onChange={setField('city')} required />
      </div>
      <div className="iris-field">
        <label htmlFor="l-country">{f.country}</label>
        <select id="l-country" value={form.country} onChange={setField('country')} required>
          <option value="">{f.countryPick}</option>
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );

  const addressFields = (
    <div className="room-fields">
      <div className="iris-field">
        <label htmlFor="a-name">{f.recipientName}</label>
        <input id="a-name" value={form.address.recipientName} onChange={setAddr('recipientName')} required />
      </div>
      <div className="iris-field">
        <label htmlFor="a-line1">{f.line1}</label>
        <input id="a-line1" value={form.address.line1} onChange={setAddr('line1')} required />
      </div>
      <div className="room-fields room-fields--2">
        <div className="iris-field">
          <label htmlFor="a-line2">{f.line2}</label>
          <input id="a-line2" value={form.address.line2} onChange={setAddr('line2')} />
        </div>
        <div className="iris-field">
          <label htmlFor="a-postal">{f.postalCode}</label>
          <input id="a-postal" value={form.address.postalCode} onChange={setAddr('postalCode')} />
        </div>
      </div>
      <div className="iris-field">
        <label htmlFor="a-country">{f.addrCountry}</label>
        <input id="a-country" value={form.address.country} onChange={setAddr('country')} />
      </div>
    </div>
  );

  const actions = (
    <div className="room-actions">
      <button className="iris-btn" type="submit" disabled={saving}>
        {saving ? t.saving : t.save}
      </button>
      <p className={feedback.type === 'error' ? 'room-feedback is-error' : 'room-feedback is-ok'} role="status">
        {feedback.text}
      </p>
    </div>
  );

  const header = (
    <header>
      <h1 className="ink-room__title">
        {mode === 'setup' ? t.setupTitle : mode === 'settings' ? t.settingsTitle : t.title}
      </h1>
      <p className="ink-room__lead">
        {mode === 'setup' ? t.setupLead : mode === 'settings' ? t.settingsLead : t.lead}
      </p>
      {mode !== 'setup' && (
        <nav className="room-switch" aria-label={t.switchLabel}>
          <a href="/profile" aria-current={mode === 'profile' ? 'page' : undefined} onClick={go('/profile')}>
            {t.navProfile}
          </a>
          <a href="/settings" aria-current={mode === 'settings' ? 'page' : undefined} onClick={go('/settings')}>
            {t.navSettings}
          </a>
        </nav>
      )}
    </header>
  );

  /* ---------- İlk kurulum ---------- */
  if (mode === 'setup') {
    return (
      <section className="ink-room ink-room--ledger">
        <div className="ink-room__inner ledger-inner">
          {header}
          <form className="room-form ledger-groups" onSubmit={onSave}>
            <Group id="g-identity" title={t.aboutTitle}>
              {identityFields}
            </Group>
            <Group id="g-address" title={t.addressTitle} hint={`${t.settingsLead} ${t.addressHint}`}>
              {addressFields}
            </Group>
            {actions}
          </form>
        </div>
      </section>
    );
  }

  /* ---------- Adres ve ayarlar ---------- */
  if (mode === 'settings') {
    return (
      <section className="ink-room ink-room--ledger">
        <div className="ink-room__inner ledger-inner">
          {header}
          <form className="room-form ledger-groups" onSubmit={onSave}>
            <Group id="g-address" title={t.addressTitle} hint={t.addressHint}>
              {addressFields}
            </Group>

            <Group id="g-scope" title={t.scopeTitle} hint={t.scopeHint}>
              <div className="iris-field">
                <label htmlFor="l-scope" className="room-sr">
                  {f.scopeLabel}
                </label>
                <select id="l-scope" value={form.matchScope} onChange={setField('matchScope')}>
                  <option value="any">{f.scopeAny}</option>
                  <option value="domestic">{f.scopeDomestic}</option>
                </select>
              </div>
            </Group>

            <Group id="g-travel" title={t.travelTitle} hint={f.travelHint}>
              <div className="room-fields room-fields--2">
                <div className="iris-field">
                  <label htmlFor="l-travel-city">{f.travelCity}</label>
                  <input id="l-travel-city" value={form.travelCity} onChange={setField('travelCity')} />
                </div>
                <div className="iris-field">
                  <label htmlFor="l-travel-country">{f.travelCountry}</label>
                  <select id="l-travel-country" value={form.travelCountry} onChange={setField('travelCountry')}>
                    <option value="">{f.travelCountrySame}</option>
                    {countries.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {form.travelCity && (
                <button
                  type="button"
                  className="room-link ledger-group__extra"
                  onClick={() => {
                    setForm((curr) => ({ ...curr, travelCity: '', travelCountry: '' }));
                    setFeedback({ type: '', text: '' });
                  }}
                >
                  {t.travelClear}
                </button>
              )}
            </Group>

            <Group id="g-status" title={t.statusTitle} hint={t.matchHint}>
              <div className="iris-field">
                <label htmlFor="l-status" className="room-sr">
                  {f.statusLabel}
                </label>
                <select id="l-status" value={form.status} onChange={setField('status')}>
                  <option value="active">{f.statusActive}</option>
                  <option value="resting">{f.statusResting}</option>
                </select>
              </div>
            </Group>

            {actions}
          </form>

          {/* Hesap: verileri indirme ve hesabı silme, profil formunun dışında */}
          <div className="ledger-groups ledger-account">
            <Group id="g-data" title={t.dataTitle} hint={t.dataHint}>
              <a className="room-link ledger-group__link" href="/api/account/export" download="sentbyiris-verilerim.json">
                {t.dataDownload}
              </a>
            </Group>

            <Group id="g-delete" title={t.deleteTitle} hint={t.deleteHint}>
              <form className="room-form" onSubmit={onDeleteAccount}>
                <p className="ledger-group__text">{t.deleteBody}</p>
                <div className="iris-field">
                  <label htmlFor="l-delete-password">{t.deletePassword}</label>
                  <input
                    id="l-delete-password"
                    type="password"
                    autoComplete="current-password"
                    value={deletePassword}
                    onChange={(e) => {
                      setDeletePassword(e.target.value);
                      setDeleteError('');
                    }}
                    required
                  />
                </div>
                <div className="room-actions">
                  <button className="iris-btn iris-btn--secondary" type="submit" disabled={deleting || !deletePassword}>
                    {deleting ? t.deleting : t.deleteSubmit}
                  </button>
                  {deleteError && (
                    <p className="iris-error" role="alert">
                      {deleteError}
                    </p>
                  )}
                </div>
              </form>
            </Group>
          </div>
        </div>
      </section>
    );
  }

  /* ---------- Profil ---------- */
  const name = form.displayName.trim();
  const place = [form.city.trim(), form.country ? countryName(form.country) : ''].filter(Boolean).join(', ');
  const penpalOpen = Boolean(user.penpalOpen);

  return (
    <section className="ink-room ink-room--ledger">
      <div className="ink-room__inner">
        {header}

        <div className="ledger-profile">
          <aside className="ledger-side">
            <p className="ledger-side__caption" id="id-card-caption">
              {t.cardCaption}
            </p>
            {/* Başkalarının gördüğü tanışma kartı: formdaki yazılanları anında gösterir */}
            <article className="id-card" aria-labelledby="id-card-caption">
              <span className="id-card__stamp" aria-hidden="true">
                {(name || t.cardNoName).charAt(0).toLocaleUpperCase(lang)}
              </span>
              <h2 className={name ? 'id-card__name' : 'id-card__name is-empty'}>{name || t.cardNoName}</h2>
              <p className={form.city.trim() ? 'id-card__place' : 'id-card__place is-empty'}>
                {form.city.trim() ? place : t.cardNoPlace}
              </p>
              <p className={form.bio.trim() ? 'id-card__bio' : 'id-card__bio is-empty'}>
                {form.bio.trim() || t.cardNoBio}
              </p>
              {(form.tastes.trim() || form.languages.trim()) && (
                <dl className="id-card__facts">
                  {form.tastes.trim() && (
                    <div>
                      <dt>{t.cardTastes}</dt>
                      <dd>{form.tastes.trim()}</dd>
                    </div>
                  )}
                  {form.languages.trim() && (
                    <div>
                      <dt>{t.cardLanguages}</dt>
                      <dd>{form.languages.trim()}</dd>
                    </div>
                  )}
                </dl>
              )}
              <p className="id-card__wall">
                <span className="id-card__wall-label">{t.cardWall}</span>
                {form.salonPublic ? (
                  <a href={salonPath} className="room-link" onClick={go(salonPath)}>
                    {salonPath}
                  </a>
                ) : (
                  <span className="id-card__wall-private">{t.cardWallPrivate}</span>
                )}
              </p>
            </article>

            {/* Mektup arkadaşlığı: yalnızca durum ve sayfaya giden bağlantı */}
            <div className="ledger-pal">
              <p className="ledger-pal__state">
                <span className={penpalOpen ? 'ledger-pal__mark is-on' : 'ledger-pal__mark'} aria-hidden="true" />
                {penpalOpen ? t.palOn : t.palOff}
              </p>
              <p className="ledger-pal__hint">{penpalOpen ? t.palOnHint : t.palOffHint}</p>
              <a href="/penpals" className="room-link room-link--light ledger-pal__link" onClick={go('/penpals')}>
                {t.palLink}
              </a>
            </div>
          </aside>

          <form className="room-form ledger-edit" onSubmit={onSave}>
            <div className="room-sheet">
              <h2 className="room-sheet__title">{t.aboutTitle}</h2>
              <div className="room-fields">
                {identityFields}
                <div className="iris-field">
                  <label htmlFor="l-bio">{f.bio}</label>
                  <textarea id="l-bio" maxLength={400} value={form.bio} onChange={setField('bio')} />
                </div>
                <div className="iris-field">
                  <label htmlFor="l-tastes">{f.tastes}</label>
                  <textarea id="l-tastes" maxLength={400} value={form.tastes} onChange={setField('tastes')} />
                </div>
              </div>
            </div>

            <div className="room-sheet">
              <h2 className="room-sheet__title">{t.wallTitle}</h2>
              <p className="room-sheet__hint">{t.wallHint}</p>
              <div className="room-fields">
                <div className="iris-field">
                  <label htmlFor="l-salon">{f.salonLabel}</label>
                  <select
                    id="l-salon"
                    value={form.salonPublic ? 'public' : 'private'}
                    onChange={(e) => {
                      setForm((curr) => ({ ...curr, salonPublic: e.target.value === 'public' }));
                      setFeedback({ type: '', text: '' });
                    }}
                  >
                    <option value="public">{f.salonPublicOpt}</option>
                    <option value="private">{f.salonPrivateOpt}</option>
                  </select>
                </div>
                <div className="room-share">
                  <code>{salonPath}</code>
                  <button type="button" className="room-link" onClick={copySalonUrl}>
                    {copiedLink ? t.wallCopied : t.wallCopy}
                  </button>
                  <button type="button" className="room-link" onClick={() => onNavigate(salonPath)}>
                    {t.wallView}
                  </button>
                </div>
              </div>
            </div>

            {actions}
          </form>
        </div>
      </div>
    </section>
  );
}
