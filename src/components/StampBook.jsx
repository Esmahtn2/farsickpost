import { useEffect, useRef, useState } from 'react';
import '../styles/atlas.css';

// Seri başına renk ve çizgi illüstrasyon; eski sekiz pul kendi çizimini korur.
const SERIES_ART = {
  road: {
    color: '#b5533c',
    svg: (
      <>
        <path d="M14 50 C14 38, 44 38, 44 28 C44 20, 22 20, 26 12" />
        <circle cx="26" cy="12" r="2.2" fill="currentColor" stroke="none" />
        <path d="M10 50 L50 50" />
      </>
    ),
  },
  distance: {
    color: '#9c7838',
    svg: (
      <>
        <path d="M10 38 L50 38" />
        <path d="M18 38 A12 12 0 0 1 42 38" />
        <path d="M30 16 L30 21 M16 24 L20 27 M44 24 L40 27" />
        <path d="M14 45 L46 45 M20 50 L40 50" />
      </>
    ),
  },
  provinces: {
    color: '#5b8266',
    svg: (
      <>
        <path d="M10 44 L22 26 L32 38 L40 24 L50 44 Z" />
        <circle cx="42" cy="15" r="3" />
      </>
    ),
  },
  cities: {
    color: '#7a6f9b',
    svg: (
      <>
        <path d="M12 44 A18 18 0 0 1 48 44" />
        <path d="M17 44 A13 13 0 0 1 43 44" />
        <path d="M22 44 A8 8 0 0 1 38 44" />
        <path d="M27 44 A3 3 0 0 1 33 44" />
      </>
    ),
  },
  countries: {
    color: '#4e7a96',
    svg: (
      <>
        <path d="M30 14 L30 37 L44 37 Z" />
        <path d="M27 20 L27 37 L17 37 Z" />
        <path d="M14 40 L46 40 L41 46 L19 46 Z" />
        <path d="M10 50 Q20 46 30 50 T50 50" />
      </>
    ),
  },
  continents: {
    color: '#3f6f6a',
    svg: (
      <>
        <circle cx="30" cy="31" r="16" />
        <ellipse cx="30" cy="31" rx="7" ry="16" />
        <path d="M14 31 L46 31 M17 22 L43 22 M17 40 L43 40" />
      </>
    ),
  },
  ink: {
    color: '#2e4a5e',
    svg: (
      <>
        <path d="M30 12 L40 32 L30 48 L20 32 Z" />
        <path d="M30 12 L30 32" />
        <circle cx="30" cy="34" r="2.2" fill="currentColor" stroke="none" />
      </>
    ),
  },
  months: {
    color: '#8a5a3c',
    svg: (
      <>
        <path d="M37 14 A17 17 0 1 0 46 42 A13 13 0 0 1 37 14 Z" />
        <path d="M44 16 L44 22 M41 19 L47 19" />
      </>
    ),
  },
  swift: {
    color: '#a8643c',
    svg: (
      <>
        <path d="M8 36 Q20 24 30 31 Q38 20 52 16 Q46 30 35 37 L31 48 L28 38 Q18 40 8 36 Z" />
        <path d="M30 31 L35 37" />
      </>
    ),
  },
  longway: {
    color: '#6d5a7a',
    svg: (
      <>
        <path d="M19 12 L41 12 M19 48 L41 48" />
        <path d="M22 12 C22 26 38 34 38 48" />
        <path d="M38 12 C38 26 22 34 22 48" />
        <path d="M27 44 L33 44" />
      </>
    ),
  },
  penpal: {
    color: '#8e4a62',
    svg: (
      <>
        <rect x="9" y="15" width="28" height="19" rx="1" />
        <path d="M9 17 L23 27 L37 17" />
        <rect x="23" y="29" width="28" height="19" rx="1" />
        <path d="M23 31 L37 41 L51 31" />
      </>
    ),
  },
};

const ID_ART = {
  first_wind: (
    <>
      <path d="M12 42 Q26 14 48 16 Q36 28 32 42" />
      <path d="M18 36 Q28 24 41 24" />
      <path d="M10 47 Q28 43 46 47" />
    </>
  ),
  messenger_circle: (
    <>
      <circle cx="30" cy="30" r="16" strokeDasharray="3 3" />
      <path d="M20 26 L30 33 L40 26" />
      <rect x="20" y="24" width="20" height="13" rx="1" />
    </>
  ),
};

// Eski sunucu yanıtlarında seri alanı yoktu; pul kimliğinden seri bulunur.
const LEGACY_SERIES = {
  first_wind: 'road',
  slow_road: 'road',
  messenger_circle: 'road',
  far_horizon: 'distance',
  anatolian_arc: 'provinces',
  seven_colors: 'cities',
  across_seas: 'countries',
  ink_keeper: 'ink',
};

const FIXED_VALUE = { swift_post: '3', long_way: '30', first_penpal: '2' };

function seriesOf(stamp) {
  return stamp.series || LEGACY_SERIES[stamp.id] || 'road';
}

function valueLabel(stamp) {
  if (FIXED_VALUE[stamp.id]) return FIXED_VALUE[stamp.id];
  if (seriesOf(stamp) === 'distance') return `${stamp.target / 1000}K`;
  return String(stamp.target);
}

export function stampTitle(copy, stamp) {
  return copy.items[stamp.id]?.title || stamp.id;
}

export function stampGoal(copy, stamp, locale) {
  const series = copy.series?.[seriesOf(stamp)];
  return series ? series.goal(stamp.target.toLocaleString(locale), stamp.target) : '';
}

/** Tek bir pulun yüzü: tırtıklı kenar, değer, çizim. */
export function StampFace({ stamp, state = 'unlocked', size, tilt = 0 }) {
  const art = SERIES_ART[seriesOf(stamp)] || SERIES_ART.road;
  const crown = stamp.tiers > 1 && stamp.tier === stamp.tiers;
  const className = [
    'collector-stamp__perforation',
    `is-${state}`,
    crown ? 'is-crown' : '',
    size ? `collector-stamp__perforation--${size}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={className} style={{ '--stamp-color': art.color, '--stamp-tilt': `${tilt}deg` }} aria-hidden="true">
      <div className="collector-stamp__face">
        <span className="collector-stamp__val">{valueLabel(stamp)}</span>
        <svg viewBox="0 0 60 60" className="collector-stamp__svg">
          {ID_ART[stamp.id] || art.svg}
        </svg>
        <span className="collector-stamp__brand">IRIS</span>
      </div>
    </div>
  );
}

/**
 * Pul Defteri. Tam görünüm bir albümdür (bkz. StampAlbum): kazanılanlar renkli,
 * sıradaki soluk ve ilerlemesiyle, sonrakiler boş yuva. Kompakt görünüm (kişisel duvar)
 * her seriden kazanılan en yüksek basamağı gösterir.
 * focusSeries: albüm açıldığında seçili gelecek seri (genellikle sıradaki pulun serisi).
 */
export default function StampBook({
  series = [],
  stamps = [],
  copy,
  compact = false,
  hideAvailable = false,
  locale = 'tr-TR',
  focusSeries,
}) {
  if (compact) {
    const best = new Map();
    for (const stamp of stamps) {
      if (stamp.unlocked) best.set(seriesOf(stamp), stamp);
    }
    return (
      <ul className="stamp-book stamp-book--compact">
        {[...best.values()].map((stamp, index) => (
          <li key={stamp.id} className="collector-stamp collector-stamp--mini">
            <StampFace stamp={stamp} size="small" tilt={index % 2 === 0 ? -1.2 : 1.1} />
            <span className="collector-stamp__title">{stampTitle(copy, stamp)}</span>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <StampAlbum
      series={series}
      stamps={stamps}
      copy={copy}
      hideAvailable={hideAvailable}
      locale={locale}
      focusSeries={focusSeries}
    />
  );
}

const WIDE_QUERY = '(min-width: 760px)';

function useWide() {
  const [wide, setWide] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(WIDE_QUERY).matches : true,
  );
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const query = window.matchMedia(WIDE_QUERY);
    const onChange = () => setWide(query.matches);
    onChange();
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return wide;
}

function stateOf(row, stamp) {
  if (stamp.unlocked) return 'unlocked';
  return stamp.id === row.nextId ? 'next' : 'locked';
}

/** Serinin pulları: kazanılan renkli, sıradaki soluk ve ilerlemeli, sonrakiler boş yuva. */
function SeriesStamps({ row, copy, locale }) {
  return (
    <ol className="stamp-series__row">
      {row.tiers.map((stamp, index) => {
        const state = stateOf(row, stamp);
        return (
          <li key={stamp.id} className={`collector-stamp is-${state}`}>
            <StampFace stamp={stamp} state={state} tilt={index % 2 === 0 ? -1.2 : 1.1} />
            <span className="collector-stamp__title">{stampTitle(copy, stamp)}</span>
            <span className="collector-stamp__goal">{stampGoal(copy, stamp, locale)}</span>
            {state === 'next' && (
              <span className="collector-stamp__progress">
                <span
                  className="collector-stamp__bar"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={stamp.target}
                  aria-valuenow={stamp.progress}
                  aria-label={stampTitle(copy, stamp)}
                >
                  <span style={{ width: `${Math.round((stamp.progress / stamp.target) * 100)}%` }} />
                </span>
                {stamp.progress.toLocaleString(locale)} / {stamp.target.toLocaleString(locale)}
              </span>
            )}
            <span className="room-sr">{copy.stateLabel[state]}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Sayfanın sol yarısında: sıradaki pulun adı ve ne kadar kaldığı. */
function NextLine({ row, copy, locale }) {
  const stamp = row.tiers.find((tier) => tier.id === row.nextId);
  const meta = copy.series[row.id];
  if (!stamp || !meta?.more) return null;
  const remaining = stamp.target - stamp.progress;
  return (
    <div className="album-next">
      <p className="album-next__label">{copy.stateLabel.next}</p>
      <p className="album-next__title">{stampTitle(copy, stamp)}</p>
      <p className="album-next__more">{meta.more(remaining.toLocaleString(locale), remaining)}</p>
    </div>
  );
}

/** Serinin kazanım çizgisi: her basamak için küçük bir kare (yalnızca görsel). */
function Ticks({ row }) {
  return (
    <span className="album-ticks" aria-hidden="true">
      {row.tiers.map((stamp) => (
        <span key={stamp.id} className={`album-ticks__tick is-${stateOf(row, stamp)}`} />
      ))}
    </span>
  );
}

/**
 * Albüm görünümü. Geniş ekranda solda seri dizini (dikey sekme listesi), sağda
 * seçili serinin açık sayfası; dar ekranda her seri açılıp kapanan bir bölüm.
 * Üstte kazanılan bütün pulların küçük bir şeridi durur.
 */
function StampAlbum({ series, stamps, copy, hideAvailable, locale, focusSeries }) {
  const wide = useWide();
  const visibleSeries = hideAvailable
    ? series
        .map((row) => ({ ...row, tiers: row.tiers.filter((stamp) => stamp.unlocked) }))
        .filter((row) => row.tiers.length > 0)
    : series;

  // Varsayılan: üyenin sıradaki pulunu tutan seri; yoksa bitmemiş ilk seri.
  const defaultId =
    (focusSeries && visibleSeries.some((row) => row.id === focusSeries) && focusSeries) ||
    visibleSeries.find((row) => row.nextId)?.id ||
    visibleSeries[0]?.id;

  const [selected, setSelected] = useState(defaultId);
  const [open, setOpen] = useState(() => new Set(defaultId ? [defaultId] : []));
  const tabRefs = useRef({});

  if (hideAvailable && visibleSeries.length === 0) {
    return <p className="cards-empty">{copy.stampsEmptyEarned}</p>;
  }

  const earned = stamps.filter((stamp) => stamp.unlocked);
  const current = visibleSeries.find((row) => row.id === selected) || visibleSeries.find((row) => row.id === defaultId);

  const onIndexKey = (event, index) => {
    const keys = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: visibleSeries.length - 1 };
    if (!(event.key in keys)) return;
    event.preventDefault();
    const next = visibleSeries[(keys[event.key] + visibleSeries.length) % visibleSeries.length];
    setSelected(next.id);
    tabRefs.current[next.id]?.focus();
  };

  const toggle = (id) => {
    setOpen((curr) => {
      const next = new Set(curr);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="stamp-album">
      <div className="album-strip">
        <p className="album-strip__count">{copy.stampsUnlocked(earned.length, stamps.length)}</p>
        {earned.length > 0 && (
          <ul className="album-strip__list" aria-hidden="true">
            {earned.map((stamp, index) => (
              <li key={stamp.id}>
                <StampFace stamp={stamp} size="tiny" tilt={((index * 7) % 5) - 2} />
              </li>
            ))}
          </ul>
        )}
      </div>

      {wide && current ? (
        <div className="album-book">
          <div className="album-index" role="tablist" aria-orientation="vertical" aria-label={copy.stampsTitle}>
            {visibleSeries.map((row, index) => {
              const isOn = row.id === current.id;
              return (
                <button
                  key={row.id}
                  ref={(node) => {
                    tabRefs.current[row.id] = node;
                  }}
                  type="button"
                  role="tab"
                  id={`album-tab-${row.id}`}
                  aria-selected={isOn}
                  aria-controls="album-page"
                  tabIndex={isOn ? 0 : -1}
                  className={isOn ? 'album-index__item is-active' : 'album-index__item'}
                  onClick={() => setSelected(row.id)}
                  onKeyDown={(event) => onIndexKey(event, index)}
                >
                  <span className="album-index__title">{copy.series[row.id].title}</span>
                  <span className="album-index__count">
                    {row.earned} / {row.total}
                  </span>
                  <Ticks row={row} />
                </button>
              );
            })}
          </div>

          <section
            className="album-page"
            id="album-page"
            role="tabpanel"
            aria-labelledby={`album-tab-${current.id}`}
            key={current.id}
          >
            <header className="album-page__head">
              <h3 className="stamp-series__title">{copy.series[current.id].title}</h3>
              <p className="stamp-series__note">{copy.series[current.id].note}</p>
              <p className="stamp-series__count">{copy.seriesCount(current.earned, current.total)}</p>
              <NextLine row={current} copy={copy} locale={locale} />
            </header>
            <SeriesStamps row={current} copy={copy} locale={locale} />
          </section>
        </div>
      ) : (
        <div className="album-sections">
          {visibleSeries.map((row) => {
            const isOpen = open.has(row.id);
            return (
              <section className={isOpen ? 'album-section is-open' : 'album-section'} key={row.id}>
                <h3 className="album-section__head">
                  <button
                    type="button"
                    className="album-section__toggle"
                    aria-expanded={isOpen}
                    aria-controls={`album-section-${row.id}`}
                    onClick={() => toggle(row.id)}
                  >
                    <span className="album-index__title">{copy.series[row.id].title}</span>
                    <span className="album-index__count">
                      {row.earned} / {row.total}
                    </span>
                    <Ticks row={row} />
                  </button>
                </h3>
                <div className="album-section__body" id={`album-section-${row.id}`} hidden={!isOpen}>
                  <p className="stamp-series__note">{copy.series[row.id].note}</p>
                  <SeriesStamps row={row} copy={copy} locale={locale} />
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
