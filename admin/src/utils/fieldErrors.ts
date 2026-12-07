// admin/src/utils/fieldErrors.ts — FR-4.13.1 (alan altı hata gösterimi)
import { ApiError } from '../api/client';
import { t } from '../i18n';

export interface FormErrors {
  fields: Record<string, string>;
  general: string | null;
}

export const NO_ERRORS: FormErrors = { fields: {}, general: null };

/** API hatasını alan adına bağlar; alan yoksa genel bant mesajı olur. */
export function toFormErrors(err: unknown): FormErrors {
  if (err instanceof ApiError) {
    if (err.field) {
      const key = err.field.split('.')[0];
      return { fields: { [key]: err.message }, general: null };
    }
    return { fields: {}, general: err.message };
  }
  return { fields: {}, general: t('errors.generic') };
}
