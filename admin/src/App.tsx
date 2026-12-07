// admin/src/App.tsx — UI-3.1.4 (giriş + solda sabit menü)
import { useState } from 'react';

import { AuthProvider, useAuth } from './auth/AuthContext';
import { DbWarning } from './components/DbWarning';
import { Sidebar } from './components/Sidebar';
import type { PageKey } from './components/Sidebar';
import { AnnouncementsPage } from './pages/AnnouncementsPage';
import { ApprovalQueuePage } from './pages/ApprovalQueuePage';
import { AuditLogPage } from './pages/AuditLogPage';
import { LoginPage } from './pages/LoginPage';
import { ProductsPage } from './pages/ProductsPage';
import { RulesPage } from './pages/RulesPage';

const PAGES: Record<PageKey, () => React.JSX.Element> = {
  approval: ApprovalQueuePage,
  products: ProductsPage,
  rules: RulesPage,
  announcements: AnnouncementsPage,
  audit: AuditLogPage,
};

export function Shell() {
  const { user, logout } = useAuth();
  const [page, setPage] = useState<PageKey>('approval');
  if (!user) {
    return <LoginPage />;
  }
  const Current = PAGES[page];
  return (
    <div className="layout">
      <Sidebar current={page} onSelect={setPage} email={user.email} onLogout={() => void logout()} />
      <main className="content">
        <DbWarning />
        <Current />
      </main>
    </div>
  );
}

export default function App({ fetcher }: { fetcher?: typeof fetch }) {
  return (
    <AuthProvider fetcher={fetcher}>
      <Shell />
    </AuthProvider>
  );
}
