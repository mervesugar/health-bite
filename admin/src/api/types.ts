// admin/src/api/types.ts — backend /api/v1/admin yanıt tipleri (NFR-5.3.6: sağlık/fiş alanı yok)
export type Role = 'KULLANICI' | 'SISTEM_YONETICISI';

export interface UserOut {
  id: number;
  email: string;
  role: Role;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  refresh_expires_in: number;
  user: UserOut;
}

export interface Page<T> {
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
  items: T[];
}

export interface Allergen {
  key: string;
  name: string;
}

export type VerificationStatus = 'DOGRULANMAMIS' | 'DOGRULANMIS' | 'REDDEDILMIS';

export interface AdminProduct {
  id: number;
  barcode: string | null;
  name: string;
  brand: string | null;
  ingredients_text: string | null;
  allergens_confirmed?: boolean;
  allergens: Allergen[];
  traces: Allergen[];
  category: string | null;
  nutri_score: string | null;
  source: string;
  source_note: string | null;
  verification_status: VerificationStatus;
  unverified_label: string | null;
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProductInput {
  barcode: string | null;
  name: string;
  brand: string | null;
  ingredients_text: string | null;
  allergens_confirmed?: boolean;
  allergens: string[];
  traces: string[];
  category: string | null;
  nutri_score: string | null;
}

export type RuleKind = 'ALERJI' | 'KRONIK_HASTALIK' | 'ILAC';
export type ResultLevel = 'UYGUN' | 'DIKKAT' | 'UYGUN_DEGIL';
export type RuleStatus = 'ONAY_BEKLIYOR' | 'AKTIF' | 'PASIF';

export interface Rule {
  current?: Rule;
  id: number;
  rule_key: string;
  kind: RuleKind;
  condition: string;
  matched_ingredient: string;
  result_level: ResultLevel;
  description: string;
  source: string;
  version: number;
  status: RuleStatus;
  active: boolean;
  created_by: number | null;
  approved_by: number | null;
  approved_at: string | null;
  created_at: string;
  created_by_me: boolean;
}

export interface RuleInput {
  kind: RuleKind;
  condition: string;
  matched_ingredient: string;
  result_level: ResultLevel;
  description: string;
  source: string;
}

export interface ImportRecord {
  id: number;
  row_count: number;
  file_name: string | null;
  imported_at: string;
}

export interface ImportResult extends ImportRecord {
  message: string;
}

export interface AuditEntry {
  id: number;
  actor_id: number | null;
  actor_email: string | null;
  action: string;
  object_type: string;
  object_id: number | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface SystemStatus {
  db_size_bytes: number | null;
  db_size_limit_bytes: number;
  db_size_warning: boolean;
  message: string | null;
}
