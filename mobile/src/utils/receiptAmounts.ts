// mobile/src/utils/receiptAmounts.ts — FR-4.3.4, FR-4.3.7, LOC-6.3.4
/** Türkçe fiş tutarını kuruş cinsinden okur. Boş alan null, hatalı alan NaN. */
export function receiptCents(input: string, max: number): number | null {
  const v = input.trim();
  if (!v) return null;
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(v) &&
      !/^\d+\.\d{1,2}$/.test(v)) return Number.NaN;
  const money = v.includes(',') || /\.\d{3}$/.test(v)
    ? Number(v.replace(/\./g, '').replace(',', '.'))
    : Number(v);
  const cents = Math.round(money * 100);
  return Number.isSafeInteger(cents) && cents <= max * 100 ? cents : Number.NaN;
}

export function receiptDifference(lineCents: readonly (number | null)[], totalCents: number | null) {
  if (lineCents.some((amount) => Number.isNaN(amount))) return null;
  const lineTotal = lineCents.reduce<number>((sum, amount) => sum + (amount ?? 0), 0);
  const difference = totalCents === null || Number.isNaN(totalCents) ? null : lineTotal - totalCents;
  return { lineTotal, difference };
}
