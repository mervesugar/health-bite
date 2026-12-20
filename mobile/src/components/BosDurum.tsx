// mobile/src/components/BosDurum.tsx — FR-4.13.7
/** Boş liste durumu: açıklama ve isteğe bağlı eylem düğmesi. */
import { SearchX, type LucideIcon } from 'lucide-react-native';
import { Text, themed, useTheme } from '../theme/Theme';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { space } from '../theme/tokens';
import { Dugme } from './Dugme';

interface Props {
  message: string;
  detail?: string;
  icon?: LucideIcon;
  actionLabel?: string;
  onAction?: () => void;
}

export function BosDurum({
  message,
  detail,
  icon: Icon = SearchX,
  actionLabel,
  onAction,
}: Props): React.JSX.Element {
  const styles = useStyles();
  const { palette: p } = useTheme();
  return (
    <View style={styles.wrap}>
      <View
        style={{
          backgroundColor: p.peach,
          borderRadius: 22,
          width: 64,
          height: 64,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon size={29} strokeWidth={1.7} color={p.accent} />
      </View>
      <Text style={{ fontSize: 18, fontWeight: '700', textAlign: 'center', letterSpacing: -0.25 }}>
        {message}
      </Text>
      {detail && <Text style={styles.text}>{detail}</Text>}
      {actionLabel && onAction ? <Dugme label={actionLabel} variant="secondary" onPress={onAction} /> : null}
    </View>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    wrap: {
      backgroundColor: colors.surface,
      borderRadius: 20,
      padding: space.xxl,
      alignItems: 'center',
      gap: space.md,
    },
    text: { fontSize: 15, lineHeight: 22, color: colors.textMuted, textAlign: 'center' },
  }),
);
