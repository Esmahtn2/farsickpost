import { useEffect, useMemo, useRef, useState } from 'react';
import CardFace, { codeHash } from '../components/CardFace.jsx';
import PainterlyAtlas from '../components/PainterlyAtlas.jsx';
import StampBook from '../components/StampBook.jsx';
import { NextStamp, StampCheer } from '../components/StampNews.jsx';
import { appCopy } from '../content/appCopy.js';
import { apiRequest } from '../lib/api.js';
import { cleanPostcardImage } from '../lib/imageClean.js';
import { noteClass } from '../lib/noteStyle.js';
import ShareCardButton from '../components/ShareCardButton.jsx';
import { buildCardStory } from '../lib/shareImage.js';
import '../styles/room.css';
import '../styles/summary.css';

const GROUPS = ['sent', 'received', 'favorites', 'map', 'stamps'];
const SENT_FILTERS = ['all', 'traveling', 'arrived', 'expired'];
const HIDE_AVAILABLE_KEY = 'sentbyiris.stamps.hideAvailable';
const PAGE_SIZE = 24;

/**
 * Masaya bırakılmış kart: eğim, hafif kayma ve boy kartın kodundan gelir;
 * böylece her çizimde aynı kalır. Fotoğraflı kartlar biraz daha büyük durur,
 * çizimli kartların arasında arada bir geniş (panorama) kart çıkar.
 */
function layoutFor(card) {
  const hash = codeHash(card.code);
  const kind = card.photoUrl ? 'photo' : (hash >>> 24) % 6 === 0 ? 'wide' : 'drawn';
  return {
    kind,
    style: {
      '--tilt': `${(((hash >>> 4) % 9) - 4) * 0.42}deg`,
      '--lift': `${((hash >>> 16) % 4) * 0.3}rem`,
    },
    side: (hash >>> 20) & 1 ? 'end' : 'start',
  };
}

function readHideAvailable() {
  try {
    return localStorage.getItem(HIDE_AVAILABLE_KEY) === '1';
  } catch {
    return false;
  }
}

// Sunucudan gelen zamanı tarihe çevirir: ISO-8601 (2026-12-24T10:00:00.000Z);
// eski 'YYYY-MM-DD HH:MM:SS' (UTC) biçimi de okunur.
function parseDate(value) {
  if (!value) return null;
  const text = String(value);
  const date = new Date(text.includes('T') ? text : `${text.replace(' ', 'T')}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Kartlarım: Gönderdiklerim ve Aldıklarım olarak ikiye ayrılan kart kaydı.
 * Her kart bir kartpostal olarak görünür; fotoğrafı yoksa çizilmiş bir
 * varsayılan yüz gelir. Gönderen her zaman, alıcı damgaladıktan sonra
 * fotoğraf ekleyebilir; ilk eklenen kalır ve yalnızca ekleyen değiştirir.
 * Alıcı, kendisine doğru yoldaki kartları burada görmez.
 */
export default function CardsPage({ lang, initialTab = 'sent', onNavigate }) {
  const t = appCopy[lang].cards;
  const atlasCopy = appCopy[lang].atlas;
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';

  const [atlas, setAtlas] = useState(null);
  const [expired, setExpired] = useState([]);
  const [failed, setFailed] = useState(false);
  const [group, setGroup] = useState(GROUPS.includes(initialTab) ? initialTab : 'sent');
  const [sentFilter, setSentFilter] = useState('all');
  const [hideAvailable, setHideAvailable] = useState(readHideAvailable);
  const [photoState, setPhotoState] = useState({ id: null, busy: false, error: '' });
  const [limit, setLimit] = useState(PAGE_SIZE);

  // Sekme ya da süzgeç değişince liste yeniden ilk 24 kartla başlar.
  const chooseGroup = (key) => {
    setGroup(key);
    setLimit(PAGE_SIZE);
  };
  const chooseFilter = (key) => {
    setSentFilter(key);
    setLimit(PAGE_SIZE);
  };

  const updateHideAvailable = (next) => {
    setHideAvailable(next);
    try {
      localStorage.setItem(HIDE_AVAILABLE_KEY, next ? '1' : '0');
    } catch {
      /* localStorage kapalı olabilir */
    }
  };
  const fileRef = useRef(null);
  const targetRef = useRef(null);

  useEffect(() => {
    let active = true;
    Promise.all([apiRequest('/api/atlas'), apiRequest('/api/ledger')]).then(([a, l]) => {
      if (!active) return;
      if (!a.ok) {
        setFailed(true);
        return;
      }
      setAtlas(a.data);
      if (l.ok) setExpired(l.data.sent.filter((card) => card.status === 'expired'));
    });
    return () => {
      active = false;
    };
  }, []);

  const lists = useMemo(() => {
    const routes = atlas?.routes ?? [];
    const fromRoute = (r) => ({
      id: r.id,
      code: r.code,
      direction: r.direction,
      status: r.status,
      peerName: r.peerName,
      city: r.direction === 'sent' ? r.to.city : r.from.city,
      country: r.direction === 'sent' ? r.to.country : r.from.country,
      days: r.travelDays,
      km: r.distanceKm,
      sentAt: r.sentAt,
      note: r.thankYouNote,
      photoUrl: r.photoUrl,
      photoMine: r.photoMine,
      isFavorite: r.isFavorite,
      // Paylaşılabilir görsel: karşı tarafın şehri yalnızca duvarı açıksa, yoksa ülkesi.
      share: {
        direction: r.direction,
        fromCity: r.direction === 'sent' || r.peerPublic ? r.from.city : '',
        fromCountry: r.from.country,
        toCity: r.direction === 'received' || r.peerPublic ? r.to.city : '',
        toCountry: r.to.country,
        km: r.distanceKm,
        days: r.travelDays,
        stampedAt: r.stampedAt,
      },
    });

    const sentLive = routes.filter((r) => r.direction === 'sent').map(fromRoute);
    const expiredRows = expired.map((c) => ({
      id: c.id,
      code: c.code,
      direction: 'sent',
      status: 'expired',
      peerName: c.peerName,
      city: c.peerCity,
      country: c.peerCountry,
      days: c.travelDays,
      km: c.distanceKm,
      sentAt: c.sentAt,
      note: '',
      photoUrl: c.photoUrl,
      photoMine: c.photoMine,
      isFavorite: false,
    }));
    const sent = [...sentLive, ...expiredRows].sort((x, y) => (x.sentAt < y.sentAt ? 1 : -1));
    const received = routes
      .filter((r) => r.direction === 'received' && r.status === 'stamped')
      .map(fromRoute);

    return {
      sent,
      received,
      favorites: [...sent, ...received].filter((c) => c.isFavorite),
      bySentFilter: {
        all: sent,
        traveling: sent.filter((c) => c.status === 'traveling'),
        arrived: sent.filter((c) => c.status === 'stamped'),
        expired: sent.filter((c) => c.status === 'expired'),
      },
    };
  }, [atlas, expired]);

  // Bir kartın alanlarını hem rota listesinde hem süresi dolanlarda günceller.
  const patchCard = (cardId, patch) => {
    setAtlas((curr) => ({
      ...curr,
      routes: curr.routes.map((r) => (r.id === cardId ? { ...r, ...patch } : r)),
    }));
    setExpired((curr) => curr.map((c) => (c.id === cardId ? { ...c, ...patch } : c)));
  };

  const toggleFavorite = async (cardId) => {
    const res = await apiRequest(`/api/cards/${cardId}/favorite`, { method: 'POST' });
    if (res.ok) patchCard(cardId, { isFavorite: Boolean(res.data.isFavorite) });
  };

  const pickPhoto = (cardId) => {
    targetRef.current = cardId;
    setPhotoState({ id: null, busy: false, error: '' });
    fileRef.current?.click();
  };

  const onPhotoChosen = async (event) => {
    const file = event.target.files?.[0];
    const cardId = targetRef.current;
    event.target.value = '';
    if (!file || !cardId) return;

    setPhotoState({ id: cardId, busy: true, error: '' });
    let photoDataUrl;
    try {
      photoDataUrl = await cleanPostcardImage(file);
    } catch {
      setPhotoState({ id: cardId, busy: false, error: t.photoErrors.invalid_image });
      return;
    }

    const res = await apiRequest(`/api/cards/${cardId}/photo`, { method: 'PUT', body: { photoDataUrl } });
    if (res.ok) {
      patchCard(cardId, { photoUrl: res.data.photoUrl, photoMine: true });
      setPhotoState({ id: null, busy: false, error: '' });
    } else {
      setPhotoState({
        id: cardId,
        busy: false,
        error: t.photoErrors[res.data?.error] || t.photoErrors.generic,
      });
    }
  };

  const removePhoto = async (cardId) => {
    setPhotoState({ id: cardId, busy: true, error: '' });
    const res = await apiRequest(`/api/cards/${cardId}/photo`, { method: 'DELETE' });
    if (res.ok) {
      patchCard(cardId, { photoUrl: null, photoMine: false });
      setPhotoState({ id: null, busy: false, error: '' });
    } else {
      setPhotoState({ id: cardId, busy: false, error: t.photoErrors.generic });
    }
  };

  if (failed || !atlas) {
    return (
      <section className="ink-room ink-room--cards">
        <div className="ink-room__inner">
          <p className="ink-room__lead">{failed ? t.loadError : '…'}</p>
        </div>
      </section>
    );
  }

  const fmtDate = (value) => {
    const date = parseDate(value);
    return date
      ? date.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
      : '';
  };
  const { totals } = atlas;
  const unlocked = atlas.stamps.filter((s) => s.unlocked).length;
  const cards =
    group === 'sent'
      ? lists.bySentFilter[sentFilter]
      : group === 'map' || group === 'stamps'
        ? []
        : lists[group];
  const closeCheer = () => {
    setAtlas((curr) => ({ ...curr, freshStamps: [] }));
    apiRequest('/api/stamps/seen', { method: 'POST' });
  };
  const emptyText = group === 'sent' ? t.empty[sentFilter === 'all' ? 'sent' : sentFilter] : t.empty[group];

  const whenText = (card) => {
    if (card.status === 'traveling') return t.whenTraveling(card.days);
    if (card.status === 'expired') return t.whenExpired(card.days);
    return t.whenArrived(card.days);
  };

  return (
    <section className="ink-room ink-room--cards">
      <div className="ink-room__inner">
        <header className="cards-head">
          <div className="cards-head__intro">
            <h1 className="ink-room__title">{t.title}</h1>
            <p className="ink-room__lead">{t.lead}</p>
          </div>
          <div className="cards-papers">
            <dl className="cards-sums">
              <div>
                <dt>{t.sumKm}</dt>
                <dd>{totals.totalKm.toLocaleString(locale)} km</dd>
              </div>
              <div>
                <dt>{t.sumCities}</dt>
                <dd>{totals.uniqueCities}</dd>
              </div>
              <div>
                <dt>{t.sumCountries}</dt>
                <dd>{totals.uniqueCountries}</dd>
              </div>
              <div>
                <dt>{t.sumAvgDays}</dt>
                <dd>{totals.avgDays > 0 ? t.daysShort(totals.avgDays.toLocaleString(locale)) : t.none}</dd>
              </div>
            </dl>
            <NextStamp
              next={atlas.nextStamp}
              lang={lang}
              onOpen={group === 'stamps' ? undefined : () => chooseGroup('stamps')}
            />
          </div>
        </header>

        <p className="summary-banner">
          <a
            href="/summary"
            className="summary-banner__link"
            onClick={(e) => {
              if (!onNavigate) return;
              e.preventDefault();
              onNavigate('/summary');
            }}
          >
            {appCopy[lang].summary.link(new Date().getFullYear())}
          </a>
          <span className="summary-banner__note">{appCopy[lang].summary.linkNote}</span>
        </p>

        {atlas.freshStamps?.length > 0 && (
          <StampCheer fresh={atlas.freshStamps} lang={lang} onClose={closeCheer} />
        )}

        <div className="room-sheet cards-book">
          <div className="room-tabs" role="tablist" aria-label={t.tabsLabel}>
            {GROUPS.map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                id={`cards-tab-${key}`}
                aria-selected={group === key}
                aria-controls="cards-panel"
                className={group === key ? 'room-tab is-active' : 'room-tab'}
                onClick={() => chooseGroup(key)}
              >
                {t.groups[key]}
                {key !== 'map' && (
                  <span className="room-tab__count">{key === 'stamps' ? unlocked : lists[key].length}</span>
                )}
              </button>
            ))}
          </div>

          <div id="cards-panel" role="tabpanel" aria-labelledby={`cards-tab-${group}`}>
            {group === 'sent' && (
              <div className="cards-filter" role="group" aria-label={t.filterLabel}>
                {SENT_FILTERS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={sentFilter === key}
                    className={sentFilter === key ? 'cards-filter__btn is-active' : 'cards-filter__btn'}
                    onClick={() => chooseFilter(key)}
                  >
                    {key === 'all' ? t.filterAll : t.tabs[key]}
                    <span className="room-tab__count">{lists.bySentFilter[key].length}</span>
                  </button>
                ))}
              </div>
            )}

            {group === 'map' ? (
              <PainterlyAtlas home={atlas.home} routes={atlas.routes} copy={atlasCopy} lang={lang} />
            ) : group === 'stamps' ? (
              <>
                <div className="cards-filter" role="group" aria-label={atlasCopy.stampsFilterLabel}>
                  <button
                    type="button"
                    aria-pressed={!hideAvailable}
                    className={!hideAvailable ? 'cards-filter__btn is-active' : 'cards-filter__btn'}
                    onClick={() => updateHideAvailable(false)}
                  >
                    {atlasCopy.stampsShowAll}
                    <span className="room-tab__count">{atlas.stamps.length}</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={hideAvailable}
                    className={hideAvailable ? 'cards-filter__btn is-active' : 'cards-filter__btn'}
                    onClick={() => updateHideAvailable(true)}
                  >
                    {atlasCopy.stampsHideAvailable}
                    <span className="room-tab__count">{unlocked}</span>
                  </button>
                </div>
                <p className="cards-note">{atlasCopy.stampsLead}</p>
                <StampBook
                  series={atlas.stampSeries}
                  stamps={atlas.stamps}
                  copy={atlasCopy}
                  hideAvailable={hideAvailable}
                  locale={locale}
                  focusSeries={atlas.nextStamp?.series}
                />
              </>
            ) : cards.length === 0 ? (
              <p className="cards-empty">{emptyText}</p>
            ) : (
              <>
                {group === 'sent' && sentFilter === 'expired' && (
                  <p className="cards-note">{t.expiredNote}</p>
                )}
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="room-sr"
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={onPhotoChosen}
                />
                <ul className="cards-grid">
                  {cards.slice(0, limit).map((card) => {
                    const canAdd = !card.photoUrl && (card.direction === 'sent' || card.status === 'stamped');
                    const busy = photoState.busy && photoState.id === card.id;
                    const layout = layoutFor(card);
                    return (
                      <li
                        className={`card-tile card-tile--${layout.kind} is-${card.status}`}
                        data-side={layout.side}
                        style={layout.style}
                        key={`${card.direction}-${card.id}`}
                      >
                        <div className="card-tile__face">
                          <CardFace
                            code={card.code}
                            photoUrl={card.photoUrl}
                            alt={card.photoUrl ? t.photoAlt(card.code) : t.defaultAlt(card.code)}
                          />
                          <p className="card-tile__imprint">
                            <span>{card.code}</span>
                            {card.km ? <span>{card.km.toLocaleString(locale)} km</span> : null}
                          </p>
                          {card.status === 'stamped' && (
                            <button
                              type="button"
                              className={card.isFavorite ? 'cards-fav is-fav' : 'cards-fav'}
                              aria-pressed={card.isFavorite}
                              aria-label={t.favoriteOf(card.code)}
                              onClick={() => toggleFavorite(card.id)}
                            >
                              {card.isFavorite ? '★' : '☆'}
                            </button>
                          )}
                        </div>

                        <p className="card-tile__peer">
                          <strong>
                            {/* Adı boş gelen karşı taraf hesabını silmiştir. */}
                            {card.direction === 'sent'
                              ? t.toPeer(card.peerName || appCopy[lang].leftMember)
                              : t.fromPeer(card.peerName || appCopy[lang].leftMember)}
                          </strong>
                          , {card.city}, {card.country}
                        </p>
                        <p className="card-tile__meta">
                          {whenText(card)}, {fmtDate(card.sentAt)}
                        </p>
                        {card.note && <p className={noteClass('card-tile__note', card.note)}>“{card.note}”</p>}

                        {card.status === 'stamped' && card.share && (
                          <p className="card-tile__actions">
                            <ShareCardButton
                              lang={lang}
                              filename={appCopy[lang].share.fileCard}
                              build={() => buildCardStory(lang, card.share)}
                            />
                          </p>
                        )}

                        {(canAdd || card.photoMine) && (
                          <p className="card-tile__actions">
                            {busy ? (
                              <span>{t.photoBusy}</span>
                            ) : canAdd ? (
                              <button type="button" className="room-link" onClick={() => pickPhoto(card.id)}>
                                {t.photoAdd}
                              </button>
                            ) : (
                              <>
                                <button type="button" className="room-link" onClick={() => pickPhoto(card.id)}>
                                  {t.photoChange}
                                </button>
                                <button type="button" className="room-link" onClick={() => removePhoto(card.id)}>
                                  {t.photoRemove}
                                </button>
                              </>
                            )}
                          </p>
                        )}
                        {photoState.error && photoState.id === card.id && (
                          <p className="card-tile__error" role="alert">
                            {photoState.error}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {cards.length > limit && (
                  <p className="cards-more">
                    <span>{t.shownOf(limit, cards.length)}</span>
                    <button type="button" className="room-link" onClick={() => setLimit((n) => n + PAGE_SIZE)}>
                      {t.showMore}
                    </button>
                  </p>
                )}
                {group === 'sent' && <p className="cards-note cards-note--foot">{t.photoHint}</p>}
              </>
            )}
          </div>
        </div>

      </div>
    </section>
  );
}
