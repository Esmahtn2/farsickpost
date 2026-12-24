/**
 * Perde geçişi: pelerinin ekranı kapladığı kare ortadan ikiye ayrılır ve kumaş gibi iki yana toplanır.
 * Üst önde, alt geride açılır; kumaş toplandıkça kıvrımları sıkışır. Aralık önce karanlıktır, perde açıldıkça ışık gelir.
 * Tek bir WebGL dörtgeni: her karede tek çizim, ana iş parçacığını yormaz.
 *   draw(t): t = 0 kapalı (kare olduğu gibi), t = 1 tamamen açık (boş).
 */
const VERT = 'attribute vec2 a;varying vec2 v;void main(){v=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}';
const FRAG = `
precision highp float;
varying vec2 v;
uniform sampler2D map;
uniform float k;      // açılma 0..1
uniform float folds;  // yarım perdedeki kıvrım sayısı
uniform float px;     // bir pikselin genişliği (kenar yumuşatma)
void main() {
  // Üst satırlar önde gider
  float pr = clamp(k * 1.3 - v.y * v.y * 0.3, 0.0, 1.0);
  pr = pr * pr * (3.0 - 2.0 * pr);
  float mid = 0.5 + 0.010 * sin(v.y * 4.2 + 0.8) * (1.0 - pr);
  float side = v.x < mid ? -1.0 : 1.0;
  float d = abs(v.x - mid);
  float hem = 0.006 * sin(v.y * 9.0 + side * 1.7) * smoothstep(0.0, 0.25, pr);
  float gap = pr * 0.54 + hem;
  float into = d - gap; // kumaşın kenarından içeri uzaklık

  // Aralık: önce karanlık, sonra ışık; kumaşın kenarı arkaya gölge düşürür
  float dark = 0.86 * (1.0 - smoothstep(0.12, 0.92, k));
  float drop = 0.6 * exp(into / 0.045) * (1.0 - smoothstep(0.75, 1.0, k));
  float shade = 1.0 - (1.0 - dark) * (1.0 - clamp(drop, 0.0, 1.0));

  // Kumaş: toplandıkça yatayda sıkışır, dikey kıvrımlar belirir
  float s = max(into, 0.0) * (1.0 + 1.1 * pr);
  float phase = s * folds * 12.566 + 0.7 * sin(v.y * 3.0 + side);
  float soft = smoothstep(0.0, 0.35, pr);
  s += sin(phase) * 0.0035 * soft;
  vec3 cloth = texture2D(map, vec2(clamp(mid + side * s, 0.002, 0.998), v.y)).rgb;
  float light = 1.0 + soft * (0.34 * cos(phase) - 0.14);
  float roll = 1.0 - 0.55 * exp(-max(into, 0.0) / 0.012) * smoothstep(0.0, 0.06, pr); // kıvrılan kenar
  cloth *= light * roll;

  float on = pr <= 0.0 ? 1.0 : smoothstep(-px, px, into);
  gl_FragColor = vec4(cloth * on, on + (1.0 - on) * shade);
}`;

/** Gölgelendirici bu cihazda derleniyor mu? Deneme ayrı bir tuvalde yapılır: webgl bağlamı alınmış tuval sonradan 2B olamaz. */
function shaderWorks() {
  const gl = document.createElement('canvas').getContext('webgl');
  if (!gl) return false;
  const good = [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]].every(([type, text]) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    return gl.getShaderParameter(shader, gl.COMPILE_STATUS);
  });
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return good;
}

export function createCurtain(canvas, src, { w, h, folds = 7 }) {
  canvas.width = w;
  canvas.height = h;
  if (!shaderWorks()) return createFlatCurtain(canvas, src, w, h);
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false });
  let ok = false;
  let last = -1;
  let uK = null;
  if (!gl) return createFlatCurtain(canvas, src, w, h);
  {
    const compile = (type, text) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      return shader;
    };
    const setup = (image) => {
      const program = gl.createProgram();
      gl.attachShader(program, compile(gl.VERTEX_SHADER, VERT));
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const a = gl.getAttribLocation(program, 'a');
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      for (const [name, value] of [
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
        [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      ]) gl.texParameteri(gl.TEXTURE_2D, name, value);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
      gl.uniform1f(gl.getUniformLocation(program, 'folds'), folds);
      gl.uniform1f(gl.getUniformLocation(program, 'px'), 1.5 / w);
      uK = gl.getUniformLocation(program, 'k');
      gl.viewport(0, 0, w, h);
      return true;
    };
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => {
      ok = !gl.isContextLost() && setup(image);
      last = -1;
      if (ok) draw(0); // ilk çizim önceden: geçiş anında takılma olmaz
    };
    image.src = src;
    // Bağlam kaybolursa perde çizilmez; film kendi kesmesiyle sürer. Geri gelince yeniden kurulur.
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      ok = false;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      ok = image.complete && setup(image);
      last = -1;
    });
  }

  function draw(t) {
    if (!ok) return;
    const k = Math.round(t * 1000) / 1000;
    if (k === last) return;
    last = k;
    gl.uniform1f(uK, k);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  return { draw, ready: () => ok };
}

/** WebGL yoksa: aynı hareketin sade hâli, iki yarım kumaş 2B tuvalde yana toplanır. */
function createFlatCurtain(canvas, src, w, h) {
  const ctx = canvas.getContext('2d');
  const image = new Image();
  let ok = false;
  let last = -1;
  const STRIPS = 48;
  const draw = (t) => {
    if (!ok || t === last) return;
    last = t;
    const e = t * t * (3 - 2 * t);
    const gap = e * w * 0.52;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = `rgba(0,0,0,${(0.86 * (1 - Math.min(1, t / 0.9))).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
    const half = w / 2;
    const squeeze = 1 + 1.1 * e;
    const sw = image.naturalWidth / w;
    const step = Math.max(0, half - gap) / STRIPS;
    if (step <= 0) return;
    for (let i = 0; i < STRIPS; i += 1) {
      const from = Math.min(half - 1, i * step * squeeze);
      const wide = Math.max(1, Math.min(half - from, step * squeeze));
      const fold = Math.min(1, e / 0.35) * (0.17 - 0.17 * Math.cos((from / half) * 44));
      for (const side of [-1, 1]) {
        const sx = side < 0 ? half - from - wide : half + from;
        const x = side < 0 ? half - gap - (i + 1) * step : half + gap + i * step;
        ctx.drawImage(image, sx * sw, 0, wide * sw, image.naturalHeight, x - 0.5, 0, step + 1, h);
        ctx.fillStyle = `rgba(0,0,0,${fold.toFixed(3)})`;
        if (fold > 0.01) ctx.fillRect(x, 0, step, h);
      }
    }
  };
  image.decoding = 'async';
  image.onload = () => {
    ok = true;
    draw(0);
  };
  image.src = src;
  return { draw, ready: () => ok };
}
