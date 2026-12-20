// mobile/src/components/ProfilFormu.tsx — FR-4.1.7–4.1.9, FR-4.1.12, FR-4.1.14, FR-4.13.1
/**
 * Profil formu (hesap sahibi veya aile üyesi): ad, doğum tarihi (GG.AA.YYYY), yakınlık, boy, kilo.
 * Aile üyesinde beyan kutusu zorunlu; 18 yaş altında kutu metni veli beyanı olur.
 * Sınırlar istemcide de denetlenir (boy 30–250, kilo 2–300, doğum tarihi ≤ bugün); sunucu
 * hatası ilgili alanın altında gösterilir.
 */
import { Text, themed } from '../theme/Theme';
import React, { useMemo, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Profile, ProfileInput } from '../api/types';
import { minTouch, space } from '../theme/tokens';
import { formatDate, formatDecimal, parseDecimal, parseTurkishDate } from '../utils/format';
import { fieldError } from '../utils/errors';
import { Alan } from './Alan';
import { Dugme } from './Dugme';

export function ageFrom(isoDate: string, today: Date = new Date()): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  const ty = today.getUTCFullYear();
  const tm = today.getUTCMonth() + 1;
  const td = today.getUTCDate();
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
}

interface Props {
  isOwner: boolean;
  initial?: Profile;
  submitLabel: string;
  busy?: boolean;
  serverError?: unknown;
  onSubmit: (input: ProfileInput) => void;
}

export function ProfilFormu({
  isOwner,
  initial,
  submitLabel,
  busy,
  serverError,
  onSubmit,
}: Props): React.JSX.Element {
  const styles = useStyles();
  const { t } = useTranslation();
  const [name, setName] = useState(initial?.name ?? '');
  const [birth, setBirth] = useState(initial ? formatDate(initial.birth_date) : '');
  const [relation, setRelation] = useState(initial?.relation ?? '');
  const [height, setHeight] = useState(initial ? formatDecimal(initial.height_cm, 0) : '');
  const [weight, setWeight] = useState(initial ? formatDecimal(initial.weight_kg, 1) : '');
  const [declaration, setDeclaration] = useState(
    initial?.birth_date && ageFrom(initial.birth_date) < 18
      ? !!initial.guardian_declaration_given
      : !!initial?.declaration_given,
  );
  const [touched, setTouched] = useState(false);

  const birthIso = parseTurkishDate(birth);
  const heightNum = parseDecimal(height);
  const weightNum = parseDecimal(weight);
  const isMinor = birthIso ? ageFrom(birthIso) < 18 : false;

  const errors = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    return {
      name: name.trim().length === 0 ? t('profile.errors.name') : null,
      birth: !birthIso
        ? t('profile.errors.birthFormat')
        : birthIso > todayIso
          ? t('profile.errors.birthFuture')
          : null,
      relation: !isOwner && relation.trim().length === 0 ? t('profile.errors.relation') : null,
      height: !(heightNum >= 30 && heightNum <= 250) ? t('profile.errors.height') : null,
      weight: !(weightNum >= 2 && weightNum <= 300) ? t('profile.errors.weight') : null,
      declaration:
        !isOwner && !declaration
          ? t(isMinor ? 'profile.errors.guardian' : 'profile.errors.declaration')
          : null,
    };
  }, [name, birthIso, isOwner, relation, heightNum, weightNum, declaration, isMinor, t]);

  const hasErrors = Object.values(errors).some(Boolean);
  const show = (key: keyof typeof errors, field: string): string | null =>
    (touched ? errors[key] : null) ?? fieldError(serverError, field);

  const submit = (): void => {
    setTouched(true);
    if (hasErrors || !birthIso) {
      return;
    }
    onSubmit({
      name: name.trim(),
      birth_date: birthIso,
      relation: isOwner ? null : relation.trim(),
      height_cm: heightNum,
      weight_kg: weightNum,
      is_owner: isOwner,
      declaration_given: isOwner ? false : declaration,
      guardian_declaration_given: isOwner ? false : declaration && isMinor,
    });
  };

  return (
    <View>
      <Alan label={t('profile.name')} value={name} onChangeText={setName} error={show('name', 'name')} />
      <Alan
        label={t('profile.birthDate')}
        value={birth}
        onChangeText={(value) => {
          if (value !== birth) setDeclaration(false);
          setBirth(value);
        }}
        placeholder={t('profile.birthPlaceholder')}
        keyboardType="numbers-and-punctuation"
        hint={!isOwner && isMinor ? t('profile.errors.guardian') : undefined}
        error={show('birth', 'birth_date')}
      />
      {!isOwner ? (
        <Alan
          label={t('profile.relation')}
          value={relation}
          onChangeText={setRelation}
          placeholder={t('profile.relationPlaceholder')}
          error={show('relation', 'relation')}
        />
      ) : null}
      <Alan
        label={t('profile.height')}
        value={height}
        onChangeText={setHeight}
        keyboardType="decimal-pad"
        error={show('height', 'height_cm')}
      />
      <Alan
        label={t('profile.weight')}
        value={weight}
        onChangeText={setWeight}
        keyboardType="decimal-pad"
        error={show('weight', 'weight_kg')}
      />
      {!isOwner ? (
        <View style={styles.row}>
          <Switch
            value={declaration}
            onValueChange={setDeclaration}
            accessibilityLabel={t(isMinor ? 'profile.guardianDeclaration' : 'profile.declaration')}
          />
          <Text style={styles.declaration}>
            {t(isMinor ? 'profile.guardianDeclaration' : 'profile.declaration')}
          </Text>
        </View>
      ) : null}
      {touched && errors.declaration ? <Text style={styles.error}>{errors.declaration}</Text> : null}
      <Dugme style={{ marginTop: space.md }} label={submitLabel} onPress={submit} loading={busy} />
    </View>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.md,
      minHeight: minTouch,
      marginBottom: space.md,
    },
    declaration: { flex: 1, fontSize: 15, color: colors.text },
    error: { color: colors.danger, fontSize: 13, marginBottom: space.md },
  }),
);
