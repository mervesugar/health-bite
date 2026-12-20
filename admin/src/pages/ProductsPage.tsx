// admin/src/pages/ProductsPage.tsx — FR-4.11.2, FR-4.11.3, NFR-5.1.5
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { AdminProduct } from '../api/types';
import { ErrorBanner } from '../components/ErrorBanner';
import { Pagination } from '../components/Pagination';
import { StatusBadge } from '../components/StatusBadge';
import { formatDateTime } from '../utils/format';
import { usePaged } from '../utils/usePaged';
import { ProductForm } from './ProductForm';

type Editing = { product: AdminProduct | null } | null;

export function ProductsPage() {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState<Editing>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const list = usePaged<AdminProduct>('/admin/products', { q: search, status });

  if (editing) {
    return (
      <section>
        <ProductForm
          key={editing.product?.id ?? 'new'}
          product={editing.product}
          onCancel={() => setEditing(null)}
          onOpenExisting={(product) => setEditing({ product })}
          onSaved={(product) => {
            setEditing(null);
            setNotice(t('products.saved', { name: product.name }));
            void list.reload();
          }}
        />
      </section>
    );
  }

  return (
    <section>
      <header className="page__header">
        <h1>{t('menu.products')}</h1>
        <button type="button" className="btn btn--primary" onClick={() => setEditing({ product: null })}>
          {t('products.new')}
        </button>
      </header>
      <ErrorBanner tone="success" message={notice} />
      <form
        className="toolbar"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(q);
        }}
      >
        <input
          aria-label={t('products.search')}
          placeholder={t('products.search')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          aria-label={t('products.status_filter')}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">{t('common.all')}</option>
          {['DOGRULANMAMIS', 'DOGRULANMIS', 'REDDEDILMIS'].map((s) => (
            <option key={s} value={s}>
              {t(`status.${s}`)}
            </option>
          ))}
        </select>
        <button type="submit" className="btn btn--ghost">
          {t('common.search')}
        </button>
        {(q || status || search) && (
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => {
              setStatus('');
              setSearch('');
              setQ('');
            }}
          >
            {t('common.reset')}
          </button>
        )}
      </form>
      <ErrorBanner message={list.error} onRetry={() => void list.reload()} />
      <table className="table">
        <thead>
          <tr>
            <th>{t('products.name')}</th>
            <th>{t('products.brand')}</th>
            <th>{t('products.barcode')}</th>
            <th>{t('products.source')}</th>
            <th>{t('common.status')}</th>
            <th>{t('common.updated_at')}</th>
            <th aria-label={t('common.actions')} />
          </tr>
        </thead>
        <tbody>
          {list.data?.items.map((p) => (
            <tr key={p.id}>
              <td>{p.name}</td>
              <td>{p.brand}</td>
              <td>{p.barcode}</td>
              <td>{t(`source.${p.source}`)}</td>
              <td>
                <StatusBadge value={p.verification_status} />
              </td>
              <td>{formatDateTime(p.updated_at)}</td>
              <td>
                <button type="button" className="btn btn--ghost" onClick={() => setEditing({ product: p })}>
                  {t('common.edit')}
                </button>
              </td>
            </tr>
          ))}
          {list.data && list.data.items.length === 0 ? (
            <tr>
              <td colSpan={7} className="muted">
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
