// mobile/src/__tests__/scanHint.test.ts
import { photoHint } from '../utils/scanHint';
function hint(pixel: (x: number, y: number) => number[]) {
  const data = new Uint8Array(100 * 100 * 4);
  for (let y = 0; y < 100; y++) for (let x = 0; x < 100; x++) data.set(pixel(x, y), 4 * (100 * y + x));
  return photoHint({ data, width: 100, height: 100 });
}
it('belirsiz karede seçim yapmaz', () => expect(hint(() => [200, 200, 200])).toBeNull());
it('açık kağıt üzerinde yazı satırlarını algılar', () =>
  expect(hint((x, y) => (x % 4 < 2 && y % 10 < 3 ? [10, 10, 10] : [240, 240, 240]))).toBe('receipt'));
it('renkli ve dokulu karede yemek önerir', () =>
  expect(hint((x) => (x % 6 < 3 ? [255, 165, 0] : [15, 100, 30]))).toBe('meal'));
