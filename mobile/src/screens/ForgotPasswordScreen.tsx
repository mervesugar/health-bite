// mobile/src/screens/ForgotPasswordScreen.tsx — FR-4.1.6, 4.1.2 A5
/** Parola sıfırlama isteği: kayıtlı olsun olmasın aynı mesaj (sunucudan). */
import { MailCheck, KeyRound } from 'lucide-react-native';
import { Text, themed, useTheme } from '../theme/Theme';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { authApi } from '../api/endpoints';
import { Alan } from '../components/Alan';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import type { AuthStackParamList } from '../navigation/types';

import { errorMessage } from '../utils/errors';

type Props = NativeStackScreenProps<AuthStackParamList, 'ForgotPassword'>;

export function ForgotPasswordScreen({
  navigation,
  onClose,
}: Props & { onClose?: () => void }): React.JSX.Element {
  const styles = useStyles();
  const { palette: p } = useTheme();
  const { t } = useTranslation();
  const [blurred, setBlurred] = useState(false);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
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
    <Ekran header={<EkranBasligi title={t('auth.forgotPassword')} onBack={onClose ?? navigation.goBack} />}>
      <View style={{ backgroundColor: p.surface, padding: 18, borderRadius: 20, gap: 14 }}>
        {done ? <MailCheck size={30} color={p.success} /> : <KeyRound size={30} color={p.accent} />}
        <Text style={styles.info}>{t('auth.resetInfo')}</Text>
      </View>
      <Alan
        label={t('auth.email')}
        value={email}
        onBlur={() => setBlurred(true)}
        error={blurred && email && !valid ? t('auth.invalidEmail') : null}
        onChangeText={(v) => {
          setEmail(v);
          setDone(null);
        }}
        autoCapitalize="none"
        keyboardType="email-address"
      />
      {done ? <Text style={styles.done}>{done}</Text> : null}
      {error ? <HataBandi message={error} /> : null}
      <Dugme label={t('auth.sendResetLink')} onPress={submit} loading={busy} disabled={!valid} />
      <Dugme label={t('auth.reset')} variant="secondary" onPress={() => navigation.navigate('Reset')} />
    </Ekran>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    info: { lineHeight: 23, fontSize: 15, color: colors.textMuted },
    done: { fontSize: 15, color: colors.success, fontWeight: '600' },
  }),
);
