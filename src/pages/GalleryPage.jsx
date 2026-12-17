import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import FeaturedCard from '../components/FeaturedCard.jsx';
import { appCopy } from '../content/appCopy.js';
import { apiRequest } from '../lib/api.js';
import { noteClass } from '../lib/noteStyle.js';
import '../styles/gallery.css';
import '../styles/day.css';
import '../styles/gallery-day.css';

/** Kart kimliğinden [-1.2, +1.2] derece arası sabit, doğal bir duruş açısı üretir. */
function cardTilt(id) {
  const hash = Math.sin(id * 12.9898 + 78.233) * 43758.5453;
  const frac = hash - Math.floor(hash);
  return Number((frac * 2.4 - 1.2).toFixed(2));
}

function formatYear(iso) {
  if (!iso) return String(new Date().getFullYear());
  const d = new Date(iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`);
  return Number.isNaN(d.getTime()) ? String(new Date().getFullYear()) : String(d.getFullYear());
}

/** Fotoğrafsız kartpostalların arka yüzü: solda not, sağda CSS pul ve çıkış şehir damgası. */
function PostcardBack({ card, backImageUrl, t }) {
  const ringId = useId();
  const cityLabel = (card.fromCity || 'IRIS').toLocaleUpperCase('tr-TR').slice(0, 14);
  const year = formatYear(card.stampedAt);

  return (
    <div
      className="wall-card-back"
      style={backImageUrl ? { backgroundImage: `url(${backImageUrl})` } : undefined}
    >
      <div className={noteClass('wall-card-back__note', card.thankYouNote)}>
        <p>{card.thankYouNote ? `“${card.thankYouNote}”` : t.backNoteFallback}</p>
      </div>

      <div className="wall-card-back__divider" aria-hidden="true" />

      <div className="wall-card-back__right">
        <div className="wall-card-back__stamp-row">
          <div className="wall-stamp" aria-hidden="true">
            <div className="wall-stamp__inner">
              <svg viewBox="0 0 40 40">
                <path d="M6 28 a14 14 0 0 1 28 0" />
                <path d="M11 28 a9 9 0 0 1 18 0" />
                <path d="M16 28 a4 4 0 0 1 8 0" />
              </svg>
            </div>
          </div>

          <svg className="wall-postmark" viewBox="0 0 120 120" aria-hidden="true">
            <defs>
              <path id={ringId} d="M60,60 m-43,0 a43,43 0 1,1 86,0 a43,43 0 1,1 -86,0" />
            </defs>
            <circle cx="60" cy="60" r="55" />
            <circle cx="60" cy="60" r="33" />
            <text className="wall-postmark__ring">
              <textPath href={`#${ringId}`} startOffset="0" textLength="260">
                {`${cityLabel} • SENT BY IRIS • `}
              </textPath>
            </text>
            <text className="wall-postmark__city" x="60" y="63" textAnchor="middle">
              {year}
            </text>
          </svg>
        </div>

        <div className="wall-card-back__lines" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      </div>
    </div>
  );
}

/** Kartpostalın ön (fotoğraflı) veya arka (fotoğrafsız) yüzü. */
function PostcardFace({ card, backImageUrl, t }) {
  if (card.photoUrl) {
    return (
      <div className="wall-face">
        <div className="wall-card-front">
          <img
            src={card.photoUrl}
            alt={
              card.fromCity
                ? t.photoAlt(card.fromCity, card.toCity, card.code)
                : t.photoAltNoOrigin(card.toCity, card.code)
            }
            loading="lazy"
          />
        </div>
      </div>
    );
  }
  return (
    <div className="wall-face">
      <PostcardBack card={card} backImageUrl={backImageUrl} t={t} />
    </div>
  );
}

/** Odak tuzağı ve Esc kapanışına sahip büyük kartpostal görünümü. */
function CardLightbox({ card, backImageUrl, lang, user, t, onNavigate, onClose, onPhotoHidden }) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';

  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState('address_visible');
  const [details, setDetails] = useState('');
  const [reportNotice, setReportNotice] = useState('');
  const [reportError, setReportError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    const getFocusable = () =>
      Array.from(
        dialog.querySelectorAll(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );

    const first = getFocusable()[0];
    first?.focus();

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = getFocusable();
      if (items.length === 0) return;
      const head = items[0];
      const tail = items[items.length - 1];
      if (event.shiftKey && document.activeElement === head) {
        event.preventDefault();
        tail.focus();
      } else if (!event.shiftKey && document.activeElement === tail) {
        event.preventDefault();
        head.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  const submitReport = async (event) => {
    event.preventDefault();
    setReportError('');
    const res = await apiRequest('/api/reports', {
      method: 'POST',
      body: { cardId: card.id, reason, details },
    });
    if (res.ok) {
      setReportNotice(res.data.photoHidden ? t.reportPhotoHidden : t.reportSent);
      setReporting(false);
      setDetails('');
      if (res.data.photoHidden) onPhotoHidden(card.id);
    } else {
      setReportError(t.reportError);
    }
  };

  const goTo = (event, handle) => {
    event.preventDefault();
    onClose();
    onNavigate(`/@${handle}`);
  };

  return (
    <div
      className="wall-dialog-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="wall-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <button type="button" className="wall-dialog__close" onClick={onClose}>
          {t.closeDialog}
        </button>

        <div className="wall-dialog__artwork">
          <PostcardFace card={card} backImageUrl={backImageUrl} t={t} />
        </div>

        <div className="wall-dialog__details">
          <h2 id={titleId} className="wall-dialog__route">
            {card.fromCity ? t.route(card.fromCity, card.toCity) : card.toCity}
          </h2>
          <p className="wall-dialog__journey">
            {t.daysMeta(card.travelDays)}, {card.distanceKm.toLocaleString(locale)} km
          </p>

          {card.thankYouNote && (
            <blockquote className={noteClass('wall-dialog__note', card.thankYouNote)}>“{card.thankYouNote}”</blockquote>
          )}

          <dl className="wall-dialog__people">
            <div>
              <dt>{t.messengerLabel}</dt>
              <dd>
                {card.senderName && card.senderHandle ? (
                  <a
                    href={`/@${card.senderHandle}`}
                    className="wall-dialog__link"
                    onClick={(e) => goTo(e, card.senderHandle)}
                  >
                    {card.senderName}
                  </a>
                ) : (
                  card.senderName || t.anonymousSender
                )}
              </dd>
            </div>
            <div>
              <dt>{t.keeperLabel}</dt>
              <dd>
                {card.recipientHandle ? (
                  <a
                    href={`/@${card.recipientHandle}`}
                    className="wall-dialog__link"
                    onClick={(e) => goTo(e, card.recipientHandle)}
                  >
                    {card.recipientName}
                  </a>
                ) : (
                  card.recipientName
                )}
              </dd>
            </div>
          </dl>

          {user && (
            <div className="wall-dialog__report">
              {reportNotice ? (
                <p className="iris-hint">{reportNotice}</p>
              ) : reporting ? (
                <form className="wall-report-form" onSubmit={submitReport}>
                  <select
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    aria-label={t.reportTitle}
                  >
                    {Object.entries(t.reportReasons).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    maxLength={400}
                    placeholder={t.reportDetailsPlaceholder}
                    value={details}
                    onChange={(e) => setDetails(e.target.value)}
                  />
                  {reportError && <p className="iris-error" role="alert">{reportError}</p>}
                  <div className="wall-report-actions">
                    <button type="submit" className="iris-ghost-btn">
                      {t.reportSend}
                    </button>
                    <button
                      type="button"
                      className="room-link"
                      onClick={() => setReporting(false)}
                    >
                      {t.reportCancel}
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  type="button"
                  className="wall-report-trigger"
                  onClick={() => setReporting(true)}
                >
                  {t.reportBtn}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function GalleryPage({ lang, user, onNavigate }) {
  const t = appCopy[lang].gallery;
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';

  const [data, setData] = useState(null);
  const [selected, setSelected] = useState(null); // { card }
  const [filter, setFilter] = useState('all');
  const [loadingMore, setLoadingMore] = useState(false);
  const [progress, setProgress] = useState({ ratio: 0, index: 1 });
  const triggerRef = useRef(null);
  const trackRef = useRef(null);
  const dragRef = useRef({ active: false, startX: 0, startLeft: 0, moved: false });

  useEffect(() => {
    let active = true;
    apiRequest('/api/gallery').then((res) => {
      if (active && res.ok) setData(res.data);
    });
    return () => {
      active = false;
    };
  }, []);

  const openCard = (card, buttonEl) => {
    triggerRef.current = buttonEl;
    setSelected({ card });
  };

  const closeCard = () => {
    setSelected(null);
    requestAnimationFrame(() => triggerRef.current?.focus());
  };

  const hidePhoto = (cardId) => {
    setData((curr) =>
      curr
        ? {
            ...curr,
            cards: curr.cards.map((c) => (c.id === cardId ? { ...c, photoUrl: null } : c)),
            // Bugünün kartının fotoğrafı gizlenirse kart öne çıkmaz.
            featured: curr.featured?.id === cardId ? null : curr.featured,
          }
        : curr,
    );
    setSelected((curr) =>
      curr && curr.card.id === cardId
        ? { ...curr, card: { ...curr.card, photoUrl: null } }
        : curr,
    );
  };

  const loadMore = async () => {
    if (!data || loadingMore) return;
    setLoadingMore(true);
    const res = await apiRequest(`/api/gallery?offset=${data.cards.length}`);
    setLoadingMore(false);
    if (res.ok) {
      setData((curr) => {
        if (!curr) return curr;
        const seen = new Set(curr.cards.map((c) => c.id));
        const fresh = res.data.cards.filter((c) => !seen.has(c.id));
        return { ...curr, cards: [...curr.cards, ...fresh], total: res.data.total };
      });
    }
  };

  // Fig. numaraları tüm listeye göre verilir; süzgeç numarayı değiştirmez.
  const pieces = useMemo(() => {
    if (!data) return [];
    const total = Math.max(data.total || 0, data.cards.length);
    return data.cards.map((card, index) => ({ card, fig: String(total - index).padStart(2, '0') }));
  }, [data]);

  const countries = useMemo(() => {
    const set = new Set();
    for (const { card } of pieces) if (card.toCountry) set.add(card.toCountry);
    return [...set].sort((a, b) => a.localeCompare(b, locale));
  }, [pieces, locale]);

  const visible = filter === 'all' ? pieces : pieces.filter(({ card }) => card.toCountry === filter);
  const hasMore = data ? data.cards.length < (data.total || 0) : false;

  const updateProgress = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const ratio = max > 0 ? Math.min(1, Math.max(0, el.scrollLeft / max)) : 0;
    const count = el.querySelectorAll('.gl-piece').length;
    setProgress({ ratio, index: count ? Math.min(count, Math.round(ratio * (count - 1)) + 1) : 0 });
  }, []);

  useEffect(() => {
    updateProgress();
  }, [updateProgress, visible.length, filter]);

  // Süzgeç değişince şerit başa döner.
  useEffect(() => {
    if (trackRef.current) trackRef.current.scrollLeft = 0;
  }, [filter]);

  const scrollTrack = (dir) => {
    const el = trackRef.current;
    if (!el) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: reduce ? 'auto' : 'smooth' });
  };

  const onTrackKeyDown = (event) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      scrollTrack(1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      scrollTrack(-1);
    }
  };

  // Fareyle sürükleme: dokunmatik ekran kendi kaydırmasını kullanır.
  const onTrackPointerDown = (event) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    const el = trackRef.current;
    if (!el) return;
    dragRef.current = { active: true, startX: event.clientX, startLeft: el.scrollLeft, moved: false };
    el.classList.add('is-dragging');

    const onMove = (e) => {
      const drag = dragRef.current;
      if (!drag.active) return;
      const dx = e.clientX - drag.startX;
      if (Math.abs(dx) > 5) drag.moved = true;
      el.scrollLeft = drag.startLeft - dx;
    };
    const onUp = () => {
      dragRef.current.active = false;
      el.classList.remove('is-dragging');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      // Sürükleme sonrası gelen tıklama bir kartı açmasın
      setTimeout(() => {
        dragRef.current.moved = false;
      }, 0);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const onTrackClickCapture = (event) => {
    if (dragRef.current.moved) {
      event.stopPropagation();
      event.preventDefault();
    }
  };

  if (!data) {
    return (
      <section className="day-room gl-room" aria-busy="true">
        <div className="day-inner">
          <p className="gl-lead">…</p>
        </div>
      </section>
    );
  }

  const backImageUrl = data.assets?.postcardBack || null;
  const isEmpty = data.cards.length === 0;

  return (
    <section className="day-room gl-room">
      <div className="day-inner">
        <header className="gl-head">
          <h1 className="gl-title">{t.title}</h1>
          <p className="gl-lead">{t.lead}</p>
        </header>

        {data.featured?.photoUrl && (
          <FeaturedCard card={data.featured} lang={lang} onOpen={(el) => openCard(data.featured, el)} />
        )}
      </div>

      {isEmpty ? (
        <div className="day-inner">
          <div className="gl-empty">
            <p className="gl-empty__text">{t.emptyTitle}</p>
            <button type="button" className="iris-btn" onClick={() => onNavigate(user ? '/desk' : '/login')}>
              {t.emptyCta}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="day-inner gl-bar">
            <div className="gl-filter" role="group" aria-label={t.filterLabel}>
              {['all', ...countries].map((value) => (
                <button
                  key={value}
                  type="button"
                  className={filter === value ? 'gl-filter__btn is-active' : 'gl-filter__btn'}
                  aria-pressed={filter === value}
                  onClick={() => setFilter(value)}
                >
                  {value === 'all' ? t.filterAll : value}
                </button>
              ))}
            </div>
            <div className="gl-nav">
              <span className="gl-nav__count" aria-live="off">
                {t.position(progress.index, visible.length)}
              </span>
              <button type="button" className="gl-nav__btn" onClick={() => scrollTrack(-1)}>
                {t.prev}
              </button>
              <button type="button" className="gl-nav__btn" onClick={() => scrollTrack(1)}>
                {t.next}
              </button>
            </div>
          </div>

          {/* Yatay şerit: fareyle sürüklenir, dokunmatikte kaydırılır, ok tuşlarıyla gezilir */}
          <ul
            ref={trackRef}
            className="gl-track"
            role="region"
            tabIndex={0}
            aria-label={t.trackLabel}
            onScroll={updateProgress}
            onKeyDown={onTrackKeyDown}
            onPointerDown={onTrackPointerDown}
            onClickCapture={onTrackClickCapture}
          >
            {visible.map(({ card, fig }) => (
              <li className="gl-piece" key={card.id} style={{ '--tilt': `${cardTilt(card.id)}deg` }}>
                <button
                  type="button"
                  className="wall-card-btn"
                  aria-label={
                    card.fromCity
                      ? t.openCardAria(fig, card.fromCity, card.toCity)
                      : t.openCardAriaNoOrigin(fig, card.toCity)
                  }
                  onClick={(e) => openCard(card, e.currentTarget)}
                >
                  <span className="wall-card-surface">
                    <PostcardFace card={card} backImageUrl={backImageUrl} t={t} />
                  </span>
                </button>
                <p className="wall-caption">
                  <span className="wall-caption__route">
                    {card.fromCity
                      ? t.placardRoute(fig, card.fromCity, card.toCity)
                      : t.placardRouteNoOrigin(fig, card.toCity)}
                  </span>
                  <span className="wall-caption__meta">
                    {t.placardMeta(card.travelDays, card.distanceKm.toLocaleString(locale))}
                  </span>
                </p>
              </li>
            ))}
            {hasMore && (
              <li className="gl-more">
                <button type="button" className="iris-ghost-btn" disabled={loadingMore} onClick={loadMore}>
                  {loadingMore ? t.loadingMore : t.loadMore}
                </button>
              </li>
            )}
          </ul>

          {/* Seyir çizgisi: şeritte nerede olduğun */}
          <div className="day-inner">
            <div className="gl-line" aria-hidden="true">
              <span style={{ '--ratio': progress.ratio }} />
            </div>
          </div>
        </>
      )}

      {selected && (
        <CardLightbox
          card={selected.card}
          backImageUrl={backImageUrl}
          lang={lang}
          user={user}
          t={t}
          onNavigate={onNavigate}
          onClose={closeCard}
          onPhotoHidden={hidePhoto}
        />
      )}
    </section>
  );
}
