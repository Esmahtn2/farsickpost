import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import VerseBlock from './VerseBlock.jsx';
import MuseumLabel from './MuseumLabel.jsx';
import GrainOverlay from './GrainOverlay.jsx';
import PostcardForm from './PostcardForm.jsx';
import { hideLines, writeLines } from './inkReveal.js';
import {
  frameOf,
  MOBILE_QUERY,
  PAINTINGS,
  REDUCED_MOTION_QUERY,
  srcSetOf,
} from '../content/paintings.js';
import { stageStore } from '../stage/stageStore.js';
import { TIMING as HANDS_TIMING } from './HandsScene.jsx';
import '../styles/invitation.css';

gsap.registerPlugin(useGSAP, ScrollTrigger);

/* ------------------------------------------------------------------ *
 * ELLE AYAR
 * CARD_ORIGIN: tablodaki kartpostalın yeri, TABLONUN kendi yüzdesiyle.
 *   x, y  : kartın merkezi
 *   width : kartın genişliği (tablo genişliğinin yüzdesi)
 *   rotate: kartın açısı
 * Form önce burada, aynı boyut ve açıyla belirir; sonra ortaya gelir.
 * ------------------------------------------------------------------ */
export const CARD_ORIGIN = { x: '64.5%', y: '83.1%', width: '15.6%', rotate: '-6.2deg' };

// Geri çekilme: tablo yakından başlar (yalnızca gök ve deniz), sonra pencere
// kasası ve pervaz ortaya çıkar. origin: ölçeğin merkezi, ekranın [x, y] oranı.
export const ZOOM = { from: 1.7, to: 1, origin: [0.5, 0.3] };

/* Zamanlama: bölümün kaydırma ilerlemesi cinsinden (0 = baş, 1 = son). */
export const TIMING = {
  reveal: { start: 0, end: 0.12 }, // eller tablosunun üstüne boya ile açılır (yedekte opaklık)
  pullBack: { start: 0.12, end: 0.55 }, // ölçek ZOOM.from → ZOOM.to
  verse: { start: 0.15, end: 0.5 }, // 6. dörtlük satır satır gelir
  verseOut: { start: 0.5, end: 0.58 }, // dörtlük ve etiket solar
  card: { start: 0.6, end: 0.85 }, // kart tablodan kalkar, ortaya gelir
  formReady: 0.8, // bu ilerlemeden sonra form kullanılabilir
  dim: 0.2, // kart ortadayken tablonun kararma oranı
  lineIn: 0.05, // tek satırın belirme süresi
};

const PAINTING = PAINTINGS.invitation;
const PREVIOUS = PAINTINGS.handsB; // önceki sahnenin son karesi
const percent = (value) => parseFloat(value) / 100;
const isMobile = () => window.matchMedia(MOBILE_QUERY).matches;
const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia(REDUCED_MOTION_QUERY).matches;

/**
 * Son sahne: pencere ve kartpostal. Kart, bekleme listesi formuna dönüşür.
 * Bölüm, eller sahnesinin son ekranıyla üst üste biner; tablo onun üstüne açılır.
 * mode 'gl'  : tabloyu PaintingStage (WebGL) boya ile açar.
 * mode 'img' : yedek düzen, tablo <img> olarak burada çizilir, geçiş opaklıktır;
 *              altında eller tablosunun son karesi durur.
 */
export default function InvitationScene({ verse, label, lang, mode }) {
  const gl = mode === 'gl';
  const sectionRef = useRef(null);
  // Kart ortaya gelmeden form kullanılamaz. Azaltılmış harekette hep açıktır.
  const [ready, setReady] = useState(prefersReducedMotion);

  // Yedek düzen: tablonun sahnedeki dikdörtgeni (WebGL ile aynı frameOf hesabı).
  useEffect(() => {
    const section = sectionRef.current;
    const view = section.querySelector('.invitation__view');
    const frame = section.querySelector('.invitation__frame');
    if (!frame) return undefined;

    const place = () => {
      const sw = view.clientWidth;
      const sh = view.clientHeight;
      const rect = frameOf(PAINTING, sw, sh, isMobile());
      frame.style.left = `${rect.x}px`;
      frame.style.top = `${rect.y}px`;
      frame.style.width = `${rect.width}px`;
      frame.style.height = `${rect.height}px`;
      frame.style.transformOrigin = `${sw * ZOOM.origin[0] - rect.x}px ${sh * ZOOM.origin[1] - rect.y}px`;

      // Eller tablosunun son karesi: o sahnedeki yeri ve son ölçeğiyle.
      const before = section.querySelector('.invitation__before');
      if (!before) return;
      const last = frameOf(PREVIOUS, sw, sh, isMobile());
      before.style.left = `${last.x}px`;
      before.style.top = `${last.y}px`;
      before.style.width = `${last.width}px`;
      before.style.height = `${last.height}px`;
      before.style.transformOrigin = `${sw / 2 - last.x}px ${sh / 2 - last.y}px`;
      before.style.transform = `scale(${HANDS_TIMING.zoom.to})`;
    };

    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [gl]);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      // Azaltılmış hareket tercihinde hiçbir şey kurulmaz: CSS sahneyi düz akıtır.
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const section = sectionRef.current;
        const stage = section.querySelector('.invitation__stage');
        const view = section.querySelector('.invitation__view');
        const painting = section.querySelector('.invitation__painting'); // yalnızca yedekte
        const frame = section.querySelector('.invitation__frame');
        const dim = section.querySelector('.invitation__dim');
        const block = section.querySelector('[data-verse="6"]');
        const lines = gsap.utils.toArray(block.querySelectorAll('.verse__line'));
        const labelEl = section.querySelector('.museum-label');
        const card = section.querySelector('.invitation__card');

        setReady(false);

        /*
         * Bölüm, eller sahnesinin son ekranıyla üst üste biner. Sabitlenene
         * kadar sahne gizli kalır ki alttan yukarı kayarken görünmesin.
         * Sabitlenince tuval "eller → davet" çiftine geçer; geçiş 0'da iken
         * ekranda yine eller tablosu olduğu için değişim görünmez.
         */
        const setActive = (next) => {
          gsap.set(stage, { autoAlpha: next ? 1 : 0 });
          if (gl) stageStore.finale = next;
        };

        let formReady = false;
        const sync = (self) => {
          setActive(self.isActive || self.progress > 0);
          const next = self.progress >= TIMING.formReady;
          if (next !== formReady) {
            formReady = next;
            setReady(next);
          }
        };

        // Başlangıç durumu açıkça verilir: sırası gelmemiş öğeler gizli başlar.
        gsap.set(block, { autoAlpha: 0 });
        hideLines(lines);
        gsap.set(labelEl, { autoAlpha: 0 });
        gsap.set(dim, { autoAlpha: 0 });
        gsap.set(card, { xPercent: -50, yPercent: -50, autoAlpha: 0 });

        const tl = gsap.timeline({
          defaults: { ease: 'none' },
          scrollTrigger: {
            trigger: section,
            start: 'top top',
            end: 'bottom bottom',
            scrub: true,
            invalidateOnRefresh: true,
            onUpdate: sync,
            onToggle: sync,
            onRefresh: sync,
          },
        });

        // Çizelgenin süresi tam 1 olsun ki konumlar kaydırma ilerlemesiyle
        // birebir örtüşsün (son animasyon 0.85'te bitiyor).
        tl.to({}, { duration: 1 }, 0);

        const revealDuration = TIMING.reveal.end - TIMING.reveal.start;
        const pullDuration = TIMING.pullBack.end - TIMING.pullBack.start;

        if (gl) {
          stageStore.originD = ZOOM.origin;
          stageStore.scaleD = ZOOM.from;
          tl.fromTo(
            stageStore,
            { transition4: 0 },
            { transition4: 1, duration: revealDuration },
            TIMING.reveal.start,
          );
          tl.fromTo(
            stageStore,
            { scaleD: ZOOM.from },
            { scaleD: ZOOM.to, duration: pullDuration, ease: 'power1.inOut' },
            TIMING.pullBack.start,
          );
        } else {
          gsap.set(painting, { autoAlpha: 0 });
          gsap.set(frame, { scale: ZOOM.from });
          tl.to(painting, { autoAlpha: 1, duration: revealDuration }, TIMING.reveal.start);
          tl.fromTo(
            frame,
            { scale: ZOOM.from },
            { scale: ZOOM.to, duration: pullDuration, ease: 'power1.inOut' },
            TIMING.pullBack.start,
          );
        }

        // Etiket, tablo açılır açılmaz belirir; dörtlükle birlikte solar.
        tl.to(labelEl, { autoAlpha: 1, duration: TIMING.lineIn }, TIMING.reveal.end);

        // 6. dörtlük: satırlar aralığa eşit yayılır.
        tl.set(block, { autoAlpha: 1 }, TIMING.verse.start);
        const lastStart = TIMING.verse.end - TIMING.lineIn;
        lines.forEach((line, i) => {
          const k = lines.length > 1 ? i / (lines.length - 1) : 0;
          writeLines(
            tl,
            line,
            { duration: TIMING.lineIn },
            TIMING.verse.start + (lastStart - TIMING.verse.start) * k,
          );
        });
        tl.to(
          [block, labelEl],
          { autoAlpha: 0, duration: TIMING.verseOut.end - TIMING.verseOut.start },
          TIMING.verseOut.start,
        );

        // Kart: tablodaki kartpostalın üstünde, aynı boyut ve açıyla belirir;
        // sonra ekranın ortasına taşınır, büyür ve düzleşir.
        const cardDuration = TIMING.card.end - TIMING.card.start;
        const origin = () => {
          const sw = view.clientWidth;
          const sh = view.clientHeight;
          const rect = frameOf(PAINTING, sw, sh, isMobile());
          // Ölçek merkezi sahnenin ortası değilse ZOOM.to için düzeltme gerekir;
          // ZOOM.to = 1 olduğunda tablo tam frameOf dikdörtgenindedir.
          const px = rect.x + percent(CARD_ORIGIN.x) * rect.width;
          const py = rect.y + percent(CARD_ORIGIN.y) * rect.height;
          const zx = sw * ZOOM.origin[0];
          const zy = sh * ZOOM.origin[1];
          return {
            x: zx + (px - zx) * ZOOM.to - sw / 2,
            y: zy + (py - zy) * ZOOM.to - sh / 2,
            scale: (percent(CARD_ORIGIN.width) * rect.width * ZOOM.to) / card.offsetWidth,
          };
        };
        tl.fromTo(
          card,
          {
            x: () => origin().x,
            y: () => origin().y,
            scale: () => origin().scale,
            rotation: parseFloat(CARD_ORIGIN.rotate),
          },
          { x: 0, y: 0, scale: 1, rotation: 0, duration: cardDuration, ease: 'power2.inOut' },
          TIMING.card.start,
        );
        tl.to(card, { autoAlpha: 1, duration: cardDuration * 0.18 }, TIMING.card.start);
        tl.to(dim, { autoAlpha: TIMING.dim, duration: cardDuration }, TIMING.card.start);

        return () => {
          Object.assign(stageStore, { finale: false, transition4: 0, scaleD: 1 });
          setReady(true);
        };
      });

      return () => mm.revert();
    },
    { scope: sectionRef, dependencies: [gl], revertOnUpdate: true },
  );

  return (
    <section className="invitation" ref={sectionRef}>
      {/* "Katıl" bağlantısının hedefi: formun kullanılabilir olduğu kaydırma konumu */}
      <span className="invitation__anchor" id="join" aria-hidden="true" />

      <div className="invitation__stage">
        <div className="invitation__view">
          {!gl && (
            /* Eller tablosunun son karesi: opaklık geçişinin altındaki durağan zemin */
            <div className="invitation__backdrop" aria-hidden="true">
              <img
                className="invitation__before"
                src={PREVIOUS.src}
                srcSet={srcSetOf(PREVIOUS)}
                sizes={PREVIOUS.sizes}
                width={PREVIOUS.width}
                height={PREVIOUS.height}
                alt=""
                decoding="async"
                loading="lazy"
              />
            </div>
          )}

          {!gl && (
            <div className="invitation__painting">
              <div className="invitation__frame">
                <img
                  className="invitation__img"
                  src={PAINTING.src}
                  srcSet={srcSetOf(PAINTING)}
                  sizes={PAINTING.sizes}
                  width={PAINTING.width}
                  height={PAINTING.height}
                  alt=""
                  decoding="async"
                  loading="lazy"
                />
              </div>
            </div>
          )}

          <VerseBlock id="6" side="window" lines={verse} />
          <MuseumLabel text={label} side="left" />
          <div className="invitation__dim" aria-hidden="true" />
          {!gl && <GrainOverlay />}
        </div>

        <div className="invitation__card" inert={!ready}>
          <PostcardForm lang={lang} disabled={!ready} />
        </div>
      </div>
    </section>
  );
}
