// mobile/src/navigation/AltGezinme.tsx — UI-3.1.1, UI-3.1.15, UI_SPEC §2
/**
 * Alt gezinme çubuğu: 5 sekme (Ana Sayfa, Tara, Planım, Duyurular, Profil).
 * Etkin sekme lacivert + kalın; her sekme en az 48 dp ve erişilebilirlik etiketli.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, minTouch, space } from '../theme/tokens';
import type { TabParamList } from './types';

export const TAB_ITEMS: { name: keyof TabParamList; icon: string; labelKey: string }[] = [
  { name: 'Home', icon: '⌂', labelKey: 'tabs.home' },
  { name: 'Scan', icon: '▥', labelKey: 'tabs.scan' },
  { name: 'Plan', icon: '☰', labelKey: 'tabs.plan' },
  { name: 'Announcements', icon: '⚑', labelKey: 'tabs.announcements' },
  { name: 'Profile', icon: '☺', labelKey: 'tabs.profile' },
];

export function AltGezinme({ state, navigation }: BottomTabBarProps): React.JSX.Element {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, space.xs) }]} accessibilityRole="tablist">
      {state.routes.map((route, index) => {
        const item = TAB_ITEMS.find((tab) => tab.name === route.name);
        const focused = state.index === index;
        const label = item ? t(item.labelKey) : route.name;
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={label}
            testID={`sekme-${route.name}`}
            style={styles.item}
            onPress={() => {
              const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) {
                navigation.navigate(route.name, route.params);
              }
            }}
          >
            <Text style={[styles.icon, { color: focused ? colors.primary : colors.textMuted }]}>{item?.icon}</Text>
            <Text
              numberOfLines={1}
              style={[styles.label, { color: focused ? colors.primary : colors.textMuted }, focused && styles.focused]}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: space.xs,
  },
  item: { flex: 1, minHeight: minTouch + 8, alignItems: 'center', justifyContent: 'center', gap: 2 },
  icon: { fontSize: 20 },
  label: { fontSize: 12 },
  focused: { fontWeight: '700' },
});
