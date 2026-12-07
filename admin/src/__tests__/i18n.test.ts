// admin/src/__tests__/i18n.test.ts — LOC-6.3.2 (kodda kullanılan her anahtar tr.json'da)
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import tr from '../i18n/tr.json';
import { formatDateTime } from '../utils/format';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      return name === '__tests__' ? [] : files(full);
    }
    return /\.tsx?$/.test(name) ? [full] : [];
  });
}

function has(path: string): boolean {
  let node: unknown = tr;
  for (const part of path.split('.')) {
    if (typeof node !== 'object' || node === null || !(part in node)) {
      return false;
    }
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string';
}

describe('i18n', () => {
  it('kaynak koddaki sabit t() anahtarlarının tamamı tr.json içinde', () => {
    const root = join(__dirname, '..');
    const missing: string[] = [];
    for (const file of files(root)) {
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/\bt\('([a-z_]+(?:\.[A-Za-z_]+)+)'/g)) {
        if (!has(match[1])) {
          missing.push(`${file}: ${match[1]}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('tarih Europe/Istanbul ve GG.AA.YYYY SS:dd biçiminde (LOC-6.3.3)', () => {
    expect(formatDateTime('2026-12-18T13:45:00Z')).toBe('18.12.2026 16:45');
    expect(formatDateTime('2026-06-30T22:10:00Z')).toBe('01.07.2026 01:10');
    expect(formatDateTime(null)).toBe('');
  });
});
