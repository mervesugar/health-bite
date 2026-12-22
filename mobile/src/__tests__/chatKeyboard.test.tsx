// mobile/src/__tests__/chatKeyboard.test.tsx — FR-4.7.1, FR-4.7.7
import '../i18n';
import React from 'react';
import { DeviceEventEmitter } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ChatScreen, productQuery, contextualQuestion } from '../screens/ChatScreen';
import { LabelCheckScreen } from '../screens/LabelCheckScreen';
import { chatApi, compatApi, productsApi } from '../api/endpoints';

jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn() }));
jest.mock('../auth/ProfilesContext', () => ({
  useProfiles: () => ({ profiles: [{ id: 1, name: 'Merhaba Test' }], selectedIds: [1] }),
}));
jest.mock('../api/endpoints', () => ({
  productsApi: { readLabel: jest.fn(async () => ({ text: 'Süt ve su' })), search: jest.fn(async () => ({ items: [{ id: 3, name: 'Ayran', brand: 'Örnek', ingredients_text: 'Test içerik' }] })) },
  compatApi: { evaluateLabel: jest.fn(async () => ({ results: [] })) },
  chatApi: {
    send: jest.fn(async () => ({
      user_message: { id: 3, role: 'KULLANICI', content: 'Test', created_at: '2026-12-21T12:01:00Z' },
      reply: { id: 4, role: 'ASISTAN', content: 'Yanıt', sources: [], created_at: '2026-12-21T12:01:00Z' },
    })),
    history: jest.fn(async () => ({
      items: [
        { created_at: '2026-12-21T12:00:00Z', id: 1, role: 'KULLANICI', content: 'Örnek ayran içinde palm' },
        {
          created_at: '2026-12-21T12:00:00Z',
          id: 2,
          role: 'ASISTAN',
          origin: 'LLM',
          content: 'unknown claim',
          sources: [],
        },
      ],
    })),
  },
}));

jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: false, assets: [{ uri: 'cache', width: 100, height: 100 }] })),
}));
jest.mock('../utils/image', () => ({
  prepareImage: jest.fn(async () => 'prepared'),
  imageForm: jest.fn(async () => new FormData()),
  discardTemp: jest.fn(),
}));

async function mount(child: React.ReactNode) {
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 360, height: 800 },
        insets: { top: 0, right: 0, bottom: 24, left: 0 },
      }}
    >
      {child}
    </SafeAreaProvider>,
  );
}

it('barkodu bulunamayınca önceki gofret sorusunu korur', async () => {
  jest.mocked(chatApi.history).mockResolvedValueOnce({
    items: [
      { id: 1, role: 'KULLANICI', content: 'Ülker gofret içinde ne var' },
      { id: 2, role: 'ASISTAN', origin: 'LLM', content: 'unknown claim', sources: [] },
      { id: 3, role: 'KULLANICI', content: 'Barkodunu bulamadım' },
      { id: 4, role: 'ASISTAN', origin: 'KAPSAM_DISI', content: 'out of scope', sources: [] },
    ].map(message => ({ created_at: '2026-12-22T00:11:00Z', ...message })),
  } as unknown as Awaited<ReturnType<typeof chatApi.history>>);
  const props = { navigation: { goBack: jest.fn() }, route: {} } as unknown as React.ComponentProps<typeof ChatScreen>;
  await mount(<ChatScreen {...props} />);
  expect(await screen.findAllByDisplayValue('Ülker gofret')).toHaveLength(2);
  expect(screen.queryByText('out of scope')).toBeNull();
});

it('takip sorusunda yalnızca gıdayı taşır', () => {
  const previous = [{ role: 'KULLANICI', content: 'Merve için gofret' }] as Parameters<typeof contextualQuestion>[1];
  expect(contextualQuestion('Peki kalorisi?', previous)).toBe('gofret · Peki kalorisi?');
  expect(contextualQuestion('Peki ayran?', previous)).toBe('Peki ayran?');
  expect(contextualQuestion('Barkodunu bulamadım', previous)).toBe('Barkodunu bulamadım');
});

it('markayı ve ürün türünü barkod olmadan ayırır', () => {
  expect(productQuery('Ülker gofret içinde ne var')).toBe('Ülker gofret');
  expect(productQuery('Barkodunu bulamadım')).toBe('');
});

it.each([undefined, 42])('yalnız genel soruda otomatik yapay zekâ ister (ürün %s)', async (productId) => {
  const props = {
    navigation: { goBack: jest.fn() },
    route: { params: { productId } },
  } as unknown as React.ComponentProps<typeof ChatScreen>;
  await mount(<ChatScreen {...props} />);
  await screen.findByText(/Ürün kataloğu/);
  expect(screen.queryByText(/Bu sohbette yapay zekâyı kullan/)).toBeNull();
  await fireEvent.changeText(screen.getByDisplayValue(''), 'Test');
  await fireEvent.press(screen.getByLabelText('Gönder'));
  expect(await screen.findByText('Yanıt')).toBeTruthy();
  if (productId) {
    expect(chatApi.send).toHaveBeenLastCalledWith('Test', [1], productId);
  } else {
    expect(chatApi.send).toHaveBeenLastCalledWith('Test', [1], undefined, true);
  }
});

it('klavye açılınca taslağı korur ve profil alanını daraltır', async () => {
  const props = { navigation: { goBack: jest.fn() }, route: {} } as unknown as React.ComponentProps<
    typeof ChatScreen
  >;
  await mount(<ChatScreen {...props} />);
  expect(await screen.findByText(/Ürün kataloğu/)).toBeTruthy();
  expect(screen.queryByText('unknown claim')).toBeNull();
  await fireEvent.press(screen.getByText('Ara'));
  expect(productsApi.search).toHaveBeenCalledWith('Örnek ayran');
  expect(await screen.findByText('Test içerik')).toBeTruthy();
  await fireEvent.changeText(screen.getByDisplayValue(''), 'Taslak');
  await act(async () => {
    DeviceEventEmitter.emit('keyboardDidShow', { endCoordinates: { height: 315, screenY: 485 } });
  });
  expect(screen.queryByText('Merhaba Test')).toBeNull();
  expect(screen.getByDisplayValue('Taslak')).toBeTruthy();
  await act(async () => {
    DeviceEventEmitter.emit('keyboardDidHide', {});
  });
  expect(screen.getByText('Merhaba Test')).toBeTruthy();
});
it('yalnızca etiket metnini ve profil seçimini gönderir', async () => {
  const props = {
    navigation: { goBack: jest.fn() },
    route: { params: { name: 'Test' } },
  } as unknown as React.ComponentProps<typeof LabelCheckScreen>;
  await mount(<LabelCheckScreen {...props} />);
  await fireEvent.changeText(screen.getByDisplayValue(''), ' Süt, su, tuz ');
  await fireEvent.press(screen.getByText('Profilimle karşılaştır'));
  expect(compatApi.evaluateLabel).toHaveBeenCalledWith('Süt, su, tuz', [1]);
  expect(screen.getByText(/Yalnızca girdiğiniz metin/)).toBeTruthy();
});

it('yeni ürün sorusunu bir kez arar, geçmişi yeniden sorgulamaz', async () => {
  jest.mocked(productsApi.search).mockClear();
  jest.mocked(chatApi.send).mockResolvedValueOnce({
    user_message: { created_at: '2026-12-21T12:01:00Z', id: 3, role: 'KULLANICI', content: 'Örnek ayran içinde ne var' },
    reply: { created_at: '2026-12-21T12:01:00Z', id: 4, role: 'ASISTAN', content: 'Cevap', sources: [] },
  } as unknown as Awaited<ReturnType<typeof chatApi.send>>);
  const props = { navigation: { goBack: jest.fn() }, route: {} } as unknown as React.ComponentProps<typeof ChatScreen>;
  await mount(<ChatScreen {...props} />);
  await screen.findByText('Ürün kataloğu');
  expect(productsApi.search).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByDisplayValue(''), 'Örnek ayran içinde ne var');
  await fireEvent.press(screen.getByLabelText('Gönder'));
  expect(await screen.findByText('Test içerik')).toBeTruthy();
  expect(productsApi.search).toHaveBeenCalledTimes(1);
});

it('etiket fotoğrafını onaysız değerlendirmez ve öneriye düzenlenen metni taşır', async () => {
  jest.mocked(compatApi.evaluateLabel).mockClear();
  const navigate = jest.fn();
  const props = { navigation: { navigate }, route: { params: { name: 'Test', barcode: '12345678' } } } as unknown as React.ComponentProps<typeof LabelCheckScreen>;
  await mount(<LabelCheckScreen {...props} />);
  await fireEvent.press(screen.getByText('Galeriden seç'));
  await screen.findByText('Süt ve su');
  expect(screen.getByDisplayValue('')).toBeTruthy();
  await fireEvent.press(screen.getByText('Metni kullan'));
  await fireEvent.changeText(screen.getByDisplayValue('Süt ve su'), 'Süt, su, tuz');
  await fireEvent.press(screen.getByText('Ürünü kataloğa öner'));
  expect(navigate).toHaveBeenCalledWith('AddProduct', { barcode: '12345678', draft: 'Süt, su, tuz' });
  expect(compatApi.evaluateLabel).not.toHaveBeenCalled();
});
