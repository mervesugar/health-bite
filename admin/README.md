# admin/ — Health Bite Yönetici Paneli (React 19 + TypeScript 5 + Vite)

Yönetici paneli Faz 8'de kurulacaktır.

- Panel, verilere **yalnızca backend API** üzerinden erişir; veritabanına ve dış
  servislere doğrudan bağlanmaz (SI-3.3.1).
- Tüm uçlar `/api/v1` önekli FastAPI API'sidir (SI-3.3.2).
- Panel metinleri `admin/src/i18n/tr.json` içinde tutulur (LOC-6.3.2).
