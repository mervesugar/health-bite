// mobile/src/screens/MealResultScreen.tsx — E3 (yemek), FR-4.6.2–4.6.6, NFR-5.2.1, NFR-5.2.5
/**
 * Yemek fotoğrafı sonucu: tahmini yemek adı, "Bu sonuç bir tahmindir" (NFR-5.2.5), düzenlenebilir
 * içerik listesi (FR-4.6.3); liste boşsa "Değerlendir" pasif. Değerlendirme yalnızca kullanıcının
 * onayladığı listeyle uyum motorunda yapılır; LLM çıktısı doğrudan sonuç olmaz (BR-5.5.4).
 */
import { X, Info } from 'lucide-react-native';
import { Text, themed, useTheme } from '../theme/Theme';
import { ProfilePicker } from '../components/ProfilePicker';
import { Image, Pressable } from 'react-native';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { mealsApi } from '../api/endpoints';
import type { EvaluateResponse } from '../api/types';
import { useProfiles } from '../auth/ProfilesContext';
import { Alan } from '../components/Alan';
import { BuyukSonucKarti } from '../components/BuyukSonucKarti';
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

type Props = NativeStackScreenProps<MainStackParamList, 'MealResult'>;

export function MealResultScreen({ navigation, route }: Props): React.JSX.Element {
  const { palette: p } = useTheme();
  const styles = useStyles();
  const { t } = useTranslation();
  const { analysis } = route.params;
  const { selectedIds } = useProfiles();
  const [items, setItems] = useState<string[]>(analysis.ingredients);
  const [newItem, setNewItem] = useState('');
  const [evaluation, setEvaluation] = useState<{ key: string; data: EvaluateResponse } | null>(null);
  const key = JSON.stringify([items, selectedIds]);
  const result = evaluation?.key === key ? evaluation.data : null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const evaluate = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      setEvaluation({ key, data: await mealsApi.evaluate(analysis.id, items, selectedIds) });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Ekran header={<EkranBasligi title={t('meal.title')} onBack={navigation.goBack} />}>
      {route.params.uri && (
        <Image
          source={{ uri: route.params.uri }}
          style={{ width: '100%', aspectRatio: 1.65, borderRadius: 18 }}
        />
      )}
      <Kart style={styles.pad}>
        <Text style={styles.title}>{analysis.dish_name ?? t('meal.unknownDish')}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 }}>
          <Info color={p.warning} size={19} />
          <Text style={[styles.estimate, { flex: 1, lineHeight: 21 }]}>{analysis.estimate_note}</Text>
        </View>
        {analysis.message ? <Text style={styles.muted}>{analysis.message}</Text> : null}
      </Kart>
      {analysis.unrecognized ? (
        <Dugme label={t('meal.retry')} onPress={navigation.goBack} />
      ) : (
        <>
          <ProfilePicker disabled={busy} />
          <Text style={styles.section}>
            {t('meal.ingredients')} · {items.length}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {items.map((item, index) => (
              <Pressable
                key={index}
                accessibilityRole="button"
                accessibilityLabel={t('common.delete') + ' · ' + item}
                disabled={busy}
                onPress={() => setItems((list) => list.filter((_, i) => i !== index))}
                style={({ pressed }) => ({
                  maxWidth: '100%',
                  minHeight: 48,
                  paddingHorizontal: 14,
                  backgroundColor: pressed ? p.peach : p.surface,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: p.border,
                  flexDirection: 'row',
                  gap: 10,
                  alignItems: 'center',
                })}
              >
                <Text style={[styles.body, { flexShrink: 1, fontWeight: '600' }]}>{item}</Text>
                <X color={p.textMuted} size={16} />
              </Pressable>
            ))}
          </View>
          <Alan editable={!busy} label={t('meal.addIngredient')} value={newItem} onChangeText={setNewItem} />
          <Dugme
            label={t('common.add')}
            variant="secondary"
            disabled={busy || !newItem.trim()}
            onPress={() => {
              setItems((list) => [...list, newItem.trim()]);
              setNewItem('');
            }}
          />
          {error ? <HataBandi message={error} /> : null}
          <Dugme label={t('meal.evaluate')} onPress={evaluate} loading={busy} disabled={items.length === 0} />
          {result && result.overall ? (
            <BuyukSonucKarti
              result={result.overall}
              title={result.overall_label ?? ''}
              summary={process.env.EXPO_PUBLIC_PRESENTATION === 'true'
                ? analysis.estimate_note : t('meal.estimateReminder')}
            />
          ) : null}
          {result ? (
            <Kart>
              {result.results.map((r, index) => (
                <View key={r.profile_id}>
                  {index > 0 ? <Ayirici /> : null}
                  <View style={styles.row}>
                    <View style={styles.flex}>
                      <Text style={styles.body}>{r.profile_name}</Text>
                      <Text style={styles.muted}>
                        {r.needs_health_info
                          ? r.message
                          : r.reasons.map((x) => x.ingredient).join(', ') || t('product.noRestriction')}
                      </Text>
                    </View>
                    {r.result ? <UyumRozeti result={r.result} size="sm" /> : null}
                  </View>
                </View>
              ))}
            </Kart>
          ) : null}
        </>
      )}
      <TibbiUyari />
    </Ekran>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    flex: { flex: 1 },
    pad: { padding: space.lg, gap: space.xs },
    title: { fontSize: 22, fontWeight: '700', color: colors.primary },
    estimate: { fontSize: 15, color: colors.warning, fontWeight: '700' },
    muted: { fontSize: 13, color: colors.textMuted },
    body: { fontSize: 15, color: colors.text },
    section: { ...typography.section, color: colors.text },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: space.lg,
      paddingVertical: space.sm,
      gap: space.md,
    },
  }),
);
