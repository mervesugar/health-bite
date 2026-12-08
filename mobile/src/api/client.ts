// mobile/src/api/client.ts — CI-3.4.7, CI-3.4.12, FR-4.13.2, FR-4.13.5, FR-4.13.10
/**
 * Ortak HTTP istemcisi (axios):
 * - CI-3.4.7: her istekte Authorization: Bearer <erişim jetonu>.
 * - FR-4.13.2: 401'de /auth/refresh ile bir kez yenile; o da başarısızsa oturum kapanır ve
 *   giriş ekranı açılır (onSessionExpired).
 * - FR-4.13.10: POST isteklerine Idempotency-Key başlığı (yinelenen gönderim engeli).
 * - CI-3.4.12: varsayılan 15 sn; OCR/LLM uçları için `long: true` → 60 sn. Bağlantı aşaması
 *   10 sn içinde yanıt başlığı alınmazsa da iptal edilir.
 * - Hata gövdesi {code, message, field} ApiError'a çevrilir (CI-3.4.6).
 */
import axios, { AxiosError, AxiosRequestConfig, InternalAxiosRequestConfig } from 'axios';

import { clearTokens, loadTokens, saveTokens } from '../auth/tokenStore';
import { API_BASE_URL, TIMEOUT_CONNECT_MS, TIMEOUT_DEFAULT_MS, TIMEOUT_LONG_MS } from './config';

export interface ApiErrorBody {
  code: string;
  message: string;
  field: string | null;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly field: string | null;
  readonly retryAfter: number | null;

  constructor(status: number, body: ApiErrorBody, retryAfter: number | null = null) {
    super(body.message);
    this.status = status;
    this.code = body.code;
    this.field = body.field;
    this.retryAfter = retryAfter;
  }
}

/** Ağ hatası / zaman aşımı — mesaj anahtarı i18n'den çözülür. */
export class NetworkError extends Error {
  readonly timeout: boolean;

  constructor(timeout: boolean) {
    super(timeout ? 'errors.timeout' : 'errors.network');
    this.timeout = timeout;
  }
}

type RetryConfig = InternalAxiosRequestConfig & { _retried?: boolean; long?: boolean };

let sessionExpiredHandler: (() => void) | null = null;

export function onSessionExpired(handler: (() => void) | null): void {
  sessionExpiredHandler = handler;
}

export function newIdempotencyKey(): string {
  const random = (): string => Math.random().toString(16).slice(2, 10);
  return `${Date.now().toString(16)}-${random()}-${random()}`;
}

export const http = axios.create({
  baseURL: API_BASE_URL,
  timeout: TIMEOUT_DEFAULT_MS,
  headers: { Accept: 'application/json' },
});

http.interceptors.request.use(async (config: RetryConfig) => {
  const tokens = await loadTokens();
  if (tokens) {
    config.headers.set('Authorization', `Bearer ${tokens.accessToken}`);
  }
  if (config.long) {
    config.timeout = TIMEOUT_LONG_MS;
  }
  if ((config.method ?? 'get').toLowerCase() === 'post' && !config.headers.has('Idempotency-Key')) {
    config.headers.set('Idempotency-Key', newIdempotencyKey());
  }
  if (!config.signal) {
    // Bağlantı zaman aşımı: yanıt başlığı 10 sn içinde gelmezse iptal (uzun uçlarda toplam 60 sn).
    const controller = new AbortController();
    const limit = config.long ? TIMEOUT_LONG_MS : TIMEOUT_CONNECT_MS + TIMEOUT_DEFAULT_MS;
    setTimeout(() => controller.abort(), limit);
    config.signal = controller.signal;
  }
  return config;
});

let refreshing: Promise<boolean> | null = null;

async function refreshTokens(): Promise<boolean> {
  const tokens = await loadTokens();
  if (!tokens) {
    return false;
  }
  try {
    const response = await axios.post(
      `${API_BASE_URL}/auth/refresh`,
      { refresh_token: tokens.refreshToken },
      { timeout: TIMEOUT_DEFAULT_MS },
    );
    await saveTokens({
      accessToken: response.data.access_token,
      refreshToken: response.data.refresh_token,
    });
    return true;
  } catch {
    return false;
  }
}

http.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiErrorBody>) => {
    const config = error.config as RetryConfig | undefined;
    const status = error.response?.status;
    const isAuthCall = (config?.url ?? '').startsWith('/auth/');

    if (status === 401 && config && !config._retried && !isAuthCall) {
      config._retried = true;
      refreshing = refreshing ?? refreshTokens().finally(() => {
        refreshing = null;
      });
      if (await refreshing) {
        return http.request(config);
      }
      await clearTokens();
      sessionExpiredHandler?.();
    }

    if (error.response?.data && typeof error.response.data === 'object' && 'code' in error.response.data) {
      const retryAfterHeader = error.response.headers?.['retry-after'];
      const retryAfter = retryAfterHeader ? Number(retryAfterHeader) : null;
      throw new ApiError(status ?? 0, error.response.data, retryAfter);
    }
    if (status) {
      throw new ApiError(status, { code: 'HTTP_ERROR', message: '', field: null });
    }
    const timedOut = error.code === 'ECONNABORTED' || error.code === 'ERR_CANCELED';
    throw new NetworkError(timedOut);
  },
);

export async function get<T>(url: string, config?: AxiosRequestConfig & { long?: boolean }): Promise<T> {
  return (await http.get<T>(url, config)).data;
}

export async function post<T>(
  url: string,
  body?: unknown,
  config?: AxiosRequestConfig & { long?: boolean },
): Promise<T> {
  return (await http.post<T>(url, body, config)).data;
}

export async function patch<T>(url: string, body?: unknown): Promise<T> {
  return (await http.patch<T>(url, body)).data;
}

export async function del<T>(url: string, body?: unknown): Promise<T> {
  return (await http.delete<T>(url, { data: body })).data;
}

/**
 * Çok parçalı (multipart) görüntü yüklemesi — fiş OCR ve yemek fotoğrafı (FR-4.3.1, FR-4.6.1).
 * React Native'de axios, `{ uri, name, type }` dosya nesneli FormData'yı Android'de güvenilir
 * gönderemiyor ("Network Error"); bu yüzden yerleşik fetch kullanılır. Content-Type elle
 * verilmez: boundary'yi platform ekler. Jeton, Idempotency-Key, 60 sn sınırı (CI-3.4.12),
 * tek seferlik jeton yenileme (FR-4.13.2) ve {code, message, field} hata gövdesi axios
 * istemcisiyle aynı davranır.
 */
export async function upload<T>(url: string, form: FormData, retried = false): Promise<T> {
  const tokens = await loadTokens();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Idempotency-Key': newIdempotencyKey(),
  };
  if (tokens) {
    headers.Authorization = `Bearer ${tokens.accessToken}`;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_LONG_MS);
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${url}`, {
      method: 'POST',
      headers,
      body: form,
      signal: controller.signal,
    });
  } catch {
    throw new NetworkError(controller.signal.aborted);
  } finally {
    clearTimeout(timer);
  }

  if (response.status === 401 && !retried) {
    refreshing = refreshing ?? refreshTokens().finally(() => {
      refreshing = null;
    });
    if (await refreshing) {
      return upload<T>(url, form, true);
    }
    await clearTokens();
    sessionExpiredHandler?.();
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (!response.ok) {
    if (body && typeof body === 'object' && 'code' in body) {
      const retryAfterHeader = response.headers.get('retry-after');
      throw new ApiError(response.status, body as ApiErrorBody, retryAfterHeader ? Number(retryAfterHeader) : null);
    }
    throw new ApiError(response.status, { code: 'HTTP_ERROR', message: '', field: null });
  }
  return body as T;
}
