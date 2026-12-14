import { useId, useState } from 'react';
import { appCopy } from '../content/appCopy.js';
import { apiRequest } from '../lib/api.js';
import { cleanPostcardImage } from '../lib/imageClean.js';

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

export default function StampPage({ lang, devMode }) {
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
      setStamped(res.data.stamped);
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
    <section>
      <header className="iris-page-head">
        <p className="iris-eyebrow">{t.eyebrow}</p>
        <h1 className="iris-title">{t.title}</h1>
        <p className="iris-lead">{t.lead}</p>
      </header>

      <div className="stationery-card" style={{ maxWidth: '40rem' }}>
        {stamped ? (
          <div className="stamp-celebration">
            <StampSeal date={today} />
            <h2 className="iris-title" style={{ fontSize: '2rem' }}>
              {t.successTitle}
            </h2>
            <p className="iris-lead" style={{ marginTop: 0 }}>
              {t.successBody(stamped.senderName, stamped.senderCity)}
            </p>
            {stamped.photoUrl && (
              <div className="stamp-preview">
                <img src={stamped.photoUrl} alt={stamped.code} />
              </div>
            )}
            <button type="button" className="iris-btn iris-btn--secondary" onClick={() => setStamped(null)}>
              {t.stampAnother}
            </button>
          </div>
        ) : (
          <form className="iris-form" onSubmit={onSubmit} noValidate>
            <div className="iris-field">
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
            </div>

            <div className="iris-field">
              <label htmlFor="iris-stamp-photo">{t.photoLabel}</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem', marginTop: '0.3rem' }}>
                <label
                  htmlFor="iris-stamp-photo"
                  className="iris-ghost-btn"
                  style={{ display: 'inline-flex', alignItems: 'center', opacity: 1 }}
                >
                  {t.photoPick}
                </label>
                <input
                  id="iris-stamp-photo"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={onFileChange}
                  style={{ display: 'none' }}
                />
                {photoDataUrl && (
                  <button
                    type="button"
                    className="iris-ghost-btn"
                    onClick={() => setPhotoDataUrl('')}
                  >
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

            <div className="iris-field">
              <label htmlFor="iris-stamp-note">{t.noteLabel}</label>
              <textarea
                id="iris-stamp-note"
                maxLength={600}
                placeholder={t.notePlaceholder}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>

            {error && <p className="iris-error">{error}</p>}
            {devNotice && <div className="iris-notice iris-notice--ok">{devNotice}</div>}

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.85rem' }}>
              <button className="iris-btn" type="submit" disabled={submitting}>
                {submitting ? t.stamping : t.submit}
              </button>

              {devMode && (
                <button type="button" className="iris-ghost-btn" onClick={createDemoCard}>
                  {t.devSampleBtn}
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
