// mobile/src/components/Ekran.tsx — UI-3.1.1, UI-3.1.13
/** Ekran iskeleti: güvenli alan, krem zemin, kaydırılabilir içerik, sistem yazı boyutuna uyum. */
import { themed } from '../theme/Theme';
import React from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { screenPadding, space } from '../theme/tokens';

interface Props {
  children: React.ReactNode;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  scroll?: boolean;
  assistantSpace?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
}

export function Ekran({
  children,
  header,
  footer,
  scroll = true,
  assistantSpace = false,
  refreshing,
  onRefresh,
}: Props): React.JSX.Element {
  const styles = useStyles();
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      {assistantSpace ? <View style={{ paddingRight: 60, minHeight: 60 }}>{header}</View> : header}
      {scroll ? (
        <ScrollView
          contentContainerStyle={[styles.content, assistantSpace && { paddingBottom: 88 }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={
            onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} /> : undefined
          }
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

const useStyles = themed((colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1 },
    content: { paddingHorizontal: screenPadding, paddingTop: space.sm, paddingBottom: 36, gap: space.lg },
  }),
);
