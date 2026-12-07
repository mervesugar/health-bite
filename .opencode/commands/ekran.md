---
description: Bir mobil ekranı taslağa ve UI_SPEC'e göre kodla (örn. /ekran E4 02-urun-sonucu)
agent: build
---

Ekran $1'i React Native + TypeScript ile kodla. Taslak görseli: `docs/ui/$2.png` (ikinci argüman `-` ise bu ekranın taslağı yoktur; yalnızca UI_SPEC'teki tarife ve diğer taslakların görsel diline göre tasarla). Görseli sohbete eklediysem ona da bak.

Kaynaklar ve öncelik sırası:
1. `docs/isterler_raporu.txt` içindeki ister metinleri (her zaman kazanır)
2. `docs/UI_SPEC.md` → "$1" bölümü ve "Taslak düzeltmeleri"
3. Taslak görsel (yalnızca yerleşim, sıra, boşluk ve hiyerarşi için)

Kurallar:
- Renk, yarıçap, boşluk ve yazı boyutlarını yalnızca `mobile/src/theme/tokens.ts`'ten al; sabit hex yazma.
- Ortak bileşenleri (`UyumRozeti`, `TibbiUyari`, `EkranBasligi`, `UrunSatiri`, `ProfilCipi`, `BuyukSonucKarti`) yeniden kullan; yoksa önce onları oluştur.
- Tüm metinler `mobile/src/i18n/tr.json`'dan; tarih/para `mobile/src/utils/format.ts` ile (GG.AA.YYYY, 1.234,56 TL, Europe/Istanbul).
- Önce ekranı `mobile/src/dev/fixtures/` altındaki sentetik veriyle, API'siz çalışır hale getir; sonra `mobile/src/api/` istemcisine bağla.
- Her dokunulabilir öğe ≥48 dp ve Türkçe `accessibilityLabel` taşısın; yazı %200 büyütmede kesilmesin.
- Yükleniyor, boş, hata (Yeniden dene) ve izin yok durumlarını da çiz.
- Ekran için en az bir render testi (@testing-library/react-native) yaz: tıbbi uyarı görünüyor mu, rozet metin+ikon içeriyor mu, sabit metin yok mu.

Bitince: oluşturulan dosyalar, taslaktan bilerek ayrıldığın yerler (hangi ister yüzünden) ve test sonucu.
