// mobile/src/screens/AddMemberScreen.tsx — FR-4.1.12–4.1.14
/** Aile üyesi ekleme: beyan zorunlu; 18 yaş altında veli beyanı. */
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { profilesApi } from '../api/endpoints';
import { useProfiles } from '../auth/ProfilesContext';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { ProfilFormu } from '../components/ProfilFormu';
import type { MainStackParamList } from '../navigation/types';
import { errorMessage } from '../utils/errors';

type Props = NativeStackScreenProps<MainStackParamList, 'AddMember'>;

export function AddMemberScreen({ navigation }: Props): React.JSX.Element {
  const { t } = useTranslation();
  const { refresh } = useProfiles();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  return (
    <Ekran header={<EkranBasligi title={t('profile.addMemberTitle')} onBack={navigation.goBack} />}>
      <ProfilFormu
        isOwner={false}
        submitLabel={t('common.save')}
        busy={busy}
        serverError={error}
        onSubmit={async (input) => {
          setBusy(true);
          setError(null);
          try {
            await profilesApi.create(input);
            await refresh();
            navigation.goBack();
          } catch (e) {
            setError(e);
          } finally {
            setBusy(false);
          }
        }}
      />
      {error ? <HataBandi message={errorMessage(error)} /> : null}
    </Ekran>
  );
}
