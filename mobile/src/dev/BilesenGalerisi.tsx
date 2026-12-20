// mobile/src/dev/BilesenGalerisi.tsx — UI_SPEC §3 (geliştirme ekranı), UI-3.1.5
/** Yalnızca geliştirme kipinde açılan ortak bileşen galerisi (görsel kontrol için). */
import { Text } from '../theme/Theme';
import React, { useState } from 'react';

import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { Alan } from '../components/Alan';
import { BosDurum } from '../components/BosDurum';
import { BuyukSonucKarti } from '../components/BuyukSonucKarti';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { IlerlemeGostergesi } from '../components/IlerlemeGostergesi';
import { Ayirici, Kart } from '../components/Kart';
import { KiloGrafigi } from '../components/KiloGrafigi';
import { OnayPenceresi } from '../components/OnayPenceresi';
import { ProfilCipi } from '../components/ProfilCipi';
import { TibbiUyari } from '../components/TibbiUyari';
import { UrunSatiri } from '../components/UrunSatiri';
import { UyumRozeti } from '../components/UyumRozeti';
import type { MainStackParamList } from '../navigation/types';
import { typography } from '../theme/tokens';

type Props = NativeStackScreenProps<MainStackParamList, 'ComponentGallery'>;

const SAMPLE_POINTS = [
  { at: '2026-09-01T09:00:00Z', value: 72.4 },
  { at: '2026-10-01T09:00:00Z', value: 71.8 },
  { at: '2026-11-01T09:00:00Z', value: 70.9 },
];

export function BilesenGalerisi({ navigation }: Props): React.JSX.Element {
  const { t } = useTranslation();
  const [chip, setChip] = useState(true);
  const [dialog, setDialog] = useState(false);
  const sample = t('dev.sample');
  return (
    <Ekran header={<EkranBasligi title={t('dev.gallery')} onBack={() => navigation.goBack()} />}>
      <Text style={typography.section}>{t('dev.badges')}</Text>
      <UyumRozeti result="UYGUN" />
      <UyumRozeti result="DIKKAT" />
      <UyumRozeti result="UYGUN_DEGIL" size="sm" />
      <BuyukSonucKarti result="UYGUN_DEGIL" title={t('result.UYGUN_DEGIL')} summary={sample} />
      <Kart>
        <UrunSatiri title={sample} subtitle={sample} result="UYGUN" />
        <Ayirici />
        <UrunSatiri title={sample} subtitle={sample} result="DIKKAT" price="12,50 ₺" />
      </Kart>
      <ProfilCipi label={sample} selected={chip} onPress={() => setChip(!chip)} />
      <ProfilCipi label={t('profile.addMember')} variant="add" />
      <Alan label={sample} hint={sample} />
      <Alan label={sample} error={t('errors.required')} />
      <Dugme label={sample} onPress={() => setDialog(true)} />
      <Dugme label={sample} variant="secondary" onPress={() => setDialog(true)} />
      <Dugme label={sample} variant="danger" onPress={() => setDialog(true)} />
      <Dugme label={sample} loading onPress={() => setDialog(true)} />
      <HataBandi message={t('errors.network')} onRetry={() => setChip(!chip)} />
      <BosDurum message={sample} />
      <IlerlemeGostergesi label={t('common.loading')} />
      <KiloGrafigi points={SAMPLE_POINTS} unit={t('health.kg')} />
      <TibbiUyari />
      <OnayPenceresi
        visible={dialog}
        title={sample}
        message={sample}
        confirmLabel={t('common.confirm')}
        onConfirm={() => setDialog(false)}
        onCancel={() => setDialog(false)}
      />
    </Ekran>
  );
}
