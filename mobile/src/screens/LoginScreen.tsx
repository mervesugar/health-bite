// mobile/src/screens/LoginScreen.tsx — E1, FR-4.1.4, NFR-5.3.3, 4.1.2 A3–A4
/** Giriş: e-posta + parola; hatalı girişte tek mesaj, kilitte kalan süre (sunucu mesajı). */
import { Text, themed } from '../theme/Theme';
import { Mark } from '../components/Mark';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { useAuth } from '../auth/AuthContext';
import { Alan } from '../components/Alan';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { HataBandi } from '../components/HataBandi';
import type { AuthStackParamList } from '../navigation/types';
import { space, typography } from '../theme/tokens';
import { errorMessage } from '../utils/errors';

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

export function LoginScreen({ navigation }: Props): React.JSX.Element {
  const styles = useStyles();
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
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <Mark size={48} />
          <Text style={styles.appName}>{t('common.appName')}</Text>
        </View>
        <Text style={styles.welcome}>{t('auth.welcome')}</Text>
        <Text style={styles.tagline}>{t('auth.tagline')}</Text>
      </View>
      <View style={styles.form}>
        <Alan
          label={t('auth.email')}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="email"
        />
        <Alan
          label={t('auth.password')}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="password"
        />
        {error ? <HataBandi message={error} /> : null}
        <Dugme
          label={t('auth.login')}
          onPress={submit}
          loading={busy}
          disabled={!email || !password}
          testID="giris-dugme"
        />
        <Dugme
          label={t('auth.forgotPassword')}
          variant="link"
          onPress={() => navigation.navigate('ForgotPassword')}
        />
      </View>
      <Dugme
        label={t('auth.register')}
        variant="secondary"
        onPress={() => navigation.navigate('Register')}
      />
    </Ekran>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    form: {
      backgroundColor: colors.surface,
      padding: 18,
      paddingBottom: 8,
      borderRadius: 22,
      gap: 12,
      borderColor: colors.border,
      borderWidth: StyleSheet.hairlineWidth,
    },
    brand: { alignItems: 'flex-start', paddingVertical: 18, gap: space.xs },
    welcome: { ...typography.title, marginTop: 24, letterSpacing: -0.7, color: colors.text },
    appName: { ...typography.section, color: colors.primary },
    tagline: { ...typography.body, color: colors.textMuted, lineHeight: 22 },
  }),
);
