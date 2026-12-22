// mobile/src/__tests__/productRequests.test.tsx — FR-4.4.2, FR-4.13.8
import '../i18n';
import React from 'react';
import { act, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ProductResultScreen, labelCodes, onlyMissing } from '../screens/ProductResultScreen';
import { ApiError } from '../api/client';
import { productsApi, compatApi, announcementsApi } from '../api/endpoints';

jest.mock('../auth/ProfilesContext', () => ({
  useProfiles: () => ({ profiles: [{id:1,is_owner:true}], selectedIds: [1] }),
}));
jest.mock('../components/LocalLibrary', () => ({
  useLibrary: () => ({ photos: {}, favorites: [], ready: true }), PhotoEditor: () => null,
}));
jest.mock('../api/endpoints', () => ({
  productsApi: { byBarcode: jest.fn() }, compatApi: { evaluateProduct: jest.fn() },
  announcementsApi: { brandMatches: jest.fn() },
}));

const props = { navigation:{goBack:jest.fn()}, route:{params:{barcode:'12345678'}} } as unknown as React.ComponentProps<typeof ProductResultScreen>;
const view = () => <SafeAreaProvider initialMetrics={{
  frame: { x:0,y:0,width:360,height:800 }, insets: { top:0,right:0,bottom:0,left:0 },
}}><ProductResultScreen {...props}/></SafeAreaProvider>;
beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  (productsApi.byBarcode as jest.Mock).mockResolvedValue({
    id:1, brand:'Test', name:'Ürün', allergens:[], traces:[], source:'OFF',
  });
});
afterEach(() => { jest.useRealTimers(); });
it('aynı profil için yeniden çizimde ikinci tarama ve marka isteği göndermez', async () => {
  (compatApi.evaluateProduct as jest.Mock).mockResolvedValue({results:[],announcement:{count:0}});
  const result = await render(view());
  await act(async () => { await jest.advanceTimersByTimeAsync(300); });
  await result.rerender(view());
  await act(async () => { await jest.advanceTimersByTimeAsync(500); });
  expect(productsApi.byBarcode).toHaveBeenCalledTimes(1);
  expect(compatApi.evaluateProduct).toHaveBeenCalledTimes(1);
  expect(announcementsApi.brandMatches).not.toHaveBeenCalled();
});
it('katkı kodlarını tekilleştirir ve 100 ml enerjisini gösterir', async () => {
  expect(labelCodes('E 330, E-330, e322, E471')).toEqual(['E330', 'E322', 'E471']);
  (productsApi.byBarcode as jest.Mock).mockResolvedValueOnce({
    id: 1, name: 'Test', ingredients_text: 'Su, E330', allergens: [], traces: [], source: 'OFF',
    nutrition: { unit: 'ml', values: { 'energy-kcal': 23 } },
  });
  (compatApi.evaluateProduct as jest.Mock).mockResolvedValueOnce({ results: [] });
  await render(view());
  await act(async () => { await jest.advanceTimersByTimeAsync(300); });
  expect(screen.getByText('23 kcal')).toBeTruthy();
  expect(screen.getByText('100 ml')).toBeTruthy();
});

it('429 yanıtında süreyi gösterir ve kendiliğinden tekrar göndermez', async () => {
  (compatApi.evaluateProduct as jest.Mock).mockRejectedValueOnce(
    new ApiError(429,{code:'RATE_LIMITED',message:'',field:null},5));
  await render(view());
  await act(async () => { await jest.advanceTimersByTimeAsync(300); });
  expect(screen.getByText(/5 saniye bekleyin/)).toBeTruthy();
  await act(async () => { await jest.advanceTimersByTimeAsync(6000); });
  expect(compatApi.evaluateProduct).toHaveBeenCalledTimes(1);
});

it('eksik bilgi bilinen bir riski gizlemez', () => {
  const row = { result: 'DIKKAT', missing_info: ['Etiket eksik'], notes: [], reasons: [] } as unknown as Parameters<typeof onlyMissing>[0];
  expect(onlyMissing(row)).toBe(true);
  expect(onlyMissing({ ...row, result: 'UYGUN_DEGIL' })).toBe(false);
  expect(onlyMissing({ ...row, notes: ['Uyarı'] })).toBe(false);
});
