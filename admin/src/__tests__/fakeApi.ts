// admin/src/__tests__/fakeApi.ts — testler için sahte fetch (yol + yöntem → yanıt)
type Handler = (init: RequestInit, url: URL) => { status: number; body?: unknown };

export interface FakeFetch {
  fetcher: typeof fetch;
  calls: { method: string; path: string; auth: string | null; body: unknown }[];
  on(method: string, path: string, handler: Handler | { status: number; body?: unknown }): void;
}

export const ADMIN_LOGIN = {
  access_token: 'access-1',
  refresh_token: 'refresh-1',
  token_type: 'bearer',
  expires_in: 900,
  refresh_expires_in: 604800,
  user: { id: 1, email: 'yonetici@example.com', role: 'SISTEM_YONETICISI' },
};

export const EMPTY_PAGE = { page: 1, page_size: 50, total: 0, total_pages: 0, items: [] };

export function createFakeFetch(): FakeFetch {
  const handlers = new Map<string, Handler>();
  const calls: FakeFetch['calls'] = [];
  const fetcher = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input), 'http://localhost');
    const method = (init.method ?? 'GET').toUpperCase();
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const headers = (init.headers ?? {}) as Record<string, string>;
    let body: unknown = init.body;
    if (typeof init.body === 'string') {
      body = JSON.parse(init.body);
    }
    calls.push({ method, path, auth: headers.Authorization ?? null, body });
    const handler = handlers.get(`${method} ${path}`);
    const result = handler ? handler(init, url) : { status: 404, body: { code: 'NOT_FOUND', message: 'yok', field: null } };
    return new Response(result.body === undefined ? null : JSON.stringify(result.body), {
      status: result.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
  return {
    fetcher,
    calls,
    on(method, path, handler) {
      handlers.set(`${method} ${path}`, typeof handler === 'function' ? handler : () => handler);
    },
  };
}

/** Giriş + boş listelerle panel açılışı için varsayılan uçlar. */
export function withDefaults(fake: FakeFetch): FakeFetch {
  fake.on('POST', '/auth/login', { status: 200, body: ADMIN_LOGIN });
  fake.on('GET', '/admin/system/status', {
    status: 200,
    body: { db_size_bytes: null, db_size_limit_bytes: 734003200, db_size_warning: false, message: null },
  });
  fake.on('GET', '/admin/approval-queue', { status: 200, body: EMPTY_PAGE });
  fake.on('GET', '/admin/products', { status: 200, body: EMPTY_PAGE });
  fake.on('GET', '/admin/rules', { status: 200, body: EMPTY_PAGE });
  fake.on('GET', '/admin/announcements/imports', { status: 200, body: EMPTY_PAGE });
  fake.on('GET', '/admin/audit-logs', { status: 200, body: EMPTY_PAGE });
  return fake;
}
