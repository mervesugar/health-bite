// mobile/src/components/OnayPenceresi.tsx — UI-3.1.8, NFR-5.3.4
/** Geri alınamaz işlemler için onay penceresi; istenirse parola alanı içerir. */
import { Text, themed } from '../theme/Theme';
import React, { useState } from 'react';
import { Modal, StyleSheet, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { radius, space } from '../theme/tokens';
import { Dugme } from './Dugme';

interface Props {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  requirePassword?: boolean;
  destructive?: boolean;
  busy?: boolean;
  error?: string | null;
  onConfirm: (password: string) => void;
  onCancel: () => void;
}

export function OnayPenceresi({
  visible,
  title,
  message,
  confirmLabel,
  requirePassword = false,
  destructive = false,
  busy = false,
  error,
  onConfirm,
  onCancel,
}: Props): React.JSX.Element {
  const styles = useStyles();
  const { t } = useTranslation();
  const [password, setPassword] = useState('');
  const disabled = busy || (requirePassword && password.length === 0);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.dialog} accessibilityViewIsModal>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          <Text style={styles.message}>{message}</Text>
          {requirePassword ? (
            <TextInput
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder={t('auth.password')}
              accessibilityLabel={t('auth.password')}
              style={styles.input}
              autoCapitalize="none"
            />
          ) : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.actions}>
            <Dugme label={t('common.cancel')} variant="secondary" onPress={onCancel} style={styles.flex} />
            <Dugme
              label={confirmLabel}
              variant={destructive ? 'danger' : 'primary'}
              onPress={() => onConfirm(password)}
              disabled={disabled}
              loading={busy}
              style={styles.flex}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = themed(colors => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: space.xl },
  dialog: { backgroundColor: colors.surface, borderRadius: radius.card, padding: space.xl, gap: space.md },
  title: { fontSize: 20, fontWeight: '700', color: colors.text },
  message: { fontSize: 15, color: colors.text },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.button,
    padding: space.md,
    fontSize: 15,
    minHeight: 48,
    color: colors.text,
  },
  error: { color: colors.danger, fontSize: 13 },
  actions: { flexDirection: 'row', gap: space.md },
  flex: { flex: 1 },
}));
