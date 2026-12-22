// mobile/src/screens/SubmissionsScreen.tsx — FR-4.4.6–7, FR-4.11.5–6
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { productsApi } from '../api/endpoints';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { Kart } from '../components/Kart';
import { Text, useTheme } from '../theme/Theme';
import type { MainStackParamList } from '../navigation/types';
import { errorMessage } from '../utils/errors';

export function SubmissionsScreen({ navigation }: NativeStackScreenProps<MainStackParamList, 'Submissions'>) {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const [page, setPage] = useState<Awaited<ReturnType<typeof productsApi.submissions>>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function load(n: number) {
    setBusy(true);
    setError('');
    try {
      setPage(await productsApi.submissions(n));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => { void load(1); }, []);
  return (
    <Ekran header={<EkranBasligi title={t('product.reviewTitle')} onBack={navigation.goBack} />}>
      {!!error && <Text accessibilityRole="alert" style={{ color: palette.danger }}>{error}</Text>}
      <Dugme label={t('product.refreshList')} loading={busy} variant="secondary" onPress={() => load(1)} />
      {page?.total === 0 && <Text>{t('product.reviewEmpty')}</Text>}
      {page?.items.map(row => (
        <Kart key={row.id} style={{ padding: 16, gap: 8 }}>
          <Text style={{ fontWeight: '700', fontSize: 17 }}>{[row.brand, row.name].filter(Boolean).join(' · ')}</Text>
          <Text style={{ color: row.status === 'REDDEDILMIS' ? palette.danger : palette.textMuted }}>
            {t(`product.${row.status}`)}
          </Text>
          {!!row.reason && <Text>{row.reason}</Text>}
          {row.status === 'DOGRULANMIS' && <Dugme variant="link" label={t('product.title')}
            onPress={() => navigation.navigate('ProductResult', { productId: row.id })} />}
        </Kart>
      ))}
      {page && page.page > 1 && <Dugme disabled={busy} variant="secondary" label={t('product.prevPage')} onPress={() => load(page.page - 1)} />}
      {page && page.page < page.total_pages && <Dugme disabled={busy} variant="secondary" label={t('product.nextPage')} onPress={() => load(page.page + 1)} />}
    </Ekran>
  );
}
