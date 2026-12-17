// Paylaşılabilir hikâye görselleri (1080x1920 PNG). Her şey tarayıcıda, canvas ile çizilir;
// hiçbir şey sunucuya yüklenmez. Görsele ad, adres ve kart kodu girmez: yalnızca şehir,
// ülke, km, tarih ve sayılar.
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { StampFace } from '../components/StampBook.jsx';
import { appCopy } from '../content/appCopy.js';
import { placeLabel, routePhrase } from './placeNames.js';

export const STORY_W = 1080;
export const STORY_H = 1920;

const INK = '#2b2530';
const INK_SOFT = '#5b3a4a';
const INK_MUTED = '#6a4f5c';
const PAPER = '#f3ead6';
const SEAL = '#9e2b25';
const BRASS = '#d9c08a';
const IVORY = '#f4efe6';

// Yazı aileleri uygulamanın o anki değişkenlerinden okunur (--font-display, --font-body);
// böylece görsel sitenin güncel yazı düzenini izler. Değişken yoksa bu yedekler kullanılır.
let DISPLAY = '"Fraunces", "Cormorant Garamond", Georgia, serif';
let BODY = '"EB Garamond", Georgia, serif';
const SMALL_CAPS = '"Cormorant Garamond", Georgia, serif';

function readAppFonts() {
  const el = document.querySelector('.iris-app');
  if (!el) return;
  const css = getComputedStyle(el);
  const display = css.getPropertyValue('--font-display').trim();
  const body = css.getPropertyValue('--font-body').trim();
  if (display) DISPLAY = display;
  if (body) BODY = body;
}

/** Yazı tiplerinin (Türkçe harfleri içeren alt kümeleriyle) yüklenmesini bekler. */
async function ensureFonts(texts) {
  readAppFonts();
  const sample = `${texts.filter(Boolean).join(' ')} 0123456789 km`;
  const specs = [
    `italic 500 96px ${DISPLAY}`,
    `italic 400 96px ${DISPLAY}`,
    `500 96px ${DISPLAY}`,
    `500 48px ${BODY}`,
    `400 48px ${BODY}`,
    `italic 500 48px ${BODY}`,
    `italic 400 48px ${BODY}`,
    `600 40px ${SMALL_CAPS}`,
  ];
  try {
    await Promise.all(specs.map((spec) => document.fonts.load(spec, sample)));
    await document.fonts.ready;
  } catch {
    /* yazı tipi yüklenemezse yedek serif kullanılır */
  }
}

function makeCanvas(w = STORY_W, h = STORY_H) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** İnce kâğıt dokusu: açık ve koyu noktalardan oluşan tekrarlı desen. */
function grainPattern(ctx, strength, seed = 7) {
  const tile = makeCanvas(256, 256);
  const tctx = tile.getContext('2d');
  const img = tctx.createImageData(256, 256);
  const rnd = seeded(seed);
  for (let i = 0; i < img.data.length; i += 4) {
    const light = rnd() > 0.5;
    img.data[i] = light ? 255 : 30;
    img.data[i + 1] = light ? 246 : 20;
    img.data[i + 2] = light ? 226 : 10;
    img.data[i + 3] = Math.floor(rnd() * strength);
  }
  tctx.putImageData(img, 0, 0);
  return ctx.createPattern(tile, 'repeat');
}

/** Sıcak koyu oda: ortada bal rengi ışık, zarf astarı deseni, doku ve kenarlarda kararma. */
function paintRoom(ctx) {
  const glow = ctx.createRadialGradient(STORY_W * 0.5, STORY_H * 0.36, 40, STORY_W * 0.5, STORY_H * 0.5, STORY_H * 0.85);
  glow.addColorStop(0, '#4a3825');
  glow.addColorStop(0.42, '#2e2319');
  glow.addColorStop(1, '#130d08');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, STORY_W, STORY_H);

  // Zarf astarı: iç içe ince baklavalar, çok soluk altın
  ctx.save();
  ctx.strokeStyle = 'rgba(217, 192, 138, 0.06)';
  ctx.lineWidth = 1.4;
  const step = 54;
  for (let y = -step; y < STORY_H + step; y += step) {
    for (let x = -step; x < STORY_W + step; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, y + step / 2);
      ctx.lineTo(x + step / 2, y);
      ctx.lineTo(x + step, y + step / 2);
      ctx.lineTo(x + step / 2, y + step);
      ctx.closePath();
      ctx.stroke();
    }
  }
  ctx.restore();

  ctx.fillStyle = grainPattern(ctx, 26, 11);
  ctx.fillRect(0, 0, STORY_W, STORY_H);

  const vignette = ctx.createRadialGradient(STORY_W / 2, STORY_H * 0.42, STORY_H * 0.3, STORY_W / 2, STORY_H * 0.45, STORY_H * 0.78);
  vignette.addColorStop(0, 'rgba(10, 7, 4, 0)');
  vignette.addColorStop(1, 'rgba(10, 7, 4, 0.62)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, STORY_W, STORY_H);
}

/** Fildişi kâğıt yaprağı: hafif eğik, gölgeli, kenarı biraz koyu, dokulu. */
function paintPaper(ctx, { x, y, w, h, tilt = -1 }) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate((tilt * Math.PI) / 180);
  ctx.translate(-w / 2, -h / 2);

  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 60;
  ctx.shadowOffsetY = 28;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, w, h);
  ctx.shadowColor = 'transparent';

  const light = ctx.createLinearGradient(0, 0, w, h);
  light.addColorStop(0, 'rgba(255, 252, 240, 0.55)');
  light.addColorStop(0.55, 'rgba(255, 252, 240, 0)');
  light.addColorStop(1, 'rgba(150, 110, 60, 0.16)');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, w, h);

  const edge = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.45, w / 2, h / 2, Math.max(w, h) * 0.72);
  edge.addColorStop(0, 'rgba(120, 84, 40, 0)');
  edge.addColorStop(1, 'rgba(120, 84, 40, 0.2)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = grainPattern(ctx, 34, 3);
  ctx.fillRect(0, 0, w, h);
  // Koordinatlar yaprağın içinde kalır; çağıran restore etmeli.
}

/** StampFace çizimini (SVG) ve rengini almak için pulu ayrı bir köke bir kez çizer. */
function stampArt(stamp) {
  const host = document.createElement('div');
  const root = createRoot(host);
  flushSync(() => root.render(createElement(StampFace, { stamp })));
  const perf = host.firstElementChild;
  const art = {
    color: perf?.style.getPropertyValue('--stamp-color') || SEAL,
    value: host.querySelector('.collector-stamp__val')?.textContent || '',
    inner: host.querySelector('svg')?.innerHTML || '',
  };
  root.unmount();
  return art;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function svgImage(inner, color) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60" width="600" height="600" fill="none" stroke="${color}" color="${color}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
  return loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
}

/** Tırtıklı kenarlı posta pulu: renkli yüz, fildişi çizim, değer ve IRIS yazısı. */
async function drawStamp(ctx, { cx, cy, w, tilt = 3, stamp, value }) {
  const art = stampArt(stamp);
  const h = Math.round(w * 1.2);
  const pad = Math.round(w * 0.06);
  const r = Math.max(4, Math.round(w * 0.028));
  const piece = makeCanvas(w + 2, h + 2);
  const p = piece.getContext('2d');

  p.fillStyle = art.color;
  p.fillRect(1, 1, w, h);
  // Tırtıklar: kenar boyunca yarım daireler oyulur
  p.globalCompositeOperation = 'destination-out';
  const holes = (len) => Math.max(6, Math.round(len / (r * 3.1)));
  const nx = holes(w);
  const ny = holes(h);
  for (let i = 0; i <= nx; i += 1) {
    const x = 1 + (w * i) / nx;
    p.beginPath();
    p.arc(x, 1, r, 0, Math.PI * 2);
    p.arc(x, h + 1, r, 0, Math.PI * 2);
    p.fill();
  }
  for (let i = 0; i <= ny; i += 1) {
    const y = 1 + (h * i) / ny;
    p.beginPath();
    p.arc(1, y, r, 0, Math.PI * 2);
    p.arc(w + 1, y, r, 0, Math.PI * 2);
    p.fill();
  }
  p.globalCompositeOperation = 'source-over';

  // İç çerçeve
  p.strokeStyle = 'rgba(244, 239, 230, 0.6)';
  p.lineWidth = Math.max(1.5, w * 0.008);
  p.strokeRect(1 + pad * 1.6, 1 + pad * 1.6, w - pad * 3.2, h - pad * 3.2);

  // Değer (sağ üst) ve IRIS (alt)
  p.fillStyle = IVORY;
  p.textBaseline = 'alphabetic';
  p.font = `600 ${Math.round(w * 0.13)}px ${SMALL_CAPS}`;
  p.textAlign = 'right';
  p.fillText(value ?? art.value, w - pad * 2.4, pad * 2.4 + w * 0.12);
  p.textAlign = 'center';
  p.font = `600 ${Math.round(w * 0.105)}px ${SMALL_CAPS}`;
  if ('letterSpacing' in p) p.letterSpacing = `${Math.round(w * 0.024)}px`;
  p.fillText('IRIS', w / 2 + 1, h - pad * 2.6);
  if ('letterSpacing' in p) p.letterSpacing = '0px';

  if (art.inner) {
    try {
      const img = await svgImage(art.inner, IVORY);
      const size = w * 0.6;
      p.drawImage(img, (w - size) / 2 + 1, h * 0.46 - size / 2 + 1, size, size);
    } catch {
      /* çizim yüklenemezse pul sade kalır */
    }
  }

  // Kâğıt dokusu
  p.globalCompositeOperation = 'source-atop';
  p.fillStyle = grainPattern(p, 40, 5);
  p.fillRect(0, 0, w + 2, h + 2);
  p.globalCompositeOperation = 'source-over';

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((tilt * Math.PI) / 180);
  ctx.shadowColor = 'rgba(40, 20, 10, 0.35)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 8;
  ctx.drawImage(piece, -w / 2, -h / 2);
  ctx.restore();
  return { w, h };
}

/** Halka boyunca yazı (posta damgası). Yazı halkayı doldurana kadar aralık açılır. */
function ringText(ctx, text, cx, cy, radius, size, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let fontSize = size;
  ctx.font = `600 ${fontSize}px ${SMALL_CAPS}`;
  const circumference = Math.PI * 2 * radius;
  // Kısa yazı halkayı doldurana kadar tekrarlanır; harfler arası seyrek kalmasın.
  const once = text;
  while (ctx.measureText(`${text}${once}`).width < circumference * 0.9) text = `${text}${once}`;
  while (ctx.measureText(text).width > circumference * 0.92 && fontSize > 14) {
    fontSize -= 1;
    ctx.font = `600 ${fontSize}px ${SMALL_CAPS}`;
  }
  const chars = [...text];
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0);
  const gap = (circumference - total) / chars.length;
  let angle = -Math.PI / 2;
  chars.forEach((ch, i) => {
    const step = (widths[i] + gap) / radius;
    angle += step / 2;
    ctx.save();
    ctx.translate(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
    ctx.rotate(angle + Math.PI / 2);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
    angle += step / 2;
  });
  ctx.restore();
}

/** Soluk posta damgası: çift halka, halkada yazı, ortada yıl, yanında dalgalı iptal çizgileri. */
function drawPostmark(ctx, { cx, cy, radius, ring, center, color = SEAL, alpha = 0.62, waves = true }) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.rotate((-9 * Math.PI) / 180);
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.6, 0, Math.PI * 2);
  ctx.stroke();
  ringText(ctx, ring, 0, 0, radius * 0.8, Math.round(radius * 0.2), color);
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${Math.round(radius * 0.27)}px ${SMALL_CAPS}`;
  ctx.fillText(center, 0, 2);
  if (waves) {
    ctx.lineWidth = 3.4;
    for (let row = -1.5; row <= 1.5; row += 1) {
      const y = row * radius * 0.32;
      ctx.beginPath();
      for (let x = radius * 1.12; x <= radius * 3.3; x += 6) {
        const yy = y + Math.sin((x / radius) * 5.2) * radius * 0.07;
        if (x === radius * 1.12) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}

function wrapLines(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Metni verilen genişliğe ve satır sayısına sığana kadar küçültür. */
function fitText(ctx, text, { font, start, min, maxWidth, maxLines }) {
  let size = start;
  let lines = [];
  while (size >= min) {
    ctx.font = font(size);
    lines = wrapLines(ctx, text, maxWidth);
    const widest = Math.max(0, ...lines.map((l) => ctx.measureText(l).width));
    if (lines.length <= maxLines && widest <= maxWidth) break;
    size -= 2;
  }
  ctx.font = font(Math.max(size, min));
  return { size: Math.max(size, min), lines };
}

function drawLines(ctx, lines, { x, y, lineHeight, color, align = 'left' }) {
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  lines.forEach((line, i) => ctx.fillText(line, x, y + i * lineHeight));
  return y + (lines.length - 1) * lineHeight;
}

function drawBrand(ctx, label) {
  ctx.save();
  ctx.strokeStyle = 'rgba(217, 192, 138, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(STORY_W / 2 - 150, 1712);
  ctx.lineTo(STORY_W / 2 + 150, 1712);
  ctx.stroke();
  ctx.fillStyle = BRASS;
  ctx.textAlign = 'center';
  ctx.font = `italic 500 58px ${DISPLAY}`;
  ctx.fillText(label, STORY_W / 2, 1800);
  ctx.restore();
}

function ruledLines(ctx, { x, y, w, count, gap }) {
  ctx.save();
  ctx.strokeStyle = 'rgba(28, 38, 51, 0.13)';
  ctx.lineWidth = 2;
  for (let i = 0; i < count; i += 1) {
    ctx.beginPath();
    ctx.moveTo(x, y + i * gap);
    ctx.lineTo(x + w, y + i * gap);
    ctx.stroke();
  }
  ctx.restore();
}

function toBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('blob'))), 'image/png');
  });
}

function parseDate(value) {
  if (!value) return new Date();
  const date = new Date(String(value).includes('T') ? value : `${String(value).replace(' ', 'T')}Z`);
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

function formatDate(value, lang) {
  return parseDate(value).toLocaleDateString(lang === 'tr' ? 'tr-TR' : 'en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

const ROAD_STAMP = { id: 'share_road', series: 'road', target: 1, tiers: 1 };
const SEA_STAMP = { id: 'share_sea', series: 'countries', target: 1, tiers: 1 };

/**
 * Ulaşan bir kartın hikâye görseli.
 * data: { direction, fromCity, fromCountry, toCity, toCountry, km, days, stampedAt }
 * Şehirler önceden gizlilik kuralına göre süzülmüş gelir: boş şehir yerine ülke adı yazılır.
 */
export async function buildCardStory(lang, data) {
  const t = appCopy[lang].share;
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';
  const from = placeLabel(data.fromCity, data.fromCountry, lang);
  const to = placeLabel(data.toCity, data.toCountry, lang);
  const km = Math.max(0, Math.round(Number(data.km) || 0));
  const headline = t.cardHeadline(data.direction, km.toLocaleString(locale), km);
  const route = t.cardRoute(routePhrase(from, to, lang), Number(data.days) || 0);
  const dateLine = t.stampedOn(formatDate(data.stampedAt, lang));
  const year = String(parseDate(data.stampedAt).getFullYear());
  const ring = [from, to, year].filter(Boolean).map((p) => p.replace(/^the /, '')).join(' • ') + ' • ';
  await ensureFonts([headline, route, dateLine, ring, t.brand]);

  const canvas = makeCanvas();
  const ctx = canvas.getContext('2d');
  paintRoom(ctx);

  const paper = { x: 96, y: 210, w: 888, h: 1330, tilt: -1.3 };
  paintPaper(ctx, paper);
  const pw = paper.w;

  await drawStamp(ctx, {
    cx: pw - 210,
    cy: 250,
    w: 250,
    tilt: 3.5,
    stamp: data.direction === 'sent' ? SEA_STAMP : ROAD_STAMP,
    value: year,
  });
  drawPostmark(ctx, { cx: pw - 400, cy: 360, radius: 150, ring, center: year });

  const left = 84;
  const maxWidth = pw - left * 2;
  const head = fitText(ctx, headline, {
    font: (s) => `italic 500 ${s}px ${DISPLAY}`,
    start: 112,
    min: 66,
    maxWidth,
    maxLines: 3,
  });
  let y = drawLines(ctx, head.lines, { x: left, y: 690, lineHeight: head.size * 1.1, color: INK });

  if (route) {
    const sub = fitText(ctx, route, { font: (s) => `italic 500 ${s}px ${BODY}`, start: 58, min: 38, maxWidth, maxLines: 2 });
    y = drawLines(ctx, sub.lines, { x: left, y: y + 110, lineHeight: sub.size * 1.3, color: INK_SOFT });
  }
  ctx.font = `500 40px ${BODY}`;
  y = drawLines(ctx, [dateLine], { x: left, y: y + 90, lineHeight: 50, color: INK_MUTED });

  // Yazı satırları metnin altından başlar, yaprağın altına kadar (en çok dört çizgi).
  const linesTop = Math.max(y + 100, paper.h - 300);
  const lineCount = Math.max(0, Math.min(4, Math.floor((paper.h - 80 - linesTop) / 62) + 1));
  ruledLines(ctx, { x: left, y: linesTop, w: maxWidth, count: lineCount, gap: 62 });
  ctx.restore();

  drawBrand(ctx, t.brand);
  return toBlob(canvas);
}

/**
 * Yeni kazanılan bir pulun hikâye görseli.
 * data: { stamp, title, goal, earnedAt }
 */
export async function buildStampStory(lang, data) {
  const t = appCopy[lang].share;
  const lead = t.stampLead;
  const goalLine = data.goal ? t.stampGoal(data.goal) : '';
  const dateLine = formatDate(data.earnedAt, lang);
  const year = String(parseDate(data.earnedAt).getFullYear());
  await ensureFonts([data.title, lead, goalLine, dateLine, t.brand, t.stampRing]);

  const canvas = makeCanvas();
  const ctx = canvas.getContext('2d');
  paintRoom(ctx);

  const paper = { x: 110, y: 200, w: 860, h: 1360, tilt: 1.1 };
  paintPaper(ctx, paper);
  const pw = paper.w;

  await drawStamp(ctx, { cx: pw / 2, cy: 330, w: 290, tilt: -2.5, stamp: data.stamp });
  drawPostmark(ctx, { cx: pw / 2 + 150, cy: 470, radius: 112, ring: `${t.stampRing} • ${year} • `, center: year, alpha: 0.5 });

  const maxWidth = pw - 150;
  ctx.font = `italic 500 46px ${BODY}`;
  const leadFit = fitText(ctx, lead, { font: (s) => `italic 500 ${s}px ${BODY}`, start: 50, min: 34, maxWidth, maxLines: 1 });
  let y = drawLines(ctx, leadFit.lines, { x: pw / 2, y: 720, lineHeight: leadFit.size * 1.3, color: INK_SOFT, align: 'center' });

  const head = fitText(ctx, data.title, {
    font: (s) => `italic 500 ${s}px ${DISPLAY}`,
    start: 112,
    min: 70,
    maxWidth,
    maxLines: 2,
  });
  y = drawLines(ctx, head.lines, { x: pw / 2, y: y + head.size * 1.25, lineHeight: head.size * 1.08, color: INK, align: 'center' });

  if (goalLine) {
    const g = fitText(ctx, goalLine, { font: (s) => `500 ${s}px ${BODY}`, start: 50, min: 34, maxWidth, maxLines: 2 });
    y = drawLines(ctx, g.lines, { x: pw / 2, y: y + 110, lineHeight: g.size * 1.3, color: INK_SOFT, align: 'center' });
  }
  ctx.font = `500 40px ${BODY}`;
  y = drawLines(ctx, [dateLine], { x: pw / 2, y: y + 84, lineHeight: 50, color: INK_MUTED, align: 'center' });
  const linesTop = Math.max(y + 90, paper.h - 200);
  const lineCount = Math.max(0, Math.min(2, Math.floor((paper.h - 60 - linesTop) / 60) + 1));
  ruledLines(ctx, { x: 120, y: linesTop, w: pw - 240, count: lineCount, gap: 60 });
  ctx.restore();

  drawBrand(ctx, t.brand);
  return toBlob(canvas);
}

/**
 * Yıllık özetin hikâye görseli: yalnızca sayılar, km, şehir ve ülke sayısı.
 * summary: /api/summary yanıtı
 */
export async function buildSummaryStory(lang, summary) {
  const t = appCopy[lang].share;
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';
  const title = t.summaryTitle(summary.year);
  const rows = [
    { big: `${summary.totalKm.toLocaleString(locale)} km`, note: t.summaryKm },
    { big: String(summary.sent), note: t.summarySent(summary.sent) },
    { big: String(summary.received), note: t.summaryReceived(summary.received) },
    { big: t.summaryPlaces(summary.cities, summary.countries), note: t.summaryPlacesNote },
  ];
  if (summary.stampsEarned > 0) rows.push({ big: String(summary.stampsEarned), note: t.summaryStamps(summary.stampsEarned) });
  await ensureFonts([title, t.brand, ...rows.flatMap((r) => [r.big, r.note])]);

  const canvas = makeCanvas();
  const ctx = canvas.getContext('2d');
  paintRoom(ctx);

  ctx.save();
  ctx.fillStyle = IVORY;
  ctx.textAlign = 'left';
  const head = fitText(ctx, title, { font: (s) => `italic 500 ${s}px ${DISPLAY}`, start: 112, min: 64, maxWidth: 860, maxLines: 2 });
  const titleEnd = drawLines(ctx, head.lines, { x: 110, y: 230, lineHeight: head.size * 1.12, color: IVORY });
  ctx.restore();

  const paperTop = Math.round(titleEnd + head.size * 0.55);
  const paper = { x: 92, y: paperTop, w: 896, h: Math.min(1250, 1620 - paperTop), tilt: -0.9 };
  paintPaper(ctx, paper);
  const pw = paper.w;
  // Pul ve damga yaprağın sağ üst köşesinde, satırların üstünde durur.
  await drawStamp(ctx, { cx: pw - 125, cy: 125, w: 150, tilt: 4, stamp: ROAD_STAMP, value: String(summary.year) });
  drawPostmark(ctx, { cx: pw - 290, cy: 140, radius: 78, ring: `${t.brand} • ${summary.year} • `, center: String(summary.year), alpha: 0.45, waves: false });

  const left = 84;
  const firstTop = 250;
  const gap = (paper.h - firstTop - 40) / rows.length;
  rows.forEach((row, i) => {
    const top = firstTop + i * gap - 40;
    const big = fitText(ctx, row.big, {
      font: (s) => `italic 500 ${s}px ${DISPLAY}`,
      start: i === 0 ? 120 : 100,
      min: 56,
      maxWidth: pw - left * 2,
      maxLines: 1,
    });
    drawLines(ctx, big.lines, { x: left, y: top + big.size * 0.82, lineHeight: big.size, color: i === 0 ? SEAL : INK });
    const note = fitText(ctx, row.note, { font: (s) => `italic 500 ${s}px ${BODY}`, start: 44, min: 32, maxWidth: pw - left * 2, maxLines: 1 });
    drawLines(ctx, note.lines, { x: left, y: top + big.size * 0.82 + 62, lineHeight: 50, color: INK_SOFT });
  });
  ctx.restore();

  drawBrand(ctx, t.brand);
  return toBlob(canvas);
}

/** Paylaşım dosyası: Web Share API dosya destekliyorsa onu, yoksa indirmeyi kullanır. */
export function shareFile(blob, filename) {
  return new File([blob], filename, { type: 'image/png' });
}

export function canShareFile(file) {
  try {
    return Boolean(navigator.canShare && navigator.share && navigator.canShare({ files: [file] }));
  } catch {
    return false;
  }
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
