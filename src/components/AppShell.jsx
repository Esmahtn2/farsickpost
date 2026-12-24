import Logo from './Logo.jsx';
import { useEffect, useId, useRef, useState } from 'react';
import { appCopy } from '../content/appCopy.js';
import AmbientSky from './AmbientSky.jsx';
import SiteFooter from './SiteFooter.jsx';
import { getSeason, useTheme } from '../lib/theme.js';
import '../styles/app.css';
import '../styles/atlas.css';
import '../styles/day.css';
import '../styles/day-ink.css';
import '../styles/sky.css';
import '../styles/night.css';
import '../styles/band.css';

const LANGS = ['tr', 'en'];

/**
 * Uygulama sayfalarının ortak çerçevesi: odanın üstüne oturan koyu, saydam
 * gezinme çubuğu (Gönder / Damgala / Kartlarım / Mektup / Sergi / Profil;
 * Mektup yalnızca bölümü açanlara) ve dil seçici. Telefonda tek satırdır;
 * bağlantılar "Menü" düğmesiyle açılan panelde durur.
 */
export default function AppShell({ lang, onLang, path, onNavigate, user, onLogout, children }) {
  const t = appCopy[lang];
  const { theme: chosenTheme, toggle: toggleTheme } = useTheme();
  const season = getSeason();
  // Yazdırılacak şablon her zaman gündüz: kâğıda basılıyor.
  const theme = path === '/print' ? 'day' : chosenTheme;
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();
  // Sayfa adı (resimli şerit için) ve sayfa değişince kısa gökkuşağı süpürmesi
  const page = path.startsWith('/@') ? 'salon' : path.replace(/^\//, '') || 'desk';
  const prevPath = useRef(path);
  const [sweepKey, setSweepKey] = useState(0);
  useEffect(() => {
    if (prevPath.current !== path) {
      prevPath.current = path;
      setSweepKey((k) => k + 1);
    }
  }, [path]);
  const toggleRef = useRef(null);
  const headerRef = useRef(null);

  // Sayfa değişince panel kapanır.
  useEffect(() => {
    setMenuOpen(false);
  }, [path]);

  // Escape kapatır (odak düğmeye döner); panelin dışına tıklamak da kapatır.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        toggleRef.current?.focus();
      }
    };
    const onPointer = (e) => {
      if (headerRef.current && !headerRef.current.contains(e.target)) setMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [menuOpen]);

  const go = (to) => {
    setMenuOpen(false);
    onNavigate(to);
  };

  const link = (to, label, aliases = []) => {
    const active = path === to || aliases.includes(path);
    return (
      <a
        href={to}
        className={active ? 'iris-nav__link is-active' : 'iris-nav__link'}
        aria-current={active ? 'page' : undefined}
        onClick={(e) => {
          e.preventDefault();
          go(to);
        }}
      >
        {label}
      </a>
    );
  };

  return (
    <div className="iris-app" data-theme={theme} data-season={season} data-page={page}>
      <div className="iris-sky" aria-hidden="true">
        <AmbientSky theme={theme} season={season} />
      </div>
      <div className="iris-band" aria-hidden="true" />
      {sweepKey > 0 ? <div className="iris-sweep" key={sweepKey} aria-hidden="true" /> : null}
      <header className="iris-header" ref={headerRef}>
        <div className="iris-header__bar">
          <a
            href="/"
            className="iris-brand"
            lang="en"
            onClick={(e) => {
              e.preventDefault();
              go('/');
            }}
          >
            <Logo />
          </a>

          <button
            ref={toggleRef}
            type="button"
            className="iris-menu-toggle"
            aria-expanded={menuOpen}
            aria-controls={menuId}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {t.nav.menu}
          </button>

          <div id={menuId} className={menuOpen ? 'iris-header__menu is-open' : 'iris-header__menu'}>
            <nav className="iris-nav" aria-label="Sent by Iris">
              {user ? (
                <>
                  {link('/desk', t.nav.send)}
                  {link('/stamp', t.nav.stamp)}
                  {link('/cards', t.nav.cards, ['/atlas', '/album'])}
                  {user.penpalOpen && link('/penpals', t.nav.penpals)}
                  {link('/gallery', t.nav.gallery)}
                  {link('/profile', t.nav.profile, ['/settings', '/ledger'])}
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
                {LANGS.map((code, i) => (
                  <span key={code} className="iris-lang__item">
                    {i > 0 && (
                      <span className="iris-lang__sep" aria-hidden="true">
                        /
                      </span>
                    )}
                    <button
                      type="button"
                      className="iris-lang__btn"
                      lang="en"
                      aria-pressed={lang === code}
                      onClick={() => onLang(code)}
                    >
                      {code.toUpperCase()}
                    </button>
                  </span>
                ))}
              </div>

              <button
                type="button"
                className="iris-signout iris-theme-btn"
                onClick={toggleTheme}
                aria-label={theme === 'night' ? t.nav.themeToDayAria : t.nav.themeToNightAria}
              >
                {theme === 'night' ? t.nav.themeToDay : t.nav.themeToNight}
              </button>

              {user && (
                <button type="button" className="iris-signout" onClick={onLogout}>
                  {t.nav.signOut}
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="iris-main">{children}</main>
      {path !== '/print' && <SiteFooter lang={lang} onLang={onLang} onNavigate={onNavigate} user={user} />}
    </div>
  );
}
