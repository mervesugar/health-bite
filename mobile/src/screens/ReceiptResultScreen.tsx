// mobile/src/screens/ReceiptResultScreen.tsx — E5, FR-4.3.5–4.3.8, BR-5.5.10–5.5.11, NFR-5.2.1, D3–D4, D9
/**
 * Fiş sonucu: özet kartı (mağaza adı yok — D3; "GG.AA.YYYY · n ürün", "184,50 TL" — D4),
 * büyük sonuç kartı + uygun olmayan ürünlere harcama (FR-4.3.8), satır toplamı ≠ fiş toplamı
 * uyarısı (FR-4.3.7), sonuca göre gruplar: Uygun değil, Dikkat, Uygun (katlanır), Eşleşmedi
 * (FR-4.3.5–4.3.6, D9), "Okunan satırları kontrol et", tıbbi uyarı.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { receiptsApi } from '../api/endpoints';
import type { ReceiptResult, ReceiptResultLine } from '../api/types';
import { BuyukSonucKarti } from '../components/BuyukSonucKarti';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { IlerlemeGostergesi } from '../components/IlerlemeGostergesi';
import { Ayirici, Kart } from '../components/Kart';
import { TibbiUyari } from '../components/TibbiUyari';
import { UrunSatiri } from '../components/UrunSatiri';
import type { MainStackParamList } from '../navigation/types';
import { colors, minTouch, space, typography } from '../theme/tokens';
import { errorMessage } from '../utils/errors';
import { formatDate, formatMoney } from '../utils/format';

type Props = NativeStackScreenProps<MainStackParamList, 'ReceiptResult'>;

export function ReceiptResultScreen({ navigation, route }: Props): React.JSX.Element {
  const { t } = useTranslation();
  const [result, setResult] = useState<ReceiptResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showOk, setShowOk] = useState(false);

  const load = useCallback(async () => {
    try {
      setResult(await receiptsApi.get(route.params.receiptId));
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [route.params.receiptId]);

  useEffect(() => {
    void load();
  }, [load]);

  const header = <EkranBasligi title={t('receipt.resultTitle')} onBack={navigation.goBack} />;
  if (!result) {
    return <Ekran header={header}>{error ? <HataBandi message={error} onRetry={load} /> : <IlerlemeGostergesi label={t('common.loading')} />}</Ekran>;
  }

  const lineCount = Object.values(result.counts).reduce((a, b) => a + b, 0);
  const bad = result.counts.UYGUN_DEGIL;
  const renderLines = (lines: ReceiptResultLine[]): React.JSX.Element => (
    <Kart>
      {lines.map((line, index) => (
        <View key={line.id}>
          {index > 0 ? <Ayirici /> : null}
          <UrunSatiri
            title={line.product_name ?? line.read_name}
            subtitle={line.reason_summary ?? (line.matched ? null : t('receipt.unmatchedHint'))}
            price={line.price !== null ? formatMoney(line.price) : t('receipt.noPriceShort')}
            result={line.result}
            onPress={line.product_id ? () => navigation.navigate('ProductResult', { productId: line.product_id ?? undefined }) : undefined}
          />
        </View>
      ))}
    </Kart>
  );

  const group = (key: 'UYGUN_DEGIL' | 'DIKKAT' | 'ESLESMEDI'): React.JSX.Element | null =>
    result.groups[key].length > 0 ? (
      <View style={styles.group}>
        <Text style={styles.section} accessibilityRole="header">
          {t(`receipt.group.${key}`)} {result.groups[key].length}
        </Text>
        {renderLines(result.groups[key])}
      </View>
    ) : null;

  return (
    <Ekran header={header}>
      <Kart style={styles.summary}>
        <View style={styles.storeIcon}>
          <Text>🧾</Text>
        </View>
        <View style={styles.flex}>
          <Text style={styles.cardTitle}>{t('receipt.marketReceipt')}</Text>
          <Text style={styles.muted}>
            {result.receipt_date ? formatDate(result.receipt_date) : t('receipt.noDate')} · {t('receipt.itemCount', { count: lineCount })}
          </Text>
        </View>
        <View style={styles.totalBox}>
          <Text style={styles.total}>{result.receipt_total !== null ? formatMoney(result.receipt_total) : formatMoney(result.line_total)}</Text>
          <Text style={styles.muted}>{t('receipt.total')}</Text>
        </View>
      </Kart>

      {result.total_difference !== null && Math.abs(result.total_difference) >= 0.01 ? (
        <HataBandi message={t('receipt.totalMismatch', { diff: formatMoney(Math.abs(result.total_difference)) })} />
      ) : null}

      <BuyukSonucKarti
        result={bad > 0 ? 'UYGUN_DEGIL' : result.counts.DIKKAT > 0 ? 'DIKKAT' : 'UYGUN'}
        title={bad > 0 ? t('receipt.badTitle', { count: bad, names: result.worst_profile_names.join(', ') }) : t('receipt.allGood')}
        summary={bad > 0 ? t('receipt.othersOk', { count: result.counts.UYGUN }) : null}
      >
        <View style={styles.divider} />
        <Text style={styles.body}>{t('receipt.unsuitableSpend', { amount: formatMoney(result.unsuitable_spend) })}</Text>
      </BuyukSonucKarti>

      {group('UYGUN_DEGIL')}
      {group('DIKKAT')}
      {result.groups.UYGUN.length > 0 ? (
        <Kart>
          <Pressable onPress={() => setShowOk((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: showOk }} style={styles.collapse}>
            <Text style={[styles.okText, styles.flex]}>✓ {t('receipt.okCollapsed', { count: result.groups.UYGUN.length })}</Text>
            <Text style={styles.okText}>{showOk ? '▴' : '▾'}</Text>
          </Pressable>
          {showOk ? renderLines(result.groups.UYGUN) : null}
        </Kart>
      ) : null}
      {group('ESLESMEDI')}

      <Dugme label={t('receipt.done')} onPress={() => navigation.navigate('Tabs', { screen: 'Home' })} />
      <Dugme label={t('receipt.history')} variant="secondary" onPress={() => navigation.navigate('Receipts')} />
      <TibbiUyari />
    </Ekran>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  summary: { flexDirection: 'row', alignItems: 'center', padding: space.lg, gap: space.md },
  storeIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.iconTile, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { ...typography.cardTitle, color: colors.text },
  muted: { fontSize: 13, color: colors.textMuted },
  totalBox: { alignItems: 'flex-end' },
  total: { fontSize: 22, fontWeight: '700', color: colors.primary },
  divider: { height: 1, backgroundColor: colors.border, alignSelf: 'stretch', marginVertical: space.sm },
  body: { fontSize: 15, color: colors.text, fontWeight: '600' },
  section: { ...typography.section, color: colors.text, marginBottom: space.sm },
  group: { gap: space.xs },
  collapse: { flexDirection: 'row', alignItems: 'center', padding: space.lg, minHeight: minTouch },
  okText: { color: colors.success, fontWeight: '600', fontSize: 16 },
});
