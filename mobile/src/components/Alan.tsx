// mobile/src/components/Alan.tsx — FR-4.13.1, UI-3.1.10
/** Etiketli metin alanı; hata mesajı alanın hemen altında gösterilir. */
import { Text, themed, useTheme } from '../theme/Theme';
import { Eye, EyeOff, CircleAlert, Search, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import React from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { radius, space } from '../theme/tokens';

interface Props extends TextInputProps {
  label: string;
  error?: string | null;
  hint?: string;
  search?: boolean;
}

export function Alan({ label, error, hint, search, style, ...rest }: Props): React.JSX.Element {
  const styles = useStyles();
  const { palette: colors } = useTheme();
  const { t } = useTranslation();
  const [visible, setVisible] = React.useState(false);
  const [focused, setFocused] = React.useState(false);
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <View style={{ justifyContent: 'center' }}>
        {search && (
          <View style={{ position: 'absolute', left: 15, zIndex: 1 }} pointerEvents="none">
            <Search size={19} color={colors.textMuted} />
          </View>
        )}
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={colors.textMuted}
          style={[
            styles.input,
            search && { paddingLeft: 44, paddingRight: 48 },
            focused && { borderColor: colors.accent },
            rest.secureTextEntry && { paddingRight: 54 },
            error ? styles.inputError : null,
            style,
          ]}
          {...rest}
          secureTextEntry={!!rest.secureTextEntry && !visible}
          onFocus={(e) => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
        />
        {search && !!rest.value && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.clearSearch')}
            onPress={() => rest.onChangeText?.('')}
            style={{
              position: 'absolute',
              right: 0,
              height: 48,
              width: 48,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <X size={19} color={colors.textMuted} />
          </Pressable>
        )}
        {rest.secureTextEntry && (
          <Pressable
            style={{
              position: 'absolute',
              right: 0,
              width: 48,
              height: 48,
              alignItems: 'center',
              justifyContent: 'center',
            }}
            accessibilityRole="button"
            accessibilityLabel={t(visible ? 'auth.hide' : 'auth.show')}
            onPress={() => setVisible((v) => !v)}
          >
            {visible ? (
              <EyeOff color={colors.textMuted} size={20} />
            ) : (
              <Eye color={colors.textMuted} size={20} />
            )}
          </Pressable>
        )}
      </View>
      {hint && !error ? <Text style={styles.hint}>{hint}</Text> : null}
      {error ? (
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
          <CircleAlert color={colors.danger} size={16} />
          <Text style={[styles.error, { flex: 1 }]} accessibilityRole="alert">
            {error}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    wrap: { gap: space.xs, marginBottom: space.xs },
    label: { fontSize: 15, fontWeight: '600', color: colors.text },
    input: {
      minHeight: 54,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.button,
      backgroundColor: colors.surface,
      paddingHorizontal: space.md,
      fontSize: 16,
      color: colors.text,
    },
    inputError: { borderColor: colors.danger },
    hint: { fontSize: 13, color: colors.textMuted },
    error: { fontSize: 13, color: colors.danger },
  }),
);
