// mobile/src/screens/AnnouncementsScreen.tsx — E8, FR-4.10.1–4.10.7, BR-5.5.15, LR-6.2.8, D1, D8
/**
 * Bakanlık duyuruları: arama (≥2 karakter, aksansız), "Tümü | Benim alışverişlerim", süzgeçler
 * (tarih aralığı, ürün grubu, il), eşleşen duyuru kartı, kaynak satırı ve son aktarım tarihi.
 * Duyuru kartında uyum rozeti kullanılmaz; uygunsuzluk türü ayrı etiketle gösterilir (D8).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { announcementsApi, type AnnouncementQuery } from '../api/endpoints';
import type { Announcement, AnnouncementPage } from '../api/types';
import { Alan } from '../components/Alan';
import { BosDurum } from '../components/BosDurum';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { Kart } from '../components/Kart';
import type { MainStackParamList, TabParamList } from '../navigation/types';
import { colors, minTouch, radius, space, typography } from '../theme/tokens';
import { errorMessage } from '../utils/errors';
import { formatDate, formatDateTime, parseTurkishDate } from '../utils/format';

type Props = CompositeScreenProps<
  BottomTabScreenProps<TabParamList, 'Announcements'>,
  NativeStackScreenProps<MainStackParamList>
>;

function Etiket({ text }: { text: string }): React.JSX.Element {
  return (
    <View style={styles.tag}>
      <Text style={styles.tagText}>{text}</Text>
    </View>
  );
}

export function AnnouncementsScreen({ navigation }: Props): React.JSX.Element {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const [mine, setMine] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [group, setGroup] = useState('');
  const [province, setProvince] = useState('');
  const [page, setPage] = useState<AnnouncementPage | null>(null);
  const [pageNo, setPageNo] = useState(1);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const query: AnnouncementQuery = { page: pageNo };
    if (q.trim().length >= 2) {
      query.q = q.trim();
    }
    if (mine) {
      query.mine = true;
    }
    const from = parseTurkishDate(dateFrom);
    const to = parseTurkishDate(dateTo);
    if (from) {
      query.date_from = from;
    }
    if (to) {
      query.date_to = to;
    }
    if (group.trim()) {
      query.product_group = group.trim();
    }
    if (province.trim()) {
      query.province = province.trim();
    }
    try {
      setPage(await announcementsApi.list(query));
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [q, mine, dateFrom, dateTo, group, province, pageNo]);

  useEffect(() => {
    void load();
  }, [load]);

  const clearFilters = (): void => {
    setQ('');
    setDateFrom('');
    setDateTo('');
    setGroup('');
    setProvince('');
    setPageNo(1);
  };

  const filtersActive = Boolean(q.trim() || dateFrom || dateTo || group || province);
  const matched = page?.items.filter((a) => a.matched_brand) ?? [];
  const card = (a: Announcement): React.JSX.Element => (
    <Pressable key={a.id} onPress={() => navigation.navigate('AnnouncementDetail', { id: a.id })} accessibilityRole="button">
      <Kart style={styles.card}>
        <Text style={styles.cardTitle}>{a.nonconformity}</Text>
        <Text style={styles.muted}>
          {a.company} / {a.brand} · {a.product_name}
        </Text>
        <View style={styles.rowBetween}>
          <Etiket text={a.nonconformity_type} />
          <Text style={styles.muted}>{formatDate(a.announced_at)} ›</Text>
        </View>
      </Kart>
    </Pressable>
  );

  return (
    <Ekran header={<EkranBasligi title={t('announcements.title')} subtitle={t('announcements.subtitle')} />}>
      <Alan label={t('announcements.search')} value={q} onChangeText={(v) => { setQ(v); setPageNo(1); }} placeholder={t('announcements.searchPlaceholder')} />
      <View style={styles.row}>
        <View style={styles.segment}>
          {[false, true].map((value) => (
            <Pressable
              key={String(value)}
              onPress={() => { setMine(value); setPageNo(1); }}
              accessibilityRole="tab"
              accessibilityState={{ selected: mine === value }}
              style={[styles.segmentItem, mine === value && styles.segmentSelected]}
            >
              <Text style={[styles.segmentText, mine === value && styles.segmentTextSelected]}>
                {t(value ? 'announcements.mine' : 'announcements.all')}
              </Text>
            </Pressable>
          ))}
        </View>
        <Pressable onPress={() => setShowFilters((v) => !v)} accessibilityRole="button" accessibilityLabel={t('announcements.filters')} style={styles.filterButton}>
          <Text style={styles.filterIcon}>⚙︎</Text>
        </Pressable>
      </View>
      {showFilters ? (
        <Kart style={styles.card}>
          <Alan label={t('announcements.dateFrom')} value={dateFrom} onChangeText={setDateFrom} placeholder={t('profile.birthPlaceholder')} />
          <Alan label={t('announcements.dateTo')} value={dateTo} onChangeText={setDateTo} placeholder={t('profile.birthPlaceholder')} />
          <Alan label={t('announcements.productGroup')} value={group} onChangeText={setGroup} />
          <Alan label={t('announcements.province')} value={province} onChangeText={setProvince} />
          <Dugme label={t('announcements.clearFilters')} variant="link" onPress={clearFilters} />
        </Kart>
      ) : null}
      {error ? <HataBandi message={error} onRetry={load} /> : null}

      {page && !page.last_import_at ? (
        <BosDurum message={t('announcements.notLoaded')} actionLabel={t('announcements.openSource')} onAction={() => void Linking.openURL(page.source_url)} />
      ) : null}
      {page && page.last_import_at && page.items.length === 0 ? (
        mine && !filtersActive ? (
          <BosDurum message={t('announcements.noScans')} />
        ) : (
          <BosDurum message={t('announcements.noResults')} actionLabel={t('announcements.clearFilters')} onAction={clearFilters} />
        )
      ) : null}

      {matched.length > 0 ? (
        <Kart style={[styles.card, styles.matchCard]}>
          <Text style={styles.matchTitle}>🧾 {t('announcements.matchedTitle')}</Text>
          {matched.slice(0, 1).map((a) => (
            <View key={a.id} style={styles.gap}>
              <Text style={styles.cardTitle}>{a.product_name}</Text>
              <Text style={styles.body}>{t('announcements.matchedBrand', { brand: a.brand })}</Text>
              <Text style={styles.body}>{a.nonconformity}</Text>
              <Etiket text={a.nonconformity_type} />
              <Dugme label={t('announcements.read')} onPress={() => navigation.navigate('AnnouncementDetail', { id: a.id })} />
            </View>
          ))}
        </Kart>
      ) : null}

      {page && page.items.length > 0 ? (
        <>
          <Text style={styles.section}>{t('announcements.list')}</Text>
          {page.items.map(card)}
          <View style={styles.row}>
            <Dugme label={t('common.previous')} variant="secondary" disabled={pageNo <= 1} onPress={() => setPageNo((p) => p - 1)} style={styles.flex} />
            <Dugme label={t('common.next')} variant="secondary" disabled={pageNo >= page.total_pages} onPress={() => setPageNo((p) => p + 1)} style={styles.flex} />
          </View>
        </>
      ) : null}

      {page ? (
        <View style={styles.sourceRow}>
          <Pressable onPress={() => void Linking.openURL(page.source_url)} accessibilityRole="link">
            <Text style={styles.link}>{t('announcements.source', { source: page.source_name })}</Text>
          </Pressable>
          {page.last_import_at ? <Text style={styles.muted}>{t('announcements.lastImport', { date: formatDateTime(page.last_import_at) })}</Text> : null}
        </View>
      ) : null}
    </Ekran>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  segment: { flex: 1, flexDirection: 'row', borderRadius: radius.button, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', backgroundColor: colors.surface },
  segmentItem: { flex: 1, minHeight: minTouch, alignItems: 'center', justifyContent: 'center' },
  segmentSelected: { backgroundColor: colors.primary },
  segmentText: { color: colors.primary, fontWeight: '600' },
  segmentTextSelected: { color: colors.onPrimary },
  filterButton: { width: minTouch, height: minTouch, borderRadius: radius.button, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  filterIcon: { fontSize: 20, color: colors.primary },
  card: { padding: space.lg, gap: space.xs },
  matchCard: { borderColor: colors.primary, borderWidth: 2 },
  matchTitle: { ...typography.cardTitle, color: colors.primary },
  cardTitle: { ...typography.cardTitle, color: colors.primary },
  body: { fontSize: 15, color: colors.text },
  muted: { fontSize: 13, color: colors.textMuted },
  section: { ...typography.section, color: colors.text },
  tag: { alignSelf: 'flex-start', borderRadius: radius.chip, borderWidth: 1, borderColor: colors.textMuted, paddingHorizontal: space.sm, paddingVertical: 2 },
  tagText: { fontSize: 12, color: colors.text, fontWeight: '600' },
  sourceRow: { gap: space.xs, alignItems: 'center' },
  link: { color: colors.primary, fontWeight: '600', textDecorationLine: 'underline' },
});
