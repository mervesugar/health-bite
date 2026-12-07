// mobile/src/screens/ProductResultScreen.tsx — E4, FR-4.4.3–4.4.6, FR-4.5.1–4.5.10, FR-4.10.8, NFR-5.2.1
/**
 * Ürün sonucu: ürün kartı (doğrulanmamış etiketi, BR-5.5.9), en kötü sonuca göre büyük kart,
 * "Aile için sonuç" (her üye ayrı, BR-5.5.8; dokununca gerekçe: içerik, tür, açıklama, kaynak +
 * sürüm — FR-4.5.4–4.5.5), "Bunun yerine" (en az bir üye için uygun değilse, FR-4.5.9–4.5.10),
 * "İçindekiler" (FR-4.4.5, ODbL notu), duyuru eşleşmesi (FR-4.10.8; sonuç değişmez),
 * "Bu ürün hakkında sor" (FR-4.7.7) ve tıbbi uyarı.
 * Ürün bulunamazsa ekleme formu (A3); OFF yanıt vermezse bilgi mesajı (A4).
 * Rıza yoksa değerlendirme yapılmaz, rıza ekranına yönlendirilir (4.5.2 A6).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { ApiError } from '../api/client';
import { announcementsApi, compatApi, plansApi, productsApi } from '../api/endpoints';
import type { AlternativesResponse, EvaluateResponse, Product, ProfileResult } from '../api/types';
import { useProfiles } from '../auth/ProfilesContext';
import { BuyukSonucKarti } from '../components/BuyukSonucKarti';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { IlerlemeGostergesi } from '../components/IlerlemeGostergesi';
import { Ayirici, Kart } from '../components/Kart';
import { ProfilCipi } from '../components/ProfilCipi';
import { TibbiUyari } from '../components/TibbiUyari';
import { UrunSatiri } from '../components/UrunSatiri';
import { UyumRozeti } from '../components/UyumRozeti';
import type { MainStackParamList } from '../navigation/types';
import { colors, minTouch, space, typography } from '../theme/tokens';
import { errorMessage } from '../utils/errors';

type Props = NativeStackScreenProps<MainStackParamList, 'ProductResult'>;

function reasonSummary(result: ProfileResult): string | null {
  const names = result.reasons.filter((r) => r.level === result.result).map((r) => r.ingredient);
  return names.length > 0 ? Array.from(new Set(names)).join(', ') : null;
}

export function ProductResultScreen({ navigation, route }: Props): React.JSX.Element {
  const { t } = useTranslation();
  const { profiles, selectedIds, setSelectedIds } = useProfiles();
  const [product, setProduct] = useState<Product | null>(null);
  const [evaluation, setEvaluation] = useState<EvaluateResponse | null>(null);
  const [alternatives, setAlternatives] = useState<AlternativesResponse | null>(null);
  const [announcement, setAnnouncement] = useState<{ count: number; note: string | null } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [notFound, setNotFound] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [showIngredients, setShowIngredients] = useState(false);
  const [added, setAdded] = useState<number[]>([]);

  const load = useCallback(async () => {
    setError(null);
    setNotFound(false);
    try {
      const loaded = route.params.productId
        ? await productsApi.get(route.params.productId)
        : await productsApi.byBarcode(route.params.barcode ?? '');
      setProduct(loaded);
      const result = await compatApi.evaluateProduct(loaded.id, selectedIds);
      setEvaluation(result);
      if (result.results.some((r) => r.result === 'UYGUN_DEGIL')) {
        setAlternatives(await compatApi.alternatives(loaded.id, selectedIds));
      } else {
        setAlternatives(null);
      }
      if (loaded.brand) {
        announcementsApi.brandMatches(loaded.brand).then(setAnnouncement).catch(() => setAnnouncement(null));
      }
    } catch (e) {
      if (e instanceof ApiError && e.code === 'PRODUCT_NOT_FOUND') {
        setNotFound(true);
      }
      setError(e);
    }
  }, [route.params.productId, route.params.barcode, selectedIds]);

  useEffect(() => {
    void load();
  }, [load]);

  const header = <EkranBasligi title={t('product.title')} onBack={navigation.goBack} />;
  const consentMissing = error instanceof ApiError && error.code === 'CONSENT_REQUIRED';

  if (notFound) {
    return (
      <Ekran header={header}>
        <HataBandi message={errorMessage(error)} />
        <Dugme label={t('product.addProduct')} onPress={() => navigation.replace('AddProduct', { barcode: route.params.barcode })} />
      </Ekran>
    );
  }
  if (!product && !error) {
    return (
      <Ekran header={header}>
        <IlerlemeGostergesi label={t('product.loading')} />
      </Ekran>
    );
  }

  const worst = evaluation?.overall ?? null;
  const worstNames = evaluation?.results.filter((r) => r.result === worst).map((r) => r.profile_name) ?? [];
  const everyoneSame = evaluation ? evaluation.results.every((r) => r.result === worst) : false;
  const firstReason = evaluation?.results.find((r) => r.result === worst);

  const toggleProfile = (id: number): void => {
    setSelectedIds(selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id]);
  };

  return (
    <Ekran header={header}>
      {product ? (
        <Kart>
          <UrunSatiri
            title={product.name}
            subtitle={product.brand}
            icon="🛒"
            badge={product.unverified_label}
          />
        </Kart>
      ) : null}

      {announcement && announcement.count > 0 ? (
        <Kart style={styles.announcement}>
          <Text style={styles.announcementTitle}>{t('product.announcementMatch', { count: announcement.count })}</Text>
          {announcement.note ? <Text style={styles.muted}>{announcement.note}</Text> : null}
          <Dugme label={t('product.openAnnouncements')} variant="link" onPress={() => navigation.navigate('Tabs', { screen: 'Announcements' })} />
        </Kart>
      ) : null}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={t('product.selectMembers')}>
        {profiles.map((p) => (
          <ProfilCipi key={p.id} label={p.is_owner ? t('profile.me') : p.name} selected={selectedIds.length === 0 || selectedIds.includes(p.id)} onPress={() => toggleProfile(p.id)} />
        ))}
      </ScrollView>

      {consentMissing ? (
        <Kart style={styles.pad}>
          <Text style={styles.body}>{errorMessage(error)}</Text>
          <Dugme label={t('health.giveConsent')} onPress={() => navigation.navigate('Consent')} />
        </Kart>
      ) : error ? (
        <HataBandi message={errorMessage(error)} onRetry={load} />
      ) : null}

      {evaluation && worst ? (
        <BuyukSonucKarti
          result={worst}
          title={
            everyoneSame
              ? t('product.everyone', { result: t(`result.${worst}`).toLocaleLowerCase('tr-TR') })
              : t('product.forNames', { names: worstNames.join(', '), result: t(`result.${worst}`).toLocaleLowerCase('tr-TR') })
          }
          summary={firstReason ? reasonSummary(firstReason) : null}
        />
      ) : null}

      {evaluation ? (
        <>
          <Text style={styles.section} accessibilityRole="header">
            {t('product.familyResults')}
          </Text>
          <Kart>
            {evaluation.results.map((r, index) => (
              <View key={r.profile_id}>
                {index > 0 ? <Ayirici /> : null}
                <Pressable
                  onPress={() => setExpanded(expanded === r.profile_id ? null : r.profile_id)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: expanded === r.profile_id }}
                  style={styles.memberRow}
                >
                  <View style={styles.flex}>
                    <Text style={styles.memberName}>{r.profile_name}</Text>
                    <Text style={styles.muted}>
                      {r.needs_health_info ? r.message : reasonSummary(r) ?? t('product.noRestriction')}
                    </Text>
                  </View>
                  {r.result ? <UyumRozeti result={r.result} size="sm" /> : null}
                </Pressable>
                {r.needs_health_info ? (
                  <Dugme label={t('product.addHealthInfo')} variant="link" style={styles.padX} onPress={() => navigation.navigate('HealthEdit', { profileId: r.profile_id })} />
                ) : null}
                {expanded === r.profile_id ? (
                  <View style={styles.reasons}>
                    {r.reasons.map((reason) => (
                      <View key={reason.rule_key} style={styles.reason}>
                        <Text style={styles.reasonTitle}>
                          {reason.ingredient} · {reason.rule_kind_label}
                        </Text>
                        <Text style={styles.body}>{reason.description}</Text>
                        {reason.trace_only ? <Text style={styles.muted}>{t('product.traceOnly')}</Text> : null}
                        {reason.pharmacist_advice ? <Text style={styles.warning}>{reason.pharmacist_advice}</Text> : null}
                        <Text style={styles.muted}>{t('product.ruleSource', { source: reason.source, version: reason.version })}</Text>
                      </View>
                    ))}
                    {r.missing_info.map((m) => (
                      <Text key={m} style={styles.warning}>
                        {m}
                      </Text>
                    ))}
                    {r.notes.map((n) => (
                      <Text key={n} style={styles.muted}>
                        {n}
                      </Text>
                    ))}
                    {r.reasons.length === 0 && r.missing_info.length === 0 && r.notes.length === 0 ? (
                      <Text style={styles.muted}>{t('product.noMatch')}</Text>
                    ) : null}
                  </View>
                ) : null}
              </View>
            ))}
          </Kart>
        </>
      ) : null}

      {alternatives ? (
        <>
          <Text style={styles.section} accessibilityRole="header">
            {t('product.alternatives')}
          </Text>
          <Kart>
            {alternatives.items.length === 0 ? (
              <Text style={[styles.muted, styles.pad]}>{alternatives.message}</Text>
            ) : (
              alternatives.items.map((alt, index) => (
                <View key={alt.id}>
                  {index > 0 ? <Ayirici /> : null}
                  <UrunSatiri
                    title={alt.name}
                    subtitle={t('product.goodForAll')}
                    onPress={() => navigation.push('ProductResult', { productId: alt.id })}
                  />
                  <Dugme
                    label={added.includes(alt.id) ? t('product.addedToList') : t('product.addToList')}
                    variant="secondary"
                    disabled={added.includes(alt.id)}
                    style={styles.listButton}
                    onPress={async () => {
                      await plansApi.addItem(alt.name);
                      setAdded((ids) => [...ids, alt.id]);
                    }}
                  />
                </View>
              ))
            )}
          </Kart>
        </>
      ) : null}

      {product ? (
        <Kart>
          <Pressable
            onPress={() => setShowIngredients((v) => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: showIngredients }}
            style={styles.memberRow}
          >
            <Text style={[styles.memberName, styles.flex]}>{t('product.ingredients')}</Text>
            <Text style={styles.memberName}>{showIngredients ? '▴' : '▾'}</Text>
          </Pressable>
          {showIngredients ? (
            <View style={styles.reasons}>
              <Text style={styles.body}>{product.ingredients_text ?? t('product.noIngredients')}</Text>
              <Text style={styles.body}>
                {t('product.allergens')}: {product.allergens.map((a) => a.name).join(', ') || t('product.none')}
              </Text>
              {product.traces.length > 0 ? (
                <Text style={styles.body}>
                  {t('product.traces')}: {product.traces.map((a) => a.name).join(', ')}
                </Text>
              ) : null}
              {product.nutri_score ? <Text style={styles.body}>{t('product.nutriScore', { score: product.nutri_score })}</Text> : null}
              <Text style={styles.muted}>{product.source_note ?? t(`product.source.${product.source}`)}</Text>
            </View>
          ) : null}
        </Kart>
      ) : null}

      {product ? (
        <Dugme label={t('product.askAbout')} variant="link" onPress={() => navigation.navigate('Chat', { productId: product.id, productName: product.name })} />
      ) : null}
      <TibbiUyari />
    </Ekran>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pad: { padding: space.lg, gap: space.md },
  padX: { paddingHorizontal: space.lg },
  section: { ...typography.section, color: colors.text },
  memberRow: { flexDirection: 'row', alignItems: 'center', padding: space.md, minHeight: minTouch + 8, gap: space.md },
  memberName: { fontSize: 16, fontWeight: '600', color: colors.text },
  muted: { fontSize: 13, color: colors.textMuted },
  body: { fontSize: 15, color: colors.text },
  warning: { fontSize: 13, color: colors.warning, fontWeight: '600' },
  reasons: { paddingHorizontal: space.lg, paddingBottom: space.md, gap: space.md },
  reason: { gap: 2 },
  reasonTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  announcement: { padding: space.lg, gap: space.xs, borderColor: colors.warning },
  announcementTitle: { fontSize: 15, fontWeight: '600', color: colors.warning },
  listButton: { marginHorizontal: space.lg, marginBottom: space.md },
});
