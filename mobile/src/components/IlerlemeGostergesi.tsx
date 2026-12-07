// mobile/src/components/IlerlemeGostergesi.tsx — UI-3.1.7
/** 1 sn'den uzun işlemlerde işlem adıyla ilerleme göstergesi. */
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { colors, space } from '../theme/tokens';

export function IlerlemeGostergesi({ label }: { label: string }): React.JSX.Element {
  return (
    <View style={styles.wrap} accessibilityRole="progressbar" accessibilityLabel={label}>
      <ActivityIndicator size="large" color={colors.primary} />
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: space.xxl, alignItems: 'center', justifyContent: 'center', gap: space.md },
  label: { fontSize: 15, color: colors.text, textAlign: 'center' },
});
