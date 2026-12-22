// mobile/src/navigation/types.ts — UI-3.1.1, UI-3.1.3
import type { NavigatorScreenParams } from '@react-navigation/native';

import type { MealAnalysis, PlanMeal, ReceiptUpload } from '../api/types';

export type TabParamList = {
  Home: undefined;
  Scan: { manualCode?: string; mode?: 'barcode' | 'receipt' | 'meal' } | undefined;
  Plan: undefined;
  Announcements: undefined;
  Profile: undefined;
};

export type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
  ForgotPassword: undefined;
  Reset: undefined;
};

export type MainStackParamList = {
  ProfileSetup: undefined;
  Tabs: NavigatorScreenParams<TabParamList>;
  Activity: undefined;
  Library: { productId?: number } | undefined;
  Submissions: undefined;
  LabelCheck: { name: string; barcode?: string };
  ProductResult: { productId?: number; barcode?: string };
  AddProduct: { barcode?: string; draft?: string };
  ScanHistory: undefined;
  Consent: undefined;
  AddMember: undefined;
  EditProfile: { profileId: number };
  HealthEdit: { profileId: number; section?: 'ALERJI' | 'ILAC' | 'KRONIK_HASTALIK' };
  Templates: { profileId: number };
  Privacy: undefined;
  Settings: undefined;
  Profiles: undefined;
  ForgotPassword: undefined;
  Reset: undefined;
  ReceiptReview: { upload: ReceiptUpload };
  ReceiptResult: { receiptId: number };
  Receipts: undefined;
  MealResult: { analysis: MealAnalysis; uri?: string };
  Chat: { productId?: number; productName?: string } | undefined;
  RecipeDetail: { meal: PlanMeal };
  ShoppingList: undefined;
  AnnouncementDetail: { id: number; sample?: import('../api/types').Announcement };
  ComponentGallery: undefined;
};
