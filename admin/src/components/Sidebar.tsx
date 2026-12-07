// admin/src/components/Sidebar.tsx — UI-3.1.4 (solda sabit menü)
import { useTranslation } from 'react-i18next';

export type PageKey = 'approval' | 'products' | 'rules' | 'announcements' | 'audit';

export const MENU: PageKey[] = ['approval', 'products', 'rules', 'announcements', 'audit'];

interface Props {
  current: PageKey;
  onSelect(page: PageKey): void;
  email: string;
  onLogout(): void;
}

export function Sidebar({ current, onSelect, email, onLogout }: Props) {
  const { t } = useTranslation();
  return (
    <aside className="sidebar">
      <div className="sidebar__brand">{t('app.title')}</div>
      <nav aria-label={t('menu.label')}>
        <ul>
          {MENU.map((key) => (
            <li key={key}>
              <button
                type="button"
                className={`sidebar__item${current === key ? ' sidebar__item--active' : ''}`}
                aria-current={current === key ? 'page' : undefined}
                onClick={() => onSelect(key)}
              >
                {t(`menu.${key}`)}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div className="sidebar__footer">
        <span className="muted">{email}</span>
        <button type="button" className="btn btn--ghost" onClick={onLogout}>
          {t('menu.logout')}
        </button>
      </div>
    </aside>
  );
}
