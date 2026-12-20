// mobile/src/screens/ResetPasswordScreen.tsx — FR-4.1.6, NFR-5.3.1, NFR-5.3.2, FR-4.13.1
/** One-time email link -> set a new password -> sign in again. */
import React, { useRef, useState } from 'react';
import { Text,useTheme } from '../theme/Theme';
import { useTranslation } from 'react-i18next';

import { ApiError } from '../api/client';
import { authApi } from '../api/endpoints';
import { Alan } from '../components/Alan';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { typography } from '../theme/tokens';
import { errorMessage, fieldError } from '../utils/errors';
import { isPasswordValid } from './RegisterScreen';

interface Props {
  token: string | null;
  onClose: () => void;
  onRequestReset: () => void;
  onPasswordChanged: () => Promise<void>;
}

export function ResetPasswordScreen({ token, onClose, onRequestReset, onPasswordChanged }: Props): React.JSX.Element {
  const {palette}=useTheme();
  const { t } = useTranslation();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const pending = useRef(false);
  const matches = password === confirmation;
  const valid = isPasswordValid(password);
  const expired = !token || failure instanceof ApiError && failure.code === 'INVALID_RESET_TOKEN';

  const submit = async (): Promise<void> => {
    if (!token || !valid || !matches || pending.current) {
      return;
    }
    pending.current = true;
    setBusy(true);
    setFailure(null);
    try {
      const response = await authApi.confirmReset(token, password);
      setPassword('');
      setConfirmation('');
      // The backend already invalidated every session; clear this device before continuing.
      await onPasswordChanged().catch(() => {});
      setDone(response.message);
    } catch (error) {
      setFailure(error);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  return (
    <Ekran header={<EkranBasligi title={t('auth.resetTitle')} onBack={busy ? undefined : onClose} />}>
      {done !== null ? (
        <>
          <Text style={[typography.body,{color:palette.success}]} accessibilityRole="alert">{done}</Text>
          <Dugme label={t('auth.login')} onPress={onClose} />
        </>
      ) : expired ? (
        <>
          <HataBandi message={t('auth.invalidResetLink')} />
          <Dugme label={t('auth.requestAnotherReset')} onPress={onRequestReset} />
        </>
      ) : (
        <>
          <Alan
            label={t('auth.newPassword')}
            value={password}
            onChangeText={(value) => { setPassword(value); setFailure(null); }}
            editable={!busy}
            autoCapitalize="none"
            autoComplete="new-password"
            secureTextEntry
            hint={t('auth.passwordRule')}
            error={password && !valid ? t('auth.passwordRule') : fieldError(failure, 'new_password')}
          />
          <Alan
            label={t('auth.confirmPassword')}
            value={confirmation}
            onChangeText={setConfirmation}
            editable={!busy}
            autoCapitalize="none"
            secureTextEntry
            error={confirmation && !matches ? t('auth.passwordMismatch') : null}
          />
          {failure && !fieldError(failure, 'new_password') ? <HataBandi message={errorMessage(failure)} /> : null}
          <Dugme label={t('auth.saveNewPassword')} onPress={() => void submit()} loading={busy} disabled={!valid || !matches} />
        </>
      )}
    </Ekran>
  );
}
