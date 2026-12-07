// mobile/src/__tests__/format.test.ts — LOC-6.3.3, LOC-6.3.4
import {
  formatDate,
  formatDateTime,
  formatDecimal,
  formatMoney,
  parseDecimal,
  parseTurkishDate,
} from '../utils/format';

describe('yerel biçimler', () => {
  it('UTC zaman damgasını İstanbul saatiyle gösterir', () => {
    expect(formatDateTime('2026-12-18T13:45:00Z')).toBe('18.12.2026 16:45');
    expect(formatDateTime('2026-12-31T22:30:00Z')).toBe('01.01.2027 01:30');
  });

  it('takvim tarihini kaydırmadan biçimler', () => {
    expect(formatDate('2026-03-05')).toBe('05.03.2026');
  });

  it('geçersiz tarihte boş metin döner', () => {
    expect(formatDateTime('gecersiz')).toBe('');
  });

  it('ondalık virgül ve binlik nokta kullanır', () => {
    expect(formatDecimal(16.14, 1)).toBe('16,1');
    expect(formatDecimal(1234567.891, 2)).toBe('1.234.567,89');
    expect(formatMoney(1234.5)).toBe('1.234,50 TL');
  });

  it('virgüllü girdiyi sayıya çevirir', () => {
    expect(parseDecimal('72,5')).toBe(72.5);
    expect(parseDecimal('72.5')).toBe(72.5);
    expect(Number.isNaN(parseDecimal('abc'))).toBe(true);
  });

  it('GG.AA.YYYY tarihini API biçimine çevirir', () => {
    expect(parseTurkishDate('05.03.2015')).toBe('2015-03-05');
    expect(parseTurkishDate('31.02.2015')).toBeNull();
    expect(parseTurkishDate('2015-03-05')).toBeNull();
  });
});
