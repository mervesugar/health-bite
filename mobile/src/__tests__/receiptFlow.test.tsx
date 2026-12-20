// mobile/src/__tests__/receiptFlow.test.tsx — FR-4.3.4–4.3.8
import '../i18n';
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { productsApi, receiptsApi } from '../api/endpoints';
import type { ReceiptResult, ReceiptUpload } from '../api/types';
import type { MainStackParamList } from '../navigation/types';
import { ReceiptReviewScreen } from '../screens/ReceiptReviewScreen';
import { ReceiptResultScreen } from '../screens/ReceiptResultScreen';

jest.mock('../api/endpoints', () => ({
  productsApi: { search: jest.fn() },
  receiptsApi: { confirm: jest.fn(), get: jest.fn() },
}));
jest.mock('../auth/ProfilesContext', () => ({
  useProfiles: () => ({ profiles: [{ id: 31, is_owner: true }], selectedIds: [31] }),
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function safe(element: React.JSX.Element): React.JSX.Element {
  return <SafeAreaProvider initialMetrics={metrics}>{element}</SafeAreaProvider>;
}

const upload: ReceiptUpload = {
  id: 5,
  receipt_date: '2026-12-18',
  receipt_total: 60,
  ocr_fallback: false,
  notice: null,
  lines: [
    { read_name: 'Örnek A', price: 24.9, low_confidence: false },
    { read_name: 'Örnek B', price: 15, low_confidence: true },
    { read_name: 'Örnek C', price: 10, low_confidence: false },
  ],
};

test('düzeltilen fiyatı gönderir ve fiş toplamını korur', async () => {
  const confirm = jest.mocked(receiptsApi.confirm);
  confirm.mockResolvedValueOnce({ id: 5 } as ReceiptResult);
  const replace = jest.fn();
  const props = {
    route: { params: { upload } },
    navigation: { goBack: jest.fn(), replace },
  } as unknown as NativeStackScreenProps<MainStackParamList, 'ReceiptReview'>;
  await render(safe(<ReceiptReviewScreen {...props} />));
  expect(screen.getByText(/10,10 TL farklı/)).toBeTruthy();
  await fireEvent.changeText(screen.getAllByLabelText('Fiyat (₺)')[1], '-1');
  expect(screen.getByRole('button', { name: 'Onayla ve değerlendir', disabled: true })).toBeTruthy();
  await fireEvent.changeText(screen.getAllByLabelText('Fiyat (₺)')[1], '16,00');
  expect(screen.getByText(/9,10 TL farklı/)).toBeTruthy();
  expect(screen.getByText(/50,90 TL/)).toBeTruthy();
  expect(screen.getByLabelText('Fiş toplamı').props.value).toBe('60,00');
  await fireEvent.press(screen.getByLabelText('Ben'));
  expect(screen.getByRole('button', { name: 'Onayla ve değerlendir', disabled: true })).toBeTruthy();
  expect(confirm).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByLabelText('Ben'));
  await fireEvent.press(screen.getByRole('button', { name: 'Onayla ve değerlendir' }));
  await waitFor(() => expect(replace).toHaveBeenCalledWith('ReceiptResult', { receiptId: 5 }));
  expect(confirm).toHaveBeenCalledWith(
    5,
    [
      { read_name: 'Örnek A', price: 24.9 },
      { read_name: 'Örnek B', price: 16 },
      { read_name: 'Örnek C', price: 10 },
    ],
    [31],
    60,
    '2026-12-18',
  );
});

test('eşleşmeyen ürünleri uygun göstermiyor', async () => {
  jest.mocked(receiptsApi.get).mockResolvedValueOnce({
    id: 5,
    receipt_date: upload.receipt_date,
    receipt_total: 60,
    line_total: 50.9,
    total_difference: -9.1,
    unsuitable_spend: 0,
    counts: { UYGUN: 0, DIKKAT: 0, UYGUN_DEGIL: 0, DEGERLENDIRILEMEDI: 0, ESLESMEDI: 1 },
    groups: {
      UYGUN: [],
      DIKKAT: [],
      UYGUN_DEGIL: [],
      DEGERLENDIRILEMEDI: [],
      ESLESMEDI: [
        {
          id: 1,
          read_name: 'Örnek ürün',
          price: 50.9,
          product_id: null,
          product_name: null,
          matched: false,
          result: null,
          reason_summary: null,
          profiles: [],
        },
      ],
    },
    worst_profile_names: [],
    medical_disclaimer: '',
  });
  const props = {
    route: { params: { receiptId: 5 } },
    navigation: { goBack: jest.fn(), navigate: jest.fn() },
  } as unknown as NativeStackScreenProps<MainStackParamList, 'ReceiptResult'>;
  await render(safe(<ReceiptResultScreen {...props} />));
  expect(await screen.findByText('1 ürün değerlendirilemedi')).toBeTruthy();
  expect(screen.queryByText('Tüm ürünler uygun görünüyor')).toBeNull();
  expect(screen.getByText(/9,10 TL farklı/)).toBeTruthy();
});

test.each([true, false])('aynı adlı markalarda seçim ve elle düzenleme (ad değişti=%s)', async (changed) => {
  (productsApi.search as jest.Mock).mockResolvedValueOnce({
    items: [
      { id: 11, name: 'Gofret', brand: 'A' },
      { id: 12, name: 'Gofret', brand: 'B' },
    ],
  });
  const confirm = jest.mocked(receiptsApi.confirm);
  confirm.mockClear().mockResolvedValueOnce({ id: 5 } as ReceiptResult);
  const props = {
    route: { params: { upload } },
    navigation: { goBack: jest.fn(), replace: jest.fn() },
  } as unknown as NativeStackScreenProps<MainStackParamList, 'ReceiptReview'>;
  await render(safe(<ReceiptReviewScreen {...props} />));
  await fireEvent.press(screen.getAllByText('Ürün ara')[0]);
  await fireEvent.changeText(screen.getByLabelText('Ürün adı veya marka'), 'Gofret');
  await fireEvent.press(await screen.findByText('Gofret · B'));
  expect(screen.getByText('B')).toBeTruthy();
  if (changed) await fireEvent.changeText(screen.getAllByLabelText('Ürün adı')[0], 'Süt');
  await fireEvent.press(screen.getByRole('button', { name: 'Onayla ve değerlendir' }));
  expect(confirm.mock.calls[0][1][0]).toEqual(
    changed ? { read_name: 'Süt', price: 24.9 } : { read_name: 'Gofret', price: 24.9, product_id: 12 },
  );
});
