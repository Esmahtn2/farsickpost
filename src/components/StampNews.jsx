import { useEffect, useRef, useState } from 'react';
import { appCopy } from '../content/appCopy.js';
import { apiRequest } from '../lib/api.js';
import { buildStampStory } from '../lib/shareImage.js';
import ShareCardButton from './ShareCardButton.jsx';
import { StampFace, stampGoal, stampTitle } from './StampBook.jsx';
import '../styles/share.css';

/** "Sıradaki pulun": en yakın hedef ve ne kadar kaldığı; kâğıt bir fiş olarak durur. */
export function NextStamp({ next, lang, onOpen }) {
  if (!next) return null;
  const copy = appCopy[lang].atlas;
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';
  const series = copy.series[next.series];
  const percent = Math.round((next.progress / next.target) * 100);

  return (
    <aside className="stamp-next" aria-label={copy.nextLabel}>
      <StampFace stamp={next} state="next" size="small" tilt={-2} />
      <div className="stamp-next__text">
        <p className="stamp-next__label">{copy.nextLabel}</p>
        <p className="stamp-next__title">{stampTitle(copy, next)}</p>
        <p className="stamp-next__more">{series.more(next.remaining.toLocaleString(locale), next.remaining)}</p>
        <span className="collector-stamp__bar" aria-hidden="true">
          <span style={{ width: `${percent}%` }} />
        </span>
        {onOpen && (
          <button type="button" className="room-link stamp-next__open" onClick={onOpen}>
            {copy.openBook}
          </button>
        )}
      </div>
    </aside>
  );
}

/** Kazanma anı: yeni pullar büyük görünür, üstlerine posta damgası iner. */
export function StampCheer({ fresh, lang, onClose }) {
  const copy = appCopy[lang].atlas;
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';
  const buttonRef = useRef(null);

  useEffect(() => {
    buttonRef.current?.focus();
    const onKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="stamp-cheer" role="dialog" aria-modal="true" aria-labelledby="stamp-cheer-title">
      <div className="stamp-cheer__sheet">
        <h2 className="stamp-cheer__title" id="stamp-cheer-title">
          {copy.cheerTitle(fresh.length)}
        </h2>
        <ul className="stamp-cheer__list">
          {fresh.map((stamp, index) => (
            <li key={stamp.id} style={{ '--cheer-delay': `${0.25 + index * 0.18}s` }}>
              <div className="stamp-cheer__stamp">
                <StampFace stamp={stamp} size="large" tilt={index % 2 === 0 ? -3 : 2.5} />
                <svg className="stamp-cheer__mark" viewBox="0 0 120 80" aria-hidden="true">
                  <circle cx="40" cy="40" r="30" />
                  <circle cx="40" cy="40" r="21" />
                  <path d="M72 26 Q84 20 96 26 T118 26 M72 40 Q84 34 96 40 T118 40 M72 54 Q84 48 96 54 T118 54" />
                </svg>
              </div>
              <p className="stamp-cheer__name">{stampTitle(copy, stamp)}</p>
              <p className="stamp-cheer__goal">{stampGoal(copy, stamp, locale)}</p>
              <p className="stamp-cheer__share">
                <ShareCardButton
                  lang={lang}
                  label={appCopy[lang].share.openStamp}
                  filename={appCopy[lang].share.fileStamp}
                  build={() =>
                    buildStampStory(lang, {
                      stamp,
                      title: stampTitle(copy, stamp),
                      goal: stampGoal(copy, stamp, locale),
                      earnedAt: stamp.earnedAt,
                    })
                  }
                />
              </p>
            </li>
          ))}
        </ul>
        <button ref={buttonRef} type="button" className="iris-btn" onClick={onClose}>
          {copy.cheerClose}
        </button>
      </div>
    </div>
  );
}

/**
 * Pul haberleri: sıradaki hedefi ve üyenin henüz görmediği yeni pulları getirir.
 * `watch` değişince (örneğin bir kart damgalanınca) yeniden sorar.
 */
export default function StampNews({ lang, showNext = true, watch = 0, onOpen }) {
  const [news, setNews] = useState(null);

  useEffect(() => {
    let active = true;
    apiRequest('/api/stamps').then((res) => {
      if (active && res.ok) setNews(res.data);
    });
    return () => {
      active = false;
    };
  }, [watch]);

  if (!news) return null;

  const close = () => {
    setNews((curr) => ({ ...curr, fresh: [] }));
    apiRequest('/api/stamps/seen', { method: 'POST' });
  };

  return (
    <>
      {showNext && <NextStamp next={news.next} lang={lang} onOpen={onOpen} />}
      {news.fresh?.length > 0 && <StampCheer fresh={news.fresh} lang={lang} onClose={close} />}
    </>
  );
}
