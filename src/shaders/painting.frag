precision highp float;

// Çizim iki yuvayla yapılır: A = ekrandaki tablo, B = boya ile açılan sonraki
// tablo. Hangi tablonun hangi yuvada olduğuna PaintingStage her karede karar
// verir (iniş → toprak → eller A → eller B); yuvaların bütün değerleri oradan gelir.
uniform sampler2D uTexA;
uniform sampler2D uTexB;
uniform sampler2D uMaskA; // akışın durduğu şerit (gökkuşağı), R kanalı
uniform sampler2D uMaskB;

uniform vec2 uResolution;
uniform float uTime;

// Ekran UV'sinden tablo UV'sine: uv = shift + s' * view,
// s' = origin + (s - origin) / scale.
// view = sahne / tablonun sahnedeki boyutu, shift = tablonun sol üst köşesinin
// kayması (tablo UV'si), origin = ölçek merkezi (ekran UV'si).
uniform vec2 uViewA;
uniform vec2 uShiftA;
uniform float uScaleA;
uniform vec2 uOriginA;
uniform float uAspectA; // yükseklik / genişlik

uniform vec2 uViewB;
uniform vec2 uShiftB;
uniform float uScaleB;
uniform vec2 uOriginB;
uniform float uAspectB;

// Bölgeler: x = SKY_END, y = SEA_END.
// Korunan elipsler (en çok 3): xy = merkez (tablo UV'si), zw = yatay ve dikey
// yarıçap, ikisi de tablo GENİŞLİĞİ cinsinden. z = 0 ise o elips kapalıdır.
uniform vec2 uZonesA;
uniform vec4 uProtectA[3];
uniform vec2 uZonesB;
uniform vec4 uProtectB[3];
// Hareketin sınırlı olduğu dikdörtgen (pencerenin içi): x0, y0, x1, y1 (tablo UV'si).
// Dışında hiçbir şey kıpırdamaz. Sınırı olmayan tabloda (-1, -1, 2, 2).
uniform vec4 uWindowA;
uniform vec4 uWindowB;
uniform float uWindowSoft;
uniform float uProtectSoft; // koruma, yarıçapın dışında bu oranda mesafede söner
uniform float uZoneSoft;

// Tablonun dikeyde dışında kalan alan (mobilde eller): tablo kenarından
// aynalanır ve dolgu rengine söner. w = 1 ise dolgu açık, 0 ise kapalı.
uniform vec4 uFillTopA;
uniform vec4 uFillBottomA;
uniform vec4 uFillTopB;
uniform vec4 uFillBottomB;
uniform float uFillFade; // sönme mesafesi (tablo yüksekliğinin oranı)
uniform float uFillMirror; // aynalamanın en çok uzandığı derinlik (tablo yüksekliğinin oranı)
uniform float uFillBlur; // dışarıda dokunun bulanıklığı (mip düzeyi)

// Canlı tablo: x = genlik, y = sıklık, z = hız
uniform vec3 uSky;
uniform vec3 uSea;
uniform float uAmpScale; // mobilde 0.5

// Akış döngüsü
uniform vec2 uFlowSeconds; // x = gök, y = deniz
uniform vec2 uFlowSky; // x = yol, y = hız farklarının sıklığı
uniform vec2 uFlowSea; // x = yol, y = şerit sıklığı
uniform float uFlowEdge;
uniform vec4 uShimmer; // x = kazanç, y = eşik, z = sıklık, w = hız

uniform float uPulseA; // gökkuşağı parlaması kazancı (yalnızca iniş tablosunda > 0)
uniform float uPulseB;
uniform float uPulseSeconds;

// Boya ile açılma
uniform float uTransition;
uniform float uRevealSoft;
uniform float uEdgeWidth;
uniform float uEdgeOpacity;
uniform vec3 uEdgeColor;
uniform vec2 uRevealStretch;
uniform float uRevealSlope;
uniform float uRevealBristle;

uniform float uDebug;

varying vec2 vUv;

/* ---------- gürültü ---------- */

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    sum += amp * vnoise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    amp *= 0.5;
  }
  return sum / 0.9375;
}

/* ---------- yardımcılar ---------- */

vec2 toTex(vec2 s, vec2 view, vec2 shift, float scale, vec2 origin) {
  s = origin + (s - origin) / scale;
  return shift + s * view;
}

// Dokular flipY ile yüklenir; tablo UV'sinde y aşağı doğru artar.
// bias: mip kayması (0 = keskin); tablonun dışındaki dolgu alanı bununla bulanır.
vec3 samplePainting(sampler2D tex, vec2 uv, float bias) {
  return texture2D(tex, vec2(uv.x, 1.0 - uv.y), bias).rgb;
}

// Bir elipsin dışında kalma oranı: yarıçapın içinde tam 0, dışarı doğru 1'e çıkar.
float outsideEllipse(vec2 uv, vec4 e, float aspect) {
  if (e.z <= 0.0) return 1.0;
  float d = length((uv - e.xy) * vec2(1.0, aspect) / e.zw);
  return smoothstep(1.0, 1.0 + uProtectSoft, d);
}

// x = gök ağırlığı, y = deniz ağırlığı, z = korunan alanların dışı (içeride 0)
vec3 zoneWeights(vec2 uv, vec2 zones, vec4 protect[3], float aspect) {
  float belowSky = smoothstep(zones.x - uZoneSoft, zones.x + uZoneSoft, uv.y);
  float belowSea = smoothstep(zones.y - uZoneSoft, zones.y + uZoneSoft, uv.y);
  float outside = outsideEllipse(uv, protect[0], aspect) *
                  outsideEllipse(uv, protect[1], aspect) *
                  outsideEllipse(uv, protect[2], aspect);
  return vec3(1.0 - belowSky, belowSky * (1.0 - belowSea), outside);
}

// Dokuyu örneklemeden önceki çok küçük UV kayması (yalnızca yatay).
vec2 liveShift(vec2 uv, vec3 w, float aspect) {
  vec2 p = vec2(uv.x, uv.y * aspect);
  // Gök: geniş, yavaş sürüklenen alan.
  float sky = vnoise(p * uSky.y + vec2(uTime * uSky.z, 0.0)) * 2.0 - 1.0;
  // Deniz: yatayda uzun, dikeyde sık şeritler; daha hızlı.
  float sea = vnoise(vec2(p.x * uSea.y * 0.5 + uTime * uSea.z, p.y * uSea.y * 6.0)) * 2.0 - 1.0;
  float shift = sky * uSky.x * w.x + sea * uSea.x * w.y;
  return vec2(shift * w.z * uAmpScale, 0.0);
}

/*
 * Canlı örnekleme. Akış: aynı tablo yarım döngü farkla iki kez örneklenir ve
 * çapraz geçirilir; her örnek başa sardığı anda ağırlığı sıfırdır, bu yüzden
 * sıçrama görünmez ve hareket hep aynı yöne sürer.
 * calm: 1 olan yerde akış yok (gökkuşağı).
 */
vec3 sampleLive(sampler2D tex, vec2 uv, vec3 w, float aspect, float calm, float bias) {
  vec2 p = vec2(uv.x, uv.y * aspect);
  vec2 wobble = liveShift(uv, w, aspect);

  float keep = w.z * (1.0 - calm) * uAmpScale;
  keep *= smoothstep(0.0, uFlowEdge, uv.x) * smoothstep(1.0, 1.0 - uFlowEdge, uv.x);

  // Gök: hep aynı yöne, yer yer daha hızlı. Deniz: şeritler zıt yönlere.
  float skyVar = 0.45 + 0.55 * vnoise(p * uFlowSky.y + 11.3);
  float seaVar = vnoise(vec2(p.x * 1.5, p.y * uFlowSea.y) + 4.1) * 2.0 - 1.0;
  float distSky = uFlowSky.x * skyVar * w.x * keep;
  float distSea = uFlowSea.x * seaVar * w.y * keep;

  // Yerel faz kayması: bütün tablo aynı anda nabız gibi atmasın.
  // Gök ve denizin döngü süreleri ayrıdır; her biri kendi çiftiyle örneklenir.
  float phaseShift = vnoise(p * 2.3 + 7.7);
  vec2 base = uv + wobble;

  float sky0 = fract(uTime / uFlowSeconds.x + phaseShift);
  float sky1 = fract(sky0 + 0.5);
  vec3 skyColor = mix(
    samplePainting(tex, base - vec2(distSky * (sky0 - 0.5), 0.0), bias),
    samplePainting(tex, base - vec2(distSky * (sky1 - 0.5), 0.0), bias),
    abs(2.0 * sky0 - 1.0)
  );

  float sea0 = fract(uTime / uFlowSeconds.y + phaseShift);
  float sea1 = fract(sea0 + 0.5);
  vec3 seaColor = mix(
    samplePainting(tex, base - vec2(distSea * (sea0 - 0.5), 0.0), bias),
    samplePainting(tex, base - vec2(distSea * (sea1 - 0.5), 0.0), bias),
    abs(2.0 * sea0 - 1.0)
  );

  // Gök bölgesinde gök çifti, altında deniz çifti (kumda yol 0: düz örnek).
  vec3 color = mix(seaColor, skyColor, w.x);

  // Deniz pırıltısı: iki gürültü katmanı ters yönde kayar, kesiştikleri yer parlar.
  float f = uShimmer.z;
  float t = uTime * uShimmer.w;
  float spark = vnoise(vec2(p.x * f * 0.35 + t, p.y * f)) *
                vnoise(vec2(p.x * f * 0.22 - t * 0.7, p.y * f * 1.7 + 5.0));
  spark = smoothstep(0.22, 0.6, spark);
  float lum = dot(color, vec3(0.299, 0.587, 0.114));
  float highlight = smoothstep(uShimmer.y, uShimmer.y + 0.14, lum);
  color *= 1.0 + uShimmer.x * spark * highlight * w.y * w.z * uAmpScale;

  return color;
}

vec3 debugTint(vec3 color, vec2 uv, vec3 w, vec2 zones) {
  color = mix(color, vec3(0.15, 0.45, 1.0), 0.35 * w.x * w.z); // gök: mavi
  color = mix(color, vec3(0.1, 0.85, 0.5), 0.35 * w.y * w.z); // deniz: yeşil
  color = mix(color, vec3(1.0, 0.15, 0.2), 0.45 * (1.0 - w.z)); // korunan: kırmızı
  float line = 1.0 - smoothstep(0.0, 0.0015, min(abs(uv.y - zones.x), abs(uv.y - zones.y)));
  return mix(color, vec3(1.0), line);
}

/*
 * Bir yuvanın rengi: canlı örnekleme, gökkuşağı parlaması, hata ayıklama boyası
 * ve tablonun dikeyde dışında kalan alanın dolgusu.
 */
vec3 drawLayer(
  sampler2D tex, sampler2D maskTex, vec2 uv, vec2 zones, vec4 protect[3],
  float aspect, vec4 fillTop, vec4 fillBottom, float pulseGain, vec4 window
) {
  // Dışarıda kalan mesafe (tablo yüksekliği cinsinden). Dışarısı tablonun
  // kenarından aynalanır; ayna yalnızca uFillMirror derinliğine kadar uzanır
  // (eller ve gökkuşağı ikinci kez görünmesin), ötesinde o satır sürer ve
  // doku giderek bulanır.
  float over = max(max(-uv.y, uv.y - 1.0), 0.0);
  float depth = min(over, uFillMirror);
  float mirrored = uv.y < 0.0 ? depth : (uv.y > 1.0 ? 1.0 - depth : uv.y);
  vec2 p = vec2(uv.x, clamp(mix(uv.y, mirrored, fillTop.w), 0.0, 1.0));
  float bias = fillTop.w * uFillBlur * smoothstep(0.0, uFillMirror * 3.0, over);

  vec3 w = zoneWeights(p, zones, protect, aspect);
  // Pencere dışı (kasa, pervaz, duvar) sabit kalır; sınır içeri doğru yumuşar.
  w.z *= smoothstep(window.x, window.x + uWindowSoft, p.x) *
         smoothstep(window.z, window.z - uWindowSoft, p.x) *
         smoothstep(window.y, window.y + uWindowSoft, p.y) *
         smoothstep(window.w, window.w - uWindowSoft, p.y);
  float calm = texture2D(maskTex, vec2(p.x, 1.0 - p.y)).r;
  vec3 color = sampleLive(tex, p, w, aspect, calm, bias);

  // Gökkuşağı: maske boyunca parlaklık yavaşça artıp azalır.
  float pulse = 0.5 - 0.5 * cos(6.2831853 * uTime / uPulseSeconds);
  color *= 1.0 + pulseGain * calm * pulse;

  if (uDebug > 0.5) {
    color = debugTint(color, p, w, zones);
    color = mix(color, vec3(1.0, 0.9, 0.1), 0.5 * calm);
  }

  if (over > 0.0) {
    vec4 fill = uv.y < 0.0 ? fillTop : fillBottom;
    color = mix(color, fill.rgb, fill.w * smoothstep(0.0, uFillFade, over));
  }
  return color;
}

void main() {
  vec2 s = vec2(vUv.x, 1.0 - vUv.y); // ekran UV'si, y aşağı

  /* ---- A: ekrandaki tablo ---- */
  vec2 uvA = toTex(s, uViewA, uShiftA, uScaleA, uOriginA);
  vec3 colA = drawLayer(uTexA, uMaskA, uvA, uZonesA, uProtectA, uAspectA, uFillTopA, uFillBottomA, uPulseA, uWindowA);

  vec3 color = colA;

  /* ---- B: sonraki tablo, boya ile açılır ---- */
  if (uTransition > 0.0) {
    vec2 uvB = toTex(s, uViewB, uShiftB, uScaleB, uOriginB);
    vec3 colB = drawLayer(uTexB, uMaskB, uvB, uZonesB, uProtectB, uAspectB, uFillTopB, uFillBottomB, uPulseB, uWindowB);

    // n: yatayda uzatılmış fbm + soldan sağa hafif eğim => yatay fırça şeritleri
    float screenAspect = uResolution.x / uResolution.y;
    vec2 rp = vec2(s.x * screenAspect, s.y) * uRevealStretch;
    float n = fbm(rp);
    // Kıl izleri: yatayda çok uzun, dikeyde sık çizgiler.
    float bristle = vnoise(vec2(rp.x * 0.6 + 3.7, rp.y * 9.0));
    n = mix(n, bristle, uRevealBristle);
    n = smoothstep(0.2, 0.8, n);
    n = mix(n, s.x, uRevealSlope);

    // t iki uçta biraz taşar ki 0'da tamamen A, 1'de tamamen B olsun.
    float pad = max(uRevealSoft, uEdgeWidth);
    float t = mix(-pad, 1.0 + pad, uTransition);

    float mask = smoothstep(t - uRevealSoft, t + uRevealSoft, n); // 1 = hâlâ A
    color = mix(colB, colA, mask);

    // Islak boya şeridi: maskenin türevi (çan eğrisi), genişliği ayrı sabitte.
    float e = smoothstep(t - uEdgeWidth, t + uEdgeWidth, n);
    float edge = 4.0 * e * (1.0 - e);
    color = mix(color, uEdgeColor, edge * uEdgeOpacity);
  }

  gl_FragColor = vec4(color, 1.0);
}
