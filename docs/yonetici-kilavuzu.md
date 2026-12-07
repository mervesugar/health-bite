<!-- docs/yonetici-kilavuzu.md — İsterler 2.6 (Yönetici Paneli Kullanım Kılavuzu), FR-4.11.x -->
# Health Bite — Yönetici Paneli Kılavuzu (iç doküman)

Panel adresi: pilotta `https://healthbite-admin.onrender.com`, yerelde `http://localhost:5173`.
Yalnızca **Sistem Yöneticisi** rolü girebilir. Panelde kullanıcıların sağlık verileri ve fiş
harcamaları **görünmez**; API bu verileri yöneticiye hiçbir koşulda döndürmez (NFR-5.3.6).

## 0. Yönetici hesabı
Kayıt ekranı yalnızca kullanıcı hesabı açar. Yönetici sunucuda oluşturulur:
```bash
docker compose exec backend python -m scripts.create_admin --email yonetici@ornek.com
# Render: Shell sekmesinde aynı komut (parola sorulur ya da ADMIN_PASSWORD ortamdan)
```
Kural onayı için **en az iki yönetici** gerekir (kendi kuralınızı onaylayamazsınız).
Oturum yalnızca tarayıcı belleğinde tutulur; sayfayı yenileyince yeniden giriş istenir.

## 1. Onay Kuyruğu (FR-4.11.4–4.11.6)
Kullanıcıların eklediği ürünler **eskiden yeniye** listelenir.
1. İçerik listesini ve alerjenleri ürün etiketiyle (gerekirse üreticinin sitesiyle) karşılaştırın.
2. Doğruysa **Onayla**: "Doğrulanmamış" etiketi kalkar. Hata varsa önce **Ürünler**'den düzeltin.
3. Yanlış/eksik/uydurma ise **Reddet**: gerekçe zorunludur (en az 3 karakter). Reddedilen ürün
   aramadan ve tarama sonuçlarından çıkar.
Her işlem **İşlem Günlüğü**'ne yapan hesap ve zamanla yazılır.

## 2. Ürünler (FR-4.11.2–4.11.3)
- **Yeni ürün** / **Düzelt**: barkod (EAN-8/13, UPC-A, GTIN-14), ad, marka, kategori, içindekiler,
  14 alerjen (Türk Gıda Kodeksi listesi) ve "iz miktarda" işaretleri, Nutri-Score.
- Barkod başka bir üründe kayıtlıysa kayıt yapılmaz; barkod alanının altında hata ve
  **Mevcut ürünü aç** bağlantısı çıkar.

## 3. Kurallar (FR-4.11.7–4.11.10)
1. **Yeni kural**: tür (Alerji / Kronik hastalık / İlaç–gıda), koşul (ör. "Çölyak"), eşleşen
   içerikler (virgülle), sonuç, açıklama ve **kaynak** (zorunlu).
2. **İlaç–gıda kuralları** yalnızca **Dikkat** olabilir ve kaynağı **TİTCK KÜB/KT** olmalıdır
   (LR-6.2.6). Panel ve API ikisi de denetler.
3. Yeni kural ve her düzeltme **onay bekler**. Düzeltme yeni sürüm olarak kaydedilir; ikinci bir
   yönetici onaylayana kadar uyum motoru **önceki sürümü** kullanır. Onaylanınca eski sürüm pasif olur.
4. Kendi eklediğiniz kuralın **Onayla** düğmesi devre dışıdır.

## 4. Duyurular (FR-4.11.11)
1. Bakanlığın "Taklit veya Tağşiş Yapılan Gıdalar" listesini CSV olarak hazırlayın (UTF-8,
   `;` veya `,` ayraçlı).
2. Zorunlu sütunlar: `duyuru_tarihi, firma_adi, marka, urun_adi, uygunsuzluk, uygunsuzluk_turu,
   parti_no, il, ilce, urun_grubu`; isteğe bağlı `kaynak_baglantisi`. Tarih `GG.AA.YYYY` veya `YYYY-AA-GG`.
3. **İçe aktar**: başarıda eski liste tamamen yenisiyle değiştirilir. Zorunlu sütun eksikse hata
   mesajı sütun adını söyler ve **önceki liste korunur**.
4. Duyurular değiştirilmeden, kaynak ve aktarım tarihiyle gösterilir (LR-6.2.8). Marka eşleşmesi
   ürünün uyum sonucunu değiştirmez.

## 5. İşlem Günlüğü ve uyarılar
- Tüm ekleme, düzeltme, onay, ret ve içe aktarma işlemleri; nesne türüne göre süzülebilir.
- Veritabanı 700 MB'ı (1 GB planın %70'i) aşınca her sayfanın üstünde uyarı bandı çıkar
  (NFR-5.1.8): eski duyuru aktarımlarını ve OFF önbelleğini gözden geçirin, gerekirse planı büyütün.

## 6. İşletim (teknik ekip)
Ayrıntılar: [dagitim.md](dagitim.md) — Render kurulumu, günlük şifreli yedek ve geri yükleme
denemesi, yük testi, çalışma süresi izleme, pilot sonu temizliği.
