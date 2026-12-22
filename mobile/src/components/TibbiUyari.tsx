// mobile/src/components/TibbiUyari.tsx — UI-3.1.6, NFR-5.2.1, BR-5.5.6
/** Uyum sonucu gösteren her ekranın altında zorunlu tıbbi uyarı. */
import { Text, themed } from '../theme/Theme';
import React from 'react';
import { StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';

import { space } from '../theme/tokens';

export function TibbiUyari({ compact = false }: { compact?: boolean } = {}): React.JSX.Element {
  const styles = useStyles();
  const { t } = useTranslation();
  return (
    <Text style={[styles.text, compact && styles.compact]} testID="tibbi-uyari" accessibilityRole="text">
      {t('common.medicalDisclaimer')}
    </Text>
  );
}

const useStyles = themed(colors => StyleSheet.create({
  compact: { fontSize: 11, lineHeight: 15, paddingVertical: 6, paddingHorizontal: 4 },
  text: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    paddingVertical: space.lg,
    paddingHorizontal: space.lg,
  },
}));
