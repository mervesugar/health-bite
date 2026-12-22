// mobile/src/api/types.ts — backend /api/v1 yanıt tipleri (SI-3.3.2)
import type { ResultLevel } from '../theme/tokens';

export interface Page<T> {
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
  items: T[];
}

export interface User {
  id: number;
  email: string;
  role: 'KULLANICI' | 'SISTEM_YONETICISI';
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  refresh_expires_in: number;
  user: User;
}

export interface Profile {
  measured_at?: string;
  updated_at?: string;
  id: number;
  name: string;
  birth_date: string;
  age: number;
  relation: string | null;
  height_cm: number;
  weight_kg: number;
  bmi: number;
  is_owner: boolean;
  declaration_given: boolean;
  guardian_declaration_given: boolean;
}

export interface ProfileInput {
  name: string;
  birth_date: string;
  relation?: string | null;
  height_cm: number;
  weight_kg: number;
  is_owner: boolean;
  declaration_given?: boolean;
  guardian_declaration_given?: boolean;
}

export interface WeightEntry {
  id: number;
  profile_id: number;
  recorded_at: string;
  weight_kg: number;
  bmi: number;
}

export interface ConsentStatus {
  active: boolean;
  text_version: string | null;
  given_at: string | null;
  withdrawn_at: string | null;
  current_version: string;
  consent_text_summary: string;
}

export type HealthKind = 'ALERJI' | 'KRONIK_HASTALIK' | 'ILAC';

export interface HealthRecord {
  id: number;
  profile_id: number;
  kind: HealthKind;
  value: string;
  source: 'SABLON' | 'ELLE';
  has_rule: boolean;
  notice: string | null;
  created_at: string;
}

export interface HealthOptions {
  allergens: { key: string; name: string }[];
  chronic_diseases: string[];
  active_ingredients: string[];
}

export interface HealthTemplate {
  key: string;
  name: string;
  description: string;
  records: { kind: HealthKind; value: string; source: 'SABLON' }[];
}

export interface Allergen {
  key: string;
  name: string;
}

export interface Product {
  id: number;
  barcode: string | null;
  name: string;
  brand: string | null;
  ingredients_text: string | null;
  allergens_confirmed?: boolean;
  allergens: Allergen[];
  traces: Allergen[];
  category: string | null;
  nutrition?: {
    unit?: 'ml' | 'g';
    quantity?: number;
    serving_size?: number;
    values: Record<string, number>;
  } | null;
  nutri_score: string | null;
  source: 'OFF' | 'KULLANICI' | 'YONETICI';
  source_note: string | null;
  verification_status: 'DOGRULANMAMIS' | 'DOGRULANMIS' | 'REDDEDILMIS';
  unverified_label: string | null;
}

export interface Reason {
  ingredient: string;
  rule_kind: HealthKind;
  rule_kind_label: string;
  rule_key: string;
  description: string;
  source: string;
  version: number;
  level: ResultLevel;
  trace_only: boolean;
  pharmacist_advice: string | null;
}

export interface ProfileResult {
  profile_id: number;
  profile_name: string;
  result: ResultLevel | null;
  result_label: string | null;
  needs_health_info: boolean;
  message: string | null;
  reasons: Reason[];
  missing_info: string[];
  notes: string[];
}

export interface EvaluateResponse {
  announcement?: {count: number; note: string | null};
  scan_id: string;
  subject_name: string | null;
  product: Product | null;
  overall: ResultLevel | null;
  overall_label: string | null;
  results: ProfileResult[];
  medical_disclaimer: string;
}

export interface AlternativesResponse {
  items: Product[];
  message: string | null;
  medical_disclaimer: string;
}

export interface ScanItem {
  scan_id: string;
  product_id: number | null;
  product_name: string | null;
  result: ResultLevel;
  result_label: string | null;
  scanned_at: string;
  profiles: { profile_id: number; profile_name: string; result: ResultLevel }[];
}

export interface ReceiptLineDraft {
  product_id?: number;
  id?: number;
  read_name: string;
  price: number | null;
  confidence?: number;
  low_confidence?: boolean;
}

export interface ReceiptUpload {
  id: number;
  receipt_date: string | null;
  receipt_total: number | null;
  ocr_fallback: boolean;
  lines: ReceiptLineDraft[];
  notice: string | null;
}

export interface ReceiptResultLine {
  id: number;
  read_name: string;
  price: number | null;
  product_id: number | null;
  product_name: string | null;
  matched: boolean;
  result: ResultLevel | null;
  reason_summary: string | null;
  profiles: { profile_id: number; profile_name: string; result: ResultLevel | null }[];
}

export interface ReceiptResult {
  id: number;
  receipt_date: string | null;
  receipt_total: number | null;
  line_total: number;
  total_difference: number | null;
  unsuitable_spend: number;
  counts: Record<'UYGUN' | 'DIKKAT' | 'UYGUN_DEGIL' | 'ESLESMEDI' | 'DEGERLENDIRILEMEDI', number>;
  groups: Record<
    'UYGUN' | 'DIKKAT' | 'UYGUN_DEGIL' | 'ESLESMEDI' | 'DEGERLENDIRILEMEDI',
    ReceiptResultLine[]
  >;
  worst_profile_names: string[];
  medical_disclaimer: string;
}

export interface ReceiptListItem {
  id: number;
  receipt_date: string | null;
  receipt_total: number | null;
  unsuitable_count: number;
  uploaded_at: string;
}

export interface MonthlySummary {
  month: string;
  receipt_count: number;
  total_spend: number;
  unsuitable_spend: number;
}

export interface MealAnalysis {
  id: number;
  dish_name: string | null;
  ingredients: string[];
  unrecognized: boolean;
  estimate_note: string;
  message: string | null;
}

export interface ChatMessage {
  origin?: string | null;
  id: number;
  role: 'KULLANICI' | 'ASISTAN';
  content: string;
  sources: string[];
  no_source: boolean;
  refused: boolean;
  created_at: string;
}

export interface PlanMeal {
  id: number;
  slot: 'KAHVALTI' | 'OGLE' | 'AKSAM';
  recipe_name: string | null;
  ingredients: string[];
  steps: string[];
  result: ResultLevel | null;
  not_found: boolean;
  profiles: { profile_id: number; profile_name: string; result: ResultLevel | null }[];
}

export interface PlanDay {
  day_index: number;
  date: string;
  meals: PlanMeal[];
}

export interface Plan {
  id: number;
  created_at: string;
  profile_ids: number[];
  no_receipt_data: boolean;
  draft_note: string;
  medical_disclaimer: string;
  days: PlanDay[];
}

export interface ShoppingItem {
  id: number;
  name: string;
  checked: boolean;
}

export interface Announcement {
  id: number;
  announced_at: string;
  company: string;
  brand: string;
  product_name: string;
  nonconformity: string;
  nonconformity_type: string;
  batch_no: string | null;
  province: string | null;
  district: string | null;
  product_group: string | null;
  matched_brand: boolean;
  source_url: string;
  imported_at: string;
}

export interface AnnouncementPage extends Page<Announcement> {
  is_demo?: boolean;
  last_import_at: string | null;
  source_url: string;
  source_name: string;
}
