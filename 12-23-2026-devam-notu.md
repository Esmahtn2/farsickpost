# Sent by Iris: devam notu (23 Aralık 2026)

Başka bir bilgisayardan devam etmek için. Bu depo herkese açık: buraya parola, API anahtarı, ev adresi ya da kişisel e-posta yazma.

Claude Code'a ilk mesaj olarak şunu yaz: "12-23-2026-devam-notu.md dosyasını oku, oradan devam edelim."

## 1. Yeni bilgisayarda kurulum

1. Node.js (20.12 ya da üstü), Git ve Chrome kur.
2. `git clone https://github.com/Esmahtn2/farsickpost.git`
3. `cd farsickpost`, sonra `npm install`
4. `npm run dev -- --host` ile aç: http://localhost:5173 (telefondan denemek için terminalde çıkan ağ adresi)
5. Giriş, Sergi gibi iç sayfalar için ikinci terminalde `npm run dev:server` (3001 kapısı). `data/` yoksa boş veritabanıyla başlar.
6. Commit kimliği: `git config user.name "Esmahtn2"` ve GitHub'ın verdiği noreply adresi. İş hesabından commit atılmıyor.

### Depoda olmayanlar (gerekirse elle taşı)

| Ne | Neden yok | Gerekli mi |
|---|---|---|
| `gorseller/` (468 MB) | Ham görsel ve videolar, büyük | Yalnızca yeni görsel ya da klip üretirken |
| `data/` | Yerel veritabanı, kişisel veri içerebilir | Eski deneme hesapları lazımsa |
| `.env` | Gizli anahtar | Yeni bilgisayarda `.env.example` dosyasından oluştur |
| `.vercel/` | Bilgisayara özel bağlantı | `npx vercel login`, sonra `npx vercel link` ile `sentbyiris` projesini seç |

## 2. Yayın

- Canlı: https://sentbyiris.com (`www` ve `sentbyiris.vercel.app` de açılıyor)
- GitHub'a push etmek siteyi güncellemez. Yayın elle yapılır: `npx vercel deploy --prod --yes --archive=tgz` (yaklaşık 10 dakika)
- Canlıda yalnızca hikâye sayfası var. Giriş ve iç sayfalar kalıcı diskli bir Node sunucusu ister, Vercel'de çalışmaz.
- Alan adı Cloudflare'de. `@` ve `www` CNAME kayıtları Vercel'e gidiyor ve **DNS only** (gri bulut) kalmalı. Ad sunucularını Vercel'e çevirme, e-posta yönlendirmesi bozulur.
- İletişim adresi: info@sentbyiris.com (Cloudflare Email Routing, yalnızca alır). Çalıştığı deneme e-postasıyla henüz doğrulanmadı.

## 3. Şu anki durum

- **Hikâye:** boyalı yolcu ve perde, pelerinin yırtılması, mermer Iris, yolcu, mühürleyen yazıcı, kızıl gökte ulak, heykeller arasından iniş, siyah zarf, siyah mektup biçimli katılım kartı.
- **Masaüstü** yatay kare dizisiyle (`public/assets/v2/seq/world8`, 513 kare, 1600x900), **telefon** dikey kare dizisiyle (`world7m`, 283 kare) çalışır. İkisini de `src/components/filmPlayer.js` oynatır. `<video>` 24 Aralık 2026'da bırakıldı: geri kaydırırken donuyordu.
- **Sergi** yalnızca giriş yapanlara açık (sayfa ve `/api/gallery`). `/@kullanıcı` duvarları herkese açık. Kod hazır, çalışan sunucuda denenmedi.
- **Alt bilgi** hikâyede ve iç sayfalarda var.
- **Logo** yalnızca yazı: "Iris." ve kırmızı nokta. Dosyalar `marka/` klasöründe.

### Kodda nereye bakılır

| Konu | Dosya |
|---|---|
| Sahne zamanları, klip listesi | `src/content/story.js` |
| Hikâyenin motoru | `src/components/Story.jsx` |
| Telefon kareleri | `src/components/frameSequence.js` |
| Yırtılma, kül efektleri | `src/components/storyFx.js` |
| Şiir (TR / EN) | `src/content/verses.js` |
| Katılım kartı | `src/components/PostcardForm.jsx`, `src/content/postcard.js` |
| Alt bilgi | `src/components/SiteFooter.jsx`, `src/content/footer.js` |
| Gizlilik metinleri | `public/aydinlatma.html`, `public/privacy.html` |

## 4. Yapılacaklar

### Önce: bekleme listesini gerçekten açmak

- [x] Form canlıda Neon veritabanına (Vercel üzerinden kuruldu, `sentbyiris-db`, ücretsiz plan) kayıt alıyor; gizli panel `/k/<ADMIN_PATH>` adresinde. Adres ve şifre Vercel ortam değişkenlerinde ve yalnızca ana bilgisayardaki `data/12-24-2026-panel-girisi.txt` dosyasında (depoda yok). Kod `server/waitlist.js`, test `npm test`. Panelde `deneme@example.com` deneme kaydı var, silinebilir.
- Pelerin -> Iris geçişi `src/components/curtain.js` (WebGL perde, 2B yedeği var). Süresi `story.js` içindeki `HOLD`; formun ekranda kalma payı `TAIL`. Logo bileşeni `src/components/Logo.jsx`.
- [ ] Telefonda film yatay klipten kırpılıyor, konular tam oturmuyor. Kalıcı çözüm dikey (9:16) klip üretmek (ücretli).
- [ ] Vercel'de Settings > Git ile `Esmahtn2/farsickpost` bağlanırsa her push kendiliğinden canlıya çıkar.
- [x] Gizlilik metinleri tamamlandı (23.12.2026), taslak uyarısı kalktı
- [x] Gizlilik metinlerine veri sorumlusunun adı eklendi
- [ ] Gizlilik metninde açık adres yok ve metni hukukçu görmedi. Metin veritabanı olarak Neon'u yazıyor; başka yere taşınırsa 5. madde değişmeli.
- [x] Site ilk açılışta İngilizce; yalnızca ziyaretçinin seçtiği dil saklanıyor
- [ ] Forma ülke alanı, otomatik dil kaydı ve kayıt sonrası "arkadaşına gönder" bağlantısı (önerildi, onay bekliyor)
- [ ] info@sentbyiris.com adresini başka bir hesaptan dene

### Marka ve sosyal hesaplar

- [ ] Karar: profil resmi "Iris.", kapakta "Sent by Iris" ve tanıtım cümlesi (öneri bu)
- [x] Sekme simgesi yenilendi (`public/favicon.ico`, `favicon-48.png`, `favicon-192.png`, `apple-touch-icon.png`; eski `favicon.svg` artık kullanılmıyor)
- [x] Link paylaşılınca çıkan görsel eklendi (`public/paylasim.png`)
- [x] TikTok ve X `sentbyiris` adıyla açıldı, alt bilgiye eklendi (`src/content/footer.js` içindeki `SOCIAL_LINKS`)
- [x] Instagram `sent.byiris` adıyla açıldı, alt bilgiye eklendi
- [ ] Reddit hesabı açılmadı

### Site

- [ ] Gerçek telefonda dene: kaydırma akıcılığı, yırtılma, hızlı savurma
- [ ] Hikâyenin ortasında sayfa yenilenince film gelene kadar birkaç saniye düz mavi zemin görünüyor
- [ ] İngilizce şiiri gözden geçir, onaylanmadı
- [ ] `www` adresini yalın ada yönlendir
- [ ] İç sayfaların yeniden tasarımı (aşağıda), onay bekliyor
- [ ] Kullanılmayan eski klip ve kareleri temizle

### Açılıştan önce

- [ ] Kalıcı diskli sunucu. SQLite ile başlamak yeterli, Postgres sonra. Her gece otomatik yedek şart.
- [ ] Kullanım koşulları, 18 yaş onayı, hesap silme, şikâyetlere kimin bakacağı
- [ ] Hukukçuya iki soru: üyeler arası adres paylaşımı KVKK'da hangi aktarım yoluna girer; AB temsilcisi gerekir mi
- [ ] Sıra: tanıdıklarla kapalı deneme (10-20 kişi), davetle açılış, herkese açık

## 5. İç sayfalar için öneri: "Taş oda, kâğıt masa"

Zemin hikâyedeki gibi koyu; yazılan ve okunan her yer açık kâğıt. Kar, gökkuşağı çizgisi, bant ve ataş gider; pul, damga ve ip kalır. Tek tema, telefonda altta dört sekme (Gönder, Damgala, Kartlarım, Sergi).

- Renkler: kömür `#0e0d0c`, kurum `#1b1917`, mermer `#ece7dd`, kâğıt `#f6efe0`, mürekkep `#201c18`, mühür `#a3261f` (tek vurgu)
- Yazı: başlıkta Instrument Serif, gövdede EB Garamond, en az 16 piksel
- Sıra: ortak kabuk ve renkler, giriş, yazı masası, damgala, Kartlarım, Sergi, profil ve mektup arkadaşlığı, yıllık özet
- Bilinen hata: gece temasında yazı masasındaki "Yoldaki kartların" listesi neredeyse okunmuyor

Gemini uygulamasında üretilebilecek görseller. Her isteme şunu ekle: *Photorealistic studio photograph, white Carrara marble, near-black charcoal background, single hard warm key light from upper left, deep soft shadows. No text, no letters, no logos, no watermark.*

1. Giriş (4:5): A marble statue of the winged messenger goddess Iris seen from behind in three-quarter view, face hidden, holding out a small black envelope sealed with red wax; a thin straw rope passes through her fingers. Right third is empty darkness.
2. Kapalı zarf (1:1): A matte black envelope from directly above, glossy deep red wax seal in the centre, thin straw twine tied around it, generous empty space on all sides.
3. Açılmış zarf (1:1, aynı kadraj): The same envelope opened, seal broken in two, twine untied, the edge of a blank cream card sliding out.
4. Sergi (21:9): A dark charcoal stone gallery wall with a shallow empty marble niche in the centre lit by a narrow spotlight, a straw rope running along the wall.
5. Boş ekranlar (3:2): A single marble hand entering from the right edge, palm up, reaching toward a thin straw rope hanging in the left third.

## 6. Alınmış kararlar

- Ad her yerde "Sent by Iris"; "Iris." yalnızca görsel işaret. Klasör ve depo adı `farsickpost` kaldı.
- Açılıştaki perde sahnesi aynen kalır. Bölüm adlarının dev yazıları ve klip aralarındaki geçiş efektleri kapalı kalır.
- Dizeler ikilik, iki satır, girişteki başlıkla aynı yazı tipi. İp sürekli vurgulanmaz.
- Mektup arkadaşlığı isteğe bağlı: önerilen profiller, kısa notlu istek, kabulde karşılıklı adres. Sohbet yok.
- Ücretli Gemini video üretimi pahalı, kredi bitti. Görseller Gemini uygulamasında elle üretilip işleniyor.
- Başka sitelerin metni, görseli ya da kodu kopyalanmaz, yalnızca ilham alınır.

## 7. Yardımcı betikler (`araclar/betikler/`)

Chrome yolu Windows'a göre yazılı. `.cjs` betikleri için `npm install --no-save sharp`. Git Bash'te komutun başına `MSYS_NO_PATHCONV=1` koy.

| Betik | İş |
|---|---|
| `12-17-2026-cap3.mjs` | Hikâyeden istenen konumlarda ekran görüntüsü: `node 12-17-2026-cap3.mjs 9901 390 844 1 deneme "0,2.4,9,27"` |
| `12-23-2026-yukleme-kayit.mjs` | Sayfa yenilenirken ilk 5 saniyeyi kare kare kaydeder |
| `12-15-2026-seq.mjs`, `12-23-2026-seq-zaman.mjs`, `12-23-2026-world7-plan.mjs` | Klipten kare çıkarma |
| `12-23-2026-world7m-kirp.cjs` | Telefon için dikey kareler |
| `12-23-2026-tuval-yap.cjs`, `12-23-2026-inis-birlestir.cjs` | Uzun iniş görselini uzatma ve birleştirme |
| `12-23-2026-logo-son.html` | Logo dosyalarının kaynağı |

## 24 Aralık ek: ana sayfada "nasıl işliyor" ve telefon kadrajı

- Formdan önce iki ekran var: kartın üç adımı ve mektup arkadaşlığı. Metinler src/content/verses.js içinde (how, letters), süre src/content/story.js içindeki HOW.len.
- Telefon kareleri artık seq/world9m: Iris ve yazıcı geniş planlarında kamera geri çekildi (araclar/betikler/12-24-2026-world9m-kirp.cjs).
- Bekleyen: at sahnesi için dikey klip. Gemini'de üretilecek, kareler telefon dizisinin 212–260 arasına yerleşecek.
