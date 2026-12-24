import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import VerseBlock from './VerseBlock.jsx';
import GrainOverlay from './GrainOverlay.jsx';
import PostcardForm from './PostcardForm.jsx';
import { createFrameSequence, createWorldFilm } from './frameSequence.js';
import { createFilmPlayer } from './filmPlayer.js';
import { createCurtain } from './curtain.js';
import Logo from './Logo.jsx';
import StoryOrnaments, { routeSlope, routeY } from './StoryOrnaments.jsx';
import { createScrollVideo } from './scrollVideo.js';
import { createDust, createEmbers, createPixelate } from './storyFx.js';
import { MOBILE_QUERY, REDUCED_MOTION_QUERY } from '../content/paintings.js';
import { ASSETS, CHAPTER_WORDS, DESCENT, FILMS, L, MOBILE_FOCUS, OPENING_STILL, OPENING_STILL_M, STORY_STOPS, T, CURTAIN, HOLD, HOW, WORLD_SPAN, VIDEOS, VIDEOS_MOBILE, VIDEO_MOBILE_SIZE, WORLD_TIME } from '../content/story.js';
import '../styles/story.css';

gsap.registerPlugin(ScrollTrigger);

/* ---------- küçük yardımcılar ---------- */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (p, a, b) => clamp((p - a) / (b - a));
const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;

/** Masaüstü videoda açılış -> Iris kesmesinin düştüğü konum (ekran); kurdele penceresinin ortası. */
const RIBBON_CUT = 5.51; // ribbon1 ortası (5.52) ile telefon kare dizisindeki birleşim arasındaki fark; telefonu etkilemez
const CARD_SINK = 0.85; // kart çıkarken zarfın aşağı çekildiği yol (ekran yüksekliği payı)
const RIBBON_COLORS =['#e8505b', '#f2894a', '#f6c453', '#7cc47a', '#4fb3c9', '#4f7bd0', '#9a6ad0'];

/** Başlığı kelime ve harflere böler. Kaydırınca harfler sondan başa doğru sırayla sağa, pelerinin yönüne savrulup söner (--k sıra, --dx, --dy, --r). */
function titleWords(text) {
  let n = 0;
  const total = Math.max(1, text.replace(/ /g, '').length - 1);
  return text.split(' ').map((word, wi, all) => (
    <span key={wi} aria-hidden="true">
      <span className="w">
      {/* Dar ekranda harfler tek tek kutulanınca harf çiftleri (kerning) bozuluyor: kelime bütün kalır. */}
      {(typeof window !== 'undefined' && window.innerWidth < 768 ? [word] : [...word]).map((ch) => {
        const k = n++;
        const a = Math.sin(k * 12.9898) * 43758.5453;
        const b = Math.sin(k * 78.233) * 12345.6789;
        const r1 = a - Math.floor(a);
        const r2 = b - Math.floor(b);
        return (
          <span
            className="ch"
            key={k}
            style={{ '--k': Math.min(1, k / total).toFixed(3), '--dx': (70 + r1 * 240).toFixed(0), '--dy': (-3 - r2 * 20).toFixed(0), '--r': ((r2 - 0.5) * 26).toFixed(0) }}
          >
            {ch}
          </span>
        );
      })}
      </span>
      {wi < all.length - 1 ? ' ' : ''}
    </span>
  ));
}
/** Eski yağlıboya son (eller, bugün, perde, davet, kod ipi): T.hands tanımlı değilse kurulmaz, yüklenmez. */
const OLD = Boolean(T.hands);

/** CSS değişkenini yalnızca değeri değiştiyse yazar (aynı değeri yazmak bile alt ağacın stilini yeniden hesaplatır). */
function put(node, name, value) {
  const cache = node._put || (node._put = {});
  if (cache[name] === value) return;
  cache[name] = value;
  node.style.setProperty(name, value);
}

/** Dünya filminin toplam süresi (sn) ve zaman eğrisi (story.js WORLD_TIME): doğrusal film konumu (0..1) -> gösterilen konum (0..1). */
const WORLD_DUR = VIDEOS.world.reduce((a, c) => a + c.dur, 0);
function warpWorld(t) {
  const k = WORLD_TIME;
  if (!k || k.length < 2 || !(WORLD_DUR > 0)) return t;
  const s = t * WORLD_DUR;
  if (s <= k[0][0] || s >= k[k.length - 1][0]) return t;
  for (let i = 1; i < k.length; i++) {
    if (s <= k[i][0]) {
      const [a0, b0] = k[i - 1];
      const [a1, b1] = k[i];
      return (b0 + ((s - a0) / (a1 - a0)) * (b1 - b0)) / WORLD_DUR;
    }
  }
  return t;
}
const INK_FULL = 114; // inkReveal.js ile aynı: tamamı yazılmış

/** Görseli ekrana "cover" ile oturtur; fx/fy odağı belirler. */
function cover(iw, ih, vw, vh, fx = 0.5, fy = 0.5) {
  const s = Math.max(vw / iw, vh / ih);
  const w = iw * s;
  const h = ih * s;
  return { x: (vw - w) * fx, y: (vh - h) * fy, w, h };
}

/**
 * Telefon: film ekran yüksekliğinin %72'sini kaplar, yanlardan taşar (kapsayıcı keser).
 * Yatay konumu sahneye göre kayar (focusFilm); üst ve alt kenarı CSS ile laciverte yumuşar.
 */
function phoneRect(iw, ih, vw, vh) {
  const h = vh; // ekranı doldurur; yalnızca yanlardan kırpılır
  const w = iw * (h / ih);
  return { x: (vw - w) / 2, y: 0, w, h };
}

function place(el, r) {
  el.style.left = `${r.x}px`;
  el.style.top = `${r.y}px`;
  el.style.width = `${r.w}px`;
  el.style.height = `${r.h}px`;
}

function setVis(el, on) {
  if (!el || el._on === on) return;
  el._on = on;
  el.style.visibility = on ? 'visible' : 'hidden';
}

/**
 * Yumuşak açılış: sahne ortadan, kenarı tüylü bir daire olarak büyür (t=0 hiç, t=1 tamamen açık).
 * Arkadaki sahne aynı anda yaklaşıp bulanıklaştığı için kamera öbür sahneye "girer".
 */
function irisMask(el, t) {
  if (t >= 1) {
    if (el._mask !== 'none') el.style.webkitMaskImage = el.style.maskImage = 'none';
    el._mask = 'none';
    return;
  }
  const e = ease(t);
  const r = e * 118 - 14; // vmax
  const img = `radial-gradient(circle at 50% 52%, #000 ${r.toFixed(2)}vmax, transparent ${(r + 22).toFixed(2)}vmax)`;
  if (el._mask === img) return;
  el._mask = img;
  el.style.webkitMaskImage = el.style.maskImage = img;
}

/** Bir sahneye derinlik verir: --z ölçeği (CSS dönüşümüyle çarpılır) ve isteğe bağlı süzgeç. */
function depth(el, z, filter) {
  const zs = z.toFixed(4);
  if (el._z !== zs) {
    el._z = zs;
    put(el, '--z', zs);
  }
  const f = filter || 'none';
  if (el._f !== f) {
    el._f = f;
    el.style.filter = f;
  }
}

/** Soğuk "Bugün" görünümü: g = 0 renkli, g = 1 gri ve sert. */
const coldGrade = (g, blur = 0) => {
  const parts = [];
  if (g > 0.002) parts.push(`grayscale(${(0.85 * g).toFixed(3)}) contrast(${(1 + 0.18 * g).toFixed(3)}) brightness(${(1 - 0.12 * g).toFixed(3)})`);
  if (blur > 0.05) parts.push(`blur(${blur.toFixed(2)}px)`);
  return parts.join(' ');
};

/**
 * Görseli ekrana sığdırır (telefon: dikeyde fy konumunda). zoom 1'den büyükse yanlardan
 * biraz taşar (kapsayıcı keser); böylece film ekranın küçük bir şeridi gibi kalmaz.
 */
function contain(iw, ih, vw, vh, fy = 0.4, zoom = 1) {
  const s = Math.min(vw / iw, vh / ih) * zoom;
  const w = iw * s;
  const h = ih * s;
  return { x: (vw - w) / 2, y: (vh - h) * fy, w, h };
}

/**
 * Yeni hikâye: tek sabit sahne. Büyük kısmı kesintisiz bir "dünya" filmidir;
 * kaydırdıkça kare dizisi ilerler. Zamanlama src/content/story.js içinde;
 * burada yalnızca yerleşim ve çizim var.
 */
export default function Story({ verses, ui, lang }) {
  const [reduced] = useState(() => window.matchMedia(REDUCED_MOTION_QUERY).matches);
  return reduced ? (
    <StoryFlat verses={verses} ui={ui} lang={lang} />
  ) : (
    <StoryPinned verses={verses} ui={ui} lang={lang} />
  );
}

function StoryPinned({ verses, ui, lang }) {
  const rootRef = useRef(null);
  const [ready, setReady] = useState(false);
  const readyRef = useRef(false);
  const labelsRef = useRef(ui.flowSteps);
  labelsRef.current = ui.flowSteps;

  useEffect(() => {
    const root = rootRef.current;
    const q = (sel) => root.querySelector(sel);
    const el = {
      stage: q('.story__stage'),
      title: q('.story__title'),
      brand: q('.story__brand'),
      rails: q('.story__rails'),
      lede: q('.story__lede'),
      worldWrap: q('.s-world'),
      worldStill: q('.s-world .film__still'),
      worldCanvas: q('.s-world canvas'),
      openM: q('.s-world .film__open'),
      fill: q('.story__fill'),
      frame: q('.story__frame'),
      ellerWrap: q('.s-eller'),
      ellerStill: q('.s-eller .film__still'),
      ellerCanvas: q('.s-eller canvas'),
      perdeWrap: q('.s-perde'),
      perdeCanvas: q('.s-perde canvas'),
      davetWrap: q('.s-davet'),
      davetStill: q('.s-davet .film__still'),
      davetCanvas: q('.s-davet canvas'),
      inisWrap: q('.s-inis'),
      inisImg: q('.s-inis img'),
      pixel: q('.story__pixel'),
      dust: q('.story__dust'),
      tear: q('.film__tear'),
      rope: q('.story__rope'),
      ropeTag: q('.rope__tag'),
      scan: q('.story__scan'),
      tint: q('.story__tint'),
      dim: q('.story__dim'),
      card: q('.story__card'),
      orn: q('.orn'),
      ornWalked: q('.orn__walked'),
      ornMail: q('.orn__mail'),
      chapter: q('.story__chapter'),
      chapterN: q('.story__chapter-n'),
      chapterT: q('.story__chapter-t'),
      ribbon: q('.story__ribbon'),
      flash: q('.story__flash'),
      leak: q('.story__leak'),
      ribbonPaths: [...root.querySelectorAll('.story__ribbon path')],
      anchor: q('#join'),
      embers: q('.story__embers'),
      how: [...root.querySelectorAll('.story__how')].map((node) => ({ node, items: [...node.querySelectorAll('li, .story__how-title')] })),
    };
    const verseEls = {};
    root.querySelectorAll('[data-v]').forEach((node) => {
      verseEls[node.dataset.v] = { block: node, lines: [...node.querySelectorAll('.verse__line')] };
    });

    const mobileQuery = window.matchMedia(MOBILE_QUERY);
    let g = null; // geometri
    let p = 0; // çizilen (yumuşatılmış) konum
    let pTarget = 0; // kaydırma çubuğunun gerçek konumu
    let trigger = null;
    const films = {};
    const shots = [...root.querySelectorAll('.shot')];
    const lastT = { world: 0, perde: 0, eller: 0, davet: 0 };
    const dust = createDust(el.dust);
    const embers = el.embers ? createEmbers(el.embers) : null;
    const ember = { amt: 0, focus: 0, fx: 0.5, fy: 0.5 }; // render hesaplar, tick çizer (kaydırma dursa da süzülür)
    const pixelate = createPixelate(el.pixel);

    /* ----- film kareleri ----- */
    const bootFilm = (key, canvas, still) => {
      const spec = FILMS[key];
      const seq = createFrameSequence({
        base: mobileQuery.matches ? spec.small : spec.base,
        count: spec.count,
        canvas,
        onReady: () => {
          canvas.classList.add('is-ready');
          if (still) still.style.visibility = 'hidden';
          seq.draw(lastT[key]);
        },
      });
      films[key] = seq;
      return seq;
    };
    const bootLongFilm = (key, canvas, still) => {
      const spec = FILMS[key];
      const phone = mobileQuery.matches && spec.phone;
      const seq = createWorldFilm({
        base: phone ? spec.phone.base : mobileQuery.matches ? spec.small : spec.base,
        // Telefon: yalnızca konumun çevresindeki kareler bellekte tutulur (ileri 36, geri 20; 44'ten uzaktakiler bırakılır).
        ...(mobileQuery.matches ? { lookahead: 36, lookback: 20, keep: 44 } : {}),
        count: spec.count,
        joins: spec.joins,
        canvas,
        onFirst: () => {
          canvas.classList.add('is-ready');
          if (still) still.style.visibility = 'hidden';
          seq.draw(lastT[key]);
        },
      });
      films[key] = seq;
      return seq;
    };
    // Dünya filmi: bilgisayarda da telefonda da kare dizisi (filmPlayer). Video kullanılmaz: geri kaydırırken
    // <video> her adımda yeniden sarılıyor ve donuyordu.
    const worldSpec = mobileQuery.matches ? FILMS.world.phone : FILMS.world.desk;
    const world = createFilmPlayer({
      base: worldSpec.base,
      count: worldSpec.count,
      canvas: el.worldCanvas,
      ...(mobileQuery.matches ? { ahead: 14, behind: 6, downloads: 6, decodes: 2 } : {}),
      onFirst: () => {
        el.worldCanvas.classList.add('is-ready');
        if (el.worldStill) el.worldStill.style.visibility = 'hidden';
      },
    });
    films.world = world;
    world.load();
    // Perde: birleşimden önceki son kare (pelerin ekranı kaplamış). Kesmenin kaydırma konumu, birleşim karesinin yarım kare öncesidir.
    const curtain = el.tear
      ? createCurtain(el.tear, `${worldSpec.base}/${String(worldSpec.join - 1).padStart(3, '0')}.webp`, { w: worldSpec.w, h: worldSpec.h, folds: mobileQuery.matches ? 4 : 7 })
      : null;
    const howAt = T.verse6[2] + (HOW.at - 25.0); // verse6 söndükten hemen sonra (kaydırılmış zaman çizgisinde)
    const cutAt = WORLD_SPAN[0] + ((worldSpec.join - 0.5) / (worldSpec.count - 1)) * (WORLD_SPAN[1] - WORLD_SPAN[0]);
    const perde = OLD ? bootLongFilm('perde', el.perdeCanvas, null) : null;
    const eller = OLD ? bootFilm('eller', el.ellerCanvas, el.ellerStill) : null;
    const davet = OLD ? bootFilm('davet', el.davetCanvas, el.davetStill) : null;

    const modes = { world: 'frames', perde: 'frames' };
    const videos = {};
    const toFrames = (key, film) => {
      if (modes[key] === 'frames') return;
      modes[key] = 'frames';
      videos[key]?.destroy();
      film.load();
      render();
    };
    const clipsFor = (key) => (mobileQuery.matches ? VIDEOS_MOBILE[key] : VIDEOS[key]) || [];
    const canVideo = typeof HTMLVideoElement !== 'undefined';
    if (OLD && canVideo && clipsFor('perde').length > 0) {
      modes.perde = 'video';
      videos.perde = createScrollVideo({
        clips: clipsFor('perde'),
        container: el.perdeWrap,
        onError: () => toFrames('perde', perde),
      });
      videos.perde.load();
    }
    const t0 = setTimeout(() => eller?.load(), 4000);
    const t1 = setTimeout(() => {
      if (modes.perde === 'frames') perde?.load();
    }, 7000);
    const t2 = setTimeout(() => davet?.load(), 9000);

    /* ----- yerleşim: ekran boyutuna bağlı her şey burada ----- */
    const layout = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const mobile = mobileQuery.matches;
      g = { vw, vh, mobile, filmRects: {}, nodes: {}, baked: {} };

      el.root = root;
      root.style.height = `${(L + 1) * vh}px`;
      el.stage.style.height = `${vh}px`;
      el.anchor.style.top = `${T.ready * vh}px`;
      dust.resize(vw, vh);
      embers?.resize(vw, vh, mobile);
      pixelate.resize(vw, vh);

      [
        [el.worldWrap, FILMS.world, 'world'],
        [el.ellerWrap, FILMS.eller, 'eller'],
        [el.perdeWrap, FILMS.perde, 'perde'],
        [el.davetWrap, FILMS.davet, 'davet'],
      ].filter(([wrap]) => wrap).forEach(([wrap, spec, key]) => {
        // Telefonda film dikeyde ortalanır, yalnızca yanlardan hafifçe (yaklaşık %23) kırpılır.
        // Dikey telefon kareleri (spec.phone) ekranı cover ile kaplar; odak karede gömülü olduğu için yatay kaydırma yok.
        const baked = mobile && spec.phone && modes[key] === 'frames';
        const r = baked
          ? cover(spec.phone.w, spec.phone.h, vw, vh, 0.5, 0.5)
          : mobile ? phoneRect(spec.w, spec.h, vw, vh) : cover(spec.w, spec.h, vw, vh, 0.5, 0.5);
        g.filmRects[key] = r;
        g.baked[key] = baked;
        // Dikey telefon klibi varsa video ekranı tamamen kaplar (cover, odak ortada).
        const portrait = mobile && modes[key] === 'video' && VIDEOS_MOBILE[key]?.length > 0;
        const rv = portrait ? cover(VIDEO_MOBILE_SIZE.w, VIDEO_MOBILE_SIZE.h, vw, vh, 0.5, 0.5) : r;
        g.nodes[key] = [...wrap.querySelectorAll('.film__still, canvas')];
        g.nodes[key].forEach((n) => place(n, r));
        wrap.querySelectorAll('video').forEach((n) => place(n, rv));
      });

      // Telefon açılışı: dikey açılış resmindeki yolcuyu (küçük, altta) filmin ilk karesindeki yolcuya (boydan boya) taşıyan ölçek ve merkez.
      g.openFit = null;
      if (g.baked.world) {
        const OPEN = { w: 900, h: 1600, x: 0.34, top: 0.508, feet: 0.985 }; // acilis-pelerin-m.jpg içinde yolcu (baş hizası, baş üstü, ayak)
        const FRAME = { x: 0.285, top: 0.105, feet: 1.02 }; // world7m 6. karede yolcu (kamera yaklaşmış, ayaklar kadraj dışında)
        const r = g.filmRects.world;
        const so = Math.max(vw / OPEN.w, vh / OPEN.h);
        const iw = OPEN.w * so;
        const ih = OPEN.h * so;
        const sx = (vw - iw) / 2 + OPEN.x * iw;
        const sy = vh - ih + OPEN.feet * ih;
        const tx = r.x + FRAME.x * r.w;
        const ty = r.y + FRAME.feet * r.h;
        const s = ((FRAME.feet - FRAME.top) * r.h) / ((OPEN.feet - OPEN.top) * ih);
        if (s > 1.05) g.openFit = { s, ox: (tx - sx * s) / (1 - s), oy: (ty - sy * s) / (1 - s) };
      }

      // İniş görseli: ekran genişliğinde; dar ekranda en az 2,4 ekran boyu olacak kadar büyür ve yanlardan kırpılır (ip ve zarf ortada).
      if (el.inisImg) {
        const ratio = DESCENT.h / DESCENT.w;
        const ih = Math.max(vw * ratio, vh * 2.4);
        const iw = ih / ratio;
        place(el.inisImg, { x: (vw - iw) / 2, y: 0, w: iw, h: ih });
        // Telefon: görselin altında zarftan sonra az yer var; iniş, zarf ekranın %58'ine gelene kadar sürer (alttaki boşluk sahnenin siyahıdır).
        g.inisTravel = mobile && DESCENT.envelope ? Math.max(ih - vh, DESCENT.envelope.y * (iw / DESCENT.w) - vh * 0.58) : ih - vh;
        g.inisScale = iw / DESCENT.w;
        g.inisX = (vw - iw) / 2;
      }
    };

    /* Telefon: filmin ekran ortasına gelen yatay noktası (0..1) sahneye göre kayar. */
    const focusFilm = (key, t) => {
      if (!g || !g.mobile || g.baked[key]) return;
      const kf = MOBILE_FOCUS[key];
      const r = g.filmRects[key];
      if (!kf || !r) return;
      let fx = kf[kf.length - 1][1];
      for (let i = 0; i < kf.length; i++) {
        if (t <= kf[i][0]) {
          if (i === 0) fx = kf[0][1];
          else {
            const [t0, f0] = kf[i - 1];
            const [t1, f1] = kf[i];
            const u = ease((t - t0) / (t1 - t0));
            fx = f0 + (f1 - f0) * u;
          }
          break;
        }
      }
      const x = Math.min(0, Math.max(g.vw - r.w, g.vw / 2 - fx * r.w));
      g.nodes[key].forEach((n) => { n.style.left = `${x}px`; });
    };

    /* ----- çizim: p'ye göre her şeyin durumu ----- */
    const render = () => {
      if (!g) return;
      const { vw, vh } = g;

      // Süsler: çerçeve çizilir, mektup yolda ilerler, kartpostalda silinir
      if (el.orn) {
        const d = seg(p, 0.3, 3.2);
        const fade = 1 - seg(p, T.card[0] - 0.7, T.card[0] - 0.1);
        put(el.orn, '--d', d.toFixed(3));
        el.orn.style.opacity = d > 0.001 ? fade.toFixed(3) : '0';
        const rp = seg(p, 0.4, T.card[0] - 0.8);
        el.ornWalked.style.strokeDasharray = `${rp.toFixed(4)} 1`;
        const routeW = vw * 0.84;
        const ang = (Math.atan(routeSlope(rp) / routeW) * 180) / Math.PI;
        el.ornMail.style.transform = `translate(${(rp * routeW).toFixed(1)}px, ${routeY(rp).toFixed(1)}px) rotate(${ang.toFixed(1)}deg)`;
      }

      // Hasır ip: bütün sahnelerde sol kenarda kesintisiz iner; zarf ipe bağlı olarak aşağı yürür, kartta silinir.
      if (el.rope) {
        const ropeFade = 1 - seg(p, T.card[0] - 0.7, T.card[0] - 0.1);
        el.rope.style.opacity = ropeFade.toFixed(3);
        setVis(el.rope, ropeFade > 0.001);
        put(el.rope, '--ry', `${(p * 150).toFixed(1)}px`);
        const tagY = lerp(0.2, 0.8, clamp(p / (T.card[0] - 0.8)));
        const sway = Math.sin(p * 2.4) * 4;
        el.ropeTag.style.transform = `translateY(${(tagY * vh).toFixed(1)}px) rotate(${sway.toFixed(2)}deg)`;
      }

      // Başlık
      const titleOut = seg(p, ...T.title);
      setVis(el.title, titleOut < 1);
      // Telefon: ekranın çevresindeki ince çerçeve açılışta durur, kaydırınca çizilen çerçeve (orn) aynı yerden devralır.
      if (el.frame) {
        el.frame.style.opacity = String(1 - ease(seg(p, 2.8, 3.4)));
        setVis(el.frame, p < 3.4);
      }
      if (el.fill) {
        const of = seg(p, 0.3, 1.1);
        el.fill.style.opacity = String(1 - ease(of));
        setVis(el.fill, of < 1);
      }
      if (el.openM) {
        // Dikey kareler: açılış resmi yolcuya doğru yaklaşır ve yolcu, filmin ilk karelerindeki yolcuyla aynı boya ve yere gelince söner
        // (iki farklı boyda yolcu üst üste binmez). Yolcu henüz dönmeden (kare ~7) biter.
        const fit = g.openFit;
        const om = fit ? seg(p, 0.3, 0.62) : seg(p, 0.3, 1.1);
        const oz = fit ? ease(seg(p, 0.3, 0.56)) : om;
        el.openM.style.opacity = String(1 - ease(fit ? seg(p, 0.46, 0.62) : om));
        if (fit) el.openM.style.transformOrigin = `${fit.ox.toFixed(1)}px ${fit.oy.toFixed(1)}px`;
        el.openM.style.transform = `scale(${(1 + (fit ? fit.s - 1 : 0.1) * oz).toFixed(4)})`;
        setVis(el.openM, om < 1);
      }
      // Marka imzası, ray çizgileri, alt başlık ve düğme başlıkla birlikte söner.
      const heroFade = seg(p, T.title[0], T.title[0] + (T.title[1] - T.title[0]) * 0.7);
      for (const h of [el.brand, el.rails, el.lede]) {
        if (!h) continue;
        h.style.opacity = String(1 - ease(heroFade));
        setVis(h, heroFade < 1);
      }
      put(el.title, '--tt', ease(titleOut).toFixed(3));

      // Bölüm yazısı: bölümün başında dev, ince çizgili bir başlık belirip siliniyor
      let chapterOn = null;
      for (const stop of STORY_STOPS) {
        if (stop.id === 'sky' || stop.id === 'postcard') continue;
        const t0 = stop.startAt * L;
        if (CHAPTER_WORDS && p >= t0 - 0.2 && p <= t0 + (stop.wordLen ?? 0.75) + 0.6) chapterOn = { stop, t0 };
      }
      if (el.chapter) {
        if (chapterOn) {
          const { stop, t0 } = chapterOn;
          const label = (labelsRef.current && labelsRef.current[stop.id]) || '';
          if (el.chapter.dataset.id !== stop.id || el.chapterT.textContent !== label) {
            el.chapter.dataset.id = stop.id;
            el.chapterN.textContent = stop.numeral;
            el.chapterT.textContent = label;
          }
          // Kısa görünür (yaklaşık 1,5 ekran): sahnenin ilk planında belirir, kamera konuya yaklaşmadan silinir.
          const hold = stop.wordLen ?? 0.75;
          const inn = seg(p, t0 - 0.1, t0 + 0.4);
          const out = seg(p, t0 + hold, t0 + hold + 0.5);
          const vis = ease(inn) * (1 - ease(out));
          el.chapter.style.opacity = vis.toFixed(3);
          put(el.chapter, '--cx', `${((1 - inn) * 60 - out * 40).toFixed(1)}px`);
          setVis(el.chapter, vis > 0.01);
        } else {
          el.chapter.style.opacity = '0';
          setVis(el.chapter, false);
        }
      }

      // Gökkuşağı kurdelesi: dünya filminden soğuk "Bugün" sahnesine geçerken ekranı yatay geçer
      // Açılış -> Iris: kurdele ekranı bir fırça darbesi gibi geçer, arkasından ışık boyar;
      // kesme ışığın altında olur, ardından ışık soldan sağa çekilip Iris'i açar.
      // Telefonda (kare dizisi) kesme biraz daha geç bir karede: pencere o kareye kaydırılır.
      const rShift = T.ribbon1 && FILMS.world.joins?.length
        ? T.world[0] + (FILMS.world.joins[0] / (FILMS.world.count - 1)) * (T.world[1] - T.world[0]) - RIBBON_CUT
        : 0;
      // Masaüstünde (video) açılış pelerinin altında doğrudan mermer Iris'e geçer: kurdele ve ışık yalnızca telefondaki eski kare dizisinde.
      // Telefonda da (world7 kare dizisi) zarf sahnesi yok: T.ribbon1 tanımlı değilken kurdele ve ışık hiç çıkmaz; pelerin -> Iris geçişini kare dizisinin birleşimi (joins[0]) yapar.
      const x1 = !T.ribbon1 ? 0 : seg(p, T.ribbon1[0] + rShift, T.ribbon1[1] + rShift);
      const RIB = 0.42; // kurdelenin ekranı geçtiği pay (x1 cinsinden)
      if (el.ribbon) {
        const on = x1 > 0.001 && x1 < RIB + 0.06;
        setVis(el.ribbon, on);
        if (on) {
          el.ribbonPaths.forEach((path, i) => {
            const lag = Math.abs(i - 3) * 0.022; // ortadaki renk önde: fırça ucu sivri
            const rr = clamp(x1 / RIB - lag);
            path.style.strokeDashoffset = String((0.38 - rr * 1.38).toFixed(4));
          });
        }
      }
      if (el.flash) {
        // Işık kenarı kurdelenin hemen arkasından gelir (wa), sonra arka kenar (wb) çekilir.
        const head = clamp(x1 / RIB) * 1.38 - 0.08;
        const wa = head * 100 - 6;
        const wb = lerp(-36, 135, ease(seg(x1, 0.5, 0.8))); // kesme (x1≈0,49) örtülü; ışık erkenden çekilir, boş krem an kısa kalır
        const op = x1 > 0.001 && x1 < 0.999 ? 0.9 * (1 - seg(x1, 0.74, 0.84)) : 0;
        el.flash.style.opacity = op.toFixed(3);
        if (op > 0) {
          put(el.flash, '--wa', `${wa.toFixed(1)}%`);
          put(el.flash, '--wb', `${wb.toFixed(1)}%`);
        }
      }

      // Dünya: zarf, mühür, Iris, yolcu, vadi, atlı, yazan kadın. Tek, kesintisiz film.
      // Zaman eğrisi (WORLD_TIME): yazıcı klibinin karanlık girişi hızlı geçer. Video ve kare dizisinde aynı eğri.
      const wt = warpWorld(seg(p < cutAt ? p : Math.max(cutAt + 0.001, p - HOLD), ...WORLD_SPAN));
      lastT.world = wt;
      world.draw(wt);
      focusFilm('world', wt);

      // Pelerin -> Iris: kesmeden hemen önce aynı kare tuvale biner, kesme onun altında olur, Iris ilk karesinde bekler;
      // perde HOLD boyunca iki yana açılır, tamamen açılınca film kaldığı yerden yürür.
      if (curtain) {
        const shown = curtain.ready() ? seg(p, cutAt - 0.05, cutAt - 0.005) : 0;
        const open = seg(p, cutAt + CURTAIN.rest, cutAt + HOLD);
        const on = shown > 0 && open < 1;
        setVis(el.tear, on);
        if (on) {
          el.tear.style.opacity = shown.toFixed(3);
          curtain.draw(open);
        }
      }
      setVis(el.worldWrap, p < (OLD ? T.hands[1] + 0.1 : T.inis[0] + 0.7));

      // Ova -> atlı: resim kenarlardan piksel tozuna kapanır, kesme tam kapalıyken olur, toz ortadan açılır.
      {
        const span = T.world[1] - T.world[0];
        let at = -1;
        if (FILMS.world.joins?.[2] != null) at = T.world[0] + (FILMS.world.joins[2] / (FILMS.world.count - 1)) * span;
        const dc = at < 0 ? 0 : p < at ? ease(seg(p, at - 0.55, at - 0.07)) : 1 - ease(seg(p, at + 0.07, at + 0.55));
        setVis(el.dust, dc > 0.001);
        if (dc > 0.001) dust.draw(dc);
      }

      if (OLD) {
        // Eller: ortadan yumuşak bir daireyle açılır; arkadaki dünya yaklaşıp bulanıklaşır,
        // eller de biraz yakından gelip yerine oturur (kamera öbür sahneye girer).
        const he = seg(p, ...T.hands);
        const hz = ease(he);
        irisMask(el.ellerWrap, he);
        if (p < T.hands[1] + 0.1) depth(el.worldWrap, 1 + 0.2 * hz, hz > 0.01 ? `blur(${(7 * hz).toFixed(2)}px) brightness(${(1 + 0.12 * hz).toFixed(3)})` : '');
        const et = seg(p, ...T.handsFilm);
        lastT.eller = et;
        eller.draw(et);
        focusFilm('eller', et);
        const td = ease(seg(p, ...T.today));
        depth(el.ellerWrap, 1.1 - 0.1 * hz, coldGrade(td, 4 * (1 - hz)));
        // Perde, ellerin üstüne kısa bir çapraz geçişle biner; o bitene kadar eller altta kalır.
        // Uzun tutulur: perdenin koyu ilk kareleri gri ellerle karışır, ekran kararmadan pelerin gelir.
        const pIn = ease(seg(p, T.perde[0] - 0.05, T.perde[0] + 0.85));
        setVis(el.ellerWrap, p > T.hands[0] - 0.05 && p < T.perde[0] + 0.9);
        // Soğuk katmanlar (tarama, mavi örtü) perde açılırken yavaşça kalkar, bir anda değil.
        const coldOff = 1 - ease(seg(p, T.perde[0], T.perde[0] + 1.1));
        const tintOff = 1 - ease(seg(p, T.perde[0], T.perde[0] + 0.45)); // koyu örtü daha erken kalkar
        el.scan.style.opacity = String(td * 0.55 * coldOff);
        el.tint.style.opacity = String(td * 0.35 * tintOff);
        setVis(el.scan, td > 0 && coldOff > 0);
        setVis(el.tint, td > 0 && coldOff > 0);

        // Pelerin savrulur, perde açılır, sıcak pencere görünür.
        // Perde soğuk griyle başlar; renk pelerin savruldukça yavaşça geri gelir.
        const pt = seg(p, ...T.perde);
        lastT.perde = pt;
        if (modes.perde === 'video') videos.perde.draw(pt);
        else perde.draw(pt);
        const pGrade = td * (1 - ease(seg(p, T.perde[0] + 0.15, T.perde[0] + 1.5)));
        const dOpen = ease(seg(p, T.perde[1] - 0.6, T.perde[1] + 0.1));
        el.perdeWrap.style.opacity = pIn >= 1 ? '' : pIn.toFixed(3);
        // Perdenin ilk kareleri koyu lacivert: griye çekilip biraz aydınlatılır ki
        // gri "Bugün" sahnesinden kararmadan geçsin; renk pelerinle birlikte döner.
        const pf = [];
        if (pGrade > 0.002) pf.push(`grayscale(${(0.85 * pGrade).toFixed(3)}) brightness(${(1 + 0.3 * pGrade).toFixed(3)})`);
        if (dOpen > 0.01) pf.push(`blur(${(5 * dOpen).toFixed(2)}px)`);
        depth(el.perdeWrap, 1 + 0.09 * dOpen, pf.join(' '));
        setVis(el.perdeWrap, p >= T.perde[0] - 0.05 && p < T.perde[1] + 0.4);

        // Bugün: resim iri piksellere dağılır (her şey anında, dijital). Davet'e geçerken pikseller küçülür, boya geri açılır.
        {
          const openPx = ease(seg(p, T.perde[0] + 0.1, T.perde[0] + 1.3));
          const amt = td * (1 - openPx);
          const cell = Math.round(lerp(1, vw < 768 ? 24 : 40, amt));
          let shown = false;
          if (cell >= 3) {
            const ellerSrc = el.ellerCanvas.classList.contains('is-ready') ? el.ellerCanvas : el.ellerStill;
            const perdeSrc = modes.perde === 'video' && videos.perde ? videos.perde.current() : el.perdeCanvas;
            shown = pixelate.draw(
              [
                { node: ellerSrc, alpha: p < T.perde[0] + 0.9 ? 1 : 0 },
                { node: perdeSrc, alpha: pIn },
              ],
              cell,
            );
            if (shown) el.pixel.style.filter = coldGrade(td * coldOff);
          }
          setVis(el.pixel, shown);
        }

        // Davet: perdenin içinden geçilir; pencere yakından, bulanık gelip yerine oturur, el yazar
        el.davetWrap.style.opacity = String(dOpen);
        depth(el.davetWrap, 1.1 - 0.1 * dOpen, dOpen < 0.995 ? `blur(${(5 * (1 - dOpen)).toFixed(2)}px)` : '');
        const dt = seg(p, ...T.davetFilm);
        lastT.davet = dt;
        davet.draw(dt);
        focusFilm('davet', dt);
        setVis(el.davetWrap, p > T.perde[1] - 0.62);
      } else {
        setVis(el.scan, false);
        setVis(el.tint, false);
        setVis(el.pixel, false);
      }

      // İniş: görsel at klibinin son karesinin üstüne hafif yakından biner (geri çekilen kamera), sonra aşağı kayar; zarf ekrana gelince durur.
      if (el.inisWrap && T.inis) {
        const di = seg(p, T.inis[0], T.inis[0] + 0.5);
        setVis(el.inisWrap, di > 0);
        if (di > 0) {
          el.inisWrap.style.opacity = di >= 1 ? '' : ease(di).toFixed(3);
          // Kayma çapraz geçiş biter bitmez tam hızla başlar, zarfa yaklaşırken yavaşlayıp durur.
          // "Nasıl işliyor" boyunca iniş karanlıkta bekler: konumdan o aralık çıkarılır.
          const pd = p < howAt ? p : Math.max(howAt, p - HOW.len);
          const ut = seg(pd, T.inis[0] + 0.35, T.inis[1] - HOW.len);
          const u = lerp(ut, 1 - (1 - ut) * (1 - ut), 0.65);
          const zoom = 1; // görselin ilk ekranı at klibinin gerçek son karesi: ölçek farkı yok
          // Kart çıkarken zarf aşağı çekilir (kartın arkasında kalır).
          const sink = ease(seg(p, T.card[0], lerp(T.card[0], T.card[1], 0.9))) * vh * CARD_SINK;
          el.inisImg.style.transform = `translate3d(0, ${(-(g.inisTravel || 0) * u + sink).toFixed(1)}px, 0) scale(${zoom.toFixed(4)})`;
          // Kül ve kıvılcım: son heykellerden sonra başlar, zarfa yaklaştıkça yoğunlaşıp zarfın çevresine toplanır.
          ember.amt = ease(seg(u, 0.66, 0.93));
          ember.focus = ease(seg(u, 0.86, 1)) * (1 - 0.6 * ease(seg(p, ...T.card)));
          if (DESCENT.envelope) {
            ember.fx = clamp(((g.inisX || 0) + DESCENT.envelope.x * (g.inisScale || 1)) / vw);
            ember.fy = clamp((DESCENT.envelope.y * (g.inisScale || 1) - (g.inisTravel || 0) * u + sink) / vh, 0.2, 0.85);
          }
        } else {
          ember.amt = 0;
        }
      }

      // Klip birleşimlerinde sıcak ışık sızıntısı: dünya filmi bildirir (video ya da kare dizisi)
      if (el.leak) {
        const gl = p < (OLD ? T.hands[1] : T.inis[0]) ? world.glow() : 0;
        el.leak.style.opacity = (gl * 0.8).toFixed(3);
        setVis(el.leak, gl > 0.005);
      }

      // Nasıl işliyor: üç adım sırayla belirir, okunacak kadar durur, zarf yaklaşmadan söner.
      {
        const half = HOW.len / 2;
        el.how.forEach(({ node, items }, k) => {
          const hp = p - howAt - k * half;
          const out = 1 - seg(hp, half - 0.42, half - 0.06);
          const on = hp > 0 && out > 0;
          setVis(node, on);
          if (!on) return;
          node.style.opacity = out.toFixed(3);
          items.forEach((item, i) => {
            const a = ease(seg(hp, 0.06 + i * 0.3, 0.34 + i * 0.3));
            item.style.opacity = a.toFixed(3);
            item.style.transform = `translateY(${((1 - a) * 0.5).toFixed(3)}em)`;
          });
        });
      }

      // Kart ve form
      // Kart zarfın arkasından yükselir: zarfın üst kenarı bir maske çizgisidir; kartın çizginin altında kalan kısmı görünmez.
      // Kart yükselirken zarf aşağı çekilir ve zemin siyaha döner; sonunda kart ortada, tamamen açıktır.
      const ct = seg(p, ...T.card);
      if (T.inis && DESCENT.envelope) {
        const cardH = (ct > 0 && el.card.offsetHeight) || vh * 0.7; // kart gizliyken ölçü okunmaz (her karede yerleşim hesabı yaptırır)
        const line0 = clamp(DESCENT.envelope.top * (g.inisScale || 1) - (g.inisTravel || 0), vh * 0.18, vh * 0.86); // zarfın üst kenarı (iniş bittiğinde)
        const line = line0 + ease(seg(ct, 0, 0.9)) * vh * CARD_SINK;
        const rise = ease(seg(ct, 0.04, 0.82));
        // Kart zarftan çıkarken zarfa sığacak kadar küçüktür, yükseldikçe asıl boyutuna büyür.
        const sc = g.mobile ? 1 : lerp(0.78, 1, ease(seg(ct, 0.3, 0.92)));
        const off = (1 - rise) * (line0 + (cardH * (g.mobile ? 1 : 0.78)) / 2 - vh / 2); // başta kartın üst kenarı çizgide: tamamı gizli
        const cut = (line - (vh / 2 + off - (cardH * sc) / 2)) / sc; // kartın görünen yüksekliği (üstten, kartın kendi ölçüsünde)
        const feather = (vh * 0.06) / sc;
        const mask = cut - feather >= cardH ? 'none' : `linear-gradient(to bottom, #000 ${Math.max(0, cut - feather).toFixed(1)}px, transparent ${Math.max(0, cut).toFixed(1)}px)`;
        if (el.card._mask !== mask) {
          el.card._mask = mask;
          el.card.style.webkitMaskImage = el.card.style.maskImage = mask;
        }
        el.dim.style.opacity = (0.8 * ease(seg(ct, 0.1, 0.9))).toFixed(3);
        el.card.style.opacity = String(clamp(ct / 0.06));
        el.card.style.transform = `translate(-50%, calc(-50% + ${off.toFixed(1)}px)) scale(${sc.toFixed(4)})`;
        setVis(el.card, ct > 0 && cut > 0);
      } else {
        const cd = ease(ct);
        el.dim.style.opacity = String(cd * 0.5);
        el.card.style.opacity = String(cd);
        el.card.style.transform = `translate(-50%, ${-50 + (1 - cd) * 8}%)`;
        setVis(el.card, cd > 0);
      }
      if (el.embers) setVis(el.embers, ember.amt > 0.001);
      // Telefon: alttaki mavi gölge karanlık zarf sahnesinde kalkar (zemin siyah kalsın).
      const scrim = (1 - ember.amt).toFixed(2);
      if (el.stage._scrim !== scrim) {
        el.stage._scrim = scrim;
        put(el.stage, '--scrim', scrim);
      }
      // Telefon: gölgenin rengi açılıştaki mavi perdede kobalt, mermer film başlayınca (pelerinden sonra) siyaha yakın.
      {
        const sd = OLD ? 0 : ease(seg(p, 1.5, 2.3));
        const rgb = `${Math.round(lerp(12, 5, sd))}, ${Math.round(lerp(54, 7, sd))}, ${Math.round(lerp(108, 12, sd))}`;
        if (el.stage._scrimRgb !== rgb) {
          el.stage._scrimRgb = rgb;
          put(el.stage, '--scrim-rgb', rgb);
        }
      }
      const isReady = p >= T.ready;
      if (isReady !== readyRef.current) {
        readyRef.current = isReady;
        setReady(isReady);
      }

      // Dizeler
      const writeBlock = (id, defs) => {
        const v = verseEls[id];
        if (!v) return;
        const n = v.lines.length;
        let from = Infinity;
        let out = 0;
        defs.forEach((d) => {
          from = Math.min(from, d[0]);
          out = Math.max(out, d[2]);
        });
        const op = p < from - 0.05 ? 0 : 1 - seg(p, out, out + 0.4);
        v.block.style.opacity = String(op);
        // Halo yazıdan önce belirmesin: mürekkep açıldıkça yavaşça gelir.
        put(v.block, '--halo', (seg(p, from, from + 0.7) * op).toFixed(3));
        setVis(v.block, op > 0.001);
        v.lines.forEach((line, i) => {
          const d = defs.length === n ? defs[i] : defs[0];
          const a = defs.length === n ? d[0] : lerp(d[0], d[1], i / n);
          const b = defs.length === n ? d[1] : lerp(d[0], d[1], (i + 1) / n);
          // Telefon: yazılma iki kat hızlı; dize tam yazılmış hâlde yaklaşık bir ekran kalır.
          const k = g && g.mobile ? 0.5 : 1;
          put(line, '--ink', String(seg(p, from + (a - from) * k, from + (b - from) * k) * INK_FULL));
        });
      };
      writeBlock('v0', [T.verse0]);
      writeBlock('v1', [T.verse1]);
      writeBlock('v2', [T.verse2]);
      writeBlock('v3', [T.verse3a, T.verse3b]);
      writeBlock('v4', [T.verse4]);
      writeBlock('v5', T.verse5a ? [T.verse5a, T.verse5b] : [T.verse5]);
      if (T.verse6) writeBlock('v6', [T.verse6]);
    };

    layout();
    render();
    let lastW = window.innerWidth;
    let lastH = window.innerHeight;
    const onResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      // Mobilde adres çubuğu yüzünden oluşan küçük yükseklik değişimleri yok sayılır.
      // Telefonda genişlik aynıyken yükseklik değişimi klavye ya da adres çubuğudur: sahne yeniden kurulursa sayfa boyu değişir ve form ekrandan kaçar.
      if (w === lastW && (mobileQuery.matches || Math.abs(h - lastH) < 120)) return;
      lastW = w;
      lastH = h;
      layout();
      render();
      ScrollTrigger.refresh();
    };
    window.addEventListener('resize', onResize);

    /* ----- kamera hissi: kaydırma hızıyla itiş, imleçle hafif derinlik ----- */
    let vel = 0;
    let push = 0;
    let tilt = 0;
    let mx = 0;
    let my = 0;
    let tmx = 0;
    let tmy = 0;
    const finePointer = window.matchMedia('(pointer: fine)').matches;
    const onPointer = (e) => {
      tmx = (e.clientX / window.innerWidth - 0.5) * 2;
      tmy = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    if (finePointer) window.addEventListener('pointermove', onPointer, { passive: true });
    /*
     * Kaydırma ataleti: sahne kaydırma çubuğunu birebir izlemez, her karede aradaki farkın
     * bir kısmını kapatır (üstel yaklaşma). Tekerlek "basamakları" yumuşar, film ve yazılar
     * süzülerek durur. Çok uzak atlamalarda (menüden bölüme gitmek) en fazla MAX_LAG ekran geride kalır.
     */
    const SMOOTH = mobileQuery.matches ? 0.3 : 0.11; // telefonda parmağın kendi ataleti var: sahne daha sıkı izler, geride kalıp bulanmaz. Masaüstü: // 60 kare/sn'de karede kapanan pay
    const MAX_LAG = 3;
    const tick = () => {
      const dr = Math.min(4, gsap.ticker.deltaRatio(60));
      if (embers && ember.amt > 0.001) embers.draw(ember.amt, performance.now() / 1000, ember.fx, ember.fy, ember.focus);
      let d = pTarget - p;
      if (Math.abs(d) > MAX_LAG) {
        p = pTarget - Math.sign(d) * MAX_LAG;
        d = pTarget - p;
      }
      const prev = p;
      if (Math.abs(d) > 0.0005) {
        p += d * (1 - Math.pow(1 - SMOOTH, dr));
        if (Math.abs(pTarget - p) <= 0.0005) p = pTarget;
        render();
      } else if (p !== pTarget) {
        p = pTarget;
        render();
      }
      // Hız: ekran/sn (yumuşatılmış konumdan; titremez)
      vel = vel * 0.8 + (((p - prev) * 60) / dr) * 0.2;

      const target = clamp(Math.abs(vel) / 7, 0, 1);
      push += (target - push) * 0.08;
      tilt += (clamp(vel / 10, -1, 1) - tilt) * 0.08;
      mx += (tmx - mx) * 0.06;
      my += (tmy - my) * 0.06;
      // Değerler yalnızca film katmanlarına yazılır: sahnenin köküne yazılınca her karede bütün sayfanın stili yeniden hesaplanıyordu.
      const still = (v2) => (Math.abs(v2) < 0.002 ? 0 : v2);
      const cam = [(still(push) * 0.06).toFixed(4), `${(still(tilt) * 0.8).toFixed(3)}deg`, still(mx).toFixed(3), still(my).toFixed(3)];
      for (const shot of shots) {
        if (shot.style.visibility === 'hidden') continue;
        put(shot, '--push', cam[0]);
        put(shot, '--tilt', cam[1]);
        put(shot, '--mx', cam[2]);
        put(shot, '--my', cam[3]);
      }
    };
    gsap.ticker.add(tick);

    trigger = ScrollTrigger.create({
      trigger: root,
      start: 'top top',
      end: 'bottom bottom',
      onUpdate: (self) => {
        pTarget = self.progress * L;
      },
    });
    // Sayfa ortadan açılırsa (yenileme) baştan oynatmadan oraya otur
    pTarget = p = trigger.progress * L;
    render();

    return () => {
      clearTimeout(t0);
      clearTimeout(t1);
      clearTimeout(t2);
      window.removeEventListener('resize', onResize);
      const safe = (fn) => {
        try {
          fn();
        } catch (e) {
          /* temizlik hatası diğer temizlikleri durdurmasın */
        }
      };
      safe(() => gsap.ticker.remove(tick));
      window.removeEventListener('pointermove', onPointer);
      Object.values(videos).forEach((v) => safe(() => v.destroy()));
      safe(() => trigger?.kill());
      Object.values(films).forEach((f) => safe(() => f.destroy()));
    };
  }, []);

  const v = verses;
  const heroLine = ui.heroLine;

  return (
    <section className="story" ref={rootRef} aria-label="Sent by Iris">
      <span className="story__anchor" id="join" aria-hidden="true" />
      <div className="story__stage">
        {/* Telefon: açılış resminin bulanık kopyası arkada durur; resim ekranı doldurmazsa boşluk kalmaz. */}
        <img className="story__fill" src={OPENING_STILL_M} alt="" aria-hidden="true" decoding="async" />
        <div className="story__frame" aria-hidden="true" />
        <div className="shot s-world">
          <picture>
            {/* Telefonda dünya filmi kare dizisinden oynar: ilk kare onunki, açılış görseli yalnızca masaüstünde. */}
            <source media="(max-width: 767px)" srcSet={`${FILMS.world.phone.base}/000.webp`} />
            <img className="film__still" src={OPENING_STILL} alt="" decoding="async" />
          </picture>
          <canvas />
          <canvas className="film__tear" aria-hidden="true" />
          <img className="film__open" src={OPENING_STILL_M} alt="" decoding="async" />
        </div>

        {OLD && (
          <>
            <div className="shot s-eller">
              <img className="film__still" src={ASSETS.yol[2].small} alt="" decoding="async" />
              <canvas />
            </div>

            <div className="shot s-perde">
              <canvas />
            </div>

            <div className="shot s-davet">
              <img className="film__still" src={ASSETS.davet.small} alt="" decoding="async" />
              <canvas />
            </div>
          </>
        )}

        {!OLD && (
          <div className="shot s-inis">
            <img src={typeof window !== 'undefined' && window.innerWidth * Math.min(2, window.devicePixelRatio || 1) >= 1700 && DESCENT.big ? DESCENT.big : DESCENT.src} alt="" decoding="async" loading="lazy" />
            <i className="inis__vig" aria-hidden="true" />
          </div>
        )}

        <canvas className="story__pixel" aria-hidden="true" />
        <canvas className="story__dust" aria-hidden="true" />
        <div className="story__leak" aria-hidden="true" />
        <div className="story__tint" aria-hidden="true" />
        <div className="story__scan" aria-hidden="true" />
        <div className="story__dim" aria-hidden="true" />
        <canvas className="story__embers" aria-hidden="true" />
        <GrainOverlay />
        <StoryOrnaments />
        {OLD && <div className="story__rope" aria-hidden="true">
          <i className="rope__strand" />
          <span className="rope__tag">
            <i className="rope__knot" />
            <svg viewBox="0 0 24 18" width="34" height="25">
              <rect x="1" y="1" width="22" height="16" rx="1.5" />
              <path d="M1.5 2l10.5 8L22.5 2" />
              <circle cx="12" cy="10.5" r="2.6" />
            </svg>
          </span>
        </div>}

        <div className="story__rails" aria-hidden="true">
          <i className="rail rail--v1" />
          <i className="rail rail--v2" />
          <i className="rail rail--h1" />
          <i className="rail rail--h2" />
          <span className="rail__scale">
            {RIBBON_COLORS.map((c) => <i key={c} style={{ background: c }} />)}
          </span>
          <span className="rail__star" />
        </div>
        <div className="story__hero">
          <h1 className="story__title" aria-label={heroLine}>
            {titleWords(heroLine)}
          </h1>
          <div className="story__lede">
            <p className="story__sub">{ui.heroSub}</p>
            <a className="story__cta" href="#join">
              <span>{ui.heroCta}</span>
              <i aria-hidden="true">→</i>
            </a>
          </div>
        </div>
        <p className="story__brand" aria-hidden="true"><Logo /></p>

        <p className="story__chapter" aria-hidden="true">
          <span className="story__chapter-n" />
          <span className="story__chapter-t" />
        </p>

        <div className="story__flash" aria-hidden="true" />

        <svg className="story__ribbon" viewBox="0 0 1000 600" preserveAspectRatio="none" aria-hidden="true">
          {RIBBON_COLORS.map((c, i) => (
            <path key={c} d={`M-40,${250 + i * 16} C 200,${90 + i * 16} 360,${520 + i * 16} 560,${330 + i * 16} S 880,${120 + i * 16} 1040,${300 + i * 16}`} pathLength="1" style={{ stroke: c }} />
          ))}
        </svg>

        <div data-v="v0" className={OLD ? 'verse-wrap verse-wrap--sky-low verse-wrap--iris' : 'verse-wrap verse-wrap--m verse-wrap--m-wide'}>
          <VerseBlock id="s0" side="left" lines={v[0]} />
        </div>
        <div data-v="v1" className={OLD ? 'verse-wrap verse-wrap--sky-low' : 'verse-wrap verse-wrap--m'}>
          <VerseBlock id="s1" side="left" lines={v[1]} />
        </div>
        <div data-v="v2" className={OLD ? 'verse-wrap verse-wrap--sea' : 'verse-wrap verse-wrap--m verse-wrap--m-top'}>
          <VerseBlock id="s2" side="left" lines={v[2]} />
        </div>
        <div data-v="v3" className={OLD ? 'verse-wrap verse-wrap--low' : 'verse-wrap verse-wrap--m'}>
          <VerseBlock id="s3" side={OLD ? 'center' : 'left'} lines={v[3]} />
        </div>
        <div data-v="v4" className={OLD ? 'verse-wrap verse-wrap--cold' : 'verse-wrap verse-wrap--m'}>
          <VerseBlock id="s4" side={OLD ? 'center' : 'left'} lines={OLD || !v[4] ? v[5].slice(0, 2) : v[4]} />
        </div>
        <div data-v="v5" className={OLD ? 'verse-wrap verse-wrap--sky' : 'verse-wrap verse-wrap--m verse-wrap--m-top'}>
          <VerseBlock id="s5" side="left" lines={v[5].slice(2)} finale />
        </div>
        {/* Mermer akış: "Şimdi söz yollanır…" son heykellerle zarf arasındaki karanlıkta ayrı bir beyit */}
        {!OLD && v[4] && (
          <div data-v="v6" className="verse-wrap verse-wrap--m verse-wrap--m-wide">
            <VerseBlock id="s6" side="left" lines={v[5].slice(0, 2)} />
          </div>
        )}

{ui.how && (
          <>
            <div className="story__how">
              <p className="story__how-title">{ui.howTitle}</p>
              <ol>
                {ui.how.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>
            <div className="story__how story__how--letters">
              <p className="story__how-title">{ui.letters.title}</p>
              <ul>
                {ui.letters.lines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          </>
        )}

        <div className="story__card" inert={!ready}>
          <PostcardForm lang={lang} disabled={!ready} />
        </div>
      </div>
    </section>
  );
}

/** Azaltılmış hareket: pin ve animasyon yok; tablolar ve dizeler düz akar. */
function StoryFlat({ verses, ui, lang }) {
  const v = verses;
  // Geniş ekranda 4K, dar ekranda hafif görsel
  const pick = (a) => (typeof window !== 'undefined' && window.innerWidth >= 1200 && a.big ? a.big : a.src);

  const panels = [
    { img: pick(ASSETS.kolos), lines: null, title: ui.heroLine },
    { img: ASSETS.plan.src, lines: v[0].concat(v[1]), tall: true },
    { img: pick(ASSETS.toprak), lines: v[2] },
    { img: pick(ASSETS.yol[0]), lines: v[3] },
    { img: pick(ASSETS.yol[2]), lines: (v[4] || []).concat(v[5].slice(0, 2)) },
    { img: pick(ASSETS.davet), lines: v[5].slice(2) },
  ];
  return (
    <section className="story-flat" aria-label="Sent by Iris">
      {panels.map((panel, i) => (
        <figure className={panel.tall ? 'flat__panel flat__panel--tall' : 'flat__panel'} key={i}>
          <img src={panel.img} alt="" decoding="async" loading={i ? 'lazy' : 'eager'} />
          {panel.title && <h1 className="story__title story__title--flat">{panel.title}</h1>}
          {panel.lines && (
            <p className="flat__verse">
              {panel.lines.map((line, j) => (
                <span key={j}>{line}</span>
              ))}
            </p>
          )}
        </figure>
      ))}
      <div className="flat__form" id="join">
{ui.how && (
          <>
            <div className="story__how story__how--flat">
              <p className="story__how-title">{ui.howTitle}</p>
              <ol>
                {ui.how.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>
            <div className="story__how story__how--letters story__how--flat">
              <p className="story__how-title">{ui.letters.title}</p>
              <ul>
                {ui.letters.lines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          </>
        )}
        <PostcardForm lang={lang} />
      </div>
    </section>
  );
}
