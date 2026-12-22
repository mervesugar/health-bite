// mobile/src/screens/HomeScreen.tsx — E2, UI-3.1.2, NFR-5.4.2, FR-4.4.9, UI_SPEC D1–D2
/** Kişisel hızlı tarama, geçmiş ve taşınabilir asistan. UI-3.1.6 */
import { Text, themed, useTheme } from '../theme/Theme';
import { HomeProfiles } from '../components/HomeProfiles';
import { LinearGradient } from 'expo-linear-gradient';
import { formatDateTime } from '../utils/format';
import { useLibrary } from '../components/LocalLibrary';
import { Mark } from '../components/Mark';
import { useWindowDimensions } from 'react-native';
import { Camera, ReceiptText, Heart, Bell, ShoppingBasket, ClipboardList } from 'lucide-react-native';
import React, { useCallback, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, type CompositeScreenProps } from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Announcement } from '../api/types';
import { announcementsApi, productsApi } from '../api/endpoints';
import type { ScanItem } from '../api/types';
import { useProfiles } from '../auth/ProfilesContext';
import { LoadingRows } from '../components/LoadingRows';
import { HataBandi } from '../components/HataBandi';
import { Ayirici, Kart } from '../components/Kart';
import { BarkodIkonu, PlanIkonu } from '../components/Ikonlar';
import { TibbiUyari } from '../components/TibbiUyari';
import { UrunSatiri } from '../components/UrunSatiri';
import type { MainStackParamList, TabParamList } from '../navigation/types';
import { minTouch, typography } from '../theme/tokens';
import { errorMessage } from '../utils/errors';
import { summarize } from '../utils/results';

type Props = CompositeScreenProps<
  BottomTabScreenProps<TabParamList, 'Home'>,
  NativeStackScreenProps<MainStackParamList>
>;

const RECENT_LIMIT = 3;

export function HomeScreen({ navigation }: Props): React.JSX.Element {
  const styles = useStyles();
  const compact = useWindowDimensions().width < 355;
  const { palette: colors } = useTheme();
  const { t } = useTranslation();
  const { profiles, selectedIds } = useProfiles();
  const [match, setMatch] = useState<Announcement>();
  const nextCheck = useRef(0);
  const [scans, setScans] = useState<ScanItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { photos, favorites = [] } = useLibrary();
  const owner = profiles.find((p) => p.is_owner) ?? profiles[0];

  const selected = profiles.filter((p) => selectedIds.includes(p.id));
  const personal = selected.length === 1 && selected[0].is_owner;
  const firstName = owner?.name.trim().replace(/^./u, (c) => c.toLocaleUpperCase('tr-TR'));

  const load = useCallback(async () => {
    try {
      const response = await productsApi.scans();
      setScans(response.items.slice(0, RECENT_LIMIT));
      if (Date.now() >= nextCheck.current && announcementsApi?.list) {
        nextCheck.current = Date.now() + 60000;
        void announcementsApi.list({ mine: true, page: 1 }).then(page => {
          setMatch(page.last_import_at && !page.is_demo
            ? page.items.find(a => a.matched_brand && a.id > 0 && !/\(demo\)/i.test(a.company))
            : undefined);
        }).catch(() => setMatch(undefined));
      }
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={styles.topBar}>
        <Mark size={compact ? 30 : 40} />
        <Text
          style={[styles.brand, compact && { fontSize: 16 }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          {t('common.appName')}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('library.title')}
          style={[styles.history, { width: undefined, minWidth: 48, gap: 2 }]}
          onPress={() => navigation.navigate('Library')}
        >
          <Heart size={20} color={favorites.length ? colors.action : colors.text}
            fill={favorites.length ? colors.action : 'transparent'} />
          <Text style={{ fontSize: 11, fontWeight: '600' }}>{t('library.title')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('home.activity')}
          onPress={() => navigation.navigate('Activity')}
          style={styles.history}
        >
          <Bell size={23} color={colors.text} />
        </Pressable>
      </View>
      <View style={styles.safe}>
        <ScrollView contentContainerStyle={styles.content}>
          {owner?.name ? (
            <Text style={styles.greeting} accessibilityRole="header">
              {t('home.greeting', { name: firstName })}
            </Text>
          ) : null}
          <Text style={{ color: colors.textMuted, fontSize: 16, marginTop: -6, marginBottom: 6 }}>
            {t('home.morning')}
          </Text>
          <HomeProfiles
            add={() => navigation.navigate('AddMember')}
            manage={() => navigation.navigate('Profiles')}
            openOwner={() => navigation.navigate('Profile')}
          />
          <View style={styles.hero}>
            <View pointerEvents="none" style={styles.heroPhoto}>
              <Image
                source={require('../../assets/vegetables.jpg')}
                resizeMode="cover"
                style={{ width: '100%', height: '100%' }}
              />
              <LinearGradient
                colors={[colors.hero, colors.hero + '00']}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '35%' }}
              />
            </View>
            <View style={styles.heroCopy}>
              <Text style={styles.title}>{personal ? t('home.question') : t('home.groupQuestion')}</Text>
              <Text style={styles.guide}>
                {personal
                  ? t('home.guide')
                  : selected.length === 1
                    ? t('home.personGuide', { name: selected[0].name })
                    : t('home.groupGuide', { count: selected.length })}
              </Text>
              <Pressable
                testID="urun-tara"
                accessibilityRole="button"
                style={({ pressed }) => [styles.scan, pressed && styles.pressed]}
                onPress={() => navigation.navigate('Scan', { mode: 'barcode' })}
              >
                <BarkodIkonu color={colors.onAction} />
                <Text style={styles.scanLabel}>{t('home.scanProduct')}</Text>
              </Pressable>
            </View>
          </View>
          <View style={styles.row}>
            <Pressable
              accessibilityRole="button"
              style={styles.shortcut}
              onPress={() => navigation.navigate('Scan', { mode: 'receipt' })}
            >
              <ReceiptText size={22} color={colors.accent} />
              <Text style={styles.label}>{t('home.scanReceipt')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              style={styles.shortcut}
              onPress={() => navigation.navigate('Scan', { mode: 'meal' })}
            >
              <Camera size={22} color={colors.accent} />
              <Text style={styles.label}>{t('home.mealPhoto')}</Text>
            </Pressable>
          </View>
          {match && (
            <Pressable accessibilityRole="button" style={styles.entry}
              onPress={() => navigation.navigate('AnnouncementDetail', { id: match.id })}>
              <Bell size={22} color={colors.action} />
              <Text style={styles.label}>{t('home.brandAlert', { brand: match.brand })}</Text>
              <Text style={styles.arrow}>›</Text>
            </Pressable>
          )}
          <View style={styles.row}>
            <Text style={styles.section} accessibilityRole="header">
              {t('home.recentScans')}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('home.all')}
              style={styles.link}
              onPress={() => navigation.navigate('ScanHistory')}
            >
              <Text style={styles.linkText}>{t('home.all')}</Text>
            </Pressable>
          </View>
          {error ? <HataBandi message={error} onRetry={load} /> : null}
          {!scans && !error && <LoadingRows label={t('home.recentScans')} />}
          {scans?.length === 0 && !error && (
            <Pressable
              accessibilityRole="button"
              onPress={() => navigation.navigate('Scan', { mode: 'barcode' })}
              style={[
                styles.entry,
                { borderBottomWidth: 0, backgroundColor: colors.surface, padding: 15, borderRadius: 16 },
              ]}
            >
              <BarkodIkonu color={colors.action} />
              <View style={{ flex: 1, gap: 5 }}>
                <Text style={{ color: colors.textMuted }}>{t('home.noScans')}</Text>
                <Text style={styles.linkText}>{t('library.first')}</Text>
              </View>
              <Text style={styles.arrow}>›</Text>
            </Pressable>
          )}
          {scans && scans.length > 0 ? (
            <Kart>
              {scans.map((scan, index) => (
                <View key={scan.scan_id}>
                  {index > 0 ? <Ayirici /> : null}
                  <UrunSatiri
                    photo={photos['product.' + scan.product_id]}
                    title={scan.product_name ?? t('common.unknownProduct')}
                    subtitle={
                      scan.profiles.length > 1 ? summarize(scan.profiles) : formatDateTime(scan.scanned_at)
                    }
                    result={scan.result}
                    onPress={
                      scan.product_id
                        ? () =>
                            navigation.navigate('ProductResult', { productId: scan.product_id ?? undefined })
                        : undefined
                    }
                  />
                </View>
              ))}
            </Kart>
          ) : null}
          <Pressable
            accessibilityRole="button"
            style={styles.entry}
            onPress={() => navigation.navigate('Plan')}
          >
            <PlanIkonu color={colors.primary} />
            <Text style={styles.label}>{t('home.plan')}</Text>
            <Text style={styles.arrow}>›</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            style={styles.entry}
            onPress={() => navigation.navigate('Receipts')}
          >
            <ReceiptText size={22} color={colors.accent} />
            <Text style={styles.label}>{t('home.receipts')}</Text>
            <Text style={styles.arrow}>›</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.entry} onPress={() => navigation.navigate('ShoppingList')}>
            <ShoppingBasket size={22} color={colors.primary} />
            <Text style={styles.label}>{t('home.shoppingShortcut')}</Text>
            <Text style={styles.arrow}>›</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.entry} onPress={() => navigation.navigate('Submissions')}>
            <ClipboardList size={22} color={colors.primary} />
            <Text style={styles.label}>{t('product.reviewTitle')}</Text>
            <Text style={styles.arrow}>›</Text>
          </Pressable>
          {scans?.length ? <TibbiUyari /> : null}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingLeft: 12,
      paddingRight: 16,
      paddingVertical: 6,
      gap: 4,
      backgroundColor: colors.surface,
    },
    history: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
    brand: { ...typography.section, flex: 1, color: colors.primary, letterSpacing: -0.6 },
    content: { padding: 20, gap: 12, paddingBottom: 88 },
    greeting: { ...typography.title, color: colors.primary, letterSpacing: -0.8 },
    hero: {
      overflow: 'hidden',
      backgroundColor: colors.hero,
      borderRadius: 22,
    },
    heroPhoto: { position: 'absolute', right: 0, top: 0, bottom: 0, width: '48%' },
    heroCopy: {
      width: '58%',
      paddingLeft: 16,
      paddingVertical: 18,
      gap: 8,
    },
    title: { ...typography.section, color: colors.text },
    guide: { ...typography.body, lineHeight: 22, color: colors.primary },
    scan: {
      flexDirection: 'row',
      paddingVertical: 12,
      alignSelf: 'flex-start',
      alignItems: 'center',
      gap: 10,
      marginTop: 8,
      backgroundColor: colors.action,
      paddingHorizontal: 14,
      minHeight: 52,
      borderRadius: 14,
    },
    pressed: { opacity: 0.85 },
    scanLabel: { flexShrink: 1, color: colors.onAction, fontWeight: '700', fontSize: 16 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    shortcut: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 12,
      minHeight: 60,
      backgroundColor: colors.surface,
      borderRadius: 15,
      borderColor: colors.border,
      borderWidth: StyleSheet.hairlineWidth,
    },
    label: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '600' },
    section: { ...typography.cardTitle, color: colors.text, flex: 1 },
    link: { minHeight: minTouch, justifyContent: 'center' },
    linkText: { fontWeight: '600', color: colors.action },
    entry: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      minHeight: 52,
      borderBottomColor: colors.border,
      borderBottomWidth: 1,
    },
    arrow: { color: colors.textMuted, fontSize: 24 },
  }),
);
