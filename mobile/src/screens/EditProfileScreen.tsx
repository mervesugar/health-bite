// mobile/src/screens/EditProfileScreen.tsx — FR-4.1.7–4.1.11, FR-4.1.15
/** Profil düzenleme (kilo değişince eski değer geçmişe yazılır) ve aile üyesini silme. */
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { profilesApi } from '../api/endpoints';
import { purgeLibrary } from '../components/LocalLibrary';
import { useProfiles } from '../auth/ProfilesContext';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { OnayPenceresi } from '../components/OnayPenceresi';
import { ProfilFormu } from '../components/ProfilFormu';
import type { MainStackParamList } from '../navigation/types';
import { errorMessage } from '../utils/errors';

type Props = NativeStackScreenProps<MainStackParamList, 'EditProfile'>;

export function EditProfileScreen({ navigation, route }: Props): React.JSX.Element {
  const { t } = useTranslation();
  const { profiles, refresh } = useProfiles();
  const profile = profiles.find((p) => p.id === route.params.profileId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!profile) {
    return (
      <Ekran header={<EkranBasligi title={t('profile.editTitle')} onBack={navigation.goBack} />}>
        <HataBandi message={t('errors.notFound')} />
      </Ekran>
    );
  }

  return (
    <Ekran header={<EkranBasligi title={t('profile.editTitle')} onBack={navigation.goBack} />}>
      <ProfilFormu
        isOwner={profile.is_owner}
        initial={profile}
        submitLabel={t('common.save')}
        busy={busy}
        serverError={error}
        onSubmit={async (input) => {
          setBusy(true);
          setError(null);
          try {
            const { is_owner: _owner, ...changes } = input;
            await profilesApi.update(profile.id, changes);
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
      {!profile.is_owner ? (
        <Dugme label={t('profile.deleteMember')} variant="danger" onPress={() => setConfirmDelete(true)} />
      ) : null}
      <OnayPenceresi
        visible={confirmDelete}
        title={t('profile.deleteMember')}
        message={t('profile.deleteMemberMessage', { name: profile.name })}
        confirmLabel={t('common.delete')}
        destructive
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          try {
            await profilesApi.remove(profile.id);
            await purgeLibrary(profiles.find((p) => p.is_owner)?.id, profile.id).catch(() => undefined);
            await refresh();
            setConfirmDelete(false);
            navigation.goBack();
          } catch (e) {
            setConfirmDelete(false);
            setError(e);
          }
        }}
      />
    </Ekran>
  );
}
