// mobile/src/api/config.ts — SI-3.3.1, SI-3.3.2, CI-3.4.1, CI-3.4.12
/**
 * SI-3.3.1: uygulama yalnızca backend API'ye bağlanır (DB'ye/dış servislere değil).
 * SI-3.3.2: tüm uçlar /api/v1 önekiyle sunulur.
 *
 * API adresi şu sırayla çözülür:
 * 1. EXPO_PUBLIC_API_URL ortam değişkeni (pilotta HTTPS adresi, CI-3.4.1). Değer normalleştirilir:
 *    baştaki/sondaki boşluk ve tırnaklar atılır (Windows cmd `set` komutu sondaki boşluğu da
 *    değere katar), sondaki "/" silinir, "/api/v1" yoksa eklenir. Böylece hem
 *    "http://192.168.1.20:8000" hem "http://192.168.1.20:8000/api/v1" çalışır.
 * 2. Değişken yoksa geliştirmede (Expo Go) Metro sunucusunun çalıştığı bilgisayarın adresi
 *    kullanılır: QR kodundaki "exp://<ip>:8081" → "http://<ip>:8000/api/v1". Telefonda
 *    "localhost" telefonun kendisidir; bu yüzden bilgisayara ulaşmak için bu IP gerekir.
 * 3. Web'de (sunum/demo) sayfanın açıldığı makine: http://localhost:8081 → http://localhost:8000/api/v1.
 * 4. Hiçbiri yoksa http://localhost:8000/api/v1 (iOS simülatörü).
 *
 * CI-3.4.12: bağlantı 10 sn, OCR/LLM yanıtı 60 sn, diğer istekler 15 sn.
 */
import { Platform } from 'react-native';
import Constants from 'expo-constants';

export const API_PREFIX = '/api/v1';
export const DEV_API_PORT = 8000;
const FALLBACK_HOST = 'localhost';

/** Kullanıcının verdiği adresi tek biçime getirir; boşsa null döner. */
export function normalizeApiUrl(raw: string | null | undefined): string | null {
  if (!raw) {
    return null;
  }
  let url = raw.trim().replace(/^["']+|["']+$/g, '').trim();
  if (!url) {
    return null;
  }
  if (!/^https?:\/\//i.test(url)) {
    url = `http://${url}`;
  }
  url = url.replace(/\/+$/, '');
  if (!url.toLowerCase().endsWith(API_PREFIX)) {
    url = `${url}${API_PREFIX}`;
  }
  return url;
}

/** "10.127.135.80:8081" / "exp://10.127.135.80:8081/--/" biçiminden yalnızca ana makineyi alır. */
export function hostFromDevServer(hostUri: string | null | undefined): string | null {
  if (!hostUri) {
    return null;
  }
  const withoutScheme = hostUri.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  const authority = withoutScheme.split('/')[0] ?? '';
  if (authority.startsWith('[')) {
    const end = authority.indexOf(']');
    return end > 0 ? authority.slice(0, end + 1) : null;
  }
  const host = authority.split(':')[0] ?? '';
  return host || null;
}

export function resolveApiBaseUrl(
  envUrl: string | null | undefined,
  devServerHostUri: string | null | undefined,
): string {
  const fromEnv = normalizeApiUrl(envUrl);
  if (fromEnv) {
    return fromEnv;
  }
  const host = hostFromDevServer(devServerHostUri) ?? FALLBACK_HOST;
  return `http://${host}:${DEV_API_PORT}${API_PREFIX}`;
}

function devServerHostUri(): string | null {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.host) {
    return window.location.host;
  }
  return Constants.expoConfig?.hostUri ?? Constants.expoGoConfig?.debuggerHost ?? null;
}

// Not: Expo, EXPO_PUBLIC_* değişkenlerini yalnızca `process.env.EXPO_PUBLIC_...` biçiminde
// doğrudan yazıldığında pakete gömer; bu satır o yüzden bu şekilde kalmalıdır.
export const API_BASE_URL: string = resolveApiBaseUrl(
  Platform.OS === 'web' && process.env.EXPO_PUBLIC_PRESENTATION === 'true' && typeof window !== 'undefined'
    ? window.location.origin
    : process.env.EXPO_PUBLIC_API_URL,
  devServerHostUri(),
);

if (__DEV__) {
  // Geliştirme terminalinde (Metro) hangi adrese bağlanıldığı görünsün diye.
  console.log(`[api] ${API_BASE_URL}`);
}

export const TIMEOUT_CONNECT_MS = 10_000;
export const TIMEOUT_DEFAULT_MS = 15_000;
export const TIMEOUT_LONG_MS = 60_000;
