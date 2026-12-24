import { useId, useState } from 'react';
import { countryOptions } from '../content/countries.js';
import { postcard } from '../content/postcard.js';
import '../styles/postcard.css';

// Gönderim adresi: sitenin kendi /api/waitlist ucu (server/waitlist.js, PostgreSQL). Başka bir adres gerekirse VITE_FORM_ENDPOINT.
const ENDPOINT = (import.meta.env.VITE_FORM_ENDPOINT || '/api/waitlist').trim();
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Kırmızı mum mühür: düzensiz kenarlı balmumu, ortasında markanın yayı kabartma.
 * Hikâye boyunca görülen tek renkli nesne; kartta gönder düğmesidir.
 */
function WaxSeal() {
  const id = useId();
  return (
    <svg className="seal__wax" viewBox="0 0 120 120" aria-hidden="true">
      <defs>
        <radialGradient id={`${id}-w`} cx="38%" cy="30%" r="80%">
          <stop offset="0" stopColor="#d2473a" />
          <stop offset="0.45" stopColor="#a31f22" />
          <stop offset="1" stopColor="#5c0d14" />
        </radialGradient>
        <radialGradient id={`${id}-d`} cx="50%" cy="42%" r="60%">
          <stop offset="0" stopColor="#8f181d" />
          <stop offset="1" stopColor="#b3272a" />
        </radialGradient>
      </defs>
      {/* Taşmış balmumu */}
      <path
        className="seal__blob"
        fill={`url(#${id}-w)`}
        d="M60 6c11-3 19 5 28 8 10 3 20 3 24 14 3 9-3 17-2 27 1 11 8 20 3 31-4 9-15 9-22 16-8 7-11 18-22 20-10 2-17-7-27-9-11-2-23 2-30-8-6-9 0-19-2-30C8 64 0 55 3 44c3-10 14-11 20-19 7-8 8-19 19-22 7-2 12 4 18 3z"
      />
      {/* Basılan yuva ve kabartma halka */}
      <circle cx="60" cy="61" r="37" fill={`url(#${id}-d)`} />
      <circle className="seal__ring" cx="60" cy="61" r="37" />
      <circle className="seal__ring seal__ring--in" cx="60" cy="61" r="31" />
      {/* Markanın yayı: gölge ve ışıkla kabartma */}
      <g className="seal__mark seal__mark--shade" transform="translate(0.9 1.3)">
        <path d="M40 72a20 20 0 0 1 40 0" />
        <path d="M46.5 72a13.5 13.5 0 0 1 27 0" />
        <path d="M53 72a7 7 0 0 1 14 0" />
      </g>
      <g className="seal__mark">
        <path d="M40 72a20 20 0 0 1 40 0" />
        <path d="M46.5 72a13.5 13.5 0 0 1 27 0" />
        <path d="M53 72a7 7 0 0 1 14 0" />
      </g>
      {/* Parlak balmumu ışığı */}
      <path className="seal__shine" d="M24 34c6-10 17-16 29-18" />
      <path className="seal__shine seal__shine--low" d="M98 78c-3 9-10 16-19 20" />
    </svg>
  );
}

/**
 * Katılım kartı: zarftan çıkan siyah mektup. Form bir mektup cümlesi gibi okunur
 * ("Kartım şu adrese gelsin: …", "… şehrinden yazıyorum."), kırmızı mühürle gönderilir.
 * Yalnızca e-posta ve şehir toplar.
 * disabled: sahne kartı henüz ortaya getirmediyse alanlar kullanılamaz.
 */
export default function PostcardForm({ lang, disabled = false }) {
  const t = postcard[lang];
  const uid = useId();
  const [values, setValues] = useState({ email: '', city: '', country: '', consent: false, website: '' });
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState('idle'); // idle | sending | sent
  const sent = status === 'sent';
  const locked = disabled || sent || status === 'sending';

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
    if (!values.country) found.country = 'country';
    if (!values.consent) found.consent = 'consent';
    return found;
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    if (locked) return;

    const found = validate();
    setErrors(found);
    const first = ['email', 'city', 'country', 'consent'].find((name) => found[name]);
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
      country: values.country,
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

  const cls = ['postcard', sent && 'is-sent', status === 'sending' && 'is-sending'].filter(Boolean).join(' ');

  return (
    <form className={cls} aria-label={t.formLabel} noValidate onSubmit={onSubmit}>
      <div className="postcard__letter">
        {sent ? (
          <div className="postcard__sent">
            <p className="postcard__done">{t.done}</p>
            <p className="postcard__done-sub">{t.doneSub}</p>
          </div>
        ) : (
          <>
            {/* "Kartım şu adrese gelsin: ____" */}
            <div className="postcard__field postcard__field--email">
              <label htmlFor={`${uid}-email`}>{t.emailLead}</label>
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
                aria-label={t.email}
                aria-invalid={errors.email ? 'true' : undefined}
                aria-describedby={errors.email ? errorId('email') : undefined}
              />
              {errorText('email')}
            </div>

            {/* "____ şehrinden yazıyorum." / "I'm writing from ____." */}
            <div className="postcard__field postcard__field--city">
              <div className="postcard__sentence">
                {t.cityBefore && <label htmlFor={`${uid}-city`}>{t.cityBefore}</label>}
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
                  aria-label={t.city}
                  aria-invalid={errors.city ? 'true' : undefined}
                  aria-describedby={errors.city ? errorId('city') : undefined}
                />
                {t.cityAfter.length > 1 ? (
                  <label htmlFor={`${uid}-city`}>{t.cityAfter}</label>
                ) : (
                  <span aria-hidden="true">{t.cityAfter}</span>
                )}
              </div>
              {errorText('city')}
            </div>

            {/* Ülke: kimin nereden yazdığını bilmek ilk davetleri dengelemeye yarar */}
            <div className="postcard__field postcard__field--country">
              <select
                id={`${uid}-country`}
                name="country"
                autoComplete="country"
                required
                disabled={locked}
                value={values.country}
                onChange={set('country')}
                aria-label={t.country}
                aria-invalid={errors.country ? 'true' : undefined}
                aria-describedby={errors.country ? errorId('country') : undefined}
              >
                <option value="">{t.country}</option>
                {countryOptions(lang).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
              {errorText('country')}
            </div>
          </>
        )}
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

      <div className="postcard__foot">
        {!sent && (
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
            {errorText('form')}
          </div>
        )}

        {sent ? (
          <div className="seal is-pressed" aria-hidden="true">
            <WaxSeal />
          </div>
        ) : (
          <button className="seal postcard__submit" type="submit" disabled={locked}>
            <WaxSeal />
            <span className="seal__label">{status === 'sending' ? t.sending : t.submit}</span>
          </button>
        )}
      </div>

      {/* Ekran okuyucu bildirimi: mühür basıldı / hata oluştu */}
      <p className="postcard__status" role="status" aria-live="polite">
        {sent ? t.doneStatus : errors.form ? t.errors[errors.form] : ''}
      </p>
    </form>
  );
}
