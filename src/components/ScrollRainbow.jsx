import { useEffect, useRef } from 'react';

/**
 * Ekranın sol kenarında, sayfa kaydırıldıkça yukarıdan aşağı dolan ince
 * gökkuşağı şeridi. Yalnızca yer gösterir; tıklanmaz.
 */
export default function ScrollRainbow() {
  const fillRef = useRef(null);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const progress = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      fillRef.current.style.transform = `scaleY(${progress})`;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, []);

  return (
    <div className="scroll-rainbow" aria-hidden="true">
      <div className="scroll-rainbow__fill" ref={fillRef} />
    </div>
  );
}
