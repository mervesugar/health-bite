// admin/src/pages/ApprovalQueuePage.tsx — FR-4.11.4, FR-4.11.5, FR-4.11.6
/** Kullanıcı ürünleri eskiden yeniye; onayla veya gerekçeyle reddet (gerekçe zorunlu). */
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import type { AdminProduct } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { ErrorBanner } from '../components/ErrorBanner';
import { Field } from '../components/Field';
import { Pagination } from '../components/Pagination';
import { NO_ERRORS, toFormErrors } from '../utils/fieldErrors';
import type { FormErrors } from '../utils/fieldErrors';
import { formatDateTime } from '../utils/format';
import { usePaged } from '../utils/usePaged';

export function ApprovalQueuePage() {
  const { t } = useTranslation();
  const { api } = useAuth();
  const list = usePaged<AdminProduct>('/admin/approval-queue', {});
  const [rejecting, setRejecting] = useState<AdminProduct | null>(null);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  async function approve(product: AdminProduct) {
    setBusyId(product.id);
    setErrors(NO_ERRORS);
    try {
      await api.post<AdminProduct>(`/admin/products/${product.id}/approve`);
      setNotice(t('approval.approved', { name: product.name }));
      await list.reload();
    } catch (err) {
      setErrors(toFormErrors(err));
    } finally {
      setBusyId(null);
    }
  }

  async function reject(event: FormEvent) {
    event.preventDefault();
    if (!rejecting) {
      return;
    }
    if (reason.trim().length < 3) {
      setErrors({ fields: { reason: t('approval.reason_required') }, general: null });
      return;
    }
    setBusyId(rejecting.id);
    try {
      await api.post<AdminProduct>(`/admin/products/${rejecting.id}/reject`, { reason: reason.trim() });
      setNotice(t('approval.rejected', { name: rejecting.name }));
      setRejecting(null);
      setReason('');
      setErrors(NO_ERRORS);
      await list.reload();
    } catch (err) {
      setErrors(toFormErrors(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section>
      <header className="page__header">
        <h1>{t('menu.approval')}</h1>
        <p className="muted">{t('approval.subtitle')}</p>
      </header>
      <ErrorBanner tone="success" message={notice} />
      <ErrorBanner message={list.error ?? errors.general} onRetry={() => void list.reload()} />
      {rejecting ? (
        <form className="card form" onSubmit={reject} noValidate>
          <h2>{t('approval.reject_title', { name: rejecting.name })}</h2>
          <Field id="reason" label={t('approval.reason')} error={errors.fields.reason}>
            <textarea
              id="reason"
              rows={3}
              value={reason}
              aria-invalid={Boolean(errors.fields.reason)}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          <div className="form__actions">
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                setRejecting(null);
                setErrors(NO_ERRORS);
              }}
            >
              {t('common.cancel')}
            </button>
            <button type="submit" className="btn btn--danger" disabled={busyId !== null}>
              {t('approval.reject')}
            </button>
          </div>
        </form>
      ) : null}
      <table className="table">
        <thead>
          <tr>
            <th>{t('common.added_at')}</th>
            <th>{t('products.name')}</th>
            <th>{t('products.brand')}</th>
            <th>{t('products.barcode')}</th>
            <th>{t('products.ingredients')}</th>
            <th>{t('products.allergens')}</th>
            <th aria-label={t('common.actions')} />
          </tr>
        </thead>
        <tbody>
          {list.data?.items.map((p) => (
            <tr key={p.id}>
              <td>{formatDateTime(p.created_at)}</td>
              <td>{p.name}</td>
              <td>{p.brand}</td>
              <td>{p.barcode}</td>
              <td className="cell--wrap">
                {(p.ingredients_text?.length ?? 0) > 110 ? (
                  <details>
                    <summary>{p.ingredients_text?.slice(0, 85)}…</summary>
                    {p.ingredients_text}
                  </details>
                ) : (
                  p.ingredients_text
                )}
              </td>
              <td>{p.allergens.map((a) => a.name).join(', ')}</td>
              <td className="cell--actions">
                <button
                  type="button"
                  className="btn btn--primary"
                  disabled={busyId === p.id}
                  onClick={() => void approve(p)}
                >
                  {t('approval.approve')}
                </button>
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => {
                    setRejecting(p);
                    setReason('');
                    setErrors(NO_ERRORS);
                  }}
                >
                  {t('approval.reject')}
                </button>
              </td>
            </tr>
          ))}
          {list.data && list.data.items.length === 0 ? (
            <tr>
              <td colSpan={7} className="muted">
                {t('approval.empty')}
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
