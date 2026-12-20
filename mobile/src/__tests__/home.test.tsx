// mobile/src/__tests__/home.test.tsx — UI-3.1.2, NFR-5.4.2
import '../i18n';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AssistantButton } from '../components/AssistantButton';
import { HomeScreen } from '../screens/HomeScreen';

jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn() }));
jest.mock('../auth/ProfilesContext', () => ({
  useProfiles: () => ({ profiles: [{ id: 1, is_owner: true, name: 'Zeynep' }], selectedIds: [1] }),
}));
jest.mock('../api/endpoints', () => ({ productsApi: {} }));

it('ana sayfadan tarama türlerine ve asistana tek dokunuşla erişilir', async () => {
  const navigate = jest.fn();
  const props = { navigation: { navigate } } as unknown as React.ComponentProps<typeof HomeScreen>;
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <HomeScreen {...props} />
      <AssistantButton open={() => navigate('Chat')} />
    </SafeAreaProvider>,
  );
  for (const [label, mode] of [
    ['Ürün tara', 'barcode'],
    ['Fiş tara', 'receipt'],
    ['Yemek fotoğrafı', 'meal'],
  ]) {
    await fireEvent.press(screen.getByText(label));
    expect(navigate).toHaveBeenLastCalledWith('Scan', { mode });
  }
  for (const [label, route] of [
    ['Profil ekle', 'AddMember'],
    ['Haftalık planım', 'Plan'],
    ['Fiş geçmişi', 'Receipts'],
    ['Tümünü gör', 'ScanHistory'],
  ]) {
    await fireEvent.press(screen.getByText(label));
    expect(navigate).toHaveBeenLastCalledWith(route);
  }
  await fireEvent.press(screen.getByLabelText('Bildirimler'));
  expect(navigate).toHaveBeenLastCalledWith('Activity');
  await fireEvent.press(screen.getByTestId('sohbet-dugmesi'));
  expect(navigate).toHaveBeenLastCalledWith('Chat');
});
