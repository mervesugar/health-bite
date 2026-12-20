// mobile/src/screens/ConsentScreen.tsx — FR-4.2.1–4.2.2, LR-6.2.1, LR-6.2.3, BR-5.5.2
/** Sağlık verisi açık rızası: metin özeti + sürüm; onay olmadan sağlık bilgisi alınmaz. */
import { Text, themed } from '../theme/Theme';
import React, { useEffect, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { consentApi } from '../api/endpoints';
import type { ConsentStatus } from '../api/types';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { IlerlemeGostergesi } from '../components/IlerlemeGostergesi';
import { Kart } from '../components/Kart';
import type { MainStackParamList } from '../navigation/types';
import { minTouch, space } from '../theme/tokens';
import { errorMessage } from '../utils/errors';

type Props = NativeStackScreenProps<MainStackParamList, 'Consent'>;

export function ConsentScreen({ navigation }: Props): React.JSX.Element {
  const styles = useStyles();
  const { t } = useTranslation();
  const [status, setStatus] = useState<ConsentStatus | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    consentApi
      .status()
      .then(setStatus)
      .catch((e) => setError(errorMessage(e)));
  }, []);

  const header = <EkranBasligi title={t('consent.title')} onBack={navigation.goBack} />;
  if (!status) {
    return (
      <Ekran header={header}>
        {error ? <HataBandi message={error} /> : <IlerlemeGostergesi label={t('common.loading')} />}
      </Ekran>
    );
  }
  return (
    <Ekran header={header}>
      <Kart style={styles.pad}>
        <Text style={[styles.body, { fontWeight: '700' }]}>{t('consent.purpose')}</Text>
        <Text style={styles.body}>{t('consent.intro')}</Text>
        <Text style={styles.body}>{status.consent_text_summary}</Text>
        <Text style={[styles.body, { fontWeight: '700' }]}>{t('consent.control')}</Text>
        <Text style={styles.body}>{t('consent.controlHint')}</Text>
        <Text style={styles.muted}>{t('consent.version', { version: status.current_version })}</Text>
      </Kart>
      <View style={styles.row}>
        <Switch value={accepted} onValueChange={setAccepted} accessibilityLabel={t('consent.accept')} />
        <Text style={styles.label}>{t('consent.accept')}</Text>
      </View>
      {error ? <HataBandi message={error} /> : null}
      <Dugme
        label={t('consent.approve')}
        disabled={!accepted}
        loading={busy}
        onPress={async () => {
          setBusy(true);
          try {
            await consentApi.grant(status.current_version);
            navigation.goBack();
          } catch (e) {
            setError(errorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
      />
      <Dugme variant="link" label={t('consent.later')} disabled={busy} onPress={navigation.goBack} />
    </Ekran>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    pad: { padding: space.lg, gap: space.md },
    body: { fontSize: 15, color: colors.text, lineHeight: 22 },
    muted: { fontSize: 13, color: colors.textMuted },
    row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTouch },
    label: { flex: 1, fontSize: 15, color: colors.text },
  }),
);
