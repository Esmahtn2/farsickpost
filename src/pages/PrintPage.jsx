import { useEffect, useRef, useState } from 'react';
import { appCopy } from '../content/appCopy.js';
import '../styles/room.css';
import '../styles/print.css';

const MM = 96 / 25.4; // CSS pikselinde 1 mm
const SHEET_W = { backs: 297 * MM, labels: 210 * MM };
const LABELS = 24;

/** Ekrandaki önizleme: A4 yaprak sütuna sığana kadar küçülür (yazdırırken gerçek boyut). */
function useFit(ref, width) {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => {
      setScale(Math.min(1, entry.contentRect.width / width));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, width]);
  return scale;
}

function PostcardBack({ t }) {
  return (
    <div className="pc-back">
      <div className="pc-back__left">
        <p className="pc-back__code">
          <span>{t.codeLine}</span> <span className="pc-back__iris">IRIS-</span>
          <span className="pc-back__blank" aria-hidden="true" />
        </p>
        <p className="pc-back__mark">{t.mark}</p>
      </div>
      <span className="pc-back__divider" aria-hidden="true" />
      <div className="pc-back__right">
        <div className="pc-back__stamp">
          <span>{t.stampBox}</span>
        </div>
        <div className="pc-back__lines" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
          <span />
        </div>
      </div>
    </div>
  );
}

/**
 * Kart arkası şablonu (herkese açık). Ekranda kısa yönerge ve Yazdır düğmesi;
 * yazdırırken yalnızca iki A4 yaprak çıkar: dört A6 kart arkası (yatay A4) ve
 * 24 kod etiketi (dikey A4, 3 sütun).
 */
export default function PrintPage({ lang }) {
  const t = appCopy[lang].print;
  const backsRef = useRef(null);
  const labelsRef = useRef(null);
  const backsScale = useFit(backsRef, SHEET_W.backs);
  const labelsScale = useFit(labelsRef, SHEET_W.labels);

  return (
    <section className="ink-room print-room">
      <div className="ink-room__inner print-inner">
        <header className="print-intro">
          <h1 className="ink-room__title">{t.title}</h1>
          <p className="ink-room__lead">{t.lead}</p>
          <ol className="print-intro__steps">
            {t.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <button type="button" className="iris-btn" onClick={() => window.print()}>
            {t.printBtn}
          </button>
        </header>

        <h2 className="print-caption">{t.sheetBacks}</h2>
        <div className="print-frame" ref={backsRef}>
          <div className="print-sheet print-sheet--backs" style={{ zoom: backsScale }}>
            <PostcardBack t={t} />
            <PostcardBack t={t} />
            <PostcardBack t={t} />
            <PostcardBack t={t} />
          </div>
        </div>

        <h2 className="print-caption">{t.sheetLabels}</h2>
        <div className="print-frame print-frame--labels" ref={labelsRef}>
          <div className="print-sheet print-sheet--labels" style={{ zoom: labelsScale }}>
            {Array.from({ length: LABELS }, (_, i) => (
              <div className="code-label" key={i}>
                <p className="code-label__title">{t.labelTitle}</p>
                <p className="code-label__line">
                  <span className="code-label__iris">IRIS-</span>
                  <span className="code-label__blank" aria-hidden="true" />
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
