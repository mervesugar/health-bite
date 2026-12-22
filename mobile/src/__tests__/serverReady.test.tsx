// mobile/src/__tests__/serverReady.test.tsx — FR-4.13.5
import '../i18n';
import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { ServerReady } from '../components/ServerReady';

const original = global.fetch;
const request = jest.fn();
const ready = { ok: true, json: async () => ({ status: 'ok' }) };
beforeEach(() => {
  jest.useFakeTimers();
  request.mockReset();
  global.fetch = request;
});
afterEach(() => {
  global.fetch = original;
  jest.useRealTimers();
});

it('sunucu uyanana kadar sadece sağlık kontrolünü tekrarlar', async () => {
  request.mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ ok: true, json: async () => { throw new Error('html'); } })
    .mockResolvedValueOnce(ready);
  await render(<ServerReady><Text>Login</Text></ServerReady>);
  expect(screen.queryByText('Login')).toBeNull();
  await act(async () => { await jest.advanceTimersByTimeAsync(6000); });
  expect(screen.getByText('Login')).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(3);
  for (const [url, options] of request.mock.calls) {
    expect(url).toMatch(/\/api\/v1\/health$/);
    expect(options.body).toBeUndefined();
    expect(options.headers.Authorization).toBeUndefined();
  }
});

it('bağlantı kurulamazsa kullanıcı yeniden deneyebilir', async () => {
  request.mockResolvedValue({ ok: false });
  await render(<ServerReady><Text>Login</Text></ServerReady>);
  await act(async () => { await jest.advanceTimersByTimeAsync(93000); });
  request.mockResolvedValue(ready);
  await fireEvent.press(screen.getByText('Tekrar dene'));
  expect(screen.getByText('Login')).toBeTruthy();
});
