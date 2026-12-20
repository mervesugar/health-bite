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
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const list = usePaged<AuditEntry>('/admin/audit-logs', {
    object_type: objectType,
    action,
    date_from: from,
    date_to: to,
  });

  return (
    <section>
      <header className="page__header">
        <h1>{t('menu.audit')}</h1>
      </header>
      <div className="toolbar">
        <select
          aria-label={t('audit.object_filter')}
          value={objectType}
          onChange={(e) => setObjectType(e.target.value)}
        >
          <option value="">{t('common.all')}</option>
          {['URUN', 'KURAL', 'DUYURU_LISTESI'].map((o) => (
            <option key={o} value={o}>
              {t(`audit.object.${o}`)}
            </option>
          ))}
        </select>
        <select
          aria-label={t('audit.action_label')}
          value={action}
          onChange={(e) => setAction(e.target.value)}
        >
          <option value="">{t('audit.allActions')}</option>
          {['EKLEME', 'DUZELTME', 'RET', 'ONAY', 'ICE_AKTARMA'].map((k) => (
            <option key={k} value={k}>
              {t('audit.action.' + k)}
            </option>
          ))}
        </select>
        <label>
          {t('audit.from')}{' '}
          <input type="date" max={to || undefined} value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          {t('audit.to')}{' '}
          <input type="date" min={from || undefined} value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <button
          className="btn btn--ghost"
          onClick={() => {
            setAction('');
            setFrom('');
            setTo('');
            setObjectType('');
          }}
        >
          {t('common.reset')}
        </button>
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
              <td>
                {t(`audit.object.${e.object_type}`)}
                {e.object_id ? ` #${e.object_id}` : ''}
              </td>
              <td className="cell--wrap">{summary(e.details)}</td>
            </tr>
          ))}
          {list.data && list.data.items.length === 0 ? (
            <tr>
              <td colSpan={5} className="muted">
                {t('common.empty')}
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
      {list.data ? (
        <Pagination
          page={list.page}
          totalPages={list.data.total_pages}
          total={list.data.total}
          onChange={list.setPage}
        />
      ) : null}
    </section>
  );
}
