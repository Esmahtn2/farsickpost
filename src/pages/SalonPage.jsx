import CardFace from '../components/CardFace.jsx';
import '../styles/room.css';
import { useEffect, useState } from 'react';
import PainterlyAtlas from '../components/PainterlyAtlas.jsx';
import StampBook from '../components/StampBook.jsx';
import { appCopy } from '../content/appCopy.js';
import { apiRequest } from '../lib/api.js';
import { noteClass } from '../lib/noteStyle.js';

export default function SalonPage({ handle, lang, onNavigate }) {
  const t = appCopy[lang].salon;
  const atlasCopy = appCopy[lang].atlas;
  const ledgerCopy = appCopy[lang].ledger;
  const [state, setState] = useState({ loading: true, error: '', data: null });

  useEffect(() => {
    let active = true;
    setState({ loading: true, error: '', data: null });
    apiRequest(`/api/salon/${encodeURIComponent(handle)}`).then((res) => {
      if (!active) return;
      if (res.ok) setState({ loading: false, error: '', data: res.data });
      else setState({ loading: false, error: res.data?.error || 'not_found', data: null });
    });
    return () => {
      active = false;
    };
  }, [handle]);

  if (state.loading) {
    return (
      <section>
        <p className="iris-lead">…</p>
      </section>
    );
  }

  if (state.error || !state.data) {
    const isPrivate = state.error === 'private_salon';
    return (
      <section className="stationery-card" style={{ maxWidth: '34rem' }}>
        <p className="iris-eyebrow">{t.eyebrow}</p>
        <h1 className="iris-title" style={{ fontSize: '2rem' }}>
          {isPrivate ? t.privateTitle : t.notFoundTitle}
        </h1>
        <p className="iris-lead">{isPrivate ? t.privateBody : t.notFoundBody}</p>
        <div style={{ marginTop: '1.4rem' }}>
          <button type="button" className="iris-btn iris-btn--secondary" onClick={() => onNavigate('/')}>
            {t.backHome}
          </button>
        </div>
      </section>
    );
  }

  const { profile, home, totals, routes, stamps } = state.data;
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';
  const earnedStamps = stamps.filter((s) => s.unlocked);

  return (
    <section>
      <header className="iris-page-head">
        <p className="iris-eyebrow">
          {t.eyebrow}, @{profile.handle}
        </p>
        <h1 className="iris-title">{profile.displayName}</h1>
        <p className="iris-lead">
          {profile.city}
          {profile.country ? `, ${profile.country}` : ''}
          {profile.languages ? `, ${profile.languages}` : ''}
        </p>
        {profile.bio && <p style={{ marginTop: '0.85rem', fontSize: '1.08rem' }}>{profile.bio}</p>}
        {profile.tastes && (
          <p className="iris-hint" style={{ marginTop: '0.45rem' }}>
            {t.tastesLabel}: {profile.tastes}
          </p>
        )}
      </header>

      <div className="desk-stats">
        <div className="desk-stat">
          <span className="desk-stat__label">{atlasCopy.statKm}</span>
          <span className="desk-stat__value">{totals.totalKm.toLocaleString(locale)} km</span>
        </div>
        <div className="desk-stat">
          <span className="desk-stat__label">{atlasCopy.statCities}</span>
          <span className="desk-stat__value">{totals.uniqueCities}</span>
        </div>
        <div className="desk-stat">
          <span className="desk-stat__label">{atlasCopy.filters.received}</span>
          <span className="desk-stat__value">{totals.receivedStamped}</span>
        </div>
        <div className="desk-stat">
          <span className="desk-stat__label">{atlasCopy.filters.sent}</span>
          <span className="desk-stat__value">{totals.sentStamped}</span>
        </div>
      </div>

      {routes.length > 0 && (
        <PainterlyAtlas home={home} routes={routes} copy={atlasCopy} lang={lang} />
      )}

      {earnedStamps.length > 0 && (
        <div style={{ marginTop: '2.4rem' }}>
          <h2 className="iris-title" style={{ fontSize: '1.65rem' }}>
            {t.stampsHeading}
          </h2>
          <StampBook stamps={stamps} copy={atlasCopy} compact locale={lang === 'tr' ? 'tr-TR' : 'en-US'} />
        </div>
      )}

      <div style={{ marginTop: '2.8rem' }}>
        <h2 className="iris-title" style={{ fontSize: '1.75rem' }}>
          {t.cardsHeading} ({routes.length})
        </h2>
        {routes.length === 0 ? (
          <p className="iris-hint" style={{ marginTop: '0.5rem' }}>
            {t.emptyCards}
          </p>
        ) : (
          <div className="salon-grid">
            {routes.map((card, i) => (
              <figure className="salon-item" key={card.id} style={{ margin: 0 }}>
                <CardFace code={card.code} photoUrl={card.photoUrl} alt={card.code} />
                <p className="salon-item__fig">
                  Fig. {String(routes.length - i).padStart(2, '0')}, {card.code},{' '}
                  {ledgerCopy.daysMeta(card.travelDays)}, {card.distanceKm.toLocaleString(locale)} km
                </p>
                <p className="salon-item__peer">
                  {card.from.city && card.to.city
                    ? appCopy[lang].gallery.route(card.from.city, card.to.city)
                    : card.from.city || card.to.city}
                </p>
                {card.thankYouNote && (
                  <p className={noteClass('salon-item__note', card.thankYouNote)}>“{card.thankYouNote}”</p>
                )}
              </figure>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
