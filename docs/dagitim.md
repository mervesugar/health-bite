<!-- docs/dagitim.md — Faz 16: NFR-5.3.7, NFR-5.2.8–5.2.9, NFR-5.1.6–5.1.8, NFR-5.3.15 -->
# Dağıtım ve işletim

## 1. Render (pilot)
1. Render → **New → Blueprint** → bu depo. `render.yaml` üç kaynak açar: `healthbite-api`
   (Docker), `healthbite-admin` (statik site), `healthbite-db` (PostgreSQL 16, 1 GB).
2. İlk kurulumda panelden girilecek gizli değerler (depoya yazılmaz, NFR-5.3.9):
   - `HEALTH_DATA_KEY`: `python -c "import os,base64;print(base64.b64encode(os.urandom(32)).decode())"`.
     **Ayrıca kasada saklayın**: kaybolursa şifreli sağlık verisi okunamaz.
   - `LLM_API_KEY` (boşsa yapay zekâ özellikleri 503 döner, diğerleri çalışır),
     `GOOGLE_VISION_API_KEY` (boşsa Tesseract), `SMTP_*`.
3. Alan adları farklıysa `CORS_ALLOW_ORIGINS`, `FRONTEND_BASE_URL`, `VITE_API_URL` ve
   panelin `Content-Security-Policy` başlığındaki `connect-src` değerini güncelleyin.
4. `REQUIRE_HTTPS=true`: TLS Render'da sonlanır; `X-Forwarded-Proto` https olmayan istek 403
   `HTTPS_REQUIRED` alır. `/api/v1/health` platform denetimi için muaftır.
5. İlk yönetici: API servisinin **Shell** sekmesinde
   `python -m scripts.create_admin --email ...` (ikinci yönetici de açın; kural onayı için gerekir).

## 2. Çalışma süresi izleme (%95 hedefi)
- Render `healthCheckPath: /api/v1/health` ile sağlıksız örneği yeniden başlatır.
- Dış izleme: ücretsiz bir uptime servisinde (ör. UptimeRobot) `https://<api>/api/v1/health`
  için 5 dakikalık HTTP denetimi ve e-posta uyarısı kurun; aylık rapordan çalışma süresini
  pilot raporuna yazın. Uç, DB bağlantısını da denetler.

## 3. Yedekleme (NFR-5.2.8–5.2.9)
`backend/scripts/backup.sh`: `pg_dump` çıktısı diske düz yazılmadan AES-256 ile şifrelenir,
SHA-256 özeti alınır, 7 günden eski yedekler silinir.
```bash
export BACKUP_DATABASE_URL=postgresql://...   # Render → healthbite-db → External URL
export BACKUP_PASSPHRASE=...                   # yedeklerden ayrı saklanır
export BACKUP_DIR=/var/backups/healthbite
export RESTORE_TEST_URL=postgresql://postgres:...@localhost:5432/postgres   # deneme sunucusu
./scripts/backup.sh               # yedek + saklama + (RESTORE_TEST_URL varsa) geri yükleme denemesi
./scripts/backup.sh restore-test  # yalnızca deneme
```
- Ekip makinesinde/VPS'te cron: `15 3 * * *` (her gün). Hedef veri kaybı ≤ 24 sa.
- Geri yükleme denemesi `restore-test.log` dosyasına tarih, dosya, sonuç, tablo sayısı ve süreyle
  yazılır. **Pilot başlamadan önce ve pilot ortasında** en az birer kez çalıştırıp kaydı pilot
  raporuna ekleyin (NFR-5.2.9). Hedef geri yükleme süresi ≤ 4 sa.
- Gerçek geri yükleme: `openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in <dosya> | pg_restore --no-owner --dbname=<hedef>`.

## 4. Yük testi (NFR-5.1.6–5.1.7)
Ayrı (pilot dışı) bir ortamda:
```bash
cd backend
LOAD_TEST_PASSWORD=... python -m scripts.seed_load            # 100.000 ürün + 10.000 fiş satırı
pip install locust
LOAD_TEST_PASSWORD=... locust -f scripts/locustfile.py --host https://<api> \
  --users 10 --spawn-rate 2 --run-time 5m --headless --csv yuk
python -m scripts.seed_load --clean                            # yük verisini kaldır
```
Ölçüt: 5xx < %1, ekran verisi ortalama < 2 sn ve p95 ≤ 4 sn, yerel barkod p95 ≤ 3 sn. Aşılırsa
Locust çıkış kodu 1 olur; `yuk_stats.csv` pilot raporuna eklenir.

## 5. Fiş OCR doğruluğu (Faz 11)
50 fişlik set (fotoğraf + beklenen `.json`) ile:
`python -m scripts.ocr_benchmark /veri/fisler --min-receipts 50` → ürün adı ≥ %85, fiyat ≥ %90.
Fotoğraflar kişisel veri içerebilir; set ekip dışında paylaşılmaz ve depoya konmaz.

## 6. Pilot sonu (NFR-5.3.15, BR-5.5.18)
Pilot bitişinden sonraki **30 gün içinde**:
```bash
python -m scripts.pilot_cleanup --pilot-end 2027-03-31 --dry-run   # ne silineceğini göster
python -m scripts.pilot_cleanup --pilot-end 2027-03-31 --yes       # geri alınamaz
```
Tüm kullanıcı hesapları ve bağlı veriler silinir, işlem günlüğünde hesap bağı kaldırılır,
güvenlik günlüğü dosyaları silinir. Ardından eski yedeklerin 7 günde kendiliğinden silindiğini
doğrulayın.
