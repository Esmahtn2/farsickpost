import { useEffect, useState } from 'react';
import { appCopy } from '../content/appCopy.js';
import { apiRequest } from '../lib/api.js';
import '../styles/login.css';

export default function LoginPage({ lang, onAuthSuccess }) {
  const t = appCopy[lang].login;
  // '/login?davet=<bağlantıdaki anahtar>': bekleme listesinden onaylanan kişinin davetiyle kayıt.
  const [invite] = useState(() => new URLSearchParams(window.location.search).get('davet') || '');
  const [inviteEmail, setInviteEmail] = useState(''); // davet geçerliyse e-posta kilitlenir
  // '/login?kayit=1' doğrudan kayıt tarafını açar (hikâyedeki yönlendirme bunu kullanır).
  const [mode, setMode] = useState(() =>
    invite || new URLSearchParams(window.location.search).has('kayit') ? 'register' : 'login',
  ); // 'login' | 'register'
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const isRegister = mode === 'register';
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
    if (!isRegister && !password) {
      setError(t.errors.invalid_credentials);
      return;
    }

    setError('');
    setSubmitting(true);

    const endpoint = isRegister ? '/api/auth/register' : '/api/auth/login';
    const body = isRegister
      ? { email: cleanEmail, password, displayName: displayName.trim(), ...(invite ? { invite } : {}) }
      : { email: cleanEmail, password };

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
        <p className="login-sheet__lead">{isRegister ? t.registerLead : t.loginLead}</p>

        <form className="iris-form" onSubmit={onSubmit} noValidate>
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

      </div>
    </section>
  );
}
