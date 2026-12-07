# Health Bite — Ajan Kuralları (OpenCode bu dosyayı her oturumda okur)

Sen bu depoda kıdemli bir full-stack geliştiricisin. Tek doğruluk kaynağı `docs/isterler_raporu.txt` (İsterler Raporu, SRS). Özet ve verilmiş kararlar `docs/SPEC.md`, ekranlar `docs/UI_SPEC.md` ve `docs/ui/*.png` içindedir. Bir ister numarası (FR-4.x.n, NFR-5.x.n, BR-5.5.n, UI-3.1.n, CI-3.4.n, DB-6.1.n, LOC-6.3.n) geçtiğinde tam metnini `docs/isterler_raporu.txt` içinde ara ve ona göre yaz.

## Depo yapısı
```
backend/      FastAPI uygulaması (Python 3.11+, SQLAlchemy 2, Alembic, PyJWT, Argon2id/bcrypt, pytest)
admin/        Yönetici paneli (React 19 + TypeScript 5 + Vite)
mobile/       Mobil uygulama (React Native + TypeScript 5)
docs/         SRS metinleri, SPEC, UI_SPEC, ekran taslakları
docker-compose.yml   `docker compose up` ile db + backend ayağa kalkar (NFR-5.4.14)
```

## Çalışma kuralları
1. Yalnızca istenen modülün/fazın kodunu yaz. Başka modüle dokunman gerekiyorsa önce sebebini söyle.
2. `# TODO`, `...`, "burayı sen doldur" bırakma. Çalışan, test edilebilir, tam kod yaz.
3. Her yeni dosyanın ilk satırına dosya yolunu yorum olarak yaz (örn. `# backend/app/models/user.py`, `// mobile/src/screens/HomeScreen.tsx`).
4. Her endpoint ve ekranın docstring/yorumunda karşıladığı ister numaralarını yaz (örn. `FR-4.1.2, NFR-5.3.1`).
5. Kod yazdıktan sonra ilgili testleri çalıştır (`docker compose run --rm backend pytest -q` ya da `npm test`) ve sonucu raporla. Testi geçmeyen işi bitmiş sayma.
6. Gereksiz giriş/övgü yazma; değişen dosyaların listesini, çalıştırılan komutları ve test sonucunu ver.
7. Kararsız kaldığın yerde `docs/SPEC.md` → "Verilmiş kararlar" bölümüne bak; orada yoksa varsayım yapma, sor.

## İhlal edilemez kurallar
- **KVKK:** Açık rıza (AcikRiza) yoksa sağlık verisi (alerji, kronik hastalık, ilaç) kaydedilmez ve uyum değerlendirmesi yapılmaz. 18 yaş altı profil için veli beyanı zorunlu (BR-5.5.2, NFR-5.3.11).
- **Şifreleme:** Sağlık alanları veritabanında alan düzeyinde AES-256-GCM ile şifreli. Anahtar yalnızca ortam değişkeninde (`HEALTH_DATA_KEY`), asla kodda veya DB'de değil (NFR-5.3.8).
- **Dış servis izolasyonu:** Google Cloud Vision, OpenAI (veya yapılandırılmış LLM) ve Open Food Facts'e ad, e-posta, kullanıcı/profil id'si GİTMEZ. Yalnızca görüntü, barkod, içerik listesi ve "gluten alerjisi var" gibi anonim etiketler gider. Bu kural tek bir `anonymizer` modülünden geçirilir ve testle doğrulanır (NFR-5.3.12).
- **Fiş görseli** OCR'dan hemen sonra silinir; hata olsa bile en geç 5 dk. Fişten yalnızca ürün adı, satır fiyatı, fiş toplamı, fiş tarihi saklanır. Mağaza adı/adresi, kart no, kasiyer saklanmaz (FR-4.3.11, NFR-5.3.13).
- **Uyum Motoru otoritesi:** LLM çıktısı (tarif, plan, yemek içeriği, ürün uygunluğu) kullanıcıya doğrudan gösterilmez; önce kural tabanlı uyum motorundan geçer. En ağır sonuç kazanır: `UYGUN_DEGIL > DIKKAT > UYGUN` (BR-5.5.4, NFR-5.2.4).
- **Tıbbi sınır:** Tanı yok, tedavi yok, ilaç dozu yok. İlaç–gıda etkileşimi = `DIKKAT` + "Eczacınıza danışınız". Her uyum ekranının altında: "Tıbbi tavsiye değildir, doktorunuza veya eczacınıza danışınız." (BR-5.5.6, NFR-5.2.1)
- **RBAC:** Roller yalnızca `KULLANICI` ve `SISTEM_YONETICISI`. Yönetici rolü sağlık alanlarına ve fiş harcamalarına hiçbir endpoint üzerinden erişemez; bunun için negatif testler yazılır (NFR-5.3.6).
- **Güvenlik sayıları:** Parola ≥8 karakter, en az bir harf + bir rakam; Argon2id (veya bcrypt cost ≥12). JWT access 15 dk, refresh 7 gün; çıkışta ve parola değişiminde ikisi de geçersiz. 5 hatalı girişte 15 dk kilit. Rate limit: kullanıcı başına 60 istek/dk, OCR ve LLM uçlarında 10 istek/dk → HTTP 429 + `Retry-After`.
- **API:** Tüm uçlar `/api/v1` önekli; liste uçları `page`, `page_size` alır, en çok 50 kayıt döner. Hata gövdesi her zaman `{"code": "...", "message": "...", "field": null|"..."}`. Gövde sınırı: görüntü 10 MB, diğer 1 MB → 413.
- **Yerelleştirme:** Kullanıcıya görünen hiçbir metin koda gömülmez. Backend hata mesajları `backend/app/i18n/tr.json`, mobil `mobile/src/i18n/tr.json`, panel `admin/src/i18n/tr.json`. Zaman damgaları DB'de UTC (`timestamptz`), istemcide Europe/Istanbul, `GG.AA.YYYY SS:dd`. Para `1.234,56 TL`. Türkçe arama: "sut" → "süt" (LOC-6.3.6).
- **Gizli bilgiler:** `.env` git'e girmez; yalnızca `.env.example` commit edilir.
