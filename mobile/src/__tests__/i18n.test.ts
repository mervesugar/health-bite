// mobile/src/__tests__/i18n.test.ts — LOC-6.3.2
/** Koddaki her t('...') anahtarı tr.json'da olmalı; dinamik anahtar kümeleri eksiksiz olmalı. */
import fs from 'fs';
import path from 'path';

import tr from '../i18n/tr.json';
import { CODEX_ALLERGEN_KEYS } from '../screens/AddProductScreen';

const SRC = path.join(__dirname, '..');

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === '__tests__' ? [] : walk(full);
    }
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

function lookup(key: string): unknown {
  return key.split('.').reduce<unknown>((node, part) => {
    if (node && typeof node === 'object' && part in (node as Record<string, unknown>)) {
      return (node as Record<string, unknown>)[part];
    }
    return undefined;
  }, tr);
}

describe('dil dosyası', () => {
  const sources = walk(SRC).map((file) => fs.readFileSync(file, 'utf8'));

  it('koddaki tüm sabit anahtarlar tr.json içinde var', () => {
    const keys = new Set<string>();
    for (const source of sources) {
      for (const match of source.matchAll(/\bt\(\s*['"]([\w.]+)['"]/g)) {
        keys.add(match[1]);
      }
      for (const match of source.matchAll(/\b(?:labelKey|t\([^)]*\?)\s*:?\s*['"]([a-z]\w*\.[\w.]+)['"]/g)) {
        keys.add(match[1]);
      }
    }
    const missing = [...keys].filter((key) => lookup(key) === undefined);
    expect(missing).toEqual([]);
    expect(keys.size).toBeGreaterThan(200);
  });

  it.each([
    ['result', ['UYGUN', 'DIKKAT', 'UYGUN_DEGIL']],
    ['receipt.group', ['UYGUN', 'DIKKAT', 'UYGUN_DEGIL', 'ESLESMEDI']],
    ['plan.slot', ['KAHVALTI', 'OGLE', 'AKSAM']],
    ['product.source', ['OFF', 'KULLANICI', 'YONETICI']],
    ['health.kinds', ['ALERJI', 'KRONIK_HASTALIK', 'ILAC']],
    ['health.none', ['ALERJI', 'KRONIK_HASTALIK', 'ILAC']],
    ['scan.mode', ['barcode', 'receipt', 'meal']],
    ['scan.permissionWhy', ['barcode', 'receipt', 'meal']],
    ['allergens', [...CODEX_ALLERGEN_KEYS]],
  ])('dinamik anahtar kümesi %s eksiksiz', (prefix, suffixes) => {
    for (const suffix of suffixes) {
      expect(typeof lookup(`${prefix}.${suffix}`)).toBe('string');
    }
  });

  it('ay ve gün kısaltmaları dizi', () => {
    expect(lookup('common.monthsShort')).toHaveLength(12);
    expect(lookup('common.daysShort')).toHaveLength(7);
  });

  it('tıbbi uyarı metni İsterler Raporu ile birebir', () => {
    expect(lookup('common.medicalDisclaimer')).toBe('Tıbbi tavsiye değildir, doktorunuza veya eczacınıza danışınız.');
  });
});
