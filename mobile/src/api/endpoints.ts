// mobile/src/api/endpoints.ts — SI-3.3.1, SI-3.3.2: tüm veri yalnızca backend /api/v1 üzerinden
import type {
  AlternativesResponse,
  AnnouncementPage,
  Announcement,
  ChatMessage,
  ConsentStatus,
  EvaluateResponse,
  HealthKind,
  HealthOptions,
  HealthRecord,
  HealthTemplate,
  MealAnalysis,
  MonthlySummary,
  Page,
  Plan,
  Product,
  Profile,
  ProfileInput,
  ReceiptLineDraft,
  ReceiptListItem,
  ReceiptResult,
  ReceiptUpload,
  ScanItem,
  ShoppingItem,
  TokenResponse,
  WeightEntry,
} from './types';
import { del, get, patch, post, http, upload } from './client';

export const AYDINLATMA_METIN_SURUMU = 'v1.0';

// --- Kimlik doğrulama (FR-4.1.1–4.1.6) ---
export const authApi = {
  register: (email: string, password: string) =>
    post<TokenResponse>('/auth/register', {
      email,
      password,
      aydinlatma_onay: true,
      aydinlatma_metin_surumu: AYDINLATMA_METIN_SURUMU,
    }),
  login: (email: string, password: string) => post<TokenResponse>('/auth/login', { email, password }),
  logout: (refreshToken: string) =>
    post<{ message: string }>('/auth/logout', { refresh_token: refreshToken }),
  confirmReset: (token: string, new_password: string) =>
    post<{ message: string }>('/auth/password-reset/confirm', { token, new_password }),
  requestReset: (email: string) => post<{ message: string }>('/auth/password-reset/request', { email }),
};

// --- Profiller (FR-4.1.7–4.1.15) ---
async function allPages<T>(fetchPage: (page: number) => Promise<Page<T>>): Promise<Page<T>> {
  const first = await fetchPage(1);
  const items = [...first.items];
  for (let page = 2; page <= first.total_pages; page++) items.push(...(await fetchPage(page)).items);
  return { ...first, items };
}

export const profilesApi = {
  list: () => get<Page<Profile>>('/profiles', { params: { page_size: 50 } }),
  create: (input: ProfileInput) => post<Profile>('/profiles', input),
  update: (id: number, input: Partial<ProfileInput>) => patch<Profile>(`/profiles/${id}`, input),
  remove: (id: number) => del<{ message: string }>(`/profiles/${id}`),
  weights: (id: number) =>
    allPages((page) =>
      get<Page<WeightEntry>>(`/profiles/${id}/weights`, { params: { page_size: 50, page } }),
    ),
  removeWeight: (id: number, weightId: number) =>
    del<{ message: string }>(`/profiles/${id}/weights/${weightId}`),
};

// --- Açık rıza ve sağlık bilgisi (FR-4.2.1–4.2.10) ---
export const consentApi = {
  status: () => get<ConsentStatus>('/consents/health'),
  grant: (textVersion: string) =>
    post<ConsentStatus>('/consents/health', { approved: true, text_version: textVersion }),
  withdraw: (password: string) => del<{ message: string }>('/consents/health', { password, confirmed: true }),
};

export const healthApi = {
  options: () => get<HealthOptions>('/health-info/options'),
  templates: () => get<HealthTemplate[]>('/health-info/templates'),
  list: (profileId: number) =>
    allPages((page) =>
      get<Page<HealthRecord>>('/health-info', { params: { profile_id: profileId, page_size: 50, page } }),
    ),
  add: (profileId: number, records: { kind: HealthKind; value: string; source?: 'SABLON' | 'ELLE' }[]) =>
    post<{ profile_id: number; items: HealthRecord[] }>('/health-info', {
      profile_id: profileId,
      records,
    }),
  remove: (recordId: number) => del<{ message: string }>(`/health-info/${recordId}`),
};

// --- Gizlilik (FR-4.9.1–4.9.8) ---
export const privacyApi = {
  exportData: (password: string, format: 'json' | 'pdf') =>
    http.post<string>(
      '/privacy/export',
      { password, format },
      { responseType: format === 'pdf' ? 'arraybuffer' : 'text' },
    ),
  deleteHealthData: (password: string, profileIds: number[]) =>
    post<{ message: string }>('/privacy/delete-health-data', {
      password,
      profile_ids: profileIds,
      confirmed: true,
    }),
  closeAccount: (password: string) =>
    post<{ message: string }>('/privacy/close-account', { password, confirmed: true }),
};

// --- Ürün ve uyum (FR-4.4, FR-4.5) ---
export const productsApi = {
  readLabel: (form: FormData) => upload<{ text: string }>('/products/label-ocr', form),
  submissions: (page = 1) => get<Page<{
    id: number; name: string; brand?: string | null; reason?: string | null;
    status: 'DOGRULANMAMIS' | 'DOGRULANMIS' | 'REDDEDILMIS';
  }>>('/products/submissions', { params: { page, page_size: 20 } }),
  byBarcode: (gtin: string) => get<Product>(`/products/barcode/${gtin}`),
  get: (id: number) => get<Product>(`/products/${id}`),
  search: (q: string) => get<Page<Product>>('/products/search', { params: { q, page_size: 20 } }),
  create: (input: { name: string; brand?: string; barcode?: string; ingredients_text?: string; allergens: string[] }) =>
    post<Product>('/products', input),
  scans: (q?: string) =>
    get<{ items: ScanItem[]; total: number }>('/products/scans', { params: q ? { q } : {} }),
};

export const compatApi = {
  evaluateLabel: (text: string, profileIds: number[]) =>
    post<EvaluateResponse>('/compatibility/evaluate', { ingredients: [text], profile_ids: profileIds }),
  evaluateProduct: (productId: number, profileIds: number[]) =>
    post<EvaluateResponse>('/compatibility/evaluate', { product_id: productId, profile_ids: profileIds }),
  alternatives: (productId: number, profileIds: number[]) =>
    get<AlternativesResponse>('/compatibility/alternatives', {
      params: { product_id: productId, profile_ids: profileIds },
      paramsSerializer: { indexes: null },
    }),
};

// --- Fiş (FR-4.3) ---
export const receiptsApi = {
  upload: (form: FormData) =>
    upload<ReceiptUpload>('/receipts', form),
  confirm: (
    id: number,
    lines: ReceiptLineDraft[],
    profileIds: number[],
    receiptTotal: number | null,
    receiptDate: string | null,
  ) =>
    post<ReceiptResult>(
      `/receipts/${id}/confirm`,
      {
        lines: lines.map((l) => ({ read_name: l.read_name, price: l.price, product_id: l.product_id })),
        profile_ids: profileIds,
        receipt_total: receiptTotal,
        receipt_date: receiptDate,
      },
      { long: true },
    ),
  get: (id: number) => get<ReceiptResult>(`/receipts/${id}`),
  list: (page = 1, month?: string) =>
    get<Page<ReceiptListItem> & { latest_month?: string | null }>('/receipts', {
      params: { page_size: 50, page, month },
    }),
  remove: (id: number) => del<{ message: string }>(`/receipts/${id}`),
  monthly: (month?: string) =>
    get<MonthlySummary>('/receipts/monthly-summary', { params: month ? { month } : {} }),
};

// --- Yemek fotoğrafı (FR-4.6) ---
export const mealsApi = {
  analyze: (form: FormData) =>
    upload<MealAnalysis>('/meals/analyze', form),
  evaluate: (id: number, ingredients: string[], profileIds: number[]) =>
    post<EvaluateResponse>(`/meals/${id}/evaluate`, { ingredients, profile_ids: profileIds }),
};

// --- Sohbet (FR-4.7) ---
export const chatApi = {
  history: () => get<{ items: ChatMessage[] }>('/chat'),
  send: (message: string, profileIds: number[], productId?: number, useAI = false) =>
    post<{ user_message: ChatMessage; reply: ChatMessage; medical_disclaimer: string }>(
      '/chat',
      { message, profile_ids: profileIds, product_id: productId ?? null, ...(useAI ? { use_ai: true } : {}) },
      { long: true },
    ),
  clear: () => del<{ message: string }>('/chat'),
};

// --- Haftalık plan ve alışveriş listesi (FR-4.8) ---
export const plansApi = {
  latest: () => get<Plan | null>('/plans/latest'),
  create: (profileIds: number[], confirmWithoutHealth: boolean) =>
    post<Plan>(
      '/plans',
      { profile_ids: profileIds, confirm_without_health: confirmWithoutHealth },
      { long: true },
    ),
  regenerate: (mealId: number) => post<Plan>(`/plans/meals/${mealId}/regenerate`, {}, { long: true }),
  shoppingList: () => get<{ items: ShoppingItem[] }>('/plans/shopping-list'),
  addItem: (name: string) => post<ShoppingItem>('/plans/shopping-list', { name }),
  toggleItem: (id: number, checked: boolean) =>
    patch<ShoppingItem>(`/plans/shopping-list/${id}`, { checked }),
  removeItem: (id: number) => del<{ message: string }>(`/plans/shopping-list/${id}`),
};

// --- Bakanlık duyuruları (FR-4.10) ---
export interface AnnouncementQuery {
  q?: string;
  mine?: boolean;
  date_from?: string;
  date_to?: string;
  product_group?: string;
  province?: string;
  page?: number;
}

export const announcementsApi = {
  list: (query: AnnouncementQuery) => get<AnnouncementPage>('/announcements', { params: query }),
  get: (id: number) => get<Announcement>(`/announcements/${id}`),
  brandMatches: (brand: string) =>
    get<{ count: number; note: string | null }>('/announcements/brand-matches', { params: { brand } }),
};
