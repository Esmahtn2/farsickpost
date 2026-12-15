import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import VerseBlock from './VerseBlock.jsx';
import RainbowGlint from './RainbowGlint.jsx';
import GrainOverlay from './GrainOverlay.jsx';
import { hideLines, writeLines } from './inkReveal.js';
import { createFrameSequence } from './frameSequence.js';
import { MOBILE_QUERY, PAINTINGS, srcSetOf } from '../content/paintings.js';
import { stageStore } from '../stage/stageStore.js';

gsap.registerPlugin(useGSAP, ScrollTrigger);

/* ------------------------------------------------------------------ *
 * ZAMANLAMA: hepsi bölümün kaydırma ilerlemesi cinsinden (0 = bölümün
 * başı, 1 = sonu). Sahneyi ayarlamak için yalnızca burayı değiştir.
 * ------------------------------------------------------------------ */
export const TIMING = {
  hero: { start: 0.01, end: 0.06 }, // açılış başlığı bu aralıkta solar
  verse1: { start: 0.07, end: 0.24 }, // 1. dörtlük, solda
  verse2: { start: 0.4, end: 0.65 }, // 2. dörtlük, sağda
  glint: { start: 0.04, end: 0.82 }, // parıltının gökkuşağından inişi
  lineIn: 0.035, // tek satırın yazılma süresi
  lineStagger: 0.03, // satırlar arası gecikme
  verseOut: 0.04, // dörtlüğün solma süresi (pencerenin sonunda biter)
};

// İlk ekrandaki "nefes": ölçek 1.00 → 1.03, tek yön 12 sn, gidip gelir.
// origin: ölçeğin merkezi, tablonun [x, y] oranı (kadının olduğu yer).
const BREATH = { scale: 1.03, seconds: 12, untilProgress: 0.12, origin: [0.74, 0.2] };

/* Film (yalnızca telefonda): İris'ten kumsala inen dikey video, kare dizisi
 * olarak. Kaydırmanın 0-end aralığında oynar, sonra tabloya çözülür ki
 * sonraki sahneye geçiş tablonun son karesinden yapılsın. */
export const FILM = { base: '/assets/seq/descent-m', count: 91, end: 0.9 };

const PAINTING = PAINTINGS.descent;

/**
 * mode 'gl'  : tabloyu PaintingStage (WebGL) çizer; bu bileşen yalnızca
 *              kaydırma ve ölçek değerlerini stageStore'a bildirir.
 * mode 'img' : yedek düzen, tablo <img> olarak burada çizilir.
 */
export default function DescentScene({ verses, hero, mode }) {
  const gl = mode === 'gl';
  const sectionRef = useRef(null);
  const imgRef = useRef(null);
  const [loaded, setLoaded] = useState(false);

  // Önbellekten gelen görselde onLoad kaçabilir.
  useEffect(() => {
    if (imgRef.current?.complete && imgRef.current.naturalWidth > 0) setLoaded(true);
  }, []);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      // Azaltılmış hareket tercihinde hiçbir şey kurulmaz: CSS sahneyi düz akıtır.
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const section = sectionRef.current;
        const stage = section.querySelector('.descent__stage');
        const painting = section.querySelector('.descent__painting');
        const canvas = section.querySelector('.descent__canvas');
        const path = section.querySelector('.glint__path');
        const dot = section.querySelector('.glint__dot');

        const breath = gsap.to(canvas, {
          scale: BREATH.scale,
          duration: BREATH.seconds,
          ease: 'sine.inOut',
          transformOrigin: `${BREATH.origin[0] * 100}% ${BREATH.origin[1] * 100}%`,
          repeat: -1,
          yoyo: true,
        });

        // WebGL: nefes ölçeği her karede tuvale aktarılır (DOM'daki parıltı
        // katmanı da aynı ölçekle büyüdüğü için ikisi hizalı kalır).
        const syncScale = () => {
          stageStore.scaleA = gsap.getProperty(canvas, 'scaleX');
        };
        if (gl) {
          stageStore.originA = BREATH.origin;
          gsap.ticker.add(syncScale);
        }

        // Telefonda film: kareler hazır olunca tablonun üstünü kaplar.
        const film = section.querySelector('.descent__film');
        const filmState = { t: 0 };
        const sequence = window.matchMedia(MOBILE_QUERY).matches
          ? createFrameSequence({
              base: FILM.base,
              count: FILM.count,
              canvas: film,
              onReady: () => {
                section.classList.add('has-film');
                sequence.draw(filmState.t);
              },
            })
          : null;
        sequence?.load();

        let breathAway = false;
        let breathReset = null;

        const tl = gsap.timeline({
          defaults: { ease: 'none' },
          scrollTrigger: {
            trigger: section,
            start: 'top top',
            end: 'bottom bottom',
            scrub: true,
            invalidateOnRefresh: true, // resize'da tablo ölçüleri yeniden okunur
            onUpdate: (self) => {
              // İlk ekrandan çıkınca nefes durur ve ölçek yumuşakça 1.00'e döner;
              // böylece sahnenin son karesi sonraki sahnenin zeminiyle birebir örtüşür.
              const away = self.progress > BREATH.untilProgress;
              if (away === breathAway) return;
              breathAway = away;
              if (away) {
                breath.pause();
                breathReset = gsap.to(breath, { time: 0, duration: 1, ease: 'power1.out' });
              } else {
                breathReset?.kill();
                breath.resume();
              }
            },
          },
        });

        // Kamera: kadından başlar, kumsala iner. Tablo sahneden genişse
        // (mobil) aynı anda sağdan sola da kayar; değilse x farkı 0'dır.
        tl.fromTo(
          painting,
          { x: () => -Math.max(0, painting.offsetWidth - stage.clientWidth), y: 0 },
          { x: 0, y: () => -Math.max(0, painting.offsetHeight - stage.clientHeight), duration: 1 },
          0,
        );

        // WebGL: aynı kamera hareketi, aynı tempo. offsetA eski translateY'nin,
        // panA mobildeki yatay kaymanın yerini alır.
        if (gl) {
          tl.fromTo(stageStore, { offsetA: 0, panA: 1 }, { offsetA: 1, panA: 0, duration: 1 }, 0);
        }

        if (sequence) {
          tl.fromTo(
            filmState,
            { t: 0 },
            { t: 1, duration: FILM.end, onUpdate: () => sequence.draw(filmState.t) },
            0,
          );
          tl.fromTo(film, { autoAlpha: 1 }, { autoAlpha: 0, duration: 1 - FILM.end }, FILM.end);
        }

        // Açılış başlığı ve "kaydır" işareti ilk kaydırmada yukarı çekilip solar.
        tl.to(
          section.querySelectorAll('.hero, .hero__cue'),
          { autoAlpha: 0, y: -24, duration: TIMING.hero.end - TIMING.hero.start },
          TIMING.hero.start,
        );

        // Dörtlükler: satırlar sırayla yazılır, pencere bitmeden blok solar.
        [
          ['1', TIMING.verse1],
          ['2', TIMING.verse2],
        ].forEach(([id, win]) => {
          const block = section.querySelector(`[data-verse="${id}"]`);
          const lines = block.querySelectorAll('.verse__line');
          // Başlangıç durumu açıkça verilir: sırası gelmemiş satırlar da gizli başlar.
          gsap.set(block, { autoAlpha: 0 });
          hideLines(lines);
          tl.to(block, { autoAlpha: 1, duration: TIMING.lineIn }, win.start);
          writeLines(tl, lines, { duration: TIMING.lineIn, stagger: TIMING.lineStagger }, win.start);
          tl.to(block, { autoAlpha: 0, duration: TIMING.verseOut }, win.end - TIMING.verseOut);
        });

        // Parıltı: yol üzerindeki konum kaydırma ilerlemesine bağlı.
        const pathLength = path.getTotalLength();
        const glint = { t: 0 };
        const placeGlint = () => {
          const point = path.getPointAtLength(pathLength * glint.t);
          dot.setAttribute('cx', point.x);
          dot.setAttribute('cy', point.y);
          dot.setAttribute('opacity', Math.max(0, Math.min(1, glint.t / 0.08, (1 - glint.t) / 0.08)));
        };
        placeGlint();
        tl.fromTo(
          glint,
          { t: 0 },
          { t: 1, duration: TIMING.glint.end - TIMING.glint.start, onUpdate: placeGlint },
          TIMING.glint.start,
        );

        return () => {
          gsap.ticker.remove(syncScale);
          sequence?.destroy();
          section.classList.remove('has-film');
          Object.assign(stageStore, { offsetA: 0, panA: 1, scaleA: 1 });
        };
      });

      return () => mm.revert();
    },
    { scope: sectionRef, dependencies: [gl], revertOnUpdate: true },
  );

  return (
    <section className="descent" ref={sectionRef}>
      <div className="descent__stage">
        <div className="descent__painting">
          <div className="descent__canvas">
            {!gl && (
              <img
                ref={imgRef}
                className={loaded ? 'descent__img is-loaded' : 'descent__img'}
                src={PAINTING.src}
                srcSet={srcSetOf(PAINTING)}
                sizes={PAINTING.sizes}
                width={PAINTING.width}
                height={PAINTING.height}
                alt=""
                decoding="async"
                fetchPriority="high"
                onLoad={() => {
                  setLoaded(true);
                  ScrollTrigger.refresh();
                }}
              />
            )}
            <RainbowGlint />
          </div>
        </div>

        <canvas className="descent__film" aria-hidden="true" />

        {/* Açılış: ad, tek cümlelik vaat ve aşağı çağıran işaret */}
        <header className="hero">
          <h1 className="hero__title" lang="en">
            Sent by Iris
          </h1>
          <p className="hero__line">{hero.line}</p>
        </header>
        <p className="hero__cue" aria-hidden="true">
          {hero.cue}
        </p>

        <VerseBlock id="1" side="left" lines={verses[0]} />
        <VerseBlock id="2" side="right" lines={verses[1]} />

        <GrainOverlay />
      </div>
    </section>
  );
}
