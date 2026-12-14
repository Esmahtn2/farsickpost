import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import VerseBlock from './VerseBlock.jsx';
import MuseumLabel from './MuseumLabel.jsx';
import GrainOverlay from './GrainOverlay.jsx';
import { hideLines, writeLines } from './inkReveal.js';
import { frameOf, MOBILE_QUERY, PAINTINGS, srcSetOf } from '../content/paintings.js';
import { stageStore } from '../stage/stageStore.js';
import { TIMING as EARTH_TIMING } from './EarthScene.jsx';

gsap.registerPlugin(useGSAP, ScrollTrigger);

/* ------------------------------------------------------------------ *
 * ELLE AYAR
 * Rotanın iki ucu, TABLONUN kendi yüzdesiyle (ekranın değil): tablo ekrana
 * nasıl yerleşirse yerleşsin çizgi ellerin üstünde kalır.
 * ------------------------------------------------------------------ */
export const HAND_RIGHT = { x: '83%', y: '70.5%' }; // rotanın başladığı yer (tablo yüzdesi)
export const HAND_LEFT = { x: '13.5%', y: '80%' }; // rotanın bittiği yer
export const ROUTE_LIFT = 46; // kavisin kontrol noktaları uçların ne kadar üstünde (tablo yüksekliğinin %'si)

/* Zamanlama: bölümün kaydırma ilerlemesi cinsinden (0 = baş, 1 = son). */
export const TIMING = {
  reveal: { start: 0, end: 0.1 }, // tablo boya ile açılır (yedek düzende opaklık)
  lines: { start: 0.15, end: 0.55 }, // ilk üç satır bu aralıkta sırayla gelir
  route: { start: 0.2, end: 0.75 }, // kesik çizgi sağ elden sol ele çizilir
  swap: { start: 0.7, end: 0.8 }, // mektup el değiştirir (A hâli → B hâli)
  lastLine: 0.8, // son satırın belirdiği an
  out: { start: 0.95, end: 1 }, // dörtlük ve etiket solar
  zoom: { from: 1, to: 1.04 }, // sahne boyunca yavaş yaklaşma
  lineIn: 0.06, // tek satırın belirme süresi
  swapSeconds: 0.6, // yedek düzende A → B geçişinin süresi (saniye, kaydırmaya bağlı değil)
};

const PAINTING_A = PAINTINGS.handsA;
const PAINTING_B = PAINTINGS.handsB;
const EARTH_PAINTING = PAINTINGS.earth;

// SVG, tablonun koordinatlarıyla çizilir: x = genişliğin yüzdesi,
// y = yüksekliğin yüzdesi × (yükseklik / genişlik). Böylece daire daire kalır.
const VIEW_WIDTH = 100;
const VIEW_HEIGHT = (100 * PAINTING_A.height) / PAINTING_A.width; // 56.25
const MASK_ID = 'hands-route-mask';
const GLOW_ID = 'hands-speck-glow';

const isMobile = () => window.matchMedia(MOBILE_QUERY).matches;

/** Sağ elden sol ele, gökkuşağının altından geçen yukarı kavisli yol. */
function routePath() {
  const toY = (percent) => (percent * VIEW_HEIGHT) / 100;
  const from = { x: parseFloat(HAND_RIGHT.x), y: parseFloat(HAND_RIGHT.y) };
  const to = { x: parseFloat(HAND_LEFT.x), y: parseFloat(HAND_LEFT.y) };
  const controlY = Math.min(from.y, to.y) - ROUTE_LIFT;
  const at = (k) => from.x + (to.x - from.x) * k;
  const n = (value) => Number(value.toFixed(3));
  return (
    `M ${n(from.x)} ${n(toY(from.y))} ` +
    `C ${n(at(0.22))} ${n(toY(controlY))}, ${n(at(0.74))} ${n(toY(controlY))}, ${n(to.x)} ${n(toY(to.y))}`
  );
}

const ROUTE_D = routePath();

/**
 * mode 'gl'  : tabloyu PaintingStage (WebGL) çizer ve boya ile açar; bu
 *              bileşen geçiş ve ölçek değerlerini stageStore'a bildirir.
 * mode 'img' : yedek düzen, tablonun iki hâli <img> olarak burada çizilir.
 * Rota ve kâğıt beneği her iki düzende de DOM'dadır (SVG).
 */
export default function HandsScene({ verse, label, mode }) {
  const gl = mode === 'gl';
  const sectionRef = useRef(null);

  // Tablonun sahnedeki dikdörtgeni: animasyon olsun olmasın hesaplanır
  // (yerleşim işi). WebGL tuvali de aynı frameOf() sonucunu kullanır.
  useEffect(() => {
    const section = sectionRef.current;
    const stage = section.querySelector('.hands__stage');
    const frame = section.querySelector('.hands__frame');

    const place = () => {
      const sw = stage.clientWidth;
      const sh = stage.clientHeight;
      const rect = frameOf(PAINTING_A, sw, sh, isMobile());
      frame.style.left = `${rect.x}px`;
      frame.style.top = `${rect.y}px`;
      frame.style.width = `${rect.width}px`;
      frame.style.height = `${rect.height}px`;
      // Yakınlaşma sahnenin ortasından yapılır (tuvaldekiyle aynı merkez).
      frame.style.transformOrigin = `${sw / 2 - rect.x}px ${sh / 2 - rect.y}px`;
    };

    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, []);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      // Azaltılmış hareket tercihinde hiçbir şey kurulmaz: CSS sahneyi düz akıtır.
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const section = sectionRef.current;
        const stage = section.querySelector('.hands__stage');
        const painting = section.querySelector('.hands__painting');
        const frame = section.querySelector('.hands__frame');
        const imgB = section.querySelector('.hands__img--b'); // yalnızca yedek düzende var
        const route = section.querySelector('.route');
        const maskPath = section.querySelector('.route__mask');
        const guide = section.querySelector('.route__line');
        const speck = section.querySelector('.route__speck');
        const block = section.querySelector('[data-verse="4"]');
        const lines = gsap.utils.toArray(block.querySelectorAll('.verse__line'));
        const leadLines = lines.slice(0, -1);
        const lastLine = lines[lines.length - 1];
        const labelEl = section.querySelector('.museum-label');

        // Yedek düzen: A → B geçişi kaydırmaya bağlı değildir; eşik aşılınca
        // kısa bir opaklık geçişi oynar, geri kaydırınca tersine döner.
        const swapAt = (TIMING.swap.start + TIMING.swap.end) / 2;
        let swapped = false;
        const syncSwap = (self) => {
          if (gl || !imgB) return;
          const next = self.progress >= swapAt;
          if (next === swapped) return;
          swapped = next;
          gsap.to(imgB, {
            autoAlpha: next ? 1 : 0,
            duration: TIMING.swapSeconds,
            ease: 'power1.inOut',
            overwrite: true,
          });
        };

        // Bölüm, önceki sahnenin son ekranıyla üst üste biner. Sabitlenene
        // kadar sahne gizli kalır ki alttan yukarı kayarken görünmesin.
        const syncVisibility = (self) => {
          gsap.set(stage, { autoAlpha: self.isActive || self.progress > 0 ? 1 : 0 });
          syncSwap(self);
        };

        // Başlangıç durumu açıkça verilir: sırası gelmemiş öğeler gizli başlar.
        gsap.set(block, { autoAlpha: 0 });
        hideLines(lines);
        gsap.set(labelEl, { autoAlpha: 0 });
        gsap.set(route, { autoAlpha: 1 });
        if (imgB) gsap.set(imgB, { autoAlpha: 0 });

        const tl = gsap.timeline({
          defaults: { ease: 'none' },
          scrollTrigger: {
            trigger: section,
            start: 'top top',
            end: 'bottom bottom',
            scrub: true,
            invalidateOnRefresh: true,
            onUpdate: syncVisibility,
            onToggle: syncVisibility,
            onRefresh: syncVisibility,
          },
        });

        const revealDuration = TIMING.reveal.end - TIMING.reveal.start;
        const swapDuration = TIMING.swap.end - TIMING.swap.start;

        // Yakınlaşma: DOM katmanı (rota, yedek görseller) her düzende ölçeklenir.
        tl.fromTo(frame, { scale: TIMING.zoom.from }, { scale: TIMING.zoom.to, duration: 1 }, 0);

        if (gl) {
          // WebGL: aynı ölçek ve boya ile açılmalar tuvale bildirilir.
          tl.fromTo(stageStore, { scaleC: TIMING.zoom.from }, { scaleC: TIMING.zoom.to, duration: 1 }, 0);
          tl.fromTo(
            stageStore,
            { transition2: 0 },
            { transition2: 1, duration: revealDuration },
            TIMING.reveal.start,
          );
          tl.fromTo(
            stageStore,
            { transition3: 0 },
            { transition3: 1, duration: swapDuration },
            TIMING.swap.start,
          );
        } else {
          // Yedek: tablo, toprak sahnesinin son karesi üstüne opaklıkla gelir.
          gsap.set(painting, { autoAlpha: 0 });
          tl.to(painting, { autoAlpha: 1, duration: revealDuration }, TIMING.reveal.start);
        }

        // Etiket, tablo açılır açılmaz belirir.
        tl.to(labelEl, { autoAlpha: 1, duration: TIMING.lineIn }, TIMING.reveal.end);

        // İlk üç satır aralığa eşit yayılır; son satır mektup el değiştirince gelir.
        const lineIn = (line, at) =>
          writeLines(tl, line, { duration: TIMING.lineIn }, at);
        tl.set(block, { autoAlpha: 1 }, TIMING.lines.start);
        const lastStart = TIMING.lines.end - TIMING.lineIn;
        leadLines.forEach((line, i) => {
          const k = leadLines.length > 1 ? i / (leadLines.length - 1) : 0;
          lineIn(line, TIMING.lines.start + (lastStart - TIMING.lines.start) * k);
        });
        lineIn(lastLine, TIMING.lastLine);

        // Rota: maske içindeki kalın çizgi açıldıkça kesik çizgi görünür;
        // kâğıt beneği çizginin ucunda gider.
        const length = guide.getTotalLength();
        const progress = { t: 0 };
        const drawRoute = () => {
          const t = progress.t;
          maskPath.setAttribute('stroke-dashoffset', 1 - t);
          const point = guide.getPointAtLength(length * t);
          speck.setAttribute('transform', `translate(${point.x} ${point.y})`);
          speck.setAttribute('opacity', Math.max(0, Math.min(1, t / 0.06)));
        };
        drawRoute();
        tl.fromTo(
          progress,
          { t: 0 },
          { t: 1, duration: TIMING.route.end - TIMING.route.start, onUpdate: drawRoute },
          TIMING.route.start,
        );
        // Mektup el değiştirirken rota ve benek söner.
        tl.to(route, { autoAlpha: 0, duration: swapDuration }, TIMING.swap.start);

        // Sahnenin sonunda dörtlük ve etiket solar.
        tl.to(
          [block, labelEl],
          { autoAlpha: 0, duration: TIMING.out.end - TIMING.out.start },
          TIMING.out.start,
        );

        return () => {
          if (imgB) gsap.killTweensOf(imgB);
          maskPath.setAttribute('stroke-dashoffset', 0);
          speck.setAttribute('opacity', 0);
          Object.assign(stageStore, { scaleC: 1, transition2: 0, transition3: 0 });
        };
      });

      return () => mm.revert();
    },
    { scope: sectionRef, dependencies: [gl], revertOnUpdate: true },
  );

  // Toprak tablosunun yatay odağı (cover kırpması): ayarı paintings.js içinde.
  const earthFocus = () =>
    (isMobile() ? EARTH_PAINTING.FOCUS_X_MOBILE : EARTH_PAINTING.FOCUS_X) ?? 0.5;

  return (
    <section className="hands" ref={sectionRef}>
      <div className="hands__stage">
        {!gl && (
          /* Toprak sahnesinin son karesi: opaklık geçişinin altındaki durağan zemin */
          <img
            className="hands__backdrop"
            src={EARTH_PAINTING.src}
            srcSet={srcSetOf(EARTH_PAINTING)}
            sizes={EARTH_PAINTING.sizes}
            width={EARTH_PAINTING.width}
            height={EARTH_PAINTING.height}
            style={{
              objectPosition: `${earthFocus() * 100}% center`,
              transform: `scale(${EARTH_TIMING.zoom.to})`,
            }}
            alt=""
            aria-hidden="true"
          />
        )}

        <div className="hands__painting">
          <div className="hands__frame">
            {!gl && (
              <>
                <img
                  className="hands__img hands__img--a"
                  src={PAINTING_A.src}
                  srcSet={srcSetOf(PAINTING_A)}
                  sizes={PAINTING_A.sizes}
                  width={PAINTING_A.width}
                  height={PAINTING_A.height}
                  alt=""
                  decoding="async"
                />
                <img
                  className="hands__img hands__img--b"
                  src={PAINTING_B.src}
                  srcSet={srcSetOf(PAINTING_B)}
                  sizes={PAINTING_B.sizes}
                  width={PAINTING_B.width}
                  height={PAINTING_B.height}
                  alt=""
                  decoding="async"
                />
              </>
            )}

            <svg
              className="route"
              viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <mask
                  id={MASK_ID}
                  maskUnits="userSpaceOnUse"
                  x="0"
                  y="0"
                  width={VIEW_WIDTH}
                  height={VIEW_HEIGHT}
                >
                  <path
                    className="route__mask"
                    d={ROUTE_D}
                    pathLength="1"
                    fill="none"
                    stroke="#fff"
                    strokeWidth="4"
                    strokeDasharray="1"
                    strokeDashoffset="0"
                  />
                </mask>
                <radialGradient id={GLOW_ID}>
                  <stop offset="0" stopColor="#f4efe6" stopOpacity="0.55" />
                  <stop offset="1" stopColor="#f4efe6" stopOpacity="0" />
                </radialGradient>
              </defs>
              <path className="route__line" d={ROUTE_D} mask={`url(#${MASK_ID})`} />
              {/* Kâğıt beneği: çizginin ucunda giden küçük, yumuşak nokta */}
              <g className="route__speck" opacity="0">
                <circle className="route__speck-glow" r="1.1" fill={`url(#${GLOW_ID})`} />
                <circle className="route__speck-core" r="0.3" />
              </g>
            </svg>
          </div>
        </div>

        <VerseBlock id="4" side="center" lines={verse} finale />
        <MuseumLabel text={label} />
        <GrainOverlay />
      </div>
    </section>
  );
}
