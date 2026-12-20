// mobile/src/screens/ReceiptsScreen.tsx — FR-4.3.9–4.3.10, LOC-6.3.4
/** Fişlerim: aylık özet + fiş listesi (tarih, toplam, uygun olmayan ürün sayısı) ve silme. */
import { Text, themed, useTheme } from '../theme/Theme';
import { TibbiUyari } from '../components/TibbiUyari';
import React, { useCallback, useState } from 'react';
import { ChevronLeft, ChevronRight, ReceiptText } from 'lucide-react-native';
import { LoadingRows } from '../components/LoadingRows';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { receiptsApi } from '../api/endpoints';
import type { MonthlySummary, ReceiptListItem } from '../api/types';
import { BosDurum } from '../components/BosDurum';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { Ayirici, Kart } from '../components/Kart';
import { OnayPenceresi } from '../components/OnayPenceresi';
import { UrunSatiri } from '../components/UrunSatiri';
import type { MainStackParamList } from '../navigation/types';
import { space, typography } from '../theme/tokens';
import { errorMessage } from '../utils/errors';
import { formatDate, formatMoney } from '../utils/format';

type Props = NativeStackScreenProps<MainStackParamList, 'Receipts'>;

function receiptDay(row: ReceiptListItem) {
  if (row.receipt_date) return row.receipt_date;
  return new Date(Date.parse(row.uploaded_at) + 10800000).toISOString().slice(0, 10);
}
export function ReceiptsScreen({ navigation }: Props): React.JSX.Element {
  const styles = useStyles();
  const { palette: colors } = useTheme();
  const { t } = useTranslation();
  const [items, setItems] = useState<ReceiptListItem[] | null>(null);
  const [summary, setSummary] = useState<MonthlySummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<ReceiptListItem | null>(null);

  const now = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 7);
  const [latest, setLatest] = useState<string | null>(null);
  const [month, setMonth] = useState(now);
  const request = React.useRef(0);
  const shift = (delta: number) => {
    const date = new Date(month + '-01T12:00:00Z');
    date.setUTCMonth(date.getUTCMonth() + delta);
    setMonth(date.toISOString().slice(0, 7));
  };
  const load = useCallback(async () => {
    const id = ++request.current;
    setItems(null);
    setError(null);
    setSummary(null);
    try {
      const [list, monthly] = await Promise.all([receiptsApi.list(1, month), receiptsApi.monthly(month)]);
      const rows = [...list.items];
      for (let page = 2; page <= list.total_pages; page++) {
        if (request.current !== id) return;
        rows.push(...(await receiptsApi.list(page, month)).items);
      }
      if (request.current !== id) return;
      setItems(rows.filter((x) => receiptDay(x).startsWith(month)));
      setLatest(list.latest_month ?? null);
      setSummary(monthly);
      setError(null);
    } catch (e) {
      if (request.current === id) setError(errorMessage(e));
    }
  }, [month]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const weeks = Array.from({ length: 5 }, () => 0);
  for (const row of items ?? []) {
    const day = Number(receiptDay(row).slice(8, 10));
    weeks[Math.floor((day - 1) / 7)] += row.receipt_total ?? 0;
  }
  const days = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  const max = Math.max(...weeks, 1);
  return (
    <Ekran header={<EkranBasligi title={t('receipt.listTitle')} onBack={navigation.goBack} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.previous')}
          style={styles.monthButton}
          onPress={() => shift(-1)}
        >
          <ChevronLeft color={colors.primary} />
        </Pressable>
        <Text style={styles.title}>
          {new Date(month + '-01T12:00:00Z').toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' })}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.next')}
          style={[styles.monthButton, month >= now && { opacity: 0.35 }]}
          disabled={month >= now}
          onPress={() => shift(1)}
        >
          <ChevronRight color={colors.primary} />
        </Pressable>
      </View>
      {error ? <HataBandi message={error} onRetry={load} /> : null}
      {!items && !error && <LoadingRows label={t('common.loading')} />}
      {summary && items?.length ? (
        <Kart style={styles.pad}>
          <Text style={styles.title}>{t('receipt.overview')}</Text>
          <Text style={{ color: colors.text, fontSize: 30, fontWeight: '700' }}>
            {formatMoney(summary.total_spend)}
          </Text>
          {items?.length ? (
            <View style={{ gap: 10, marginVertical: 12 }}>
              <Text style={{ fontWeight: '600' }}>{t('receipt.weeks')}</Text>
              {weeks.map((value, i) =>
                7 * i >= days ? null : (
                  <View
                    key={i}
                    style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}
                  >
                    <Text style={{ width: 48, fontSize: 12 }}>
                      {1 + 7 * i}–{Math.min(days, 7 * i + 7)}
                    </Text>
                    <View style={{ flex: 1, backgroundColor: colors.iconTile, borderRadius: 6 }}>
                      <View
                        style={{
                          width: `${(100 * value) / max}%`,
                          height: 12,
                          borderRadius: 6,
                          backgroundColor: colors.action,
                        }}
                      />
                    </View>
                    <Text style={{ fontSize: 13 }}>{formatMoney(value)}</Text>
                  </View>
                ),
              )}
            </View>
          ) : null}
          {summary.receipt_count > 0 && (
            <Text style={styles.body}>
              {t('receipt.avg')} · {formatMoney(summary.total_spend / summary.receipt_count)}
            </Text>
          )}

          <Text style={[styles.danger, summary.unsuitable_spend === 0 && { color: colors.textMuted }]}>
            {t('receipt.unsuitableSpend', { amount: formatMoney(summary.unsuitable_spend) })}
          </Text>
        </Kart>
      ) : null}
      {items?.length === 0 && latest && latest !== month ? (
        <Dugme
          label={t('receipt.latest', { date: latest.split('-').reverse().join('.') })}
          onPress={() => setMonth(latest)}
          variant="link"
        />
      ) : null}
      {items && items.length === 0 ? (
        <BosDurum
          icon={ReceiptText}
          detail={t('receipt.guide')}
          message={t('receipt.empty')}
          actionLabel={t('home.scanReceipt')}
          onAction={() => navigation.navigate('Tabs', { screen: 'Scan', params: { mode: 'receipt' } })}
        />
      ) : null}
      {items && items.length > 0 ? (
        <Kart>
          {items.map((item, index) => (
            <View key={item.id}>
              {index > 0 ? <Ayirici /> : null}
              <UrunSatiri
                icon="🧾"
                title={formatDate(receiptDay(item))}
                subtitle={t('receipt.unsuitableCount', { count: item.unsuitable_count })}
                price={item.receipt_total !== null ? formatMoney(item.receipt_total) : null}
                onPress={() => navigation.navigate('ReceiptResult', { receiptId: item.id })}
              />
              <Dugme
                label={t('common.delete')}
                variant="link"
                style={styles.del}
                onPress={() => setToDelete(item)}
              />
            </View>
          ))}
        </Kart>
      ) : null}
      {items?.length ? (
        <>
          <Dugme
            label={t('home.scanReceipt')}
            onPress={() => navigation.navigate('Tabs', { screen: 'Scan', params: { mode: 'receipt' } })}
          />
          <TibbiUyari />
        </>
      ) : null}
      <OnayPenceresi
        visible={toDelete !== null}
        title={t('receipt.deleteTitle')}
        message={t('receipt.deleteMessage')}
        confirmLabel={t('common.delete')}
        destructive
        onCancel={() => setToDelete(null)}
        onConfirm={async () => {
          if (toDelete) {
            try {
              await receiptsApi.remove(toDelete.id);
            } catch (e) {
              setError(errorMessage(e));
            }
          }
          setToDelete(null);
          await load();
        }}
      />
    </Ekran>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    monthButton: {
      width: 48,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderRadius: 16,
    },
    pad: { padding: space.lg, gap: space.xs },
    title: { ...typography.cardTitle, color: colors.text },
    body: { fontSize: 15, color: colors.text },
    danger: { fontSize: 15, color: colors.danger, fontWeight: '600' },
    del: { paddingHorizontal: space.lg },
  }),
);
