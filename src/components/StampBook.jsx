import '../styles/atlas.css';

// Her koleksiyon pulu için özgün çizgi illüstrasyonu ve palet tonu.
const STAMP_ART = {
  first_wind: {
    color: '#b5533c',
    value: '01',
    svg: (
      <>
        <path d="M12 42 Q26 14 48 16 Q36 28 32 42" />
        <path d="M18 36 Q28 24 41 24" />
        <path d="M10 47 Q28 43 46 47" />
      </>
    ),
  },
  slow_road: {
    color: '#c87d4b',
    value: '03',
    svg: (
      <>
        <path d="M14 50 C14 38, 44 38, 44 28 C44 20, 22 20, 26 12" />
        <circle cx="26" cy="12" r="2.2" fill="currentColor" stroke="none" />
        <path d="M10 50 L50 50" />
      </>
    ),
  },
  across_seas: {
    color: '#4e7a96',
    value: 'SEA',
    svg: (
      <>
        <path d="M30 14 L30 37 L44 37 Z" />
        <path d="M27 20 L27 37 L17 37 Z" />
        <path d="M14 40 L46 40 L41 46 L19 46 Z" />
        <path d="M10 50 Q20 46 30 50 T50 50" />
      </>
    ),
  },
  far_horizon: {
    color: '#9c7838',
    value: '2.5K',
    svg: (
      <>
        <path d="M10 38 L50 38" />
        <path d="M18 38 A12 12 0 0 1 42 38" />
        <path d="M30 16 L30 21 M16 24 L20 27 M44 24 L40 27" />
        <path d="M14 45 L46 45 M20 50 L40 50" />
      </>
    ),
  },
  seven_colors: {
    color: '#7a6f9b',
    value: 'VII',
    svg: (
      <>
        <path d="M12 44 A18 18 0 0 1 48 44" />
        <path d="M17 44 A13 13 0 0 1 43 44" />
        <path d="M22 44 A8 8 0 0 1 38 44" />
        <path d="M27 44 A3 3 0 0 1 33 44" />
      </>
    ),
  },
  ink_keeper: {
    color: '#2e4a5e',
    value: 'INK',
    svg: (
      <>
        <path d="M30 12 L40 32 L30 48 L20 32 Z" />
        <path d="M30 12 L30 32" />
        <circle cx="30" cy="34" r="2.2" fill="currentColor" stroke="none" />
      </>
    ),
  },
  anatolian_arc: {
    color: '#5b8266',
    value: 'TR',
    svg: (
      <>
        <path d="M10 44 L22 26 L32 38 L40 24 L50 44 Z" />
        <circle cx="42" cy="15" r="3" />
      </>
    ),
  },
  messenger_circle: {
    color: '#8e4a62',
    value: 'X',
    svg: (
      <>
        <circle cx="30" cy="30" r="16" strokeDasharray="3 3" />
        <path d="M20 26 L30 33 L40 26" />
        <rect x="20" y="24" width="20" height="13" rx="1" />
      </>
    ),
  },
};

/**
 * Sent by Iris Pul Defteri: kilometre taşlarına göre kazanılan
 * illüstrasyonlu koleksiyon pulları.
 */
export default function StampBook({ stamps = [], copy, compact = false }) {
  const list = compact ? stamps.filter((s) => s.unlocked) : stamps;

  return (
    <div className={compact ? 'stamp-book stamp-book--compact' : 'stamp-book'}>
      {list.map((stamp, index) => {
        const art = STAMP_ART[stamp.id] || STAMP_ART.first_wind;
        const meta = copy.items[stamp.id] || { title: stamp.id, desc: '' };
        const tilt = index % 2 === 0 ? '-1.2deg' : '1.1deg';

        return (
          <article
            key={stamp.id}
            className={stamp.unlocked ? 'collector-stamp is-unlocked' : 'collector-stamp is-locked'}
            style={{ '--stamp-color': art.color, '--stamp-tilt': tilt }}
          >
            <div className="collector-stamp__perforation" aria-hidden="true">
              <div className="collector-stamp__face">
                <span className="collector-stamp__val">{art.value}</span>
                <svg viewBox="0 0 60 60" className="collector-stamp__svg">
                  {art.svg}
                </svg>
                <span className="collector-stamp__brand">IRIS</span>
              </div>
            </div>

            {!compact && (
              <div className="collector-stamp__meta">
                <h3 className="collector-stamp__title">{meta.title}</h3>
                <p className="collector-stamp__desc">{meta.desc}</p>
                {!stamp.unlocked && (
                  <p className="collector-stamp__progress">
                    {stamp.progress} / {stamp.target}
                  </p>
                )}
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
