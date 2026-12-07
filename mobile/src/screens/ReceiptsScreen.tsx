// mobile/src/screens/ReceiptsScreen.tsx — FR-4.3.9–4.3.10, LOC-6.3.4
/** Fişlerim: aylık özet + fiş listesi (tarih, toplam, uygun olmayan ürün sayısı) ve silme. */
import React, { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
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
import { colors, space, typography } from '../theme/tokens';
import { errorMessage } from '../utils/errors';
import { formatDate, formatMoney } from '../utils/format';

type Props = NativeStackScreenProps<MainStackParamList, 'Receipts'>;

export function ReceiptsScreen({ navigation }: Props): React.JSX.Element {
  const { t } = useTranslation();
  const [items, setItems] = useState<ReceiptListItem[] | null>(null);
  const [summary, setSummary] = useState<MonthlySummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<ReceiptListItem | null>(null);

  const load = useCallback(async () => {
    try {
      const [list, monthly] = await Promise.all([receiptsApi.list(), receiptsApi.monthly()]);
      setItems(list.items);
      setSummary(monthly);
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
    <Ekran header={<EkranBasligi title={t('receipt.listTitle')} onBack={navigation.goBack} />}>
      {error ? <HataBandi message={error} onRetry={load} /> : null}
      {summary ? (
        <Kart style={styles.pad}>
          <Text style={styles.title}>{t('receipt.monthly', { month: summary.month })}</Text>
          <Text style={styles.body}>{t('receipt.monthlyTotal', { amount: formatMoney(summary.total_spend), count: summary.receipt_count })}</Text>
          <Text style={styles.danger}>{t('receipt.unsuitableSpend', { amount: formatMoney(summary.unsuitable_spend) })}</Text>
        </Kart>
      ) : null}
      {items && items.length === 0 ? (
        <BosDurum message={t('receipt.empty')} actionLabel={t('home.scanReceipt')} onAction={() => navigation.navigate('Tabs', { screen: 'Scan', params: { mode: 'receipt' } })} />
      ) : null}
      {items && items.length > 0 ? (
        <Kart>
          {items.map((item, index) => (
            <View key={item.id}>
              {index > 0 ? <Ayirici /> : null}
              <UrunSatiri
                icon="🧾"
                title={item.receipt_date ? formatDate(item.receipt_date) : formatDate(item.uploaded_at)}
                subtitle={t('receipt.unsuitableCount', { count: item.unsuitable_count })}
                price={item.receipt_total !== null ? formatMoney(item.receipt_total) : null}
                onPress={() => navigation.navigate('ReceiptResult', { receiptId: item.id })}
              />
              <Dugme label={t('common.delete')} variant="link" style={styles.del} onPress={() => setToDelete(item)} />
            </View>
          ))}
        </Kart>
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

const styles = StyleSheet.create({
  pad: { padding: space.lg, gap: space.xs },
  title: { ...typography.cardTitle, color: colors.text },
  body: { fontSize: 15, color: colors.text },
  danger: { fontSize: 15, color: colors.danger, fontWeight: '600' },
  del: { paddingHorizontal: space.lg },
});
