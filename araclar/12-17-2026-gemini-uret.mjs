#!/usr/bin/env node
// Gemini API ile video (Gemini Omni Flash) ve görsel (Nano Banana) üretir.
// Not: Veo 3.1 Preview, 22 Ekim 2026'da kapatıldı; video artık Omni ile "Interactions" API'sinden üretilir.
// Bağımlılık yok: Node 18+ yeterli. Anahtar proje kökündeki .env dosyasından okunur:
//   GEMINI_API_KEY=...
//
// ÜCRETLİ: Varsayılan çalışma "deneme"dir (dry-run), hiçbir şey göndermez.
// Gerçekten üretmek için komuta --onayla ekle.
//
// Komutlar
//   modeller                      Anahtarın görebildiği video/görsel model adlarını listeler (ücretsiz)
//   video   --istem dosya.txt [--ilk ilk.png] [--son son.png] [--ref a.png --ref b.png]
//           [--oran 16:9|9:16] [--sure 3..10] [--cozunurluk 360p|720p|1080p|4k] [--ad klip1]
//           [--model gemini-omni-1.1-flash] [--onayla]
//           Görseller sırayla girdi olur: önce --ilk, sonra --son, sonra --ref'ler, en sonda istem metni.
//           --ilk ve --son birlikte verilirse model ilk kareden son kareye geçiş (interpolasyon) üretir.
//   gorsel  --istem dosya.txt [--ref a.png ...] [--oran 16:9] [--boyut 2K] [--ad kare1]
//           [--model gemini-2.5-flash-image] [--onayla]
//   devam   --dosya files/xxxx --ad klip1     Üretilmiş ama indirilememiş videoyu indirir (ücretsiz)
//
// Çıktılar: gorseller/12-17-2026-uretilen/AA-GG-YYYY-<ad>.mp4 | .png (tarih = bugün)
// Her çağrı araclar/uretim-kaydi.jsonl dosyasına bir satır olarak yazılır (anahtar asla yazılmaz).
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CIKTI = path.join(KOK, 'gorseller', '12-17-2026-uretilen');
const KAYIT = path.join(KOK, 'araclar', 'uretim-kaydi.jsonl');
const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const VARSAYILAN = { video: 'gemini-omni-1.1-flash', gorsel: 'gemini-2.5-flash-image' };

// --- .env (mevcut ortam değişkenini ezmez, değeri hiçbir yere yazdırmaz) ---
function envYukle() {
  const f = path.join(KOK, '.env');
  if (!fs.existsSync(f)) return;
  for (const satir of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = satir.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}
envYukle();

// --- argümanlar ---
const [komut, ...rest] = process.argv.slice(2);
const arg = { ref: [] };
for (let i = 0; i < rest.length; i++) {
  const k = rest[i];
  if (!k.startsWith('--')) continue;
  const ad = k.slice(2);
  if (ad === 'onayla') { arg.onayla = true; continue; }
  const v = rest[++i];
  if (ad === 'ref') arg.ref.push(v); else arg[ad] = v;
}

const dur = (m) => { console.error('Hata: ' + m); process.exit(1); };
const anahtar = () => {
  const k = process.env.GEMINI_API_KEY;
  if (!k) dur('GEMINI_API_KEY bulunamadı. Proje kökündeki .env dosyasına şunu yaz: GEMINI_API_KEY=anahtarın');
  return k;
};
const tarih = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}-${p(d.getDate())}-${d.getFullYear()}`;
};
const mime = (f) => ({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' })[path.extname(f).toLowerCase()] || dur('Desteklenmeyen görsel türü: ' + f);
const gorselOku = (f) => {
  const yol = path.resolve(f);
  if (!fs.existsSync(yol)) dur('Dosya yok: ' + f);
  return { mimeType: mime(yol), data: fs.readFileSync(yol).toString('base64'), _boyut: fs.statSync(yol).size, _ad: path.basename(yol) };
};
const inline = (g) => ({ inlineData: { mimeType: g.mimeType, data: g.data } });
const istemOku = () => {
  if (!arg.istem) dur('--istem dosya.txt gerekli');
  const yol = path.resolve(arg.istem);
  if (!fs.existsSync(yol)) dur('İstem dosyası yok: ' + arg.istem);
  return fs.readFileSync(yol, 'utf8').trim();
};
const kaydet = (o) => {
  fs.mkdirSync(path.dirname(KAYIT), { recursive: true });
  fs.appendFileSync(KAYIT, JSON.stringify({ zaman: new Date().toISOString(), ...o }) + '\n');
};
const dosyaAdi = (uz) => {
  fs.mkdirSync(CIKTI, { recursive: true });
  const ad = (arg.ad || komut).replace(/[^\p{L}\p{N}_-]+/gu, '-');
  let yol = path.join(CIKTI, `${tarih()}-${ad}${uz}`);
  for (let n = 2; fs.existsSync(yol); n++) yol = path.join(CIKTI, `${tarih()}-${ad}-${n}${uz}`); // asla üzerine yazmaz
  return yol;
};
const hataMetni = (j) => j.error?.message || j.ham || 'bilinmeyen hata';

// GET: fetch yeterli
async function al(yol) {
  const r = await fetch(`${BASE}/${yol}`, { headers: { 'x-goog-api-key': anahtar() } });
  const metin = await r.text();
  let j; try { j = JSON.parse(metin); } catch { j = { ham: metin.slice(0, 400) }; }
  if (!r.ok) dur(`API ${r.status}: ${hataMetni(j)}`);
  return j;
}
// POST: video üretimi dakikalar sürebilir; fetch'in 5 dk'lık başlık zaman aşımına takılmamak için https kullanılır
function gonder(yol, govde, zamanAsimiMs = 20 * 60 * 1000) {
  return new Promise((resolve, reject) => {
    const u = new URL(`${BASE}/${yol}`);
    const veri = JSON.stringify(govde);
    const req = https.request({
      hostname: u.hostname, path: u.pathname + u.search, method: 'POST',
      headers: { 'x-goog-api-key': anahtar(), 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(veri) },
    }, (res) => {
      const parcalar = [];
      res.on('data', (c) => parcalar.push(c));
      res.on('end', () => {
        const metin = Buffer.concat(parcalar).toString();
        let j; try { j = JSON.parse(metin); } catch { j = { ham: metin.slice(0, 400) }; }
        if (res.statusCode >= 400) return reject(new Error(`API ${res.statusCode}: ${hataMetni(j)}`));
        resolve(j);
      });
    });
    req.setTimeout(zamanAsimiMs, () => req.destroy(new Error('Zaman aşımı: yanıt gelmedi')));
    req.on('error', reject);
    req.write(veri);
    req.end();
  });
}

// --- video (Gemini Omni, Interactions API) ---
async function videoDosyasiIndir(dosyaAdi_) {
  // dosyaAdi_: "files/abc123" ya da tam URI
  const id = String(dosyaAdi_).match(/files\/([A-Za-z0-9_-]+)/)?.[1];
  if (!id) dur('Dosya kimliği anlaşılamadı: ' + dosyaAdi_);
  const bitis = Date.now() + 10 * 60 * 1000;
  for (;;) {
    const d = await al(`files/${id}`);
    const durum = typeof d.state === 'string' ? d.state : d.state?.name;
    if (durum === 'ACTIVE') break;
    if (durum === 'FAILED') dur('Video işlenemedi (FAILED).');
    if (Date.now() > bitis) dur(`10 dakika doldu. Sonra: node araclar/12-17-2026-gemini-uret.mjs devam --dosya files/${id} --ad ${arg.ad || 'video'}`);
    process.stdout.write('.');
    await new Promise((r) => setTimeout(r, 5000));
  }
  const r = await fetch(`${BASE}/files/${id}:download?alt=media`, { headers: { 'x-goog-api-key': anahtar() }, redirect: 'follow' });
  if (!r.ok) dur('İndirme başarısız: ' + r.status);
  const yol = dosyaAdi('.mp4');
  fs.writeFileSync(yol, Buffer.from(await r.arrayBuffer()));
  console.log('\nKaydedildi:', path.relative(KOK, yol), (fs.statSync(yol).size / 1048576).toFixed(1) + ' MB');
  return yol;
}

async function video() {
  const model = arg.model || VARSAYILAN.video;
  const istem = istemOku();
  const oran = arg.oran || '16:9';
  const cozunurluk = arg.cozunurluk || '720p';
  const sure = arg.sure ? +arg.sure : null;
  const ilk = arg.ilk && gorselOku(arg.ilk);
  const son = arg.son && gorselOku(arg.son);
  const refler = arg.ref.map(gorselOku);
  if (son && !ilk) dur('--son yalnızca --ilk ile birlikte kullanılır');
  if (!['16:9', '9:16'].includes(oran)) dur('--oran 16:9 veya 9:16 olmalı');
  if (!['360p', '720p', '1080p', '4k'].includes(cozunurluk)) dur('--cozunurluk 360p, 720p, 1080p veya 4k olmalı');
  if (sure !== null && !(sure >= 3 && sure <= 10)) dur('--sure 3 ile 10 arasında olmalı');

  const gorseller = [ilk, son, ...refler].filter(Boolean);
  const response_format = { type: 'video', aspect_ratio: oran, resolution: cozunurluk, delivery: 'uri' };
  if (sure !== null) response_format.duration = `${sure}s`;
  const govde = {
    model,
    input: [...gorseller.map((g) => ({ type: 'image', data: g.data, mime_type: g.mimeType })), { type: 'text', text: istem }],
    response_format,
  };

  console.log(`VİDEO  model=${model}  ${oran}  ${cozunurluk}  süre=${sure ? sure + ' sn' : 'modelin seçimi'}  (ses de üretilir, kullanmayacağız)`);
  console.log('İlk kare :', ilk ? `${ilk._ad} (${(ilk._boyut / 1024).toFixed(0)} KB)` : '-');
  console.log('Son kare :', son ? `${son._ad} (${(son._boyut / 1024).toFixed(0)} KB)` : '-');
  console.log('Referans :', refler.map((g) => g._ad).join(', ') || '-');
  console.log('İstem    :', istem.slice(0, 160).replace(/\s+/g, ' ') + (istem.length > 160 ? '…' : ''));
  if (!arg.onayla) { console.log('\nDENEME: hiçbir şey gönderilmedi. Ücretli üretim için komuta --onayla ekle.'); return; }

  console.log('\nGönderildi. Üretim birkaç dakika sürebilir, bu pencereyi kapatma…');
  const j = await gonder('interactions', govde);
  const adimlar = j.steps || [];
  const icerikler = adimlar.flatMap((a) => a.content || []).filter((c) => c.type === 'video');
  const uri = j.output_video?.uri || icerikler.find((c) => c.uri)?.uri;
  const ham = icerikler.find((c) => c.data)?.data;
  kaydet({ tur: 'video', model, oran, cozunurluk, sure, ad: arg.ad, etkilesim: j.id, durum: j.status, dosya: uri || null, istem });
  console.log('Etkileşim:', j.id, '| durum:', j.status);
  if (uri) {
    const yol = await videoDosyasiIndir(uri);
    kaydet({ tur: 'video-bitti', etkilesim: j.id, dosya: path.relative(KOK, yol) });
  } else if (ham) {
    const yol = dosyaAdi('.mp4');
    fs.writeFileSync(yol, Buffer.from(ham, 'base64'));
    console.log('Kaydedildi:', path.relative(KOK, yol), (fs.statSync(yol).size / 1048576).toFixed(1) + ' MB');
    kaydet({ tur: 'video-bitti', etkilesim: j.id, dosya: path.relative(KOK, yol) });
  } else {
    const metin = adimlar.flatMap((a) => a.content || []).filter((c) => c.type === 'text').map((c) => c.text).join(' ');
    dur('Video çıkmadı. Model yanıtı: ' + (metin || JSON.stringify(j).slice(0, 400)).slice(0, 500));
  }
}

// --- görsel ---
async function gorsel() {
  const model = arg.model || VARSAYILAN.gorsel;
  const istem = istemOku();
  const refler = arg.ref.map(gorselOku);
  const imageConfig = { aspectRatio: arg.oran || '16:9' };
  if (arg.boyut) imageConfig.imageSize = arg.boyut;
  const govde = {
    contents: [{ parts: [{ text: istem }, ...refler.map(inline)] }],
    generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig },
  };
  console.log(`GÖRSEL  model=${model}  ${imageConfig.aspectRatio}  ${arg.boyut || 'varsayılan boyut'}`);
  console.log('Referans :', refler.map((g) => g._ad).join(', ') || '-');
  console.log('İstem    :', istem.slice(0, 160).replace(/\s+/g, ' ') + (istem.length > 160 ? '…' : ''));
  if (!arg.onayla) { console.log('\nDENEME: hiçbir şey gönderilmedi. Ücretli üretim için komuta --onayla ekle.'); return; }

  const d = await gonder(`models/${model}:generateContent`, govde);
  const parcalar = d.candidates?.[0]?.content?.parts || [];
  const resim = parcalar.find((p) => p.inlineData);
  if (!resim) dur('Görsel çıkmadı. Model yanıtı: ' + (parcalar.map((p) => p.text).filter(Boolean).join(' ') || d.promptFeedback?.blockReason || 'boş').slice(0, 300));
  const uz = resim.inlineData.mimeType === 'image/jpeg' ? '.jpg' : '.png';
  const yol = dosyaAdi(uz);
  fs.writeFileSync(yol, Buffer.from(resim.inlineData.data, 'base64'));
  kaydet({ tur: 'gorsel', model, ad: arg.ad, dosya: path.relative(KOK, yol), istem });
  console.log('Kaydedildi:', path.relative(KOK, yol));
}

// --- diğer komutlar ---
async function modeller() {
  const d = await al('models?pageSize=200');
  const ad = (d.models || []).map((m) => m.name.replace('models/', '')).filter((n) => /veo|image|imagen|banana|omni|genie/i.test(n));
  console.log(ad.length ? ad.join('\n') : 'Video/görsel modeli görünmüyor (faturalandırma açık mı?).');
}
async function devam() {
  if (!arg.dosya) dur('--dosya files/xxxx gerekli');
  await videoDosyasiIndir(arg.dosya);
}

const komutlar = { video, gorsel, modeller, devam };
if (!komutlar[komut]) dur('Komut: modeller | video | gorsel | devam  (başlık yorumuna bak)');
komutlar[komut]().catch((e) => dur(e.message));
