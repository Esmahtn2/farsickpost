import { useId, useMemo, useState } from 'react';
import { postcard } from '../content/postcard.js';
import '../styles/postcard.css';

// Gönderim adresi: statik barındırmada VITE_FORM_ENDPOINT (ör. Formspree),
// tanımlı değilse yerleşik Express sunucusunun /api/waitlist uç noktası.
const ENDPOINT = (import.meta.env.VITE_FORM_ENDPOINT || '/api/waitlist').trim();
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Dairesel posta damgası: çevresinde "SENT BY IRIS", ortasında günün tarihi. */
function Postmark({ date }) {
  const id = useId();
  return (
    <svg className="postmark" viewBox="0 0 120 120" aria-hidden="true">
      <defs>
        <path id={id} d="M60,60 m-44,0 a44,44 0 1,1 88,0 a44,44 0 1,1 -88,0" />
      </defs>
      <circle cx="60" cy="60" r="56" />
      <circle cx="60" cy="60" r="34" />
      <text className="postmark__ring">
        <textPath href={`#${id}`} startOffset="0" textLength="270">
          SENT BY IRIS • SENT BY IRIS •
        </textPath>
      </text>
      <text className="postmark__date" x="60" y="64" textAnchor="middle">
        {date}
      </text>
      <path className="postmark__waves" d="M116,44 q8,-5 16,0 t16,0 M116,56 q8,-5 16,0 t16,0 M116,68 q8,-5 16,0 t16,0" />
    </svg>
  );
}

/**
 * Kartpostalın arka yüzü: solda kapanış dizeleri, sağda pul ve bekleme
 * listesi formu. Yalnızca e-posta ve şehir toplar.
 * disabled: sahne kartı henüz ortaya getirmediyse alanlar kullanılamaz.
 */
export default function PostcardForm({ lang, disabled = false }) {
  const t = postcard[lang];
  const uid = useId();
  const [values, setValues] = useState({ email: '', city: '', consent: false, website: '' });
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState('idle'); // idle | sending | sent
  const sent = status === 'sent';
  const locked = disabled || sent || status === 'sending';

  const today = useMemo(
    () =>
      new Intl.DateTimeFormat(lang === 'tr' ? 'tr-TR' : 'en-GB', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(new Date()),
    [lang],
  );

  const set = (name) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    setValues((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: undefined, form: undefined }));
  };

  const validate = () => {
    const found = {};
    const email = values.email.trim();
    const city = values.city.trim();
    if (email.length > 254 || !EMAIL_PATTERN.test(email)) found.email = 'email';
    if (city.length < 2 || city.length > 100) found.city = 'city';
    if (!values.consent) found.consent = 'consent';
    return found;
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    if (locked) return;

    const found = validate();
    setErrors(found);
    const first = ['email', 'city', 'consent'].find((name) => found[name]);
    if (first) {
      event.currentTarget.elements[first]?.focus();
      return;
    }

    // Gizli alan doluysa bot: gönderme, ama başarılıymış gibi davran.
    if (values.website) {
      setStatus('sent');
      return;
    }

    const payload = {
      email: values.email.trim(),
      city: values.city.trim(),
      lang,
      consent: true,
    };

    setStatus('sending');
    try {
      const response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
      });
      if (response.ok) {
        setStatus('sent');
        return;
      }

      const data = await response.json().catch(() => ({}));
      const code = data?.error;
      if (code === 'email' || code === 'city' || code === 'consent') {
        setErrors({ [code]: code });
      } else if (response.status === 429 || code === 'rate_limited') {
        setErrors({ form: 'rateLimited' });
      } else if (response.status === 503 || code === 'not_configured') {
        setErrors({ form: 'setup' });
      } else {
        setErrors({ form: 'send' });
      }
      setStatus('idle');
    } catch (error) {
      console.error('[PostcardForm] gönderilemedi:', error);
      setErrors({ form: 'send' });
      setStatus('idle');
    }
  };

  const errorId = (name) => `${uid}-${name}-error`;
  const errorText = (name) =>
    errors[name] ? (
      <p className="postcard__error" id={errorId(name)}>
        {t.errors[errors[name]]}
      </p>
    ) : null;

  return (
    <form
      className={sent ? 'postcard is-sent' : 'postcard'}
      aria-label={t.formLabel}
      noValidate
      onSubmit={onSubmit}
    >
      {/* Sol yarı: kapanış dizeleri */}
      <div className="postcard__message">
        <p className="postcard__lines">
          {t.lines.map((line, i) => (
            <span key={i}>{line}</span>
          ))}
        </p>
        <p className="postcard__sign" lang="en">
          {t.sign}
        </p>
      </div>

      <div className="postcard__divider" aria-hidden="true" />

      {/* Sağ yarı: pul ve adres çizgileri gibi görünen alanlar */}
      <div className="postcard__address">
        <div className="postcard__stamp-row">
          <div className="stamp" role="img" aria-label={t.stampLabel}>
            <svg viewBox="0 0 40 48" aria-hidden="true">
              <path d="M7,34 a13,13 0 0 1 26,0" />
              <path d="M11,34 a9,9 0 0 1 18,0" />
              <path d="M15,34 a5,5 0 0 1 10,0" />
              <text x="20" y="43" textAnchor="middle">
                IRIS
              </text>
            </svg>
          </div>
          {sent && <Postmark date={today} />}
        </div>

        <div className="postcard__field">
          <label htmlFor={`${uid}-email`}>{t.email}</label>
          <input
            id={`${uid}-email`}
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck="false"
            maxLength={254}
            required
            disabled={locked}
            value={values.email}
            onChange={set('email')}
            aria-invalid={errors.email ? 'true' : undefined}
            aria-describedby={errors.email ? errorId('email') : undefined}
          />
          {errorText('email')}
        </div>

        <div className="postcard__field">
          <label htmlFor={`${uid}-city`}>{t.city}</label>
          <input
            id={`${uid}-city`}
            name="city"
            type="text"
            autoComplete="address-level2"
            maxLength={100}
            required
            disabled={locked}
            value={values.city}
            onChange={set('city')}
            aria-invalid={errors.city ? 'true' : undefined}
            aria-describedby={errors.city ? errorId('city') : undefined}
          />
          {errorText('city')}
        </div>

        {/* Gizli tuzak alanı: insanlar görmez, botlar doldurur. */}
        <div className="postcard__trap" aria-hidden="true">
          <label htmlFor={`${uid}-website`}>Website</label>
          <input
            id={`${uid}-website`}
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={values.website}
            onChange={set('website')}
          />
        </div>

        <div className="postcard__consent">
          <input
            id={`${uid}-consent`}
            name="consent"
            type="checkbox"
            required
            disabled={locked}
            checked={values.consent}
            onChange={set('consent')}
            aria-invalid={errors.consent ? 'true' : undefined}
            aria-describedby={errors.consent ? errorId('consent') : undefined}
          />
          <label htmlFor={`${uid}-consent`}>
            {t.consentBefore}
            <a href={t.privacyUrl} target="_blank" rel="noopener">
              {t.consentLink}
            </a>
            {t.consentAfter}
          </label>
          {errorText('consent')}
        </div>

        {sent ? (
          <p className="postcard__done">{t.done}</p>
        ) : (
          <button className="postcard__submit" type="submit" disabled={locked}>
            {status === 'sending' ? t.sending : t.submit}
          </button>
        )}
        {errorText('form')}

        {/* Ekran okuyucu bildirimi: damga vuruldu / hata oluştu */}
        <p className="postcard__status" role="status" aria-live="polite">
          {sent ? t.doneStatus : errors.form ? t.errors[errors.form] : ''}
        </p>
      </div>
    </form>
  );
}
