import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import VerseBlock from './VerseBlock.jsx';
import GrainOverlay from './GrainOverlay.jsx';
import { hideLines, writeLines } from './inkReveal.js';
import TravelingLetter, { letterFlight } from './TravelingLetter.jsx';
import { MOBILE_QUERY, PAINTINGS, REDUCED_MOTION_QUERY, srcSetOf } from '../content/paintings.js';
import { stageStore } from '../stage/stageStore.js';

gsap.registerPlugin(useGSAP, ScrollTrigger);

/* ------------------------------------------------------------------ *
 * ELLE AYAR
 * LETTER_START: masanın yeri, TABLONUN kendi yüzdesiyle (ekranın değil).
 * Tablo ekrana "cover" ile kırpıldığı için ekrandaki yeri kod hesaplar;
 * böylece zarf her ekran oranında masanın üstünde kalır.
 * ------------------------------------------------------------------ */
export const LETTER_START = { x: '77.2%', y: '60.6%' };
export const LETTER_WIDTH = '3.6vw';
export const LETTER_WIDTH_MOBILE = '12vw';

/* Zamanlama: bölümün kaydırma ilerlemesi cinsinden (0 = baş, 1 = son). */
export const TIMING = {
  reveal: { start: 0.0, end: 0.2 }, // tablo boya ile açılır (yedek düzende opaklık)
  verse: { start: 0.22, end: 0.6 }, // 3. dörtlük görünür
  verseOut: { start: 0.6, end: 0.7 }, // 3. dörtlük solar
  letter: { start: 0.65, end: 1.0 }, // zarf belirir, yükselir, sağdan çıkar
  zoom: { from: 1.0, to: 1.05 }, // sahne boyunca yavaş yaklaşma
  lineIn: 0.045, // tek satırın belirme süresi
  lineStagger: 0.04, // satırlar arası gecikme
};

const PAINTING = PAINTINGS.earth;
const DESCENT_PAINTING = PAINTINGS.descent;

// Tablonun yatay odağı (cover kırpması): ayarı paintings.js içinde.
const focusX = () =>
  window.matchMedia(MOBILE_QUERY).matches ? PAINTING.FOCUS_X_MOBILE : PAINTING.FOCUS_X;

const percent = (value) => parseFloat(value) / 100;

/**
 * Tablodaki bir noktanın (0-1 arası fx, fy) sahnedeki px karşılığı.
 * object-fit: cover ve object-position hesabını, ayrıca o andaki yakınlaşma
 * ölçeğini (sahnenin ortasından) hesaba katar.
 */
function paintingPointOnStage(stage, fx, fy, zoom = 1) {
  const sw = stage.clientWidth;
  const sh = stage.clientHeight;
  const cover = Math.max(sw / PAINTING.width, sh / PAINTING.height);
  const iw = PAINTING.width * cover;
  const ih = PAINTING.height * cover;
  const x = (sw - iw) * focusX() + fx * iw;
  const y = (sh - ih) * 0.5 + fy * ih;
  return {
    x: sw / 2 + (x - sw / 2) * zoom,
    y: sh / 2 + (y - sh / 2) * zoom,
    stageWidth: sw,
    stageHeight: sh,
  };
}

/**
 * mode 'gl'  : tabloyu PaintingStage (WebGL) çizer ve boya ile açar; bu
 *              bileşen geçiş ve ölçek değerlerini stageStore'a bildirir.
 * mode 'img' : yedek düzen, tablo <img> olarak burada çizilir, geçiş opaklıktır.
 */
export default function EarthScene({ verse, mode }) {
  const gl = mode === 'gl';
  const sectionRef = useRef(null);
  const letterRef = useRef(null);

  // Zarfın durağan yeri: animasyon olsun olmasın hesaplanır (yerleşim işi).
  useEffect(() => {
    const section = sectionRef.current;
    const stage = section.querySelector('.earth__stage');
    const zoomAtLetter =
      TIMING.zoom.from + (TIMING.zoom.to - TIMING.zoom.from) * TIMING.letter.start;

    const place = () => {
      const reduced = window.matchMedia(REDUCED_MOTION_QUERY).matches;
      const point = paintingPointOnStage(
        stage,
        percent(LETTER_START.x),
        percent(LETTER_START.y),
        reduced ? 1 : zoomAtLetter,
      );
      stage.style.setProperty('--letter-x', `${point.x}px`);
      stage.style.setProperty('--letter-y', `${point.y}px`);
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
        const stage = section.querySelector('.earth__stage');
        const painting = section.querySelector('.earth__painting'); // yalnızca yedek düzende var
        const img = section.querySelector('.earth__img');
        const shade = section.querySelector('.earth__shade');
        const block = section.querySelector('[data-verse="3"]');
        const lines = block.querySelectorAll('.verse__line');
        const letter = letterRef.current;

        // Bölüm, önceki sahnenin son ekranıyla üst üste biner. Sabitlenene
        // kadar sahne gizli kalır ki alttan yukarı kayarken görünmesin.
        const syncVisibility = (self) =>
          gsap.set(stage, { autoAlpha: self.isActive || self.progress > 0 ? 1 : 0 });

        gsap.set(shade, { autoAlpha: 0 });
        gsap.set(block, { autoAlpha: 0 });
        hideLines(lines);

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

        if (gl) {
          // WebGL: yaklaşma ve boya ile açılma tuvale bildirilir.
          tl.fromTo(stageStore, { scaleB: TIMING.zoom.from }, { scaleB: TIMING.zoom.to, duration: 1 }, 0);
          tl.fromTo(
            stageStore,
            { transition: 0 },
            { transition: 1, duration: revealDuration },
            TIMING.reveal.start,
          );
        } else {
          // Yedek: tablo önceki sahnenin son karesi üstüne opaklıkla gelir.
          gsap.set(painting, { autoAlpha: 0 });
          tl.fromTo(img, { scale: TIMING.zoom.from }, { scale: TIMING.zoom.to, duration: 1 }, 0);
          tl.to(painting, { autoAlpha: 1, duration: revealDuration }, TIMING.reveal.start);
        }

        // Sol üstteki okunurluk gölgesi tabloyla birlikte belirir.
        tl.to(shade, { autoAlpha: 1, duration: revealDuration }, TIMING.reveal.start);

        // 3. dörtlük: satırlar sırayla gelir, sonra blok solar.
        tl.to(block, { autoAlpha: 1, duration: TIMING.lineIn }, TIMING.verse.start);
        writeLines(tl, lines, { duration: TIMING.lineIn, stagger: TIMING.lineStagger }, TIMING.verse.start);
        tl.to(
          block,
          { autoAlpha: 0, duration: TIMING.verseOut.end - TIMING.verseOut.start },
          TIMING.verseOut.start,
        );
        // Gölge de dörtlükle birlikte söner: WebGL düzeninde bu sahne, sonraki
        // sahnenin altında yukarı kayar; görünür bir degrade tablonun üstünde kayardı.
        tl.to(
          shade,
          { autoAlpha: 0, duration: TIMING.verseOut.end - TIMING.verseOut.start },
          TIMING.verseOut.start,
        );

        // Mektup: masadan kalkar, hafif bir S çizerek sağ kenardan çıkar.
        const flight = letterFlight(
          letter,
          () => {
            const sw = stage.clientWidth;
            const sh = stage.clientHeight;
            const startX = parseFloat(getComputedStyle(stage).getPropertyValue('--letter-x')) || 0;
            const distance = sw - startX + letter.offsetWidth; // tamamen ekran dışına
            return {
              c1: { x: distance * 0.04, y: -sh * 0.24 }, // önce yukarı
              c2: { x: distance * 0.55, y: sh * 0.05 }, // hafif alçalır
              to: { x: distance, y: -sh * 0.13 }, // yükselerek çıkar
            };
          },
          { duration: TIMING.letter.end - TIMING.letter.start },
        );
        tl.add(flight.tween, TIMING.letter.start);
        ScrollTrigger.addEventListener('refresh', flight.refresh);

        return () => {
          ScrollTrigger.removeEventListener('refresh', flight.refresh);
          Object.assign(stageStore, { scaleB: 1, transition: 0 });
        };
      });

      return () => mm.revert();
    },
    { scope: sectionRef, dependencies: [gl], revertOnUpdate: true },
  );

  return (
    <section className="earth" ref={sectionRef}>
      <div className="earth__stage">
        {!gl && (
          <>
            {/* Önceki sahnenin son karesi: opaklık geçişinin altındaki durağan zemin */}
            <img
              className="earth__backdrop"
              src={DESCENT_PAINTING.src}
              srcSet={srcSetOf(DESCENT_PAINTING)}
              sizes={DESCENT_PAINTING.sizes}
              width={DESCENT_PAINTING.width}
              height={DESCENT_PAINTING.height}
              alt=""
              aria-hidden="true"
            />
            <div className="earth__painting">
              <img
                className="earth__img"
                src={PAINTING.src}
                srcSet={srcSetOf(PAINTING)}
                sizes={PAINTING.sizes}
                width={PAINTING.width}
                height={PAINTING.height}
                style={{ objectPosition: `${focusX() * 100}% center` }}
                alt=""
                decoding="async"
              />
            </div>
          </>
        )}

        <div className="earth__shade" aria-hidden="true" />

        <VerseBlock id="3" side="top-left" lines={verse} />
        <TravelingLetter ref={letterRef} width={LETTER_WIDTH} mobileWidth={LETTER_WIDTH_MOBILE} />
        <GrainOverlay />
      </div>
    </section>
  );
}
