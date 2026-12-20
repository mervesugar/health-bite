// mobile/src/screens/ProfileSetupScreen.tsx — E1 (kayıt sonrası), FR-4.1.7–4.1.9
/** Kayıttan sonra hesap sahibi profili oluşturma. */
import { Text, themed } from '../theme/Theme';
import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';

import { profilesApi } from '../api/endpoints';
import { useAuth } from '../auth/AuthContext';
import { useProfiles } from '../auth/ProfilesContext';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { ProfilFormu } from '../components/ProfilFormu';

import { errorMessage } from '../utils/errors';

export function ProfileSetupScreen(): React.JSX.Element {
  const styles = useStyles();
  const { t } = useTranslation();
  const { refresh } = useProfiles();
  const { logout } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  return (
    <Ekran header={<EkranBasligi title={t('profile.setupTitle')} subtitle={t('profile.setupSubtitle')} />}>
      <Text style={styles.info}>{t('profile.setupInfo')}</Text>
      <ProfilFormu
        isOwner
        submitLabel={t('common.save')}
        busy={busy}
        serverError={error}
        onSubmit={async (input) => {
          setBusy(true);
          setError(null);
          try {
            await profilesApi.create(input);
            await refresh();
          } catch (e) {
            setError(e);
          } finally {
            setBusy(false);
          }
        }}
      />
      {error ? <HataBandi message={errorMessage(error)} /> : null}
      <Dugme label={t('auth.logout')} variant="link" onPress={() => void logout()} />
    </Ekran>
  );
}

const useStyles = themed(colors => StyleSheet.create({ info: { fontSize: 15, color: colors.textMuted } }));
