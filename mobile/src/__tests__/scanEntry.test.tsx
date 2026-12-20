// mobile/src/__tests__/scanEntry.test.tsx — HI-3.2.2, HI-3.2.3, FR-4.4.2, FR-4.6.1
import '../i18n';
import React from 'react';
import { render, fireEvent, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ScanScreen } from '../screens/ScanScreen';
const mockRequest = jest.fn(async () => ({ granted: false }));
const mockCheck = jest.fn(async () => ({ granted: false }));
let mockGranted = false;
const mockPick = jest.fn(async (): Promise<any> => ({ canceled: true }));
jest.mock('expo-camera', () => ({
  CameraView: require('react-native').View,
  useCameraPermissions: () => [
    { granted: mockGranted, canAskAgain: true, status: 'denied' },
    mockRequest,
    mockCheck,
  ],
}));
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: () => mockPick() }));
jest.mock('@react-navigation/native', () => ({ useIsFocused: () => true }));

import { receiptsApi, mealsApi } from '../api/endpoints';
jest.mock('../utils/image', () => ({
  ...jest.requireActual('../utils/image'),
  suggestPhoto: jest.fn(async () => 'receipt'),
  prepareImage: jest.fn(async () => 'prepared'),
  imageForm: jest.fn(async () => ({})),
  discardTemp: jest.fn(async () => {}),
}));
jest.mock('../api/endpoints', () => ({
  receiptsApi: { upload: jest.fn(async () => ({ id: 1 })) },
  mealsApi: { analyze: jest.fn(async () => ({})) },
}));
jest.mock('../auth/ProfilesContext', () => ({
  useProfiles: () => ({
    profiles: [
      { id: 1, is_owner: true, name: 'merve' },
      { id: 2, name: 'bebe' },
    ],
    selectedIds: [1, 2],
  }),
}));
async function start(mode = 'meal') {
  const props = {
    route: { params: { mode } },
    navigation: { navigate: jest.fn(), setParams: jest.fn() },
  } as unknown as React.ComponentProps<typeof ScanScreen>;
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ScanScreen {...props} />
    </SafeAreaProvider>,
  );
  return props.navigation;
}
beforeEach(() => jest.clearAllMocks());
it('kamera izni istemeden galeriye ve profil seçimine erişilir', async () => {
  await start();
  await fireEvent.press(screen.getByText('Merve, Bebe'));
  expect(screen.getByText('Ben')).toBeTruthy();
  await fireEvent.press(screen.getByText('Galeriden seç'));
  expect(mockPick).toHaveBeenCalledTimes(1);
  expect(mockRequest).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Kamerayı aç'));
  expect(mockRequest).toHaveBeenCalledTimes(1);
});

it('fotoğraf önerisini onaysız göndermez ve seçimi değiştirebilir', async () => {
  mockPick.mockResolvedValueOnce({
    canceled: false,
    assets: [{ uri: 'file:///photo.jpg', width: 600, height: 800 }],
  });
  await start('barcode');
  await fireEvent.press(screen.getByText('Galeriden seç'));
  expect(await screen.findByText('Fiş gibi görünüyor')).toBeTruthy();
  expect(receiptsApi.upload).not.toHaveBeenCalled();
  expect(mealsApi.analyze).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Yemek'));
  await fireEvent.press(screen.getByText('Yemeği analiz et'));
  expect(mealsApi.analyze).toHaveBeenCalledTimes(1);
  expect(receiptsApi.upload).not.toHaveBeenCalled();
});
it('elle barkod girişi izinsiz çalışır', async () => {
  await start('barcode');
  await fireEvent.press(screen.getByText('Barkodu elle gir'));
  expect(screen.getByText('Barkod numarası')).toBeTruthy();
  expect(mockRequest).not.toHaveBeenCalled();
});
it('aynı barkodu tek kez açar', async () => {
  mockGranted = true;
  const nav = await start('barcode');
  const camera = screen.getByTestId('scan-camera');
  await fireEvent(camera, 'cameraReady');
  for (let i = 0; i < 2; i++)
    await fireEvent(camera, 'barcodeScanned', { data: '8690123456789', type: 'ean13' });
  expect(nav.navigate).toHaveBeenCalledWith('ProductResult', { barcode: '8690123456789' });
  expect(nav.navigate).toHaveBeenCalledTimes(1);
  mockGranted = false;
});
