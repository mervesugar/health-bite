// mobile/src/components/ProfilCipi.tsx — UI_SPEC §2, FR-4.5.1
/** Yuvarlak profil çipi; seçili: primary zemin + beyaz metin; "+ Ekle" kesik kenarlık. */
import { Text, themed } from '../theme/Theme';
import React from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { minTouch, radius, space } from '../theme/tokens';

interface Props {
  label: string;
  selected?: boolean;
  variant?: 'profile' | 'add';
  onPress?: () => void;
}

export function ProfilCipi({ label, selected = false, variant = 'profile', onPress }: Props): React.JSX.Element {
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      style={[styles.chip, selected && styles.selected, variant === 'add' && styles.add]}
    >
      <Text style={[styles.text, selected && styles.selectedText]}>{label}</Text>
    </Pressable>
  );
}

const useStyles = themed(colors => StyleSheet.create({
  chip: {
    minHeight: minTouch,
    paddingHorizontal: space.lg,
    borderRadius: radius.chip,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: space.sm,
  },
  selected: { backgroundColor: colors.primary, borderColor: colors.primary },
  add: { borderStyle: 'dashed', borderColor: colors.primary },
  text: { fontSize: 15, color: colors.primary, fontWeight: '600' },
  selectedText: { color: colors.onPrimary },
}));
