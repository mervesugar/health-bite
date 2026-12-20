// admin/src/pages/AnnouncementsPage.tsx — FR-4.11.11, FR-4.10.1
/**
 * Bakanlık "Taklit veya Tağşiş Yapılan Gıdalar" CSV'sinin içe aktarımı. Zorunlu sütun eksikse
 * sunucu sütun adını içeren hata döndürür ve önceki liste korunur.
 */
import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import type { ImportRecord, ImportResult } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { ErrorBanner } from '../components/ErrorBanner';
import { Field } from '../components/Field';
import { Pagination } from '../components/Pagination';
import { NO_ERRORS, toFormErrors } from '../utils/fieldErrors';
import type { FormErrors } from '../utils/fieldErrors';
import { formatDateTime } from '../utils/format';
import { usePaged } from '../utils/usePaged';

export function AnnouncementsPage() {
  const { t } = useTranslation();
  const { api } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const imports = usePaged<ImportRecord>('/admin/announcements/imports', {});

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setNotice(null);
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setErrors({ fields: { file: t('announcements.file_required') }, general: null });
      return;
    }
    const form = new FormData();
    form.append('file', file);
    setBusy(true);
    try {
      const result = await api.upload<ImportResult>('/admin/announcements/import', form);
      setErrors(NO_ERRORS);
      setNotice(result.message);
      if (fileRef.current) {
        fileRef.current.value = '';
      }
      await imports.reload();
    } catch (err) {
      const issue = toFormErrors(err);
      setErrors({
        ...issue,
        general:
          issue.general ??
          (Object.entries(issue.fields)
            .filter(([field]) => field !== 'file')
            .map(([, message]) => message)
            .join(' ') ||
            null),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <header className="page__header">
        <h1>{t('menu.announcements')}</h1>
        <p className="muted">{t('announcements.subtitle')}</p>
      </header>
      <form className="card form" onSubmit={onSubmit} noValidate>
        <ErrorBanner tone="success" message={notice} />
        <ErrorBanner message={errors.general} />
        <a
          download="health-bite.csv"
          href={
            'data:text/csv;charset=utf-8,' +
            encodeURIComponent(
              '\uFEFFduyuru_tarihi,firma_adi,marka,urun_adi,uygunsuzluk,uygunsuzluk_turu,parti_no,il,ilce,urun_grubu,kaynak_baglantisi\r\n',
            )
          }
        >
          {t('announcements.template')}
        </a>
        <Field
          id="file"
          label={t('announcements.file')}
          error={errors.fields.file}
          hint={t('announcements.columns')}
        >
          <input
            id="file"
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            aria-invalid={Boolean(errors.fields.file)}
          />
        </Field>
        <p className="muted small">{t('announcements.replace_note')}</p>
        <div className="form__actions">
          <button type="submit" className="btn btn--primary" disabled={busy}>
            {busy ? t('common.loading') : t('announcements.import')}
          </button>
        </div>
      </form>
      <h2>{t('announcements.history')}</h2>
      <ErrorBanner message={imports.error} onRetry={() => void imports.reload()} />
      <table className="table">
        <thead>
          <tr>
            <th>{t('announcements.imported_at')}</th>
            <th>{t('announcements.file_name')}</th>
            <th>{t('announcements.row_count')}</th>
          </tr>
        </thead>
        <tbody>
          {imports.data?.items.map((r) => (
            <tr key={r.id}>
              <td>{formatDateTime(r.imported_at)}</td>
              <td>{r.file_name}</td>
              <td>{r.row_count.toLocaleString('tr-TR')}</td>
            </tr>
          ))}
          {imports.data && imports.data.items.length === 0 ? (
            <tr>
              <td colSpan={3} className="muted">
                {t('common.empty')}
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
      {imports.data ? (
        <Pagination
          page={imports.page}
          totalPages={imports.data.total_pages}
          total={imports.data.total}
          onChange={imports.setPage}
        />
      ) : null}
    </section>
  );
}
