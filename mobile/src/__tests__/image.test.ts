// mobile/src/__tests__/image.test.ts — FR-4.4.1, FR-4.4.2, FR-4.4.8, FR-4.7.1
import { gtinFromCode, isValidManualBarcode, MAX_EDGE_PX, targetSize } from '../utils/image';

describe('barkod yardımcıları', () => {
  it('EAN/UPC kodunu olduğu gibi döner', () => {
    expect(gtinFromCode('ean13', '8690504000016')).toBe('8690504000016');
    expect(gtinFromCode('ean8', '12345670')).toBe('12345670');
    expect(gtinFromCode('ean13', '12ab')).toBeNull();
  });

  it('GS1 QR içeriğinden GTIN çıkarır, bağlantıyı açmaz', () => {
    expect(gtinFromCode('qr', 'https://id.gs1.org/01/08690504000016/10/ABC')).toBe('8690504000016');
    expect(gtinFromCode('qr', '(01)08690504000016(17)271231')).toBe('8690504000016');
    expect(gtinFromCode('qr', 'https://ornek.com/kampanya')).toBeNull();
  });

  it('elle girişte yalnızca 8, 12 veya 13 hane kabul eder', () => {
    expect(isValidManualBarcode('12345678')).toBe(true);
    expect(isValidManualBarcode('123456789012')).toBe(true);
    expect(isValidManualBarcode('8690504000016')).toBe(true);
    expect(isValidManualBarcode('1234567')).toBe(false);
    expect(isValidManualBarcode('12345678901234')).toBe(false);
  });

  it('uzun kenarı en fazla 2000 piksele indirir', () => {
    expect(targetSize(4000, 3000)).toEqual({ width: MAX_EDGE_PX });
    expect(targetSize(3000, 4000)).toEqual({ height: MAX_EDGE_PX });
    expect(targetSize(1200, 800)).toEqual({});
  });
});
