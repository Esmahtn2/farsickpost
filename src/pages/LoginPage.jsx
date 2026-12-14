import { useState } from 'react';
import { appCopy } from '../content/appCopy.js';
import { apiRequest } from '../lib/api.js';

export default function LoginPage({ lang, onAuthSuccess }) {
  const t = appCopy[lang].login;
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const isRegister = mode === 'register';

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
      ? { email: cleanEmail, password, displayName: displayName.trim() }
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
    <section>
      <header className="iris-page-head">
        <p className="iris-eyebrow">{t.eyebrow}</p>
        <h1 className="iris-title">{isRegister ? t.registerTitle : t.loginTitle}</h1>
        <p className="iris-lead">{isRegister ? t.registerLead : t.loginLead}</p>
      </header>

      <div className="stationery-card" style={{ maxWidth: '32rem' }}>
        <div className="auth-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            className={!isRegister ? 'auth-tabs__btn is-active' : 'auth-tabs__btn'}
            aria-selected={!isRegister}
            onClick={() => switchMode('login')}
          >
            {t.tabLogin}
          </button>
          <button
            type="button"
            role="tab"
            className={isRegister ? 'auth-tabs__btn is-active' : 'auth-tabs__btn'}
            aria-selected={isRegister}
            onClick={() => switchMode('register')}
          >
            {t.tabRegister}
          </button>
        </div>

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
              required
            />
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

          {error && <p className="iris-error">{error}</p>}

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
