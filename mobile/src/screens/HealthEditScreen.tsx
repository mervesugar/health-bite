// mobile/src/screens/HealthEditScreen.tsx — FR-4.2.3–4.2.9, BR-5.5.2, NFR-5.3.11
/**
 * Alerji (Türk Gıda Kodeksi listesi), kronik hastalık (kural setindeki liste) ve ilaç (etken
 * madde listesi; listede yoksa serbest metin + "Bu ilaç için uyum kuralı tanımlı değildir").
 * Doz alanı yoktur (FR-4.2.7). Kayıtlar tek tek silinebilir (FR-4.2.9).
 */
import { Text, themed } from '../theme/Theme';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { ApiError } from '../api/client';
import { healthApi } from '../api/endpoints';
import type { HealthKind, HealthOptions, HealthRecord } from '../api/types';
import { useProfiles } from '../auth/ProfilesContext';
import { LoadingRows } from '../components/LoadingRows';
import { Alan } from '../components/Alan';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { Kart } from '../components/Kart';
import type { MainStackParamList } from '../navigation/types';
import { minTouch, radius, space, typography } from '../theme/tokens';
import { errorMessage } from '../utils/errors';

type Props = NativeStackScreenProps<MainStackParamList, 'HealthEdit'>;

export function HealthEditScreen({ navigation, route }: Props): React.JSX.Element {
  const styles = useStyles();
  const { t } = useTranslation();
  const { profiles } = useProfiles();
  const profile = profiles.find((p) => p.id === route.params.profileId);
  const [options, setOptions] = useState<HealthOptions | null>(null);
  const [records, setRecords] = useState<HealthRecord[]>([]);
  const [freeDrug, setFreeDrug] = useState('');
  const [freeDisease, setFreeDisease] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async () => {
    try {
      const [opts, list] = await Promise.all([healthApi.options(), healthApi.list(route.params.profileId)]);
      setOptions(opts);
      setRecords(list.items);
      setError(null);
    } catch (e) {
      setError(e);
    }
  }, [route.params.profileId]);

  useEffect(() => {
    void load();
  }, [load]);

  const [saving, setSaving] = useState(false);
  const add = async (kind: HealthKind, value: string): Promise<void> => {
    if (saving) return;
    setSaving(true);
    setNotice(null);
    try {
      const result = await healthApi.add(route.params.profileId, [{ kind, value, source: 'ELLE' }]);
      const withNotice = result.items.find((i) => i.notice);
      if (withNotice?.notice) {
        setNotice(withNotice.notice);
      }
      if (kind === 'ILAC') setFreeDrug((old) => (old.trim() === value ? '' : old));
      if (kind === 'KRONIK_HASTALIK') setFreeDisease((old) => (old.trim() === value ? '' : old));
      await load();
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (record: HealthRecord): Promise<void> => {
    try {
      await healthApi.remove(record.id);
      await load();
    } catch (e) {
      setError(e);
    }
  };

  const consentMissing = error instanceof ApiError && error.code === 'CONSENT_REQUIRED';
  const existing = (kind: HealthKind): HealthRecord[] => records.filter((r) => r.kind === kind);
  const has = (kind: HealthKind, value: string): HealthRecord | undefined =>
    records.find(
      (r) => r.kind === kind && r.value.toLocaleLowerCase('tr-TR') === value.toLocaleLowerCase('tr-TR'),
    );

  const chip = (kind: HealthKind, value: string, label = value): React.JSX.Element => {
    const record = has(kind, value);
    return (
      <Pressable
        disabled={saving}
        key={`${kind}-${value}`}
        onPress={() => (record ? void remove(record) : void add(kind, value))}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: !!record }}
        style={[styles.option, record && styles.optionOn]}
      >
        <Text style={[styles.optionText, record && styles.optionTextOn]}>{label}</Text>
      </Pressable>
    );
  };

  return (
    <Ekran
      header={
        <EkranBasligi
          title={t('healthEdit.title', {
            name: profile?.name.replace(/^./u, (c) => c.toLocaleUpperCase('tr-TR')) ?? '',
          })}
          onBack={navigation.goBack}
        />
      }
    >
      {consentMissing ? (
        <Kart style={styles.pad}>
          <Text style={styles.body}>{errorMessage(error)}</Text>
          <Dugme label={t('health.giveConsent')} onPress={() => navigation.navigate('Consent')} />
        </Kart>
      ) : error ? (
        <HataBandi message={errorMessage(error)} onRetry={load} />
      ) : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      {!options && !error && <LoadingRows label={t('common.loading')} />}
      {options ? (
        <>
          {(!route.params.section || route.params.section === 'ALERJI') && (
            <>
              {' '}
              <Text style={styles.section}>
                {t('health.kinds.ALERJI')} · {existing('ALERJI').length}
              </Text>
              <Text style={styles.muted}>{t('healthEdit.allergenSource')}</Text>
              <View style={styles.wrap}>{options.allergens.map((a) => chip('ALERJI', a.name))}</View>
            </>
          )}
          {(!route.params.section || route.params.section === 'KRONIK_HASTALIK') && (
            <>
              {' '}
              <Text style={styles.section}>
                {t('health.kinds.KRONIK_HASTALIK')} · {existing('KRONIK_HASTALIK').length}
              </Text>
              <View style={styles.wrap}>
                {options.chronic_diseases.map((d) => chip('KRONIK_HASTALIK', d))}
                {existing('KRONIK_HASTALIK')
                  .filter((r) => !options.chronic_diseases.includes(r.value))
                  .map((r) => chip('KRONIK_HASTALIK', r.value))}
              </View>
              <Alan label={t('healthEdit.otherDisease')} value={freeDisease} onChangeText={setFreeDisease} />
              <Dugme
                label={t('common.add')}
                variant="secondary"
                disabled={saving || !freeDisease.trim()}
                onPress={async () => {
                  await add('KRONIK_HASTALIK', freeDisease.trim());
                }}
              />
            </>
          )}
          {(!route.params.section || route.params.section === 'ILAC') && (
            <>
              {' '}
              <Text style={styles.section}>
                {t('health.kinds.ILAC')} · {existing('ILAC').length}
              </Text>
              <Text style={styles.muted}>{t('healthEdit.noDose')}</Text>
              <View style={styles.wrap}>
                {options.active_ingredients.map((d) => chip('ILAC', d))}
                {existing('ILAC')
                  .filter((r) => !options.active_ingredients.includes(r.value))
                  .map((r) => chip('ILAC', r.value))}
              </View>
              <Alan label={t('healthEdit.otherDrug')} value={freeDrug} onChangeText={setFreeDrug} />
              <Dugme
                label={t('common.add')}
                variant="secondary"
                disabled={saving || !freeDrug.trim()}
                onPress={async () => {
                  await add('ILAC', freeDrug.trim());
                }}
              />
            </>
          )}
        </>
      ) : null}
    </Ekran>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    pad: { padding: space.lg, gap: space.md },
    section: { ...typography.section, color: colors.text },
    muted: { fontSize: 13, color: colors.textMuted },
    body: { fontSize: 15, color: colors.text },
    notice: { fontSize: 15, color: colors.warning, fontWeight: '600' },
    wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
    option: {
      minHeight: minTouch,
      paddingHorizontal: space.md,
      justifyContent: 'center',
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    optionOn: { backgroundColor: colors.primary, borderColor: colors.primary },
    optionText: { color: colors.text, fontSize: 14 },
    optionTextOn: { color: colors.onPrimary, fontWeight: '600' },
  }),
);
