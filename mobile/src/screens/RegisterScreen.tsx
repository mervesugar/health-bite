// mobile/src/screens/RegisterScreen.tsx — E1, FR-4.1.1–4.1.3, NFR-5.3.1, LR-6.2.2, 4.1.2 A1–A2
/** Kayıt: parola kuralı alan altında; Aydınlatma Metni onayı olmadan hesap açılmaz. */
import { Text, themed } from '../theme/Theme';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Alan } from '../components/Alan';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import type { AuthStackParamList } from '../navigation/types';
import { minTouch, radius, space } from '../theme/tokens';
import { errorMessage, fieldError } from '../utils/errors';

type Props = NativeStackScreenProps<AuthStackParamList, 'Register'>;

export function isPasswordValid(password: string): boolean {
  return password.length >= 8 && /\p{L}/u.test(password) && /\d/.test(password);
}

export function RegisterScreen({ navigation }: Props): React.JSX.Element {
  const styles = useStyles();
  const { t } = useTranslation();
  const { register } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [showText, setShowText] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const passwordError =
    password.length > 0 && !isPasswordValid(password)
      ? t('auth.passwordRule')
      : fieldError(error, 'password');
  const emailTaken = error instanceof ApiError && error.code === 'EMAIL_ALREADY_EXISTS';

  const submit = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await register(email, password);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Ekran header={<EkranBasligi title={t('auth.register')} onBack={navigation.goBack} />}>
      <Alan
        label={t('auth.email')}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        error={fieldError(error, 'email')}
      />
      <Alan
        label={t('auth.password')}
        value={password}
        onChangeText={setPassword}
        autoComplete="new-password"
        secureTextEntry
        hint={t('auth.passwordRule')}
        error={passwordError}
      />
      <View style={styles.notice}>
        <Text style={styles.consentText}>{t('auth.noticeSummary')}</Text>
        <Pressable onPress={() => setShowText(true)} accessibilityRole="link" style={styles.link}>
          <Text style={styles.linkText}>{t('auth.aydinlatmaOpen')}</Text>
        </Pressable>
        <View style={styles.consentRow}>
          <Switch
            value={accepted}
            onValueChange={setAccepted}
            accessibilityLabel={t('auth.aydinlatmaAccept')}
          />
          <Text style={styles.consentText}>{t('auth.aydinlatmaAccept')}</Text>
        </View>
      </View>
      {error && !fieldError(error, 'password') && !fieldError(error, 'email') ? (
        <HataBandi message={errorMessage(error)} />
      ) : null}
      {emailTaken ? (
        <Dugme label={t('auth.goLogin')} variant="link" onPress={() => navigation.navigate('Login')} />
      ) : null}
      <Dugme
        label={t('auth.register')}
        onPress={submit}
        loading={busy}
        disabled={!accepted || !email || !isPasswordValid(password)}
      />

      <Modal visible={showText} animationType="slide" onRequestClose={() => setShowText(false)}>
        <ScrollView contentContainerStyle={styles.modal}>
          <Text style={styles.modalTitle} accessibilityRole="header">
            {t('auth.aydinlatmaTitle')}
          </Text>
          <Text style={styles.modalBody}>{t('auth.aydinlatmaText')}</Text>
          <Dugme label={t('common.close')} onPress={() => setShowText(false)} />
        </ScrollView>
      </Modal>
    </Ekran>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    notice: { backgroundColor: colors.surface, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 8 },
    consentRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTouch },
    consentText: { flex: 1, fontSize: 15, color: colors.text },
    link: { minHeight: minTouch, justifyContent: 'center' },
    linkText: { color: colors.primary, fontWeight: '600', textDecorationLine: 'underline' },
    modal: {
      padding: space.xl,
      paddingTop: 64,
      gap: space.lg,
      backgroundColor: colors.background,
      borderRadius: radius.card,
    },
    modalTitle: { fontSize: 22, fontWeight: '700', color: colors.primary },
    modalBody: { fontSize: 15, color: colors.text, lineHeight: 22 },
  }),
);
