// mobile/src/screens/RecipeDetailScreen.tsx — FR-4.8.3, FR-4.8.5, NFR-5.2.1
/** Tarif ayrıntısı: malzemeler, adımlar, kişi bazlı sonuç ve "Tarifi yenile". */
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { plansApi } from '../api/endpoints';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { Ayirici, Kart } from '../components/Kart';
import { TibbiUyari } from '../components/TibbiUyari';
import { UyumRozeti } from '../components/UyumRozeti';
import type { MainStackParamList } from '../navigation/types';
import { colors, space, typography } from '../theme/tokens';
import { errorMessage } from '../utils/errors';

type Props = NativeStackScreenProps<MainStackParamList, 'RecipeDetail'>;

export function RecipeDetailScreen({ navigation, route }: Props): React.JSX.Element {
  const { t } = useTranslation();
  const [meal, setMeal] = useState(route.params.meal);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const regenerate = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const plan = await plansApi.regenerate(meal.id);
      const updated = plan.days.flatMap((d) => d.meals).find((m) => m.id === meal.id);
      if (updated) {
        setMeal(updated);
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Ekran header={<EkranBasligi title={meal.recipe_name ?? t('plan.notFound')} onBack={navigation.goBack} />}>
      <Text style={styles.muted}>{t(`plan.slot.${meal.slot}`)}</Text>
      <Text style={styles.section}>{t('plan.ingredients')}</Text>
      <Kart style={styles.pad}>
        {meal.ingredients.map((i) => (
          <Text key={i} style={styles.body}>
            • {i}
          </Text>
        ))}
      </Kart>
      <Text style={styles.section}>{t('plan.steps')}</Text>
      <Kart style={styles.pad}>
        {meal.steps.map((s, index) => (
          <Text key={`${index}-${s}`} style={styles.body}>
            {index + 1}. {s}
          </Text>
        ))}
      </Kart>
      <Text style={styles.section}>{t('product.familyResults')}</Text>
      <Kart>
        {meal.profiles.map((p, index) => (
          <View key={p.profile_id}>
            {index > 0 ? <Ayirici /> : null}
            <View style={styles.row}>
              <Text style={[styles.body, styles.flex]}>{p.profile_name}</Text>
              {p.result ? <UyumRozeti result={p.result} size="sm" /> : <Text style={styles.muted}>{t('results.noResult')}</Text>}
            </View>
          </View>
        ))}
      </Kart>
      {error ? <HataBandi message={error} /> : null}
      <Dugme label={t('plan.regenerate')} variant="secondary" onPress={regenerate} loading={busy} />
      <TibbiUyari />
    </Ekran>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pad: { padding: space.lg, gap: space.sm },
  section: { ...typography.section, color: colors.text },
  muted: { fontSize: 13, color: colors.textMuted },
  body: { fontSize: 15, color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', padding: space.lg, gap: space.md },
});
