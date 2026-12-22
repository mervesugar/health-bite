// mobile/src/__tests__/undo.test.tsx — FR-4.8.8
import '../i18n';
import React from 'react';
import { act, render, screen, fireEvent } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ShoppingListScreen } from '../screens/ShoppingListScreen';
import { plansApi } from '../api/endpoints';
jest.mock('../api/endpoints', () => ({
  plansApi: {
    shoppingList: jest.fn(async () => ({ items: [{ id: 7, name: 'Elma', checked: false }] })),
    toggleItem: jest.fn(async (id, checked) => ({ id, checked, name: 'Elma' })),
    removeItem: jest.fn(),
  },
}));
afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
});
async function mountList() {
  const props = { navigation: { goBack: jest.fn() } } as unknown as React.ComponentProps<
    typeof ShoppingListScreen
  >;
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ShoppingListScreen {...props} />
    </SafeAreaProvider>,
  );
}

it('40 ürünü işaretlerken listeyi yalnızca bir kez alır', async () => {
  const items = Array.from({ length: 40 }, (_, i) => ({ id: i + 1, name: String(i + 1), checked: false }));
  jest.mocked(plansApi.shoppingList).mockResolvedValueOnce({ items });
  await mountList();
  for (const row of items) {
    await fireEvent.press(screen.getByLabelText(row.name));
  }
  expect(screen.getByText('40 / 40 ürün alındı')).toBeTruthy();
  expect(plansApi.shoppingList).toHaveBeenCalledTimes(1);
  expect(plansApi.toggleItem).toHaveBeenCalledTimes(40);
}, 60000);

it('429 alınca işareti geri alır ve bekleme süresini gösterir', async () => {
  jest.useFakeTimers();
  jest.mocked(plansApi.toggleItem).mockRejectedValueOnce({ status: 429, retryAfter: 2 });
  await mountList();
  await fireEvent.press(screen.getByLabelText('Elma'));
  expect(screen.getByText('0 / 1 ürün alındı')).toBeTruthy();
  expect(screen.getByText(/2 saniye/)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Elma'));
  expect(plansApi.toggleItem).toHaveBeenCalledTimes(1);
});

it('silme işlemini geri alır ve süre dolarsa yalnızca bir kere siler', async () => {
  jest.useFakeTimers();
  await mountList();
  await fireEvent.press(screen.getByLabelText('Elma'));
  expect(plansApi.toggleItem).toHaveBeenCalledWith(7, true);
  expect(plansApi.shoppingList).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText('Elma').props.accessibilityState.checked).toBe(true);
  await fireEvent.press(screen.getByText('Sil'));
  await fireEvent.press(screen.getByText('Geri al'));
  await act(async () => {
    jest.advanceTimersByTime(5000);
  });
  expect(plansApi.removeItem).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Sil'));
  await act(async () => {
    jest.advanceTimersByTime(5000);
  });
  expect(plansApi.removeItem).toHaveBeenCalledTimes(1);
  expect(plansApi.removeItem).toHaveBeenCalledWith(7);
});
