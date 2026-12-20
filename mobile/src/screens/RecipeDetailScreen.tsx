// mobile/src/screens/RecipeDetailScreen.tsx — FR-4.8.3, FR-4.8.5, NFR-5.2.1
/** Tarif ayrıntısı: malzemeler, adımlar, kişi bazlı sonuç ve "Tarifi yenile". */
import { Circle, CheckCircle2 } from 'lucide-react-native';
import { Text, themed, useTheme } from '../theme/Theme';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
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
import { space, typography } from '../theme/tokens';
import { errorMessage } from '../utils/errors';

type Props = NativeStackScreenProps<MainStackParamList, 'RecipeDetail'>;

export function RecipeDetailScreen({ navigation, route }: Props): React.JSX.Element {
  const styles = useStyles();
  const { palette: p } = useTheme();
  const [checked, mark] = useState<number[]>([]);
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
        mark([]);
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Ekran header={<EkranBasligi title={t('plan.recipe')} onBack={navigation.goBack} />}>
      <Text style={styles.muted}>{t(`plan.slot.${meal.slot}`)}</Text>
      <Text style={{ fontSize: 26, fontWeight: '700', letterSpacing: -0.7 }}>
        {meal.recipe_name ?? t('plan.notFound')}
      </Text>
      <View style={{ gap: 5 }}>
        <Text style={styles.section}>
          {t('plan.ingredients')} · {checked.length}/{meal.ingredients.length}
        </Text>
        <Text style={styles.muted}>{t('plan.check')}</Text>
      </View>
      <Kart style={styles.pad}>
        {meal.ingredients.map((ingredient, i) => (
          <Pressable
            key={i}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: checked.includes(i) }}
            onPress={() => mark((prev) => (prev.includes(i) ? prev.filter((n) => n !== i) : [...prev, i]))}
            style={{ minHeight: 48, flexDirection: 'row', gap: 12, alignItems: 'center' }}
          >
            {checked.includes(i) ? <CheckCircle2 color={p.success} /> : <Circle color={p.textMuted} />}
            <Text
              style={[
                styles.body,
                styles.flex,
                checked.includes(i) && { textDecorationLine: 'line-through', color: p.textMuted },
              ]}
            >
              {ingredient}
            </Text>
          </Pressable>
        ))}
      </Kart>
      <Text style={styles.section}>{t('plan.steps')}</Text>
      <Kart style={styles.pad}>
        {meal.steps.map((s, index) => (
          <View key={index} style={{ flexDirection: 'row', gap: 12, paddingVertical: 7 }}>
            <View
              style={{
                height: 30,
                width: 30,
                backgroundColor: p.peach,
                borderRadius: 15,
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              <Text
                accessibilityLabel={t('plan.step', { n: index + 1 })}
                style={{ color: p.accent, fontWeight: '700' }}
              >
                {index + 1}
              </Text>
            </View>
            <Text style={[styles.body, styles.flex, { lineHeight: 23 }]}>{s}</Text>
          </View>
        ))}
      </Kart>
      <Text style={styles.section}>{t('product.familyResults')}</Text>
      <Kart>
        {!meal.profiles.length && <Text style={styles.muted}>{t('results.noResult')}</Text>}
        {meal.profiles.map((p, index) => (
          <View key={p.profile_id}>
            {index > 0 ? <Ayirici /> : null}
            <View style={styles.row}>
              <Text style={[styles.body, styles.flex]}>{p.profile_name}</Text>
              {p.result ? (
                <UyumRozeti result={p.result} size="sm" />
              ) : (
                <Text style={styles.muted}>{t('results.noResult')}</Text>
              )}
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

const useStyles = themed((colors) =>
  StyleSheet.create({
    flex: { flex: 1 },
    pad: { padding: space.lg, gap: space.sm },
    section: { ...typography.section, color: colors.text },
    muted: { fontSize: 13, color: colors.textMuted },
    body: { fontSize: 15, color: colors.text },
    row: { flexDirection: 'row', alignItems: 'center', padding: space.lg, gap: space.md },
  }),
);
