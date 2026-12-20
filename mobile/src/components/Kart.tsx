// mobile/src/components/Kart.tsx — UI_SPEC §1 (radius.card, surface, border)
import { themed } from '../theme/Theme';
import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { radius } from '../theme/tokens';

export function Kart({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }): React.JSX.Element {
  const styles = useStyles();
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Ayirici(): React.JSX.Element {
  const styles = useStyles();
  return <View style={styles.divider} />;
}

const useStyles = themed(colors => StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  divider: { height: 1, backgroundColor: colors.border, marginLeft: 16 },
}));
