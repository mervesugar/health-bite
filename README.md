# Health Bite

Health Bite, aldığınız gıdaların sizin ve ailenizin alerji, kronik hastalık ve ilaç bilgilerine
uygun olup olmadığını gösteren bir mobil uygulamadır. Barkod, market fişi veya yemek fotoğrafı
okutulur; kural tabanlı **Uyum Motoru** her aile üyesi için **Uygun**, **Dikkat** ya da
**Uygun Değil** sonucunu gerekçesiyle verir.

> **Tıbbi tavsiye değildir; doktorunuza veya eczacınıza danışınız.** Sistem tanı koymaz,
> tedavi önermez ve ilaç dozu hesaplamaz.

## Özellikler

- **Ürün tarama:** barkod ile ürün bulma (yerel veritabanı, sonra Open Food Facts), uygun
  olmayan ürün için alternatif önerisi.
- **Fiş tarama:** fiş fotoğrafından OCR ile ürün listesi ve aylık harcama özeti. Fiş görseli
  OCR'dan hemen sonra silinir.
- **Yemek fotoğrafı, sohbet asistanı ve haftalık plan:** yapay zekâ çıktısı kullanıcıya
  gösterilmeden önce Uyum Motoru'ndan geçer.
- **Aile profilleri:** 18 yaş altı üyeler için veli beyanı zorunludur.
- **KVKK:** sağlık verisi açık rıza olmadan kaydedilmez, veritabanında AES-256-GCM ile alan
  düzeyinde şifrelenir; kullanıcı verisini indirebilir ve silebilir.
- **Yönetici paneli:** ürün onay kuyruğu, uyum kuralları, duyuru içe aktarma, işlem günlüğü.
  Yönetici sağlık verisine ve fiş harcamalarına erişemez.

## Teknoloji yığını

| Bileşen | Teknoloji |
|---|---|
| Backend | Python 3.11+, FastAPI, SQLAlchemy 2 (async) + Alembic, PostgreSQL 16, PyJWT, Argon2 |
| Mobil | React Native (Expo) + TypeScript 5, web sürümü react-native-web ile |
| Yönetici paneli | React 19 + TypeScript 5 + Vite |
| Altyapı | Docker, Docker Compose v2, GitHub Actions (CI), Render (pilot dağıtımı) |

Arayüz metinleri ve hata mesajları Türkçedir ve dil dosyalarından okunur
(`backend/app/i18n/tr.json`, `mobile/src/i18n/tr.json`, `admin/src/i18n/tr.json`). Zaman
damgaları veritabanında UTC tutulur, istemcide Europe/Istanbul saatiyle gösterilir.

## Depo yapısı

```
backend/          FastAPI API, Uyum Motoru, Alembic migration'ları, testler, işletim betikleri
mobile/           React Native (Expo) mobil uygulaması
admin/            React yönetici paneli
docs/             SPEC, UI_SPEC, yol haritası, kılavuzlar, pilot formları, raporlar
docker-compose.yml  PostgreSQL + backend
render.yaml       Render pilot dağıtımı (Blueprint)
```

Ayrıntılar için her klasörün kendi README dosyasına bakın:
[backend](backend/README.md) · [mobile](mobile/README.md) · [admin](admin/README.md).

## Hızlı başlangıç

Gerekenler: Docker Desktop (Compose v2), Node.js 22 ve npm.

### 1. Ortam dosyası

```bash
cp .env.example .env          # Windows cmd: copy .env.example .env
```

`.env` içinde en az şu iki değeri doldurun:

```bash
# Sağlık verisi şifreleme anahtarı (base64, 32 bayt). Kaybolursa şifreli veri okunamaz.
python -c "import os,base64;print(base64.b64encode(os.urandom(32)).decode())"   # → HEALTH_DATA_KEY
# JWT imzalama anahtarı (en az 32 karakter)
python -c "import secrets;print(secrets.token_urlsafe(48))"                     # → SECRET_KEY
```

`LLM_API_KEY` ve `GOOGLE_VISION_API_KEY` boş bırakılabilir: yemek analizi, sohbet ve plan
"şu an kullanılamıyor" yanıtı verir, fiş OCR'ı Tesseract'a düşer; diğer her şey çalışır.

### 2. Backend

```bash
docker compose up -d --build
```

Migration'lar ve başlangıç verileri konteyner açılırken kendiliğinden çalışır.

- API: http://localhost:8000/api/v1
- Swagger arayüzü: http://localhost:8000/docs
- Sağlık denetimi: http://localhost:8000/api/v1/health

İlk yönetici hesabı:

```bash
docker compose exec backend python -m scripts.create_admin --email yonetici@ornek.com
```

### 3. Mobil uygulama

```bash
cd mobile
npm install
npx expo start -c             # telefonda Expo Go ile QR kodunu okutun
npx expo start --web -c       # ya da telefonsuz: http://localhost:8081
```

Telefon ve bilgisayar aynı ağda olmalıdır; API adresi Metro'nun IP'sinden kendiliğinden bulunur.
Ayrıntılar: [mobile/README.md](mobile/README.md).

### 4. Yönetici paneli

```bash
cd admin
cp .env.example .env          # Windows cmd: copy .env.example .env  (VITE_API_URL=http://localhost:8000)
npm ci
npm run dev                   # http://localhost:5173
```

Panel API adresini `VITE_API_URL` değişkeninden okur. Ayrıntılar: [admin/README.md](admin/README.md).

## Testler

| Bileşen | Komut |
|---|---|
| Backend | `cd backend && pip install -r requirements.txt -r requirements-dev.txt && ruff check . && pytest -q` |
| Mobil | `cd mobile && npm ci && npm run typecheck && npm test` |
| Yönetici | `cd admin && npm ci && npm run typecheck && npm test` |

Backend testleri PostgreSQL gerektirmez (SQLite bellek içi veritabanı kullanılır), ancak barkod
testleri için sistemde `libzbar0` kurulu olmalıdır. Uyum Motoru kapsamı en az %80 olmalıdır:
`pytest tests/test_compat_engine.py --cov=app/compat --cov-fail-under=80`.

Her pull request'te GitHub Actions üç bileşenin denetimlerini çalıştırır
(`.github/workflows/ci.yml`).

## Belgeler

| Belge | İçerik |
|---|---|
| [docs/SPEC.md](docs/SPEC.md) | Modül ve ister eşlemesi, veri modeli, API, Uyum Motoru sözleşmesi, verilmiş kararlar |
| [docs/UI_SPEC.md](docs/UI_SPEC.md) | Tasarım belirteçleri, ortak bileşenler, ekran tarifleri |
| [docs/YOL_HARITASI.md](docs/YOL_HARITASI.md) | 16 fazlık geliştirme planı ve kabul ölçütleri |
| [docs/dagitim.md](docs/dagitim.md) | Render dağıtımı, yedekleme, yük testi, OCR ölçümü, pilot sonu |
| [docs/kullanim-kilavuzu.md](docs/kullanim-kilavuzu.md) | Son kullanıcı hızlı başlangıç kılavuzu |
| [docs/yonetici-kilavuzu.md](docs/yonetici-kilavuzu.md) | Yönetici paneli kılavuzu |
| [docs/pilot/](docs/pilot/) | Onam formu, test senaryoları, gözlem formu, SUS anketi |
| [docs/raporlar/](docs/raporlar/) | Proje öneri, fizibilite ve isterler raporları (PDF) |

## Güvenlik ve gizlilik

- Sırlar (`.env`, API anahtarları) depoya girmez; yalnızca `.env.example` paylaşılır.
- Google Cloud Vision, LLM sağlayıcısı ve Open Food Facts'e kullanıcı adı, e-posta veya kimlik
  bilgisi gönderilmez; yalnızca ürün listesi ve anonim etiketler iletilir.
- Uygulama veritabanına yalnızca DML yetkili rolle bağlanır; şema değişiklikleri ayrı bir
  migration rolüyle yapılır.
