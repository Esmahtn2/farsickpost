import { useEffect, useState } from 'react';
import { appCopy } from '../content/appCopy.js';
import { apiRequest } from '../lib/api.js';

export default function LedgerPage({ lang, user, onUserUpdated }) {
  const t = appCopy[lang].ledger;
  const isWelcome = new URLSearchParams(window.location.search).get('welcome') === '1';

  const [form, setForm] = useState(() => ({
    displayName: user.displayName || '',
    city: user.city || '',
    country: user.country || 'TR',
    languages: user.languages || 'TR, EN',
    bio: user.bio || '',
    tastes: user.tastes || '',
    status: user.status || 'active',
    matchScope: user.matchScope || 'any',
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
  const [ledger, setLedger] = useState({ received: [], sent: [] });

  useEffect(() => {
    apiRequest('/api/ledger').then((res) => {
      if (res.ok) setLedger(res.data);
    });
  }, []);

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
      body: {
        ...form,
        address: {
          ...form.address,
          city: form.city,
        },
      },
    });
    setSaving(false);

    if (res.ok) {
      onUserUpdated(res.data.user);
      setFeedback({ type: 'ok', text: t.saved });
    } else {
      setFeedback({ type: 'error', text: t.saveError });
    }
  };

  return (
    <section>
      <header className="iris-page-head">
        <p className="iris-eyebrow">{t.eyebrow}</p>
        <h1 className="iris-title">{t.title}</h1>
      </header>

      {(isWelcome || !user.profileReady) && (
        <div className="iris-notice" style={{ marginBottom: '1.5rem' }}>
          {t.welcomeNote}
        </div>
      )}

      <form className="iris-form" onSubmit={onSave}>
        <div className="stationery-card">
          <h2 className="iris-title" style={{ fontSize: '1.65rem', marginBottom: '1.25rem' }}>
            {t.profileTitle}
          </h2>

          <div className="iris-form">
            <div className="iris-grid-2">
              <div className="iris-field">
                <label htmlFor="l-name">{t.displayName}</label>
                <input id="l-name" value={form.displayName} onChange={setField('displayName')} required />
              </div>
              <div className="iris-field">
                <label htmlFor="l-lang">{t.languages}</label>
                <input id="l-lang" value={form.languages} onChange={setField('languages')} />
              </div>
              <div className="iris-field">
                <label htmlFor="l-city">{t.city}</label>
                <input id="l-city" value={form.city} onChange={setField('city')} required />
              </div>
              <div className="iris-field">
                <label htmlFor="l-country">{t.country}</label>
                <input
                  id="l-country"
                  maxLength={10}
                  value={form.country}
                  onChange={setField('country')}
                  required
                />
              </div>
            </div>

            <div className="iris-field">
              <label htmlFor="l-bio">{t.bio}</label>
              <textarea id="l-bio" maxLength={400} value={form.bio} onChange={setField('bio')} />
            </div>

            <div className="iris-field">
              <label htmlFor="l-tastes">{t.tastes}</label>
              <textarea id="l-tastes" maxLength={400} value={form.tastes} onChange={setField('tastes')} />
            </div>

            <div className="iris-grid-2">
              <div className="iris-field">
                <label htmlFor="l-status">{t.statusLabel}</label>
                <select id="l-status" value={form.status} onChange={setField('status')}>
                  <option value="active">{t.statusActive}</option>
                  <option value="resting">{t.statusResting}</option>
                </select>
              </div>
              <div className="iris-field">
                <label htmlFor="l-scope">{t.scopeLabel}</label>
                <select id="l-scope" value={form.matchScope} onChange={setField('matchScope')}>
                  <option value="any">{t.scopeAny}</option>
                  <option value="domestic">{t.scopeDomestic}</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        <div className="stationery-card stationery-card--accent">
          <h2 className="iris-title" style={{ fontSize: '1.65rem', marginBottom: '0.6rem' }}>
            {t.addressTitle}
          </h2>
          <p className="iris-hint" style={{ marginBottom: '1.25rem' }}>
            {t.addressPrivacy}
          </p>

          <div className="iris-form">
            <div className="iris-field">
              <label htmlFor="a-name">{t.recipientName}</label>
              <input
                id="a-name"
                value={form.address.recipientName}
                onChange={setAddr('recipientName')}
                required
              />
            </div>

            <div className="iris-field">
              <label htmlFor="a-line1">{t.line1}</label>
              <input id="a-line1" value={form.address.line1} onChange={setAddr('line1')} required />
            </div>

            <div className="iris-grid-2">
              <div className="iris-field">
                <label htmlFor="a-line2">{t.line2}</label>
                <input id="a-line2" value={form.address.line2} onChange={setAddr('line2')} />
              </div>
              <div className="iris-field">
                <label htmlFor="a-postal">{t.postalCode}</label>
                <input id="a-postal" value={form.address.postalCode} onChange={setAddr('postalCode')} />
              </div>
            </div>

            <div className="iris-field">
              <label htmlFor="a-country">{t.addrCountry}</label>
              <input id="a-country" value={form.address.country} onChange={setAddr('country')} />
            </div>

            {feedback.text && (
              <div className={feedback.type === 'ok' ? 'iris-notice iris-notice--ok' : 'iris-notice'}>
                {feedback.text}
              </div>
            )}

            <div>
              <button className="iris-btn" type="submit" disabled={saving}>
                {saving ? t.saving : t.saveBtn}
              </button>
            </div>
          </div>
        </div>
      </form>

      <div style={{ marginTop: '3rem' }}>
        <h2 className="iris-title" style={{ fontSize: '1.75rem' }}>
          {t.galleryReceived} ({ledger.received.length})
        </h2>
        {ledger.received.length === 0 ? (
          <p className="iris-hint" style={{ marginTop: '0.5rem' }}>
            {t.emptyReceived}
          </p>
        ) : (
          <div className="salon-grid">
            {ledger.received.map((card, i) => (
              <figure className="salon-item" key={card.id} style={{ margin: 0 }}>
                {card.photoUrl && <img className="salon-item__img" src={card.photoUrl} alt={card.code} />}
                <p className="salon-item__fig">
                  Fig. {String(ledger.received.length - i).padStart(2, '0')} · {card.code} · {t.daysMeta(card.travelDays)}
                </p>
                <p className="salon-item__peer">
                  {card.peerName} — {card.peerCity}, {card.peerCountry}
                </p>
                {card.thankYouNote && <p className="salon-item__note">“{card.thankYouNote}”</p>}
              </figure>
            ))}
          </div>
        )}
      </div>

      <div style={{ marginTop: '2.5rem' }}>
        <h2 className="iris-title" style={{ fontSize: '1.75rem' }}>
          {t.gallerySent} ({ledger.sent.length})
        </h2>
        {ledger.sent.length === 0 ? (
          <p className="iris-hint" style={{ marginTop: '0.5rem' }}>
            {t.emptySent}
          </p>
        ) : (
          <div className="salon-grid">
            {ledger.sent.map((card, i) => (
              <figure className="salon-item" key={card.id} style={{ margin: 0 }}>
                {card.photoUrl && <img className="salon-item__img" src={card.photoUrl} alt={card.code} />}
                <p className="salon-item__fig">
                  Fig. {String(ledger.sent.length - i).padStart(2, '0')} · {card.code} ·{' '}
                  {card.status === 'expired' ? t.expiredTag : t.daysMeta(card.travelDays)}
                </p>
                <p className="salon-item__peer">
                  → {card.peerName} ({card.peerCity}, {card.peerCountry})
                </p>
                {card.thankYouNote && <p className="salon-item__note">“{card.thankYouNote}”</p>}
              </figure>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
