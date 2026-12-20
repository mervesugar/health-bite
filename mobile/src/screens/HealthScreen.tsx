// mobile/src/screens/HealthScreen.tsx — E9, FR-4.1.7–4.1.15, FR-4.2.1, FR-4.2.8, UI_SPEC D5
/**
 * Sağlık bilgisi / Profil sekmesi: profil çipleri (+ Ekle; 6 profilde sınır mesajı — FR-4.1.13),
 * profil kartı (yaş, boy, kilo, VKİ virgüllü), kilo/VKİ geçmişi grafiği ve tek tek silme,
 * sağlık bilgileri (alerji / hastalık / ilaç) — rıza yoksa açık rıza çağrısı (FR-4.2.1),
 * hazır şablon, gizlilik ve veriler, çıkış.
 */
import { Text, themed, useTheme } from '../theme/Theme';
import {
  Settings,
  UsersRound,
  ShieldCheck,
  LayoutTemplate,
  ChartNoAxesCombined,
  TriangleAlert,
  Pill,
  ClipboardList,
  ChevronRight,
  Pencil,
  Trash2,
} from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, type CompositeScreenProps } from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { consentApi, healthApi, profilesApi } from '../api/endpoints';
import type { ConsentStatus, HealthRecord, WeightEntry } from '../api/types';
import { PhotoEditor } from '../components/LocalLibrary';
import { useProfiles } from '../auth/ProfilesContext';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { Ayirici, Kart } from '../components/Kart';
import { LoadingRows } from '../components/LoadingRows';
import { KiloGrafigi } from '../components/KiloGrafigi';
import { OnayPenceresi } from '../components/OnayPenceresi';
import { ProfilCipi } from '../components/ProfilCipi';
import type { MainStackParamList, TabParamList } from '../navigation/types';
import { minTouch, space, typography } from '../theme/tokens';
import { errorMessage } from '../utils/errors';
import { formatDateTime, formatDecimal } from '../utils/format';

type Props = CompositeScreenProps<
  BottomTabScreenProps<TabParamList, 'Profile'>,
  NativeStackScreenProps<MainStackParamList>
>;

export function HealthScreen({ navigation }: Props): React.JSX.Element {
  const styles = useStyles();
  const { palette: colors } = useTheme();
  const { t } = useTranslation();
  const { profiles, refresh } = useProfiles();
  const [activeId, setActiveId] = useState<number | null>(null);
  const [consent, setConsent] = useState<ConsentStatus | null>(null);
  const [records, setRecords] = useState<HealthRecord[]>([]);
  const [showAll, expand] = useState(false);
  const [weights, setWeights] = useState<WeightEntry[]>([]);
  const [showBmi, setShowBmi] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<WeightEntry | null>(null);

  const active = profiles.find((p) => p.id === activeId) ?? profiles.find((p) => p.is_owner) ?? profiles[0];

  const request = React.useRef(0);
  const load = useCallback(async () => {
    const id = ++request.current;
    setConsent(null);
    setError(null);
    setWeights([]);
    expand(false);
    setRecords([]);
    setPendingDelete(null);
    if (!active) {
      return;
    }
    try {
      const [status, weightPage] = await Promise.all([consentApi.status(), profilesApi.weights(active.id)]);
      if (id !== request.current) return;
      const entries = status.active ? (await healthApi.list(active.id)).items : [];
      if (id !== request.current) return;
      setConsent(status);
      setWeights(weightPage.items);
      setRecords(entries);
      setError(null);
    } catch (e) {
      if (id === request.current) setError(errorMessage(e));
    }
  }, [active]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );
  React.useLayoutEffect(() => {
    void load();
    return () => {
      request.current++;
    };
  }, [load]);

  const byKind = (kind: HealthRecord['kind']): string => {
    const values = records.filter((r) => r.kind === kind).map((r) => r.value);
    return values.length > 0 ? values.join(', ') : t(`health.none.${kind}`);
  };

  const history = [
    ...weights
      .slice()
      .sort((a, b) => Date.parse(a.recorded_at) - Date.parse(b.recorded_at))
      .map((w) => ({ at: w.recorded_at, value: showBmi ? w.bmi : w.weight_kg })),
    ...(active ? [{ at: new Date().toISOString(), value: showBmi ? active.bmi : active.weight_kg }] : []),
  ];

  return (
    <Ekran
      assistantSpace
      header={
        <EkranBasligi
          title={t('health.title')}
          right={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('settings.title')}
              style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
              onPress={() => navigation.navigate('Settings')}
            >
              <Settings color={colors.text} />
            </Pressable>
          }
        />
      }
    >
      {profiles.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {profiles.map((p) => (
            <ProfilCipi
              key={p.id}
              label={p.is_owner ? t('profile.me') : p.name}
              selected={active?.id === p.id}
              onPress={() => setActiveId(p.id)}
            />
          ))}
        </ScrollView>
      )}
      {error ? <HataBandi message={error} onRetry={load} /> : null}

      {active ? (
        <Kart>
          <View style={styles.identity}>
            <View style={styles.portrait}>
              <PhotoEditor
                key={active.id}
                photoKey={'profile.' + active.id}
                name={active.name}
                size={84}
                profileIcon
              />
            </View>
            <View style={styles.flex}>
              <Text style={styles.name}>
                {active.name.trim().replace(/^./u, (c) => c.toLocaleUpperCase('tr-TR'))}
              </Text>
              <Text style={styles.age}>{t('health.age', { age: active.age })}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => navigation.navigate('EditProfile', { profileId: active.id })}
                style={({ pressed }) => [styles.edit, pressed && { opacity: 0.6 }]}
              >
                <Pencil size={16} color={colors.accent} />
                <Text style={styles.editText}>{t('health.editProfile')}</Text>
              </Pressable>
            </View>
          </View>
          <View style={styles.metrics}>
            {[
              [t('health.height'), t('health.cmValue', { value: formatDecimal(active.height_cm, 0) })],
              [t('health.weight'), t('health.kgValue', { value: formatDecimal(active.weight_kg, 1) })],
              [t('health.bmiShort'), formatDecimal(active.bmi, 1)],
            ].map(([label, value], i) => (
              <View key={label} style={[styles.metric, i > 0 && styles.divide]}>
                <Text style={styles.muted}>{label}</Text>
                <Text style={styles.metricValue}>{value}</Text>
              </View>
            ))}
          </View>
        </Kart>
      ) : null}
      {active && consent && weights.length === 0 && (
        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.navigate('EditProfile', { profileId: active.id })}
        >
          <Kart style={styles.healthRow}>
            <ChartNoAxesCombined size={23} color={colors.primary} />
            <View style={styles.flex}>
              <Text style={styles.cardTitle}>{t('health.history')}</Text>
              <Text style={styles.muted}>{t('health.firstMeasurement')}</Text>
            </View>
            <ChevronRight size={19} color={colors.textMuted} />
          </Kart>
        </Pressable>
      )}
      {active && weights.length > 0 ? (
        <Kart style={styles.pad}>
          <View style={[styles.rowBetween, { flexWrap: 'wrap' }]}>
            <Text style={[styles.cardTitle, { flexShrink: 1 }]}>{t('health.history')}</Text>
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
                    {t(bmi ? 'health.bmiShort' : 'health.weight')}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
          <KiloGrafigi points={history} unit={showBmi ? t('health.bmiShort') : t('health.kg')} />
          {weights
            .slice()
            .sort((a, b) => Date.parse(b.recorded_at) - Date.parse(a.recorded_at))
            .slice(0, showAll ? weights.length : 2)
            .map((w) => (
              <View key={w.id} style={styles.rowBetween}>
                <View style={styles.flex}>
                  <Text style={styles.cardTitle}>
                    {t('health.kgValue', { value: formatDecimal(w.weight_kg, 1) })} · {t('health.bmiShort')}{' '}
                    {formatDecimal(w.bmi, 1)}
                  </Text>
                  <Text style={styles.muted}>{formatDateTime(w.recorded_at)}</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('common.delete') + ' · ' + formatDateTime(w.recorded_at)}
                  onPress={() => setPendingDelete(w)}
                  style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Trash2 size={18} color={colors.textMuted} />
                </Pressable>
              </View>
            ))}
          {weights.length > 2 && (
            <Dugme
              variant="link"
              label={showAll ? t('health.less') : t('health.more', { count: weights.length })}
              onPress={() => expand((v) => !v)}
            />
          )}
        </Kart>
      ) : null}

      <Text style={styles.section} accessibilityRole="header">
        {t('health.healthInfo')}
      </Text>
      {!consent && !error && <LoadingRows label={t('common.loading')} />}
      {consent && !consent.active ? (
        <Kart style={styles.pad}>
          <Text style={styles.body}>{t('health.consentCall')}</Text>
          <Dugme label={t('health.giveConsent')} onPress={() => navigation.navigate('Consent')} />
        </Kart>
      ) : active && consent?.active ? (
        <Kart>
          {(['ALERJI', 'KRONIK_HASTALIK', 'ILAC'] as const).map((kind, index) => (
            <View key={kind}>
              {index > 0 ? <Ayirici /> : null}
              <Pressable
                onPress={() => navigation.navigate('HealthEdit', { profileId: active.id, section: kind })}
                accessibilityRole="button"
                style={styles.healthRow}
              >
                <View style={{ padding: 10, borderRadius: 13, backgroundColor: colors.iconTile }}>
                  {React.createElement(
                    kind === 'ALERJI' ? TriangleAlert : kind === 'ILAC' ? Pill : ClipboardList,
                    { size: 21, color: colors.primary },
                  )}
                </View>
                <View style={styles.flex}>
                  <Text style={styles.cardTitle}>{t(`health.kinds.${kind}`)}</Text>
                  <Text style={styles.muted}>{byKind(kind)}</Text>
                </View>
                <ChevronRight color={colors.textMuted} size={19} />
              </Pressable>
            </View>
          ))}
        </Kart>
      ) : null}

      <Text style={styles.section} accessibilityRole="header">
        {t('health.management')}
      </Text>
      <Kart>
        {[
          { label: t('settings.profiles'), Icon: UsersRound, open: () => navigation.navigate('Profiles') },
          ...(active && consent?.active
            ? [
                {
                  label: t('health.applyTemplate'),
                  Icon: LayoutTemplate,
                  open: () => navigation.navigate('Templates', { profileId: active.id }),
                },
              ]
            : []),
          { label: t('health.privacy'), Icon: ShieldCheck, open: () => navigation.navigate('Privacy') },
        ].map(({ label, Icon, open }, index) => (
          <React.Fragment key={label}>
            {index > 0 && <Ayirici />}
            <Pressable
              accessibilityRole="button"
              style={({ pressed }) => [styles.healthRow, pressed && { backgroundColor: colors.iconTile }]}
              onPress={open}
            >
              <Icon size={21} color={colors.primary} />
              <Text style={[styles.cardTitle, styles.flex]}>{label}</Text>
              <ChevronRight size={19} color={colors.textMuted} />
            </Pressable>
          </React.Fragment>
        ))}
      </Kart>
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

const useStyles = themed((colors) =>
  StyleSheet.create({
    flex: { flex: 1 },
    pad: { padding: space.lg, gap: space.xs },
    identity: {
      backgroundColor: colors.hero,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 18,
      paddingHorizontal: 18,
      paddingTop: 18,
      paddingBottom: 12,
    },
    portrait: { paddingBottom: 6 },
    age: { fontSize: 15, color: colors.textMuted, marginTop: 3 },
    edit: { minHeight: 48, alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 7 },
    editText: { flexShrink: 1, fontSize: 15, fontWeight: '700', color: colors.accent },
    metrics: { flexDirection: 'row', paddingVertical: 17 },
    metric: { flex: 1, alignItems: 'center', paddingHorizontal: 3, gap: 4 },
    divide: { borderLeftColor: colors.border, borderLeftWidth: 1 },
    metricValue: {
      fontSize: 18,
      fontWeight: '700',
      color: colors.primary,
      textAlign: 'center',
      fontVariant: ['tabular-nums'],
    },
    name: { fontSize: 24, fontWeight: '700', color: colors.primary },
    muted: { fontSize: 14, lineHeight: 20, color: colors.textMuted, flexShrink: 1 },
    body: { fontSize: 15, color: colors.text },
    cardTitle: { ...typography.cardTitle, color: colors.text },
    section: { ...typography.section, color: colors.text },
    rowBetween: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: space.sm,
    },
    toggle: {
      flexDirection: 'row',
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 999,
      overflow: 'hidden',
    },
    toggleItem: { minHeight: minTouch, paddingHorizontal: space.md, justifyContent: 'center' },
    toggleSelected: { backgroundColor: colors.primary },
    toggleText: { color: colors.primary, fontWeight: '600' },
    toggleTextSelected: { color: colors.onPrimary },
    healthRow: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: space.lg,
      gap: space.md,
      minHeight: minTouch + 8,
    },
  }),
);
