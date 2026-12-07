// admin/src/pages/AuditLogPage.tsx — FR-4.11.12
/** Ürün, kural ve duyuru işlemleri; işlemi yapan hesap ve zaman damgasıyla, yeniden eskiye. */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { AuditEntry } from '../api/types';
import { ErrorBanner } from '../components/ErrorBanner';
import { Pagination } from '../components/Pagination';
import { formatDateTime } from '../utils/format';
import { usePaged } from '../utils/usePaged';

function summary(details: Record<string, unknown>): string {
  return Object.entries(details)
    .map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(', ') : String(value)}`)
    .join(' · ');
}

export function AuditLogPage() {
  const { t } = useTranslation();
  const [objectType, setObjectType] = useState('');
  const list = usePaged<AuditEntry>('/admin/audit-logs', { object_type: objectType });

  return (
    <section>
      <header className="page__header">
        <h1>{t('menu.audit')}</h1>
      </header>
      <div className="toolbar">
        <select aria-label={t('audit.object_filter')} value={objectType}
          onChange={(e) => setObjectType(e.target.value)}>
          <option value="">{t('common.all')}</option>
          {['URUN', 'KURAL', 'DUYURU_LISTESI'].map((o) => (
            <option key={o} value={o}>{t(`audit.object.${o}`)}</option>
          ))}
        </select>
      </div>
      <ErrorBanner message={list.error} onRetry={() => void list.reload()} />
      <table className="table">
        <thead>
          <tr>
            <th>{t('audit.time')}</th>
            <th>{t('audit.actor')}</th>
            <th>{t('audit.action_label')}</th>
            <th>{t('audit.object_label')}</th>
            <th>{t('audit.details')}</th>
          </tr>
        </thead>
        <tbody>
          {list.data?.items.map((e) => (
            <tr key={e.id}>
              <td>{formatDateTime(e.created_at)}</td>
              <td>{e.actor_email ?? t('audit.deleted_actor')}</td>
              <td>{t(`audit.action.${e.action}`)}</td>
              <td>{t(`audit.object.${e.object_type}`)}{e.object_id ? ` #${e.object_id}` : ''}</td>
              <td className="cell--wrap">{summary(e.details)}</td>
            </tr>
          ))}
          {list.data && list.data.items.length === 0 ? (
            <tr><td colSpan={5} className="muted">{t('common.empty')}</td></tr>
          ) : null}
        </tbody>
      </table>
      {list.data ? (
        <Pagination page={list.page} totalPages={list.data.total_pages} total={list.data.total}
          onChange={list.setPage} />
      ) : null}
    </section>
  );
}
