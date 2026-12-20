// mobile/src/components/EkranBasligi.tsx — UI-3.1.3
/** Alt ekranlarda sol üstte geri düğmesi + başlık; sekme kökünde büyük başlık + alt başlık. */
import { Text, themed, useTheme } from '../theme/Theme';
import { ArrowLeft } from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { minTouch, screenPadding, space, typography } from '../theme/tokens';

interface Props {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  right?: React.ReactNode;
}

export function EkranBasligi({ title, subtitle, onBack, right }: Props): React.JSX.Element {
  const styles = useStyles();
  const { palette: colors } = useTheme();
  const { t } = useTranslation();
  if (!onBack) {
    return (
      <View style={styles.rootHeader}>
        <View style={styles.flex}>
          <Text accessibilityRole="header" style={styles.bigTitle}>
            {title}
          </Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
    );
  }
  return (
    <View style={styles.bar}>
      <Pressable
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel={t('common.back')}
        style={styles.back}
        hitSlop={8}
      >
        <ArrowLeft color={colors.primary} />
      </Pressable>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      <View style={styles.rightSlot}>{right}</View>
    </View>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    flex: { flex: 1 },
    rootHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: screenPadding,
      paddingTop: space.lg,
      paddingBottom: space.md,
    },
    bigTitle: { ...typography.title, letterSpacing: -0.75, color: colors.primary },
    subtitle: { ...typography.body, color: colors.textMuted, marginTop: space.xs },
    bar: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: space.sm,
      minHeight: 60,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      marginBottom: 6,
      backgroundColor: colors.surface,
    },
    back: { width: minTouch, height: minTouch, alignItems: 'center', justifyContent: 'center' },
    backIcon: { fontSize: 24, color: colors.primary },
    title: { ...typography.section, letterSpacing: -0.45, color: colors.primary, flex: 1 },
    rightSlot: { minWidth: minTouch, alignItems: 'flex-end' },
  }),
);
