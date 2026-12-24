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

## 24 Aralık ek: veri katmanı PostgreSQL'e taşındı

- **Tek veritabanı.** Bekleme listesi, panel ve uygulamanın tamamı (üyeler, şifreli adresler, kartlar, kart fotoğrafları, hız sınırı sayaçları) `DATABASE_URL` ile verilen aynı PostgreSQL'de durur. Kod: `server/db.js` (asenkron `get/all/run/tx`, SQL'de `$1` yer tutucuları). Havuz `server/waitlistDb.js` içindeki tek havuzdur.
- **Yerel geliştirme.** `DATABASE_URL` boşsa ve üretim değilse veri, `data/pglite/` altındaki yerel PGlite veritabanına yazılır (Postgres kurmak gerekmez, 4 örnek haberci eklenir). `data/` git'e girmez. Yerelde `.env` içinde canlı veritabanının adresi varsa sunucu ona bağlanır ve denemeler gerçek veriye yazılır; sunucu açılışta bunu uyarır. Üretimde `DATABASE_URL` yoksa sunucu açılmaz.
- **Eski dosyalar okunmuyor.** `data/iris.sqlite` ve `data/uploads/` artık okunmaz ve yazılmaz; yerinde duruyor, silinmedi. `DB_PATH` ve `UPLOADS_DIR` değişkenleri kalktı.
- **Fotoğraflar veritabanında.** `card_photos` tablosu; adresleri yine `/uploads/<ad>`. Sunan uç `server/api.js` içindeki `createUploadsRouter`.
- **Vercel.** `api/index.js` yalnızca `APP_ENABLED=1` iken uygulamayı açar; değilse bugünkü gibi yalnızca bekleme listesi ve panel çalışır. Açmadan önce `vercel.json` içine `/uploads/(.*)` → `/api` yönlendirmesi eklenmeli (şu an yalnızca `/api/*` ve `/k/*` işleve gidiyor; fotoğraflar o zamana kadar `/api/uploads/<ad>` adresinden de açılır). `ADDRESS_KEY` üretimde zorunlu.
- **Şema kuralı.** Tablolar yalnızca eklenerek büyür: `CREATE TABLE IF NOT EXISTS` ve `ALTER TABLE … ADD COLUMN IF NOT EXISTS`. Hiçbir tablo ya da sütun silinmez, boşaltılmaz, yeniden adlandırılmaz.
- **Zamanlar.** API'deki bütün zamanlar ISO-8601'dir (`2026-12-24T10:00:00.000Z`).

### Yedek alma ve yükleme (sunucu değişiminde veri kaybetmemek için)

PowerShell'de, proje klasöründe. Bağlantı adresi ekrana yazdırılmaz.

```powershell
# 1) Yedek al (veritabanında hiçbir şeyi değiştirmez; var olan dosyanın üzerine yazmaz)
$env:DATABASE_URL = '<şimdiki veritabanının adresi>'
node araclar/betikler/12-24-2026-yedek-al.mjs C:\yedekler\12-24-2026-iris-yedek.json

# 2) Yeni, BOŞ veritabanına yükle
$env:DATABASE_URL = '<yeni veritabanının adresi>'
node araclar/betikler/12-24-2026-yedek-yukle.mjs C:\yedekler\12-24-2026-iris-yedek.json
```

- Yedek tek bir JSON dosyasıdır: bütün tablolar, bütün satırlar, fotoğraflar base64. İki betik de tablo başına satır sayısını yazar.
- Yükleme, hedefte tek satır bile varsa hiçbir şey yapmadan durur. Tamamı tek işlemdir: bir sayı tutmazsa hepsi geri alınır ve betik hata koduyla çıkar. Kimlik sayaçları ileri alınır, yeni kayıtların numarası eskilerle çakışmaz.
- Adresler yedekte de şifrelidir. Yeni sunucuya **aynı `ADDRESS_KEY`** yazılmazsa adresler okunamaz; anahtarı yedekten ayrı bir yerde sakla.
- Yedek dosyası üyelerin e-postalarını ve şifre özetlerini içerir: depoya koyma, paylaşma.
- Taşıma sırası: siteyi kısa süre kapat (yeni kayıt gelmesin) → yedek al → yeni veritabanına yükle → sayıları karşılaştır → `DATABASE_URL` ve `ADDRESS_KEY` değerlerini yeni sunucuya yaz → aç. Eski veritabanını, yenisi bir süre sorunsuz çalışana kadar silme.
- Denemeler: `npm test` (hepsi bellekteki PGlite üzerinde çalışır, gerçek veritabanına bağlanmaz).

## 24 Aralık ek: uygulama canlıda açıldı

- sentbyiris.com artık uygulamanın tamamını sunuyor (Vercel işlevi + Neon). Açan ayarlar Vercel'de: APP_ENABLED=1, APP_ORIGIN, ADDRESS_KEY (gizli).
- Kayıt yalnızca davetle: panelde onayla, çıkan bağlantıyı e-postayla gönder. Yeni üye ilk kartı damgalanana kadar tek kart çeker.
- Kart akışı: çekildi, postaladım (20 gün içinde), ulaştı (postalandıktan sonra 60 gün). Süresi dolan kartta alıcı öne geçer.
- Adres şifreleme anahtarının kopyası yalnızca bu bilgisayarda: data/ klasöründe (GitHub'a gitmez). Başka bilgisayarda yok; güvenli bir yere ayrıca yazılmalı.
- Yedekler: data/ klasöründe açılış öncesi ve sonrası iki dosya. Yeni yedek: araclar/betikler/12-24-2026-yedek-al.mjs.
- Yerel sunucu geliştirme modunda uzak veritabanını yok sayar (yerel PGlite); bilerek bağlanmak için YEREL_UZAK_VERITABANI=1.
- Bekleyenler: e-posta servisi (RESEND_API_KEY), üyenin dili (ulaştı postası hep Türkçe), askıdaki üyenin eski kartlarının sergide gizlenmesi, şifre sıfırlama ekranları ve panelin yeni sayfalarının gözle kontrolü, Vercel'in GitHub'a bağlanması.
- Havuzda en az iki üye olmadan kimse kart çekemez ("no_recipients").

## 24 Aralık ek 2: otomatik e-posta, üyenin dili, sergi

- E-posta servisi kuruldu: Resend, Vercel üzerinden (ücretsiz plan). Alan adının DNS kayıtları Cloudflare'de (`send`, `rsend`, `resend._domainkey`); info@ adresini taşıyan eski kayıtlara dokunulmadı. Anahtar Vercel ayarlarında, depoda yok.
- Gerçek bir davet e-postası henüz denenmedi. Deneme: siteden ön kayıt ol, panelden onayla, posta geliyor mu bak. Gelmezse panel bağlantıyı ekranda gösterir.
- Üyenin dili: `users.ui_lang` (yalnızca yeni sütun). Kayıtta ve girişte yazılır; "kartın ulaştı" e-postası gönderenin dilinde gider.
- Sergi: askıya alınan üyenin gönderdiği ve aldığı kartlar listede ve sayımda görünmez; kartlar silinmez, karşı tarafın defterinde kalır.
- Gözle bakıldı (yerelde, uydurma veriyle): şifre yenileme ekranı, panelin Şikâyetler ve Üyeler sayfaları. Sorun çıkmadı.
- Yedekler: data/ klasöründe sütun öncesi ve sonrası iki dosya daha; bekleme listesi satırları birebir aynı.
- `www.sentbyiris.com` siteyi doğrudan açıyor, ana adrese yönlenmiyor. Vercel > Domains'ten "Redirect to sentbyiris.com" seçilebilir (isteğe bağlı).
- Hâlâ bekleyenler: gerçek telefonda hikâye sayfası denemesi, kullanılmayan `world9m` klasörünün silinmesi (onay bekliyor), `deneme@example.com` ön kaydı, hukukçu kontrolü, tanıtım videosu planı, Reddit hesabı.

## 24 Aralık ek 3: sağlamlık düzeltmeleri ve ölçümler

- Giriş ve hesap silme sınırı artık aynı anda gelen isteklerde aşılmıyor (hak önce ayrılır, şifre doğruysa geri verilir). Damga ve şifre sıfırlama sınırları eski yöntemle çalışıyor; orada tahmin edilecek gizli bir şey olmadığı için bırakıldı.
- Kart çekiminde veritabanı kilitlenme bildirirse işlem baştan denenir.
- Sergide "bugünün kartı" için bütün fotoğraflı kartlar yüklenmiyor.
- Kullanılmayan `world9m` klasörü ve canlıdaki `deneme@example.com` ön kaydı silindi (onaylı).
- Ölçüm: hikâye sayfası telefonda 9 MB (`world11m`), bilgisayarda 22 MB (`world8`) kare indiriyor; bellekte yalnızca konumun çevresindeki kareler çözülü tutuluyor. Eski son sahnelerin 4K kareleri (`eller-4k`, `davet-4k`) yüklenmiyor. Kod tarafında kolay bir takılma nedeni bulunmadı; gerçek cihazda ölçüm gerekiyor.
- Site betiği tek parça 703 KB. Uygulama sayfaları ayrı parçalara bölünürse ilk açılış hızlanır (yapılmadı).
- Kodda hiç geçmeyen kare klasörleri (yaklaşık 230 MB, silinmedi, karar bekliyor): cloak, cloak-s, davet, eller, muhur, muhur-s, rider, rider-s, world, world-s, world2, world2-s, world3, world3-s, world4, world4-s, world6, world6-s, world7m. Videolar sitede oynatılmıyor, yalnızca karelerin kaynağı.

## 24 Aralık ek 4: açılış öncesi eksikler

- Yapıldı: ön kayıtta ülke alanı (panelde ve dışa aktarımda görünür), güvenlik başlıkları, robots.txt ve site haritası, uygulama sayfaları aramaya kapalı, bilinmeyen adres 404 sayfası, davetsiz gelen kişiye kayıt formu yerine bekleme listesi bağlantısı.
- `vercel.json` artık yalnızca bilinen sayfaları uygulamaya yönlendirir. Yeni bir sayfa adresi eklenirse hem `src/App.jsx` içindeki listeye hem `vercel.json` içindeki iki yere yazılmalı; yoksa canlıda 404 verir.
- Taslaklar (yayında değil, onay bekliyor): `taslaklar/` klasöründe üyeliği kapsayan aydınlatma metni ile kullanım koşulları ve topluluk kuralları. Köşeli parantezli yerler karar bekliyor. Onaydan sonra: sayfalara dökülecek, İngilizcesi yazılacak, kayıt ekranına kabul kutusu eklenecek.
- Hâlâ açık: otomatik yedek, hata bildirimi, hesaplarda iki adımlı doğrulama, fotoğrafların veritabanı dışına taşınması (büyüyünce), ön kayıtta e-posta doğrulaması, Vercel'e GitHub bağlantısı.
