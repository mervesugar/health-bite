// mobile/src/components/Ekran.tsx — UI-3.1.1, UI-3.1.13
/** Ekran iskeleti: güvenli alan, krem zemin, kaydırılabilir içerik, sistem yazı boyutuna uyum. */
import React from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, screenPadding, space } from '../theme/tokens';

interface Props {
  children: React.ReactNode;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
}

export function Ekran({ children, header, footer, scroll = true, refreshing, onRefresh }: Props): React.JSX.Element {
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      {header}
      {scroll ? (
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} /> : undefined}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.content, styles.flex]}>{children}</View>
      )}
      {footer}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  // Alt boşluk, alt menüdeki yuvarlak Tara düğmesinin taşan yarısının içeriği örtmemesi için.
  content: { paddingHorizontal: screenPadding, paddingBottom: space.xxl * 2 + space.sm, gap: space.lg },
});
