// mobile/src/utils/receiptAngle.ts — FR-4.3.1
// Estimate the slope of multiple printed lines. Reject weak peaks and large rotations.
export function receiptAngle({
  data,
  width,
  height,
}: {
  data: Uint8Array;
  width: number;
  height: number;
}): number {
  const points: number[] = [];
  for (let y = 2; y < height - 2; y++)
    for (let x = Math.floor(width * 0.12); x < width * 0.88; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 1] < 145 && data[i + 1] + 50 < data[i + 1 - 8 * width]) points.push(x, y);
    }
  if (points.length < 180) return 0;
  function score(angle: number) {
    const rows = new Uint16Array(height + width);
    const slope = Math.tan((angle * Math.PI) / 180);
    for (let i = 0; i < points.length; i += 2)
      rows[Math.round(points[i + 1] - points[i] * slope) + Math.floor(width / 2)]++;
    return rows.reduce((sum, n) => sum + Math.min(n, width * 0.35) ** 2, 0);
  }
  const base = score(0);
  let best = base,
    angle = 0;
  for (let i = -10; i <= 10; i += 0.5) {
    const value = score(i);
    if (value > best) {
      best = value;
      angle = i;
    }
  }
  return best > base * 1.25 && Math.abs(angle) >= 1 && Math.abs(angle) < 10 ? angle : 0;
}
