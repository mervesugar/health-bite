# Health Bite — Uygulama Spesifikasyonu (SRS'ten derlendi)

Tam metin: `docs/isterler_raporu.txt`. Bu dosya ajanın hızlı yön bulması için modül → ister eşlemesi, veri modeli, API yüzeyi ve raporlar arası çelişkilerde verilmiş kararları içerir.

## 1. Kapsam ve öncelik
- **MVP (KT4, [Yüksek]):** Kimlik + profil + aile (4.1), sağlık bilgisi + açık rıza (4.2), barkod/QR (4.4), uyum motoru (4.5), fiş OCR + harcama (4.3), KVKK silme/indirme (4.9), yönetici: ürün/kural/onay kuyruğu (4.11).
- **İkinci öncelik ([Orta]/[Düşük], gecikirse daraltılır — PP-6.5.1):** uygun alternatif (FR-4.5.9–10), yemek fotoğrafı (4.6), sohbet botu (4.7), haftalık plan + alışveriş listesi (4.8), Bakanlık duyuruları (4.10).
- **Kapsam dışı:** tanı/tedavi/doz (LR-6.2.6), ödeme/abonelik/iade (BR-5.5.16), push/SMS (CI-3.4.14), konum/mikrofon/rehber/Bluetooth/NFC izni (HI-3.2.6), market fiyat karşılaştırma, akıllı tartı.
- **Aktörler:** Kullanıcı (mobil), Sistem Yöneticisi (web panel).

## 2. Modül → ister eşlemesi
| Modül | Use-case | İsterler | Ekran |
|---|---|---|---|
| auth | UC-01 | FR-4.1.1–4.1.6, NFR-5.3.1–5.3.4, FR-4.13.2, FR-4.13.4 | E1 |
| profiles | UC-01, UC-02 | FR-4.1.7–4.1.15, BR-5.5.1 | E9 |
| consent + health_info | UC-03 | FR-4.2.1–4.2.10, BR-5.5.2, NFR-5.3.8, NFR-5.3.11, LR-6.2.1 | E9, E10 |
| products (barkod) | UC-05 | FR-4.4.1–4.4.9, SI-3.3.4–3.3.5, DB-6.1.4, DB-6.1.7, BR-5.5.9 | E3, E4 |
| compatibility (uyum motoru) | UC-06 | FR-4.5.1–4.5.11, BR-5.5.4–5.5.9, NFR-5.2.2–5.2.3, NFR-5.2.7, NFR-5.1.5, NFR-5.4.8 | E4, E5 |
| receipts (fiş OCR) | UC-04 | FR-4.3.1–4.3.11, BR-5.5.10–5.5.12, NFR-5.3.13, NFR-5.4.5, NFR-5.4.7, NFR-5.1.3 | E3, E5 |
| meals (yemek foto) | UC-07 | FR-4.6.1–4.6.6, NFR-5.2.5, SI-3.3.6 | E3 |
| chat | UC-08 | FR-4.7.1–4.7.8, BR-5.5.14, NFR-5.2.6 | E6 |
| plans | UC-09 | FR-4.8.1–4.8.9, BR-5.5.13, NFR-5.2.4 | E7 |
| privacy (KVKK) | UC-11 | FR-4.9.1–4.9.8, FR-4.2.10, BR-5.5.17–5.5.18, DB-6.1.8, NFR-5.3.14 | E10 |
| announcements | UC-12 | FR-4.10.1–4.10.9, BR-5.5.15, LR-6.2.8 | E8 |
| admin | UC-10 | FR-4.11.1–4.11.12, BR-5.5.3, BR-5.5.7, NFR-5.4.10 | E11 |
| ortak | hepsi | FR-4.13.1–4.13.11, CI-3.4.1–3.4.14, UI-3.1.1–3.1.16, LOC-6.3.1–6.3.8 | hepsi |

## 3. Kritik sayılar (tek bakışta)
- Profil: hesap sahibi dahil en çok 6. Boy 30–250 cm, kilo 2–300 kg, doğum tarihi ≤ bugün. VKİ = kg / m², 1 ondalık.
- Parola sıfırlama bağlantısı 30 dk, tek kullanımlık; "kayıtlı mı" bilgisini sızdırmayan tek mesaj.
- Barkod: EAN-13, EAN-8, UPC-A, GTIN içeren QR. Elle giriş yalnızca 8/12/13 hane (hane sayısı dışında doğrulama isterde yok). Barkod okuma 10 sn'de başarısızsa elle giriş alanı. OFF kaydı 30 gün önbellek. Tarama geçmişi son 50; geçmişte ürün adına göre arama ≥3 karakter (FR-4.4.9).
- OCR güveni < 0,70 → satır işaretli. Fiş ≤10 MB JPEG/PNG. 30 satırlık fiş ≤30 sn (p95). Görüntü istemcide uzun kenar ≤2000 px.
- Uyum motoru: 30 ürün × 6 profil ≤3 sn; birim test kapsamı ≥%80; 100 ürünlük testte yanlış uyarı ≤%5 ve alerjenli ürüne asla "uygun".
- Alternatif: aynı OFF kategorisinden, seçilen tüm üyelere "uygun" en çok 3 ürün.
- Sohbet: 1–500 karakter, dakikada 10 soru, ekranda son 20 mesaj.
- Plan: 7 gün × 3 öğün (kahvaltı/öğle/akşam); reddedilen tarif için en çok 3 deneme; fişlerin son 30 günü.
- Duyurular: sayfada 20, yeniden eskiye; arama ≥2 karakter, büyük/küçük harf ve Türkçe karakter duyarsız.
- Zaman aşımları: istemci bağlantı 10 sn, OCR/LLM yanıt 60 sn, diğer 15 sn. Sunucu: OCR 15 sn (sonra Tesseract), LLM 30 sn, OFF 5 sn.
- Performans: ekran verisi ort. <2 sn, p95 ≤4 sn (NFR-5.1.1); barkod yerel ≤3 sn, OFF ile p95 ≤6 sn (NFR-5.1.2); LLM p90: yemek 20 sn, sohbet 10 sn, plan 45 sn (NFR-5.1.4); 10 eşzamanlı istekte 5xx <%1 (NFR-5.1.6); 100.000 ürün + 10.000 fiş satırıyla aynı hedefler (NFR-5.1.7); DB 700 MB'ı aşınca yöneticiye uyarı (NFR-5.1.8).
- Pilot hedefleri: SUS ≥68 (NFR-5.4.1), 5 yeni kullanıcıdan 4'ü 5 dk içinde profil + ilk barkod sonucu (NFR-5.4.3), erişilebilirlik ≥%95 (NFR-5.4.4), en az bir Android ve bir iOS cihazda aynı test senaryoları (NFR-5.4.13), OCR 50 fişte ürün ≥%85 / fiyat ≥%90 (NFR-5.4.7).
- Ortam ve bütçe: Android 10 (API 29)+ / iOS 15+ (HI-3.2.7), panel ≥1280 px Chrome/Firefox/Edge son iki sürüm (HI-3.2.8), Render Web Service Starter 0,5 CPU / 512 MB + PostgreSQL 1 GB (HI-3.2.9), toplam nakit bütçe $34, Google Cloud Vision ücretsiz katman ayda 1.000 birim aşılmaz (2.5).
- Yedek: günlük şifreli tam yedek, 7 gün saklama. Silinen sağlık verisi yedeklerden ≤7 gün.

## 4. Veri modeli (Ek B'den; tablo adları İngilizce snake_case, alan anlamları rapordaki gibi)
- `users` (id, email UNIQUE, password_hash, role, failed_login_count, locked_until, token_generation, created_at) — `token_generation` parola sıfırlama/rol değişiminde artar ve önceki tüm erişim jetonlarını geçersiz kılar (NFR-5.3.2).
- `consents` = AcikRiza (user_id, consent_type [AYDINLATMA, SAGLIK_ACIK_RIZA], text_version, given_at, withdrawn_at)
- `profiles` (id, user_id, name, birth_date, relation, height_cm, weight_kg, bmi, is_owner, declaration_given, guardian_declaration_given)
- `weight_history` (profile_id, recorded_at, weight_kg, bmi)
- `health_records` (id, profile_id, kind [ALERJI, KRONIK_HASTALIK, ILAC], value_encrypted BYTEA, source [SABLON, ELLE], has_rule bool) — `value` yalnızca uygulama katmanında çözülür.
- Tüm sınıflar ayrı tablo, ilişkiler yabancı anahtarla; referans bütünlüğünü bozan kayıt DB tarafından reddedilir (DB-6.1.2). Fiş görseli DB'ye hiç yazılmaz (DB-6.1.5).
- `products` (id, barcode UNIQUE, name, brand, ingredients_text, allergens[], traces[], category, nutri_score, source [OFF, KULLANICI, YONETICI], verification_status [DOGRULANMAMIS, DOGRULANMIS, REDDEDILMIS], rejection_reason, fetched_at) + Türkçe aksan duyarsız arama indeksi (`unaccent` + `pg_trgm`).
- `compat_rules` (id, rule_key, kind, condition, matched_ingredient, result_level, description, source, version, active, created_by, approved_by) — (rule_key, version) UNIQUE; created_by ≠ approved_by CHECK.
- `compat_results` (id, profile_id, subject_type [URUN, FIS_SATIRI, YEMEK, TARIF], subject_id, result, reasons JSONB, rule_versions JSONB, created_at)
- `receipts` (id, user_id, receipt_date, receipt_total, status [OKUNDU, ONAYLANDI], ocr_fallback, profile_ids, uploaded_at, confirmed_at) + `receipt_lines` (receipt_id, position, read_name, price NULL, confidence, corrected, product_id NULL, result) — mağaza adı/adres/kart/kasiyer alanı yoktur.
- Tarama geçmişi ayrı tablo değil, `compat_results` kayıtlarından listelenir (Ek B, FR-4.4.9).
- `meal_analyses`, `weekly_plans`, `plan_profiles` (plan ↔ profil çoka-çok), `plan_meals`, `recipes`, `shopping_lists`, `shopping_items`, `chat_messages`, `announcements` (+ `announcement_imports`), `audit_logs` (yönetici işlemleri, FR-4.11.12), `refresh_tokens` / `token_blacklist`, `idempotency_keys` (FR-4.13.10).

## 5. API yüzeyi (/api/v1)
`/auth` (register, login, refresh, logout, password-reset/request, password-reset/confirm) · `/profiles` (+ `/{id}/weights`) · `/consents` · `/health-info` (+ `/templates`) · `/products` (`/barcode/{gtin}`, `/search`, POST kullanıcı ürünü, `/scans` geçmiş) · `/compatibility` (evaluate, alternatives) · `/receipts` (upload, `/{id}/confirm`, liste, `/monthly-summary`) · `/meals` · `/chat` · `/plans` (+ `/meals/{id}/regenerate`, `/shopping-list`) · `/announcements` · `/privacy` (export, delete-health-data, close-account; hepsi parola doğrular) · `/admin` (products, approval-queue, rules, rules/{id}/approve, announcements/import, audit-logs).
Mobil ve panel yalnızca bu API'yi kullanır; DB'ye/dış servislere doğrudan bağlanmaz (SI-3.3.1). CORS yalnızca panel alan adı.

## 6. Uyum motoru sözleşmesi
Girdi: ürün (içerik listesi, alerjenler, "içerebilir/iz" listesi, kategori, doğrulama durumu) veya serbest içerik listesi (yemek/tarif) + profilin çözülmüş sağlık kayıtları + etkin kurallar. Çıktı: profil başına `{result, reasons[{ingredient, rule_kind, description, source, version}], missing_info[]}`.
Kurallar sırası: alerjen içerikte → UYGUN_DEGIL; yalnızca "içerebilir" → DIKKAT (BR-5.5.5); kronik hastalık/ilaç kuralı → kuralın düzeyi, ilaç–gıda → DIKKAT + "Eczacınıza danışınız" (BR-5.5.6); içerik/alerjen bilgisi eksik → en fazla DIKKAT (NFR-5.2.2); doğrulanmamış ürün → en fazla DIKKAT (BR-5.5.9); sağlık bilgisi yok → sonuç yok + "Sağlık bilgisi ekleyin"; rıza geri çekilmiş → değerlendirme yok. Birden çok eşleşme → en ağır sonuç, tüm kurallar gerekçede. Çoklu üye: listede en kötü üyeye göre işaretlenir (BR-5.5.8). Saf Python modülü olmalı (I/O yok), böylece birim testlenir.

## 7. Verilmiş kararlar (raporlar arası çelişkiler)
1. **FastAPI sürümü:** Rapor 0.115 (2.5) ve 0.162 (SI-3.3.1) diyor → kurulum anındaki güncel kararlı sürüm, `requirements.txt`'te sabitlenir. React Native: raporda 0.88; RN CLI'ın kurduğu güncel kararlı sürüm kullanılır.
2. **LLM zaman aşımı:** NFR-5.4.6 "60 sn", CI-3.4.11 ve 4.6–4.8 alternatif akışları "30 sn" → sunucu LLM çağrısı 30 sn, istemci bekleme 60 sn.
3. **"Sınırlı Yetkili İzleyici" (kreş öğretmeni/bakıcı) rolü** 1.4 ve 2.3'te anılıyor ama FR'si, UC'si yok ve NFR-5.3.5 yalnızca iki rol tanımlıyor → pilotta uygulanmaz; ileride ayrı modül.
4. **Fiş endpoint'i:** Sekans diyagramı `POST /fis` diyor → `POST /api/v1/receipts` kullanılır.
5. **Ekran taslakları yalnızca yerleşimi bağlar** (3.1: "renkler ve görsel tasarım bağlayıcı değildir"). Taslak ile ister çeliştiğinde ister kazanır; ayrıntı `docs/UI_SPEC.md` → "Taslak düzeltmeleri".
6. **Duyuru eşleşmesi** uyum sonucunu değiştirmez; duyuru kartında uyum rozeti (Uygun/Dikkat/Uygun değil) kullanılmaz, duyurunun uygunsuzluk türü ayrı stilde gösterilir.
7. **LLM sağlayıcısı** `LLM_PROVIDER`, `LLM_MODEL`, `LLM_BASE_URL` ortam değişkenlerinden okunur (NFR-5.4.12); OpenAI uyumlu istemci arayüzü arkasında. Yanıt JSON şemasıyla doğrulanır, uymayan yanıt reddedilir (SI-3.3.6).
8. **Şifreleme:** AES-256-GCM (`cryptography` paketi), her değer için rastgele 96-bit nonce, `nonce||ciphertext` BYTEA. Anahtar 32 bayt, base64 `HEALTH_DATA_KEY`.
9. **Rate limit ve kilit sayaçları:** pilot tek instance olduğu için PostgreSQL tablosunda veya bellek içinde; Redis eklenmez (bütçe $34).
10. **DB kullanıcıları:** `healthbite_migrator` (DDL, yalnızca Alembic) ve `healthbite_app` (yalnızca DML) ayrı (DB-6.1.10, SI-3.3.8).
11. **Öneri raporundaki "belge analizi"** (UC-3: "İlgili belge varsa belge analizi yapar") isterler raporuna alınmamış; uygulanmaz.
12. **Parola değişimi (NFR-5.3.2):** ayrı bir "parola değiştir" FR'si yok; parola sıfırlama onayı parola değişimi sayılır ve tüm jetonları iptal eder.
13. **HTTPS (NFR-5.3.7, CI-3.4.1):** yerelde HTTP; pilotta Render TLS sonlandırır, backend `X-Forwarded-Proto != https` olan istekleri reddeder.
14. **Mobil çatı:** React Native, Expo (yönetilen iş akışı) ile; jetonlar `expo-secure-store` ile cihazın Keychain/Keystore'unda (react-native-keychain yerine). Geliştirmede Expo Go ile `EXPO_PUBLIC_API_URL` verilerek çalıştırılır.
15. **Kural sürümü onayı (FR-4.11.10):** düzeltme yeni sürüm (ONAY_BEKLIYOR) olarak kaydedilir; önceki sürüm, yeni sürüm ikinci bir yönetici tarafından onaylanana kadar AKTIF kalır (motor onaysız kalmaz). Aynı kural için aynı anda tek bekleyen sürüm olabilir (409).
16. **LLM yokken:** `LLM_API_KEY` boşsa yemek analizi, sohbet ve plan 503 `LLM_UNAVAILABLE` döner; sohbetin tıbbi soru ön süzgeci ve ürün uygunluğu (uyum motoru) LLM'siz çalışır. Her LLM çıktısı (tarif, yemek malzemesi) kullanıcıya gösterilmeden önce uyum motorundan geçer; plan tarifi "Uygun değil" çıkarsa en çok 3 kez yeniden üretilir, sonra "Uygun tarif bulunamadı" yazılır.
17. **Plan saklama:** kullanıcı başına yalnızca son haftalık plan saklanır (FR-4.8.9).
18. **Render'da DB rolü:** Render Postgres tek kullanıcı verdiği için pilotta `DATABASE_URL` ve `DATABASE_MIGRATION_URL` aynı bağlantıdır; yerel/Docker'da iki rol ayrımı korunur (karar 10). `postgres://` adresine sürücü öneki yapılandırmada eklenir.
19. **Güvenlik günlüğü:** `SECURITY_LOG_FILE` tanımlıysa günlük döndürülen dosyaya yazılır; pilot bitiminden sonraki 30 gün içinde `scripts/pilot_cleanup.py` hesapları siler, işlem günlüğünde hesap bağını kaldırır ve günlük dosyalarını siler (NFR-5.3.15).

## 8. Yasal ve lisans (Bölüm 6.2)
- LR-6.2.1–6.2.3 açık rıza, aydınlatma, yurt dışı aktarım; LR-6.2.4 teknik tedbirler = Bölüm 5.3; LR-6.2.5 alerjen adları Türk Gıda Kodeksi listesiyle aynı; LR-6.2.6 ilaç uyarıları yalnızca TİTCK KÜB/KT kaynaklı; LR-6.2.7 OFF verisi ODbL (görseller CC BY-SA), türetilen ürün veritabanı aynı lisansla paylaşılır ve ekranda kaynak gösterilir; LR-6.2.8 duyurular değiştirilmeden, kaynak ve tarihle.
- Pilot öncesi katılımcılardan Bilgilendirilmiş Onam Formu alınır (fizibilite 5.3).

## 9. Açık kararlar (TBD-6.4.x) — kod bunlara göre yapılandırılabilir kalmalı
| No | Konu | Koddaki karşılığı |
|---|---|---|
| TBD-6.4.1 | Tıbbi cihaz sayılır mı | Kod etkilenmez; mağaza yayını yok (PP-6.5.6) |
| TBD-6.4.2 | Birincil OCR: Vision mı Tesseract mı | `OCR_PRIMARY=vision|tesseract` ortam değişkeni |
| TBD-6.4.3 | OFF Türkiye kapsamı (%60 eşiği) | Faz 6 sonunda 50 ürünlük kapsam betiği |
| TBD-6.4.4 | Kural setindeki hastalık ve ilaçlar | Kurallar kodda değil, panelden girilir (NFR-5.4.10) |
| TBD-6.4.5 | LLM sağlayıcısı/modeli | `LLM_PROVIDER`, `LLM_MODEL` (NFR-5.4.12) |
| TBD-6.4.6 | Yemek analizi doğruluk hedefi | Pilotta ölçülür |
| TBD-6.4.7 | Bakanlık sitesi kullanım koşulları | Elle CSV aktarımı (otomatik çekme yok) |
| TBD-6.4.8 | VERBİS | Kod etkilenmez |
| TBD-6.4.9 | SMTP sağlayıcısı | `SMTP_*` ortam değişkenleri, gönderici arayüzü |

## 10. Dönem sonrası (PP-6.5.1–6.5.7) — bu dönemde KODLANMAZ
PP-6.5.1 gecikmede daraltılacak işlevler; PP-6.5.2 kural/ürün genişletme ve OFF'a katkı; PP-6.5.3 uzman incelemesi; PP-6.5.4 duyuruların otomatik aktarımı; PP-6.5.5 ikinci dil (i18n yapısı buna hazır olmalı); PP-6.5.6 mağaza yayını; PP-6.5.7 ticari senaryo.
