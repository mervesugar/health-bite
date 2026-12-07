// mobile/src/screens/ScanHistoryScreen.tsx — FR-4.4.9, UI_SPEC D1
/** Son 50 tarama (tarih, ürün adı, sonuç); en az 3 karakterle ürün adı araması. */
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { productsApi } from '../api/endpoints';
import type { ScanItem } from '../api/types';
import { Alan } from '../components/Alan';
import { BosDurum } from '../components/BosDurum';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { Ayirici, Kart } from '../components/Kart';
import { UrunSatiri } from '../components/UrunSatiri';
import type { MainStackParamList } from '../navigation/types';
import { colors } from '../theme/tokens';
import { errorMessage } from '../utils/errors';
import { formatDateTime } from '../utils/format';
import { summarize } from '../utils/results';

type Props = NativeStackScreenProps<MainStackParamList, 'ScanHistory'>;

export function ScanHistoryScreen({ navigation }: Props): React.JSX.Element {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<ScanItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const q = query.trim();
    if (q.length > 0 && q.length < 3) {
      return;
    }
    try {
      setItems((await productsApi.scans(q || undefined)).items);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [query]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Ekran header={<EkranBasligi title={t('history.title')} onBack={navigation.goBack} />}>
      <Alan label={t('history.search')} value={query} onChangeText={setQuery} hint={t('history.searchHint')} />
      {error ? <HataBandi message={error} onRetry={load} /> : null}
      {items && items.length === 0 ? <BosDurum message={t('history.empty')} /> : null}
      {items && items.length > 0 ? (
        <Kart>
          {items.map((scan, index) => (
            <View key={scan.scan_id}>
              {index > 0 ? <Ayirici /> : null}
              <UrunSatiri
                title={scan.product_name ?? t('common.unknownProduct')}
                subtitle={`${formatDateTime(scan.scanned_at)} · ${summarize(scan.profiles)}`}
                result={scan.result}
                onPress={scan.product_id ? () => navigation.navigate('ProductResult', { productId: scan.product_id ?? undefined }) : undefined}
              />
            </View>
          ))}
        </Kart>
      ) : null}
      <Text style={styles.note}>{t('history.limitNote')}</Text>
    </Ekran>
  );
}

const styles = StyleSheet.create({ note: { fontSize: 13, color: colors.textMuted, textAlign: 'center' } });
