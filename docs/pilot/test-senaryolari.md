<!-- docs/pilot/test-senaryolari.md — Faz 16: en az bir Android + bir iOS cihazda aynı senaryolar -->
# Cihaz Test Senaryoları (Android + iOS)

Her senaryo **en az bir Android ve bir iOS** cihazda çalıştırılır. Sonuç: ✓ geçti, ✕ kaldı (not yazın).

| Cihaz | Model | OS sürümü | Uygulama sürümü | Test eden | Tarih |
|---|---|---|---|---|---|
| Android | | | | | |
| iOS | | | | | |

| # | Senaryo | Beklenen | İster | Android | iOS |
|---|---|---|---|---|---|
| 1 | Kayıt; aydınlatma onayı olmadan dene | Kayıt yapılmaz, onay alanı işaretli | FR-4.1.3 | | |
| 2 | Yanlış parolayla 5 kez giriş | Hesap süreli kilitlenir, mesaj Türkçe | NFR-5.3.3 | | |
| 3 | Açık rıza vermeden sağlık bilgisi eklemeye çalış | Kaydedilmez, rıza ekranı gelir | LR-6.2.1 | | |
| 4 | 16 yaşında aile üyesi ekle, veli beyanı işaretleme | Kayıt reddedilir | FR-4.2.x | | |
| 5 | Çölyak şablonu + gluten içeren ürün barkodu | "Uygun değil", gerekçe ve kaynak | FR-4.5.x | | |
| 6 | İçerik bilgisi eksik ürün | "Uygun" yerine "Dikkat"/bilgi yok | NFR-5.2.2 | | |
| 7 | Kamera iznini reddet | Barkodu elle girme seçeneği | HI-3.2.x | | |
| 8 | Bulunmayan barkod → ürün ekle | "Doğrulanmamış" etiketiyle görünür | BR-5.5.9 | | |
| 9 | Fiş tara (30 satıra kadar) → satır düzelt → onayla | Gruplu sonuç, uygun değil harcaması | FR-4.3.x | | |
| 10 | Uçak modunda fiş onayla | Hata bandı + "Yeniden dene", veri kaybı yok | UI-3.1.11 | | |
| 11 | Varfarin kullanan profil + ıspanaklı ürün | "Dikkat" + "Eczacınıza danışınız" | BR-5.5.6 | | |
| 12 | Sohbette ilaç dozu sor | Yanıt reddedilir, doktora/eczacıya yönlendirir | NFR-5.2.6 | | |
| 13 | Yemek fotoğrafı (LLM anahtarı yokken) | "Şu an kullanılamıyor", uygulama çalışır | NFR-5.4.12 | | |
| 14 | Haftalık plan oluştur | Her tarif uyum kontrolünden geçmiş, tıbbi uyarı var | FR-4.8.x | | |
| 15 | Duyurular: marka eşleşen ürün | Duyuru sayısı + parti notu, uyum sonucu değişmez | FR-4.10.8 | | |
| 16 | Uyum sonucu gösteren tüm ekranlar | Altta tıbbi uyarı metni | NFR-5.2.1 | | |
| 17 | Ana sayfadan barkod/fiş/yemek/soru | Her biri ≤ 2 dokunuş | NFR-5.4.2 | | |
| 18 | Yazı tipi büyütme (sistem ayarı 200%) | Metin taşmaz, düğmeler ≥ 48 dp | UI-3.1.13–15 | | |
| 19 | Ekran okuyucu (TalkBack/VoiceOver) ile sonuç ekranı | Rozet "Uygun değil" diye okunur | UI-3.1.16 | | |
| 20 | Verilerimi indir (PDF) | Fiş, plan, sohbet bölümleri dahil | FR-4.9.x | | |
| 21 | Açık rızayı geri çek | Sağlık verisi ve türetilmiş sonuçlar silinir | LR-6.2.1 | | |
| 22 | Hesabı kapat → aynı e-postayla giriş | Giriş yapılamaz, veri yok | BR-5.5.18 | | |
| 23 | Tarih ve tutar biçimi | GG.AA.YYYY SS:dd (İstanbul), 1.234,56 TL | LOC-6.3.3–4 | | |
