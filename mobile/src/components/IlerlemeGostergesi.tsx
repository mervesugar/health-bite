// mobile/src/components/IlerlemeGostergesi.tsx — UI-3.1.7
/** 1 sn'den uzun işlemlerde işlem adıyla ilerleme göstergesi. */
import { Text, themed, useTheme } from '../theme/Theme';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { space } from '../theme/tokens';

export function IlerlemeGostergesi({ label }: { label: string }): React.JSX.Element {
  const styles = useStyles();
  const { palette: colors } = useTheme();
  return (
    <View style={styles.wrap} accessibilityRole="progressbar" accessibilityLabel={label}>
      <ActivityIndicator size="large" color={colors.primary} />
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const useStyles = themed(colors => StyleSheet.create({
  wrap: { padding: space.xxl, alignItems: 'center', justifyContent: 'center', gap: space.md },
  label: { fontSize: 15, color: colors.text, textAlign: 'center' },
}));
