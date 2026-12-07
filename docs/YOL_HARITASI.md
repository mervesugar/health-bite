# Health Bite — Yol Haritası ve Faz İstemleri

Kullanım: OpenCode'da `/faz 3` yazmak, aşağıdaki "Faz 3" istemini çalıştırır. İstersen istem bloğunu doğrudan kopyalayıp yapıştırabilirsin. Her fazdan sonra: testler yeşil → `/ister-denetle` → düzelt → commit (`feat(faz-3): ...`) → yeni oturum.

Sıra fizibilite raporundaki öncelikle aynıdır (R5): önce MVP (Faz 1–11, KT4), sonra ikinci öncelikli işlevler (Faz 12–15), en sonda sertleştirme ve pilot (Faz 16).

---

## Faz 1 — Altyapı ve backend iskeleti (İP2)
**İsterler:** NFR-5.4.14, DB-6.1.1–6.1.3, SI-3.3.8, DB-6.1.11, LR-6.2.4, DB-6.1.9, DB-6.1.10, SI-3.3.1–3.3.3, CI-3.4.2–3.4.6, FR-4.13.1, FR-4.13.8, FR-4.13.10, FR-4.13.11, NFR-5.3.9, NFR-5.3.10, NFR-5.4.9, NFR-5.4.11, LOC-6.3.1–6.3.2
**İstem:**
```
Health Bite monorepo iskeletini kur: backend/, admin/, mobile/ klasörleri (admin ve mobile şimdilik yalnızca README), kökte docker-compose.yml, .env.example, .gitignore, .github/workflows/ci.yml.
Backend (FastAPI, Python 3.11+): app/core/config.py (pydantic-settings, tüm sırlar ortam değişkeninden), app/db/session.py (SQLAlchemy 2 async + asyncpg), Alembic kurulumu (ilk migration: unaccent ve pg_trgm eklentileri), app/core/errors.py (tüm hatalar {"code","message","field"} biçiminde; mesajlar app/i18n/tr.json'dan; 5xx'te yığın izi göstermeden günlüğe zaman damgalı yazma), app/core/pagination.py (page, page_size ≤ 50), app/core/rate_limit.py (kullanıcı/IP başına 60/dk, OCR ve LLM uçları için 10/dk dekoratörü, 429 + Retry-After saniye), app/core/idempotency.py (Idempotency-Key başlığı ile yinelenen POST'u ikinci kez işlememe), gövde boyutu sınırı (görüntü uçları 10 MB, diğerleri 1 MB → 413), /api/v1/health uç noktası, tüm router'lar /api/v1 altında.
docker-compose: postgres:16 (iki rol: healthbite_migrator DDL, healthbite_app yalnızca DML; init SQL betiği ile), backend (uvicorn, migration'ı migrator rolüyle çalıştıran başlangıç komutu), backend'te tesseract-ocr + tesseract-ocr-tur ve zbar kurulu Dockerfile.
CI: her PR'da ruff + pytest.
Testler: hata biçimi, 413, 429, sayfalama sınırı, idempotency, i18n anahtarının eksik olmaması.
```
**Kabul:** `docker compose up` ile `/api/v1/health` 200; `pytest` yeşil; `/docs` Swagger açılıyor.

## Faz 2 — Kimlik doğrulama (İP3)
**İsterler:** FR-4.1.1–4.1.6, NFR-5.3.1–5.3.3 (NFR-5.3.2: parola sıfırlama = parola değişimi, tüm jetonlar iptal), TBD-6.4.9, NFR-5.3.15, FR-4.13.2–4.13.4, LR-6.2.2, CI-3.4.7, CI-3.4.13
**İstem:**
```
backend'e auth modülünü ekle: User modeli (email unique, password_hash, role KULLANICI|SISTEM_YONETICISI, failed_login_count, locked_until), RefreshToken tablosu (hash'li, iptal edilebilir), PasswordResetToken (30 dk, tek kullanımlık, hash'li), Consent tablosu (bu fazda yalnızca AYDINLATMA türü).
Uçlar: POST /auth/register (aydinlatma_onay=true ve aydinlatma_metin_surumu zorunlu, yoksa 422), /auth/login, /auth/refresh (rotasyon), /auth/logout (iki jetonu da geçersiz kıl), /auth/password-reset/request (kayıtlı olsun olmasın aynı yanıt), /auth/password-reset/confirm (tüm jetonları iptal eder).
Parola: ≥8, en az bir harf ve bir rakam; Argon2id. JWT (PyJWT) access 15 dk, refresh 7 gün, jti ile iptal listesi. 5 başarısız girişte 15 dk kilit, yanıtta kalan süre (saniye). E-posta gönderimi SMTP arayüzü arkasında (TLS), geliştirmede konsola yazan sahte gönderici; e-postada sağlık verisi yok.
app/core/security.py içinde get_current_user ve require_role bağımlılıkları.
Güvenlik günlüğü: giriş, başarısız giriş olaylarını sağlık verisi içermeden yaz.
Testler: tüm alternatif akışlar (A1, A2, A4, A5), jeton süreleri, çıkış sonrası eski jetonun 401 alması, kilitleme.
```
**Kabul:** Bölüm 4.1.2 A1–A5 için birer test.

## Faz 3 — Profil ve aile üyeleri (İP3)
**İsterler:** FR-4.1.7–4.1.15, BR-5.5.1, NFR-5.3.5, FR-4.13.3
**İstem:**
```
profiles modülü: Profile (name, birth_date, relation, height_cm, weight_kg, bmi, is_owner, declaration_given, guardian_declaration_given), WeightHistory.
Uçlar: GET/POST /profiles, GET/PATCH/DELETE /profiles/{id}, GET /profiles/{id}/weights, DELETE /profiles/{id}/weights/{wid}.
Kurallar: boy 30–250, kilo 2–300, doğum tarihi ≤ bugün (Europe/Istanbul günü); VKİ = kg/m², 1 ondalık; kilo değişince önceki değer tarihiyle geçmişe; hesapta en çok 6 profil (7.'de 409 ve tr mesajı); aile üyesi eklerken beyan zorunlu, 18 yaş altında veli beyanı zorunlu; profil silinince sağlık kayıtları ve uyum sonuçları da silinir (cascade).
Başka hesabın profiline her istek 403 ve içerik sızdırmaz.
Testler: sınır değerleri, 6 profil sınırı, beyan, BOLA (başka kullanıcının id'si) testleri.
```

## Faz 4 — Açık rıza ve şifreli sağlık bilgisi (İP3)
**İsterler:** FR-4.2.1–4.2.10, BR-5.5.2, NFR-5.3.8, NFR-5.3.11, LR-6.2.1, LR-6.2.3, NFR-5.3.6
**İstem:**
```
app/core/crypto.py: AES-256-GCM alan şifreleme (cryptography), anahtar HEALTH_DATA_KEY (base64 32 bayt), her değer için rastgele nonce; SQLAlchemy TypeDecorator EncryptedString.
consents: SAGLIK_ACIK_RIZA türü, metin sürümü ve tarih; POST /consents/health, DELETE /consents/health (geri çekme: parola + tek transaction'da hesabın tüm sağlık kayıtlarını siler).
health_info: HealthRecord (kind ALERJI|KRONIK_HASTALIK|ILAC, value şifreli, source SABLON|ELLE, has_rule). Seçenek listeleri: Türk Gıda Kodeksi Etiketleme Yönetmeliği alerjen listesi (seed verisi; ekip resmî metinle karşılaştırır, LR-6.2.5), kural setindeki hastalık ve etken maddeler (compat_rules'tan okunur; tablo bu fazda boş olabilir). Listede olmayan ilaç serbest metinle kaydedilir, yanıt "Bu ilaç için uyum kuralı tanımlı değildir" bilgisini taşır. Doz alanı YOK.
Şablonlar: çölyak, laktoz intoleransı, diyabet; GET /health-info/templates yalnızca öneri döner, kaydetmez.
Koruma: rıza yoksa tüm /health-info uçları 403 + code=CONSENT_REQUIRED; 18 yaş altı profil için veli beyanı yoksa 422.
SISTEM_YONETICISI rolü /health-info uçlarına 403 alır.
Testler: DB'de ham değerin şifreli olduğunu doğrulayan test, rıza/veli senaryoları, rıza geri çekmede 0 kayıt kalması, yönetici negatif testi.
```

## Faz 5 — KVKK: verilerimi indir, sağlık verisini sil, hesabı kapat (İP3, R4)
**İsterler:** FR-4.9.1–4.9.8, NFR-5.3.4, NFR-5.3.14, DB-6.1.8, BR-5.5.17–5.5.18
**İstem:**
```
privacy modülü: POST /privacy/export {password, format: json|pdf} → dosyayı akış olarak döner, sunucuda saklamaz; POST /privacy/delete-health-data {password, profile_ids[]} → tek transaction, silinen profilleri döner, kayıt yoksa "Silinecek sağlık bilgisi bulunmuyor"; POST /privacy/close-account {password} → tüm profil, sağlık, fiş, plan, sohbet verisini tek transaction'da siler, jetonları iptal eder.
PDF üretimi için reportlab, Türkçe karakterli yazı tipi gömülü. Parola denemesi giriş kilidi sayacını paylaşır.
Hata olursa rollback ve hiçbir kayıt silinmez (bunu bir hata enjekte ederek test et).
```

## Faz 6 — Ürün, barkod ve Open Food Facts (İP4)
**İsterler:** FR-4.4.1–4.4.9, SI-3.3.4–3.3.5, DB-6.1.4, DB-6.1.7, LOC-6.3.6, LOC-6.3.8, NFR-5.1.2, CI-3.4.11
**İstem:**
```
products modülü: Product modeli (barcode unique, ingredients_text, allergens[], traces[], category, nutri_score, source, verification_status, rejection_reason, fetched_at); Türkçe ve aksan duyarsız ad araması (unaccent + pg_trgm; "sut" → "süt").
Servis: app/integrations/off_client.py (httpx, 5 sn zaman aşımı, User-Agent "HealthBite/<sürüm>", yalnızca GTIN gönderir), 30 gün önbellek. OFF alerjen etiketlerini (en:gluten, en:nuts...) Türk Gıda Kodeksi Türkçe adlarına eşleyen tablo.
Uçlar: GET /products/barcode/{gtin} (önce DB, sonra OFF; yalnızca 8/12/13 hane kabul edilir, aksi halde beklenen hane sayısını bildiren 422), POST /products/decode (görüntüden pyzbar ile EAN-13/EAN-8/UPC-A/QR çözme; QR'da GTIN yoksa "Bu kod bir gıda ürününe ait değil", bağlantı açılmaz), GET /products/search?q= (fiş satırını adla eşleştirmek için, 4.3.2 A6), POST /products (kullanıcı ürünü: ad, marka, alerjen onay kutuları → DOGRULANMAMIS, onay kuyruğuna), GET /products/scans (son 50, tarih/ürün adı/sonuç; ?q= ≥3 karakter ürün adı araması — FR-4.4.9; kaynak compat_results).
OFF kaydı ekranda "Open Food Facts (ODbL)" kaynak notuyla döner (DB-6.1.7, LR-6.2.7).
OFF zaman aşımında 503 + "Ürün bilgisi şu anda alınamıyor"; DB'deki ürünler çalışmaya devam eder.
Testler: OFF'u respx ile taklit et; dış isteğe kullanıcı bilgisi gitmediğini doğrula.
```

## Faz 7 — Uyum motoru ve kural yönetimi (İP5) ★ çekirdek
**İsterler:** FR-4.5.1–4.5.11, BR-5.5.4–5.5.9, LR-6.2.5–6.2.6, NFR-5.2.2, NFR-5.2.3, NFR-5.2.7, NFR-5.1.5, NFR-5.4.8, FR-4.11.7–4.11.10, DB-6.1.6
**İstem:**
```
backend/app/compat/engine.py: I/O içermeyen saf modül. docs/SPEC.md bölüm 6'daki sözleşmeyi aynen uygula. Sonuç enum'u UYGUN < DIKKAT < UYGUN_DEGIL sıralanabilir; birden çok eşleşmede en ağır sonuç ve tüm gerekçeler. İçerik eşleştirme Türkçe normalize edilmiş (casefold + aksan kaldırma) eş anlamlı sözlükle (örn. buğday, arpa, çavdar, yulaf → gluten).
CompatRule modeli (rule_key + version unique, created_by ≠ approved_by CHECK, kaynak zorunlu). Kural değişikliği yeni sürüm oluşturur, eskisini pasif yapar. Kural yalnızca farklı bir SISTEM_YONETICISI onayıyla aktifleşir.
Uçlar: POST /compatibility/evaluate {product_id | ingredients[], profile_ids[] (boşsa tüm profiller)} → profil başına sonuç; sonuçları CompatResult'a kural sürümleriyle kaydeder. GET /compatibility/alternatives?product_id=&profile_ids= → aynı kategoriden seçilen tüm üyelere UYGUN en çok 3 ürün veya "Uygun alternatif bulunamadı".
Rıza geri çekilmişse değerlendirme yok; sağlık bilgisi olmayan profil için sonuç yok + "Sağlık bilgisi ekleyin".
Seed: Türk Gıda Kodeksi alerjen listesindeki her alerjen için kural + örnek çölyak, laktoz intoleransı, diyabet, hipertansiyon kuralları, 2 örnek ilaç–gıda kuralı (kaynak alanı dolu, iki farklı seed yönetici tarafından onaylı). Gerçek sağlık verisi değil, sentetik.
Testler: pytest parametrize ile her BR maddesi için tablo testleri, "alerjenli ürüne asla UYGUN" için hypothesis özellik testi, 30 ürün × 6 profil < 3 sn performans testi, satır kapsamı ≥ %80 (pytest-cov --fail-under=80 engine modülü için).
```

## Faz 8 — Yönetici paneli (İP4/İP5, E11)
**İsterler:** FR-4.11.1–4.11.12, UI-3.1.4, HI-3.2.8, CI-3.4.9, NFR-5.3.6, NFR-5.4.10
**İstem:**
```
Önce backend /admin uçlarını ekle (yalnızca SISTEM_YONETICISI): ürün CRUD (barkod çakışmasında 409 ve mevcut ürün), onay kuyruğu (eskiden yeniye), onayla/reddet (gerekçe zorunlu, reddedilen ürün aramadan çıkar), kural ekle/düzelt/onayla (kendi kuralını onaylayamaz), duyuru CSV içe aktarma (bu fazda yalnızca uç ve doğrulama; zorunlu sütun eksikse ad ile hata, önceki liste korunur), işlem günlüğü (AuditLog). Bu router'larda sağlık ve fiş tablolarına hiçbir sorgu olmadığını doğrulayan test yaz.
Sonra admin/ klasöründe Vite + React 19 + TypeScript panel: giriş, solda sabit menü (Onay Kuyruğu, Ürünler, Kurallar, Duyurular), tablolar sayfalı (≤50), formlar alan altı hata gösterimi, i18n (admin/src/i18n/tr.json), tarih Europe/Istanbul. Renkler docs/UI_SPEC.md belirteçlerinden. Access ve refresh jetonlarını yalnızca bellekte (React context) tut, localStorage/sessionStorage'a yazma; her istekte Authorization: Bearer (CI-3.4.7), 401'de /auth/refresh, o da başarısızsa giriş ekranı. Sayfa yenilenince yeniden giriş istenmesi kabul edilir.
Testler: Vitest + Testing Library ile menü, kendi kuralını onaylama engeli, form hata gösterimi.
```

## Faz 9 — Mobil temel ve ortak bileşenler
**İsterler:** UI-3.1.1–3.1.16, SI-3.3.7, CI-3.4.10, FR-4.13.2–4.13.5, HI-3.2.1–3.2.6, LOC-6.3.1–6.3.5
**İstem:**
```
mobile/ altında React Native + TypeScript projesi. Kur: react-navigation (alt sekme: Ana Sayfa, Tara, Plan, Duyurular, Profil + yığın), i18next (src/i18n/tr.json), react-native-keychain (jetonlar), axios istemcisi (10 sn bağlantı, 15 sn / OCR-LLM 60 sn zaman aşımı, 401'de refresh ve başarısızsa giriş ekranı, Idempotency-Key ekleme), src/utils/format.ts (GG.AA.YYYY SS:dd Europe/Istanbul, 1.234,56 TL, ondalık virgül), src/theme/tokens.ts (docs/UI_SPEC.md bölüm 1 aynen).
docs/UI_SPEC.md bölüm 2'deki ortak bileşenlerin tamamını yaz: UyumRozeti, BuyukSonucKarti, TibbiUyari, EkranBasligi, AltGezinme, UrunSatiri, ProfilCipi, IlerlemeGostergesi, HataBandi, OnayPenceresi, BosDurum.
src/dev/BilesenGalerisi.tsx: tüm bileşenleri tüm durumlarıyla gösteren geliştirme ekranı (yalnızca __DEV__).
Testler: tokens kontrast testi (≥4,5:1), UyumRozeti her durumda ikon+metin, format.ts birim testleri, tr.json'da kullanılmayan/eksik anahtar testi.
```

## Faz 10 — Mobil MVP ekranları
Her ekran için ayrı oturum ve ayrı komut (ekranlar bölümüne bak):
```
/ekran E1 -            (Giriş/Kayıt + Aydınlatma Metni)
/ekran E9 04-saglik-bilgisi   (+ Aile üyesi ekleme formu, Açık rıza ekranı)
/ekran E10 -           (Gizlilik ve Veriler)
/ekran E2 01-ana-sayfa
/ekran E3 -            (Tara: barkod, elle giriş, izin yok akışı)
/ekran E4 02-urun-sonucu
```

## Faz 11 — Fiş OCR ve harcama (İP6) → MVP tamam (KT4)
**İsterler:** FR-4.3.1–4.3.11, BR-5.5.10–5.5.12, NFR-5.3.13, NFR-5.4.5, NFR-5.4.7, NFR-5.1.3, HI-3.2.5
**İstem:**
```
receipts modülü: POST /receipts (multipart, JPEG/PNG ≤10 MB, 10/dk) → görüntü geçici dosyaya; OpenCV ile ön işleme (döndürme düzeltme, kontrast, kırpma); Google Cloud Vision (15 sn) → zaman aşımında Tesseract 5 tur ve yanıtta ocr_fallback=true; ardından görüntü try/finally ile silinir, ayrıca 5 dk'dan eski geçici dosyaları silen periyodik temizleyici.
Ayrıştırıcı (app/receipts/parser.py): Türk market fişi satırlarından ürün adı ve fiyatı (virgüllü ondalık, "*" KDV işaretleri, adetli satırlar), TOPLAM ve tarih; mağaza adı, adres, kart no, kasiyer, fiş no ATILIR. Güven < 0,70 satırlar işaretli.
POST /receipts/{id}/confirm: düzeltilmiş satırlar (düzelt/sil/ekle) → ürün eşleştirme (aksansız ad araması) → seçilen profiller için uyum motoru → gruplu sonuç, toplam, uygun değil harcaması, satır toplamı ≠ fiş toplamı farkı. GET /receipts (liste, sil), GET /receipts/monthly-summary.
Testler: tests/fixtures/receipts/ altında sentetik fiş metinleriyle ayrıştırıcı testleri, görüntünün hata durumunda da silindiği test, Vision'a kullanıcı bilgisi gitmediği test. scripts/ocr_benchmark.py: 50 fişlik setin ürün/fiyat doğruluğunu (%85/%90 hedef) raporlayan betik.
Mobil: /ekran E5 03-fis-sonucu ve satır düzeltme ekranı.
```

## Faz 12 — LLM katmanı ve yemek fotoğrafı (İP7)
**İsterler:** FR-4.6.1–4.6.6, SI-3.3.6, NFR-5.2.5, NFR-5.3.12, NFR-5.4.12, NFR-5.1.4, LOC-6.3.7, TBD-6.4.5, fizibilite R7
**İstem:**
```
app/integrations/llm/: sağlayıcıdan bağımsız arayüz (LLM_PROVIDER, LLM_MODEL, LLM_BASE_URL, LLM_API_KEY ortamdan), OpenAI uyumlu istemci, 30 sn zaman aşımı, kullanıcı başına çağrı limiti ve aynı girdiye önbellek (fizibilite R7), yanıtı Pydantic şemasıyla doğrulama (uymazsa reddet, kullanıcıya gösterme), app/integrations/anonymizer.py: profilden yalnızca anonim etiket listesi üretir ("gluten alerjisi var") ve giden her LLM isteğini e-posta/ad/id deseni için tarayıp bulursa isteği engeller.
meals: POST /meals/analyze (fotoğraf → {yemek_adi, icerikler[], taninamadi}) → kullanıcı listeyi düzenler → POST /meals/{id}/evaluate yalnızca onaylı listeyi uyum motoruna verir. LLM çıktısı asla doğrudan sonuç olmaz. Yanıtta "Bu sonuç bir tahmindir" anahtarı.
Testler: LLM taklit edilerek şema dışı yanıtın reddi, anonymizer'ın kişisel veriyi engellemesi, tanınamayan yemekte sonuç üretilmemesi.
```

## Faz 13 — Gıda sohbet botu (İP7)
**İsterler:** FR-4.7.1–4.7.8, BR-5.5.14, NFR-5.2.6
**İstem:**
```
chat: POST /chat (1–500 karakter, 10/dk). Önce kural tabanlı ön filtre (tanı/tedavi/doz anahtar kelime ve kalıpları, Türkçe) + LLM sınıflandırma; tıbbi soru → "Bu konuda doktorunuza veya eczacınıza danışınız", kapsam dışı → kapsam mesajı. Veritabanındaki bir ürünün uygunluğu soruluyorsa yanıt uyum motoru sonucundan üretilir. Yanıt şeması {yanit, kaynaklar[], kaynak_yok}; kaynak yoksa "Bu soru için güvenilir bir kaynak bulamadım". Son 20 mesaj ve geçmişi silme.
Testler: tests/fixtures/medical_questions_tr.json içindeki 20 tıbbi sorunun %100 reddedilmesi (NFR-5.2.6).
Mobil: /ekran E6 -
```

## Faz 14 — Haftalık plan ve alışveriş listesi (İP8)
**İsterler:** FR-4.8.1–4.8.9, BR-5.5.13, NFR-5.2.4
**İstem:**
```
plans: POST /plans {profile_ids} → son 30 günün fiş ürünleri + anonim etiketler LLM'e; 7×3 öğün; her tarif uyum motorundan geçer, UYGUN_DEGIL alan tarif için en çok 3 yeniden üretim, sonra "Uygun tarif bulunamadı". Reddedilen tarif hiçbir yanıtta yer almaz. POST /plans/meals/{id}/regenerate, GET /plans/latest, alışveriş listesi (fişlerde olmayan malzemeler; ekle/sil/alındı).
Testler: 20 tarif örneğinde reddedilen tarifin asla dönmediği test (NFR-5.2.4).
Mobil: /ekran E7 05-plan
```

## Faz 15 — Bakanlık duyuruları (UC-12)
**İsterler:** FR-4.10.1–4.10.9, FR-4.11.11, BR-5.5.15, LR-6.2.8
**İstem:**
```
announcements: CSV içe aktarma (Faz 8 ucunu tamamla: transaction içinde eski listeyi yenisiyle değiştir, aktarım tarihini kaydet), GET /announcements (20/sayfa, yeniden eskiye, q ≥2 karakter aksansız, tarih aralığı/ürün grubu/il süzgeçleri, benim_alisverislerim=true → kullanıcının taradığı/fişlerindeki markalar). Ürün sonucunda marka eşleşmesi sayısı + "Elinizdeki ürün farklı bir partiye ait olabilir" notu; uyum sonucu DEĞİŞMEZ.
Mobil: /ekran E8 06-duyurular
```

## Faz 16 — Sertleştirme, pilot hazırlığı ve dokümantasyon (İP9, İP10)
**İsterler:** NFR-5.1.1, NFR-5.1.6–5.1.8, NFR-5.2.8–5.2.9, NFR-5.3.7, NFR-5.3.15, NFR-5.4.1, NFR-5.4.3–5.4.4, NFR-5.4.13, HI-3.2.7–3.2.9, LR-6.2.7, BR-5.5.18, 2.6 Kullanıcı Belgeleri
```
1. /ister-denetle tüm depo için; yetkisiz erişim test matrisi (her uç × iki rol × başka hesabın kaynağı).
2. Locust ile yük testi: 10 eşzamanlı istek, 5xx < %1; 100.000 ürün / 10.000 fiş satırı seed ile süre hedefleri (NFR-5.1.6–5.1.7).
3. Yedekleme betiği: günlük şifreli pg_dump, 7 gün saklama, geri yükleme denemesi kaydı (NFR-5.2.8–5.2.9).
4. Render dağıtımı (render.yaml), HTTPS zorunlu, CORS yalnızca panel alan adı.
5. docs/kullanim-kilavuzu.md (2–3 sayfa, ekran görüntülü) ve docs/yonetici-kilavuzu.md.
6. HTTPS dışı isteği reddeden ara katman (X-Forwarded-Proto), DB boyutu 700 MB uyarısı (yönetici paneline), sağlık/çalışma süresi izleme (%95 hedefi).
7. Pilot paketi: Bilgilendirilmiş Onam Formu, SUS anketi, 5 kişilik ilk kullanım gözlem formu (NFR-5.4.3), en az bir Android + bir iOS cihazda aynı test senaryoları, pilot bitiminden 30 gün sonra güvenlik günlüklerini ve pilot verisini silen/anonimleştiren betik.
```

---

## Her faz için çalışma döngüsü
1. Yeni oturum aç (bağlam temiz kalsın). Plan ajanıyla (Tab) "Faz N'i planla, dosya listesini ver" de; planı oku.
2. Build ajanına geç, `/faz N`.
3. Testler yeşil değilse hata çıktısını yapıştırıp yalnızca o hatayı düzelttir.
4. `/ister-denetle` (mümkünse farklı bir modelle) → bulguları düzelttir.
5. Commit, gerekiyorsa PR. Sonraki faz.
