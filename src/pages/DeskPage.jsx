import { useCallback, useEffect, useState } from 'react';
import { appCopy } from '../content/appCopy.js';
import { apiRequest } from '../lib/api.js';

function formatAddress(addr) {
  if (!addr) return '';
  return [
    addr.recipientName,
    addr.line1,
    addr.line2,
    [addr.postalCode, addr.city].filter(Boolean).join(' '),
    addr.country,
  ]
    .filter(Boolean)
    .join('\n');
}

function EnvelopeDetails({ card, lang, t }) {
  const [copiedField, setCopiedField] = useState('');
  const addrText = formatAddress(card.recipient.address);
  const promptText = card.prompt?.[lang] || card.prompt?.tr || '';

  const copy = async (key, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(key);
      setTimeout(() => setCopiedField(''), 1800);
    } catch {
      /* pano izni kapalı olabilir */
    }
  };

  return (
    <div className="envelope-box">
      <div className="iris-form" style={{ gap: '1rem' }}>
        <div>
          <span className="desk-stat__label">{t.codeLabel}</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.65rem', marginTop: '0.45rem' }}>
            <span className="iris-code-pill">{card.code}</span>
            <button
              type="button"
              className="iris-ghost-btn"
              onClick={() => copy('code', card.code)}
            >
              {copiedField === 'code' ? t.copied : t.copyCode}
            </button>
          </div>
        </div>

        <div>
          <span className="desk-stat__label">{t.addressLabel}</span>
          <address className="address-sheet">{addrText}</address>
          <div style={{ marginTop: '0.55rem' }}>
            <button
              type="button"
              className="iris-ghost-btn"
              onClick={() => copy('addr', addrText)}
            >
              {copiedField === 'addr' ? t.copied : t.copyAddress}
            </button>
          </div>
        </div>
      </div>

      <div className="iris-form" style={{ gap: '1rem', alignContent: 'start' }}>
        <div>
          <span className="desk-stat__label">{t.tastesLabel}</span>
          <p style={{ margin: '0.35rem 0 0', fontSize: '1.15rem', fontStyle: 'italic' }}>
            {card.recipient.displayName} · {card.recipient.city}, {card.recipient.country}
          </p>
          {card.recipient.languages && (
            <p className="iris-hint">
              {t.languagesLabel}: {card.recipient.languages}
            </p>
          )}
          {card.recipient.bio && <p style={{ margin: '0.55rem 0 0' }}>{card.recipient.bio}</p>}
          {card.recipient.tastes && (
            <p style={{ margin: '0.45rem 0 0', opacity: 0.85 }}>{card.recipient.tastes}</p>
          )}
        </div>

        {promptText && (
          <div>
            <span className="desk-stat__label">{t.promptLabel}</span>
            <blockquote className="prompt-quote">“{promptText}”</blockquote>
          </div>
        )}
      </div>
    </div>
  );
}

export default function DeskPage({ lang, onNavigate }) {
  const t = appCopy[lang].desk;
  const [desk, setDesk] = useState(null);
  const [freshCard, setFreshCard] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [drawing, setDrawing] = useState(false);
  const [error, setError] = useState('');

  const loadDesk = useCallback(async () => {
    const res = await apiRequest('/api/desk');
    if (res.ok) setDesk(res.data);
  }, []);

  useEffect(() => {
    loadDesk();
  }, [loadDesk]);

  const onDraw = async () => {
    setDrawing(true);
    setError('');
    const res = await apiRequest('/api/cards/draw', { method: 'POST' });
    setDrawing(false);

    if (res.ok) {
      setFreshCard(res.data.card);
      setOpenId(res.data.card.id);
      loadDesk();
      return;
    }

    const code = res.data?.error;
    if (code === 'slot_limit') setError(t.slotFull);
    else if (code === 'no_recipients') setError(t.noRecipients);
    else if (code === 'profile_incomplete') onNavigate('/ledger?welcome=1');
    else setError(t.noRecipients);
  };

  if (!desk) {
    return (
      <section>
        <p className="iris-lead">…</p>
      </section>
    );
  }

  const slotFull = desk.slots.used >= desk.slots.limit;

  return (
    <section>
      <header className="iris-page-head">
        <p className="iris-eyebrow">{t.eyebrow}</p>
        <h1 className="iris-title">{t.title}</h1>
        <p className="iris-lead">{t.lead}</p>
      </header>

      <div className="desk-stats">
        <div className="desk-stat">
          <span className="desk-stat__label">{t.slotsLabel}</span>
          <span className="desk-stat__value">
            {desk.slots.used} / {desk.slots.limit}
          </span>
        </div>
        <div className="desk-stat">
          <span className="desk-stat__label">{t.sentCount}</span>
          <span className="desk-stat__value">{desk.stats.sentStamped}</span>
        </div>
        <div className="desk-stat">
          <span className="desk-stat__label">{t.receivedCount}</span>
          <span className="desk-stat__value">{desk.stats.receivedStamped}</span>
        </div>
        <div className="desk-stat">
          <span className="desk-stat__label">{t.incomingCount}</span>
          <span className="desk-stat__value">{desk.stats.incomingTraveling}</span>
        </div>
      </div>

      {!desk.profileReady ? (
        <div className="stationery-card stationery-card--accent">
          <h2 className="iris-title" style={{ fontSize: '1.65rem' }}>
            {t.profileBannerTitle}
          </h2>
          <p className="iris-lead" style={{ fontSize: '1.04rem', marginBottom: '1.25rem' }}>
            {t.profileBannerBody}
          </p>
          <button type="button" className="iris-btn" onClick={() => onNavigate('/ledger?welcome=1')}>
            {t.goToLedger}
          </button>
        </div>
      ) : (
        <div className="stationery-card stationery-card--accent">
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
            <div>
              {freshCard && (
                <p className="iris-eyebrow" style={{ marginBottom: '0.2rem' }}>
                  {t.newEnvelopeTitle}
                </p>
              )}
              <button
                type="button"
                className="iris-btn"
                disabled={drawing || slotFull}
                onClick={onDraw}
              >
                {drawing ? t.drawing : t.drawBtn}
              </button>
            </div>
            {slotFull && <p className="iris-hint">{t.slotFull}</p>}
          </div>

          {error && (
            <p className="iris-error" style={{ marginTop: '0.9rem' }}>
              {error}
            </p>
          )}

          {freshCard && <EnvelopeDetails card={freshCard} lang={lang} t={t} />}
        </div>
      )}

      <div style={{ marginTop: '2.4rem' }}>
        <h2 className="iris-title" style={{ fontSize: '1.75rem' }}>
          {t.travelingTitle}
        </h2>

        {desk.traveling.length === 0 ? (
          <p className="iris-hint" style={{ marginTop: '0.6rem' }}>
            {t.travelingEmpty}
          </p>
        ) : (
          <div className="travel-list">
            {desk.traveling.map((card) => {
              const expanded = openId === card.id;
              return (
                <article className="travel-row" key={card.id}>
                  <div className="travel-row__head">
                    <div className="travel-row__meta">
                      <span className="travel-row__code">{card.code}</span>
                      <span className="travel-row__peer">
                        {card.recipient.displayName} — {card.recipient.city}, {card.recipient.country}
                      </span>
                      <span className="travel-row__days">
                        {t.daysOnRoad(card.daysElapsed, card.expiryDays)}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="iris-ghost-btn"
                      onClick={() => setOpenId(expanded ? null : card.id)}
                    >
                      {expanded ? t.hideEnvelope : t.showEnvelope}
                    </button>
                  </div>
                  {expanded && <EnvelopeDetails card={card} lang={lang} t={t} />}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
