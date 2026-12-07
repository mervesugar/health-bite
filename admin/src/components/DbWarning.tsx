// admin/src/components/DbWarning.tsx — NFR-5.1.8 (veritabanı 700 MB uyarısı)
import { useEffect, useState } from 'react';

import type { SystemStatus } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { ErrorBanner } from './ErrorBanner';

export function DbWarning() {
  const { api } = useAuth();
  const [status, setStatus] = useState<SystemStatus | null>(null);

  useEffect(() => {
    let alive = true;
    api
      .get<SystemStatus>('/admin/system/status')
      .then((data) => {
        if (alive) {
          setStatus(data);
        }
      })
      .catch(() => {
        // Durum alınamazsa uyarı gösterilmez; sayfa içerikleri kendi hatalarını gösterir.
      });
    return () => {
      alive = false;
    };
  }, [api]);

  if (!status?.db_size_warning) {
    return null;
  }
  return <ErrorBanner tone="warning" message={status.message} />;
}
