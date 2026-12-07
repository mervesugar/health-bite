// admin/src/api/client.ts — CI-3.4.6, CI-3.4.7, FR-4.13.4, SI-3.3.1
/**
 * Panel verilere yalnızca backend API üzerinden erişir (SI-3.3.1).
 * - Her istekte Authorization: Bearer (CI-3.4.7).
 * - 401'de bir kez /auth/refresh denenir; o da başarısızsa oturum kapanır (FR-4.13.4).
 * - Hata gövdesi {code, message, field} biçimindedir (CI-3.4.6); `field` formda alan altı
 *   hata göstermek için kullanılır.
 * Jetonlar yalnızca bellekte tutulur; localStorage/sessionStorage kullanılmaz.
 */
import { t } from '../i18n';
import type { TokenResponse } from './types';

export const API_URL: string = (import.meta.env.VITE_API_URL as string | undefined) ?? '';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly field: string | null;
  readonly body: Record<string, unknown>;

  constructor(status: number, code: string, message: string, field: string | null,
    body: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.field = field;
    this.body = body;
  }
}

export interface Tokens {
  access: string;
  refresh: string;
}

export interface TokenStore {
  get(): Tokens | null;
  set(tokens: Tokens): void;
  clear(): void;
}

export interface RequestOptions {
  json?: unknown;
  form?: FormData;
  query?: Record<string, string | number | boolean | null | undefined>;
}

type Fetcher = typeof fetch;

function buildUrl(path: string, query?: RequestOptions['query']): string {
  const params = new URLSearchParams();
  Object.entries(query ?? {}).forEach(([key, value]) => {
    if (value !== null && value !== undefined && value !== '') {
      params.set(key, String(value));
    }
  });
  const qs = params.toString();
  return `${API_URL}/api/v1${path}${qs ? `?${qs}` : ''}`;
}

async function toError(resp: Response): Promise<ApiError> {
  let body: Record<string, unknown> = {};
  try {
    body = (await resp.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }
  const code = typeof body.code === 'string' ? body.code : 'HTTP_ERROR';
  const message = typeof body.message === 'string' ? body.message : t('errors.generic');
  const field = typeof body.field === 'string' ? body.field : null;
  return new ApiError(resp.status, code, message, field, body);
}

export class ApiClient {
  private refreshing: Promise<boolean> | null = null;

  constructor(
    private readonly tokens: TokenStore,
    private readonly onSessionExpired: () => void,
    private readonly fetcher: Fetcher = (...args) => fetch(...args),
  ) {}

  async login(email: string, password: string): Promise<TokenResponse> {
    const resp = await this.fetcher(buildUrl('/auth/login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!resp.ok) {
      throw await toError(resp);
    }
    return (await resp.json()) as TokenResponse;
  }

  async logout(): Promise<void> {
    const current = this.tokens.get();
    this.tokens.clear();
    if (!current) {
      return;
    }
    try {
      await this.fetcher(buildUrl('/auth/logout'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${current.access}`,
        },
        body: JSON.stringify({ refresh_token: current.refresh }),
      });
    } catch {
      // Çıkış yerelde tamamlandı; sunucu çağrısı başarısız olsa da jetonlar bellekten silindi.
    }
  }

  private async refresh(): Promise<boolean> {
    const current = this.tokens.get();
    if (!current) {
      return false;
    }
    if (!this.refreshing) {
      this.refreshing = (async () => {
        try {
          const resp = await this.fetcher(buildUrl('/auth/refresh'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refresh_token: current.refresh }),
          });
          if (!resp.ok) {
            return false;
          }
          const data = (await resp.json()) as TokenResponse;
          this.tokens.set({ access: data.access_token, refresh: data.refresh_token });
          return true;
        } catch {
          return false;
        } finally {
          this.refreshing = null;
        }
      })();
    }
    return this.refreshing;
  }

  private async send(method: string, path: string, options: RequestOptions): Promise<Response> {
    const headers: Record<string, string> = {};
    const access = this.tokens.get()?.access;
    if (access) {
      headers.Authorization = `Bearer ${access}`;
    }
    let body: BodyInit | undefined;
    if (options.form) {
      body = options.form;
    } else if (options.json !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.json);
    }
    return this.fetcher(buildUrl(path, options.query), { method, headers, body });
  }

  async request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
    let resp: Response;
    try {
      resp = await this.send(method, path, options);
    } catch {
      throw new ApiError(0, 'NETWORK_ERROR', t('errors.network'), null, {});
    }
    if (resp.status === 401) {
      const ok = await this.refresh();
      if (!ok) {
        this.tokens.clear();
        this.onSessionExpired();
        throw new ApiError(401, 'UNAUTHORIZED', t('errors.session_expired'), null, {});
      }
      resp = await this.send(method, path, options);
    }
    if (!resp.ok) {
      throw await toError(resp);
    }
    if (resp.status === 204) {
      return undefined as T;
    }
    return (await resp.json()) as T;
  }

  get<T>(path: string, query?: RequestOptions['query']): Promise<T> {
    return this.request<T>('GET', path, { query });
  }

  post<T>(path: string, json?: unknown): Promise<T> {
    return this.request<T>('POST', path, { json });
  }

  put<T>(path: string, json: unknown): Promise<T> {
    return this.request<T>('PUT', path, { json });
  }

  patch<T>(path: string, json: unknown): Promise<T> {
    return this.request<T>('PATCH', path, { json });
  }

  upload<T>(path: string, form: FormData): Promise<T> {
    return this.request<T>('POST', path, { form });
  }
}
