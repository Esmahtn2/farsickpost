import { useEffect, useState } from 'react';
import DescentScene from './components/DescentScene.jsx';
import EarthScene from './components/EarthScene.jsx';
import HandsScene from './components/HandsScene.jsx';
import InvitationScene from './components/InvitationScene.jsx';
import FlowBar from './components/FlowBar.jsx';
import JoinButton from './components/JoinButton.jsx';
import PaintingStage from './components/PaintingStage.jsx';
import GrainOverlay from './components/GrainOverlay.jsx';
import { useLenis } from './hooks/useLenis.js';
import { ui, verses } from './content/verses.js';
import { useStageMode } from './stage/stageStore.js';

const LANG_KEY = 'sentbyiris.lang';
const LANGS = ['tr', 'en'];

function initialLang() {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (LANGS.includes(saved)) return saved;
  } catch {
    /* localStorage kapalı olabilir */
  }
  return 'tr';
}

export default function App() {
  const [lang, setLang] = useState(initialLang);
  const t = ui[lang];

  useLenis();

  // 'gl': tabloları tek WebGL tuvali çizer. 'img': yedek <img> düzeni.
  const [stageMode, failStage] = useStageMode();

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      /* yok say */
    }
  }, [lang]);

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
        <JoinButton label={t.join} />
      </header>

      <FlowBar label={t.flowLabel} steps={t.flowSteps} />

      <main>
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
      </main>
    </>
  );
}
