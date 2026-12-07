# Health Bite × OpenCode — Nasıl ilerleyeceğiz?

Bu paket, üç raporu (öneri, fizibilite, isterler) OpenCode'un doğrudan kullanabileceği hale getirir. `REHBER.md` dışındaki her şeyi deponun köküne kopyala.

```
AGENTS.md                      → OpenCode her oturumda okur: teknoloji yığını + ihlal edilemez kurallar
opencode.jsonc                 → docs/SPEC.md'yi her oturuma ekler
.opencode/commands/            → /faz, /ekran, /ekran-karsilastir, /ister-denetle komutları
docs/SPEC.md                   → modül→ister eşlemesi, veri modeli, API, uyum motoru sözleşmesi, verilmiş kararlar
docs/UI_SPEC.md                → tasarım belirteçleri, ortak bileşenler, 6 taslağın metin tarifi, taslak düzeltmeleri
docs/YOL_HARITASI.md           → 16 faz, her biri için hazır istem ve kabul ölçütü
docs/ui/01…06-*.png            → isterler raporundaki Şekil 3.1 ve 3.2'den ayrılmış 6 ekran
docs/isterler_raporu.txt (+2)  → raporların tam metni (ajan ister numarasını burada arar)
```

## 1. Raporlardan çıkan özet
- **12 use-case, 11 özellik (4.1–4.11) + ortak hata durumları (4.13); 119 FR, 46 NFR, 18 iş kuralı (BR), 47 arayüz isteri (UI/HI/SI/CI), 27 veritabanı/yasal/yerelleştirme isteri (DB/LR/LOC), 9 açık karar (TBD), 7 dönem sonrası madde (PP)** — toplam 285 numaralı madde. Paketteki dosyalar bu 285 numaranın hepsini en az bir yerde anıyor (betikle kontrol edildi). MVP = profil, sağlık bilgisi, barkod, uyum motoru, fiş + harcama, KVKK silme/indirme, yönetici paneli (KT4, 12. hafta). Yemek fotoğrafı, sohbet, plan, alternatif, duyurular ikinci öncelik.
- Uygulamanın kalbi **uyum motoru**. Barkod, fiş, yemek, sohbet ve planın hepsi sonucu ondan alıyor. Bu yüzden saf Python modülü olarak, en yoğun testle yazılmalı (Faz 7).
- Taslağı olan ekranlar 6 tane: Ana Sayfa, Ürün Sonucu, Fiş Sonucu, Sağlık Bilgisi, Plan, Duyurular. Tablo 3.1'de 11 ekran var; kalan 5'i (Giriş, Tara, Sohbet, Gizlilik, Yönetici) aynı görsel dille tasarlanacak.

### Raporlar arasında bulduğum çelişkiler (SPEC.md §7 ve UI_SPEC.md §4'te karara bağladım)
1. FastAPI sürümü iki yerde farklı (0.115 ve 0.162).
2. LLM zaman aşımı NFR-5.4.6'da 60 sn, CI-3.4.11 ve alternatif akışlarda 30 sn.
3. "Sınırlı Yetkili İzleyici" (kreş öğretmeni) rolü Giriş ve 2.3'te anılıyor ama hiçbir FR/UC'si yok.
4. Fiş taslağı mağaza adı/şubesini gösteriyor ama FR-4.3.11 mağaza bilgisini saklamayı yasaklıyor.
5. Fiş taslağında "Yulaflı fıstıklı bar — Yer fıstığı izi içerir → Uygun değil" var. BR-5.5.5'e göre "iz/içerebilir" tek başına en fazla **Dikkat** verir; Ece için "Uygun değil" ancak yulaf (gluten, çölyak) kuralından gelebilir. Gerekçe satırı en ağır sonuca yol açan kuralı göstermeli (FR-4.5.7). Aynı taslakta Uygun değil ürünler "Dikkat gerektiren ürünler" başlığı altında listelenmiş; gruplar sonuca göre ayrılmalı (FR-4.3.6).
6. Taslaklarda "₺184,50" ve "18 Aralık 2026" biçimi var; LOC-6.3.3/6.3.4 "184,50 TL" ve "18.12.2026" istiyor.
7. Duyuru kartlarında uyum rozetleri kullanılmış; BR-5.5.15 duyuruların uyum sonucunu değiştirmediğini söylüyor. Ayrı bir etiket stili öneriyorum.
8. Ana Sayfa'da Tablo 3.1'in istediği "aile üyeleri özeti" yok. Kilo grafiğinde VKİ yok. Plan şeridinde 6 gün görünüyor. Duyurularda tarih/ürün grubu/il süzgeci yok.
9. Öneri raporundaki "İlgili belge varsa belge analizi yapar" (UC-3) isterler raporuna alınmamış; pakette de uygulanmıyor.
10. NFR-5.3.2 "parola değişiminde" jetonların iptalini istiyor ama ayrı bir parola değiştirme FR'si yok; parola sıfırlama bu kapsamda sayıldı.

Bunlar isterler raporunun revizyonu için de kullanılabilir. Rapor zaten "taslaklar yerleşimi gösterir, renkler bağlayıcı değildir" diyor, o yüzden kodda ister metnini esas aldım.

## 2. Ekran görüntülerine uygun ekran için nasıl istem verilir
Sadece "bu görsele benzet" demek işe yaramaz. Model renkleri tahmin eder, metinleri uydurur, isterleri kaçırır. İşe yarayan yöntem dört katmanlı:

1. **Görseli tek tek ver.** Raporda üç ekran tek resimdeydi; ayırdım (`docs/ui/02-urun-sonucu.png` gibi). Her istemde yalnızca bir ekran.
2. **Görselin yanına metin tarifini koy.** `UI_SPEC.md`'de her ekran üstten alta, bölge bölge tarif edildi (öğeler, sıra, metinler, hangi bileşen). Böylece görsel göremeyen ana model de doğru ekranı çıkarır; görebilen model ise ikisini birlikte kullanır.
3. **Önce belirteçler ve ortak bileşenler, sonra ekranlar.** Renkleri taslaklardan ölçtüm (`#1F3A5F` lacivert, `#F7F5F0` krem zemin…). "Dikkat" rengini WCAG 4,5:1'i geçecek şekilde koyulaştırdım. Faz 9 bunları `tokens.ts` ve `UyumRozeti`, `TibbiUyari` gibi bileşenlere çevirir. Ekran istemleri sabit hex yazmayı yasaklar, böylece 11 ekran aynı görünür.
4. **Karşılaştırma döngüsü.** Ekranı sentetik veriyle çalıştır, ekran görüntüsünü al (`adb exec-out screencap -p > ekran.png` veya iOS simülatöründe ⌘S). Sonra görsel destekli bir modelle `/ekran-karsilastir 02-urun-sonucu` komutunu çalıştır ve iki görseli de ekle. Bu komut farkları tablo halinde çıkarır, ister gereği olan farkları ayırır. Düzeltme listesini build ajanına ver. Genelde 1–2 tur yeterli olur.

Örnek akış (Ürün Sonucu):
```
/ekran E4 02-urun-sonucu        ← görseli de sohbete sürükle-bırak
(uygulamayı çalıştır, ekran görüntüsü al)
/ekran-karsilastir 02-urun-sonucu   ← taslak + ekran görüntüsü ekli, görsel model
"Tablodaki 1, 2, 4, 7 numaralı düzeltmeleri uygula"
```

## 3. Nasıl ilerlemeli
1. Boş bir GitHub deposu aç, bu paketi köke kopyala, ilk commit.
2. VS Code'da OpenCode'u depo kökünde aç. `AGENTS.md` otomatik okunur. `/init` çalıştırma, mevcut AGENTS.md'nin üzerine yazar.
3. `docs/YOL_HARITASI.md` sırasıyla ilerle: her faz için **yeni oturum**, önce plan ajanı (Tab), sonra `/faz N`, testler yeşil, `/ister-denetle`, commit.
4. Model kullanımı: kod yazma ve planlama ana modelle; `/ister-denetle` için mümkünse farklı bir model (aynı modelin kendi hatasını görmesi zordur); `/ekran` ve `/ekran-karsilastir` görsel girdi alabilen modelle.
5. Bir fazda ajan saparsa uzun düzeltme yazma. İlgili ister numarasını ve tek cümlelik beklentiyi ver: "FR-4.3.11'e göre mağaza adını saklama, parser'dan çıkar."
6. Ekip bölümü fizibilite Tablo 6.2'ye göre: **Datkaiym** Faz 1 (İP2), Faz 6 (İP4), Faz 11 (İP6), Faz 15 (duyurular; TBD-6.4.7 de onda). **Merve** Faz 2–5 (İP3), Faz 7 (İP5), Faz 16 (İP9). **Elif** Faz 8–10 (arayüz, güvenlik), Faz 12–13 (İP7), Faz 14 (İP8). Her PR'ı yazan dışında biri onaylar (NFR-5.4.9).

## 4. Dikkat edilecek riskler
- **Türkiye ürün kapsamı (R2):** Faz 6 biter bitmez 50 gerçek barkodla Open Food Facts kapsamını ölç. %60'ın altındaysa yönetici panelinden toplu ürün girişi öne alınır.
- **OCR (R1):** 50 fişlik test setini erkenden topla (kişisel bilgileri karartılmış). `scripts/ocr_benchmark.py` her sprint sonunda çalışsın.
- **Kural kaynağı (R3):** Seed kuralları yalnızca örnektir. Gerçek kurallar Türk Gıda Kodeksi ve TİTCK KÜB'den, iki üye onayıyla girilmeli. TBD-6.4.4 (ilaç listesi) pilot öncesi kapanmalı.
- **LLM sağlayıcısı (TBD-6.4.5):** Rapor OpenAI diyor. SPEC'te sağlayıcıyı ortam değişkenine bağladım, yani kod değişmeden başka OpenAI uyumlu sağlayıcıya geçilebilir. Hangi sağlayıcı seçilirse seçilsin veri saklama ve eğitim koşulları kontrol edilmeli.
