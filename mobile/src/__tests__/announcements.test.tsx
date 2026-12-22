// mobile/src/__tests__/announcements.test.tsx — FR-4.10.1, FR-4.10.3
import '../i18n';
import React from 'react';
import { Linking } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AnnouncementsScreen } from '../screens/AnnouncementsScreen';
import { announcementsApi } from '../api/endpoints';
jest.mock('@react-navigation/native', () => ({ useIsFocused: () => true }));
jest.mock('../api/endpoints', () => ({ announcementsApi: { list: jest.fn() } }));

const mode = process.env.EXPO_PUBLIC_PRESENTATION;
afterEach(() => {
  if (mode === undefined) delete process.env.EXPO_PUBLIC_PRESENTATION;
  else process.env.EXPO_PUBLIC_PRESENTATION = mode;
});
it('sunum kayıtlarını açıkça işaretler ve gerçek aktarımda kaldırır', async () => {
  process.env.EXPO_PUBLIC_PRESENTATION = 'true';
  const empty = { items: [], total: 0, last_import_at: null, source_name: 'Test' };
  (announcementsApi.list as jest.Mock)
    .mockResolvedValueOnce(empty)
    .mockResolvedValueOnce({ ...empty, last_import_at: '2026-12-01T12:00:00Z' });
  const navigate = jest.fn();
  const props = { navigation: { navigate } } as unknown as React.ComponentProps<typeof AnnouncementsScreen>;
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 360, height: 800 },
        insets: { top: 0, right: 0, bottom: 0, left: 0 },
      }}
    >
      <AnnouncementsScreen {...props} />
    </SafeAreaProvider>,
  );
  expect(await screen.findByText('Sunum örnekleri')).toBeTruthy();
  const request = jest.spyOn(global, 'fetch')
    .mockResolvedValueOnce({ ok: true, text: async () => 'Request Rejected' } as Response)
    .mockResolvedValueOnce({ ok: true, text: async () => 'Taklit veya Tağşiş' } as Response);
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await fireEvent.press(screen.getByText(/resmî listesini aç/));
  expect(open).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText(/resmî listesini aç/));
  request.mockRestore();
  expect(open).toHaveBeenCalledWith(
    'https://guvenilirgida.tarimorman.gov.tr/GuvenilirGida/gkd/taklitVeyaTagsis?siteYayinDurumu=True',
  );
  open.mockRestore();
  expect(screen.queryByText(/Demo Süt/)).toBeNull();
  await fireEvent.press(screen.getByText('Örnek duyuruları göster'));
  await fireEvent.press(screen.getByText(/Demo Süt/));
  expect(navigate).toHaveBeenCalledWith('AnnouncementDetail', expect.objectContaining({ id: -1 }));
  await fireEvent.press(screen.getByText('Duyuruları yenile'));
  await screen.findByText(/01.12.2026/);
  expect(screen.getByText('Duyuru listesi güncellendi.')).toBeTruthy();
  expect(screen.queryByText('Sunum örnekleri')).toBeNull();
});
