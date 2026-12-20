// mobile/src/__tests__/receiptAmounts.test.ts — FR-4.3.4, FR-4.3.7
import { receiptCents, receiptDifference } from '../utils/receiptAmounts';

test('düzeltilen satır toplamı değişir ama fiş toplamı değişmez', () => {
  const toCents = (value: string) => receiptCents(value, 10_000_000);
  const total = toCents('60,00');
  expect(receiptDifference(['24,90', '15,00', '10,00', ''].map(toCents), total))
    .toEqual({ lineTotal: 4990, difference: -1010 });
  expect(receiptDifference(['24,90', '16,00', '10,00', ''].map(toCents), total))
    .toEqual({ lineTotal: 5090, difference: -910 });
});

test('biçimli TL tutarları okunur, hatalı fiyat onaylanmaz', () => {
  expect(receiptCents('1.234,56', 1_000_000)).toBe(123456);
  expect(receiptCents('10.25', 1_000_000)).toBe(1025);
  expect(receiptCents('  ', 1_000_000)).toBeNull();
  expect(receiptCents('-5', 1_000_000)).toBeNaN();
  expect(receiptCents('1,009', 1_000_000)).toBeNaN();
  expect(receiptCents('1000000,01', 1_000_000)).toBeNaN();
  expect(receiptDifference([1000, NaN], 1100)).toBeNull();
});
