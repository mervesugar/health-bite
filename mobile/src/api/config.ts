// mobile/src/api/config.ts — SI-3.3.1, CI-3.4.1, CI-3.4.12
/**
 * SI-3.3.1: uygulama yalnızca backend API'ye bağlanır (DB'ye/dış servislere değil).
 * Adres EXPO_PUBLIC_API_URL ortam değişkeninden okunur (örn. http://192.168.1.20:8000/api/v1);
 * pilotta HTTPS adresi verilir (CI-3.4.1).
 * CI-3.4.12: bağlantı 10 sn, OCR/LLM yanıtı 60 sn, diğer istekler 15 sn.
 */
export const API_BASE_URL: string =
  process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8000/api/v1';

export const TIMEOUT_CONNECT_MS = 10_000;
export const TIMEOUT_DEFAULT_MS = 15_000;
export const TIMEOUT_LONG_MS = 60_000;
