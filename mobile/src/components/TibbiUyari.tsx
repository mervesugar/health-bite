// mobile/src/components/TibbiUyari.tsx — UI-3.1.6, NFR-5.2.1, BR-5.5.6
/** Uyum sonucu gösteren her ekranın altında zorunlu tıbbi uyarı. */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { useTranslation } from 'react-i18next';

import { colors, space } from '../theme/tokens';

export function TibbiUyari(): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <Text style={styles.text} testID="tibbi-uyari" accessibilityRole="text">
      {t('common.medicalDisclaimer')}
    </Text>
  );
}

const styles = StyleSheet.create({
  text: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    paddingVertical: space.lg,
    paddingHorizontal: space.lg,
  },
});
