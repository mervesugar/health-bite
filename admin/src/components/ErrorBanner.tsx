// admin/src/components/ErrorBanner.tsx — UI-3.1.11, FR-4.13.11
/** Alana bağlanamayan hatalar için bant; isteğe bağlı "Yeniden dene". */
import { useTranslation } from 'react-i18next';

interface Props {
  message: string | null;
  onRetry?: () => void;
  tone?: 'error' | 'success' | 'warning';
}

export function ErrorBanner({ message, onRetry, tone = 'error' }: Props) {
  const { t } = useTranslation();
  if (!message) {
    return null;
  }
  return (
    <div className={`banner banner--${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <span>{message}</span>
      {onRetry ? (
        <button type="button" className="btn btn--ghost" onClick={onRetry}>
          {t('common.retry')}
        </button>
      ) : null}
    </div>
  );
}
