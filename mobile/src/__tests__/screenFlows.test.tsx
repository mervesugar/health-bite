// mobile/src/__tests__/screenFlows.test.tsx — FR-4.4.9, FR-4.13.7, FR-4.8.5
import '../i18n';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ScanHistoryScreen } from '../screens/ScanHistoryScreen';
import { RecipeDetailScreen } from '../screens/RecipeDetailScreen';
import { ReceiptReviewScreen } from '../screens/ReceiptReviewScreen';
import tr from '../i18n/tr.json';
jest.mock('../auth/ProfilesContext', () => ({
  useProfiles: () => ({ profiles: [{ id: 1, is_owner: true, name: 'Merve' }], selectedIds: [1] }),
}));
import { productsApi, plansApi } from '../api/endpoints';
jest.mock('../api/endpoints', () => ({
  productsApi: { scans: jest.fn() },
  plansApi: { regenerate: jest.fn() },
}));
const base = { navigation: { goBack: jest.fn(), navigate: jest.fn() } };
const scan = {
  product_id: 2,
  scan_id: '1',
  product_name: 'Badem',
  scanned_at: '2026-10-23T15:00:00Z',
  profiles: [],
  result: 'UYGUN',
};
const history = base as unknown as React.ComponentProps<typeof ScanHistoryScreen>;
function show(child: React.ReactNode) {
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 320, height: 640 },
        insets: { top: 0, bottom: 0, left: 0, right: 0 },
      }}
    >
      {child}
    </SafeAreaProvider>,
  );
}
beforeEach(() => jest.resetAllMocks());
it('boş geçmişten barkod ekranına gidilir', async () => {
  (productsApi.scans as jest.Mock).mockResolvedValue({ items: [] });
  await show(<ScanHistoryScreen {...history} />);
  await fireEvent.press(await screen.findByText('Ürün tara'));
  expect(base.navigation.navigate).toHaveBeenCalledWith('Tabs', {
    screen: 'Scan',
    params: { mode: 'barcode' },
  });
});
it('sonuç filtresi temizlenirken taramalar yeniden yüklenmez', async () => {
  (productsApi.scans as jest.Mock).mockResolvedValue({ items: [scan] });
  await show(<ScanHistoryScreen {...history} />);
  await screen.findByText('Badem');
  await fireEvent.press(screen.getByLabelText('Dikkat'));
  expect(screen.queryByText('Badem')).toBeNull();
  await fireEvent.press(screen.getByText('Aramayı ve filtreleri temizle'));
  expect(screen.getByText('Badem')).toBeTruthy();
  expect(productsApi.scans).toHaveBeenCalledTimes(1);
});
it('arama kısa metinde bekler ve temizlenince tüm ürünlere döner', async () => {
  (productsApi.scans as jest.Mock).mockResolvedValue({ items: [scan] });
  await show(<ScanHistoryScreen {...history} />);
  await screen.findByText('Badem');
  const input = screen.getByLabelText('Geçmişte ara');
  await fireEvent.changeText(input, 'ba');
  expect(screen.getByText('En az 3 harf')).toBeTruthy();
  await fireEvent.changeText(input, 'bad');
  await screen.findByText('Badem');
  expect(productsApi.scans).toHaveBeenLastCalledWith('bad');
  await fireEvent.press(screen.getByLabelText('Aramayı temizle'));
  await screen.findByText('Badem');
  expect(productsApi.scans).toHaveBeenLastCalledWith(undefined);
});
it('işaretlenen malzemeler yeni tarifte sıfırlanır', async () => {
  const meal = {
    id: 7,
    recipe_name: 'Sebze çorbası',
    slot: 'OGLE',
    ingredients: ['Havuç', 'Patates'],
    steps: ['Sebzeleri yıkayın.'],
    profiles: [],
  };
  const props = { ...base, route: { params: { meal } } } as unknown as React.ComponentProps<
    typeof RecipeDetailScreen
  >;
  (plansApi.regenerate as jest.Mock).mockResolvedValue({
    days: [{ meals: [{ ...meal, recipe_name: 'Salata', ingredients: ['Marul'] }] }],
  });
  await show(<RecipeDetailScreen {...props} />);
  await fireEvent.press(screen.getByText('Havuç'));
  expect(screen.getByRole('checkbox', { checked: true })).toBeTruthy();
  await fireEvent.press(screen.getByText('Yeniden öner'));
  expect(await screen.findByText('Marul')).toBeTruthy();
  expect(screen.queryByRole('checkbox', { checked: true })).toBeNull();
});
it('hatalı fiş fiyatını satırda gösterir ve düzenleme yapılınca onaya izin verir', async () => {
  const upload = {
    id: 25,
    receipt_total: 15,
    receipt_date: '2026-12-15',
    lines: [{ read_name: 'Elma', price: 15, low_confidence: true }],
  };
  const props = { ...base, route: { params: { upload } } } as unknown as React.ComponentProps<
    typeof ReceiptReviewScreen
  >;
  await show(<ReceiptReviewScreen {...props} />);
  expect(screen.getByText(tr.receipt.lowConfidence)).toBeTruthy();
  const price = screen.getByLabelText(tr.receipt.price);
  await fireEvent.changeText(price, 'abc');
  expect(screen.getByText(tr.receipt.invalidPrice)).toBeTruthy();
  expect(screen.getByLabelText(tr.receipt.confirm)).toBeDisabled();
  await fireEvent.changeText(price, '15,00');
  expect(screen.queryByText(tr.receipt.invalidPrice)).toBeNull();
  expect(screen.getByLabelText(tr.receipt.confirm)).toBeEnabled();
  await fireEvent.press(screen.getByLabelText(tr.receipt.removeLine + ' · Elma'));
  expect(screen.getByText(tr.receipt.retakeTips)).toBeTruthy();
  expect(screen.getByLabelText(tr.receipt.confirm)).toBeDisabled();
});
