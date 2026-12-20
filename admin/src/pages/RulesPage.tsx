// admin/src/pages/RulesPage.tsx — FR-4.11.7, FR-4.11.9, FR-4.11.10
/**
 * Kural listesi ve onay. Kuralı yazan yönetici kendi kuralını onaylayamaz (FR-4.11.9):
 * düğme devre dışıdır ve gerekçesi yanında yazar; sunucu da 403 SELF_APPROVAL_FORBIDDEN döner.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { Rule } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { ErrorBanner } from '../components/ErrorBanner';
import { Pagination } from '../components/Pagination';
import { StatusBadge } from '../components/StatusBadge';
import { toFormErrors } from '../utils/fieldErrors';
import { formatDateTime } from '../utils/format';
import { usePaged } from '../utils/usePaged';
import { RuleForm } from './RuleForm';

type Editing = { rule: Rule | null } | null;

export function RulesPage() {
  const { t } = useTranslation();
  const { api } = useAuth();
  const [status, setStatus] = useState('');
  const [kind, setKind] = useState('');
  const [editing, setEditing] = useState<Editing>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const list = usePaged<Rule>('/admin/rules', { status, kind });

  async function approve(rule: Rule) {
    setError(null);
    try {
      await api.post<Rule>(`/admin/rules/${rule.id}/approve`);
      setNotice(t('rules.approved', { key: rule.rule_key, version: rule.version }));
      await list.reload();
    } catch (err) {
      setError(toFormErrors(err).general ?? t('errors.generic'));
    }
  }

  if (editing) {
    return (
      <section>
        <RuleForm
          rule={editing.rule}
          onCancel={() => setEditing(null)}
          onSaved={(rule) => {
            setEditing(null);
            setNotice(t('rules.saved', { key: rule.rule_key, version: rule.version }));
            void list.reload();
          }}
        />
      </section>
    );
  }

  return (
    <section>
      <header className="page__header">
        <h1>{t('menu.rules')}</h1>
        <button type="button" className="btn btn--primary" onClick={() => setEditing({ rule: null })}>
          {t('rules.new')}
        </button>
      </header>
      <ErrorBanner tone="success" message={notice} />
      <ErrorBanner message={error ?? list.error} />
      <div className="toolbar">
        <select
          aria-label={t('rules.status_filter')}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">{t('common.all')}</option>
          {['ONAY_BEKLIYOR', 'AKTIF', 'PASIF'].map((s) => (
            <option key={s} value={s}>
              {t(`status.${s}`)}
            </option>
          ))}
        </select>
        <select aria-label={t('rules.kind_filter')} value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">{t('common.all')}</option>
          {['ALERJI', 'KRONIK_HASTALIK', 'ILAC'].map((k) => (
            <option key={k} value={k}>
              {t(`kind.${k}`)}
            </option>
          ))}
        </select>
      </div>
      <table className="table">
        <thead>
          <tr>
            <th>{t('rules.key')}</th>
            <th>{t('rules.version')}</th>
            <th>{t('rules.kind')}</th>
            <th>{t('rules.condition')}</th>
            <th>{t('rules.result_level')}</th>
            <th>{t('common.status')}</th>
            <th>{t('rules.source')}</th>
            <th>{t('common.added_at')}</th>
            <th aria-label={t('common.actions')} />
          </tr>
        </thead>
        <tbody>
          {list.data?.items.map((r) => (
            <tr key={r.id}>
              <td>{r.rule_key}</td>
              <td>{r.version}</td>
              <td>{t(`kind.${r.kind}`)}</td>
              <td className="cell--wrap">
                {r.condition}
                {r.status === 'ONAY_BEKLIYOR' && (
                  <div>
                    {r.current && <strong>{t('rules.changes', { version: r.current.version })}</strong>}
                    {(
                      [
                        'kind',
                        'condition',
                        'matched_ingredient',
                        'result_level',
                        'description',
                        'source',
                      ] as const
                    )
                      .filter((key) => r.current?.[key] !== r[key])
                      .map((key) => {
                        const display = (v: Rule) =>
                          key === 'kind' ? (
                            t(`kind.${v.kind}`)
                          ) : key === 'result_level' ? (
                            <StatusBadge value={v.result_level} />
                          ) : (
                            v[key]
                          );
                        return (
                          <p key={key}>
                            <b>{t(`rules.${key}`)}</b>
                            <br />
                            {r.current && (
                              <>
                                <del>{display(r.current)}</del> →{' '}
                              </>
                            )}
                            {display(r)}
                          </p>
                        );
                      })}
                  </div>
                )}
              </td>
              <td>
                <StatusBadge value={r.result_level} />
              </td>
              <td>
                <StatusBadge value={r.status} />
              </td>
              <td className="cell--wrap">{r.source}</td>
              <td>{formatDateTime(r.created_at)}</td>
              <td className="cell--actions">
                {r.status === 'ONAY_BEKLIYOR' ? (
                  <>
                    <button
                      type="button"
                      className="btn btn--primary"
                      disabled={r.created_by_me}
                      aria-describedby={r.created_by_me ? `self-${r.id}` : undefined}
                      onClick={() => void approve(r)}
                    >
                      {t('rules.approve')}
                    </button>
                    {r.created_by_me ? (
                      <span id={`self-${r.id}`} className="muted small">
                        {t('rules.self_approval')}
                      </span>
                    ) : null}
                  </>
                ) : null}
                {r.status === 'AKTIF' ? (
                  <button type="button" className="btn btn--ghost" onClick={() => setEditing({ rule: r })}>
                    {t('rules.new_version')}
                  </button>
                ) : null}
              </td>
            </tr>
          ))}
          {list.data && list.data.items.length === 0 ? (
            <tr>
              <td colSpan={9} className="muted">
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
