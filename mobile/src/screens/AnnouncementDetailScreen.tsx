// mobile/src/screens/AnnouncementDetailScreen.tsx — FR-4.10.1, FR-4.10.6, LR-6.2.8
/** Duyuru ayrıntısı: tarih, firma, marka, ürün, uygunsuzluk, parti/seri no, il, ilçe, ürün grubu;
 * FR-4.10.6: kaynak bağlantısı ve son aktarım tarihi. */
import React, { useEffect, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { announcementsApi } from '../api/endpoints';
import type { Announcement } from '../api/types';
import { Ekran } from '../components/Ekran';
import { Dugme } from '../components/Dugme';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { IlerlemeGostergesi } from '../components/IlerlemeGostergesi';
import { Kart } from '../components/Kart';
import type { MainStackParamList } from '../navigation/types';
import { colors, space } from '../theme/tokens';
import { errorMessage } from '../utils/errors';
import { formatDate, formatDateTime } from '../utils/format';

type Props = NativeStackScreenProps<MainStackParamList, 'AnnouncementDetail'>;

export function AnnouncementDetailScreen({ navigation, route }: Props): React.JSX.Element {
  const { t } = useTranslation();
  const [item, setItem] = useState<Announcement | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    announcementsApi.get(route.params.id).then(setItem).catch((e) => setError(errorMessage(e)));
  }, [route.params.id]);

  const rows: [string, string | null | undefined][] = item
    ? [
        ['announcements.fields.date', formatDate(item.announced_at)],
        ['announcements.fields.company', item.company],
        ['announcements.fields.brand', item.brand],
        ['announcements.fields.product', item.product_name],
        ['announcements.fields.nonconformity', item.nonconformity],
        ['announcements.fields.type', item.nonconformity_type],
        ['announcements.fields.batch', item.batch_no],
        ['announcements.fields.province', item.province],
        ['announcements.fields.district', item.district],
        ['announcements.fields.group', item.product_group],
      ]
    : [];

  return (
    <Ekran header={<EkranBasligi title={t('announcements.detailTitle')} onBack={navigation.goBack} />}>
      {error ? <HataBandi message={error} /> : null}
      {!item && !error ? <IlerlemeGostergesi label={t('common.loading')} /> : null}
      {item ? (
        <Kart style={styles.card}>
          {rows.map(([key, value]) => (
            <View key={key} style={styles.row}>
              <Text style={styles.label}>{t(key)}</Text>
              <Text style={styles.value}>{value || '-'}</Text>
            </View>
          ))}
        </Kart>
      ) : null}
      {item ? (
        <>
          <Text style={styles.note}>{t('announcements.lastImport', { date: formatDateTime(item.imported_at) })}</Text>
          <Dugme label={t('announcements.openSource')} variant="secondary" onPress={() => void Linking.openURL(item.source_url)} />
        </>
      ) : null}
      <Text style={styles.note}>{t('announcements.unchangedNote')}</Text>
    </Ekran>
  );
}

const styles = StyleSheet.create({
  card: { padding: space.lg, gap: space.md },
  row: { gap: 2 },
  label: { fontSize: 13, color: colors.textMuted },
  value: { fontSize: 15, color: colors.text },
  note: { fontSize: 13, color: colors.textMuted, textAlign: 'center' },
});
