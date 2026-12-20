// mobile/src/__tests__/receiptAngle.test.ts — FR-4.3.1
import { receiptAngle } from '../utils/receiptAngle';
it.each([-6, 0, 4.5])('fiş satırlarının %s derece eğimini bulur', (angle) => {
  const width = 180,
    height = 240,
    data = new Uint8Array(width * height * 4).fill(255);
  for (let y = 26; y < 210; y += 13)
    for (let x = 22; x < 150; x++) {
      if (x % 7 < 2) continue;
      const row = y + Math.round(x * Math.tan((angle * Math.PI) / 180));
      for (let i = 0; i < 4; i++) data[((row + i) * width + x) * 4 + 1] = 0;
    }
  expect(Math.abs(receiptAngle({ width, height, data }) - angle)).toBeLessThanOrEqual(0.5);
});
it('boş fotoğrafı döndürmez', () =>
  expect(receiptAngle({ width: 100, height: 100, data: new Uint8Array(40000) })).toBe(0));
