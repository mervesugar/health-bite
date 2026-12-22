// mobile/src/__tests__/healthProfile.test.tsx — FR-4.1.7, FR-4.1.10, FR-4.2.1
import '../i18n';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { HealthScreen } from '../screens/HealthScreen';
import { consentApi, healthApi, profilesApi } from '../api/endpoints';
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (callback: () => void) => require('react').useEffect(callback, [callback]),
}));
jest.mock('../api/endpoints', () => ({
  consentApi: { status: jest.fn(async () => ({ active: true })) },
  healthApi: { list: jest.fn(async () => ({ items: [] })) },
  profilesApi: { update: jest.fn(), weights: jest.fn(async () => ({ items: [] })) },
}));
const mockProfiles = [
  { id: 2, name: 'Ece', age: 22, height_cm: 165, weight_kg: 58, bmi: 21.3 },
  { id: 1, name: 'merve', age: 34, is_owner: true, height_cm: 168, weight_kg: 62, bmi: 22 },
];
jest.mock('../auth/ProfilesContext', () => ({
  useProfiles: () => ({ profiles: mockProfiles, refresh: jest.fn() }),
}));
async function openProfile() {
  const navigate = jest.fn();
  const props = { navigation: { navigate } } as unknown as React.ComponentProps<typeof HealthScreen>;
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 360, height: 800 },
        insets: { left: 0, right: 0, top: 0, bottom: 0 },
      }}
    >
      <HealthScreen {...props} />
    </SafeAreaProvider>,
  );
  return navigate;
}
beforeEach(() => jest.clearAllMocks());
it('fotoğraf yokken simgeyi gösterir ve seçilen profili düzenler', async () => {
  const navigate = await openProfile();
  expect(screen.getByTestId('profile-avatar', { includeHiddenElements: true })).toBeTruthy();
  expect(screen.getByText('Merve')).toBeTruthy();
  expect(screen.getByText('168 cm')).toBeTruthy();
  await fireEvent.press(screen.getByText('Ece'));
  expect(screen.getByText('165 cm')).toBeTruthy();
  await fireEvent.press(screen.getByText('Profili düzenle'));
  expect(navigate).toHaveBeenCalledWith('EditProfile', { profileId: 2 });
});
it('rıza yoksa sağlık bilgilerini istemez', async () => {
  (consentApi.status as jest.Mock).mockResolvedValueOnce({ active: false });
  await openProfile();
  expect(await screen.findByText('Açık rıza ver')).toBeTruthy();
  expect(healthApi.list).not.toHaveBeenCalled();
});

it('sağlık satırları seçili profilin ilgili bölümünü açar', async () => {
  const navigate = await openProfile();
  for (const [label, section] of [
    ['Alerjiler', 'ALERJI'],
    ['Kronik hastalıklar', 'KRONIK_HASTALIK'],
    ['Düzenli ilaçlar', 'ILAC'],
  ]) {
    await fireEvent.press(await screen.findByText(label));
    expect(navigate).toHaveBeenLastCalledWith('HealthEdit', { profileId: 1, section });
  }
});

it('ölçümü virgüllü değerle yalnızca açık profile kaydeder', async () => {
  await openProfile();
  await fireEvent.press(await screen.findByText('Yeni ölçüm ekle'));
  await fireEvent.changeText(screen.getByDisplayValue(''), '63,5');
  await fireEvent.press(screen.getByText('Kaydet'));
  expect(profilesApi.update).toHaveBeenCalledWith(1, { weight_kg: 63.5 });
});
