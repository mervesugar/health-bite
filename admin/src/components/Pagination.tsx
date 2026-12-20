// admin/src/components/Pagination.tsx — NFR-5.1.5 (sayfa başına en çok 50 kayıt)
import { useTranslation } from 'react-i18next';

interface Props {
  page: number;
  totalPages: number;
  total: number;
  onChange(page: number): void;
}

export const PAGE_SIZE = 50;

export function Pagination({ page, totalPages, total, onChange }: Props) {
  const { t } = useTranslation();
  if (!total && page === 1) return null;
  return (
    <nav className="pagination" aria-label={t('common.pagination')}>
      <span className="muted">{t('common.total', { count: total })}</span>
      <button
        type="button"
        className="btn btn--ghost"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        {t('common.prev')}
      </button>
      <span>{t('common.page_of', { page: totalPages === 0 ? 0 : page, total: totalPages })}</span>
      <button
        type="button"
        className="btn btn--ghost"
        disabled={page >= totalPages}
        onClick={() => onChange(page + 1)}
      >
        {t('common.next')}
      </button>
    </nav>
  );
}
