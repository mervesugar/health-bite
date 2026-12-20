// mobile/src/components/Dugme.tsx — UI-3.1.15, UI-3.1.9
/** Ortak düğme: en az 48 dp; birincil/ikincil/tehlike; yüklenirken pasif (çift gönderim yok). */
import { Text, themed, useTheme } from '../theme/Theme';
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { minTouch, radius, space } from '../theme/tokens';

interface Props {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'link';
  disabled?: boolean;
  loading?: boolean;
  icon?: string;
  style?: StyleProp<ViewStyle>;
  height?: number;
  testID?: string;
}

export function Dugme({ label, onPress, variant = 'primary', disabled, loading, icon, style, height, testID }: Props): React.JSX.Element {
  const styles = useStyles();
  const { palette: colors } = useTheme();
  const isDisabled = disabled || loading;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!isDisabled, busy: !!loading }}
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.base,
        styles[variant],
        height ? { minHeight: height } : null,
        isDisabled && styles.disabled,
        pressed && !isDisabled && styles.pressed,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={variant === 'primary' ? colors.onAction : variant === 'danger' ? colors.onPrimary : colors.primary} />
      ) : (
        <Text style={[styles.text, styles[`${variant}Text` as const]]}>
          {icon ? `${icon}  ` : ''}
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const useStyles = themed(colors => StyleSheet.create({
  base: {
    minHeight: minTouch + 4, paddingVertical: 10,
    borderRadius: radius.button,
    paddingHorizontal: space.lg,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  primary: { backgroundColor: colors.action },
  secondary: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  danger: { backgroundColor: colors.danger },
  link: { backgroundColor: 'transparent', paddingHorizontal: 0, alignItems: 'flex-start' },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.8 },
  text: { flexShrink: 1, textAlign: "center", fontSize: 16, fontWeight: '600' },
  primaryText: { color: colors.onAction },
  secondaryText: { color: colors.primary },
  dangerText: { color: colors.onPrimary },
  linkText: { color: colors.accent },
}));
