# Health Bite — Arayüz Spesifikasyonu (İsterler Raporu Şekil 3.1 ve 3.2)

Görseller: `docs/ui/01-ana-sayfa.png` … `06-duyurular.png`. Her ekranı kodlarken görseli VE bu dosyadaki metin tarifini birlikte kullan. Görseli göremeyen model yalnızca bu metne göre de doğru ekranı çıkarabilmelidir.

Kural: Taslak yerleşimi bağlar, ister metni her zaman kazanır. Taslakla ister çeliştiğinde "Taslak düzeltmeleri" uygulanır.

## 1. Tasarım belirteçleri (taslaklardan ölçüldü) → `mobile/src/theme/tokens.ts`
| Belirteç | Değer | Kullanım |
|---|---|---|
| color.primary | `#1F3A5F` | Birincil düğme, başlıklar, seçili sekme/çip, gönder düğmesi |
| color.onPrimary | `#FFFFFF` | Birincil düğme metni |
| color.background | `#F7F5F0` | Ekran zemini (sıcak kırık beyaz) |
| color.surface | `#FFFFFF` | Kartlar, liste satırları |
| color.border | `#E6E2DB` | Kart ve satır kenarlığı, ayırıcılar |
| color.iconTile | `#F2EFE9` | Ürün ikonlarının arkasındaki yuvarlak kare |
| color.text | `#1E212D` | Ana metin |
| color.textMuted | `#5C5A62` | Alt metin (ürün alt satırı, tarih) |
| color.danger (Uygun değil) | `#B83227` | ✕ ikon + "Uygun değil" |
| color.warning (Dikkat) | `#8A5D0C` | ! ikon + "Dikkat" (beyaz ve krem zeminde ≥4,5:1 için koyulaştırıldı) |
| color.success (Uygun) | `#2E7D4F` | ✓ ikon + "Uygun" |
| radius.card | 12 | Kartlar |
| radius.button | 10 | Düğmeler |
| radius.chip | 999 | Profil çipleri |
| space | 4, 8, 12, 16, 20, 24 | Ekran yatay iç boşluğu 16 |
| font | Sistem yazı tipi (Inter benzeri). Başlık 28/700, bölüm başlığı 20/700, kart başlığı 17/600, gövde 15/400, alt metin 13/400 |
| minTouch | 48 dp | UI-3.1.15 |
Tüm metin/zemin çiftleri WCAG AA ≥ 4,5:1 olmalı (UI-3.1.12); `tokens.test.ts` içinde kontrast testi yaz.

## 2. Ortak bileşenler (`mobile/src/components/`)
- **UyumRozeti** `{result: 'UYGUN'|'DIKKAT'|'UYGUN_DEGIL', size}` → ikon (✓ / ! / ✕) + renk + metin her zaman birlikte (UI-3.1.5, UI-3.1.16). `accessibilityLabel` Türkçe.
- **BuyukSonucKarti** → ortada yuvarlak çerçeveli büyük ikon (64 dp), altında 22/700 başlık ("Ece için uygun değil"), altında gerekçe özeti.
- **TibbiUyari** → ekran en altında ortalanmış, 13/400 muted: "Tıbbi tavsiye değildir, doktorunuza veya eczacınıza danışınız" (UI-3.1.6, NFR-5.2.1). Uyum sonucu gösteren her ekranda zorunlu.
- **EkranBasligi** → sol üstte ← geri düğmesi + başlık (UI-3.1.3). Sekme kök ekranlarında geri yok, büyük başlık + alt başlık.
- **AltGezinme** → 5 sekme: Ana Sayfa (ev), Tara (tarama çerçevesi), Plan (takvim), Duyurular (megafon), Profil (kişi). Seçili sekme primary renk + kalın etiket, diğerleri muted (UI-3.1.1).
- **UrunSatiri** → solda 48×48 iconTile içinde kategori ikonu, ortada ad (16/600) + alt satır (13 muted), sağda UyumRozeti veya fiyat+rozet.
- **ProfilCipi** → yuvarlak çip; seçili: primary zemin + beyaz metin; "+ Ekle" kesik çizgili kenarlık.
- **IlerlemeGostergesi** (işlem adıyla, >1 sn işlemler, UI-3.1.7), **HataBandi** (altta, "Yeniden dene" düğmeli, UI-3.1.11), **OnayPenceresi** (geri alınamaz işlemler, UI-3.1.8), **BosDurum** (FR-4.13.7).

## 3. Ekranlar

### E2 Ana Sayfa — `01-ana-sayfa.png`
1. Üst çubuk (beyaz): solda yuvarlak logo + "Health Bite" (20/700 primary); sağda zil ikonu (bkz. düzeltme D1).
2. Zemin background. "Merhaba {ad}" 28/700 primary.
3. Tam genişlik birincil düğme, yükseklik 64: barkod ikonu + "Ürün tara" → Tara/Barkod.
4. Altında iki eşit ikincil düğme (beyaz, kenarlıklı): "Fiş tara" (fiş ikonu), "Yemek fotoğrafı" (kamera ikonu).
5. "Son taramalar" 20/700 başlık; tek beyaz kart içinde ayırıcılı UrunSatiri listesi (en fazla 3–5). Alt satır kişiye göre özet: "Ece için uygun değil", "Herkes için uygun", "Annem için dikkat".
6. Alt gezinmenin hemen üstünde yuvarlatılmış sohbet giriş çubuğu: konuşma balonu ikonu + "Gıda hakkında soru sor" yer tutucu + sağda primary yuvarlak ↑ düğmesi → Sohbet (E6). Bu, UI-3.1.2'deki 4. hızlı erişimdir (NFR-5.4.2: ≤2 dokunuş).
7. Tablo 3.1'deki E2 içeriği "Aile üyeleri özeti" taslakta yok; selamın altına yatay ProfilCipi satırı olarak eklenir (D2).

### E4 Ürün Sonucu — `02-urun-sonucu.png`
1. EkranBasligi "Ürün sonucu".
2. Ürün kartı: iconTile + ad (18/600) + gramaj (muted). Ürün kullanıcı eklemesiyse "Doğrulanmamış" etiketi (BR-5.5.9). Marka bir Bakanlık duyurusuyla eşleşiyorsa duyuru sayısı, Duyurular bağlantısı ve "Elinizdeki ürün farklı bir partiye ait olabilir" notu (FR-4.10.8); uyum sonucu değişmez.
3. BuyukSonucKarti: en kötü sonuca göre "{Kişi} için uygun değil", altında gerekçe "Gluten ve fındık içeriyor."
4. "Aile için sonuç" başlığı; beyaz kart içinde her profil için satır: ad (16/600, "Fatma (Annem)", "Zeynep (Ben)"), altında kısıt özeti ("Çölyak ve fındık alerjisi", "Tuz oranı yüksek", "Kayıtlı kısıt yok"), sağda UyumRozeti. Satıra dokununca gerekçe ayrıntısı: içerik, kural türü, açıklama, kaynak + sürüm (FR-4.5.4, FR-4.5.5).
5. "Bunun yerine" kartı (yalnızca en az bir üye için Uygun değil ise, FR-4.5.9): alternatif ürün (iconTile, ad, gramaj, "✓ Tüm aile için uygun") + sağda "Listeye ekle" çerçeveli düğme (alışveriş listesine ekler, FR-4.8.8). En çok 3 alternatif yatay/dikey liste; yoksa "Uygun alternatif bulunamadı" (FR-4.5.10).
6. "İçindekiler" açılır satır (aşağı ok): içerik listesi, alerjenler, Nutri-Score, veri kaynağı + "Open Food Facts (ODbL)" notu (FR-4.4.5, DB-6.1.7).
7. "Bu ürün hakkında sor" metin bağlantısı (primary, 16/600) → Sohbet, ürün bağlamıyla (FR-4.7.7).
8. TibbiUyari.

### E5 Fiş Sonucu — `03-fis-sonucu.png`
1. EkranBasligi "Fiş sonucu".
2. Özet kartı: solda yuvarlak iconTile (mağaza ikonu), ortada fiş tarihi ve ürün sayısı, sağda büyük toplam "184,50 TL" + "Toplam" (bkz. D3, D4).
3. BuyukSonucKarti: "{n} ürün {kişi} için uygun değil", alt satır "Diğer {m} ürün herkes için uygun.", ayırıcı çizgi, "Uygun olmayan ürünlere harcama: {tutar} TL" (FR-4.3.8). Harcamaya yalnızca en az bir üye için Uygun değil olan ve fiyatı okunmuş ürünler girer; Dikkat ürünleri girmez (BR-5.5.10, BR-5.5.11).
4. Sonuca göre gruplar (FR-4.3.6): başlık + sayı ("Uygun değil 2"), her ürün UrunSatiri: ad + gerekçe alt satırı, sağda fiyat (16/700) ve altında UyumRozeti. Sonra "Dikkat" grubu, sonra "✓ 3 ürün herkes için uygun" katlanmış açılır satırı. Eşleşmeyen satırlar ayrı "Eşleşmedi" grubunda (FR-4.3.5).
5. Satır toplamı ≠ fiş toplamı ise üstte uyarı bandı, farkı TL ile (FR-4.3.7).
5a. Satır düzeltme ekranı (taslağı yok, sonuçtan önce gelir): okunan ad + fiyat satırları, güveni <0,70 olanlar ikon + metinle işaretli (FR-4.3.3), satır düzelt/sil/ekle (FR-4.3.4), fiyatı okunamayan satır işaretli; OCR yedeğe geçtiyse bilgi notu (NFR-5.4.5); "Fiş okunamadı" durumunda yeniden çekim ipuçları (4.3.2 A2); altta değerlendirilecek aile üyeleri seçimi ve "Onayla".
6. Çerçeveli düğme "Okunan satırları kontrol et" → satır düzeltme ekranı (FR-4.3.4); birincil düğme "Bitti".
7. TibbiUyari.

### E9 Sağlık Bilgisi / Profil — `04-saglik-bilgisi.png`
1. EkranBasligi "Sağlık bilgisi".
2. Yatay ProfilCipi satırı: "Ben", "Annem", "Ece" (seçili), "+ Ekle" (6 profilde yerine sınır mesajı, FR-4.1.13). "+ Ekle" aile üyesi formunu açar: ad, doğum tarihi, yakınlık, boy, kilo, beyan kutusu; 18 yaş altında kutu metni veli beyanı olur (FR-4.1.12, FR-4.1.14).
3. Profil kartı: "Ece" 22/700 primary + "9 yaşında" muted; altında "Boy: 134 cm · Kilo: 29 kg · VKİ: 16,1" (FR-4.1.9, virgüllü ondalık).
4. "Kilo geçmişi" kartı: çizgi grafik, x ekseni ay kısaltmaları (Haz, Tem, Ağu, Eyl, Eki, Kas), son nokta dolu ve etiketli "29 kg". Kilo/VKİ geçiş anahtarı eklenecek (D5, FR-4.1.10). Kayıtlar listesinden tek tek silme (FR-4.1.11).
5. "Sağlık bilgileri" başlığı; beyaz kart içinde 3 satır: ⚠ Alerjiler → "Fındık", 📄 Hastalıklar → "Çölyak", 💊 İlaçlar → "Kayıtlı ilaç yok"; her biri › ile düzenleme ekranına. Rıza yoksa bu bölüm yerine açık rıza çağrısı (FR-4.2.1).
6. Ayrı kartlar: "Hazır şablon uygula ›" (FR-4.2.8), "Gizlilik ve veriler ›" (E10).
7. AltGezinme, Profil seçili.

### E7 Plan — `05-plan.png`
1. Büyük başlık "Plan" + alt başlık "Bu plan bir taslaktır." (FR-4.8.9).
2. Yatay kaydırılan 7 gün çipi (kare, iki satır: gün numarası + "Pzt/Sal/Çar/Per/Cum/Cmt/Paz"); seçili gün primary zemin. Taslakta 6 görünüyor, 7. kaydırmayla gelir (D6).
3. Her öğün ayrı beyaz kart: üstte "Sabah" / "Öğle" / "Akşam" (muted), altında tarif adı 17/600 primary, sağda UyumRozeti (seçilen tüm üyelerin en kötüsü). Karta dokununca tarif ayrıntısı (malzemeler, adımlar, kişi bazlı sonuç, "Tarifi yenile").
4. Uygun tarif bulunamayan öğün: kartta "Uygun tarif bulunamadı" (FR-4.8.4). Son 30 günde fiş yoksa "Plan fiş verisi olmadan oluşturuldu" notu (4.8.2 A1); seçilenlerde sağlık bilgisi yoksa oluşturmadan önce uyarı + onay (A2).
5. Üstte üye seçimi ve "Plan Oluştur", altta "Alışveriş Listesi" düğmeleri (taslakta yok, D7).
6. TibbiUyari, AltGezinme Plan seçili.

### E8 Duyurular — `06-duyurular.png`
1. Büyük başlık "Duyurular" + alt başlık "Bakanlığın yayımladığı gıda uyarıları"; sağda zil yok (D1).
2. Arama kutusu: büyüteç + "Ürün veya marka ara".
3. İki parçalı seçici: "Tümü" | "Benim alışverişlerim" (FR-4.10.5). Yanına süzgeç düğmesi: tarih aralığı, ürün grubu, il (FR-4.10.4, D8).
4. "Alışverişinizle eşleşti" vurgulu kartı (fiş ikonu + başlık): ürün adı, "Taradığınız {marka} markasıyla eşleşti", uygunsuzluk metni, tür etiketi, birincil "Duyuruyu oku" düğmesi.
5. "Bu hafta" başlığı; duyuru kartları: ürün grubu ikonu, uygunsuzluk başlığı (17/600 primary), "Firma/Marka · Ürün adı", tür etiketi, duyuru tarihi, › ayrıntı.
6. Altta kaynak satırı: "Kaynak: T.C. Tarım ve Orman Bakanlığı" (bağlantı) · "Son aktarım: 18.12.2026 08:00" (FR-4.10.6). Ayrıntı ekranında FR-4.10.1'deki tüm alanlar: duyuru tarihi, firma, marka, ürün adı, uygunsuzluk, parti/seri no, il, ilçe, ürün grubu.
6a. Boş durumlar: "Bu ölçütlere uyan duyuru bulunamadı" + süzgeçleri temizle; "Henüz taranmış ürününüz yok"; "Duyuru listesi henüz yüklenmedi" + Bakanlık sayfası bağlantısı (4.10.2 A1–A3).
7. AltGezinme Duyurular seçili.

### Taslağı olmayan ekranlar (Tablo 3.1'e göre aynı dille tasarlanır)
- **E1 Giriş ve Kayıt:** e-posta, parola, Aydınlatma Metni onay kutusu + metni açan bağlantı, "Parolamı unuttum". Parola kuralı alan altında (A2), kayıtlı e-postada giriş bağlantısı (A1), kilitte kalan süre (A4). Kayıttan sonra profil formu (ad, doğum tarihi, boy, kilo).
- **E3 Tara:** tam ekran kamera (yalnızca bu ekran açıkken etkin, HI-3.2.1), barkod çerçevesi, flaş düğmesi (HI-3.2.4), alt seçici "Barkod | Fiş | Yemek", "Numarayı elle gir" (8/12/13 hane, yanlışta beklenen hane sayısı). 10 sn'de okunamazsa "Barkod okunamadı" + elle giriş (4.4.2 A2). İzin ilk kullanımda istenir (HI-3.2.2); verilmezse neden gerektiği, ayarlar bağlantısı, galeri ve elle giriş (HI-3.2.3). Yemek fotoğrafı sonucu: yemek adı, "Bu sonuç bir tahmindir", düzenlenebilir içerik listesi, liste boşsa pasif "Değerlendir" (FR-4.6.2–4.6.3, NFR-5.2.5).
- **E6 Sohbet:** mesaj balonları, yanıt altında "Kaynaklar", karakter sayacı (500; boş veya fazlaysa gönder pasif), üye seçici, son 20 mesaj ve geçmişi sil, TibbiUyari.
- **E10 Gizlilik ve Veriler:** rıza durumu + geri çek, "Verilerimi indir" (JSON/PDF), "Sağlık Verisini Sil", "Hesabımı kapat"; hepsi parola + OnayPenceresi.
- **E11 Yönetici Paneli (web, ≥1280 px):** solda sabit menü: Onay Kuyruğu, Ürünler, Kurallar, Duyurular (UI-3.1.4). Aynı renk belirteçleri.

## 4. Taslak düzeltmeleri (ister kazanır)
- **D1** Zil ikonu: push bildirim kapsam dışı (CI-3.4.14). Ana Sayfa'daki zil uygulama içi bildirim listesini (son sonuçlar/duyuru eşleşmeleri) açar; Duyurular'da kaldırılır.
- **D2** Ana Sayfa'ya aile üyeleri özeti eklenir (Tablo 3.1 E2).
- **D3** Fiş kartında "Örnek Market Kadıköy Şubesi" GÖSTERİLMEZ ve saklanmaz (FR-4.3.11: yalnızca ürün adı, satır fiyatı, toplam, tarih). Başlık: "Market fişi".
- **D4** Biçimler LOC-6.3.3/6.3.4'e göre: "18.12.2026 16:45 · 5 ürün", "184,50 TL" ("₺184,50" ve "18 Aralık 2026" değil).
- **D5** Kilo geçmişine VKİ görünümü eklenir (FR-4.1.10).
- **D6** Plan gün şeridi 7 günü içerir (FR-4.8.1).
- **D7** Plan oluşturma ve alışveriş listesi girişleri eklenir (4.8.2).
- **D8** Duyuru süzgeçleri eklenir; duyuru kartlarında uyum rozeti değil, ayrı "uygunsuzluk türü" etiketi kullanılır (BR-5.5.15, FR-4.10.7).
- **D9** Fiş taslağında "Yulaflı fıstıklı bar 6'lı — Yer fıstığı izi içerir → Uygun değil" görünüyor. BR-5.5.5'e göre yalnızca "iz/içerebilir" ibaresi en fazla **Dikkat** verir; Ece için "Uygun değil" sonucu ancak yulaf (gluten, çölyak) kuralından gelebilir. Bu yüzden gerekçe satırı en ağır sonuca yol açan kuralı göstermeli ("Yulaf (gluten) içeriyor"), diğer eşleşmeler ayrıntıda listelenmeli (FR-4.5.7). Ayrıca taslakta Uygun değil ürünler "Dikkat gerektiren ürünler" başlığı altında; gruplar sonuca göre ayrı olmalı: "Uygun değil", "Dikkat", "Uygun" (FR-4.3.6).
- **D10** Taslaklarda görünen "Zeynep, Ece, Fatma" adları yalnızca örnek/sentetik veridir (DB-6.1.11).
