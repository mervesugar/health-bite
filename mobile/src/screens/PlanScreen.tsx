// mobile/src/screens/PlanScreen.tsx — E7, FR-4.8.1–4.8.9, NFR-5.2.4, UI_SPEC D6–D7
/**
 * Haftalık plan: "Bu plan bir taslaktır" (FR-4.8.9), 7 gün şeridi (D6), öğün kartları (en kötü
 * üye sonucu rozeti), uygun tarif yoksa "Uygun tarif bulunamadı" (FR-4.8.4), fiş verisi yoksa
 * not (A1), sağlık bilgisi olmayan üye seçiliyse onay (A2); üye seçimi + "Plan oluştur" ve
 * "Alışveriş listesi" (D7). Gösterilen her tarif uyum motorundan geçmiştir (NFR-5.2.4).
 */
import { Text, themed, useTheme } from '../theme/Theme';
import { ProfilePicker } from '../components/ProfilePicker';
import { formatDate } from '../utils/format';
import { CalendarDays, ReceiptText, Sunrise, Sun, Moon } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, type CompositeScreenProps } from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { ApiError } from '../api/client';
import { plansApi } from '../api/endpoints';
import type { Plan } from '../api/types';
import { useProfiles } from '../auth/ProfilesContext';

import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { IlerlemeGostergesi } from '../components/IlerlemeGostergesi';
import { Kart } from '../components/Kart';
import { OnayPenceresi } from '../components/OnayPenceresi';
import { TibbiUyari } from '../components/TibbiUyari';
import { UyumRozeti } from '../components/UyumRozeti';
import type { MainStackParamList, TabParamList } from '../navigation/types';
import { minTouch, radius, space } from '../theme/tokens';
import { errorMessage } from '../utils/errors';

type Props = CompositeScreenProps<
  BottomTabScreenProps<TabParamList, 'Plan'>,
  NativeStackScreenProps<MainStackParamList>
>;

export function PlanScreen({ navigation }: Props): React.JSX.Element {
  const styles = useStyles();
  const { palette: colors } = useTheme();
  const { t } = useTranslation();
  const { profiles, selectedIds } = useProfiles();
  const [saved, setPlan] = useState<Plan | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [day, setDay] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [askNoHealth, setAskNoHealth] = useState<string | null>(null);

  const [consentRequired, setConsentRequired] = useState(false);
  const request = React.useRef(0);
  const plan =
    saved &&
    saved.profile_ids.length === selectedIds.length &&
    saved.profile_ids.every((id) => selectedIds.includes(id))
      ? saved
      : null;
  const load = useCallback(async () => {
    const ticket = ++request.current;
    try {
      const latest = await plansApi.latest();
      if (ticket !== request.current) return;
      setPlan(latest);
      setDay((i) => (latest?.days[i] ? i : 0));
      setError(null);
    } catch (e) {
      if (ticket === request.current) setError(errorMessage(e));
    } finally {
      if (ticket === request.current) setLoaded(true);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      setConsentRequired(false);
      void load();
    }, [load]),
  );

  const create = async (confirmWithoutHealth: boolean): Promise<void> => {
    if (busy || !selectedIds.length) return;
    const ticket = ++request.current;
    setAskNoHealth(null);
    setBusy(true);
    setError(null);
    try {
      const created = await plansApi.create(selectedIds, confirmWithoutHealth);
      if (ticket !== request.current) return;
      setPlan(created);
      setDay(0);
      setAskNoHealth(null);
    } catch (e) {
      if (ticket !== request.current) return;
      if (e instanceof ApiError && e.code === 'CONSENT_REQUIRED') {
        setConsentRequired(true);
      } else if (e instanceof ApiError && e.code === 'HEALTH_INFO_MISSING') {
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
  const today = plan?.days.findIndex((d) => formatDate(d.date) === formatDate(new Date())) ?? -1;

  return (
    <Ekran
      assistantSpace
      header={<EkranBasligi title={t('plan.title')} subtitle={plan ? t('plan.draft') : undefined} />}
    >
      <ProfilePicker
        disabled={busy}
        selectionLabel={profiles
          .filter((x) => selectedIds.includes(x.id))
          .map((x) => x.name)
          .join(', ')}
      />
      {!loaded || busy ? (
        <IlerlemeGostergesi label={busy ? t('plan.creating') : t('common.loading')} />
      ) : null}
      {error ? <HataBandi message={error} onRetry={load} /> : null}
      {loaded && !plan && !busy && !error ? (
        <View style={{ gap: 18 }}>
          <View style={{ backgroundColor: colors.primary, borderRadius: 22, padding: 20, gap: 14 }}>
            <View style={{ flexDirection: 'row', gap: 9, alignItems: 'center' }}>
              <CalendarDays color={colors.onPrimary} size={21} />
              <Text style={{ fontWeight: '600', color: colors.onPrimary }}>{t('plan.schedule')}</Text>
            </View>
            <Text
              accessibilityRole="header"
              style={{ color: colors.onPrimary, fontSize: 28, fontWeight: '700', letterSpacing: -0.6 }}
            >
              {t('plan.intro')}
            </Text>
            <Text style={{ fontSize: 15, lineHeight: 22, color: colors.onPrimary }}>
              {t(saved ? 'plan.other' : 'plan.empty')}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <ReceiptText size={21} color={colors.textMuted} />
            <Text style={[styles.note, { flex: 1, lineHeight: 20 }]}>{t('plan.basis')}</Text>
          </View>
        </View>
      ) : null}
      {plan?.no_receipt_data ? <Text style={styles.note}>{t('plan.noReceiptData')}</Text> : null}
      {plan?.days.length ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.note}>
            {formatDate(plan.days[0].date)} – {formatDate(plan.days[plan.days.length - 1].date)}
          </Text>
          {today >= 0 && day !== today ? (
            <Dugme variant="link" label={t('plan.today')} onPress={() => setDay(today)} />
          ) : null}
          <View style={styles.days}>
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
                  <Text style={[styles.dayNumber, selected && styles.dayTextSelected]}>
                    {date.getUTCDate()}
                  </Text>
                  <Text style={[styles.dayName, selected && styles.dayTextSelected]}>
                    {days[(date.getUTCDay() + 6) % 7]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
      {current?.meals.map((meal) => (
        <Pressable
          key={meal.id}
          disabled={meal.not_found}
          onPress={() => (meal.not_found ? undefined : navigation.navigate('RecipeDetail', { meal }))}
          accessibilityRole="button"
        >
          <Kart style={styles.meal}>
            <View style={{ padding: 12, borderRadius: 15, backgroundColor: colors.peach }}>
              {React.createElement({ KAHVALTI: Sunrise, OGLE: Sun, AKSAM: Moon }[meal.slot], {
                color: colors.accent,
                size: 23,
              })}
            </View>
            <View style={styles.flex}>
              <Text style={styles.slot}>{t(`plan.slot.${meal.slot}`)}</Text>
              <Text style={styles.recipe}>{meal.not_found ? t('plan.notFound') : meal.recipe_name}</Text>
            </View>
            {meal.result ? <UyumRozeti result={meal.result} size="sm" /> : null}
          </Kart>
        </Pressable>
      ))}
      {consentRequired ? (
        <Dugme label={t('health.giveConsent')} onPress={() => navigation.navigate('Consent')} />
      ) : (
        <Dugme
          label={plan ? t('plan.new') : t('plan.create')}
          variant={plan ? 'secondary' : 'primary'}
          onPress={() => void create(false)}
          disabled={!loaded || !selectedIds.length}
          loading={busy}
        />
      )}
      <Dugme
        label={t('plan.shoppingList')}
        variant={plan ? 'primary' : 'secondary'}
        onPress={() => navigation.navigate('ShoppingList')}
      />
      <TibbiUyari />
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

const useStyles = themed((colors) =>
  StyleSheet.create({
    flex: { flex: 1 },
    row: { flexDirection: 'row', gap: space.md },
    note: { fontSize: 13, color: colors.textMuted },
    days: { gap: 4, flexDirection: 'row', flexWrap: 'wrap' },
    day: {
      flex: 1,
      minWidth: 44,
      minHeight: 64,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    daySelected: { backgroundColor: colors.action, borderColor: colors.action },
    dayNumber: { fontSize: 18, fontWeight: '700', color: colors.text },
    dayName: { fontSize: 13, color: colors.textMuted },
    dayTextSelected: { color: colors.onAction },
    meal: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: space.lg,
      gap: space.md,
      minHeight: minTouch + 24,
    },
    slot: { fontSize: 13, color: colors.textMuted },
    recipe: { fontSize: 17, fontWeight: '600', color: colors.primary },
  }),
);
