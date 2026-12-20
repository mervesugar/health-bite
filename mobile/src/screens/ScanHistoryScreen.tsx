// mobile/src/screens/ScanHistoryScreen.tsx — FR-4.4.9, UI_SPEC D1
/** Son 50 tarama (tarih, ürün adı, sonuç); en az 3 karakterle ürün adı araması. */
import { ScanBarcode } from 'lucide-react-native';
import { LoadingRows } from '../components/LoadingRows';
import { useLibrary } from '../components/LocalLibrary';
import { ProfilCipi } from '../components/ProfilCipi';
import { Text, themed } from '../theme/Theme';
import { TibbiUyari } from '../components/TibbiUyari';
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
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

import { errorMessage } from '../utils/errors';
import { formatDateTime } from '../utils/format';
import { summarize } from '../utils/results';

type Props = NativeStackScreenProps<MainStackParamList, 'ScanHistory'>;

export function ScanHistoryScreen({ navigation }: Props): React.JSX.Element {
  const styles = useStyles();
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<ScanItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { photos } = useLibrary();
  const [filter, setFilter] = useState<'all' | ScanItem['result']>('all');
  const version = React.useRef(0);
  const short = query.trim().length > 0 && query.trim().length < 3;
  const rows = items?.filter((x) => filter === 'all' || x.result === filter);
  const filtered = !!query.trim() || filter !== 'all';
  const load = useCallback(async () => {
    const id = ++version.current;
    const q = query.trim();
    if (q.length > 0 && q.length < 3) {
      return;
    }
    try {
      const response = await productsApi.scans(q || undefined);
      if (id !== version.current) return;
      setItems(response.items);
      setError(null);
    } catch (e) {
      if (id === version.current) setError(errorMessage(e));
    }
  }, [query]);

  useEffect(() => {
    setError(null);
    setItems(null);
    const timer = setTimeout(() => void load(), query.trim() ? 300 : 0);
    return () => {
      clearTimeout(timer);
      version.current++;
    };
  }, [load, query]);

  return (
    <Ekran header={<EkranBasligi title={t('history.title')} onBack={navigation.goBack} />}>
      <Alan
        search
        label={t('history.search')}
        value={query}
        onChangeText={setQuery}
        hint={short ? t('history.searchHint') : undefined}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 }}>
        {(['all', 'UYGUN', 'DIKKAT', 'UYGUN_DEGIL'] as const).map((key) => (
          <ProfilCipi
            key={key}
            label={key === 'all' ? t('history.all') : t(`result.${key}`)}
            selected={filter === key}
            onPress={() => setFilter(key)}
          />
        ))}
      </View>
      {!items && !short && !error && <LoadingRows label={t('common.loading')} />}
      {error ? <HataBandi message={error} onRetry={load} /> : null}
      {rows?.length === 0 &&
        !error &&
        (filtered ? (
          <BosDurum
            message={t('history.noMatch')}
            actionLabel={t('history.reset')}
            onAction={() => {
              setFilter('all');
              setQuery('');
            }}
          />
        ) : (
          <BosDurum
            icon={ScanBarcode}
            message={t('history.empty')}
            detail={t('history.start')}
            actionLabel={t('home.scanProduct')}
            onAction={() => navigation.navigate('Tabs', { screen: 'Scan', params: { mode: 'barcode' } })}
          />
        ))}
      {rows && rows.length > 0 ? (
        <Kart>
          {rows.map((scan, index) => (
            <View key={scan.scan_id}>
              {index > 0 ? <Ayirici /> : null}
              <UrunSatiri
                photo={photos['product.' + scan.product_id]}
                title={scan.product_name ?? t('common.unknownProduct')}
                subtitle={`${formatDateTime(scan.scanned_at)} · ${summarize(scan.profiles)}`}
                result={scan.result}
                onPress={
                  scan.product_id
                    ? () => navigation.navigate('ProductResult', { productId: scan.product_id ?? undefined })
                    : undefined
                }
              />
            </View>
          ))}
        </Kart>
      ) : null}
      <Text style={styles.note}>{t('history.limitNote')}</Text>
      <TibbiUyari />
    </Ekran>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({ note: { fontSize: 13, color: colors.textMuted, textAlign: 'center' } }),
);
