import { useState } from 'react';
import { ABROAD, CITIES_SORTED, isValidCity } from './cities.js';
import { PRIVACY_URL } from './i18n.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function WaitlistForm({ t, lang }) {
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('');
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState(''); // bot tuzağı, insanlar görmez
  const [status, setStatus] = useState('idle'); // idle | sending | success
  const [error, setError] = useState(null); // { field, key }

  async function handleSubmit(event) {
    event.preventDefault();
    if (status === 'sending') return;

    const cleanEmail = email.trim();
    if (!EMAIL_RE.test(cleanEmail)) return setError({ field: 'email', key: 'email' });
    if (!isValidCity(city)) return setError({ field: 'city', key: 'city' });
    if (!consent) return setError({ field: 'consent', key: 'consent' });

    setError(null);
    setStatus('sending');
    try {
      const response = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, city, consent, lang, website }),
      });
      if (response.ok) {
        setStatus('success');
        return;
      }
      const data = await response.json().catch(() => ({}));
      const key = data.error in t.errors ? data.error : 'generic';
      setError({ field: ['email', 'city', 'consent'].includes(key) ? key : null, key });
    } catch {
      setError({ field: null, key: 'generic' });
    }
    setStatus('idle');
  }

  if (status === 'success') {
    return (
      <div className="postcard postcard--done" role="status" aria-live="polite">
        <div className="done-stamp" aria-hidden="true">
          {t.stampWord}
        </div>
        <h2 className="postcard__title">{t.successTitle}</h2>
        <p>{t.successBody}</p>
      </div>
    );
  }

  const invalid = (field) => (error?.field === field ? true : undefined);

  return (
    <form className="postcard" onSubmit={handleSubmit} noValidate>
      <div className="postcard__head">
        <h2 className="postcard__title">{t.title}</h2>
        <div className="stamp" aria-hidden="true">
          <div className="stamp__inner">
            <span className="stamp__value">81</span>
            <span className="stamp__label" lang="en">
              iris
            </span>
          </div>
        </div>
        <svg className="postmark" viewBox="0 0 150 80" aria-hidden="true">
          <circle cx="40" cy="40" r="34" />
          <circle cx="40" cy="40" r="24" />
          <text x="40" y="37" textAnchor="middle">SENTBY</text>
          <text x="40" y="50" textAnchor="middle">IRIS</text>
          <path d="M78 22 q9 -7 18 0 t18 0 t18 0 t18 0" />
          <path d="M78 34 q9 -7 18 0 t18 0 t18 0 t18 0" />
          <path d="M78 46 q9 -7 18 0 t18 0 t18 0 t18 0" />
          <path d="M78 58 q9 -7 18 0 t18 0 t18 0 t18 0" />
        </svg>
      </div>

      <label className="field">
        <span className="field__label">{t.email}</span>
        <input
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          placeholder={t.emailPlaceholder}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={invalid('email')}
          required
        />
      </label>

      <label className="field">
        <span className="field__label">{t.city}</span>
        <select
          name="city"
          value={city}
          onChange={(e) => setCity(e.target.value)}
          aria-invalid={invalid('city')}
          required
        >
          <option value="" disabled>
            {t.cityPlaceholder}
          </option>
          {CITIES_SORTED.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
          <option value={ABROAD}>{t.abroad}</option>
        </select>
      </label>

      {/* Bot tuzağı: ekranda ve ekran okuyucuda görünmez */}
      <div className="hp" aria-hidden="true">
        <label>
          Website
          <input
            type="text"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
        </label>
      </div>

      <label className="consent">
        <input
          type="checkbox"
          name="consent"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          aria-invalid={invalid('consent')}
          required
        />
        <span>
          {t.consentBefore}
          <a href={PRIVACY_URL} target="_blank" rel="noopener">
            {t.consentLink}
          </a>
          {t.consentAfter}
        </span>
      </label>

      <p className="form-error" role="alert">
        {error ? t.errors[error.key] : ''}
      </p>

      <button className="btn" type="submit" disabled={status === 'sending'}>
        {status === 'sending' ? t.sending : t.submit}
      </button>
      <p className="fine">{t.fine}</p>
    </form>
  );
}
