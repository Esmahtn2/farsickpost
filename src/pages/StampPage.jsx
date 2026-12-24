import { useId, useState } from 'react';
import StampNews from '../components/StampNews.jsx';
import ShareCardButton from '../components/ShareCardButton.jsx';
import { appCopy } from '../content/appCopy.js';
import { apiRequest } from '../lib/api.js';
import { cleanPostcardImage } from '../lib/imageClean.js';
import { noteClass } from '../lib/noteStyle.js';
import { buildCardStory } from '../lib/shareImage.js';
import '../styles/room.css';
import '../styles/share.css';

function StampSeal({ date }) {
  const ringId = useId();
  return (
    <svg className="stamp-seal" viewBox="0 0 120 120" aria-hidden="true">
      <defs>
        <path id={ringId} d="M60,60 m-44,0 a44,44 0 1,1 88,0 a44,44 0 1,1 -88,0" />
      </defs>
      <circle cx="60" cy="60" r="56" fill="none" stroke="#b5533c" strokeWidth="1.8" />
      <circle cx="60" cy="60" r="34" fill="none" stroke="#b5533c" strokeWidth="1.5" />
      <text fill="#b5533c" fontFamily="Cormorant Garamond, Georgia, serif" fontSize="9.5" fontWeight="600" letterSpacing="1.4">
        <textPath href={`#${ringId}`} startOffset="0" textLength="270">
          SENT BY IRIS • SENT BY IRIS •
        </textPath>
      </text>
      <text x="60" y="64" textAnchor="middle" fill="#b5533c" fontFamily="Cormorant Garamond, Georgia, serif" fontSize="11" fontWeight="600">
        {date}
      </text>
    </svg>
  );
}

/** Kartın arka yüzündeki pul yeri ve üstüne basılmış soluk posta damgası. */
function PostmarkCorner({ date }) {
  const ringId = useId();
  return (
    <div className="arrival-corner" aria-hidden="true">
      <span className="arrival-corner__box" />
      <svg className="arrival-corner__mark" viewBox="0 0 200 120">
        <defs>
          <path id={ringId} d="M60,60 m-40,0 a40,40 0 1,1 80,0 a40,40 0 1,1 -80,0" />
        </defs>
        <circle cx="60" cy="60" r="52" />
        <circle cx="60" cy="60" r="30" />
        <text className="arrival-corner__ring" fontSize="9" letterSpacing="1.2">
          <textPath href={`#${ringId}`} startOffset="0" textLength="246">
            SENT BY IRIS • SENT BY IRIS •
          </textPath>
        </text>
        <text className="arrival-corner__date" x="60" y="64" textAnchor="middle" fontSize="10.5">
          {date}
        </text>
        <path d="M118 38 Q132 30 146 38 T174 38 T200 38 M118 60 Q132 52 146 60 T174 60 T200 60 M118 82 Q132 74 146 82 T174 82 T200 82" />
      </svg>
    </div>
  );
}

export default function StampPage({ lang, devMode, onNavigate }) {
  const t = appCopy[lang].stamp;
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [stamped, setStamped] = useState(null);
  const [devNotice, setDevNotice] = useState('');

  const today = new Intl.DateTimeFormat(lang === 'tr' ? 'tr-TR' : 'en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date());

  const onFileChange = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const cleaned = await cleanPostcardImage(file);
      setPhotoDataUrl(cleaned);
    } catch {
      setError(t.errors.invalid_image);
    }
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);

    const res = await apiRequest('/api/cards/stamp', {
      method: 'POST',
      body: {
        code: code.trim().toUpperCase(),
        note,
        photoDataUrl: photoDataUrl || undefined,
      },
    });
    setSubmitting(false);

    if (res.ok) {
      setStamped({ ...res.data.stamped, share: res.data.share || null });
      setCode('');
      setNote('');
      setPhotoDataUrl('');
      setDevNotice('');
      return;
    }

    const errKey = res.data?.error;
    setError(t.errors[errKey] || t.errors.generic);
  };

  const createDemoCard = async () => {
    setError('');
    const res = await apiRequest('/api/dev/sample-incoming', { method: 'POST' });
    if (res.ok) {
      setCode(res.data.code);
      setDevNotice(t.devSampleReady(res.data.code, res.data.senderName, res.data.senderCity));
    }
  };

  return (
    <section className="ink-room ink-room--stamp">
      <div className="ink-room__inner stamp-layout">
        <header className="stamp-head">
          <h1 className="ink-room__title">{t.title}</h1>
          <p className="ink-room__lead">{t.lead}</p>
          <div className="stamp-howto">
            <p>{t.howCode}</p>
            <p>{t.howOptional}</p>
          </div>
        </header>

        {stamped && <StampNews lang={lang} showNext={false} watch={stamped.code} />}

        {/* Kartın arka yüzü: solda yazı satırları, sağda pul yeri ve kod satırı */}
        <div className={stamped ? 'room-sheet arrival-card is-stamped' : 'room-sheet arrival-card'}>
          <p className="arrival-card__imprint" aria-hidden="true">
            {t.eyebrow}
          </p>

          {stamped ? (
            <div className="stamp-celebration">
              <div className="arrival-corner arrival-corner--seal">
                <span className="arrival-corner__box" aria-hidden="true" />
                <StampSeal date={today} />
              </div>
              <h2 className="stamp-celebration__title">{t.successTitle}</h2>
              <p className="stamp-celebration__body">{t.successBody(stamped.senderName || appCopy[lang].leftMember, stamped.senderCity)}</p>
              {stamped.photoUrl && (
                <div className="stamp-preview">
                  <img src={stamped.photoUrl} alt={stamped.code} />
                </div>
              )}
              <div className="share-actions">
                {stamped.share && (
                  <ShareCardButton
                    lang={lang}
                    className="iris-btn"
                    filename={appCopy[lang].share.fileCard}
                    build={() => buildCardStory(lang, stamped.share)}
                  />
                )}
                <button type="button" className="iris-btn iris-btn--secondary" onClick={() => setStamped(null)}>
                  {t.stampAnother}
                </button>
              </div>
            </div>
          ) : (
            <form className="arrival-card__form" onSubmit={onSubmit} noValidate>
              <PostmarkCorner date={today} />

              <div className="iris-field arrival-card__code">
                <label htmlFor="iris-stamp-code">{t.codeLabel}</label>
                <input
                  id="iris-stamp-code"
                  type="text"
                  autoCapitalize="characters"
                  spellCheck="false"
                  placeholder={t.codePlaceholder}
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  required
                />
                <details className="stamp-help">
                  <summary>{t.helpToggle}</summary>
                  <ul>
                    {t.helpItems.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                    <li>
                      {appCopy[lang].print.stampHelpText}{' '}
                      <a
                        href="/print"
                        className="stamp-help__print"
                        onClick={(e) => {
                          if (!onNavigate) return;
                          e.preventDefault();
                          onNavigate('/print');
                        }}
                      >
                        {appCopy[lang].print.stampHelpLink}
                      </a>
                    </li>
                  </ul>
                </details>
              </div>

              <div className="iris-field arrival-card__note">
                <label htmlFor="iris-stamp-note">{t.noteLabel}</label>
                <textarea
                  id="iris-stamp-note"
                  className={noteClass('arrival-card__textarea', note)}
                  maxLength={600}
                  rows={6}
                  placeholder={t.notePlaceholder}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>

              <div className="iris-field arrival-card__photo">
                <label htmlFor="iris-stamp-photo">{t.photoLabel}</label>
                <div className="arrival-card__photo-row">
                  {/* Girdi görsel olarak gizli ama klavyeyle odaklanabilir; odak etiketin üstünde görünür */}
                  <input
                    id="iris-stamp-photo"
                    className="room-sr arrival-card__file"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={onFileChange}
                  />
                  <label htmlFor="iris-stamp-photo" className="iris-ghost-btn arrival-card__pick">
                    {t.photoPick}
                  </label>
                  {photoDataUrl && (
                    <button type="button" className="room-link" onClick={() => setPhotoDataUrl('')}>
                      {t.photoRemove}
                    </button>
                  )}
                </div>
                <p className="iris-hint">{t.photoHint}</p>
                {photoDataUrl && (
                  <div className="stamp-preview">
                    <img src={photoDataUrl} alt="" />
                  </div>
                )}
              </div>

              <div className="arrival-card__foot">
                {error && (
                  <p className="iris-error" role="alert">
                    {error}
                  </p>
                )}
                {devNotice && <div className="iris-notice iris-notice--ok">{devNotice}</div>}

                <div className="room-actions">
                  <button className="iris-btn" type="submit" disabled={submitting}>
                    {submitting ? t.stamping : t.submit}
                  </button>

                  {devMode && (
                    <button type="button" className="room-link" onClick={createDemoCard}>
                      {t.devSampleBtn}
                    </button>
                  )}
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
