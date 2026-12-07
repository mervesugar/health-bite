// mobile/src/screens/ReceiptReviewScreen.tsx — E5 §5a, FR-4.3.2–4.3.4, NFR-5.4.5, 4.3.2 A2
/**
 * Okunan satırları kontrol: düşük güvenli (<0,70) satırlar ikon + metinle işaretli (FR-4.3.3),
 * satır düzelt/sil/ekle (FR-4.3.4), fiyatı okunamayan satır işaretli, OCR yedeğe geçtiyse bilgi
 * notu (NFR-5.4.5), fiş okunamadıysa yeniden çekim ipuçları; altta üye seçimi ve "Onayla".
 */
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { receiptsApi } from '../api/endpoints';
import type { ReceiptLineDraft } from '../api/types';
import { useProfiles } from '../auth/ProfilesContext';
import { Alan } from '../components/Alan';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { Kart } from '../components/Kart';
import { ProfilCipi } from '../components/ProfilCipi';
import type { MainStackParamList } from '../navigation/types';
import { colors, space, typography } from '../theme/tokens';
import { errorMessage } from '../utils/errors';
import { formatDate, formatDecimal, parseDecimal } from '../utils/format';

type Props = NativeStackScreenProps<MainStackParamList, 'ReceiptReview'>;

interface EditableLine extends ReceiptLineDraft {
  key: string;
  priceText: string;
}

export function ReceiptReviewScreen({ navigation, route }: Props): React.JSX.Element {
  const { t } = useTranslation();
  const { upload } = route.params;
  const { profiles, selectedIds, setSelectedIds } = useProfiles();
  const [lines, setLines] = useState<EditableLine[]>(
    upload.lines.map((l, i) => ({ ...l, key: `l${i}`, priceText: l.price !== null ? formatDecimal(l.price, 2) : '' })),
  );
  const [totalText, setTotalText] = useState(upload.receipt_total !== null ? formatDecimal(upload.receipt_total, 2) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (key: string, patch: Partial<EditableLine>): void =>
    setLines((list) => list.map((l) => (l.key === key ? { ...l, ...patch, low_confidence: false } : l)));

  const confirm = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const prepared = lines
        .filter((l) => l.read_name.trim())
        .map((l) => ({ read_name: l.read_name.trim(), price: l.priceText.trim() ? parseDecimal(l.priceText) : null }));
      if (prepared.some((l) => l.price !== null && Number.isNaN(l.price))) {
        setError(t('receipt.invalidPrice'));
        return;
      }
      const total = totalText.trim() ? parseDecimal(totalText) : null;
      const result = await receiptsApi.confirm(upload.id, prepared, selectedIds, total !== null && !Number.isNaN(total) ? total : null, upload.receipt_date);
      navigation.replace('ReceiptResult', { receiptId: result.id });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Ekran header={<EkranBasligi title={t('receipt.reviewTitle')} onBack={navigation.goBack} />}>
      {upload.notice ? <HataBandi message={upload.notice} /> : null}
      {upload.ocr_fallback ? <Text style={styles.info}>{t('receipt.ocrFallback')}</Text> : null}
      {lines.length === 0 ? <Text style={styles.info}>{t('receipt.retakeTips')}</Text> : null}
      <Text style={styles.muted}>
        {upload.receipt_date ? t('receipt.dateLabel', { date: formatDate(upload.receipt_date) }) : t('receipt.noDate')}
      </Text>
      <Alan label={t('receipt.total')} value={totalText} onChangeText={setTotalText} keyboardType="decimal-pad" />
      {lines.map((line) => (
        <Kart key={line.key} style={styles.line}>
          {line.low_confidence ? <Text style={styles.warning}>⚠ {t('receipt.lowConfidence')}</Text> : null}
          {line.price === null && !line.priceText ? <Text style={styles.warning}>⚠ {t('receipt.noPrice')}</Text> : null}
          <Alan label={t('receipt.productName')} value={line.read_name} onChangeText={(v) => update(line.key, { read_name: v })} />
          <Alan label={t('receipt.price')} value={line.priceText} onChangeText={(v) => update(line.key, { priceText: v })} keyboardType="decimal-pad" />
          <Dugme label={t('receipt.removeLine')} variant="link" onPress={() => setLines((list) => list.filter((l) => l.key !== line.key))} />
        </Kart>
      ))}
      <Dugme
        label={t('receipt.addLine')}
        variant="secondary"
        onPress={() => setLines((list) => [...list, { key: `n${Date.now()}`, read_name: '', price: null, priceText: '' }])}
      />
      <Text style={styles.section}>{t('receipt.evaluateFor')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {profiles.map((p) => (
          <ProfilCipi
            key={p.id}
            label={p.is_owner ? t('profile.me') : p.name}
            selected={selectedIds.length === 0 || selectedIds.includes(p.id)}
            onPress={() => setSelectedIds(selectedIds.includes(p.id) ? selectedIds.filter((x) => x !== p.id) : [...selectedIds, p.id])}
          />
        ))}
      </ScrollView>
      {error ? <HataBandi message={error} /> : null}
      <View style={styles.footer}>
        <Dugme label={t('receipt.confirm')} onPress={confirm} loading={busy} disabled={lines.length === 0} />
      </View>
    </Ekran>
  );
}

const styles = StyleSheet.create({
  info: { fontSize: 15, color: colors.textMuted },
  muted: { fontSize: 13, color: colors.textMuted },
  warning: { fontSize: 13, color: colors.warning, fontWeight: '700' },
  section: { ...typography.cardTitle, color: colors.text },
  line: { padding: space.md },
  footer: { paddingTop: space.md },
});
