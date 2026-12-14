import { useEffect } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

gsap.registerPlugin(ScrollTrigger);

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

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
      lenis.on('scroll', ScrollTrigger.update);
      const tick = (time) => lenis.raf(time * 1000); // ticker saniye verir, Lenis ms ister
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);

      return () => {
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
