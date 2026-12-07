// mobile/src/screens/HomeScreen.tsx — E2, UI-3.1.2, NFR-5.4.2, FR-4.4.9, UI_SPEC D1–D2
/**
 * Ana Sayfa: selam, aile üyeleri özeti (D2), "Ürün tara" + "Fiş tara" + "Yemek fotoğrafı"
 * hızlı erişimleri ve sohbet çubuğu (UI-3.1.2: ≤2 dokunuş), son taramalar.
 * Zil (D1) uygulama içi son sonuçlar listesini açar; push bildirim yoktur (CI-3.4.14).
 */
import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, type CompositeScreenProps } from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { SafeAreaView } from 'react-native-safe-area-context';

import { productsApi } from '../api/endpoints';
import type { ScanItem } from '../api/types';
import { useProfiles } from '../auth/ProfilesContext';
import { BosDurum } from '../components/BosDurum';
import { Dugme } from '../components/Dugme';
import { HataBandi } from '../components/HataBandi';
import { Ayirici, Kart } from '../components/Kart';
import { ProfilCipi } from '../components/ProfilCipi';
import { UrunSatiri } from '../components/UrunSatiri';
import type { MainStackParamList, TabParamList } from '../navigation/types';
import { colors, minTouch, radius, screenPadding, space, typography } from '../theme/tokens';
import { errorMessage } from '../utils/errors';
import { summarize } from '../utils/results';

type Props = CompositeScreenProps<
  BottomTabScreenProps<TabParamList, 'Home'>,
  NativeStackScreenProps<MainStackParamList>
>;

const RECENT_LIMIT = 5;

export function HomeScreen({ navigation }: Props): React.JSX.Element {
  const { t } = useTranslation();
  const { profiles } = useProfiles();
  const [scans, setScans] = useState<ScanItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const owner = profiles.find((p) => p.is_owner) ?? profiles[0];

  const load = useCallback(async () => {
    try {
      const response = await productsApi.scans();
      setScans(response.items.slice(0, RECENT_LIMIT));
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
        <View style={styles.logo}>
          <Text style={styles.logoText}>🍃</Text>
        </View>
        <Text style={styles.appName}>{t('common.appName')}</Text>
        <Pressable
          onPress={() => navigation.navigate('ScanHistory')}
          accessibilityRole="button"
          accessibilityLabel={t('home.notifications')}
          style={styles.bell}
        >
          <Text style={styles.bellIcon}>🔔</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.greeting} accessibilityRole="header">
          {t('home.greeting', { name: owner?.name ?? '' })}
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {profiles.map((p) => (
            <ProfilCipi key={p.id} label={p.is_owner ? t('profile.me') : p.name} onPress={() => navigation.navigate('Profile')} />
          ))}
        </ScrollView>
        <Dugme
          label={t('home.scanProduct')}
          icon="▥"
          height={64}
          onPress={() => navigation.navigate('Scan', { mode: 'barcode' })}
          testID="urun-tara"
        />
        <View style={styles.twoCol}>
          <Dugme label={t('home.scanReceipt')} icon="🧾" variant="secondary" style={styles.flex} onPress={() => navigation.navigate('Scan', { mode: 'receipt' })} />
          <Dugme label={t('home.mealPhoto')} icon="📷" variant="secondary" style={styles.flex} onPress={() => navigation.navigate('Scan', { mode: 'meal' })} />
        </View>
        <Text style={styles.section} accessibilityRole="header">
          {t('home.recentScans')}
        </Text>
        {error ? <HataBandi message={error} onRetry={load} /> : null}
        {scans && scans.length === 0 ? <BosDurum message={t('home.noScans')} /> : null}
        {scans && scans.length > 0 ? (
          <Kart>
            {scans.map((scan, index) => (
              <View key={scan.scan_id}>
                {index > 0 ? <Ayirici /> : null}
                <UrunSatiri
                  title={scan.product_name ?? t('common.unknownProduct')}
                  subtitle={summarize(scan.profiles)}
                  result={scan.result}
                  onPress={scan.product_id ? () => navigation.navigate('ProductResult', { productId: scan.product_id ?? undefined }) : undefined}
                />
              </View>
            ))}
          </Kart>
        ) : null}
        <Dugme label={t('home.receipts')} variant="link" onPress={() => navigation.navigate('Receipts')} />
      </ScrollView>
      <Pressable
        style={styles.chatBar}
        onPress={() => navigation.navigate('Chat')}
        accessibilityRole="button"
        accessibilityLabel={t('home.askPlaceholder')}
      >
        <Text style={styles.chatIcon}>💬</Text>
        <Text style={styles.chatPlaceholder}>{t('home.askPlaceholder')}</Text>
        <View style={styles.send}>
          <Text style={styles.sendIcon}>↑</Text>
        </View>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    paddingHorizontal: screenPadding,
    minHeight: 56,
    gap: space.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  logo: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.iconTile, alignItems: 'center', justifyContent: 'center' },
  logoText: { fontSize: 18 },
  appName: { ...typography.section, color: colors.primary, flex: 1 },
  bell: { width: minTouch, height: minTouch, alignItems: 'center', justifyContent: 'center' },
  bellIcon: { fontSize: 20 },
  content: { padding: screenPadding, gap: space.lg, paddingBottom: space.xxl },
  greeting: { ...typography.title, color: colors.primary },
  twoCol: { flexDirection: 'row', gap: space.md },
  flex: { flex: 1 },
  section: { ...typography.section, color: colors.text },
  chatBar: {
    flexDirection: 'row',
    alignItems: 'center',
    margin: screenPadding,
    marginTop: 0,
    paddingLeft: space.lg,
    paddingRight: space.xs,
    minHeight: 52,
    borderRadius: radius.chip,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    gap: space.sm,
  },
  chatIcon: { fontSize: 18 },
  chatPlaceholder: { flex: 1, color: colors.textMuted, fontSize: 15 },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  sendIcon: { color: colors.onPrimary, fontSize: 20, fontWeight: '700' },
});
