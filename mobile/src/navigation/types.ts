// mobile/src/navigation/types.ts — UI-3.1.1, UI-3.1.3
import type { NavigatorScreenParams } from '@react-navigation/native';

import type { MealAnalysis, PlanMeal, ReceiptUpload } from '../api/types';

export type TabParamList = {
  Home: undefined;
  Scan: { mode?: 'barcode' | 'receipt' | 'meal' } | undefined;
  Plan: undefined;
  Announcements: undefined;
  Profile: undefined;
};

export type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
  ForgotPassword: undefined;
};

export type MainStackParamList = {
  ProfileSetup: undefined;
  Tabs: NavigatorScreenParams<TabParamList>;
  ProductResult: { productId?: number; barcode?: string };
  AddProduct: { barcode?: string };
  ScanHistory: undefined;
  Consent: undefined;
  AddMember: undefined;
  EditProfile: { profileId: number };
  HealthEdit: { profileId: number };
  Templates: { profileId: number };
  Privacy: undefined;
  ReceiptReview: { upload: ReceiptUpload };
  ReceiptResult: { receiptId: number };
  Receipts: undefined;
  MealResult: { analysis: MealAnalysis };
  Chat: { productId?: number; productName?: string } | undefined;
  RecipeDetail: { meal: PlanMeal };
  ShoppingList: undefined;
  AnnouncementDetail: { id: number };
  ComponentGallery: undefined;
};
