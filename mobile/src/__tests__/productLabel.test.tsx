// mobile/src/__tests__/productLabel.test.tsx — FR-4.4.5
import '../i18n';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react-native';
import { ProductLabel, ingredients, ingredientWarning } from '../components/ProductLabel';
import type { Product, Reason } from '../api/types';

it('iç içerikleri ve ondalıkları bölmez', () => {
  expect(ingredients('Süt, tuz (%0,5), aroma (limon, nane); su')).toEqual([
    'Süt',
    'tuz (%0,5)',
    'aroma (limon, nane)',
    'su',
  ]);
});
it('paket miktarını hesaplar, sıfır değerini korur', async () => {
  const product = {
    ingredients_text: 'Su, süt',
    allergens: [],
    traces: [],
    source: 'OFF',
    nutrition: { unit: 'ml', quantity: 170, values: { proteins: 2, salt: 0 } },
  } as unknown as Product;
  await render(<ProductLabel product={product} />);
  expect(screen.getByText('2 g')).toBeTruthy();
  await fireEvent.press(screen.getByText(/Paket · 170\sml/));
  expect(screen.getByText('3,4 g')).toBeTruthy();
  expect(screen.getByText('0 g')).toBeTruthy();
});

const milk = { key: 'sut', name: 'Süt ve süt ürünleri (laktoz dahil)' };
const reason = { ingredient: milk.name, level: 'UYGUN_DEGIL' } as Reason;

it('etiketteki süt tozunu profil uyarısıyla eşler, eser miktarı ayrı tutar', () => {
  expect(ingredientWarning('Tam Yağlı Süt Tozu', [reason], [milk])).toBe('UYGUN_DEGIL');
  expect(ingredientWarning('Su', [reason], [milk])).toBeUndefined();
  expect(ingredientWarning('Süt', [{ ...reason, trace_only: true }], [milk])).toBeUndefined();
  expect(ingredientWarning('Süt', [{ ...reason, level: 'DIKKAT' }], [milk])).toBe('DIKKAT');
});

it('uzun listede uyarıları gizlemez, tam etiket ve porsiyon gösterir', async () => {
  const raw = Array.from({ length: 13 }, (_, i) => 'Test ' + i).concat('Süt tozu').join(', ');
  const product = { ingredients_text: raw, allergens: [milk], traces: [], source: 'OFF',
    nutrition: { unit: 'g', serving_size: 25, values: { 'energy-kcal': 400, sugars: 20 } },
    nutri_score: 'D' } as unknown as Product;
  await render(<ProductLabel product={product} reasons={[reason]} />);
  expect(screen.getByText('Süt tozu')).toBeTruthy();
  expect(screen.getByText(/Profil uyarısı/)).toBeTruthy();
  expect(screen.queryByText('Test 12')).toBeNull();
  await fireEvent.press(screen.getByText('Kalan 1 bileşeni göster'));
  expect(screen.getByText('Test 12')).toBeTruthy();
  await fireEvent.press(screen.getByText('Etiketin tamamını göster'));
  expect(screen.getByText(raw)).toBeTruthy();
  await fireEvent.press(screen.getByText(/Porsiyon · 25\sg/));
  expect(screen.getByText('100 kcal')).toBeTruthy();
  expect(screen.getByText('5 g')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Nutri-Score ne anlama geliyor?'));
  expect(screen.getByText(/besin profili/)).toBeTruthy();
});
