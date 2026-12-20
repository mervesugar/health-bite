// mobile/src/components/HataBandi.tsx — UI-3.1.11, FR-4.13.5
/** Ekran altında hata bandı ve "Yeniden dene" düğmesi. */
import { Text, themed } from '../theme/Theme';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { minTouch, radius, space } from '../theme/tokens';

interface Props {
  message: string;
  onRetry?: () => void;
}

export function HataBandi({ message, onRetry }: Props): React.JSX.Element {
  const styles = useStyles();
  const { t } = useTranslation();
  return (
    <View style={styles.band} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Text style={styles.text}>{message}</Text>
      {onRetry ? (
        <Pressable onPress={onRetry} accessibilityRole="button" style={styles.button}>
          <Text style={styles.buttonText}>{t('common.retry')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = themed(colors => StyleSheet.create({
  band: {
    backgroundColor: colors.surface,
    borderColor: colors.danger,
    borderWidth: 1,
    borderRadius: radius.card,
    padding: space.md,
    margin: space.lg,
    gap: space.sm,
  },
  text: { color: colors.danger, fontSize: 15 },
  button: {
    alignSelf: 'flex-start',
    minHeight: minTouch,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
  },
  buttonText: { color: colors.onPrimary, fontWeight: '600' },
}));
