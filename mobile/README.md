# mobile/ — Health Bite Mobil Uygulaması (React Native + TypeScript 5)

Expo SDK 58 (React Native 0.88, React 19) ile yazılmıştır. Jetonlar `expo-secure-store`
ile cihazın güvenli deposunda (iOS Keychain / Android Keystore) tutulur (SI-3.3.7).

- Uygulama, verilere **yalnızca backend API** üzerinden erişir; veritabanına ve dış
  servislere doğrudan bağlanmaz (SI-3.3.1).
- Tüm uçlar `/api/v1` önekli FastAPI API'sidir (SI-3.3.2).
- Uygulama metinleri `src/i18n/tr.json` içinde tutulur (LOC-6.3.2).

## Çalıştırma

```bash
cd mobile
npm install
npx expo start -c
```

Telefonda **Expo Go** uygulamasıyla terminaldeki QR kodu okutun. Telefon ve bilgisayar aynı
ağda olmalı.

**API adresi kendiliğinden bulunur:** `EXPO_PUBLIC_API_URL` verilmezse uygulama, QR kodundaki
bilgisayar IP'sini (`exp://<ip>:8081`) alır ve `http://<ip>:8000/api/v1` adresine bağlanır.
Bağlanılan adres Metro terminalinde `[api] ...` satırı olarak yazılır.

Adresi elle vermek isterseniz (`/api/v1` yazmasanız da eklenir):

- Windows cmd: `set "EXPO_PUBLIC_API_URL=http://192.168.1.20:8000"` sonra `npx expo start -c`
  (tırnaklar, `set` komutunun değere sondaki boşluğu katmasını önler)
- Windows PowerShell: `$env:EXPO_PUBLIC_API_URL="http://192.168.1.20:8000"; npx expo start -c`
- macOS/Linux: `EXPO_PUBLIC_API_URL=http://192.168.1.20:8000 npx expo start -c`

Android emülatörde adres `http://10.0.2.2:8000` olur. Değişkeni değiştirdikten sonra `-c`
(önbelleği temizle) ile başlatın; yoksa eski adres pakette kalabilir.

## Sunum için bilgisayarda (web) çalıştırma

Telefon gerekmez; uygulama tarayıcıda, ekranın ortasında telefon genişliğinde açılır.

```bat
:: 1) Backend (proje kök klasöründe)
docker compose up -d --build

:: 2) Mobil uygulamanın web sürümü (yeni bir cmd penceresinde)
cd mobile
npm install
npx expo start --web -c
```

Tarayıcıda `http://localhost:8081` açılır. Uygulama `http://localhost:8000/api/v1` adresine bağlanır;
backend bu kaynağa CORS ile izin verir (`docker-compose.yml`). Web sürümünde:

- Web sürümünde oturum bellekte tutulur. Sayfayı yenilediğinizde yeniden giriş yapmanız gerekir. Telefonda güvenli depo kullanılır.
- Kamera, bilgisayarın web kamerasıdır; tarayıcı ilk açılışta izin ister. Fiş/yemek için
  "Galeriden seç" bilgisayardaki bir görsel dosyasını seçtirir.
- "Verilerimi indir" dosyayı tarayıcının İndirilenler klasörüne kaydeder.

## Denetimler

```bash
npm run typecheck   # tsc --noEmit
npm test            # jest-expo: belirteç kontrastı, biçimler, barkod, dil dosyası, bileşenler
```

## Klasörler

| Klasör | İçerik |
|---|---|
| `src/api` | axios istemcisi (401'de yenileme, Idempotency-Key), uç noktalar, tipler |
| `src/auth` | oturum ve profil bağlamları, güvenli jeton deposu |
| `src/components` | UI_SPEC §3 ortak bileşenleri (UyumRozeti, BuyukSonucKarti, TibbiUyari…) |
| `src/screens` | E1–E10 ve ayrıntı ekranları |
| `src/navigation` | kök gezinme ve 5 sekmeli alt gezinme |
| `src/dev` | yalnızca geliştirme kipinde açılan bileşen galerisi |
