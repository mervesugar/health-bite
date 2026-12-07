// mobile/src/utils/errors.ts — FR-4.13.1, FR-4.13.5, CI-3.4.6
/** API hatasını kullanıcıya gösterilecek Türkçe mesaja çevirir (sunucu mesajı tr.json'dan gelir). */
import { ApiError, NetworkError } from '../api/client';
import { t } from '../i18n';

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message || t('errors.generic');
  }
  if (error instanceof NetworkError) {
    return t(error.timeout ? 'errors.timeout' : 'errors.network');
  }
  return t('errors.generic');
}

/** Alan hatası: sunucunun işaretlediği alan bu alansa mesajı döner (FR-4.13.1). */
export function fieldError(error: unknown, field: string): string | null {
  if (error instanceof ApiError && error.field === field) {
    return error.message;
  }
  return null;
}
