// mobile/src/screens/ReceiptResultScreen.tsx — E5, FR-4.3.5–4.3.8, BR-5.5.10–5.5.11, NFR-5.2.1, D3–D4, D9
/**
 * Fiş sonucu: özet kartı (mağaza adı yok — D3; "GG.AA.YYYY · n ürün", "184,50 TL" — D4),
 * büyük sonuç kartı + uygun olmayan ürünlere harcama (FR-4.3.8), satır toplamı ≠ fiş toplamı
 * uyarısı (FR-4.3.7), sonuca göre gruplar: Uygun değil, Dikkat, Uygun (katlanır), Eşleşmedi
 * (FR-4.3.5–4.3.6, D9), "Okunan satırları kontrol et", tıbbi uyarı.
 */
import { Text, themed, useTheme } from '../theme/Theme';
import { ReceiptText } from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { receiptsApi } from '../api/endpoints';
import type { ReceiptResult, ReceiptResultLine } from '../api/types';

import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { IlerlemeGostergesi } from '../components/IlerlemeGostergesi';
import { Ayirici, Kart } from '../components/Kart';
import { TibbiUyari } from '../components/TibbiUyari';
import { useLibrary } from '../components/LocalLibrary';
import { UrunSatiri } from '../components/UrunSatiri';
import type { MainStackParamList } from '../navigation/types';
import { minTouch, space, typography } from '../theme/tokens';
import { errorMessage } from '../utils/errors';
import { formatDate, formatMoney } from '../utils/format';

type Props = NativeStackScreenProps<MainStackParamList, 'ReceiptResult'>;

export function ReceiptResultScreen({ navigation, route }: Props): React.JSX.Element {
  const { photos } = useLibrary();
  const styles = useStyles();
  const { palette: colors } = useTheme();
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
    return (
      <Ekran header={header}>
        {error ? (
          <HataBandi message={error} onRetry={load} />
        ) : (
          <IlerlemeGostergesi label={t('common.loading')} />
        )}
      </Ekran>
    );
  }

  const lineCount = Object.values(result.counts).reduce((a, b) => a + b, 0);
  const groups = ['UYGUN_DEGIL', 'DIKKAT', 'ESLESMEDI', 'DEGERLENDIRILEMEDI', 'UYGUN'] as const;
  const tones = {
    UYGUN: colors.success,
    DIKKAT: colors.warning,
    UYGUN_DEGIL: colors.danger,
    DEGERLENDIRILEMEDI: colors.textMuted,
    ESLESMEDI: colors.textMuted,
  };
  const renderLines = (lines: ReceiptResultLine[]): React.JSX.Element => (
    <Kart>
      {lines.map((line, index) => (
        <View key={line.id}>
          {index > 0 ? <Ayirici /> : null}
          <UrunSatiri
            photo={photos['product.' + line.product_id]}
            title={line.product_name ?? line.read_name}
            subtitle={line.reason_summary ?? (line.matched ? null : t('receipt.unmatchedHint'))}
            price={line.price !== null ? formatMoney(line.price) : t('receipt.noPriceShort')}
            result={line.result}
            onPress={
              line.product_id
                ? () => navigation.navigate('ProductResult', { productId: line.product_id ?? undefined })
                : undefined
            }
          />
        </View>
      ))}
    </Kart>
  );

  const group = (
    key: 'UYGUN_DEGIL' | 'DIKKAT' | 'ESLESMEDI' | 'DEGERLENDIRILEMEDI',
  ): React.JSX.Element | null =>
    result.groups[key]?.length > 0 ? (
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
          <ReceiptText color={colors.textMuted} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.cardTitle}>{t('receipt.marketReceipt')}</Text>
          <Text style={styles.muted}>
            {result.receipt_date ? formatDate(result.receipt_date) : t('receipt.noDate')} ·{' '}
            {t('receipt.itemCount', { count: lineCount })}
          </Text>
        </View>
        <View style={styles.totalBox}>
          <Text style={styles.total}>
            {result.receipt_total !== null
              ? formatMoney(result.receipt_total)
              : formatMoney(result.line_total)}
          </Text>
          <Text style={styles.muted}>{t('receipt.total')}</Text>
        </View>
      </Kart>

      {result.total_difference !== null && Math.abs(result.total_difference) >= 0.01 ? (
        <HataBandi
          message={t('receipt.totalMismatch', { diff: formatMoney(Math.abs(result.total_difference)) })}
        />
      ) : null}

      <Kart style={{ padding: 18, gap: 12 }}>
        <Text style={styles.cardTitle}>{t('receipt.counts')}</Text>
        <View style={{ flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden' }}>
          {groups
            .filter((k) => result.counts[k] > 0)
            .map((k) => (
              <View key={k} style={{ flex: result.counts[k], backgroundColor: tones[k] }} />
            ))}
        </View>
        {groups
          .filter((k) => k !== 'DEGERLENDIRILEMEDI' || result.counts[k] > 0)
          .map((k) => (
            <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: tones[k] }} />
              <Text style={[styles.body, styles.flex]}>{t(`receipt.group.${k}`)}</Text>
              <Text style={styles.cardTitle}>{result.counts[k]}</Text>
            </View>
          ))}
        <Text
          style={{ color: result.unsuitable_spend > 0 ? colors.danger : colors.textMuted, fontWeight: '600' }}
        >
          {t('receipt.unsuitableSpend', { amount: formatMoney(result.unsuitable_spend) })}
        </Text>
      </Kart>

      {result.counts.ESLESMEDI > 0 && (
        <Text style={styles.cardTitle}>
          {t('receipt.unmatchedTitle', { count: result.counts.ESLESMEDI })}
        </Text>
      )}
      {group('UYGUN_DEGIL')}
      {group('DIKKAT')}
      {group('DEGERLENDIRILEMEDI')}
      {group('ESLESMEDI')}
      {result.counts.ESLESMEDI > 0 && (
        <Dugme
          variant="secondary"
          label={t('receipt.correct')}
          onPress={() =>
            navigation.replace('ReceiptReview', {
              upload: {
                id: result.id,
                receipt_date: result.receipt_date,
                receipt_total: result.receipt_total,
                ocr_fallback: false,
                notice: null,
                lines: Object.values(result.groups)
                  .flat()
                  .sort((a, b) => a.id - b.id)
                  .map((l) => ({
                    id: l.id,
                    read_name: l.read_name,
                    price: l.price,
                    product_id: l.product_id ?? undefined,
                  })),
              },
            })
          }
        />
      )}
      {result.groups.UYGUN.length > 0 ? (
        <Kart>
          <Pressable
            onPress={() => setShowOk((v) => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: showOk }}
            style={styles.collapse}
          >
            <Text style={[styles.okText, styles.flex]}>
              ✓ {t('receipt.okCollapsed', { count: result.groups.UYGUN.length })}
            </Text>
            <Text style={styles.okText}>{showOk ? '▴' : '▾'}</Text>
          </Pressable>
          {showOk ? renderLines(result.groups.UYGUN) : null}
        </Kart>
      ) : null}

      <Dugme label={t('receipt.done')} onPress={() => navigation.navigate('Tabs', { screen: 'Home' })} />
      <Dugme
        label={t('receipt.history')}
        variant="secondary"
        onPress={() => navigation.navigate('Receipts')}
      />
      <TibbiUyari />
    </Ekran>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    flex: { flex: 1 },
    summary: { flexDirection: 'row', alignItems: 'center', padding: space.lg, gap: space.md },
    storeIcon: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: colors.iconTile,
      alignItems: 'center',
      justifyContent: 'center',
    },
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
  }),
);
