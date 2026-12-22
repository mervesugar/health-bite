// mobile/src/screens/AnnouncementDetailScreen.tsx — FR-4.10.1, FR-4.10.6, LR-6.2.8
/** Duyuru ayrıntısı: tarih, firma, marka, ürün, uygunsuzluk, parti/seri no, il, ilçe, ürün grubu;
 * FR-4.10.6: kaynak bağlantısı ve son aktarım tarihi. */
import { Text, themed } from '../theme/Theme';
import React, { useEffect, useState } from 'react';
import { useMinistryLink } from '../utils/announcementSource';
import { StyleSheet, View } from 'react-native';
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
import { space } from '../theme/tokens';
import { errorMessage } from '../utils/errors';
import { formatDate, formatDateTime } from '../utils/format';

type Props = NativeStackScreenProps<MainStackParamList, 'AnnouncementDetail'>;

export function AnnouncementDetailScreen({ navigation, route }: Props): React.JSX.Element {
  const styles = useStyles();
  const { t } = useTranslation();
  const { openMinistry, checking } = useMinistryLink();
  const [attempt, retry] = React.useReducer((n) => n + 1, 0);
  const [item, setItem] = useState<Announcement | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);
    setItem(null);
    if (route.params.sample) {
      setItem(route.params.sample);
      return;
    }
    announcementsApi
      .get(route.params.id)
      .then((value) => {
        if (active) setItem(value);
      })
      .catch((e) => {
        if (active) setError(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [route.params.id, attempt]);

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
      {error ? <HataBandi message={error} onRetry={retry} /> : null}
      {!item && !error ? <IlerlemeGostergesi label={t('common.loading')} /> : null}
      {item ? (
        <>
          {route.params.sample && <Text style={styles.note}>{t('announcements.samplesTitle')}</Text>}
          <View style={styles.intro}>
            <Text style={styles.date}>{formatDate(item.announced_at)}</Text>
            <Text style={styles.subject}>{item.product_name}</Text>
            <Text style={styles.reason}>{item.nonconformity}</Text>
          </View>
          <Kart style={styles.card}>
            {rows
              .filter(
                ([key]) =>
                  ![
                    'announcements.fields.date',
                    'announcements.fields.product',
                    'announcements.fields.nonconformity',
                  ].includes(key),
              )
              .filter(([, value]) => !!value)
              .map(([key, value]) => (
                <View key={key} style={styles.row}>
                  <Text style={styles.label}>{t(key)}</Text>
                  <Text style={styles.value}>{value || '-'}</Text>
                </View>
              ))}
          </Kart>
        </>
      ) : null}
      {item ? (
        <>
          <Text style={styles.note}>
            {route.params.sample
              ? t('announcements.samplesNote')
              : t('announcements.lastImport', { date: formatDateTime(item.imported_at) })}
          </Text>
          <Dugme
            disabled={checking}
            label={t(checking ? 'announcements.checking' : 'announcements.official')}
            variant="secondary"
            onPress={openMinistry}
          />
        </>
      ) : null}
      <Text style={styles.note}>{t('announcements.unchangedNote')}</Text>
    </Ekran>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    intro: { backgroundColor: colors.primary, borderRadius: 18, padding: 20, gap: 9 },
    date: { color: colors.onPrimary, fontSize: 13 },
    subject: { fontSize: 22, fontWeight: '700', color: colors.onPrimary },
    reason: { fontSize: 15, lineHeight: 22, color: colors.onPrimary },
    card: { padding: space.lg, gap: space.md },
    row: { gap: 2 },
    label: { fontSize: 13, color: colors.textMuted },
    value: { fontSize: 15, color: colors.text },
    note: { fontSize: 13, color: colors.textMuted, textAlign: 'center' },
  }),
);
