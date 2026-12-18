import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import VerseBlock from './VerseBlock.jsx';
import GrainOverlay from './GrainOverlay.jsx';
import PostcardForm from './PostcardForm.jsx';
import { createFrameSequence, createWorldFilm } from './frameSequence.js';
import StoryOrnaments, { routeSlope, routeY } from './StoryOrnaments.jsx';
import { createScrollVideo } from './scrollVideo.js';
import { MOBILE_QUERY, REDUCED_MOTION_QUERY } from '../content/paintings.js';
import { ASSETS, FILMS, L, MOBILE_FOCUS, OPENING_STILL, OPENING_STILL_M, STORY_STOPS, T, VIDEOS, VIDEOS_MOBILE, VIDEO_MOBILE_SIZE } from '../content/story.js';
import '../styles/story.css';

gsap.registerPlugin(ScrollTrigger);

/* ---------- küçük yardımcılar ---------- */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (p, a, b) => clamp((p - a) / (b - a));
const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;

/** Masaüstü videoda açılış -> Iris kesmesinin düştüğü konum (ekran); kurdele penceresinin ortası. */
const RIBBON_CUT = 5.51; // ribbon1 ortası (5.52) ile telefon kare dizisindeki birleşim arasındaki fark; telefonu etkilemez
const RIBBON_COLORS =['#e8505b', '#f2894a', '#f6c453', '#7cc47a', '#4fb3c9', '#4f7bd0', '#9a6ad0'];

/** Başlığı kelime ve harflere böler. Kaydırınca harfler sondan başa doğru sırayla sağa, pelerinin yönüne savrulup söner (--k sıra, --dx, --dy, --r). */
function titleWords(text) {
  let n = 0;
  const total = Math.max(1, text.replace(/ /g, '').length - 1);
  return text.split(' ').map((word, wi, all) => (
    <span key={wi} aria-hidden="true">
      <span className="w">
      {/* Dar ekranda harfler tek tek kutulanınca harf çiftleri (kerning) bozuluyor: kelime bütün kalır. */}
      {(typeof window !== 'undefined' && window.innerWidth < 700 ? [word] : [...word]).map((ch) => {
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
  const h = vh * 0.72;
  const w = iw * (h / ih);
  return { x: (vw - w) / 2, y: (vh - h) * 0.4, w, h };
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
    el.style.setProperty('--z', zs);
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
      ellerWrap: q('.s-eller'),
      ellerStill: q('.s-eller .film__still'),
      ellerCanvas: q('.s-eller canvas'),
      perdeWrap: q('.s-perde'),
      perdeCanvas: q('.s-perde canvas'),
      davetWrap: q('.s-davet'),
      davetStill: q('.s-davet .film__still'),
      davetCanvas: q('.s-davet canvas'),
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
    const lastT = { world: 0, perde: 0, eller: 0, davet: 0 };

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
      const seq = createWorldFilm({
        base: mobileQuery.matches ? spec.small : spec.base,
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
    const world = bootLongFilm('world', el.worldCanvas, el.worldStill);
    const perde = bootLongFilm('perde', el.perdeCanvas, null);
    const eller = bootFilm('eller', el.ellerCanvas, el.ellerStill);
    const davet = bootFilm('davet', el.davetCanvas, el.davetStill);

    // Masaüstü: gerçek video (akıcı, tam kalite). Telefon: kare dizisi.
    // Video açılamazsa o film kare dizisine döner.
    const modes = { world: 'frames', perde: 'frames' };
    const videos = {};
    const toFrames = (key, film) => {
      if (modes[key] === 'frames') return;
      modes[key] = 'frames';
      videos[key]?.destroy();
      film.load();
      render();
    };
    // Telefonda yalnızca dikey (VIDEOS_MOBILE) klipler varsa video; yoksa kare dizisi.
    const clipsFor = (key) => (mobileQuery.matches ? VIDEOS_MOBILE[key] : VIDEOS[key]) || [];
    const canVideo = typeof HTMLVideoElement !== 'undefined';
    if (canVideo && clipsFor('world').length > 0) {
      modes.world = 'video';
      videos.world = createScrollVideo({
        clips: clipsFor('world'),
        container: el.worldWrap,
        onFirstFrame: () => {
          if (el.worldStill) el.worldStill.style.visibility = 'hidden';
        },
        onError: () => toFrames('world', world),
      });
      videos.world.load();
    } else {
      world.load();
    }
    if (canVideo && clipsFor('perde').length > 0) {
      modes.perde = 'video';
      videos.perde = createScrollVideo({
        clips: clipsFor('perde'),
        container: el.perdeWrap,
        onError: () => toFrames('perde', perde),
      });
      videos.perde.load();
    }
    const t0 = setTimeout(() => eller.load(), 4000);
    const t1 = setTimeout(() => {
      if (modes.perde === 'frames') perde.load();
    }, 7000);
    const t2 = setTimeout(() => davet.load(), 9000);

    /* ----- yerleşim: ekran boyutuna bağlı her şey burada ----- */
    const layout = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const mobile = mobileQuery.matches;
      g = { vw, vh, mobile, filmRects: {}, nodes: {} };

      el.root = root;
      root.style.height = `${(L + 1) * vh}px`;
      el.stage.style.height = `${vh}px`;
      el.anchor.style.top = `${T.ready * vh}px`;

      [
        [el.worldWrap, FILMS.world, 'world'],
        [el.ellerWrap, FILMS.eller, 'eller'],
        [el.perdeWrap, FILMS.perde, 'perde'],
        [el.davetWrap, FILMS.davet, 'davet'],
      ].forEach(([wrap, spec, key]) => {
        // Telefonda film dikeyde ortalanır, yalnızca yanlardan hafifçe (yaklaşık %23) kırpılır.
        const r = mobile ? phoneRect(spec.w, spec.h, vw, vh) : cover(spec.w, spec.h, vw, vh, 0.5, 0.5);
        g.filmRects[key] = r;
        // Dikey telefon klibi varsa video ekranı tamamen kaplar (cover, odak ortada).
        const portrait = mobile && modes[key] === 'video' && VIDEOS_MOBILE[key]?.length > 0;
        const rv = portrait ? cover(VIDEO_MOBILE_SIZE.w, VIDEO_MOBILE_SIZE.h, vw, vh, 0.5, 0.5) : r;
        g.nodes[key] = [...wrap.querySelectorAll('.film__still, canvas')];
        g.nodes[key].forEach((n) => place(n, r));
        wrap.querySelectorAll('video').forEach((n) => place(n, rv));
      });
    };

    /* Telefon: filmin ekran ortasına gelen yatay noktası (0..1) sahneye göre kayar. */
    const focusFilm = (key, t) => {
      if (!g || !g.mobile) return;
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
        el.orn.style.setProperty('--d', d.toFixed(3));
        el.orn.style.opacity = d > 0.001 ? fade.toFixed(3) : '0';
        const rp = seg(p, 0.4, T.card[0] - 0.8);
        el.ornWalked.style.strokeDasharray = `${rp.toFixed(4)} 1`;
        const routeW = vw * 0.84;
        const ang = (Math.atan(routeSlope(rp) / routeW) * 180) / Math.PI;
        el.ornMail.style.transform = `translate(${(rp * routeW).toFixed(1)}px, ${routeY(rp).toFixed(1)}px) rotate(${ang.toFixed(1)}deg)`;
      }

      // Başlık
      const titleOut = seg(p, ...T.title);
      setVis(el.title, titleOut < 1);
      if (el.openM) {
        const om = seg(p, 0.3, 1.1);
        el.openM.style.opacity = String(1 - ease(om));
        el.openM.style.transform = `scale(${(1 + 0.1 * om).toFixed(4)})`;
        setVis(el.openM, om < 1);
      }
      // Marka imzası, ray çizgileri, alt başlık ve düğme başlıkla birlikte söner.
      const heroFade = seg(p, T.title[0], T.title[0] + (T.title[1] - T.title[0]) * 0.7);
      for (const h of [el.brand, el.rails, el.lede]) {
        if (!h) continue;
        h.style.opacity = String(1 - ease(heroFade));
        setVis(h, heroFade < 1);
      }
      el.title.style.setProperty('--tt', ease(titleOut).toFixed(3));

      // Bölüm yazısı: bölümün başında dev, ince çizgili bir başlık belirip siliniyor
      let chapterOn = null;
      for (const stop of STORY_STOPS) {
        if (stop.id === 'sky' || stop.id === 'postcard') continue;
        const t0 = stop.startAt * L;
        if (p >= t0 - 0.2 && p <= t0 + 2.8) chapterOn = { stop, t0 };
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
          const inn = seg(p, t0 - 0.1, t0 + 0.9);
          const out = seg(p, t0 + 1.8, t0 + 2.7);
          const vis = ease(inn) * (1 - ease(out));
          el.chapter.style.opacity = vis.toFixed(3);
          el.chapter.style.setProperty('--cx', `${((1 - inn) * 60 - out * 40).toFixed(1)}px`);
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
      const rShift = modes.world === 'frames' && FILMS.world.joins?.length
        ? T.world[0] + (FILMS.world.joins[0] / (FILMS.world.count - 1)) * (T.world[1] - T.world[0]) - RIBBON_CUT
        : 0;
      const x1 = seg(p, T.ribbon1[0] + rShift, T.ribbon1[1] + rShift);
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
        const wb = lerp(-36, 135, ease(seg(x1, 0.5, 0.86))); // kesme (x1≈0,49) örtülü; ışık erkenden çekilir
        const op = x1 > 0.001 && x1 < 0.999 ? 0.9 * (1 - seg(x1, 0.8, 0.9)) : 0;
        el.flash.style.opacity = op.toFixed(3);
        if (op > 0) {
          el.flash.style.setProperty('--wa', `${wa.toFixed(1)}%`);
          el.flash.style.setProperty('--wb', `${wb.toFixed(1)}%`);
        }
      }

      // Dünya: zarf, mühür, Iris, yolcu, vadi, atlı, yazan kadın. Tek, kesintisiz film.
      const wt = seg(p, ...T.world);
      lastT.world = wt;
      if (modes.world === 'video') videos.world.draw(wt);
      else world.draw(wt);
      focusFilm('world', wt);
      setVis(el.worldWrap, p < T.hands[1] + 0.1);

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

      // Davet: perdenin içinden geçilir; pencere yakından, bulanık gelip yerine oturur, el yazar
      el.davetWrap.style.opacity = String(dOpen);
      depth(el.davetWrap, 1.1 - 0.1 * dOpen, dOpen < 0.995 ? `blur(${(5 * (1 - dOpen)).toFixed(2)}px)` : '');
      const dt = seg(p, ...T.davetFilm);
      lastT.davet = dt;
      davet.draw(dt);
      focusFilm('davet', dt);
      setVis(el.davetWrap, p > T.perde[1] - 0.62);

      // Klip birleşimlerinde sıcak ışık sızıntısı: dünya filmi bildirir (video ya da kare dizisi)
      if (el.leak) {
        const film = modes.world === 'video' ? videos.world : world;
        const gl = p < T.hands[1] ? film.glow?.() || 0 : 0;
        el.leak.style.opacity = (gl * 0.8).toFixed(3);
        setVis(el.leak, gl > 0.005);
      }

      // Kart ve form
      const cd = ease(seg(p, ...T.card));
      el.dim.style.opacity = String(cd * 0.5);
      el.card.style.opacity = String(cd);
      el.card.style.transform = `translate(-50%, ${-50 + (1 - cd) * 8}%)`;
      setVis(el.card, cd > 0);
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
        setVis(v.block, op > 0.001);
        v.lines.forEach((line, i) => {
          const d = defs.length === n ? defs[i] : defs[0];
          const a = defs.length === n ? d[0] : lerp(d[0], d[1], i / n);
          const b = defs.length === n ? d[1] : lerp(d[0], d[1], (i + 1) / n);
          line.style.setProperty('--ink', String(seg(p, a, b) * INK_FULL));
        });
      };
      writeBlock('v0', [T.verse0]);
      writeBlock('v1', [T.verse1]);
      writeBlock('v2', [T.verse2]);
      writeBlock('v3', [T.verse3a, T.verse3b]);
      writeBlock('v4', [T.verse4]);
      writeBlock('v5', [T.verse5]);
    };

    layout();
    render();
    let lastW = window.innerWidth;
    let lastH = window.innerHeight;
    const onResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      // Mobilde adres çubuğu yüzünden oluşan küçük yükseklik değişimleri yok sayılır.
      if (w === lastW && Math.abs(h - lastH) < 120) return;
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
    const SMOOTH = 0.11; // 60 kare/sn'de karede kapanan pay
    const MAX_LAG = 3;
    const tick = () => {
      const dr = Math.min(4, gsap.ticker.deltaRatio(60));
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
      const st = el.stage.style;
      st.setProperty('--push', (push * 0.06).toFixed(4));
      st.setProperty('--tilt', `${(tilt * 0.8).toFixed(3)}deg`);
      st.setProperty('--mx', mx.toFixed(3));
      st.setProperty('--my', my.toFixed(3));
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
        <div className="shot s-world">
          <picture>
            {/* Telefonda dünya filmi kare dizisinden oynar: ilk kare onunki, açılış görseli yalnızca masaüstünde. */}
            <source media="(max-width: 700px)" srcSet={`${FILMS.world.small}/000.webp`} />
            <img className="film__still" src={OPENING_STILL} alt="" decoding="async" />
          </picture>
          <canvas />
          <img className="film__open" src={OPENING_STILL_M} alt="" decoding="async" />
        </div>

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

        <div className="story__leak" aria-hidden="true" />
        <div className="story__tint" aria-hidden="true" />
        <div className="story__scan" aria-hidden="true" />
        <div className="story__dim" aria-hidden="true" />
        <GrainOverlay />
        <StoryOrnaments />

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
        <p className="story__brand" aria-hidden="true">Sent by Iris</p>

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

        <div data-v="v0" className="verse-wrap verse-wrap--sky verse-wrap--iris">
          <VerseBlock id="s0" side="left" lines={v[0]} />
        </div>
        <div data-v="v1" className="verse-wrap verse-wrap--sky-low">
          <VerseBlock id="s1" side="left" lines={v[1]} />
        </div>
        <div data-v="v2" className="verse-wrap verse-wrap--sea">
          <VerseBlock id="s2" side="left" lines={v[2]} />
        </div>
        <div data-v="v3" className="verse-wrap verse-wrap--low">
          <VerseBlock id="s3" side="center" lines={v[3]} />
        </div>
        <div data-v="v4" className="verse-wrap verse-wrap--cold">
          <VerseBlock id="s4" side="center" lines={v[5].slice(0, 2)} />
        </div>
        <div data-v="v5" className="verse-wrap verse-wrap--sky">
          <VerseBlock id="s5" side="left" lines={v[5].slice(2)} finale />
        </div>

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
    { img: pick(ASSETS.yol[2]), lines: v[5].slice(0, 2) },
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
        <PostcardForm lang={lang} />
      </div>
    </section>
  );
}
