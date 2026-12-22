// mobile/src/screens/LabelCheckScreen.tsx — FR-4.4.5, FR-4.5.1, FR-4.5.4, NFR-5.2.1
import React, { useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { compatApi } from '../api/endpoints';
import type { EvaluateResponse } from '../api/types';
import { useProfiles } from '../auth/ProfilesContext';
import { Alan } from '../components/Alan';
import { LabelReader } from '../components/LabelReader';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { Kart } from '../components/Kart';
import { ProfilePicker } from '../components/ProfilePicker';
import { TibbiUyari } from '../components/TibbiUyari';
import { UyumRozeti } from '../components/UyumRozeti';
import type { MainStackParamList } from '../navigation/types';
import { Text, useTheme } from '../theme/Theme';
import { errorMessage } from '../utils/errors';

type Props = NativeStackScreenProps<MainStackParamList, 'LabelCheck'>;
export function LabelCheckScreen({ navigation, route }: Props) {
  const { t } = useTranslation();
  const { palette: p } = useTheme();
  const { selectedIds } = useProfiles();
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [answer, setAnswer] = useState<{ key: string; data: EvaluateResponse }>();
  const key = JSON.stringify([draft, selectedIds]);
  const result = answer?.key === key ? answer.data : undefined;
  const run = async () => {
    Keyboard.dismiss();
    setBusy(true);
    setError('');
    try {
      const data = await compatApi.evaluateLabel(draft.trim(), selectedIds);
      setAnswer({ key, data });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
      <Ekran header={<EkranBasligi title={t('product.checkLabel')} onBack={navigation.goBack} />}>
        <Text style={{ fontSize: 20, fontWeight: '700' }}>{route.params.name}</Text>
        <ProfilePicker disabled={busy} />
        <Text style={{ color: p.textMuted, lineHeight: 22 }}>{t('product.labelHint')}</Text>
        <LabelReader disabled={busy} onUse={(value) => { setDraft(value); setAnswer(undefined); setError(''); }} />
        <Alan
          label={t('product.ingredients')}
          value={draft}
          multiline
          maxLength={3000}
          editable={!busy}
          style={{ minHeight: 130, maxHeight: 190, textAlignVertical: 'top' }}
          onChangeText={(value) => {
            setDraft(value);
            setAnswer(undefined);
            setError('');
          }}
        />
        {!!error && (
          <Text accessibilityRole="alert" style={{ color: p.danger }}>
            {error}
          </Text>
        )}
        <Dugme
          label={t('product.labelRun')}
          onPress={run}
          loading={busy}
          disabled={!draft.trim() || !!result}
        />
        {result && (
          <Kart style={{ padding: 16, gap: 14 }}>
            <Text accessibilityLiveRegion="polite" style={{ color: p.warning, lineHeight: 21 }}>
              {t('product.labelScope')}
            </Text>
            {result.results.map((r) => (
              <View key={r.profile_id} style={{ gap: 7 }}>
                <Text style={{ fontWeight: '700' }}>{r.profile_name}</Text>
                {r.result && r.result !== 'UYGUN' && <UyumRozeti result={r.result} />}
                {!!r.message && <Text>{r.message}</Text>}
                {r.result === 'UYGUN' && <Text>{t('product.labelMissing')}</Text>}
                {r.reasons.map((reason, i) => (
                  <Text key={i}>
                    {[reason.ingredient, reason.description, reason.pharmacist_advice]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                ))}
                {[...r.notes, ...r.missing_info].map((v, i) => (
                  <Text key={i}>{v}</Text>
                ))}
              </View>
            ))}
          </Kart>
        )}
        {!!route.params.barcode && <Dugme variant="secondary" disabled={busy}
          label={t('product.addProduct')} onPress={() => navigation.navigate('AddProduct', {
            barcode: route.params.barcode, draft,
          })} />}
        <TibbiUyari />
      </Ekran>
    </KeyboardAvoidingView>
  );
}
