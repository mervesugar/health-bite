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
import { LoadingRows } from '../components/LoadingRows';
import { ProductLabel } from '../components/ProductLabel';
import { Heart, MessageCircle, Scale } from 'lucide-react-native';
import { PhotoEditor, useLibrary } from '../components/LocalLibrary';
import { Text, themed, useTheme } from '../theme/Theme';

import { ProfilePicker } from '../components/ProfilePicker';
import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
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
import { TibbiUyari } from '../components/TibbiUyari';
import { UrunSatiri } from '../components/UrunSatiri';
import { UyumRozeti } from '../components/UyumRozeti';
import type { MainStackParamList } from '../navigation/types';
import { minTouch, space, typography } from '../theme/tokens';
import { errorMessage } from '../utils/errors';

type Props = NativeStackScreenProps<MainStackParamList, 'ProductResult'>;

export function onlyMissing(r: ProfileResult) {
  return r.result === 'DIKKAT' && r.missing_info.length > 0 && !r.reasons.length && !r.notes.length;
}

function reasonSummary(result: ProfileResult): string | null {
  const names = result.reasons.filter((r) => r.level === result.result).map((r) => r.ingredient);
  return names.length > 0 ? Array.from(new Set(names)).join(', ') : null;
}

export { labelCodes } from '../components/ProductLabel';

export function ProductResultScreen({ navigation, route }: Props): React.JSX.Element {
  const styles = useStyles();
  const { palette: p } = useTheme();
  const { photos, favorites, favorite, ready } = useLibrary();
  const { t } = useTranslation();
  const { profiles, selectedIds } = useProfiles();
  const [product, setProduct] = useState<Product | null>(null);
  const [evaluation, setEvaluation] = useState<EvaluateResponse | null>(null);
  const [alternatives, setAlternatives] = useState<AlternativesResponse | null>(null);
  const [announcement, setAnnouncement] = useState<{ count: number; note: string | null } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [notFound, setNotFound] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(0);
  const blockedUntil = React.useRef(0);
  React.useEffect(() => {
    if (seconds <= 0) return;
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);
  const selectionKey = selectedIds.join(',');
  const ids = React.useMemo(() => selectionKey.split(',').filter(Boolean).map(Number), [selectionKey]);
  const lookup = React.useMemo(() => {
    let pending: Promise<Product> | undefined;
    return () =>
      (pending ??= (
        route.params.productId
          ? productsApi.get(route.params.productId)
          : productsApi.byBarcode(route.params.barcode ?? '')
      ).catch((e) => {
        pending = undefined;
        throw e;
      }));
  }, [route.params.productId, route.params.barcode]);
  const [added, setAdded] = useState<number[]>([]);

  const request = React.useRef(0);
  const load = useCallback(async () => {
    if (Date.now() < blockedUntil.current) return;
    setSeconds(0);
    const id = ++request.current;
    setEvaluation(null);
    setAlternatives(null);
    setExpanded(null);
    setAnnouncement(null);
    setProduct(null);
    setError(null);
    setNotFound(false);
    try {
      const loaded = await lookup();
      if (id !== request.current) return;
      setProduct(loaded);
      const result = await compatApi.evaluateProduct(loaded.id, ids);
      if (id !== request.current) return;
      setEvaluation(result);
      if (result.product) {
        setProduct({ ...loaded, ...result.product, nutrition: result.product.nutrition ?? loaded.nutrition });
      }
      if (result.results.some((r) => r.result === 'UYGUN_DEGIL')) {
        const options = await compatApi.alternatives(loaded.id, ids).catch(() => null);
        if (id !== request.current) return;
        setAlternatives(options);
      } else {
        setAlternatives(null);
      }
      if (result.announcement) setAnnouncement(result.announcement);
      else if (loaded.brand) {
        announcementsApi
          .brandMatches(loaded.brand)
          .then((data) => {
            if (id === request.current) setAnnouncement(data);
          })
          .catch(() => {});
      }
    } catch (e) {
      if (id !== request.current) return;
      if (e instanceof ApiError && e.status === 429) {
        const delay = Math.max(1, Math.ceil(e.retryAfter || 60));
        blockedUntil.current = Date.now() + delay * 1000;
        setSeconds(delay);
      }
      if (e instanceof ApiError && e.code === 'PRODUCT_NOT_FOUND') {
        setNotFound(true);
      }
      setError(e);
    }
  }, [lookup, ids]);

  React.useEffect(() => {
    const timer = setTimeout(() => void load(), 250);
    return () => {
      clearTimeout(timer);
      request.current++;
    };
  }, [load]);

  const header = <EkranBasligi title={t('product.title')} onBack={navigation.goBack} />;
  const consentMissing = error instanceof ApiError && error.code === 'CONSENT_REQUIRED';

  React.useEffect(() => {
    if (consentMissing) return navigation.addListener('focus', () => void load());
  }, [navigation, consentMissing, load]);

  if (notFound) {
    return (
      <Ekran header={header}>
        <Kart style={{ padding: 20, gap: 12 }}>
          <Text style={styles.memberName}>{t('product.notFound')}</Text>
          {!!route.params.barcode && (
            <Text style={styles.body}>{t('library.barcode', { code: route.params.barcode })}</Text>
          )}
          <Text style={styles.muted}>{t('product.checkCode')}</Text>
        </Kart>
        <Dugme
          label={t('product.addProduct')}
          onPress={() => navigation.replace('AddProduct', { barcode: route.params.barcode })}
        />
        <Dugme variant="secondary" label={t('product.checkLabel')} onPress={() => navigation.navigate('LabelCheck',{barcode:route.params.barcode, name:route.params.barcode ?? t('product.notFound')})}/>
        <Dugme
          variant="secondary"
          label={t('product.rescan')}
          onPress={() => navigation.popTo('Tabs', { screen: 'Scan', params: { mode: 'barcode' } })}
        />
        <Dugme
          variant="secondary"
          label={t('scan.enterManually')}
          onPress={() =>
            navigation.popTo('Tabs', {
              screen: 'Scan',
              params: { mode: 'barcode', manualCode: route.params.barcode ?? '' },
            })
          }
        />
      </Ekran>
    );
  }
  if (!product && !error) {
    return (
      <Ekran header={header}>
        <LoadingRows label={t('product.loading')} />
      </Ekran>
    );
  }

  const worst = evaluation?.overall ?? null;
  const worstNames = evaluation?.results.filter((r) => r.result === worst).map((r) => r.profile_name) ?? [];
  const everyoneSame = evaluation ? evaluation.results.every((r) => r.result === worst) : false;
  const reasons = evaluation?.results.flatMap(r => r.reasons) ?? [];
  const affected = evaluation?.results.filter(r => r.result === worst) ?? [];
  const firstReason = affected.find(r => !onlyMissing(r)) ?? affected[0];
  const incompleteOnly = firstReason && onlyMissing(firstReason);

  return (
    <Ekran header={header}>
      {product ? (
        <Kart>
          <View style={styles.memberRow}>
            <PhotoEditor photoKey={'product.' + product.id} name={product.name} size={64} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.memberName}>{product.name}</Text>
              {!!product.brand && <Text style={styles.body}>{product.brand}</Text>}
              {!!product.barcode && (
                <Text style={styles.muted}>{t('library.barcode', { code: product.barcode })}</Text>
              )}
              {!!product.unverified_label && <Text style={styles.warning}>{product.unverified_label}</Text>}
            </View>
            <Pressable
              disabled={!ready}
              accessibilityRole="button"
              accessibilityLabel={favorites.includes(product.id) ? t('library.unstar') : t('library.star')}
              onPress={() => void favorite(product.id)}
              style={{ padding: 12 }}
            >
              <Heart
                size={24}
                color={p.action}
                fill={favorites.includes(product.id) ? p.action : 'transparent'}
              />
            </Pressable>
          </View>
          {favorites.includes(product.id) && (
            <Dugme variant="link" label={t('library.openSaved')} onPress={() => navigation.navigate('Library')} />
          )}
        </Kart>
      ) : null}

      {announcement && announcement.count > 0 ? (
        <Kart style={styles.announcement}>
          <Text style={styles.announcementTitle}>
            {t('product.announcementMatch', { count: announcement.count })}
          </Text>
          {announcement.note ? <Text style={styles.muted}>{announcement.note}</Text> : null}
          <Dugme
            label={t('product.openAnnouncements')}
            variant="link"
            onPress={() => navigation.popTo('Tabs', { screen: 'Announcements' })}
          />
        </Kart>
      ) : null}

      <ProfilePicker disabled={seconds > 0} />

      {consentMissing ? (
        <Kart style={styles.pad}>
          <Text style={styles.body}>{errorMessage(error)}</Text>
          <Dugme label={t('health.giveConsent')} onPress={() => navigation.navigate('Consent')} />
        </Kart>
      ) : seconds > 0 ? (
        <Text style={styles.warning}>{t('label.wait', { seconds })}</Text>
      ) : error ? (
        <HataBandi message={errorMessage(error)} onRetry={load} />
      ) : null}

      {product && !evaluation && !error ? <IlerlemeGostergesi label={t('product.loading')} /> : null}
      {evaluation && worst ? (
        <BuyukSonucKarti
          result={worst}
          title={incompleteOnly ? t('product.insufficient') :
            evaluation.results.length === 1 &&
            profiles.some((p) => p.id === evaluation.results[0].profile_id && p.is_owner)
              ? t(`product.personal.${worst}`)
              : everyoneSame && evaluation.results.length > 1
                ? t('product.everyone', { result: t(`result.${worst}`).toLocaleLowerCase('tr-TR') })
                : t('product.forNames', {
                    names: worstNames.join(', '),
                    result: t(`result.${worst}`).toLocaleLowerCase('tr-TR'),
                  })
          }
          summary={
            firstReason
              ? [
                  reasonSummary(firstReason),
                  firstReason.reasons.find((r) => r.level === worst)?.description,
                  ...firstReason.missing_info,
                  ...firstReason.notes,
                  ...new Set(firstReason.reasons.map((r) => r.pharmacist_advice)),
                ]
                  .filter(Boolean)
                  .join(' · ')
              : null
          }
        />
      ) : null}

      {product && !product.ingredients_text?.trim() && !consentMissing && (
        <Dugme label={t('product.checkLabel')} onPress={()=>navigation.navigate('LabelCheck',{name:product.name})}/>
      )}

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
                      {r.needs_health_info
                        ? r.message
                        : (reasonSummary(r) ??
                          r.missing_info[0] ??
                          r.notes[0] ??
                          (r.result === 'UYGUN' ? t('product.noRestriction') : t('product.inspect')))}
                    </Text>
                  </View>
                  {onlyMissing(r) ? <Text style={styles.warning}>{t('product.insufficient')}</Text> : r.result ? <UyumRozeti result={r.result} size="sm" /> : null}
                </Pressable>
                {r.needs_health_info ? (
                  <Dugme
                    label={t('product.addHealthInfo')}
                    variant="link"
                    style={styles.padX}
                    onPress={() => navigation.navigate('HealthEdit', { profileId: r.profile_id })}
                  />
                ) : null}
                {expanded === r.profile_id ? (
                  <View style={styles.reasons}>
                    {r.reasons.map((reason) => (
                      <View key={reason.rule_key} style={styles.reason}>
                        <Text style={styles.reasonTitle}>
                          {reason.ingredient} · {reason.rule_kind_label}
                        </Text>
                        <Text style={styles.body}>{reason.description}</Text>
                        {reason.trace_only ? (
                          <Text style={styles.muted}>{t('product.traceOnly')}</Text>
                        ) : null}
                        {reason.pharmacist_advice ? (
                          <Text style={styles.warning}>{reason.pharmacist_advice}</Text>
                        ) : null}
                        <Text style={styles.muted}>
                          {t('product.ruleSource', { source: reason.source, version: reason.version })}
                        </Text>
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

      {product && <ProductLabel key={product.id} product={product} reasons={reasons} />}

      {alternatives && !alternatives.items.length ? (
        <Text style={styles.muted}>{alternatives.message}</Text>
      ) : alternatives ? (
        <>
          <Text style={styles.section} accessibilityRole="header">
            {t('product.alternatives')}
          </Text>
          <Kart>
            {alternatives.items.map((alt, index) => (
                <View key={alt.id}>
                  {index > 0 ? <Ayirici /> : null}
                  <UrunSatiri
                    photo={photos['product.' + alt.id]}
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
              ))}
          </Kart>
        </>
      ) : null}

      {product ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable accessibilityRole="button" style={[styles.tool, { backgroundColor: p.hero }]}
            onPress={() => navigation.navigate('Library', { productId: product.id })}>
            <Scale size={21} color={p.success} />
            <Text style={styles.toolText}>{t('library.compare')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={[styles.tool, { backgroundColor: p.peach }]}
            onPress={() => navigation.navigate('Chat', { productId: product.id, productName: product.name })}>
            <MessageCircle size={21} color={p.accent} />
            <Text style={styles.toolText}>{t('product.askAbout')}</Text>
          </Pressable>
        </View>
      ) : null}
      <Dugme
        label={t('product.again')}
        onPress={() => navigation.popTo('Tabs', { screen: 'Scan', params: { mode: 'barcode' } })}
      />
      <TibbiUyari />
    </Ekran>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    tool: { flex: 1, padding: 12, minHeight: 64, borderRadius: 16, flexDirection: 'row', alignItems: 'center', gap: 8 },
    toolText: { flexShrink: 1, fontWeight: '700', fontSize: 14, color: colors.primary },
    flex: { flex: 1 },
    pad: { padding: space.lg, gap: space.md },
    padX: { paddingHorizontal: space.lg },
    section: { ...typography.section, color: colors.text },
    memberRow: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: space.md,
      minHeight: minTouch + 8,
      gap: space.md,
    },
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
  }),
);
