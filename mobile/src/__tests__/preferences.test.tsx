// mobile/src/__tests__/preferences.test.tsx — UI-3.1.12, FR-4.3.6
import '../i18n';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ProfilePicker } from '../components/ProfilePicker';
import { SettingsScreen } from '../screens/AccountScreens';
import { ThemeContext, type Mode } from '../theme/Theme';
import { colors, night } from '../theme/tokens';

const mockOwner = { id: 1, is_owner: true, name: 'Zeynep' };
const mockOther = { id: 2, is_owner: false, name: 'Ece' };
const mockProfiles = { profiles: [mockOwner], selectedIds: [1], setSelectedIds: jest.fn() };
jest.mock('../auth/ProfilesContext', () => ({ useProfiles: () => mockProfiles }));
jest.mock('../auth/AuthContext', () => ({ useAuth: () => ({ logout: jest.fn() }) }));
jest.mock('../api/endpoints', () => ({ authApi: {} }));

it('tek profilde seçim gizlenir ve son profil kaldırılamaz', async () => {
  const view = await render(<ProfilePicker />);
  expect(screen.queryByText('Diğer profiller')).toBeNull();
  mockProfiles.profiles = [mockOwner, mockOther];
  await view.rerender(<ProfilePicker />);
  await fireEvent.press(screen.getByText('Diğer profiller'));
  await fireEvent.press(screen.getByText('Ben'));
  expect(mockProfiles.setSelectedIds).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Ece'));
  expect(mockProfiles.setSelectedIds).toHaveBeenCalledWith([1, 2]);
});

it('tema seçimi ayarlar ekranına hemen uygulanır', async () => {
  const props = { navigation: { goBack: jest.fn() } } as unknown as React.ComponentProps<
    typeof SettingsScreen
  >;
  function Host() {
    const [mode, change] = React.useState<Mode>('light');
    const dark = mode === 'dark';
    return (
      <SafeAreaProvider
        initialMetrics={{
          frame: { width: 390, height: 844, x: 0, y: 0 },
          insets: { left: 0, right: 0, top: 0, bottom: 0 },
        }}
      >
        <ThemeContext.Provider value={{ palette: dark ? night : colors, mode, change, dark, fonts: false }}>
          <SettingsScreen {...props} />
        </ThemeContext.Provider>
      </SafeAreaProvider>
    );
  }
  await render(<Host />);
  for (const [label, color] of [
    ['Koyu tema', night.text],
    ['Açık tema', colors.text],
  ]) {
    await fireEvent.press(screen.getByText(label));
    expect(screen.getByText(label)).toHaveStyle({ color });
    expect(screen.getByRole('radio', { checked: true })).toHaveTextContent(label);
  }
});
