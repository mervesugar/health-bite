# backend/ — Health Bite API (FastAPI + PostgreSQL 16)

Mobil uygulama ve yönetici paneli verilere yalnızca bu API üzerinden erişir. Tüm uçlar
`/api/v1` önekli; Swagger arayüzü `/docs`, OpenAPI belgesi `/openapi.json` adresindedir.

## Çalıştırma (Docker)

Kök klasörde:

```bash
docker compose up -d --build
docker compose logs -f backend
```

Konteyner açılırken sırasıyla `alembic upgrade head` (DDL yetkili `healthbite_migrator` rolüyle),
`python -m app.seed` (uyum kuralları ve örnek duyurular) ve `uvicorn` çalışır.
Uygulama veritabanına yalnızca DML yetkili `healthbite_app` rolüyle bağlanır. Roller
`docker/init-roles.sh` ile veritabanı ilk oluşturulurken açılır.

Ortam değişkenleri kökteki `.env` dosyasından okunur; tam liste ve açıklamalar
`../.env.example` içindedir. `HEALTH_DATA_KEY` olmadan sağlık verisi kaydedilemez.

## Çalıştırma (yerel, Docker'sız)

```bash
cd backend
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt -r requirements-dev.txt
alembic upgrade head               # DATABASE_MIGRATION_URL gerekir
python -m app.seed
uvicorn app.main:app --reload      # http://localhost:8000
```

Barkod okuma için `libzbar0`, Tesseract OCR için `tesseract-ocr` ve `tesseract-ocr-tur`
sistem paketleri gerekir (Docker imajında kuruludur).

## Testler

```bash
ruff check .
pytest -q
pytest -q tests/test_compat_engine.py --cov=app/compat --cov-fail-under=80   # Uyum Motoru ≥ %80
```

Testler SQLite bellek içi veritabanı (aiosqlite) kullanır; PostgreSQL gerekmez. Dış servisler
(LLM, Vision, Open Food Facts) testlerde sahte istemcilerle değiştirilir. Docker içinde:
`docker compose run --rm backend sh -c "pip install -r requirements-dev.txt && pytest -q"`.

## Klasörler

| Klasör | İçerik |
|---|---|
| `app/api/v1` | Uç noktalar: auth, profiles, consents, health_info, products, compatibility, receipts, meals, chat, plans, announcements, privacy, admin, health |
| `app/compat` | Kural tabanlı Uyum Motoru (en ağır sonuç kazanır: Uygun Değil > Dikkat > Uygun) |
| `app/core` | Ayarlar, JWT/Argon2 güvenlik, AES-256-GCM alan şifreleme, hata gövdesi, sayfalama, hız sınırı, idempotency, gövde boyutu sınırı, HTTPS zorunluluğu, güvenlik günlüğü |
| `app/integrations` | Open Food Facts istemcisi, LLM istemcisi, e-posta, dış servislere giden veriyi anonimleştiren `anonymizer` |
| `app/receipts` | Fiş görseli ön işleme, OCR (Vision → Tesseract), satır ayrıştırma, geçici dosya silme |
| `app/chat` | Sohbet ön süzgeci ve kaynak listesi |
| `app/services` | İş mantığı (ürünler, uyum, rıza, plan, KVKK dışa aktarma, denetim kaydı…) |
| `app/models`, `app/schemas` | SQLAlchemy modelleri ve Pydantic şemaları |
| `app/seed` | Sentetik başlangıç verileri (gerçek sağlık verisi değildir) |
| `app/i18n/tr.json` | Tüm hata ve e-posta metinleri |
| `alembic/versions` | Veritabanı migration'ları |
| `scripts` | İşletim betikleri (aşağıda) |
| `tests` | pytest testleri |

## İşletim betikleri

| Komut | Ne yapar |
|---|---|
| `python -m scripts.create_admin --email ...` | Sistem yöneticisi hesabı açar ya da var olanı yönetici yapar; parola `ADMIN_PASSWORD` ya da etkileşimli sorudan okunur |
| `scripts/backup.sh` | Şifreli günlük `pg_dump` yedeği, 7 günlük saklama, geri yükleme denemesi |
| `python -m scripts.seed_load` | Yük testi verisi (100.000 ürün + 10.000 fiş satırı); `--clean` ile kaldırır |
| `locust -f scripts/locustfile.py` | Yük testi senaryosu |
| `python -m scripts.ocr_benchmark <klasör>` | Fiş OCR doğruluk ölçümü |
| `python -m scripts.pilot_cleanup --pilot-end YYYY-AA-GG --dry-run` | Pilot sonunda kullanıcı verisini ve güvenlik günlüklerini siler (`--yes` ile gerçek silme) |

Kullanım ayrıntıları: [../docs/dagitim.md](../docs/dagitim.md).
