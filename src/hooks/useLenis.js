import { useEffect } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

gsap.registerPlugin(ScrollTrigger);

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

let activeLenis = null;

/**
 * Sayfayı verilen dikey konuma (px) kaydırır. Lenis etkinse onun akıcı
 * kaydırmasını, değilse tarayıcının yerel kaydırmasını kullanır.
 */
export function scrollToY(y, { immediate = false } = {}) {
  const target = Math.max(0, y);
  if (activeLenis) {
    activeLenis.scrollTo(target, immediate ? { immediate: true } : { duration: 1.1 });
    return;
  }
  const reduced = window.matchMedia(REDUCED_MOTION).matches;
  window.scrollTo({ top: target, behavior: immediate || reduced ? 'auto' : 'smooth' });
}

/**
 * Lenis yumuşak kaydırmasını kurar ve ScrollTrigger ile senkron tutar.
 * Lenis kendi rAF döngüsünü çalıştırmaz; GSAP'in ticker'ı sürer, böylece
 * kaydırma konumu ve scrub animasyonları aynı karede güncellenir.
 * Azaltılmış hareket tercihinde hiç kurulmaz (yerel kaydırma kalır).
 */
export function useLenis() {
  useEffect(() => {
    const query = window.matchMedia(REDUCED_MOTION);
    let teardown = null;

    function start() {
      const lenis = new Lenis({ autoRaf: false, anchors: true });
      activeLenis = lenis;
      lenis.on('scroll', ScrollTrigger.update);
      const tick = (time) => lenis.raf(time * 1000); // ticker saniye verir, Lenis ms ister
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);

      return () => {
        if (activeLenis === lenis) activeLenis = null;
        gsap.ticker.remove(tick);
        gsap.ticker.lagSmoothing(500, 33); // GSAP varsayılanına dön
        lenis.destroy();
      };
    }

    function sync() {
      if (query.matches) {
        teardown?.();
        teardown = null;
      } else if (!teardown) {
        teardown = start();
      }
    }

    sync();
    query.addEventListener('change', sync);
    return () => {
      query.removeEventListener('change', sync);
      teardown?.();
    };
  }, []);
}
