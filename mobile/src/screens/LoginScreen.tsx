// mobile/src/screens/LoginScreen.tsx — E1, FR-4.1.4, NFR-5.3.3, 4.1.2 A3–A4
/** Giriş: e-posta + parola; hatalı girişte tek mesaj, kilitte kalan süre (sunucu mesajı). */
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { useAuth } from '../auth/AuthContext';
import { Alan } from '../components/Alan';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { HataBandi } from '../components/HataBandi';
import type { AuthStackParamList } from '../navigation/types';
import { colors, space, typography } from '../theme/tokens';
import { errorMessage } from '../utils/errors';

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

export function LoginScreen({ navigation }: Props): React.JSX.Element {
  const { t } = useTranslation();
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Ekran>
      <View style={styles.brand}>
        <Text style={styles.logo}>🍃</Text>
        <Text style={styles.appName}>{t('common.appName')}</Text>
        <Text style={styles.tagline}>{t('auth.tagline')}</Text>
      </View>
      <Alan
        label={t('auth.email')}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
      />
      <Alan label={t('auth.password')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" />
      {error ? <HataBandi message={error} /> : null}
      <Dugme label={t('auth.login')} onPress={submit} loading={busy} disabled={!email || !password} testID="giris-dugme" />
      <Dugme label={t('auth.forgotPassword')} variant="link" onPress={() => navigation.navigate('ForgotPassword')} />
      <Dugme label={t('auth.goRegister')} variant="secondary" onPress={() => navigation.navigate('Register')} />
    </Ekran>
  );
}

const styles = StyleSheet.create({
  brand: { alignItems: 'center', paddingVertical: space.xxl, gap: space.xs },
  logo: { fontSize: 48 },
  appName: { ...typography.title, color: colors.primary },
  tagline: { ...typography.body, color: colors.textMuted, textAlign: 'center' },
});
