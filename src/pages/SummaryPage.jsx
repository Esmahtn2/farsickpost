import { useEffect, useState } from 'react';
import ShareCardButton from '../components/ShareCardButton.jsx';
import { appCopy } from '../content/appCopy.js';
import { apiRequest } from '../lib/api.js';
import { placeLabel, routePhrase } from '../lib/placeNames.js';
import { buildSummaryStory } from '../lib/shareImage.js';
import '../styles/room.css';
import '../styles/summary.css';

function monthName(key, lang) {
  const [y, m] = String(key || '').split('-').map(Number);
  if (!y || !m) return '';
  const name = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString(lang === 'tr' ? 'tr-TR' : 'en-GB', {
    month: 'long',
    timeZone: 'UTC',
  });
  return name.charAt(0).toLocaleUpperCase(lang === 'tr' ? 'tr' : 'en') + name.slice(1);
}

function tripRoute(trip, lang) {
  if (!trip) return '';
  return routePhrase(
    placeLabel(trip.from.city, trip.from.country, lang),
    placeLabel(trip.to.city, trip.to.country, lang),
    lang,
  );
}

/**
 * Yıllık posta özeti: bu yıl damgalanan kartlardan altı kâğıt yaprak. Her yaprakta
 * tek büyük sayı ve tek cümle; yapraklar boyca ve yerleşimce birbirinden farklı.
 * Sonunda yalnızca sayıları içeren bir paylaşım görseli.
 */
export default function SummaryPage({ lang, onNavigate }) {
  const t = appCopy[lang].summary;
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest('/api/summary').then((res) => {
      if (!active) return;
      if (res.ok) setData(res.data);
      else setFailed(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const go = (event, to) => {
    if (!onNavigate) return;
    event.preventDefault();
    onNavigate(to);
  };

  const year = data?.year || new Date().getFullYear();

  if (failed || !data) {
    return (
      <section className="ink-room summary-room">
        <div className="ink-room__inner">
          <p className="ink-room__lead">{failed ? t.loadError : '…'}</p>
        </div>
      </section>
    );
  }

  const total = data.sent + data.received;
  const back = (
    <a href="/cards" className="summary-back" onClick={(e) => go(e, '/cards')}>
      {t.back}
    </a>
  );

  if (total === 0) {
    return (
      <section className="ink-room summary-room">
        <div className="ink-room__inner summary-inner">
          <header className="summary-head">
            <h1 className="ink-room__title">{t.title(year)}</h1>
            {back}
          </header>
          <div className="summary-slide summary-slide--empty">
            <h2 className="summary-slide__line summary-empty__title">{t.emptyTitle}</h2>
            <p className="summary-empty__body">{t.emptyBody}</p>
            <a href="/desk" className="iris-btn" onClick={(e) => go(e, '/desk')}>
              {t.emptyCta}
            </a>
          </div>
        </div>
      </section>
    );
  }

  const slides = [
    {
      key: 'road',
      big: t.km(data.totalKm.toLocaleString(locale)),
      line: t.kmLine,
    },
    {
      key: 'cards',
      big: String(total),
      line: t.cardsLine(data.sent, data.received),
    },
    {
      key: 'places',
      big: t.placesBig(data.cities),
      line: t.placesLine(data.cities, data.countries),
    },
  ];
  if (data.longest && data.longest.km > 0) {
    slides.push({
      key: 'longest',
      big: t.km(data.longest.km.toLocaleString(locale)),
      line: t.longestLine(tripRoute(data.longest, lang), data.longest.days),
    });
  }
  if (data.fastest) {
    const slowNote =
      data.slowest && data.slowest.days > data.fastest.days ? ` ${t.slowestLine(data.slowest.days)}` : '';
    slides.push({
      key: 'speed',
      big: t.speedBig(data.fastest.days),
      line: t.fastestLine(tripRoute(data.fastest, lang), data.fastest.days) + slowNote,
    });
  }
  if (data.busiestMonth) {
    const extra = [
      data.stampsEarned > 0 ? t.stampsLine(data.stampsEarned) : '',
      data.penpals > 0 ? t.penpalsLine(data.penpals) : '',
    ]
      .filter(Boolean)
      .join(' ');
    slides.push({
      key: 'calendar',
      big: monthName(data.busiestMonth.month, lang),
      line: `${t.monthLine(monthName(data.busiestMonth.month, lang))}${extra ? ` ${extra}` : ''}`,
    });
  }

  return (
    <section className="ink-room summary-room">
      <div className="ink-room__inner summary-inner">
        <header className="summary-head">
          <h1 className="ink-room__title">{t.title(year)}</h1>
          <p className="ink-room__lead">{t.lead}</p>
          {back}
        </header>

        <ol className="summary-slides">
          {slides.map((slide, index) => (
            <li key={slide.key} className={`summary-slide summary-slide--${slide.key}`}>
              <p className="summary-slide__caption">{t.captions[slide.key]}</p>
              <p className="summary-slide__big">{slide.big}</p>
              <p className="summary-slide__line">{slide.line}</p>
              <span className="summary-slide__folio" aria-hidden="true">
                {index + 1}
              </span>
            </li>
          ))}
        </ol>

        <div className="summary-share">
          <p>{t.shareLead}</p>
          <ShareCardButton
            lang={lang}
            className="iris-btn"
            filename={appCopy[lang].share.fileSummary(year)}
            build={() => buildSummaryStory(lang, data)}
          />
        </div>
      </div>
    </section>
  );
}
