import { useId } from 'react';

/**
 * Kartın ön yüzü: fotoğraf varsa o, yoksa çizilmiş bir varsayılan kartpostal.
 * Varsayılan görsel kartın koduna göre seçilir; rastgele görünür ama aynı
 * kartta hep aynıdır. Çizimler hikâye tablolarının paletinden gelir: koyu dut,
 * soluk gül, sıcak altın, arduvaz ve fildişi; düz guaj katmanları, üstünde
 * CSS ile ince kâğıt dokusu (bkz. .card-face--default::after).
 * Önemli öğeler y=25..175 bandında durur; geniş kartta üst ve alt biraz kırpılır.
 * Dokuz karttan biri çizim yerine boyanmış bir kartpostal gösterir (PAINTED);
 * diğer kartlar eski sahnelerini korur.
 */

const C = {
  ivory: '#efe5cf',
  cream: '#ead3b6',
  mulberry: '#4a2234',
  mulberryDeep: '#33182a',
  plum: '#6d3b53',
  rose: '#bf8a86',
  roseLight: '#e2b9a8',
  gold: '#c79f57',
  goldLight: '#e3c890',
  // eskiden mavi arduvaz; artık hikâyedeki akşam denizinin morumsu grisi
  slate: '#5c4d60',
  slateDeep: '#3a2c3c',
  slateLight: '#9a8592',
  ink: '#2b2530',
};

// Dalga çizgileri: denizin üstünde ince fildişi ya da altın vuruşlar.
function strokes(rows, color, opacity = 0.4) {
  return rows.map(([x, y, w]) => (
    <path key={`${x}-${y}`} d={`M${x} ${y} h${w}`} stroke={color} strokeWidth="1.4" strokeLinecap="round" opacity={opacity} />
  ));
}

function birds(list, color = C.ink) {
  return list.map(([x, y, s]) => (
    <path
      key={`${x}-${y}`}
      d={`M${x} ${y} q${5 * s} ${-6 * s} ${10 * s} 0 q${5 * s} ${-6 * s} ${10 * s} 0`}
      fill="none"
      stroke={color}
      strokeWidth="1.5"
      strokeLinecap="round"
    />
  ));
}

const SCENES = [
  // Alacakaranlıkta deniz feneri
  {
    sky: [C.plum, C.roseLight],
    art: () => (
      <>
        <rect y="128" width="300" height="72" fill={C.slateDeep} />
        <path d="M89 63 L300 36 L300 84 Z" fill={C.goldLight} opacity="0.22" />
        <path d="M0 142 C34 122 86 116 132 130 C150 135 160 140 166 146 L166 200 L0 200 Z" fill={C.mulberryDeep} />
        <path d="M71 124 L75 72 L87 72 L91 124 Z" fill={C.ivory} />
        <path d="M73.2 98 h15.6 l0.7 9 h-17 z M74.6 80 h12.8 l0.5 7 h-13.8 z" fill={C.plum} />
        <rect x="74" y="61" width="14" height="11" fill={C.goldLight} />
        <path d="M71 61 h20 l-10 -9 z" fill={C.mulberry} />
        {strokes([[176, 140, 46], [214, 152, 58], [186, 166, 30], [236, 176, 40], [180, 186, 64]], C.goldLight, 0.35)}
        <circle cx="236" cy="44" r="1.2" fill={C.ivory} opacity="0.7" />
        <circle cx="262" cy="30" r="1" fill={C.ivory} opacity="0.6" />
      </>
    ),
  },
  // Ufukta alçak güneş ve kuşlar
  {
    sky: [C.rose, C.goldLight],
    art: () => (
      <>
        <circle cx="196" cy="122" r="27" fill={C.gold} />
        <path d="M0 122 C24 116 52 116 78 121 L78 122 Z" fill={C.slateLight} />
        <rect y="122" width="300" height="78" fill={C.slate} />
        {strokes([[176, 132, 40], [184, 142, 26], [170, 152, 48], [188, 163, 20], [176, 174, 34]], C.goldLight, 0.7)}
        {strokes([[20, 150, 36], [70, 168, 50], [240, 146, 40], [230, 184, 52]], C.ivory, 0.22)}
        {birds([[46, 58, 1.3], [74, 74, 1], [96, 52, 0.8]])}
      </>
    ),
  },
  // Kum tepeleri ve soluk ay
  {
    sky: [C.roseLight, C.goldLight],
    art: () => (
      <>
        <circle cx="226" cy="54" r="15" fill={C.ivory} opacity="0.9" />
        <path d="M0 132 C50 104 96 102 140 122 C186 142 230 106 300 112 L300 200 L0 200 Z" fill={C.rose} />
        <path d="M0 160 C40 134 104 128 150 146 C196 164 246 140 300 146 L300 200 L0 200 Z" fill={C.gold} />
        <path d="M0 188 C58 162 128 158 184 174 C222 185 262 178 300 170 L300 200 L0 200 Z" fill={C.mulberry} />
        <path d="M60 142 C92 130 120 132 146 146" fill="none" stroke={C.ivory} strokeWidth="1.2" opacity="0.4" />
        {birds([[110, 64, 0.9], [128, 74, 0.7]], C.plum)}
      </>
    ),
  },
  // Kubbeli çatılar, akşamüstü
  {
    sky: [C.rose, C.goldLight],
    art: () => (
      <>
        <circle cx="72" cy="62" r="12" fill={C.ivory} opacity="0.85" />
        <path
          d="M0 150 V128 h22 v-10 h14 v10 h10 a26 26 0 0 1 52 0 h8 V70 l3 -10 l3 10 v58 h12 a18 18 0 0 1 36 0 h10 v-14 h16 v14 h12 a30 30 0 0 1 60 0 h6 V82 l3 -10 l3 10 v46 h30 V150 Z"
          fill={C.plum}
        />
        <path d="M0 200 V156 h30 l14 -12 l14 12 h24 v-8 h34 v8 h18 l16 -14 l16 14 h40 v-10 h30 v10 h20 l14 -10 l14 10 h16 V200 Z" fill={C.mulberryDeep} />
        {[[16, 170], [60, 168], [104, 172], [148, 166], [196, 174], [232, 170], [276, 172]].map(([x, y]) => (
          <rect key={x} x={x} y={y} width="5" height="7" fill={C.goldLight} opacity="0.85" />
        ))}
      </>
    ),
  },
  // Kar başlı dağlar
  {
    sky: [C.rose, C.cream],
    art: () => (
      <>
        <circle cx="222" cy="58" r="17" fill={C.goldLight} />
        <path d="M0 150 L58 84 L92 118 L148 52 L206 120 L240 96 L300 140 L300 200 L0 200 Z" fill={C.slateLight} />
        <path d="M148 52 L128 76 L140 72 L150 82 L160 72 L170 78 Z" fill={C.ivory} />
        <path d="M58 84 L46 98 L56 95 L64 102 L70 96 Z" fill={C.ivory} />
        <path d="M0 176 L76 124 L132 160 L196 118 L300 172 L300 200 L0 200 Z" fill={C.slate} />
        <path d="M0 200 L0 182 C60 168 120 172 170 182 C220 192 260 184 300 178 L300 200 Z" fill={C.mulberry} />
      </>
    ),
  },
  // Yelkenli
  {
    sky: [C.roseLight, C.cream],
    art: () => (
      <>
        <path d="M150 46 C176 40 214 42 244 48 C214 52 178 52 150 46 Z" fill={C.goldLight} opacity="0.85" />
        <path d="M30 70 C50 66 74 67 90 70 C72 73 50 73 30 70 Z" fill={C.goldLight} opacity="0.7" />
        <rect y="124" width="300" height="76" fill={C.slate} />
        <path d="M140 52 V136" stroke={C.ink} strokeWidth="2" />
        <path d="M144 56 C162 80 176 108 182 132 H144 Z" fill={C.ivory} />
        <path d="M136 66 C124 88 114 112 108 132 H136 Z" fill={C.goldLight} />
        <path d="M100 136 H190 L178 150 H112 Z" fill={C.mulberry} />
        {strokes([[106, 158, 30], [140, 164, 40], [120, 172, 24]], C.ivory, 0.35)}
        {strokes([[20, 146, 40], [222, 140, 50], [236, 170, 44], [30, 182, 50]], C.ivory, 0.22)}
      </>
    ),
  },
  // Selviler ve tepeler
  {
    sky: [C.plum, C.roseLight],
    art: () => (
      <>
        <circle cx="80" cy="56" r="14" fill={C.ivory} opacity="0.8" />
        <path d="M0 126 C60 98 130 100 190 116 C230 126 264 112 300 108 L300 200 L0 200 Z" fill={C.rose} />
        <path d="M0 156 C70 130 150 134 210 150 C246 160 276 152 300 146 L300 200 L0 200 Z" fill={C.gold} opacity="0.9" />
        <path d="M0 200 V178 C80 160 170 164 300 182 V200 Z" fill={C.mulberry} />
        <rect x="186" y="124" width="22" height="16" fill={C.ivory} />
        <path d="M183 125 L197 114 L211 125 Z" fill={C.plum} />
        {[[160, 150, 9, 36], [226, 142, 8, 34], [238, 148, 7, 28], [58, 158, 8, 32]].map(([x, y, rx, h]) => (
          <path key={x} d={`M${x} ${y} C${x - rx} ${y - h * 0.4} ${x - rx * 0.6} ${y - h * 0.9} ${x} ${y - h} C${x + rx * 0.6} ${y - h * 0.9} ${x + rx} ${y - h * 0.4} ${x} ${y} Z`} fill={C.ink} opacity="0.88" />
        ))}
      </>
    ),
  },
  // Ay ışığında koy
  {
    sky: [C.mulberryDeep, C.plum],
    art: () => (
      <>
        <circle cx="206" cy="58" r="26" fill={C.ivory} opacity="0.12" />
        <circle cx="206" cy="58" r="15" fill={C.ivory} />
        {[[40, 40], [70, 64], [120, 34], [260, 92], [150, 70], [284, 40]].map(([x, y]) => (
          <circle key={x} cx={x} cy={y} r="1.1" fill={C.ivory} opacity="0.65" />
        ))}
        <path d="M0 124 C40 104 80 102 120 116 C140 122 150 126 160 130 L0 130 Z" fill={C.plum} />
        <rect y="128" width="300" height="72" fill={C.slateDeep} />
        {strokes([[190, 138, 32], [196, 148, 22], [184, 158, 42], [198, 170, 18], [188, 182, 34]], C.ivory, 0.5)}
        <path d="M70 150 H104 L98 157 H76 Z M86 150 V136 L96 148 Z" fill={C.mulberryDeep} />
      </>
    ),
  },
];

// Boyanmış kart yüzü: alacakaranlıkta deniz feneri (3:2, public/assets/card-01.jpg)
const PAINTED = '/assets/card-01.jpg';

/** FNV-1a ve son karıştırma: kod ne kadar benzer olsa da dağılım dengeli kalır. */
export function codeHash(code = '') {
  let hash = 2166136261;
  for (const ch of String(code)) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 2246822507);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 3266489909);
  hash ^= hash >>> 16;
  return hash >>> 0;
}

export default function CardFace({ code, photoUrl, alt }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  if (photoUrl) {
    return (
      <div className="card-face">
        <img src={photoUrl} alt={alt} loading="lazy" />
      </div>
    );
  }

  const hash = codeHash(code);
  // Ayrı bitlerden: dokuzda biri boyalı kart olur, kalanlar eski sahnelerinde kalır
  if ((hash >>> 19) % 9 === 0) {
    return (
      <div className="card-face card-face--default card-face--painted">
        <img src={PAINTED} alt={alt} loading="lazy" width="960" height="640" />
      </div>
    );
  }
  const scene = SCENES[(hash >>> 11) % SCENES.length];
  const mirror = (hash >>> 3) & 1;
  const skyId = `sky-${uid}`;
  return (
    <div className="card-face card-face--default">
      <svg viewBox="0 0 300 200" preserveAspectRatio="xMidYMid slice" role="img" aria-label={alt}>
        <defs>
          <linearGradient id={skyId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={scene.sky[0]} />
            <stop offset="0.75" stopColor={scene.sky[1]} />
          </linearGradient>
        </defs>
        <rect width="300" height="200" fill={`url(#${skyId})`} />
        <g transform={mirror ? 'translate(300 0) scale(-1 1)' : undefined}>{scene.art()}</g>
      </svg>
    </div>
  );
}
