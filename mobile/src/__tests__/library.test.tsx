// mobile/src/__tests__/library.test.tsx — FR-4.4.5, FR-4.4.9
import '../i18n';
import React from 'react';
import { render, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { LibraryScreen } from '../screens/LibraryScreen';
import { LibraryProvider, purgeLibrary } from '../components/LocalLibrary';
import { SafeAreaProvider } from 'react-native-safe-area-context';
jest.mock('../auth/ProfilesContext', () => ({
  useProfiles: () => ({ profiles: [{ id: 11, is_owner: true }] }),
}));
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
import storage from '@react-native-async-storage/async-storage';
jest.mock('../api/endpoints', () => ({
  productsApi: {
    scans: async () => ({
      items: [
        { product_id: 1, product_name: 'Gofret' },
        { product_id: 2, product_name: 'Bisküvi' },
      ],
    }),
    get: async (id: number) => ({
      id,
      name: id === 1 ? 'Gofret' : 'Bisküvi',
      ingredients_text: id === 1 ? 'Kakao' : 'Yulaf',
      source: 'OFF',
      allergens: [],
      traces: [],
    }),
  },
}));
it('iki etiket karşılaştırılır ve favoriler yalnızca ilgili hesap için temizlenir', async () => {
  const props = {
    navigation: { goBack: jest.fn() },
    route: { params: {} },
  } as unknown as React.ComponentProps<typeof LibraryScreen>;
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <LibraryProvider>
        <LibraryScreen {...props} />
      </LibraryProvider>
    </SafeAreaProvider>,
  );
  for (const name of ['Gofret', 'Bisküvi'])
    await fireEvent.press(await screen.findByLabelText('Karşılaştırma için seç · ' + name));
  expect(await screen.findByText('Kakao')).toBeTruthy();
  expect(screen.getByText('Yulaf')).toBeTruthy();
  await fireEvent.press(screen.getAllByLabelText('Favorilere ekle')[0]);
  await waitFor(() => expect(screen.getByLabelText('Favorilerden çıkar')).toBeTruthy());
  expect(await storage.getItem('hb.local.v1.11.favorites')).toBe('[1]');
  await storage.setItem('hb.local.v1.12.favorites', '[2]');
  await purgeLibrary(11);
  expect(await storage.getItem('hb.local.v1.11.favorites')).toBeNull();
  expect(await storage.getItem('hb.local.v1.12.favorites')).toBe('[2]');
});
