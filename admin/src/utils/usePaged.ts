// admin/src/utils/usePaged.ts — NFR-5.1.5 sayfalı liste yükleme kancası
import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '../api/client';
import type { Page } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { t } from '../i18n';
import { PAGE_SIZE } from '../components/Pagination';

type Query = Record<string, string | number | boolean | null | undefined>;

export function usePaged<T>(path: string, query: Query) {
  const { api } = useAuth();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page<T> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const queryKey = JSON.stringify(query);

  const version = useRef(0);
  const load = useCallback(async () => {
    const id = ++version.current;
    setLoading(true);
    setError(null);
    try {
      const result = await api.get<Page<T>>(path, {
        ...(JSON.parse(queryKey) as Query),
        page,
        page_size: PAGE_SIZE,
      });
      if (id === version.current) setData(result);
    } catch (err) {
      if (id === version.current) setError(err instanceof ApiError ? err.message : t('errors.generic'));
    } finally {
      if (id === version.current) setLoading(false);
    }
  }, [api, path, page, queryKey]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [queryKey]);

  return { data, error, loading, page, setPage, reload: load };
}
