import { useCallback, useEffect, useState } from 'react';
import { appCopy } from '../content/appCopy.js';
import StampNews from '../components/StampNews.jsx';
import GreetingNote from '../components/GreetingNote.jsx';
import { apiRequest } from '../lib/api.js';
import '../styles/day.css';
import '../styles/desk-day.css';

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

/** Zarfın etrafındaki posta damgası: üstte üyenin şehri, altta bugünün tarihi.
 *  Zarf her açıldığında key değişir ve damga bir kez daha basılır. */
function Postmark({ city, lang, pressKey }) {
  const locale = lang === 'tr' ? 'tr-TR' : 'en-GB';
  const date = new Date().toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' });
  const top = (city || 'IRIS').toLocaleUpperCase(locale);
  return (
    <svg key={pressKey} className="dk-postmark" viewBox="0 0 400 400" aria-hidden="true" focusable="false">
      <circle cx="200" cy="200" r="190" />
      <circle cx="200" cy="200" r="181" className="is-thin" />
      <circle cx="200" cy="200" r="116" className="is-thin" />
      <path id="dk-pm-top" d="M 62 200 A 138 138 0 0 1 338 200" fill="none" stroke="none" />
      <path id="dk-pm-bottom" d="M 38 200 A 162 162 0 0 0 362 200" fill="none" stroke="none" />
      <text>
        <textPath href="#dk-pm-top" startOffset="50%" textAnchor="middle">
          {top}
        </textPath>
      </text>
      <text>
        <textPath href="#dk-pm-bottom" startOffset="50%" textAnchor="middle">
          {date}
        </textPath>
      </text>
    </svg>
  );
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
    <div className="dk-sheet__body">
      <div className="dk-sheet__col">
        <div className="dk-sheet__part">
          <span className="dk-label">{t.codeLabel}</span>
          <div className="dk-sheet__row">
            <span className="dk-code">{card.code}</span>
            <button type="button" className="iris-ghost-btn" onClick={() => copy('code', card.code)}>
              {copiedField === 'code' ? t.copied : t.copyCode}
            </button>
          </div>
        </div>

        <div className="dk-sheet__part">
          <span className="dk-label">{t.addressLabel}</span>
          <address className="dk-address">{addrText}</address>
          <div className="dk-sheet__row">
            <button type="button" className="iris-ghost-btn" onClick={() => copy('addr', addrText)}>
              {copiedField === 'addr' ? t.copied : t.copyAddress}
            </button>
          </div>
        </div>
      </div>

      <div className="dk-sheet__col">
        <div className="dk-sheet__part">
          <span className="dk-label">{t.tastesLabel}</span>
          <p className="dk-peer">
            <span className="dk-peer__name">{card.recipient.displayName}</span>
            <span className="dk-peer__place">
              {card.recipient.city}, {card.recipient.country}
            </span>
          </p>
          {card.recipient.languages && (
            <p className="iris-hint">
              {t.languagesLabel}: {card.recipient.languages}
            </p>
          )}
          {card.recipient.bio && <p className="dk-peer__bio">{card.recipient.bio}</p>}
          {card.recipient.tastes && <p className="dk-peer__tastes">{card.recipient.tastes}</p>}
        </div>

        {promptText && (
          <div className="dk-sheet__part">
            <span className="dk-label">{t.promptLabel}</span>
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
  // Açık kâğıt nerede dursun: zarfın altında (yeni açıldı) ya da yoldaki kartların altında
  const [sheetSpot, setSheetSpot] = useState('envelope');
  const [drawing, setDrawing] = useState(false);
  const [error, setError] = useState('');
  const [pressKey, setPressKey] = useState(0);
  // "Postaladım" isteği süren kartın kimliği ve varsa hata satırı
  const [postingId, setPostingId] = useState(null);
  const [postError, setPostError] = useState('');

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
      setPressKey((n) => n + 1);
      loadDesk();
      return;
    }

    const code = res.data?.error;
    if (code === 'slot_limit') setError(t.slotFull);
    else if (code === 'no_recipients') setError(t.noRecipients);
    else if (code === 'resting') setError(t.restingDraw);
    else if (code === 'profile_incomplete') onNavigate('/ledger?welcome=1');
    else setError(t.drawError);
  };

  const onPosted = async (cardId) => {
    setPostingId(cardId);
    setPostError('');
    const res = await apiRequest(`/api/cards/${cardId}/posted`, { method: 'POST' });
    // Zaten işaretlenmişse (409) masa yeniden yüklenince doğru durum görünür.
    if (!res.ok && res.data?.error !== 'already_posted') setPostError(t.postError);
    await loadDesk();
    setPostingId(null);
  };

  if (!desk) {
    return (
      <section className="day-room dk-room" aria-busy="true">
        <div className="day-inner">
          <p className="dk-lead">…</p>
        </div>
      </section>
    );
  }

  const slotFull = desk.slots.used >= desk.slots.limit;
  const openCard =
    freshCard && openId === freshCard.id
      ? freshCard
      : desk.traveling.find((card) => card.id === openId) || null;
  const envelopeLine = drawing ? t.drawing : slotFull ? t.slotFull : t.envelopeHint;

  const sheet = openCard && (
    <article className="dk-sheet" key={openCard.id}>
      <h2 className="dk-sheet__title">{t.sheetTitle(openCard.recipient.displayName)}</h2>
      <EnvelopeDetails card={openCard} lang={lang} t={t} />
      <GreetingNote city={openCard.recipient.city} country={openCard.recipient.country} lang={lang} />
    </article>
  );

  return (
    <section className="day-room dk-room">
      <div className="day-inner">
        {desk.travelMode && (
          <p className="dk-tag">
            <span>{t.travelBanner(desk.travelMode.city, desk.travelMode.country)}</span>
            <button type="button" onClick={() => onNavigate('/ledger')}>
              {t.travelEdit}
            </button>
          </p>
        )}

        <div className="dk-hero">
          <div className="dk-hero__head">
            <h1 className="dk-title">{t.title}</h1>
            <p className="dk-lead">{t.lead}</p>
          </div>

          <div className="dk-stage">
            {!desk.profileReady ? (
              <div className="dk-note">
                <h2 className="dk-note__title">{t.profileBannerTitle}</h2>
                <p>{t.profileBannerBody}</p>
                <button type="button" className="iris-btn" onClick={() => onNavigate('/ledger?welcome=1')}>
                  {t.goToLedger}
                </button>
              </div>
            ) : (
              <>
                <div className="dk-ring">
                  <Postmark city={desk.travelMode?.city || desk.home?.city} lang={lang} pressKey={pressKey} />
                  <button
                    type="button"
                    className={drawing ? 'dk-envelope is-drawing' : 'dk-envelope'}
                    disabled={drawing || slotFull}
                    aria-label={t.drawBtn}
                    onClick={onDraw}
                  >
                    <img src="/assets/letter.png" width="640" height="451" alt="" />
                  </button>
                </div>

                <p className="dk-envelope__line" aria-live="polite">
                  {envelopeLine}
                </p>

                {error && <p className="dk-envelope__error">{error}</p>}

                <a
                  href="/print"
                  className="dk-print"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/print');
                  }}
                >
                  {appCopy[lang].print.deskLink}
                </a>
              </>
            )}
          </div>
        </div>

        <div className="dk-foot">
          <dl className="dk-receipt" aria-label={t.ledgerTitle}>
            <div>
              <dd>
                {desk.slots.used} / {desk.slots.limit}
              </dd>
              <dt>{t.slotsLabel}</dt>
            </div>
            <div>
              <dd>{desk.stats.sentStamped}</dd>
              <dt>{t.sentCount}</dt>
            </div>
            <div>
              <dd>{desk.stats.receivedStamped}</dd>
              <dt>{t.receivedCount}</dt>
            </div>
            <div>
              <dd>{desk.stats.incomingTraveling}</dd>
              <dt>{t.incomingCount}</dt>
            </div>
          </dl>

          <StampNews lang={lang} onOpen={() => onNavigate('/album')} />
        </div>

        {/* Alıcıya yalnızca sayı söylenir: kimden, nereden geldiği damgalanana kadar bilinmez */}
        {desk.stats.incomingTraveling > 0 && (
          <p className="dk-incoming">{t.incomingLine(desk.stats.incomingTraveling)}</p>
        )}

        {/* Yeni açılan zarfın içinden çıkan kâğıt */}
        {sheetSpot === 'envelope' && sheet}

        <div className="dk-road">
          <h2 className="dk-road__title">{t.travelingTitle}</h2>

          {desk.traveling.length === 0 ? (
            <p className="dk-road__empty">{t.travelingEmpty}</p>
          ) : (
            <ul className="dk-slips">
              {desk.traveling.map((card) => {
                const expanded = openId === card.id;
                const posted = Boolean(card.postedAt);
                // Yol çizgisi kart postalanınca ilerlemeye başlar.
                const progress = posted ? Math.min(1, card.daysElapsed / card.expiryDays) : 0;
                return (
                  <li key={card.id}>
                    <button
                      type="button"
                      className={expanded ? 'dk-slip is-open' : 'dk-slip'}
                      aria-expanded={expanded}
                      onClick={() => {
                        setOpenId(expanded ? null : card.id);
                        setSheetSpot('road');
                      }}
                    >
                      <span className="dk-slip__code">{card.code}</span>
                      <span className="dk-slip__who">
                        <span className="dk-slip__peer">{card.recipient.displayName}</span>
                        <span className="dk-slip__city">
                          {card.recipient.city}, {card.recipient.country}
                        </span>
                      </span>
                      <span className="dk-track" style={{ '--progress': progress }} aria-hidden="true">
                        <span />
                      </span>
                      <span className="dk-slip__day">
                        <span className="dk-slip__state">{posted ? t.onItsWay : t.notPosted}</span>
                        <span>{posted ? t.slipDay(card.daysElapsed) : t.postByLeft(card.postByDaysLeft)}</span>
                      </span>
                    </button>
                    {!posted && (
                      <div className="dk-slip__post">
                        <p>{t.postHint}</p>
                        <button
                          type="button"
                          className="dk-slip__post-btn"
                          disabled={postingId === card.id}
                          onClick={() => onPosted(card.id)}
                        >
                          {postingId === card.id ? t.postedSaving : t.postedBtn}
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {postError && (
            <p className="dk-envelope__error" role="alert">
              {postError}
            </p>
          )}

          {/* Yoldaki bir kart açıldığında kâğıt listenin hemen altına çıkar */}
          {sheetSpot === 'road' && sheet}
        </div>
      </div>
    </section>
  );
}
