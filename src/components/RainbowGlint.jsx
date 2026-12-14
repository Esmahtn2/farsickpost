import { PAINTINGS, smoothSegments } from '../content/paintings.js';

/**
 * Gökkuşağı boyunca inen yumuşak beyaz parıltı.
 *
 * Yolun noktaları src/content/paintings.js içindeki
 * PAINTINGS.descent.RAINBOW.points sabitindedir (elle ayar oradan).
 * Yolu ekranda görmek için DEBUG_PATH değerini true yap.
 */
const { grid, points } = PAINTINGS.descent.RAINBOW;

// Parıltının yarıçapı, tablo ızgarası pikseli cinsinden.
export const GLINT_RADIUS = 110;

const DEBUG_PATH = false;

const RAINBOW_PATH =
  `M ${points[0][0]} ${points[0][1]}` +
  smoothSegments(points)
    .map(({ c1, c2, to }) => ` C ${c1[0].toFixed(1)} ${c1[1].toFixed(1)}, ${c2[0].toFixed(1)} ${c2[1].toFixed(1)}, ${to[0]} ${to[1]}`)
    .join('');

export default function RainbowGlint() {
  return (
    <svg
      className="glint"
      viewBox={`0 0 ${grid.width} ${grid.height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="glint-fill">
          <stop offset="0%" stopColor="#fff" stopOpacity="0.95" />
          <stop offset="35%" stopColor="#fff" stopOpacity="0.4" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path
        className="glint__path"
        d={RAINBOW_PATH}
        fill="none"
        stroke={DEBUG_PATH ? '#ff2d7a' : 'none'}
        strokeWidth="4"
      />
      <circle className="glint__dot" r={GLINT_RADIUS} fill="url(#glint-fill)" opacity="0" />
    </svg>
  );
}
