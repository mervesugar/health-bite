// mobile/src/screens/ReceiptReviewScreen.tsx — E5 §5a, FR-4.3.2–4.3.4, NFR-5.4.5, 4.3.2 A2
/**
 * Okunan satırları kontrol: düşük güvenli (<0,70) satırlar ikon + metinle işaretli (FR-4.3.3),
 * satır düzelt/sil/ekle (FR-4.3.4), fiyatı okunamayan satır işaretli, OCR yedeğe geçtiyse bilgi
 * notu (NFR-5.4.5), fiş okunamadıysa yeniden çekim ipuçları; altta üye seçimi ve "Onayla".
 */
import { Trash2, Search, TriangleAlert, CalendarDays } from 'lucide-react-native';
import { Text, themed, useTheme } from '../theme/Theme';
import { receiptCents, receiptDifference } from '../utils/receiptAmounts';
import { ProfilCipi } from '../components/ProfilCipi';
import { ProfilePicker } from '../components/ProfilePicker';
import { productsApi } from '../api/endpoints';
import type { Product } from '../api/types';
import React, { useState } from 'react';
import { StyleSheet, View, Pressable } from 'react-native';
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
import { TibbiUyari } from '../components/TibbiUyari';
import { Kart } from '../components/Kart';
import type { MainStackParamList } from '../navigation/types';
import { space, typography } from '../theme/tokens';
import { errorMessage } from '../utils/errors';
import { formatMoney, formatDate, formatDecimal } from '../utils/format';

type Props = NativeStackScreenProps<MainStackParamList, 'ReceiptReview'>;

interface EditableLine extends ReceiptLineDraft {
  key: string;
  priceText: string;
  chosenBrand?: string;
}

export function ReceiptReviewScreen({ navigation, route }: Props): React.JSX.Element {
  const styles = useStyles();
  const { palette: p } = useTheme();
  const { t } = useTranslation();
  const { upload } = route.params;
  const { profiles, selectedIds } = useProfiles();
  const [includeMe, setIncludeMe] = useState(true);
  const [lines, setLines] = useState<EditableLine[]>(
    upload.lines.map((l, i) => ({
      ...l,
      key: `l${i}`,
      priceText: l.price !== null ? formatDecimal(l.price, 2) : '',
    })),
  );
  const [totalText, setTotalText] = useState(
    upload.receipt_total !== null ? formatDecimal(upload.receipt_total, 2) : '',
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [searchKey, setSearchKey] = useState('');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [matches, setMatches] = useState<Product[]>([]);
  React.useEffect(() => {
    setMatches([]);
    setSearchError('');
    setSearching(!!searchKey && query.trim().length >= 3);
    if (!searchKey || query.trim().length < 3) return;
    let valid = true;
    const timer = setTimeout(() => {
      void productsApi
        .search(query.trim())
        .then((page) => {
          if (valid) setMatches(page.items);
        })
        .catch((e) => {
          if (valid) setSearchError(errorMessage(e));
        })
        .finally(() => {
          if (valid) setSearching(false);
        });
    }, 300);
    return () => {
      valid = false;
      clearTimeout(timer);
    };
  }, [searchKey, query]);
  const totalCents = receiptCents(totalText, 10_000_000);
  const amounts = lines.map((l) => receiptCents(l.priceText, 1_000_000));
  const totals = receiptDifference(amounts, totalCents);
  const cents = totals?.lineTotal ?? NaN;
  const diff = Math.abs(totals?.difference ?? 0);
  const invalid =
    !totals ||
    Number.isNaN(totalCents) ||
    !selectedIds.length ||
    (!includeMe && profiles.length === 1) ||
    !lines.some((l) => l.read_name.trim()) ||
    lines.some((l, i) => !l.read_name.trim() && amounts[i] !== null);
  const update = (key: string, patch: Partial<EditableLine>): void =>
    setLines((list) => list.map((l) => (l.key === key ? { ...l, ...patch, low_confidence: false } : l)));

  const confirm = async (): Promise<void> => {
    if (invalid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const prepared = lines
        .map((line, i) => ({
          ...(line.product_id ? { product_id: line.product_id } : {}),
          read_name: line.read_name.trim(),
          price: amounts[i] === null ? null : amounts[i] / 100,
        }))
        .filter((l) => l.read_name);
      const result = await receiptsApi.confirm(
        upload.id,
        prepared,
        selectedIds,
        totalCents === null ? null : totalCents / 100,
        upload.receipt_date,
      );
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
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <CalendarDays color={p.textMuted} size={19} />
        <Text style={styles.muted}>
          {upload.receipt_date
            ? t('receipt.dateLabel', { date: formatDate(upload.receipt_date) })
            : t('receipt.noDate')}
        </Text>
        <Text style={{ fontWeight: '600' }}>{t('receipt.itemCount', { count: lines.length })}</Text>
      </View>
      <Alan
        label={t('receipt.total')}
        editable={!busy}
        error={Number.isNaN(totalCents) ? t('receipt.invalidPrice') : null}
        value={totalText}
        onChangeText={setTotalText}
        keyboardType="decimal-pad"
      />
      {lines.map((line, index) => (
        <Kart
          key={line.key}
          style={[styles.line, line.low_confidence && { borderLeftWidth: 3, borderLeftColor: p.warning }]}
        >
          {!!line.chosenBrand && <Text style={styles.info}>{line.chosenBrand}</Text>}
          {line.low_confidence && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <TriangleAlert size={16} color={p.warning} />
              <Text style={styles.warning}>{t('receipt.lowConfidence')}</Text>
            </View>
          )}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <View style={{ flexBasis: 142, flexGrow: 3 }}>
              <Alan
                editable={!busy}
                error={!line.read_name.trim() && amounts[index] !== null ? t('receipt.missingName') : null}
                label={t('receipt.productName')}
                value={line.read_name}
                onChangeText={(v) =>
                  update(line.key, { read_name: v, product_id: undefined, chosenBrand: undefined })
                }
              />
            </View>
            <View style={{ flexBasis: 102, flexGrow: 1 }}>
              <Alan
                editable={!busy}
                error={Number.isNaN(amounts[index]) ? t('receipt.invalidPrice') : null}
                hint={!line.priceText.trim() ? t('receipt.noPrice') : undefined}
                label={t('receipt.price')}
                value={line.priceText}
                onChangeText={(v) => update(line.key, { priceText: v })}
                keyboardType="decimal-pad"
              />
            </View>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: searchKey === line.key }}
              disabled={busy}
              onPress={() => {
                setQuery('');
                setSearchKey(searchKey === line.key ? '' : line.key);
              }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 }}
            >
              <Search color={p.accent} size={18} />
              <Text style={{ fontWeight: '600', color: p.accent }}>{t('receipt.match')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('receipt.removeLine') + ' · ' + (line.read_name || index + 1)}
              disabled={busy}
              style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
              onPress={() => {
                if (searchKey === line.key) setSearchKey('');
                setLines((list) => list.filter((l) => l.key !== line.key));
              }}
            >
              <Trash2 size={19} color={p.textMuted} />
            </Pressable>
          </View>
          {searchKey === line.key && (
            <View>
              <Alan
                search
                label={t('receipt.query')}
                value={query}
                onChangeText={setQuery}
                hint={query.trim().length < 3 ? t('library.short') : undefined}
              />
              {searchError ? (
                <HataBandi message={searchError} />
              ) : query.trim().length >= 3 && matches.length === 0 ? (
                <Text style={styles.muted}>{searching ? t('common.loading') : t('library.none')}</Text>
              ) : null}
              {matches.map((m) => (
                <Dugme
                  key={m.id}
                  variant="link"
                  label={[m.name, m.brand, m.barcode].filter(Boolean).join(' · ')}
                  onPress={() => {
                    update(line.key, {
                      read_name: m.name,
                      product_id: m.id,
                      chosenBrand: [m.brand, m.barcode].filter(Boolean).join(' · '),
                    });
                    setSearchKey('');
                  }}
                />
              ))}
            </View>
          )}
        </Kart>
      ))}
      <Dugme
        label={t('receipt.addLine')}
        variant="secondary"
        onPress={() =>
          setLines((list) => [...list, { key: `n${Date.now()}`, read_name: '', price: null, priceText: '' }])
        }
      />

      {profiles.length === 1 ? (
        <ProfilCipi label={t('profile.me')} selected={includeMe} onPress={() => setIncludeMe(!includeMe)} />
      ) : (
        <ProfilePicker disabled={busy} />
      )}
      {error ? <HataBandi message={error} /> : null}
      {Number.isFinite(cents) && (
        <Text style={styles.section}>
          {t('receipt.sum')} · {formatMoney(cents / 100)}
        </Text>
      )}
      {diff > 0 && Number.isFinite(diff) && (
        <HataBandi message={t('receipt.totalMismatch', { diff: formatMoney(diff / 100) })} />
      )}
      <View style={styles.footer}>
        <Dugme label={t('receipt.confirm')} onPress={confirm} loading={busy} disabled={invalid} />
      </View>
      <TibbiUyari />
    </Ekran>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    info: { fontSize: 15, color: colors.textMuted },
    muted: { fontSize: 13, color: colors.textMuted },
    warning: { fontSize: 13, color: colors.warning, fontWeight: '700' },
    section: { ...typography.cardTitle, color: colors.text },
    line: { paddingHorizontal: space.md, paddingTop: space.md, gap: 4 },
    footer: { paddingTop: space.md },
  }),
);
