// mobile/src/__tests__/navigation.test.tsx — UI-3.1.1, UI-3.1.15
import '../i18n';

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AltGezinme, CENTER_TAB, TAB_ITEMS } from '../navigation/AltGezinme';

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

function props(index: number, navigate = jest.fn()): BottomTabBarProps {
  const routes = TAB_ITEMS.map((tab) => ({ key: `${tab.name}-k`, name: tab.name, params: undefined }));
  return {
    state: { index, routes, key: 'tab', routeNames: routes.map((r) => r.name), type: 'tab', stale: false, history: [], preloadedRouteKeys: [] },
    navigation: { emit: () => ({ defaultPrevented: false }), navigate },
    descriptors: {},
    insets: metrics.insets,
  } as unknown as BottomTabBarProps;
}

describe('AltGezinme', () => {
  it('Tara sekmesi ortadadır', () => {
    expect(TAB_ITEMS[Math.floor(TAB_ITEMS.length / 2)].name).toBe(CENTER_TAB);
    expect(CENTER_TAB).toBe('Scan');
  });

  it('beş sekmeyi Türkçe etiketlerle gösterir ve Tara düğmesi gezinir', async () => {
    const navigate = jest.fn();
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <AltGezinme {...props(0, navigate)} />
      </SafeAreaProvider>,
    );
    for (const label of ['Ana Sayfa', 'Planım', 'Tara', 'Duyurular', 'Profil']) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
    await fireEvent.press(screen.getByTestId('sekme-Scan'));
    expect(navigate).toHaveBeenCalledWith('Scan', { mode: 'barcode' });
  });
});
