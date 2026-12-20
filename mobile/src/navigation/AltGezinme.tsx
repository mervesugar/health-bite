// mobile/src/navigation/AltGezinme.tsx — UI-3.1.1, UI-3.1.15, UI_SPEC §2
/**
 * Alt gezinme çubuğu: 5 sekme (Ana Sayfa, Planım, Tara, Duyurular, Profil).
 * "Tara" ortada, çubuktan yukarı taşan yuvarlak ana düğmedir; diğer sekmelerde etkin sekme
 * mercan + kalın. Her sekme en az 48 dp ve erişilebilirlik etiketlidir. İkonlar emoji değil,
 * View ile çizilir (Ikonlar.tsx).
 */
import { Text, themed, useTheme } from '../theme/Theme';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BarkodIkonu, DuyuruIkonu, EvIkonu, PlanIkonu, ProfilIkonu } from '../components/Ikonlar';
import { minTouch, space } from '../theme/tokens';
import type { TabParamList } from './types';

type IconComponent = typeof EvIkonu;

export const TAB_ITEMS: { name: keyof TabParamList; Icon: IconComponent; labelKey: string }[] = [
  { name: 'Home', Icon: EvIkonu, labelKey: 'tabs.home' },
  { name: 'Plan', Icon: PlanIkonu, labelKey: 'tabs.plan' },
  { name: 'Scan', Icon: BarkodIkonu, labelKey: 'tabs.scan' },
  { name: 'Announcements', Icon: DuyuruIkonu, labelKey: 'tabs.announcements' },
  { name: 'Profile', Icon: ProfilIkonu, labelKey: 'tabs.profile' },
];

export const CENTER_TAB: keyof TabParamList = 'Scan';
const CENTER_SIZE = 58;

export function AltGezinme({ state, navigation }: BottomTabBarProps): React.JSX.Element {
  const styles = useStyles();
  const { palette: colors } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[styles.bar, { paddingBottom: Math.max(insets.bottom, space.xs) }]}
      accessibilityRole="tablist"
    >
      {state.routes.map((route, index) => {
        const item = TAB_ITEMS.find((tab) => tab.name === route.name);
        const focused = state.index === index;
        const label = item ? t(item.labelKey) : route.name;
        const color = focused ? colors.accent : colors.textMuted;
        const center = route.name === CENTER_TAB;
        const onPress = (): void => {
          const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) {
            navigation.navigate(route.name, center ? { mode: 'barcode' } : route.params);
          }
        };
        if (center) {
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={label}
              testID={`sekme-${route.name}`}
              style={styles.item}
              onPress={onPress}
            >
              <View style={styles.centerButton}>
                {item ? <item.Icon color={colors.onAction} size={28} /> : null}
              </View>
              <Text allowFontScaling style={[styles.label, styles.centerLabel]}>
                {label}
              </Text>
            </Pressable>
          );
        }
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={label}
            testID={`sekme-${route.name}`}
            style={styles.item}
            onPress={onPress}
          >
            {item ? <item.Icon color={color} size={22} /> : null}
            <Text allowFontScaling style={[styles.label, { color }, focused && styles.focused]}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    bar: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      backgroundColor: colors.surface,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      paddingTop: space.sm,
    },
    item: { flex: 1, minHeight: minTouch + 8, alignItems: 'center', justifyContent: 'flex-end', gap: 4 },
    label: { fontSize: 12, textAlign: 'center' },
    focused: { fontWeight: '700' },
    centerButton: {
      width: CENTER_SIZE,
      height: CENTER_SIZE,
      borderRadius: CENTER_SIZE / 2,
      marginTop: -18,
      backgroundColor: colors.action,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 4,
      borderColor: colors.surface,
      shadowColor: '#000',
      shadowOpacity: 0.2,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 3 },
      elevation: 6,
    },
    centerLabel: { color: colors.accent, fontWeight: '700' },
  }),
);
