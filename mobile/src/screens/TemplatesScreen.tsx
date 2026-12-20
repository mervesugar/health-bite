// mobile/src/screens/TemplatesScreen.tsx — FR-4.2.8
/** Hazır şablonlar (çölyak, laktoz intoleransı, diyabet): yalnızca öneri; kullanıcı onaylarsa kaydedilir. */
import { Text, themed } from '../theme/Theme';
import React, { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { healthApi } from '../api/endpoints';
import type { HealthTemplate } from '../api/types';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { Kart } from '../components/Kart';
import type { MainStackParamList } from '../navigation/types';
import { space, typography } from '../theme/tokens';
import { errorMessage } from '../utils/errors';

type Props = NativeStackScreenProps<MainStackParamList, 'Templates'>;

export function TemplatesScreen({ navigation, route }: Props): React.JSX.Element {
  const styles = useStyles();
  const { t } = useTranslation();
  const [templates, setTemplates] = useState<HealthTemplate[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    healthApi
      .templates()
      .then(setTemplates)
      .catch((e) => setError(errorMessage(e)));
  }, []);

  return (
    <Ekran header={<EkranBasligi title={t('templates.title')} onBack={navigation.goBack} />}>
      <Text style={styles.muted}>{t('templates.info')}</Text>
      {error ? <HataBandi message={error} /> : null}
      {!error && !templates && <Text style={styles.body}>{t('common.loading')}</Text>}
      {templates?.length === 0 && <Text style={styles.body}>{t('templates.empty')}</Text>}
      {templates?.map((tpl) => (
        <Kart key={tpl.key} style={styles.pad}>
          <Text style={styles.title}>{tpl.name}</Text>
          <Text style={styles.body}>{tpl.description}</Text>
          <Text style={styles.muted}>{tpl.records.map((r) => r.value).join(' · ')}</Text>
          <Dugme
            label={t('templates.apply')}
            loading={busy === tpl.key}
            onPress={async () => {
              setBusy(tpl.key);
              setError(null);
              try {
                await healthApi.add(route.params.profileId, tpl.records);
                navigation.goBack();
              } catch (e) {
                setError(errorMessage(e));
              } finally {
                setBusy(null);
              }
            }}
          />
        </Kart>
      ))}
    </Ekran>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    pad: { padding: space.lg, gap: space.sm },
    title: { ...typography.cardTitle, color: colors.primary },
    body: { fontSize: 15, color: colors.text },
    muted: { fontSize: 13, color: colors.textMuted },
  }),
);
