import { useEffect, useRef, useState } from 'react';
import { REDUCED_MOTION_QUERY } from '../content/paintings.js';
import { scrollToY } from '../hooks/useLenis.js';
import '../styles/flow-bar.css';

// Sayfa akışındaki duraklar: sırası sahnelerle aynıdır (V — Today henüz yok).
const STOPS = [
  { id: 'sky', numeral: 'I', selector: '.descent', startAt: 0, targetAt: 0 },
  { id: 'descent', numeral: 'II', selector: '.descent', startAt: 0.36, targetAt: 0.52, reducedAt: 0.45 },
  { id: 'earth', numeral: 'III', selector: '.earth', startAt: 0, targetAt: 0.42 },
  { id: 'road', numeral: 'IV', selector: '.hands', startAt: 0, targetAt: 0.56 },
  { id: 'invitation', numeral: 'VI', selector: '.invitation', startAt: 0, targetAt: 0.44 },
  { id: 'postcard', numeral: '✦', selector: '.invitation', startAt: 0.88, targetAt: 0.9, anchor: '#join' },
];

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function measureStops(STOPS) {
  const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  const reduced = window.matchMedia(REDUCED_MOTION_QUERY).matches;
  const scrollY = window.scrollY;

  const stops = STOPS.map((stop, index) => {
    const el = document.querySelector(stop.selector);
    if (!el) {
      const ratio = index / Math.max(1, STOPS.length - 1);
      return { ...stop, at: ratio * max, target: ratio * max, ratio };
    }

    const top = el.getBoundingClientRect().top + scrollY;
    const span = Math.max(0, el.offsetHeight - window.innerHeight);

    let at;
    let target;
    if (reduced) {
      if (stop.anchor) {
        const anchor = document.querySelector(stop.anchor);
        const anchorTop = anchor ? anchor.getBoundingClientRect().top + scrollY : top;
        at = anchorTop;
        target = anchorTop;
      } else if (stop.reducedAt != null) {
        at = top + el.offsetHeight * stop.reducedAt;
        target = at;
      } else {
        at = top;
        target = top;
      }
    } else {
      at = stop.id === 'sky' ? 0 : top + span * stop.startAt;
      target = stop.id === 'sky' ? 0 : top + span * stop.targetAt;
    }

    at = clamp(at, 0, max);
    target = clamp(target, 0, max);
    return { ...stop, at, target, ratio: clamp(at / max, 0, 1) };
  });

  return { max, stops };
}

/**
 * Etkileşimli sayfa akış barı.
 * Masaüstünde sol üstte (.topbar ile hizalı), mobilde alt ortada durur.
 * Gökkuşağı çizgisi kaydırma ilerlemesini gösterir; duraklara tıklanarak ya da
 * çubuk boyunca sürüklenerek sahneler arasında akıcı biçimde gezilebilir.
 */
export default function FlowBar({ label, steps, stops: stopDefs = STOPS }) {
  const trackRef = useRef(null);
  const metricsRef = useRef({ max: 1, stops: [] });
  const dragRef = useRef(null);

  const [stops, setStops] = useState(() =>
    stopDefs.map((stop, index) => ({
      ...stop,
      at: 0,
      target: 0,
      ratio: index / (stopDefs.length - 1),
    })),
  );
  const [active, setActive] = useState(0);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    let frame = 0;

    const syncProgress = () => {
      frame = 0;
      const { max, stops: list } = metricsRef.current;
      const y = window.scrollY;
      const progress = clamp(y / Math.max(1, max), 0, 1);

      if (trackRef.current) {
        trackRef.current.style.setProperty('--flow', String(progress));
      }

      let current = 0;
      for (let i = 0; i < list.length; i++) {
        if (y + 4 >= list[i].at) current = i;
      }
      setActive((prev) => (prev === current ? prev : current));
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(syncProgress);
    };

    const remeasure = () => {
      const measured = measureStops(stopDefs);
      metricsRef.current = measured;
      setStops(measured.stops);
      syncProgress();
    };

    remeasure();
    const resizeObserver = new ResizeObserver(remeasure);
    resizeObserver.observe(document.documentElement);

    const reducedQuery = window.matchMedia(REDUCED_MOTION_QUERY);
    reducedQuery.addEventListener('change', remeasure);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', remeasure);

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      reducedQuery.removeEventListener('change', remeasure);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', remeasure);
    };
  }, []);

  const seekToClientX = (clientX, immediate) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
    scrollToY(ratio * metricsRef.current.max, { immediate });
  };

  const onTrackPointerDown = (event) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    if (event.target.closest('.flow-bar__stop')) return;

    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, moved: false };
    setDragging(true);
    seekToClientX(event.clientX, false);
  };

  const onTrackPointerMove = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.moved && Math.abs(event.clientX - drag.startX) < 3) return;
    drag.moved = true;
    seekToClientX(event.clientX, true);
  };

  const endDrag = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const currentStop = stops[active] ?? stops[0];

  return (
    <nav className={dragging ? 'flow-bar is-dragging' : 'flow-bar'} aria-label={label}>
      <div className="flow-bar__current" aria-live="polite">
        <span className="flow-bar__numeral" aria-hidden="true">
          {currentStop.numeral}
        </span>
        <span className="flow-bar__name">{steps[currentStop.id]}</span>
      </div>

      <div
        ref={trackRef}
        className="flow-bar__track"
        onPointerDown={onTrackPointerDown}
        onPointerMove={onTrackPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div className="flow-bar__rail" aria-hidden="true">
          <div className="flow-bar__fill" />
        </div>
        <span className="flow-bar__head" aria-hidden="true" />

        {stops.map((stop, index) => {
          const isCurrent = index === active;
          const isPassed = index < active;
          const name = steps[stop.id];
          const cls = [
            'flow-bar__stop',
            isCurrent ? 'is-current' : '',
            isPassed ? 'is-passed' : '',
          ]
            .filter(Boolean)
            .join(' ');

          return (
            <button
              key={stop.id}
              type="button"
              className={cls}
              style={{ left: `${stop.ratio * 100}%` }}
              aria-label={`${stop.numeral} ${name}`}
              aria-current={isCurrent ? 'step' : undefined}
              onClick={() => scrollToY(stop.target)}
            >
              <span className="flow-bar__dot" aria-hidden="true" />
              <span className="flow-bar__tip" aria-hidden="true">
                <span className="flow-bar__tip-num">{stop.numeral}</span>
                {name}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
