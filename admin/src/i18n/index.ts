// admin/src/i18n/index.ts — LOC-6.3.1, LOC-6.3.2
/** Panelde görünen tüm metinler admin/src/i18n/tr.json içindedir (LOC-6.3.2). */
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';

import tr from './tr.json';

void i18next.use(initReactI18next).init({
  lng: 'tr',
  fallbackLng: 'tr',
  resources: { tr: { translation: tr } },
  interpolation: { escapeValue: false },
  returnNull: false,
});

export default i18next;
export const t = i18next.t.bind(i18next);
