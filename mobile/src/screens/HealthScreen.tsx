// mobile/src/screens/HealthScreen.tsx — E9, FR-4.1.7–4.1.15, FR-4.2.1, FR-4.2.8, UI_SPEC D5
/**
 * Sağlık bilgisi / Profil sekmesi: profil çipleri (+ Ekle; 6 profilde sınır mesajı — FR-4.1.13),
 * profil kartı (yaş, boy, kilo, VKİ virgüllü), kilo/VKİ geçmişi grafiği ve tek tek silme,
 * sağlık bilgileri (alerji / hastalık / ilaç) — rıza yoksa açık rıza çağrısı (FR-4.2.1),
 * hazır şablon, gizlilik ve veriler, çıkış.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, type CompositeScreenProps } from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { consentApi, healthApi, profilesApi } from '../api/endpoints';
import type { ConsentStatus, HealthRecord, WeightEntry } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { useProfiles } from '../auth/ProfilesContext';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { Ayirici, Kart } from '../components/Kart';
import { KiloGrafigi } from '../components/KiloGrafigi';
import { OnayPenceresi } from '../components/OnayPenceresi';
import { ProfilCipi } from '../components/ProfilCipi';
import type { MainStackParamList, TabParamList } from '../navigation/types';
import { colors, minTouch, space, typography } from '../theme/tokens';
import { errorMessage } from '../utils/errors';
import { formatDateTime, formatDecimal } from '../utils/format';

type Props = CompositeScreenProps<
  BottomTabScreenProps<TabParamList, 'Profile'>,
  NativeStackScreenProps<MainStackParamList>
>;

const MAX_PROFILES = 6;

export function HealthScreen({ navigation }: Props): React.JSX.Element {
  const { t } = useTranslation();
  const { logout } = useAuth();
  const { profiles, refresh } = useProfiles();
  const [activeId, setActiveId] = useState<number | null>(null);
  const [consent, setConsent] = useState<ConsentStatus | null>(null);
  const [records, setRecords] = useState<HealthRecord[]>([]);
  const [weights, setWeights] = useState<WeightEntry[]>([]);
  const [showBmi, setShowBmi] = useState(false);
  const [limitMessage, setLimitMessage] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<WeightEntry | null>(null);

  const active = profiles.find((p) => p.id === activeId) ?? profiles[0];

  const load = useCallback(async () => {
    if (!active) {
      return;
    }
    try {
      const [status, weightPage] = await Promise.all([consentApi.status(), profilesApi.weights(active.id)]);
      setConsent(status);
      setWeights(weightPage.items);
      setRecords(status.active ? (await healthApi.list(active.id)).items : []);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [active]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );
  useEffect(() => {
    void load();
  }, [load]);

  const byKind = (kind: HealthRecord['kind']): string => {
    const values = records.filter((r) => r.kind === kind).map((r) => r.value);
    return values.length > 0 ? values.join(', ') : t(`health.none.${kind}`);
  };

  const history = [
    ...weights.map((w) => ({ at: w.recorded_at, value: showBmi ? w.bmi : w.weight_kg })),
    ...(active ? [{ at: new Date().toISOString(), value: showBmi ? active.bmi : active.weight_kg }] : []),
  ];

  return (
    <Ekran header={<EkranBasligi title={t('health.title')} />}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {profiles.map((p) => (
          <ProfilCipi key={p.id} label={p.is_owner ? t('profile.me') : p.name} selected={active?.id === p.id} onPress={() => setActiveId(p.id)} />
        ))}
        <ProfilCipi
          label={t('health.addMember')}
          variant="add"
          onPress={() => (profiles.length >= MAX_PROFILES ? setLimitMessage(true) : navigation.navigate('AddMember'))}
        />
      </ScrollView>
      {limitMessage ? <HataBandi message={t('health.profileLimit')} /> : null}
      {error ? <HataBandi message={error} onRetry={load} /> : null}

      {active ? (
        <Kart style={styles.pad}>
          <Text style={styles.name}>{active.name}</Text>
          <Text style={styles.muted}>{t('health.age', { age: active.age })}</Text>
          <Text style={styles.body}>
            {t('health.metrics', {
              height: formatDecimal(active.height_cm, 0),
              weight: formatDecimal(active.weight_kg, 1),
              bmi: formatDecimal(active.bmi, 1),
            })}
          </Text>
          <Dugme label={t('health.editProfile')} variant="link" onPress={() => navigation.navigate('EditProfile', { profileId: active.id })} />
        </Kart>
      ) : null}

      {active ? (
        <Kart style={styles.pad}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>{t('health.weightHistory')}</Text>
            <View style={styles.toggle}>
              {[false, true].map((bmi) => (
                <Pressable
                  key={String(bmi)}
                  onPress={() => setShowBmi(bmi)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: showBmi === bmi }}
                  style={[styles.toggleItem, showBmi === bmi && styles.toggleSelected]}
                >
                  <Text style={[styles.toggleText, showBmi === bmi && styles.toggleTextSelected]}>
                    {t(bmi ? 'health.bmi' : 'health.kg')}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
          <KiloGrafigi points={history} unit={showBmi ? t('health.bmi') : t('health.kg')} />
          {weights.map((w) => (
            <View key={w.id} style={styles.rowBetween}>
              <Text style={styles.muted}>
                {formatDateTime(w.recorded_at)} · {formatDecimal(w.weight_kg, 1)} {t('health.kg')} · {t('health.bmi')} {formatDecimal(w.bmi, 1)}
              </Text>
              <Dugme label={t('common.delete')} variant="link" onPress={() => setPendingDelete(w)} />
            </View>
          ))}
        </Kart>
      ) : null}

      <Text style={styles.section} accessibilityRole="header">
        {t('health.healthInfo')}
      </Text>
      {consent && !consent.active ? (
        <Kart style={styles.pad}>
          <Text style={styles.body}>{t('health.consentCall')}</Text>
          <Dugme label={t('health.giveConsent')} onPress={() => navigation.navigate('Consent')} />
        </Kart>
      ) : active ? (
        <Kart>
          {(['ALERJI', 'KRONIK_HASTALIK', 'ILAC'] as const).map((kind, index) => (
            <View key={kind}>
              {index > 0 ? <Ayirici /> : null}
              <Pressable onPress={() => navigation.navigate('HealthEdit', { profileId: active.id })} accessibilityRole="button" style={styles.healthRow}>
                <Text style={styles.icon}>{kind === 'ALERJI' ? '⚠️' : kind === 'ILAC' ? '💊' : '📄'}</Text>
                <View style={styles.flex}>
                  <Text style={styles.cardTitle}>{t(`health.kinds.${kind}`)}</Text>
                  <Text style={styles.muted}>{byKind(kind)}</Text>
                </View>
                <Text style={styles.chevron}>›</Text>
              </Pressable>
            </View>
          ))}
        </Kart>
      ) : null}

      {active && consent?.active ? (
        <Kart>
          <Pressable onPress={() => navigation.navigate('Templates', { profileId: active.id })} accessibilityRole="button" style={styles.healthRow}>
            <Text style={[styles.cardTitle, styles.flex]}>{t('health.applyTemplate')}</Text>
            <Text style={styles.chevron}>›</Text>
          </Pressable>
        </Kart>
      ) : null}
      <Kart>
        <Pressable onPress={() => navigation.navigate('Privacy')} accessibilityRole="button" style={styles.healthRow}>
          <Text style={[styles.cardTitle, styles.flex]}>{t('health.privacy')}</Text>
          <Text style={styles.chevron}>›</Text>
        </Pressable>
      </Kart>
      {__DEV__ ? <Dugme label={t('dev.gallery')} variant="link" onPress={() => navigation.navigate('ComponentGallery')} /> : null}
      <Dugme label={t('auth.logout')} variant="secondary" onPress={() => void logout()} />

      <OnayPenceresi
        visible={pendingDelete !== null}
        title={t('health.deleteWeightTitle')}
        message={t('health.deleteWeightMessage')}
        confirmLabel={t('common.delete')}
        destructive
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (pendingDelete && active) {
            try {
              await profilesApi.removeWeight(active.id, pendingDelete.id);
            } catch (e) {
              setError(errorMessage(e));
            }
          }
          setPendingDelete(null);
          await load();
        }}
      />
    </Ekran>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pad: { padding: space.lg, gap: space.xs },
  name: { fontSize: 22, fontWeight: '700', color: colors.primary },
  muted: { fontSize: 13, color: colors.textMuted, flexShrink: 1 },
  body: { fontSize: 15, color: colors.text },
  cardTitle: { ...typography.cardTitle, color: colors.text },
  section: { ...typography.section, color: colors.text },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  toggle: { flexDirection: 'row', borderWidth: 1, borderColor: colors.border, borderRadius: 999, overflow: 'hidden' },
  toggleItem: { minHeight: minTouch, paddingHorizontal: space.lg, justifyContent: 'center' },
  toggleSelected: { backgroundColor: colors.primary },
  toggleText: { color: colors.primary, fontWeight: '600' },
  toggleTextSelected: { color: colors.onPrimary },
  healthRow: { flexDirection: 'row', alignItems: 'center', padding: space.lg, gap: space.md, minHeight: minTouch + 8 },
  icon: { fontSize: 20 },
  chevron: { fontSize: 24, color: colors.textMuted },
});
