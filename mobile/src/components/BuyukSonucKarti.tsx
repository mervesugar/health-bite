// mobile/src/components/BuyukSonucKarti.tsx — UI_SPEC §2, FR-4.5.6, BR-5.5.8
/** Büyük sonuç kartı: ortada 64 dp yuvarlak ikon, altında başlık ve gerekçe özeti. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, radius, resultStyle, space, type ResultLevel } from '../theme/tokens';

interface Props {
  result: ResultLevel;
  title: string;
  summary?: string | null;
  children?: React.ReactNode;
}

export function BuyukSonucKarti({ result, title, summary, children }: Props): React.JSX.Element {
  const style = resultStyle[result];
  return (
    <View style={styles.card} accessible accessibilityLabel={`${title}. ${summary ?? ''}`}>
      <View style={[styles.iconCircle, { borderColor: style.color }]}>
        <Text style={[styles.icon, { color: style.color }]}>{style.icon}</Text>
      </View>
      <Text style={[styles.title, { color: style.color }]}>{title}</Text>
      {summary ? <Text style={styles.summary}>{summary}</Text> : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.card,
    padding: space.xl,
    alignItems: 'center',
    gap: space.sm,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: { fontSize: 30, fontWeight: '700' },
  title: { fontSize: 22, fontWeight: '700', textAlign: 'center' },
  summary: { fontSize: 15, color: colors.text, textAlign: 'center' },
});
