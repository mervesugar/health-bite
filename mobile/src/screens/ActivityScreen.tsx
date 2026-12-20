// mobile/src/screens/ActivityScreen.tsx — UI-3.1.2, FR-4.4.9, FR-4.10.5, CI-3.4.14
import React from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { announcementsApi, productsApi } from '../api/endpoints';
import type { Announcement, ScanItem } from '../api/types';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { LoadingRows } from '../components/LoadingRows';
import { UrunSatiri } from '../components/UrunSatiri';
import { Kart } from '../components/Kart';
import { TibbiUyari } from '../components/TibbiUyari';
import { Text } from '../theme/Theme';
import { typography } from '../theme/tokens';
import type { MainStackParamList } from '../navigation/types';
import { errorMessage } from '../utils/errors';
import { formatDateTime, formatDate } from '../utils/format';

export function ActivityScreen({ navigation }: NativeStackScreenProps<MainStackParamList, 'Activity'>) {
  const { t } = useTranslation();
  const [news, setNews] = React.useState<Announcement[]>([]);
  const [scans, setScans] = React.useState<ScanItem[]>([]);
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(true);
  const [attempt, retry] = React.useReducer((x) => x + 1, 0);
  React.useEffect(() => {
    let active = true;
    setBusy(true);
    setError('');
    Promise.allSettled([announcementsApi.list({ mine: true }), productsApi.scans()]).then(([a, b]) => {
      if (!active) return;
      if (a.status === 'fulfilled') setNews(a.value.items);
      else setError(errorMessage(a.reason));
      if (b.status === 'fulfilled') setScans(b.value.items.slice(0, 10));
      else setError(errorMessage(b.reason));
      setBusy(false);
    });
    return () => {
      active = false;
    };
  }, [attempt]);
  return (
    <Ekran header={<EkranBasligi title={t('home.activity')} onBack={navigation.goBack} />}>
      {busy ? <LoadingRows label={t('common.loading')} /> : null}
      {error ? <HataBandi message={error} onRetry={retry} /> : null}
      {!busy && !error && !news.length && !scans.length ? <Text>{t('home.noActivity')}</Text> : null}
      {news.length ? (
        <>
          <Text style={typography.section}>{t('announcements.matchedTitle')}</Text>
          <Kart>
            {news.map((a) => (
              <UrunSatiri
                key={a.id}
                title={a.product_name}
                subtitle={[a.brand, a.nonconformity, formatDate(a.announced_at)].join(' · ')}
                onPress={() => navigation.navigate('AnnouncementDetail', { id: a.id })}
              />
            ))}
          </Kart>
        </>
      ) : null}
      {scans.length ? (
        <>
          <Text style={typography.section}>{t('home.latest')}</Text>
          <Kart>
            {scans.map((s) => (
              <UrunSatiri
                key={s.scan_id}
                title={s.product_name ?? t('common.unknownProduct')}
                subtitle={formatDateTime(s.scanned_at)}
                result={s.result}
                onPress={
                  s.product_id
                    ? () => navigation.navigate('ProductResult', { productId: s.product_id ?? undefined })
                    : undefined
                }
              />
            ))}
          </Kart>
          <TibbiUyari />
        </>
      ) : null}
    </Ekran>
  );
}
