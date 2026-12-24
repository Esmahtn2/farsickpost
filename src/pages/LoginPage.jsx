import { useEffect, useState } from 'react';
import { appCopy } from '../content/appCopy.js';
import { apiRequest } from '../lib/api.js';
import '../styles/login.css';

export default function LoginPage({ lang, onAuthSuccess, onSignedOut, suspended = false, devMode = false }) {
  const t = appCopy[lang].login;
  // '/login?sifirla=<bağlantıdaki anahtar>': e-postayla (ya da elden) gelen şifre yenileme bağlantısı.
  const [resetToken] = useState(() => new URLSearchParams(window.location.search).get('sifirla') || '');
  // '/login?davet=<bağlantıdaki anahtar>': bekleme listesinden onaylanan kişinin davetiyle kayıt.
  const [invite] = useState(() => new URLSearchParams(window.location.search).get('davet') || '');
  const [inviteEmail, setInviteEmail] = useState(''); // davet geçerliyse e-posta kilitlenir
  // '/login?kayit=1' doğrudan kayıt tarafını açar (hikâyedeki yönlendirme bunu kullanır).
  const [mode, setMode] = useState(() =>
    resetToken
      ? 'reset'
      : invite || new URLSearchParams(window.location.search).has('kayit')
        ? 'register'
        : 'login',
  ); // 'login' | 'register' | 'forgot' (bağlantı iste) | 'reset' (yeni şifre)
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [adult, setAdult] = useState(false);
  // Girişin üstünde duran bilgi satırı: şifre değişti, hesap silindi ya da hesap askıda.
  const [notice, setNotice] = useState(() =>
    new URLSearchParams(window.location.search).has('silindi') ? t.accountDeleted : '',
  );
  const [forgotSent, setForgotSent] = useState(false);

  const isRegister = mode === 'register';
  // Canlıda kayıt yalnızca davetle: davet bağlantısı olmadan gelen kişiye form yerine bekleme listesi gösterilir.
  const inviteOnly = isRegister && !invite && !devMode;
  const isForgot = mode === 'forgot';
  const isReset = mode === 'reset';
  const emailLocked = isRegister && Boolean(inviteEmail);

  // Davetin kime ait olduğunu sor: e-postayı önceden yaz, geçersizse hemen söyle.
  useEffect(() => {
    if (!invite) return undefined;
    let alive = true;
    apiRequest(`/api/auth/invite?token=${encodeURIComponent(invite)}`).then((res) => {
      if (!alive) return;
      if (res.ok && res.data.email) {
        setInviteEmail(res.data.email);
        setEmail(res.data.email);
      } else if (res.status === 404) {
        setError(t.errors.invite_invalid);
      }
    });
    return () => {
      alive = false;
    };
    // Yalnızca sayfa açılırken bir kez sorulur.
  }, [invite]);

  const switchMode = (next) => {
    setMode(next);
    setError('');
    setNotice('');
    setForgotSent(false);
    setPassword('');
  };

  // Şifre yenileme bağlantısı iste. Yanıt, hesabın var olup olmadığını söylemez.
  const onForgot = async (event) => {
    event.preventDefault();
    if (submitting) return;
    const cleanEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setError(t.errors.email);
      return;
    }
    setError('');
    setSubmitting(true);
    const res = await apiRequest('/api/auth/reset/request', { method: 'POST', body: { email: cleanEmail, lang } });
    setSubmitting(false);
    if (res.ok) setForgotSent(true);
    else setError(t.errors[res.data?.error] || t.errors.generic);
  };

  // Bağlantıdaki anahtarla yeni şifreyi kaydet; sonra giriş formuna dön.
  const onReset = async (event) => {
    event.preventDefault();
    if (submitting) return;
    if (password.length < 8) {
      setError(t.errors.password);
      return;
    }
    setError('');
    setSubmitting(true);
    const res = await apiRequest('/api/auth/reset/confirm', { method: 'POST', body: { token: resetToken, password } });
    setSubmitting(false);
    if (!res.ok) {
      setError(t.errors[res.data?.error] || t.errors.generic);
      return;
    }
    // Anahtar adres çubuğunda kalmasın; sunucu bütün oturumları kapattı.
    window.history.replaceState({}, '', '/login');
    onSignedOut?.();
    setPassword('');
    setMode('login');
    setNotice(t.resetDone);
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;

    const cleanEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setError(t.errors.email);
      return;
    }
    if (isRegister && password.length < 8) {
      setError(t.errors.password);
      return;
    }
    if (isRegister && !adult) {
      setError(t.errors.adult);
      return;
    }
    if (!isRegister && !password) {
      setError(t.errors.invalid_credentials);
      return;
    }

    setError('');
    setSubmitting(true);

    const endpoint = isRegister ? '/api/auth/register' : '/api/auth/login';
    const body = isRegister
      ? { email: cleanEmail, password, displayName: displayName.trim(), adult: true, lang, ...(invite ? { invite } : {}) }
      : { email: cleanEmail, password, lang };

    const res = await apiRequest(endpoint, { method: 'POST', body });
    setSubmitting(false);

    if (res.ok && res.data.user) {
      onAuthSuccess(res.data.user);
      return;
    }

    const code = res.data?.error;
    setError(t.errors[code] || t.errors.generic);
  };

  return (
    <section className="login-room">
      {/* Bordo duvara işlenmiş fresk: İris, elinde mühürlü mektupla */}
      <img
        className="login-room__painting"
        src="/assets/login-wall-1360.jpg"
        srcSet="/assets/login-wall-1360.jpg 1360w, /assets/login-wall.jpg 2720w"
        sizes="100vw"
        alt=""
        decoding="async"
      />

      <div className="login-sheet">
        {/* Şifre yenileme: bağlantı isteme ve yeni şifre formları aynı kâğıtta açılır */}
        {(isForgot || isReset) && (
          <>
            <h1 className="login-sheet__title">{isForgot ? t.forgotTitle : t.resetTitle}</h1>
            <p className="login-sheet__lead">{isForgot ? t.forgotLead : t.resetLead}</p>

            {isForgot && forgotSent ? (
              <p className="iris-notice iris-notice--ok" role="status">
                {t.forgotSent}
              </p>
            ) : (
              <form className="iris-form" onSubmit={isForgot ? onForgot : onReset} noValidate>
                {isForgot ? (
                  <div className="iris-field">
                    <label htmlFor="iris-forgot-email">{t.emailLabel}</label>
                    <input
                      id="iris-forgot-email"
                      type="email"
                      autoComplete="email"
                      placeholder={t.emailPlaceholder}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                ) : (
                  <div className="iris-field">
                    <label htmlFor="iris-reset-password">{t.newPasswordLabel}</label>
                    <input
                      id="iris-reset-password"
                      type="password"
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                    />
                    <p className="iris-hint">{t.passwordHint}</p>
                  </div>
                )}

                {error && (
                  <p className="iris-error" role="alert">
                    {error}
                  </p>
                )}

                <div>
                  <button className="iris-btn" type="submit" disabled={submitting}>
                    {submitting ? t.submitting : isForgot ? t.forgotSubmit : t.resetSubmit}
                  </button>
                </div>
              </form>
            )}

            <p className="login-aside">
              <button
                type="button"
                className="room-link"
                onClick={() => {
                  if (isReset) window.history.replaceState({}, '', '/login');
                  switchMode('login');
                }}
              >
                {t.backToLogin}
              </button>
            </p>
          </>
        )}

        {!isForgot && !isReset && (
          <>
        {/* Giriş ve kayıt aynı kâğıtta, yan yana iki başlık */}
        <div className="login-tabs" role="tablist" aria-label={t.tabsLabel}>
          {['login', 'register'].map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={mode === key}
              className={mode === key ? 'login-tab is-active' : 'login-tab'}
              onClick={() => switchMode(key)}
            >
              {key === 'login' ? t.tabLogin : t.tabRegister}
            </button>
          ))}
        </div>

        <h1 className="login-sheet__title">{isRegister ? t.registerTitle : t.loginTitle}</h1>
        <p className="login-sheet__lead">
          {inviteOnly ? t.errors.invite_required : isRegister ? t.registerLead : t.loginLead}
        </p>
        {inviteOnly && (
          <p className="login-aside">
            <a className="iris-btn" href="/#join">
              {t.waitlistLink}
            </a>
          </p>
        )}

        {!isRegister && (notice || suspended) && (
          <p className={notice ? 'iris-notice iris-notice--ok login-notice' : 'iris-notice login-notice'} role="status">
            {notice || t.suspendedNotice}
          </p>
        )}

        <form className="iris-form" onSubmit={onSubmit} noValidate style={inviteOnly ? { display: 'none' } : undefined}>
          {isRegister && (
            <div className="iris-field">
              <label htmlFor="iris-auth-name">{t.nameLabel}</label>
              <input
                id="iris-auth-name"
                type="text"
                autoComplete="name"
                placeholder={t.namePlaceholder}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </div>
          )}

          <div className="iris-field">
            <label htmlFor="iris-auth-email">{t.emailLabel}</label>
            <input
              id="iris-auth-email"
              type="email"
              autoComplete="email"
              placeholder={t.emailPlaceholder}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              readOnly={emailLocked}
              aria-describedby={emailLocked ? 'iris-auth-email-hint' : undefined}
              required
            />
            {emailLocked && (
              <p className="iris-hint" id="iris-auth-email-hint">
                {t.inviteEmailHint}
              </p>
            )}
          </div>

          <div className="iris-field">
            <label htmlFor="iris-auth-password">{t.passwordLabel}</label>
            <input
              id="iris-auth-password"
              type="password"
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            {isRegister && <p className="iris-hint">{t.passwordHint}</p>}
          </div>

          {isRegister && (
            <label className="login-check">
              <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} />
              <span>{t.adultLabel}</span>
            </label>
          )}

          {error && (
            <p className="iris-error" role="alert">
              {error}
            </p>
          )}

          <div>
            <button className="iris-btn" type="submit" disabled={submitting}>
              {submitting ? t.submitting : isRegister ? t.submitRegister : t.submitLogin}
            </button>
          </div>
        </form>

        {!isRegister && (
          <p className="login-aside">
            <button type="button" className="room-link" onClick={() => switchMode('forgot')}>
              {t.forgotLink}
            </button>
          </p>
        )}
          </>
        )}
      </div>
    </section>
  );
}
