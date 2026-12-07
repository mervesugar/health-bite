// mobile/src/screens/ForgotPasswordScreen.tsx — FR-4.1.6, 4.1.2 A5
/** Parola sıfırlama isteği: kayıtlı olsun olmasın aynı mesaj (sunucudan). */
import React, { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { authApi } from '../api/endpoints';
import { Alan } from '../components/Alan';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import type { AuthStackParamList } from '../navigation/types';
import { colors } from '../theme/tokens';
import { errorMessage } from '../utils/errors';

type Props = NativeStackScreenProps<AuthStackParamList, 'ForgotPassword'>;

export function ForgotPasswordScreen({ navigation }: Props): React.JSX.Element {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const response = await authApi.requestReset(email.trim());
      setDone(response.message);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Ekran header={<EkranBasligi title={t('auth.forgotPassword')} onBack={navigation.goBack} />}>
      <Text style={styles.info}>{t('auth.resetInfo')}</Text>
      <Alan label={t('auth.email')} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
      {done ? <Text style={styles.done}>{done}</Text> : null}
      {error ? <HataBandi message={error} /> : null}
      <Dugme label={t('auth.sendResetLink')} onPress={submit} loading={busy} disabled={!email} />
    </Ekran>
  );
}

const styles = StyleSheet.create({
  info: { fontSize: 15, color: colors.textMuted },
  done: { fontSize: 15, color: colors.success, fontWeight: '600' },
});
