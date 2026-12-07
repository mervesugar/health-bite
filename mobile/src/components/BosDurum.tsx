// mobile/src/components/BosDurum.tsx — FR-4.13.7
/** Boş liste durumu: açıklama ve isteğe bağlı eylem düğmesi. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, space } from '../theme/tokens';
import { Dugme } from './Dugme';

interface Props {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function BosDurum({ message, actionLabel, onAction }: Props): React.JSX.Element {
  return (
    <View style={styles.wrap}>
      <Text style={styles.text}>{message}</Text>
      {actionLabel && onAction ? <Dugme label={actionLabel} variant="secondary" onPress={onAction} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: space.xxl, alignItems: 'center', gap: space.md },
  text: { fontSize: 15, color: colors.textMuted, textAlign: 'center' },
});
