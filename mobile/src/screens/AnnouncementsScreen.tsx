// mobile/src/screens/AnnouncementsScreen.tsx — E8, FR-4.10.1–4.10.7, BR-5.5.15, LR-6.2.8, D1, D8
/**
 * Bakanlık duyuruları: arama (≥2 karakter, aksansız), "Tümü | Benim alışverişlerim", süzgeçler
 * (tarih aralığı, ürün grubu, il), eşleşen duyuru kartı, kaynak satırı ve son aktarım tarihi.
 * Duyuru kartında uyum rozeti kullanılmaz; uygunsuzluk türü ayrı etiketle gösterilir (D8).
 */
import { SlidersHorizontal, Megaphone } from 'lucide-react-native';
import { LoadingRows } from '../components/LoadingRows';
import { Text, themed, useTheme } from '../theme/Theme';
import React, { useCallback, useEffect, useState } from 'react';
import { useMinistryLink } from '../utils/announcementSource';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useIsFocused, type CompositeScreenProps } from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { announcementsApi, type AnnouncementQuery } from '../api/endpoints';
import type { Announcement, AnnouncementPage } from '../api/types';
import { DateField } from '../components/DateField';
import { Alan } from '../components/Alan';
import { BosDurum } from '../components/BosDurum';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { Kart } from '../components/Kart';
import type { MainStackParamList, TabParamList } from '../navigation/types';
import { minTouch, radius, space, typography } from '../theme/tokens';
import { errorMessage } from '../utils/errors';
import { formatDate, formatDateTime, parseTurkishDate } from '../utils/format';

type Props = CompositeScreenProps<
  BottomTabScreenProps<TabParamList, 'Announcements'>,
  NativeStackScreenProps<MainStackParamList>
>;

function Etiket({ text }: { text: string }): React.JSX.Element {
  const styles = useStyles();
  return (
    <View style={styles.tag}>
      <Text style={styles.tagText}>{text}</Text>
    </View>
  );
}

export function AnnouncementsScreen({ navigation }: Props): React.JSX.Element {
  const styles = useStyles();
  const { t } = useTranslation();
  const { openMinistry, checking } = useMinistryLink();
  const { palette: colors } = useTheme();
  const focused = useIsFocused();
  const request = React.useRef(0);
  const [q, setQ] = useState('');
  const [showSamples, setShowSamples] = useState(false);
  const [mine, setMine] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [group, setGroup] = useState('');
  const [province, setProvince] = useState('');
  const [page, setPage] = useState<AnnouncementPage | null>(null);
  const [pageNo, setPageNo] = useState(1);
  const [error, setError] = useState<string | null>(null);

  const normalize = (v: string) =>
    v
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/ı/g, 'i');
  const cities = t('announcements.cities', { returnObjects: true }) as string[];
  const suggestions = province.trim()
    ? cities.filter((c) => normalize(c).startsWith(normalize(province)) && c !== province).slice(0, 4)
    : [];
  const filterCount = [dateFrom, dateTo, province, group].filter((v) => v.trim()).length;
  const fromDate = parseTurkishDate(dateFrom),
    toDate = parseTurkishDate(dateTo);
  const badDate = Boolean(
    (dateFrom.trim() && !fromDate) || (dateTo.trim() && !toDate) || (fromDate && toDate && fromDate > toDate),
  );
  const [refreshing, setRefreshing] = useState(false);
  const [report, setReport] = useState('');
  const load = useCallback(async (previous?: AnnouncementPage) => {
    const id = ++request.current;
    setRefreshing(!!previous);
    setReport('');
    if (badDate) {
      setPage(null);
      setError(null);
      return;
    }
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
      const response = await announcementsApi.list(query);
      // Older servers may return synthetic rows as a regular import.
      const next = response.is_demo || (response.items.length > 0 && response.items.every(a => /\(demo\)/i.test(a.company)))
        ? { ...response, items: [], total: 0, total_pages: 0, last_import_at: null }
        : response;
      if (id !== request.current) return;
      if (previous) {
        const same = JSON.stringify(previous.items) === JSON.stringify(next.items) &&
          previous.total === next.total && previous.last_import_at === next.last_import_at;
        setReport(!next.last_import_at ? 'announcements.noImport' :
          same ? 'announcements.unchanged' : 'announcements.updated');
      }
      setPage(next);
      setError(null);
    } catch (e) {
      if (id === request.current) setError(errorMessage(e));
    } finally {
      if (id === request.current) setRefreshing(false);
    }
  }, [badDate, q, mine, dateFrom, dateTo, group, province, pageNo]);

  useEffect(() => {
    if (!focused) return;
    setPage(null);
    setError(null);
    const timer = setTimeout(() => void load(), q || group || province || dateFrom || dateTo ? 320 : 0);
    return () => {
      clearTimeout(timer);
      request.current++;
    };
  }, [load, focused]);

  const clearFilters = (): void => {
    setQ('');
    setDateFrom('');
    setDateTo('');
    setGroup('');
    setProvince('');
    setPageNo(1);
  };

  const filtersActive = Boolean(q.trim() || dateFrom || dateTo || group || province);
  const demo =
    process.env.EXPO_PUBLIC_PRESENTATION === 'true' &&
    page &&
    !page.last_import_at &&
    !page.items.length &&
    !mine;
  const samples = demo
    ? (t('announcements.samples', { returnObjects: true }) as Omit<Announcement, 'source_url'>[])
        .filter(
          (a) =>
            (!fromDate || a.announced_at >= fromDate) &&
            (!toDate || a.announced_at <= toDate) &&
            (q.trim().length < 2 ||
              normalize([a.brand, a.product_name, a.company].join(' ')).includes(normalize(q))) &&
            normalize(a.province ?? '').includes(normalize(province)) &&
            normalize(a.product_group ?? '').includes(normalize(group)),
        )
        .map((a) => ({ ...a, source_url: page.source_url }))
    : [];
  const matched = page?.items.filter((a) => a.matched_brand) ?? [];
  const card = (a: Announcement): React.JSX.Element => (
    <Pressable
      key={a.id}
      onPress={() =>
        navigation.navigate('AnnouncementDetail', { id: a.id, sample: a.id < 0 ? a : undefined })
      }
      accessibilityRole="button"
    >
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
    <Ekran
      assistantSpace
      header={
        <EkranBasligi
          title={t('announcements.title')}
          subtitle={demo ? t('announcements.samplesTitle') : t('announcements.subtitle')}
        />
      }
    >
      <Alan
        search
        hint={q.trim().length === 1 ? t('announcements.short') : undefined}
        label={t('announcements.search')}
        value={q}
        onChangeText={(v) => {
          setQ(v);
          setPageNo(1);
        }}
        placeholder={t('announcements.searchPlaceholder')}
      />
      <View style={styles.row}>
        <View style={styles.segment}>
          {[false, true].map((value) => (
            <Pressable
              key={String(value)}
              onPress={() => {
                setMine(value);
                setPageNo(1);
              }}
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
        <Pressable
          onPress={() => setShowFilters((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={t('announcements.filters')}
          accessibilityState={{ expanded: showFilters }}
          style={[
            styles.filterButton,
            showFilters || dateFrom || dateTo || group || province ? { backgroundColor: colors.peach } : null,
          ]}
        >
          <SlidersHorizontal size={21} color={colors.primary} />
          {filterCount ? <Text>{filterCount}</Text> : null}
        </Pressable>
      </View>
      {badDate && !showFilters ? (
        <Text accessibilityRole="alert">{t('announcements.invalidRange')}</Text>
      ) : null}
      {showFilters ? (
        <Kart style={styles.card}>
          <DateField
            label={t('announcements.dateFrom')}
            value={dateFrom}
            onChangeText={(v) => {
              setDateFrom(v);
              setPageNo(1);
            }}
          />
          <DateField
            label={t('announcements.dateTo')}
            value={dateTo}
            onChangeText={(v) => {
              setDateTo(v);
              setPageNo(1);
            }}
          />
          {badDate ? <Text accessibilityRole="alert">{t('announcements.invalidRange')}</Text> : null}
          <Alan
            label={t('announcements.productGroup')}
            value={group}
            onChangeText={(v) => {
              setGroup(v);
              setPageNo(1);
            }}
          />
          <Alan
            label={t('announcements.province')}
            value={province}
            onChangeText={(v) => {
              setProvince(v);
              setPageNo(1);
            }}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {suggestions.map((city) => (
              <Pressable
                key={city}
                style={{ padding: 12, minHeight: 44 }}
                accessibilityRole="button"
                onPress={() => {
                  setProvince(city);
                  setPageNo(1);
                }}
              >
                <Text>{city}</Text>
              </Pressable>
            ))}
          </View>
          {page && !badDate ? (
            <Text accessibilityLiveRegion="polite">
              {t('announcements.resultCount', { count: demo ? samples.length : page.total })}
            </Text>
          ) : null}
          <Dugme label={t('announcements.clearFilters')} variant="link" onPress={clearFilters} />
        </Kart>
      ) : null}
      {error ? <HataBandi message={error} onRetry={() => void load()} /> : null}

      {!badDate && !page && !error && <LoadingRows label={t('common.loading')} />}
      {demo ? (
        <>
          <Text style={styles.muted}>{t('announcements.samplesNote')}</Text>
          <Dugme variant="secondary" label={t(showSamples ? 'announcements.collapse' : 'announcements.preview')}
            onPress={() => setShowSamples(value => !value)} />
          {showSamples && samples.map(card)}
          {showSamples && !samples.length && (
            <BosDurum
              icon={Megaphone}
              message={t('announcements.noResults')}
              actionLabel={t('announcements.clearFilters')}
              onAction={clearFilters}
            />
          )}
        </>
      ) : page && !page.last_import_at ? (
        <BosDurum
          icon={Megaphone}
          message={t('announcements.notLoaded')}
          actionLabel={t('announcements.openSource')}
          onAction={openMinistry}
        />
      ) : null}
      {page && page.last_import_at && page.items.length === 0 ? (
        mine && !filtersActive ? (
          <BosDurum
            icon={Megaphone}
            message={t('announcements.noScans')}
            actionLabel={t('announcements.all')}
            onAction={() => {
              setMine(false);
              setPageNo(1);
            }}
          />
        ) : (
          <BosDurum
            icon={Megaphone}
            message={t('announcements.noResults')}
            actionLabel={t('announcements.clearFilters')}
            onAction={clearFilters}
          />
        )
      ) : null}

      {matched.length > 0 ? (
        <Kart style={[styles.card, styles.matchCard]}>
          <Text style={styles.matchTitle}>{t('announcements.matchedTitle')}</Text>
          {matched.slice(0, 1).map((a) => (
            <View key={a.id} style={styles.gap}>
              <Text style={styles.cardTitle}>{a.product_name}</Text>
              <Text style={styles.body}>{t('announcements.matchedBrand', { brand: a.brand })}</Text>
              <Text style={styles.body}>{a.nonconformity}</Text>
              <Etiket text={a.nonconformity_type} />
              <Dugme
                label={t('announcements.read')}
                onPress={() => navigation.navigate('AnnouncementDetail', { id: a.id })}
              />
            </View>
          ))}
        </Kart>
      ) : null}

      {page && page.items.length > 0 ? (
        <>
          <Text style={styles.section}>{t('announcements.list')}</Text>
          {page.items.map(card)}
          <View style={styles.row}>
            <Dugme
              label={t('common.previous')}
              variant="secondary"
              disabled={pageNo <= 1}
              onPress={() => setPageNo((p) => p - 1)}
              style={styles.flex}
            />
            <Dugme
              label={t('common.next')}
              variant="secondary"
              disabled={pageNo >= page.total_pages}
              onPress={() => setPageNo((p) => p + 1)}
              style={styles.flex}
            />
          </View>
        </>
      ) : null}

      {page && (
        <Dugme
          variant="link"
          label={t(refreshing ? 'common.loading' : 'announcements.reload')}
          disabled={refreshing}
          onPress={() => void load(page)}
        />
      )}
      {page ? (
        <View style={styles.sourceRow}>
          {!!report && <Text accessibilityLiveRegion="polite" style={styles.muted}>{t(report)}</Text>}
          <Pressable disabled={checking} onPress={openMinistry} accessibilityRole="link">
            <Text style={styles.link}>
              {checking ? t('announcements.checking') : demo ? t('announcements.official') : t('announcements.source', { source: page.source_name })}
            </Text>
          </Pressable>
          {page.last_import_at ? (
            <Text style={styles.muted}>
              {t('announcements.lastImport', { date: formatDateTime(page.last_import_at) })}
            </Text>
          ) : null}
        </View>
      ) : null}
    </Ekran>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    flex: { flex: 1 },
    gap: { gap: space.sm },
    row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
    rowBetween: {
      flexWrap: 'wrap',
      gap: 8,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    segment: {
      flex: 1,
      flexDirection: 'row',
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: 'hidden',
      backgroundColor: colors.surface,
    },
    segmentItem: { flex: 1, minHeight: minTouch, alignItems: 'center', justifyContent: 'center' },
    segmentSelected: { backgroundColor: colors.primary },
    segmentText: { color: colors.primary, fontWeight: '600' },
    segmentTextSelected: { color: colors.onPrimary },
    filterButton: {
      width: minTouch,
      height: minTouch,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
    },
    filterIcon: { fontSize: 20, color: colors.primary },
    card: { padding: space.lg, gap: space.xs },
    matchCard: { borderColor: colors.border, borderLeftColor: colors.action, borderLeftWidth: 4 },
    matchTitle: { ...typography.cardTitle, color: colors.primary },
    cardTitle: { ...typography.cardTitle, color: colors.primary },
    body: { fontSize: 15, color: colors.text },
    muted: { fontSize: 13, color: colors.textMuted },
    section: { ...typography.section, color: colors.text },
    tag: {
      flexShrink: 1,
      alignSelf: 'flex-start',
      borderRadius: radius.chip,
      borderWidth: 1,
      borderColor: colors.textMuted,
      paddingHorizontal: space.sm,
      paddingVertical: 2,
    },
    tagText: { fontSize: 12, color: colors.text, fontWeight: '600' },
    sourceRow: { gap: space.xs, alignItems: 'center' },
    link: { color: colors.accent, fontWeight: '600', textDecorationLine: 'underline' },
  }),
);
