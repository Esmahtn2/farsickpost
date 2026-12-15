import { appCopy } from '../content/appCopy.js';
import '../styles/app.css';
import '../styles/atlas.css';

const LANGS = ['tr', 'en'];

/**
 * Uygulama sayfalarının ortak kâğıt çerçevesi: üst gökkuşağı şeridi,
 * sanatsal gezinme çubuğu (Yazı Masası / Damgala / Defter) ve dil seçici.
 */
export default function AppShell({ lang, onLang, path, onNavigate, user, onLogout, children }) {
  const t = appCopy[lang];

  const link = (to, label) => {
    const active = path === to;
    return (
      <a
        href={to}
        className={active ? 'iris-nav__link is-active' : 'iris-nav__link'}
        aria-current={active ? 'page' : undefined}
        onClick={(e) => {
          e.preventDefault();
          onNavigate(to);
        }}
      >
        {label}
      </a>
    );
  };

  return (
    <div className="iris-app">
      <div className="iris-app__rainbow" aria-hidden="true" />
      <header className="iris-header">
        <a
          href="/"
          className="iris-brand"
          lang="en"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/');
          }}
        >
          {t.brand}
        </a>

        <nav className="iris-nav" aria-label="Sent by Iris">
          {user ? (
            <>
              {link('/desk', t.nav.desk)}
              {link('/stamp', t.nav.stamp)}
              {link('/atlas', t.nav.atlas)}
              {link('/ledger', t.nav.ledger)}
            </>
          ) : (
            <>
              {link('/', t.nav.story)}
              {link('/login', t.nav.signIn)}
            </>
          )}
        </nav>

        <div className="iris-header__actions">
          <div className="iris-lang" role="group" aria-label={lang === 'tr' ? 'Dil' : 'Language'}>
            {LANGS.map((code) => (
              <button
                key={code}
                type="button"
                className="iris-lang__btn"
                lang="en"
                aria-pressed={lang === code}
                onClick={() => onLang(code)}
              >
                {code.toUpperCase()}
              </button>
            ))}
          </div>

          {user && (
            <button type="button" className="iris-ghost-btn" onClick={onLogout}>
              {t.nav.signOut}
            </button>
          )}
        </div>
      </header>

      <main className="iris-main">{children}</main>
    </div>
  );
}
