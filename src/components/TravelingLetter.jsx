import { forwardRef } from 'react';
import gsap from 'gsap';

const LETTER_SRC = '/assets/letter.png';

/**
 * Mühürlü zarf. Yalnızca görseli ve gölgesini çizer; konumu sahne verir:
 *   - durağan yer:  --letter-x / --letter-y (sahnenin sol üstüne göre px)
 *   - genişlik:     --letter-width (masaüstü) / --letter-width-mobile
 * Uçuşu aşağıdaki letterFlight() sürer. Başka sahnelerde de aynı ikili kullanılır.
 */
const TravelingLetter = forwardRef(function TravelingLetter({ width, mobileWidth }, ref) {
  return (
    <div
      className="letter"
      ref={ref}
      style={{ '--letter-width': width, '--letter-width-mobile': mobileWidth ?? width }}
      aria-hidden="true"
    >
      <img className="letter__img" src={LETTER_SRC} width="640" height="386" alt="" />
    </div>
  );
});

export default TravelingLetter;

/** Kübik Bezier üzerindeki nokta. */
function bezier(t, p0, p1, p2, p3) {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}

/**
 * Zarfı eğri bir yol boyunca uçuran, kaydırmaya bağlanabilir tween üretir.
 *
 * @param {Element} el       TravelingLetter'ın kök düğümü
 * @param {() => {c1:{x,y}, c2:{x,y}, to:{x,y}}} getPath
 *        Durağan yere göre px cinsinden yol: iki kontrol noktası ve bitiş.
 *        Her yenilemede (resize) yeniden çağrılır.
 * @param {object} options   duration, ease, tilt (derece), fadeIn / grow (0-1 arası yol payı)
 * @returns {{ tween: gsap.core.Tween, refresh: () => void }}
 *          tween'i bir timeline'a ekle; refresh'i ScrollTrigger "refresh" olayına bağla.
 */
export function letterFlight(el, getPath, options = {}) {
  const { duration = 1, ease = 'power1.in', tilt = 9, fadeIn = 0.12, grow = 0.3, fromScale = 0.7 } = options;
  const state = { t: 0 };
  let path = getPath();

  const render = () => {
    const t = state.t;
    gsap.set(el, {
      xPercent: -50,
      yPercent: -50,
      x: bezier(t, 0, path.c1.x, path.c2.x, path.to.x),
      y: bezier(t, 0, path.c1.y, path.c2.y, path.to.y),
      // Kalkarken geriye yatar, süzülürken öne eğilir: birkaç derece.
      rotation: -tilt * Math.sin(Math.PI * t) + tilt * 0.8 * t,
      scale: fromScale + (1 - fromScale) * Math.min(1, t / grow),
      autoAlpha: Math.min(1, t / fadeIn),
    });
  };

  render();
  const tween = gsap.fromTo(state, { t: 0 }, { t: 1, duration, ease, onUpdate: render });

  return {
    tween,
    refresh: () => {
      path = getPath();
      render();
    },
  };
}
