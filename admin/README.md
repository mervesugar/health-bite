# admin/ — Health Bite Yönetici Paneli (React 19 + TypeScript 5 + Vite)

- Panel, verilere **yalnızca backend API** üzerinden erişir (SI-3.3.1); tüm uçlar `/api/v1` önekli.
- Yalnızca `SISTEM_YONETICISI` rolü giriş yapabilir. Panelde sağlık verisi ve fiş harcaması
  yoktur; backend bu uçlarda yöneticiye 403 döner (NFR-5.3.6).
- Erişim/yenileme jetonları yalnızca bellekte tutulur; sayfa yenilenince yeniden giriş istenir.
  401'de bir kez `/auth/refresh` denenir (FR-4.13.4).
- Metinler `src/i18n/tr.json` içindedir (LOC-6.3.2); tarihler Europe/Istanbul gösterilir.

## Bölümler
Onay Kuyruğu · Ürünler · Kurallar (kendi kuralını onaylama engeli) · Duyurular (CSV içe aktarma)
· İşlem Günlüğü. Veritabanı 700 MB'ı aşınca üstte uyarı bandı çıkar (NFR-5.1.8).

## Çalıştırma
```bash
cd admin
npm ci
VITE_API_URL=http://localhost:8000 npm run dev   # http://localhost:5173
npm test                                         # Vitest
npm run build                                    # dist/ (statik site)
```
Backend `.env` içinde `CORS_ALLOW_ORIGINS=http://localhost:5173` olmalıdır.

İlk yönetici hesabı: `docker compose exec backend python -m scripts.create_admin --email ...` ([backend README](../backend/README.md)).
