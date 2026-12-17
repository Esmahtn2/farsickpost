import { useEffect, useRef } from 'react';

const rand = (min, max) => min + Math.random() * (max - min);

/* Kar tanesi çizimi: şeffaf zeminli küçük bir görsel, yüklenene kadar çizilmez. */
const SNOW_IMG = new Image();
SNOW_IMG.src = '/assets/snowflake-96.png';

/* Gündüz: mevsime göre bir tür; gece: yıldızlar (yazın ateşböcekleri de). */
const DAY_KIND = { winter: 'snow', spring: 'petal', summer: 'mote', autumn: 'leaf' };
const LEAF_COLORS = ['#c98a45', '#b5533c', '#d9b25a'];

function makeParticle(kind, w, h, scatter) {
  const p = { kind, x: rand(0, w), y: scatter ? rand(0, h) : -20, phase: rand(0, Math.PI * 2), rot: rand(0, Math.PI * 2) };
  switch (kind) {
    case 'snow': {
      const depth = Math.floor(rand(0, 3)); // 0 uzak, 1 orta, 2 yakın
      Object.assign(p, {
        depth,
        r: [1.5, 2.8, 4.6][depth],
        vy: [16, 30, 52][depth] * rand(0.85, 1.15),
        sway: rand(10, 28) * (0.6 + depth * 0.4),
        speed: rand(0.4, 0.9),
        spin: rand(-0.7, 0.7),
      });
      break;
    }
    case 'petal':
      Object.assign(p, { r: rand(3, 5.5), vy: rand(16, 30), sway: rand(24, 50), speed: rand(0.4, 0.8), spin: rand(-1, 1) });
      break;
    case 'leaf':
      Object.assign(p, { r: rand(4, 7), vy: rand(22, 44), sway: rand(30, 60), speed: rand(0.35, 0.7), spin: rand(-1.4, 1.4), color: LEAF_COLORS[Math.floor(rand(0, 3))] });
      break;
    case 'mote':
      Object.assign(p, { r: rand(0.9, 2), vy: -rand(5, 14), sway: rand(8, 20), speed: rand(0.25, 0.6), y: scatter ? rand(0, h) : h + 20 });
      break;
    case 'star':
      Object.assign(p, { r: rand(0.5, 1.7), y: rand(0, h * 0.85), speed: rand(0.5, 1.6), base: rand(0.35, 0.95) });
      break;
    case 'firefly':
      Object.assign(p, { r: rand(1.6, 2.6), y: rand(h * 0.35, h), vx: rand(-9, 9), vy: rand(-7, 7), speed: rand(0.5, 1) });
      break;
    default:
  }
  return p;
}

function buildParticles(theme, season, w, h) {
  const area = w * h;
  const list = [];
  if (theme === 'night') {
    const stars = Math.round(Math.min(130, Math.max(50, area / 14000)));
    for (let i = 0; i < stars; i++) list.push(makeParticle('star', w, h, true));
    if (season === 'summer') for (let i = 0; i < 14; i++) list.push(makeParticle('firefly', w, h, true));
  } else {
    const kind = DAY_KIND[season] || 'snow';
    // Kar tanesi görseli büyük ve ayrıntılı: daha az tane yeter.
    const base = Math.round(Math.min(130, Math.max(55, area / 12000)));
    const count = kind === 'snow' ? Math.round(base * 0.55) : base;
    for (let i = 0; i < count; i++) list.push(makeParticle(kind, w, h, true));
  }
  return list;
}

/* Gündüz bulutları: bir kez ayrı bir tuvale çizilir, sonra yalnız kaydırılır. */
const CLOUD_TONE = {
  winter: '238, 244, 252',
  spring: '255, 240, 246',
  summer: '255, 246, 230',
  autumn: '255, 241, 224',
};

function makeCloud(w, h, scatter, tone) {
  const scale = rand(0.8, 1.7);
  const n = Math.round(rand(5, 8));
  const puffs = [];
  for (let i = 0; i < n; i++) {
    puffs.push({ dx: (i - n / 2) * rand(34, 52) * scale, dy: rand(-14, 14) * scale, r: rand(46, 88) * scale });
  }
  const minX = Math.min(...puffs.map((q) => q.dx - q.r));
  const maxX = Math.max(...puffs.map((q) => q.dx + q.r));
  const minY = Math.min(...puffs.map((q) => q.dy - q.r));
  const maxY = Math.max(...puffs.map((q) => q.dy + q.r));
  const img = document.createElement('canvas');
  img.width = Math.ceil(maxX - minX);
  img.height = Math.ceil(maxY - minY);
  const g = img.getContext('2d');
  for (const q of puffs) {
    const cx = q.dx - minX;
    const cy = q.dy - minY;
    const grad = g.createRadialGradient(cx, cy, 0, cx, cy, q.r);
    grad.addColorStop(0, `rgba(${tone}, 0.9)`);
    grad.addColorStop(1, `rgba(${tone}, 0)`);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(cx, cy, q.r, 0, Math.PI * 2);
    g.fill();
  }
  return {
    img,
    ox: minX,
    oy: minY,
    width: img.width,
    x: scatter ? rand(-img.width * 0.5, w) : -img.width - minX,
    y: rand(h * 0.03, h * 0.52),
    vx: rand(5, 12),
    alpha: rand(0.65, 0.95),
  };
}

function buildClouds(w, h, season) {
  const tone = CLOUD_TONE[season] || CLOUD_TONE.winter;
  const count = w < 700 ? 4 : 7;
  return Array.from({ length: count }, () => makeCloud(w, h, true, tone));
}

function stepCloud(c, dt, w) {
  c.x += c.vx * dt;
  if (c.x + c.ox > w + 40) c.x = -c.width - c.ox - rand(0, 260);
}

/** Ortadaki okunacak sütunda parçacıklar silikleşir, kenarlarda belirginleşir. */
function edgeFade(x, w) {
  const d = (x / w - 0.5) / 0.24;
  return 0.42 + 0.58 * (1 - Math.exp(-d * d));
}

function drawParticle(ctx, p, t, w, dayTone) {
  const fade = edgeFade(p.x, w);
  switch (p.kind) {
    case 'snow':
      if (SNOW_IMG.complete && SNOW_IMG.naturalWidth) {
        const size = p.r * 7;
        ctx.globalAlpha = [0.75, 0.92, 1][p.depth] * fade;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.drawImage(SNOW_IMG, -size / 2, -size / 2, size, size);
        ctx.restore();
      }
      break;
    case 'petal':
      ctx.globalAlpha = 0.8 * fade;
      ctx.fillStyle = '#f0a3b6';
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, p.r, p.r * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    case 'leaf':
      ctx.globalAlpha = 0.85 * fade;
      ctx.fillStyle = p.color;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.beginPath();
      ctx.moveTo(-p.r, 0);
      ctx.quadraticCurveTo(0, -p.r * 0.75, p.r, 0);
      ctx.quadraticCurveTo(0, p.r * 0.75, -p.r, 0);
      ctx.fill();
      ctx.restore();
      break;
    case 'mote':
      ctx.globalAlpha = (0.35 + 0.35 * Math.sin(t * p.speed * 2 + p.phase)) * fade;
      ctx.fillStyle = dayTone;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'star': {
      const twinkle = 0.55 + 0.45 * Math.sin(t * p.speed + p.phase);
      ctx.globalAlpha = p.base * twinkle * fade;
      ctx.fillStyle = '#eef2ff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'firefly': {
      const glow = 0.5 + 0.5 * Math.sin(t * p.speed * 1.6 + p.phase);
      ctx.globalAlpha = (0.15 + 0.7 * glow) * fade;
      ctx.fillStyle = '#e8e27a';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha *= 0.35;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    default:
  }
}

function step(p, dt, t, w, h) {
  switch (p.kind) {
    case 'snow':
    case 'petal':
    case 'leaf': {
      // yavaş esen rüzgâr: yakındaki taneler daha çok savrulur
      const gust = Math.sin(t * 0.18) * 16 + Math.sin(t * 0.07 + 1.3) * 10;
      p.y += p.vy * dt;
      p.x += (Math.sin(t * p.speed + p.phase) * p.sway + gust * (0.5 + (p.depth ?? 1) * 0.5)) * dt;
      if (p.spin) p.rot += p.spin * dt;
      if (p.y > h + 20) Object.assign(p, makeParticle(p.kind, w, h, false));
      break;
    }
    case 'mote':
      p.y += p.vy * dt;
      p.x += Math.sin(t * p.speed + p.phase) * p.sway * dt;
      if (p.y < -20) Object.assign(p, makeParticle(p.kind, w, h, false));
      break;
    case 'firefly':
      p.x += (p.vx + Math.sin(t * p.speed + p.phase) * 12) * dt;
      p.y += (p.vy + Math.cos(t * p.speed * 0.8 + p.phase) * 9) * dt;
      if (p.x < -10) p.x = w + 10;
      if (p.x > w + 10) p.x = -10;
      if (p.y < h * 0.25) p.vy = Math.abs(p.vy);
      if (p.y > h + 10) p.vy = -Math.abs(p.vy);
      break;
    default:
  }
}

/**
 * Sayfanın arkasında duran tek, sabit parçacık katmanı. Gündüz mevsime göre
 * kar, çiçek yaprağı, altın toz ya da yaprak; gece yıldızlar (yazın ateşböcekleri)
 * ve ara sıra bir kayan yıldız. Sayfada gösterilmiyorsa (display: none) ya da
 * sekme arka plandaysa çizmez. Hareket azaltma tercihinde tek kare çizilir.
 */
export default function AmbientSky({ theme, season }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    if (!canvas || !host) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dayTone = season === 'summer' ? '#d9a94a' : '#ffffff';
    let particles = [];
    let clouds = [];
    let w = 0;
    let h = 0;
    let raf = 0;
    let last = 0;
    let shooting = null;
    let nextShot = 6000 + Math.random() * 8000;

    const visible = () => host.getClientRects().length > 0;

    const resize = () => {
      if (!visible()) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = host.clientWidth;
      h = host.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      particles = buildParticles(theme, season, w, h);
      clouds = theme === 'day' ? buildClouds(w, h, season) : [];
    };

    const render = (t) => {
      ctx.clearRect(0, 0, w, h);
      for (const c of clouds) {
        ctx.globalAlpha = c.alpha;
        ctx.drawImage(c.img, c.x + c.ox, c.y + c.oy);
      }
      ctx.globalAlpha = 1;
      for (const p of particles) drawParticle(ctx, p, t, w, dayTone);
      if (shooting) {
        const k = (t * 1000 - shooting.start) / 900;
        if (k >= 1) {
          shooting = null;
        } else {
          const x = shooting.x + shooting.dx * k;
          const y = shooting.y + shooting.dy * k;
          const grad = ctx.createLinearGradient(x, y, x - shooting.dx * 0.12, y - shooting.dy * 0.12);
          grad.addColorStop(0, 'rgba(238, 242, 255, 0.9)');
          grad.addColorStop(1, 'rgba(238, 242, 255, 0)');
          ctx.globalAlpha = 1 - k;
          ctx.strokeStyle = grad;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x - shooting.dx * 0.12, y - shooting.dy * 0.12);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    };

    const frame = (ts) => {
      raf = requestAnimationFrame(frame);
      if (document.hidden || !visible()) {
        last = ts;
        return;
      }
      if (!w || !h) resize();
      const dt = Math.min(0.05, (ts - last) / 1000 || 0.016);
      last = ts;
      const t = ts / 1000;
      for (const c of clouds) stepCloud(c, dt, w);
      for (const p of particles) step(p, dt, t, w, h);
      if (theme === 'night' && !shooting) {
        nextShot -= dt * 1000;
        if (nextShot <= 0) {
          shooting = { start: ts, x: rand(w * 0.1, w * 0.7), y: rand(h * 0.05, h * 0.35), dx: rand(260, 420), dy: rand(120, 220) };
          nextShot = 9000 + Math.random() * 12000;
        }
      }
      render(t);
    };

    resize();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
    observer?.observe(host);

    if (reduce) {
      // Hareket yok: gece yalnız sabit yıldızlar, gündüz yalnız sabit bulutlar.
      particles = theme === 'night' ? particles.filter((p) => p.kind === 'star') : [];
      render(0);
    } else {
      raf = requestAnimationFrame(frame);
    }

    return () => {
      cancelAnimationFrame(raf);
      observer?.disconnect();
    };
  }, [theme, season]);

  return <canvas ref={canvasRef} className="iris-sky__canvas" />;
}
