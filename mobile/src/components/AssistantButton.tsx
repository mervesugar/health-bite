// mobile/src/components/AssistantButton.tsx — UI-3.1.2, UI-3.1.15
import React from 'react';
import { PanResponder, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../theme/Theme';
import { SohbetIkonu } from './Ikonlar';

const SIZE = 46;
const GAP = 16;

export function AssistantButton({ open }: { open: () => void }): React.JSX.Element {
  const { palette } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [height, setHeight] = React.useState(0);
  const [offset, setOffset] = React.useState(0);
  const position = React.useRef(0);
  const origin = React.useRef(0);
  const limit = Math.max(0, height - insets.top - SIZE - 2 * GAP);
  const drag = React.useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, gesture) => Math.abs(gesture.dy) > 6,
        onPanResponderGrant: () => {
          origin.current = Math.min(position.current, limit);
        },
        onPanResponderMove: (_, gesture) => {
          position.current = Math.max(0, Math.min(limit, origin.current + gesture.dy));
          setOffset(position.current);
        },
      }),
    [limit],
  );

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="box-none"
      onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
    >
      <View
        {...drag.panHandlers}
        style={[
          styles.float,
          {
            top: insets.top + 7 + Math.min(offset, limit),
            right: GAP + insets.right,
            backgroundColor: palette.primary,
            ...(Platform.OS === 'web' ? { touchAction: 'none' } : {}),
          },
        ]}
      >
        <Pressable
          testID="sohbet-dugmesi"
          accessibilityRole="button"
          accessibilityLabel={t('home.assistant')}
          accessibilityHint={t('home.assistantHint')}
          onPress={open}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        >
          <SohbetIkonu size={26} color={palette.onPrimary} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  float: {
    position: 'absolute',
    borderRadius: SIZE / 2,
    elevation: 6,
    boxShadow: '0px 4px 12px rgba(13, 30, 50, 0.20)',
  },
  button: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { transform: [{ scale: 0.93 }] },
});
