import { useCallback, useEffect, useState } from 'react';
import DescentScene from './components/DescentScene.jsx';
import EarthScene from './components/EarthScene.jsx';
import HandsScene from './components/HandsScene.jsx';
import InvitationScene from './components/InvitationScene.jsx';
import FlowBar from './components/FlowBar.jsx';
import Story from './components/Story.jsx';
import { STORY_STOPS } from './content/story.js';
import JoinButton from './components/JoinButton.jsx';
import PaintingStage from './components/PaintingStage.jsx';
import GrainOverlay from './components/GrainOverlay.jsx';
import AppShell from './components/AppShell.jsx';
import SiteFooter from './components/SiteFooter.jsx';
import LoginPage from './pages/LoginPage.jsx';
import DeskPage from './pages/DeskPage.jsx';
import StampPage from './pages/StampPage.jsx';
import CardsPage from './pages/CardsPage.jsx';
import GalleryPage from './pages/GalleryPage.jsx';
import LedgerPage from './pages/LedgerPage.jsx';
import PenpalsPage from './pages/PenpalsPage.jsx';
import SalonPage from './pages/SalonPage.jsx';
import SummaryPage from './pages/SummaryPage.jsx';
import PrintPage from './pages/PrintPage.jsx';
import { useLenis } from './hooks/useLenis.js';
import { ui, verses } from './content/verses.js';
import { appCopy } from './content/appCopy.js';
import { useStageMode } from './stage/stageStore.js';
import { apiRequest } from './lib/api.js';

// Site İngilizce açılır; yalnızca ziyaretçinin kendi seçtiği dil saklanır. Eski 'sentbyiris.lang'
// anahtarı seçim yapılmadan da Türkçe yazıyordu, o yüzden okunmaz.
const LANG_KEY = 'sentbyiris.lang.secilen';
const LANGS = ['tr', 'en'];
// '/atlas' ve '/ledger' eski adresler: Kartlarım'ın harita sekmesine ve Profil'e açılır.
const APP_ROUTES = new Set([
  '/login',
  '/desk',
  '/stamp',
  '/cards',
  '/atlas',
  '/album',
  '/gallery',
  '/penpals',
  '/profile',
  '/settings',
  '/ledger',
  '/summary',
  '/print',
]);

function salonHandleOf(pathname) {
  const match = pathname.match(/^\/@([a-zA-Z0-9_-]{2,40})\/?$/);
  return match ? match[1].toLowerCase() : null;
}

function initialLang() {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (LANGS.includes(saved)) return saved;
  } catch {
    /* localStorage kapalı olabilir */
  }
  return 'en';
}

// Yalnızca hikâye sayfası yayınlanırken (sunucusuz) giriş bağlantısı gizlenir.
const STATIC_SITE = import.meta.env.VITE_STATIC_SITE === '1';

function LandingPage({ lang, setLang, onNavigate }) {
  const t = ui[lang];
  const accountLabel = appCopy[lang].nav.account;

  useLenis();

  // 'gl': tabloları tek WebGL tuvali çizer. 'img': yedek <img> düzeni.
  const [stageMode, failStage] = useStageMode();
  // Yeni hikâye varsayılan; eskisi ?story=old ile açılır.
  const oldStory = new URLSearchParams(window.location.search).get('story') === 'old';

  return (
    <>
      <header className="topbar">
        <div className="lang" role="group" aria-label={t.lang}>
          {LANGS.map((code) => (
            <button
              key={code}
              type="button"
              className="lang__btn"
              lang="en"
              aria-pressed={lang === code}
              onClick={() => setLang(code)}
            >
              {code.toUpperCase()}
            </button>
          ))}
        </div>
        {!STATIC_SITE && (
          <a
            className="desk-link"
            href="/login"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/login');
            }}
          >
            {accountLabel}
          </a>
        )}
        <JoinButton label={t.join} />
      </header>

      <FlowBar label={t.flowLabel} steps={t.flowSteps} stops={oldStory ? undefined : STORY_STOPS} />

      <main>
        {!oldStory && <Story verses={verses[lang]} ui={t} lang={lang} />}
        {oldStory && (
        <div className={stageMode === 'gl' ? 'scenes is-gl' : 'scenes'}>
          {stageMode === 'gl' && (
            <div className="stage-layer">
              <PaintingStage onFail={failStage} />
              <GrainOverlay />
            </div>
          )}
          <DescentScene
            verses={verses[lang]}
            hero={{ line: t.heroLine, cue: t.scrollCue }}
            mode={stageMode}
          />
          <EarthScene verse={verses[lang][2]} mode={stageMode} />
          <HandsScene verse={verses[lang][3]} label={t.figRoad} mode={stageMode} />
          {/* Son sahne: bekleme listesi formu burada (#join). */}
          <InvitationScene
            verse={verses[lang][5]}
            label={t.figInvitation}
            lang={lang}
            mode={stageMode}
          />
        </div>
        )}
      </main>
      <SiteFooter lang={lang} onLang={setLang} onNavigate={STATIC_SITE ? undefined : onNavigate} />
    </>
  );
}

export default function App() {
  const [lang, setLangState] = useState(initialLang);
  const setLang = useCallback((next) => {
    setLangState(next);
    try {
      localStorage.setItem(LANG_KEY, next);
    } catch {
      /* yok say */
    }
  }, []);
  const [path, setPath] = useState(() => window.location.pathname || '/');
  const [auth, setAuth] = useState({ loaded: false, user: null, devMode: false });

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname || '/');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const salonHandle = salonHandleOf(path);
  const isAppRoute = APP_ROUTES.has(path) || Boolean(salonHandle);

  useEffect(() => {
    if (!isAppRoute) return;
    let active = true;
    apiRequest('/api/auth/me').then((res) => {
      if (!active) return;
      setAuth({
        loaded: true,
        user: res.ok && res.data.authenticated ? res.data.user : null,
        devMode: Boolean(res.data?.devMode),
        // Hesap askıya alındıysa giriş sayfası nedenini söyler.
        suspended: Boolean(res.data?.suspended),
      });
    });
    return () => {
      active = false;
    };
  }, [isAppRoute, path]);

  const navigate = useCallback((to) => {
    const url = new URL(to, window.location.origin);
    window.history.pushState({}, '', `${url.pathname}${url.search}`);
    setPath(url.pathname || '/');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const onLogout = useCallback(async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' });
    setAuth((curr) => ({ ...curr, user: null }));
    navigate('/login');
  }, [navigate]);

  const onAuthSuccess = useCallback(
    (user) => {
      setAuth((curr) => ({ ...curr, loaded: true, user }));
      // Sergi adresinden gelen ziyaretçi girişten sonra Sergi'de kalır.
      if (window.location.pathname === '/gallery') return;
      navigate(user.profileReady ? '/desk' : '/ledger?welcome=1');
    },
    [navigate],
  );

  // Şifre yenilendiğinde ya da hesap silindiğinde sunucu oturumu kapatır; arayüz de üyeyi unutur.
  const onSignedOut = useCallback(() => setAuth((curr) => ({ ...curr, user: null })), []);
  const onAccountDeleted = useCallback(() => {
    setAuth((curr) => ({ ...curr, user: null }));
    navigate('/login?silindi=1');
  }, [navigate]);

  if (!isAppRoute) {
    return <LandingPage lang={lang} setLang={setLang} onNavigate={navigate} />;
  }

  // Şifre yenileme bağlantısı, giriş yapmış üyede de yeni şifre formunu açar.
  const isResetLink = path === '/login' && new URLSearchParams(window.location.search).has('sifirla');

  let content = null;
  if (salonHandle) {
    content = <SalonPage handle={salonHandle} lang={lang} onNavigate={navigate} />;
  } else if (path === '/print') {
    // Kart arkası şablonu herkese açık; giriş gerekmez.
    content = <PrintPage lang={lang} />;
  } else if (!auth.loaded) {
    content = <p className="iris-lead">…</p>;
  } else if (!auth.user || isResetLink) {
    content = (
      <LoginPage lang={lang} onAuthSuccess={onAuthSuccess} onSignedOut={onSignedOut} suspended={Boolean(auth.suspended)} devMode={Boolean(auth.devMode)} />
    );
  } else if (path === '/gallery') {
    // Sergi yalnızca giriş yapmış üyelere açık (sunucu da /api/gallery için giriş ister).
    content = <GalleryPage lang={lang} user={auth.user} onNavigate={navigate} />;
  } else if (path === '/stamp') {
    content = <StampPage lang={lang} devMode={auth.devMode} onNavigate={navigate} />;
  } else if (path === '/cards' || path === '/atlas' || path === '/album') {
    const cardsTab = path === '/atlas' ? 'map' : path === '/album' ? 'stamps' : 'sent';
    content = <CardsPage key={path} lang={lang} initialTab={cardsTab} onNavigate={navigate} />;
  } else if (path === '/summary') {
    content = <SummaryPage lang={lang} onNavigate={navigate} />;
  } else if (path === '/penpals') {
    content = (
      <PenpalsPage
        lang={lang}
        onUserUpdated={(user) => setAuth((curr) => ({ ...curr, user }))}
        onNavigate={navigate}
      />
    );
  } else if (path === '/profile' || path === '/settings' || path === '/ledger') {
    content = (
      <LedgerPage
        view={path === '/settings' ? 'settings' : 'profile'}
        lang={lang}
        user={auth.user}
        onUserUpdated={(user) => setAuth((curr) => ({ ...curr, user }))}
        onAccountDeleted={onAccountDeleted}
        onNavigate={navigate}
      />
    );
  } else {
    content = <DeskPage lang={lang} onNavigate={navigate} />;
  }

  return (
    <AppShell
      lang={lang}
      onLang={setLang}
      path={path}
      onNavigate={navigate}
      user={auth.user}
      onLogout={onLogout}
    >
      {content}
    </AppShell>
  );
}
