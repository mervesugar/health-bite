// mobile/src/screens/PlanScreen.tsx — E7, FR-4.8.1–4.8.9, NFR-5.2.4, UI_SPEC D6–D7
/**
 * Haftalık plan: "Bu plan bir taslaktır" (FR-4.8.9), 7 gün şeridi (D6), öğün kartları (en kötü
 * üye sonucu rozeti), uygun tarif yoksa "Uygun tarif bulunamadı" (FR-4.8.4), fiş verisi yoksa
 * not (A1), sağlık bilgisi olmayan üye seçiliyse onay (A2); üye seçimi + "Plan oluştur" ve
 * "Alışveriş listesi" (D7). Gösterilen her tarif uyum motorundan geçmiştir (NFR-5.2.4).
 */
import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, type CompositeScreenProps } from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { ApiError } from '../api/client';
import { plansApi } from '../api/endpoints';
import type { Plan } from '../api/types';
import { useProfiles } from '../auth/ProfilesContext';
import { BosDurum } from '../components/BosDurum';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { IlerlemeGostergesi } from '../components/IlerlemeGostergesi';
import { Kart } from '../components/Kart';
import { OnayPenceresi } from '../components/OnayPenceresi';
import { ProfilCipi } from '../components/ProfilCipi';
import { TibbiUyari } from '../components/TibbiUyari';
import { UyumRozeti } from '../components/UyumRozeti';
import type { MainStackParamList, TabParamList } from '../navigation/types';
import { colors, minTouch, radius, space } from '../theme/tokens';
import { errorMessage } from '../utils/errors';

type Props = CompositeScreenProps<
  BottomTabScreenProps<TabParamList, 'Plan'>,
  NativeStackScreenProps<MainStackParamList>
>;

export function PlanScreen({ navigation }: Props): React.JSX.Element {
  const { t } = useTranslation();
  const { profiles, selectedIds, setSelectedIds } = useProfiles();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [day, setDay] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [askNoHealth, setAskNoHealth] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setPlan(await plansApi.latest());
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoaded(true);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const create = async (confirmWithoutHealth: boolean): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      setPlan(await plansApi.create(selectedIds, confirmWithoutHealth));
      setDay(0);
      setAskNoHealth(null);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'HEALTH_INFO_MISSING') {
        setAskNoHealth(e.message);
      } else {
        setError(errorMessage(e));
      }
    } finally {
      setBusy(false);
    }
  };

  const days = t('common.daysShort', { returnObjects: true }) as string[];
  const current = plan?.days[day];

  return (
    <Ekran header={<EkranBasligi title={t('plan.title')} subtitle={plan?.draft_note ?? t('plan.draft')} />}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {profiles.map((p) => (
          <ProfilCipi
            key={p.id}
            label={p.is_owner ? t('profile.me') : p.name}
            selected={selectedIds.length === 0 || selectedIds.includes(p.id)}
            onPress={() => setSelectedIds(selectedIds.includes(p.id) ? selectedIds.filter((x) => x !== p.id) : [...selectedIds, p.id])}
          />
        ))}
      </ScrollView>
      <View style={styles.row}>
        <Dugme label={t('plan.create')} onPress={() => void create(false)} loading={busy} style={styles.flex} />
        <Dugme label={t('plan.shoppingList')} variant="secondary" onPress={() => navigation.navigate('ShoppingList')} style={styles.flex} />
      </View>
      {busy ? <IlerlemeGostergesi label={t('plan.creating')} /> : null}
      {error ? <HataBandi message={error} onRetry={load} /> : null}
      {loaded && !plan && !busy ? <BosDurum message={t('plan.empty')} /> : null}
      {plan?.no_receipt_data ? <Text style={styles.note}>{t('plan.noReceiptData')}</Text> : null}
      {plan ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.days}>
          {plan.days.map((d, index) => {
            const date = new Date(`${d.date}T12:00:00Z`);
            const selected = index === day;
            return (
              <Pressable
                key={d.day_index}
                onPress={() => setDay(index)}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                style={[styles.day, selected && styles.daySelected]}
              >
                <Text style={[styles.dayNumber, selected && styles.dayTextSelected]}>{date.getUTCDate()}</Text>
                <Text style={[styles.dayName, selected && styles.dayTextSelected]}>{days[(date.getUTCDay() + 6) % 7]}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
      {current?.meals.map((meal) => (
        <Pressable
          key={meal.id}
          onPress={() => (meal.not_found ? undefined : navigation.navigate('RecipeDetail', { meal }))}
          accessibilityRole="button"
        >
          <Kart style={styles.meal}>
            <View style={styles.flex}>
              <Text style={styles.slot}>{t(`plan.slot.${meal.slot}`)}</Text>
              <Text style={styles.recipe}>{meal.not_found ? t('plan.notFound') : meal.recipe_name}</Text>
            </View>
            {meal.result ? <UyumRozeti result={meal.result} size="sm" /> : null}
          </Kart>
        </Pressable>
      ))}
      {plan ? <TibbiUyari /> : null}
      <OnayPenceresi
        visible={askNoHealth !== null}
        title={t('plan.noHealthTitle')}
        message={askNoHealth ?? ''}
        confirmLabel={t('plan.createAnyway')}
        onCancel={() => setAskNoHealth(null)}
        onConfirm={() => void create(true)}
      />
    </Ekran>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: space.md },
  note: { fontSize: 13, color: colors.textMuted },
  days: { gap: space.sm },
  day: {
    width: 56,
    minHeight: 64,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  daySelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  dayNumber: { fontSize: 18, fontWeight: '700', color: colors.text },
  dayName: { fontSize: 13, color: colors.textMuted },
  dayTextSelected: { color: colors.onPrimary },
  meal: { flexDirection: 'row', alignItems: 'center', padding: space.lg, gap: space.md, minHeight: minTouch + 24 },
  slot: { fontSize: 13, color: colors.textMuted },
  recipe: { fontSize: 17, fontWeight: '600', color: colors.primary },
});
