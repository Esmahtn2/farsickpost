import { useCallback, useEffect, useState } from 'react';
import { REDUCED_MOTION_QUERY } from '../content/paintings.js';

/**
 * Sahnelerin WebGL tuvaline bildirdiği değerler. Düz, değiştirilebilir bir
 * nesne: sahneler GSAP ile yazar, PaintingStage her karede okur. React
 * durumu değildir, bu yüzden yeniden çizim tetiklemez.
 */
export const stageStore = {
  // A: iniş tablosu
  offsetA: 0, // dikey kaydırma, 0 = tablonun üstü, 1 = altı
  panA: 1, // yatay kaydırma (tablo sahneden genişse), 1 = sağ, 0 = sol
  scaleA: 1, // nefes ölçeği
  originA: [0.78, 0.12], // ölçeğin merkezi (tablo UV'si)
  // B: toprak tablosu
  scaleB: 1, // yavaş yaklaşma
  // A'dan B'ye boya ile açılma, 0-1
  transition: 0,
  // C: eller tablosu (iki hâli de aynı ölçeği kullanır)
  scaleC: 1, // yavaş yaklaşma
  transition2: 0, // topraktan ellere (A hâli) boya ile açılma, 0-1
  transition3: 0, // ellerin A hâlinden B hâline boya ile açılma, 0-1
  // D: davet tablosu (eller tablosunun son karesi üstüne açılır)
  finale: false, // true iken tuval eller B + davet tablosunu çizer
  transition4: 0, // ellerden davet tablosuna boya ile açılma, 0-1
  scaleD: 1, // geri çekilme ölçeği
  originD: [0.5, 0.3], // ölçeğin merkezi (ekran UV'si)
};

function detectMode() {
  if (typeof window === 'undefined') return 'img';
  if (window.matchMedia(REDUCED_MOTION_QUERY).matches) return 'img';
  try {
    const probe = document.createElement('canvas');
    return probe.getContext('webgl2') || probe.getContext('webgl') ? 'gl' : 'img';
  } catch {
    return 'img';
  }
}

/**
 * Tabloların nasıl çizileceği:
 *   'gl'  : tek WebGL tuvali (canlı tablo, boya ile açılma)
 *   'img' : eski <img> düzeni (WebGL yoksa ya da azaltılmış hareket varsa)
 * İkinci değer, WebGL çalışırken bozulursa yedeğe düşmek için çağrılır.
 */
export function useStageMode() {
  const [mode, setMode] = useState(detectMode);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const query = window.matchMedia(REDUCED_MOTION_QUERY);
    const onChange = () => setMode(detectMode());
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const fail = useCallback(() => setFailed(true), []);
  return [failed ? 'img' : mode, fail];
}
