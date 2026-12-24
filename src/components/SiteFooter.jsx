import Logo from './Logo.jsx';
import { CONTACT_EMAIL, SOCIAL_LINKS, footerCopy } from '../content/footer.js';
import '../styles/site-footer.css';

const LANGS = ['tr', 'en'];
const STATIC_SITE = import.meta.env.VITE_STATIC_SITE === '1';

/**
 * Sitenin ortak alt bilgisi: hikâye sayfasının ve uygulama sayfalarının dibinde aynı
 * kömür zemin, krem yazı. Üç sütun: tanım ve dil, site bağlantıları, iletişim ve yasal.
 */
export default function SiteFooter({ lang, onLang, onNavigate, user }) {
  const t = footerCopy[lang];
  const nav = (to, label) => (
    <li>
      <a
        href={to}
        onClick={(e) => {
          if (!onNavigate) return;
          e.preventDefault();
          onNavigate(to);
        }}
      >
        {label}
      </a>
    </li>
  );

  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <div className="site-footer__col site-footer__col--brand">
          <p className="site-footer__brand">
            <Logo />
          </p>
          <p className="site-footer__about">{t.about}</p>
          {onLang && (
            <div className="site-footer__lang" role="group" aria-label={t.language}>
              {LANGS.map((code) => (
                <button
                  key={code}
                  type="button"
                  lang="en"
                  aria-pressed={lang === code}
                  onClick={() => onLang(code)}
                >
                  {code === 'tr' ? 'Türkçe' : 'English'}
                </button>
              ))}
            </div>
          )}
        </div>

        <nav className="site-footer__col" aria-label={t.siteTitle}>
          <h2 className="site-footer__title">{t.siteTitle}</h2>
          <ul>
            {nav('/', t.story)}
            {!STATIC_SITE && (user ? nav('/desk', t.desk) : nav('/login', t.signIn))}
            {!STATIC_SITE && user && nav('/gallery', t.gallery)}
            {!STATIC_SITE && nav('/print', t.print)}
          </ul>
        </nav>

        <div className="site-footer__col">
          <h2 className="site-footer__title">{t.contactTitle}</h2>
          <p className="site-footer__lead">{t.contactLead}</p>
          <ul>
            <li>
              {CONTACT_EMAIL ? (
                <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
              ) : (
                <span className="site-footer__soon">{t.contactSoon}</span>
              )}
            </li>
            <li>
              <a href={t.privacyUrl}>{t.privacy}</a>
            </li>
          </ul>
          <ul className="site-footer__social" aria-label={t.social}>
            {SOCIAL_LINKS.map(({ label, url }) => (
              <li key={url}>
                <a href={url} target="_blank" rel="me noopener noreferrer" lang="en">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <p className="site-footer__legal">
        © {new Date().getFullYear()} <span lang="en">Sent by Iris</span>. {t.rights}
      </p>
    </footer>
  );
}
