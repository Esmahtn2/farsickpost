import { useEffect, useMemo, useState } from 'react';
import { appCopy } from '../content/appCopy.js';
import { apiRequest } from '../lib/api.js';

export default function LedgerPage({ lang, user, onUserUpdated, onNavigate }) {
  const t = appCopy[lang].ledger;
  const isWelcome = new URLSearchParams(window.location.search).get('welcome') === '1';
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';

  const [form, setForm] = useState(() => ({
    displayName: user.displayName || '',
    city: user.city || '',
    country: user.country || 'TR',
    languages: user.languages || 'TR, EN',
    bio: user.bio || '',
    tastes: user.tastes || '',
    status: user.status || 'active',
    matchScope: user.matchScope || 'any',
    salonPublic: user.salonPublic !== false,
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
  const [tab, setTab] = useState('received'); // 'received' | 'sent' | 'favorites'
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    apiRequest('/api/ledger').then((res) => {
      if (res.ok) setLedger(res.data);
    });
  }, []);

  const favorites = useMemo(() => {
    const seen = new Set();
    return [...ledger.received, ...ledger.sent].filter((card) => {
      if (!card.isFavorite || seen.has(card.id)) return false;
      seen.add(card.id);
      return true;
    });
  }, [ledger]);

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

  const toggleFavorite = async (cardId) => {
    const res = await apiRequest(`/api/cards/${cardId}/favorite`, { method: 'POST' });
    if (!res.ok) return;
    const nextFav = Boolean(res.data.isFavorite);
    setLedger((curr) => ({
      received: curr.received.map((c) => (c.id === cardId ? { ...c, isFavorite: nextFav } : c)),
      sent: curr.sent.map((c) => (c.id === cardId ? { ...c, isFavorite: nextFav } : c)),
    }));
  };

  const salonPath = `/@${user.handle}`;
  const salonUrl = `${window.location.origin}${salonPath}`;

  const copySalonUrl = async () => {
    try {
      await navigator.clipboard.writeText(salonUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      /* pano izni kapalı */
    }
  };

  const activeCards = tab === 'received' ? ledger.received : tab === 'sent' ? ledger.sent : favorites;
  const emptyText =
    tab === 'received' ? t.emptyReceived : tab === 'sent' ? t.emptySent : t.emptyFavorites;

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

            <div className="iris-field">
              <label htmlFor="l-salon">{t.salonLabel}</label>
              <select
                id="l-salon"
                value={form.salonPublic ? 'public' : 'private'}
                onChange={(e) =>
                  setForm((curr) => ({ ...curr, salonPublic: e.target.value === 'public' }))
                }
              >
                <option value="public">{t.salonPublicOpt}</option>
                <option value="private">{t.salonPrivateOpt}</option>
              </select>
            </div>

            <div className="salon-share-bar">
              <code>{salonPath}</code>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                <button type="button" className="iris-ghost-btn" onClick={copySalonUrl}>
                  {copiedLink ? t.salonCopied : t.salonCopyBtn}
                </button>
                <button
                  type="button"
                  className="iris-ghost-btn"
                  onClick={() => onNavigate(salonPath)}
                >
                  {t.salonViewBtn}
                </button>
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
        <div className="atlas-pills" role="tablist" style={{ marginBottom: '1rem' }}>
          <button
            type="button"
            role="tab"
            className={tab === 'received' ? 'atlas-pill is-active' : 'atlas-pill'}
            aria-selected={tab === 'received'}
            onClick={() => setTab('received')}
          >
            {t.galleryReceived} ({ledger.received.length})
          </button>
          <button
            type="button"
            role="tab"
            className={tab === 'sent' ? 'atlas-pill is-active' : 'atlas-pill'}
            aria-selected={tab === 'sent'}
            onClick={() => setTab('sent')}
          >
            {t.gallerySent} ({ledger.sent.length})
          </button>
          <button
            type="button"
            role="tab"
            className={tab === 'favorites' ? 'atlas-pill is-active' : 'atlas-pill'}
            aria-selected={tab === 'favorites'}
            onClick={() => setTab('favorites')}
          >
            ★ {t.galleryFavorites} ({favorites.length})
          </button>
        </div>

        {activeCards.length === 0 ? (
          <p className="iris-hint" style={{ marginTop: '0.5rem' }}>
            {emptyText}
          </p>
        ) : (
          <div className="salon-grid">
            {activeCards.map((card, i) => (
              <figure className="salon-item" key={`${card.direction}-${card.id}`} style={{ margin: 0 }}>
                {card.photoUrl && <img className="salon-item__img" src={card.photoUrl} alt={card.code} />}
                <div className="salon-item__top">
                  <p className="salon-item__fig">
                    Fig. {String(activeCards.length - i).padStart(2, '0')} · {card.code} ·{' '}
                    {card.status === 'expired' ? t.expiredTag : t.daysMeta(card.travelDays)}
                    {card.distanceKm ? ` · ${card.distanceKm.toLocaleString(locale)} km` : ''}
                  </p>
                  <button
                    type="button"
                    className={card.isFavorite ? 'fav-btn is-fav' : 'fav-btn'}
                    aria-pressed={card.isFavorite}
                    aria-label={t.galleryFavorites}
                    onClick={() => toggleFavorite(card.id)}
                  >
                    {card.isFavorite ? '★' : '☆'}
                  </button>
                </div>
                <p className="salon-item__peer">
                  {card.direction === 'sent' ? '→ ' : ''}
                  {card.peerName} — {card.peerCity}, {card.peerCountry}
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
