<!-- README.md -->
<p align="center">
  <img src="mobile/assets/health-bite-universal.png" width="96" alt="Health Bite" />
</p>

# Health Bite

**Bir ürünün içeriğini kendi beslenme profilinizle karşılaştırın.** Health Bite barkod, alışveriş fişi ve yemek fotoğrafı üzerinden içerikleri incelemenizi sağlar. Uyarılar, eşleşen içerik ve kural gerekçesiyle birlikte gösterilir.

[Kurulum](#kurulum) · [Servisler](#servisler) · [Testler](#testler) · [Kullanım kılavuzu](docs/kullanim-kilavuzu.md)

## Kullanım

| İşlem | Uygulamada ne olur? |
| --- | --- |
| Ürün tara | Barkodu okutun veya numarayı yazın. Ürün bilgilerini, uyarıları ve alternatifleri inceleyin. |
| Fişi değerlendir | Okunan satırları ve fiyatları düzeltin. Ürünleri katalogla eşleştirin, aylık harcamaları takip edin. |
| Yemeği incele | Fotoğraftan tahmin edilen malzemeleri kontrol edin ve eksikleri ekleyin. |
| Haftayı planla | Seçili profil ve alışveriş geçmişine göre önerilen tarifleri inceleyin. Eksik malzemeleri alışveriş listesine taşıyın. |
| Duyuruları takip et | İçe aktarılan gıda duyurularını tarih, il ve ürün grubuyla filtreleyin. Alışverişlerinizle eşleşen markaları görün. |

Kendi profilinizle başlayın. Aynı hesapta en fazla altı profil kullanabilirsiniz. Birden fazla profil varsa ilk değerlendirmeye tümü katılır. Tek kişi için ana sayfada ilgili profil simgesine dokunun.

### Sonuçları yorumlama

Kural motoru profil başına en ağır eşleşmeyi gösterir. Öncelik sırası **Uygun değil → Dikkat → Uygun** şeklindedir. Ürünün içerik veya alerjen bilgisi eksikse olumlu sonuç verilmez. Fişte katalogla eşleşmeyen ve profil bilgisi yetersiz olduğu için değerlendirilemeyen ürünler ayrı gösterilir.

> Fotoğraftaki malzemeler tahminidir. Görünmeyen alerjenler bulunabilir. Ürün etiketini kontrol edin. Tıbbi tavsiye değildir, doktorunuza veya eczacınıza danışınız.

## Mimari

| Bileşen | Teknoloji | Sorumluluk |
| --- | --- | --- |
| [Mobil uygulama](mobile/README.md) | React Native, Expo SDK 58, TypeScript | Android, iOS ve tarayıcı önizlemesi |
| [API](backend/README.md) | FastAPI, SQLAlchemy, Alembic | Kimlik, uyum kuralları, OCR ve dış servisler |
| [Veritabanı](docker-compose.yml) | PostgreSQL 16 | Kalıcı veriler, ayrı uygulama ve migrasyon rolleri |
| [Yönetici paneli](admin/README.md) | React, Vite, TypeScript | Ürün doğrulama, kural sürümleri, CSV aktarımı ve işlem günlüğü |

## Kurulum

Yerel geliştirme için Docker Compose v2.24 veya üzeri, Node.js 22.22.2+ (22.x) ve npm kullanın. Aşağıdaki komutları depo kökünden başlatın.

### 1. Ortam dosyasını hazırlayın

```sh
git clone https://github.com/mervesugar/health-bite.git
cd health-bite
cp .env.example .env
```

PowerShell kullanıyorsanız son komut yerine `Copy-Item .env.example .env` çalıştırabilirsiniz. Mevcut bir kurulumun `.env` dosyasını koruyun.

Yeni bir kurulumda aşağıdaki komutu **iki kez** çalıştırın. İlk çıktıyı `SECRET_KEY`, ikinci çıktıyı `HEALTH_DATA_KEY` olarak `.env` dosyasına yazın.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

İlk başlatmadan önce `POSTGRES_PASSWORD`, `MIGRATOR_PASSWORD` ve `APP_PASSWORD` örneklerini farklı, URL uyumlu parolalarla değiştirin. Sağlık verisi anahtarını yedekleyin. Mevcut veritabanında anahtarı doğrudan değiştirmek eski kayıtları okunamaz hâle getirir.

### 2. API ve veritabanını başlatın

```sh
docker compose up -d --build
docker compose ps
docker compose logs -f backend
```

Başlangıçta migrasyonlar uygulanır ve temel kurallar yüklenir. [Sağlık kontrolünde](http://localhost:8000/api/v1/health) `status` alanının `ok` olduğunu doğrulayın. Uçları [Swagger UI](http://localhost:8000/docs) üzerinden inceleyebilirsiniz.

### 3. Mobil uygulamayı açın

```sh
cd mobile
npm ci
npm run web
```

[Web önizlemesinde](http://localhost:8081) bir hesap oluşturun. Örnek bir profil ve beslenme kısıtlamasıyla başlayın. Gerçek cihazda `npm start` kullanın. Gerekirse `EXPO_PUBLIC_API_URL` değişkenini bilgisayarınızın telefondan erişilebilen API adresine ayarlayın. Bu değişkene gizli anahtar koymayın.

### 4. Yönetici panelini açın

Ayrı bir terminalde, depo kökünden çalıştırın. Örnek adresi kendi yönetici adresinizle değiştirin.

```sh
docker compose exec backend python -m scripts.create_admin --email admin@example.com
cd admin
npm ci
npm run dev
```

[Panelde](http://localhost:5173) kuralları örnek içerikle sınayabilirsiniz. Bir kuralın etkinleşmesi için farklı bir yönetici hesabının onayı gerekir.

## Servisler

| Ayar | Davranış |
| --- | --- |
| `LLM_API_KEY`, `LLM_MODEL`, `LLM_BASE_URL` | Sohbet, fotoğraftan malzeme tahmini ve plan üretimi için kullanılır. Anahtar eksikse bu özellikler kullanılamaz. |
| `GOOGLE_VISION_API_KEY` | Anahtar olmadan fiş okuma için Docker imajındaki Türkçe Tesseract kullanılır. |
| `SMTP_HOST` ve `SMTP_*` | Parola sıfırlama iletilerini gönderir. STARTTLS ve geçerli bir sertifika gerekir. SMTP sunucusu tanımlanmadığında veya TLS kapatıldığında sıfırlama isteği HTTP 503 döndürür. |
| `SEED_DEMO_ANNOUNCEMENTS` | Yerel geliştirmede örnek duyuruları kontrol eder. Gerçek listeyi panelden içe aktarın. |

Tam ayar listesi [ortam şablonunda](.env.example) bulunur. Sağlık bilgilerinin kaydı ve uyum değerlendirmesi açık rıza gerektirir. Sağlık alanları AES-256-GCM ile şifrelenir. Yerel geliştirme ayarlarını üretime taşımadan önce [dağıtım kılavuzunu](docs/dagitim.md) inceleyin.

## Ücretsiz sunum ortamı

Render panelinde Blueprint yolunu **`render.sunum.yaml`** olarak seçin. Varsayılan
`render.yaml` ücretli pilot kaynakları içerir. Onaydan önce web servisi ve PostgreSQL
için Free seçildiğini, ödeme yöntemi bulunmadığını ve toplam tutarın sıfır olduğunu
kontrol edin. Sunuma özel yeni bir `HEALTH_DATA_KEY` üretin. Yalnızca kurgu hesaplar
ve örnek veriler kullanın. Sunumdan sonra kaynakları kaldırın.

Tek bağlantı üzerinden web uygulaması ve API açılır. Yönetici paneli dahil değildir.
Sunumdan önce sayfayı açıp `/api/v1/health` yanıtını kontrol edin. [Render Free
sınırları](https://render.com/docs/free) kapsamında web servisi 15 dakika boşta
kalınca uyur ve veritabanı oluşturulduktan 30 gün sonra sona erer.

`PRESENTATION_MODE=true` ile sohbet etiket rehberi ve ürün uyum motorunu kullanır.
Plan adayları 21 hazır tariften seçilir. Yemek malzemelerini elle girin. Fişler
Tesseract ile okunur. Yeni barkod sorguları için Open Food Facts bağlantısı gerekir.
Bu modda ücretli model, Vision ve e-posta gönderimi devre dışıdır.

İsteğe bağlı olarak sunucuda `SUNUM_GROQ_API_KEY` tanımlanabilir. Yalnızca ücretsiz
Groq hesabıyla kullanın. Genel sohbette kullanıcı yapay zekâyı açarsa seçim sohbet ekranından
çıkana kadar geçerlidir. Her yemek fotoğrafı için ayrıca seçim gerekir. Seçilen içerik Groq'a iletilir. Kişisel bilgi paylaşmayın.
Anahtarı mobil uygulamaya veya Git'e eklemeyin. Kota dolarsa etiket rehberi ve
elle malzeme girişi kullanılabilir. Ürün uygunluğunu kural motoru belirler.

## Testler

Her satırı depo kökünden ayrı çalıştırın. İstemciler için önce ilgili klasörde `npm ci` çalıştırılmış olmalıdır.

```sh
docker compose run --rm --no-deps backend sh -c "pip install -r requirements-dev.txt && ruff check . && python -m pytest -q"
npm --prefix mobile run typecheck
npm --prefix mobile test -- --ci --runInBand
npm --prefix admin test
npm --prefix admin run build
```

Otomatik kontroller [GitHub Actions](.github/workflows/ci.yml) içinde tanımlıdır. Kamera, gerçek fişler, e-posta teslimi ve canlı model yanıtları ayrıca cihaz ve servis testi gerektirir.

## Kılavuzlar

- [Mobil uygulama kullanımı](docs/kullanim-kilavuzu.md)
- [Yönetici işlemleri](docs/yonetici-kilavuzu.md)
- [Kurulum ve dağıtım](docs/dagitim.md)
