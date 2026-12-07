// admin/src/pages/LoginPage.tsx — FR-4.1.4, FR-4.1.6, NFR-5.3.5
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { useAuth } from '../auth/AuthContext';
import { ErrorBanner } from '../components/ErrorBanner';
import { Field } from '../components/Field';
import { NO_ERRORS, toFormErrors } from '../utils/fieldErrors';
import type { FormErrors } from '../utils/fieldErrors';

export function LoginPage() {
  const { t } = useTranslation();
  const { login, sessionExpired } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const fields: Record<string, string> = {};
    if (!email.trim()) {
      fields.email = t('errors.required');
    }
    if (!password) {
      fields.password = t('errors.required');
    }
    if (Object.keys(fields).length) {
      setErrors({ fields, general: null });
      return;
    }
    setBusy(true);
    try {
      await login(email.trim(), password);
    } catch (err) {
      setErrors(toFormErrors(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <form className="card login__card" onSubmit={onSubmit} noValidate>
        <h1>{t('app.title')}</h1>
        <p className="muted">{t('login.subtitle')}</p>
        {sessionExpired ? <ErrorBanner tone="warning" message={t('errors.session_expired')} /> : null}
        <ErrorBanner message={errors.general} />
        <Field id="email" label={t('login.email')} error={errors.fields.email}>
          <input id="email" type="email" autoComplete="username" value={email}
            aria-invalid={Boolean(errors.fields.email)}
            onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field id="password" label={t('login.password')} error={errors.fields.password}>
          <input id="password" type="password" autoComplete="current-password" value={password}
            aria-invalid={Boolean(errors.fields.password)}
            onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <button type="submit" className="btn btn--primary btn--block" disabled={busy}>
          {busy ? t('common.loading') : t('login.submit')}
        </button>
      </form>
    </main>
  );
}
