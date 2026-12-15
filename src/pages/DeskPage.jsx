import { useCallback, useEffect, useState } from 'react';
import { appCopy } from '../content/appCopy.js';
import StampNews from '../components/StampNews.jsx';
import { apiRequest } from '../lib/api.js';
import '../styles/desk.css';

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
    <div className="desk-sheet__body">
      <div className="desk-sheet__col">
        <div className="desk-sheet__part">
          <span className="desk-label">{t.codeLabel}</span>
          <div className="desk-sheet__row">
            <span className="desk-code">{card.code}</span>
            <button type="button" className="iris-ghost-btn" onClick={() => copy('code', card.code)}>
              {copiedField === 'code' ? t.copied : t.copyCode}
            </button>
          </div>
        </div>

        <div className="desk-sheet__part">
          <span className="desk-label">{t.addressLabel}</span>
          <address className="desk-address">{addrText}</address>
          <div className="desk-sheet__row">
            <button type="button" className="iris-ghost-btn" onClick={() => copy('addr', addrText)}>
              {copiedField === 'addr' ? t.copied : t.copyAddress}
            </button>
          </div>
        </div>
      </div>

      <div className="desk-sheet__col">
        <div className="desk-sheet__part">
          <span className="desk-label">{t.tastesLabel}</span>
          <p className="desk-peer">
            <span className="desk-peer__name">{card.recipient.displayName}</span>
            <span className="desk-peer__place">
              {card.recipient.city}, {card.recipient.country}
            </span>
          </p>
          {card.recipient.languages && (
            <p className="iris-hint">
              {t.languagesLabel}: {card.recipient.languages}
            </p>
          )}
          {card.recipient.bio && <p className="desk-peer__bio">{card.recipient.bio}</p>}
          {card.recipient.tastes && <p className="desk-peer__tastes">{card.recipient.tastes}</p>}
        </div>

        {promptText && (
          <div className="desk-sheet__part">
            <span className="desk-label">{t.promptLabel}</span>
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
  // Açık kâğıt nerede dursun: zarfın altında (yeni açıldı) ya da fişlerin altında
  const [sheetSpot, setSheetSpot] = useState('envelope');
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
      setSheetSpot('envelope');
      loadDesk();
      return;
    }

    const code = res.data?.error;
    if (code === 'slot_limit') setError(t.slotFull);
    else if (code === 'no_recipients') setError(t.noRecipients);
    else if (code === 'profile_incomplete') onNavigate('/ledger?welcome=1');
    else setError(t.drawError);
  };

  if (!desk) {
    return (
      <section className="desk-room" aria-busy="true">
        <div className="desk-inner">
          <p className="desk-intro__lead">…</p>
        </div>
      </section>
    );
  }

  const slotFull = desk.slots.used >= desk.slots.limit;
  const deskTop = desk.assets?.deskTop || null;
  const openCard =
    freshCard && openId === freshCard.id
      ? freshCard
      : desk.traveling.find((card) => card.id === openId) || null;
  const envelopeLine = drawing ? t.drawing : slotFull ? t.slotFull : t.envelopeHint;

  const sheet = openCard && (
    <article className="desk-sheet" key={openCard.id}>
      <h2 className="desk-sheet__title">{t.sheetTitle(openCard.recipient.displayName)}</h2>
      <EnvelopeDetails card={openCard} lang={lang} t={t} />
    </article>
  );

  return (
    <section
      className={deskTop ? 'desk-room has-photo' : 'desk-room'}
      style={deskTop ? { '--desk-photo': `url(${deskTop})` } : undefined}
    >
      <div className="desk-inner">
        {/* Masa: ortada zarf, kenarlarında bırakılmış iki kâğıt */}
        <div className="desk-scene">
          <header className="desk-intro">
            <h1 className="desk-intro__title">{t.title}</h1>
            <p className="desk-intro__lead">{t.lead}</p>
          </header>

          {!desk.profileReady ? (
            <div className="desk-note">
              <h2 className="desk-note__title">{t.profileBannerTitle}</h2>
              <p>{t.profileBannerBody}</p>
              <button type="button" className="iris-btn" onClick={() => onNavigate('/ledger?welcome=1')}>
                {t.goToLedger}
              </button>
            </div>
          ) : (
            <div className="desk-envelope">
              <button
                type="button"
                className={drawing ? 'desk-envelope__btn is-drawing' : 'desk-envelope__btn'}
                disabled={drawing || slotFull}
                aria-label={t.drawBtn}
                onClick={onDraw}
              >
                <img src="/assets/letter.png" width="640" height="386" alt="" />
              </button>

              <p className="desk-envelope__line" aria-live="polite">
                {envelopeLine}
              </p>

              {error && <p className="desk-envelope__error">{error}</p>}
            </div>
          )}

          {/* Sayılar: masanın kenarındaki çizgili defter yaprağı */}
          <dl className="desk-ledger" aria-label={t.ledgerTitle}>
            <div>
              <dt>{t.slotsLabel}</dt>
              <dd>
                {desk.slots.used} / {desk.slots.limit}
              </dd>
            </div>
            <div>
              <dt>{t.sentCount}</dt>
              <dd>{desk.stats.sentStamped}</dd>
            </div>
            <div>
              <dt>{t.receivedCount}</dt>
              <dd>{desk.stats.receivedStamped}</dd>
            </div>
            <div>
              <dt>{t.incomingCount}</dt>
              <dd>{desk.stats.incomingTraveling}</dd>
            </div>
          </dl>

          <StampNews lang={lang} onOpen={() => onNavigate('/album')} />
        </div>

        {desk.travelMode && (
          <p className="desk-tag">
            <span>{t.travelBanner(desk.travelMode.city, desk.travelMode.country)}</span>
            <button type="button" onClick={() => onNavigate('/ledger')}>
              {t.travelEdit}
            </button>
          </p>
        )}

        {/* Yeni açılan zarfın içinden çıkan kâğıt */}
        {sheetSpot === 'envelope' && sheet}

        <div className="desk-road">
          <h2 className="desk-road__title">{t.travelingTitle}</h2>

          {desk.traveling.length === 0 ? (
            <p className="desk-road__empty">{t.travelingEmpty}</p>
          ) : (
            <ul className="desk-slips">
              {desk.traveling.map((card) => {
                const expanded = openId === card.id;
                const progress = Math.min(1, card.daysElapsed / card.expiryDays);
                return (
                  <li key={card.id}>
                    <button
                      type="button"
                      className={expanded ? 'desk-slip is-open' : 'desk-slip'}
                      aria-expanded={expanded}
                      onClick={() => {
                        setOpenId(expanded ? null : card.id);
                        setSheetSpot('road');
                      }}
                    >
                      <span className="desk-slip__code">{card.code}</span>
                      <span className="desk-slip__peer">{card.recipient.displayName}</span>
                      <span className="desk-slip__city">
                        {card.recipient.city}, {card.recipient.country}
                      </span>
                      <span className="desk-slip__road" style={{ '--progress': progress }} aria-hidden="true" />
                      <span className="desk-slip__day">{t.slipDay(card.daysElapsed)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {/* Yoldaki bir fiş açıldığında kâğıt fişlerin hemen altına çıkar */}
          {sheetSpot === 'road' && sheet}
        </div>
      </div>
    </section>
  );
}
