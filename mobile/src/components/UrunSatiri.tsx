// mobile/src/components/UrunSatiri.tsx — UI_SPEC §2
/** Ürün satırı: 48×48 ikon karosu, ad + alt satır, sağda rozet veya fiyat + rozet. */
import { Text, themed, useTheme } from '../theme/Theme';
import { Package, ReceiptText } from 'lucide-react-native';
import React from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import { minTouch, radius, space, type ResultLevel } from '../theme/tokens';
import { UyumRozeti } from './UyumRozeti';

interface Props {
  title: string;
  photo?: string;
  subtitle?: string | null;
  icon?: string;
  result?: ResultLevel | null;
  price?: string | null;
  onPress?: () => void;
  badge?: string | null;
  testID?: string;
}

export function UrunSatiri({
  photo,
  title,
  subtitle,
  icon = '🛒',
  result,
  price,
  onPress,
  badge,
  testID,
}: Props): React.JSX.Element {
  const styles = useStyles();
  const { palette: colors } = useTheme();
  const content = (
    <View style={styles.row}>
      <View style={styles.tile}>
        {photo ? (
          <Image source={{ uri: photo }} style={{ width: 48, height: 48, borderRadius: 14 }} />
        ) : icon === '🧾' ? (
          <ReceiptText size={22} color={colors.textMuted} />
        ) : (
          <Package size={22} color={colors.textMuted} />
        )}
      </View>
      <View style={styles.middle}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        {badge ? <Text style={styles.badge}>{badge}</Text> : null}
      </View>
      <View style={styles.right}>
        {price ? <Text style={styles.price}>{price}</Text> : null}
        {result ? <UyumRozeti result={result} size="sm" /> : null}
      </View>
    </View>
  );
  if (!onPress) {
    return <View testID={testID}>{content}</View>;
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      testID={testID}
      style={({ pressed }) => [pressed && styles.pressed]}
    >
      {content}
    </Pressable>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: space.md,
      gap: space.md,
      minHeight: minTouch + 16,
    },
    tile: {
      width: 48,
      height: 48,
      borderRadius: radius.card,
      backgroundColor: colors.iconTile,
      alignItems: 'center',
      justifyContent: 'center',
    },
    tileIcon: { fontSize: 22 },
    middle: { flex: 1, gap: 2 },
    title: { fontSize: 16, fontWeight: '600', color: colors.text },
    subtitle: { fontSize: 13, color: colors.textMuted },
    badge: { fontSize: 12, color: colors.warning, fontWeight: '600' },
    right: { alignItems: 'flex-end', gap: 4 },
    price: { fontSize: 16, fontWeight: '700', color: colors.text },
    pressed: { opacity: 0.7 },
  }),
);
