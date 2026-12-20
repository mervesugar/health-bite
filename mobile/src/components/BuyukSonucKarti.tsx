// mobile/src/components/BuyukSonucKarti.tsx — UI_SPEC §2, FR-4.5.6, BR-5.5.8
/** Büyük sonuç kartı: durum simgesi ve gerekçe özeti. */
import { Text, themed, useTheme } from '../theme/Theme';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { radius, resultStyle, space, type ResultLevel } from '../theme/tokens';

interface Props {
  result: ResultLevel;
  title: string;
  summary?: string | null;
  children?: React.ReactNode;
}

export function BuyukSonucKarti({ result, title, summary, children }: Props): React.JSX.Element {
  const styles = useStyles();
  const { palette: colors } = useTheme();
  const style = {
    ...resultStyle[result],
    color: result === 'UYGUN' ? colors.success : result === 'DIKKAT' ? colors.warning : colors.danger,
  };
  return (
    <View
      style={[styles.card, { backgroundColor: style.color + '12', borderColor: style.color + '44' }]}
      accessible
      accessibilityLabel={`${title}. ${summary ?? ''}`}
    >
      <View style={[styles.iconCircle, { borderColor: style.color }]}>
        <Text style={[styles.icon, { color: style.color }]}>{style.icon}</Text>
      </View>
      <View style={{ flex: 1, gap: 6 }}>
        <Text style={[styles.title, { color: style.color }]}>{title}</Text>
        {summary ? <Text style={styles.summary}>{summary}</Text> : null}
        {children}
      </View>
    </View>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: radius.card,
      flexDirection: 'row',
      padding: space.lg,
      alignItems: 'center',
      gap: space.sm,
    },
    iconCircle: {
      width: 40,
      height: 40,
      borderRadius: 32,
      borderWidth: 3,
      alignItems: 'center',
      justifyContent: 'center',
    },
    icon: { fontSize: 21, fontWeight: '700' },
    title: { fontSize: 19, fontWeight: '700', textAlign: 'left' },
    summary: { fontSize: 15, color: colors.text, textAlign: 'left' },
  }),
);
