import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { Mesh, Program, Renderer, Texture, Triangle } from 'ogl';
import vertex from '../shaders/painting.vert?raw';
import fragment from '../shaders/painting.frag?raw';
import { stageStore } from '../stage/stageStore.js';
import {
  frameOf,
  LIVE,
  MAX_DPR,
  MOBILE_QUERY,
  PAINTINGS,
  REVEAL,
  smoothSegments,
} from '../content/paintings.js';

const hexToRgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

// Geliştirme modunda ?debug=1: bölgeleri, korunan elipsi ve gökkuşağı maskesini boyar.
const DEBUG =
  import.meta.env.DEV &&
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('debug') === '1';

/** Tablonun korunan elipsleri: shader hep 3 tane bekler, eksikler kapalıdır. */
const protectOf = (painting) =>
  [0, 1, 2].map((i) => {
    const e = painting.PROTECT[i];
    return e ? [e.center[0], e.center[1], e.radiusX, e.radiusY] : [0, 0, 0, 0];
  });

/** Gökkuşağı yolundan yumuşak kenarlı bir maske çizer (küçük 2D tuval). */
function drawRainbowMask({ grid, points, bandWidth }) {
  const width = 256;
  const scale = width / grid.width;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.round(grid.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#fff';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.2;
  // İç içe, giderek daralan çizgiler: ortası parlak, kenarı yumuşak.
  for (let i = 0; i < 6; i++) {
    ctx.lineWidth = bandWidth * scale * (1 - i / 7);
    ctx.beginPath();
    ctx.moveTo(points[0][0] * scale, points[0][1] * scale);
    for (const { c1, c2, to } of smoothSegments(points)) {
      ctx.bezierCurveTo(
        c1[0] * scale, c1[1] * scale,
        c2[0] * scale, c2[1] * scale,
        to[0] * scale, to[1] * scale,
      );
    }
    ctx.stroke();
  }
  return canvas;
}

// Tabloların sahnedeki sırası. Shader aynı anda iki yuva çizer (A ve boya ile
// açılan B); her karede bu sıradan ekrandaki komşu çift seçilir.
const SEQUENCE = ['descent', 'earth', 'handsA', 'handsB', 'ivory', 'invitation'];
const HANDS_B_INDEX = SEQUENCE.indexOf('handsB');
const INVITATION_INDEX = SEQUENCE.indexOf('invitation');

/** Tek renkli küçük tuval: düz zemin dokusu ve boş maske için. */
function solidCanvas(color) {
  const canvas = document.createElement('canvas');
  canvas.width = 2;
  canvas.height = 2;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 2, 2);
  return canvas;
}

/** Dolgu rengi: rgb + açık/kapalı. FILL'i olmayan tablo dışarı taşmaz, kapalıdır. */
const fillOf = (hex) => (hex ? [...hexToRgb(hex), 1] : [0, 0, 0, 0]);

/**
 * Tek, ekran boyutunda WebGL tuvali. Tabloları sırayla çizer; kaydırma, ölçek ve
 * geçiş değerlerini stageStore'dan okur. Metin, mektup ve diğer DOM öğeleri
 * bunun üstünde durur. Kurulamazsa onFail çağrılır ve eski <img> düzeni çalışır.
 */
export default function PaintingStage({ onFail }) {
  const canvasRef = useRef(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    let disposed = false;
    let renderer;

    try {
      renderer = new Renderer({
        canvas,
        dpr: Math.min(window.devicePixelRatio || 1, MAX_DPR),
        alpha: false,
        antialias: false,
        depth: false,
      });
    } catch {
      onFail?.();
      return undefined;
    }
    const { gl } = renderer;
    if (!gl) {
      onFail?.();
      return undefined;
    }

    const maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const mipmaps = renderer.isWebgl2; // WebGL1, ikinin kuvveti olmayan dokuda mipmap yapamaz

    const makeTexture = () =>
      new Texture(gl, {
        generateMipmaps: mipmaps,
        minFilter: mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
        magFilter: gl.LINEAR,
      });

    const loadPainting = (layer) => {
      const { painting, texture } = layer;
      if (painting.solid) {
        // Düz renk zemin: görsel yüklenmez.
        texture.image = solidCanvas(painting.solid);
        layer.loaded = true;
        return;
      }
      // Doku sınırı büyük dosyaya yetmiyorsa küçültülmüş sürümü yükle.
      const tooBig = Math.max(painting.width, painting.height) > maxTexture;
      const image = new Image();
      image.decoding = 'async';
      image.onload = () => {
        if (disposed) return;
        texture.image = image;
        layer.loaded = true;
        if (layer.index === 0) setReady(true);
      };
      image.src = tooBig ? painting.smallSrc : painting.src;
    };

    // Akışın durduğu şerit maskesi: aynı sabiti paylaşan tablolar (ellerin iki
    // hâli) tek dokuyu kullanır.
    const masks = new Map();
    const maskOf = (painting) => {
      const source = painting.RAINBOW ?? painting.CALM ?? null;
      if (!masks.has(source)) {
        masks.set(
          source,
          new Texture(gl, {
            image: source ? drawRainbowMask(source) : solidCanvas('#000'),
            generateMipmaps: false,
            minFilter: gl.LINEAR,
            magFilter: gl.LINEAR,
          }),
        );
      }
      return masks.get(source);
    };

    // Her tablonun bir yuvaya yazılacak bütün değerleri.
    const layers = SEQUENCE.map((name, index) => {
      const painting = PAINTINGS[name];
      return {
        index,
        painting,
        texture: makeTexture(),
        mask: maskOf(painting),
        loaded: false,
        view: [1, 1],
        shift: [0, 0],
        scale: 1,
        origin: [0.5, 0.5],
        aspect: painting.height / painting.width,
        zones: [painting.SKY_END, painting.SEA_END],
        protect: protectOf(painting),
        fillTop: fillOf(painting.FILL?.top),
        fillBottom: fillOf(painting.FILL?.bottom),
        window: painting.WINDOW ?? [-1, -1, 2, 2],
        // Parlaklık nabzı yalnızca iniş tablosundaki gökkuşağında.
        pulse: name === 'descent' ? LIVE.RAINBOW_PULSE.gain : 0,
      };
    });
    layers.forEach(loadPainting);
    const [descentLayer, earthLayer, handsALayer, handsBLayer, , invitationLayer] = layers;
    const { descent } = PAINTINGS;

    const slotUniforms = (slot, layer) => ({
      [`uTex${slot}`]: { value: layer.texture },
      [`uMask${slot}`]: { value: layer.mask },
      [`uView${slot}`]: { value: layer.view },
      [`uShift${slot}`]: { value: layer.shift },
      [`uScale${slot}`]: { value: layer.scale },
      [`uOrigin${slot}`]: { value: layer.origin },
      [`uAspect${slot}`]: { value: layer.aspect },
      [`uZones${slot}`]: { value: layer.zones },
      [`uProtect${slot}`]: { value: layer.protect },
      [`uFillTop${slot}`]: { value: layer.fillTop },
      [`uFillBottom${slot}`]: { value: layer.fillBottom },
      [`uPulse${slot}`]: { value: layer.pulse },
      [`uWindow${slot}`]: { value: layer.window },
    });

    const uniforms = {
      ...slotUniforms('A', descentLayer),
      ...slotUniforms('B', earthLayer),
      uResolution: { value: [1, 1] },
      uTime: { value: 0 },

      uProtectSoft: { value: LIVE.PROTECT_SOFTNESS },
      uWindowSoft: { value: LIVE.WINDOW_SOFTNESS },
      uZoneSoft: { value: LIVE.ZONE_SOFTNESS },
      uFillFade: { value: LIVE.FILL_FADE },
      uFillMirror: { value: LIVE.FILL_MIRROR },
      uFillBlur: { value: LIVE.FILL_BLUR },

      uSky: { value: [LIVE.SKY.amplitude, LIVE.SKY.frequency, LIVE.SKY.speed] },
      uSea: { value: [LIVE.SEA.amplitude, LIVE.SEA.frequency, LIVE.SEA.speed] },
      uAmpScale: { value: 1 },
      uFlowSeconds: { value: [LIVE.FLOW.SKY.seconds, LIVE.FLOW.SEA.seconds] },
      uFlowSky: { value: [LIVE.FLOW.SKY.distance, LIVE.FLOW.SKY.variation] },
      uFlowSea: { value: [LIVE.FLOW.SEA.distance, LIVE.FLOW.SEA.bands] },
      uFlowEdge: { value: LIVE.FLOW.EDGE_FADE },
      uShimmer: {
        value: [LIVE.SHIMMER.gain, LIVE.SHIMMER.threshold, LIVE.SHIMMER.frequency, LIVE.SHIMMER.speed],
      },
      uPulseSeconds: { value: LIVE.RAINBOW_PULSE.seconds },

      uTransition: { value: 0 },
      uRevealSoft: { value: REVEAL.SOFTNESS },
      uEdgeWidth: { value: REVEAL.EDGE_WIDTH },
      uEdgeOpacity: { value: REVEAL.EDGE_OPACITY },
      uEdgeColor: { value: hexToRgb(REVEAL.EDGE_COLOR) },
      uRevealStretch: { value: REVEAL.STRETCH },
      uRevealSlope: { value: REVEAL.SLOPE },
      uRevealBristle: { value: REVEAL.BRISTLE },

      uDebug: { value: DEBUG ? 1 : 0 },
    };

    // Bir tabloyu bir yuvaya yerleştirir.
    const applySlot = (slot, layer) => {
      const next = slotUniforms(slot, layer);
      for (const key in next) uniforms[key].value = next[key].value;
    };

    let mesh;
    try {
      const program = new Program(gl, { vertex, fragment, uniforms, depthTest: false });
      mesh = new Mesh(gl, { geometry: new Triangle(gl), program });
    } catch {
      onFail?.();
      return undefined;
    }

    /* ---- boyut: tablo oranları ve mobil ayarları ---- */
    const mobileQuery = window.matchMedia(MOBILE_QUERY);
    // OGL, setSize içinde tuvale satır içi px boyut yazar ve CSS'i ezer;
    // boyutu stil dosyası belirlesin diye her seferinde temizlenir.
    const clearInlineSize = () => {
      canvas.style.width = '';
      canvas.style.height = '';
    };
    // İniş tablosunun sahnede görünen oranı (kaydırma her karede eklenir).
    let descentView = [1, 1];
    const resize = () => {
      clearInlineSize();
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (!width || !height) return;
      renderer.setSize(width, height);
      clearInlineSize();
      uniforms.uResolution.value = [width * renderer.dpr, height * renderer.dpr];

      // İniş: genişliği sahnenin --painting-width katı (mobilde %160), yüksekliği orana göre.
      const widthFactor =
        parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--painting-width')) / 100 || 1;
      const paintingWidth = width * widthFactor;
      const paintingHeight = paintingWidth * (descent.height / descent.width);
      descentView = [width / paintingWidth, Math.min(1, height / paintingHeight)];

      // Diğerleri: tablonun sahnedeki dikdörtgeni (cover ya da mobil yerleşim).
      for (const layer of [earthLayer, handsALayer, handsBLayer, invitationLayer]) {
        const rect = frameOf(layer.painting, width, height, mobileQuery.matches);
        layer.view = [width / rect.width, height / rect.height];
        layer.shift = [-rect.x / rect.width, -rect.y / rect.height];
      }
      uniforms.uAmpScale.value = mobileQuery.matches ? LIVE.MOBILE_FACTOR : 1;
    };
    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);

    /* ---- kare ---- */
    const frame = (_time, deltaMs) => {
      uniforms.uTime.value += Math.min(deltaMs, 100) / 1000;

      // İniş: kamera kaydırması ve nefes ölçeği.
      const view = descentView;
      const { offsetA, panA, originA } = stageStore;
      descentLayer.view = view;
      descentLayer.shift = [panA * (1 - view[0]), offsetA * (1 - view[1])];
      descentLayer.scale = stageStore.scaleA;
      // Ölçek merkezi tablo UV'sinde verilir; shader ekran UV'sinde ister.
      descentLayer.origin = [
        (originA[0] - panA * (1 - view[0])) / view[0],
        (originA[1] - offsetA * (1 - view[1])) / view[1],
      ];
      earthLayer.scale = stageStore.scaleB;
      handsALayer.scale = stageStore.scaleC;
      handsBLayer.scale = stageStore.scaleC;
      invitationLayer.scale = stageStore.scaleD;
      invitationLayer.origin = stageStore.originD;

      // Ekrandaki komşu çift: en ilerideki başlamış geçiş belirler.
      let first = 0;
      let second = -1; // -1: sıradaki tablo
      let t = stageStore.transition;
      if (stageStore.finale) {
        // Davet sahnesi: tablo, eller tablosunun son karesi üstüne açılır.
        first = HANDS_B_INDEX;
        second = INVITATION_INDEX;
        t = stageStore.transition4;
      } else if (stageStore.transition3 > 0) {
        first = 2;
        t = stageStore.transition3;
      } else if (stageStore.transition2 > 0) {
        first = 1;
        t = stageStore.transition2;
      }
      // Çiftin ilk tablosu henüz yüklenmediyse bir önceki çifte dönülür.
      while (first > 0 && !layers[first].loaded) {
        first -= 1;
        second = -1;
        t = 1;
      }
      const next = layers[second < 0 ? first + 1 : second];
      applySlot('A', layers[first]);
      applySlot('B', next);
      // B henüz yüklenmediyse geçiş başlamaz (boş doku görünmesin).
      uniforms.uTransition.value = next.loaded ? t : 0;

      renderer.render({ scene: mesh });
    };

    /* ---- döngü: yalnızca tuval ekrandayken ve sekme öndeyken ---- */
    let onScreen = false;
    let running = false;
    const syncLoop = () => {
      const shouldRun = onScreen && !document.hidden;
      if (shouldRun === running) return;
      running = shouldRun;
      if (running) gsap.ticker.add(frame);
      else gsap.ticker.remove(frame);
    };
    const visibility = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      syncLoop();
    });
    visibility.observe(canvas);
    document.addEventListener('visibilitychange', syncLoop);

    const onContextLost = (event) => {
      event.preventDefault();
      onFail?.();
    };
    canvas.addEventListener('webglcontextlost', onContextLost);

    return () => {
      disposed = true;
      gsap.ticker.remove(frame);
      visibility.disconnect();
      resizeObserver.disconnect();
      document.removeEventListener('visibilitychange', syncLoop);
      canvas.removeEventListener('webglcontextlost', onContextLost);
    };
  }, [onFail]);

  return (
    <canvas
      ref={canvasRef}
      className={ready ? 'stage-canvas is-ready' : 'stage-canvas'}
      aria-hidden="true"
    />
  );
}
