import { useMemo, useState } from 'react';
import '../styles/atlas.css';

// Equirectangular projeksiyon: lon [-180, 180] → [0, 1000], lat [90, -90] → [0, 500].
const project = (lat, lon) => ({
  x: ((lon + 180) / 360) * 1000,
  y: ((90 - lat) / 180) * 500,
});

// İki odak görünümü: Dünya ve Avrupa–Akdeniz–Türkiye.
const VIEWS = {
  med: '442 86 216 112',
  world: '15 36 970 430',
};

// Sulu boya atlas için sadeleştirilmiş kıta siluetleri (equirectangular 1000×500).
const LANDMASSES = [
  // Kuzey Amerika
  'M 42 75 L 95 62 L 155 68 L 210 72 L 265 82 L 298 102 L 328 118 L 312 142 L 296 155 L 278 168 L 258 176 L 245 198 L 236 205 L 222 192 L 208 205 L 215 222 L 195 218 L 178 196 L 160 178 L 146 156 L 130 132 L 105 110 L 65 98 Z',
  // Grönland
  'M 342 36 L 398 32 L 426 52 L 404 78 L 372 86 L 348 70 Z',
  // Güney Amerika
  'M 272 222 L 308 228 L 345 248 L 396 274 L 392 308 L 368 345 L 342 385 L 318 424 L 304 428 L 296 392 L 298 348 L 284 308 L 266 272 L 264 242 Z',
  // Birleşik Krallık & İrlanda
  'M 476 100 L 494 98 L 498 114 L 482 117 Z M 467 104 L 474 103 L 475 112 L 467 113 Z',
  // İzlanda
  'M 432 67 L 452 66 L 454 74 L 434 75 Z',
  // İskandinavya
  'M 514 78 L 538 56 L 574 52 L 584 74 L 566 96 L 548 92 L 534 104 L 520 96 Z',
  // Kıta Avrupası + Anadolu + Asya
  'M 474 146 L 474 134 L 494 128 L 500 116 L 526 106 L 552 104 L 580 96 L 612 72 L 668 62 L 748 56 L 832 62 L 908 72 L 948 86 L 920 112 L 888 128 L 866 152 L 842 174 L 824 198 L 796 210 L 776 232 L 758 212 L 738 202 L 716 226 L 696 206 L 672 192 L 656 206 L 636 226 L 614 218 L 602 186 L 598 164 L 618 152 L 622 140 L 604 136 L 574 138 L 572 148 L 598 152 L 596 164 L 574 162 L 566 146 L 554 148 L 548 134 L 536 144 L 542 156 L 532 152 L 524 134 L 506 138 L 494 150 Z',
  // Japonya
  'M 874 134 L 892 146 L 888 164 L 870 158 Z',
  // Afrika + Arap Yarımadası
  'M 474 166 L 502 158 L 534 164 L 564 170 L 594 176 L 612 208 L 636 228 L 642 252 L 620 278 L 608 318 L 586 352 L 556 364 L 536 336 L 526 286 L 504 256 L 472 246 L 456 218 L 460 186 Z',
  // Madagaskar
  'M 624 314 L 634 316 L 628 346 L 619 342 Z',
  // Endonezya & Filipinler
  'M 786 244 L 822 252 L 854 258 L 850 266 L 814 260 L 784 252 Z M 842 204 L 852 210 L 848 228 L 838 222 Z',
  // Avustralya & Yeni Zelanda
  'M 812 296 L 866 290 L 908 314 L 916 352 L 888 378 L 846 370 L 810 356 L 802 324 Z M 942 368 L 956 382 L 944 402 L 932 392 Z',
];

const hasCoords = (end) => Number.isFinite(end?.lat) && Number.isFinite(end?.lon);

function arcPath(from, to) {
  const p1 = project(from.lat, from.lon);
  const p2 = project(to.lat, to.lon);
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) {
    // Aynı şehir içi kart: küçük zarif bir halka
    return `M ${p1.x} ${p1.y} C ${p1.x - 9} ${p1.y - 14}, ${p1.x + 9} ${p1.y - 14}, ${p1.x + 0.5} ${p1.y}`;
  }
  const lift = Math.min(72, Math.max(8, dist * 0.26));
  const mx = (p1.x + p2.x) / 2;
  const my = (p1.y + p2.y) / 2 - lift;
  return `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
}

/**
 * Suluboya ve parşömen estetiğinde etkileşimli Boya Atlası.
 * Hiçbir üçüncü parti harita sunucusu kullanmaz; yalnızca şehir merkezi
 * koordinatları arasında kavisli kartpostal rotaları çizer.
 */
export default function PainterlyAtlas({ home, routes = [], copy, lang }) {
  const [view, setView] = useState('med'); // 'med' | 'world'
  const [filter, setFilter] = useState('all'); // 'all' | 'received' | 'sent' | 'traveling'
  const [selectedId, setSelectedId] = useState(() => routes[0]?.id ?? null);

  const visibleRoutes = useMemo(() => {
    if (filter === 'all') return routes;
    if (filter === 'traveling') return routes.filter((r) => r.status === 'traveling');
    return routes.filter((r) => r.direction === filter && r.status === 'stamped');
  }, [routes, filter]);

  const activeRoute =
    visibleRoutes.find((r) => r.id === selectedId) || visibleRoutes[0] || null;

  // Benzersiz şehir noktalarını topla (ev şehri ayrı vurgulanır)
  const cityNodes = useMemo(() => {
    const map = new Map();
    if (home) {
      map.set(`home`, { ...home, isHome: true });
    }
    for (const r of visibleRoutes) {
      for (const end of [r.from, r.to]) {
        if (!hasCoords(end)) continue;
        const key = `${end.city}-${end.country}`;
        if (!map.has(key)) map.set(key, { ...end, isHome: false });
      }
    }
    return Array.from(map.values());
  }, [home, visibleRoutes]);

  const strokeScale = view === 'med' ? 0.55 : 1;

  return (
    <div className="atlas-frame stationery-card">
      <div className="atlas-toolbar">
        <div className="atlas-pills" role="group" aria-label={copy.viewLabel}>
          <button
            type="button"
            className={view === 'med' ? 'atlas-pill is-active' : 'atlas-pill'}
            onClick={() => setView('med')}
          >
            {copy.viewMed}
          </button>
          <button
            type="button"
            className={view === 'world' ? 'atlas-pill is-active' : 'atlas-pill'}
            onClick={() => setView('world')}
          >
            {copy.viewWorld}
          </button>
        </div>

        <div className="atlas-pills" role="group" aria-label={copy.filterLabel}>
          {['all', 'received', 'sent', 'traveling'].map((key) => (
            <button
              key={key}
              type="button"
              className={filter === key ? 'atlas-pill is-active' : 'atlas-pill'}
              onClick={() => setFilter(key)}
            >
              {copy.filters[key]}
            </button>
          ))}
        </div>
      </div>

      <div className="atlas-canvas-wrap">
        <svg
          className="atlas-svg"
          viewBox={VIEWS[view]}
          role="img"
          aria-label={copy.mapAria}
        >
          <defs>
            <radialGradient id="atlas-ocean" cx="50%" cy="45%" r="65%">
              <stop offset="0%" stopColor="#f2ede1" />
              <stop offset="100%" stopColor="#e2dac8" />
            </radialGradient>
            <radialGradient id="atlas-speck-glow">
              <stop offset="0%" stopColor="#b5533c" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#b5533c" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Parşömen okyanus zemini */}
          <rect x="0" y="0" width="1000" height="500" fill="url(#atlas-ocean)" />

          {/* İnce enlem-boylam ızgarası */}
          <g className="atlas-graticule" stroke="rgba(28, 38, 51, 0.08)" strokeWidth={0.5 * strokeScale}>
            {[100, 175, 250, 325, 400].map((y) => (
              <line key={`lat-${y}`} x1="0" y1={y} x2="1000" y2={y} />
            ))}
            {[125, 250, 375, 500, 625, 750, 875].map((x) => (
              <line key={`lon-${x}`} x1={x} y1="0" x2={x} y2="500" />
            ))}
          </g>

          {/* Kıtalar */}
          <g
            fill="#d7ceb9"
            stroke="rgba(28, 38, 51, 0.22)"
            strokeWidth={0.7 * strokeScale}
            strokeLinejoin="round"
          >
            {LANDMASSES.map((d, i) => (
              <path key={i} d={d} />
            ))}
          </g>

          {/* Kartpostal rotaları */}
          <g fill="none" strokeLinecap="round">
            {visibleRoutes.map((route) => {
              // Gizli bir tarafın konumu gelmediyse bu rota haritaya çizilmez (künyede yine görünür).
              if (!hasCoords(route.from) || !hasCoords(route.to)) return null;
              const d = arcPath(route.from, route.to);
              const isSelected = activeRoute?.id === route.id;
              const isTraveling = route.status === 'traveling';
              const stroke = isTraveling
                ? '#b07d3c'
                : route.direction === 'received'
                  ? '#b5533c'
                  : '#38526b';
              return (
                <g key={route.id} className="atlas-route-group" onClick={() => setSelectedId(route.id)}>
                  {/* Tıklamayı kolaylaştıran görünmez geniş yol */}
                  <path d={d} stroke="transparent" strokeWidth={10 * strokeScale} style={{ cursor: 'pointer' }} />
                  <path
                    d={d}
                    stroke={stroke}
                    strokeWidth={(isSelected ? 2.4 : 1.45) * strokeScale}
                    strokeDasharray={isTraveling ? `${3.5 * strokeScale} ${4 * strokeScale}` : undefined}
                    strokeOpacity={isSelected ? 0.95 : 0.62}
                    style={{ cursor: 'pointer' }}
                  />
                  {isTraveling && (
                    <circle r={2.3 * strokeScale} fill="#b5533c" className="atlas-speck">
                      <animateMotion dur="5s" repeatCount="indefinite" path={d} />
                    </circle>
                  )}
                </g>
              );
            })}
          </g>

          {/* Şehir düğümleri */}
          <g>
            {cityNodes.map((node, i) => {
              const p = project(node.lat, node.lon);
              return (
                <g key={`${node.city}-${i}`}>
                  {node.isHome && (
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={5.2 * strokeScale}
                      fill="none"
                      stroke="#b5533c"
                      strokeWidth={0.9 * strokeScale}
                      strokeOpacity="0.65"
                    />
                  )}
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={(node.isHome ? 2.8 : 2.1) * strokeScale}
                    fill={node.isHome ? '#b5533c' : '#1c2633'}
                    stroke="#f4efe6"
                    strokeWidth={0.7 * strokeScale}
                  >
                    <title>
                      {node.city}, {node.country}
                    </title>
                  </circle>
                </g>
              );
            })}
          </g>
        </svg>

        {/* Harita açıklaması (lejant) */}
        <div className="atlas-legend" aria-hidden="true">
          <span>
            <i className="atlas-swatch atlas-swatch--received" /> {copy.filters.received}
          </span>
          <span>
            <i className="atlas-swatch atlas-swatch--sent" /> {copy.filters.sent}
          </span>
          <span>
            <i className="atlas-swatch atlas-swatch--traveling" /> {copy.filters.traveling}
          </span>
        </div>
      </div>

      {/* Seçili rotanın müze künyesi */}
      {activeRoute ? (
        <div className="atlas-caption">
          {activeRoute.photoUrl && (
            <img className="atlas-caption__thumb" src={activeRoute.photoUrl} alt={activeRoute.code} />
          )}
          <div className="atlas-caption__body">
            <p className="salon-item__fig">
              {activeRoute.code} ·{' '}
              {activeRoute.status === 'traveling'
                ? copy.inFlight(activeRoute.travelDays)
                : copy.arrivedIn(activeRoute.travelDays)}{' '}
              · {activeRoute.distanceKm.toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-US')} km
            </p>
            <p className="atlas-caption__route">
              {[activeRoute.from, activeRoute.to]
                .filter((end) => end.city)
                .map((end) => `${end.city}${end.country ? ` (${end.country})` : ''}`)
                .join(' → ')}
              {activeRoute.peerName ? <> — <span>{activeRoute.peerName}</span></> : null}
            </p>
            {activeRoute.thankYouNote && (
              <p className="salon-item__note">“{activeRoute.thankYouNote}”</p>
            )}
          </div>
        </div>
      ) : (
        <p className="iris-hint" style={{ marginTop: '1rem' }}>
          {copy.emptyMap}
        </p>
      )}
    </div>
  );
}
