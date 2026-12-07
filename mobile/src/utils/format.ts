// mobile/src/utils/format.ts — LOC-6.3.3, LOC-6.3.4, LOC-6.3.5, CI-3.4.3
/**
 * Yerel biçimler:
 * - LOC-6.3.3: tarih/saat GG.AA.YYYY SS:dd, Europe/Istanbul (UTC+03:00, 2016'dan beri yaz
 *   saati uygulanmıyor; sabit fark Hermes'te Intl saat dilimi desteğine bağımlı olmamak için).
 * - LOC-6.3.4: tutar 1.234,56 TL (binlik nokta, ondalık virgül).
 * - Ondalık sayılar virgülle (VKİ 16,1; 72,5 kg).
 */
const ISTANBUL_OFFSET_MS = 3 * 60 * 60 * 1000;

const pad = (value: number): string => String(value).padStart(2, '0');

function toIstanbul(input: string | Date): Date | null {
  const date = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return new Date(date.getTime() + ISTANBUL_OFFSET_MS);
}

/** "2026-12-18T13:45:00Z" → "18.12.2026 16:45" */
export function formatDateTime(input: string | Date): string {
  const d = toIstanbul(input);
  if (!d) {
    return '';
  }
  return `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}.${d.getUTCFullYear()} ${pad(
    d.getUTCHours(),
  )}:${pad(d.getUTCMinutes())}`;
}

/** Yalnızca tarih: "18.12.2026". Takvim tarihi (YYYY-AA-GG) saat dilimi kaydırılmadan biçimlenir. */
export function formatDate(input: string | Date): string {
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)) {
    const [y, m, d] = input.split('-');
    return `${d}.${m}.${y}`;
  }
  const d = toIstanbul(input);
  if (!d) {
    return '';
  }
  return `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`;
}

/** Ondalık virgüllü sayı: formatDecimal(16.14, 1) → "16,1" */
export function formatDecimal(value: number, fractionDigits = 1): string {
  if (!Number.isFinite(value)) {
    return '';
  }
  const fixed = Math.abs(value).toFixed(fractionDigits);
  const [intPart, frac] = fixed.split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const sign = value < 0 && Number(fixed) !== 0 ? '-' : '';
  return frac ? `${sign}${grouped},${frac}` : `${sign}${grouped}`;
}

/** LOC-6.3.4: formatMoney(1234.56) → "1.234,56 TL" */
export function formatMoney(value: number): string {
  return `${formatDecimal(value, 2)} TL`;
}

/** Kullanıcının virgüllü girdisini sayıya çevirir: "72,5" → 72.5; geçersizse NaN. */
export function parseDecimal(input: string): number {
  const cleaned = input.trim().replace(/\s/g, '');
  if (!/^-?\d+([.,]\d+)?$/.test(cleaned)) {
    return Number.NaN;
  }
  return Number(cleaned.replace(',', '.'));
}

/** GG.AA.YYYY → YYYY-AA-GG (API biçimi); geçersizse null. */
export function parseTurkishDate(input: string): string | null {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(input.trim());
  if (!match) {
    return null;
  }
  const [, d, m, y] = match;
  const date = new Date(`${y}-${m}-${d}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.getUTCDate() !== Number(d)) {
    return null;
  }
  return `${y}-${m}-${d}`;
}

/** Ay kısaltması (kilo grafiği x ekseni) — metinler i18n'den gelir, burada yalnızca indeks. */
export function istanbulMonthIndex(input: string | Date): number {
  const d = toIstanbul(input);
  return d ? d.getUTCMonth() : 0;
}
