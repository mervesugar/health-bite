// admin/src/components/StatusBadge.tsx — UI-3.1.5, UI-3.1.16 (renk + metin birlikte)
import { useTranslation } from 'react-i18next';

const TONE: Record<string, string> = {
  DOGRULANMIS: 'success',
  AKTIF: 'success',
  UYGUN: 'success',
  DOGRULANMAMIS: 'warning',
  ONAY_BEKLIYOR: 'warning',
  DIKKAT: 'warning',
  REDDEDILMIS: 'danger',
  UYGUN_DEGIL: 'danger',
  PASIF: 'muted',
};

export function StatusBadge({ value }: { value: string }) {
  const { t } = useTranslation();
  return <span className={`badge badge--${TONE[value] ?? 'muted'}`}>{t(`status.${value}`)}</span>;
}
