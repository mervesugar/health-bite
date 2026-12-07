// mobile/src/__tests__/components.test.tsx — UI-3.1.5, UI-3.1.16, FR-4.5.6, BR-5.5.8
import '../i18n';

import React from 'react';
import { render, screen } from '@testing-library/react-native';

import { TibbiUyari } from '../components/TibbiUyari';
import { UyumRozeti } from '../components/UyumRozeti';
import { summarize, worstResult } from '../utils/results';

describe('UyumRozeti', () => {
  it.each([
    ['UYGUN', 'Uygun'],
    ['DIKKAT', 'Dikkat'],
    ['UYGUN_DEGIL', 'Uygun değil'],
  ] as const)('%s rozeti metin ve erişilebilirlik etiketi taşır', async (result, label) => {
    await render(<UyumRozeti result={result} />);
    expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getByLabelText(`Uyum sonucu: ${label}`)).toBeTruthy();
  });
});

describe('TibbiUyari', () => {
  it('tıbbi uyarı metnini gösterir', async () => {
    await render(<TibbiUyari />);
    expect(screen.getByText(/Tıbbi tavsiye değildir/)).toBeTruthy();
  });
});

describe('sonuç özeti (BR-5.5.8)', () => {
  it('en ağır sonuç kazanır', () => {
    expect(worstResult(['UYGUN', 'DIKKAT', 'UYGUN_DEGIL'])).toBe('UYGUN_DEGIL');
    expect(worstResult(['UYGUN', null, 'DIKKAT'])).toBe('DIKKAT');
    expect(worstResult([null, undefined])).toBeNull();
  });

  it('herkes aynıysa "Herkes için", değilse kişileri sayar', () => {
    expect(summarize([
      { profile_name: 'Zeynep', result: 'UYGUN' },
      { profile_name: 'Ece', result: 'UYGUN' },
    ])).toBe('Herkes için uygun');
    expect(summarize([
      { profile_name: 'Zeynep', result: 'UYGUN' },
      { profile_name: 'Ece', result: 'UYGUN_DEGIL' },
    ])).toBe('Ece için uygun değil');
    expect(summarize([{ profile_name: 'Ece', result: null }])).toBe('Değerlendirme yok');
  });
});
