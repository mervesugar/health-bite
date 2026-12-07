// mobile/src/components/EkranBasligi.tsx — UI-3.1.3
/** Alt ekranlarda sol üstte geri düğmesi + başlık; sekme kökünde büyük başlık + alt başlık. */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { colors, minTouch, screenPadding, space, typography } from '../theme/tokens';

interface Props {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  right?: React.ReactNode;
}

export function EkranBasligi({ title, subtitle, onBack, right }: Props): React.JSX.Element {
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
        <Text style={styles.backIcon}>←</Text>
      </Pressable>
      <Text accessibilityRole="header" style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.rightSlot}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  rootHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: screenPadding,
    paddingTop: space.lg,
    paddingBottom: space.sm,
  },
  bigTitle: { ...typography.title, color: colors.primary },
  subtitle: { ...typography.body, color: colors.textMuted, marginTop: space.xs },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.sm,
    minHeight: 56,
    backgroundColor: colors.background,
  },
  back: { width: minTouch, height: minTouch, alignItems: 'center', justifyContent: 'center' },
  backIcon: { fontSize: 24, color: colors.primary },
  title: { ...typography.section, color: colors.primary, flex: 1 },
  rightSlot: { minWidth: minTouch, alignItems: 'flex-end' },
});
