// mobile/src/__tests__/undo.test.tsx — FR-4.8.8
import '../i18n';
import React from 'react';
import { act, render, screen, fireEvent } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ShoppingListScreen } from '../screens/ShoppingListScreen';
import { plansApi } from '../api/endpoints';
jest.mock('../api/endpoints', () => ({
  plansApi: {
    shoppingList: async () => ({ items: [{ id: 7, name: 'Elma', checked: false }] }),
    removeItem: jest.fn(),
  },
}));
afterEach(() => {
  jest.useRealTimers();
});
it('silme işlemini geri alır ve süre dolarsa yalnızca bir kere siler', async () => {
  jest.useFakeTimers();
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
