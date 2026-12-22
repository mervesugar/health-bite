// mobile/src/screens/AddProductScreen.tsx — FR-4.4.6–4.4.7, BR-5.5.9, 4.4.2 A3
/** Ürün ekleme formu: ad, marka ve Türk Gıda Kodeksi alerjen onay kutuları → doğrulanmamış. */
import { Text, themed } from '../theme/Theme';
import React, { useEffect, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { productsApi } from '../api/endpoints';
import { Alan } from '../components/Alan';
import { LabelReader } from '../components/LabelReader';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { Kart } from '../components/Kart';
import type { MainStackParamList } from '../navigation/types';
import { minTouch, space } from '../theme/tokens';
import { errorMessage, fieldError } from '../utils/errors';

type Props = NativeStackScreenProps<MainStackParamList, 'AddProduct'>;

export const CODEX_ALLERGEN_KEYS = [
  'gluten_iceren_tahillar',
  'kabuklular',
  'yumurta',
  'balik',
  'yerfistigi',
  'soya',
  'sut',
  'sert_kabuklu_meyveler',
  'kereviz',
  'hardal',
  'susam',
  'kukurt_dioksit_sulfit',
  'aci_bakla',
  'yumusakcalar',
] as const;

export function AddProductScreen({ navigation, route }: Props): React.JSX.Element {
  const styles = useStyles();
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [ingredients, setIngredients] = useState(route.params.draft ?? '');
  const [brand, setBrand] = useState('');
  const [barcode, setBarcode] = useState(route.params.barcode ?? '');
  const [allergens, setAllergens] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => setBarcode(route.params.barcode ?? ''), [route.params.barcode]);

  const toggle = (key: string): void =>
    setAllergens((list) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]));

  const submit = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const created = await productsApi.create({
        name: name.trim(),
        ingredients_text: ingredients.trim() || undefined,
        brand: brand.trim() || undefined,
        barcode: barcode.trim() || undefined,
        allergens,
      });
      navigation.replace('ProductResult', { productId: created.id });
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Ekran header={<EkranBasligi title={t('addProduct.title')} onBack={navigation.goBack} />}>
      <Text style={styles.info}>{t('addProduct.info')}</Text>
      <Alan
        label={t('addProduct.name')}
        value={name}
        onChangeText={setName}
        error={fieldError(error, 'name')}
      />
      <Alan label={t('addProduct.brand')} value={brand} onChangeText={setBrand} />
      <Alan
        label={t('addProduct.barcode')}
        value={barcode}
        onChangeText={setBarcode}
        keyboardType="number-pad"
        error={fieldError(error, 'barcode')}
      />
      <LabelReader disabled={busy} onUse={setIngredients} />
      <Alan label={t('addProduct.ingredients')} value={ingredients} onChangeText={setIngredients}
        multiline maxLength={5000} error={fieldError(error, 'ingredients_text')} />
      <Text style={styles.section}>
        {t('addProduct.allergens')} · {allergens.length}
      </Text>
      {allergens.length ? (
        <Text style={styles.label}>{allergens.map((k) => t(`allergens.${k}`)).join(' · ')}</Text>
      ) : null}
      <Kart style={styles.list}>
        {CODEX_ALLERGEN_KEYS.map((key) => (
          <View key={key} style={styles.row}>
            <Switch
              value={allergens.includes(key)}
              onValueChange={() => toggle(key)}
              accessibilityLabel={t(`allergens.${key}`)}
            />
            <Text style={styles.label}>{t(`allergens.${key}`)}</Text>
          </View>
        ))}
      </Kart>
      {error ? <HataBandi message={errorMessage(error)} /> : null}
      <Text>{t('product.reviewInfo')}</Text>
      <Dugme label={t('addProduct.submitReview')} onPress={submit} loading={busy} disabled={!name.trim()} />
    </Ekran>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    info: { fontSize: 15, color: colors.textMuted },
    section: { fontSize: 17, fontWeight: '600', color: colors.text },
    list: { padding: space.md },
    row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTouch },
    label: { flex: 1, fontSize: 15, color: colors.text },
  }),
);
