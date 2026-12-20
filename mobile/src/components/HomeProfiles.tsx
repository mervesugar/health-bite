// mobile/src/components/HomeProfiles.tsx — FR-4.5.1, FR-4.1.13, UI_SPEC D2
import React from 'react';
import { useLibrary } from './LocalLibrary';
import { Animated, Image, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Check, Plus, UsersRound } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useProfiles } from '../auth/ProfilesContext';
import { Text, themed, useTheme } from '../theme/Theme';

const shades = [
  ['#D9EEE5', '#165640'],
  ['#FCE2D0', '#823916'],
  ['#E8E3FA', '#54368B'],
  ['#DBEBF9', '#204F75'],
  ['#F9E0E9', '#863456'],
  ['#FAEDC6', '#694715'],
];

function ProfileFrame({ selected, children }: { selected: boolean; children: React.ReactNode }) {
  const styles = useStyles();
  const scale = React.useRef(new Animated.Value(1)).current;
  const prior = React.useRef(selected);
  React.useEffect(() => {
    if (selected && !prior.current) {
      scale.setValue(0.94);
      Animated.spring(scale, {
        toValue: 1,
        speed: 24,
        bounciness: 5,
        useNativeDriver: Platform.OS !== 'web',
      }).start();
    }
    prior.current = selected;
    return () => scale.stopAnimation();
  }, [selected, scale]);
  return (
    <Animated.View style={[styles.frame, selected && styles.active, { transform: [{ scale }] }]}>
      {children}
    </Animated.View>
  );
}
export function HomeProfiles({
  add,
  manage,
  openOwner,
}: {
  add: () => void;
  manage: () => void;
  openOwner: () => void;
}) {
  const { profiles, selectedIds, setSelectedIds } = useProfiles();
  const { palette } = useTheme();
  const styles = useStyles();
  const { t } = useTranslation();
  const { photos } = useLibrary();
  function choose(ids: number[]) {
    if (Platform.OS !== 'web')
      void import('expo-haptics').then((h) => h.selectionAsync()).catch(() => undefined);
    setSelectedIds(ids);
  }
  const ordered = [...profiles].sort((a, b) => Number(b.is_owner) - Number(a.is_owner));
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.strip}
      contentContainerStyle={styles.list}
    >
      {ordered.map((profile, index) => {
        const selected = selectedIds.includes(profile.id);
        const [backgroundColor, color] = shades[index % shades.length];
        const uri = photos['profile.' + profile.id];
        const name = profile.name.trim();
        const label = profile.is_owner ? t('profile.me') : profile.relation?.trim() || name;
        const initials = name
          .split(/\s+/)
          .slice(0, 2)
          .map((part) => part.slice(0, 1))
          .join('')
          .toLocaleUpperCase('tr-TR');
        return (
          <Pressable
            key={profile.id}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={label === name ? name : label + ' · ' + name}
            onPress={() => (profiles.length === 1 ? openOwner() : choose([profile.id]))}
            onLongPress={manage}
            accessibilityHint={t('home.manageHint')}
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}
          >
            <ProfileFrame selected={selected}>
              <View style={[styles.disk, { backgroundColor }]}>
                {uri ? (
                  <Image source={{ uri }} style={{ width: 52, height: 52, borderRadius: 26 }} />
                ) : (
                  <Text style={{ color, fontSize: initials.length > 1 ? 18 : 21, fontWeight: '700' }}>
                    {initials}
                  </Text>
                )}
              </View>
              {selected && (
                <View style={styles.tick}>
                  <Check color={palette.onAction} size={12} strokeWidth={3.5} />
                </View>
              )}
            </ProfileFrame>
            <Text numberOfLines={1} style={[styles.label, selected && styles.chosen]}>
              {label}
            </Text>
          </Pressable>
        );
      })}
      {profiles.length < 6 && (
        <Pressable accessibilityRole="button" onPress={add} style={styles.item}>
          <View style={styles.frame}>
            <View style={[styles.disk, styles.add]}>
              <Plus size={23} color={palette.textMuted} />
            </View>
          </View>
          <Text style={styles.label}>{t('health.addMember')}</Text>
        </Pressable>
      )}
      {profiles.length > 1 && (
        <Pressable
          accessibilityRole="button"
          onPress={() => choose([])}
          accessibilityState={{ selected: selectedIds.length === profiles.length }}
          style={styles.item}
        >
          <View style={styles.frame}>
            <View
              style={[
                styles.disk,
                selectedIds.length === profiles.length && { backgroundColor: palette.peach },
              ]}
            >
              <UsersRound size={23} color={palette.text} />
            </View>
          </View>
          <Text style={styles.label}>{t('home.everyProfile')}</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

const useStyles = themed((p) =>
  StyleSheet.create({
    strip: { marginHorizontal: -20, flexGrow: 0, flexShrink: 0 },
    list: { paddingHorizontal: 14, gap: 6, paddingBottom: 3 },
    item: { width: 76, alignItems: 'center', gap: 5 },
    frame: {
      width: 62,
      height: 62,
      borderRadius: 31,
      borderWidth: 2,
      borderColor: 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
    },
    active: { borderColor: p.coral },
    disk: {
      width: 52,
      height: 52,
      borderRadius: 26,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: p.iconTile,
    },
    tick: {
      position: 'absolute',
      bottom: -2,
      right: -2,
      width: 21,
      height: 21,
      borderRadius: 11,
      borderWidth: 2,
      borderColor: p.background,
      backgroundColor: p.action,
      alignItems: 'center',
      justifyContent: 'center',
    },
    label: { fontSize: 13, fontWeight: '600', color: p.textMuted, maxWidth: '100%' },
    chosen: { color: p.text, fontWeight: '700' },
    add: { borderStyle: 'dashed', borderWidth: 1.5, borderColor: p.textMuted, backgroundColor: p.surface },
    pressed: { opacity: 0.8, transform: [{ scale: 0.94 }] },
  }),
);
